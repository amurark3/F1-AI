"""f1db reads for the title-odds model: a season's rounds, results and standings, and drivers' Grand Prix history.

Results are Grand Prix classifications (``RACE_RESULT``); ``position`` is ``None``
for an unclassified entry. Standings are f1db's own after each round, so they
already include sprints, fastest-lap points and penalties.
"""

from __future__ import annotations

from bisect import bisect_right
from collections import defaultdict
from dataclasses import dataclass
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from collections.abc import Mapping
    import sqlite3

#: Form needs the previous seasons' races too; two seasons cover the longest form window.
HISTORY_SEASONS = 2

_CALENDAR = """
    SELECT r.id AS id, r.round AS round, g.abbreviation AS code, g.full_name AS name,
           (r.sprint_race_date IS NOT NULL
            OR EXISTS (SELECT 1 FROM race_data s WHERE s.race_id = r.id AND s.type = 'SPRINT_RACE_RESULT')) AS sprint
    FROM race r JOIN grand_prix g ON g.id = r.grand_prix_id
    WHERE r.year = ? ORDER BY r.round
"""
_RESULTS = """
    SELECT r.round AS round, d.driver_id AS driver_id, d.constructor_id AS team_id, d.position_number AS position
    FROM race_data d JOIN race r ON r.id = d.race_id
    WHERE r.year = ? AND d.type = 'RACE_RESULT'
"""
_DRIVER_POINTS = """
    SELECT r.round AS round, s.driver_id AS id, s.points AS points
    FROM race_driver_standing s JOIN race r ON r.id = s.race_id WHERE r.year = ?
"""
_TEAM_POINTS = """
    SELECT r.round AS round, s.constructor_id AS id, s.points AS points
    FROM race_constructor_standing s JOIN race r ON r.id = s.race_id WHERE r.year = ?
"""
_DRIVERS = "SELECT id, name, last_name, abbreviation AS code FROM driver"
_TEAMS = "SELECT id, name FROM constructor"
_CHAMPION = "SELECT driver_id FROM season_driver_standing WHERE year = ? AND position_number = 1"
_HISTORY = """
    SELECT r.year AS year, r.round AS round, d.driver_id AS driver_id, d.position_number AS position
    FROM race_data d JOIN race r ON r.id = d.race_id
    WHERE d.type = 'RACE_RESULT' AND r.year BETWEEN ? AND ? ORDER BY r.year, r.round
"""


@dataclass(frozen=True)
class Result:
    driver_id: str
    team_id: str
    position: int | None


@dataclass(frozen=True)
class Round:
    number: int
    code: str
    name: str
    sprint: bool
    #: Empty until the Grand Prix has been classified.
    results: tuple[Result, ...]
    driver_points: Mapping[str, float]
    team_points: Mapping[str, float]

    @property
    def done(self) -> bool:
        return bool(self.results)


@dataclass(frozen=True)
class Person:
    id: str
    name: str
    last_name: str
    code: str | None


@dataclass(frozen=True)
class Season:
    year: int
    rounds: tuple[Round, ...]
    drivers: Mapping[str, Person]
    teams: Mapping[str, str]
    champion: str | None


@dataclass(frozen=True)
class History:
    """Each driver's Grand Prix finishing positions in race order, for form."""

    keys: Mapping[str, list[tuple[int, int]]]
    positions: Mapping[str, list[int | None]]

    def last(self, driver_id: str, year: int, round_number: int, count: int) -> list[int | None]:
        """Up to ``count`` positions through (year, round), oldest first."""
        end = bisect_right(self.keys.get(driver_id, []), (year, round_number))
        return self.positions.get(driver_id, [])[max(0, end - count) : end]


def _by_round(rows: list[sqlite3.Row]) -> dict[int, dict[str, float]]:
    out: dict[int, dict[str, float]] = defaultdict(dict)
    for row in rows:
        out[row["round"]][row["id"]] = float(row["points"] or 0)
    return out


def load_season(conn: sqlite3.Connection, year: int) -> Season:
    results: dict[int, list[Result]] = defaultdict(list)
    for row in conn.execute(_RESULTS, (year,)):
        results[row["round"]].append(Result(row["driver_id"], row["team_id"], row["position"]))
    driver_points = _by_round(conn.execute(_DRIVER_POINTS, (year,)).fetchall())
    team_points = _by_round(conn.execute(_TEAM_POINTS, (year,)).fetchall())
    rounds = tuple(
        Round(
            row["round"],
            row["code"],
            row["name"],
            bool(row["sprint"]),
            tuple(results[row["round"]]),
            driver_points[row["round"]],
            team_points[row["round"]],
        )
        for row in conn.execute(_CALENDAR, (year,))
    )
    champion = conn.execute(_CHAMPION, (year,)).fetchone()
    return Season(
        year,
        rounds,
        {r["id"]: Person(r["id"], r["name"], r["last_name"], r["code"]) for r in conn.execute(_DRIVERS)},
        {r["id"]: r["name"] for r in conn.execute(_TEAMS)},
        champion["driver_id"] if champion else None,
    )


def load_history(conn: sqlite3.Connection, first_year: int, last_year: int) -> History:
    keys: dict[str, list[tuple[int, int]]] = defaultdict(list)
    positions: dict[str, list[int | None]] = defaultdict(list)
    for row in conn.execute(_HISTORY, (first_year, last_year)):
        keys[row["driver_id"]].append((row["year"], row["round"]))
        positions[row["driver_id"]].append(row["position"])
    return History(keys, positions)
