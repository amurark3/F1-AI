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


# --- what-if -----------------------------------------------------------------------------------

from app.data import title_odds_what_if as wi  # noqa: E402


@pytest.fixture(autouse=True)
def _what_if_model(monkeypatch):
    monkeypatch.setattr(wi, "load_artifact", lambda: GOOD)
    wi._cache.clear()


def _what_if(driver="nor", finish="1", after_round=1, kind="drivers"):
    return wi.get_what_if(2026, kind, (after_round, driver, finish))


def test_what_if_before_is_the_served_round_odds_and_the_scenario_helps_the_driver(point_f1db):
    point_f1db(OPEN)
    served = {o["entrant"]["id"]: o["pct"] for o in to.get_title_odds(2026, "drivers")["rounds"][1]["odds"]}
    result = _what_if("lec", "1", after_round=2)
    before = {r["entrant"]["id"]: r["before"] for r in result["rows"]}
    assert before == {k: v for k, v in served.items() if k in before}
    assert result["rows"] == sorted(result["rows"], key=lambda r: -r["after"])
    assert result["fixed"]["finish"] == "P1"
    assert result["fixed"]["driver"]["id"] == "lec"
    assert result["at"] == {"round": 3, "code": "G03", "name": "Grand Prix 3", "sprint": True}
    assert [d["id"] for d in result["field"]] == ["ver", "nor", "lec"]
    assert result["actual"] is None
    assert result["simulations"] == 300
    lec = next(r for r in result["rows"] if r["entrant"]["id"] == "lec")
    assert lec["after"] >= lec["before"]


def test_what_if_reports_what_actually_happened_when_the_next_round_was_run(point_f1db):
    point_f1db(OPEN)
    result = _what_if("lec", "dnf", after_round=1)
    assert result["fixed"]["finish"] == "DNF"
    assert result["actual"]["result"] == "DNF"
    assert result["actual"]["driver_result"] == "DNF"
    served = to.get_title_odds(2026, "drivers")["rounds"][1]["odds"]
    assert result["actual"]["odds"] == [{"entrant": o["entrant"], "pct": o["pct"]} for o in served]
    assert result["simulations"] == 200
    assert _what_if("nor", "2", after_round=1)["actual"]["driver_result"] == "P2"


def test_what_if_constructors_have_team_entrants_and_driver_fixed_result(point_f1db):
    point_f1db(OPEN)
    result = _what_if("nor", "1", after_round=2, kind="constructors")
    assert result["rows"][0]["entrant"].keys() == {"id", "name"}
    assert result["fixed"]["driver"]["id"] == "nor"
    assert {r["entrant"]["id"] for r in result["rows"]} <= {"red", "mcl"}


@pytest.mark.parametrize(
    ("kwargs", "message"),
    [
        ({"after_round": 3}, "has been run"),
        ({"after_round": 9}, "has been run"),
        ({"driver": "nobody"}, "field of the next round"),
        ({"finish": "4"}, "1 to 3"),
        ({"finish": "0"}, "1 to 3"),
        ({"finish": "first"}, "1 to 3"),
    ],
)
def test_what_if_rejects_what_it_cannot_answer(point_f1db, kwargs, message):
    point_f1db(OPEN)
    with pytest.raises(wi.WhatIfError, match=message):
        _what_if(**{"after_round": 2, **kwargs})


def test_what_if_needs_a_round_before_the_last_one(point_f1db):
    point_f1db(points_after((25, 18, 15), (50, 36, 30)))
    with pytest.raises(wi.WhatIfError, match="before the last round"):
        _what_if(after_round=2)


def test_what_if_has_no_run_round_to_start_from_in_a_new_season(point_f1db):
    point_f1db([{}, {}])
    with pytest.raises(wi.WhatIfError, match="has been run"):
        _what_if(after_round=1)


def test_what_if_after_the_decided_round_says_why_without_simulating(point_f1db, monkeypatch):
    point_f1db([*points_after((100, 0, 0), (125, 18, 0)), {}, {}])
    monkeypatch.setattr(wi, "simulate_round", lambda *a, **k: pytest.fail("not simulated"))
    result = _what_if(after_round=1)
    assert result["available"] is False
    assert "decided" in result["reason"]


def test_what_if_is_cached_per_request_and_evicts_the_oldest(point_f1db, monkeypatch):
    point_f1db(OPEN)
    first = _what_if("nor", "1", after_round=2)
    assert _what_if("nor", "1", after_round=2) is first
    assert _what_if("nor", "DNF", after_round=2) is not first
    monkeypatch.setattr(wi, "CACHE_SIZE", 1)
    _what_if("ver", "1", after_round=2)
    assert len(wi._cache) == 1


def test_what_if_model_and_year_guards(point_f1db, monkeypatch):
    point_f1db(OPEN)
    assert wi.get_what_if(2010, "drivers", (1, "nor", "1"))["available"] is False
    monkeypatch.setattr(wi, "load_artifact", lambda: None)
    assert "not been fitted" in _what_if()["reason"]
    monkeypatch.setattr(
        wi, "load_artifact", lambda: SeasonOddsArtifact(10, 12.0, 300, (2016,), Brier(0.9, 0.5, 0.4), "x")
    )
    assert "baselines" in _what_if()["reason"]
