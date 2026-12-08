import { act, screen, within } from "@testing-library/react";
import { http, HttpResponse, type JsonBodyType } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useServerStatus, type ServerState } from "@/app/hooks/useServerStatus";
import { SEASON_TEAMMATES } from "@/test/fixtures/seasonReview";
import { apiUrl, server } from "@/test/msw/server";
import { renderWithProviders } from "@/test/render";

import { TeammateBattles } from "./TeammateBattles";

vi.mock("@/app/hooks/useServerStatus", () => ({ useServerStatus: vi.fn() }));

async function renderMates(body: JsonBodyType) {
  server.use(http.get(apiUrl("/api/champions/2026/teammates"), () => HttpResponse.json(body)));
  await act(() => {
    renderWithProviders(<TeammateBattles year={2026} />);
    return Promise.resolve();
  });
}

describe("TeammateBattles", () => {
  beforeEach(() => {
    vi.mocked(useServerStatus).mockReturnValue({ status: "ready" } as ServerState);
  });

  it("draws a card per team in order, with the races together and each split", async () => {
    await renderMates(SEASON_TEAMMATES);

    const list = await screen.findByRole("list", { name: "2026 teammate battles" });
    const cards = within(list).getAllByRole("listitem");
    expect(cards).toHaveLength(2);
    expect(within(cards[0]).getByText("Mercedes")).toBeInTheDocument();
    expect(within(cards[0]).getByText("3 races together")).toBeInTheDocument();
    expect(within(cards[0]).getByRole("img", { name: "Qualifying: Antonelli 2, Russell 1" })).toBeInTheDocument();
    expect(within(cards[0]).getByRole("img", { name: "Race: Antonelli 2, Russell 0" })).toBeInTheDocument();
  });

  it("compares championship place, points, wins, podiums and poles, brightening the better side", async () => {
    await renderMates(SEASON_TEAMMATES);
    const table = await screen.findByRole("table", { name: "Mercedes: season totals" });
    const [, ant, rus] = within(table).getAllByRole("row");
    expect(
      within(ant)
        .getAllByRole("cell")
        .map((c) => c.textContent),
    ).toEqual(["P1", "61", "2", "3", "1"]);
    expect(
      within(rus)
        .getAllByRole("cell")
        .map((c) => c.textContent),
    ).toEqual(["P2", "40", "0", "2", "2"]);
    expect(within(ant).getByText("P1")).toHaveClass("text-rc-ink");
    expect(within(rus).getByText("P2")).toHaveClass("text-rc-ink-3");
    expect(within(rus).getByText("2", { selector: "td:last-child" })).toHaveClass("text-rc-ink");

    const rb = screen.getByRole("table", { name: "Red Bull: season totals" });
    const had = within(rb).getAllByRole("row")[2];
    expect(within(had).getByText("—")).toHaveClass("text-rc-ink-3");
    expect(within(had).getAllByText("0")[0]).toHaveClass("text-rc-ink-2");
  });

  it("colours only the leading side and greys a level or trailing one", async () => {
    await renderMates(SEASON_TEAMMATES);
    const merc = (await screen.findAllByRole("listitem"))[0];
    const [a, b] = within(within(merc).getByRole("img", { name: /^Qualifying/ })).getAllByText(/^[12]$/);
    expect(a).not.toHaveClass("bg-rc-dim");
    expect(b).toHaveClass("bg-rc-dim");

    const rb = screen.getAllByRole("listitem")[1];
    const [c, d] = within(within(rb).getByRole("img", { name: /^Qualifying/ })).getAllByText("0");
    expect(c).toHaveClass("bg-rc-dim");
    expect(d).toHaveClass("bg-rc-dim");
  });

  it("names a driver f1db gives no surname by the full name", async () => {
    const [team] = SEASON_TEAMMATES.teams;
    const old = { ...team.drivers[1], last_name: null, name: "Old Timer" };
    await renderMates({ ...SEASON_TEAMMATES, teams: [{ ...team, drivers: [team.drivers[0], old] }] });
    expect(await screen.findByRole("img", { name: "Race: Antonelli 2, Old Timer 0" })).toBeInTheDocument();
  });

  it("footnotes a team that used more than two drivers", async () => {
    await renderMates(SEASON_TEAMMATES);
    expect(await screen.findByText(/^Red Bull used more than two drivers/)).toBeInTheDocument();
  });

  it("has no footnote when every team ran two", async () => {
    await renderMates({ ...SEASON_TEAMMATES, teams: [SEASON_TEAMMATES.teams[0]] });
    await screen.findByRole("list", { name: "2026 teammate battles" });
    expect(screen.queryByText(/used more than two drivers/)).not.toBeInTheDocument();
  });

  it("says so when no team has a pair", async () => {
    await renderMates({ ...SEASON_TEAMMATES, teams: [] });
    expect(await screen.findByText("No team has two drivers on record yet.")).toBeInTheDocument();
  });

  it("says so when the section fails", async () => {
    await renderMates({ error: "No season" });
    expect(await screen.findByText("Teammate battles unavailable")).toBeInTheDocument();
  });
});
