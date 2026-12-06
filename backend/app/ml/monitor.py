"""Live model-accuracy monitor: does the podium Brier of recent races leave the backtest band?"""

from __future__ import annotations

import math

import structlog

from app.ml.calibration import load_calibration

logger = structlog.get_logger()

DRIFT_RACES = 3
PODIUM_PLACES = 3


def race_podium_brier(predictions: list[dict], actual: dict[str, int | None], *, provisional: bool = False) -> float:
    """Mean squared error of the podium probabilities for one race, ``nan`` when it cannot be scored.

    A provisional result, or one with no probabilities, is skipped: a retirement counts as
    "not on the podium" only once the classification is final.
    """
    scored = [
        (p["podium_probability"], (actual.get(p["driver_code"]) or PODIUM_PLACES + 1) <= PODIUM_PLACES)
        for p in predictions
        if p.get("podium_probability") is not None and p.get("driver_code") in actual
    ]
    if provisional or not scored:
        return math.nan
    return sum((prob - float(hit)) ** 2 for prob, hit in scored) / len(scored)


def check_drift(recent: list[float], band: dict[str, float]) -> bool:
    """``True`` when the last 3 scorable races all sit above the backtest's p90."""
    last = [v for v in recent if not math.isnan(v)][-DRIFT_RACES:]
    drifted = len(last) == DRIFT_RACES and all(v > band["p90"] for v in last)
    if drifted:
        logger.warning("ml.calibration_drift", races=DRIFT_RACES, values=last)
    return drifted


def check_history_drift(history: dict) -> bool:
    """Score every race in prediction history that has a final result and check the latest three."""
    calibration = load_calibration()
    if calibration is None:
        return False
    scores = []
    for _, entry in sorted(history.items(), key=lambda kv: _race_order(kv[0])):
        probabilities = entry.get("podium_probabilities") or {}
        predictions = [{"driver_code": c, "podium_probability": p} for c, p in probabilities.items()]
        scores.append(
            race_podium_brier(
                predictions,
                entry.get("actual_positions") or {},
                provisional=entry.get("actual_provisional") is not False,
            )
        )
    return check_drift(scores, calibration.per_race_podium_brier)


def _race_order(key: str) -> tuple[int, int]:
    year, round_num = key.strip("()").split(",")
    return int(year), int(round_num)
