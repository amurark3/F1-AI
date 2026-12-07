"""Fit and gate the season title-odds model: walk-forward over 2014-2025, written to ``models/season_odds.json``.

    cd backend
    .venv/bin/python -m scripts.fit_season_odds

For each test season from 2016 the best (form races, tau) is picked on the
seasons before it only, then scored on that season, so no season is tuned on
itself. The reported Brier (summed over drivers, averaged over rounds, lower is
better) is that held-out score, beside two baselines: the points leader wins,
and odds in proportion to points. The final parameters are fitted on every
complete season. The artifact is written only if the model beats both baselines;
otherwise the script prints the numbers and exits 1.
"""

from __future__ import annotations

import argparse
from contextlib import closing
from dataclasses import dataclass
from datetime import UTC, datetime
from itertools import product
from pathlib import Path
import sys
from typing import TYPE_CHECKING

import numpy as np

from app.data.f1db_source import connect
from app.data.title_odds import FIRST_SEASON, SEED_YEAR_STRIDE, Basis, round_inputs, simulate_round
from app.data.title_odds_source import History, Season, load_history, load_season
from app.ml.season_odds_artifact import Brier, SeasonOddsArtifact, save_artifact

if TYPE_CHECKING:
    from collections.abc import Mapping, Sequence
    import sqlite3

HISTORY_START = 2012
FIRST_TEST_SEASON = 2016
FORM_GRID = (6, 8, 10, 12)
TAU_GRID = (4.0, 6.0, 8.0, 12.0, 16.0, 20.0)
FIT_SIMULATIONS = 3_000
FINAL_SIMULATIONS = 10_000
#: The newest season the fit may learn from: later seasons are the ones the model serves.
LAST_FIT_SEASON = 2025
BRIER_DECIMALS = 4

Params = tuple[int, float]


@dataclass(frozen=True)
class Score:
    """Brier sums over the scored rounds of one season, for the model and both baselines."""

    model: float
    leader: float
    points: float
    rounds: int


def score_season(season: Season, history: History, params: Params, simulations: int) -> Score:
    """Score the odds after every round but the last, against the season's champion."""
    form_races, tau = params
    model = leader = points = 0.0
    last = len(season.rounds)
    scored = [r.number for r in season.rounds if r.done and r.number < last]
    for number in scored:
        inputs = round_inputs(Basis(season, history, "drivers"), number, form_races)
        truth = np.array([key == season.champion for key in inputs.entrants], float)
        odds = simulate_round(inputs, tau, (simulations, season.year * SEED_YEAR_STRIDE + number))
        top = np.zeros(len(truth))
        top[np.argmax(inputs.scenario.start_points)] = 1.0
        share = np.clip(inputs.scenario.start_points, 0, None)
        share = share / share.sum() if share.sum() else np.full(len(truth), 1 / len(truth))
        model += float(((odds - truth) ** 2).sum())
        leader += float(((top - truth) ** 2).sum())
        points += float(((share - truth) ** 2).sum())
    return Score(model, leader, points, len(scored))


def _pooled(scores: Mapping[int, Score], years: Sequence[int]) -> float:
    rounds = sum(scores[y].rounds for y in years)
    return sum(scores[y].model for y in years) / rounds


def best_params(table: Mapping[Params, Mapping[int, Score]], years: Sequence[int]) -> Params:
    """The grid point with the lowest pooled model Brier over ``years``."""
    return min(table, key=lambda p: _pooled(table[p], years))


def walk_forward(table: Mapping[Params, Mapping[int, Score]], years: Sequence[int]) -> list[dict]:
    """One row per test season: parameters picked on earlier seasons, and that season's mean Brier."""
    rows = []
    for year in (y for y in years if y >= FIRST_TEST_SEASON):
        params = best_params(table, [y for y in years if y < year])
        score = table[params][year]
        rows.append(
            {
                "season": year,
                "params": params,
                "model": score.model / score.rounds,
                "leader": score.leader / score.rounds,
                "points": score.points / score.rounds,
                "scores": score,
            }
        )
    return rows


def held_out(rows: Sequence[dict]) -> Brier:
    """Brier pooled over every held-out round."""
    rounds = sum(r["scores"].rounds for r in rows)
    return Brier(
        *(
            round(sum(r["scores"].__dict__[k] for r in rows) / rounds, BRIER_DECIMALS)
            for k in ("model", "leader", "points")
        )
    )


def fit(seasons: Sequence[Season], history: History, simulations: int, grid: Sequence[Params]) -> SeasonOddsArtifact:
    years = [s.year for s in seasons]
    table = {}
    for params in grid:
        print(f"scoring form_races={params[0]} tau={params[1]}", flush=True)
        table[params] = {s.year: score_season(s, history, params, simulations) for s in seasons}
    rows = walk_forward(table, years)
    for row in rows:
        print(
            "{season}  K={0} tau={1}  model {model:.3f}  leader {leader:.3f}  points {points:.3f}".format(
                *row["params"], **row
            )
        )
    chosen = best_params(table, years)
    return SeasonOddsArtifact(
        chosen[0],
        chosen[1],
        FINAL_SIMULATIONS,
        (rows[0]["season"], rows[-1]["season"]),
        held_out(rows),
        datetime.now(UTC).isoformat(timespec="seconds"),
    )


def complete_seasons(conn: sqlite3.Connection, last_year: int) -> list[Season]:
    """Seasons from 2014 whose every round is classified and whose champion is known."""
    seasons = (load_season(conn, y) for y in range(FIRST_SEASON, last_year + 1))
    return [s for s in seasons if s.rounds and all(r.done for r in s.rounds) and s.champion]


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--out", type=Path, default=Path("models"))
    parser.add_argument("--last-season", type=int, default=LAST_FIT_SEASON)
    parser.add_argument("--simulations", type=int, default=FIT_SIMULATIONS)
    args = parser.parse_args(argv)
    with closing(connect()) as conn:
        seasons = complete_seasons(conn, args.last_season)
        history = load_history(conn, HISTORY_START, args.last_season)
    artifact = fit(seasons, history, args.simulations, list(product(FORM_GRID, TAU_GRID)))
    print(artifact)
    if not artifact.passes_gate():
        print("GATE FAILED: the model does not beat both baselines; nothing written.", file=sys.stderr)
        return 1
    print(f"wrote {save_artifact(artifact, args.out)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
