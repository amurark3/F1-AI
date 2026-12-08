import { cache } from "react";

import { fetchFromBackend } from "./backend";
import { REVALIDATE } from "./revalidate";

export interface DriverChampion {
  /** f1db's `driver.name` ("Juan Manuel Fangio"), never the legal full name. */
  name: string;
  /** f1db's `last_name`, as it stores it ("Sainz Jr.", "De Vries"). */
  last_name: string | null;
  code: string | null;
  team: string | null;
  points: number;
  wins: number;
  nationality: string | null;
  title_decided: boolean;
}

export interface ConstructorChampion {
  name: string;
  points: number;
  title_decided: boolean;
}

/** The race that decided the drivers' title. */
export interface TitleDecider {
  round: number;
  date: string;
  place: string | null;
}

/** Whole years and the days since the last birthday. */
export interface Age {
  years: number;
  days: number;
}

/** The newest decided drivers' title, with the records it sets. */
export interface LatestChampion {
  season: number;
  name: string;
  last_name: string | null;
  nationality: string | null;
  decided_at: TitleDecider | null;
  round_count: number;
  rounds_completed: number;
  /** Age on the date of the race that decided the title. */
  age: Age | null;
  previous_youngest: { season: number; name: string; last_name: string | null; age: Age } | null;
  youngest_ever: boolean;
  previous_compatriot: { season: number; name: string; last_name: string | null } | null;
  title_number: number;
  champion_number: number;
  error?: string;
}

export interface SeasonChampion {
  season: number;
  /** The drivers' title is undecided. `rounds_completed < round_count` says whether the season still runs. */
  is_in_progress: boolean;
  driver_champion: DriverChampion | null;
  constructor_champion: ConstructorChampion | null;
  round_count: number;
  rounds_completed: number;
}

export interface ChampionsResponse {
  seasons?: SeasonChampion[];
  error?: string;
}

export interface TitleEntry {
  name: string;
  /** f1db's `last_name` on a driver row; constructor rows have none. */
  last_name?: string | null;
  titles: number;
}

export interface StatsResponse {
  most_driver_titles?: TitleEntry[];
  most_constructor_titles?: TitleEntry[];
  error?: string;
}

export interface RaceWinner {
  round: number;
  race_name: string;
  date: string | null;
  winner: string;
  winner_code?: string | null;
  /** f1db ids, so the current season's winners can link to their pages. */
  driver_id?: string | null;
  team: string | null;
  team_id?: string | null;
}

export interface SeasonDetail {
  season: number;
  is_in_progress: boolean;
  driver_champion: DriverChampion | null;
  constructor_champion: ConstructorChampion | null;
  round_count: number;
  rounds_completed: number;
  decided_at: TitleDecider | null;
  runner_up: { name: string; last_name: string | null; points: number } | null;
  race_winners?: RaceWinner[];
  error?: string;
}

/** A driver as the season-review payloads carry one (canonical f1db). */
export interface ReviewDriver {
  driver_id: string;
  name: string;
  last_name: string | null;
  code: string | null;
  team_id: string | null;
  /** f1db's constructor name for `team_id`. */
  team_name: string;
}

export interface Award {
  id: string;
  label: string;
  /** A number; `average_finish` is a float where lower is better. */
  value: number;
  /** "wins", "avg", "of 22": always filled in. */
  unit: string;
  winners: ReviewDriver[];
  next: { driver: ReviewDriver; value: number } | null;
  note: string | null;
}

/** `GET /api/champions/{year}/awards`. */
export interface SeasonAwards {
  year: number;
  rounds_run: number;
  rounds_total: number;
  provisional: boolean;
  awards: Award[];
  error?: string;
}

export interface GridRound {
  round: number;
  /** Three-letter circuit code. */
  code: string;
  name: string;
  run: boolean;
}

export interface GridResult {
  round: number;
  /** Null when unclassified; `text` is then f1db's `position_text` (DNF, DNS, DSQ, NC ...). */
  position: number | null;
  text: string;
  points: number;
  team_id: string | null;
}

export interface GridDriver {
  driver: ReviewDriver;
  position: number;
  points: number;
  /** Only the rounds the driver took part in. */
  results: GridResult[];
}

/** `GET /api/champions/{year}/results-grid`. */
export interface SeasonResultsGrid {
  year: number;
  rounds_run: number;
  rounds_total: number;
  provisional: boolean;
  rounds: GridRound[];
  drivers: GridDriver[];
  error?: string;
}

export interface TeammateBattle {
  team_id: string;
  team_name: string;
  position: number;
  shared_races: number;
  /** [higher in the championship, lower]. */
  drivers: [ReviewDriver, ReviewDriver];
  qualifying: [number, number];
  race: [number, number];
  points: [number, number];
  /** Drivers' championship places; null when f1db has no standing. */
  championship: [number | null, number | null];
  /** Season totals, like the points. */
  wins: [number, number];
  podiums: [number, number];
  poles: [number, number];
  others: ReviewDriver[];
}

/** `GET /api/champions/{year}/teammates`. */
export interface SeasonTeammates {
  year: number;
  provisional: boolean;
  teams: TeammateBattle[];
  error?: string;
}

/** The first season of the World Championship — the archive's lower bound. */
export const FIRST_SEASON = 1950;

/**
 * Every season with its champions.
 *
 * Served from the backend's local f1db dataset, which only changes when a title
 * is decided, so a day-long cache costs nothing and removes the backend from
 * the critical path of the most-visited reference page.
 */
export const getChampions = cache((): Promise<ChampionsResponse | null> => {
  return fetchFromBackend<ChampionsResponse>("/api/champions", {
    revalidate: REVALIDATE.ARCHIVE,
    tags: ["champions"],
  });
});

/** The newest decided drivers' champion and the records the title sets. */
export const getLatestChampion = cache((): Promise<LatestChampion | null> => {
  return fetchFromBackend<LatestChampion>("/api/champions/latest", {
    revalidate: REVALIDATE.ARCHIVE,
    tags: ["champions"],
  });
});

/** Aggregate title leaderboards. Same volatility as the season list. */
export function getChampionStats(): Promise<StatsResponse | null> {
  return fetchFromBackend<StatsResponse>("/api/champions/stats", {
    revalidate: REVALIDATE.ARCHIVE,
    tags: ["champions"],
  });
}

/**
 * Champions plus race winners for one season.
 *
 * An unknown year comes back as `{ error }` with no season payload; callers
 * distinguish that (a 404) from a null return (backend unreachable).
 */
export const getSeasonDetail = cache((year: string): Promise<SeasonDetail | null> => {
  return fetchFromBackend<SeasonDetail>(`/api/champions/${year}`, {
    revalidate: REVALIDATE.ARCHIVE,
    tags: ["champions", `champions:${year}`],
  });
});

/**
 * How many recent seasons to prerender at build time.
 *
 * Prerendering all 77 fired a burst of requests at a free-tier backend that
 * answered a third of them with 429, so most pages ended up unseeded anyway.
 * The recent seasons carry nearly all the traffic; the rest render on demand
 * on first visit and are then cached for an hour like everything else, which
 * costs one reader a moment and spares the backend the stampede.
 */
const PRERENDERED_SEASONS = 12;

/**
 * The season years to prerender, newest first.
 *
 * Derived from the champions list rather than a hardcoded range so a new season
 * appears without touching this file. Returns an empty list when the backend is
 * unreachable at build time, which leaves every route to render on demand.
 */
export async function listSeasonYears(): Promise<string[]> {
  const champions = await getChampions();
  const seasons = champions?.seasons ?? [];

  return seasons
    .map((season) => season.season)
    .sort((a, b) => b - a)
    .slice(0, PRERENDERED_SEASONS)
    .map(String);
}
