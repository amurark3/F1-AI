from __future__ import annotations

from types import SimpleNamespace

from app.evals import retrieval
from app.evals.retrieval import evaluate_retrieval, passes_gate, search_passages
from app.evals.retrieval_set import RetrievalCase, retrieval_set


def _stub(results: dict[str, list[list[str]]]):
    return lambda query, year: {"articles": [{"codes": codes} for codes in results[query]]}


def test_recall_is_computed_against_labelled_articles():
    cases = (
        RetrievalCase("a", 2026, ("B5.13",)),
        RetrievalCase("b", 2026, ("C4.1",)),
        RetrievalCase("c", 2026, ("B2.2",)),
    )
    search = _stub(
        {
            "a": [["B9.1"], ["B5.13.2"]],  # sub-article at rank 2
            "b": [["C4.1"]],  # rank 1
            "c": [["B1.1"], ["B1.2"], ["B1.3"], ["B1.4"], ["B1.5"], ["B2.2"]],  # rank 6, outside k=5
        }
    )
    metrics = evaluate_retrieval(cases, search, k=5)
    assert metrics["recall_at_k"] == 2 / 3
    assert metrics["mrr"] == (0.5 + 1.0) / 3
    assert metrics["cases"] == 3


def test_retrieval_set_has_25_labelled_cases():
    assert len(retrieval_set) == 25
    assert all(case.article_ids and case.query for case in retrieval_set)


def test_gate_reports_only_without_baseline():
    assert retrieval.BASELINE_RECALL_AT_K is None
    assert passes_gate({"recall_at_k": 0.0})


def test_gate_allows_five_points_below_baseline():
    assert passes_gate({"recall_at_k": 0.75}, baseline=0.8)
    assert not passes_gate({"recall_at_k": 0.7}, baseline=0.8)


def test_gate_uses_stored_baseline(monkeypatch):
    monkeypatch.setattr(retrieval, "BASELINE_RECALL_AT_K", 0.9)
    assert not passes_gate({"recall_at_k": 0.5})


def test_search_passages_reranks_and_extracts_codes(monkeypatch):
    hit = SimpleNamespace(page_content="Article B5.13.1 and B5.13.2")
    monkeypatch.setattr(retrieval, "search_strict", lambda q, y, k: [hit])
    monkeypatch.setattr(retrieval, "rerank", lambda q, docs, n: docs)
    assert search_passages("q", 2026) == {"articles": [{"codes": ["B5.13.1", "B5.13.2"]}]}


def test_search_passages_with_no_candidates(monkeypatch):
    monkeypatch.setattr(retrieval, "search_strict", lambda q, y, k: [])
    assert search_passages("q", 2026) == {"articles": []}
