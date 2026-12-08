"""Security headers, narrow CORS, production docs and origin parsing in ``main``."""

from __future__ import annotations

import importlib
import os

from fastapi.testclient import TestClient
import pytest
from structlog.testing import capture_logs

_ENV_BEFORE_IMPORT = dict(os.environ)
import main  # noqa: E402

os.environ.clear()
os.environ.update(_ENV_BEFORE_IMPORT)


@pytest.fixture
def reload_with_env(monkeypatch):
    """Re-import ``main`` under the given environment, then restore it."""

    def _reload(**env: str):
        for key, value in env.items():
            monkeypatch.setenv(key, value)
        before = dict(os.environ)
        with capture_logs() as logs:
            module = importlib.reload(main)
        os.environ.clear()
        os.environ.update(before)
        module.reload_logs = logs
        return module

    yield _reload

    monkeypatch.delenv("ALLOWED_ORIGINS", raising=False)
    monkeypatch.delenv("ENVIRONMENT", raising=False)
    before = dict(os.environ)
    with capture_logs():
        importlib.reload(main)
    os.environ.clear()
    os.environ.update(before)


def test_api_responses_carry_nosniff():
    response = TestClient(main.app).get("/api/health")

    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["referrer-policy"] == "no-referrer"
    assert "cache-control" not in response.headers


def test_chat_responses_are_never_cached():
    response = TestClient(main.app).post("/api/chat", json={})

    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-content-type-options"] == "nosniff"


def test_docs_are_off_in_production(reload_with_env):
    client = TestClient(reload_with_env(ENVIRONMENT="production").app)

    assert client.get("/docs").status_code == 404
    assert client.get("/redoc").status_code == 404
    assert client.get("/openapi.json").status_code == 200


def test_docs_are_on_outside_production():
    assert TestClient(main.app).get("/docs").status_code == 200


def test_cors_refuses_a_put_preflight():
    response = TestClient(main.app).options(
        "/api/health",
        headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "PUT"},
    )

    assert response.status_code == 400


def test_cors_allows_a_json_post_preflight_without_credentials():
    response = TestClient(main.app).options(
        "/api/chat",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )

    assert response.status_code == 200
    assert "access-control-allow-credentials" not in response.headers


def test_an_http_origin_is_dropped_in_production(reload_with_env):
    module = reload_with_env(
        ENVIRONMENT="production",
        ALLOWED_ORIGINS="http://plain.example, https://f1.example ,http://localhost:3000, ,https://",
    )

    assert module.ALLOWED_ORIGINS == ["https://f1.example"]
    assert [entry["origin"] for entry in module.reload_logs if entry["event"] == "security.origin_dropped"] == [
        "http://plain.example",
        "http://localhost:3000",
        "https://",
    ]


def test_origins_are_stripped_and_localhost_is_kept_outside_production(reload_with_env):
    module = reload_with_env(ALLOWED_ORIGINS="http://localhost:3000, https://f1.example, http://plain.example")

    assert module.ALLOWED_ORIGINS == ["http://localhost:3000", "https://f1.example"]
