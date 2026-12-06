"""The request log: ids, route templates, no raw path/query/address, day-salted ip hashes."""

from __future__ import annotations

from datetime import date
import os

from fastapi.testclient import TestClient
import pytest
from structlog.testing import capture_logs

_ENV_BEFORE_IMPORT = dict(os.environ)
from app.api import request_log as request_log_module  # noqa: E402
import main  # noqa: E402

os.environ.clear()
os.environ.update(_ENV_BEFORE_IMPORT)


@pytest.fixture
def client() -> TestClient:
    # Other tests reload ``main``, so the probe route goes on whichever app is current.
    @main.app.get("/api/zz-request-log/{item}")
    def _template_probe(item: str) -> dict:
        return {"item": item}

    return TestClient(main.app)


def _request_events(logs: list[dict]) -> list[dict]:
    return [entry for entry in logs if entry["event"] == "http.request"]


def test_every_response_has_a_request_id(client):
    response = client.get("/api/health")

    assert len(response.headers["X-Request-ID"]) == 32


def test_a_safe_incoming_id_is_kept_and_a_hostile_one_replaced(client):
    kept = client.get("/api/health", headers={"X-Request-ID": "abcd-1234-efgh"})
    replaced = client.get("/api/health", headers={"X-Request-ID": "x\n{"})

    assert kept.headers["X-Request-ID"] == "abcd-1234-efgh"
    assert replaced.headers["X-Request-ID"] != "x\n{"
    assert len(replaced.headers["X-Request-ID"]) == 32


def test_the_log_names_the_route_template_not_the_path(client):
    with capture_logs() as logs:
        client.get("/api/zz-request-log/42")
        client.get("/api/nope/at/all")

    routes = [entry["route"] for entry in _request_events(logs)]
    assert routes == ["/api/zz-request-log/{item}", "unmatched"]


def test_the_log_has_no_query_string_and_no_raw_ip(client):
    with capture_logs() as logs:
        client.get("/api/zz-request-log/42?token=secret", headers={"CF-Connecting-IP": "203.0.113.9"})

    (event,) = _request_events(logs)
    assert "token" not in str(event)
    assert "203.0.113.9" not in str(event)
    assert len(event["ip_hash"]) == 12
    assert event["status"] == 200
    assert event["method"] == "GET"
    assert event["duration_ms"] >= 0


@pytest.mark.parametrize("path", ["/api/health", "/api/ready", "/api/health/deep"])
def test_probes_log_at_debug(client, path):
    with capture_logs() as logs:
        client.get(path)

    assert [entry["log_level"] for entry in _request_events(logs)] == ["debug"]


def test_the_ip_hash_changes_with_the_day(monkeypatch):
    monkeypatch.setattr(request_log_module, "_salt", None)
    monkeypatch.setattr(request_log_module, "_today", lambda: date(2026, 12, 6))
    first = request_log_module.ip_hash("203.0.113.9")
    assert request_log_module.ip_hash("203.0.113.9") == first
    assert request_log_module.ip_hash("203.0.113.10") != first

    monkeypatch.setattr(request_log_module, "_today", lambda: date(2026, 12, 7))
    assert request_log_module.ip_hash("203.0.113.9") != first


def test_the_request_id_is_exposed_to_the_browser(client):
    response = client.options(
        "/api/health", headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "GET"}
    )

    assert response.headers["X-Request-ID"]
    actual = client.get("/api/health", headers={"Origin": "http://localhost:3000"})
    assert actual.headers["access-control-expose-headers"] == "X-Request-ID"
