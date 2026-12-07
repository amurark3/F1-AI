"""Title odds for ``/api/standings/{year}/title-odds``: the season-odds model run after every round.

The model is ``app.ml.season_odds`` with the parameters in ``models/season_odds.json``;
it is served only while that artifact exists and beat both baselines in its
walk-forward backtest. Once ``app.data.title_rule`` says no rival can catch the
leader, that round and every later one read 100 % for the leader without a simulation.
"""

from __future__ import annotations

from contextlib import closing
from dataclasses import dataclass
from typing import TYPE_CHECKING, Literal

import numpy as np

from app.data.f1db_source import connect, installed_version
from app.data.standings_table import Standing, ranked
from app.data.title_odds_source import History, Season, load_history, load_season
from app.data.title_rule import CONSTRUCTORS, DRIVERS, Remaining, decided
from app.ml import season_odds as model
from app.ml.season_odds_artifact import SeasonOddsArtifact, load_artifact

if TYPE_CHECKING:
    from app.data.title_odds_source import Round

Kind = Literal["drivers", "constructors"]

#: The backtest starts here; earlier seasons scored differently and are not modelled.
FIRST_SEASON = 2014
HISTORY_SEASONS = 2
EARLIER_ROUND_SIMULATIONS = 4_000
SEED_YEAR_STRIDE = 100
CERTAIN = 100.0
ALMOST_CERTAIN = 99.9
PCT_DECIMALS = 1

_cache: dict[tuple[str | None, str], dict] = {}


def _key(year: int, kind: str) -> tuple[str | None, str]:
    return (installed_version(), f"title-odds:{year}:{kind}")


@dataclass(frozen=True)
class Basis:
    """What a title-odds read runs on: a season, drivers' history, and whose title it is."""

    season: Season
    history: History
    kind: Kind


@dataclass(frozen=True)
class RoundInputs:
    entrants: tuple[str, ...]
    scenario: model.Scenario


def _owner(kind: Kind, driver_id: str, team_id: str) -> str:
    return driver_id if kind == "drivers" else team_id


def _wins_through(season: Season, number: int, kind: Kind) -> dict[str, int]:
    wins: dict[str, int] = {}
    for rnd in season.rounds[:number]:
        for result in rnd.results:
            if result.position == 1:
                key = _owner(kind, result.driver_id, result.team_id)
                wins[key] = wins.get(key, 0) + 1
    return wins


def _events_left(season: Season, number: int) -> tuple[np.ndarray, ...]:
    grand_prix, sprint = model.points_table(False, season.year), model.points_table(True, season.year)
    return tuple(
        table for later in season.rounds[number:] for table in (grand_prix, *([sprint] if later.sprint else []))
    )


def round_inputs(basis: Basis, number: int, form_races: int) -> RoundInputs:
    """Everything the simulation needs after round ``number``: the table, who races on, what is left."""
    season, kind = basis.season, basis.kind
    rnd = season.rounds[number - 1]
    points = rnd.driver_points if kind == "drivers" else rnd.team_points
    racing = [(r, _owner(kind, r.driver_id, r.team_id)) for r in rnd.results]
    entrants = tuple(sorted({*points, *(key for _, key in racing)}))
    index = {key: i for i, key in enumerate(entrants)}
    forms = [
        model.form(basis.history.last(r.driver_id, season.year, number, form_races), form_races) for r, _ in racing
    ]
    wins = _wins_through(season, number, kind)
    field = model.Field(
        np.array([f[0] for f in forms]), np.array([f[1] for f in forms]), np.array([index[k] for _, k in racing])
    )
    scenario = model.Scenario(
        np.array([points.get(key, 0.0) for key in entrants]),
        np.array([float(wins.get(key, 0)) for key in entrants]),
        field,
        _events_left(season, number),
    )
    return RoundInputs(entrants, scenario)


def simulate_round(inputs: RoundInputs, tau: float, draws: tuple[int, int]) -> np.ndarray:
    return model.title_odds(inputs.scenario, tau, draws)


def _standings(season: Season, number: int, kind: Kind) -> tuple[Standing, ...]:
    rnd = season.rounds[number - 1]
    points = rnd.driver_points if kind == "drivers" else rnd.team_points
    finishes: dict[str, list[int]] = {}
    for done in season.rounds[:number]:
        for r in done.results:
            if r.position is not None:
                finishes.setdefault(_owner(kind, r.driver_id, r.team_id), []).append(r.position)
    return ranked(
        Standing(key, _name(season, kind, key), key, pts, tuple(finishes.get(key, ()))) for key, pts in points.items()
    )


def _name(season: Season, kind: Kind, key: str) -> str:
    if kind == "drivers":
        return season.drivers[key].name if key in season.drivers else key
    return season.teams.get(key, key)


def decided_round(season: Season, kind: Kind) -> tuple[int, str] | None:
    """(first round after which no rival can catch the leader, that leader's id), or None."""
    scoring = DRIVERS if kind == "drivers" else CONSTRUCTORS
    for rnd in (r for r in season.rounds if r.done):
        later = season.rounds[rnd.number :]
        remaining = Remaining(len(later), sum(r.sprint for r in later))
        table = _standings(season, rnd.number, kind)
        if decided(table, remaining, scoring):
            return rnd.number, table[0].key
    return None


def _teams_of(season: Season) -> dict[str, str]:
    """Each driver's team in their latest classified round."""
    return {r.driver_id: r.team_id for rnd in season.rounds for r in rnd.results}


def _entrant(season: Season, kind: Kind, key: str, teams: dict[str, str]) -> dict:
    if kind == "constructors":
        return {"id": key, "name": _name(season, kind, key)}
    person = season.drivers.get(key)
    team_id = teams.get(key)
    return {
        "id": key,
        "name": person.name if person else key,
        "last_name": person.last_name if person else key,
        "code": person.code if person else None,
        "team_id": team_id,
        "team_name": season.teams.get(team_id) if team_id else None,
    }


def _pct(chance: float) -> float:
    return min(round(chance * 100, PCT_DECIMALS), ALMOST_CERTAIN)


@dataclass(frozen=True)
class Context:
    basis: Basis
    artifact: SeasonOddsArtifact
    latest: int
    #: (first decided round, its leader), or None while the title is open.
    verdict: tuple[int, str] | None
    teams: dict[str, str]


def _round_odds(ctx: Context, rnd: Round) -> list[tuple[str, float, float]]:
    """(entrant, chance 0-1, points) for entrants with a chance, highest first."""
    inputs = round_inputs(ctx.basis, rnd.number, ctx.artifact.form_races)
    n = ctx.artifact.simulations if rnd.number == ctx.latest else EARLIER_ROUND_SIMULATIONS
    chance = simulate_round(inputs, ctx.artifact.tau, (n, ctx.basis.season.year * SEED_YEAR_STRIDE + rnd.number))
    points = inputs.scenario.start_points
    rows = [(key, float(c), float(p)) for key, c, p in zip(inputs.entrants, chance, points, strict=True) if c > 0]
    return sorted(rows, key=lambda row: (-row[1], row[0]))


def _round_payload(ctx: Context, rnd: Round) -> dict:
    season, kind = ctx.basis.season, ctx.basis.kind
    is_decided = ctx.verdict is not None and rnd.number >= ctx.verdict[0]
    if ctx.verdict is not None and is_decided:
        points = rnd.driver_points if kind == "drivers" else rnd.team_points
        rows = [(ctx.verdict[1], 1.0, points.get(ctx.verdict[1], 0.0))]
    else:
        rows = _round_odds(ctx, rnd)
    odds = [
        {
            "entrant": _entrant(season, kind, key, ctx.teams),
            "pct": CERTAIN if is_decided else _pct(chance),
            "points": points,
        }
        for key, chance, points in rows
    ]
    return {"round": rnd.number, "code": rnd.code, "decided": is_decided, "odds": odds}


def unavailable(year: int, kind: str, reason: str) -> dict:
    return {
        "year": year,
        "kind": kind,
        "available": False,
        "reason": reason,
        "model": None,
        "decided": None,
        "rounds": [],
    }


def _model_block(artifact: SeasonOddsArtifact) -> dict:
    return {
        "form_races": artifact.form_races,
        "tau": artifact.tau,
        "simulations": artifact.simulations,
        "backtest": {**_brier(artifact), "seasons": list(artifact.seasons)},
    }


def _brier(artifact: SeasonOddsArtifact) -> dict:
    return {k: round(getattr(artifact.brier, k), 3) for k in ("model", "leader", "points")}


def _compute(year: int, kind: Kind, artifact: SeasonOddsArtifact) -> dict:
    with closing(connect()) as conn:
        season = load_season(conn, year)
        history = load_history(conn, year - HISTORY_SEASONS, year)
    done = [r for r in season.rounds if r.done]
    if not done:
        return unavailable(year, kind, "Odds start after round 1.")
    verdict = decided_round(season, kind)
    teams = _teams_of(season)
    ctx = Context(Basis(season, history, kind), artifact, done[-1].number, verdict, teams)
    rounds = [_round_payload(ctx, r) for r in done]
    return {
        "year": year,
        "kind": kind,
        "available": True,
        "reason": None,
        "model": _model_block(artifact),
        "decided": None
        if verdict is None
        else {"round": verdict[0], "entrant": _entrant(season, kind, verdict[1], teams)},
        "rounds": rounds,
    }


def get_title_odds(year: int, kind: Kind) -> dict:
    """The odds after every round so far, or ``available: false`` with the reason."""
    artifact = load_artifact()
    if artifact is None:
        return unavailable(year, kind, "The title-odds model has not been fitted yet.")
    if not artifact.passes_gate():
        return unavailable(year, kind, "The title-odds model does not beat the simple baselines, so it is not shown.")
    if year < FIRST_SEASON:
        return unavailable(year, kind, f"Title odds cover {FIRST_SEASON} onward.")
    key = _key(year, kind)
    if key not in _cache:
        result = _compute(year, kind, artifact)
        if not result["available"]:
            return result
        _cache[key] = result
    return _cache[key]
