"""Tests for app.data.openf1.calendar: OpenF1 meetings + sessions into rounds and testing."""

from __future__ import annotations

import pytest

from app.data.openf1 import calendar


def meeting(key, name, start, end, location="Sakhir", cancelled=False):
    return {
        "meeting_key": key,
        "meeting_name": name,
        "location": location,
        "date_start": start,
        "date_end": end,
        "is_cancelled": cancelled,
    }


def session(meeting_key, name, start, cancelled=False):
    return {"meeting_key": meeting_key, "session_name": name, "date_start": start, "is_cancelled": cancelled}


@pytest.fixture
def rows(monkeypatch):
    data = {
        "meetings": [
            meeting(2, "Chinese Grand Prix", "2027-03-26T03:00:00+00:00", "2027-03-28T08:00:00+00:00", "Shanghai"),
            meeting(1, "Pre-Season Testing", "2027-02-24T04:00:00+00:00", "2027-02-27T12:00:00+00:00"),
            meeting(3, "Bahrain Grand Prix", "2027-03-12T08:00:00+00:00", "2027-03-14T13:00:00+00:00", "Bahrain"),
            meeting(
                4, "Cancelled Grand Prix", "2027-04-01T08:00:00+00:00", "2027-04-03T13:00:00+00:00", cancelled=True
            ),
        ],
        "sessions": [
            *(session(1, f"Day {n}", f"2027-02-{23 + n}T04:00:00+00:00") for n in (1, 2, 3, 4)),
            session(3, "Practice 1", "2027-03-12T08:00:00+00:00"),
            session(3, "Race", "2027-03-14T11:00:00+00:00"),
            session(2, "Sprint", "2027-03-27T04:00:00+00:00"),
            session(2, "Practice 1", "2027-03-26T03:30:00+00:00"),
            session(2, "Called off", "2027-03-25T03:30:00+00:00", cancelled=True),
        ],
    }

    class Client:
        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

    monkeypatch.setattr(calendar, "new_client", Client)
    monkeypatch.setattr(calendar, "get_json", lambda _client, path, params: data[path])
    return data


def test_rounds_are_ordered_non_testing_and_non_cancelled(rows):
    result = calendar.season_calendar(2027)
    assert [(r["round"], r["name"], r["location"]) for r in result["rounds"]] == [
        (1, "Bahrain Grand Prix", "Bahrain"),
        (2, "Chinese Grand Prix", "Shanghai"),
    ]
    assert result["rounds"][0] == {
        "round": 1,
        "name": "Bahrain Grand Prix",
        "location": "Bahrain",
        "date": "2027-03-14",
        "start": "2027-03-12T08:00:00Z",
        "sprint": False,
    }


def test_sprint_weekends_and_earliest_start_and_race_date_fallback(rows):
    china = calendar.season_calendar(2027)["rounds"][1]
    assert (china["sprint"], china["start"], china["date"]) == (True, "2027-03-26T03:30:00Z", "2027-03-28")


def test_testing_block(rows):
    assert calendar.season_calendar(2027)["testing"] == {
        "name": "Pre-Season Testing",
        "location": "Sakhir",
        "start": "2027-02-24T04:00:00Z",
        "end": "2027-02-27T04:00:00Z",
        "days": 4,
    }


def test_no_testing_and_untimed_testing(rows):
    rows["meetings"] = [m for m in rows["meetings"] if m["meeting_key"] != 1]
    assert calendar.season_calendar(2027)["testing"] is None
    rows["meetings"].append(meeting(1, "Pre-Season Testing", "2027-02-24T04:00:00+00:00", "2027-02-27T12:00:00+00:00"))
    rows["sessions"] = []
    result = calendar.season_calendar(2027)
    assert (result["testing"]["start"], result["testing"]["days"]) == ("2027-02-24T04:00:00Z", None)
    assert result["rounds"][0]["start"] is None
