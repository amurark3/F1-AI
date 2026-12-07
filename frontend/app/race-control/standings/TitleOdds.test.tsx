import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { cloneElement, isValidElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { DIRECTORY_2026, TITLE_ODDS_2026, WHAT_IF_2026 } from "@/test/fixtures";
import { apiUrl, server } from "@/test/msw/server";
import { renderWithProviders } from "@/test/render";

import { TitleOdds } from "./TitleOdds";

import type { TitleOddsResponse } from "./titleOddsModel";
import type * as Recharts from "recharts";

vi.mock("@/app/hooks/useServerStatus", () => ({ useServerStatus: () => ({ status: "ready" }) }));

// jsdom has no layout: give the responsive wrapper a size.
vi.mock("recharts", async (importOriginal) => {
  const recharts = await importOriginal<typeof Recharts>();
  return {
    ...recharts,
    ResponsiveContainer: ({ children }: { children: ReactNode }) =>
      isValidElement<{ width?: number; height?: number }>(children)
        ? cloneElement(children, { width: 600, height: 320 })
        : null,
  };
});

const ODDS_URL = apiUrl("/api/standings/2026/title-odds");

const CONSTRUCTORS: TitleOddsResponse = {
  ...TITLE_ODDS_2026,
  kind: "constructors",
  decided: null,
  rounds: [
    {
      round: 1,
      code: "AUS",
      decided: false,
      odds: [
        { entrant: { id: "mercedes", name: "Mercedes" }, pct: 71.2, points: 43 },
        { entrant: { id: "ferrari", name: "Ferrari" }, pct: 0.04, points: 20 },
      ],
    },
  ],
};

const whatIfRounds: string[] = [];

async function renderOdds(body: unknown = TITLE_ODDS_2026) {
  server.use(
    http.get(apiUrl("/api/profiles/:year/directory"), () => HttpResponse.json(DIRECTORY_2026)),
    http.get(apiUrl("/api/standings/2026/title-odds/what-if"), ({ request }) => {
      whatIfRounds.push(new URL(request.url).searchParams.get("after_round") ?? "");
      return HttpResponse.json(WHAT_IF_2026);
    }),
    http.get(ODDS_URL, ({ request }) => {
      const kind = new URL(request.url).searchParams.get("kind");
      return HttpResponse.json((kind === "constructors" ? CONSTRUCTORS : body) as never);
    }),
  );
  await act(() => {
    renderWithProviders(<TitleOdds year={2026} />);
    return Promise.resolve();
  });
}

const sidePanel = () => screen.getByText(/^After round \d+ ·/).closest<HTMLElement>("[aria-live]")!;

describe("TitleOdds", () => {
  it("names the chart by its computed title and opens on the decided latest round", async () => {
    await renderOdds();

    const chart = await screen.findByRole("img", { name: /favourite from round \d+, decided in round 19$/ });
    expect(chart).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: chart.getAttribute("aria-label")! })).toBeInTheDocument();
    const panel = sidePanel();
    expect(panel).toHaveAttribute("aria-live", "polite");
    expect(within(panel).getByText("After round 19 · MEX")).toBeInTheDocument();
    expect(within(panel).getByText(/Decided · Antonelli/)).toBeInTheDocument();
    expect(within(panel).getByText("100 %")).toBeInTheDocument();
    expect(within(panel).getByText("No rival could catch Antonelli after round 19.")).toBeInTheDocument();
    expect(
      screen.getByText(/Scored on 2016–2025 seasons it had not seen, its Brier score was 0.346/),
    ).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Lines" })).toHaveTextContent("dashed: the team's second driver");
  });

  it("moves the side panel with the labelled round slider", async () => {
    await renderOdds();
    const slider = await screen.findByRole("slider", { name: "Show the odds after round" });

    fireEvent.change(slider, { target: { value: "8" } });

    const panel = sidePanel();
    expect(within(panel).getByText("After round 9 · GBR")).toBeInTheDocument();
    expect(within(panel).getByText("Chance of the title")).toBeInTheDocument();
    expect(within(panel).getByText("59.2 %")).toBeInTheDocument();
    expect(within(panel).getByText(/Points after round 9: Antonelli 179\./)).toBeInTheDocument();
    expect(slider).toHaveAttribute("aria-valuetext", "After round 9, GBR");
    expect(panel.closest('[role="region"]')).toHaveAccessibleName("Chance of the title");
  });

  it("follows the selected round with the what-if beneath, for either kind", async () => {
    whatIfRounds.length = 0;
    await renderOdds();
    await screen.findByRole("img", { name: /favourite from round/ });

    fireEvent.change(screen.getByRole("slider", { name: "Show the odds after round" }), { target: { value: "8" } });

    expect(await screen.findByText("What if · after round 9 · GBR")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^If Hamilton won round 10/ })).toBeInTheDocument();
    expect(whatIfRounds).toContain("9");
  });

  it("selects the round under the pointer on the chart", async () => {
    await renderOdds();
    const chart = await screen.findByRole("img", { name: /favourite from round/ });
    const wrapper = chart.querySelector(".recharts-wrapper")!;
    wrapper.getBoundingClientRect = () => ({
      x: 0,
      y: 0,
      left: 0,
      top: 0,
      width: 600,
      height: 320,
      right: 600,
      bottom: 320,
      toJSON: () => ({}),
    });

    fireEvent.mouseMove(wrapper, { clientX: 100, clientY: 100 });
    await waitFor(() => expect(within(sidePanel()).getByText("After round 3 · JPN")).toBeInTheDocument());

    // Off the plot nothing changes; a finger dragging over the chart selects as a hover does.
    fireEvent.mouseMove(wrapper, { clientX: 5000, clientY: 100 });
    await waitFor(() => expect(within(sidePanel()).getByText("After round 3 · JPN")).toBeInTheDocument());
    fireEvent.touchMove(wrapper, { touches: [{ clientX: 560, clientY: 100 }] });
    await waitFor(() => expect(within(sidePanel()).getByText(/After round 1[78] · /)).toBeInTheDocument());
  });

  it("switches to the constructors, naming teams and formatting slivers", async () => {
    await renderOdds();
    await screen.findByRole("img", { name: /favourite from round/ });

    fireEvent.click(screen.getByRole("radio", { name: "Constructors" }));

    expect(await screen.findByRole("img", { name: "Mercedes 71.2 % after round 1" })).toBeInTheDocument();
    const panel = sidePanel();
    expect(within(panel).getByText("71.2 %")).toBeInTheDocument();
    expect(within(panel).getByText(/1 more under 0.5 %/)).toBeInTheDocument();
    expect(screen.getByText("Constructors", { selector: "[role=radio]" })).toHaveAttribute("aria-checked", "true");
  });

  it("says why there are no odds, in the backend's words", async () => {
    await renderOdds({
      ...TITLE_ODDS_2026,
      available: false,
      reason: "Odds start after round 1",
      rounds: [],
      decided: null,
      model: null,
    });

    expect(await screen.findByText("Odds start after round 1")).toBeInTheDocument();
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
  });

  it("falls back to a plain line when there is no reason and no round", async () => {
    await renderOdds({ ...TITLE_ODDS_2026, available: true, reason: null, rounds: [], decided: null });

    expect(await screen.findByText("No odds have been published yet.")).toBeInTheDocument();
  });

  it("draws an open title without a decided mark or backtest", async () => {
    const open = { ...TITLE_ODDS_2026, decided: null, model: null, rounds: TITLE_ODDS_2026.rounds.slice(0, 3) };
    await renderOdds(open);

    expect(await screen.findByRole("img", { name: /after round 3$/ })).toBeInTheDocument();
    expect(screen.queryByText(/Scored on/)).not.toBeInTheDocument();
    expect(within(sidePanel()).getByText(/Points after round 3: /)).toBeInTheDocument();
  });

  it("reads a tiny listed chance as <0.1 % and gives a driver with no team the neutral colour", async () => {
    const rookie = {
      id: "rookie",
      name: "Rob Rookie",
      last_name: "Rookie",
      code: "ROO",
      team_id: null,
      team_name: null,
    };
    const [first] = TITLE_ODDS_2026.rounds;
    const round = { ...first, odds: [...first.odds, { entrant: rookie, pct: 0, points: 0 }] };
    await renderOdds({
      ...TITLE_ODDS_2026,
      decided: { round: 1, entrant: first.odds[0].entrant },
      rounds: [{ ...round, odds: [{ ...round.odds[0], pct: 100 }, round.odds.at(-1)!] }],
    });

    const panel = within(await screen.findByText("After round 1 · AUS").then(() => sidePanel()));
    expect(panel.getByText("<0.1 %")).toBeInTheDocument();
    expect(panel.getByText("Rookie")).toBeInTheDocument();
  });

  it("shows the reason for a year the model does not cover", async () => {
    await renderOdds({
      ...TITLE_ODDS_2026,
      available: false,
      reason: "Title odds cover 2014 onward.",
      rounds: [],
      decided: null,
      model: null,
    });

    expect(await screen.findByText("Title odds cover 2014 onward.")).toBeInTheDocument();
  });

  it("shows an error payload's message in the unavailable notice", async () => {
    await renderOdds({
      ...TITLE_ODDS_2026,
      available: false,
      reason: null,
      rounds: [],
      decided: null,
      model: null,
      error: "Title odds could not be loaded",
      error_id: "abc",
    });

    expect(await screen.findByText("Title odds unavailable")).toBeInTheDocument();
    expect(screen.getByText("Title odds could not be loaded")).toBeInTheDocument();
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
  });

  it("says when the section is unavailable", async () => {
    server.use(http.get(ODDS_URL, () => HttpResponse.json({ detail: "boom" }, { status: 500 })));
    await act(() => {
      renderWithProviders(<TitleOdds year={2026} />);
      return Promise.resolve();
    });

    expect(await screen.findByText("Title odds unavailable")).toBeInTheDocument();
  });
});
