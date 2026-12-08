import { describe, expect, it } from "vitest";

import {
  buildCurve,
  distanceAt,
  ghostFrame,
  ghostInputs,
  interpolate,
  ghostTitle,
  markAt,
  replayEnd,
  sectorEnds,
  sectorSplits,
  timeAt,
} from "./ghostModel";
import { COMPARISON } from "./telemetryTestData";

const DISTANCE = [0, 500, 1000, 1500, 2000];
const SPEED = [100, 200, 200, 100, 100];
const MAP = { distance: [0, 1000, 2000], x: [0, 100, 0], y: [0, 0, 50] };

describe("interpolate", () => {
  it("clamps at both ends and blends between points", () => {
    expect(interpolate([0, 10], [0, 100], -5)).toBe(0);
    expect(interpolate([0, 10], [0, 100], 25)).toBe(100);
    expect(interpolate([0, 10], [0, 100], 2.5)).toBe(25);
  });

  it("returns 0 for no points", () => {
    expect(interpolate([], [], 3)).toBe(0);
  });
});

describe("buildCurve", () => {
  it("scales the integrated time to the official lap time", () => {
    const curve = buildCurve(DISTANCE, SPEED, 60);
    expect(curve.time[0]).toBe(0);
    expect(curve.time.at(-1)).toBeCloseTo(60, 9);
    expect(curve.time.every((t, i) => i === 0 || t >= curve.time[i - 1])).toBe(true);
  });

  it("spends longer where the car is slower", () => {
    const curve = buildCurve(DISTANCE, SPEED, 60);
    expect(curve.time[1] - curve.time[0]).toBeGreaterThan(0);
    expect(curve.time[4] - curve.time[3]).toBeGreaterThan(curve.time[2] - curve.time[1]);
  });

  it("survives a standing start and an empty trace", () => {
    expect(buildCurve([0, 10], [0, 0], 5).time.at(-1)).toBeCloseTo(5, 9);
    expect(buildCurve([], [], 5).time).toEqual([]);
    expect(buildCurve([0], [100], 5).time).toEqual([0]);
  });
});

describe("time and distance", () => {
  const curve = buildCurve(DISTANCE, SPEED, 60);

  it("inverts at both ends and in the middle", () => {
    expect(distanceAt(curve, 0)).toBe(0);
    expect(distanceAt(curve, 60)).toBe(2000);
    expect(distanceAt(curve, 999)).toBe(2000);
    expect(distanceAt(curve, -1)).toBe(0);
    expect(timeAt(curve, distanceAt(curve, 23.4))).toBeCloseTo(23.4, 9);
  });
});

describe("ghostFrame", () => {
  const a = buildCurve(DISTANCE, SPEED, 60);

  it("keeps a gap of 0 for two equal laps", () => {
    for (const t of [0, 17, 60]) {
      const frame = ghostFrame(a, a, MAP, t);
      expect(frame.gapSeconds).toBe(0);
      expect(frame.gapMetres).toBe(0);
      expect(frame.leader).toBe("even");
    }
  });

  it("puts the quicker car ahead, with the gap at its distance", () => {
    const b = buildCurve(DISTANCE, SPEED, 61);
    const frame = ghostFrame(a, b, MAP, 30);
    expect(frame.leader).toBe("a");
    expect(frame.gapSeconds).toBeCloseTo(0.5, 6);
    expect(frame.gapMetres).toBeGreaterThan(0);
    expect(ghostFrame(b, a, MAP, 30).leader).toBe("b");
    expect(ghostFrame(b, a, MAP, 30).gapSeconds).toBeCloseTo(0.5, 6);
  });

  it("closes to the official gap at the line", () => {
    const b = buildCurve(DISTANCE, SPEED, 61);
    const end = ghostFrame(a, b, MAP, replayEnd(a, b));
    expect(end.distanceA).toBe(2000);
    expect(end.distanceB).toBe(2000);
    expect(end.leader).toBe("even");
  });

  it("reads each car's speed and map position by its own lap fraction", () => {
    const shorter = buildCurve([0, 500, 1000], [100, 200, 100], 30);
    const frame = ghostFrame(a, shorter, MAP, 30);
    expect(frame.distanceB).toBe(1000);
    expect(frame.posB).toEqual({ x: 0, y: 50 });
    expect(frame.speedB).toBe(100);
    expect(frame.leader).toBe("b");
    expect(frame.gapSeconds).toBeGreaterThan(0);
    const start = ghostFrame(a, shorter, MAP, 0);
    expect(start.posA).toEqual({ x: 0, y: 0 });
    expect(start.speedA).toBe(100);
  });
});

describe("replayEnd and title", () => {
  it("runs to the slower lap", () => {
    expect(replayEnd(buildCurve(DISTANCE, SPEED, 60), buildCurve(DISTANCE, SPEED, 61))).toBeCloseTo(61, 9);
  });

  it("names the leader, or says level", () => {
    const codes = { a: "ANT", b: "VER" };
    expect(ghostTitle("a", codes)).toBe("ANT ahead");
    expect(ghostTitle("b", codes)).toBe("VER ahead");
    expect(ghostTitle("even", codes)).toBe("Level");
  });
});

describe("ghostInputs", () => {
  it("builds both curves and the map from a comparison", () => {
    const inputs = ghostInputs({ ...COMPARISON, map: { distance: [0, 2000], x: [0, 1], y: [0, 1] } });
    expect(inputs?.a.time.at(-1)).toBeCloseTo(COMPARISON.a!.lap.time!, 9);
    expect(inputs?.map.x).toEqual([0, 1]);
    expect(inputs?.splits).toEqual({ a: COMPARISON.a!.lap.sectors, b: COMPARISON.b!.lap.sectors });
  });

  it("is null when a lap time, the speed trace or the map is missing", () => {
    const map = { distance: [0, 2000], x: [0, 1], y: [0, 1] };
    expect(ghostInputs({ ...COMPARISON, map: undefined })).toBeNull();
    expect(ghostInputs({ ...COMPARISON, map, a: undefined })).toBeNull();
    expect(ghostInputs({ ...COMPARISON, map, trace: { ...COMPARISON.trace, distance: [0] } })).toBeNull();
    expect(ghostInputs({ ...COMPARISON, map, trace: undefined })).toBeNull();
    const a = COMPARISON.a!;
    expect(ghostInputs({ ...COMPARISON, map, a: { ...a, lap: { ...a.lap, time: null } } })).toBeNull();
  });
});

describe("sectorEnds", () => {
  const a = buildCurve(DISTANCE, SPEED, 60);

  it("puts each sector end where the car's clock reaches its official split", () => {
    const ends = sectorEnds(a, a, [20, 20, 20], [20, 20, 20]);
    expect(ends).toHaveLength(2);
    expect(ends[0]).toBeCloseTo(distanceAt(a, 20), 9);
    expect(ends[1]).toBeCloseTo(distanceAt(a, 40), 9);
  });

  it("averages the two cars' estimates", () => {
    const ends = sectorEnds(a, a, [20, 20, 20], [22, 20, 18]);
    expect(ends[0]).toBeCloseTo((distanceAt(a, 20) + distanceAt(a, 22)) / 2, 9);
    expect(ends[1]).toBeCloseTo((distanceAt(a, 40) + distanceAt(a, 42)) / 2, 9);
  });

  it("marks no sectors when a split is missing or there are not three", () => {
    expect(sectorEnds(a, a, [20, null, 20], [20, 20, 20])).toEqual([]);
    expect(sectorEnds(a, a, [20, 20], [20, 20])).toEqual([]);
  });
});

describe("sectorSplits", () => {
  const A = [27.225, 28.686, 27.593];
  const B = [27.503, 28.5, 28.239];

  it("shows a car's sector only once its clock has passed it", () => {
    const rows = sectorSplits(A, B, 27.4);
    expect(rows[0]).toEqual({ sector: 1, a: 27.225, b: null, gap: null, net: null });
    expect(rows[1]).toEqual({ sector: 2, a: null, b: null, gap: null, net: null });
  });

  it("gives the gap in each sector and the net gap after it, both to the millisecond", () => {
    const rows = sectorSplits(A, B, 90);
    expect(rows.map((row) => row.gap)).toEqual([
      { leader: "a", seconds: 0.278 },
      { leader: "b", seconds: 0.186 },
      { leader: "a", seconds: 0.646 },
    ]);
    expect(rows.map((row) => row.net)).toEqual([
      { leader: "a", seconds: 0.278 },
      { leader: "a", seconds: 0.092 },
      { leader: "a", seconds: 0.738 },
    ]);
  });

  it("says level for a dead heat, in the sector and net", () => {
    const rows = sectorSplits([30, 31, 30], [30, 30, 31], 95);
    expect(rows[0].gap).toEqual({ leader: "even", seconds: 0 });
    expect(rows[1].net).toEqual({ leader: "b", seconds: 1 });
    expect(rows[2].net).toEqual({ leader: "even", seconds: 0 });
  });

  it("shows the last sector at the line despite the splits rounding past the lap time", () => {
    expect(sectorSplits(A, B, 83.5)[2].a).toBe(27.593);
  });

  it("is empty without three splits per car", () => {
    expect(sectorSplits([1, null, 1], B, 90)).toEqual([]);
  });
});

describe("markAt", () => {
  const square = { distance: [0, 100, 200], x: [0, 100, 100], y: [0, 0, 100] };

  it("places a point with the unit normal across the track", () => {
    const mark = markAt(square, 200, 50);
    expect(mark.x).toBeCloseTo(50, 9);
    expect(mark.y).toBeCloseTo(0, 9);
    expect(Math.hypot(mark.nx, mark.ny)).toBeCloseTo(1, 9);
    expect(mark.nx).toBeCloseTo(0, 9);
  });

  it("looks back at the end of the lap, scaling trace distance to the map", () => {
    const mark = markAt(square, 400, 400);
    expect(mark.x).toBeCloseTo(100, 9);
    expect(mark.y).toBeCloseTo(100, 9);
    expect(Math.abs(mark.nx)).toBeCloseTo(1, 9);
  });

  it("stays finite on a map that does not move", () => {
    const mark = markAt({ distance: [0, 100], x: [5, 5], y: [5, 5] }, 100, 50);
    expect([mark.x, mark.y, mark.nx, mark.ny].every(Number.isFinite)).toBe(true);
  });
});
