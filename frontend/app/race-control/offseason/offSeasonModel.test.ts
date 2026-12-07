import { describe, expect, it } from "vitest";

import { OFF_SEASON_PUBLISHED, OFF_SEASON_UNPUBLISHED } from "@/test/fixtures/seasonStatus";

import {
  awardsHref,
  countdownPlan,
  nextHeading,
  placeTone,
  reviewHref,
  sourcesPhrase,
  unpublishedLine,
  venueFlagLabel,
  venueLabel,
} from "./offSeasonModel";

const NEXT = OFF_SEASON_UNPUBLISHED.next;
const PUBLISHED = OFF_SEASON_PUBLISHED.next;
const TESTING_START = Date.parse("2027-02-24T04:00:00Z");

describe("sourcesPhrase", () => {
  it("names each source in words", () => {
    expect(sourcesPhrase(["f1db"])).toBe("f1db");
    expect(sourcesPhrase(["f1db", "jolpica"])).toBe("f1db and Jolpica");
    expect(sourcesPhrase(["openf1", "f1db", "jolpica"])).toBe("OpenF1, f1db and Jolpica");
    expect(sourcesPhrase(["other"])).toBe("other");
    expect(sourcesPhrase([])).toBe("any source");
  });
});

describe("unpublished state", () => {
  it("heads with the year and lists what was checked", () => {
    expect(nextHeading(NEXT)).toBe("2027 · not published yet");
    expect(unpublishedLine(NEXT)).toBe("No source we use has the 2027 calendar yet (f1db and Jolpica).");
  });
});

describe("published state", () => {
  it("heads with the rounds and sprint weekends, singular when one", () => {
    expect(nextHeading(PUBLISHED)).toBe("24 rounds · 6 sprint weekends");
    expect(nextHeading({ ...PUBLISHED, rounds: 1, sprints: 1 })).toBe("1 round · 1 sprint weekend");
  });
});

describe("countdownPlan", () => {
  it("runs to testing while it is ahead, and before the browser has a clock", () => {
    for (const now of [TESTING_START - 1000, null]) {
      expect(countdownPlan(PUBLISHED, now)).toEqual({
        target: "2027-02-24T04:00:00Z",
        label: "Time to 2027 pre-season testing",
        caption: "Counting to pre-season testing",
        daysOnly: false,
      });
    }
  });

  it("runs to round 1's first session once testing has started", () => {
    expect(countdownPlan(PUBLISHED, TESTING_START)).toEqual({
      target: "2027-03-10T11:30:00Z",
      label: "Time to 2027 round 1",
      caption: "Round 1, Bahrain Grand Prix · first session",
      daysOnly: false,
    });
  });

  it("runs to round 1 when testing is not known, and to the race date in days when no start is", () => {
    const noTesting = { ...PUBLISHED, testing: null };
    expect(countdownPlan(noTesting, null)?.target).toBe("2027-03-10T11:30:00Z");
    const first = PUBLISHED.first && { ...PUBLISHED.first, start: null };
    expect(countdownPlan({ ...noTesting, first }, null)).toEqual({
      target: "2027-03-12",
      label: "Time to 2027 round 1",
      caption: "Round 1, Bahrain Grand Prix · race day 12 Mar",
      daysOnly: true,
    });
  });

  it("has nothing to count to without testing or a first round", () => {
    expect(countdownPlan({ ...PUBLISHED, testing: null, first: null }, null)).toBeNull();
  });
});

describe("venues and places", () => {
  it("words the flags, and says nothing for none", () => {
    expect(venueFlagLabel("new", 2026)).toBe("New venue");
    expect(venueFlagLabel("returning", 2026)).toBe("Returning venue");
    expect(venueFlagLabel("not_last_season", 2026)).toBe("Not in 2026");
    expect(venueFlagLabel(null, 2026)).toBeNull();
  });

  it("labels a venue by its code, or its name when the source gave none", () => {
    expect(venueLabel({ code: "AUS", name: "Australian Grand Prix" })).toBe("AUS");
    expect(venueLabel({ code: null, name: "Madrid Grand Prix" })).toBe("Madrid Grand Prix");
  });

  it("colours the podium places and no others", () => {
    expect(placeTone(1)).toBe("text-rc-gold");
    expect(placeTone(2)).toBe("text-rc-silver");
    expect(placeTone(3)).toBe("text-rc-bronze");
    expect(placeTone(4)).toBeUndefined();
  });

  it("links the review", () => {
    expect(reviewHref(2026)).toBe("/race-control/champions/2026");
    expect(awardsHref(2026)).toBe("/race-control/champions/2026#season-awards");
  });
});
