"""A tiny f1db for the title-odds tests: three drivers on two teams, a handful of rounds."""

from __future__ import annotations

from contextlib import closing
import sqlite3
from typing import TYPE_CHECKING

import pytest

if TYPE_CHECKING:
    from pathlib import Path

_SCHEMA = """
CREATE TABLE grand_prix (id TEXT PRIMARY KEY, abbreviation TEXT, full_name TEXT);
CREATE TABLE race (id INTEGER PRIMARY KEY, year INTEGER, round INTEGER, grand_prix_id TEXT, sprint_race_date TEXT);
CREATE TABLE race_data (race_id INTEGER, type TEXT, driver_id TEXT, constructor_id TEXT, position_number INTEGER);
CREATE TABLE race_driver_standing (race_id INTEGER, driver_id TEXT, points REAL);
CREATE TABLE race_constructor_standing (race_id INTEGER, constructor_id TEXT, points REAL);
CREATE TABLE season_driver_standing (year INTEGER, position_number INTEGER, driver_id TEXT);
CREATE TABLE driver (id TEXT PRIMARY KEY, name TEXT, last_name TEXT, abbreviation TEXT);
CREATE TABLE constructor (id TEXT PRIMARY KEY, name TEXT);
"""
DRIVERS = [
    ("ver", "Max Verstappen", "Verstappen", "VER"),
    ("nor", "Lando Norris", "Norris", "NOR"),
    ("lec", "Charles Leclerc", "Leclerc", "LEC"),
]
TEAMS = [("red", "Red Bull"), ("mcl", "McLaren")]
CARS = {"ver": "red", "lec": "red", "nor": "mcl"}


def build(path: Path, rounds: list[dict], year: int = 2026, champion: str | None = None) -> Path:
    """Each round: ``results`` {driver: position or None} (empty if not run), ``points`` {driver: pts}, ``sprint`` flag."""
    return build_years(path, {year: (rounds, champion)})


def build_years(path: Path, seasons: dict[int, tuple[list[dict], str | None]]) -> Path:
    with closing(sqlite3.connect(path)) as conn:
        conn.executescript(_SCHEMA)
        conn.executemany("INSERT INTO driver VALUES (?, ?, ?, ?)", DRIVERS)
        conn.executemany("INSERT INTO constructor VALUES (?, ?)", TEAMS)
        for year, (rounds, champion) in seasons.items():
            for number, rnd in enumerate(rounds, start=1):
                _add_round(conn, year, number, rnd)
            if champion:
                conn.execute("INSERT INTO season_driver_standing VALUES (?, 1, ?)", (year, champion))
        conn.commit()
    return path


def _add_round(conn: sqlite3.Connection, year: int, number: int, rnd: dict) -> None:
    race_id = year * 100 + number
    conn.execute(
        "INSERT OR IGNORE INTO grand_prix VALUES (?, ?, ?)", (f"gp{number}", f"G{number:02d}", f"Grand Prix {number}")
    )
    sprint_date = "2026-01-01" if rnd.get("sprint") == "date" else None
    conn.execute("INSERT INTO race VALUES (?, ?, ?, ?, ?)", (race_id, year, number, f"gp{number}", sprint_date))
    if rnd.get("sprint") == "result":
        conn.execute("INSERT INTO race_data VALUES (?, 'SPRINT_RACE_RESULT', 'ver', 'red', 1)", (race_id,))
    for driver, position in rnd.get("results", {}).items():
        conn.execute(
            "INSERT INTO race_data VALUES (?, 'RACE_RESULT', ?, ?, ?)", (race_id, driver, CARS[driver], position)
        )
    team_points: dict[str, float] = {}
    for driver, points in rnd.get("points", {}).items():
        conn.execute("INSERT INTO race_driver_standing VALUES (?, ?, ?)", (race_id, driver, points))
        team_points[CARS[driver]] = team_points.get(CARS[driver], 0.0) + points
    conn.executemany(
        "INSERT INTO race_constructor_standing VALUES (?, ?, ?)", [(race_id, t, p) for t, p in team_points.items()]
    )


def points_after(*pairs: tuple[float, float, float]) -> list[dict]:
    """Rounds run so far, from (ver, nor, lec) points after each; every result is VER, NOR, LEC in that order."""
    return [
        {
            "results": {"ver": 1, "nor": 2, "lec": None if i == 1 else 3},
            "points": dict(zip(("ver", "nor", "lec"), p, strict=True)),
        }
        for i, p in enumerate(pairs)
    ]


@pytest.fixture
def point_f1db(tmp_path, monkeypatch):
    """Returns a function that builds a database from rounds and points ``f1db_source`` at it."""
    from app.data import f1db_source, title_odds

    def make(rounds: list[dict], **kwargs) -> Path:
        path = build(tmp_path / "title.db", rounds, **kwargs)
        monkeypatch.setattr(f1db_source, "DB_PATH", path)
        title_odds._cache.clear()
        return path

    yield make
    title_odds._cache.clear()
