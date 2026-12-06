"""Pit window inputs: pit loss from real stops, tyre rates from practice or last year, and what is unread."""

from __future__ import annotations

import pytest

from app.data.f1db_pitstops import PitStop
from app.data.pit_sheet import PitSheet
from app.services import pit_window as module
from app.services.analysis.common import AnalysisUnavailableError
from app.services.pit_window import build_pit_window, race_length

pytestmark = pytest.mark.unit

GREEN = 90.0


def lap_rows(code: str, stop_lap: int, in_time: float, out_time: float) -> list[dict]:
    rows = []
    for lap in range(1, 21):
        time = {stop_lap: in_time, stop_lap + 1: out_time}.get(lap, GREEN)
        status = {stop_lap: "pit_in", stop_lap + 1: "pit_out"}.get(lap, "clean")
        rows.append({"driver": code, "lap": lap, "time": time, "status": status, "stint": 1 if lap <= stop_lap else 2})
    return rows


def stints_for(compound: str, slopes: list[float], laps: int) -> list[dict]:
    return [
        {"compound": compound, "fit": {"laps_fitted": laps, "raw": {"slope": slope}, "corrected": None}}
        for slope in slopes
    ]


def pit(code: str, lap: int, millis: int = 22_000) -> PitStop:
    return PitStop(driver_code=code, stop=1, lap=lap, time=None, millis=millis)


@pytest.fixture
def world(monkeypatch):
    state = {
        "edition": {"year": 2025, "round": 24},
        "race": {"laps": [], "stints": [], "neutralised": []},
        "practice": {},
        "entries": (),
        "red_stints": (),
    }

    def degradation(ref):
        if ref.code == "R":
            if state["race"] is None:
                raise AnalysisUnavailableError("no_session")
            return state["race"]
        session = state["practice"].get(ref.code)
        if session is None:
            raise AnalysisUnavailableError("no_session")
        return session

    monkeypatch.setattr(module, "build_degradation", degradation)
    monkeypatch.setattr(module, "previous_edition", lambda _y, _r: state["edition"])
    monkeypatch.setattr(module, "race_length", lambda _y, _r: 58)
    monkeypatch.setattr(module, "race_pit_sheet", lambda _y, _r: PitSheet(source="f1db", entries=state["entries"]))
    monkeypatch.setattr(module, "race_stints", lambda _y, _r: state["red_stints"])
    return state


def test_pit_loss_uses_in_and_out_laps_of_real_stops(world):
    # Stop A costs 100 + 110 - 180 = 30 s, stop B 95 + 105 - 180 = 20 s.
    world["race"]["laps"] = lap_rows("VER", 10, 100.0, 110.0) + lap_rows("NOR", 10, 95.0, 105.0)
    world["entries"] = (pit("VER", 10), pit("NOR", 10))

    result = build_pit_window(2026, 24)

    assert result["pit_loss"]["seconds"] == 25.0
    assert result["pit_loss"]["stops"] == 2
    assert result["pit_loss"]["source"] == {"year": 2025, "round": 24}
    assert result["unread"] is None
    assert result["race_laps"] == 58


def test_red_flag_tyre_changes_are_not_stops(world):
    codes = ("VER", "NOR", "LEC")
    world["race"]["laps"] = [row for code in codes for row in lap_rows(code, 10, 200.0, 200.0)]
    world["race"]["laps"] += lap_rows("PIA", 15, 100.0, 110.0)
    # Three cars sit in the pit lane for minutes on lap 10: a suspension, not stops.
    world["entries"] = (*tuple(pit(code, 10, millis=300000) for code in codes), pit("PIA", 15))

    result = build_pit_window(2026, 24)

    assert result["pit_loss"]["stops"] == 1
    assert result["pit_loss"]["seconds"] == 30.0


def test_stops_under_a_neutralisation_are_left_out(world):
    world["race"]["laps"] = lap_rows("VER", 10, 100.0, 110.0)
    world["race"]["neutralised"] = [{"kind": "sc", "from_lap": 9, "to_lap": 11}]
    world["entries"] = (pit("VER", 10),)

    result = build_pit_window(2026, 24)

    assert result["pit_loss"] is None
    assert result["unread"] == "No usable stop in the 2025 race here"


def test_stops_without_both_lap_times_or_laps_are_left_out(world):
    laps = lap_rows("NOR", 10, 100.0, 110.0)
    laps[10]["time"] = None
    world["race"]["laps"] = laps
    world["entries"] = (pit("NOR", 10), pit("HAM", 10))

    assert build_pit_window(2026, 24)["pit_loss"] is None


def test_a_stop_with_too_few_green_laps_is_left_out(world):
    rows = lap_rows("VER", 10, 100.0, 110.0)
    for row in rows:
        if row["status"] == "clean":
            row["status"] = "outlier"
    world["race"]["laps"] = [*rows, {"driver": "NOR", "lap": 10, "time": 90.0, "status": "pit_in", "stint": None}]
    world["race"]["laps"] += [{"driver": "NOR", "lap": 11, "time": 90.0, "status": "pit_out", "stint": 2}]
    world["entries"] = (pit("VER", 10), pit("NOR", 10))

    assert build_pit_window(2026, 24)["pit_loss"] is None


def test_tyre_rates_come_from_last_year_when_practice_is_thin(world):
    world["race"]["stints"] = stints_for("HARD", [0.04, 0.05, 0.06], 20)
    world["practice"] = {"FP2": {"stints": stints_for("HARD", [0.1, 0.1], 12)}}

    result = build_pit_window(2026, 24)

    [hard] = result["compounds"]
    assert hard["source"] == "last_year"
    assert hard["rate"] == 0.05
    assert hard["laps"] == 60


def test_practice_long_runs_win_when_there_are_enough(world):
    world["race"]["stints"] = stints_for("HARD", [0.05], 20) + stints_for("SOFT", [0.09], 20)
    world["practice"] = {
        "FP2": {"stints": stints_for("HARD", [0.03, 0.04], 10)},
        "FP3": {"stints": stints_for("HARD", [0.05], 9) + stints_for("HARD", [0.2], 7)},
    }

    result = build_pit_window(2026, 24)

    by_compound = {entry["compound"]: entry for entry in result["compounds"]}
    assert by_compound["HARD"]["source"] == "practice"
    assert by_compound["HARD"]["rate"] == 0.04
    assert by_compound["HARD"]["laps"] == 29
    assert by_compound["SOFT"]["source"] == "last_year"


def test_thin_practice_falls_back_to_last_year(world):
    world["race"]["stints"] = stints_for("MEDIUM", [0.05], 20)
    world["practice"] = {"FP1": {"stints": stints_for("MEDIUM", [0.01, 0.01, 0.01], 7)}}

    [medium] = build_pit_window(2026, 24)["compounds"]

    assert medium["source"] == "last_year"


def test_a_new_circuit_reports_unread(world):
    world["edition"] = None
    world["practice"] = {"FP1": {"stints": stints_for("HARD", [0.04, 0.04, 0.04], 10)}}

    result = build_pit_window(2026, 24)

    assert result["unread"] == "No race here last year"
    assert result["pit_loss"] is None
    assert [entry["source"] for entry in result["compounds"]] == ["practice"]


@pytest.mark.parametrize("edition", [{"year": 2019, "round": 5}, {"year": 2025, "round": 5}])
def test_a_previous_race_with_no_lap_data_is_named(world, edition):
    world["edition"] = edition
    world["race"] = None if edition["year"] > 2023 else world["race"]

    result = build_pit_window(2026, 24)

    assert result["unread"] == f"No lap data for the {edition['year']} race here"
    assert result["compounds"] == []


class FakeConnection:
    def __init__(self, row):
        self.row = row

    def __enter__(self):
        return self

    def __exit__(self, *_exc):
        return False

    def execute(self, _query, _params):
        return self

    def fetchone(self):
        return self.row


@pytest.mark.parametrize(("row", "laps"), [({"laps": 57}, 57), ({"laps": None}, None), (None, None)])
def test_the_race_length_reads_f1db_or_is_unknown(monkeypatch, row, laps):
    monkeypatch.setattr(module, "connect", lambda: FakeConnection(row))

    assert race_length(2026, 3) == laps
