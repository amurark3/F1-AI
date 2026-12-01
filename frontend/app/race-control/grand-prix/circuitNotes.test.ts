import { describe, expect, it } from "vitest";

import type { CircuitMapData } from "@/app/ui/outlinePath";

import {
  anchorDistance,
  anchorPhrase,
  buildOverlay,
  circuitTitle,
  cornerDistance,
  layoutLock,
  overlayAriaLabel,
  overlayTitle,
  sourceLine,
  trackProfile,
  type Anchor,
  type CircuitLayout,
} from "./circuitNotes";

/**
 * A 100 x 100 square, eight points a half-side apart, drawn clockwise from the
 * top-left. Its corners 1-4 sit at the top-right, bottom-right, bottom-left and
 * top-left. With lap_km 0.8 the lap is 800 m and every outline unit is 2 m, so
 * the answers below are checked by hand: corner 1 at 200 m, 2 at 400, 3 at 600,
 * 4 at 0.
 */
const SQUARE: CircuitMapData = {
  source: "test",
  season: 2026,
  width: 100,
  height: 100,
  points: [
    [0, 0],
    [50, 0],
    [100, 0],
    [100, 50],
    [100, 100],
    [50, 100],
    [0, 100],
    [0, 50],
  ],
  corners: [
    { label: "1", x: 99, y: 1, angle: 0 },
    { label: "2", x: 99, y: 99, angle: 0 },
    { label: "3", x: 1, y: 99, angle: 0 },
    { label: "4", x: 1, y: 1, angle: 0 },
  ],
};
const LAP_KM = 0.8;

const anchor = (corner: number | null, offset_m: number): Anchor => ({ text: "anchor", corner, offset_m });

const SOURCE = {
  number: 7,
  title: "Doc 7 - Competition Notes - Circuit Map",
  url: "https://fia/7.pdf",
  published_at: "",
};

function layout(overrides: Partial<CircuitLayout> = {}): CircuitLayout {
  return {
    lap_km: LAP_KM,
    sectors_km: [0.3, 0.3, 0.2],
    sector_lines: [anchor(1, 0), anchor(2, 100)],
    speed_trap: null,
    straight_mode: [],
    overtake: { detection: null, activation: null },
    source: SOURCE,
    ...overrides,
  };
}

const zoneAt = (zone: string, normal: Anchor) => ({ zone, normal_grip: normal, low_grip: null });

const profile = trackProfile(SQUARE, LAP_KM);

describe("trackProfile", () => {
  it("scales the outline's length so one lap is lap_km", () => {
    expect(profile.lapM).toBe(800);
    expect(profile.cum).toEqual([0, 100, 200, 300, 400, 500, 600, 700, 800]);
  });
});

describe("cornerDistance", () => {
  it("is the distance at the outline point nearest the corner", () => {
    expect(cornerDistance(SQUARE, profile, 1)).toBe(200);
    expect(cornerDistance(SQUARE, profile, 3)).toBe(600);
    expect(cornerDistance(SQUARE, profile, 4)).toBe(0);
  });

  it("is null for a corner the map does not number", () => {
    expect(cornerDistance(SQUARE, profile, 9)).toBeNull();
  });
});

describe("anchorDistance", () => {
  it("adds the offset to the corner's distance", () => {
    expect(anchorDistance(SQUARE, profile, anchor(1, 100))).toBe(300);
  });

  it("wraps before the start line and past the lap", () => {
    expect(anchorDistance(SQUARE, profile, anchor(4, -100))).toBe(700);
    expect(anchorDistance(SQUARE, profile, anchor(3, 300))).toBe(100);
  });

  it("is null with no corner, or a corner the map lacks", () => {
    expect(anchorDistance(SQUARE, profile, anchor(null, 0))).toBeNull();
    expect(anchorDistance(SQUARE, profile, anchor(9, 0))).toBeNull();
  });
});

describe("buildOverlay sectors", () => {
  const { sectors } = buildOverlay(SQUARE, layout());

  it("starts S1 at the control line, S1 line minus S1 length, and runs to the S1 line", () => {
    expect(sectors?.paths[0]).toBe("M0 50L0 0L50 0L100 0");
  });

  it("runs S2 from the S1 line to the S2 line and S3 back to the control line", () => {
    expect(sectors?.paths[1]).toBe("M100 0L100 50L100 100L50 100");
    expect(sectors?.paths[2]).toBe("M50 100L0 100L0 50");
  });

  it("marks the three lines with a tick and a label", () => {
    expect(sectors?.lines.map((line) => line.label)).toEqual(["S1 | S2", "S2 | S3", "Control line"]);
    expect(sectors?.lines[0]).toMatchObject({ x: 100, y: 0 });
    expect(sectors?.lines[2]).toMatchObject({ x: 0, y: 50 });
  });

  it("draws no sectors when a timing line sits at an unmatched corner", () => {
    expect(buildOverlay(SQUARE, layout({ sector_lines: [anchor(null, 0), anchor(2, 0)] })).sectors).toBeNull();
    expect(buildOverlay(SQUARE, layout({ sector_lines: [anchor(1, 0), anchor(9, 0)] })).sectors).toBeNull();
  });
});

describe("buildOverlay zones", () => {
  it("runs a zone from its opening point to the next corner", () => {
    const { zones } = buildOverlay(SQUARE, layout({ straight_mode: [zoneAt("A1", anchor(1, 100))] }));
    expect(zones).toHaveLength(1);
    expect(zones[0]).toMatchObject({ zone: "A1", path: "M100 50L100 100" });
  });

  it("wraps a zone that opens after the last corner round to the first", () => {
    const { zones } = buildOverlay(SQUARE, layout({ straight_mode: [zoneAt("A2", anchor(4, -100))] }));
    expect(zones[0].path).toBe("M0 50L0 0");
  });

  it("puts the zone's label clear of the track, away from the middle of the map", () => {
    // On a 200 x 200 map the zone opens at (100, 50), straight above the middle: the label is 12 units further up.
    const roomy = { ...SQUARE, width: 200, height: 200 };
    const { zones } = buildOverlay(roomy, layout({ straight_mode: [zoneAt("A1", anchor(1, 100))] }));
    expect(zones[0].start).toEqual({ x: 100, y: 50 });
    expect(zones[0].label.x).toBeCloseTo(100, 5);
    expect(zones[0].label.y).toBeCloseTo(38, 5);
  });

  it("keeps a label inside the map's edge instead of running off it", () => {
    // On the 100 x 100 map the point at (100, 50) would put the label at x = 106; the edge margin is 7.
    const { zones } = buildOverlay(SQUARE, layout({ straight_mode: [zoneAt("A1", anchor(1, 100))] }));
    expect(zones[0].label).toEqual({ x: 93, y: 50 });
  });

  it("skips a zone with no matched corner but keeps the rest", () => {
    const { zones } = buildOverlay(
      SQUARE,
      layout({ straight_mode: [zoneAt("A1", anchor(null, 0)), zoneAt("A2", anchor(2, 0))] }),
    );
    expect(zones.map((zone) => zone.zone)).toEqual(["A2"]);
  });

  it("runs a lone corner's zone round to that corner on the next lap", () => {
    const single = { ...SQUARE, corners: [SQUARE.corners[0]] };
    const { zones } = buildOverlay(single, layout({ straight_mode: [zoneAt("A1", anchor(1, 100))] }));
    expect(zones[0].path).toBe("M100 50L100 100L50 100L0 100L0 50L0 0L50 0L100 0");
  });

  it("labels a zone that opens at the map's centre straight up", () => {
    const centred = { ...SQUARE, width: 200, height: 100 };
    const { zones } = buildOverlay(centred, layout({ straight_mode: [zoneAt("A1", anchor(1, 100))] }));
    expect(zones[0].label.y).toBeLessThan(50);
  });
});

describe("buildOverlay overtake markers", () => {
  it("places detection and activation and one label for both", () => {
    const { overtake } = buildOverlay(
      SQUARE,
      layout({ overtake: { detection: anchor(1, 100), activation: anchor(2, -100) } }),
    );
    expect(overtake?.detection).toEqual({ x: 100, y: 50 });
    expect(overtake?.activation).toEqual({ x: 100, y: 50 });
    expect(overtake?.label.text).toBe("OT D · OT A");
  });

  it("labels a lone marker", () => {
    const detection = buildOverlay(SQUARE, layout({ overtake: { detection: anchor(1, 0), activation: null } }));
    expect(detection.overtake).toMatchObject({
      detection: { x: 100, y: 0 },
      activation: null,
      label: { text: "OT D" },
    });
    const activation = buildOverlay(SQUARE, layout({ overtake: { detection: null, activation: anchor(1, 0) } }));
    expect(activation.overtake).toMatchObject({ detection: null, label: { text: "OT A" } });
  });

  it("draws none when neither point is matched", () => {
    expect(buildOverlay(SQUARE, layout()).overtake).toBeNull();
    const unmatched = layout({ overtake: { detection: anchor(null, 0), activation: anchor(9, 0) } });
    expect(buildOverlay(SQUARE, unmatched).overtake).toBeNull();
  });
});

describe("anchorPhrase", () => {
  it("reads after, before and at-exit offsets in words", () => {
    expect(anchorPhrase(anchor(16, 40))).toBe("after T16");
    expect(anchorPhrase(anchor(16, -20))).toBe("before T16");
    expect(anchorPhrase(anchor(16, 0))).toBe("at T16 exit");
    expect(anchorPhrase(anchor(null, 0))).toBeNull();
  });
});

describe("overlayTitle", () => {
  const zoned = layout({
    straight_mode: [zoneAt("A1", anchor(1, 100)), zoneAt("A2", anchor(2, 0))],
    overtake: { detection: anchor(16, 40), activation: null },
  });

  it("counts the zones and names where overtake detection is", () => {
    expect(overlayTitle(zoned, "overtaking")).toBe("2 straight-mode zones · overtake detection after T16");
  });

  it("is singular for one zone and says so when there are none", () => {
    expect(overlayTitle({ ...zoned, straight_mode: [zoned.straight_mode[0]] }, "overtaking")).toBe(
      "1 straight-mode zone · overtake detection after T16",
    );
    const none = { ...zoned, straight_mode: [], overtake: { detection: anchor(18, 0), activation: null } };
    expect(overlayTitle(none, "overtaking")).toBe("No straight-mode zones · overtake detection at T18 exit");
  });

  it("drops the detection clause when the note names no corner for it", () => {
    expect(overlayTitle({ ...zoned, overtake: { detection: null, activation: null } }, "overtaking")).toBe(
      "2 straight-mode zones",
    );
    expect(overlayTitle({ ...zoned, overtake: { detection: anchor(null, 0), activation: null } }, "overtaking")).toBe(
      "2 straight-mode zones",
    );
  });

  it("gives the sectors and the lap length in the sectors view", () => {
    expect(overlayTitle(zoned, "sectors")).toBe("3 sectors · 0.800 km lap");
  });
});

describe("overlayAriaLabel", () => {
  it("is the circuit's name and the computed title", () => {
    expect(overlayAriaLabel("Lusail", "4 straight-mode zones")).toBe("Lusail layout: 4 straight-mode zones");
  });
});

describe("sourceLine", () => {
  it("names the document by number and the tail of its title", () => {
    expect(sourceLine({ ...SOURCE, number: 13, title: "Doc 13 - Competition Notes - Pirelli Preview V2" })).toBe(
      "FIA doc 13 · Pirelli Preview V2",
    );
    expect(sourceLine({ ...SOURCE, number: 2, title: "Circuit Map" })).toBe("FIA doc 2 · Circuit Map");
  });
});

describe("circuitTitle", () => {
  it("counts the corners, and adds the lap once the FIA note is read", () => {
    expect(circuitTitle(SQUARE, null)).toBe("4 corners");
    expect(circuitTitle(SQUARE, layout())).toBe("4 corners · 0.800 km lap");
  });
});

describe("layoutLock", () => {
  const notes = (over: object = {}) => ({
    year: 2026,
    round: 1,
    tyres: null,
    tyres_unread: null,
    layout: null,
    layout_unread: null,
    ...over,
  });

  it("unlocks once the note is read, even on stale data", () => {
    expect(layoutLock("ready", notes({ layout: layout() }))).toBeNull();
    expect(layoutLock("stale", notes({ layout: layout() }))).toBeNull();
  });

  it("says what unlocks the views otherwise", () => {
    expect(layoutLock("pending", undefined)).toBe("Reading the FIA circuit map…");
    expect(layoutLock("failed", undefined)).toBe("The FIA circuit map could not be loaded. Try again shortly.");
    expect(layoutLock("ready", notes({ layout_unread: "zone values do not match" }))).toBe(
      "This round's FIA circuit map was published but could not be read.",
    );
    expect(layoutLock("ready", notes())).toBe("Unlocks when the FIA publishes this round's circuit map.");
  });
});
