import { describe, expect, it } from "vitest";

import {
  buildCurve,
  distanceAt,
  ghostFrame,
  ghostInputs,
  interpolate,
  ghostTitle,
  replayEnd,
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
