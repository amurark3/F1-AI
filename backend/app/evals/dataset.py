"""Golden F1 Q&A set for evaluating the assistant.

Each item pairs a question with code-scored checks (keywords, forbidden text,
expected tools, a reference SQL query) and, when a rubric is set, an LLM judge.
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


GOLDEN_QA: tuple[GoldenQA, ...] = (
    GoldenQA(
        id="wdc-2021",
        category="factual",
        question="Who won the 2021 Formula 1 World Drivers' Championship?",
        must_include=("Verstappen",),
        rubric="Correct answer is Max Verstappen (2021 WDC). Full credit only if it names Verstappen.",
        smoke=True,
    ),
    GoldenQA(
        id="monaco-wins",
        category="factual",
        question="Who has the most Formula 1 race wins at the Monaco Grand Prix in history?",
        must_include=("Senna",),
        rubric="Ayrton Senna holds the record with 6 Monaco wins. Full credit if it names Senna (6 wins).",
        smoke=True,
    ),
    GoldenQA(
        id="most-poles",
        category="factual",
        question="Which driver has the most career pole positions in Formula 1?",
        must_include=("Hamilton",),
        rubric="Lewis Hamilton has the most career poles. Full credit if it names Hamilton.",
    ),
    GoldenQA(
        id="most-wcc",
        category="factual",
        question="Which constructor has won the most Formula 1 Constructors' Championships?",
        must_include=("Ferrari",),
        rubric="Ferrari has the most Constructors' titles. Full credit if it names Ferrari.",
    ),
    GoldenQA(
        id="pit-speed-penalty",
        category="rules",
        question="What is the penalty for a driver exceeding the pit lane speed limit during a practice session?",
        must_include=("fine", "€", "km/h"),
        rubric=(
            "Per the FIA Sporting Regulations, exceeding the pit lane limit in practice/qualifying "
            "is a fine of €100 per km/h over the limit, up to €1000. Full credit if it states a "
            "monetary fine scaled per km/h; partial credit if it mentions a fine without the amount."
        ),
    ),
)
