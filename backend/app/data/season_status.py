"""Is the season over, and what is known about the next one (off-season Race Control).

The season of record is the latest year f1db holds a Grand Prix classification
for, not the clock: on 1 January the clock says a year f1db has no results for.
The next calendar comes from f1db, else Jolpica (cached 24 h, failures 5 min).
Nothing is typed in: with neither source, the answer says "unpublished".
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
import threading
import time
from typing import TYPE_CHECKING

import structlog

from app.data import jolpica
from app.data.f1db_calendar import CalendarUnavailableError, season_schedule
from app.data.f1db_source import connect

if TYPE_CHECKING:
    import sqlite3

logger = structlog.get_logger()

SWITCH_BACK_DAYS = 7
CACHE_SECONDS = 24 * 3600
FAILURE_CACHE_SECONDS = 300
ISO = "%Y-%m-%dT%H:%M:%SZ"

# year -> (expires at monotonic, rows or None when Jolpica failed)
_jolpica_cache: dict[int, tuple[float, list[dict] | None]] = {}
_cache_lock = threading.Lock()

_COMPLETE = """
    SELECT MAX(r.year) FROM race r
    WHERE EXISTS (SELECT 1 FROM race_data rd WHERE rd.race_id = r.id AND rd.type = 'RACE_RESULT')
"""
_UNCLASSIFIED = """
    SELECT COUNT(*) FROM race r
    WHERE r.year = ? AND NOT EXISTS (SELECT 1 FROM race_data rd WHERE rd.race_id = r.id AND rd.type = 'RACE_RESULT')
"""
_ROUND_META = """
    SELECT r.round, gp.abbreviation AS code, r.sprint_race_date IS NOT NULL AS sprint, c.total_races_held AS held,
           EXISTS (SELECT 1 FROM race p WHERE p.year = ? AND p.circuit_id = r.circuit_id) AS in_record
    FROM race r JOIN grand_prix gp ON gp.id = r.grand_prix_id JOIN circuit c ON c.id = r.circuit_id
    WHERE r.year = ?
"""
_CODES = "SELECT full_name, abbreviation FROM grand_prix"


def season_of_record(conn: sqlite3.Connection) -> tuple[int | None, bool]:
    """``(year, complete)``: the latest year with a classification, and whether every round has one."""
    year = conn.execute(_COMPLETE).fetchone()[0]
    if year is None:
        return None, False
    return year, conn.execute(_UNCLASSIFIED, (year,)).fetchone()[0] == 0


def _venue_flag(held: int, in_record: bool) -> str | None:
    if held == 0:
        return "new"
    return None if in_record else "returning"


def _iso(moment: datetime) -> str:
    return moment.strftime(ISO)


def _parse(text: str) -> datetime:
    return datetime.strptime(text, ISO if "T" in text else "%Y-%m-%d").replace(tzinfo=UTC)


def _f1db_venues(conn: sqlite3.Connection, record: int, year: int) -> list[dict]:
    meta = {row["round"]: row for row in conn.execute(_ROUND_META, (record, year))}
    venues = []
    for event in season_schedule(year).to_dict("records"):
        row = meta[event["RoundNumber"]]
        starts = [
            event[f"Session{n}DateUtc"]
            for n in range(1, 6)
            if event[f"Session{n}DateUtc"] == event[f"Session{n}DateUtc"]
        ]
        venues.append(
            {
                "round": event["RoundNumber"],
                "code": row["code"],
                "name": event["EventName"],
                "date": event["EventDate"].strftime("%Y-%m-%d"),
                "start": _iso(min(starts)) if starts else None,
                "sprint": bool(row["sprint"]),
                "flag": _venue_flag(row["held"], bool(row["in_record"])),
            }
        )
    return venues


def _jolpica_rows(year: int) -> list[dict] | None:
    """Jolpica's calendar through the 24 h cache; ``None`` while it is unreachable."""
    with _cache_lock:
        cached = _jolpica_cache.get(year)
        if cached and cached[0] > time.monotonic():
            return cached[1]
        try:
            rows: list[dict] | None = jolpica.schedule(year)
            ttl = CACHE_SECONDS
        except jolpica.JolpicaUnavailableError as exc:
            logger.warning("season_status.jolpica_unavailable", year=year, error=str(exc))
            rows, ttl = None, FAILURE_CACHE_SECONDS
        _jolpica_cache[year] = (time.monotonic() + ttl, rows)
        return rows


def _jolpica_venues(conn: sqlite3.Connection, year: int) -> list[dict]:
    codes = {row["full_name"]: row["abbreviation"] for row in conn.execute(_CODES)}
    return [
        {
            "round": race["round"],
            "code": codes.get(race["name"]),
            "name": race["name"],
            "date": race["date"],
            "start": race["start"],
            "sprint": race["sprint"],
            "flag": None,
        }
        for race in _jolpica_rows(year) or []
    ]


def _next_calendar(conn: sqlite3.Connection, record: int) -> tuple[str | None, list[str], list[dict]]:
    """``(source, sources checked, venues)`` for the season after ``record``."""
    year = record + 1
    try:
        return "f1db", ["f1db"], _f1db_venues(conn, record, year)
    except CalendarUnavailableError:
        venues = _jolpica_venues(conn, year)
        return ("jolpica" if venues else None), ["f1db", "jolpica"], venues


def _public(venue: dict) -> dict:
    return {key: venue[key] for key in ("round", "code", "name", "date", "sprint", "flag")}


def _next_block(year: int, source: str | None, checked: list[str], venues: list[dict]) -> dict:
    first = venues[0] if venues else None
    return {
        "year": year,
        "published": bool(venues),
        "source": source,
        "checked": checked,
        "rounds": len(venues),
        "sprints": sum(v["sprint"] for v in venues),
        "first": None
        if first is None
        else {**{k: first[k] for k in ("round", "code", "name", "date")}, "start": first["start"]},
        "venues": [_public(v) for v in venues],
    }


def season_status(now: datetime | None = None) -> dict:
    """The ``/season-status`` payload (see ``docs/plans/season-and-beyond/PLAN.md``)."""
    now = now or datetime.now(UTC)
    with connect() as conn:
        record, complete = season_of_record(conn)
        if record is None:
            raise LookupError("f1db holds no Grand Prix classification")
        source, checked, venues = _next_calendar(conn, record)
    switches_at = None
    if venues:
        first = venues[0]
        switches_at = _parse(first["start"] or first["date"]) - timedelta(days=SWITCH_BACK_DAYS)
    off_season = complete and (switches_at is None or now < switches_at)
    return {
        "mode": "off_season" if off_season else "season",
        "season": record,
        "complete": complete,
        "switches_at": _iso(switches_at) if switches_at and complete else None,
        "next": _next_block(record + 1, source, checked, venues),
    }
