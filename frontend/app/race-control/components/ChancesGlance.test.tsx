import { screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useServerStatus, type ServerState } from "@/app/hooks/useServerStatus";
import { useSection } from "@/app/ui/section/useSection";
import type * as UseSection from "@/app/ui/section/useSection";
import { DIRECTORY_2026, PREDICTION_REVIEW_R19 } from "@/test/fixtures";
import { apiUrl, server } from "@/test/msw/server";
import { renderWithProviders } from "@/test/render";

import { ChancesGlance } from "./ChancesGlance";

const WITH_CHANCES = {
  ...PREDICTION_REVIEW_R19,
  predictions: PREDICTION_REVIEW_R19.predictions.map((row, index) => ({
    ...row,
    win_pct: [10, 34.4, 0.4, 18, 27][index] ?? 0.2,
  })),
};

function serve(body: unknown) {
  server.use(
    http.get(apiUrl("/api/profiles/:year/directory"), () => HttpResponse.json(DIRECTORY_2026)),
    http.get(apiUrl("/api/predictions/2026/19/snapshot"), () => HttpResponse.json(body as object)),
  );
}

vi.mock("@/app/hooks/useServerStatus", () => ({ useServerStatus: vi.fn() }));
vi.mock("@/app/ui/section/useSection", async (original) => {
  const actual = await original<typeof UseSection>();
  return { ...actual, useSection: vi.fn(actual.useSection) };
});

describe("ChancesGlance", () => {
  beforeEach(() => {
    vi.mocked(useServerStatus).mockReturnValue({ status: "ready" } as ServerState);
  });

  it("leads with the likeliest winner and lists the top three by win chance", async () => {
    serve(WITH_CHANCES);
    renderWithProviders(<ChancesGlance year={2026} round={19} />);

    const card = await screen.findByRole("link", { name: /34% to win/ });
    expect(card).toHaveAttribute("href", "/race-control/grand-prix?round=19&tab=predictions&view=order#predictions");
    expect(card).toHaveTextContent(/34%.*27%.*18%/);
    expect(card).not.toHaveTextContent("10%");
  });

  it("a missing section hides its card: no calibration means no favourite and no zeros", async () => {
    serve({
      ...PREDICTION_REVIEW_R19,
      predictions: PREDICTION_REVIEW_R19.predictions.map((row) => ({ ...row, win_pct: null })),
    });
    const { container } = renderWithProviders(<ChancesGlance year={2026} round={19} />);

    await waitFor(() => expect(container.querySelector(".motion-safe\\:animate-pulse")).toBeNull());
    expect(container).toBeEmptyDOMElement();
  });

  it("hides when the snapshot is missing, and with no round", async () => {
    serve({ error: "No stored prediction snapshot." });
    const missing = renderWithProviders(<ChancesGlance year={2026} round={19} />);
    await waitFor(() => expect(missing.container.querySelector(".motion-safe\\:animate-pulse")).toBeNull());
    expect(missing.container).toBeEmptyDOMElement();

    expect(renderWithProviders(<ChancesGlance year={2026} round={undefined} />).container).toBeEmptyDOMElement();
  });

  it("shows a skeleton while the snapshot is on its way", () => {
    server.use(http.get(apiUrl("/api/predictions/2026/19/snapshot"), () => new Promise<Response>(() => undefined)));
    const { container } = renderWithProviders(<ChancesGlance year={2026} round={19} />);
    expect(container.querySelector(".motion-safe\\:animate-pulse")).not.toBeNull();
  });

  it("keeps the chances on screen, marked stale, when a refresh failed", () => {
    vi.mocked(useSection).mockReturnValueOnce({
      status: "stale",
      data: WITH_CHANCES,
      reason: "HTTP 500",
      refreshing: false,
      retry: vi.fn(),
    });
    renderWithProviders(<ChancesGlance year={2026} round={19} />);

    expect(screen.getByRole("link", { name: /34% to win/ })).toBeInTheDocument();
    expect(screen.getByText("Couldn't refresh")).toBeInTheDocument();
  });
});
