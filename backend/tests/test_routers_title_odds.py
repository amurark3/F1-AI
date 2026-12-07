"""Tests for app.api.routers.title_odds: the contract's query parameter and failure shape."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.testclient import TestClient
import pytest

from app.api.routers import title_odds as router_module
from app.data.title_odds import unavailable

pytestmark = pytest.mark.unit


@pytest.fixture
def client():
    app = FastAPI()
    app.include_router(router_module.router)
    return TestClient(app)


def test_kind_defaults_to_drivers(client, monkeypatch):
    monkeypatch.setattr(router_module, "get_title_odds", lambda year, kind: unavailable(year, kind, "x"))
    body = client.get("/standings/2026/title-odds").json()
    assert (body["year"], body["kind"], body["available"]) == (2026, "drivers", False)


def test_constructors_kind_is_passed_through(client, monkeypatch):
    monkeypatch.setattr(router_module, "get_title_odds", lambda year, kind: unavailable(year, kind, "x"))
    assert client.get("/standings/2026/title-odds?kind=constructors").json()["kind"] == "constructors"


def test_any_other_kind_is_422(client):
    assert client.get("/standings/2026/title-odds?kind=teams").status_code == 422


def test_a_failure_is_a_client_safe_unavailable_payload(client, monkeypatch):
    def boom(year, kind):
        raise RuntimeError("secret path /srv/db")

    monkeypatch.setattr(router_module, "get_title_odds", boom)
    response = client.get("/standings/2026/title-odds")
    assert response.status_code == 200
    body = response.json()
    assert body["available"] is False
    assert body["rounds"] == []
    assert body["error_id"]
    assert "secret" not in response.text
