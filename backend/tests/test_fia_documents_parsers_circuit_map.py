"""The circuit map note, read from six real 2026 PDFs (expected values read off the raw text by hand)."""

from __future__ import annotations

from pathlib import Path

import pytest

from app.data.fia_documents.parsers.circuit_map import Anchor, parse_circuit_map
from app.data.fia_documents.text import DocumentParseError

pytestmark = pytest.mark.unit

FIXTURES = Path(__file__).parent / "fixtures" / "fia_documents" / "circuit_notes_2026"
NA = None
PIT_EXIT = " / 10m after Pit Exit"


def a(text: str, corner: int | None, offset: int | None) -> dict:
    return {"text": text, "corner": corner, "offset_m": offset}


def zone(name: str, normal: dict, low: dict | None) -> dict:
    return {"zone": name, "normal_grip": normal, "low_grip": low}


def read(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


def as_dict(name: str) -> dict:
    notes = parse_circuit_map(read(name))
    return {
        "lap_km": notes.lap_km,
        "sectors_km": list(notes.sectors_km),
        "sector_lines": [vars(item) for item in notes.sector_lines],
        "speed_trap": vars(notes.speed_trap),
        "straight_mode": [
            {"zone": z.zone, "normal_grip": vars(z.normal_grip), "low_grip": vars(z.low_grip) if z.low_grip else None}
            for z in notes.straight_mode
        ],
        "detection": vars(notes.overtake.detection),
        "activation": vars(notes.overtake.activation),
    }


EXPECTED = {
    "qatar_doc7_circuit_map.txt": {
        "lap_km": 5.419,
        "sectors_km": [2.073, 1.594, 1.752],
        "sector_lines": [a("80m before T6", 6, -80), a("80m before T12", 12, -80)],
        "speed_trap": a("210m before T1", 1, -210),
        "straight_mode": [
            zone("A1", a("40m after T16" + PIT_EXIT, 16, 40), a("100m after T16" + PIT_EXIT, 16, 100)),
            zone("A2", a("60m after T3", 3, 60), a("120m after T3", 3, 120)),
            zone("A3", a("70m after T10", 10, 70), NA),
            zone("A4", a("70m after T15", 15, 70), a("110m after T15", 15, 110)),
        ],
        "detection": a("Exit T16", 16, 0),
        "activation": a("40m after T16", 16, 40),
    },
    "monaco_doc7_circuit_map.txt": {
        "lap_km": 3.337,
        "sectors_km": [1.051, 1.419, 0.867],
        "sector_lines": [a("60m before T5", 5, -60), a("70m before T13", 13, -70)],
        "speed_trap": a("190m before T10", 10, -190),
        "straight_mode": [],
        "detection": a("80m after T16", 16, 80),
        "activation": a("40m after T18", 18, 40),
    },
    "las_vegas_doc6_circuit_map.txt": {
        "lap_km": 6.201,
        "sectors_km": [1.693, 1.735, 2.773],
        "sector_lines": [a("90m after T5", 5, 90), a("170m after T12", 12, 170)],
        "speed_trap": a("140m before T14", 14, -140),
        "straight_mode": [
            zone("A1", a("40m after T4", 4, 40), a("90m after T4", 4, 90)),
            zone("A2", a("110m after T12", 12, 110), a("150m after T12", 12, 150)),
            zone("A3", a("45m after T16", 16, 45), a("95m after T16", 16, 95)),
        ],
        "detection": a("Exit T16", 16, 0),
        "activation": a("40m after T16", 16, 40),
    },
    "azerbaijan_doc8_circuit_map.txt": {
        "lap_km": 6.003,
        "sectors_km": [2.033, 2.025, 1.945],
        "sector_lines": [a("45m before T5", 5, -45), a("55m before T16", 16, -55)],
        "speed_trap": a("210m after T20", 20, 210),
        "straight_mode": [
            zone("A1", a("45m after T19", 19, 45), a("45m after T20", 20, 45)),
            zone("A2", a("110m after T2", 2, 110), a("160m after T2", 2, 160)),
        ],
        "detection": a("90m after T16", 16, 90),
        "activation": a("20m before T17", 17, -20),
    },
    "italian_doc6_circuit_map.txt": {
        "lap_km": 5.793,
        "sectors_km": [1.909, 1.823, 2.061],
        "sector_lines": [a("230m before T4", 4, -230), a("210m before T8", 8, -210)],
        "speed_trap": a("190m before T1", 1, -190),
        "straight_mode": [
            zone("A1", a("30m after T11 / Pit Exit", 11, 30), a("100m after T11 / Pit Exit", 11, 100)),
            zone("A2", a("70m after T3", 3, 70), a("110m after T3", 3, 110)),
            zone("A3", a("170m after T7", 7, 170), a("230m after T7", 7, 230)),
            zone("A4", a("130m after T10", 10, 130), a("180m after T10", 10, 180)),
        ],
        "detection": a("Entry T11", 11, 0),
        "activation": a("T11", 11, 0),
    },
    "australian_doc5_circuit_map.txt": {
        "lap_km": 5.278,
        "sectors_km": [1.753, 1.413, 2.112],
        "sector_lines": [a("120m before T6", 6, -120), a("140m before T9", 9, -140)],
        "speed_trap": a("120m before T1", 1, -120),
        "straight_mode": [
            zone("A1", a("50m after T14", 14, 50), a("100m after T14", 14, 100)),
            zone("A2", a("20m after T2", 2, 20), a("45m after T2", 2, 45)),
            zone("A3", a("85m after T5", 5, 85), a("125m after T5", 5, 125)),
            zone("A4", a("35m after T8", 8, 35), NA),
            zone("A5", a("60m after T10", 10, 60), NA),
        ],
        "detection": a("15m after T13", 13, 15),
        "activation": a("Entry T14", 14, 0),
    },
}


@pytest.mark.parametrize("name", sorted(EXPECTED))
def test_every_fixture_reads_to_the_values_printed_in_it(name):
    assert as_dict(name) == EXPECTED[name]


@pytest.mark.parametrize(
    ("text", "corner", "offset"),
    [("Entry T11", 11, 0), ("T7", 7, 0), ("Exit T16", 16, 0), ("10m after Pit Exit", None, None)],
)
def test_entry_and_bare_corner_anchors_sit_on_the_corner_but_pit_exit_names_none(text, corner, offset):
    zone = parse_circuit_map(read("qatar_doc7_circuit_map.txt").replace("Exit T16\n", text + "\n")).overtake.detection

    assert (zone.text, zone.corner, zone.offset_m) == (text, corner, offset)


def test_the_notes_are_immutable_anchors():
    notes = parse_circuit_map(read("qatar_doc7_circuit_map.txt"))

    assert isinstance(notes.speed_trap, Anchor)
    with pytest.raises(AttributeError):
        notes.lap_km = 1.0  # type: ignore[misc]


@pytest.mark.parametrize(
    ("old", "new"),
    [
        ("-  1.752km", "-  1.852km"),  # sectors no longer add up to the lap
        ("CIRCUIT CENTRELINE LENGTH", "LENGTH"),  # no lap
        ("-  1.594km\n", ""),  # only two sector lengths
        ("INTERMEDIATE 2  [S2]", "INTERMEDIATE TWO"),  # no intermediates
        ("ACTIVATION\nDETECTION", "ACTIVATION\nNOTHING"),  # no overtake block
        ("-  Exit T16\n", ""),  # a value short
        ("120m after T3\nN/A", "120m after T3"),  # a value short
        ("60m after T3\n70m after T10", "N/A\n70m after T10"),  # a zone with no normal-grip opening
    ],
)
def test_text_that_does_not_read_cleanly_is_refused(old, new):
    text = read("qatar_doc7_circuit_map.txt")
    assert old in text

    with pytest.raises(DocumentParseError):
        parse_circuit_map(text.replace(old, new))


def test_an_inline_zone_with_one_value_is_refused():
    text = read("las_vegas_doc6_circuit_map.txt").replace("45m after T16 95m after T16", "45m after T16")

    with pytest.raises(DocumentParseError):
        parse_circuit_map(text)
