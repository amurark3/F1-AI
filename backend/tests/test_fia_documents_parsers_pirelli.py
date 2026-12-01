"""The 2026 Mexico City GP's Pirelli preview."""

from __future__ import annotations

from pathlib import Path

import pytest

from app.data.fia_documents.parsers.pirelli import TyreNomination, parse_pirelli_preview
from app.data.fia_documents.text import DocumentParseError
from tests.fia_documents_support import mexico

pytestmark = pytest.mark.unit


def test_mexico_runs_c3_hard_c4_medium_c5_soft_whatever_order_they_are_listed_in():
    assert parse_pirelli_preview(mexico(2)[1]) == TyreNomination(
        hard="C3", medium="C4", soft="C5", q3="C5", mandatory_race=("C3", "C4")
    )


def test_the_q3_and_mandatory_tyres_are_optional():
    result = parse_pirelli_preview("Compound\nC1\nC2\nC3\nIntermediate\n")

    assert (result.hard, result.medium, result.soft) == ("C1", "C2", "C3")
    assert result.q3 is None
    assert result.mandatory_race == ()


@pytest.mark.parametrize(
    "text",
    [
        "no compounds here",
        "Compound\nC3\nC4\nIntermediate\n",
        "Compound\nC3\nC4\nC5\nC1\nIntermediate\n",
        "Compound\nC3\nC3\nC4\nIntermediate\n",
    ],
)
def test_anything_but_three_distinct_compounds_is_refused(text):
    with pytest.raises(DocumentParseError):
        parse_pirelli_preview(text)


def test_the_range_runs_from_c1_to_c6():
    result = parse_pirelli_preview("Compound\nC6\nC4\nC5\nIntermediate\nQ3 tyre\nC6\nMandatory race tyres\nC4\nC5\n")

    assert (result.hard, result.medium, result.soft, result.q3) == ("C4", "C5", "C6", "C6")
    assert result.mandatory_race == ("C4", "C5")


PREVIEWS = Path(__file__).parent / "fixtures" / "fia_documents" / "circuit_notes_2026"


def test_qatar_v2_wraps_one_compound_above_the_heading():
    text = (PREVIEWS / "qatar_doc13_pirelli_preview_v2.txt").read_text(encoding="utf-8")

    assert parse_pirelli_preview(text) == TyreNomination(
        hard="C1", medium="C2", soft="C3", q3="C3", mandatory_race=("C1", "C2")
    )


@pytest.mark.parametrize(
    ("name", "compounds"),
    [
        ("las_vegas_doc13_pirelli_preview_v2.txt", ("C3", "C4", "C5")),
        ("las_vegas_doc27_pirelli_preview_v3.txt", ("C3", "C4", "C5")),
        ("monaco_doc3_pirelli_preview.txt", ("C3", "C4", "C5")),
        ("australian_doc12_pirelli_preview_v2.txt", ("C3", "C4", "C5")),
        ("qatar_doc2_pirelli_preview.txt", ("C1", "C2", "C3")),
    ],
)
def test_the_other_previews_read_as_before(name, compounds):
    result = parse_pirelli_preview((PREVIEWS / name).read_text(encoding="utf-8"))

    assert (result.hard, result.medium, result.soft) == compounds


def test_a_compound_above_the_heading_still_has_to_make_exactly_three():
    with pytest.raises(DocumentParseError):
        parse_pirelli_preview("C1\nCompound\nC2\nC3\nC4\nIntermediate\n")
