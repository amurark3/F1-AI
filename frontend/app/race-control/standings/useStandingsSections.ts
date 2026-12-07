"use client";

import { API_BASE } from "@/app/constants/api";
import { useSection, type SectionResult } from "@/app/ui/section/useSection";

import { whatIfPath, type WhatIfQuery, type WhatIfResponse } from "./whatIfModel";

import type { StandingsProgression } from "./standingsModel";
import type { TeamsResponse } from "./teamsModel";
import type { OddsKind, TitleOddsResponse } from "./titleOddsModel";
import type { OverviewShell } from "../components/CommandCenterPanels";

/** Standings move once a race weekend: no refetch on focus, a long dedupe. */
const CONFIG = { revalidateOnFocus: false, dedupingInterval: 180_000 };

/** The championship tables, rows and freshness. */
export function useTeams(year: number, seed: TeamsResponse | null): SectionResult<TeamsResponse> {
  return useSection<TeamsResponse>(`${API_BASE}/api/race-control/teams/${year}`, { seed, config: CONFIG });
}

/** The overview shell, for the stakes. `RaceStatusChip` already fetches this key, so SWR dedupes it. */
export function useShell(year: number, seed: OverviewShell | null): SectionResult<OverviewShell> {
  return useSection<OverviewShell>(`${API_BASE}/api/race-control/overview/${year}/shell`, { seed, config: CONFIG });
}

/** Each round's table, and the round each title was clinched. */
export function useProgression(year: number, seed: StandingsProgression | null): SectionResult<StandingsProgression> {
  return useSection<StandingsProgression>(`${API_BASE}/api/race-control/standings/${year}/progression`, {
    seed,
    config: CONFIG,
  });
}

/** The season simulated round by round; no server seed, it fills in the browser. */
export function useTitleOdds(year: number, kind: OddsKind): SectionResult<TitleOddsResponse> {
  return useSection<TitleOddsResponse>(`${API_BASE}/api/standings/${year}/title-odds?kind=${kind}`, {
    config: CONFIG,
  });
}

/**
 * One title-odds scenario: `driver` finishes `finish` in the round after `afterRound`. The previous
 * scenario's table stays (`refreshing` says the next is out) while a new one loads.
 */
export function useWhatIf(query: WhatIfQuery): SectionResult<WhatIfResponse> {
  return useSection<WhatIfResponse>(`${API_BASE}${whatIfPath(query)}`, {
    config: { ...CONFIG, keepPreviousData: true },
  });
}

/** The server render's three payloads, as promises the sections `use()`; each may resolve to null. */
export interface StandingsSeeds {
  teams: Promise<TeamsResponse | null>;
  shell: Promise<OverviewShell | null>;
  progression: Promise<StandingsProgression | null>;
}
