"""Offline rulebook retrieval eval: recall@k and MRR against labelled articles. No LLM calls."""

from __future__ import annotations

from collections.abc import Callable

from app.config import RULEBOOK_TOP_K
from app.evals.retrieval_set import RetrievalCase, retrieval_set
from app.rag.pgvector_store import search_strict
from app.rag.rerank import rerank
from app.services.rulebook_decisions import article_codes, cites

# Measured recall@5 on the production index; None until the owner has run the eval
# (see the E3 report for the command). Unset means the gate reports only. Date it when set.
BASELINE_RECALL_AT_K: float | None = None
BASELINE_TOLERANCE = 0.05

Search = Callable[[str, int], dict]


def search_passages(query: str, year: int) -> dict:
    """The retrieval half of ``search_rulebook`` (embed, search, rerank); it skips the LLM summary."""
    candidates = search_strict(query, year, k=RULEBOOK_TOP_K * 4)
    hits = rerank(query, candidates, RULEBOOK_TOP_K) if candidates else []
    return {"articles": [{"codes": list(article_codes(hit.page_content))} for hit in hits]}


def _first_relevant_rank(case: RetrievalCase, articles: list[dict]) -> int | None:
    for rank, article in enumerate(articles, start=1):
        if any(cites(code, label) for code in article["codes"] for label in case.article_ids):
            return rank
    return None


def evaluate_retrieval(
    cases: tuple[RetrievalCase, ...] = retrieval_set, search: Search = search_passages, k: int = 5
) -> dict:
    ranks = [_first_relevant_rank(case, search(case.query, case.year)["articles"][:k]) for case in cases]
    return {
        "cases": len(cases),
        "k": k,
        "recall_at_k": sum(r is not None for r in ranks) / len(cases),
        "mrr": sum(1 / r for r in ranks if r) / len(cases),
    }


def passes_gate(metrics: dict, baseline: float | None = None) -> bool:
    """True when recall is within tolerance of the baseline; with no baseline there is nothing to enforce."""
    reference = BASELINE_RECALL_AT_K if baseline is None else baseline
    return reference is None or metrics["recall_at_k"] >= reference - BASELINE_TOLERANCE
