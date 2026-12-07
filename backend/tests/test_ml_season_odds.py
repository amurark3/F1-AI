"""Tests for app.ml.season_odds: form, DNF chance, points tables and the season simulation."""

from __future__ import annotations

import dataclasses

import numpy as np
import pytest

from app.ml import season_odds as so

pytestmark = pytest.mark.unit


def test_form_with_no_history_is_the_newcomer_default():
    assert so.form([], 10) == (so.NEWCOMER_SCORE, so.NEWCOMER_DNF)


def test_form_shrinks_the_mean_position_towards_the_prior():
    score, _ = so.form([1, 1, 1], 10)  # n=3 -> weight 0.5
    assert score == pytest.approx(0.5 * 1 + 0.5 * 11)


def test_form_counts_unclassified_as_twentieth_and_uses_only_the_last_k():
    score, _ = so.form([None, 3, 3], 2)  # the None is outside the window
    assert score == pytest.approx(0.4 * 3 + 0.6 * 11)
    score, _ = so.form([None], 5)
    assert score == pytest.approx(0.25 * 20 + 0.75 * 11)


def test_dnf_chance_is_smoothed_by_the_prior():
    assert so.form([None, None, 1, 2], 10)[1] == pytest.approx((2 + 1.5) / (4 + 10))


def test_points_tables_by_year():
    assert so.points_table(False, 2026)[:11].tolist() == [25, 18, 15, 12, 10, 8, 6, 4, 2, 1, 0]
    assert so.points_table(True, 2021)[:4].tolist() == [3, 2, 1, 0]
    assert so.points_table(True, 2025)[:9].tolist() == [8, 7, 6, 5, 4, 3, 2, 1, 0]
    assert len(so.points_table(False, 2026)) == len(so.points_table(True, 2021))


def _odds(points, wins, field, tables, tau=5.0, draws=(500, 0)):
    return so.title_odds(so.Scenario(np.asarray(points, float), np.asarray(wins, float), field, tables), tau, draws)


def _field(scores, dnf=None, entrant=None):
    k = len(scores)
    return so.Field(
        np.array(scores, float),
        np.array(dnf if dnf is not None else [0.0] * k, float),
        np.array(entrant if entrant is not None else range(k)),
    )


def test_a_dominant_driver_wins_the_title_and_odds_sum_to_one():
    table = so.points_table(False, 2026)
    odds = _odds(np.zeros(2), np.zeros(2), _field([1, 20]), (table,) * 5, 2.0, (2000, 1))
    assert odds.sum() == pytest.approx(1.0)
    assert odds[0] > 0.99


def test_same_seed_same_odds_and_a_new_seed_differs():
    args = (np.zeros(3), np.zeros(3), _field([5, 6, 7]), (so.points_table(False, 2026),) * 4, 8.0)
    first = _odds(*args, draws=(1000, 7))
    assert np.array_equal(first, _odds(*args, draws=(1000, 7)))
    assert not np.array_equal(first, _odds(*args, draws=(1000, 8)))


def test_a_tie_on_points_goes_to_the_driver_with_more_wins():
    # No events left, level on points: the real wins decide, not chance.
    assert _odds([100, 100], [1, 3], _field([5, 5]), ()).tolist() == [0.0, 1.0]


def test_a_tie_on_points_and_wins_is_broken_at_random():
    odds = _odds([10, 10], [0, 0], _field([5, 5]), (), draws=(4000, 0))
    assert 0.4 < odds[0] < 0.6


def test_simulated_wins_count_in_the_count_back():
    # Totals tie whatever the order (1 point each for P1 and P2), so the simulated win decides.
    table = np.zeros(40)
    table[:2] = 1.0
    assert _odds(np.zeros(2), np.zeros(2), _field([1, 20]), (table,), 0.5, (500, 3))[0] == 1.0


def test_a_driver_who_stopped_racing_keeps_points_and_scores_nothing():
    # Entrant 2 has the most points but is not in the field: they still count at the end.
    tables = (so.points_table(False, 2026),) * 3
    odds = _odds([0, 0, 500], np.zeros(3), _field([1, 2], entrant=[0, 1]), tables, 4.0)
    assert odds[2] == 1.0


def test_team_points_are_the_sum_of_their_racing_drivers():
    # One entrant owns two cars; the lone rival scores nothing on those tables.
    table = np.zeros(40)
    table[:3] = [10, 6, 0]
    odds = _odds(np.zeros(2), np.zeros(2), _field([1, 2, 30], entrant=[0, 0, 1]), (table,) * 3, 0.5)
    assert odds[0] == 1.0


NAN = np.nan


def _fix(rows, car, finish):
    return so.fix_result(np.array(rows, float), car, finish)


def test_fix_result_puts_a_car_first_and_pushes_the_rest_down():
    assert _fix([[1, 2, 3, 4]], 3, 1).tolist() == [[2, 3, 4, 1]]


def test_fix_result_midfield_closes_the_gap_then_opens_one():
    assert _fix([[1, 2, 3, 4]], 0, 3).tolist() == [[3, 1, 2, 4]]


def test_fix_result_last_place_of_the_field():
    assert _fix([[2, 1, 3, 4]], 1, 4).tolist() == [[1, 4, 2, 3]]


def test_fix_result_dnf_takes_the_car_out_and_closes_up():
    np.testing.assert_array_equal(_fix([[1, 2, 3, 4]], 1, None), [[1, NAN, 2, 3]])


def test_fix_result_clamps_a_place_beyond_the_classified_field():
    np.testing.assert_array_equal(_fix([[1, 2, NAN, NAN]], 0, 4), [[2, 1, NAN, NAN]])


def test_fix_result_when_the_car_retired_in_the_draw_nobody_moves_up():
    assert _fix([[NAN, 1, 2, 3]], 0, 2).tolist() == [[2, 1, 3, 4]]


def test_a_fixed_first_event_helps_that_car_and_an_unfixed_scenario_is_unchanged():
    table = so.points_table(False, 2026)
    base = so.Scenario(np.zeros(3), np.zeros(3), _field([5, 6, 7]), (table,) * 3)
    free = so.title_odds(base, 8.0, (2000, 3))
    assert np.array_equal(free, so.title_odds(base, 8.0, (2000, 3)))
    fixed = so.title_odds(dataclasses.replace(base, fixed=so.FixedResult(2, 1)), 8.0, (2000, 3))
    assert fixed[2] > free[2]
