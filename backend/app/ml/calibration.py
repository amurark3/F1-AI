"""Calibrated finish probabilities: fit the Plackett-Luce temperature, calibrate, score, persist.

A walk-forward backtest turns model scores into win, podium, points and retirement
chances with ``simulate_finishes``, then maps them through isotonic calibrators fitted
only on earlier races. The result is written next to the model as ``calibration.json``.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, replace
from datetime import UTC, datetime
from functools import cache
import json
import logging
import os
from pathlib import Path
from typing import TYPE_CHECKING, Any

import numpy as np

from app.ml.simulate import _finishing_positions, simulate_finishes

if TYPE_CHECKING:
    from sklearn.isotonic import IsotonicRegression

logger = logging.getLogger(__name__)

TARGETS = ("win", "podium", "points", "dnf")
TAU_BOUNDS = (0.05, 20.0)
ECE_BINS = 10
N_SIMULATIONS = 10_000
# A calibrator needs history to learn from; earlier races are fitted on, not scored.
MIN_CALIBRATION_ROWS = 300
REG_RESET_SEASONS = (2014, 2022, 2026)
CALIBRATION_FILE = "calibration.json"
_PLACES = {"win": 1, "podium": 3, "points": 10}
_LOG_EPS = 1e-6


@dataclass(frozen=True)
class RaceFold:
    """One held-out race: scores are lower-is-better, ``finish`` is the classified place (NaN = retired)."""

    year: int
    round: int
    scores: np.ndarray
    grid: np.ndarray
    dnf_prob: np.ndarray
    finish: np.ndarray
    street: bool = False


@dataclass(frozen=True)
class Calibration:
    """The artifact. ``calls`` counts the driver-race probabilities that were scored."""

    tau: float
    calibrators: dict[str, dict[str, list[float]]]
    races: int
    seasons: list[int]
    calls: int
    metrics: dict[str, dict[str, Any]]
    grid_baseline_brier: dict[str, float]
    interval_coverage: float  # whole-number aware: an endpoint counts half
    interval_coverage_inclusive: float  # p10 <= actual <= p90, which over-counts integer endpoints
    interval_coverage_self_inclusive: float  # inclusive, with actuals drawn from the model itself
    per_race_podium_brier: dict[str, float]
    segments: dict[str, dict[str, dict[str, Any]]]
    generated_at: str
    model_version: str


@dataclass(frozen=True)
class _Scored:
    pred: dict[str, np.ndarray]
    truth: dict[str, np.ndarray]
    fold_index: np.ndarray
    hit: np.ndarray  # 1 inside p10-p90, 0.5 on an endpoint, 0 outside, NaN for retirements
    hit_inclusive: np.ndarray
    hit_self: np.ndarray
    raw: dict[str, np.ndarray]  # every race, uncalibrated, for the shipped calibrators
    raw_truth: dict[str, np.ndarray]


def _neg_log_likelihood(tau: float, folds: list[RaceFold]) -> float:
    total = 0.0
    for fold in folds:
        done = ~np.isnan(fold.finish)
        a = -fold.scores[done][np.argsort(fold.finish[done])] / tau
        remaining = np.logaddexp.accumulate(a[::-1])[::-1]
        total += float(np.sum(a - remaining))
    return -total


def fit_tau(folds: list[RaceFold]) -> float:
    """The temperature that makes the actual classified orders most likely under Plackett-Luce."""
    from scipy.optimize import minimize_scalar

    return float(minimize_scalar(_neg_log_likelihood, bounds=TAU_BOUNDS, args=(folds,), method="bounded").x)


def fit_calibrators(raw: dict[str, np.ndarray], truth: dict[str, np.ndarray]) -> dict[str, IsotonicRegression]:
    from sklearn.isotonic import IsotonicRegression

    return {t: IsotonicRegression(out_of_bounds="clip", y_min=0, y_max=1).fit(raw[t], truth[t]) for t in TARGETS}


def _truth(fold: RaceFold) -> dict[str, np.ndarray]:
    with np.errstate(invalid="ignore"):  # NaN (retired) compares False
        places = {t: (fold.finish <= n).astype(float) for t, n in _PLACES.items()}
    return {**places, "dnf": np.isnan(fold.finish).astype(float)}


SELF_DRAWS = 20


def interval_hits(finish: np.ndarray, p10: np.ndarray, p90: np.ndarray, *, inclusive: bool = False) -> np.ndarray:
    """Per car: 1 inside p10-p90, 0 outside, NaN for retirements.

    Places are whole numbers, so an endpoint is half in: it scores 0.5 unless p10 == p90 == actual (1).
    ``inclusive`` is the old p10 <= actual <= p90 test.
    """
    with np.errstate(invalid="ignore"):
        if inclusive:
            hit = ((finish >= p10) & (finish <= p90)).astype(float)
        else:
            inside = (finish > p10) & (finish < p90)
            hit = np.select(
                [(finish == p10) & (finish == p90), inside, (finish == p10) | (finish == p90)], [1.0, 1.0, 0.5], 0.0
            )
    return np.where(np.isnan(finish), np.nan, hit)


def _simulate(
    fold: RaceFold, tau: float, draws: tuple[int, int]
) -> tuple[dict[str, np.ndarray], dict[str, np.ndarray]]:
    sim = simulate_finishes(fold.scores, fold.dnf_prob, tau, draws)
    own = _finishing_positions(fold.scores, fold.dnf_prob, tau, (SELF_DRAWS, draws[1] + 1_000_003)).ravel()
    p10, p90 = np.tile(sim.p10, SELF_DRAWS), np.tile(sim.p90, SELF_DRAWS)
    hits = {
        "hit": interval_hits(fold.finish, sim.p10, sim.p90),
        "hit_inclusive": interval_hits(fold.finish, sim.p10, sim.p90, inclusive=True),
        "hit_self": interval_hits(own, p10, p90, inclusive=True),
    }
    return {"win": sim.win, "podium": sim.podium, "points": sim.points, "dnf": sim.dnf}, hits


def _stack(parts: list[dict[str, np.ndarray]]) -> dict[str, np.ndarray]:
    return {t: np.concatenate([p[t] for p in parts]) for t in TARGETS}


def score_walk_forward(folds: list[RaceFold], tau: float, n: int = N_SIMULATIONS) -> _Scored:
    """Probabilities for each race from calibrators fitted on the races strictly before it."""
    seen_raw: list[dict[str, np.ndarray]] = []
    seen_truth: list[dict[str, np.ndarray]] = []
    pred: list[dict[str, np.ndarray]] = []
    truth: list[dict[str, np.ndarray]] = []
    index: list[np.ndarray] = []
    hits: list[dict[str, np.ndarray]] = []
    for i, fold in enumerate(folds):
        raw, hit = _simulate(fold, tau, (n, i))
        actual = _truth(fold)
        if sum(len(t["win"]) for t in seen_truth) >= MIN_CALIBRATION_ROWS:
            calibrators = fit_calibrators(_stack(seen_raw), _stack(seen_truth))
            pred.append({t: calibrators[t].predict(raw[t]) for t in TARGETS})
            truth.append(actual)
            index.append(np.full(len(fold.scores), i))
            hits.append(hit)
        seen_raw.append(raw)
        seen_truth.append(actual)
    if not pred:
        raise ValueError(f"need at least {MIN_CALIBRATION_ROWS} earlier driver-races before the first scored race")
    joined = {k: np.concatenate([h[k] for h in hits]) for k in ("hit", "hit_inclusive", "hit_self")}
    return _Scored(
        _stack(pred),
        _stack(truth),
        np.concatenate(index),
        joined["hit"],
        joined["hit_inclusive"],
        joined["hit_self"],
        _stack(seen_raw),
        _stack(seen_truth),
    )


def probability_metrics(pred: np.ndarray, truth: np.ndarray) -> dict[str, Any]:
    clipped = np.clip(pred, _LOG_EPS, 1 - _LOG_EPS)
    bins = np.minimum((pred * ECE_BINS).astype(int), ECE_BINS - 1)
    reliability, ece = [], 0.0
    for b in range(ECE_BINS):
        inside = bins == b
        if inside.any():
            p, o = float(pred[inside].mean()), float(truth[inside].mean())
            reliability.append({"pred": p, "obs": o, "n": int(inside.sum())})
            ece += inside.mean() * abs(p - o)
    return {
        "brier": float(np.mean((pred - truth) ** 2)),
        "log_loss": float(-np.mean(truth * np.log(clipped) + (1 - truth) * np.log(1 - clipped))),
        "ece": float(ece),
        "reliability": reliability,
    }


def _target_metrics(scored: _Scored, rows: np.ndarray) -> dict[str, dict[str, Any]]:
    return {t: probability_metrics(scored.pred[t][rows], scored.truth[t][rows]) for t in TARGETS}


def _segments(folds: list[RaceFold], scored: _Scored) -> dict[str, dict[str, dict[str, Any]]]:
    """Per-segment metrics. ``wet`` is absent: the feature rows carry no weather flag."""
    street = np.array([f.street for f in folds])[scored.fold_index]
    year = np.array([f.year for f in folds])[scored.fold_index]
    masks = {"street": street, "reg_reset": np.isin(year, REG_RESET_SEASONS)}
    return {name: _target_metrics(scored, mask) for name, mask in masks.items() if mask.any()}


def _per_race_podium_brier(scored: _Scored) -> dict[str, float]:
    squared = (scored.pred["podium"] - scored.truth["podium"]) ** 2
    per_race = [squared[scored.fold_index == i].mean() for i in np.unique(scored.fold_index)]
    return dict(zip(("p10", "p50", "p90"), (float(v) for v in np.percentile(per_race, [10, 50, 90])), strict=True))


def _thresholds(scored: _Scored) -> dict[str, dict[str, list[float]]]:
    fitted = fit_calibrators(scored.raw, scored.raw_truth)
    return {t: {"x": fitted[t].X_thresholds_.tolist(), "y": fitted[t].y_thresholds_.tolist()} for t in TARGETS}


def calibrate(folds: list[RaceFold], model_version: str, n: int = N_SIMULATIONS) -> Calibration:
    """Fit tau, score the walk-forward probabilities against the grid-order baseline, and package it all."""
    tau = fit_tau(folds)
    scored = score_walk_forward(folds, tau, n)
    grid_folds = [replace(f, scores=f.grid) for f in folds]
    baseline = score_walk_forward(grid_folds, fit_tau(grid_folds), n)
    everything = np.ones(len(scored.fold_index), dtype=bool)
    metrics = _target_metrics(scored, everything)
    return Calibration(
        tau=tau,
        calibrators=_thresholds(scored),
        races=len(folds),
        seasons=sorted({f.year for f in folds}),
        calls=len(scored.fold_index),
        metrics=metrics,
        grid_baseline_brier={t: v["brier"] for t, v in _target_metrics(baseline, everything).items()},
        interval_coverage=float(np.nanmean(scored.hit)),
        interval_coverage_inclusive=float(np.nanmean(scored.hit_inclusive)),
        interval_coverage_self_inclusive=float(np.nanmean(scored.hit_self)),
        per_race_podium_brier=_per_race_podium_brier(scored),
        segments=_segments(folds, scored),
        generated_at=datetime.now(UTC).isoformat(timespec="seconds"),
        model_version=model_version,
    )


def calibration_path() -> Path:
    return Path(os.getenv("RACE_PREDICTOR_MODEL_PATH", "models/race_predictor.joblib")).parent / CALIBRATION_FILE


def save_calibration(calibration: Calibration, directory: Path) -> Path:
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / CALIBRATION_FILE
    path.write_text(json.dumps(asdict(calibration), indent=2))
    return path


@cache
def _warn_once(path: Path, reason: str) -> None:
    logger.warning("No usable calibration at %s: %s", path, reason)


def load_calibration() -> Calibration | None:
    """The shipped calibration, or ``None`` (logged once) when it is missing or unreadable."""
    path = calibration_path()
    try:
        return Calibration(**json.loads(path.read_text()))
    except (OSError, ValueError, TypeError) as exc:
        _warn_once(path, repr(exc))
        return None
