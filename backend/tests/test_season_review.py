"""Tests for app.data.season_review: awards, results grid and teammate battles over f1db.

Runs against a real seeded SQLite f1db so the SQL is exercised. Season 2030 has four
rounds with the fourth unrun, and covers ties, DNF/DNS/NC text, a pit-lane start,
pole from ``race_pole_position`` (not qualifying P1), a three-driver team, a
one-driver team and a shared drive. Season 2031 has nobody classified in every race.
"""

from __future__ import annotations

from contextlib import closing
import sqlite3
from typing import TYPE_CHECKING

import pytest

from app.data import champions, f1db_source, season_review
from tests.f1db_fixture import build_f1db

if TYPE_CHECKING:
    from pathlib import Path

DRIVERS = ["A", "B", "C", "D", "E", "F"]
# round, driver, team, position, text, points, pole, grid, grid_text, gained, quali, display_order
R = [
    (1, "A", "red", 1, "1", 25, 1, 2, "2", 1, 2, 1),
    (1, "B", "red", 2, "2", 18, 0, 1, "1", -1, 1, 2),
    (1, "D", "blue", 3, "3", 15, 0, 3, "3", 0, 3, 3),
    (1, "E", "green", 4, "4", 12, 0, 4, "4", 0, 4, 4),
    (1, "F", "green", None, "DNF", 0, 0, 5, "5", None, 5, 5),
    (2, "A", "red", 1, "1", 25, 0, 1, "1", 0, 1, 1),
    (2, "B", "red", 2, "2", 18, 1, 2, "2", 0, 2, 2),
    (2, "D", "blue", 3, "3", 15, 0, 3, "3", 0, 3, 3),
    (2, "E", "green", 4, "4", 12, 0, 4, "4", 0, 4, 4),
    (2, "F", "green", None, "DNS", 0, 0, None, None, None, None, 5),
    (2, "E", "blue", 7, "7", 0, 0, 9, "9", 2, 9, 9),  # shared drive, ignored
    (3, "B", "red", 1, "1", 25, 0, None, "PL", 15, 2, 1),
    (3, "C", "red", 2, "2", 18, 0, 4, "4", 2, 4, 2),
    (3, "E", "green", 3, "3", 15, 1, 5, "5", 2, 1, 3),
    (3, "F", "green", 4, "4", 12, 0, 6, "6", 0, 5, 4),
    (3, "D", "blue", None, "NC", 0, 0, 7, "7", None, 7, 5),
]


def _seed(conn: sqlite3.Connection, year: int, rows: list[tuple], rounds: int) -> None:
    conn.execute("INSERT INTO season (year) VALUES (?)", (year,))
    conn.execute(
        "INSERT OR IGNORE INTO grand_prix (id, name, full_name, abbreviation) VALUES ('gp', 'GP', 'Test Grand Prix', 'TST')"
    )
    for rnd in range(1, rounds + 1):
        conn.execute(
            "INSERT INTO race (id, year, round, grand_prix_id) VALUES (?, ?, ?, 'gp')", (year * 10 + rnd, year, rnd)
        )
    for did in DRIVERS:
        conn.execute(
            "INSERT OR IGNORE INTO driver (id, name, last_name, abbreviation) VALUES (?, ?, ?, ?)",
            (did, f"Driver {did}", f"Last{did}", f"D{did}"),
        )
    for team in ("red", "green", "blue"):
        conn.execute("INSERT OR IGNORE INTO constructor (id, name) VALUES (?, ?)", (team, team.title()))
    conn.executemany(
        """INSERT INTO race_data (race_id, type, driver_id, constructor_id, position_number, position_text,
               race_points, race_pole_position, race_grid_position_number, race_grid_position_text,
               race_positions_gained, race_qualification_position_number, position_display_order)
           VALUES (?, 'RACE_RESULT', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        [(year * 10 + r[0], *r[1:]) for r in rows],
    )


def _standings(conn: sqlite3.Connection, year: int, drivers: list, teams: list) -> None:
    conn.executemany(
        "INSERT INTO season_driver_standing (year, position_display_order, position_number, driver_id, points) VALUES (?,?,?,?,?)",
        [(year, i, i, d, p) for i, (d, p) in enumerate(drivers, 1)],
    )
    conn.executemany(
        "INSERT INTO season_constructor_standing (year, position_display_order, position_number, constructor_id, points) VALUES (?,?,?,?,?)",
        [(year, i, i, t, p) for i, (t, p) in enumerate(teams, 1)],
    )


@pytest.fixture(autouse=True)
def _clear_cache():
    champions._cache.clear()
    yield
    champions._cache.clear()


@pytest.fixture
def review_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    path = build_f1db(tmp_path / "review.db", seed=False)
    with closing(sqlite3.connect(path)) as conn:
        for table in ("season_driver_standing", "season_constructor_standing"):
            conn.execute(f"ALTER TABLE {table} ADD COLUMN position_display_order INTEGER")
        conn.execute("ALTER TABLE grand_prix ADD COLUMN abbreviation TEXT")
        conn.execute("ALTER TABLE race_data ADD COLUMN race_pole_position INTEGER")
        conn.execute("ALTER TABLE race_data ADD COLUMN race_grid_position_text TEXT")
        conn.execute("ALTER TABLE race_data ADD COLUMN race_qualification_position_number INTEGER")
        _seed(conn, 2030, R, rounds=4)
        _standings(
            conn,
            2030,
            [("A", 50), ("B", 61), ("E", 39), ("D", 30), ("C", 18), ("F", 12)],
            [("red", 120), ("green", 51), ("blue", 30)],
        )
        # 2031: nobody is classified in every race; D drove one round only, so has 1 classified of 2
        _seed(
            conn,
            2031,
            [
                (1, "A", "red", 1, "1", 25, 1, 1, "1", 0, 1, 1),
                (1, "B", "red", None, "DNF", 0, 0, 2, "2", None, 2, 2),
                (2, "A", "red", None, "DNF", 0, 0, 1, "1", None, 1, 1),
                (2, "B", "red", 1, "1", 25, 1, 2, "2", 0, 2, 2),
            ],
            rounds=2,
        )
        conn.execute("INSERT INTO season (year) VALUES (2032)")
        conn.commit()
    monkeypatch.setattr(f1db_source, "DB_PATH", path)
    return path


def _award(payload: dict, award_id: str) -> dict:
    return next(a for a in payload["awards"] if a["id"] == award_id)


def _ids(award: dict) -> list[str]:
    return [w["driver_id"] for w in award["winners"]]


@pytest.mark.unit
def test_awards_header_marks_an_unrun_round_as_provisional(review_db):
    body = season_review.get_awards(2030)
    assert (body["year"], body["rounds_run"], body["rounds_total"], body["provisional"]) == (2030, 3, 4, True)
    assert [a["id"] for a in body["awards"]] == [
        "wins",
        "poles",
        "podiums",
        "points_finishes",
        "places_gained",
        "average_finish",
        "classified_every_race",
        "retirements",
    ]


@pytest.mark.unit
def test_wins_podiums_and_driver_shape(review_db):
    body = season_review.get_awards(2030)
    wins = _award(body, "wins")
    assert (wins["value"], wins["unit"], wins["label"], wins["note"]) == (2, "wins", "Most wins", None)
    assert _ids(wins) == ["A"]
    assert wins["winners"][0] == {
        "driver_id": "A",
        "name": "Driver A",
        "last_name": "LastA",
        "code": "DA",
        "team_id": "red",
        "team_name": "Red",
    }
    assert wins["next"]["value"] == 1
    assert wins["next"]["driver"]["driver_id"] == "B"
    podiums = _award(body, "podiums")
    assert (_ids(podiums), podiums["value"], podiums["next"]["value"]) == (["B"], 3, 2)


@pytest.mark.unit
def test_poles_come_from_the_pole_flag_and_ties_are_shared(review_db):
    poles = _award(season_review.get_awards(2030), "poles")
    # R1 A (quali P2), R2 B (quali P2), R3 E (quali P1); qualifying P1 in R1/R2 was B/A
    assert _ids(poles) == ["A", "B", "E"]
    assert poles["value"] == 1
    assert poles["next"] is None


@pytest.mark.unit
def test_points_finishes_tie_and_unit(review_db):
    pf = _award(season_review.get_awards(2030), "points_finishes")
    assert (_ids(pf), pf["value"], pf["unit"]) == (["B", "E"], 3, "of 3")
    assert pf["next"]["value"] == 2


@pytest.mark.unit
def test_places_gained_skips_pit_lane_start_and_unclassified(review_db):
    pg = _award(season_review.get_awards(2030), "places_gained")
    # B's +15 from the pit lane is excluded; C and E gained 2 each
    assert _ids(pg) == ["E", "C"]
    assert pg["value"] == 2
    assert pg["next"]["driver"]["driver_id"] == "A"
    assert pg["next"]["value"] == 1
    assert pg["note"] == "grid to flag · classified finishes from a grid slot"


@pytest.mark.unit
def test_average_finish_needs_half_the_rounds_and_rounds_to_one_dp(review_db):
    avg = _award(season_review.get_awards(2030), "average_finish")
    assert (_ids(avg), avg["value"], avg["unit"]) == (["A"], 1.0, "avg")
    # C classified once, so is excluded
    assert avg["next"]["driver"]["driver_id"] == "B"
    assert avg["next"]["value"] == 1.7


@pytest.mark.unit
def test_classified_every_race_and_retirements(review_db):
    body = season_review.get_awards(2030)
    every = _award(body, "classified_every_race")
    assert (_ids(every), every["value"], every["unit"]) == (["B", "E"], 3, "of 3")
    ret = _award(body, "retirements")
    # F: DNF + DNS, D: NC
    assert (_ids(ret), ret["value"], ret["next"]["value"]) == (["F"], 2, 1)
    assert ret["note"] == "DNF, DNS or not classified"


@pytest.mark.unit
def test_award_without_a_qualifier_is_omitted(review_db):
    body = season_review.get_awards(2031)
    ids = [a["id"] for a in body["awards"]]
    assert "classified_every_race" not in ids
    assert body["provisional"] is False
    assert _ids(_award(body, "wins")) == ["A", "B"]


@pytest.mark.unit
def test_unknown_season_reports_an_error_and_an_empty_season_has_no_awards(review_db):
    assert "error" in season_review.get_awards(1900)
    assert season_review.get_awards(2032)["awards"] == []
    assert season_review.get_results_grid(2032)["drivers"] == []
    assert season_review.get_teammates(2032)["teams"] == []


@pytest.mark.unit
def test_results_are_cached_per_year(review_db):
    assert season_review.get_awards(2030) is season_review.get_awards(2030)


@pytest.mark.unit
def test_results_grid_labels_special_states_and_unrun_rounds(review_db):
    grid = season_review.get_results_grid(2030)
    assert grid["rounds"][0] == {"round": 1, "code": "TST", "name": "Test Grand Prix", "run": True}
    assert [r["run"] for r in grid["rounds"]] == [True, True, True, False]
    assert [d["driver"]["driver_id"] for d in grid["drivers"]] == ["A", "B", "E", "D", "C", "F"]
    by_id = {d["driver"]["driver_id"]: d for d in grid["drivers"]}
    assert (by_id["A"]["position"], by_id["A"]["points"]) == (1, 50)
    assert [r["round"] for r in by_id["A"]["results"]] == [1, 2]  # R3: did not take part
    f = by_id["F"]["results"]
    assert [(r["position"], r["text"]) for r in f] == [(None, "DNF"), (None, "DNS"), (4, "4")]
    assert by_id["D"]["results"][2]["text"] == "NC"
    # the shared-drive row (lowest display order wins) is dropped
    assert by_id["E"]["results"][1] == {"round": 2, "position": 4, "text": "4", "points": 12, "team_id": "green"}
    assert by_id["C"]["driver"]["team_id"] == "red"


@pytest.mark.unit
def test_teammates_pair_the_drivers_who_shared_most_races(review_db):
    body = season_review.get_teammates(2030)
    assert body["provisional"] is True
    assert [t["team_id"] for t in body["teams"]] == ["red", "green"]  # blue has one driver: no card
    red = body["teams"][0]
    assert [d["driver_id"] for d in red["drivers"]] == ["A", "B"]
    assert [o["driver_id"] for o in red["others"]] == ["C"]
    assert (red["position"], red["shared_races"], red["team_name"]) == (1, 2, "Red")
    assert body["teams"][1]["team_name"] == "Green"
    assert red["others"][0]["team_name"] == "Red"
    assert red["qualifying"] == [1, 1]
    assert red["race"] == [2, 0]
    assert red["points"] == [50, 61]
    assert red["championship"] == [1, 2]
    assert (red["wins"], red["podiums"], red["poles"]) == ([2, 1], [2, 3], [1, 1])
    green = body["teams"][1]
    assert green["championship"] == [3, 6]
    assert (green["wins"], green["podiums"], green["poles"]) == ([0, 0], [1, 0], [1, 0])
    assert [d["driver_id"] for d in green["drivers"]] == ["E", "F"]
    assert green["race"] == [1, 0]
    assert green["qualifying"] == [2, 0]
    assert green["others"] == []


@pytest.mark.unit
def test_teammates_without_constructor_standings_use_driver_points(review_db):
    with closing(sqlite3.connect(review_db)) as conn:
        conn.execute("DELETE FROM season_constructor_standing")
        conn.commit()
    body = season_review.get_teammates(2030)
    assert [(t["team_id"], t["position"]) for t in body["teams"]] == [("red", None), ("green", None)]


@pytest.mark.unit
def test_grid_includes_a_driver_missing_from_the_standings(review_db):
    with closing(sqlite3.connect(review_db)) as conn:
        conn.execute("DELETE FROM season_driver_standing WHERE driver_id = 'C'")
        conn.commit()
    grid = season_review.get_results_grid(2030)
    last = grid["drivers"][-1]
    assert (last["driver"]["driver_id"], last["position"], last["points"]) == ("C", None, 0)
