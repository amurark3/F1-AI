"""Corrected race pace: which laps count, what is taken out of them, and how finish and qualifying are read."""

from __future__ import annotations

import pytest

from app.data import qualifying_times as qualifying_module
from app.data.qualifying_times import QualifyingCar, QualifyingTimes, qualifying_times
from app.services import race_pace as module
from app.services.race_pace import build_race_pace

pytestmark = pytest.mark.unit


def laps(code, base, count=12, *, status="clean", compound="MEDIUM", gap=5.0, fuel=0.0):
    return [
        {
            "driver": code,
            "lap": lap,
            "time": base + 0.1 * lap,
            "corrected": base + 0.1 * lap - fuel,
            "tyre_age": lap,
            "compound": compound,
            "status": status,
            "gap_ahead": gap,
        }
        for lap in range(1, count + 1)
    ]


def stint(slope, compound="MEDIUM"):
    return {"compound": compound, "fit": {"raw": {"slope": slope}, "corrected": {"slope": slope}, "laps_fitted": 12}}


def car(code, position, status="Finished"):
    return {"driver_code": code, "position": position, "status": status}


def times(code, q1, q2=None, q3=None):
    return QualifyingCar(code, code, "T", None, (q1, q2, q3), None)


@pytest.fixture
def world(monkeypatch):
    state = {
        "race": {"laps": [], "stints": [stint(0.1)], "assumptions": {"fuel": {"slope_effect": 0.031}}},
        "classification": {"classification": []},
        "quali": None,
    }
    monkeypatch.setattr(module, "build_degradation", lambda _ref: state["race"])
    monkeypatch.setattr(module, "build_session_result", lambda *_a: state["classification"])
    monkeypatch.setattr(module, "qualifying_times", lambda *_a: state["quali"])
    return state


def by_code(payload):
    return {row["driver_code"]: row for row in payload["drivers"]}


def test_neutralised_and_pit_laps_are_excluded(world):
    excluded = ["sc", "vsc", "red", "pit_in", "pit_out", "restart"]
    spoiled = [
        {**row, "status": status, "time": 200.0, "corrected": 200.0}
        for row, status in zip(laps("VER", 90, 6), excluded, strict=True)
    ]
    world["race"]["laps"] = [*spoiled, *laps("VER", 90, 18)[6:], *laps("NOR", 90.5)]
    rows = by_code(build_race_pace(2026, 5))
    assert rows["VER"]["laps_used"] == 12
    assert rows["VER"]["corrected_s"] == 0.0


def test_fuel_and_tyre_corrections_apply(world):
    # Both cars: 12 laps, each lap 0.1 s slower per lap of age (the compound rate), so tyre-corrected pace is flat.
    # NOR's times carry 0.5 s of fuel more than VER's (corrected removes it).
    world["race"]["laps"] = [*laps("VER", 90), *laps("NOR", 90.5, fuel=0.5)]
    payload = build_race_pace(2026, 5)
    rows = by_code(payload)
    assert rows["VER"]["corrected_s"] == 0.0
    assert rows["NOR"]["corrected_s"] == 0.0
    assert rows["NOR"]["raw_s"] == 0.5
    assert rows["VER"]["raw_s"] == 0.0
    assert payload["fuel_s_per_lap"] == 0.031
    assert payload["race_gap_pct"] == {"VER": 0.0, "NOR": 0.0}


def test_gaps_are_to_the_fastest_corrected_driver_in_seconds_and_percent(world):
    world["race"]["laps"] = [*laps("VER", 90), *laps("NOR", 90.9)]
    payload = build_race_pace(2026, 5)
    assert [row["driver_code"] for row in payload["drivers"]] == ["VER", "NOR"]
    assert by_code(payload)["NOR"]["corrected_s"] == 0.9
    assert payload["race_gap_pct"]["NOR"] == round(0.9 / 90 * 100, 3)


def test_a_compound_without_a_rate_is_left_out_and_no_fuel_model_uses_raw_times(world):
    world["race"]["assumptions"] = {"fuel": None}
    world["race"]["laps"] = [*laps("VER", 90), *laps("NOR", 90, compound="HARD"), *laps("ALO", 90.2)]
    payload = build_race_pace(2026, 5)
    assert sorted(by_code(payload)) == ["ALO", "VER"]
    assert payload["too_few_laps"] == ["NOR"]
    assert payload["fuel_s_per_lap"] is None


def test_laps_without_a_time_or_tyre_age_are_left_out(world):
    rows = laps("VER", 90, 14)
    rows[0] = {**rows[0], "time": None}
    rows[1] = {**rows[1], "tyre_age": None}
    world["race"]["laps"] = rows
    assert by_code(build_race_pace(2026, 5))["VER"]["laps_used"] == 12


def test_a_retirement_reads_dnf_not_a_position(world):
    world["race"]["laps"] = [*laps("VER", 90), *laps("NOR", 90.5)]
    world["classification"] = {
        "classification": [car("VER", 1), car("NOR", None, "DNF"), car("ALO", None, "DSQ"), car("STR", None, "DNS")]
    }
    rows = by_code(build_race_pace(2026, 5))
    assert rows["VER"]["finish"] == {"position": 1, "status": "finished"}
    assert rows["NOR"]["finish"] == {"position": None, "status": "dnf"}


def test_a_driver_missing_from_the_classification_has_no_finish(world):
    world["race"]["laps"] = laps("VER", 90)
    world["classification"] = None
    assert by_code(build_race_pace(2026, 5))["VER"]["finish"] is None


def test_quali_uses_the_best_segment_time_as_a_gap_in_percent(world):
    world["race"]["laps"] = [*laps("VER", 90), *laps("NOR", 90.5)]
    world["quali"] = QualifyingTimes(
        "f1db", True, (times("NOR", 80.0, 79.0, 78.0), times("VER", 80.0, 78.5, None), times("ALO", None, None, None))
    )
    rows = by_code(build_race_pace(2026, 5))
    assert rows["NOR"]["quali"] == {"gap_pct": 0.0, "rank": 1, "phase": "Q3"}
    assert rows["VER"]["quali"] == {"gap_pct": round((78.5 / 78.0 - 1) * 100, 3), "rank": 2, "phase": "Q2"}


def test_quali_falls_back_to_openf1_when_f1db_lacks_the_round(world, monkeypatch):
    openf1 = QualifyingTimes("openf1-session-result", False, (times("VER", 80.0, 79.0, 78.0),))
    monkeypatch.setattr(module, "qualifying_times", qualifying_times)
    monkeypatch.setattr(qualifying_module, "_from_f1db", lambda *_a: None)
    monkeypatch.setattr(qualifying_module, "_from_openf1", lambda *_a: openf1)
    world["race"]["laps"] = laps("VER", 90)
    assert by_code(build_race_pace(2026, 5))["VER"]["quali"]["rank"] == 1


def test_too_few_clean_laps_is_listed_not_ranked(world):
    world["race"]["laps"] = [*laps("VER", 90), *laps("STR", 91, 9)]
    payload = build_race_pace(2026, 5)
    assert payload["too_few_laps"] == ["STR"]
    assert "STR" not in by_code(payload)


def test_traffic_filter_off_when_no_interval_data(world):
    world["race"]["laps"] = laps("VER", 90, gap=None)
    assert build_race_pace(2026, 5)["traffic_filter"] is False
    world["race"]["laps"] = laps("VER", 90, gap=2.0)
    assert build_race_pace(2026, 5)["traffic_filter"] is True


def test_no_laps_gives_an_empty_answer(world):
    payload = build_race_pace(2026, 5)
    assert payload["drivers"] == []
    assert payload["race_gap_pct"] == {}
