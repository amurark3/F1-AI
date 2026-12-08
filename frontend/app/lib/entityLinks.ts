/**
 * Where a driver, team or round lives in the app.
 *
 * Ids are f1db's (`max-verstappen`, `red-bull`): stable across every source and
 * season, unlike three-letter codes or display names. Kept free of React so
 * server components and plain modules can build links too.
 */

export type GrandPrixTab = "weekend" | "sessions" | "grid" | "results" | "stints" | "predictions";

export function driverHref(driverId: string): string {
  return `/race-control/drivers/${encodeURIComponent(driverId)}`;
}

export function teamHref(teamId: string): string {
  return `/race-control/constructors/${encodeURIComponent(teamId)}`;
}

/** The debrief of a round's race; with no round, the page opens the latest one. */
export function debriefHref(round: number | null, year?: number): string {
  const query = new URLSearchParams();
  if (round !== null) query.set("round", String(round));
  if (year !== undefined) query.set("year", String(year));
  return query.size === 0 ? "/race-control/debriefs" : `/race-control/debriefs?${query}`;
}

/** The corrected race pace of a round's debrief. */
export function racePaceHref(round: number, year?: number): string {
  return `${debriefHref(round, year)}#race-pace`;
}

/** A round of the Grand Prix Hub, opened on a given tab. */
export function grandPrixHref(round: number, tab?: GrandPrixTab, year?: number): string {
  const query = new URLSearchParams({ round: String(round) });
  if (tab) {
    query.set("tab", tab);
  }
  if (year !== undefined) query.set("year", String(year));
  return `/race-control/grand-prix?${query.toString()}`;
}

/** The full predicted running order, on a round's Predictions tab; with no round, the hub picks it. */
export function predictedOrderHref(round?: number): string {
  const tab = round === undefined ? "/race-control/grand-prix?tab=predictions" : grandPrixHref(round, "predictions");
  return `${tab}&view=order#predictions`;
}
