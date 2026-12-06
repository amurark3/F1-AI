import type {
  Award,
  GridResult,
  GridRound,
  ReviewDriver,
  SeasonAwards,
  SeasonResultsGrid,
  TeammateBattle,
} from "@/app/lib/server/champions";

export type FigureTone = "gold" | "gain" | "ink";

/** The award's figure as printed: wins in gold, places gained signed and in gain green. */
export function awardFigure(award: Award): { text: string; tone: FigureTone } {
  if (award.id === "places_gained") return { text: `+${award.value}`, tone: "gain" };
  if (award.id === "average_finish") return { text: award.value.toFixed(1), tone: "ink" };
  return { text: String(award.value), tone: award.id === "wins" ? "gold" : "ink" };
}

/** "of {rounds_run}" arrives with the count filled in or not; either reads "of 22". */
export function awardUnit(award: Award, roundsRun: number): string {
  return award.unit.replace("{rounds_run}", String(roundsRun));
}

const SHOWN_WINNERS = 3;

/** Ties are shared: the first three are named, the rest counted. */
export function visibleWinners(winners: readonly ReviewDriver[]): { shown: ReviewDriver[]; more: number } {
  return { shown: winners.slice(0, SHOWN_WINNERS), more: Math.max(0, winners.length - SHOWN_WINNERS) };
}

/** "Next: RUS 4": the best figure below the winners'. */
export function nextLine(award: Award): string | null {
  if (!award.next) return null;
  const { driver, value } = award.next;
  const who = driver.code ?? driver.last_name ?? driver.name;
  return `Next: ${who} ${awardFigure({ ...award, value }).text.replace(/^\+/, "")}`;
}

export function awardsAside(d: Pick<SeasonAwards, "provisional" | "rounds_run" | "rounds_total">): string {
  return d.provisional
    ? `After ${d.rounds_run} of ${d.rounds_total} Grands Prix. Provisional until the last round is classified. Ties are shared.`
    : `Computed from all ${d.rounds_total} Grands Prix. Ties are shared.`;
}

export type CellKind = "p1" | "p2" | "p3" | "points" | "nopoints" | "unclassified" | "absent" | "unrun";

const PODIUM: Record<number, CellKind> = { 1: "p1", 2: "p2", 3: "p3" };

const STATES: Record<string, string> = {
  DNF: "did not finish",
  DNS: "did not start",
  DSQ: "disqualified",
  NC: "not classified",
};

/** One grid cell: how it is drawn, what it prints and what a screen reader hears. Never a number for an unclassified result. */
export function cellModel(
  round: GridRound,
  result: GridResult | undefined,
): { kind: CellKind; text: string; label: string } {
  const prefix = `Round ${round.round}, ${round.name}: `;
  if (!round.run) return { kind: "unrun", text: "", label: `${prefix}still to run` };
  if (!result) return { kind: "absent", text: "·", label: `${prefix}did not take part` };
  if (result.position === null) {
    return { kind: "unclassified", text: result.text, label: `${prefix}${STATES[result.text] ?? result.text}` };
  }
  const kind = PODIUM[result.position] ?? (result.points > 0 ? "points" : "nopoints");
  return { kind, text: String(result.position), label: `${prefix}P${result.position}` };
}

/** "Antonelli won 10 of 22 so far": the leader's wins in the rounds run. Null with nothing to say. */
export function gridTitle(d: SeasonResultsGrid): string | null {
  const leader = d.drivers[0];
  if (!leader || d.rounds_run === 0) return null;
  const wins = leader.results.filter((r) => r.position === 1).length;
  const who = leader.driver.last_name ?? leader.driver.name;
  return `${who} won ${wins} of ${d.rounds_run}${d.provisional ? " so far" : ""}`;
}

/** Flex weights for a head-to-head split bar; a zero side keeps a sliver so its label stays visible. */
export function splitFlex([a, b]: readonly [number, number]): { a: number; b: number; lead: "a" | "b" | "tie" } {
  const floor = (n: number) => (n > 0 ? n : 0.001);
  let lead: "a" | "b" | "tie" = "tie";
  if (a > b) lead = "a";
  else if (b > a) lead = "b";
  return { a: floor(a), b: floor(b), lead };
}

/** The payloads carry constructor ids only ("red-bull"); this spells one for display and the livery lookup. */
export function teamLabelFromId(id: string | null): string {
  return (id ?? "")
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function matesFootnote(teams: ReadonlyArray<Pick<TeammateBattle, "team_id" | "others">>): string | null {
  const names = teams.filter((t) => t.others.length > 0).map((t) => teamLabelFromId(t.team_id));
  if (names.length === 0) return null;
  return `${names.join(", ")} used more than two drivers: each card compares the pair that raced together most. Stand-ins appear in the grid above.`;
}
