"""Calibrated win, podium, points and DNF chances for a prediction, from the Plackett-Luce simulator."""

from __future__ import annotations

from typing import TYPE_CHECKING
import zlib

import numpy as np

from app.ml.calibration import N_SIMULATIONS, Calibration, load_calibration
from app.ml.simulate import simulate_finishes

if TYPE_CHECKING:
    from app.ml.simulate import FinishDistribution

METHOD = "plackett-luce+isotonic"
UNAVAILABLE_WARNING = "Probabilities unavailable: the model has no calibration yet."
_FIELDS = ("win_pct", "podium_pct", "points_pct", "dnf_pct", "finish_p10", "finish_p50", "finish_p90")
EMPTY = dict.fromkeys(_FIELDS)


def seed_for(year: int, round_num: int, phase: str, model_version: str) -> int:
    """Fixed per call, so a reload shows the same numbers (hash() is salted per process)."""
    return zlib.crc32(f"{year}:{round_num}:{phase}:{model_version}".encode())


def _pct(calibration: Calibration, target: str, raw: np.ndarray) -> list[float]:
    curve = calibration.calibrators[target]
    return [round(float(v) * 100, 1) for v in np.interp(raw, curve["x"], curve["y"])]


def _place(values: np.ndarray) -> list[int | None]:
    return [None if np.isnan(v) else round(v) for v in values]


def _rows(calibration: Calibration, sim: FinishDistribution) -> list[dict]:
    columns = {
        "win_pct": _pct(calibration, "win", sim.win),
        "podium_pct": _pct(calibration, "podium", sim.podium),
        "points_pct": _pct(calibration, "points", sim.points),
        "dnf_pct": _pct(calibration, "dnf", sim.dnf),
        "finish_p10": _place(sim.p10),
        "finish_p50": _place(sim.p50),
        "finish_p90": _place(sim.p90),
    }
    return [{name: values[i] for name, values in columns.items()} for i in range(len(sim.win))]


def add_probabilities(
    predictions: list[dict], scores: dict[str, float], dnf_pct: dict[str, float], seed_parts: tuple[int, int, str]
) -> tuple[list[dict], dict | None, list[str]]:
    """Rows with the new fields, the response-level summary, and any warning.

    Without a calibration artifact every field is None: the old confidence band is never reused.
    """
    calibration = load_calibration()
    if calibration is None:
        return [{**p, **EMPTY} for p in predictions], None, [UNAVAILABLE_WARNING]
    codes = [p["driver_code"] for p in predictions]
    sim = simulate_finishes(
        np.array([scores[c] for c in codes]),
        np.array([dnf_pct[c] / 100 for c in codes]),
        calibration.tau,
        (N_SIMULATIONS, seed_for(*seed_parts, calibration.model_version)),
    )
    rows = [{**p, **extra} for p, extra in zip(predictions, _rows(calibration, sim), strict=True)]
    summary = {
        "simulations": N_SIMULATIONS,
        "calibrated_on_races": calibration.races,
        "method": METHOD,
        "calibration_generated_at": calibration.generated_at,
    }
    return rows, summary, []
