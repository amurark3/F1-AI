import type { NextSeason, NextVenue, SeasonStatus } from "@/app/lib/server/seasonStatus";

/**
 * Hand-built `GET /api/race-control/season-status` payloads in the shape of the contract
 * (docs/plans/season-and-beyond/PLAN.md, Off-season Race Control), modelled on the real
 * response of 2026-12-06: 2027 published by OpenF1 (24 rounds from Bahrain to Abu Dhabi, testing
 * in Sakhir) and, as the fallback, unpublished. The in-between dates and sprint rounds are stand-ins.
 */
const ROUNDS: ReadonlyArray<[string, string]> = [
  ["BHR", "Bahrain Grand Prix"],
  ["SAU", "Saudi Arabian Grand Prix"],
  ["AUS", "Australian Grand Prix"],
  ["JPN", "Japanese Grand Prix"],
  ["CHN", "Chinese Grand Prix"],
  ["MIA", "Miami Grand Prix"],
  ["CAN", "Canadian Grand Prix"],
  ["MCO", "Monaco Grand Prix"],
  ["BAR", "Barcelona-Catalunya Grand Prix"],
  ["AUT", "Austrian Grand Prix"],
  ["GBR", "British Grand Prix"],
  ["BEL", "Belgian Grand Prix"],
  ["HUN", "Hungarian Grand Prix"],
  ["NLD", "Dutch Grand Prix"],
  ["ITA", "Italian Grand Prix"],
  ["MAD", "Madrid Grand Prix"],
  ["AZE", "Azerbaijan Grand Prix"],
  ["SGP", "Singapore Grand Prix"],
  ["USA", "United States Grand Prix"],
  ["MEX", "Mexico City Grand Prix"],
  ["SAO", "São Paulo Grand Prix"],
  ["LAS", "Las Vegas Grand Prix"],
  ["QAT", "Qatar Grand Prix"],
  ["ABD", "Abu Dhabi Grand Prix"],
];

const SPRINTS = new Set(["CHN", "MIA", "CAN", "GBR", "NLD", "SGP"]);
const NOT_LAST_SEASON = new Set(["SAU", "MAD"]);
const FIRST_DAY = Date.UTC(2027, 2, 12);
const LAST_DAY = Date.UTC(2027, 11, 10);

/** Evenly spread from the first date to the last, as ISO days. */
const dayOf = (index: number): string =>
  new Date(FIRST_DAY + (index * (LAST_DAY - FIRST_DAY)) / (ROUNDS.length - 1)).toISOString().slice(0, 10);

const VENUES: NextVenue[] = ROUNDS.map(([code, name], index) => ({
  round: index + 1,
  code,
  name,
  date: dayOf(index),
  sprint: SPRINTS.has(code),
  flag: NOT_LAST_SEASON.has(code) ? "not_last_season" : null,
}));

const PUBLISHED: NextSeason = {
  year: 2027,
  published: true,
  source: "openf1",
  checked: ["openf1"],
  rounds: VENUES.length,
  sprints: SPRINTS.size,
  first: { round: 1, code: "BHR", name: "Bahrain Grand Prix", date: "2027-03-12", start: "2027-03-10T11:30:00Z" },
  testing: {
    name: "Pre-Season Testing",
    location: "Sakhir",
    start: "2027-02-24T04:00:00Z",
    end: "2027-02-27T04:00:00Z",
    days: 4,
  },
  venues: VENUES,
};

/** As the backend answers today, next season unpublished. */
const UNPUBLISHED: NextSeason = {
  year: 2027,
  published: false,
  source: null,
  checked: ["f1db", "jolpica"],
  rounds: 0,
  sprints: 0,
  first: null,
  testing: null,
  venues: [],
};

const STATUS = { season: 2026, complete: true, switches_at: null, switch_waits_for: null };

export const OFF_SEASON_UNPUBLISHED: SeasonStatus = { ...STATUS, mode: "off_season", next: UNPUBLISHED };
export const OFF_SEASON_PUBLISHED: SeasonStatus = {
  ...STATUS,
  mode: "off_season",
  switch_waits_for: "f1db_calendar",
  next: PUBLISHED,
};
/** The same, with the switch date set (f1db has published its calendar). */
export const OFF_SEASON_SWITCHING: SeasonStatus = {
  ...OFF_SEASON_PUBLISHED,
  switches_at: "2027-01-01T00:00:00Z",
  switch_waits_for: null,
};
/** A season under way: today's Command Center. */
export const SEASON_MODE: SeasonStatus = { ...STATUS, mode: "season", complete: false, next: PUBLISHED };
