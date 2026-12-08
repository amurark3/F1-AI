import { describe, expect, it } from "vitest";

import { f1, rc } from "@/app/ui/tokens";

import { colourDistance } from "./colourDistance";
import { getTeamColor, NEUTRAL_TEAM_COLOR } from "./teamColors";

const GRID = [
  "Red Bull",
  "Mercedes",
  "Ferrari",
  "McLaren",
  "Aston Martin",
  "Alpine",
  "Williams",
  "Racing Bulls",
  "Haas",
  "Audi",
  "Cadillac",
];

describe("team palette", () => {
  it.each(GRID)("keeps %s distinct from the rest of the grid, brand red and white", (team) => {
    const colour = getTeamColor(team);
    expect(colour).not.toBe(NEUTRAL_TEAM_COLOR);
    const others = GRID.filter((name) => name !== team).map((name) => getTeamColor(name));
    // Ferrari keeps its real red beside the brand red (user, 2026-12-07); codes and dashes carry identity.
    const marks = team === "Ferrari" ? [rc.ink] : [f1.red, rc.ink];
    for (const other of [...others, ...marks]) {
      expect(colourDistance(colour, other), `${colour} and ${other}`).toBeGreaterThanOrEqual(0.11);
    }
  });

  it("gives driver B's fallback a colour no team wears", () => {
    for (const team of GRID)
      expect(colourDistance(rc.comparison, getTeamColor(team)), team).toBeGreaterThanOrEqual(0.11);
  });

  it("keeps unknown teams neutral and resolves aliases", () => {
    expect(getTeamColor("")).toBe(NEUTRAL_TEAM_COLOR);
    expect(getTeamColor("Tyrrell")).toBe(NEUTRAL_TEAM_COLOR);
    expect(getTeamColor("Cadillac Formula 1 Team")).toBe(getTeamColor("Cadillac F1 Team"));
    expect(getTeamColor("Visa Cash App RB")).toBe(getTeamColor("Racing Bulls"));
  });
});
