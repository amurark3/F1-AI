import { describe, expect, it } from "vitest";

import monza from "@/test/fixtures/telemetry-trace-monza-2026.json";

import {
  cornerDistances,
  energyTitle,
  fadedMetres,
  fadeZones,
  fullThrottleRuns,
  straights,
  type CornerDistance,
} from "./energyModel";
import { traceRows, type TraceRow } from "./headToHeadModel";

const CODES = { a: "ANT", b: "VER" };

/** Rows every 50 m from a [throttle, brake, speed] list; both cars share the same inputs unless `b` is given. */
function lap(a: Array<[number, number, number]>, b = a): TraceRow[] {
  return a.map(([throttle, brake, speed], index) => ({
    distance: index * 50,
    delta: 0,
    speed_a: speed,
    speed_b: b[index][2],
    throttle_a: throttle,
    throttle_b: b[index][0],
    brake_a: brake,
    brake_b: b[index][1],
    gear_a: 8,
    gear_b: 8,
  }));
}

const flat = (speeds: number[]): Array<[number, number, number]> => speeds.map((speed) => [100, 0, speed]);
const corner: [number, number, number] = [30, 0, 120];
const CORNERS: CornerDistance[] = [
  { label: "T1", distance: 700 },
  { label: "T2", distance: 1500 },
];

describe("fullThrottleRuns", () => {
  it("ignores a run shorter than 150 m", () => {
    const rows = lap([corner, ...flat([300, 290, 280]), corner, corner]);
    expect(fullThrottleRuns(rows, "a")).toEqual([]);
  });

  it("ends a run at the brake even with the throttle still flat", () => {
    const rows = lap([corner, ...flat([300, 310, 320, 330]), [100, 100, 200], ...flat([300, 290, 280, 270])]);
    const runs = fullThrottleRuns(rows, "a");
    expect(runs.map((run) => [run.start, run.end])).toEqual([
      [50, 200],
      [300, 450],
    ]);
  });

  it("measures the fade from the top speed to the end of the run", () => {
    const [run] = fullThrottleRuns(lap([corner, ...flat([300, 330, 320, 310, 307]), corner]), "a");
    expect(run).toMatchObject({ top: 330, topAt: 100, exit: 307, loss: 23, fadeM: 150 });
  });

  it("joins the run that ends the lap to the run that starts it", () => {
    const rows = lap([...flat([310, 320]), corner, corner, ...flat([300, 306, 308, 305])]);
    const runs = fullThrottleRuns(rows, "a");
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ start: 200, end: 400, top: 320, exit: 320 });
  });

  it("keeps a lap that is one run whole", () => {
    expect(fullThrottleRuns(lap(flat([300, 310, 320, 330])), "a")).toHaveLength(1);
  });
});

describe("straights", () => {
  const fading = flat([320, 320, 320, 300, 295]);

  it("drops a loss under 5 km/h", () => {
    expect(straights(lap([corner, ...flat([320, 320, 320, 318, 316]), corner]), CORNERS)).toEqual([]);
  });

  it("pairs by overlap and shows one driver with no fade", () => {
    const rows = lap([corner, ...fading, corner], [corner, ...flat([310, 311, 312, 313, 314]), corner]);
    const [straight] = straights(rows, CORNERS);
    expect(straight.a).toMatchObject({ loss: 25 });
    expect(straight.b).toMatchObject({ top: 314, loss: 0 });
    expect(fadedMetres([straight], "a")).toBe(100 + 100);
    expect(fadedMetres([straight], "b")).toBe(0);
  });

  it("keeps a straight only the other driver ran", () => {
    const rows = lap([corner, ...flat([300, 300, 300, 300, 300]), corner], [corner, ...fading, corner]);
    const [straight] = straights(rows, CORNERS);
    expect(straight.a).toMatchObject({ loss: 0 });
    expect(straight.b).toMatchObject({ loss: 25 });
    const solo = straights(lap([corner, corner, corner], [...flat([300, 300, 300]).map(() => corner)]), CORNERS);
    expect(solo).toEqual([]);
  });

  it("lists a straight only one car ran at full throttle", () => {
    const rows = lap([corner, corner, corner, corner, corner, corner], [corner, ...fading]);
    const [straight] = straights(rows, CORNERS);
    expect(straight.a).toBeNull();
    expect(straight.b).toMatchObject({ loss: 25 });
  });

  it("names the straight for the corner it leads into", () => {
    const rows = lap([corner, ...fading, corner, corner, corner]);
    expect(straights(rows, CORNERS)[0].name).toBe("into T1");
    expect(straights(rows, [{ label: "T9", distance: 100 }])[0].name).toBe("into T9");
  });

  it("falls back to the distance without corners", () => {
    expect(straights(lap([corner, ...fading, corner]), [])[0].name).toBe("from 50 m");
  });

  it("lists straights by where they start, whichever car ran them", () => {
    const rows = lap(
      [corner, corner, corner, corner, corner, corner, ...fading, corner],
      [corner, ...fading, corner, corner, corner, corner, corner, corner],
    );
    expect(straights(rows, CORNERS).map((straight) => [straight.start, straight.a === null])).toEqual([
      [50, true],
      [300, false],
    ]);
  });

  it("orders straights along the lap", () => {
    const rows = lap([corner, ...fading, corner, ...fading, corner]);
    expect(straights(rows, CORNERS).map((straight) => straight.start)).toEqual([50, 350]);
  });
});

describe("fadeZones and the title", () => {
  it("is neutral when neither car faded", () => {
    expect(energyTitle([], CODES)).toBe("Neither car faded at full throttle");
  });

  it("states each driver's total in metres", () => {
    const found = straights(lap([corner, ...flat([320, 320, 300, 295]), corner]), CORNERS);
    expect(energyTitle(found, CODES)).toBe("ANT faded at full throttle over 150 m, VER over 150 m");
  });

  it("splits a zone that crosses the line", () => {
    const found = straights(lap([...flat([300, 320, 300]), corner, corner, ...flat([320, 310, 300, 290])]), CORNERS);
    expect(fadeZones(found, "a", 400)).toEqual([
      [250, 400],
      [0, 100],
    ]);
  });

  it("keeps a zone whose top is past the line whole", () => {
    const found = straights(lap([...flat([300, 320, 310]), corner, corner, ...flat([280, 285, 290, 295])]), CORNERS);
    expect(fadeZones(found, "a", 400)).toEqual([[50, 100]]);
  });

  it("keeps a zone inside the lap whole", () => {
    const found = straights(lap([corner, ...flat([320, 320, 300, 290]), corner]), CORNERS);
    expect(fadeZones(found, "a", 300)).toEqual([[50, 200]]);
  });
});

describe("cornerDistances", () => {
  const map = { distance: [0, 100, 200], x: [0, 10, 20], y: [0, 0, 0] };

  it("places each corner where the lap passes closest, in lap order", () => {
    const markers = [
      { number: 2, label: "2", x: 19, y: 3, angle: 0 },
      { number: 1, label: "1", x: 9, y: -2, angle: 0 },
    ];
    expect(cornerDistances(map, markers)).toEqual([
      { label: "T1", distance: 100 },
      { label: "T2", distance: 200 },
    ]);
  });

  it("is empty when the map or the corners are missing", () => {
    expect(cornerDistances(undefined, [])).toEqual([]);
    expect(cornerDistances(map, undefined)).toEqual([]);
  });
});

describe("real Monza 2026 laps (Antonelli L53, Verstappen L37)", () => {
  const found = straights(traceRows(monza, 0.738), []);
  const main = found.find((straight) => straight.start > 5000);
  const second = found.find((straight) => straight.name === "from 4000 m");

  it("finds the fades the OpenF1 data shows, the start/finish straight joined across the line", () => {
    expect(fadedMetres(found, "a")).toBeGreaterThan(1100);
    expect(fadedMetres(found, "b")).toBeLessThan(450);
    expect(main?.a).toMatchObject({ loss: 22, fadeM: 400 });
    expect(main?.b).toMatchObject({ loss: 11 });
    expect(main?.name).toBe("from 5192 m");
  });

  it("shows the straight from 4,000 m where only Verstappen lost real speed", () => {
    expect(second?.a?.loss).toBe(6);
    expect(second?.b?.loss).toBe(21);
  });
});
