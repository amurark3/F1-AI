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


WHAT_IF = "/standings/2026/title-odds/what-if?after_round=9&driver=ham&finish=1"


def test_what_if_passes_the_request_through(client, monkeypatch):
    seen = []
    monkeypatch.setattr(
        router_module, "get_what_if", lambda year, kind, request: seen.append((year, kind, request)) or {"ok": 1}
    )
    assert client.get(WHAT_IF + "&kind=constructors").json() == {"ok": 1}
    assert seen == [(2026, "constructors", (9, "ham", "1"))]


def test_what_if_unusable_request_is_a_plain_422(client, monkeypatch):
    def refuse(year, kind, request):
        raise router_module.WhatIfError("finish must be 1 to 22 or dnf.")

    monkeypatch.setattr(router_module, "get_what_if", refuse)
    response = client.get(WHAT_IF)
    assert (response.status_code, response.json()["detail"]) == (422, "finish must be 1 to 22 or dnf.")


def test_what_if_missing_parameters_are_422(client):
    assert client.get("/standings/2026/title-odds/what-if?after_round=9").status_code == 422


def test_what_if_failure_is_a_client_safe_unavailable_payload(client, monkeypatch):
    def boom(year, kind, request):
        raise RuntimeError("secret path /srv/db")

    monkeypatch.setattr(router_module, "get_what_if", boom)
    response = client.get(WHAT_IF)
    assert response.status_code == 200
    assert response.json()["available"] is False
    assert "secret" not in response.text
