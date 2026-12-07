"use client";

import { API_BASE } from "@/app/constants/api";
import type { SeasonStatus } from "@/app/lib/server/seasonStatus";
import { useSection, type SectionResult } from "@/app/ui/section/useSection";

/** Moves a few times a year: no refetch on focus, a five-minute dedupe. */
const CONFIG = { revalidateOnFocus: false, dedupingInterval: 300_000 };

/** Which view the Command Center shows, and what is known of next season. */
export function useSeasonStatus(seed: SeasonStatus | null): SectionResult<SeasonStatus> {
  return useSection<SeasonStatus>(`${API_BASE}/api/race-control/season-status`, { seed, config: CONFIG });
}
