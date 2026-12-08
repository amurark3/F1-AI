import { screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useServerStatus, type ServerState } from "@/app/hooks/useServerStatus";
import { useSection, type SectionResult } from "@/app/ui/section/useSection";
import { DIRECTORY_2026 } from "@/test/fixtures";
import { DEBRIEF_PACE_R19, DEBRIEF_R19 } from "@/test/fixtures/debrief";
import { apiUrl, server } from "@/test/msw/server";
import { renderWithProviders } from "@/test/render";

import { PaceGlance } from "./PaceGlance";

function serve(pace: () => Response | Promise<Response>) {
  server.use(
    http.get(apiUrl("/api/profiles/:year/directory"), () => HttpResponse.json(DIRECTORY_2026)),
    http.get(apiUrl("/api/race-control/debrief/2026/19/pace"), pace),
    http.get(apiUrl("/api/race-control/debrief/2026/19"), () => HttpResponse.json(DEBRIEF_R19.summary)),
  );
}

vi.mock("@/app/hooks/useServerStatus", () => ({ useServerStatus: vi.fn() }));
vi.mock("@/app/ui/section/useSection", async (original) => {
  const actual = await original<{ useSection: typeof useSection }>();
  return { ...actual, useSection: vi.fn(actual.useSection) };
});

function result<T>(status: "ready" | "stale", data: T): SectionResult<T> {
  return { status, data, reason: status === "stale" ? "HTTP 500" : null, refreshing: false, retry: vi.fn() };
}

describe("PaceGlance", () => {
  beforeEach(() => {
    vi.mocked(useServerStatus).mockReturnValue({ status: "ready" } as ServerState);
  });

  it("pace glance links to the debrief pace section", async () => {
    serve(() => HttpResponse.json(DEBRIEF_PACE_R19));
    renderWithProviders(<PaceGlance year={2026} round={19} />);

    const card = await screen.findByRole("link", { name: /Fastest race car: Hamilton/ });
    expect(card).toHaveAttribute("href", "/race-control/debriefs?round=19&year=2026#race-pace");
    expect(card).toHaveTextContent(
      "0.09 s a lap clear of Verstappen · P3 in qualifying, P1 on race pace · finished P2",
    );
  });

  it("a missing section hides its card", async () => {
    serve(() => HttpResponse.json({ error: "No pace for this race." }));
    const { container } = renderWithProviders(<PaceGlance year={2026} round={19} />);

    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it("hides when no car could be ranked, and when there is no last race", async () => {
    serve(() => HttpResponse.json({ ...DEBRIEF_PACE_R19, drivers: [], race_gap_pct: {} }));
    const ranked = renderWithProviders(<PaceGlance year={2026} round={19} />);
    await waitFor(() => expect(ranked.container).toBeEmptyDOMElement());

    const none = renderWithProviders(<PaceGlance year={2026} round={null} />);
    expect(none.container).toBeEmptyDOMElement();
  });

  it("shows a skeleton while the pace is on its way", () => {
    serve(() => new Promise<Response>(() => undefined));
    const { container } = renderWithProviders(<PaceGlance year={2026} round={19} />);
    expect(container.querySelector(".motion-safe\\:animate-pulse")).not.toBeNull();
  });

  it.each([
    ["the pace", "stale", "ready"],
    ["the classification", "ready", "stale"],
  ] as const)(
    "keeps the card on screen, marked stale, when a refresh of %s failed",
    (_what, paceStatus, summaryStatus) => {
      vi.mocked(useSection).mockReturnValueOnce(result(paceStatus, DEBRIEF_PACE_R19));
      vi.mocked(useSection).mockReturnValueOnce(result(summaryStatus, DEBRIEF_R19.summary));
      renderWithProviders(<PaceGlance year={2026} round={19} />);

      expect(screen.getByRole("link", { name: /Fastest race car: / })).toBeInTheDocument();
      expect(screen.getByText("Couldn't refresh")).toBeInTheDocument();
    },
  );
});
