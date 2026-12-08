"""Tests for app.data.predictions.compute — the prediction pipeline.

``compute_race_predictions`` orchestrates a stack of loaders that are each
allowed to fail. The behaviour worth guarding is what happens *around* those
failures:

* **A degraded load must degrade the prediction, not kill it.** A schedule that
  will not load, a missing qualifying session, absent standings — each drops a
  signal and records a warning, and the grid is still predicted.
* **Weights must renormalise when a signal is missing.** They are shares of one
  whole; if a missing signal simply vanished, every score would shrink toward
  zero and the ranking would silently change character.
* **The grid comes from the right lineup.** The weekend's own entry list once a
  session has run, the previous weekend's before that — and a forced
  pre-qualifying call never sees the qualifying result even when it exists.

Every loader is stubbed at compute's own module namespace — this file tests the
orchestration, not the loaders, which have their own suites. That includes
``resolve_grid``: how a lineup becomes a grid is covered in
``test_weekend_grid.py``; here it records what it was handed.
"""

from __future__ import annotations

from dataclasses import replace
from typing import Any

import pandas as pd
import pytest

from app.data.driver_availability import WeekendAvailability
from app.data.f1db_calendar import CalendarUnavailableError
from app.data.predictions import (
    compute as module,
    history as history_module,
    probabilities as probabilities_module,
    sessions as sessions_module,
)
from app.data.predictions.driver_score import DriverScore
from app.data.predictions.form import CircuitEditions
from app.data.session_entries import UNAVAILABLE, EntryListDriver, WeekendEntryList
from app.data.weekend_grid import GridRoster, resolve_grid, roster_violation
from app.ml.calibration import Calibration
from app.services.race_control import weather_impact

# ---------------------------------------------------------------------------
# helpers
# ---------------------------------------------------------------------------


def _schedule(rows: list[dict]) -> pd.DataFrame:
    """A schedule frame in the shape ``_load_event_context`` filters on."""
    return pd.DataFrame(rows, columns=["RoundNumber", "EventName", "Location", "CircuitId"])


def _entry_list(*codes: str, session: str = "Practice 1") -> WeekendEntryList:
    return WeekendEntryList(
        entries=tuple(EntryListDriver(code=code, name=f"{code} Driver", team="Team") for code in codes),
        session=session,
    )


def _calibration() -> Calibration:
    """An identity calibration: the simulator's own frequencies pass through unchanged."""
    identity = {"x": [0.0, 1.0], "y": [0.0, 1.0]}
    return Calibration(
        tau=1.0,
        calibrators=dict.fromkeys(("win", "podium", "points", "dnf"), identity),
        races=135,
        seasons=[2024],
        calls=0,
        metrics={},
        grid_baseline_brier={},
        interval_coverage=0.0,
        interval_coverage_inclusive=0.0,
        interval_coverage_self_inclusive=0.0,
        per_race_podium_brier={},
        segments={},
        generated_at="2026-12-01T00:00:00+00:00",
        model_version="test-v1",
    )


def _quali(code: str, position: int, *, team: str = "Red Bull") -> dict:
    return {
        "driver_code": code,
        "driver_name": f"{code} Driver",
        "team": team,
        "position": position,
    }


def _scored(code: str, score: float, *, team: str = "Red Bull", factors: list[str] | None = None) -> dict:
    return {
        "driver_code": code,
        "driver_name": f"{code} Driver",
        "team": team,
        "score": score,
        "factors": factors or [],
        "model_attribution": None,
    }


@pytest.fixture
def pipeline(monkeypatch: pytest.MonkeyPatch) -> dict:
    """Stub every loader compute calls; tests override individual entries.

    The returned dict is the control surface: mutate a key before calling
    ``compute_race_predictions`` to change what that stage produces. Callables
    are invoked, exceptions raised, everything else returned as-is.
    """
    state: dict[str, Any] = {
        "schedule": _schedule(
            [{"RoundNumber": 5, "EventName": "Monaco Grand Prix", "Location": "Monte Carlo", "CircuitId": "monaco"}]
        ),
        "qualifying_has_occurred": True,
        "weekend_started": True,
        "qualifying": [_quali("VER", 1), _quali("NOR", 2, team="McLaren")],
        "practice": [],
        "constructor_standings": [{"team": "Red Bull", "position": 1}],
        "driver_standings": {"VER": 1, "NOR": 2},
        "circuit_history": {"VER": [1, 2]},
        "sprint_result": [],
        "adaptive_corrections": {},
        "grid_deltas": {"VER": 1.5},
        "circuit_missing": {},
        "recent_sprint_form": {},
        "roster": [],
        "seats": (),
        # Keyed by round: the weekend being predicted, and any earlier one the
        # compute falls back to before this weekend's entry list exists.
        "entry_lists": {},
        "availability": WeekendAvailability(),
        "grid": None,
        "grid_calls": [],
        "risk_predictions": lambda predictions: [
            {"driver_code": p["driver_code"], "dnf_risk_pct": 10} for p in predictions
        ],
        "calibration": _calibration(),
        "accuracy": {"total": 3},
        "review": {"status": "ok"},
        # The call each review was handed, if any.
        "review_calls": [],
        "scores": {},
        # The race-day weather call, and the schedule row each compute asked about.
        "weather_impact": "mixed",
        "weather_rows": [],
    }

    def _resolve(key: str, *args):
        value = state[key]
        if isinstance(value, BaseException):
            raise value
        return value(*args) if callable(value) else value

    def _resolve_grid(**kwargs):
        state["grid_calls"].append(kwargs)
        if state["grid"] is not None:
            return _resolve("grid")
        # By default every timed driver makes the grid, with nothing to report.
        return GridRoster(drivers=tuple(kwargs["timed_drivers"]), warnings=(), data_sources=())

    monkeypatch.setattr(module, "season_schedule", lambda _year: _resolve("schedule"))
    # ``should_use_qualifying`` is a decision, not a loader, so it runs for real
    # and consults the session clock where it resolves it.
    monkeypatch.setattr(sessions_module, "_qualifying_has_occurred", lambda row: _resolve("qualifying_has_occurred"))
    monkeypatch.setattr(module, "_weekend_has_started", lambda row: _resolve("weekend_started"))
    monkeypatch.setattr(module, "_load_qualifying", lambda year, rnd: _resolve("qualifying"))
    monkeypatch.setattr(module, "_load_practice", lambda year, rnd: _resolve("practice"))
    monkeypatch.setattr(module, "_load_constructor_standings", lambda year, rnd: _resolve("constructor_standings"))
    monkeypatch.setattr(module, "_load_driver_standings", lambda year, rnd: _resolve("driver_standings"))
    monkeypatch.setattr(
        module,
        "circuit_editions",
        lambda year, key: CircuitEditions(
            _resolve("circuit_history"), _resolve("grid_deltas"), _resolve("circuit_missing")
        ),
    )
    monkeypatch.setattr(module, "_load_sprint_result", lambda year, rnd: _resolve("sprint_result"))
    monkeypatch.setattr(module, "_adaptive_position_corrections", lambda year, rnd: _resolve("adaptive_corrections"))
    monkeypatch.setattr(module, "_load_recent_sprint_form", lambda year, rnd: _resolve("recent_sprint_form"))
    monkeypatch.setattr(module, "driver_standings_detailed", lambda year: _resolve("roster"))
    monkeypatch.setattr(module, "season_seats", lambda year, rnd: _resolve("seats"))
    monkeypatch.setattr(module, "load_weekend_entry_list", lambda year, rnd: state["entry_lists"].get(rnd, UNAVAILABLE))
    monkeypatch.setattr(module, "load_weekend_availability", lambda year, rnd: _resolve("availability"))
    monkeypatch.setattr(module, "resolve_grid", _resolve_grid)
    monkeypatch.setattr(module, "get_accuracy_stats", lambda: _resolve("accuracy"))

    def _review(year, rnd, phase=None, call=None):
        state["review_calls"].append(call)
        return {**_resolve("review"), "phase": phase}

    monkeypatch.setattr(module, "get_prediction_review", _review)
    monkeypatch.setattr(
        module,
        "_compute_risk_predictions",
        lambda predictions, by_code, year, rnd: _resolve("risk_predictions", predictions),
    )

    def _score_driver(driver, signals):
        state.setdefault("signals", []).append(signals)
        override = state["scores"].get(driver["driver_code"])
        if override is not None:
            return override
        return DriverScore(
            scored=_scored(
                driver["driver_code"],
                float(driver.get("position", 10)),
                team=driver.get("team", ""),
            ),
            used_model=False,
            used_adaptive=False,
            used_recent_form=False,
        )

    def _weather(event_row):
        state["weather_rows"].append(event_row)
        return _resolve("weather_impact")

    monkeypatch.setattr(probabilities_module, "load_calibration", lambda: _resolve("calibration"))
    monkeypatch.setattr(module, "score_driver", _score_driver)
    monkeypatch.setattr(module, "_race_weather_impact", _weather)
    return state


# ---------------------------------------------------------------------------
# _load_event_context
# ---------------------------------------------------------------------------


@pytest.mark.unit
def test_event_context_reads_the_name_and_circuit_from_the_schedule(pipeline):
    context = module._load_event_context(2024, 5)

    assert context.gp_name == "Monaco Grand Prix"
    assert context.circuit_key == "monaco"
    assert context.event_row is not None
    assert context.warnings == []


@pytest.mark.unit
def test_an_unlisted_round_falls_back_to_round_identifiers(pipeline):
    pipeline["schedule"] = _schedule([])

    context = module._load_event_context(2024, 5)

    assert context.gp_name == "Round 5"
    assert context.circuit_key == "round_5"
    assert context.event_row is None
    assert context.warnings == []


@pytest.mark.unit
def test_a_schedule_failure_degrades_to_round_identifiers_with_a_warning(pipeline):
    pipeline["schedule"] = RuntimeError("network down")

    context = module._load_event_context(2024, 5)

    assert context.gp_name == "Round 5"
    assert context.circuit_key == "round_5"
    assert context.warnings == ["Could not load event schedule: network down"]


# ---------------------------------------------------------------------------
# _load_session_data
# ---------------------------------------------------------------------------


@pytest.mark.unit
def test_qualifying_is_used_when_it_has_run(pipeline):
    session = module._load_session_data(2024, 5, object(), False)

    assert session.quali_data == pipeline["qualifying"]
    assert session.is_pre_qualifying is False
    assert session.data_sources == ["qualifying"]
    assert session.warnings == []
    assert session.weekend_started is True


@pytest.mark.unit
def test_practice_pace_stands_in_for_a_missing_qualifying_session(pipeline):
    pipeline["qualifying"] = []
    pipeline["practice"] = [_quali("VER", 1)]

    session = module._load_session_data(2024, 5, object(), False)

    assert session.quali_data == pipeline["practice"]
    assert session.is_pre_qualifying is True
    assert session.data_sources == ["practice"]
    assert session.warnings == ["Qualifying data unavailable; using practice session pace as proxy"]


@pytest.mark.unit
def test_practice_pace_is_used_before_qualifying_has_run(pipeline):
    """Practice exists from FP1, so it must not wait on qualifying."""
    pipeline["qualifying_has_occurred"] = False
    pipeline["qualifying"] = AssertionError("qualifying must not be loaded before it runs")
    pipeline["practice"] = [_quali("VER", 1)]

    session = module._load_session_data(2024, 5, object(), False)

    assert session.quali_data == pipeline["practice"]
    assert session.data_sources == ["practice"]


@pytest.mark.unit
def test_no_session_data_at_all_falls_back_to_history(pipeline):
    pipeline["qualifying"] = []
    pipeline["practice"] = []

    session = module._load_session_data(2024, 5, object(), False)

    assert session.quali_data is None
    assert session.is_pre_qualifying is True
    assert session.warnings == ["No qualifying or practice data available; using historical data only"]


@pytest.mark.unit
def test_a_weekend_that_has_not_started_is_never_probed(pipeline):
    """Probing FastF1 for an unrun session is a slow failure, so it is skipped."""
    pipeline["qualifying_has_occurred"] = False
    pipeline["weekend_started"] = False
    pipeline["qualifying"] = AssertionError("qualifying must not be loaded")
    pipeline["practice"] = AssertionError("practice must not be loaded")

    session = module._load_session_data(2024, 5, object(), False)

    assert session.quali_data is None
    assert session.weekend_started is False
    assert session.warnings == ["Race weekend has not started; using historical form only"]


@pytest.mark.unit
def test_without_an_event_row_the_sessions_are_attempted_anyway(pipeline):
    """No schedule row means no session time to check — try the load instead."""
    pipeline["qualifying_has_occurred"] = AssertionError("must not be consulted")
    pipeline["weekend_started"] = AssertionError("must not be consulted")

    session = module._load_session_data(2024, 5, None, False)

    assert session.data_sources == ["qualifying"]
    assert session.weekend_started is True


@pytest.mark.unit
def test_a_forced_pre_qualifying_call_ignores_a_qualifying_result_that_exists(pipeline):
    pipeline["qualifying"] = AssertionError("a forced pre-qualifying call must not load qualifying")
    pipeline["practice"] = [_quali("VER", 1)]

    session = module._load_session_data(2024, 5, object(), True)

    assert session.quali_data == pipeline["practice"]
    assert session.is_pre_qualifying is True
    assert session.warnings == ["Qualifying result deliberately excluded; using practice session pace"]


@pytest.mark.unit
def test_a_forced_call_with_no_practice_says_the_grid_was_excluded(pipeline):
    pipeline["qualifying"] = AssertionError("a forced pre-qualifying call must not load qualifying")
    pipeline["practice"] = []

    session = module._load_session_data(2024, 5, object(), True)

    assert session.warnings == ["Qualifying result deliberately excluded; using historical form only"]


@pytest.mark.unit
def test_a_forced_call_before_the_weekend_names_the_exclusion_not_the_calendar(pipeline):
    pipeline["weekend_started"] = False
    pipeline["practice"] = AssertionError("practice must not be loaded")

    session = module._load_session_data(2024, 5, object(), True)

    assert session.warnings == ["Qualifying result deliberately excluded; using historical form only"]


# ---------------------------------------------------------------------------
# _load_supporting_data
# ---------------------------------------------------------------------------


@pytest.mark.unit
def test_supporting_data_records_a_source_for_every_feed_that_answered(pipeline):
    pipeline["sprint_result"] = [{"driver_code": "VER", "position": 1}]
    pipeline["adaptive_corrections"] = {"VER": {"correction": 1.0, "samples": 4}}

    support = module._load_supporting_data(2024, 5, "Monte Carlo")

    assert support.data_sources == [
        "constructor_standings",
        "driver_standings",
        "circuit_history",
        "sprint_result",
        "adaptive_history",
    ]
    assert support.warnings == []
    assert support.sprint_positions == {"VER": 1}
    assert support.had_sprint is True
    assert support.grid_deltas == {"VER": 1.5}


@pytest.mark.unit
def test_missing_constructor_standings_are_the_only_feed_that_warns(pipeline):
    pipeline["constructor_standings"] = []
    pipeline["driver_standings"] = {}
    pipeline["circuit_history"] = {}

    support = module._load_supporting_data(2024, 5, "Monte Carlo")

    assert support.warnings == ["Constructor standings unavailable"]
    assert support.data_sources == []
    assert support.had_sprint is False
    assert support.sprint_positions == {}


@pytest.mark.unit
def test_a_past_edition_f1db_lacks_is_a_warning_not_a_silent_gap(pipeline):
    pipeline["circuit_missing"] = {
        2022: "f1db has no race result for round 21",
        2023: "f1db has no Grand Prix at this circuit that season",
    }

    support = module._load_supporting_data(2024, 5, "monaco")

    assert support.warnings == [
        "Circuit history missing for 2022: f1db has no race result for round 21",
        "Circuit history missing for 2023: f1db has no Grand Prix at this circuit that season",
    ]


# ---------------------------------------------------------------------------
# _build_roster
# ---------------------------------------------------------------------------


def _event(*rounds: int) -> module.EventContext:
    """An event context whose schedule holds ``rounds`` (none dated, so all run)."""
    schedule = _schedule([{"RoundNumber": rnd, "EventName": f"Round {rnd}", "Location": "X"} for rnd in rounds])
    return module.EventContext(gp_name="Round 5", circuit_key="X", event_row=object(), schedule=schedule)


def _session_data(*, started: bool = True, quali: list[dict] | None = None) -> module.SessionData:
    return module.SessionData(quali_data=quali, weekend_started=started)


@pytest.mark.unit
def test_the_weekend_entry_list_decides_the_grid_once_a_session_has_run(pipeline):
    pipeline["entry_lists"] = {5: _entry_list("VER", "NOR"), 4: AssertionError("not needed")}
    pipeline["roster"] = [{"code": "VER", "name": "Max Verstappen", "team": "Red Bull", "position": 1}]

    module._build_roster(2024, 5, _event(4, 5), _session_data(quali=[_quali("VER", 1)]))

    [call] = pipeline["grid_calls"]
    assert call["entry_lists"].current == _entry_list("VER", "NOR")
    assert call["entry_lists"].previous == UNAVAILABLE, "a current entry list needs no stand-in"
    assert call["timed_drivers"] == [_quali("VER", 1)]
    assert call["championship_roster"] == pipeline["roster"]
    assert call["entry_lists"].seats == pipeline["seats"]
    assert call["availability"] == pipeline["availability"]


@pytest.mark.unit
def test_before_the_weekend_the_previous_weekends_lineup_stands_in(pipeline):
    """A weekend that has not started is never asked for its own entry list."""
    pipeline["entry_lists"] = {4: _entry_list("VER", "LAW")}

    module._build_roster(2024, 5, _event(3, 4, 5), _session_data(started=False))

    [call] = pipeline["grid_calls"]
    assert call["entry_lists"].current == UNAVAILABLE
    assert call["entry_lists"].previous == replace(_entry_list("VER", "LAW"), event="Round 4")
    assert call["timed_drivers"] == []


@pytest.mark.unit
def test_an_unpublished_entry_list_also_falls_back_to_the_previous_weekend(pipeline):
    pipeline["entry_lists"] = {5: UNAVAILABLE, 4: _entry_list("VER")}

    module._build_roster(2024, 5, _event(4, 5), _session_data())

    assert pipeline["grid_calls"][0]["entry_lists"].previous.codes == {"VER"}


@pytest.mark.unit
def test_a_previous_weekend_with_no_list_is_passed_on_as_unavailable(pipeline):
    module._build_roster(2024, 5, _event(4, 5), _session_data(started=False))

    assert pipeline["grid_calls"][0]["entry_lists"].previous is UNAVAILABLE


@pytest.mark.unit
def test_a_season_opener_has_no_previous_weekend_to_borrow(pipeline):
    module._build_roster(2024, 1, _event(1, 2), _session_data(started=False))

    assert pipeline["grid_calls"][0]["entry_lists"].previous == UNAVAILABLE


@pytest.mark.unit
def test_without_a_schedule_there_is_no_previous_weekend_to_look_up(pipeline):
    event = module.EventContext(gp_name="Round 5", circuit_key="round_5")

    module._build_roster(2024, 5, event, _session_data(started=False))

    assert pipeline["grid_calls"][0]["entry_lists"].previous == UNAVAILABLE


@pytest.mark.unit
def test_the_resolved_grid_and_its_provenance_reach_the_roster(pipeline):
    pipeline["grid"] = GridRoster(
        drivers=({"driver_code": "VER", "position": 1},),
        warnings=("1 driver(s) with session times are not in the entry list and were excluded",),
        data_sources=("weekend_entry_list",),
    )

    roster = module._build_roster(2024, 5, _event(5), _session_data())

    assert roster.drivers == [{"driver_code": "VER", "position": 1}]
    assert roster.warnings == ["1 driver(s) with session times are not in the entry list and were excluded"]
    assert roster.data_sources == ["weekend_entry_list"]


@pytest.mark.unit
def test_a_failing_championship_roster_warns_and_resolves_without_it(pipeline):
    pipeline["roster"] = RuntimeError("f1db unavailable")

    roster = module._build_roster(2024, 5, _event(5), _session_data(quali=[_quali("VER", 1)]))

    assert pipeline["grid_calls"][0]["championship_roster"] == []
    assert pipeline["grid_calls"][0]["entry_lists"].seats == ()
    assert [driver["driver_code"] for driver in roster.drivers] == ["VER"]
    assert roster.warnings == ["Could not load full-grid roster: f1db unavailable"]


# ---------------------------------------------------------------------------
# _active_weights
# ---------------------------------------------------------------------------


def _session(*, quali: bool, pre: bool) -> module.SessionData:
    return module.SessionData(quali_data=[_quali("VER", 1)] if quali else None, is_pre_qualifying=pre)


def _support(**kwargs) -> module.SupportingData:
    return module.SupportingData(**kwargs)


@pytest.mark.unit
def test_a_full_signal_set_keeps_the_configured_proportions():
    weights = module._active_weights(
        _session(quali=True, pre=False),
        _support(
            circuit_history={"VER": [1]},
            constructor_standings=[{"team": "Red Bull"}],
            grid_deltas={"VER": 1.0},
        ),
    )

    assert sum(weights.values()) == pytest.approx(1.0)
    assert weights == pytest.approx(
        {
            "qualifying": 0.35,
            "recent_form": 0.25,
            "circuit_history": 0.20,
            "team_strength": 0.15,
            "grid_delta": 0.05,
        }
    )


@pytest.mark.unit
def test_missing_signals_are_redistributed_rather_than_dropped():
    weights = module._active_weights(_session(quali=True, pre=False), _support())

    assert set(weights) == {"qualifying", "recent_form"}
    assert sum(weights.values()) == pytest.approx(1.0)
    # 0.35 : 0.25 preserved as a ratio.
    assert weights["qualifying"] / weights["recent_form"] == pytest.approx(0.35 / 0.25)


@pytest.mark.unit
def test_a_sprint_weekend_leans_on_race_pace_and_discounts_qualifying():
    weights = module._active_weights(
        _session(quali=True, pre=False),
        _support(had_sprint=True),
    )

    raw_total = 0.30 + 0.20 + 0.25
    assert weights["sprint"] == pytest.approx(0.30 / raw_total)
    assert weights["qualifying"] == pytest.approx(0.20 / raw_total)
    assert weights["sprint"] > weights["qualifying"]


@pytest.mark.unit
def test_practice_pace_carries_far_less_weight_than_real_qualifying():
    weights = module._active_weights(_session(quali=True, pre=True), _support())

    assert weights["qualifying"] == pytest.approx(0.10 / 0.35)
    assert weights["recent_form"] > weights["qualifying"]


@pytest.mark.unit
def test_recent_form_takes_the_whole_weight_when_it_is_the_only_signal():
    weights = module._active_weights(_session(quali=False, pre=True), _support())

    assert weights == {"recent_form": 1.0}


@pytest.mark.unit
def test_a_zero_total_is_returned_unnormalised_rather_than_dividing_by_zero(
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setattr(module, "RECENT_FORM_WEIGHT", 0.0)

    assert module._active_weights(_session(quali=False, pre=True), _support()) == {"recent_form": 0.0}


# ---------------------------------------------------------------------------
# _rank
# ---------------------------------------------------------------------------


@pytest.mark.unit
def test_ranking_puts_the_lowest_score_on_pole_and_numbers_from_one():
    ranked = module._rank([_scored("NOR", 4.2), _scored("VER", 1.1), _scored("LEC", 2.6)])

    assert [row["driver_code"] for row in ranked] == ["VER", "LEC", "NOR"]
    assert [row["position"] for row in ranked] == [1, 2, 3]
    assert "score" not in ranked[0]
    assert ranked[0]["model_attribution"] is None


@pytest.mark.unit
def test_ranking_an_empty_field_returns_nothing():
    assert module._rank([]) == []


# ---------------------------------------------------------------------------
# compute_race_predictions
# ---------------------------------------------------------------------------


@pytest.mark.unit
def test_a_healthy_weekend_predicts_the_full_grid_and_reviews_that_call(pipeline):
    result = module.compute_race_predictions(2024, 5)

    assert result["year"] == 2024
    assert result["round"] == 5
    assert result["grand_prix"] == "Monaco Grand Prix"
    assert result["logic_version"] == module.PREDICTION_LOGIC_VERSION
    assert result["accuracy"] == {"total": 3}
    assert result["prediction_review"] == {"status": "ok", "phase": "post_qualifying"}
    assert [row["driver_code"] for row in result["predictions"]] == ["VER", "NOR"]
    assert result["prediction_phase"] == "post_qualifying"
    assert [row["driver_code"] for row in result["risk_predictions"]] == ["VER", "NOR"]
    assert result["weather_impact"] == "mixed"
    assert "wet_scenario" not in result
    assert result["warnings"] is None
    # The call reaches history only once the service has stored it as a
    # snapshot, so the review scores the call itself, not history's last one.
    [call] = pipeline["review_calls"]
    assert call["predicted_positions"] == {"VER": 1, "NOR": 2}
    assert call["prediction_phase"] == "post_qualifying"
    assert call["generated_at"] == result["generated_at"]


@pytest.mark.unit
def test_computing_a_call_never_writes_prediction_history(pipeline, monkeypatch: pytest.MonkeyPatch):
    # A call the endpoint goes on to refuse must leave history untouched, so
    # recording is the service's job, after the snapshot is stored.
    monkeypatch.setattr(history_module, "save_prediction", lambda *_: pytest.fail("compute must not record"))
    monkeypatch.setattr(history_module, "_save_prediction_history", lambda *_: pytest.fail("compute must not record"))

    result = module.compute_race_predictions(2024, 5)

    assert [row["driver_code"] for row in result["predictions"]] == ["VER", "NOR"]


@pytest.mark.unit
def test_a_forced_pre_qualifying_call_is_stored_and_reviewed_as_that_phase(pipeline):
    pipeline["qualifying"] = AssertionError("a forced pre-qualifying call must not load qualifying")
    pipeline["practice"] = [_quali("VER", 1), _quali("NOR", 2, team="McLaren")]

    result = module.compute_race_predictions(2024, 5, phase=module.PHASE_PRE_QUALIFYING)

    assert result["prediction_phase"] == "pre_qualifying"
    assert result["prediction_review"]["phase"] == "pre_qualifying"
    assert pipeline["signals"][0].is_pre_qualifying is True


@pytest.mark.unit
def test_an_unknown_phase_lets_the_data_decide(pipeline):
    result = module.compute_race_predictions(2024, 5, phase="during_qualifying")

    assert result["prediction_phase"] == "post_qualifying"


@pytest.mark.unit
def test_data_sources_are_deduplicated_and_sorted(pipeline):
    pipeline["adaptive_corrections"] = {"VER": {"correction": 1.0, "samples": 3}}
    pipeline["scores"] = {
        "VER": DriverScore(
            scored=_scored("VER", 1.0),
            used_model=True,
            used_adaptive=True,
            used_recent_form=True,
        )
    }

    result = module.compute_race_predictions(2024, 5)

    assert result["data_sources"] == [
        "adaptive_history",
        "circuit_history",
        "constructor_standings",
        "driver_standings",
        "last_5_races",
        "qualifying",
        "trained_ml_model",
    ]


@pytest.mark.unit
def test_optional_sources_are_not_advertised_when_no_driver_used_them(pipeline):
    result = module.compute_race_predictions(2024, 5)

    assert "last_5_races" not in result["data_sources"]
    assert "trained_ml_model" not in result["data_sources"]
    assert "adaptive_history" not in result["data_sources"]


@pytest.mark.unit
def test_every_stage_warning_reaches_the_response(pipeline):
    pipeline["schedule"] = RuntimeError("network down")
    pipeline["qualifying"] = []
    pipeline["practice"] = []
    pipeline["constructor_standings"] = []
    pipeline["grid"] = GridRoster(
        drivers=({"driver_code": "VER", "driver_name": "Max Verstappen", "team": "Red Bull", "position": 1},),
        warnings=("Using the championship roster; no weekend entry list is available yet",),
        data_sources=("championship_position",),
    )

    result = module.compute_race_predictions(2024, 5)

    assert result["warnings"] == [
        "Could not load event schedule: network down",
        "No qualifying or practice data available; using historical data only",
        "Constructor standings unavailable",
        "Using the championship roster; no weekend entry list is available yet",
    ]
    assert result["grand_prix"] == "Round 5"
    assert result["prediction_phase"] == "pre_qualifying"


@pytest.mark.unit
def test_an_empty_grid_returns_an_explicit_no_data_response(pipeline):
    pipeline["qualifying"] = []
    pipeline["practice"] = []
    pipeline["roster"] = []

    result = module.compute_race_predictions(2024, 5)

    assert result["predictions"] == []
    assert result["risk_predictions"] == []
    assert result["weather_impact"] == "mixed"
    assert "wet_scenario" not in result
    assert result["warnings"][-1] == "No driver data available for predictions"
    assert result["prediction_phase"] == "pre_qualifying"
    assert result["prediction_review"] == {"status": "ok", "phase": None}
    assert pipeline["review_calls"] == [None]


@pytest.mark.unit
def test_the_weather_call_is_the_race_day_forecasts_for_this_rounds_schedule_row(pipeline):
    pipeline["weather_impact"] = "wet"

    result = module.compute_race_predictions(2024, 5)

    assert result["weather_impact"] == "wet"
    [row] = pipeline["weather_rows"]
    assert row["EventName"] == "Monaco Grand Prix"


@pytest.mark.unit
def test_a_rejected_lineup_never_asks_for_the_weather(pipeline):
    pipeline["grid"] = _grid(("VER", "Red Bull"), ("PER", "Red Bull"), ("TSU", "Red Bull"))

    module.compute_race_predictions(2024, 5)

    assert pipeline["weather_rows"] == []


@pytest.mark.unit
def test_the_weather_call_comes_from_the_race_control_forecast(monkeypatch: pytest.MonkeyPatch):
    asked: list[object] = []
    monkeypatch.setattr(weather_impact, "race_weather_impact", lambda event_row: asked.append(event_row) or "wet")

    assert module._race_weather_impact("row") == "wet"
    assert asked == ["row"]


@pytest.mark.unit
def test_the_signals_handed_to_the_scorer_carry_the_loaded_context(pipeline):
    pipeline["sprint_result"] = [{"driver_code": "VER", "position": 2}]
    pipeline["adaptive_corrections"] = {"VER": {"correction": -1.0, "samples": 5}}
    pipeline["recent_sprint_form"] = {"VER": [1, 2]}

    module.compute_race_predictions(2024, 5)

    signals = pipeline["signals"][0]
    assert signals.year == 2024
    assert signals.round_num == 5
    assert signals.had_sprint is True
    assert signals.sprint_positions == {"VER": 2}
    assert signals.recent_sprint_form == {"VER": [1, 2]}
    assert signals.adaptive_corrections == {"VER": {"correction": -1.0, "samples": 5}}
    assert signals.circuit_history == {"VER": [1, 2]}
    assert signals.grid_deltas == {"VER": 1.5}
    assert signals.is_pre_qualifying is False
    assert signals.ml_blend_weight == module.ML_BLEND_WEIGHT
    assert signals.adaptive_weight == module.ADAPTIVE_CORRECTION_WEIGHT
    assert sum(signals.active_weights.values()) == pytest.approx(1.0)


@pytest.mark.unit
def test_risk_predictions_receive_the_ranked_grid_keyed_by_driver(pipeline, monkeypatch: pytest.MonkeyPatch):
    seen: dict = {}

    def _risk(predictions, by_code, year, round_num):
        seen.update({"predictions": predictions, "by_code": by_code, "year": year, "round": round_num})
        return [{"driver_code": row["driver_code"], "dnf_risk_pct": 10} for row in predictions]

    monkeypatch.setattr(module, "_compute_risk_predictions", _risk)

    module.compute_race_predictions(2024, 5)

    assert [row["driver_code"] for row in seen["predictions"]] == ["VER", "NOR"]
    assert set(seen["by_code"]) == {"VER", "NOR"}
    assert seen["by_code"]["VER"]["score"] == 1.0
    assert (seen["year"], seen["round"]) == (2024, 5)


# ---------------------------------------------------------------------------
# the roster check and the seat flags
# ---------------------------------------------------------------------------


def _grid(*cars: tuple[str, str], tbc: str | None = None) -> GridRoster:
    rows = (
        {"driver_code": code, "team": team, "position": pos, "seat_tbc_reason": tbc}
        for pos, (code, team) in enumerate(cars, 1)
    )
    return GridRoster(drivers=tuple(rows))


@pytest.mark.unit
def test_a_roster_with_three_cars_for_one_team_is_not_published(pipeline, monkeypatch: pytest.MonkeyPatch):
    errors: list[tuple[str, dict]] = []
    monkeypatch.setattr(module.logger, "error", lambda event, **fields: errors.append((event, fields)))
    pipeline["grid"] = _grid(("BEA", "Haas"), ("OCO", "Haas"), ("HIR", "Haas F1 Team"))

    result = module.compute_race_predictions(2026, 20)

    assert result["predictions"] == []
    assert "Haas has 3 cars (BEA, HIR, OCO)" in result["error"]
    assert pipeline["review_calls"] == [], "a broken roster is never reviewed"
    assert errors == [
        (
            "predictions.roster_invalid",
            {"year": 2026, "round": 20, "cars": 3, "over_limit": {"Haas": ["BEA", "HIR", "OCO"]}},
        )
    ]


@pytest.mark.unit
def test_a_seat_in_doubt_is_flagged_on_its_prediction_row(pipeline):
    pipeline["grid"] = _grid(("HIR", "Haas"), tbc="Ryo Hirakawa raced Haas's car in place of Esteban Ocon")

    [row] = module.compute_race_predictions(2026, 20)["predictions"]

    assert row["seat_tbc"] is True
    assert row["seat_tbc_reason"] == "Ryo Hirakawa raced Haas's car in place of Esteban Ocon"


@pytest.mark.unit
def test_a_confirmed_seat_says_so(pipeline):
    pipeline["grid"] = _grid(("VER", "Red Bull"))

    [row] = module.compute_race_predictions(2026, 20)["predictions"]

    assert (row["seat_tbc"], row["seat_tbc_reason"]) == (False, None)


_PROBABILITY_FIELDS = ("win_pct", "podium_pct", "points_pct", "dnf_pct", "finish_p10", "finish_p50", "finish_p90")


@pytest.mark.unit
def test_each_driver_gets_calibrated_probabilities(pipeline):
    result = module.compute_race_predictions(2024, 5)

    for row in result["predictions"]:
        assert all(row[field] is not None for field in _PROBABILITY_FIELDS)
        assert row["finish_p10"] <= row["finish_p50"] <= row["finish_p90"]
        assert round(row["win_pct"], 1) == row["win_pct"]
    # VER is scored ahead of NOR, so is likelier to win.
    assert result["predictions"][0]["win_pct"] > result["predictions"][1]["win_pct"]
    assert result["probabilities"] == {
        "simulations": 10_000,
        "calibrated_on_races": 135,
        "method": "plackett-luce+isotonic",
        "calibration_generated_at": "2026-12-01T00:00:00+00:00",
    }
    assert result["warnings"] is None


@pytest.mark.unit
def test_win_percentages_sum_to_about_100(pipeline):
    result = module.compute_race_predictions(2024, 5)

    assert sum(row["win_pct"] for row in result["predictions"]) == pytest.approx(100, abs=2)


@pytest.mark.unit
def test_the_same_round_gives_the_same_numbers_on_reload(pipeline):
    first = module.compute_race_predictions(2024, 5)
    second = module.compute_race_predictions(2024, 5)

    assert first["predictions"] == second["predictions"]


@pytest.mark.unit
def test_predictions_no_longer_carry_confidence_fields(pipeline):
    result = module.compute_race_predictions(2024, 5)

    assert all("confidence_low" not in row and "confidence_high" not in row for row in result["predictions"])
    assert "average_top3_confidence" not in (result.get("model_summary") or {})


@pytest.mark.unit
def test_without_calibration_fields_are_null_and_a_warning_is_shown(pipeline):
    pipeline["calibration"] = None

    result = module.compute_race_predictions(2024, 5)

    assert result["probabilities"] is None
    assert all(row[field] is None for row in result["predictions"] for field in _PROBABILITY_FIELDS)
    assert result["warnings"] == ["Probabilities unavailable: the model has no calibration yet."]
    assert "confidence_low" not in result["predictions"][0]


@pytest.mark.unit
def test_a_driver_who_never_finishes_has_no_finish_range(pipeline):
    pipeline["risk_predictions"] = [
        {"driver_code": "VER", "dnf_risk_pct": 100},
        {"driver_code": "NOR", "dnf_risk_pct": 5},
    ]

    ver = module.compute_race_predictions(2024, 5)["predictions"][0]

    assert (ver["finish_p10"], ver["finish_p50"], ver["finish_p90"]) == (None, None, None)
    assert ver["dnf_pct"] == 100.0


# ---------------------------------------------------------------------------
# a new season's round 1: remote calendar and last season's lineup
# ---------------------------------------------------------------------------

_BAHRAIN = {"round": 1, "name": "Bahrain Grand Prix", "date": "2027-03-07", "start": "2027-03-05T11:30:00Z"}


@pytest.fixture
def new_season(pipeline, monkeypatch: pytest.MonkeyPatch) -> dict:
    """2027 round 1: f1db has no 2027 calendar, no standings, no seats; 2026 is complete."""
    asked: list[int] = []

    def season_schedule(year):
        asked.append(year)
        if year == 2027:
            raise CalendarUnavailableError("f1db has no calendar for 2027 yet")
        return _schedule(
            [
                {
                    "RoundNumber": 23,
                    "EventName": "Abu Dhabi Grand Prix",
                    "Location": "Yas Island",
                    "CircuitId": "yas-marina",
                },
                {"RoundNumber": 22, "EventName": "Qatar Grand Prix", "Location": "Lusail", "CircuitId": "lusail"},
            ]
        )

    pipeline["schedule_years"] = asked
    pipeline["remote"] = ("openf1", _BAHRAIN)
    monkeypatch.setattr(module, "season_schedule", season_schedule)
    monkeypatch.setattr(module, "remote_round", lambda year, rnd: pipeline["remote"])
    pipeline["roster"] = []
    pipeline["seats"] = ()
    pipeline["driver_standings"] = {}
    pipeline["constructor_standings"] = []
    pipeline["qualifying"] = []
    pipeline["weekend_started"] = False
    pipeline["qualifying_has_occurred"] = False
    pipeline["entry_lists"] = {(2026, 23): _entry_list("VER", "NOR", session="Race")}
    monkeypatch.setattr(
        module, "load_weekend_entry_list", lambda year, rnd: pipeline["entry_lists"].get((year, rnd), UNAVAILABLE)
    )
    return pipeline


@pytest.mark.unit
def test_without_an_f1db_calendar_the_round_comes_from_the_remote_calendar(new_season):
    context = module._load_event_context(2027, 1)

    assert (context.gp_name, context.circuit_key) == ("Bahrain Grand Prix", "bahrain")
    assert context.event_row["EventDate"] == pd.Timestamp("2027-03-07")
    assert context.schedule is None
    assert context.warnings == ["f1db has no calendar for 2027 yet; the round comes from the openf1 calendar"]


@pytest.mark.unit
@pytest.mark.parametrize(
    "remote", [None, ("jolpica", {**_BAHRAIN, "name": "Atlantis Grand Prix"})], ids=["not listed", "unmapped name"]
)
def test_a_round_the_remote_calendar_cannot_name_stays_unavailable(new_season, remote):
    new_season["remote"] = remote

    context = module._load_event_context(2027, 1)

    assert (context.gp_name, context.circuit_key, context.event_row) == ("Round 1", "round_1", None)
    assert context.warnings == ["Could not load event schedule: f1db has no calendar for 2027 yet"]


@pytest.mark.unit
def test_a_season_without_seats_starts_from_last_seasons_final_weekend(new_season):
    event = module._load_event_context(2027, 1)

    roster = module._build_roster(2027, 1, event, _session_data(started=False))

    [call] = new_season["grid_calls"]
    assert call["entry_lists"].previous == replace(
        _entry_list("VER", "NOR", session="Race"), event="Abu Dhabi Grand Prix"
    )
    reason = "line-up from 2026 Abu Dhabi Grand Prix; 2027 seats not confirmed"
    assert roster.warnings == [f"2027 has no seats yet: {reason}"]


@pytest.mark.unit
def test_every_carried_over_row_names_where_the_lineup_came_from(new_season, monkeypatch):
    monkeypatch.setattr(module, "resolve_grid", resolve_grid)
    monkeypatch.setattr(module, "roster_violation", roster_violation)
    event = module._load_event_context(2027, 1)

    roster = module._build_roster(2027, 1, event, _session_data(started=False))

    assert {d["driver_code"] for d in roster.drivers} == {"VER", "NOR"}
    assert {d["seat_tbc_reason"] for d in roster.drivers} == {
        "line-up from 2026 Abu Dhabi Grand Prix; 2027 seats not confirmed"
    }
    assert all(d["seat_tbc"] for d in roster.drivers)


@pytest.mark.unit
def test_the_weekend_entry_list_overrides_the_carried_over_lineup(new_season):
    new_season["entry_lists"][(2027, 1)] = _entry_list("PIA", session="Qualifying")
    event = module._load_event_context(2027, 1)

    roster = module._build_roster(2027, 1, event, _session_data(started=True))

    [call] = new_season["grid_calls"]
    assert call["entry_lists"].current.codes == {"PIA"}
    assert call["entry_lists"].previous == UNAVAILABLE
    assert roster.warnings == []


@pytest.mark.unit
def test_a_season_with_a_championship_roster_does_not_borrow_last_seasons(new_season):
    new_season["roster"] = [{"code": "VER", "name": "Max Verstappen", "team": "Red Bull", "position": 1}]
    event = module._load_event_context(2027, 1)

    module._build_roster(2027, 1, event, _session_data(started=False))

    assert new_season["grid_calls"][0]["entry_lists"].previous == UNAVAILABLE


@pytest.mark.unit
def test_a_previous_season_with_no_calendar_or_list_leaves_the_grid_empty(new_season, monkeypatch):
    monkeypatch.setattr(module, "season_schedule", lambda year: (_ for _ in ()).throw(CalendarUnavailableError("none")))
    event = module.EventContext(gp_name="Round 1", circuit_key="round_1")

    roster = module._build_roster(2027, 1, event, _session_data(started=False))

    assert new_season["grid_calls"][0]["entry_lists"].previous == UNAVAILABLE
    assert roster.warnings == []

    monkeypatch.setattr(module, "season_schedule", lambda year: _schedule([{"RoundNumber": 23, "EventName": "A"}]))
    new_season["entry_lists"] = {}
    module._build_roster(2027, 1, event, _session_data(started=False))
    assert new_season["grid_calls"][1]["entry_lists"].previous == UNAVAILABLE


@pytest.mark.unit
def test_round_one_of_a_new_season_is_predicted_from_last_seasons_lineup(new_season, monkeypatch):
    """The dry run: stubbed loaders, a remote Bahrain round, 22 cars from the 2026 finale, all labelled."""
    codes = [f"D{n:02d}" for n in range(22)]
    teams = [f"Team {n // 2}" for n in range(22)]
    new_season["entry_lists"][(2026, 23)] = WeekendEntryList(
        entries=tuple(EntryListDriver(code=c, name=f"{c} Driver", team=t) for c, t in zip(codes, teams, strict=True)),
        session="Race",
    )
    monkeypatch.setattr(module, "resolve_grid", resolve_grid)

    result = module.compute_race_predictions(2027, 1)

    assert result["grand_prix"] == "Bahrain Grand Prix"
    assert [row["driver_code"] for row in result["predictions"]] == codes
    assert {row["seat_tbc_reason"] for row in result["predictions"]} == {
        "line-up from 2026 Abu Dhabi Grand Prix; 2027 seats not confirmed"
    }
    assert (
        "2027 has no seats yet: line-up from 2026 Abu Dhabi Grand Prix; 2027 seats not confirmed" in result["warnings"]
    )
    assert "error" not in result
