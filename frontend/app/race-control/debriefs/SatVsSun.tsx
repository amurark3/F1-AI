"use client";

import { useSeasonDirectory } from "@/app/race-control/profiles/EntityLinks";
import { PanelHeading } from "@/app/ui/PanelHeading";
import { SlopeChart } from "@/app/ui/SlopeChart";

import { paceRows, satSunItems, satSunTitle } from "./paceModel";

import type { DebriefSummary, RacePace } from "./debriefTypes";

const CARD = "rounded-md border border-rc-line bg-(--surface) p-5 sm:p-6";

/** Each car's qualifying rank against its race-pace rank, both as a gap to the fastest in %. */
export function SatVsSun({ pace, summary }: { pace: RacePace; summary: DebriefSummary }) {
  const directory = useSeasonDirectory();
  const rows = paceRows(pace, summary);
  const items = satSunItems(pace, rows);
  if (items.length === 0) {
    return (
      <div className={CARD}>
        <PanelHeading eyebrow="Saturday vs Sunday · pace rank" />
        <p className="text-sm text-rc-ink-3">
          Qualifying times are not available for this round, so Saturday and Sunday cannot be compared.
        </p>
      </div>
    );
  }
  return (
    <figure className={CARD}>
      <PanelHeading
        eyebrow="Saturday vs Sunday · pace rank"
        title={satSunTitle(rows, directory)}
        sub="Best qualifying lap against corrected race pace, each as a gap to the fastest car in % · coloured = rank changed"
      />
      <SlopeChart
        items={items}
        label="Qualifying rank against race-pace rank"
        startLabel="Qualifying"
        endLabel="Race pace"
        nameHeader="Driver"
      />
      <figcaption className="mt-4 text-xs text-rc-ink-3">
        Gaps in % because a low-fuel qualifying lap and a race lap on fuel are different lengths of time. Qualifying =
        the driver&apos;s best lap in Q1, Q2 or Q3; sprint qualifying is ignored.
      </figcaption>
    </figure>
  );
}
