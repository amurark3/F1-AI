"""Tests for app.api.routers.race_control — the Race Control v2 HTTP surface.

Thin handlers over the race-control services, each running its blocking service
call in a worker thread. The properties pinned here:

* every guarded handler answers **200 with a client-safe error envelope** on
  failure, and keeps the shape the frontend destructures (``teams: []``,
  ``drivers: []``, ``podium: []``) so a failed panel renders empty rather than
  crashing the dashboard;
* ``/teams/{team_slug}/{year}`` returns ``team: None`` plus a plain message for
  an unknown slug — a miss is a normal outcome, not an error;
* one handler (``/battle``) is deliberately **unguarded**, so a service
  exception propagates. That asymmetry is easy to introduce by accident, so it
  is asserted rather than assumed.
"""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.testclient import TestClient
import pytest

from app.api.routers import race_control as rc_router


@pytest.fixture
def client():
    app = FastAPI()
    app.include_router(rc_router.router)
    return TestClient(app, raise_server_exceptions=False)


def _boom(*_args, **_kwargs):
    raise RuntimeError("f1db unavailable")


@pytest.mark.unit
def test_overview_returns_the_service_payload(client, monkeypatch):
    monkeypatch.setattr(rc_router, "build_overview", lambda year: {"year": year, "flags": []})

    body = client.get("/race-control/overview/2026").json()

    assert body == {"year": 2026, "flags": []}


@pytest.mark.unit
def test_overview_failure_keeps_the_year_and_adds_an_error_id(client, monkeypatch):
    monkeypatch.setattr(rc_router, "build_overview", _boom)

    response = client.get("/race-control/overview/2026")
    body = response.json()

    assert response.status_code == 200
    assert body["year"] == 2026
    assert "error_id" in body


@pytest.mark.unit
def test_teams_returns_the_service_payload(client, monkeypatch):
    monkeypatch.setattr(rc_router, "build_teams", lambda year: {"teams": [{"slug": "ferrari"}]})

    assert client.get("/race-control/teams/2026").json()["teams"] == [{"slug": "ferrari"}]


@pytest.mark.unit
def test_teams_failure_degrades_to_an_empty_list(client, monkeypatch):
    monkeypatch.setattr(rc_router, "build_teams", _boom)

    body = client.get("/race-control/teams/2026").json()

    assert body["teams"] == [], "the dashboard destructures this array"
    assert "error_id" in body


@pytest.mark.unit
def test_single_team_is_selected_by_slug(client, monkeypatch):
    monkeypatch.setattr(
        rc_router,
        "build_teams",
        lambda year: {"teams": [{"slug": "ferrari", "name": "Ferrari"}, {"slug": "mclaren"}]},
    )

    body = client.get("/race-control/teams/ferrari/2026").json()

    assert body["team"]["name"] == "Ferrari"
    assert body["error"] is None


@pytest.mark.unit
def test_unknown_team_slug_is_a_normal_miss_not_an_error_id(client, monkeypatch):
    monkeypatch.setattr(rc_router, "build_teams", lambda year: {"teams": [{"slug": "ferrari"}]})

    body = client.get("/race-control/teams/haas/2026").json()

    assert body["team"] is None
    assert body["error"] == "Team 'haas' not found"
    # A miss is an expected outcome — it must not be logged as a server fault.
    assert "error_id" not in body


@pytest.mark.unit
def test_single_team_failure_returns_a_null_team_and_an_error_id(client, monkeypatch):
    monkeypatch.setattr(rc_router, "build_teams", _boom)

    body = client.get("/race-control/teams/ferrari/2026").json()

    assert body["team"] is None
    assert "error_id" in body


@pytest.mark.unit
def test_drivers_returns_the_option_list(client, monkeypatch):
    monkeypatch.setattr(rc_router, "get_driver_options", lambda year: {"drivers": ["VER", "LEC"]})

    assert client.get("/race-control/drivers/2026").json()["drivers"] == ["VER", "LEC"]


@pytest.mark.unit
def test_drivers_failure_degrades_to_an_empty_list(client, monkeypatch):
    monkeypatch.setattr(rc_router, "get_driver_options", _boom)

    body = client.get("/race-control/drivers/2026").json()

    assert body["drivers"] == []
    assert "error_id" in body


@pytest.mark.unit
def test_forecast_returns_both_championship_projections(client, monkeypatch):
    monkeypatch.setattr(
        rc_router,
        "build_championship_forecast",
        lambda year: {"drivers": [{"code": "VER"}], "constructors": [{"slug": "red-bull"}]},
    )

    body = client.get("/race-control/forecast/2026").json()

    assert body["drivers"]
    assert body["constructors"]


@pytest.mark.unit
def test_forecast_failure_degrades_both_arrays(client, monkeypatch):
    monkeypatch.setattr(rc_router, "build_championship_forecast", _boom)

    body = client.get("/race-control/forecast/2026").json()

    assert body["drivers"] == []
    assert body["constructors"] == []
    assert "error_id" in body


@pytest.mark.unit
def test_battle_passes_both_drivers_through(client, monkeypatch):
    seen: list[tuple] = []
    monkeypatch.setattr(
        rc_router,
        "build_driver_battle",
        lambda year, d1, d2: seen.append((year, d1, d2)) or {"winner": d1},
    )

    body = client.get("/race-control/battle/2026/VER/LEC").json()

    assert seen == [(2026, "VER", "LEC")]
    assert body["winner"] == "VER"


@pytest.mark.unit
def test_battle_is_unguarded_and_surfaces_a_service_failure(client, monkeypatch):
    """Unlike its neighbours this handler has no try/except — pinned deliberately."""
    monkeypatch.setattr(rc_router, "build_driver_battle", _boom)

    assert client.get("/race-control/battle/2026/VER/LEC").status_code == 500


@pytest.mark.unit
def test_debrief_returns_the_service_payload(client, monkeypatch):
    monkeypatch.setattr(
        rc_router,
        "build_race_debrief",
        lambda year, round_num: {"year": year, "round": round_num, "podium": ["VER"]},
    )

    body = client.get("/race-control/debrief/2026/1").json()

    assert body["podium"] == ["VER"]


@pytest.mark.unit
def test_debrief_failure_keeps_the_race_identity(client, monkeypatch):
    monkeypatch.setattr(rc_router, "build_race_debrief", _boom)

    body = client.get("/race-control/debrief/2026/4").json()

    assert (body["year"], body["round"]) == (2026, 4)
    assert "error_id" in body


@pytest.mark.unit
@pytest.mark.parametrize(
    ("part", "builder"),
    [
        ("laps", "build_debrief_laps"),
        ("penalties", "build_debrief_penalties"),
        ("overtakes", "build_debrief_overtakes"),
        ("radio", "build_debrief_radio"),
    ],
)
def test_each_debrief_section_delegates_to_its_builder(client, monkeypatch, part, builder):
    monkeypatch.setattr(rc_router, builder, lambda year, round_num: {"year": year, "round": round_num, "part": part})

    assert client.get(f"/race-control/debrief/2026/19/{part}").json() == {"year": 2026, "round": 19, "part": part}


@pytest.mark.unit
@pytest.mark.parametrize(
    ("part", "builder"),
    [
        ("laps", "build_debrief_laps"),
        ("penalties", "build_debrief_penalties"),
        ("overtakes", "build_debrief_overtakes"),
        ("radio", "build_debrief_radio"),
    ],
)
def test_a_failing_debrief_section_answers_the_error_envelope(client, monkeypatch, part, builder):
    monkeypatch.setattr(rc_router, builder, _boom)

    body = client.get(f"/race-control/debrief/2026/19/{part}").json()

    assert (body["year"], body["round"]) == (2026, 19)
    assert "error_id" in body


@pytest.mark.unit
def test_rulebook_search_returns_the_service_payload_and_forwards_the_request(client, monkeypatch):
    seen: list[tuple] = []

    def fake(query, category, year):
        seen.append((query, category, year))
        return {"status": "answered", "articles": []}

    monkeypatch.setattr(rc_router.rulebook, "search_rulebook", fake)

    body = client.post(
        "/race-control/rulebook/search",
        json={"query": "drs", "category": "Sporting", "year": 2026},
    ).json()

    assert seen == [("drs", "Sporting", 2026)]
    assert body == {"status": "answered", "articles": []}


@pytest.mark.unit
@pytest.mark.parametrize("payload", [{}, {"query": ""}, {"query": "x" * 301}])
def test_rulebook_search_rejects_a_missing_empty_or_overlong_query(client, payload):
    assert client.post("/race-control/rulebook/search", json=payload).status_code == 422


@pytest.mark.unit
def test_intel_returns_the_service_payload(client, monkeypatch):
    monkeypatch.setattr(rc_router, "build_intel", lambda slug: {"slug": slug, "notes": []})

    assert client.get("/race-control/intel/ferrari").json()["slug"] == "ferrari"


@pytest.mark.unit
def test_intel_failure_answers_200_with_empty_lists_and_an_error_id(client, monkeypatch):
    monkeypatch.setattr(rc_router, "build_intel", _boom)

    response = client.get("/race-control/intel/ferrari")
    body = response.json()

    assert response.status_code == 200
    assert body["status"] == "error"
    assert body["threats"] == body["opportunities"] == body["upgrade_watch"] == []
    assert "error_id" in body
    assert "f1db" not in body["error"]


@pytest.mark.unit
def test_glance_returns_the_service_payload(client, monkeypatch):
    monkeypatch.setattr(rc_router, "build_race_glance", lambda year, rnd: {"year": year, "round": rnd})

    assert client.get("/race-control/glance/2026/19").json() == {"year": 2026, "round": 19}


@pytest.mark.unit
def test_glance_failure_keeps_the_card_shape_and_adds_an_error_id(client, monkeypatch):
    monkeypatch.setattr(rc_router, "build_race_glance", _boom)

    body = client.get("/race-control/glance/2026/19").json()

    assert body["previous"] is None
    assert body["power_units"] == {"available": False, "reason": None, "decisions": []}
    assert "error_id" in body


@pytest.mark.unit
def test_pit_window_returns_the_service_payload(client, monkeypatch):
    monkeypatch.setattr(rc_router, "build_pit_window", lambda year, rnd: {"race_laps": rnd})

    assert client.get("/race-control/pit-window/2026/19").json() == {"race_laps": 19}


@pytest.mark.unit
def test_pit_window_failure_says_what_is_unread_and_adds_an_error_id(client, monkeypatch):
    monkeypatch.setattr(rc_router, "build_pit_window", _boom)

    body = client.get("/race-control/pit-window/2026/19").json()

    assert body["pit_loss"] is None
    assert body["compounds"] == []
    assert body["unread"]
    assert "error_id" in body


@pytest.mark.unit
def test_race_pace_returns_the_service_payload(client, monkeypatch):
    monkeypatch.setattr(rc_router, "build_race_pace", lambda year, rnd: {"drivers": [rnd]})

    assert client.get("/race-control/debrief/2026/19/pace").json() == {"drivers": [19]}


@pytest.mark.unit
def test_race_pace_failure_carries_the_round_and_an_error_id(client, monkeypatch):
    monkeypatch.setattr(rc_router, "build_race_pace", _boom)

    body = client.get("/race-control/debrief/2026/19/pace").json()

    assert (body["year"], body["round"]) == (2026, 19)
    assert "error_id" in body


@pytest.mark.unit
def test_health_reports_the_service_name_and_a_utc_timestamp(client):
    body = client.get("/race-control/health").json()

    assert body["status"] == "ok"
    assert body["service"] == "race-control"
    # An offset-naive stamp would be ambiguous for a client in another zone.
    assert body["time"].endswith("+00:00")


# ---------------------------------------------------------------------------
# Command-centre segments and weekend panels
# ---------------------------------------------------------------------------
# The command centre fetches these in parallel and renders each as it lands, so
# a failure in one must degrade only its own panel — with the empty fields that
# panel destructures, not a 500 that the page has to special-case.

_SEGMENTS = [
    # (path, service name, empty fields the panel destructures)
    ("/race-control/overview/2026/shell", "build_overview_shell", {"year": 2026}),
    ("/race-control/overview/2026/weather", "build_overview_weather", {"year": 2026, "risk_register": []}),
    (
        "/race-control/overview/2026/circuit",
        "build_overview_circuit",
        {"year": 2026, "record": None, "lap_record": None, "map": None},
    ),
    ("/race-control/overview/2026/predictions", "build_overview_predictions", {"year": 2026, "predicted_podium": []}),
    ("/race-control/overview/2026/strategy", "build_overview_strategy", {"year": 2026, "workstreams": []}),
    (
        "/race-control/circuit/2026/14",
        "build_round_circuit",
        {"year": 2026, "round": 14, "record": None, "lap_record": None, "map": None},
    ),
    (
        "/race-control/circuit-notes/2026/14",
        "build_circuit_notes",
        {"year": 2026, "round": 14, "tyres": None, "layout": None},
    ),
    (
        "/race-control/results/2026/14",
        "build_race_results",
        {"year": 2026, "round": 14, "race": None, "sprint": None},
    ),
    (
        "/race-control/sessions/2026/14",
        "build_weekend_sessions",
        {"year": 2026, "round": 14, "available": False, "is_sprint": False, "sessions": []},
    ),
    (
        "/race-control/stints/2026/14",
        "build_race_strategy",
        {
            "year": 2026,
            "round": 14,
            "available": False,
            "has_stints": False,
            "has_stops": False,
            "drivers": [],
            "stops": [],
        },
    ),
]


@pytest.mark.unit
@pytest.mark.parametrize(("path", "service", "_empty"), _SEGMENTS, ids=[row[1] for row in _SEGMENTS])
def test_a_segment_returns_its_service_payload(client, monkeypatch, path, service, _empty):
    monkeypatch.setattr(rc_router, service, lambda *args: {"served_by": service, "args": list(args)})

    body = client.get(path).json()

    assert body["served_by"] == service
    assert body["args"][0] == 2026


@pytest.mark.unit
@pytest.mark.parametrize(("path", "service", "empty"), _SEGMENTS, ids=[row[1] for row in _SEGMENTS])
def test_a_failing_segment_degrades_to_its_empty_shape_with_an_error_id(client, monkeypatch, path, service, empty):
    monkeypatch.setattr(rc_router, service, _boom)

    response = client.get(path)
    body = response.json()

    assert response.status_code == 200
    assert {key: body[key] for key in empty} == empty
    assert "error_id" in body
    assert "f1db unavailable" not in response.text, "exception text must not reach the client"
