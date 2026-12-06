"use client";

import { API_BASE } from "@/app/constants/api";
import { racePaceHref } from "@/app/lib/entityLinks";
import { useSeasonDirectory } from "@/app/race-control/profiles/EntityLinks";
import { SectionSkeleton, StaleMark } from "@/app/ui/section/Section";
import { useSection } from "@/app/ui/section/useSection";

import { paceGlance, paceRows } from "../debriefs/paceModel";
import { GlanceTile } from "../glance/GlanceTile";

import type { DebriefSummary, RacePace } from "../debriefs/debriefTypes";

/** A classified race stops changing: no refetch on focus. */
const CONFIG = { revalidateOnFocus: false, dedupingInterval: 120_000 };

/**
 * The last race's fastest car, from the debrief's corrected race pace (no per-compound
 * offset yet, so the wording stays as the debrief's). It has no data of its own to show
 * before the pace and the classification both land, and hides when either is missing.
 */
export function PaceGlance({ year, round }: { year: number; round: number | null }) {
  const base = round === null ? null : `${API_BASE}/api/race-control/debrief/${year}/${round}`;
  const pace = useSection<RacePace>(base && `${base}/pace`, { config: CONFIG });
  const summary = useSection<DebriefSummary>(base, { config: CONFIG });
  const directory = useSeasonDirectory();

  if (round === null) return null;
  if (pace.status === "pending" || summary.status === "pending") return <SectionSkeleton className="h-[150px]" />;
  if (!pace.data || !summary.data) return null;
  const glance = paceGlance(paceRows(pace.data, summary.data), directory);
  if (glance === null) return null;
  return (
    <div className="space-y-2">
      <GlanceTile href={racePaceHref(round, year)} eyebrow={`Races · Race pace · R${round}`} title={glance.title}>
        {glance.detail}
      </GlanceTile>
      {(pace.status === "stale" || summary.status === "stale") && (
        <StaleMark state={pace.status === "stale" ? pace : summary} className="justify-end" />
      )}
    </div>
  );
}
