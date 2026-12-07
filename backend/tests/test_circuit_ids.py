"""The Grand Prix name to f1db circuit id table: explicit, never inferred."""

from __future__ import annotations

import pytest

from app.data.circuit_ids import circuit_for_grand_prix

pytestmark = pytest.mark.unit


def test_a_listed_grand_prix_has_its_circuit():
    assert circuit_for_grand_prix("Bahrain Grand Prix") == "bahrain"
    assert circuit_for_grand_prix("Portuguese Grand Prix") == "portimao"


def test_an_unlisted_grand_prix_has_none():
    assert circuit_for_grand_prix("Atlantis Grand Prix") is None
