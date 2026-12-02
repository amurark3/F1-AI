import { describe, expect, it } from "vitest";

import { CHAMPION_STATS, OVERVIEW_SEGMENTS_2026, POWER_UNITS_2026, RACE_RESULTS_2026 } from "@/test/fixtures";

import {
  constructorsFigure,
  driversFigure,
  hubTabLinks,
  lastRaceRound,
  mostEngines,
  podiumOf,
  titleRecords,
  winningMargin,
} from "./glanceModel";

import type { OverviewShell, RaceEvent } from "../components/CommandCenterPanels";

const SHELL = OVERVIEW_SEGMENTS_2026.shell as unknown as OverviewShell;
const RACE = SHELL.race!;
const SPRINT_RACE: RaceEvent = {
  ...RACE,
  sessions: {
    "Practice 1": "2026-11-06T15:30:00Z",
    "Sprint Qualifying": "2026-11-06T19:30:00Z",
    Sprint: "2026-11-07T15:00:00Z",
    Qualifying: "2026-11-07T19:00:00Z",
    Race: "2026-11-08T17:00:00Z",
  },
};
const BEFORE_WEEKEND = Date.parse("2026-11-05T12:00:00Z");
const AFTER_QUALIFYING = Date.parse("2026-11-07T19:00:00Z");
const DAY = (iso: string) => `day(${iso.slice(0, 10)})`;

describe("hubTabLinks", () => {
  it("links every hub tab to this round, in the hub's order", () => {
    const links = hubTabLinks(RACE, BEFORE_WEEKEND, DAY);
    expect(links.map((link) => link.key)).toEqual(["weekend", "sessions", "grid", "results", "stints", "predictions"]);
    expect(links[0].href).toBe("/race-control/grand-prix?round=20&tab=weekend");
  });

  it("locks grid, results and stints until the session that fills them has started", () => {
    const links = hubTabLinks(RACE, BEFORE_WEEKEND, DAY);
    expect(links.filter((link) => link.locked).map((link) => [link.key, link.hint])).toEqual([
      ["grid", "After qualifying · day(2026-11-07)"],
      ["results", "After the race · day(2026-11-08)"],
      ["stints", "After the race · day(2026-11-08)"],
    ]);
    expect(links[0].hint).toBe("Circuit, tyres and schedule");
  });

  it("opens the grid once qualifying has started", () => {
    const grid = hubTabLinks(RACE, AFTER_QUALIFYING, DAY).find((link) => link.key === "grid");
    expect(grid).toMatchObject({ locked: false, hint: "Starting grid and penalties" });
  });

  it("on a sprint weekend opens results after the sprint and the grid after sprint qualifying", () => {
    const links = hubTabLinks(SPRINT_RACE, BEFORE_WEEKEND, DAY);
    expect(links.find((link) => link.key === "grid")?.hint).toBe("After sprint qualifying · day(2026-11-06)");
    expect(links.find((link) => link.key === "results")?.hint).toBe("After the sprint · day(2026-11-07)");
  });

  it("locks nothing before the clock is known or once the weekend is complete", () => {
    expect(hubTabLinks(RACE, null, DAY).some((link) => link.locked)).toBe(false);
    expect(hubTabLinks({ ...RACE, status: "completed" }, BEFORE_WEEKEND, DAY).some((link) => link.locked)).toBe(false);
    expect(hubTabLinks({ ...RACE, sessions: {} }, BEFORE_WEEKEND, DAY).some((link) => link.locked)).toBe(false);
  });

  it("names the weekday in the reader's own time zone by default", () => {
    const grid = hubTabLinks(RACE, BEFORE_WEEKEND).find((link) => link.key === "grid");
    expect(grid?.hint).toMatch(/^After qualifying · \w{3}$/);
  });
});

describe("lastRaceRound", () => {
  it("is this round once it is complete, else the one before", () => {
    expect(lastRaceRound({ ...RACE, status: "completed" })).toBe(20);
    expect(lastRaceRound(RACE)).toBe(19);
    expect(lastRaceRound({ ...RACE, status: "in_progress" })).toBe(19);
  });

  it("is null before the season's first race and without a race", () => {
    expect(lastRaceRound({ ...RACE, round: 1 })).toBeNull();
    expect(lastRaceRound(null)).toBeNull();
  });
});

describe("podiumOf and winningMargin", () => {
  const mexico = RACE_RESULTS_2026.mexicoCity;

  it("reads the top three classified finishers and the winner's margin", () => {
    const podium = podiumOf(mexico);
    expect(podium.map((row) => row.position)).toEqual([1, 2, 3]);
    expect(winningMargin(podium)).toMatch(/^\d+\.\d{3} s$/);
  });

  it("gives no podium without a race classification", () => {
    expect(podiumOf(undefined)).toEqual([]);
    expect(podiumOf({ ...mexico, race: null })).toEqual([]);
  });

  it("gives no margin when the runner-up was lapped or is missing", () => {
    const [winner, second] = podiumOf(mexico);
    expect(winningMargin([winner, { ...second, gap: "+1 lap" }])).toBeNull();
    expect(winningMargin([winner])).toBeNull();
  });
});

describe("driversFigure and constructorsFigure", () => {
  const stakes = SHELL.stakes!;

  it("names the drivers' champion once the title is decided, with the runner-up", () => {
    expect(driversFigure(stakes)).toMatchObject({
      points: 380,
      decided: true,
      leader: { code: "ANT" },
      rival: { position: 2 },
    });
  });

  it("gives the constructors' leader and the margin over second", () => {
    expect(constructorsFigure(stakes)).toMatchObject({ points: 630, decided: false, leader: "Mercedes" });
    expect(constructorsFigure(stakes)?.sub).toBe("126 pts clear of Ferrari");
  });

  it("is null without a table, and says so when nobody is second", () => {
    expect(driversFigure(undefined)).toBeNull();
    expect(constructorsFigure({ ...stakes, constructors: null })).toBeNull();
    const alone = { ...stakes.constructors!, contenders: stakes.constructors!.contenders.slice(0, 1) };
    expect(constructorsFigure({ ...stakes, constructors: alone })?.sub).toBe("Leads unopposed");
    expect(driversFigure({ ...stakes, drivers: { ...stakes.drivers!, contenders: [] } })?.rival).toBeNull();
  });
});

describe("mostEngines", () => {
  it("finds the car that has fitted the most engines, against the allocation", () => {
    const most = mostEngines(POWER_UNITS_2026);
    expect(most?.used).toBeGreaterThan(most?.allowance ?? Infinity);
    expect(most?.driver.code).toMatch(/^[A-Z]{3}$/);
  });

  it("is null when no car carries an engine count", () => {
    expect(mostEngines({ ...POWER_UNITS_2026, cars: [] })).toBeNull();
  });
});

describe("titleRecords", () => {
  it("names the record holders, ties joined", () => {
    expect(titleRecords(CHAMPION_STATS)).toEqual([
      { value: "7", caption: "Most drivers' titles · Hamilton and Schumacher" },
      { value: "16", caption: "Most constructors' titles · Ferrari" },
    ]);
  });

  it("skips an empty leaderboard", () => {
    expect(titleRecords({ most_driver_titles: [], most_constructor_titles: [] })).toEqual([]);
    expect(titleRecords({})).toEqual([]);
  });
});
