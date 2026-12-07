"""A season's calendar from OpenF1 ``meetings`` + ``sessions`` (the primary schedule source, ``docs/DATA_SOURCES.md``).

Rounds are the meetings that are not testing and not cancelled, in date order.
A round is a sprint weekend if it has a session named "Sprint"; its ``start`` is
its earliest session. Testing is the meeting whose name contains "Testing"
(the earliest, if there are several): ``start``, ``end`` (its last session's
start) and ``days`` (its sessions). Every call goes through ``client.get_json``.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime

from app.data.openf1.client import get_json, new_client

TESTING_NAME = "Testing"
SPRINT_SESSION = "Sprint"
RACE_SESSION = "Race"
ISO = "%Y-%m-%dT%H:%M:%SZ"


def _iso(text: str) -> str:
    return datetime.fromisoformat(text).strftime(ISO)


def _round(meeting: dict, sessions: list[dict]) -> dict:
    starts = sorted(s["date_start"] for s in sessions)
    race = next((s for s in sessions if s["session_name"] == RACE_SESSION), None)
    return {
        "name": meeting["meeting_name"],
        "location": meeting["location"],
        "date": _iso(race["date_start"] if race else meeting["date_end"])[:10],
        "start": _iso(starts[0]) if starts else None,
        "sprint": any(s["session_name"] == SPRINT_SESSION for s in sessions),
    }


def _testing(meeting: dict, sessions: list[dict]) -> dict:
    starts = sorted(s["date_start"] for s in sessions) or [meeting["date_start"]]
    return {
        "name": meeting["meeting_name"],
        "location": meeting["location"],
        "start": _iso(starts[0]),
        "end": _iso(starts[-1]),
        "days": len(sessions) or None,
    }


def season_calendar(year: int) -> dict:
    """``{"testing": dict | None, "rounds": [...]}`` for the year; empty when OpenF1 holds nothing."""
    with new_client() as client:
        meetings = get_json(client, "meetings", {"year": year})
        sessions = get_json(client, "sessions", {"year": year})
    by_meeting: dict[int, list[dict]] = defaultdict(list)
    for session in sessions:
        if not session.get("is_cancelled"):
            by_meeting[session["meeting_key"]].append(session)
    live = sorted((m for m in meetings if not m.get("is_cancelled")), key=lambda m: m["date_start"])
    testing = [m for m in live if TESTING_NAME in m["meeting_name"]]
    rounds = [_round(m, by_meeting[m["meeting_key"]]) for m in live if TESTING_NAME not in m["meeting_name"]]
    return {
        "testing": _testing(testing[0], by_meeting[testing[0]["meeting_key"]]) if testing else None,
        "rounds": [{"round": number, **row} for number, row in enumerate(rounds, start=1)],
    }
