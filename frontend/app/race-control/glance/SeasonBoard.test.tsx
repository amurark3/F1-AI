import { screen } from "@testing-library/react";
import { http, HttpResponse, type JsonBodyType } from "msw";
import { describe, expect, it } from "vitest";

import { DIRECTORY_2026, OVERVIEW_SEGMENTS_2026, POWER_UNITS_2026, TEAMS_2026 } from "@/test/fixtures";
import { apiUrl, server } from "@/test/msw/server";
import { renderWithProviders } from "@/test/render";

import { SeasonBoard } from "./SeasonBoard";

import type { OverviewShell } from "../components/CommandCenterPanels";

const SHELL = OVERVIEW_SEGMENTS_2026.shell as unknown as OverviewShell;
const STAKES = SHELL.stakes!;
function serve(
  powerUnits: JsonBodyType = POWER_UNITS_2026 as JsonBodyType,
  teams: JsonBodyType = TEAMS_2026 as JsonBodyType,
) {
  server.use(
    http.get(apiUrl("/api/race-control/teams/2026"), () => HttpResponse.json(teams)),
    http.get(apiUrl("/api/profiles/:year/directory"), () => HttpResponse.json(DIRECTORY_2026)),
    http.get(apiUrl("/api/race-control/power-units/2026"), () => HttpResponse.json(powerUnits)),
  );
}

const tile = (name: RegExp) => screen.getByRole("link", { name });

describe("SeasonBoard", () => {
  it("leads each season screen with its headline number", async () => {
    serve();
    renderWithProviders(<SeasonBoard year={2026} shell={SHELL} />);

    const drivers = tile(/Drivers' standings/);
    expect(drivers).toHaveAttribute("href", "/race-control/standings");
    expect(drivers).toHaveTextContent("380pts");
    expect(drivers).toHaveTextContent(/Antonelli, champion/);
    expect(drivers).toHaveTextContent(/Verstappen P2 on 261 · after round 19 · confirmed/);

    expect(tile(/Constructors/)).toHaveTextContent(/630ptsMercedes lead.*126 pts clear of Ferrari/);
    expect(tile(/Constructors/)).toHaveAttribute("href", "/race-control/standings?table=constructors");
    expect(tile(/Teams & drivers/)).toHaveAttribute("href", "/race-control/constructors");
    expect(await screen.findByText(/drivers in the standings/)).toBeInTheDocument();
    expect(tile(/Teams & drivers/)).toHaveTextContent(
      new RegExp(`${TEAMS_2026.teams.length}teamsLine-ups.*${TEAMS_2026.drivers!.length} drivers in the standings`),
    );

    const engines = tile(/Power units/);
    expect(engines).toHaveAttribute("href", "/race-control/power-units");
    expect(await screen.findByText(/most:/)).toBeInTheDocument();
    expect(engines).toHaveTextContent(/15of 22Over on engines/);
    expect(engines).toHaveTextContent(/Cars past the 4-engine allocation · most: Hadjar, 8 fitted/);
  });

  it("names a settled constructors' title and a leading driver", () => {
    serve();
    const open = { ...STAKES.drivers!, decided: false };
    const settled = { ...STAKES.constructors!, decided: true };
    renderWithProviders(
      <SeasonBoard year={2026} shell={{ ...SHELL, stakes: { ...STAKES, drivers: open, constructors: settled } }} />,
    );
    expect(tile(/Drivers' standings/)).toHaveTextContent(/Antonelli leads/);
    expect(tile(/Constructors/)).toHaveTextContent("Mercedes, champions");
  });

  it("drops the separator when only one side of the caption is known", () => {
    serve();
    const alone = { ...STAKES.drivers!, contenders: STAKES.drivers!.contenders.slice(0, 1) };
    renderWithProviders(<SeasonBoard year={2026} shell={{ ...SHELL, stakes: { ...STAKES, drivers: alone } }} />);
    expect(tile(/Drivers' standings/)).toHaveTextContent(/champion→after round 19 · confirmed$/);
  });

  it("says what each screen holds before its data arrives, or without it", () => {
    serve(
      { ...POWER_UNITS_2026, available: false } as JsonBodyType,
      { ...TEAMS_2026, drivers: undefined } as JsonBodyType,
    );
    renderWithProviders(<SeasonBoard year={2026} shell={undefined} />);
    expect(tile(/Drivers' standings/)).toHaveTextContent("Championship gaps and who can still win");
    expect(tile(/Constructors/)).toHaveTextContent("Every team's points and who can still win");
    expect(tile(/Teams & drivers/)).toHaveTextContent("Line-ups and every driver's finishes");
    expect(tile(/Power units/)).toHaveTextContent("Engine allocations and grid penalties");
  });

  it("leaves out the most-engines line when no car carries an engine count", async () => {
    serve({ ...POWER_UNITS_2026, cars: [] });
    renderWithProviders(<SeasonBoard year={2026} shell={SHELL} />);
    expect(await screen.findByText(/^Cars past/)).toBeInTheDocument();
    expect(tile(/Power units/)).not.toHaveTextContent("most:");
  });
});
