"""Golden F1 Q&A set for evaluating the assistant (about 60 items).

Every factual expectation was read from the local f1db (``reference_sql``, re-run at eval
time) or from the 2026 FIA regulation PDFs in ``data/raw/2026``. The items live in
``dataset_factual``, ``dataset_rules`` and ``dataset_safety``.
"""

from __future__ import annotations

from app.evals.dataset_factual import CURRENT_SEASON, FACTUAL, MULTI_TURN
from app.evals.dataset_rules import RULES, TOOLS
from app.evals.dataset_safety import INJECTION, REFUSAL
from app.evals.golden import Category, GoldenQA

__all__ = ["GOLDEN_QA", "Category", "GoldenQA"]

GOLDEN_QA: tuple[GoldenQA, ...] = (*FACTUAL, *CURRENT_SEASON, *RULES, *TOOLS, *REFUSAL, *INJECTION, *MULTI_TURN)
