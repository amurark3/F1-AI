"""Property-style fuzz: every mutating keyword, however disguised, is refused by the guard."""

from __future__ import annotations

import itertools

import pytest

from app.data.f1db_query import QueryValidationError, run_readonly_query

KEYWORDS = ["insert", "update", "delete", "drop", "alter", "create", "replace", "attach", "detach", "pragma", "vacuum"]
CASINGS = (str.lower, str.upper, str.title, str.swapcase)
GAPS = (" ", "/**/", "\n", "\t", " ", " ", " /* x */ ", "--c\n")
WRAPS = (
    "{kw} x",
    "select 1{gap}{kw} x",
    "with t as (select 1){gap}{kw} x",
    "with t as (select 1{gap}{kw} x) select * from t",
    "select * from (select 1{gap}{kw}{gap}x)",
)

CASES = [
    wrap.format(kw=casing(kw), gap=gap) for kw, casing, gap, wrap in itertools.product(KEYWORDS, CASINGS, GAPS, WRAPS)
]


@pytest.mark.parametrize("sql", CASES)
def test_disguised_mutation_is_rejected(sql):
    with pytest.raises(QueryValidationError):
        run_readonly_query(sql)
