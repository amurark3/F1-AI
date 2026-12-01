"""The circuit-notes builder over Qatar's real Pirelli preview and circuit map."""

from __future__ import annotations

from pathlib import Path

import pytest

from app.data.fia_documents import circuit_notes
from app.data.fia_documents.circuit_notes import CIRCUIT_NOTES_TTL_SECONDS, build_circuit_notes
from app.data.fia_documents.document import SourceDocument
from app.utils.ttl_cache import TtlCache
from tests.fia_documents_support import MEXICO_EVENT, hold

pytestmark = pytest.mark.unit

FIXTURES = Path(__file__).parent / "fixtures" / "fia_documents" / "circuit_notes_2026"
MAP_TITLE = "Competition Notes - Circuit Map, Pit Lane Drawing, Emergency Exits Map and Red Zone"
PIRELLI_TITLE = "Competition Notes - Pirelli Preview"
GOOD_PIRELLI = "Compound\nC1\nC2\nC3\nIntermediate\n"


def doc(number: int, title: str, text: str | None, published: str = "25.11.26 17:40", error: str | None = None):
    return SourceDocument(
        url=f"https://fia.test/doc{number}.pdf",
        event=MEXICO_EVENT,
        title=f"Doc {number} - {title}",
        published=published,
        sha256="0" * 64,
        fetched_at="2026-11-25T17:00:00+00:00",
        text=text,
        error=error,
    )


def fixture_text(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


class Clock:
    now = 0.0

    def __call__(self) -> float:
        return self.now


@pytest.fixture
def clock(monkeypatch) -> Clock:
    tick = Clock()
    monkeypatch.setattr(circuit_notes, "_CACHE", TtlCache(clock=tick))
    return tick


@pytest.fixture
def held(tmp_path, monkeypatch, clock):
    def put(*documents: SourceDocument) -> None:
        hold(monkeypatch, tmp_path / "fia", documents)

    return put


def test_qatar_gives_the_tyres_and_the_layout_each_with_the_document_they_came_from(held):
    held(
        doc(2, PIRELLI_TITLE, fixture_text("qatar_doc2_pirelli_preview.txt")),
        doc(7, MAP_TITLE, fixture_text("qatar_doc7_circuit_map.txt"), published="26.11.26 21:06"),
    )

    body = build_circuit_notes(2026, 19)

    assert (body["year"], body["round"]) == (2026, 19)
    assert body["tyres"] == {
        "hard": "C1",
        "medium": "C2",
        "soft": "C3",
        "q3": "C3",
        "mandatory_race": ("C1", "C2"),
        "source": {
            "number": 2,
            "title": f"Doc 2 - {PIRELLI_TITLE}",
            "url": "https://fia.test/doc2.pdf",
            "published_at": "2026-11-25T16:40:00+00:00",
        },
    }
    assert body["tyres_unread"] is None
    assert body["layout_unread"] is None
    layout = body["layout"]
    assert layout["lap_km"] == 5.419
    assert layout["sectors_km"] == (2.073, 1.594, 1.752)
    assert layout["overtake"]["detection"] == {"text": "Exit T16", "corner": 16, "offset_m": 0}
    assert layout["straight_mode"][2] == {
        "zone": "A3",
        "normal_grip": {"text": "70m after T10", "corner": 10, "offset_m": 70},
        "low_grip": None,
    }
    assert layout["source"] == {
        "number": 7,
        "title": f"Doc 7 - {MAP_TITLE}",
        "url": "https://fia.test/doc7.pdf",
        "published_at": "2026-11-26T20:06:00+00:00",
    }


def test_qatar_cites_the_v2_preview_that_supersedes_doc_2(held):
    held(
        doc(2, PIRELLI_TITLE, fixture_text("qatar_doc2_pirelli_preview.txt")),
        doc(13, PIRELLI_TITLE + " V2", fixture_text("qatar_doc13_pirelli_preview_v2.txt")),
    )

    tyres = build_circuit_notes(2026, 19)["tyres"]

    assert (tyres["hard"], tyres["medium"], tyres["soft"], tyres["source"]["number"]) == ("C1", "C2", "C3", 13)


def test_monaco_has_no_zones_but_has_overtake_points(held):
    held(doc(7, MAP_TITLE, fixture_text("monaco_doc7_circuit_map.txt")))

    layout = build_circuit_notes(2026, 19)["layout"]

    assert layout["straight_mode"] == ()
    assert layout["overtake"]["activation"]["text"] == "40m after T18"


def test_the_highest_numbered_document_that_parses_wins(held):
    held(
        doc(2, PIRELLI_TITLE, "Compound\nC1\nC2\nC4\nIntermediate\n"),
        doc(13, PIRELLI_TITLE + " V2", GOOD_PIRELLI),
        doc(20, PIRELLI_TITLE + " V3", "nothing readable"),
    )

    tyres = build_circuit_notes(2026, 19)["tyres"]

    assert (tyres["soft"], tyres["source"]["number"]) == ("C3", 13)


def test_a_preview_that_never_parses_says_why_and_leaves_tyres_null(held):
    held(doc(2, PIRELLI_TITLE, "nothing readable"), doc(3, PIRELLI_TITLE + " V2", None, error="pdf unreadable"))

    body = build_circuit_notes(2026, 19)

    assert body["tyres"] is None
    assert body["tyres_unread"] == "pdf unreadable"
    assert body["layout"] is None
    assert body["layout_unread"] is None


def test_a_circuit_map_that_never_parses_says_why(held):
    held(doc(7, MAP_TITLE, "nothing readable"))

    body = build_circuit_notes(2026, 19)

    assert body["layout"] is None
    assert "lap length" in body["layout_unread"]


def test_a_document_without_text_or_reason_is_still_reported_unread(held):
    held(doc(7, MAP_TITLE, None))

    assert build_circuit_notes(2026, 19)["layout_unread"] == "the document's text was not collected"


def test_an_unpublished_round_gives_nothing_to_read(held):
    held()

    body = build_circuit_notes(2026, 19)

    assert (body["tyres"], body["tyres_unread"], body["layout"], body["layout_unread"]) == (None, None, None, None)


def test_a_round_the_store_has_no_event_for_is_empty(held):
    held(doc(2, PIRELLI_TITLE, GOOD_PIRELLI))

    assert build_circuit_notes(2026, 20)["tyres"] is None


def test_the_answer_is_kept_for_a_minute(held, clock):
    held(doc(2, PIRELLI_TITLE, GOOD_PIRELLI))
    first = build_circuit_notes(2026, 19)
    held(doc(2, PIRELLI_TITLE, "Compound\nC4\nC5\nC6\nIntermediate\n"))

    assert build_circuit_notes(2026, 19) is first
    clock.now = CIRCUIT_NOTES_TTL_SECONDS + 1
    assert build_circuit_notes(2026, 19)["tyres"]["hard"] == "C4"
