"use client";

import { useReducedMotion } from "framer-motion";
import { useMemo } from "react";

import { Segmented } from "@/app/ui/Segmented";
import { rc } from "@/app/ui/tokens";
import { EYEBROW } from "@/app/ui/typography";

import { ModeledBadge } from "./AnalysisNotice";
import {
  ghostFrame,
  ghostInputs,
  ghostTitle,
  replayEnd,
  sectorEnds,
  sectorSplits,
  type GhostInputs,
  type Point,
} from "./ghostModel";
import { SectorTable, TrackMarks } from "./GhostSectors";
import { HeadToHeadCard } from "./HeadToHeadCard";
import { trackLayout } from "./trackMapGeometry";
import { useReplayClock, useThrottled, type ReplaySpeed } from "./useReplayClock";

import type { Codes } from "./headToHeadInsights";
import type { PairColours } from "./headToHeadModel";
import type { ComparisonResponse } from "./telemetryModel";

/** How often the live readout may change, so a screen reader is not read every frame. */
const ANNOUNCE_MS = 500;
const SPEEDS = [
  { value: "1", label: "1×" },
  { value: "4", label: "4×" },
  { value: "8", label: "8×" },
] as const;
const BUTTON =
  "rounded border border-rc-line bg-rc-raised px-3 py-1.5 font-mono text-[11px] font-semibold uppercase leading-none tracking-[0.14em] text-rc-ink";

/**
 * A car on the circuit; the map's y runs up, the SVG's down. Driver B is a ring a
 * size up, labelled on the other side, so two cars metres apart stay readable.
 */
function Dot({
  at,
  colour,
  code,
  radius,
  ring,
}: {
  at: Point;
  colour: string;
  code: string;
  radius: number;
  ring: boolean;
}) {
  const size = ring ? radius * 1.35 : radius;
  return (
    <g data-testid={`ghost-${code}`} transform={`translate(${at.x} ${-at.y})`}>
      <circle
        r={size}
        fill={ring ? "none" : colour}
        stroke={ring ? colour : rc.hero}
        strokeWidth={ring ? radius / 2 : radius / 4}
      />
      <text
        x={ring ? -radius * 1.8 : radius * 1.5}
        y={ring ? radius * 2.6 : -radius * 1.2}
        textAnchor={ring ? "end" : "start"}
        fill={rc.ink}
        fontSize={radius * 1.6}
        className="font-mono"
      >
        {code}
      </text>
    </g>
  );
}

function Row({ colour, code, value }: { colour: string; code: string; value: string }) {
  return (
    <div className="flex justify-between border-b border-rc-line-soft py-2 font-mono text-[13px] text-rc-ink">
      <span>
        <i className="mr-2 inline-block h-3.5 w-[3px] align-middle" style={{ background: colour }} />
        {code}
      </span>
      <b className="font-semibold tabular-nums">{value}</b>
    </div>
  );
}

function Player({ inputs, codes, colours }: { inputs: GhostInputs; codes: Codes; colours: PairColours }) {
  const reduced = useReducedMotion() ?? false;
  const end = useMemo(() => replayEnd(inputs.a, inputs.b), [inputs]);
  const clock = useReplayClock(end, reduced);
  const frame = useMemo(() => ghostFrame(inputs.a, inputs.b, inputs.map, clock.time), [inputs, clock.time]);
  const reading = useMemo(() => ({ frame, time: clock.time }), [frame, clock.time]);
  const said = useThrottled(reading, ANNOUNCE_MS);
  const { map } = inputs;
  const layout = useMemo(() => trackLayout(map.x, map.y, []), [map]);
  const { view, stroke, fontSize } = layout;
  const lapLength = inputs.a.distance[inputs.a.distance.length - 1];
  const ends = useMemo(() => sectorEnds(inputs.a, inputs.b, inputs.splits.a, inputs.splits.b), [inputs]);
  const sectors = sectorSplits(inputs.splits.a, inputs.splits.b, said.time);
  const radius = stroke * 1.6;

  return (
    <HeadToHeadCard
      eyebrow="Replay"
      title={ghostTitle(said.frame.leader, codes)}
      sub="Both laps start together at the line and run on one track."
      wide
    >
      <div className="grid gap-5 lg:grid-cols-[1fr_18rem]">
        <svg
          viewBox={`${view.minX} ${view.minY} ${view.width} ${view.height}`}
          className="h-auto max-h-[420px] w-full"
          role="img"
          aria-label={`${codes.a} and ${codes.b} running their laps on the circuit`}
        >
          <polyline
            points={map.x.map((x, index) => `${x},${-map.y[index]}`).join(" ")}
            fill="none"
            stroke={rc.dim}
            strokeWidth={stroke * 2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <TrackMarks map={map} lapLength={lapLength} ends={ends} stroke={stroke} fontSize={fontSize} />
          <Dot at={frame.posB} colour={colours.b} code={codes.b} radius={radius} ring />
          <Dot at={frame.posA} colour={colours.a} code={codes.a} radius={radius} ring={false} />
        </svg>
        <div>
          <div aria-live="polite" aria-atomic="true">
            <p className={EYEBROW}>{said.time.toFixed(1)} s</p>
            <p className="mt-3 font-display text-5xl font-bold leading-none text-rc-ink">
              {said.frame.gapSeconds.toFixed(3)}
              <small className="ml-1 text-lg text-rc-ink-3">s</small>
            </p>
            <p className={`${EYEBROW} mb-4 mt-2`}>{Math.round(said.frame.gapMetres)} m on track</p>
            <Row colour={colours.a} code={codes.a} value={`${Math.round(said.frame.speedA)} km/h`} />
            <Row colour={colours.b} code={codes.b} value={`${Math.round(said.frame.speedB)} km/h`} />
          </div>
          <SectorTable rows={sectors} codes={codes} colours={colours} />
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-rc-line pt-4">
        {!reduced && (
          <>
            <button type="button" className={BUTTON} onClick={clock.playing ? clock.pause : clock.play}>
              {clock.playing ? "Pause" : "Play"}
            </button>
            <Segmented
              label="Replay speed"
              options={SPEEDS}
              value={String(clock.speed) as `${ReplaySpeed}`}
              onChange={(value) => {
                clock.setSpeed(Number(value) as ReplaySpeed);
              }}
            />
          </>
        )}
        <input
          type="range"
          min={0}
          max={end}
          step="any"
          value={clock.time}
          aria-label="Replay position"
          aria-valuetext={`${clock.time.toFixed(1)} s of ${end.toFixed(1)} s`}
          onChange={(event) => {
            clock.seek(Number(event.target.value));
          }}
          className="min-w-40 flex-1 accent-f1-red"
        />
        <span className="font-mono text-xs tabular-nums text-rc-ink-3">{end.toFixed(3)} s</span>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-rc-ink-2">
        <ModeledBadge />
        Each car&apos;s distance is integrated from its speed and the lap is scaled to its official time, as the charts
        above are, so positions are modelled, not GPS.
        {reduced && " Playback is off under reduced motion: drag the scrubber."}
      </p>
    </HeadToHeadCard>
  );
}

/** The two laps run as ghosts on the circuit, from the comparison's own traces; nothing when the payload cannot support it. */
export function GhostReplay({
  data,
  codes,
  colours,
}: {
  data: ComparisonResponse;
  codes: Codes;
  colours: PairColours;
}) {
  const inputs = useMemo(() => ghostInputs(data), [data]);
  return inputs ? <Player inputs={inputs} codes={codes} colours={colours} /> : null;
}
