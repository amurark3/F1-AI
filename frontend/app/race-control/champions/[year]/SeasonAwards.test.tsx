import { act, screen, within } from "@testing-library/react";
import { http, HttpResponse, type JsonBodyType } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useServerStatus, type ServerState } from "@/app/hooks/useServerStatus";
import { SEASON_AWARDS } from "@/test/fixtures/seasonReview";
import { apiUrl, server } from "@/test/msw/server";
import { renderWithProviders } from "@/test/render";

import { AwardsAside, SeasonAwards } from "./SeasonAwards";

vi.mock("@/app/hooks/useServerStatus", () => ({ useServerStatus: vi.fn() }));

const URL = "/api/champions/2026/awards";

async function renderAwards(body: JsonBodyType, ui = <SeasonAwards year={2026} />) {
  server.use(http.get(apiUrl(URL), () => HttpResponse.json(body)));
  await act(() => {
    renderWithProviders(ui);
    return Promise.resolve();
  });
}

describe("SeasonAwards", () => {
  beforeEach(() => {
    vi.mocked(useServerStatus).mockReturnValue({ status: "ready" } as ServerState);
  });

  it("keeps only the awards asked for, in the payload's order", async () => {
    await renderAwards(SEASON_AWARDS, <SeasonAwards year={2026} only={["points_finishes", "wins"]} />);

    const list = await screen.findByRole("list", { name: "2026 season awards" });
    const labels = within(list)
      .getAllByText(/^(Most wins|Points in most races)$/)
      .map((el) => el.textContent);
    expect(labels).toEqual(["Most wins", "Points in most races"]);
    expect(within(list).queryByText("Most pole positions")).not.toBeInTheDocument();
  });

  it("sets the wide row to the tile count, so three tiles fill three columns and more than three make four", async () => {
    await renderAwards(SEASON_AWARDS, <SeasonAwards year={2026} only={["wins", "poles", "points_finishes"]} />);
    expect(await screen.findByRole("list", { name: "2026 season awards" })).toHaveClass("lg:grid-cols-3");
  });

  it("keeps four columns for a long list", async () => {
    await renderAwards(SEASON_AWARDS);
    expect(await screen.findByRole("list", { name: "2026 season awards" })).toHaveClass("lg:grid-cols-4");
  });

  it("makes each tile a link when given an href, and a plain tile otherwise", async () => {
    await renderAwards(
      SEASON_AWARDS,
      <SeasonAwards year={2026} tileHref="/race-control/champions/2026#season-awards" />,
    );

    const list = await screen.findByRole("list", { name: "2026 season awards" });
    const links = within(list).getAllByRole("link");
    expect(links).toHaveLength(5);
    expect(links[0]).toHaveAccessibleName("Most wins: Kimi Antonelli, 2 wins. Open the 2026 season review");
    expect(links[0]).toHaveAttribute("href", "/race-control/champions/2026#season-awards");
  });

  it("shows a skeleton until the awards arrive", () => {
    server.use(http.get(apiUrl(URL), () => new Promise(() => undefined)));
    const { container } = renderWithProviders(<SeasonAwards year={2026} />);
    expect(container.querySelector('[class*="animate-pulse"]')).toBeInTheDocument();
  });

  it("draws one tile per award with its winners, figure, unit and next best", async () => {
    await renderAwards(SEASON_AWARDS);

    const list = await screen.findByRole("list", { name: "2026 season awards" });
    const tiles = within(list)
      .getAllByRole("listitem", { name: "" })
      .filter((li) => li.parentElement === list);
    expect(tiles).toHaveLength(5);

    const wins = tiles[0];
    expect(within(wins).getByText("Most wins")).toBeInTheDocument();
    expect(within(wins).getByText("Kimi Antonelli")).toBeInTheDocument();
    expect(within(wins).getByText("2")).toHaveClass("text-rc-gold");
    expect(within(wins).getByText("wins")).toBeInTheDocument();
    expect(within(wins).getByText("Next: RUS 1")).toBeInTheDocument();

    expect(within(tiles[2]).getByText("of 3")).toBeInTheDocument();
    const gained = within(tiles[3]).getByText("+9");
    expect(gained).toHaveClass("text-rc-gain");
    expect(
      within(tiles[3]).getByText("Next: ANT 4 · grid to flag · classified finishes from a grid slot"),
    ).toBeInTheDocument();
    expect(within(tiles[4]).getByText("1.3")).toHaveClass("text-rc-ink");
  });

  it("names three tied winners and counts the rest", async () => {
    await renderAwards(SEASON_AWARDS);
    const poles = (await screen.findByText("Most pole positions")).closest("li")!;
    expect(within(poles).getByText("Kimi Antonelli")).toBeInTheDocument();
    expect(within(poles).queryByText("Isack Hadjar")).not.toBeInTheDocument();
    expect(within(poles).getByText("+1 more")).toBeInTheDocument();
  });

  it("captions the head with the provisional count", async () => {
    await renderAwards(SEASON_AWARDS, <AwardsAside year={2026} />);
    expect(
      await screen.findByText(
        "After 3 of 4 Grands Prix. Provisional until the last round is classified. Ties are shared.",
      ),
    ).toBeInTheDocument();
  });

  it("paints no caption before the data", () => {
    server.use(http.get(apiUrl(URL), () => new Promise(() => undefined)));
    const { container } = renderWithProviders(<AwardsAside year={2026} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("says so when the section fails", async () => {
    await renderAwards({ error: "No season" });
    expect(await screen.findByText("Season awards unavailable")).toBeInTheDocument();
  });
});
