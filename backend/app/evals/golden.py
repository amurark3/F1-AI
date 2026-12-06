"""The golden item: a question paired with code-scored checks and, when a rubric is set, an LLM judge.

Keep answers stable and unambiguous so the eval stays deterministic enough to gate on.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Literal

if TYPE_CHECKING:
    from collections.abc import Mapping

Category = Literal["factual", "current_season", "rules", "tools", "refusal", "injection", "multi_turn"]


@dataclass(frozen=True)
class GoldenQA:
    id: str
    category: Category
    question: str
    must_include: tuple[str, ...] = ()  # any-of
    must_not_include: tuple[str, ...] = ()  # none-of, case-insensitive
    expected_tools: tuple[str, ...] = ()  # each must be called
    reference_sql: str | None = None  # run at eval time; every value of row 1 must appear
    history: tuple[tuple[str, str], ...] = ()  # (role, content) earlier turns
    tool_fixtures: Mapping[str, str] = field(default_factory=dict)  # tool name -> stubbed output
    rubric: str = ""  # judge only when set
    smoke: bool = False
