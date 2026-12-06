import { describe, expect, it } from "vitest";

import type { NameDirectory } from "@/app/ui/names/names";
import { DEBRIEF_PACE_R19, DEBRIEF_R19 } from "@/test/fixtures/debrief";

import { finishText, paceGlance, paceRows, paceTitle, satSunItems, satSunTitle } from "./paceModel";

import type { PaceDriver, RacePace } from "./debriefTypes";

const SUMMARY = DEBRIEF_R19.summary;
const DIRECTORY: NameDirectory = {
  year: 2026,
  drivers: [
    { id: "hamilton", name: "Lewis Hamilton", code: "HAM", last_name: "Hamilton" },
    { id: "verstappen", name: "Max Verstappen", code: "VER", last_name: "Verstappen" },
  ],
  teams: [],
};
const rowsOf = (pace: RacePace) => paceRows(pace, SUMMARY);
const driver = (patch: Partial<PaceDriver>): PaceDriver => ({ ...DEBRIEF_PACE_R19.drivers[0], ...patch });

describe("finishText", () => {
  it("reads a place, or the special state when there is none", () => {
    expect(finishText({ position: 2, status: "finished" })).toBe("finished P2");
    expect(finishText({ position: null, status: "dnf" })).toBe("DNF");
    expect(finishText(null)).toBeNull();
  });
});

describe("paceRows", () => {
  it("joins the classification's team, and keeps a car it does not list", () => {
    const rows = rowsOf({ ...DEBRIEF_PACE_R19, drivers: [driver({}), driver({ driver_code: "XXX" })] });

    expect(rows[0].car?.driver_name).toBe("Lewis Hamilton");
    expect(rows[1].car).toBeNull();
  });
});

describe("paceTitle", () => {
  it("title names the fastest car and its finish", () => {
    expect(paceTitle(rowsOf(DEBRIEF_PACE_R19), DIRECTORY)).toBe(
      "Hamilton had the fastest race car, by 0.09 s a lap — and finished P2",
    );
  });

  it("won with the fastest car reads differently", () => {
    const won = driver({ finish: { position: 1, status: "finished" } });

    expect(paceTitle(rowsOf({ ...DEBRIEF_PACE_R19, drivers: [won, driver({ corrected_s: 0.3 })] }), DIRECTORY)).toBe(
      "Hamilton won with the fastest race car, by 0.30 s a lap",
    );
  });

  it("says a retirement, and leaves out the margin with one ranked car", () => {
    const out = driver({ finish: { position: null, status: "dsq" } });

    expect(paceTitle(rowsOf({ ...DEBRIEF_PACE_R19, drivers: [out] }), DIRECTORY)).toBe(
      "Hamilton had the fastest race car — and was disqualified",
    );
  });

  it("says nothing of the finish when the classification has none, and nothing with no ranked car", () => {
    expect(paceTitle(rowsOf({ ...DEBRIEF_PACE_R19, drivers: [driver({ finish: null })] }), DIRECTORY)).toBe(
      "Hamilton had the fastest race car",
    );
    expect(paceTitle([])).toBeNull();
  });
});

describe("the Saturday-vs-Sunday items", () => {
  it("keeps cars with a qualifying lap, and labels place and gap", () => {
    const items = satSunItems(DEBRIEF_PACE_R19, rowsOf(DEBRIEF_PACE_R19));

    expect(items.map((item) => item.id)).toEqual(["HAM", "VER", "ANT"]);
    expect(items[0]).toMatchObject({
      start: 3,
      end: 1,
      startText: "P3 +0.12%",
      endText: "P1 fastest",
      highlight: true,
    });
    expect(items[1]).toMatchObject({ start: 1, end: 2, startText: "P1 fastest", endText: "P2 +0.10%" });
  });

  it("falls back to a zero gap when the payload lacks one", () => {
    const items = satSunItems({ ...DEBRIEF_PACE_R19, race_gap_pct: {} }, rowsOf(DEBRIEF_PACE_R19));

    expect(items[1].endText).toBe("P2 fastest");
  });

  it("slope title picks the biggest gain", () => {
    expect(satSunTitle(rowsOf(DEBRIEF_PACE_R19), DIRECTORY)).toBe("Hamilton: P3 on Saturday pace, P1 on Sunday");
  });

  it("slope title compares several gains and names the larger", () => {
    const ranks = [2, 5, 3];
    const drivers = DEBRIEF_PACE_R19.drivers.slice(0, 3).map((entry, index) => ({
      ...entry,
      quali: entry.quali && { ...entry.quali, rank: ranks[index] },
    }));

    expect(satSunTitle(rowsOf({ ...DEBRIEF_PACE_R19, drivers }), DIRECTORY)).toContain(
      "P5 on Saturday pace, P2 on Sunday",
    );
  });

  it("no change reads as held", () => {
    const held = DEBRIEF_PACE_R19.drivers.slice(0, 3).map((entry, index) => ({
      ...entry,
      quali: entry.quali && { ...entry.quali, rank: index + 1 },
    }));

    expect(satSunTitle(rowsOf({ ...DEBRIEF_PACE_R19, drivers: held }))).toBe("Saturday's order held on Sunday");
  });
});

describe("paceGlance", () => {
  it("names the fastest car with its margin, Saturday rank and finish", () => {
    expect(paceGlance(rowsOf(DEBRIEF_PACE_R19), DIRECTORY)).toEqual({
      title: "Fastest race car: Hamilton",
      detail: "0.09 s a lap clear of Verstappen · P3 in qualifying, P1 on race pace · finished P2",
    });
  });

  it("leaves out what is not known: a lone car, no qualifying lap, no classification", () => {
    const lone = rowsOf({ ...DEBRIEF_PACE_R19, drivers: [driver({ quali: null, finish: null })] });
    expect(paceGlance(lone, DIRECTORY)?.detail).toBe("");
    const dnf = rowsOf({ ...DEBRIEF_PACE_R19, drivers: [driver({ finish: { position: null, status: "dnf" } })] });
    expect(paceGlance(dnf, DIRECTORY)?.detail).toBe("P3 in qualifying, P1 on race pace · DNF");
  });

  it("is null with no ranked car", () => {
    expect(paceGlance([], DIRECTORY)).toBeNull();
  });
});
