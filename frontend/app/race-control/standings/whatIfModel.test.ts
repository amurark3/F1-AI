import { describe, expect, it } from "vitest";

import { WHAT_IF_2026 } from "@/test/fixtures";

import {
  actualLine,
  defaultDriverId,
  finishOptions,
  oddsChange,
  whatIfPath,
  whatIfScenario,
  type WhatIfResponse,
} from "./whatIfModel";

const ham = WHAT_IF_2026.fixed!.driver;
const withFinish = (finish: string): WhatIfResponse => ({ ...WHAT_IF_2026, fixed: { driver: ham, finish } });

describe("whatIfPath", () => {
  it("carries the scenario in the query", () => {
    expect(whatIfPath({ year: 2026, kind: "drivers", afterRound: 9, driver: "lewis-hamilton", finish: "dnf" })).toBe(
      "/api/standings/2026/title-odds/what-if?kind=drivers&after_round=9&driver=lewis-hamilton&finish=dnf",
    );
  });
});

describe("finishOptions", () => {
  it("runs P1 to the field's last place, then DNF", () => {
    expect(finishOptions(3)).toEqual([
      { value: "1", label: "P1" },
      { value: "2", label: "P2" },
      { value: "3", label: "P3" },
      { value: "dnf", label: "DNF" },
    ]);
  });
});

describe("defaultDriverId", () => {
  const odds = (...ids: string[]) => ({
    round: 9,
    code: "GBR",
    decided: false,
    odds: ids.map((id) => ({ entrant: { id, name: id }, pct: 1, points: 1 })),
  });

  it("is the second-placed contender, else the only one, else nothing", () => {
    expect(defaultDriverId(odds("a", "b", "c"))).toBe("b");
    expect(defaultDriverId(odds("a"))).toBe("a");
    expect(defaultDriverId(odds())).toBeNull();
    expect(defaultDriverId(undefined)).toBeNull();
  });
});

describe("oddsChange", () => {
  it("is the difference to one decimal, never a negative zero", () => {
    expect(oddsChange({ before: 62.1, after: 52.3 })).toBe(-9.8);
    expect(oddsChange({ before: 18, after: 32.4 })).toBe(14.4);
    expect(Object.is(oddsChange({ before: 0.04, after: 0.01 }), 0)).toBe(true);
  });
});

describe("whatIfScenario", () => {
  it("reads a win, a place and a retirement from the response", () => {
    expect(whatIfScenario(WHAT_IF_2026)).toEqual({
      title: "If Hamilton won round 10, the Belgian Grand Prix",
      round: 10,
      sprint: false,
    });
    expect(whatIfScenario(withFinish("P3"))?.title).toBe("If Hamilton finished P3 in round 10, the Belgian Grand Prix");
    expect(whatIfScenario(withFinish("DNF"))?.title).toBe("If Hamilton retired in round 10, the Belgian Grand Prix");
  });

  it("is null without a scenario, or when the response says it is unavailable", () => {
    expect(whatIfScenario({ ...WHAT_IF_2026, available: false, fixed: null, at: null })).toBeNull();
    expect(whatIfScenario({ ...WHAT_IF_2026, available: false })).toBeNull();
    expect(whatIfScenario({ ...WHAT_IF_2026, at: null })).toBeNull();
  });
});

describe("actualLine", () => {
  it("says what the driver did and where the odds stood after it", () => {
    expect(actualLine(WHAT_IF_2026)).toBe(
      "What actually happened: Hamilton finished P4 in round 10, and the odds after it were Antonelli 81.3 %, Hamilton 14.1 %, Russell 3.8 %.",
    );
  });

  it("names a retirement, lists the top three, and copes with none", () => {
    const [low, high] = [
      { entrant: WHAT_IF_2026.field[1], pct: 5 },
      { entrant: WHAT_IF_2026.field[0], pct: 90 },
    ];
    const retired = { ...WHAT_IF_2026.actual!, driver_result: "DNF", odds: [low, high, low] };
    expect(actualLine({ ...WHAT_IF_2026, actual: retired })).toBe(
      "What actually happened: Hamilton retired in round 10, and the odds after it were Antonelli 90.0 %, Russell 5.0 %, Russell 5.0 %.",
    );
    expect(actualLine({ ...WHAT_IF_2026, actual: { ...retired, odds: [] } })).toBe(
      "What actually happened: Hamilton retired in round 10.",
    );
  });

  it("is null before the round has been run", () => {
    expect(actualLine({ ...WHAT_IF_2026, actual: null })).toBeNull();
    expect(actualLine({ ...WHAT_IF_2026, fixed: null })).toBeNull();
  });
});
