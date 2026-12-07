/**
 * Wording and shape of the title-odds what-if, kept apart from the markup so it is tested directly.
 * The response follows `docs/plans/season-and-beyond/PLAN.md`, Feature 2C.
 */

import type { NameDirectory } from "@/app/ui/names/names";

import { entrantLabel, formatPct, type OddsEntrant, type OddsKind, type OddsRound } from "./titleOddsModel";

export interface WhatIfRow {
  entrant: OddsEntrant;
  before: number;
  after: number;
}

export interface WhatIfResponse {
  year: number;
  kind: OddsKind;
  available: boolean;
  /** Why there is no what-if (a decided title), in plain words, when `available` is false. */
  reason: string | null;
  after_round: number;
  at: { round: number; code: string; name: string; sprint: boolean } | null;
  /** The fixed result: `finish` is "P1"…"PN" or "DNF". */
  fixed: { driver: OddsEntrant; finish: string } | null;
  /** The drivers selectable for the round, in championship order. */
  field: OddsEntrant[];
  rows: WhatIfRow[];
  /** What really happened; null until the round has been run. `driver_result` is the fixed driver's own. */
  actual: { result: string; driver_result: string; odds: Array<{ entrant: OddsEntrant; pct: number }> } | null;
  simulations: number;
}

/** Retiring is `dnf` in the request, "DNF" in the response. */
export const DNF = "dnf";

export interface WhatIfQuery {
  year: number;
  kind: OddsKind;
  afterRound: number;
  driver: string;
  /** "1" to the field's size, or `dnf`. */
  finish: string;
}

export function whatIfPath({ year, kind, afterRound, driver, finish }: WhatIfQuery): string {
  const query = new URLSearchParams({ kind, after_round: String(afterRound), driver, finish });
  return `/api/standings/${year}/title-odds/what-if?${query}`;
}

/** The finishes to pick from: P1 to the field's last place, then a retirement. */
export function finishOptions(fieldSize: number): Array<{ value: string; label: string }> {
  return [
    ...Array.from({ length: fieldSize }, (_, i) => ({ value: String(i + 1), label: `P${i + 1}` })),
    { value: DNF, label: "DNF" },
  ];
}

/** The driver the what-if opens on: the selected round's second-placed contender, or the only one. */
export function defaultDriverId(round: OddsRound | undefined): string | null {
  return (round?.odds[1] ?? round?.odds[0])?.entrant.id ?? null;
}

/** The change in percentage points, to the one decimal the table shows (never "-0"). */
export function oddsChange(row: Pick<WhatIfRow, "before" | "after">): number {
  return Math.round((row.after - row.before) * 10) / 10 || 0;
}

/** A finish in a sentence: "won round 10", "retired in round 10", "finished P3 in round 10". */
function finishClause(finish: string, round: number): string {
  if (finish === "P1") return `won round ${round}`;
  if (finish === "DNF") return `retired in round ${round}`;
  return `finished ${finish} in round ${round}`;
}

export interface WhatIfScenario {
  /** "If Hamilton won round 10, the Belgian Grand Prix": the result tested, from the data. */
  title: string;
  /** The round the result is fixed in. */
  round: number;
  sprint: boolean;
}

/** The scenario a response describes; null when there is none (a decided title). */
export function whatIfScenario(data: WhatIfResponse, directory?: NameDirectory): WhatIfScenario | null {
  if (!data.available || !data.fixed || !data.at) return null;
  const { driver, finish } = data.fixed;
  const { round, name, sprint } = data.at;
  const who = entrantLabel(driver, "drivers", directory);
  return { title: `If ${who} ${finishClause(finish, round)}, the ${name}`, round, sprint };
}

const ACTUAL_LISTED = 3;

/** What really happened, once the round has been run: the driver's result and the odds it left. */
export function actualLine(data: WhatIfResponse, directory?: NameDirectory): string | null {
  const { actual, fixed, at } = data;
  if (!actual || !fixed || !at) return null;
  const who = entrantLabel(fixed.driver, "drivers", directory);
  const did = actual.driver_result === "DNF" ? "retired" : `finished ${actual.driver_result}`;
  const top = [...actual.odds].sort((a, b) => b.pct - a.pct).slice(0, ACTUAL_LISTED);
  const odds = top.map((row) => `${entrantLabel(row.entrant, data.kind, directory)} ${formatPct(row.pct, true)}`);
  const after = odds.length > 0 ? `, and the odds after it were ${odds.join(", ")}` : "";
  return `What actually happened: ${who} ${did} in round ${at.round}${after}.`;
}
