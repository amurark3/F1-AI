"use client";

import { useMemo } from "react";

import { Legend } from "@/app/ui/Legend";

import { HeadToHeadCard } from "./HeadToHeadCard";
import { type Codes, lapTitle, mapTitle } from "./headToHeadInsights";
import { gainLabel, miniSectorAt, winnerColour, type PairColours } from "./headToHeadModel";
import { formatLapTime } from "./telemetryModel";
import { TrackMap } from "./TrackMap";
import { EVEN_COLOUR } from "./trackMapGeometry";

import type { ComparisonResponse, Stretch } from "./telemetryModel";

interface CardProps {
  data: ComparisonResponse;
  colours: PairColours;
  codes: Codes;
  /** The qualifying part both laps come from ("Q3"), named in the title. */
  part?: string | null;
}

function DriverCodeChip({ code, colour }: { code: string; colour: string }) {
  return (
    <span
      className="rounded-sm border-l-2 bg-rc-line-soft px-1.5 py-0.5 font-mono text-xs font-semibold text-rc-ink"
      style={{ borderColor: colour }}
    >
      {code}
    </span>
  );
}

function SectorTime({
  code,
  colour,
  time,
  fastest,
}: {
  code: string;
  colour: string;
  time: number | null;
  fastest: boolean;
}) {
  return (
    <p className="flex items-center gap-2">
      <DriverCodeChip code={code} colour={colour} />
      <span className={`font-mono text-lg tabular-nums ${fastest ? "font-bold text-rc-ink" : "text-rc-ink-2"}`}>
        {formatLapTime(time)}
      </span>
    </p>
  );
}

/** Each driver's lap, then each sector with its winner. */
export function LapCard({ data, colours, codes, part = null }: CardProps) {
  const sectors = data.sectors ?? [];
  return (
    <HeadToHeadCard
      wide
      eyebrow="Lap"
      title={part ? `${part} · ${lapTitle(data.gap, codes)}` : lapTitle(data.gap, codes)}
      sub={
        <>
          <DriverCodeChip code={codes.a} colour={colours.a} /> {formatLapTime(data.a?.lap.time)} ·{" "}
          <DriverCodeChip code={codes.b} colour={colours.b} /> {formatLapTime(data.b?.lap.time)} · best counted laps
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-3">
        {sectors.map((sector) => {
          const gain = sector.gain;
          const faster = gain !== null && gain > 0 ? "a" : "b";
          let result = "No comparison";
          if (gain !== null) result = gain === 0 ? "level" : gainLabel({ gain, faster }, codes);
          return (
            <div key={sector.sector} className="rounded border border-rc-line-soft px-3 py-2.5">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.22em] text-rc-ink-3">
                Sector {sector.sector}
              </p>
              <div className="mt-2 space-y-1">
                <SectorTime code={codes.a} colour={colours.a} time={sector.a} fastest={gain !== null && gain > 0} />
                <SectorTime code={codes.b} colour={colours.b} time={sector.b} fastest={gain !== null && gain < 0} />
              </div>
              <p className="mt-2 font-mono text-xs text-rc-ink-2">{result}</p>
            </div>
          );
        })}
      </div>
    </HeadToHeadCard>
  );
}

/** The circuit coloured by who was faster through each mini-sector. */
export function MiniSectorCard({
  data,
  colours,
  codes,
  map,
}: CardProps & { map: NonNullable<ComparisonResponse["map"]> }) {
  const stretches = useMemo(() => data.mini_sectors ?? [], [data.mini_sectors]);
  const owner = useMemo(() => miniSectorAt(stretches, map.distance), [stretches, map.distance]);
  const at = (index: number) => stretches[owner[index]] as Stretch | undefined;
  return (
    <HeadToHeadCard eyebrow="Mini-sectors" title={mapTitle(stretches, codes)}>
      <TrackMap
        x={map.x}
        y={map.y}
        colourAt={(index) => winnerColour(at(index)?.faster ?? "even", colours)}
        svgClassName="h-auto max-h-[220px] w-full"
        corners={data.corner_markers}
        readout={(index) => {
          const stretch = at(index);
          return `${Math.round(map.distance[index])} m · ${stretch ? `${stretch.label} · ${gainLabel(stretch, codes)}` : "-"}`;
        }}
        ariaLabel={`Circuit coloured by who was faster in each of ${stretches.length} mini-sectors`}
      />
      <Legend
        className="mt-3.5"
        label="Mini-sector winner"
        items={[
          { label: `${codes.a} faster`, color: colours.a },
          { label: `${codes.b} faster`, color: colours.b },
          { label: "even", color: EVEN_COLOUR },
        ]}
      />
      {stretches.length > 0 && (
        <details className="mt-3 border-t border-rc-line-soft pt-2">
          <summary className="cursor-pointer text-xs text-rc-ink-2">Mini-sector times gained</summary>
          <ol className="mt-2 grid gap-x-3 gap-y-1.5 font-mono text-[11px] text-rc-ink-2 sm:grid-cols-2">
            {stretches.map((stretch) => (
              <li key={stretch.start}>
                <span className="block text-rc-ink-3">{stretch.label}</span>
                <span>{gainLabel(stretch, codes)}</span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </HeadToHeadCard>
  );
}
