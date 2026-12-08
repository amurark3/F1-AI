"""Season in review: awards, results grid and teammate battles from f1db.

Grands Prix only (``RACE_RESULT``): sprints are excluded. Championship points come
from the standings tables and so include sprints. A round counts as run once it has
race results; ``provisional`` means rounds on the calendar are still to run.
Drivers who did not take part (DNQ, DNPQ, DNP) have no result row at all.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from itertools import combinations
from typing import TYPE_CHECKING

from app.data.champions import _cache, _key
from app.data.f1db_source import connect

if TYPE_CHECKING:
    from collections.abc import Callable
    import sqlite3

NOT_TAKING_PART = ("DNQ", "DNPQ", "DNP")
PLACES_NOTE = "grid to flag · classified finishes from a grid slot"
RETIRED_NOTE = "DNF, DNS or not classified"


@dataclass(frozen=True)
class Result:
    round: int
    driver_id: str
    team_id: str
    position: int | None
    text: str
    points: float
    pole: bool
    grid: int | None
    grid_text: str | None
    gained: int | None
    quali: int | None


@dataclass(frozen=True)
class Season:
    year: int
    rounds: tuple[dict, ...]
    results: tuple[Result, ...]
    order: tuple[str, ...]  # driver ids, championship order, then anyone not in the standings
    points: dict[str, float]
    positions: dict[str, int | None]
    team_order: tuple[tuple[str, int | None], ...]  # (constructor id, standing position)
    people: dict[str, dict]
    team_names: dict[str, str]

    @property
    def rounds_run(self) -> int:
        return sum(1 for r in self.rounds if r["run"])

    @property
    def provisional(self) -> bool:
        return self.rounds_run < len(self.rounds)

    def header(self) -> dict:
        return {"year": self.year, "rounds_run": self.rounds_run, "rounds_total": len(self.rounds)} | {
            "provisional": self.provisional
        }

    def team_of(self, driver_id: str) -> str:
        """The team the driver raced for in most rounds (first seen wins a tie)."""
        teams = [r.team_id for r in self.results if r.driver_id == driver_id]
        return max(dict.fromkeys(teams), key=teams.count)

    def driver(self, driver_id: str) -> dict:
        team = self.team_of(driver_id)
        return {**self.people[driver_id], "team_id": team, "team_name": self.team_names[team]}


def _result(row: sqlite3.Row) -> Result:
    return Result(
        round=row["round"],
        driver_id=row["driver_id"],
        team_id=row["constructor_id"],
        position=row["position_number"],
        text=row["position_text"],
        points=float(row["race_points"] or 0),
        pole=bool(row["race_pole_position"]),
        grid=row["race_grid_position_number"],
        grid_text=row["race_grid_position_text"],
        gained=row["race_positions_gained"],
        quali=row["race_qualification_position_number"],
    )


def _load_results(conn: sqlite3.Connection, year: int) -> tuple[Result, ...]:
    rows = conn.execute(
        f"""
        SELECT r.round, rd.driver_id, rd.constructor_id, rd.position_number, rd.position_text,
               rd.race_points, rd.race_pole_position, rd.race_grid_position_number,
               rd.race_grid_position_text, rd.race_positions_gained, rd.race_qualification_position_number
        FROM race_data rd JOIN race r ON r.id = rd.race_id
        WHERE r.year = ? AND rd.type = 'RACE_RESULT'
          AND rd.position_text NOT IN ({",".join("?" * len(NOT_TAKING_PART))})
        ORDER BY r.round, rd.position_display_order
        """,  # noqa: S608 - placeholders only
        (year, *NOT_TAKING_PART),
    ).fetchall()
    seen: set[tuple[int, str]] = set()
    out = []
    for row in rows:
        key = (row["round"], row["driver_id"])
        if key not in seen:  # a shared drive lists the driver twice: the lowest display order wins
            seen.add(key)
            out.append(_result(row))
    return tuple(out)


def _load_rounds(conn: sqlite3.Connection, year: int, run: set[int]) -> tuple[dict, ...]:
    rows = conn.execute(
        """
        SELECT r.round, gp.abbreviation, gp.full_name FROM race r
        LEFT JOIN grand_prix gp ON gp.id = r.grand_prix_id WHERE r.year = ? ORDER BY r.round
        """,
        (year,),
    ).fetchall()
    return tuple(
        {"round": r["round"], "code": r["abbreviation"], "name": r["full_name"], "run": r["round"] in run} for r in rows
    )


def _load_standings(conn: sqlite3.Connection, year: int) -> tuple[list, list]:
    drivers = conn.execute(
        "SELECT driver_id, position_number, points FROM season_driver_standing WHERE year = ? "
        "ORDER BY position_display_order",
        (year,),
    ).fetchall()
    teams = conn.execute(
        "SELECT constructor_id, position_number FROM season_constructor_standing WHERE year = ? "
        "ORDER BY position_display_order",
        (year,),
    ).fetchall()
    return drivers, teams


def _load_people(conn: sqlite3.Connection, ids: list[str]) -> dict[str, dict]:
    rows = conn.execute(
        f"SELECT id, name, last_name, abbreviation FROM driver WHERE id IN ({','.join('?' * len(ids))})",  # noqa: S608
        ids,
    ).fetchall()
    return {
        r["id"]: {"driver_id": r["id"], "name": r["name"], "last_name": r["last_name"], "code": r["abbreviation"]}
        for r in rows
    }


def _load_team_names(conn: sqlite3.Connection, results: tuple[Result, ...]) -> dict[str, str]:
    ids = sorted({r.team_id for r in results})
    rows = conn.execute(
        f"SELECT id, name FROM constructor WHERE id IN ({','.join('?' * len(ids))})",  # noqa: S608
        ids,
    ).fetchall()
    return {r["id"]: r["name"] for r in rows}


def _team_order(
    results: tuple[Result, ...], standings_teams: list[sqlite3.Row], points: dict[str, float]
) -> tuple[tuple[str, int | None], ...]:
    """Constructors' championship order; teams outside it (pre-1958) follow by their drivers' points."""
    ranked = [(t["constructor_id"], t["position_number"]) for t in standings_teams]
    named = {t for t, _ in ranked}
    rest = {
        team: sum(points.get(d, 0) for d in {r.driver_id for r in results if r.team_id == team})
        for team in {r.team_id for r in results} - named
    }
    return (*ranked, *((t, None) for t in sorted(rest, key=lambda t: (-rest[t], t))))


def load_season(year: int) -> Season | None:
    with connect() as conn:
        if conn.execute("SELECT 1 FROM season WHERE year = ?", (year,)).fetchone() is None:
            return None
        results = _load_results(conn, year)
        drivers, teams = _load_standings(conn, year)
        order = [d["driver_id"] for d in drivers]
        extra = sorted({r.driver_id for r in results} - set(order))
        everyone = [*order, *extra]
        people = _load_people(conn, everyone) if everyone else {}
        team_names = _load_team_names(conn, results)
        rounds = _load_rounds(conn, year, {r.round for r in results})
    points = {d["driver_id"]: float(d["points"]) for d in drivers}
    return Season(
        year=year,
        rounds=rounds,
        results=results,
        order=tuple(everyone),
        points=points,
        positions={d["driver_id"]: d["position_number"] for d in drivers},
        team_order=_team_order(results, teams, points),
        people=people,
        team_names=team_names,
    )


def _cached(name: str, year: int, build: Callable[[Season], dict]) -> dict:
    key = _key(f"review:{name}:{year}")
    if key not in _cache:
        season = load_season(year)
        if season is None:
            return {"error": f"No F1 season found for {year}"}
        _cache[key] = build(season)
    return _cache[key]


# --- awards -----------------------------------------------------------------


def _counts(season: Season, pred: Callable[[Result], bool]) -> dict[str, int]:
    out: dict[str, int] = {}
    for r in season.results:
        if pred(r):
            out[r.driver_id] = out.get(r.driver_id, 0) + 1
    return out


def _places(season: Season) -> dict[str, int]:
    out: dict[str, int] = {}
    for r in season.results:
        if r.position is not None and r.grid is not None and r.grid_text != "PL" and r.gained is not None:
            out[r.driver_id] = out.get(r.driver_id, 0) + r.gained
    return out


def _average(season: Season) -> dict[str, float]:
    finishes: dict[str, list[int]] = {}
    for r in season.results:
        if r.position is not None:
            finishes.setdefault(r.driver_id, []).append(r.position)
    return {d: round(sum(p) / len(p), 1) for d, p in finishes.items() if len(p) * 2 >= season.rounds_run}


@dataclass(frozen=True)
class Spec:
    id: str
    label: str
    unit: str
    metrics: dict[str, float]
    lowest: bool = False
    note: str | None = field(default=None)


def _award(season: Season, spec: Spec) -> dict | None:
    if not spec.metrics:
        return None
    values = sorted(set(spec.metrics.values()), reverse=not spec.lowest)
    winners = [d for d in season.order if spec.metrics.get(d) == values[0]]
    runner = next((d for d in season.order if len(values) > 1 and spec.metrics.get(d) == values[1]), None)
    return {
        "id": spec.id,
        "label": spec.label,
        "value": values[0],
        "unit": spec.unit,
        "winners": [season.driver(d) for d in winners],
        "next": None if runner is None else {"driver": season.driver(runner), "value": values[1]},
        "note": spec.note,
    }


def _build_awards(season: Season) -> dict:
    of_run = f"of {season.rounds_run}"
    finished = _counts(season, lambda r: r.position is not None)
    specs = [
        Spec("wins", "Most wins", "wins", _counts(season, lambda r: r.position == 1)),
        Spec("poles", "Most pole positions", "poles", _counts(season, lambda r: r.pole)),
        Spec("podiums", "Most podiums", "podiums", _counts(season, lambda r: r.position in (1, 2, 3))),
        Spec("points_finishes", "Points in most races", of_run, _counts(season, lambda r: r.points > 0)),
        Spec("places_gained", "Most places gained", "places", _places(season), note=PLACES_NOTE),
        Spec("average_finish", "Best average finish", "avg", _average(season), lowest=True),
        Spec(
            "classified_every_race",
            "Classified in every race",
            of_run,
            {d: n for d, n in finished.items() if n == season.rounds_run},
        ),
        Spec(
            "retirements",
            "Most retirements",
            "races",
            _counts(season, lambda r: r.position is None),
            note=RETIRED_NOTE,
        ),
    ]
    awards = [_award(season, spec) for spec in specs]
    return {**season.header(), "awards": [a for a in awards if a]}


def get_awards(year: int) -> dict:
    return _cached("awards", year, _build_awards)


# --- results grid -------------------------------------------------------------


def _build_grid(season: Season) -> dict:
    drivers = [
        {
            "driver": season.driver(d),
            "position": season.positions.get(d),
            "points": season.points.get(d, 0),
            "results": [
                {"round": r.round, "position": r.position, "text": r.text, "points": r.points, "team_id": r.team_id}
                for r in season.results
                if r.driver_id == d
            ],
        }
        for d in season.order
    ]
    return {**season.header(), "rounds": list(season.rounds), "drivers": drivers}


def get_results_grid(year: int) -> dict:
    return _cached("grid", year, _build_grid)


# --- teammates ------------------------------------------------------------------


def _team_pair(season: Season, by_driver: dict[str, dict[int, Result]]) -> tuple[str, str, int] | None:
    """The two drivers (higher in the championship first) who shared the most rounds, or None."""
    ranked = sorted(by_driver, key=season.order.index)
    pairs = [(a, b, len(by_driver[a].keys() & by_driver[b].keys())) for a, b in combinations(ranked, 2)]
    best = max(pairs, key=lambda p: p[2], default=None)  # first pair wins a tie: the higher-ranked drivers
    return best if best and best[2] > 0 else None


def _head_to_head(
    a: dict[int, Result], b: dict[int, Result], key: Callable[[Result], int | None], usable: Callable[[Result], bool]
) -> list[int]:
    score = [0, 0]
    for rnd in a.keys() & b.keys():
        x, y = a[rnd], b[rnd]
        if usable(x) and usable(y) and key(x) != key(y):
            score[0 if key(x) < key(y) else 1] += 1
    return score


def _team_card(season: Season, team: str, position: int | None, tallies: dict[str, dict[str, int]]) -> dict | None:
    by_driver: dict[str, dict[int, Result]] = {}
    for r in season.results:
        if r.team_id == team:
            by_driver.setdefault(r.driver_id, {})[r.round] = r
    pair = _team_pair(season, by_driver)
    if pair is None:
        return None
    a, b, shared = pair
    others = [d for d in sorted(by_driver, key=season.order.index) if d not in (a, b)]
    return {
        "team_id": team,
        "team_name": season.team_names[team],
        "position": position,
        "shared_races": shared,
        "drivers": [season.driver(a), season.driver(b)],
        "qualifying": _head_to_head(by_driver[a], by_driver[b], lambda r: r.quali, lambda r: r.quali is not None),
        "race": _head_to_head(by_driver[a], by_driver[b], lambda r: r.position, lambda r: r.position is not None),
        "points": [season.points.get(a, 0), season.points.get(b, 0)],
        "championship": [season.positions.get(a), season.positions.get(b)],
        **{name: [counts.get(a, 0), counts.get(b, 0)] for name, counts in tallies.items()},
        "others": [season.driver(d) for d in others],
    }


def _build_teammates(season: Season) -> dict:
    # Season totals, like the points: a driver who changed team brings the other team's results too.
    tallies = {
        "wins": _counts(season, lambda r: r.position == 1),
        "podiums": _counts(season, lambda r: r.position in (1, 2, 3)),
        "poles": _counts(season, lambda r: r.pole),
    }
    cards = (_team_card(season, team, pos, tallies) for team, pos in season.team_order)
    return {"year": season.year, "provisional": season.provisional, "teams": [c for c in cards if c]}


def get_teammates(year: int) -> dict:
    return _cached("teammates", year, _build_teammates)
