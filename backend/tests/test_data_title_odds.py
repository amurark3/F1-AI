"""Tests for app.data.title_odds_source and app.data.title_odds over a tiny real SQLite f1db."""

from __future__ import annotations

from contextlib import closing

import pytest

from app.data import title_odds as to
from app.data.f1db_source import connect
from app.data.title_odds_source import load_history, load_season
from app.ml.season_odds_artifact import Brier, SeasonOddsArtifact
from tests.title_odds_support import points_after

pytestmark = pytest.mark.unit

GOOD = SeasonOddsArtifact(10, 12.0, 300, (2016, 2025), Brier(0.3, 0.5, 0.4), "2026-12-06T00:00:00+00:00")
OPEN = [*points_after((25, 18, 15), (50, 36, 30)), {"sprint": "date"}, {"sprint": "result"}, {}]


@pytest.fixture(autouse=True)
def _model(monkeypatch):
    monkeypatch.setattr(to, "load_artifact", lambda: GOOD)
    monkeypatch.setattr(to, "EARLIER_ROUND_SIMULATIONS", 200)


def test_season_reads_rounds_sprints_results_and_champion(point_f1db):
    point_f1db(OPEN, champion="ver")
    with closing(connect()) as conn:
        season = load_season(conn, 2026)
    assert [r.code for r in season.rounds] == ["G01", "G02", "G03", "G04", "G05"]
    assert [r.sprint for r in season.rounds] == [False, False, True, True, False]
    assert [r.done for r in season.rounds] == [True, True, False, False, False]
    assert season.rounds[0].results[2].position == 3
    assert season.rounds[1].results[2].position is None
    assert season.rounds[1].driver_points["nor"] == 36
    assert season.rounds[1].team_points["red"] == 80
    assert season.champion == "ver"
    assert season.drivers["nor"].code == "NOR"
    assert season.teams["mcl"] == "McLaren"


def test_history_returns_the_last_positions_up_to_a_round(point_f1db):
    point_f1db(OPEN)
    with closing(connect()) as conn:
        history = load_history(conn, 2024, 2026)
    assert history.last("lec", 2026, 2, 5) == [3, None]
    assert history.last("lec", 2026, 1, 5) == [3]
    assert history.last("lec", 2026, 2, 1) == [None]
    assert history.last("nobody", 2026, 2, 5) == []


def test_round_inputs_carry_points_wins_field_and_remaining_events(point_f1db):
    point_f1db(OPEN)
    with closing(connect()) as conn:
        season, history = load_season(conn, 2026), load_history(conn, 2024, 2026)
    inputs = to.round_inputs(to.Basis(season, history, "drivers"), 2, 10)
    assert inputs.entrants == ("lec", "nor", "ver")
    assert inputs.scenario.start_points.tolist() == [30, 36, 50]
    assert inputs.scenario.start_wins.tolist() == [0, 0, 2]
    assert len(inputs.scenario.field.scores) == 3
    assert len(inputs.scenario.tables) == 5  # three Grands Prix and two sprints left
    teams = to.round_inputs(to.Basis(season, history, "constructors"), 2, 10)
    assert teams.entrants == ("mcl", "red")
    assert teams.scenario.start_points.tolist() == [36, 80]
    assert teams.scenario.field.entrant.tolist() == [1, 0, 1]


def test_open_season_lists_every_round_so_far_with_odds_that_sum_to_one(point_f1db):
    point_f1db(OPEN)
    result = to.get_title_odds(2026, "drivers")
    assert result["available"]
    assert result["reason"] is None
    assert result["decided"] is None
    assert result["model"] == {
        "form_races": 10,
        "tau": 12.0,
        "simulations": 300,
        "backtest": {"model": 0.3, "leader": 0.5, "points": 0.4, "seasons": [2016, 2025]},
    }
    assert [r["round"] for r in result["rounds"]] == [1, 2]
    assert not result["rounds"][1]["decided"]
    odds = result["rounds"][1]["odds"]
    assert odds == sorted(odds, key=lambda o: -o["pct"])
    assert sum(o["pct"] for o in odds) == pytest.approx(100, abs=1.0)
    assert all(0 < o["pct"] <= 99.9 for o in odds)
    assert odds[0]["entrant"] == {
        "id": "ver",
        "name": "Max Verstappen",
        "last_name": "Verstappen",
        "code": "VER",
        "team_id": "red",
        "team_name": "Red Bull",
    }
    assert odds[0]["points"] == 50


def test_same_database_gives_the_same_odds_and_the_answer_is_cached(point_f1db, monkeypatch):
    point_f1db(OPEN)
    first = to.get_title_odds(2026, "drivers")
    assert to.get_title_odds(2026, "drivers") is first
    to._cache.clear()
    assert to.get_title_odds(2026, "drivers") == first


def test_constructors_entrants_have_only_id_and_name(point_f1db):
    point_f1db(OPEN)
    odds = to.get_title_odds(2026, "constructors")["rounds"][1]["odds"]
    assert odds[0]["entrant"] == {"id": "red", "name": "Red Bull"}
    assert odds[0]["points"] == 80


def test_a_decided_round_and_every_later_one_read_one_hundred_percent_without_simulating(point_f1db, monkeypatch):
    rounds = [*points_after((100, 0, 0), (125, 18, 0)), {}, {}]  # 50 left at most after round 2; 75 after round 1
    point_f1db(rounds)
    monkeypatch.setattr(to, "simulate_round", lambda *a, **k: pytest.fail("a decided round is not simulated"))
    result = to.get_title_odds(2026, "drivers")
    assert result["decided"]["round"] == 1
    assert result["decided"]["entrant"]["id"] == "ver"
    for rnd in result["rounds"]:
        assert rnd["decided"]
        assert [o["pct"] for o in rnd["odds"]] == [100.0]
    assert result["rounds"][1]["odds"][0]["points"] == 125


def test_a_constructors_title_can_be_decided_too(point_f1db):
    point_f1db([*points_after((100, 0, 0)), {}])
    assert to.get_title_odds(2026, "constructors")["decided"]["entrant"] == {"id": "red", "name": "Red Bull"}


def test_a_driver_who_stopped_racing_keeps_their_points_but_not_a_chance(point_f1db):
    # LEC is classified in round 1 only; in round 2 only VER and NOR race.
    rounds = points_after((25, 18, 15), (50, 36, 15))
    rounds[1]["results"] = {"ver": 1, "nor": 2}
    point_f1db([*rounds, {}, {}])
    odds = to.get_title_odds(2026, "drivers")["rounds"][1]["odds"]
    assert "lec" not in [o["entrant"]["id"] for o in odds]


def test_odds_start_after_round_one(point_f1db):
    point_f1db([{}, {}])
    result = to.get_title_odds(2026, "drivers")
    assert not result["available"]
    assert result["rounds"] == []
    assert "round 1" in result["reason"]


def test_a_missing_artifact_and_a_failed_gate_serve_nothing(point_f1db, monkeypatch):
    point_f1db(OPEN)
    monkeypatch.setattr(to, "load_artifact", lambda: None)
    assert "not been fitted" in to.get_title_odds(2026, "drivers")["reason"]
    worse = SeasonOddsArtifact(10, 12.0, 300, (2016, 2025), Brier(0.6, 0.5, 0.4), "x")
    monkeypatch.setattr(to, "load_artifact", lambda: worse)
    failed = to.get_title_odds(2026, "drivers")
    assert not failed["available"]
    assert failed["rounds"] == []
    assert "baselines" in failed["reason"]


def test_seasons_before_the_backtest_are_not_modelled(point_f1db):
    point_f1db(OPEN)
    assert not to.get_title_odds(2013, "drivers")["available"]


def test_unknown_people_fall_back_to_their_ids(point_f1db):
    point_f1db(OPEN)
    with closing(connect()) as conn:
        season = load_season(conn, 2026)
    assert to._entrant(season, "drivers", "ghost", {})["name"] == "ghost"
    assert to._name(season, "constructors", "ghost") == "ghost"
