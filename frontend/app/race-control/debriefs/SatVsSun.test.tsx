import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useServerStatus, type ServerState } from "@/app/hooks/useServerStatus";
import { DIRECTORY_2026 } from "@/test/fixtures";
import { DEBRIEF_PACE_R19, DEBRIEF_R19 } from "@/test/fixtures/debrief";
import { apiUrl, server } from "@/test/msw/server";
import { renderWithProviders } from "@/test/render";

import { SatVsSun } from "./SatVsSun";

vi.mock("@/app/hooks/useServerStatus", () => ({ useServerStatus: vi.fn() }));

const SUMMARY = DEBRIEF_R19.summary;

describe("SatVsSun", () => {
  beforeEach(() => {
    vi.mocked(useServerStatus).mockReturnValue({ status: "ready" } as ServerState);
    server.use(http.get(apiUrl("/api/profiles/:year/directory"), () => HttpResponse.json(DIRECTORY_2026)));
  });

  it("slope title picks the biggest gain", async () => {
    renderWithProviders(<SatVsSun pace={DEBRIEF_PACE_R19} summary={SUMMARY} />);

    expect(
      await screen.findByRole("heading", { name: "Hamilton: P3 on Saturday pace, P1 on Sunday" }),
    ).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Qualifying rank against race-pace rank" });
    expect(within(table).getByRole("row", { name: /Lewis Hamilton/ })).toHaveTextContent("P3 +0.12%");
  });

  it("no change reads as held", async () => {
    const drivers = DEBRIEF_PACE_R19.drivers.slice(0, 3).map((entry, index) => ({
      ...entry,
      quali: entry.quali && { ...entry.quali, rank: index + 1 },
    }));
    renderWithProviders(<SatVsSun pace={{ ...DEBRIEF_PACE_R19, drivers }} summary={SUMMARY} />);

    expect(await screen.findByRole("heading", { name: "Saturday's order held on Sunday" })).toBeInTheDocument();
  });

  it("says Saturday cannot be compared when no car has a qualifying lap", () => {
    const drivers = DEBRIEF_PACE_R19.drivers.map((entry) => ({ ...entry, quali: null }));
    renderWithProviders(<SatVsSun pace={{ ...DEBRIEF_PACE_R19, drivers }} summary={SUMMARY} />);

    expect(screen.getByText(/Qualifying times are not available/)).toBeInTheDocument();
  });
});
