import { describe, expect, it } from "vitest";

import type {
  Award,
  GridDriver,
  GridResult,
  GridRound,
  ReviewDriver,
  SeasonResultsGrid,
} from "@/app/lib/server/champions";

import {
  awardFigure,
  awardsAside,
  cellModel,
  gridTitle,
  matesFootnote,
  matesStats,
  nextLine,
  splitFlex,
  tileLinkName,
  visibleWinners,
} from "./seasonReviewModel";

const ant: ReviewDriver = {
  driver_id: "kimi-antonelli",
  name: "Kimi Antonelli",
  last_name: "Antonelli",
  code: "ANT",
  team_id: "mercedes",
  team_name: "Mercedes",
};
const rus: ReviewDriver = {
  driver_id: "george-russell",
  name: "George Russell",
  last_name: "Russell",
  code: "RUS",
  team_id: "mercedes",
  team_name: "Mercedes",
};
const nameless: ReviewDriver = {
  driver_id: "x",
  name: "Old Timer",
  last_name: null,
  code: null,
  team_id: null,
  team_name: "",
};

function award(patch: Partial<Award>): Award {
  return { id: "wins", label: "Most wins", value: 10, unit: "wins", winners: [ant], next: null, note: null, ...patch };
}

describe("awardFigure", () => {
  it("shows wins in gold", () => {
    expect(awardFigure(award({}))).toEqual({ text: "10", tone: "gold" });
  });
  it("signs places gained and tones them as a gain", () => {
    expect(awardFigure(award({ id: "places_gained", value: 37 }))).toEqual({ text: "+37", tone: "gain" });
  });
  it("formats an average to one decimal place", () => {
    expect(awardFigure(award({ id: "average_finish", value: 2.04 }))).toEqual({ text: "2.0", tone: "ink" });
  });
  it("prints any other count plainly", () => {
    expect(awardFigure(award({ id: "poles", value: 6 }))).toEqual({ text: "6", tone: "ink" });
  });
});

describe("tileLinkName", () => {
  it("names the award, every winner and the figure, then where the tile leads", () => {
    expect(tileLinkName(award({}), 2026)).toBe("Most wins: Kimi Antonelli, 10 wins. Open the 2026 season review");
    expect(tileLinkName(award({ id: "poles", value: 6, unit: "poles", winners: [ant, rus] }), 2026)).toBe(
      "Most wins: Kimi Antonelli, George Russell, 6 poles. Open the 2026 season review",
    );
  });
});

describe("visibleWinners", () => {
  it("shows up to three and counts the rest", () => {
    const four = [ant, rus, nameless, { ...ant, driver_id: "d" }];
    expect(visibleWinners(four)).toEqual({ shown: four.slice(0, 3), more: 1 });
    expect(visibleWinners([ant])).toEqual({ shown: [ant], more: 0 });
  });
});

describe("nextLine", () => {
  it("names the next best by code and figure", () => {
    expect(nextLine(award({ next: { driver: rus, value: 4 } }))).toBe("Next: RUS 4");
  });
  it("falls back to the surname, then the name, and formats the figure like the award", () => {
    const avg = (driver: ReviewDriver) => award({ id: "average_finish", next: { driver, value: 3.25 } });
    expect(nextLine(avg({ ...rus, code: null }))).toBe("Next: Russell 3.3");
    expect(nextLine(avg(nameless))).toBe("Next: Old Timer 3.3");
  });
  it("is empty when nobody follows", () => {
    expect(nextLine(award({}))).toBeNull();
  });
});

describe("awardsAside", () => {
  it("says so while the season is provisional", () => {
    expect(awardsAside({ provisional: true, rounds_run: 22, rounds_total: 23 })).toBe(
      "After 22 of 23 Grands Prix. Provisional until the last round is classified. Ties are shared.",
    );
  });
  it("counts every Grand Prix of a finished season", () => {
    expect(awardsAside({ provisional: false, rounds_run: 23, rounds_total: 23 })).toBe(
      "Computed from all 23 Grands Prix. Ties are shared.",
    );
  });
});

function result(round: number, position: number | null, points: number, text = String(position)): GridResult {
  return { round, position, text, points, team_id: "mercedes" };
}
const rounds: GridRound[] = [
  { round: 1, code: "AUS", name: "Australian Grand Prix", run: true },
  { round: 2, code: "CHN", name: "Chinese Grand Prix", run: false },
];

describe("cellModel", () => {
  it.each([
    [result(1, 1, 25), "p1", "1", "Round 1, Australian Grand Prix: P1"],
    [result(1, 2, 18), "p2", "2", "Round 1, Australian Grand Prix: P2"],
    [result(1, 3, 15), "p3", "3", "Round 1, Australian Grand Prix: P3"],
    [result(1, 7, 6), "points", "7", "Round 1, Australian Grand Prix: P7"],
    [result(1, 14, 0), "nopoints", "14", "Round 1, Australian Grand Prix: P14"],
    [result(1, null, 0, "DNF"), "unclassified", "DNF", "Round 1, Australian Grand Prix: did not finish"],
    [result(1, null, 0, "DNS"), "unclassified", "DNS", "Round 1, Australian Grand Prix: did not start"],
    [result(1, null, 0, "DSQ"), "unclassified", "DSQ", "Round 1, Australian Grand Prix: disqualified"],
    [result(1, null, 0, "NC"), "unclassified", "NC", "Round 1, Australian Grand Prix: not classified"],
    [result(1, null, 0, "EX"), "unclassified", "EX", "Round 1, Australian Grand Prix: EX"],
  ])("reads %j as %s", (res, kind, text, label) => {
    expect(cellModel(rounds[0], res)).toEqual({ kind, text, label });
  });
  it("marks a round the driver sat out with a dot", () => {
    expect(cellModel(rounds[0], undefined)).toEqual({
      kind: "absent",
      text: "·",
      label: "Round 1, Australian Grand Prix: did not take part",
    });
  });
  it("leaves a round still to run empty", () => {
    expect(cellModel(rounds[1], undefined)).toEqual({
      kind: "unrun",
      text: "",
      label: "Round 2, Chinese Grand Prix: still to run",
    });
  });
});

function grid(drivers: GridDriver[], provisional: boolean): SeasonResultsGrid {
  return { year: 2026, rounds_run: 22, rounds_total: 23, provisional, rounds, drivers };
}

describe("gridTitle", () => {
  const leader: GridDriver = {
    driver: ant,
    position: 1,
    points: 400,
    results: [result(1, 1, 25), result(2, 1, 25), result(3, 3, 15)],
  };
  it("counts the leader's wins and says so far while provisional", () => {
    expect(gridTitle(grid([leader], true))).toBe("Antonelli won 2 of 22 so far");
  });
  it("drops so far once the season is final and falls back to the name", () => {
    expect(gridTitle(grid([{ ...leader, driver: nameless }], false))).toBe("Old Timer won 2 of 22");
  });
  it("is null with no driver or no round run", () => {
    expect(gridTitle(grid([], true))).toBeNull();
    expect(gridTitle({ ...grid([leader], true), rounds_run: 0 })).toBeNull();
  });
});

describe("splitFlex", () => {
  it("weights each side by its count and names the leader", () => {
    expect(splitFlex([12, 10])).toEqual({ a: 12, b: 10, lead: "a" });
    expect(splitFlex([3, 9])).toEqual({ a: 3, b: 9, lead: "b" });
  });
  it("keeps a zero side visible and calls a level split a tie", () => {
    expect(splitFlex([5, 0])).toEqual({ a: 5, b: 0.001, lead: "a" });
    expect(splitFlex([0, 0])).toEqual({ a: 0.001, b: 0.001, lead: "tie" });
  });
});

describe("matesFootnote", () => {
  it("names the teams that used more than two drivers", () => {
    expect(
      matesFootnote([
        { team_name: "Red Bull", others: [ant] },
        { team_name: "Haas", others: [] },
        { team_name: "Alpine", others: [rus] },
      ]),
    ).toBe(
      "Red Bull, Alpine used more than two drivers: each card compares the pair that raced together most. Stand-ins appear in the grid above.",
    );
  });
  it("is null when every team ran two", () => {
    expect(matesFootnote([{ team_name: "Haas", others: [] }])).toBeNull();
  });
});

describe("matesStats", () => {
  const team = {
    championship: [1, null] as [number | null, number | null],
    points: [61, 40] as [number, number],
    wins: [2, 2] as [number, number],
    podiums: [0, 3] as [number, number],
    poles: [1, 0] as [number, number],
  };

  it("lists WDC, points, wins, podiums and poles, and marks the better side", () => {
    expect(matesStats(team)).toEqual([
      { label: "WDC", values: ["P1", "—"], better: "a" },
      { label: "Pts", values: ["61", "40"], better: "a" },
      { label: "Wins", values: ["2", "2"], better: "tie" },
      { label: "Podiums", values: ["0", "3"], better: "b" },
      { label: "Poles", values: ["1", "0"], better: "a" },
    ]);
  });

  it("ranks the lower championship place ahead", () => {
    expect(matesStats({ ...team, championship: [7, 3] })[0]).toEqual({
      label: "WDC",
      values: ["P7", "P3"],
      better: "b",
    });
    expect(matesStats({ ...team, championship: [null, 4] })[0].better).toBe("b");
    expect(matesStats({ ...team, championship: [null, null] })[0].better).toBe("tie");
  });
});
