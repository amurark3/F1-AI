import type { ReviewDriver, SeasonAwards, SeasonResultsGrid, SeasonTeammates } from "@/app/lib/server/champions";

/**
 * Hand-built season-review payloads in the shape of the contract
 * (season-and-beyond plan, Feature 1: `git show 122138e:docs/plans/season-and-beyond/PLAN.md`), for a provisional 2026:
 * 3 of 4 rounds run, one driver who missed a round, one retirement.
 */
const driver = (id: string, name: string, code: string, team: string): ReviewDriver => ({
  team_name: team === "mercedes" ? "Mercedes" : "Red Bull",
  driver_id: id,
  name,
  last_name: name.split(" ")[1],
  code,
  team_id: team,
});

export const ANT = driver("kimi-antonelli", "Kimi Antonelli", "ANT", "mercedes");
export const RUS = driver("george-russell", "George Russell", "RUS", "mercedes");
export const VER = driver("max-verstappen", "Max Verstappen", "VER", "red-bull");
export const HAD = driver("isack-hadjar", "Isack Hadjar", "HAD", "red-bull");
export const LAW = driver("liam-lawson", "Liam Lawson", "LAW", "red-bull");

export const SEASON_AWARDS: SeasonAwards = {
  year: 2026,
  rounds_run: 3,
  rounds_total: 4,
  provisional: true,
  awards: [
    {
      id: "wins",
      label: "Most wins",
      value: 2,
      unit: "wins",
      winners: [ANT],
      next: { driver: RUS, value: 1 },
      note: null,
    },
    {
      id: "poles",
      label: "Most pole positions",
      value: 1,
      unit: "poles",
      winners: [ANT, RUS, VER, HAD],
      next: null,
      note: null,
    },
    {
      id: "points_finishes",
      label: "Points in most races",
      value: 3,
      unit: "of 3",
      winners: [ANT],
      next: null,
      note: null,
    },
    {
      id: "places_gained",
      label: "Most places gained",
      value: 9,
      unit: "places",
      winners: [VER],
      next: { driver: ANT, value: 4 },
      note: "grid to flag · classified finishes from a grid slot",
    },
    {
      id: "average_finish",
      label: "Best average finish",
      value: 1.3,
      unit: "avg",
      winners: [ANT],
      next: null,
      note: null,
    },
  ],
};

export const SEASON_GRID: SeasonResultsGrid = {
  year: 2026,
  rounds_run: 3,
  rounds_total: 4,
  provisional: true,
  rounds: [
    { round: 1, code: "AUS", name: "Australian Grand Prix", run: true },
    { round: 2, code: "CHN", name: "Chinese Grand Prix", run: true },
    { round: 3, code: "JPN", name: "Japanese Grand Prix", run: true },
    { round: 4, code: "ABD", name: "Abu Dhabi Grand Prix", run: false },
  ],
  drivers: [
    {
      driver: ANT,
      position: 1,
      points: 61,
      results: [
        { round: 1, position: 2, text: "2", points: 18, team_id: "mercedes" },
        { round: 2, position: 1, text: "1", points: 25, team_id: "mercedes" },
        { round: 3, position: 1, text: "1", points: 25, team_id: "mercedes" },
      ],
    },
    {
      driver: RUS,
      position: 2,
      points: 40,
      results: [
        { round: 1, position: 1, text: "1", points: 25, team_id: "mercedes" },
        { round: 2, position: null, text: "DNF", points: 0, team_id: "mercedes" },
        { round: 3, position: 3, text: "3", points: 15, team_id: "mercedes" },
      ],
    },
    {
      driver: VER,
      position: 3,
      points: 8,
      results: [
        { round: 1, position: 12, text: "12", points: 0, team_id: "red-bull" },
        { round: 3, position: 7, text: "7", points: 6, team_id: "red-bull" },
      ],
    },
  ],
};

export const SEASON_TEAMMATES: SeasonTeammates = {
  year: 2026,
  provisional: true,
  teams: [
    {
      team_id: "mercedes",
      team_name: "Mercedes",
      position: 1,
      shared_races: 3,
      drivers: [ANT, RUS],
      qualifying: [2, 1],
      race: [2, 0],
      points: [61, 40],
      championship: [1, 2],
      wins: [2, 0],
      podiums: [3, 2],
      poles: [1, 2],
      others: [],
    },
    {
      team_id: "red-bull",
      team_name: "Red Bull",
      position: 2,
      shared_races: 2,
      drivers: [VER, HAD],
      qualifying: [0, 0],
      race: [1, 1],
      points: [8, 2],
      championship: [7, null],
      wins: [0, 0],
      podiums: [0, 0],
      poles: [0, 0],
      others: [LAW],
    },
  ],
};
