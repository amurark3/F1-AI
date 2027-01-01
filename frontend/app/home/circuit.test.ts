import { describe, expect, it } from "vitest";

import { camera, point, weightedPosition } from "./circuit";

describe("the homepage circuit", () => {
  it("holds the six stops, travelling smoothly in either direction", () => {
    for (let i = 0; i <= 5; i++) expect(weightedPosition(i)).toBe(i);
    for (let i = 1; i <= 500; i++) {
      const x = i / 100;
      expect(weightedPosition(x)).toBeGreaterThan(weightedPosition(x - 0.01));
      expect(weightedPosition(5 - x)).toBeCloseTo(5 - weightedPosition(x));
      expect(camera(x)[1]).toBeGreaterThan(camera(x - 0.01)[1]);
    }
    expect(weightedPosition(0.1)).toBeLessThan(0.04);
    expect(weightedPosition(0.6) - weightedPosition(0.5)).toBeGreaterThan(0.16);
  });
  it("starts on the grid and ends at the finish line", () => {
    expect(point(0)).toEqual({ x: 0, y: 3500, angle: 0 });
    expect(camera(5)).toEqual([5, 8930, 0.5, 0.535, expect.closeTo(0.82), 90]);
  });
});
