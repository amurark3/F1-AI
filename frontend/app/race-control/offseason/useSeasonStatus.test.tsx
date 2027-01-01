import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useServerStatus, type ServerState } from "@/app/hooks/useServerStatus";
import { OFF_SEASON_PUBLISHED } from "@/test/fixtures/seasonStatus";
import { apiUrl, server } from "@/test/msw/server";

import { useCurrentSeason } from "./useSeasonStatus";

import type { ReactNode } from "react";

vi.mock("@/app/hooks/useServerStatus", () => ({ useServerStatus: vi.fn() }));

const STATUS_URL = apiUrl("/api/race-control/season-status");

function freshCache({ children }: { children: ReactNode }) {
  return <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>;
}

describe("useCurrentSeason", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-01T00:00:00Z") });
    vi.mocked(useServerStatus).mockReturnValue({ status: "ready" } as ServerState);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("names no season until the status lands, then the site's, not the clock's", async () => {
    server.use(http.get(STATUS_URL, () => HttpResponse.json(OFF_SEASON_PUBLISHED)));
    const { result } = renderHook(() => useCurrentSeason(), { wrapper: freshCache });

    expect(result.current).toBeUndefined();
    await waitFor(() => expect(result.current).toBe(2026));
  });

  it("falls back to the clock when the status fails", async () => {
    server.use(http.get(STATUS_URL, () => new HttpResponse(null, { status: 500 })));
    const { result } = renderHook(() => useCurrentSeason(), { wrapper: freshCache });

    await waitFor(() => expect(result.current).toBe(2027));
  });

  it("asks nothing when disabled", () => {
    const { result } = renderHook(() => useCurrentSeason(false), { wrapper: freshCache });

    expect(result.current).toBeUndefined();
  });
});
