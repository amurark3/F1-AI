"""A daily cap on LLM calls for the whole site, so no crowd can spend the engines' quota or the owner's bill.

The count lives in the document store, so a restart does not reset it. The store
read-modify-write is not atomic across processes, and the backend runs one.
If the store cannot be read the in-process count still applies, so an outage
never lifts the cap.
"""

from __future__ import annotations

from datetime import UTC, date, datetime
from typing import TYPE_CHECKING

import structlog

from app.config import CHAT_DAILY_LLM_CALLS
from app.data.store import DOCUMENT_LLM_BUDGET, document_store

if TYPE_CHECKING:
    from app.data.store_types import DocumentStore

logger = structlog.get_logger()

BUDGET_SPENT_NOTICE = "**Box, box:** The AI Engineer has used today's allowance. It's back at 00:00 UTC."


class BudgetSpentError(RuntimeError):
    """Today's LLM allowance is gone; no provider was called."""


def _today() -> date:
    return datetime.now(UTC).date()


class LlmBudget:
    def __init__(self, cap: int, store: DocumentStore = document_store) -> None:
        self._cap = cap
        self._store = store
        self._seen: tuple[date, int] = (_today(), 0)
        self._announced: date | None = None

    def _used(self, today: date) -> int:
        result = self._store.read(DOCUMENT_LLM_BUDGET)
        stored = (result.payload or {}) if result.ok else {}
        from_store = stored.get("used", 0) if stored.get("day") == today.isoformat() else 0
        from_memory = self._seen[1] if self._seen[0] == today else 0
        return max(from_store, from_memory)

    def remaining(self) -> int:
        return max(0, self._cap - self._used(_today()))

    def take(self) -> bool:
        """Count one LLM call; False, counting nothing, when today's allowance is spent."""
        today = _today()
        used = self._used(today)
        if used >= self._cap:
            if self._announced != today:
                self._announced = today
                logger.warning("security.llm_budget_spent", cap=self._cap)
            return False
        self._seen = (today, used + 1)
        self._store.write(DOCUMENT_LLM_BUDGET, {"day": today.isoformat(), "used": used + 1})
        return True


budget = LlmBudget(CHAT_DAILY_LLM_CALLS)


def spend_llm_call() -> None:
    """Take one call from the allowance, or raise :class:`BudgetSpentError`."""
    if not budget.take():
        raise BudgetSpentError(BUDGET_SPENT_NOTICE)
