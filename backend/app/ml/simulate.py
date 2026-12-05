"""Plackett-Luce finish simulator: scores and retirement odds in, finish distribution out."""

from dataclasses import dataclass

import numpy as np

POINTS_PLACES = 10
PODIUM_PLACES = 3


@dataclass(frozen=True)
class FinishDistribution:
    win: np.ndarray
    podium: np.ndarray
    points: np.ndarray
    dnf: np.ndarray
    p10: np.ndarray
    p50: np.ndarray
    p90: np.ndarray
    mode: np.ndarray
    n: int


def _finishing_positions(scores: np.ndarray, dnf_prob: np.ndarray, tau: float, draws: tuple[int, int]) -> np.ndarray:
    """(n, k) 1-based positions among classified cars; NaN where the car retired."""
    n, seed = draws
    rng = np.random.default_rng(seed)
    k = len(scores)
    keys = -scores / tau + rng.gumbel(size=(n, k))
    out = rng.random((n, k)) < dnf_prob
    keys = np.where(out, -np.inf, keys)  # non-finishers sort last
    ranks = np.argsort(np.argsort(-keys, axis=1), axis=1) + 1
    return np.where(out, np.nan, ranks.astype(float))


def _column_stats(column: np.ndarray) -> tuple[float, float, float, float]:
    finished = column[~np.isnan(column)]
    if finished.size == 0:
        return (np.nan,) * 4
    p10, p50, p90 = np.percentile(finished, [10, 50, 90])
    return p10, p50, p90, float(np.bincount(finished.astype(int)).argmax())


def _top(positions: np.ndarray, places: int) -> np.ndarray:
    with np.errstate(invalid="ignore"):  # NaN (retired) compares False
        return (positions <= places).mean(axis=0)


def simulate_finishes(
    scores: np.ndarray, dnf_prob: np.ndarray, tau: float, draws: tuple[int, int] = (10_000, 0)
) -> FinishDistribution:
    """Draw n races; draws is (n, seed). Scores are lower-is-better; ranges and mode count finished runs only."""
    positions = _finishing_positions(np.asarray(scores, float), np.asarray(dnf_prob, float), tau, draws)
    stats = np.array([_column_stats(positions[:, j]) for j in range(positions.shape[1])]).reshape(-1, 4)
    return FinishDistribution(
        win=_top(positions, 1),
        podium=_top(positions, PODIUM_PLACES),
        points=_top(positions, POINTS_PLACES),
        dnf=np.isnan(positions).mean(axis=0),
        p10=stats[:, 0],
        p50=stats[:, 1],
        p90=stats[:, 2],
        mode=stats[:, 3],
        n=draws[0],
    )
