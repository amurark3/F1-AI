import { act, screen } from "@testing-library/react";
import { http, HttpResponse, type JsonBodyType } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useServerStatus, type ServerState } from "@/app/hooks/useServerStatus";
import { CHAMPIONS } from "@/test/fixtures/champions";
import { apiUrl, server } from "@/test/msw/server";
import { renderWithProviders } from "@/test/render";

import { OffSeasonHero } from "./OffSeasonHero";

vi.mock("@/app/hooks/useServerStatus", () => ({ useServerStatus: vi.fn() }));

async function renderHero(body: JsonBodyType, status = 200) {
  server.use(http.get(apiUrl("/api/champions/2026"), () => HttpResponse.json(body, { status })));
  await act(() => {
    renderWithProviders(<OffSeasonHero season={2026} />);
    return Promise.resolve();
  });
}

describe("OffSeasonHero", () => {
  beforeEach(() => {
    vi.mocked(useServerStatus).mockReturnValue({ status: "ready" } as ServerState);
  });

  it("names the champion, how the title was decided, and the four figures", async () => {
    await renderHero(CHAMPIONS.season2026);

    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Kimi Antonelli, 2026 World Champion");
    expect(screen.getByText("Off-season · 2026 season complete")).toHaveClass("text-rc-gold");
    expect(screen.getByText(/Title decided in round 19/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See the 2026 season review →" })).toHaveAttribute(
      "href",
      "/race-control/champions/2026",
    );
    for (const label of ["Points", "Wins", "Margin", "Constructors' champion"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it("holds the page's h1 and a skeleton while the season loads", () => {
    server.use(http.get(apiUrl("/api/champions/2026"), () => new Promise(() => undefined)));
    const { container } = renderWithProviders(<OffSeasonHero season={2026} />);

    expect(screen.getByRole("heading", { level: 1, name: "2026 season" })).toBeInTheDocument();
    expect(container.querySelector('[class*="animate-pulse"]')).toBeInTheDocument();
  });

  it("keeps the h1 and says so when the season could not load", async () => {
    await renderHero({}, 500);

    expect(await screen.findByText("2026 season unavailable")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "2026 season" })).toBeInTheDocument();
  });

  it("says when no champion is recorded", async () => {
    await renderHero({ ...CHAMPIONS.season2026, driver_champion: null, constructor_champion: null, runner_up: null });

    expect(await screen.findByRole("heading", { level: 1, name: "No champion recorded" })).toBeInTheDocument();
  });
});
