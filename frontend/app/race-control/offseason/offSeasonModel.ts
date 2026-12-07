import type { NextSeason, NextVenue } from "@/app/lib/server/seasonStatus";

import { dayMonth } from "../champions/[year]/seasonDetailModel";

/** The four awards the off-season page highlights, from the season-review payload. */
export const REVIEW_AWARDS: readonly string[] = ["wins", "poles", "places_gained", "classified_every_race"];

const SOURCE_NAMES: Record<string, string> = { f1db: "f1db", jolpica: "Jolpica", openf1: "OpenF1" };

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "f1db and Jolpica": source ids in words, as the backend listed them. */
export function sourcesPhrase(ids: readonly string[]): string {
  const names = ids.map((id) => SOURCE_NAMES[id] ?? id);
  if (names.length === 0) return "any source";
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export function nextHeading(next: NextSeason): string {
  return next.published
    ? `${plural(next.rounds, "round")} · ${plural(next.sprints, "sprint weekend")}`
    : `${next.year} · not published yet`;
}

export function unpublishedLine(next: NextSeason): string {
  return `No source we use has the ${next.year} calendar yet (${sourcesPhrase(next.checked)}).`;
}

export interface CountdownPlan {
  target: string;
  label: string;
  caption: string;
  /** The target is known to the day only. */
  daysOnly: boolean;
}

/**
 * What the countdown runs to: pre-season testing while it is ahead, then round 1's first session
 * (the race's start, or the race date in days when no time is known). `now` is null before the browser has a clock.
 */
export function countdownPlan(next: NextSeason, now: number | null): CountdownPlan | null {
  const { testing, first } = next;
  if (testing && (now === null || Date.parse(testing.start) > now)) {
    return {
      target: testing.start,
      label: `Time to ${next.year} pre-season testing`,
      caption: `Counting to ${testing.name.toLowerCase()}`,
      daysOnly: false,
    };
  }
  if (!first) return null;
  const when = first.start ? "first session" : `race day ${dayMonth(first.date)}`;
  return {
    target: first.start ?? first.date,
    label: `Time to ${next.year} round 1`,
    caption: `Round ${first.round}, ${first.name} · ${when}`,
    daysOnly: first.start === null,
  };
}

/** "Not in 2026", for a venue an OpenF1 calendar has that last season did not. */
export function venueFlagLabel(flag: NextVenue["flag"], lastSeason: number): string | null {
  if (flag === null) return null;
  return { new: "New venue", returning: "Returning venue", not_last_season: `Not in ${lastSeason}` }[flag];
}

const PLACE_TONES: Record<number, string> = { 1: "text-rc-gold", 2: "text-rc-silver", 3: "text-rc-bronze" };

/** Gold, silver, bronze for the podium places of a standings table; nothing for the rest. */
export function placeTone(position: number): string | undefined {
  return PLACE_TONES[position];
}

export const reviewHref = (season: number): string => `/race-control/champions/${season}`;

/** The season page's awards section: where the highlighted awards continue. */
export const awardsHref = (season: number): string => `${reviewHref(season)}#season-awards`;

/** A mono-caps exit link with the red underline of the mockups. */
export const EXIT_LINK =
  "inline-flex min-h-11 items-center border-b border-rc-red-text font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-rc-ink hover:text-rc-ink-2";

/** What a venue is called in the calendar: its circuit code, or its name when the source gave no code. */
export const venueLabel = (venue: { code: string | null; name: string }): string => venue.code ?? venue.name;
