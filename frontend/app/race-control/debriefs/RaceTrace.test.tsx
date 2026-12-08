import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useServerStatus, type ServerState } from "@/app/hooks/useServerStatus";
import { DIRECTORY_2026 } from "@/test/fixtures";
import { DEBRIEF_R19 } from "@/test/fixtures/debrief";
import { apiUrl, server } from "@/test/msw/server";
import { renderWithProviders } from "@/test/render";

import { RaceTrace } from "./RaceTrace";

vi.mock("@/app/hooks/useServerStatus", () => ({ useServerStatus: vi.fn() }));

const LAPS = DEBRIEF_R19.laps;

describe("RaceTrace", () => {
  beforeEach(() => {
    vi.mocked(useServerStatus).mockReturnValue({ status: "ready" } as ServerState);
    server.use(http.get(apiUrl("/api/profiles/:year/directory"), () => HttpResponse.json(DIRECTORY_2026)));
  });

  it("titles the neutralisations and draws five lines, the bands and the red flag", () => {
    const { container } = renderWithProviders(<RaceTrace year={2026} laps={LAPS} round={19} />);

    expect(
      screen.getByRole("heading", { name: "A VSC, 2 Safety Cars and a red flag after lap 45" }),
    ).toBeInTheDocument();
    expect(container.querySelectorAll("svg path")).toHaveLength(5);
    expect(container.querySelectorAll("svg rect")).toHaveLength(3);
    expect(screen.getByText("RED FLAG · L45")).toBeInTheDocument();
    expect(screen.getByText("Gap to the leader at each line crossing, top five · capped at 30 s")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Replay this race lap by lap →" })).toHaveAttribute(
      "href",
      "/race-control/rewind?round=19&year=2026",
    );
  });

  it("keys the legend to the podium, the rest and the neutralisations", async () => {
    renderWithProviders(<RaceTrace year={2026} laps={LAPS} round={19} />);

    const legend = screen.getByRole("list", { name: "Race trace" });
    expect(await within(legend).findByText("Verstappen")).toBeInTheDocument();
    expect(within(legend).getByText("Leclerc, Norris")).toBeInTheDocument();
    expect(within(legend).getByText("VSC / Safety Car")).toBeInTheDocument();
    expect(within(legend).getByText("Red flag")).toBeInTheDocument();
  });

  it("shows the second podium teammate dashed in both the plot and the legend", () => {
    const laps = { ...LAPS, drivers: LAPS.drivers.map((driver) => ({ ...driver, team: "McLaren" })) };
    const { container } = renderWithProviders(<RaceTrace year={2026} laps={laps} round={19} />);
    expect(container.querySelectorAll('path[stroke-dasharray="6 4"]')).toHaveLength(2);
    expect(screen.getByRole("list", { name: "Race trace" })).toHaveTextContent("(dashed)");
  });

  it("gives the same numbers as a table for a screen reader", () => {
    renderWithProviders(<RaceTrace year={2026} laps={LAPS} round={19} />);

    const table = screen.getByRole("table");
    expect(within(table).getByRole("row", { name: /^VER/ })).toBeInTheDocument();
    expect(within(table).getAllByRole("columnheader")).toHaveLength(72);
  });

  it("is quiet about neutralisations a race did not have, and marks a missing gap", () => {
    const [first, ...others] = LAPS.trace;
    const laps = {
      ...LAPS,
      neutralisations: [],
      trace: [{ ...first, gaps: first.gaps.map(() => null) }, ...others.slice(0, 1)],
    };
    renderWithProviders(<RaceTrace year={2026} laps={laps} round={19} />);

    expect(screen.getByRole("heading", { name: "No Safety Car, VSC or red flag" })).toBeInTheDocument();
    expect(screen.queryByText("VSC / Safety Car")).not.toBeInTheDocument();
    expect(screen.queryByText("Red flag")).not.toBeInTheDocument();
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });

  it("names a driver the entry list lacks by its code", () => {
    renderWithProviders(<RaceTrace year={2026} laps={{ ...LAPS, drivers: [] }} round={19} />);

    expect(screen.getByRole("list", { name: "Race trace" })).toHaveTextContent("VER");
  });

  it("gives the reason when there is no trace", () => {
    renderWithProviders(
      <RaceTrace year={2026} laps={{ ...LAPS, available: false, reason: "No laps yet." }} round={19} />,
    );
    expect(screen.getByText("No laps yet.")).toBeInTheDocument();
  });

  it("says so when the trace is empty without a reason", () => {
    renderWithProviders(<RaceTrace year={2026} laps={{ ...LAPS, trace: [], reason: null }} round={19} />);
    expect(screen.getByText("No race trace for this race.")).toBeInTheDocument();
  });
});
