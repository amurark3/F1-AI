"use client";

import { API_BASE } from "@/app/constants/api";
import { predictedOrderHref } from "@/app/lib/entityLinks";
import { getTeamColor } from "@/app/lib/teamColors";
import { DriverName } from "@/app/ui/names/DriverName";
import { SectionSkeleton, StaleMark } from "@/app/ui/section/Section";
import { useSection } from "@/app/ui/section/useSection";

import { GlanceTile } from "../glance/GlanceTile";
import { formatChance } from "../grand-prix/predictionHelpers";

import type { DriverPrediction, PredictionsResponse } from "../grand-prix/predictionModel";

const SWR_OPTIONS = { revalidateOnFocus: false, dedupingInterval: 60_000 };
const SHOWN = 3;

type Chance = DriverPrediction & { win_pct: number };

/** The most likely winners, best first; only drivers the model gave a chance. */
function topChances(predictions: readonly DriverPrediction[]): Chance[] {
  return predictions
    .filter((row): row is Chance => row.win_pct != null)
    .sort((a, b) => b.win_pct - a.win_pct)
    .slice(0, SHOWN);
}

/**
 * The round's three likeliest winners from the stored prediction. A run the model could
 * not calibrate (or a snapshot from before chances existed) has no `win_pct`, and the
 * card hides rather than show zeros or name a favourite.
 */
export function ChancesGlance({ year, round }: { year: number; round: number | undefined }) {
  const snapshot = useSection<PredictionsResponse>(
    round === undefined ? null : `${API_BASE}/api/predictions/${year}/${round}/snapshot`,
    { config: SWR_OPTIONS },
  );

  if (round === undefined) return null;
  if (snapshot.status === "pending") return <SectionSkeleton className="h-[150px]" />;
  const leaders = topChances(snapshot.data?.predictions ?? []);
  if (leaders.length === 0) return null;
  const [favourite] = leaders;
  return (
    <div className="space-y-2">
      <GlanceTile
        href={predictedOrderHref(round)}
        eyebrow="Races · Prediction · chance to win"
        title={
          <>
            <DriverName name={favourite.driver_name} code={favourite.driver_code} variant="last" />{" "}
            {formatChance(favourite.win_pct)} to win
          </>
        }
      >
        {leaders.map((row, index) => (
          <span key={row.driver_code} className="flex items-center gap-2.5 py-0.5">
            <span className="w-3 font-mono text-[11px] text-rc-ink-3">{index + 1}</span>
            <span aria-hidden="true" className="h-2.5 w-1 rounded-sm" style={{ background: getTeamColor(row.team) }} />
            <span className="min-w-0 flex-1 text-rc-ink">
              <DriverName name={row.driver_name} code={row.driver_code} variant="codeLast" />
            </span>
            <span className="font-mono text-[12px] tabular-nums text-rc-ink-2">{formatChance(row.win_pct)}</span>
          </span>
        ))}
      </GlanceTile>
      {snapshot.status === "stale" && <StaleMark state={snapshot} className="justify-end" />}
    </div>
  );
}
