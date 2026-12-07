import { getTeamColor } from "@/app/lib/teamColors";

export const TEAMMATE_DASH = "6 4";
export const MAX_DRIVER_COLOURS = 4;

/** First driver in display order is solid. Following cars from the same team are dashed. */
export function driverLineStyles<T>(entries: readonly T[], teamOf: (entry: T) => string | null | undefined) {
  const teams = new Set<string>();
  return entries.map((entry) => {
    const team = teamOf(entry)?.trim() ?? "";
    if (!team) return { entry, dashed: false };
    const key = getTeamColor(team, team.toLowerCase());
    const dashed = teams.has(key);
    teams.add(key);
    return { entry, dashed };
  });
}

/** Solid lines draw along the path. Dashed lines fade in to preserve the dash pattern. */
export function lineEntrance(dash?: string) {
  return dash
    ? { strokeDasharray: dash, className: "motion-safe:animate-overlay-in", style: { animationDuration: "2.4s" } }
    : { pathLength: 1, strokeDasharray: "1 1", className: "motion-safe:animate-track-draw" };
}
