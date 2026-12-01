"use client";

import { useMemo, useState } from "react";

import { CIRCUIT_FRAME, CircuitMap } from "@/app/ui/CircuitMap";
import { Legend, type LegendItem } from "@/app/ui/Legend";
import { Segmented, type SegmentedOption } from "@/app/ui/Segmented";
import { f1, rc } from "@/app/ui/tokens";
import { EYEBROW } from "@/app/ui/typography";

import {
  buildOverlay,
  circuitTitle,
  overlayAriaLabel,
  overlayTitle,
  sourceLine,
  type CircuitLayout,
  type LayoutView,
  type MapView,
  type Overlay,
} from "./circuitNotes";
import { CircuitOverlay } from "./CircuitOverlay";

import type { RoundCircuit } from "./weekendTabModel";

const VIEWS = [
  { value: "circuit", label: "Circuit" },
  { value: "overtaking", label: "Overtaking" },
  { value: "sectors", label: "Sectors" },
] as const;

/** The three views; overtaking and sectors carry the lock reason until the FIA note is read. */
function viewOptions(lock: string | null): ReadonlyArray<SegmentedOption<MapView>> {
  return VIEWS.map((view) => (view.value === "circuit" || lock === null ? view : { ...view, locked: lock }));
}

const SECTOR_SWATCHES = [rc.sector1, rc.sector2, rc.sector3] as const;

function legendItems(layout: CircuitLayout, overlay: Overlay, view: LayoutView): LegendItem[] {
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

type CircuitMapData = NonNullable<RoundCircuit["map"]>;

/** One of the two views the FIA note unlocks: the map with its overlay, and a key. */
function LayoutView({
  map,
  name,
  layout,
  view,
}: {
  map: CircuitMapData;
  name: string;
  layout: CircuitLayout;
  view: LayoutView;
}) {
  const overlay = useMemo(() => buildOverlay(map, layout), [map, layout]);
  return (
    <>
      <div className="relative flex-1">
        <CircuitMap
          map={map}
          name={name}
          label={overlayAriaLabel(name, overlayTitle(layout, view))}
          overlay={<CircuitOverlay map={map} overlay={overlay} view={view} />}
        />
      </div>
      <Legend items={legendItems(layout, overlay, view)} label="Map key" className="mt-3.5" />
    </>
  );
}

/** The map and its view switch: the plain circuit first, overtaking and sectors locked until the note is read. */
function MapViews({
  map,
  name,
  layout,
  lock,
}: {
  map: CircuitMapData;
  name: string;
  layout: CircuitLayout | null;
  lock: string | null;
}) {
  const [view, setView] = useState<MapView>("circuit");
  // Overtaking and sectors need the note; without it (only after a failed first load) the circuit shows.
  const layoutView = layout && view !== "circuit" ? view : null;
  return (
    <>
      <div className="mb-3 flex flex-col items-start gap-3">
        <p className={EYEBROW}>{layout && layoutView ? overlayTitle(layout, layoutView) : circuitTitle(map, layout)}</p>
        <Segmented options={viewOptions(lock)} value={layoutView ?? "circuit"} onChange={setView} label="Map view" />
      </div>
      {layout && layoutView ? (
        <LayoutView map={map} name={name} layout={layout} view={layoutView} />
      ) : (
        <div className="relative flex-1">
          <CircuitMap map={map} name={name} />
        </div>
      )}
    </>
  );
}

/**
 * The hero's circuit figure: the plain circuit by default, and the views the
 * FIA circuit-map note unlocks (where straight mode and overtaking happen,
 * and the three timing sectors), locked with the reason until it is read.
 */
export function CircuitFigure({
  circuit,
  name,
  layout,
  lock,
}: {
  circuit: RoundCircuit | undefined;
  name: string;
  layout: CircuitLayout | null;
  lock: string | null;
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
      <MapViews map={circuit.map} name={name} layout={layout} lock={lock} />
      <figcaption className="mt-2 text-right font-mono text-[10px] uppercase tracking-[0.16em] text-rc-ink-3">
        Layout · {circuit.map.source} {circuit.map.season}
        {layout ? ` · Zones · ${sourceLine(layout.source)}` : ""}
      </figcaption>
    </figure>
  );
}
