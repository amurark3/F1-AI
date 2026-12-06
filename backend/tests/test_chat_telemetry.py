"""One ``chat.turn`` event per chat turn: complete, safe, and always emitted."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage
import pytest
from structlog.testing import capture_logs

from app.api import chat_telemetry, llm as llm_module
from app.api.routers import chat as chat_router
from app.config import LLMProvider

ENGINE = LLMProvider(name="primary", model="m-1", key_env="PRIMARY_KEY", base_url="https://primary.example/v1")
SENTINEL = "ZX-SENTINEL-QUESTION"


class _Llm:
    def __init__(self, responses):
        self._responses = list(responses)

    async def ainvoke(self, _messages):
        result = self._responses.pop(0)
        if isinstance(result, Exception):
            raise result
        return result


class _Tool:
    def __init__(self, result="ok", error=None):
        self._result, self._error = result, error

    def invoke(self, _args):
        if self._error:
            raise self._error
        return self._result


@pytest.fixture(autouse=True)
def _wiring(monkeypatch):
    monkeypatch.setattr(chat_router, "available_providers", lambda: (ENGINE,))
    monkeypatch.setattr(chat_router, "_llm_cache", {})
    monkeypatch.setattr(chat_router, "user_id_from_token", lambda _t: None)
    monkeypatch.setattr(chat_router, "issue_user_token", lambda: "")
    monkeypatch.setattr(chat_router, "save_message", lambda *_a, **_k: None)
    monkeypatch.setattr(chat_router, "tool_runs", chat_router.SingleFlight("chat_tools"))
    monkeypatch.setattr(llm_module, "_resting_until", {})


def _script(monkeypatch, *responses):
    llm = _Llm(responses)
    monkeypatch.setattr(chat_router, "_get_llm", lambda _p, *, with_tools: llm)


def _turn_events(question=SENTINEL):
    app = FastAPI()
    app.include_router(chat_router.router)
    with capture_logs() as logs:
        body = TestClient(app).post("/chat", json={"messages": [{"role": "user", "content": question}]}).text
    return body, [log for log in logs if log["event"] == "chat.turn"]


def _call(name):
    return {"name": name, "args": {}, "id": "c1", "type": "tool_call"}


@pytest.mark.unit
def test_an_answered_turn_emits_one_event_with_tools_and_timing(monkeypatch):
    monkeypatch.setitem(chat_router.TOOL_MAP, "get_race_results", _Tool())
    answer = AIMessage(content="Done.", usage_metadata={"input_tokens": 5, "output_tokens": 2, "total_tokens": 7})
    _script(monkeypatch, AIMessage(content="", tool_calls=[_call("get_race_results")]), answer)

    _, events = _turn_events()

    assert len(events) == 1
    event = events[0]
    assert (event["provider"], event["model"]) == ("primary", "m-1")
    assert event["llm_calls"] == 2
    assert len(event["llm_ms"]) == 2
    assert (event["input_tokens"], event["output_tokens"]) == (5, 2)
    assert event["tools"] == ("get_race_results",)
    assert (event["tool_errors"], event["tool_timeouts"], event["dropped_turns"]) == (0, 0, 0)
    assert event["outcome"] == "answered"
    assert event["total_ms"] >= 0


@pytest.mark.unit
def test_a_provider_that_reports_no_usage_leaves_token_counts_none(monkeypatch):
    _script(monkeypatch, AIMessage(content="Done."))

    _, (event,) = _turn_events()

    assert (event["input_tokens"], event["output_tokens"]) == (None, None)


@pytest.mark.unit
def test_a_failed_turn_still_emits(monkeypatch):
    _script(monkeypatch, ValueError("boom"))

    _, (event,) = _turn_events()

    assert event["outcome"] == "failed"
    assert event["llm_calls"] == 1


@pytest.mark.unit
def test_a_rate_limited_turn_says_so(monkeypatch):
    _script(monkeypatch, RuntimeError("rate limit hit"))

    _, (event,) = _turn_events()

    assert event["outcome"] == "rate_limited"


@pytest.mark.unit
def test_tool_errors_and_timeouts_are_counted(monkeypatch):
    monkeypatch.setitem(chat_router.TOOL_MAP, "get_race_results", _Tool(error=RuntimeError("x")))
    monkeypatch.setitem(chat_router.TOOL_MAP, "get_season_schedule", _Tool(result=None))
    monkeypatch.setattr(chat_router.tool_runs, "run", _timeout_unless_error(chat_router.tool_runs.run))
    calls = AIMessage(content="", tool_calls=[_call("get_race_results"), {**_call("get_season_schedule"), "id": "c2"}])
    _script(monkeypatch, calls, AIMessage(content="Done."))

    _, (event,) = _turn_events()

    assert (event["tool_errors"], event["tool_timeouts"]) == (1, 1)


def _timeout_unless_error(real_run):
    async def run(key, fn, timeout):
        return None if key[0] == "get_season_schedule" else await real_run(key, fn, timeout)

    return run


@pytest.mark.unit
def test_a_leaked_prompt_is_reported_as_blocked(monkeypatch):
    monkeypatch.setattr(chat_router, "leaks_prompt", lambda _a: True)
    _script(monkeypatch, AIMessage(content="secret instructions"))

    _, (event,) = _turn_events()

    assert event["outcome"] == "leak_blocked"


@pytest.mark.unit
def test_a_turn_that_runs_out_of_steps_reports_max_steps(monkeypatch):
    monkeypatch.setattr(chat_router, "MAX_AGENT_TURNS", 1)
    monkeypatch.setitem(chat_router.TOOL_MAP, "get_race_results", _Tool())
    calls = AIMessage(content="", tool_calls=[_call("get_race_results")])
    _script(monkeypatch, calls, calls, calls)

    _, (event,) = _turn_events()

    assert event["outcome"] == "max_steps"


@pytest.mark.unit
def test_a_repaired_answer_reports_repaired(monkeypatch):
    from app.api import answer_repair

    table = "| round | race_winner | race_team |\n| --- | --- | --- |\n| 12 | Lando Norris | McLaren |"
    monkeypatch.setattr(answer_repair, "constructor_names", lambda: frozenset({"Mercedes", "McLaren"}))
    monkeypatch.setitem(chat_router.TOOL_MAP, "query_f1_database", _Tool(table))
    _script(
        monkeypatch,
        AIMessage(content="", tool_calls=[_call("query_f1_database")]),
        AIMessage(content="Lando Norris (Mercedes) won."),
        AIMessage(content="Lando Norris (McLaren) won."),
    )

    _, (event,) = _turn_events()

    assert event["claim_check"] == "repaired"
    assert event["llm_calls"] == 3


@pytest.mark.unit
def test_an_unrepairable_answer_and_a_clean_one_and_no_tables(monkeypatch):
    from app.api import answer_repair

    table = "| round | race_winner | race_team |\n| --- | --- | --- |\n| 12 | Lando Norris | McLaren |"
    monkeypatch.setattr(answer_repair, "constructor_names", lambda: frozenset({"Mercedes", "McLaren"}))
    monkeypatch.setitem(chat_router.TOOL_MAP, "query_f1_database", _Tool(table))
    tool_turn = AIMessage(content="", tool_calls=[_call("query_f1_database")])
    wrong = AIMessage(content="Lando Norris (Mercedes) won.")

    _script(monkeypatch, tool_turn, wrong, wrong)
    assert _turn_events()[1][0]["claim_check"] == "unrepaired"
    _script(monkeypatch, tool_turn, AIMessage(content="Lando Norris (McLaren) won."))
    assert _turn_events()[1][0]["claim_check"] == "clean"
    _script(monkeypatch, AIMessage(content="Hi."))
    assert _turn_events()[1][0]["claim_check"] == "skipped"


@pytest.mark.unit
def test_the_event_never_contains_the_question_or_answer(monkeypatch):
    _script(monkeypatch, AIMessage(content="ANSWER-SENTINEL"))

    body, (event,) = _turn_events(question=SENTINEL)

    assert "ANSWER-SENTINEL" in body
    assert SENTINEL not in repr(event)
    assert "ANSWER-SENTINEL" not in repr(event)


@pytest.mark.unit
def test_recording_outside_a_turn_does_nothing():
    chat_telemetry._current.set(None)

    chat_telemetry.record(lambda t: t.with_outcome("answered"))
    with capture_logs() as logs:
        chat_telemetry.emit(1)

    assert logs == []


@pytest.mark.unit
def test_telemetry_updates_return_copies():
    original = chat_telemetry.TurnTelemetry()

    updated = original.with_tool("x").with_llm_call(ENGINE, 3, (1, None)).with_llm_call(ENGINE, 4, (2, 5))

    assert original.tools == ()
    assert original.llm_calls == 0
    assert (updated.llm_calls, updated.input_tokens, updated.output_tokens) == (2, 3, 5)
