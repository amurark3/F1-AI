"""Tests for scripts.fit_season_odds: walk-forward selection, held-out scoring, and the gate."""

from __future__ import annotations

from contextlib import closing
import dataclasses
import json

import pytest

from app.data.f1db_source import connect
from app.data.title_odds_source import load_history
from app.ml.season_odds_artifact import Brier
from scripts import fit_season_odds as fit
from tests.title_odds_support import build_years, points_after

pytestmark = pytest.mark.unit

FIRST, LAST = 2014, 2017  # one test season (2016) and one more (2017)


def _season_rounds() -> list[dict]:
    return [*points_after((25, 18, 15), (50, 36, 30), (75, 54, 45)), {}]


def _db(path):
    rounds = _season_rounds()
    # The last round has results so the season counts as complete.
    rounds[-1] = {"results": {"ver": 1, "nor": 2, "lec": 3}, "points": {"ver": 100, "nor": 72, "lec": 60}}
    return build_years(path, dict.fromkeys(range(FIRST, LAST + 1), (rounds, "ver")) | {2018: ([{}], None)})


@pytest.fixture
def seasons(tmp_path, monkeypatch):
    from app.data import f1db_source

    monkeypatch.setattr(f1db_source, "DB_PATH", _db(tmp_path / "fit.db"))
    with closing(connect()) as conn:
        return fit.complete_seasons(conn, 2018), load_history(conn, 2012, 2018)


def test_complete_seasons_skip_unfinished_and_unknown_champions(seasons):
    assert [s.year for s in seasons[0]] == [2014, 2015, 2016, 2017]


def test_score_season_scores_every_round_but_the_last(seasons):
    score = fit.score_season(seasons[0][2], seasons[1], (6, 8.0), 200)
    assert score.rounds == 3
    assert score.leader == 0  # the leader after every round is the champion
    assert score.points > 0
    assert score.model > 0


def test_a_season_with_no_points_still_scores_the_points_baseline(seasons):
    season = seasons[0][0]
    blank = fit.Season(
        season.year,
        tuple(dataclasses.replace(r, driver_points={}, team_points={}) for r in season.rounds),
        season.drivers,
        season.teams,
        "ver",
    )
    # Starting points are empty, so entrants are the racing drivers on zero each: an even share.
    assert fit.score_season(blank, seasons[1], (6, 8.0), 100).points == pytest.approx(3 * 2 / 3)


def _table():
    low, high = fit.Score(0.1, 0.5, 0.4, 2), fit.Score(0.9, 0.5, 0.4, 2)
    # (6, 4.0) is best everywhere except 2017, where the other point would have been.
    return {
        (6, 4.0): {2014: low, 2015: low, 2016: low, 2017: high},
        (8, 6.0): {2014: high, 2015: high, 2016: high, 2017: low},
    }


def test_walk_forward_picks_on_earlier_seasons_only():
    rows = fit.walk_forward(_table(), [2014, 2015, 2016, 2017])
    assert [(r["season"], r["params"]) for r in rows] == [(2016, (6, 4.0)), (2017, (6, 4.0))]
    assert rows[0]["model"] == pytest.approx(0.05)
    assert rows[1]["model"] == pytest.approx(0.45)


def test_held_out_pools_every_round_and_best_params_uses_all_years():
    rows = fit.walk_forward(_table(), [2014, 2015, 2016, 2017])
    assert fit.held_out(rows) == Brier(0.25, 0.25, 0.2)
    assert fit.best_params(_table(), [2014, 2015, 2016, 2017]) == (6, 4.0)


def test_fit_builds_an_artifact_from_the_walk_forward(seasons, capsys):
    artifact = fit.fit(seasons[0], seasons[1], 100, [(6, 8.0), (10, 12.0)])
    assert artifact.seasons == (2016, 2017)
    assert artifact.simulations == fit.FINAL_SIMULATIONS
    assert artifact.brier.leader == 0.0
    assert "scoring form_races=6 tau=8.0" in capsys.readouterr().out


def test_main_writes_the_artifact_when_the_gate_passes(seasons, tmp_path, monkeypatch, capsys):
    good = fit.SeasonOddsArtifact(10, 12.0, 10_000, (2016, 2025), Brier(0.3, 0.5, 0.4), "now")
    monkeypatch.setattr(fit, "fit", lambda *a: good)
    assert fit.main(["--out", str(tmp_path / "out"), "--last-season", "2018"]) == 0
    assert json.loads((tmp_path / "out" / "season_odds.json").read_text())["tau"] == 12.0
    assert "wrote" in capsys.readouterr().out


def test_main_refuses_to_write_when_the_gate_fails(seasons, tmp_path, monkeypatch, capsys):
    bad = fit.SeasonOddsArtifact(10, 12.0, 10_000, (2016, 2025), Brier(0.6, 0.5, 0.4), "now")
    monkeypatch.setattr(fit, "fit", lambda *a: bad)
    assert fit.main(["--out", str(tmp_path / "out")]) == 1
    assert not (tmp_path / "out").exists()
    assert "GATE FAILED" in capsys.readouterr().err
