import { describe, expect, it } from "vitest";

import { initialScenario, toPitInput } from "./pitWindowScenario";

import type { PitData } from "./pitWindowModel";

const DATA: PitData = {
  race_laps: 58,
  pit_loss: { seconds: 21, spread: 0.8, stops: 31, source: { year: 2025, round: 24 } },
  compounds: ["HARD", "MEDIUM", "SOFT"].map((compound) => ({
    compound,
    rate: 0.05,
    spread: 0.01,
    laps: 40,
    source: "last_year" as const,
  })),
  unread: null,
};

describe("toPitInput", () => {
  it("reads everything from the data when it has it", () => {
    expect(toPitInput(initialScenario(), DATA)).toMatchObject({
      raceLaps: 58,
      pitLoss: 21,
      lapNow: 20,
      mode: "undercut",
    });
  });

  it("takes a typed value for what the data could not give, with no spread", () => {
    const scenario = { ...initialScenario(), manual: { raceLaps: "57", pitLoss: "22.5", "rate:HARD": "0.03" } };
    const data = { ...DATA, race_laps: null, pit_loss: null, compounds: DATA.compounds.slice(1) };
    const input = toPitInput(scenario, data);
    expect(input).toMatchObject({ raceLaps: 57, pitLoss: 22.5 });
    expect(input?.rates.HARD).toEqual({ rate: 0.03, spread: 0 });
  });

  it("draws nothing while an input is blank, not a number, or missing", () => {
    const blank = { ...initialScenario(), gapToRival: " " };
    expect(toPitInput(blank, DATA)).toBeNull();
    expect(toPitInput({ ...initialScenario(), lapNow: "abc" }, DATA)).toBeNull();
    expect(toPitInput(initialScenario(), { ...DATA, pit_loss: null })).toBeNull();
    expect(toPitInput(initialScenario(), { ...DATA, race_laps: null })).toBeNull();
    expect(toPitInput(initialScenario(), { ...DATA, compounds: [] })).toBeNull();
  });

  it("needs the rival's stop to come after the current lap", () => {
    expect(toPitInput({ ...initialScenario(), rivalStopLap: "20" }, DATA)).toBeNull();
  });
});
