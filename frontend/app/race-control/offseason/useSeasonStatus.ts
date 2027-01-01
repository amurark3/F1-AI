"use client";

import { API_BASE } from "@/app/constants/api";
import type { SeasonStatus } from "@/app/lib/server/seasonStatus";
import { useSection, type SectionResult } from "@/app/ui/section/useSection";

/** Moves a few times a year: no refetch on focus, a five-minute dedupe. */
const CONFIG = { revalidateOnFocus: false, dedupingInterval: 300_000 };

const STATUS_URL = `${API_BASE}/api/race-control/season-status`;

/** Which view the Command Center shows, and what is known of next season. */
export function useSeasonStatus(seed: SeasonStatus | null): SectionResult<SeasonStatus> {
  return useSection<SeasonStatus>(STATUS_URL, { seed, config: CONFIG });
}

/**
 * The season the site reports on, as the server's `currentSeason`; undefined until the
 * status says, so nothing asks for a season that has no data. The clock answers when it failed.
 * `enabled: false` reads nothing.
 */
export function useCurrentSeason(enabled = true): number | undefined {
  const { status, data } = useSection<SeasonStatus>(enabled ? STATUS_URL : null, { config: CONFIG });
  return status === "failed" ? new Date().getUTCFullYear() : data?.current;
}
