/**
 * The Command Center's glance boards: one tile per screen, each led by a figure
 * read from that screen's own data. Pure functions; the boards render them.
 */
import { grandPrixHref, type GrandPrixTab } from "@/app/lib/entityLinks";
import type { StatsResponse, TitleEntry } from "@/app/lib/server/champions";
import { driverLabel } from "@/app/ui/names/names";

import { HUB_TABS } from "../grand-prix/hubNavigation";
import { formatPoints } from "../weekend/weekendModel";

import type { HeroFact } from "../champions/championsModel";
import type { RaceEvent } from "../components/CommandCenterPanels";
import type { RaceResultsResponse, ResultRow } from "../grand-prix/resultsModel";
import type { DriverRef, PowerUnitsResponse } from "../power-units/powerUnitsModel";
import type { ChampionshipStakes, Contender } from "../weekend/weekendTypes";

export interface HubTabLink {
  key: GrandPrixTab;
  label: string;
  href: string;
  /** What the tab holds, or, while locked, when it opens. */
  hint: string;
  locked: boolean;
}

const HINTS: Record<GrandPrixTab, string> = {
  weekend: "Circuit, tyres and schedule",
  sessions: "Timetable and classifications",
  grid: "Starting grid and penalties",
  results: "Official classification",
  stints: "Tyre stints, car by car",
  predictions: "The model's running order",
};

/** The sessions whose start can first fill a tab: the hub's own lock rules, read off the clock. */
const OPENED_BY: Partial<Record<GrandPrixTab, readonly string[]>> = {
  grid: ["Qualifying", "Sprint Qualifying", "Sprint Shootout"],
  results: ["Sprint", "Race"],
  stints: ["Race"],
};

const RACES = new Set(["Sprint", "Race"]);

function localWeekday(iso: string): string {
  return new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(new Date(iso));
}

/** "the race", "the sprint", "qualifying", "sprint qualifying". */
function afterWhat(session: string): string {
  return RACES.has(session) ? `the ${session.toLowerCase()}` : session.toLowerCase();
}

function firstOf(
  sessions: Record<string, string>,
  names: readonly string[],
): { name: string; startsAt: string } | null {
  const timed = names
    .filter((name) => sessions[name])
    .map((name) => ({ name, startsAt: sessions[name] }))
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  return timed[0] ?? null;
}

/**
 * The hub's tabs for this round. A tab is locked until the session that fills it
 * has started; an unknown clock (the server render) or a finished weekend locks
 * nothing, and the hub keeps its own locks for data that is late.
 */
export function hubTabLinks(
  race: RaceEvent,
  nowMs: number | null,
  weekday: (iso: string) => string = localWeekday,
): HubTabLink[] {
  const now = race.status === "completed" ? null : nowMs;
  return HUB_TABS.map(({ key, label }) => {
    const names = OPENED_BY[key];
    const opener = now !== null && names ? pendingOpener(race.sessions, names, now) : null;
    return {
      key,
      label,
      href: grandPrixHref(race.round, key),
      locked: opener !== null,
      hint: opener ? `After ${afterWhat(opener.name)} · ${weekday(opener.startsAt)}` : HINTS[key],
    };
  });
}

/** The first of these sessions, while it has yet to start. */
function pendingOpener(
  sessions: Record<string, string>,
  names: readonly string[],
  now: number,
): { name: string; startsAt: string } | null {
  const first = firstOf(sessions, names);
  return first && now < Date.parse(first.startsAt) ? first : null;
}

/** The newest round whose race has been run: this one once it is complete, else the one before. */
export function lastRaceRound(race: RaceEvent | null | undefined): number | null {
  if (!race) return null;
  if (race.status === "completed") return race.round;
  return race.round > 1 ? race.round - 1 : null;
}

/** The race's top three classified finishers, in order; empty before a classification. */
export function podiumOf(results: RaceResultsResponse | undefined): ResultRow[] {
  const rows = results?.race?.classification ?? [];
  return [1, 2, 3]
    .map((place) => rows.find((row) => row.position === place))
    .filter((row): row is ResultRow => row !== undefined);
}

const SECONDS_GAP = /^\+(\d+\.\d+)$/;

/** "31.476 s" from the runner-up's gap; null when it was lapped or is missing. */
export function winningMargin(podium: readonly ResultRow[]): string | null {
  const seconds = SECONDS_GAP.exec(podium[1]?.gap ?? "")?.[1];
  return seconds ? `${seconds} s` : null;
}

export interface DriversFigure {
  points: number;
  decided: boolean;
  leader: Contender;
  rival: Contender | null;
}

/** The drivers' table: the leader's points, whether the title is settled, and who is second. */
export function driversFigure(stakes: ChampionshipStakes | undefined): DriversFigure | null {
  const table = stakes?.drivers;
  if (!table) return null;
  return {
    points: table.leader.points,
    decided: table.decided,
    leader: table.leader,
    rival: table.contenders.find((row) => row.position === 2) ?? null,
  };
}

export interface ConstructorsFigure {
  points: number;
  decided: boolean;
  leader: string;
  sub: string;
}

/** The constructors' table: the leader's points and its margin over second. */
export function constructorsFigure(stakes: ChampionshipStakes | undefined): ConstructorsFigure | null {
  const table = stakes?.constructors;
  if (!table) return null;
  const rival = table.contenders.find((row) => row.position === 2);
  return {
    points: table.leader.points,
    decided: table.decided,
    leader: table.leader.name,
    sub: rival ? `${formatPoints(rival.gap)} pts clear of ${rival.name}` : "Leads unopposed",
  };
}

const ENGINE = "ICE";

export interface EngineCount {
  driver: DriverRef;
  used: number;
  allowance: number | null;
}

/** The car that has fitted the most engines this season, against the allocation. */
export function mostEngines(data: PowerUnitsResponse): EngineCount | null {
  const counts = data.cars.flatMap((car) =>
    car.elements
      .filter((element) => element.code === ENGINE)
      .map((element) => ({ driver: car.driver, used: element.used, allowance: element.allowance })),
  );
  return counts.reduce<EngineCount | null>((most, count) => (most && most.used >= count.used ? most : count), null);
}

const NAMES = new Intl.ListFormat("en", { type: "conjunction" });

function record(entries: readonly TitleEntry[], what: string, name: (entry: TitleEntry) => string): HeroFact[] {
  const top = entries[0]?.titles;
  if (top === undefined) return [];
  const holders = entries.filter((entry) => entry.titles === top).map(name);
  return [{ value: String(top), caption: `Most ${what} titles · ${NAMES.format(holders)}` }];
}

/** The all-time title records, drivers then constructors. */
export function titleRecords(stats: StatsResponse): HeroFact[] {
  return [
    ...record(stats.most_driver_titles ?? [], "drivers'", (entry) =>
      driverLabel({ name: entry.name, lastName: entry.last_name }, "last"),
    ),
    ...record(stats.most_constructor_titles ?? [], "constructors'", (entry) => entry.name),
  ];
}
