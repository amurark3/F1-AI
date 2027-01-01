"""Is the season over, and what is known about the next one (off-season Race Control).

The season of record is the latest year f1db holds a Grand Prix classification
for, not the clock: on 1 January the clock says a year f1db has no results for.
The next calendar comes from OpenF1, else f1db, else Jolpica (OpenF1 and Jolpica cached 24 h, failures 5 min).
The mode flips to ``season`` on 1 January of the next year, but only once f1db holds that
calendar (the weekend Command Center reads f1db alone); never from a remote-only calendar.
Nothing is typed in: with neither source, the answer says "unpublished".
"""

from __future__ import annotations

from datetime import UTC, datetime
import threading
import time
from typing import TYPE_CHECKING

import structlog

from app.data import jolpica
from app.data.f1db_calendar import CalendarUnavailableError, season_schedule
from app.data.f1db_source import connect
from app.data.openf1 import calendar as openf1_calendar
from app.data.openf1.client import OpenF1UnavailableError

if TYPE_CHECKING:
    from collections.abc import Callable
    import sqlite3

logger = structlog.get_logger()

CACHE_SECONDS = 24 * 3600
FAILURE_CACHE_SECONDS = 300
ISO = "%Y-%m-%dT%H:%M:%SZ"

# (source, year) -> (expires at monotonic, answer or None when the source failed)
_cache: dict[tuple[str, int], tuple[float, object]] = {}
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
_HAS_CALENDAR = "SELECT COUNT(*) FROM race WHERE year = ?"
_CURRENT = "SELECT MAX(year) FROM race WHERE year <= ?"
_CODES = "SELECT full_name, abbreviation FROM grand_prix"


def season_of_record(conn: sqlite3.Connection) -> tuple[int | None, bool]:
    """``(year, complete)``: the latest year with a classification, and whether every round has one."""
    year = conn.execute(_COMPLETE).fetchone()[0]
    if year is None:
        return None, False
    return year, conn.execute(_UNCLASSIFIED, (year,)).fetchone()[0] == 0


def current_season(now: datetime | None = None) -> int:
    """The season every page and tool means by "this season".

    The clock's year once f1db holds its calendar, until then the newest year f1db has:
    on 1 January the clock names a season with no rounds, standings or drivers to show.
    """
    year = (now or datetime.now(UTC)).year
    with connect() as conn:
        return conn.execute(_CURRENT, (year,)).fetchone()[0] or year


def _venue_flag(held: int, in_record: bool) -> str | None:
    if held == 0:
        return "new"
    return None if in_record else "returning"


def _iso(moment: datetime) -> str:
    return moment.strftime(ISO)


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


def _cached(source: str, year: int, fetch: Callable[[int], object], error: type[Exception]) -> object | None:
    """``fetch(year)`` through the 24 h cache; ``None`` while the source is unreachable (cached 5 min)."""
    with _cache_lock:
        cached = _cache.get((source, year))
        if cached and cached[0] > time.monotonic():
            return cached[1]
        try:
            answer: object | None = fetch(year)
            ttl = CACHE_SECONDS
        except error as exc:
            logger.warning("season_status.source_unavailable", source=source, year=year, error=str(exc))
            answer, ttl = None, FAILURE_CACHE_SECONDS
        _cache[(source, year)] = (time.monotonic() + ttl, answer)
        return answer


def _codes(conn: sqlite3.Connection) -> dict[str, str]:
    return {row["full_name"]: row["abbreviation"] for row in conn.execute(_CODES)}


def _openf1_venues(conn: sqlite3.Connection, calendar: dict) -> list[dict]:
    codes = _codes(conn)
    return [
        {
            **{key: row[key] for key in ("round", "name", "date", "start", "sprint")},
            "code": codes.get(row["name"]),
            "flag": None,
        }
        for row in calendar["rounds"]
    ]


def _jolpica_venues(conn: sqlite3.Connection, year: int) -> list[dict]:
    codes = _codes(conn)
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
        for race in _cached("jolpica", year, jolpica.schedule, jolpica.JolpicaUnavailableError) or []
    ]


def _next_calendar(conn: sqlite3.Connection, record: int) -> tuple[str | None, list[str], list[dict], dict | None]:
    """``(source, sources tried in order, venues, testing)`` for the season after ``record``."""
    year = record + 1
    checked = ["openf1"]
    calendar = _cached("openf1", year, openf1_calendar.season_calendar, OpenF1UnavailableError)
    testing = calendar["testing"] if calendar else None
    if calendar and calendar["rounds"]:
        return "openf1", checked, _openf1_venues(conn, calendar), testing
    checked.append("f1db")
    try:
        return "f1db", checked, _f1db_venues(conn, record, year), testing
    except CalendarUnavailableError:
        checked.append("jolpica")
        venues = _jolpica_venues(conn, year)
        return ("jolpica" if venues else None), checked, venues, testing


def remote_round(year: int, round_num: int) -> tuple[str, dict] | None:
    """``(source, round)`` from the remote calendar (OpenF1, else Jolpica); ``None`` when neither lists the round.

    The round carries ``name``, ``date`` and ``start``. Used while f1db has no calendar for ``year``.
    """
    calendar = _cached("openf1", year, openf1_calendar.season_calendar, OpenF1UnavailableError)
    sources = (("openf1", calendar["rounds"] if calendar else []),)
    if not sources[0][1]:
        sources = (
            *sources,
            ("jolpica", _cached("jolpica", year, jolpica.schedule, jolpica.JolpicaUnavailableError) or []),
        )
    return next(((source, row) for source, rows in sources for row in rows if row["round"] == round_num), None)


def _public(venue: dict) -> dict:
    return {key: venue[key] for key in ("round", "code", "name", "date", "sprint", "flag")}


def _next_block(year: int, found: tuple[str | None, list[str], list[dict], dict | None]) -> dict:
    source, checked, venues, testing = found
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
        "testing": testing,
        "venues": [_public(v) for v in venues],
    }


def season_status(now: datetime | None = None) -> dict:
    """The ``/season-status`` payload (see ``git show 122138e:docs/plans/season-and-beyond/PLAN.md``)."""
    now = now or datetime.now(UTC)
    with connect() as conn:
        record, complete = season_of_record(conn)
        if record is None:
            raise LookupError("f1db holds no Grand Prix classification")
        found = _next_calendar(conn, record)
        f1db_has = conn.execute(_HAS_CALENDAR, (record + 1,)).fetchone()[0] > 0
    switches_at = datetime(record + 1, 1, 1, tzinfo=UTC) if complete and f1db_has else None
    flipped = switches_at is not None and now >= switches_at
    return {
        "current": current_season(now),
        "mode": "off_season" if complete and not flipped else "season",
        "season": record,
        "complete": complete,
        "switches_at": _iso(switches_at) if switches_at else None,
        "switch_waits_for": "f1db_calendar" if complete and not f1db_has and found[2] else None,
        "next": _next_block(record + 1, found),
    }
