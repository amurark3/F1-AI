import { act, screen, within } from "@testing-library/react";
import { http, HttpResponse, type JsonBodyType } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useServerStatus, type ServerState } from "@/app/hooks/useServerStatus";
import { SEASON_GRID } from "@/test/fixtures/seasonReview";
import { apiUrl, server } from "@/test/msw/server";
import { renderWithProviders } from "@/test/render";

import { ResultsGrid } from "./ResultsGrid";

vi.mock("@/app/hooks/useServerStatus", () => ({ useServerStatus: vi.fn() }));

async function renderGrid(body: JsonBodyType) {
  server.use(http.get(apiUrl("/api/champions/2026/results-grid"), () => HttpResponse.json(body)));
  await act(() => {
    renderWithProviders(<ResultsGrid year={2026} />);
    return Promise.resolve();
  });
}

describe("ResultsGrid", () => {
  beforeEach(() => {
    vi.mocked(useServerStatus).mockReturnValue({ status: "ready" } as ServerState);
  });

  it("is a captioned table titled from the data, with round codes as column heads", async () => {
    await renderGrid(SEASON_GRID);

    const table = await screen.findByRole("table", { name: "2026: Antonelli won 2 of 3 so far" });
    expect(screen.getByRole("heading", { name: "Antonelli won 2 of 3 so far" })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: "AUS" })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: "ABD" })).toHaveClass("text-rc-blue");
    expect(within(table).getByRole("columnheader", { name: "AUS" })).not.toHaveClass("text-rc-blue");
    expect(within(table).getByRole("columnheader", { name: "ABD" })).toHaveAttribute("title", "Round 4, still to run");
    expect(within(table).getByRole("columnheader", { name: "AUS" })).toHaveAttribute("title", "Round 1");
  });

  it("colours podium finishes, keeps the order and prints the championship points", async () => {
    await renderGrid(SEASON_GRID);
    const ant = await screen.findByRole("row", { name: /Antonelli/ });

    expect(within(ant).getByTitle("Round 2, Chinese Grand Prix: P1").firstElementChild).toHaveClass("bg-rc-gold");
    expect(within(ant).getByTitle("Round 1, Australian Grand Prix: P2").firstElementChild).toHaveClass("bg-rc-silver");
    const rus = screen.getByRole("row", { name: /Russell/ });
    expect(within(rus).getByTitle("Round 3, Japanese Grand Prix: P3").firstElementChild).toHaveClass("bg-rc-bronze");
    expect(within(ant).getByRole("cell", { name: "61" })).toBeInTheDocument();
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows.map((r) => within(r).getByRole("rowheader").textContent)).toEqual([
      expect.stringContaining("Antonelli"),
      expect.stringContaining("Russell"),
      expect.stringContaining("Verstappen"),
    ]);
  });

  it("shows f1db's text for a retirement, a dot for a missed round, and leaves an unrun round empty", async () => {
    await renderGrid(SEASON_GRID);
    const rus = await screen.findByRole("row", { name: /Russell/ });
    expect(within(rus).getByText("DNF")).toBeInTheDocument();
    expect(within(rus).getByText("Round 2, Chinese Grand Prix: did not finish")).toHaveClass("sr-only");

    const ver = screen.getByRole("row", { name: /Verstappen/ });
    expect(within(ver).getByTitle("Round 2, Chinese Grand Prix: did not take part")).toHaveTextContent("·");
    expect(within(ver).getByTitle("Round 3, Japanese Grand Prix: P7").firstElementChild).toHaveClass("bg-rc-raised");
    expect(within(ver).getByTitle("Round 1, Australian Grand Prix: P12").firstElementChild).not.toHaveClass(
      "bg-rc-raised",
    );
    const unrun = within(ver).getByTitle("Round 4, Abu Dhabi Grand Prix: still to run");
    expect(unrun.firstElementChild).toBeEmptyDOMElement();
  });

  it("carries a key", async () => {
    await renderGrid(SEASON_GRID);
    expect(await screen.findByRole("list", { name: "Grid key" })).toBeInTheDocument();
  });

  it("says so when no race has a result", async () => {
    await renderGrid({ ...SEASON_GRID, rounds_run: 0, drivers: [] });
    expect(await screen.findByText("No race has a result yet.")).toBeInTheDocument();
  });

  it("says so when the section fails", async () => {
    await renderGrid({ error: "No season" });
    expect(await screen.findByText("Results grid unavailable")).toBeInTheDocument();
  });
});
