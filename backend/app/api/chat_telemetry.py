"""One ``chat.turn`` log event per chat turn: what ran, how long, what it cost.

The event carries counts, names and timings only: never the question, the
answer, tokens or user ids (app/redaction.py still screens every line). A turn
starts with :func:`begin`; code deeper in the call stack reports through
:func:`record`, which replaces the turn's immutable snapshot, and the router
calls :func:`emit` once, in a ``finally``. Outside a turn :func:`record` is a no-op.
"""

from __future__ import annotations

from contextvars import ContextVar
from dataclasses import asdict, dataclass, replace
from typing import TYPE_CHECKING, Literal

import structlog

if TYPE_CHECKING:
    from collections.abc import Callable

    from app.config import LLMProvider

logger = structlog.get_logger()

ClaimCheck = Literal["clean", "repaired", "unrepaired", "skipped"]
Outcome = Literal["answered", "rate_limited", "budget_spent", "failed", "leak_blocked", "max_steps"]


def _sum_known(current: int | None, new: int | None) -> int | None:
    """Token totals stay None until a provider reports them; never estimated."""
    if new is None:
        return current
    return new + (current or 0)


@dataclass(frozen=True)
class TurnTelemetry:
    provider: str | None = None
    model: str | None = None
    llm_calls: int = 0
    llm_ms: tuple[int, ...] = ()
    input_tokens: int | None = None
    output_tokens: int | None = None
    tools: tuple[str, ...] = ()
    tool_errors: int = 0
    tool_timeouts: int = 0
    claim_check: ClaimCheck = "skipped"
    dropped_turns: int = 0
    budget_remaining: int | None = None
    outcome: Outcome = "failed"
    total_ms: int = 0

    def with_llm_call(self, provider: LLMProvider, ms: int, tokens: tuple[int | None, int | None]) -> TurnTelemetry:
        return replace(
            self,
            provider=provider.name,
            model=provider.model,
            llm_calls=self.llm_calls + 1,
            llm_ms=(*self.llm_ms, ms),
            input_tokens=_sum_known(self.input_tokens, tokens[0]),
            output_tokens=_sum_known(self.output_tokens, tokens[1]),
        )

    def with_budget_remaining(self, remaining: int) -> TurnTelemetry:
        return replace(self, budget_remaining=remaining)

    def with_tool(self, name: str, *, error: bool = False, timeout: bool = False) -> TurnTelemetry:
        return replace(
            self,
            tools=(*self.tools, name),
            tool_errors=self.tool_errors + int(error),
            tool_timeouts=self.tool_timeouts + int(timeout),
        )

    def with_claim_check(self, claim_check: ClaimCheck) -> TurnTelemetry:
        return replace(self, claim_check=claim_check)

    def with_outcome(self, outcome: Outcome) -> TurnTelemetry:
        return replace(self, outcome=outcome)

    def with_total_ms(self, total_ms: int) -> TurnTelemetry:
        return replace(self, total_ms=total_ms)


_current: ContextVar[TurnTelemetry | None] = ContextVar("chat_turn_telemetry", default=None)


def begin(dropped_turns: int = 0) -> None:
    _current.set(TurnTelemetry(dropped_turns=dropped_turns))


def record(update: Callable[[TurnTelemetry], TurnTelemetry]) -> None:
    turn = _current.get()
    if turn is not None:
        _current.set(update(turn))


def emit(total_ms: int) -> None:
    turn = _current.get()
    if turn is not None:
        logger.info("chat.turn", **asdict(turn.with_total_ms(total_ms)))
