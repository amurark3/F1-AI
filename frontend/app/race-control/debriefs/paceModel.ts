/** Wording and rows for the corrected race pace and the Saturday-vs-Sunday charts. */

import { getTeamColor } from "@/app/lib/teamColors";
import { driverLabel, type NameDirectory } from "@/app/ui/names/names";
import type { SlopeItem } from "@/app/ui/SlopeChart";

import type { DebriefRow, DebriefSummary, PaceDriver, PaceFinish, RacePace } from "./debriefTypes";

/** A ranked driver with the identity the pace payload leaves to the classification. */
export interface PaceRow {
  driver: PaceDriver;
  /** The classification's row for the car; null when the classification does not list it. */
  car: DebriefRow | null;
  color: string;
}

const FINISH_WORDS: Record<PaceFinish["status"], string> = {
  finished: "Finished",
  dnf: "DNF",
  dsq: "DSQ",
  dns: "DNS",
  nc: "NC",
};

const FINISH_VERBS: Record<PaceFinish["status"], string> = {
  finished: "was classified",
  dnf: "did not finish",
  dsq: "was disqualified",
  dns: "did not start",
  nc: "was not classified",
};

/** "finished P2" or the special state; null when the classification has no word on the car. */
export function finishText(finish: PaceFinish | null): string | null {
  if (finish === null) return null;
  return finish.position === null ? FINISH_WORDS[finish.status] : `finished P${finish.position}`;
}

export function paceRows(pace: RacePace, summary: DebriefSummary): PaceRow[] {
  return pace.drivers.map((driver) => {
    const car = summary.classification.find((row) => row.driver_code === driver.driver_code) ?? null;
    return { driver, car, color: getTeamColor(car?.team ?? "") };
  });
}

function surname(row: PaceRow, directory?: NameDirectory): string {
  const { driver, car } = row;
  return driverLabel({ name: car?.driver_name ?? driver.driver_code, code: driver.driver_code }, "last", directory);
}

function tail(finish: PaceFinish | null): string {
  if (finish === null) return "";
  return ` — and ${finish.position === null ? FINISH_VERBS[finish.status] : `finished P${finish.position}`}`;
}

/** The fastest car, its margin to the next, and what it did on Sunday; null with no ranked driver. */
export function paceTitle(rows: readonly PaceRow[], directory?: NameDirectory): string | null {
  const [fastest, second] = rows;
  if (!fastest) return null;
  const who = surname(fastest, directory);
  const margin = second ? `, by ${second.driver.corrected_s.toFixed(2)} s a lap` : "";
  const { finish } = fastest.driver;
  if (finish?.position === 1) return `${who} won with the fastest race car${margin}`;
  return `${who} had the fastest race car${margin}${tail(finish)}`;
}

function gapText(gap: number): string {
  return gap === 0 ? "fastest" : `+${gap.toFixed(2)}%`;
}

/** Cars with both a qualifying lap and a pace, qualifying rank against race-pace rank. */
export function satSunItems(pace: RacePace, rows: readonly PaceRow[]): SlopeItem[] {
  return rows.flatMap(({ driver, car, color }, index) => {
    if (driver.quali === null) return [];
    const moved = driver.quali.rank !== index + 1;
    return [
      {
        id: driver.driver_code,
        label: driver.driver_code,
        name: car?.driver_name,
        start: driver.quali.rank,
        end: index + 1,
        color,
        highlight: moved,
        startText: `P${driver.quali.rank} ${gapText(driver.quali.gap_pct)}`,
        endText: `P${index + 1} ${gapText(pace.race_gap_pct[driver.driver_code] ?? 0)}`,
      },
    ];
  });
}

/** The biggest rank gain from Saturday to Sunday, or "held" when nobody gained. */
export function satSunTitle(rows: readonly PaceRow[], directory?: NameDirectory): string {
  const climbs = rows
    .map((row, index) => ({ row, from: row.driver.quali?.rank ?? 0, to: index + 1 }))
    .filter((climb) => climb.from > climb.to)
    .sort((a, b) => b.from - b.to - (a.from - a.to));
  const best = climbs[0];
  if (!best) return "Saturday's order held on Sunday";
  return `${surname(best.row, directory)}: P${best.from} on Saturday pace, P${best.to} on Sunday`;
}

/** The Command Center card's two lines: the fastest car, and its margin, Saturday rank and finish. */
export function paceGlance(
  rows: readonly PaceRow[],
  directory?: NameDirectory,
): { title: string; detail: string } | null {
  const [fastest, second] = rows;
  if (!fastest) return null;
  const { quali, finish } = fastest.driver;
  const parts = [
    second ? `${second.driver.corrected_s.toFixed(2)} s a lap clear of ${surname(second, directory)}` : null,
    quali ? `P${quali.rank} in qualifying, P1 on race pace` : null,
    finishText(finish),
  ];
  return {
    title: `Fastest race car: ${surname(fastest, directory)}`,
    detail: parts.filter((part) => part !== null).join(" · "),
  };
}
