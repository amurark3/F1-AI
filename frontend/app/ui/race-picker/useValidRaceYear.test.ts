import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useDebriefUrl } from "@/app/race-control/debriefs/useDebriefUrl";
import { useHubUrlState } from "@/app/race-control/grand-prix/useHubUrlState";
import { useRewindUrl } from "@/app/race-control/rewind/useRewindUrl";
import { useTelemetryParams } from "@/app/race-control/telemetry/useTelemetryParams";

const nav = vi.hoisted(() => ({ search: "", replace: vi.fn() }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(nav.search),
  useRouter: () => ({ replace: nav.replace }),
  usePathname: () => "/race-control/page",
}));

describe.each([
  ["Grand Prix", useHubUrlState],
  ["Telemetry", useTelemetryParams],
  ["Debrief", useDebriefUrl],
  ["Rewind", useRewindUrl],
] as const)("the %s URL", (_page, useUrl) => {
  beforeEach(() => {
    nav.replace.mockClear();
  });

  it.each(["year=1997", "year=2027&round=5", "year=abc", "year="])("drops ?%s whole", (search) => {
    nav.search = search;
    renderHook(() => useUrl(2026));

    expect(nav.replace).toHaveBeenCalledWith("/race-control/page", { scroll: false });
  });

  it.each(["", "round=5", "year=2023&round=5", "year=2026"])("leaves ?%s alone", (search) => {
    nav.search = search;
    renderHook(() => useUrl(2026));

    expect(nav.replace).not.toHaveBeenCalled();
  });
});
