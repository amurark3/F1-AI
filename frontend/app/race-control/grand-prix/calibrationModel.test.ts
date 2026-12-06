import { describe, expect, it } from "vitest";

import { calibrationTitle, headline } from "./calibrationModel";

const BINS = [
  { pred: 5, obs: 4, n: 1820 },
  { pred: 25, obs: 28.4, n: 190 },
  { pred: 35, obs: 31, n: 141 },
  { pred: 95, obs: 93, n: 52 },
];

describe("headline", () => {
  it("picks the busiest bin at or above 20%", () => {
    expect(headline(BINS)).toEqual({ pred: 25, obs: 28.4 });
    expect(headline([{ pred: 20, obs: 21, n: 3 }, ...BINS.slice(0, 1)])).toEqual({ pred: 20, obs: 21 });
  });

  it("is null when no bin reaches 20%", () => {
    expect(headline(BINS.slice(0, 1))).toBeNull();
    expect(headline([])).toBeNull();
  });
});

describe("calibrationTitle", () => {
  it("reads the headline as a sentence, in whole percent", () => {
    expect(calibrationTitle(BINS)).toBe("When it says 25%, it happens 28% of the time");
    expect(calibrationTitle([])).toBeNull();
  });
});
