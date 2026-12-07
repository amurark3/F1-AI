"""Season title odds: recent form in, the chance each entrant wins the championship out.

Each driver's form is their mean finishing position over their last ``K`` Grands
Prix, shrunk towards a mid-field prior; every remaining Grand Prix and sprint is
then drawn with the Plackett-Luce sampler (``app.ml.simulate``) and the points
added to the table. The title goes to the most points, then the most wins (real
plus simulated, the FIA count-back's first step), then to chance.

Pure: no I/O. Entrants are drivers or teams: ``Field.entrant`` says which entrant
each racing driver's points go to, so a team's points are the sum of its cars'.

shortcut: fastest-lap points (2019-2024) and the 2014 double-points finale are not
simulated; the walk-forward backtest includes that error. Upgrade by adding a
per-event bonus table.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import TYPE_CHECKING

import numpy as np

from app.ml.simulate import finishing_positions

if TYPE_CHECKING:
    from collections.abc import Sequence

GP_POINTS = (25, 18, 15, 12, 10, 8, 6, 4, 2, 1)
SPRINT_POINTS_2021 = (3, 2, 1)
SPRINT_POINTS = (8, 7, 6, 5, 4, 3, 2, 1)
FIRST_FULL_SPRINT_SEASON = 2022
TABLE_SIZE = 40

UNCLASSIFIED_POSITION = 20
PRIOR_POSITION = 11.0
SHRINK_WEIGHT = 3
NEWCOMER_SCORE = 15.0
NEWCOMER_DNF = 0.15
DNF_PRIOR_RETIREMENTS = 1.5
DNF_PRIOR_RACES = 10

#: Event ``i`` of a season seeded ``s`` draws with seed ``s * EVENT_SEED_STRIDE + i``.
EVENT_SEED_STRIDE = 1000


@dataclass(frozen=True)
class Field:
    """The cars that race the rest of the season: form score, retirement chance, and whose points they are."""

    scores: np.ndarray
    dnf: np.ndarray
    entrant: np.ndarray


def form(history: Sequence[int | None], form_races: int) -> tuple[float, float]:
    """(score, DNF chance) from finishing positions, oldest first; ``None`` is unclassified."""
    recent = list(history)[-form_races:]
    if not recent:
        return NEWCOMER_SCORE, NEWCOMER_DNF
    n = len(recent)
    mean = float(np.mean([UNCLASSIFIED_POSITION if p is None else p for p in recent]))
    weight = n / (n + SHRINK_WEIGHT)
    dnf = (recent.count(None) + DNF_PRIOR_RETIREMENTS) / (n + DNF_PRIOR_RACES)
    return weight * mean + (1 - weight) * PRIOR_POSITION, dnf


def points_table(sprint: bool, year: int) -> np.ndarray:
    """Points by finishing place (index 0 is P1), padded with zeros."""
    sprints = SPRINT_POINTS_2021 if year < FIRST_FULL_SPRINT_SEASON else SPRINT_POINTS
    places = sprints if sprint else GP_POINTS
    return np.array([*places, *[0] * (TABLE_SIZE - len(places))], float)


def _score_event(table: np.ndarray, positions: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """(points, wins) per simulated season and car; retired cars (NaN) score nothing."""
    classified = ~np.isnan(positions)
    index = np.where(classified, positions, 1).astype(int) - 1
    return np.where(classified, table[index], 0.0), (positions == 1).astype(float)


@dataclass(frozen=True)
class FixedResult:
    """Car ``car`` finishes place ``finish`` (``None``: retires) in the season's first event."""

    car: int
    finish: int | None


def fix_result(positions: np.ndarray, car: int, finish: int | None) -> np.ndarray:
    """``positions`` (draws x cars, NaN = retired) with ``car`` taken out and put at ``finish``.

    Cars behind the car's drawn place move up one; then, unless it retires, the car takes
    ``min(finish, classified others + 1)`` and the others at or behind that place move down one.
    """
    others = np.arange(positions.shape[1]) != car
    drawn = positions[:, car]
    rest = positions[:, others]
    rest = np.where(~np.isnan(drawn)[:, None] & (rest > drawn[:, None]), rest - 1, rest)
    placed = np.full(len(positions), np.nan)
    if finish is not None:
        placed = np.minimum(finish, np.sum(~np.isnan(rest), axis=1) + 1)
        rest = np.where(rest >= placed[:, None], rest + 1, rest)
    return np.insert(rest, car, placed, axis=1)


@dataclass(frozen=True)
class Scenario:
    """A season part-way: each entrant's points and wins, the cars still racing, and one points table per event left."""

    start_points: np.ndarray
    start_wins: np.ndarray
    field: Field
    tables: Sequence[np.ndarray]
    #: A result imposed on the first event; the draws are the same as without it.
    fixed: FixedResult | None = None


def title_odds(scenario: Scenario, tau: float, draws: tuple[int, int]) -> np.ndarray:
    """Each entrant's chance of the title. ``draws`` is (simulated seasons, seed)."""
    n, seed = draws
    start_points, start_wins, field, tables = (
        scenario.start_points,
        scenario.start_wins,
        scenario.field,
        scenario.tables,
    )
    owner = np.zeros((len(field.entrant), len(start_points)))
    owner[np.arange(len(field.entrant)), field.entrant] = 1.0
    points = np.tile(np.asarray(start_points, float), (n, 1))
    wins = np.tile(np.asarray(start_wins, float), (n, 1))
    for i, table in enumerate(tables):
        positions = finishing_positions(field.scores, field.dnf, tau, (n, seed * EVENT_SEED_STRIDE + i))
        if i == 0 and scenario.fixed is not None:
            positions = fix_result(positions, scenario.fixed.car, scenario.fixed.finish)
        got, won = _score_event(table, positions)
        points, wins = points + got @ owner, wins + won @ owner
    chance = np.random.default_rng(seed).random(points.shape)
    champion = np.lexsort((chance, wins, points))[..., -1]  # points, then wins, then chance
    return np.bincount(champion, minlength=len(start_points)) / n
