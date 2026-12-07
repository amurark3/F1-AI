"""Title-odds what-if for ``/api/standings/{year}/title-odds/what-if``.

One driver's result in the Grand Prix after ``after_round`` is fixed (a place, or a retirement); the
sprint of that weekend and every later event are simulated as usual. The draws and seed are those of
the served odds for ``after_round``, so "before" is exactly the served figure and every difference is
the scenario's, not noise.
"""

from __future__ import annotations

from collections import OrderedDict
from contextlib import closing
import dataclasses
from typing import TYPE_CHECKING

from app.data import title_odds as base
from app.data.f1db_source import connect, installed_version
from app.data.title_odds import (
    FIRST_SEASON,
    SEED_YEAR_STRIDE,
    Basis,
    Context,
    Kind,
    _entrant,
    _pct,
    _round_payload,
    _teams_of,
    decided_round,
    round_inputs,
    simulate_round,
    unavailable,
)
from app.data.title_odds_source import load_history, load_season
from app.ml.season_odds import FixedResult
from app.ml.season_odds_artifact import load_artifact

if TYPE_CHECKING:
    from app.data.title_odds import RoundInputs
    from app.ml.season_odds_artifact import SeasonOddsArtifact

CACHE_SIZE = 256
DNF = "dnf"
HISTORY_SEASONS = 2

_cache: OrderedDict[tuple, dict] = OrderedDict()


class WhatIfError(ValueError):
    """A request the scenario cannot answer; the message is safe to show."""


def _label(finish: int | None) -> str:
    return "DNF" if finish is None else f"P{finish}"


def _parse_finish(finish: str, size: int) -> int | None:
    if finish.lower() == DNF:
        return None
    if not finish.isdecimal() or not 1 <= int(finish) <= size:
        raise WhatIfError(f"finish must be 1 to {size} or dnf.")
    return int(finish)


def _picker(ctx: Context, after_round: int) -> list[str]:
    """Drivers that can be fixed: in the next round's classification if run, else the latest field."""
    rounds = ctx.basis.season.rounds
    source = rounds[after_round] if rounds[after_round].done else rounds[after_round - 1]
    cars = {r.driver_id for r in rounds[after_round - 1].results}
    points = rounds[after_round - 1].driver_points
    ids = [r.driver_id for r in source.results if r.driver_id in cars]
    return sorted(ids, key=lambda key: (-points.get(key, 0.0), key))


def _simulations(ctx: Context, after_round: int) -> int:
    """As many draws as the served odds for this round used."""
    return ctx.artifact.simulations if after_round == ctx.latest else base.EARLIER_ROUND_SIMULATIONS


def _scenario_odds(inputs: RoundInputs, ctx: Context, after_round: int, fixed: FixedResult | None) -> dict[str, float]:
    n = _simulations(ctx, after_round)
    draws = (n, ctx.basis.season.year * SEED_YEAR_STRIDE + after_round)
    scenario = dataclasses.replace(inputs.scenario, fixed=fixed)
    chance = simulate_round(dataclasses.replace(inputs, scenario=scenario), ctx.artifact.tau, draws)
    return dict(zip(inputs.entrants, (float(c) for c in chance), strict=True))


def _rows(ctx: Context, before: dict[str, float], after: dict[str, float]) -> list[dict]:
    keys = [key for key in before if before[key] > 0 or after[key] > 0]
    keys.sort(key=lambda key: (-after[key], key))
    return [
        {
            "entrant": _entrant(ctx.basis.season, ctx.basis.kind, key, ctx.teams),
            "before": _pct(before[key]),
            "after": _pct(after[key]),
        }
        for key in keys
    ]


def _actual(ctx: Context, after_round: int, driver: str, finish: int | None) -> dict | None:
    rounds = ctx.basis.season.rounds
    nxt = rounds[after_round]
    if not nxt.done:
        return None
    real = next(r.position for r in nxt.results if r.driver_id == driver)
    payload = _round_payload(ctx, nxt)
    return {
        "result": _label(finish),
        "driver_result": _label(real),
        "odds": [{"entrant": o["entrant"], "pct": o["pct"]} for o in payload["odds"]],
    }


def _compute(ctx: Context, request: tuple[int, str, str]) -> dict:
    after_round, driver, finish_text = request
    season, kind = ctx.basis.season, ctx.basis.kind
    if ctx.verdict is not None and after_round >= ctx.verdict[0]:
        return unavailable(season.year, kind, "The title is already decided after this round.")
    picker = _picker(ctx, after_round)
    if driver not in picker:
        raise WhatIfError("driver is not in the field of the next round.")
    finish = _parse_finish(finish_text, len(picker))
    inputs = round_inputs(ctx.basis, after_round, ctx.artifact.form_races)
    car = [r.driver_id for r in season.rounds[after_round - 1].results].index(driver)
    before = _scenario_odds(inputs, ctx, after_round, None)
    after = _scenario_odds(inputs, ctx, after_round, FixedResult(car, finish))
    nxt = season.rounds[after_round]
    return {
        "year": season.year,
        "kind": kind,
        "available": True,
        "reason": None,
        "after_round": after_round,
        "at": {"round": nxt.number, "code": nxt.code, "name": nxt.name, "sprint": nxt.sprint},
        "fixed": {"driver": _entrant(season, "drivers", driver, ctx.teams), "finish": _label(finish)},
        "field": [_entrant(season, "drivers", key, ctx.teams) for key in picker],
        "rows": _rows(ctx, before, after),
        "actual": _actual(ctx, after_round, driver, finish),
        "simulations": _simulations(ctx, after_round),
    }


def _context(year: int, kind: Kind, artifact: SeasonOddsArtifact) -> Context | None:
    with closing(connect()) as conn:
        season = load_season(conn, year)
        history = load_history(conn, year - HISTORY_SEASONS, year)
    done = [r for r in season.rounds if r.done]
    if not done:
        return None
    return Context(
        Basis(season, history, kind), artifact, done[-1].number, decided_round(season, kind), _teams_of(season)
    )


def _check_round(ctx: Context | None, after_round: int) -> Context:
    if ctx is None or not any(r.number == after_round and r.done for r in ctx.basis.season.rounds):
        raise WhatIfError("after_round must be a round that has been run.")
    if after_round >= len(ctx.basis.season.rounds):
        raise WhatIfError("after_round must be before the last round of the season.")
    return ctx


def get_what_if(year: int, kind: Kind, request: tuple[int, str, str]) -> dict:
    """Odds before and with one fixed result; ``request`` is (after_round, driver id, finish or ``dnf``).

    Raises ``WhatIfError`` for a round, driver or finish the scenario cannot use.
    """
    artifact = load_artifact()
    if artifact is None:
        return unavailable(year, kind, "The title-odds model has not been fitted yet.")
    if not artifact.passes_gate():
        return unavailable(year, kind, "The title-odds model does not beat the simple baselines, so it is not shown.")
    if year < FIRST_SEASON:
        return unavailable(year, kind, f"Title odds cover {FIRST_SEASON} onward.")
    key = (year, kind, installed_version(), request[0], request[1], request[2].lower())
    if key in _cache:
        _cache.move_to_end(key)
        return _cache[key]
    result = _compute(_check_round(_context(year, kind, artifact), request[0]), request)
    if result["available"]:
        _cache[key] = result
        while len(_cache) > CACHE_SIZE:
            _cache.popitem(last=False)
    return result
