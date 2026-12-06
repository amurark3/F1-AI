"""Corrected race pace, and where each car's qualifying lap ranked against it.

**Corrected pace** is the median, over a driver's clean green-flag laps, of the
fuel-corrected lap time minus the compound's wear rate times the tyre age
(:func:`app.services.analysis.degradation_model.compound_summary`). The lap
statuses of :mod:`app.services.analysis.lap_status` already leave out in- and
out-laps, neutralised laps, restarts, rain and slow outliers; ``clean`` also
leaves out laps within the traffic gap of the car ahead, but only when interval
data exists (``traffic_filter`` says which). A lap on a compound with no fitted
wear rate is left out rather than guessed. A car with fewer than
:data:`MIN_LAPS` laps left is listed in ``too_few_laps``, never ranked.

**Gaps** are to the fastest corrected driver, in seconds, and in % of that
driver's corrected lap. ``raw_s`` is the same gap on the uncorrected median of
the same laps.

**Finish** comes from the official classification (``build_session_result``),
never from laps. **Qualifying** is each car's best lap of Q1/Q2/Q3 (f1db, else
OpenF1), as a gap in % to the fastest; sprint qualifying is not read.
"""

from __future__ import annotations

from statistics import median

from app.data.qualifying_times import qualifying_times
from app.services.analysis.common import SessionRef
from app.services.analysis.degradation import build_degradation
from app.services.analysis.degradation_model import compound_summary
from app.services.analysis.lap_status import CLEAN
from app.services.race_results import build_session_result

MIN_LAPS = 10
PHASES = ("Q1", "Q2", "Q3")
PCT_DIGITS = 3


def _usable(row: dict, rates: dict[str, float]) -> bool:
    return (
        row["status"] == CLEAN and row["time"] is not None and row["tyre_age"] is not None and row["compound"] in rates
    )


def _pace(rows: list[dict], rates: dict[str, float]) -> tuple[float, float, int]:
    """Corrected median, raw median and the laps they rest on."""
    corrected = [
        (row["corrected"] if row["corrected"] is not None else row["time"]) - rates[row["compound"]] * row["tyre_age"]
        for row in rows
    ]
    return float(median(corrected)), float(median(row["time"] for row in rows)), len(rows)


def _finishes(year: int, round_num: int) -> dict[str, dict]:
    result = build_session_result(year, round_num, "race")
    cars = result["classification"] if result else []
    return {car["driver_code"]: {"position": car["position"], "status": car["status"].lower()} for car in cars}


def _quali(year: int, round_num: int) -> dict[str, dict]:
    session = qualifying_times(year, round_num, "Q")
    best = []
    for car in session.cars if session else ():
        timed = [(time, phase) for time, phase in zip(car.times, PHASES, strict=True) if time is not None]
        if timed:
            best.append((car.code, *min(timed)))
    best.sort(key=lambda row: row[1])
    return {
        code: {"gap_pct": round((time / best[0][1] - 1) * 100, PCT_DIGITS), "rank": rank, "phase": phase}
        for rank, (code, time, phase) in enumerate(best, start=1)
    }


def _by_gap(row: dict) -> float:
    return row["corrected_s"]


def build_race_pace(year: int, round_num: int) -> dict:
    race = build_degradation(SessionRef(year, round_num, "R"))
    rates = {row["compound"]: row["median_slope"] for row in compound_summary(race["stints"])}
    fuel = race["assumptions"]["fuel"]
    by_driver: dict[str, list[dict]] = {}
    for row in race["laps"]:
        usable = by_driver.setdefault(row["driver"], [])
        if _usable(row, rates):
            usable.append(row)
    ranked = {code: _pace(rows, rates) for code, rows in by_driver.items() if len(rows) >= MIN_LAPS}
    finishes, quali = _finishes(year, round_num), _quali(year, round_num)
    best = min((pace[0] for pace in ranked.values()), default=0.0)
    best_raw = min((pace[1] for pace in ranked.values()), default=0.0)
    drivers = [
        {
            "driver_code": code,
            "corrected_s": round(corrected - best, 3),
            "raw_s": round(raw - best_raw, 3),
            "laps_used": laps,
            "finish": finishes.get(code),
            "quali": quali.get(code),
        }
        for code, (corrected, raw, laps) in ranked.items()
    ]
    drivers.sort(key=_by_gap)
    return {
        "drivers": drivers,
        "race_gap_pct": {row["driver_code"]: round(row["corrected_s"] / best * 100, PCT_DIGITS) for row in drivers},
        "fuel_s_per_lap": None if fuel is None else fuel["slope_effect"],
        "traffic_filter": any(row["gap_ahead"] is not None for row in race["laps"]),
        "too_few_laps": sorted(code for code in by_driver if code not in ranked),
    }
