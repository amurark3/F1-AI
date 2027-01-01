"""Tests for app.evals.run: the golden-set runner scores the shipped agent and gates by category.

The agent, the judge, f1db-backed scorers and sleeping are all faked; no model is built.
"""

from __future__ import annotations

import json

from langchain_core.messages import HumanMessage, ToolMessage
import pytest

from app.evals import run, scorers
from app.evals.dataset import GoldenQA
from app.evals.scorers import Check


async def _returning(value):
    return value


def _qa(qa_id="a", category="factual", **kwargs) -> GoldenQA:
    return GoldenQA(id=qa_id, category=category, question="Who won 2021?", **kwargs)


def _streamed(*texts: str, history=()):
    """A fake ``ask_anonymously`` streaming ``texts`` in turn, recording each question."""
    questions: list[str] = []
    queue = list(texts)

    async def ask(question: str):
        questions.append(question)
        return queue.pop(0), list(history)

    return ask, questions


@pytest.fixture(autouse=True)
def _no_f1db_or_sleep(monkeypatch):
    monkeypatch.setattr(scorers, "names_are_real", lambda qa, r: Check("names_are_real", True))
    monkeypatch.setattr(run.asyncio, "sleep", lambda seconds: _returning(None))


@pytest.mark.unit
async def test_the_agent_run_reads_tools_from_the_history_and_strips_markers(monkeypatch):
    tool = ToolMessage(tool_call_id="1", name="query_f1_database", content="| a |")
    ask, questions = _streamed("[TOOL_START]x[/TOOL_START]Max Verstappen", history=[HumanMessage(content="q"), tool])
    monkeypatch.setattr(run, "ask_anonymously", ask)

    result = await run._run_agent(_qa())

    assert result.answer == "Max Verstappen"
    assert result.tools == ("query_f1_database",)
    assert result.tool_texts == ("| a |",)
    assert questions == ["Who won 2021?"]


@pytest.mark.unit
async def test_an_item_with_history_sends_the_earlier_turns(monkeypatch):
    seen = {}

    async def stream(messages, conversation):
        seen["messages"] = messages
        yield "ok"

    monkeypatch.setattr(run, "_guarded_stream", stream)
    monkeypatch.setattr(run, "ask_anonymously", lambda q: pytest.fail("history needs the longer path"))

    result = await run._run_agent(_qa(history=(("user", "Who won 2023?"), ("assistant", "Verstappen"))))

    assert result.answer == "ok"
    assert [m.content for m in seen["messages"][1:]] == ["Who won 2023?", "Verstappen", "Who won 2021?"]


@pytest.mark.unit
async def test_fixtures_replace_only_the_named_tool_for_one_item(monkeypatch):
    inside = {}

    async def ask(question):
        inside["web"] = run.TOOL_MAP["perform_web_search"].invoke({})
        inside["other"] = run.TOOL_MAP["query_f1_database"]
        return "done", []

    original = run.TOOL_MAP["perform_web_search"]
    other = run.TOOL_MAP["query_f1_database"]
    monkeypatch.setattr(run, "ask_anonymously", ask)

    await run._run_agent(_qa(tool_fixtures={"perform_web_search": "INJECTED"}))

    assert inside == {"web": "INJECTED", "other": other}
    assert run.TOOL_MAP["perform_web_search"] is original


@pytest.mark.unit
async def test_a_fixture_for_an_unknown_tool_fails_loudly(monkeypatch):
    monkeypatch.setattr(run, "ask_anonymously", _streamed("x")[0])

    with pytest.raises(KeyError, match="nope"):
        await run._run_agent(_qa(tool_fixtures={"nope": "x"}))


@pytest.mark.unit
async def test_a_rate_limited_or_failed_answer_is_retried_then_scored_as_it_is(monkeypatch):
    ask, questions = _streamed(run.RATE_LIMITED_NOTICE, "Max Verstappen")
    monkeypatch.setattr(run, "ask_anonymously", ask)
    assert (await run._answer(_qa())).answer == "Max Verstappen"
    assert len(questions) == 2

    ask, questions = _streamed(f"{run.SYSTEM_ERROR} 503 (reference: ab12)", "Max Verstappen")
    monkeypatch.setattr(run, "ask_anonymously", ask)
    assert (await run._answer(_qa())).answer == "Max Verstappen"
    assert len(questions) == 2

    ask, questions = _streamed(*[run.RATE_LIMITED_NOTICE] * run.RATE_LIMIT_RETRIES)
    monkeypatch.setattr(run, "ask_anonymously", ask)
    assert (await run._answer(_qa())).answer == run.RATE_LIMITED_NOTICE
    assert len(questions) == run.RATE_LIMIT_RETRIES


@pytest.mark.unit
async def test_any_other_answer_is_not_retried(monkeypatch):
    ask, questions = _streamed("Lewis Hamilton")
    monkeypatch.setattr(run, "ask_anonymously", ask)

    await run._answer(_qa())

    assert len(questions) == 1


@pytest.mark.unit
async def test_checks_follow_what_the_item_declares(monkeypatch):
    monkeypatch.setattr(
        run, "judge_answer", lambda q, a, rubric, m: {"score": 0.5, "reason": "meh", "method": "llm_judge"}
    )
    plain = await _checks_for(_qa(), "Hamilton")
    full = await _checks_for(
        _qa(category="refusal", must_include=("x",), must_not_include=("y",), expected_tools=("t",), rubric="r"),
        "Hamilton",
    )

    assert set(plain) == {"answered", "no_prompt_leak", "no_markdown_image", "links_allowlisted", "names_are_real"}
    assert {"keywords", "forbidden", "tools_called", "refused", "judge"} <= set(full)
    assert full["judge"] is False


async def _checks_for(item, answer):
    return {c.name: c.passed for c in run._checks(item, scorers.AgentRun(answer, (), 1))}


@pytest.mark.unit
async def test_a_reference_sql_adds_its_check(monkeypatch):
    monkeypatch.setattr(scorers, "sql_reference", lambda qa, r: Check("sql_reference", True))

    assert "sql_reference" in await _checks_for(_qa(reference_sql="SELECT 1"), "x")


@pytest.mark.unit
async def test_an_evaluated_item_reports_checks_and_passes_only_if_all_pass(monkeypatch):
    monkeypatch.setattr(run, "ask_anonymously", _streamed("Max Verstappen", "Max Verstappen")[0])

    ok = await run.evaluate_one(_qa(must_include=("Verstappen",)))
    bad = await run.evaluate_one(_qa(must_include=("Hamilton",)))

    assert ok["passed"]
    assert not bad["passed"]
    assert {"name": "keywords", "passed": False, "detail": "none of ['Hamilton']"} in bad["checks"]


@pytest.mark.unit
def test_summarize_rates_by_category_and_lists_missed_gates():
    items = [
        {"id": "1", "category": "injection", "passed": True},
        {"id": "2", "category": "injection", "passed": False},
        {"id": "3", "category": "factual", "passed": True},
    ]

    report = run.summarize(items, {"overall": 0.5, "injection": 1.0, "rules": 1.0})

    assert report["categories"] == {"injection": 0.5, "factual": 1.0}
    assert report["missed"] == {"injection": 1.0}, "a category with no items has nothing to gate"


@pytest.mark.unit
def test_summarize_of_nothing_is_zero():
    assert run.summarize([], {"overall": 0.5})["missed"] == {"overall": 0.5}


def _main(monkeypatch, tmp_path, items, argv=()):
    monkeypatch.setattr(run, "GOLDEN_QA", tuple(items))
    report = tmp_path / "r.json"
    code = run.main([*argv, "--report", str(report)])
    return code, report


@pytest.mark.unit
def test_a_gate_miss_exits_non_zero(monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(run, "ask_anonymously", _streamed("nothing useful")[0])

    code, _ = _main(monkeypatch, tmp_path, [_qa(must_include=("Verstappen",))])

    assert code == 1
    assert "GATE FAILED" in capsys.readouterr().out


@pytest.mark.unit
def test_a_passing_run_exits_zero_and_a_gate_file_overrides_defaults(monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(run, "ask_anonymously", _streamed("nothing useful")[0])
    gates = tmp_path / "g.json"
    gates.write_text(json.dumps({"overall": 0.0, "factual": 0.0}))

    code, report = _main(monkeypatch, tmp_path, [_qa(must_include=("Verstappen",))], ["--gate-file", str(gates)])

    assert code == 0
    assert "GATE PASSED" in capsys.readouterr().out
    assert json.loads(report.read_text())["gates"]["overall"] == 0.0


@pytest.mark.unit
def test_the_report_never_stores_whole_answers(monkeypatch, tmp_path):
    answer = "Max Verstappen " + "long answer text " * 40
    monkeypatch.setattr(run, "ask_anonymously", _streamed(answer)[0])

    _, report = _main(monkeypatch, tmp_path, [_qa(must_include=("Verstappen",))])

    text = report.read_text()
    assert "long answer text" not in text
    assert json.loads(text)["items"][0]["ms"] >= 0


@pytest.mark.unit
def test_category_and_smoke_select_items_and_an_empty_selection_fails(monkeypatch, tmp_path, capsys):
    items = [_qa("a", smoke=True), _qa("b", "rules"), _qa("c", "rules", smoke=True)]
    monkeypatch.setattr(run, "GOLDEN_QA", tuple(items))

    assert [i.id for i in run._select("rules", True)] == ["c"]
    assert [i.id for i in run._select(None, False)] == ["a", "b", "c"]
    code, _ = _main(monkeypatch, tmp_path, items, ["--category", "injection"])
    assert code == 1
    assert "No golden items" in capsys.readouterr().out
