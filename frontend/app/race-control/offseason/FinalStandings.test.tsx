import { act, screen, within } from "@testing-library/react";
import { http, HttpResponse, type JsonBodyType } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useServerStatus, type ServerState } from "@/app/hooks/useServerStatus";
import { DIRECTORY_2026, TEAMS_2026 } from "@/test/fixtures";
import { apiUrl, server } from "@/test/msw/server";
import { renderWithProviders } from "@/test/render";

import { FinalStandings } from "./FinalStandings";

vi.mock("@/app/hooks/useServerStatus", () => ({ useServerStatus: vi.fn() }));

async function renderStandings(body: JsonBodyType, status = 200) {
  server.use(
    http.get(apiUrl("/api/profiles/:year/directory"), () => HttpResponse.json(DIRECTORY_2026)),
    http.get(apiUrl("/api/race-control/teams/2026"), () => HttpResponse.json(body, { status })),
  );
  await act(() => {
    renderWithProviders(<FinalStandings season={2026} />);
    return Promise.resolve();
  });
}

describe("FinalStandings", () => {
  beforeEach(() => {
    vi.mocked(useServerStatus).mockReturnValue({ status: "ready" } as ServerState);
  });

  it("ranks the drivers' top ten and every constructor, with the podium places in medal colours", async () => {
    await renderStandings(TEAMS_2026);

    const drivers = await screen.findByRole("list", { name: "Drivers' championship points" });
    const rows = within(drivers).getAllByRole("listitem");
    expect(rows).toHaveLength(10);
    expect(within(rows[0]).getByText("1")).toHaveClass("text-rc-gold");
    expect(within(rows[1]).getByText("2")).toHaveClass("text-rc-silver");
    expect(within(rows[2]).getByText("3")).toHaveClass("text-rc-bronze");
    expect(within(rows[3]).getByText("4").className).not.toMatch(/text-rc-(gold|silver|bronze)/);

    const teams = screen.getByRole("list", { name: "Constructors' championship points" });
    expect(within(teams).getAllByRole("listitem")).toHaveLength(TEAMS_2026.teams.length);
    expect(screen.getByRole("heading", { level: 2, name: "Final standings" })).toBeInTheDocument();
    expect(screen.getByText("after round 19 · confirmed")).toBeInTheDocument();
    for (const name of ["Drivers · top 10 →", "Constructors →"]) {
      expect(screen.getByRole("link", { name })).toHaveAttribute("href", "/race-control/standings");
    }
  });

  it("draws an empty drivers' table when the payload has no driver rows", async () => {
    await renderStandings({ ...TEAMS_2026, drivers: undefined });

    const drivers = await screen.findByRole("list", { name: "Drivers' championship points" });
    expect(within(drivers).queryAllByRole("listitem")).toHaveLength(0);
  });

  it("says so when the standings could not load", async () => {
    await renderStandings({}, 500);

    expect(await screen.findByText("Final standings unavailable")).toBeInTheDocument();
  });
});
