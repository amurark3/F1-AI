"""The inputs of the pit-window calculator: what a stop costs here, and how fast each tyre wears.

Every number is read from a race or a practice session and says where from. A
number the data cannot give is ``None`` (or a compound left out), and the page
asks for a typed value instead of drawing a curve from a default.

**Pit loss** is measured over last year's race at this circuit: for each real
stop, in-lap + out-lap − 2 × the car's median green-flag lap over the two
stints either side of it. Stops under a safety car or red flag are left out
(they cost less), and the red-flag suspension is not a stop (see
:func:`app.data.pit_sheet.without_suspension`).

**Tyre rates** come from this weekend's practice long runs when a compound has
:data:`PRACTICE_MIN_STINTS` stints of at least :data:`PRACTICE_MIN_LAPS` clean
laps, otherwise from last year's race, through :func:`compound_summary`.
"""

from __future__ import annotations

from statistics import median

import numpy as np

from app.data.f1db_source import connect
from app.data.openf1.client import OpenF1UnavailableError
from app.data.pit_sheet import race_pit_sheet, without_suspension
from app.data.profiles.circuit_history import previous_edition
from app.data.race_stints import race_stints
from app.services.analysis.common import AnalysisUnavailableError, SessionRef
from app.services.analysis.degradation import build_degradation
from app.services.analysis.degradation_model import compound_summary
from app.services.analysis.lap_status import CLEAN, TRAFFIC

PRACTICE_CODES = ("FP1", "FP2", "FP3")
PRACTICE_MIN_STINTS = 3
PRACTICE_MIN_LAPS = 8
# A stop needs this many green laps in its two stints for the median to mean anything.
MIN_GREEN_LAPS = 3
OPENF1_FIRST_SEASON = 2023
NO_EDITION = "No race here last year"

_RACE_LAPS_QUERY = "SELECT COALESCE(scheduled_laps, laps) AS laps FROM race WHERE year = ? AND round = ?"


def race_length(year: int, round_num: int) -> int | None:
    """Laps of the race, as f1db schedules or records them."""
    with connect() as conn:
        row = conn.execute(_RACE_LAPS_QUERY, (year, round_num)).fetchone()
    return None if row is None or not row["laps"] else int(row["laps"])


def _iqr(values: list[float]) -> float:
    low, high = np.percentile(values, [25, 75])
    return round(float(high - low), 4)


def _green_median(laps: list[dict], stint: int) -> float | None:
    green = [
        row["time"]
        for row in laps
        if row["stint"] in (stint, stint + 1) and row["status"] in (CLEAN, TRAFFIC) and row["time"] is not None
    ]
    return median(green) if len(green) >= MIN_GREEN_LAPS else None


def _stop_loss(by_lap: dict[int, dict], laps: list[dict], lap: int) -> float | None:
    in_lap, out_lap = by_lap.get(lap), by_lap.get(lap + 1)
    if in_lap is None or out_lap is None or in_lap["time"] is None or out_lap["time"] is None:
        return None
    green = _green_median(laps, in_lap["stint"]) if in_lap["stint"] is not None else None
    return None if green is None else in_lap["time"] + out_lap["time"] - 2 * green


def _under_neutralisation(bands: list[dict], lap: int) -> bool:
    return any(band["from_lap"] <= lap + 1 and lap <= band["to_lap"] for band in bands)


def _pit_loss(year: int, round_num: int, race: dict) -> dict | None:
    flagged = frozenset(stint.end_lap for stint in race_stints(year, round_num) if stint.ended_under_red_flag)
    stops = without_suspension(race_pit_sheet(year, round_num).entries, flagged).stops
    laps_by_driver: dict[str, list[dict]] = {}
    for row in race["laps"]:
        laps_by_driver.setdefault(row["driver"], []).append(row)
    losses = []
    for stop in stops:
        laps = laps_by_driver.get(stop.driver_code, [])
        if _under_neutralisation(race["neutralised"], stop.lap):
            continue
        loss = _stop_loss({row["lap"]: row for row in laps}, laps, stop.lap)
        if loss is not None:
            losses.append(loss)
    if not losses:
        return None
    return {
        "seconds": round(float(median(losses)), 2),
        "spread": round(_iqr(losses), 2),
        "stops": len(losses),
        "source": {"year": year, "round": round_num},
    }


def _entry(summary: dict, laps: int, source: str) -> dict:
    low, high = summary["iqr"]
    return {
        "compound": summary["compound"],
        "rate": summary["median_slope"],
        "spread": round(high - low, 4),
        "laps": laps,
        "source": source,
    }


def _fitted_laps(stints: list[dict]) -> dict[str, int]:
    laps: dict[str, int] = {}
    for stint in stints:
        if stint["fit"] is not None:
            laps[stint["compound"]] = laps.get(stint["compound"], 0) + stint["fit"]["laps_fitted"]
    return laps


def _rates(stints: list[dict], source: str) -> dict[str, dict]:
    laps = _fitted_laps(stints)
    return {s["compound"]: _entry(s, laps[s["compound"]], source) for s in compound_summary(stints)}


def _practice_stints(year: int, round_num: int) -> list[dict]:
    """Long-run stints of this weekend's practice: enough clean laps to say something about wear."""
    stints: list[dict] = []
    for code in PRACTICE_CODES:
        try:
            session = build_degradation(SessionRef(year, round_num, code))
        except (AnalysisUnavailableError, OpenF1UnavailableError):
            continue
        stints.extend(
            stint
            for stint in session["stints"]
            if stint["fit"] is not None and stint["fit"]["laps_fitted"] >= PRACTICE_MIN_LAPS
        )
    counts: dict[str, int] = {}
    for stint in stints:
        counts[stint["compound"]] = counts.get(stint["compound"], 0) + 1
    return [stint for stint in stints if counts[stint["compound"]] >= PRACTICE_MIN_STINTS]


def _by_compound(entry: dict) -> str:
    return entry["compound"]


def _answer(race_laps: int | None, pit_loss: dict | None, rates: dict[str, dict], unread: str | None) -> dict:
    return {
        "race_laps": race_laps,
        "pit_loss": pit_loss,
        "compounds": sorted(rates.values(), key=_by_compound),
        "unread": unread,
    }


def _last_year_race(edition: dict | None) -> tuple[dict | None, str | None]:
    """Last year's race laps, or why there are none."""
    if edition is None:
        return None, NO_EDITION
    if edition["year"] < OPENF1_FIRST_SEASON:
        return None, f"No lap data for the {edition['year']} race here"
    try:
        return build_degradation(SessionRef(edition["year"], edition["round"], "R")), None
    except AnalysisUnavailableError:
        return None, f"No lap data for the {edition['year']} race here"


def build_pit_window(year: int, round_num: int) -> dict:
    """What the calculator can read for this round, and the reason when it cannot read something."""
    race_laps = race_length(year, round_num)
    practice = _rates(_practice_stints(year, round_num), "practice")
    edition = previous_edition(year, round_num)
    race, unread = _last_year_race(edition)
    if race is None or edition is None:
        return _answer(race_laps, None, practice, unread)
    last_year = _rates(race["stints"], "last_year")
    pit_loss = _pit_loss(edition["year"], edition["round"], race)
    unread = None if pit_loss else f"No usable stop in the {edition['year']} race here"
    return _answer(race_laps, pit_loss, {**last_year, **practice}, unread)
