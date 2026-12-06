"""Backtest harness for the race-finish model.

The product output is a *finishing order*, so positional MAE alone doesn't tell
us whether the order is any good. This module scores predicted orders with
ranking-appropriate metrics and — critically — reports the same metrics for
trivial baselines (grid order, championship order, recent form). If the model
can't beat "just predict the grid order", the extra machinery isn't earning its
place.

Usage:
    cd backend
    python -m app.ml.evaluate   # collects every race so far from the local f1db, then backtests
"""

from __future__ import annotations

from dataclasses import dataclass
import sys
from typing import TYPE_CHECKING, Any

import numpy as np
from scipy.stats import spearmanr

from app.config import (
    CIRCUIT_HISTORY_WEIGHT,
    GRID_TO_FINISH_WEIGHT,
    ML_PREDICTION_BLEND_WEIGHT,
    QUALIFYING_WEIGHT,
    RECENT_FORM_WEIGHT,
    TEAM_STRENGTH_WEIGHT,
)
from app.ml.calibration import Calibration, RaceFold, calibrate
from app.ml.features import FEATURES, TARGET

if TYPE_CHECKING:
    from collections.abc import Callable

    import pandas as pd

PODIUM_SIZE = 3
POINTS_SIZE = 10

# The columns used as "lower value = predicted to finish better" for each
# baseline. All are already present in the collected dataset.
BASELINES = {
    "grid_order": "grid_position",
    "championship_order": "driver_standing",
    "recent_form_order": "recent_form_avg",
}


def _ranking_metrics(pred_scores: np.ndarray, actual_positions: np.ndarray) -> dict[str, float]:
    """Score one race. ``pred_scores`` lower = predicted better; actuals are 1..N."""
    n = len(actual_positions)
    if n < 2:
        return {}

    # Convert predicted scores into predicted ranks (1 = predicted winner).
    order = np.argsort(pred_scores, kind="stable")
    pred_rank = np.empty(n, dtype=float)
    pred_rank[order] = np.arange(1, n + 1)

    actual_order = np.argsort(actual_positions, kind="stable")

    spearman = spearmanr(pred_rank, actual_positions).correlation
    mae = float(np.mean(np.abs(pred_rank - actual_positions)))

    pred_top3, actual_top3 = set(order[:PODIUM_SIZE]), set(actual_order[:PODIUM_SIZE])
    podium_hit = len(pred_top3 & actual_top3) / PODIUM_SIZE

    points_k = min(POINTS_SIZE, n)
    pred_topk, actual_topk = set(order[:points_k]), set(actual_order[:points_k])
    points_acc = len(pred_topk & actual_topk) / points_k

    winner = 1.0 if order[0] == actual_order[0] else 0.0

    return {
        # spearmanr returns NaN when a rank vector has zero variance.
        "spearman": 0.0 if np.isnan(spearman) else float(spearman),
        "mae": mae,
        "podium_hit_rate": podium_hit,
        "points_accuracy": points_acc,
        "winner_accuracy": winner,
    }


def _aggregate(per_race: list[dict[str, float]]) -> dict[str, float]:
    """Average each metric across races."""
    if not per_race:
        return {}
    keys = per_race[0].keys()
    return {k: float(np.mean([r[k] for r in per_race])) for k in keys}


def _heuristic_scores(race: pd.DataFrame) -> np.ndarray:
    """Reconstruct the production heuristic weighted score for one race.

    Mirrors the active-weight logic in ``app.data.predictions``: sprint weekends
    add the 0.30 sprint weight and drop qualifying to 0.20; weights are then
    normalized to sum to 1.0. Every signal is present in the collected dataset
    (fallbacks already applied at collection time), so the full weight set always
    applies. Lower score = predicted to finish better — same sign convention as
    the model, so the two can be blended directly.
    """
    weights: dict[str, float] = {}
    if bool(race["had_sprint"].iloc[0]):
        weights["sprint"] = 0.30
        weights["qualifying"] = 0.20
    else:
        weights["qualifying"] = QUALIFYING_WEIGHT
    weights["recent_form"] = RECENT_FORM_WEIGHT
    weights["circuit_history"] = CIRCUIT_HISTORY_WEIGHT
    weights["team_strength"] = TEAM_STRENGTH_WEIGHT
    weights["grid_delta"] = GRID_TO_FINISH_WEIGHT

    total = sum(weights.values())
    weights = {k: v / total for k, v in weights.items()}

    score = np.zeros(len(race), dtype=float)
    if "sprint" in weights:
        score += weights["sprint"] * race["sprint_position"].to_numpy()
    score += weights["qualifying"] * race["grid_position"].to_numpy()
    score += weights["recent_form"] * race["recent_form_avg"].to_numpy()
    score += weights["circuit_history"] * race["circuit_avg"].to_numpy()
    score += weights["team_strength"] * race["team_standing"].to_numpy()
    score -= weights["grid_delta"] * race["grid_delta_avg"].to_numpy()
    return score


def backtest(
    df: pd.DataFrame,
    model_factory: Callable[[], object],
    holdout_seasons: list[int] | None = None,
    features: list[str] | None = None,
) -> dict[str, dict[str, float]]:
    """Season-forward backtest of the model against the baselines.

    For each held-out season, the model is trained only on strictly earlier
    seasons, then every race in that season is scored. Metrics are averaged
    across all held-out races. Returns ``{predictor_name: metrics}``.
    """
    feature_cols = features or FEATURES
    df = df.dropna(subset=[*feature_cols, TARGET]).copy()
    seasons = sorted(df["year"].unique())
    if holdout_seasons is None:
        # Default: hold out the most recent season only.
        holdout_seasons = seasons[-1:]

    model_races: list[dict] = []
    heuristic_races: list[dict] = []
    ensemble_races: list[dict] = []
    baseline_races: dict[str, list[dict]] = {name: [] for name in BASELINES}

    for season in holdout_seasons:
        train_df = df[df["year"] < season]
        test_df = df[df["year"] == season]
        if train_df.empty or test_df.empty:
            continue

        model = model_factory()
        model.fit(train_df[feature_cols].values, train_df[TARGET].values)

        for (_, _), race in test_df.groupby(["year", "round"]):
            actual = race[TARGET].to_numpy()
            if len(actual) < 2:
                continue

            preds = model.predict(race[feature_cols].values)
            heuristic = _heuristic_scores(race)
            ensemble = ML_PREDICTION_BLEND_WEIGHT * preds + (1 - ML_PREDICTION_BLEND_WEIGHT) * heuristic

            # Score the production blend, plus each layer alone, so the harness
            # shows whether the ensemble actually beats pure ML on the same races.
            for bucket, scores in (
                (model_races, preds),
                (heuristic_races, heuristic),
                (ensemble_races, ensemble),
            ):
                m = _ranking_metrics(scores, actual)
                if m:
                    bucket.append(m)

            for name, column in BASELINES.items():
                bm = _ranking_metrics(race[column].to_numpy(), actual)
                if bm:
                    baseline_races[name].append(bm)

    results = {
        "ensemble": _aggregate(ensemble_races),
        "model": _aggregate(model_races),
        "heuristic": _aggregate(heuristic_races),
    }
    for name, races in baseline_races.items():
        results[name] = _aggregate(races)
    results["_meta"] = {
        "holdout_seasons": holdout_seasons,
        "n_races": len(model_races),
        "blend_weight": ML_PREDICTION_BLEND_WEIGHT,
    }
    return results


_STREET_SQL = """
SELECT r.year, r.round FROM race r JOIN circuit c ON c.id = r.circuit_id WHERE c.type = 'STREET'
"""


def street_rounds() -> set[tuple[int, int]]:
    from app.data.f1db_source import connect

    with connect() as conn:
        return {(row["year"], row["round"]) for row in conn.execute(_STREET_SQL).fetchall()}


@dataclass(frozen=True)
class _SeasonModels:
    """What a held-out season is scored with: fitted on earlier seasons only."""

    model: Any
    dnf_fit: Any
    risk_by_key: dict[tuple[int, int, str], dict]
    street: set[tuple[int, int]]


def _race_fold(race: pd.DataFrame, ctx: _SeasonModels) -> RaceFold | None:
    from app.ml.risk_model import row_features

    model, dnf_fit, risk_by_key, street = ctx.model, ctx.dnf_fit, ctx.risk_by_key, ctx.street

    year, rnd = int(race["year"].iloc[0]), int(race["round"].iloc[0])
    keys = [(year, rnd, code) for code in race["driver_code"]]
    race = race[[key in risk_by_key for key in keys]]
    if len(race) < 2:
        return None
    rows = [risk_by_key[(year, rnd, code)] for code in race["driver_code"]]
    retired = np.array([bool(r["dnf"]) for r in rows])
    finish = np.full(len(race), np.nan)
    classified = np.flatnonzero(~retired)
    finish[classified] = np.argsort(np.argsort(race[TARGET].to_numpy(float)[classified])) + 1
    return RaceFold(
        year=year,
        round=rnd,
        scores=model.predict(race[FEATURES].values),
        grid=race["grid_position"].to_numpy(float),
        dnf_prob=np.array([dnf_fit.predict(row_features(r)) for r in rows]),
        finish=finish,
        street=(year, rnd) in street,
    )


def build_folds(
    df: pd.DataFrame, risk_rows: list[dict], street: set[tuple[int, int]], holdout_seasons: list[int]
) -> list[RaceFold]:
    """Held-out races in order. Model and DNF fit for a season only see earlier seasons.

    Drivers with no incident-profile row are dropped from the race.
    """
    from app.ml.risk_model import fit_logistic
    from app.ml.train import _build_model

    df = df.dropna(subset=[*FEATURES, TARGET])
    risk_by_key = {(r["year"], r["round"], r["code"]): r for r in risk_rows}
    folds: list[RaceFold] = []
    for season in holdout_seasons:
        train_df, test_df = df[df["year"] < season], df[df["year"] == season]
        if train_df.empty or test_df.empty:
            continue
        model = _build_model().fit(train_df[FEATURES].values, train_df[TARGET].values)
        dnf_fit = fit_logistic([r for r in risk_rows if r["year"] < season], "dnf")
        for _, race in test_df.groupby("round"):
            fold = _race_fold(race, _SeasonModels(model, dnf_fit, risk_by_key, street))
            if fold:
                folds.append(fold)
    return folds


def default_holdout(df: pd.DataFrame) -> list[int]:
    seasons = sorted(int(s) for s in df["year"].unique())
    return seasons[3:] or seasons[-1:]


def build_calibration(df: pd.DataFrame) -> Calibration:
    """Walk-forward calibration over every season with three prior seasons to learn from."""
    from app.ml.risk_model import load_rows

    folds = build_folds(df, load_rows(), street_rounds(), default_holdout(df))
    last = df.sort_values(["year", "round"]).iloc[-1]
    return calibrate(folds, f"ridge@{int(last['year'])}R{int(last['round'])}")


def _print_calibration(cal: Calibration) -> None:
    print(
        f"\nCalibrated probabilities over {cal.races} races, {cal.calls} driver-races scored "
        f"(tau {cal.tau:.3f}, interval coverage {cal.interval_coverage:.3f}, target 0.75-0.85; "
        f"inclusive {cal.interval_coverage_inclusive:.3f}, model's own draws inclusive "
        f"{cal.interval_coverage_self_inclusive:.3f})"
    )
    print("target".ljust(8) + "brier".rjust(9) + "grid brier".rjust(12) + "log loss".rjust(10) + "ece".rjust(8))
    for target, m in cal.metrics.items():
        print(
            target.ljust(8)
            + f"{m['brier']:9.4f}{cal.grid_baseline_brier[target]:12.4f}{m['log_loss']:10.4f}{m['ece']:8.4f}"
        )
    print(f"per-race podium Brier p10/p50/p90: {cal.per_race_podium_brier}")
    for name, by_target in cal.segments.items():
        row = "  ".join(f"{t} {m['brier']:.4f}/ece {m['ece']:.4f}" for t, m in by_target.items())
        print(f"segment {name}: {row}")
    print("segment wet: omitted, the feature rows carry no weather flag")


def _print_report(results: dict[str, dict[str, float]]) -> None:
    meta = results.get("_meta", {})
    print(
        f"\nBacktest over {meta.get('n_races', 0)} races "
        f"(held-out seasons: {meta.get('holdout_seasons')})"
        f"\nensemble = {meta.get('blend_weight')}*model + "
        f"{round(1 - meta.get('blend_weight', 0), 2)}*heuristic\n"
    )
    metric_cols = ["spearman", "podium_hit_rate", "winner_accuracy", "points_accuracy", "mae"]
    header = "predictor".ljust(20) + "".join(m.replace("_", " ")[:14].rjust(16) for m in metric_cols)
    print(header)
    print("-" * len(header))
    for name in ["ensemble", "model", "heuristic", *BASELINES]:
        row = results.get(name, {})
        line = name.ljust(20) + "".join(f"{row.get(m, float('nan')):16.3f}" for m in metric_cols)
        print(line)
    print(
        "\nHigher is better for spearman / podium / winner / points; lower is better for MAE."
        "\nThe model earns its place only if it beats grid_order on the ranking metrics;"
        "\nthe ensemble earns its blend only if it beats 'model' (pure ML)."
    )


def main() -> None:
    # Deferred: app.ml.train imports this module. Collected fresh every run (seconds,
    # from the local f1db) so the headline numbers always cover every race so far.
    from app.ml.train import _build_model, collect_data

    df = collect_data()
    if df.empty:
        print("No data collected — is the f1db database present (data/f1db.db)?")
        sys.exit(1)

    # Hold out every season with at least three prior seasons to train on, so the
    # headline numbers come from a robust multi-season sample rather than a single
    # noisy ~10-race season. Falls back to the most recent season if data is thin.
    results = backtest(df, _build_model, holdout_seasons=default_holdout(df))
    _print_report(results)
    _print_calibration(build_calibration(df))


if __name__ == "__main__":
    main()
