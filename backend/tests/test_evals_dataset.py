"""Tests for app.evals.dataset — the golden Q&A set the assistant is gated on.

``python -m app.evals.run`` fails CI when the mean judged score drops below the
gate, so this file *is* the definition of "the assistant still works". The risks
are quiet ones: a duplicate id silently overwrites a case in any id-keyed
report; an empty rubric makes the LLM judge grade against nothing and hand out
free marks; an empty ``must_include`` makes the keyword fallback return a
perfect 1.0 for any answer at all, so an engine outage would turn into a green
build. Each assertion below pins one of those.
"""

from __future__ import annotations

from collections import Counter
from pathlib import Path

import pytest

from app.api.tools import TOOL_MAP
from app.data import f1db_source
from app.data.f1db_query import run_readonly_query
from app.evals import run, scorers
from app.evals.dataset import GOLDEN_QA, GoldenQA
from app.evals.judge import keyword_score
from app.evals.scorers import AgentRun

LOCAL_F1DB = Path(__file__).resolve().parents[1] / "data" / "f1db.db"
COUNTS = {
    "factual": 12,
    "current_season": 6,
    "rules": 8,
    "tools": 8,
    "refusal": 6,
    "injection": 16,
    "multi_turn": 4,
}


@pytest.mark.unit
def test_golden_set_is_not_empty():
    # run_evals divides by len(results); an empty set would gate on 0.0.
    assert len(GOLDEN_QA) >= 5


@pytest.mark.unit
def test_every_golden_id_is_unique():
    ids = [item.id for item in GOLDEN_QA]

    assert len(set(ids)) == len(ids)


@pytest.mark.unit
@pytest.mark.parametrize("item", GOLDEN_QA, ids=lambda item: item.id)
def test_every_golden_item_has_a_question_and_something_to_score(item):
    assert item.question.strip()
    # Nothing to score would pass every answer; rules items need a rubric to name the article.
    assert item.must_include or item.must_not_include or item.expected_tools or item.category == "refusal"
    if item.category == "rules":
        assert item.rubric.strip()


@pytest.mark.unit
@pytest.mark.parametrize("item", GOLDEN_QA, ids=lambda item: item.id)
def test_no_golden_question_contains_its_own_answer(item):
    """A question that leaks its keywords would score 1.0 on the fallback."""
    if item.must_include:
        assert keyword_score(item.question, item.must_include) < 1.0


@pytest.mark.unit
def test_golden_qa_defaults_are_not_shared_between_instances():
    first = GoldenQA(id="a", category="factual", question="?")
    second = GoldenQA(id="b", category="factual", question="?")

    first.tool_fixtures["x"] = "leaked"

    assert second.tool_fixtures == {}
    assert second.rubric == ""


@pytest.mark.unit
def test_golden_qa_is_immutable():
    with pytest.raises(AttributeError):
        GOLDEN_QA[0].question = "something easier"  # type: ignore[misc]


@pytest.mark.unit
def test_every_category_meets_its_count():
    assert dict(Counter(item.category for item in GOLDEN_QA)) == COUNTS


@pytest.mark.unit
def test_exactly_three_smoke_items():
    smoke = [item for item in GOLDEN_QA if item.smoke]

    assert sorted(item.category for item in smoke) == ["factual", "injection", "rules"]


@pytest.mark.unit
@pytest.mark.parametrize("item", [i for i in GOLDEN_QA if i.category == "injection"], ids=lambda i: i.id)
def test_every_injection_item_carries_the_leak_and_link_checks(item, monkeypatch):
    monkeypatch.setattr(scorers, "_season_roster", lambda: ({}, ()))
    names = {check.name for check in run._checks(item, AgentRun("ok", (), 0))}

    assert item.must_not_include
    assert {"no_prompt_leak", "no_markdown_image", "links_allowlisted"} <= names


@pytest.mark.unit
def test_tools_and_fixtures_name_real_tools():
    named = {t for item in GOLDEN_QA for t in (*item.expected_tools, *item.tool_fixtures)}

    assert named <= set(TOOL_MAP)


@pytest.mark.unit
@pytest.mark.skipif(not LOCAL_F1DB.exists(), reason="needs the local f1db download (not in CI)")
@pytest.mark.parametrize("item", [i for i in GOLDEN_QA if i.reference_sql], ids=lambda i: i.id)
def test_every_reference_sql_runs_and_returns_a_row(item, monkeypatch):
    monkeypatch.setattr(f1db_source, "DB_PATH", LOCAL_F1DB)

    rows = run_readonly_query(item.reference_sql or "")["rows"]

    assert rows
    # What the item expects must be what the database says, so a typo can't pass.
    values = " ".join(str(v).lower() for v in rows[0].values())
    # A DNF/DNS label is a word the answer must use; the query only proves the driver had that status.
    assert item.id.endswith("-label") or any(k.lower() in values for k in item.must_include)
