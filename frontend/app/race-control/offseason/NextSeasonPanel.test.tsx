import { act, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OFF_SEASON_PUBLISHED, OFF_SEASON_SWITCHING, OFF_SEASON_UNPUBLISHED } from "@/test/fixtures/seasonStatus";
import { renderWithProviders } from "@/test/render";

import { NextSeasonPanel } from "./NextSeasonPanel";

const PUBLISHED = OFF_SEASON_PUBLISHED.next;

describe("NextSeasonPanel", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 6) });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("says nothing is published and names the sources checked, with no countdown or calendar", () => {
    renderWithProviders(<NextSeasonPanel next={OFF_SEASON_UNPUBLISHED.next} switchesAt={null} waitsFor={null} />);

    expect(screen.getByRole("heading", { level: 2, name: "2027 · not published yet" })).toBeInTheDocument();
    expect(screen.getByText("No source we use has the 2027 calendar yet (f1db and Jolpica).")).toBeInTheDocument();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("counts down to testing, names it, lists the calendar with tags, and says when the season view returns", () => {
    renderWithProviders(<NextSeasonPanel next={PUBLISHED} switchesAt={null} waitsFor="f1db_calendar" />);

    expect(screen.getByRole("heading", { level: 2, name: "24 rounds · 6 sprint weekends" })).toBeInTheDocument();
    expect(screen.getByText(/^Pre-Season Testing · Sakhir · /)).toHaveTextContent(
      /Sakhir · \w{3}, Feb \d+ → \w{3}, Feb \d+$/,
    );
    expect(screen.getByRole("timer", { name: "Time to 2027 pre-season testing" })).toBeInTheDocument();
    expect(screen.getByText("Counting to pre-season testing")).toBeInTheDocument();

    const scroller = screen.getByRole("region", { name: "2027 calendar, scrollable" });
    expect(scroller).toHaveClass("overflow-y-auto", "max-h-[60vh]", "lg:absolute", "lg:inset-0");
    const rounds = within(within(scroller).getByRole("list", { name: "2027 calendar" })).getAllByRole("listitem");
    expect(rounds).toHaveLength(24);
    expect(within(rounds[0]).getByText("R1 BHR")).toBeInTheDocument();
    expect(within(rounds[0]).getByText("Bahrain Grand Prix · 12 Mar")).toBeInTheDocument();
    expect(within(rounds[0]).queryByText("Sprint")).not.toBeInTheDocument();
    expect(within(rounds[4]).getByText("Sprint")).toBeInTheDocument();
    expect(within(scroller).queryByText(/^Not in /)).not.toBeInTheDocument();
    expect(screen.getByText("Calendar: OpenF1")).toBeInTheDocument();
    expect(screen.getByText(/^Race Control moves to the 2027 season view from 1 January \(UTC\)/)).toHaveTextContent(
      "once f1db publishes its 2027 calendar.",
    );
  });

  it("gives the date when the switch is set, and no caption when it is neither set nor waiting", () => {
    const { rerender } = renderWithProviders(
      <NextSeasonPanel next={PUBLISHED} switchesAt={OFF_SEASON_SWITCHING.switches_at} waitsFor={null} />,
    );
    expect(screen.getByText(/^Race Control moves to the 2027 season view on/)).toHaveTextContent(
      /on \w{3} \d+, \d{2}:\d{2} [AP]M your time\.$/,
    );

    rerender(<NextSeasonPanel next={PUBLISHED} switchesAt={null} waitsFor={null} />);
    expect(screen.queryByText(/Race Control moves/)).not.toBeInTheDocument();
  });

  it("counts to round 1 once testing has started", async () => {
    vi.setSystemTime(Date.UTC(2027, 1, 25));
    renderWithProviders(<NextSeasonPanel next={PUBLISHED} switchesAt={null} waitsFor="f1db_calendar" />);
    await act(() => {
      vi.advanceTimersByTime(1000);
      return Promise.resolve();
    });

    expect(screen.getByRole("timer", { name: "Time to 2027 round 1" })).toBeInTheDocument();
    expect(screen.getByText("Round 1, Bahrain Grand Prix · first session")).toBeInTheDocument();
  });

  it("shows the switch moment in a reader's own zone, here west of UTC: 31 Dec, not 1 Jan", () => {
    // A reader in Los Angeles: Intl's host zone is fixed when Node starts, so pin it here rather than via TZ.
    const Real = Intl.DateTimeFormat;
    vi.spyOn(Intl, "DateTimeFormat").mockImplementation(function inLosAngeles(locale, options) {
      return new Real(locale, { ...options, timeZone: options?.timeZone ?? "America/Los_Angeles" });
    });
    renderWithProviders(
      <NextSeasonPanel next={PUBLISHED} switchesAt={OFF_SEASON_SWITCHING.switches_at} waitsFor={null} />,
    );
    expect(screen.getByText(/^Race Control moves to the 2027 season view on/)).toHaveTextContent(
      "on Dec 31, 04:00 PM your time.",
    );
  });

  it("names the testing without a location, and shows no testing line or caption without them", () => {
    const testing = PUBLISHED.testing && { ...PUBLISHED.testing, location: null };
    const { rerender } = renderWithProviders(
      <NextSeasonPanel next={{ ...PUBLISHED, testing }} switchesAt={null} waitsFor={null} />,
    );
    expect(screen.getByText(/^Pre-Season Testing · /)).not.toHaveTextContent("null");
    expect(screen.queryByText(/switches to the season view/)).not.toBeInTheDocument();

    rerender(
      <NextSeasonPanel
        next={{ ...PUBLISHED, testing: null, first: null, source: null }}
        switchesAt={null}
        waitsFor={null}
      />,
    );
    expect(screen.queryByText(/Pre-Season Testing/)).not.toBeInTheDocument();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(screen.queryByText(/^Calendar:/)).not.toBeInTheDocument();
  });

  it("falls back to the name for a venue with no code, and flags f1db's new and returning venues", () => {
    const patches: Record<number, object> = { 0: { code: null }, 2: { flag: "new" }, 3: { flag: "returning" } };
    const venues = PUBLISHED.venues.map((venue, i) => ({ ...venue, ...patches[i] }));
    const { container } = renderWithProviders(
      <NextSeasonPanel next={{ ...PUBLISHED, venues, source: "jolpica" }} switchesAt={null} waitsFor={null} />,
    );

    expect(screen.getByText("R1 Bahrain Grand Prix")).toBeInTheDocument();
    expect(screen.getByText("New venue")).toBeInTheDocument();
    expect(screen.getByText("Returning venue")).toBeInTheDocument();
    expect(screen.getByText("Calendar: Jolpica")).toBeInTheDocument();
    expect(container).not.toHaveTextContent("null");
  });

  it("counts days to race day when no start time is known, with no hours or minutes", () => {
    const first = PUBLISHED.first && { ...PUBLISHED.first, start: null };
    renderWithProviders(
      <NextSeasonPanel next={{ ...PUBLISHED, testing: null, first }} switchesAt={null} waitsFor={null} />,
    );

    const timer = screen.getByRole("timer", { name: "Time to 2027 round 1" });
    expect(within(timer).getByText("days")).toBeInTheDocument();
    expect(within(timer).queryByText("hrs")).not.toBeInTheDocument();
    expect(screen.getByText("Round 1, Bahrain Grand Prix · race day 12 Mar")).toBeInTheDocument();
  });
});
