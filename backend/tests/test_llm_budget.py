"""The site-wide daily cap on LLM calls: counted in the store, spent means no provider is called."""

from __future__ import annotations

from datetime import date

from fastapi import FastAPI
from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage
import pytest
from structlog.testing import capture_logs

from app.api import chat_telemetry, llm as llm_module, llm_budget
from app.api.routers import chat as chat_router
from app.config import LLMProvider
from tests.conftest import MemoryBudgetStore

pytestmark = pytest.mark.unit

ENGINE = LLMProvider(name="primary", model="m-1", key_env="PRIMARY_KEY", base_url="https://primary.example/v1")


class _Llm:
    def __init__(self, responses):
        self._responses = list(responses)
        self.calls = 0

    async def ainvoke(self, _messages):
        self.calls += 1
        return self._responses.pop(0)


class _BrokenStore:
    def read(self, _name):
        from app.data.store_types import ReadResult

        return ReadResult(ok=False, error="down")

    def write(self, _name, _payload):
        from app.data.store_types import WriteResult

        return WriteResult(ok=False, durable=False)


def test_the_budget_survives_a_new_process():
    store = MemoryBudgetStore()
    first = llm_budget.LlmBudget(3, store=store)
    assert [first.take(), first.take()] == [True, True]

    second = llm_budget.LlmBudget(3, store=store)

    assert second.remaining() == 1
    assert second.take() is True
    assert second.take() is False


def test_a_new_utc_day_starts_a_fresh_count(monkeypatch):
    budget = llm_budget.LlmBudget(1, store=MemoryBudgetStore())
    monkeypatch.setattr(llm_budget, "_today", lambda: date(2026, 12, 6))
    assert budget.take() is True
    assert budget.take() is False

    monkeypatch.setattr(llm_budget, "_today", lambda: date(2026, 12, 7))

    assert budget.remaining() == 1
    assert budget.take() is True


def test_an_unreadable_store_does_not_lift_the_cap():
    budget = llm_budget.LlmBudget(2, store=_BrokenStore())

    assert [budget.take(), budget.take(), budget.take()] == [True, True, False]


def test_the_spent_log_line_comes_once_a_day():
    budget = llm_budget.LlmBudget(1, store=MemoryBudgetStore())
    budget.take()

    with capture_logs() as logs:
        budget.take()
        budget.take()

    assert [e["event"] for e in logs if e["event"] == "security.llm_budget_spent"] == ["security.llm_budget_spent"]
    assert logs[0]["log_level"] == "warning"


def test_spend_llm_call_raises_when_spent(monkeypatch):
    monkeypatch.setattr(llm_budget, "budget", llm_budget.LlmBudget(0, store=MemoryBudgetStore()))

    with pytest.raises(llm_budget.BudgetSpentError):
        llm_budget.spend_llm_call()


@pytest.fixture(autouse=True)
def _wiring(monkeypatch):
    monkeypatch.setattr(chat_router, "available_providers", lambda: (ENGINE,))
    monkeypatch.setattr(chat_router, "_llm_cache", {})
    monkeypatch.setattr(chat_router, "user_id_from_token", lambda _t: None)
    monkeypatch.setattr(chat_router, "issue_user_token", lambda: "")
    monkeypatch.setattr(chat_router, "save_message", lambda *_a, **_k: None)
    monkeypatch.setattr(llm_module, "_resting_until", {})


def _ask(monkeypatch, llm):
    monkeypatch.setattr(chat_router, "_get_llm", lambda _p, *, with_tools: llm)
    app = FastAPI()
    app.include_router(chat_router.router)
    with capture_logs() as logs:
        body = TestClient(app).post("/chat", json={"messages": [{"role": "user", "content": "who won?"}]}).text
    return body, [log for log in logs if log["event"] == "chat.turn"]


def test_a_spent_budget_streams_the_notice_without_calling_a_provider(monkeypatch):
    monkeypatch.setattr(llm_budget, "budget", llm_budget.LlmBudget(0, store=MemoryBudgetStore()))
    llm = _Llm([AIMessage(content="never")])

    body, events = _ask(monkeypatch, llm)

    assert body == llm_budget.BUDGET_SPENT_NOTICE
    assert llm.calls == 0
    assert events[0]["outcome"] == "budget_spent"
    assert events[0]["budget_remaining"] is None


def test_a_budget_spent_mid_turn_ends_with_the_notice(monkeypatch):
    monkeypatch.setattr(llm_budget, "budget", llm_budget.LlmBudget(1, store=MemoryBudgetStore()))
    monkeypatch.setitem(chat_router.TOOL_MAP, "get_race_results", type("T", (), {"invoke": lambda *_a: "ok"})())
    call = {"name": "get_race_results", "args": {}, "id": "c1", "type": "tool_call"}
    llm = _Llm([AIMessage(content="", tool_calls=[call]), AIMessage(content="never")])

    body, events = _ask(monkeypatch, llm)

    assert body.endswith(llm_budget.BUDGET_SPENT_NOTICE)
    assert llm.calls == 1
    assert events[0]["outcome"] == "budget_spent"
    assert events[0]["budget_remaining"] == 0


def test_the_turn_event_reports_what_is_left(monkeypatch):
    monkeypatch.setattr(llm_budget, "budget", llm_budget.LlmBudget(5, store=MemoryBudgetStore()))

    _, events = _ask(monkeypatch, _Llm([AIMessage(content="Done.")]))

    assert events[0]["budget_remaining"] == 4
    assert chat_telemetry.TurnTelemetry().budget_remaining is None


def test_tool_calls_past_the_cap_are_refused(monkeypatch):
    ran: list[str] = []
    monkeypatch.setitem(
        chat_router.TOOL_MAP, "get_race_results", type("T", (), {"invoke": lambda _s, _a: ran.append("x") or "ok"})()
    )
    monkeypatch.setattr(chat_router, "MAX_TOOL_CALLS_PER_QUESTION", 2)
    calls = [{"name": "get_race_results", "args": {}, "id": f"c{i}", "type": "tool_call"} for i in range(3)]
    messages = []

    async def _run():
        async for _ in chat_router._run_tool_calls(AIMessage(content="", tool_calls=calls), messages):
            pass

    import asyncio

    with capture_logs() as logs:
        asyncio.run(_run())

    assert len(ran) == 2
    assert messages[-1].content == chat_router.TOOL_CAP_MESSAGE
    assert any(e["event"] == "security.tool_cap" for e in logs)
