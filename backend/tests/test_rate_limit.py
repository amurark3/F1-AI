"""Tests for app.api.rate_limit: the per-visitor request cap and whose address it counts."""

from __future__ import annotations

import pytest
from starlette.requests import Request

from app.api.rate_limit import RateLimiter, client_ip

pytestmark = pytest.mark.unit


class _Clock:
    def __init__(self) -> None:
        self.now = 0.0

    def __call__(self) -> float:
        return self.now


def test_each_window_caps_its_own_count_and_frees_up_as_hits_age_out():
    clock = _Clock()
    limiter = RateLimiter(((2, 60.0), (3, 3600.0)), clock=clock)

    assert [limiter.allow("a"), limiter.allow("a"), limiter.allow("a")] == [True, True, False]
    clock.now = 61.0
    assert limiter.allow("a") is True, "the minute window has room again"
    assert limiter.allow("a") is False, "but the hour window is full"
    clock.now = 3700.0
    assert limiter.allow("a") is True, "every hit has aged out"


def test_visitors_are_counted_apart():
    limiter = RateLimiter(((1, 60.0),), clock=_Clock())

    assert (limiter.allow("a"), limiter.allow("b"), limiter.allow("a")) == (True, True, False)


def _request(headers: dict[str, str], client: tuple[str, int] | None = ("10.0.0.9", 1234)) -> Request:
    raw = [(name.encode(), value.encode()) for name, value in headers.items()]
    return Request({"type": "http", "headers": raw, "client": client})


@pytest.mark.parametrize(
    ("headers", "expected"),
    [
        ({"true-client-ip": "198.51.100.7"}, "10.0.0.9"),
        ({"true-client-ip": "198.51.100.7", "cf-connecting-ip": " 198.51.100.8 "}, "198.51.100.8"),
        ({"cf-connecting-ip": "198.51.100.8"}, "198.51.100.8"),
        # X-Forwarded-For is only appended to on Render, so a client can forge it: never read.
        ({"x-forwarded-for": "1.2.3.4"}, "10.0.0.9"),
    ],
    ids=["true-client-ip-ignored", "true-client-ip-cannot-choose-the-key", "cf-connecting-ip", "forged-xff"],
)
def test_true_client_ip_cannot_choose_the_key_and_the_edge_header_names_the_visitor(headers, expected):
    assert client_ip(_request(headers)) == expected


def test_a_request_with_no_peer_still_gets_a_key():
    assert client_ip(_request({}, client=None)) == "unknown"


def test_one_ipv6_64_shares_a_budget():
    first = client_ip(_request({"cf-connecting-ip": "2001:db8:1:2:aaaa::1"}))
    second = client_ip(_request({"cf-connecting-ip": "2001:db8:1:2:bbbb::9"}))
    other = client_ip(_request({"cf-connecting-ip": "2001:db8:1:3::1"}))

    assert first == second == "2001:db8:1:2::"
    assert other != first


def test_idle_keys_are_evicted():
    clock = _Clock()
    limiter = RateLimiter(((1, 60.0),), clock=clock)
    for visitor in ("a", "b", "c"):
        limiter.allow(visitor)

    clock.now = 200.0
    limiter.allow("d")

    assert set(limiter._hits) == {"d"}


# ---------------------------------------------------------------------------
# Through the app
# ---------------------------------------------------------------------------


@pytest.fixture
def api(monkeypatch):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from app.api import rate_limit, routes

    monkeypatch.setattr(rate_limit, "api_limiter", RateLimiter(((120, 60.0),)))
    monkeypatch.setattr(rate_limit, "heavy_limiter", RateLimiter(((2, 60.0),)))
    app = FastAPI()
    app.include_router(routes.router, prefix="/api")
    return TestClient(app)


def test_the_121st_request_in_a_minute_is_429(api):
    codes = [api.get("/api/race-control/health").status_code for _ in range(121)]

    assert codes[:120] == [200] * 120
    assert codes[120] == 429


def _loopback_client(monkeypatch, environment):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from app.api import rate_limit, routes

    monkeypatch.setenv("ENVIRONMENT", environment)
    monkeypatch.setattr(rate_limit, "api_limiter", RateLimiter(((2, 60.0),)))
    app = FastAPI()
    app.include_router(routes.router, prefix="/api")
    return TestClient(app, client=("127.0.0.1", 50000))


def test_local_dev_on_loopback_is_not_limited(monkeypatch):
    client = _loopback_client(monkeypatch, "development")

    codes = [client.get("/api/race-control/health").status_code for _ in range(3)]

    assert codes == [200, 200, 200]


def test_loopback_is_still_limited_in_production(monkeypatch):
    client = _loopback_client(monkeypatch, "production")

    codes = [client.get("/api/race-control/health").status_code for _ in range(3)]

    assert codes == [200, 200, 429]


def test_health_routes_are_never_limited(api):
    codes = {api.get(path).status_code for path in ["/api/health"] * 130 + ["/api/ready"] * 130}

    assert 429 not in codes


def test_rulebook_search_is_heavy_limited(api, monkeypatch):
    from app.services import rulebook

    monkeypatch.setattr(rulebook, "search_rulebook", lambda *_a: {"results": []})
    body = {"query": "drs", "category": None, "year": None}

    codes = [api.post("/api/race-control/rulebook/search", json=body).status_code for _ in range(3)]

    assert codes == [200, 200, 429]


def test_a_429_logs_the_limiter_the_route_and_a_hash_never_the_ip(api):
    from structlog.testing import capture_logs

    headers = {"cf-connecting-ip": "203.0.113.77"}
    with capture_logs() as logs:
        for _ in range(3):
            api.get("/api/predictions/calibration", headers=headers)

    events = [e for e in logs if e["event"] == "security.rate_limited"]
    assert len(events) == 1
    assert events[0]["limiter"] == "heavy"
    assert events[0]["route"] == "/api/predictions/calibration"
    assert len(events[0]["ip_hash"]) == 12
    assert "203.0.113.77" not in str(events)


def test_an_off_calendar_year_is_422_before_any_work(api):
    assert api.get("/api/race-control/overview/1900").status_code == 422
    assert api.get("/api/standings/drivers/3000").status_code == 422
    assert api.get("/api/race-control/results/2026/99").status_code == 422


def test_a_key_still_in_use_drops_only_its_expired_hits():
    clock = _Clock()
    limiter = RateLimiter(((5, 100.0),), clock=clock)
    limiter.allow("a")
    clock.now = 50.0
    limiter.allow("a")
    clock.now = 105.0
    limiter.allow("a")

    assert list(limiter._hits["a"]) == [50.0, 105.0]


def test_the_pace_debrief_is_heavy_limited(api, monkeypatch):
    from app.api.routers import race_control

    async def _part(*_a):
        return {}

    monkeypatch.setattr(race_control, "_debrief_part", _part)

    codes = [api.get("/api/race-control/debrief/2026/1/pace").status_code for _ in range(3)]

    assert codes == [200, 200, 429]
