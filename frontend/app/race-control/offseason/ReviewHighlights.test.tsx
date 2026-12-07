import { act, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useServerStatus, type ServerState } from "@/app/hooks/useServerStatus";
import { SEASON_AWARDS } from "@/test/fixtures/seasonReview";
import { apiUrl, server } from "@/test/msw/server";
import { renderWithProviders } from "@/test/render";

import { ReviewHighlights } from "./ReviewHighlights";

vi.mock("@/app/hooks/useServerStatus", () => ({ useServerStatus: vi.fn() }));

describe("ReviewHighlights", () => {
  beforeEach(() => {
    vi.mocked(useServerStatus).mockReturnValue({ status: "ready" } as ServerState);
  });

  it("shows only the highlighted awards and links to the whole review", async () => {
    server.use(http.get(apiUrl("/api/champions/2026/awards"), () => HttpResponse.json(SEASON_AWARDS)));
    await act(() => {
      renderWithProviders(<ReviewHighlights season={2026} />);
      return Promise.resolve();
    });

    expect(screen.getByRole("heading", { level: 2, name: "2026 in review" })).toBeInTheDocument();
    const list = await screen.findByRole("list", { name: "2026 season awards" });
    expect(within(list).getByText("Most wins")).toBeInTheDocument();
    expect(within(list).getByText("Most pole positions")).toBeInTheDocument();
    expect(within(list).getByText("Most places gained")).toBeInTheDocument();
    expect(within(list).queryByText("Points in most races")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Full season review →" })).toHaveAttribute(
      "href",
      "/race-control/champions/2026#season-awards",
    );
    const tile = within(list).getByRole("link", {
      name: /^Most wins: Kimi Antonelli, 2 wins\. Open the 2026 season review$/,
    });
    expect(tile).toHaveAttribute("href", "/race-control/champions/2026#season-awards");
    expect(within(list).getAllByRole("link")).toHaveLength(3);
  });
});
