"""Tests for the expiring cache (app.utils.ttl_cache)."""

from __future__ import annotations

import pytest

from app.utils.ttl_cache import TtlCache

pytestmark = pytest.mark.unit


@pytest.fixture
def clock():
    return {"now": 100.0}


def test_a_value_is_served_within_its_lifetime(clock):
    cache = TtlCache(clock=lambda: clock["now"])
    cache.put("race", "result", 60)
    clock["now"] += 59

    assert cache.get("race") == "result"


def test_a_value_is_forgotten_once_its_lifetime_passes(clock):
    cache = TtlCache(clock=lambda: clock["now"])
    cache.put("race", "result", 60)
    clock["now"] += 60

    assert cache.get("race") is None


def test_a_key_never_kept_is_a_miss():
    assert TtlCache().get("race") is None


def test_each_value_keeps_its_own_lifetime(clock):
    cache = TtlCache(clock=lambda: clock["now"])
    cache.put("found", "result", 600)
    cache.put("empty", "", 60)
    clock["now"] += 120

    assert (cache.get("found"), cache.get("empty")) == ("result", None)


def test_expired_entries_are_dropped_when_the_cache_is_full(clock):
    cache = TtlCache(clock=lambda: clock["now"], max_entries=2)
    cache.put((2030, 1), "empty", 60)
    cache.put((2030, 2), "empty", 60)
    clock["now"] += 61
    cache.put((2030, 3), "empty", 60)

    assert len(cache) == 1


def test_a_full_cache_of_live_entries_drops_the_one_expiring_soonest(clock):
    cache = TtlCache(clock=lambda: clock["now"], max_entries=2)
    cache.put("found", "result", 600)
    cache.put("empty", "", 60)
    cache.put("other", "result", 300)

    assert (len(cache), cache.get("found"), cache.get("empty"), cache.get("other")) == (2, "result", None, "result")


def test_replacing_a_key_in_a_full_cache_keeps_the_others(clock):
    cache = TtlCache(clock=lambda: clock["now"], max_entries=2)
    cache.put("a", 1, 60)
    cache.put("b", 2, 60)
    cache.put("a", 3, 60)

    assert (cache.get("a"), cache.get("b")) == (3, 2)
