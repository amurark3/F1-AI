/**
 * Wording and shape of the Title odds section, kept apart from the markup so
 * it is tested directly.
 */

import { getTeamColor, NEUTRAL_TEAM_COLOR } from "@/app/lib/teamColors";
import { driverLineStyles, MAX_DRIVER_COLOURS } from "@/app/ui/driverLineStyle";
import { driverLabel, type NameDirectory } from "@/app/ui/names/names";
import { rc } from "@/app/ui/tokens";

export type OddsKind = "drivers" | "constructors";

/** A driver, or for constructors a team (`id` and `name` only). */
export interface OddsEntrant {
  id: string;
  name: string;
  last_name?: string | null;
  code?: string | null;
  team_id?: string | null;
  team_name?: string | null;
}

export interface OddsRow {
  entrant: OddsEntrant;
  pct: number;
  points: number;
}

export interface OddsRound {
  round: number;
  code: string;
  decided: boolean;
  odds: OddsRow[];
}

export interface TitleOddsResponse {
  year: number;
  kind: OddsKind;
  available: boolean;
  /** Why there are no odds, in plain words, when `available` is false. */
  reason: string | null;
  model: {
    form_races: number;
    tau: number;
    simulations: number;
    backtest: { model: number; leader: number; points: number; seasons: [number, number] };
  } | null;
  decided: { round: number; entrant: OddsEntrant } | null;
  rounds: OddsRound[];
}

/** A line is drawn for those who reached this chance in any round. */
const CONTENDER_PCT = 10;
/** The side panel lists those at or above this chance; the rest are counted. */
const LISTED_PCT = 0.5;
/** The chance from which "99.9 %" would round up to a certainty the model does not claim. */
const NEARLY_CERTAIN = 99.95;
const SMALLEST_SHOWN = 0.1;

/**
 * 100 % only for a decided round's leader; the model's own near-certainty reads ">99.9 %". A listed
 * chance under 0.1 % (the backend may send 0.0 for a real sliver) reads "<0.1 %", never "0 %".
 */
export function formatPct(pct: number, decided: boolean): string {
  if (decided && pct >= 100) return "100 %";
  if (pct >= NEARLY_CERTAIN) return ">99.9 %";
  if (pct < SMALLEST_SHOWN) return "<0.1 %";
  return `${pct.toFixed(1)} %`;
}

/** Team colour: a driver's by their team (neutral with none), a constructor's by its own name. */
export function entrantColor(entrant: OddsEntrant, kind: OddsKind): string {
  const team = kind === "constructors" ? entrant.name : entrant.team_name;
  return team ? getTeamColor(team) : NEUTRAL_TEAM_COLOR;
}

/** A driver's surname (by the names rule), or the constructor's name. */
export function entrantLabel(entrant: OddsEntrant, kind: OddsKind, directory?: NameDirectory): string {
  if (kind === "constructors") return entrant.name;
  return driverLabel(
    { name: entrant.name, lastName: entrant.last_name, code: entrant.code, id: entrant.id },
    "last",
    directory,
  );
}

export interface OddsLine {
  entrant: OddsEntrant;
  color: string;
  /** The second driver of a team shares its colour and is dashed. */
  dashed: boolean;
}

/** Entrants who reached 10 % at any round, the highest peak first. */
export function contenders(rounds: readonly OddsRound[], kind: OddsKind): OddsLine[] {
  const peaks = new Map<string, { entrant: OddsEntrant; peak: number }>();
  for (const { odds } of rounds) {
    for (const { entrant, pct } of odds) {
      const seen = peaks.get(entrant.id);
      peaks.set(entrant.id, { entrant, peak: Math.max(seen?.peak ?? 0, pct) });
    }
  }
  const entrants = [...peaks.values()]
    .filter(({ peak }) => peak >= CONTENDER_PCT)
    .sort((a, b) => b.peak - a.peak)
    .map(({ entrant }) => entrant);
  return driverLineStyles(entrants, (entrant) => (kind === "drivers" ? entrant.team_id : null)).map(
    ({ entry: entrant, dashed }, index) => ({
      entrant,
      color: kind === "drivers" && index >= MAX_DRIVER_COLOURS ? rc.dim : entrantColor(entrant, kind),
      dashed,
    }),
  );
}

/** One chart row per round: the round, its code, and each line's chance (0 when not listed). */
export function chartRows(
  rounds: readonly OddsRound[],
  lines: readonly OddsLine[],
): Array<Record<string, number | string>> {
  return rounds.map((r) => ({
    round: r.round,
    code: r.code,
    ...Object.fromEntries(
      lines.map(({ entrant }) => [entrant.id, r.odds.find((row) => row.entrant.id === entrant.id)?.pct ?? 0]),
    ),
  }));
}

/** The finding, from the latest round: since when the favourite has led, or their chance while open. */
export function oddsTitle(response: TitleOddsResponse, directory?: NameDirectory): string | null {
  const latest = response.rounds.at(-1)?.odds[0];
  if (!latest) return null;
  const who = entrantLabel(latest.entrant, response.kind, directory);
  if (!response.decided) return `${who} ${formatPct(latest.pct, false)} after round ${response.rounds.at(-1)?.round}`;
  const broken = response.rounds.findLast((r) => r.odds[0]?.entrant.id !== latest.entrant.id);
  const from = response.rounds.find((r) => r.round > (broken?.round ?? 0));
  return `${who} favourite from round ${from?.round}, decided in round ${response.decided.round}`;
}

export interface RoundSummary {
  rows: OddsRow[];
  /** How many chances are left out for being under 0.5 %. */
  rest: number;
  leader: OddsRow | undefined;
}

/** What the side panel shows for a round. A decided round lists everyone it carries. */
export function roundSummary(round: OddsRound, decided: boolean): RoundSummary {
  const rows = decided ? round.odds : round.odds.filter((row) => row.pct >= LISTED_PCT);
  return { rows, rest: round.odds.length - rows.length, leader: round.odds[0] };
}

/** The round index a chart hover reports, or null when it is off the plot. */
export function roundIndexOf(state: { activeTooltipIndex?: number | string | null }): number | null {
  const index = Number(state.activeTooltipIndex ?? Number.NaN);
  return Number.isInteger(index) ? index : null;
}
