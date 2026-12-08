"""The prediction entry point: assemble every signal into a ranked grid.

``compute_race_predictions`` is a pipeline, and each stage it used to inline is
now a named function returning a frozen value: event context, session data,
supporting data, the driver roster, the weight set. The per-driver scoring that
follows lives in ``driver_score``.
"""

from __future__ import annotations

from dataclasses import dataclass, field, replace
from datetime import UTC, datetime
from typing import Any

import pandas as pd
import structlog

from app.config import (
    CIRCUIT_HISTORY_WEIGHT,
    GRID_TO_FINISH_WEIGHT,
    ML_PREDICTION_BLEND_WEIGHT,
    PREDICTION_ADAPTIVE_WEIGHT,
    QUALIFYING_WEIGHT,
    RECENT_FORM_WEIGHT,
    TEAM_STRENGTH_WEIGHT,
)
from app.data.circuit_ids import circuit_for_grand_prix
from app.data.driver_availability import load_weekend_availability
from app.data.f1db_calendar import CalendarUnavailableError, season_schedule
from app.data.f1db_standings import driver_standings_detailed
from app.data.predictions.accuracy import get_accuracy_stats
from app.data.predictions.driver_score import RaceSignals, score_driver
from app.data.predictions.form import _load_recent_sprint_form, circuit_editions
from app.data.predictions.history import prediction_call
from app.data.predictions.model import _adaptive_position_corrections
from app.data.predictions.phases import PHASE_POST_QUALIFYING, PHASE_PRE_QUALIFYING, normalise_phase
from app.data.predictions.probabilities import add_probabilities
from app.data.predictions.review import get_prediction_review
from app.data.predictions.scoring import _compute_risk_predictions
from app.data.predictions.sessions import (
    _load_practice,
    _load_qualifying,
    _load_sprint_result,
    _previous_started_round,
    _weekend_has_started,
    should_use_qualifying,
)
from app.data.predictions.standings import _load_constructor_standings, _load_driver_standings
from app.data.predictions.version import PREDICTION_LOGIC_VERSION
from app.data.season_seats import SeasonSeat, season_seats
from app.data.season_status import remote_round
from app.data.session_entries import UNAVAILABLE as ENTRY_LIST_UNAVAILABLE, WeekendEntryList, load_weekend_entry_list
from app.data.weekend_grid import EntryLists, RosterViolation, resolve_grid, roster_violation

logger = structlog.get_logger()

# Blend/adaptive weights live in app.config so the backtest harness and the live
# scorer share one source of truth. Kept as module-level aliases for callers.
ML_BLEND_WEIGHT = ML_PREDICTION_BLEND_WEIGHT
ADAPTIVE_CORRECTION_WEIGHT = PREDICTION_ADAPTIVE_WEIGHT

# Weight given to a same-weekend sprint result — the strongest signal available,
# because it is actual race pace on this car at this circuit.
_SPRINT_WEIGHT = 0.30

# Qualifying weight when practice pace is standing in for a session that has not
# run, and when a sprint result is already carrying most of the race-pace signal.
_PRE_QUALIFYING_WEIGHT = 0.10
_QUALIFYING_WEIGHT_WITH_SPRINT = 0.20


@dataclass(frozen=True)
class Stage:
    """What a loading stage produced, alongside what it wants reported.

    Warnings and data sources accumulate across stages, so each returns its own
    rather than mutating a shared list — the caller decides the final order.
    """

    warnings: list[str] = field(default_factory=list)
    data_sources: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class EventContext(Stage):
    """Circuit and event identity for the round being predicted."""

    gp_name: str = ""
    circuit_key: str = ""
    event_row: Any = None
    # The season schedule, kept for finding the previous weekend's lineup.
    schedule: Any = None


@dataclass(frozen=True)
class SessionData(Stage):
    """Qualifying or practice pace, and how far into the weekend we are."""

    quali_data: list[dict] | None = None
    is_pre_qualifying: bool = False
    # Practice pace and the weekend entry list both exist from FP1 onward.
    weekend_started: bool = True


@dataclass(frozen=True)
class SupportingData(Stage):
    """Everything loaded once per race that is not session pace."""

    constructor_standings: list[dict] = field(default_factory=list)
    driver_standings: dict[str, int] = field(default_factory=dict)
    circuit_history: dict[str, list[int]] = field(default_factory=dict)
    grid_deltas: dict[str, float] = field(default_factory=dict)
    sprint_positions: dict[str, int] = field(default_factory=dict)
    had_sprint: bool = False
    recent_sprint_form: dict[str, list] = field(default_factory=dict)
    adaptive_corrections: dict[str, dict] = field(default_factory=dict)


@dataclass(frozen=True)
class Roster(Stage):
    """The drivers to predict, in their starting order."""

    drivers: list[dict] = field(default_factory=list)


def _remote_event_context(year: int, round_num: int, reason: str) -> EventContext | None:
    """The round from the remote calendar while f1db has none; ``None`` unless its circuit is known.

    The row carries only what the calendar states (name, circuit, race day): no
    session times are invented, so the weekend counts as started two days
    before race day, as it does for any f1db row without session times.
    """
    found = remote_round(year, round_num)
    circuit = circuit_for_grand_prix(found[1]["name"]) if found else None
    if found is None or circuit is None:
        return None
    source, row = found
    event_row = pd.Series(
        {
            "RoundNumber": round_num,
            "EventName": row["name"],
            "CircuitId": circuit,
            "EventDate": pd.Timestamp(row["date"]),
        }
    )
    return EventContext(
        gp_name=row["name"],
        circuit_key=circuit,
        event_row=event_row,
        warnings=[f"{reason}; the round comes from the {source} calendar"],
    )


def _load_event_context(year: int, round_num: int) -> EventContext:
    """Resolve the event's name and circuit, falling back to round identifiers.

    The circuit key gates circuit-history lookups, and the event row gates
    session loads, so a schedule failure degrades the prediction rather than
    failing it.
    """
    circuit_key = f"round_{round_num}"
    gp_name = f"Round {round_num}"
    try:
        schedule = season_schedule(year)
        event = schedule[schedule["RoundNumber"] == round_num]
        if not event.empty:
            event_row = event.iloc[0]
            return EventContext(
                gp_name=str(event_row.get("EventName", gp_name)),
                circuit_key=str(event_row.get("CircuitId", circuit_key)),
                event_row=event_row,
                schedule=schedule,
            )
    except Exception as exc:
        if isinstance(exc, CalendarUnavailableError) and (remote := _remote_event_context(year, round_num, str(exc))):
            return remote
        return EventContext(
            gp_name=gp_name,
            circuit_key=circuit_key,
            warnings=[f"Could not load event schedule: {exc}"],
        )
    return EventContext(gp_name=gp_name, circuit_key=circuit_key, schedule=schedule)


def _pre_qualifying_warning(forced: bool, basis: str) -> str:
    """Explain why a prediction has no grid behind it.

    A forced pre-qualifying call is not missing the qualifying result — it is
    ignoring it on purpose — so saying "unavailable" would misreport the model.
    """
    if forced:
        return (
            "Qualifying result deliberately excluded; using practice session pace"
            if basis == "practice"
            else "Qualifying result deliberately excluded; using historical form only"
        )
    if basis == "practice":
        return "Qualifying data unavailable; using practice session pace as proxy"
    return "No qualifying or practice data available; using historical data only"


def _load_session_data(year: int, round_num: int, event_row: Any, forced_pre_qualifying: bool) -> SessionData:
    """Load qualifying, falling back to practice pace, then to history alone.

    Sessions are only attempted once they can exist: probing FastF1 for an
    upcoming race is a slow failure that eats the compute budget for nothing.
    Qualifying is gated on qualifying having run, practice on the weekend
    having started. A forced pre-qualifying call deliberately skips the grid,
    so it takes the same practice/historical path a genuinely pre-qualifying
    weekend takes.
    """
    weekend_started = _weekend_has_started(event_row) if event_row is not None else True
    if should_use_qualifying(event_row, forced_pre_qualifying):
        quali_data = _load_qualifying(year, round_num)
        if quali_data:
            return SessionData(quali_data=quali_data, data_sources=["qualifying"], weekend_started=weekend_started)

    if weekend_started:
        practice = _load_practice(year, round_num)
        if practice:
            return SessionData(
                quali_data=practice,
                is_pre_qualifying=True,
                data_sources=["practice"],
                warnings=[_pre_qualifying_warning(forced_pre_qualifying, "practice")],
                weekend_started=weekend_started,
            )

    reason = (
        _pre_qualifying_warning(forced_pre_qualifying, "history")
        if forced_pre_qualifying or weekend_started
        else "Race weekend has not started; using historical form only"
    )
    return SessionData(is_pre_qualifying=True, warnings=[reason], weekend_started=weekend_started)


def _load_supporting_data(year: int, round_num: int, circuit_key: str) -> SupportingData:
    """Load standings, circuit history, sprint results and adaptive corrections."""
    warnings: list[str] = []
    data_sources: list[str] = []

    constructor_standings = _load_constructor_standings(year, round_num)
    if constructor_standings:
        data_sources.append("constructor_standings")
    else:
        warnings.append("Constructor standings unavailable")

    driver_standings = _load_driver_standings(year, round_num)
    if driver_standings:
        data_sources.append("driver_standings")

    editions = circuit_editions(year, circuit_key)
    if editions.history:
        data_sources.append("circuit_history")
    warnings.extend(
        f"Circuit history missing for {past_year}: {reason}" for past_year, reason in sorted(editions.missing.items())
    )

    sprint_data = _load_sprint_result(year, round_num)
    if sprint_data:
        data_sources.append("sprint_result")

    adaptive_corrections = _adaptive_position_corrections(year, round_num)
    if adaptive_corrections:
        data_sources.append("adaptive_history")

    return SupportingData(
        warnings=warnings,
        data_sources=data_sources,
        constructor_standings=constructor_standings,
        driver_standings=driver_standings,
        circuit_history=editions.history,
        grid_deltas=editions.deltas,
        sprint_positions={d["driver_code"]: d["position"] for d in sprint_data},
        had_sprint=bool(sprint_data),
        # Sprint finishes from earlier rounds this season — feeds
        # recent_sprint_avg, matching the season accumulator used at training.
        recent_sprint_form=_load_recent_sprint_form(year, round_num),
        adaptive_corrections=adaptive_corrections,
    )


def _event_name(schedule: Any, round_num: int) -> str:
    row = schedule[schedule["RoundNumber"] == round_num].iloc[0]
    return str(row.get("EventName") or "")


def _previous_weekend_entry_list(schedule: Any, year: int, round_num: int) -> WeekendEntryList:
    """The latest run weekend's entry list — the provisional lineup for this one.

    Named after its Grand Prix, so a seat it leaves in doubt can say where the
    stand-in last raced.
    """
    previous_round = _previous_started_round(schedule, round_num)
    if previous_round is None:
        return ENTRY_LIST_UNAVAILABLE
    entry_list = load_weekend_entry_list(year, previous_round)
    if not entry_list.available:
        return entry_list
    return replace(entry_list, event=_event_name(schedule, previous_round))


def _previous_season_entry_list(year: int) -> WeekendEntryList:
    """The last weekend of ``year - 1``: the lineup a season opener starts from, named after its Grand Prix."""
    try:
        schedule = season_schedule(year - 1)
    except Exception:  # a degraded load drops the fallback, as for the event context
        return ENTRY_LIST_UNAVAILABLE
    last_round = int(schedule["RoundNumber"].max())
    entry_list = load_weekend_entry_list(year - 1, last_round)
    if not entry_list.available:
        return entry_list
    return replace(entry_list, event=_event_name(schedule, last_round))


def _season_history(year: int, round_num: int) -> tuple[list[dict], tuple[SeasonSeat, ...], list[str]]:
    """The championship table and the race starts before this round, both from f1db."""
    try:
        return driver_standings_detailed(year), season_seats(year, round_num), []
    except Exception as exc:
        return [], (), [f"Could not load full-grid roster: {exc}"]


def _build_roster(year: int, round_num: int, event: EventContext, session: SessionData) -> Roster:
    """Return every driver *entered for this weekend*, and nobody else.

    The weekend's own entry list is authoritative once a session has run.
    Before that the previous weekend's lineup stands in, and only then the
    season championship roster — which describes who has raced this season
    rather than who is at this track. See :mod:`app.data.weekend_grid` for the
    resolution order and for how drivers without a session time are placed.
    """
    championship_roster, seats, warnings = _season_history(year, round_num)
    entry_list = load_weekend_entry_list(year, round_num) if session.weekend_started else ENTRY_LIST_UNAVAILABLE
    previous_entry_list = (
        ENTRY_LIST_UNAVAILABLE
        if entry_list.available
        else _previous_weekend_entry_list(event.schedule, year, round_num)
    )
    carried_over = not (entry_list.available or previous_entry_list.available or championship_roster or seats)
    if carried_over:
        previous_entry_list = _previous_season_entry_list(year)
    grid = resolve_grid(
        timed_drivers=list(session.quali_data) if session.quali_data else [],
        championship_roster=championship_roster,
        entry_lists=EntryLists(current=entry_list, previous=previous_entry_list, seats=seats),
        availability=load_weekend_availability(year, round_num),
    )
    drivers, note = list(grid.drivers), []
    if carried_over and previous_entry_list.available:
        reason = f"line-up from {year - 1} {previous_entry_list.event}; {year} seats not confirmed"
        drivers = [{**d, "seat_tbc": True, "seat_tbc_reason": d.get("seat_tbc_reason") or reason} for d in drivers]
        note = [f"{year} has no seats yet: {reason}"]
    return Roster(
        drivers=drivers,
        warnings=[*warnings, *note, *grid.warnings],
        data_sources=list(grid.data_sources),
    )


def _active_weights(session: SessionData, support: SupportingData) -> dict[str, float]:
    """Return the signal weights in play, normalised to sum to 1.0.

    Only signals with data get a weight, and the rest are scaled up to fill the
    gap — so a missing signal redistributes its influence rather than shrinking
    every score toward zero.
    """
    weights: dict[str, float] = {}
    if support.had_sprint:
        weights["sprint"] = _SPRINT_WEIGHT
    if session.quali_data:
        if session.is_pre_qualifying:
            weights["qualifying"] = _PRE_QUALIFYING_WEIGHT
        else:
            weights["qualifying"] = _QUALIFYING_WEIGHT_WITH_SPRINT if support.had_sprint else QUALIFYING_WEIGHT
    weights["recent_form"] = RECENT_FORM_WEIGHT
    if support.circuit_history:
        weights["circuit_history"] = CIRCUIT_HISTORY_WEIGHT
    if support.constructor_standings:
        weights["team_strength"] = TEAM_STRENGTH_WEIGHT
    if support.grid_deltas:
        weights["grid_delta"] = GRID_TO_FINISH_WEIGHT

    total = sum(weights.values())
    if total <= 0:
        return weights
    return {signal: weight / total for signal, weight in weights.items()}


def _with_seat_status(predictions: list[dict], roster: list[dict]) -> list[dict]:
    """Carry each driver's seat flag from the roster onto their prediction row."""
    reasons = {driver["driver_code"]: driver.get("seat_tbc_reason") for driver in roster}
    return [
        {
            **row,
            "seat_tbc": reasons.get(row["driver_code"]) is not None,
            "seat_tbc_reason": reasons.get(row["driver_code"]),
        }
        for row in predictions
    ]


def _rank(scored_drivers: list[dict]) -> list[dict]:
    """Sort by score, lowest first, and assign finishing positions."""
    ordered = sorted(scored_drivers, key=lambda d: d["score"])
    return [
        {
            "position": pos,
            "driver_code": driver["driver_code"],
            "driver_name": driver["driver_name"],
            "team": driver["team"],
            "factors": driver["factors"],
            "model_attribution": driver.get("model_attribution"),
        }
        for pos, driver in enumerate(ordered, 1)
    ]


def _response(
    year: int,
    round_num: int,
    gp_name: str,
    body: dict[str, Any],
) -> dict:
    """Wrap a prediction body in the fields every response carries."""
    return {
        "year": year,
        "round": round_num,
        "grand_prix": gp_name,
        "generated_at": datetime.now(UTC).isoformat(),
        "logic_version": PREDICTION_LOGIC_VERSION,
        "accuracy": get_accuracy_stats(),
        **body,
    }


def _rejected_roster(year: int, round_num: int, violation: RosterViolation) -> dict:
    """The body for a grid that cannot be real: no prediction, and why.

    Nothing is saved and the snapshot store is never written (it only stores
    a result with predictions), so the previous snapshot stays live.
    """
    logger.error(
        "predictions.roster_invalid",
        year=year,
        round=round_num,
        cars=violation.cars,
        over_limit={team: list(codes) for team, codes in violation.over_limit},
    )
    return {
        "predictions": [],
        "risk_predictions": [],
        "error": (
            f"The lineup failed its check ({violation.describe()}), so this prediction was not "
            "published and the previous one stays."
        ),
    }


def _race_weather_impact(event_row: Any) -> str:
    """The race-day forecast's call for this round: wet, mixed, dry or unknown.

    Graded from the Command Center's race-day forecast with the risk register's
    cut-offs, point in time (``app.services.race_control.weather_impact``).
    Imported here rather than at module scope: the race_control package's
    facade imports the overview, which imports the prediction service, which
    imports this package, so a module-scope import would be a cycle.
    """
    from app.services.race_control.weather_impact import race_weather_impact

    return race_weather_impact(event_row)


def compute_race_predictions(year: int, round_num: int, *, phase: str | None = None) -> dict:
    """Compute probabilistic race outcome predictions for all drivers.

    Args:
        year: Season year (e.g. 2025).
        round_num: Round number in the season calendar.
        phase: Force a prediction phase. ``PHASE_PRE_QUALIFYING`` ignores the
            qualifying result even when it exists, producing the form-and-history
            call for comparison against the post-qualifying one. ``None`` (the
            default) lets the available data decide, which is what every caller
            did before phases existed.

    Returns:
        Dict matching the REST response shape with predictions for all
        drivers sorted by predicted finishing position, including
        confidence ranges and reasoning factors.
    """
    forced_pre_qualifying = normalise_phase(phase) == PHASE_PRE_QUALIFYING
    event = _load_event_context(year, round_num)
    session = _load_session_data(year, round_num, event.event_row, forced_pre_qualifying)
    support = _load_supporting_data(year, round_num, event.circuit_key)
    roster = _build_roster(year, round_num, event, session)
    resolved_phase = PHASE_PRE_QUALIFYING if session.is_pre_qualifying else PHASE_POST_QUALIFYING

    stages = (event, session, support, roster)
    warnings = [warning for stage in stages for warning in stage.warnings]
    data_sources = [source for stage in stages for source in stage.data_sources]

    violation = roster_violation(roster.drivers)
    if violation is not None:
        body = _rejected_roster(year, round_num, violation)
        return _response(
            year,
            round_num,
            event.gp_name,
            {**body, "data_sources": data_sources, "prediction_phase": resolved_phase, "warnings": warnings},
        )

    weather_impact = _race_weather_impact(event.event_row)

    if not roster.drivers:
        logger.error("predictions.no_driver_data", year=year, round=round_num)
        return _response(
            year,
            round_num,
            event.gp_name,
            {
                "data_sources": data_sources,
                "predictions": [],
                "risk_predictions": [],
                "prediction_review": get_prediction_review(year, round_num),
                "prediction_phase": resolved_phase,
                "weather_impact": weather_impact,
                "warnings": [*warnings, "No driver data available for predictions"],
            },
        )

    signals = RaceSignals(
        year=year,
        round_num=round_num,
        active_weights=_active_weights(session, support),
        ml_blend_weight=ML_BLEND_WEIGHT,
        adaptive_weight=ADAPTIVE_CORRECTION_WEIGHT,
        circuit_history=support.circuit_history,
        constructor_standings=support.constructor_standings,
        driver_standings=support.driver_standings,
        grid_deltas=support.grid_deltas,
        sprint_positions=support.sprint_positions,
        had_sprint=support.had_sprint,
        recent_sprint_form=support.recent_sprint_form,
        adaptive_corrections=support.adaptive_corrections,
        is_pre_qualifying=session.is_pre_qualifying,
    )

    results = [score_driver(driver, signals) for driver in roster.drivers]
    scored_drivers = [result.scored for result in results]
    scored_by_code = {result.scored["driver_code"]: result.scored for result in results}

    if any(result.used_recent_form for result in results):
        data_sources.append("last_5_races")
    if any(result.used_model for result in results):
        data_sources.append("trained_ml_model")
    if any(result.used_adaptive for result in results):
        data_sources.append("adaptive_history")

    predictions = _with_seat_status(_rank(scored_drivers), roster.drivers)
    risk_predictions = _compute_risk_predictions(predictions, scored_by_code, year, round_num)
    predictions, probabilities, probability_warnings = add_probabilities(
        predictions,
        {code: scored["score"] for code, scored in scored_by_code.items()},
        {row["driver_code"]: row["dnf_risk_pct"] for row in risk_predictions},
        (year, round_num, resolved_phase),
    )
    warnings = [*warnings, *probability_warnings]
    result = _response(
        year,
        round_num,
        event.gp_name,
        {
            "data_sources": sorted(set(data_sources)),
            "predictions": predictions,
            "risk_predictions": risk_predictions,
            "probabilities": probabilities,
            "prediction_phase": resolved_phase,
            "weather_impact": weather_impact,
            "warnings": warnings or None,
        },
    )

    # Nothing is recorded here: a call reaches prediction history only once the
    # service has stored it as a snapshot, so a call the endpoint refuses never
    # does. The review therefore scores this call itself, not history's last one.
    review = get_prediction_review(year, round_num, phase=resolved_phase, call=prediction_call(result))
    result = {**result, "prediction_review": review}

    logger.info(
        "predictions.computed",
        year=year,
        round=round_num,
        drivers=len(predictions),
        data_sources=data_sources,
        pre_qualifying=session.is_pre_qualifying,
    )

    return result
