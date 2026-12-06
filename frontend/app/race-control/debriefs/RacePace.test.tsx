import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useServerStatus, type ServerState } from "@/app/hooks/useServerStatus";
import { DIRECTORY_2026 } from "@/test/fixtures";
import { DEBRIEF_PACE_R19, DEBRIEF_R19 } from "@/test/fixtures/debrief";
import { apiUrl, server } from "@/test/msw/server";
import { renderWithProviders } from "@/test/render";

import { RacePace } from "./RacePace";

vi.mock("@/app/hooks/useServerStatus", () => ({ useServerStatus: vi.fn() }));

const SUMMARY = DEBRIEF_R19.summary;

describe("RacePace", () => {
  beforeEach(() => {
    vi.mocked(useServerStatus).mockReturnValue({ status: "ready" } as ServerState);
    server.use(http.get(apiUrl("/api/profiles/:year/directory"), () => HttpResponse.json(DIRECTORY_2026)));
  });

  it("title names the fastest car and its finish", async () => {
    renderWithProviders(<RacePace pace={DEBRIEF_PACE_R19} summary={SUMMARY} />);

    expect(
      await screen.findByRole("heading", {
        name: "Hamilton had the fastest race car, by 0.09 s a lap — and finished P2",
      }),
    ).toBeInTheDocument();
  });

  it("won with the fastest car reads differently", async () => {
    const [first, ...rest] = DEBRIEF_PACE_R19.drivers;
    const pace = {
      ...DEBRIEF_PACE_R19,
      drivers: [{ ...first, finish: { position: 1, status: "finished" as const } }, ...rest],
    };
    renderWithProviders(<RacePace pace={pace} summary={SUMMARY} />);

    expect(
      await screen.findByRole("heading", { name: "Hamilton won with the fastest race car, by 0.09 s a lap" }),
    ).toBeInTheDocument();
  });

  it("writes each gap, the finish or the special state, and what was left out", () => {
    renderWithProviders(<RacePace pace={DEBRIEF_PACE_R19} summary={SUMMARY} />);

    const rows = within(screen.getByRole("list", { name: "Corrected race pace, gap to the fastest car" })).getAllByRole(
      "listitem",
    );
    expect(rows[0]).toHaveTextContent("fastest");
    expect(rows[0]).toHaveTextContent("finished P2");
    expect(rows[1]).toHaveTextContent("+0.090 s");
    expect(rows[3]).toHaveTextContent("DNF");
    expect(screen.getByText(/Fuel effect: 0.031 s per lap/)).toBeInTheDocument();
    expect(screen.getByText(/Not ranked, too few clean laps: STR/)).toBeInTheDocument();
    expect(screen.getByText(/laps close behind the car ahead/)).toBeInTheDocument();
  });

  it("says so when there are no interval data and no fuel correction", () => {
    const pace = { ...DEBRIEF_PACE_R19, traffic_filter: false, fuel_s_per_lap: null, too_few_laps: [] };
    renderWithProviders(<RacePace pace={pace} summary={SUMMARY} />);

    expect(screen.getByText(/No interval data for this race, so laps in traffic are kept/)).toBeInTheDocument();
    expect(screen.getByText(/No fuel correction for this race/)).toBeInTheDocument();
    expect(screen.queryByText(/Not ranked/)).not.toBeInTheDocument();
  });

  it("says the cars cannot be ranked when no driver has enough clean laps", () => {
    renderWithProviders(<RacePace pace={{ ...DEBRIEF_PACE_R19, drivers: [] }} summary={SUMMARY} />);

    expect(screen.getByText(/not enough clean laps/)).toBeInTheDocument();
  });

  it("leaves the finish blank for a car the classification does not list", () => {
    const pace = { ...DEBRIEF_PACE_R19, drivers: [{ ...DEBRIEF_PACE_R19.drivers[0], finish: null }] };
    renderWithProviders(<RacePace pace={pace} summary={SUMMARY} />);

    expect(screen.getByRole("listitem")).not.toHaveTextContent("finished");
  });
});
