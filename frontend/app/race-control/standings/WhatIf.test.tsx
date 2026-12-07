import { screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";

import { DIRECTORY_2026, TITLE_ODDS_2026, WHAT_IF_2026 } from "@/test/fixtures";
import { apiUrl, server } from "@/test/msw/server";
import { renderWithProviders } from "@/test/render";

import { WhatIf } from "./WhatIf";

import type { WhatIfResponse } from "./whatIfModel";

vi.mock("@/app/hooks/useServerStatus", () => ({ useServerStatus: () => ({ status: "ready" }) }));

type Respond = (params: URLSearchParams) => Response | Promise<Response>;

/** Serves the drivers' odds and the what-if, recording each what-if request's query. */
function serve(respond: Respond = () => HttpResponse.json(WHAT_IF_2026), odds: unknown = TITLE_ODDS_2026) {
  const queries: string[] = [];
  server.use(
    http.get(apiUrl("/api/profiles/:year/directory"), () => HttpResponse.json(DIRECTORY_2026)),
    http.get(apiUrl("/api/standings/2026/title-odds"), () => HttpResponse.json(odds as never)),
    http.get(apiUrl("/api/standings/2026/title-odds/what-if"), ({ request }) => {
      const { searchParams } = new URL(request.url);
      queries.push(searchParams.toString());
      return respond(searchParams);
    }),
  );
  return queries;
}

const fixedAs = (finish: string): WhatIfResponse => ({
  ...WHAT_IF_2026,
  fixed: { ...WHAT_IF_2026.fixed!, finish },
});

const table = () => screen.getByRole("table");

describe("WhatIf", () => {
  it("opens on the second-placed contender winning, titled from the response", async () => {
    const queries = serve();
    renderWithProviders(<WhatIf year={2026} kind="drivers" round={9} />);

    const title = "If Hamilton won round 10, the Belgian Grand Prix";
    expect(await screen.findByRole("heading", { name: title })).toBeInTheDocument();
    expect(queries).toEqual(["kind=drivers&after_round=9&driver=lewis-hamilton&finish=1"]);
    expect(screen.getByText("What if · after round 9 · GBR")).toBeInTheDocument();
    expect(screen.getByRole("table", { name: title })).toBeInTheDocument();
    expect(screen.getByText(/Every later round are simulated · 10,000 seasons/)).toBeInTheDocument();
  });

  it("tables each contender before and with the result, the change in neutral chips", async () => {
    serve();
    renderWithProviders(<WhatIf year={2026} kind="drivers" round={9} />);

    await screen.findByRole("table");
    expect(
      within(table())
        .getAllByRole("columnheader")
        .map((h) => h.textContent),
    ).toEqual(["Driver", "After round 9", "With this result", "Change"]);
    const [, ant, ham] = within(table()).getAllByRole("row");
    expect(ant).toHaveTextContent("AntonelliANT63.5 %53.4 %−10.1down 10.1 points");
    expect(ham).toHaveTextContent("HamiltonHAM17.2 %31.6 %+14.4up 14.4 points");
    expect(within(ant).getByText("down 10.1 points")).toBeInTheDocument();
    expect(table().innerHTML).not.toMatch(/rc-gain|rc-red-text/);
  });

  it("reads what actually happened, and leaves it out before the round is run", async () => {
    serve(() => HttpResponse.json(WHAT_IF_2026));
    const { unmount } = renderWithProviders(<WhatIf year={2026} kind="drivers" round={9} />);
    expect(
      await screen.findByText(
        "What actually happened: Hamilton finished P4 in round 10, and the odds after it were Antonelli 81.3 %, Hamilton 14.1 %, Russell 3.8 %.",
      ),
    ).toBeInTheDocument();
    unmount();

    serve(() => HttpResponse.json({ ...WHAT_IF_2026, actual: null }));
    renderWithProviders(<WhatIf year={2026} kind="drivers" round={9} />);
    await screen.findByRole("table");
    expect(screen.queryByText(/What actually happened/)).not.toBeInTheDocument();
  });

  it("asks again for the chosen driver and finish, re-titling the result", async () => {
    const queries = serve((params) =>
      HttpResponse.json(params.get("finish") === "dnf" ? fixedAs("DNF") : WHAT_IF_2026),
    );
    const { user } = renderWithProviders(<WhatIf year={2026} kind="drivers" round={9} />);
    await screen.findByRole("table");

    expect(
      within(screen.getByLabelText("Driver"))
        .getAllByRole("option")
        .map((o) => o.textContent),
    ).toEqual(["Antonelli ANT", "Russell RUS", "Hamilton HAM"]);
    const finishes = within(screen.getByLabelText("Finish")).getAllByRole("option");
    expect(finishes.map((o) => o.textContent).slice(0, 2)).toEqual(["P1", "P2"]);
    expect(finishes.at(-1)).toHaveTextContent("DNF");

    await user.selectOptions(screen.getByLabelText("Driver"), "kimi-antonelli");
    await user.selectOptions(screen.getByLabelText("Finish"), "dnf");

    expect(await screen.findByRole("heading", { name: /retired in round 10/ })).toBeInTheDocument();
    expect(queries.at(-1)).toBe("kind=drivers&after_round=9&driver=kimi-antonelli&finish=dnf");
    expect(screen.getByLabelText("Driver")).toHaveValue("kimi-antonelli");
    expect(screen.getByLabelText("Finish")).toHaveValue("dnf");
  });

  it("keeps the last table, dimmed, while the next scenario loads", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    serve(async (params) => {
      if (params.get("finish") === "2") await gate;
      return HttpResponse.json(WHAT_IF_2026);
    });
    const { user } = renderWithProviders(<WhatIf year={2026} kind="drivers" round={9} />);
    await screen.findByRole("table");

    await user.selectOptions(screen.getByLabelText("Finish"), "2");

    const card = table().closest("[aria-busy]")!;
    await waitFor(() => expect(card).toHaveAttribute("aria-busy", "true"));
    expect(card).toHaveClass("opacity-60");
    expect(table()).toBeInTheDocument();
    release();
    await waitFor(() => expect(card).toHaveAttribute("aria-busy", "false"));
    expect(card).not.toHaveClass("opacity-60");
  });

  it("announces the result politely and mentions the sprint of a sprint weekend", async () => {
    serve(() => HttpResponse.json({ ...WHAT_IF_2026, at: { ...WHAT_IF_2026.at!, sprint: true } }));
    renderWithProviders(<WhatIf year={2026} kind="drivers" round={9} />);

    const heading = await screen.findByRole("heading", { name: /If Hamilton won/ });
    expect(heading.closest("[aria-live]")).toHaveAttribute("aria-live", "polite");
    expect(screen.getByText(/The sprint and every later round are simulated/)).toBeInTheDocument();
  });

  it("names teams and the constructors' odds, with the driver still the thing fixed", async () => {
    const mercedes = { id: "mercedes", name: "Mercedes", team_name: "Mercedes" };
    const constructors: WhatIfResponse = {
      ...WHAT_IF_2026,
      kind: "constructors",
      rows: [{ entrant: mercedes, before: 71.2, after: 60.1 }],
      actual: null,
    };
    const queries = serve(() => HttpResponse.json(constructors));
    renderWithProviders(<WhatIf year={2026} kind="constructors" round={9} />);

    await screen.findByRole("table");
    expect(queries[0]).toBe("kind=constructors&after_round=9&driver=lewis-hamilton&finish=1");
    expect(within(table()).getByRole("columnheader", { name: "Team" })).toBeInTheDocument();
    expect(within(table()).getByText("Mercedes")).toBeInTheDocument();
  });

  it("says why there is no what-if, in the backend's words, or a plain line without one", async () => {
    const decided = { ...WHAT_IF_2026, available: false, fixed: null, at: null, rows: [], field: [], actual: null };
    serve(() => HttpResponse.json({ ...decided, reason: "The title was decided in round 8." }));
    const { unmount } = renderWithProviders(<WhatIf year={2026} kind="drivers" round={9} />);
    expect(await screen.findByText("The title was decided in round 8.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    unmount();

    serve(() => HttpResponse.json(decided));
    renderWithProviders(<WhatIf year={2026} kind="drivers" round={9} />);
    expect(await screen.findByText("No what-if is available for this round.")).toBeInTheDocument();
  });

  it("is hidden when the backend refuses the round (the season's last has nothing after it)", async () => {
    serve(() => HttpResponse.json({ detail: "no round after the last" }, { status: 422 }));
    const { container } = renderWithProviders(<WhatIf year={2026} kind="drivers" round={9} />);

    await waitFor(() => expect(container.querySelector("[aria-busy=false]")).toBeInTheDocument());
    expect(screen.queryByText(/What-if unavailable/)).not.toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("says when the scenario could not be fetched, and retries", async () => {
    let fail = true;
    serve(() => (fail ? new HttpResponse(null, { status: 500 }) : HttpResponse.json(WHAT_IF_2026)));
    const { user } = renderWithProviders(<WhatIf year={2026} kind="drivers" round={9} />);

    expect(await screen.findByText("What-if unavailable")).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("table")).toBeInTheDocument();
  });

  it("waits for the round to settle, then starts again from that round's defaults", async () => {
    const queries = serve();
    const { rerender } = renderWithProviders(<WhatIf year={2026} kind="drivers" round={9} />);
    await screen.findByRole("table");

    rerender(<WhatIf year={2026} kind="drivers" round={8} />);
    rerender(<WhatIf year={2026} kind="drivers" round={7} />);
    expect(queries).toHaveLength(1);

    await waitFor(() => expect(queries).toHaveLength(2));
    expect(queries[1]).toBe("kind=drivers&after_round=7&driver=lewis-hamilton&finish=1");
  });

  it("shows nothing for a round the odds do not carry", async () => {
    serve(undefined, { ...TITLE_ODDS_2026, rounds: [] });
    const { container } = renderWithProviders(<WhatIf year={2026} kind="drivers" round={9} />);

    await waitFor(() => expect(container.querySelector("[aria-busy=false]")).toBeInTheDocument());
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});
