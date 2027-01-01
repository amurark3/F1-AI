import { cache } from "react";

import type { RaceEvent } from "@/app/race-control/grand-prix/predictionModel";
import type { StandingsProgression } from "@/app/race-control/standings/standingsModel";
import type { TeamsResponse } from "@/app/race-control/standings/teamsModel";

import { fetchFromBackend } from "./backend";
import { REVALIDATE } from "./revalidate";
import { getSeasonStatus } from "./seasonStatus";

/**
 * The season every Race Control surface reports on: the backend's call, because
 * on 1 January the calendar year has no races until f1db publishes them. The
 * clock answers only when the backend does not.
 */
export async function currentSeason(): Promise<number> {
  return (await getSeasonStatus())?.current ?? new Date().getUTCFullYear();
}

/**
 * The race calendar.
 *
 * Shared by predictions, debriefs, and live timing. All three hit the same
 * cache entry, so the schedule is fetched once per hour for the whole app
 * rather than once per visitor per page.
 */
export function getSchedule(year: number): Promise<RaceEvent[] | { error: string } | null> {
  return fetchFromBackend<RaceEvent[] | { error: string }>(`/api/schedule/${year}`, {
    revalidate: REVALIDATE.SCHEDULE,
    tags: ["schedule", `schedule:${year}`],
  });
}

/** Championship standings plus team operating profiles. */
export const getTeams = cache((year: number): Promise<TeamsResponse | null> => {
  return fetchFromBackend<TeamsResponse>(`/api/race-control/teams/${year}`, {
    revalidate: REVALIDATE.STANDINGS,
    tags: ["teams", `teams:${year}`],
  });
});

/** The season entry list, used to seed the prediction grid. */
export function getDrivers<T>(year: number): Promise<T | null> {
  return fetchFromBackend<T>(`/api/race-control/drivers/${year}`, {
    revalidate: REVALIDATE.ENTRY_LIST,
    tags: ["drivers", `drivers:${year}`],
  });
}

/**
 * One segment of the command-centre overview.
 *
 * The backend splits the overview into independently-loading segments so a slow
 * telemetry read delays only the panels that need it. Fetching them as separate
 * cache entries preserves that: each segment revalidates on its own clock.
 */
export function getOverviewSegment<T>(year: number, path: string): Promise<T | null> {
  return fetchFromBackend<T>(`/api/race-control/overview/${year}${path}`, {
    revalidate: REVALIDATE.OVERVIEW,
    tags: ["overview", `overview:${year}`],
  });
}

/** Post-race debrief for a single round. */
export function getDebrief<T>(year: number, round: number): Promise<T | null> {
  return fetchFromBackend<T>(`/api/race-control/debrief/${year}/${round}`, {
    revalidate: REVALIDATE.STANDINGS,
    tags: ["debrief", `debrief:${year}:${round}`],
  });
}

/**
 * The published starting grid for one round, with any penalties applied.
 *
 * Tagged per round rather than per season: the grid is fixed once a weekend is
 * run, so a completed round never needs revalidating, while the round in
 * progress moves from "not set" to provisional to official within a day.
 */
export function getStartingGrid<T>(year: number, round: number): Promise<T | null> {
  return fetchFromBackend<T>(`/api/race-control/grid/${year}/${round}`, {
    revalidate: REVALIDATE.GRID,
    tags: ["grid", `grid:${year}:${round}`],
  });
}

/** Every session the weekend ran — practice, and the sprint set if any. */
export function getWeekendSessions<T>(year: number, round: number): Promise<T | null> {
  return fetchFromBackend<T>(`/api/race-control/sessions/${year}/${round}`, {
    revalidate: REVALIDATE.SESSION_RESULTS,
    tags: ["sessions", `sessions:${year}:${round}`],
  });
}

/**
 * Every car's power-unit usage for the season, read from the FIA's documents.
 *
 * One payload serves the overview and every car page, so `cache` lets a car
 * page and its metadata share a single request.
 */
export const getPowerUnits = cache(<T>(year: number): Promise<T | null> => {
  return fetchFromBackend<T>(`/api/race-control/power-units/${year}`, {
    revalidate: REVALIDATE.POWER_UNITS,
    tags: ["power-units", `power-units:${year}`],
  });
});

/**
 * A stored prediction snapshot, optionally for one phase of the race weekend.
 * Never triggers a recompute.
 *
 * Each phase is cached and tagged separately so recomputing one does not
 * invalidate the other's server-rendered payload.
 */
export function getPredictionSnapshot<T>(year: number, round: number, phase?: string): Promise<T | null> {
  const query = phase ? `?phase=${phase}` : "";
  return fetchFromBackend<T>(`/api/predictions/${year}/${round}/snapshot${query}`, {
    revalidate: REVALIDATE.PREDICTIONS,
    tags: ["predictions", `predictions:${year}:${round}`, `predictions:${year}:${round}:${phase ?? "latest"}`],
  });
}

/** Narrows the schedule response to an array, discarding an `{ error }` payload. */
export function scheduleRaces(response: RaceEvent[] | { error: string } | null): RaceEvent[] {
  return Array.isArray(response) ? response : [];
}

/** Every round's championship table and the round each title was clinched. */
export function getStandingsProgression(year: number): Promise<StandingsProgression | null> {
  return fetchFromBackend<StandingsProgression>(`/api/race-control/standings/${year}/progression`, {
    revalidate: REVALIDATE.STANDINGS,
    tags: ["standings", `standings:${year}`],
  });
}
