"use client";

import { useId, useMemo, useState } from "react";

import { CIRCUIT_FRAME, CircuitMap } from "@/app/ui/CircuitMap";
import { Legend, type LegendItem } from "@/app/ui/Legend";
import { Segmented } from "@/app/ui/Segmented";
import { f1, rc } from "@/app/ui/tokens";
import { EYEBROW } from "@/app/ui/typography";

import {
  buildOverlay,
  overlayAriaLabel,
  overlayTitle,
  sourceLine,
  type CircuitLayout,
  type MapView,
  type Overlay,
} from "./circuitNotes";
import { CircuitOverlay } from "./CircuitOverlay";

import type { RoundCircuit } from "./weekendTabModel";

const VIEWS = [
  { value: "overtaking", label: "Overtaking" },
  { value: "sectors", label: "Sectors" },
] as const;

const SECTOR_SWATCHES = [rc.sector1, rc.sector2, rc.sector3] as const;

function legendItems(layout: CircuitLayout, overlay: Overlay, view: MapView): LegendItem[] {
  if (view === "sectors") {
    return [
      ...layout.sectors_km.map((km, i) => ({
        label: `S${i + 1} ${km.toFixed(3)} km`,
        color: SECTOR_SWATCHES[i],
      })),
      { label: `Lap ${layout.lap_km.toFixed(3)} km` },
    ];
  }
  const mark = overlay.overtake;
  return [
    { label: "Straight mode, normal grip (A1…)", color: f1.straightMode },
    ...(mark?.detection ? [{ label: "Overtake detection · ring", color: rc.ink, mark: "outline" as const }] : []),
    ...(mark?.activation ? [{ label: "Overtake activation · diamond", color: rc.ink }] : []),
  ];
}

/** The circuit map with its overtaking and sectors views, for a round whose FIA circuit-map note was read. */
function LayoutMap({
  map,
  name,
  layout,
}: {
  map: NonNullable<RoundCircuit["map"]>;
  name: string;
  layout: CircuitLayout;
}) {
  const [view, setView] = useState<MapView>("overtaking");
  const overlay = useMemo(() => buildOverlay(map, layout), [map, layout]);
  const titleId = useId();
  const title = overlayTitle(layout, view);
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p id={titleId} className={EYEBROW}>
          {title}
        </p>
        <Segmented options={VIEWS} value={view} onChange={setView} label="Map view" />
      </div>
      <div className="relative flex-1">
        <CircuitMap
          map={map}
          name={name}
          label={overlayAriaLabel(name, title)}
          overlay={<CircuitOverlay map={map} overlay={overlay} view={view} />}
        />
      </div>
      <Legend items={legendItems(layout, overlay, view)} label="Map key" className="mt-3.5" />
    </>
  );
}

/**
 * The hero's circuit figure. Without the FIA circuit-map note it is the plain
 * outline; with it, a toggle between where straight mode and overtaking
 * happen and the three timing sectors.
 */
export function CircuitFigure({
  circuit,
  name,
  layout,
}: {
  circuit: RoundCircuit | undefined;
  name: string;
  layout: CircuitLayout | null;
}) {
  if (!circuit?.map) {
    return (
      <div
        className={`flex h-full items-center justify-center rounded-md border border-dashed border-rc-line text-sm text-rc-ink-3 ${CIRCUIT_FRAME}`}
      >
        Circuit map unavailable
      </div>
    );
  }
  return (
    <figure
      className={`flex h-full flex-col rounded-md border border-rc-line bg-rc-hero p-5 sm:p-[22px] ${CIRCUIT_FRAME}`}
    >
      {layout ? (
        <LayoutMap map={circuit.map} name={name} layout={layout} />
      ) : (
        <div className="relative flex-1">
          <CircuitMap map={circuit.map} name={name} />
        </div>
      )}
      <figcaption className="mt-2 text-right font-mono text-[10px] uppercase tracking-[0.16em] text-rc-ink-3">
        Layout · {circuit.map.source} {circuit.map.season}
        {layout ? ` · Zones · ${sourceLine(layout.source)}` : ""}
      </figcaption>
    </figure>
  );
}
