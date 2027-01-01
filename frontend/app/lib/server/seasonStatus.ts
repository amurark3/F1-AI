import { fetchFromBackend } from "./backend";
import { REVALIDATE } from "./revalidate";

/** One round of next season's calendar. `flag` is set only when f1db supplied the calendar. */
export interface NextVenue {
  round: number;
  /** Null on a Jolpica calendar when f1db has no matching Grand Prix: show the name. */
  code: string | null;
  name: string;
  date: string;
  sprint: boolean;
  /** `new`/`returning` come from f1db; OpenF1 and Jolpica calendars set none. */
  flag: "new" | "returning" | null;
}

export interface NextFirst {
  round: number;
  code: string | null;
  name: string;
  date: string;
  /** The first session's UTC start (the race's start when no session time is known); null only when the race has no time either, and the countdown then runs to `date`, in days. */
  start: string | null;
}

/** Pre-season testing, when the source knows it. */
export interface NextTesting {
  name: string;
  location: string | null;
  start: string;
  end: string;
  days: number;
}

export interface NextSeason {
  year: number;
  published: boolean;
  /** "f1db", "openf1" or "jolpica". */
  source: string | null;
  /** The sources asked, in order, whether or not they had the calendar. */
  checked: string[];
  rounds: number;
  sprints: number;
  first: NextFirst | null;
  /** The countdown runs to its start while it is ahead, then to round 1. */
  testing: NextTesting | null;
  venues: NextVenue[];
}

/** `GET /api/race-control/season-status`. */
export interface SeasonStatus {
  /** The season the site reports on: the calendar year once f1db has its calendar, the newest season before that. */
  current: number;
  mode: "off_season" | "season";
  /** The season of record: the latest year with a Grand Prix classification. */
  season: number;
  complete: boolean;
  /** When the page flips back to the weekend view; null while the season is incomplete or the next calendar is unpublished. */
  switches_at: string | null;
  /** What the switch is waiting for while `switches_at` is null: f1db's calendar for next season. */
  switch_waits_for: "f1db_calendar" | null;
  next: NextSeason;
  error?: string;
}

/** Which view `/race-control` shows. Null (the server gave up) leaves the browser to ask. */
export function getSeasonStatus(): Promise<SeasonStatus | null> {
  return fetchFromBackend<SeasonStatus>("/api/race-control/season-status", {
    revalidate: REVALIDATE.OVERVIEW,
    tags: ["season-status"],
  });
}
