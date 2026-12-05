import time

import numpy as np

from app.ml.simulate import simulate_finishes

NO_DNF = np.zeros(5)


def test_the_same_seed_gives_the_same_distribution():
    scores = np.array([1.0, 2.0, 3.0, 4.0])
    a = simulate_finishes(scores, np.full(4, 0.1), 1.0, draws=(500, 3))
    b = simulate_finishes(scores, np.full(4, 0.1), 1.0, draws=(500, 3))
    assert a.n == 500
    np.testing.assert_array_equal(a.win, b.win)
    np.testing.assert_array_equal(a.p50, b.p50)
    np.testing.assert_array_equal(a.mode, b.mode)


def test_win_probabilities_sum_to_one_minus_everyone_retiring():
    out = simulate_finishes(np.arange(5.0), NO_DNF, 1.0, draws=(2000, 0))
    assert abs(out.win.sum() - 1) < 1e-9
    everyone = simulate_finishes(np.arange(5.0), np.ones(5), 1.0, draws=(100, 0))
    assert everyone.win.sum() == 0


def test_podium_probabilities_sum_to_three_with_no_retirements():
    out = simulate_finishes(np.arange(5.0), NO_DNF, 1.0, draws=(2000, 0))
    assert abs(out.podium.sum() - 3) < 1e-9
    assert abs(out.points.sum() - 5) < 1e-9


def test_a_tiny_tau_reproduces_the_score_order():
    scores = np.array([3.0, 1.0, 2.0, 5.0, 4.0])
    out = simulate_finishes(scores, NO_DNF, 1e-6, draws=(200, 0))
    assert out.win[1] == 1
    np.testing.assert_array_equal(out.mode, [3, 1, 2, 5, 4])
    np.testing.assert_array_equal(out.p10, out.p90)


def test_equal_scores_split_the_win_evenly():
    out = simulate_finishes(np.zeros(5), NO_DNF, 1.0, draws=(20_000, 0))
    assert np.all(np.abs(out.win - 0.2) < 0.02)


def test_a_certain_retirement_never_wins_and_has_no_range():
    dnf = np.array([1.0, 0.0, 0.0])
    out = simulate_finishes(np.array([0.0, 1.0, 2.0]), dnf, 1.0, draws=(500, 0))
    assert out.win[0] == 0
    assert out.dnf[0] == 1
    assert np.isnan([out.p10[0], out.p50[0], out.p90[0], out.mode[0]]).all()
    assert out.win[1:].sum() == 1


def test_ten_thousand_draws_for_22_cars_take_under_half_a_second():
    rng = np.random.default_rng(1)
    start = time.perf_counter()
    simulate_finishes(rng.normal(size=22), np.full(22, 0.08), 1.0)
    assert time.perf_counter() - start < 0.5
