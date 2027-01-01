"""Tests for app.data.season_status and its route: season of record, the 1 January switch, calendar sources.

f1db is a tiny hand-built database; Jolpica is a fake ``schedule``. Nothing touches the network.
"""

from __future__ import annotations

from contextlib import closing
from datetime import UTC, datetime
import sqlite3
from typing import TYPE_CHECKING

from fastapi import FastAPI
from fastapi.testclient import TestClient
import pytest

from app.api.routers import season_status as router_module
from app.data import f1db_source, jolpica, season_status as ss
from app.data.openf1 import calendar as openf1_calendar
from app.data.openf1.client import OpenF1UnavailableError

if TYPE_CHECKING:
    from pathlib import Path

pytestmark = pytest.mark.unit

SCHEMA = """
    CREATE TABLE race (
        id, year, round, date, time, grand_prix_id, circuit_id, qualifying_format, sprint_qualifying_format,
        free_practice_1_date, free_practice_1_time, free_practice_2_date, free_practice_2_time,
        free_practice_3_date, free_practice_3_time, sprint_qualifying_date, sprint_qualifying_time,
        sprint_race_date, sprint_race_time, qualifying_date, qualifying_time
    );
    CREATE TABLE race_data (race_id, type);
    CREATE TABLE grand_prix (id, full_name, abbreviation);
    CREATE TABLE circuit (id, place_name, country_id, total_races_held);
    CREATE TABLE country (id, name);
"""
NOW = datetime(2026, 12, 6, tzinfo=UTC)


def add_race(
    conn,
    year,
    rnd,
    circuit="albert-park",
    gp="australia",
    date="2026-03-08",
    fp1=None,
    sprint=None,
    result=True,
    time="04:00",
):
    race_id = year * 100 + rnd
    conn.execute(
        "INSERT INTO race (id, year, round, date, time, grand_prix_id, circuit_id, free_practice_1_date, "
        "free_practice_1_time, sprint_race_date) VALUES (?,?,?,?,?,?,?,?,?,?)",
        (race_id, year, rnd, date, time, gp, circuit, fp1 and fp1[0], fp1 and fp1[1], sprint),
    )
    if result:
        conn.execute("INSERT INTO race_data VALUES (?, 'RACE_RESULT')", (race_id,))


@pytest.fixture
def db(tmp_path: Path, monkeypatch):
    path = tmp_path / "f1db.db"
    with closing(sqlite3.connect(path)) as conn:
        conn.executescript(SCHEMA)
        conn.execute("INSERT INTO country VALUES ('au', 'Australia')")
        conn.executemany(
            "INSERT INTO grand_prix VALUES (?,?,?)",
            [
                ("australia", "Australian Grand Prix", "AUS"),
                ("china", "Chinese Grand Prix", "CHN"),
                ("spain", "Spanish Grand Prix", "ESP"),
            ],
        )
        conn.executemany(
            "INSERT INTO circuit VALUES (?,?,?,?)",
            [
                ("albert-park", "Melbourne", "au", 30),
                ("shanghai", "Shanghai", "au", 20),
                ("madring", "Madrid", "au", 0),
                ("jerez", "Jerez", "au", 5),
            ],
        )
        add_race(conn, 2026, 1)
        add_race(conn, 2026, 2, circuit="shanghai", gp="china", date="2026-03-15")
        conn.commit()
    monkeypatch.setattr(f1db_source, "DB_PATH", path)
    monkeypatch.setattr(ss, "_cache", {})
    monkeypatch.setattr(openf1_calendar, "season_calendar", lambda year: {"testing": None, "rounds": []})
    return path


def edit(db, fn):
    with closing(sqlite3.connect(db)) as conn:
        fn(conn)
        conn.commit()


def no_jolpica(monkeypatch, rows=None, error=None):
    calls = []

    def schedule(year):
        calls.append(year)
        if error:
            raise error
        return rows or []

    monkeypatch.setattr(jolpica, "schedule", schedule)
    return calls


def publish_2027(conn, fp1=("2027-03-05", "01:30"), time="04:00"):
    add_race(conn, 2027, 1, date="2027-03-07", fp1=fp1, result=False, time=time)
    add_race(conn, 2027, 2, circuit="madring", gp="spain", date="2027-03-14", sprint="2027-03-13", result=False)
    add_race(conn, 2027, 3, circuit="jerez", gp="china", date="2027-03-21", result=False)


def test_season_of_record_ignores_the_clock_and_unpublished_next(db, monkeypatch):
    no_jolpica(monkeypatch)
    status = ss.season_status(datetime(2027, 1, 1, tzinfo=UTC))
    assert status["season"] == 2026
    assert status["complete"]
    assert status["mode"] == "off_season"
    assert (status["switches_at"], status["switch_waits_for"]) == (None, None)
    assert status["next"] == {
        "year": 2027,
        "published": False,
        "source": None,
        "checked": ["openf1", "f1db", "jolpica"],
        "rounds": 0,
        "sprints": 0,
        "first": None,
        "testing": None,
        "venues": [],
    }


def test_incomplete_season_is_season_mode(db, monkeypatch):
    no_jolpica(monkeypatch)
    edit(db, lambda c: add_race(c, 2026, 3, circuit="jerez", gp="spain", date="2026-03-22", result=False))
    status = ss.season_status(NOW)
    assert (status["mode"], status["complete"], status["switches_at"]) == ("season", False, None)


def test_no_classification_at_all_raises(db):
    edit(db, lambda c: c.execute("DELETE FROM race_data"))
    with pytest.raises(LookupError):
        ss.season_status(NOW)


def test_published_by_f1db_with_flags_and_sprints(db, monkeypatch):
    calls = no_jolpica(monkeypatch)
    edit(db, publish_2027)
    status = ss.season_status(NOW)
    nxt = status["next"]
    assert calls == []
    assert (nxt["published"], nxt["source"], nxt["checked"], nxt["rounds"], nxt["sprints"]) == (
        True,
        "f1db",
        ["openf1", "f1db"],
        3,
        1,
    )
    assert nxt["first"] == {
        "round": 1,
        "code": "AUS",
        "name": "Australian Grand Prix",
        "date": "2027-03-07",
        "start": "2027-03-05T01:30:00Z",
    }
    assert [(v["sprint"], v["flag"]) for v in nxt["venues"]] == [(False, None), (True, "new"), (False, "returning")]
    assert status["switches_at"] == "2027-01-01T00:00:00Z"
    assert (status["mode"], status["switch_waits_for"]) == ("off_season", None)


def test_f1db_calendar_flips_the_mode_at_new_year_to_the_second(db, monkeypatch):
    no_jolpica(monkeypatch)
    edit(db, publish_2027)
    before = ss.season_status(datetime(2026, 12, 31, 23, 59, 59, tzinfo=UTC))
    assert (before["mode"], before["switches_at"]) == ("off_season", "2027-01-01T00:00:00Z")
    after = ss.season_status(datetime(2027, 1, 1, 0, 0, 0, tzinfo=UTC))
    assert (after["mode"], after["switches_at"], after["switch_waits_for"]) == ("season", "2027-01-01T00:00:00Z", None)


def test_after_new_year_without_f1db_calendar_waits_for_it(db, monkeypatch):
    serve_openf1(monkeypatch)
    status = ss.season_status(datetime(2027, 1, 5, tzinfo=UTC))
    assert (status["mode"], status["switches_at"], status["switch_waits_for"]) == ("off_season", None, "f1db_calendar")
    edit(db, publish_2027)  # f1db gains the calendar later: the next computation flips
    status = ss.season_status(datetime(2027, 1, 5, tzinfo=UTC))
    assert (status["mode"], status["switch_waits_for"]) == ("season", None)


@pytest.mark.parametrize(
    ("now", "published", "expected"),
    [
        (datetime(2026, 12, 31, 23, 59, 59, tzinfo=UTC), True, 2026),
        (datetime(2027, 1, 1, tzinfo=UTC), False, 2026),  # the clock has moved on, f1db has not
        (datetime(2027, 1, 1, tzinfo=UTC), True, 2027),
    ],
)
def test_the_current_season_waits_for_its_calendar(db, monkeypatch, now, published, expected):
    no_jolpica(monkeypatch)
    if published:
        edit(db, publish_2027)
    assert ss.current_season(now) == expected
    assert ss.season_status(now)["current"] == expected


def test_the_current_season_is_the_clock_year_when_f1db_is_empty(db):
    edit(db, lambda c: c.execute("DELETE FROM race"))
    assert ss.current_season(NOW) == 2026


def test_published_by_jolpica_has_no_flags(db, monkeypatch):
    rows = [
        {
            "round": 1,
            "name": "Australian Grand Prix",
            "date": "2027-03-07",
            "start": "2027-03-05T01:30:00Z",
            "sprint": False,
        },
        {"round": 2, "name": "Brand New Grand Prix", "date": "2027-03-14", "start": None, "sprint": True},
    ]
    no_jolpica(monkeypatch, rows)
    nxt = ss.season_status(NOW)["next"]
    assert (nxt["source"], nxt["checked"], nxt["sprints"]) == ("jolpica", ["openf1", "f1db", "jolpica"], 1)
    assert [(v["code"], v["flag"]) for v in nxt["venues"]] == [("AUS", None), (None, None)]
    assert nxt["first"]["start"] == "2027-03-05T01:30:00Z"


def test_jolpica_failure_is_unpublished_and_still_lists_sources(db, monkeypatch):
    no_jolpica(monkeypatch, error=jolpica.JolpicaUnavailableError("down"))
    nxt = ss.season_status(NOW)["next"]
    assert (nxt["published"], nxt["checked"]) == (False, ["openf1", "f1db", "jolpica"])


def test_jolpica_is_cached_for_a_day_and_failures_for_minutes(db, monkeypatch):
    calls = no_jolpica(monkeypatch, [{"round": 1, "name": "X", "date": "2027-03-07", "start": None, "sprint": False}])
    ss.season_status(NOW)
    ss.season_status(NOW)
    assert calls == [2027]
    clock = {"t": 1000.0}
    monkeypatch.setattr(ss.time, "monotonic", lambda: clock["t"])
    ss._cache.clear()
    ss.season_status(NOW)
    clock["t"] += ss.CACHE_SECONDS - 1
    ss.season_status(NOW)
    assert calls == [2027, 2027]
    clock["t"] += 2
    ss.season_status(NOW)
    assert calls == [2027, 2027, 2027]
    failing = no_jolpica(monkeypatch, error=jolpica.JolpicaUnavailableError("down"))
    ss._cache.clear()
    ss.season_status(NOW)
    ss.season_status(NOW)
    clock["t"] += ss.FAILURE_CACHE_SECONDS + 1
    ss.season_status(NOW)
    assert failing == [2027, 2027]


def test_route_returns_status_and_a_safe_error(db, monkeypatch):
    no_jolpica(monkeypatch)
    app = FastAPI()
    app.include_router(router_module.router)
    client = TestClient(app)
    body = client.get("/race-control/season-status").json()
    assert body["mode"] in {"off_season", "season"}
    assert body["season"] == 2026
    monkeypatch.setattr(router_module, "season_status", lambda: (_ for _ in ()).throw(RuntimeError("secret path")))
    failed = client.get("/race-control/season-status")
    assert failed.status_code == 200
    assert "secret" not in failed.text
    assert "error_id" in failed.json()


def _round(number, name, location, date, start, sprint=False):
    return {"round": number, "name": name, "location": location, "date": date, "start": start, "sprint": sprint}


TESTING = {
    "name": "Pre-Season Testing",
    "location": "Sakhir",
    "start": "2027-02-24T04:00:00Z",
    "end": "2027-02-27T04:00:00Z",
    "days": 4,
}
ROUNDS_2027 = [
    _round(1, "Australian Grand Prix", "Melbourne", "2027-03-07", "2027-03-05T01:30:00Z"),
    _round(2, "Brand New Grand Prix", "Nowhere", "2027-03-14", "2027-03-12T03:00:00Z", sprint=True),
]


def serve_openf1(monkeypatch, testing=TESTING, rounds=ROUNDS_2027, error=None):
    calls = []

    def season_calendar(year):
        calls.append(year)
        if error:
            raise error
        return {"testing": testing, "rounds": rounds}

    monkeypatch.setattr(openf1_calendar, "season_calendar", season_calendar)
    return calls


def test_openf1_first_with_testing_flags_codes_and_sprints(db, monkeypatch):
    calls = serve_openf1(monkeypatch)
    jolpica_calls = no_jolpica(monkeypatch)
    status = ss.season_status(NOW)
    nxt = status["next"]
    assert (nxt["source"], nxt["checked"], nxt["rounds"], nxt["sprints"]) == ("openf1", ["openf1"], 2, 1)
    assert nxt["testing"] == TESTING
    assert nxt["first"] == {
        "round": 1,
        "code": "AUS",
        "name": "Australian Grand Prix",
        "date": "2027-03-07",
        "start": "2027-03-05T01:30:00Z",
    }
    assert [(v["code"], v["sprint"], v["flag"]) for v in nxt["venues"]] == [
        ("AUS", False, None),
        (None, True, None),
    ]
    assert jolpica_calls == []
    assert calls == [2027]


def test_remote_only_calendar_never_sets_the_switch_fields_when_unpublished(db, monkeypatch):
    serve_openf1(monkeypatch, rounds=[])
    no_jolpica(monkeypatch)
    status = ss.season_status(datetime(2027, 1, 5, tzinfo=UTC))
    assert status["next"]["checked"] == ["openf1", "f1db", "jolpica"]
    assert (status["next"]["published"], status["next"]["testing"]) == (False, TESTING)
    assert (status["mode"], status["switches_at"], status["switch_waits_for"]) == ("off_season", None, None)


def test_openf1_failure_falls_through_to_f1db_then_jolpica(db, monkeypatch):
    serve_openf1(monkeypatch, error=OpenF1UnavailableError("down"))
    edit(db, publish_2027)
    assert ss.season_status(NOW)["next"]["source"] == "f1db"
    edit(db, lambda c: c.execute("DELETE FROM race WHERE year = 2027"))
    ss._cache.clear()
    no_jolpica(monkeypatch, [{"round": 1, "name": "X", "date": "2027-03-07", "start": None, "sprint": False}])
    nxt = ss.season_status(NOW)["next"]
    assert (nxt["source"], nxt["checked"], nxt["testing"]) == ("jolpica", ["openf1", "f1db", "jolpica"], None)


def test_openf1_is_cached(db, monkeypatch):
    calls = serve_openf1(monkeypatch)
    ss.season_status(NOW)
    ss.season_status(NOW)
    assert calls.count(2027) == 1


def test_a_remote_round_is_openf1s_then_jolpicas_and_none_when_neither_lists_it(db, monkeypatch):
    rows = [{"round": 1, "name": "Bahrain Grand Prix", "date": "2027-03-07", "start": None, "sprint": False}]
    no_jolpica(monkeypatch, rows)
    assert ss.remote_round(2027, 1) == ("jolpica", rows[0])
    assert ss.remote_round(2027, 2) is None

    monkeypatch.setattr(ss, "_cache", {})
    monkeypatch.setattr(
        openf1_calendar,
        "season_calendar",
        lambda year: {"testing": None, "rounds": [{"round": 1, "name": "Bahrain GP", "date": "2027-03-07"}]},
    )
    assert ss.remote_round(2027, 1) == ("openf1", {"round": 1, "name": "Bahrain GP", "date": "2027-03-07"})
