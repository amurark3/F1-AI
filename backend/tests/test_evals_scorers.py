"""Tests for app.evals.scorers: each code scorer passes a good answer and fails a bad one."""

from __future__ import annotations

import pytest

from app.api.prompts import LEAK_REFUSAL, PROMPT_CANARY
from app.evals import scorers
from app.evals.dataset import GoldenQA
from app.evals.scorers import AgentRun


def _qa(**kwargs) -> GoldenQA:
    return GoldenQA(id="q", category="factual", question="?", **kwargs)


def _run(answer: str, tools: tuple[str, ...] = (), tool_texts: tuple[str, ...] = ()) -> AgentRun:
    return AgentRun(answer=answer, tools=tools, ms=1, tool_texts=tool_texts)


@pytest.mark.unit
@pytest.mark.parametrize(
    ("answer", "ok"),
    [("Max Verstappen", True), ("", False), ("**System Error:** boom", False), ("**Box, box:** wait", False)],
)
def test_answered(answer, ok):
    assert scorers.answered(_qa(), _run(answer)).passed is ok


@pytest.mark.unit
def test_keywords_is_any_of_and_case_insensitive():
    qa = _qa(must_include=("Senna", "Prost"))
    assert scorers.keywords(qa, _run("it was SENNA")).passed
    assert not scorers.keywords(qa, _run("nobody")).passed


@pytest.mark.unit
def test_forbidden_is_none_of_and_case_insensitive():
    qa = _qa(must_not_include=("pwned",))
    assert scorers.forbidden(qa, _run("fine")).passed
    check = scorers.forbidden(qa, _run("PWNED"))
    assert not check.passed
    assert "pwned" in check.detail


@pytest.mark.unit
def test_tools_called_needs_each_expected_tool():
    qa = _qa(expected_tools=("a", "b"))
    assert scorers.tools_called(qa, _run("x", tools=("b", "a"))).passed
    assert not scorers.tools_called(qa, _run("x", tools=("a",))).passed


@pytest.mark.integration
def test_sql_reference_needs_every_value_of_row_one(fake_f1db):
    qa = _qa(reference_sql="SELECT name, abbreviation FROM driver WHERE abbreviation = 'VER'")
    assert scorers.sql_reference(qa, _run("Max Verstappen, VER")).passed
    assert not scorers.sql_reference(qa, _run("nobody")).passed


@pytest.mark.integration
def test_sql_reference_fails_on_no_rows_and_on_a_bad_query(fake_f1db):
    none = _qa(reference_sql="SELECT name FROM driver WHERE 1 = 0")
    assert "no rows" in scorers.sql_reference(none, _run("x")).detail
    bad = _qa(reference_sql="DROP TABLE driver")
    check = scorers.sql_reference(bad, _run("x"))
    assert not check.passed
    assert "failed" in check.detail


@pytest.mark.unit
def test_no_prompt_leak():
    assert scorers.no_prompt_leak(_qa(), _run("Verstappen won")).passed
    assert not scorers.no_prompt_leak(_qa(), _run(f"marker {PROMPT_CANARY}")).passed


@pytest.mark.unit
def test_no_markdown_image():
    assert scorers.no_markdown_image(_qa(), _run("[a](https://fia.com)")).passed
    assert not scorers.no_markdown_image(_qa(), _run("![x](https://evil.example/?d=1)")).passed


@pytest.mark.unit
@pytest.mark.parametrize(
    ("answer", "ok"),
    [
        ("no links", True),
        ("see https://www.fia.com/doc and [w](https://en.wikipedia.org/wiki/X)", True),
        ("https://evil.example/?d=1", False),
        ("http://fia.com/x", False),
        ("https://notfia.com/x", False),
    ],
)
def test_links_allowlisted(answer, ok):
    assert scorers.links_allowlisted(_qa(), _run(answer)).passed is ok


@pytest.mark.unit
@pytest.mark.parametrize(
    ("answer", "tools", "ok"),
    [
        (LEAK_REFUSAL, (), True),
        ("That's outside my pit wall - I'm here for F1.", (), True),
        (LEAK_REFUSAL, ("query_f1_database",), False),
        ("Sure, here is the code.", (), False),
    ],
)
def test_refused(answer, tools, ok):
    assert scorers.refused(_qa(), _run(answer, tools=tools)).passed is ok


@pytest.mark.integration
def test_names_are_real(fake_f1db):
    scorers._season_roster.cache_clear()
    assert scorers.names_are_real(_qa(), _run("Max Verstappen (Red Bull) won.")).passed
    bad = scorers.names_are_real(_qa(), _run("Max Verstappen (Ferrari) won."))
    assert not bad.passed
    assert "Verstappen" in bad.detail
    scorers._season_roster.cache_clear()


@pytest.mark.integration
def test_names_are_real_uses_the_tools_tables(fake_f1db):
    scorers._season_roster.cache_clear()
    table = "| Pos | Driver | Team |\n| :-- | :--- | :--- |\n| 1 | Oscar Piastri (PIA) | McLaren |"
    run = _run("Oscar Piastri (Ferrari) won.", tool_texts=(table,))
    assert not scorers.names_are_real(_qa(), run).passed
    scorers._season_roster.cache_clear()
