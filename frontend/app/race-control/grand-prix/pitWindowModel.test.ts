import { describe, expect, it } from "vitest";

import { missingInputs, pitCurve, pitTitle, verdict, type PitInput } from "./pitWindowModel";

const RATES = { HARD: { rate: 0.04, spread: 0.01 }, MEDIUM: { rate: 0.08, spread: 0.02 } };

const BASE: PitInput = {
  lapNow: 10,
  raceLaps: 58,
  gapToRival: 0,
  carAge: 5,
  carCompound: "MEDIUM",
  rivalAge: 5,
  rivalCompound: "MEDIUM",
  newCompound: "HARD",
  rivalStopLap: 13,
  pitLoss: 21,
  rates: RATES,
  mode: "undercut",
};

describe("pitCurve", () => {
  it("equal tyres and zero gap give zero", () => {
    const points = pitCurve({ ...BASE, rivalStopLap: 11 });
    expect(points).toHaveLength(1);
    expect(points[0].gap).toBeCloseTo(0, 10);
  });

  it("an older rival tyre favours the undercut", () => {
    // Car stops lap 11, rival lap 13, both onto HARD; evaluated at lap 14. Laps 11-14, from lap 10.
    // Car: lap 11 age 6 MEDIUM + 21 = 0.48 + 21; then HARD ages 1, 2, 3 = 0.04 * 6 = 0.24.
    // Rival (age 8 -> laps 11, 12, 13 at ages 9, 10, 11): MEDIUM 0.08 * 30 = 2.4, + 21 on lap 13; then HARD age 1 = 0.04.
    const input = { ...BASE, rivalAge: 8, mode: "undercut" as const };
    const car = 0.08 * 6 + 21 + 0.04 * (1 + 2 + 3);
    const rival = 0.08 * (9 + 10 + 11) + 21 + 0.04 * 1;
    const first = pitCurve(input)[0];
    expect(first.lap).toBe(11);
    expect(first.gap).toBeCloseTo(rival - car, 10);
    expect(first.gap).toBeGreaterThan(0);
  });

  it("the band widens with laps on old tyres", () => {
    const [near, far] = pitCurve({ ...BASE, rivalStopLap: 20 }).filter((p) => p.lap === 11 || p.lap === 20);
    expect(far.high - far.low).toBeGreaterThan(near.high - near.low);
    expect(near.low).toBeLessThan(near.gap);
    expect(near.high).toBeGreaterThan(near.gap);
  });

  it("overcut candidates start after the rival stops", () => {
    const laps = pitCurve({ ...BASE, mode: "overcut" }).map((p) => p.lap);
    expect(laps[0]).toBe(14);
    expect(laps).toHaveLength(12);
  });

  it("clips candidates to the lap before the last", () => {
    const laps = pitCurve({ ...BASE, raceLaps: 20, rivalStopLap: 15, mode: "overcut" }).map((p) => p.lap);
    expect(laps.at(-1)).toBe(19);
    expect(pitCurve({ ...BASE, raceLaps: 5, rivalStopLap: 15, mode: "overcut" })).toEqual([]);
  });
});

describe("verdict", () => {
  it("finds the best lap and the working range", () => {
    const points = [-0.5, 0.2, 0.7, 0.1, -0.3].map((gap, index) => ({
      lap: 14 + index,
      gap,
      low: gap - 0.6,
      high: gap + 0.6,
    }));
    const found = verdict(points);
    expect(found).toMatchObject({ bestLap: 16, bestGap: 0.7, worksFrom: 15, worksTo: 17 });
    expect(found?.spread).toBeCloseTo(0.6, 10);
  });

  it("has no working range when every gap is behind", () => {
    const found = verdict([{ lap: 3, gap: -1, low: -2, high: 0 }]);
    expect(found).toMatchObject({ bestLap: 3, worksFrom: null, worksTo: null });
  });

  it("has nothing to say without laps", () => {
    expect(verdict([])).toBeNull();
  });
});

describe("pitTitle", () => {
  it("names the best lap and the gap", () => {
    const found = { bestLap: 18, bestGap: 0.7, worksFrom: 16, worksTo: 19, spread: 0.6 };
    expect(pitTitle(found, "PIA", "RUS")).toBe("Stopping on lap 18 puts PIA 0.7 s ahead of RUS");
  });

  it("says no stop works when every gap is negative, and nothing without a verdict", () => {
    const found = { bestLap: 3, bestGap: -1, worksFrom: null, worksTo: null, spread: 1 };
    expect(pitTitle(found, "PIA", "RUS")).toBe("No stop lap gets PIA ahead of RUS");
    expect(pitTitle(null, "PIA", "RUS")).toBeNull();
  });
});

describe("missingInputs", () => {
  const read = { compound: "HARD", rate: 0.04, spread: 0.01, laps: 30, source: "practice" as const };
  const loss = { seconds: 21, spread: 0.8, stops: 30, source: { year: 2025, round: 24 } };

  it("names each input the data could not give", () => {
    const data = { race_laps: null, pit_loss: null, compounds: [read], unread: null };
    expect(missingInputs(data, ["HARD", "MEDIUM", "MEDIUM"])).toEqual([
      { key: "raceLaps", label: "Race laps" },
      { key: "pitLoss", label: "Pit lane loss (s)" },
      { key: "rate:MEDIUM", label: "MEDIUM wear rate (s/lap)" },
    ]);
  });

  it("is empty when everything is read", () => {
    expect(missingInputs({ race_laps: 58, pit_loss: loss, compounds: [read], unread: null }, ["HARD"])).toEqual([]);
  });
});
