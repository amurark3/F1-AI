import { rc } from "@/app/ui/tokens";

import type {
  DriverLookup,
  DriverPrediction,
  DriverStanding,
  PredictionPhase,
  PredictionsResponse,
  RaceEvent,
} from "./predictionModel";

export function buildDriverLookup(drivers: DriverStanding[]): DriverLookup {
  return Object.fromEntries(drivers.map((driver) => [driver.code.toUpperCase(), driver]));
}

export function driverDisplayName(prediction: DriverPrediction, lookup: DriverLookup): string {
  const code = prediction.driver_code.toUpperCase();
  const name = lookup[code]?.name;
  if (name) return name;
  return prediction.driver_name && prediction.driver_name !== prediction.driver_code
    ? prediction.driver_name
    : prediction.driver_code;
}

export function countdownTo(value?: string): string | null {
  if (!value) return null;
  const target = new Date(value).getTime();
  if (Number.isNaN(target)) return null;
  const diff = target - Date.now();
  if (diff <= 0) return null;
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  const minutes = Math.floor((diff % 3600000) / 60000);
  return `${String(days).padStart(2, "0")}D ${String(hours).padStart(2, "0")}H ${String(minutes).padStart(2, "0")}M`;
}

export function raceSessionTime(race?: RaceEvent | null): string | undefined {
  if (!race?.sessions) return race?.date;
  return race.sessions.Race ?? race.sessions["Grand Prix"] ?? race.date;
}

/** Tab heading for a phase. */
export function phaseTabLabel(phase: PredictionPhase): string {
  return phase === "post_qualifying" ? "After Qualifying" : "Overall";
}

/** One line explaining what the phase's model did and did not look at. */
export function phaseDescription(phase: PredictionPhase): string {
  return phase === "post_qualifying"
    ? "Form, history and the qualifying result — the grid is known."
    : "Form, history and practice pace only — the grid is ignored.";
}

/**
 * Whether this weekend's qualifying session has already run.
 *
 * The post-qualifying prediction cannot exist before it has: the backend
 * refuses to store one, so the tab stays empty rather than quietly showing a
 * pre-qualifying call under the wrong heading. Falls back to the race start
 * when the schedule carries no qualifying entry, matching the backend's own
 * "roughly a day before the race" assumption.
 */
export function qualifyingHasRun(race: RaceEvent | null | undefined, now: number = Date.now()): boolean {
  if (!race) return false;

  const qualifying = race.sessions?.Qualifying;
  if (qualifying) {
    const start = new Date(qualifying).getTime();
    if (!Number.isNaN(start)) return start <= now;
  }

  const raceTime = raceSessionTime(race);
  if (!raceTime) return false;
  const start = new Date(raceTime).getTime();
  if (Number.isNaN(start)) return false;
  return start - 86400000 <= now;
}

/** A calibrated chance as the tables print it: whole percent, "<1%" under one, a dash when there is none. */
export function formatChance(value: number | null | undefined): string {
  if (value == null) return "—";
  return value < 1 ? "<1%" : `${Math.round(value)}%`;
}

/**
 * Whether a payload's chances can be shown. `legacy` is a snapshot stored before
 * probabilities existed (the fields are absent); `unavailable` is a run the
 * model could not calibrate (the fields are null).
 */
export type ChanceState = "ready" | "unavailable" | "legacy";

export function chanceState(predictions: DriverPrediction[], data?: PredictionsResponse): ChanceState {
  if (predictions.every((prediction) => prediction.win_pct === undefined)) return "legacy";
  return data?.probabilities ? "ready" : "unavailable";
}

/** The driver with the highest win chance, or null when none has one. */
export function favourite(predictions: DriverPrediction[]): DriverPrediction | null {
  return predictions.reduce<DriverPrediction | null>(
    (best, row) => (row.win_pct != null && row.win_pct > (best?.win_pct ?? -1) ? row : best),
    null,
  );
}

/** Available is a quiet caption, missing reads red, limited or fallback is info blue. */
export function modelStatusColor(status: string): string {
  if (status === "available") return rc.ink2;
  if (status === "missing") return rc.redText;
  if (status === "limited" || status === "fallback") return rc.blue;
  return rc.ink3;
}

/** Whether a race is currently running. */
export function isLiveRace(status: string): boolean {
  return status === "in_progress" || status === "live";
}

/** Places-moved colour, from tokens: gained, lost, held, or unknown. */
export function deltaColor(delta: number | null): string {
  if (delta == null) return "text-rc-ink-3";
  if (delta > 0) return "text-rc-gain";
  if (delta < 0) return "text-rc-red-text";
  return "text-rc-ink-2";
}

/** Places moved, signed. */
export function deltaLabel(delta: number | null): string {
  if (delta == null) return "-";
  return delta > 0 ? `+${delta}` : String(delta);
}

/**
 * The race a visitor should land on: whatever is running now, else the next one
 * up, else the most recent completed round.
 *
 * Shared by the server (to decide which prediction snapshot to prefetch) and
 * the client (to pick the initially selected round). Both must agree, or the
 * server would seed a snapshot the client never asks for.
 */
export function resolveDefaultRace(schedule: RaceEvent[]): RaceEvent | null {
  if (schedule.length === 0) return null;
  return (
    schedule.find((race) => isLiveRace(race.status)) ??
    schedule.find((race) => race.status === "upcoming") ??
    [...schedule].reverse().find((race) => race.status === "completed") ??
    schedule[0]
  );
}
