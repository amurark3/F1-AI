"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { chartTheme } from "@/app/ui/chartTheme";
import { rc } from "@/app/ui/tokens";
import { useChartAnimation } from "@/app/ui/useChartAnimation";

import { DriverLegend, HeadToHeadCard } from "./HeadToHeadCard";
import { brakeTitle, deltaTitle, gearTitle, speedTitle, throttleTitle, type Codes } from "./headToHeadInsights";
import { DASH_B, type PairColours, type TraceRow } from "./headToHeadModel";

import type { FadeZones } from "./energyModel";
import type { ReactNode } from "react";

interface TraceSpec {
  eyebrow: string;
  unit: string;
  keys: [keyof TraceRow, keyof TraceRow];
  height: number;
  title: (rows: TraceRow[], codes: Codes) => string;
  step?: boolean;
  domain?: [number, number];
  /** How one value reads on the axis and in the tooltip; defaults to the number and unit. */
  format?: (value: number) => string;
}

const SPECS: TraceSpec[] = [
  { eyebrow: "Speed", unit: "km/h", keys: ["speed_a", "speed_b"], height: 190, title: speedTitle },
  {
    eyebrow: "Throttle",
    unit: "%",
    keys: ["throttle_a", "throttle_b"],
    height: 150,
    domain: [0, 100],
    title: throttleTitle,
  },
  {
    eyebrow: "Brake",
    unit: "on/off",
    keys: ["brake_a", "brake_b"],
    height: 110,
    step: true,
    domain: [0, 100],
    format: (value) => (value > 0 ? "on" : "off"),
    title: brakeTitle,
  },
  { eyebrow: "Gear", unit: "", keys: ["gear_a", "gear_b"], height: 150, step: true, domain: [1, 8], title: gearTitle },
];

const MARGIN = { top: 4, right: 12, bottom: 0, left: 0 };

interface TraceTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{ payload: TraceRow }>;
  /** The channel shown; null for the gap chart. */
  spec: TraceSpec | null;
  codes: Codes;
}

function read(spec: TraceSpec, value: number): string {
  return spec.format?.(value) ?? `${value} ${spec.unit}`.trim();
}

export function TraceTooltip({ active, payload, spec, codes }: TraceTooltipProps) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  const lines = spec
    ? spec.keys.map((key, side) => `${side === 0 ? codes.a : codes.b} ${read(spec, row[key])}`)
    : [`${codes.b} ${row.delta > 0 ? "behind" : "ahead"} by ${Math.abs(row.delta).toFixed(3)}s`];
  return (
    <div style={chartTheme.tooltip.contentStyle} className="font-mono text-[11px]">
      <p className="text-rc-ink-3">{Math.round(row.distance)} m</p>
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
}

const axisX = {
  ...chartTheme.axis,
  dataKey: "distance",
  type: "number" as const,
  domain: ["dataMin", "dataMax"] as [string, string],
  tickFormatter: (value: number) => `${Math.round(value / 100) / 10} km`,
};

const HATCH = "repeating-linear-gradient(135deg, transparent 0 3px, var(--surface) 3px 6px)";

/** The width of the speed axis, which the lanes' driver codes fill so the lanes start where the plot does. */
const AXIS_WIDTH = 44;

/**
 * Two thin lanes under the speed plot, one per driver in their colour (B hatched, as B is dashed above): where
 * each car slowed with the throttle flat. They share the plot's left and right edges.
 */
function FadeLanes({
  rows,
  fades,
  colours,
  codes,
}: {
  rows: TraceRow[];
  fades: FadeZones;
  colours: PairColours;
  codes: Codes;
}) {
  const first = rows[0].distance;
  const span = rows[rows.length - 1].distance - first;
  const lanes = [
    { code: codes.a, zones: fades.a, colour: colours.a, hatch: undefined },
    { code: codes.b, zones: fades.b, colour: colours.b, hatch: HATCH },
  ];
  return (
    <div role="group" aria-label="Full-throttle speed loss" className="mt-1 space-y-1">
      {lanes.map((lane) => (
        <div key={lane.code} className="flex items-center">
          <span className="shrink-0 font-mono text-[10px] text-rc-ink-3" style={{ width: AXIS_WIDTH }}>
            {lane.code}
          </span>
          <div className="relative h-2 flex-1 bg-rc-line-soft" style={{ marginRight: MARGIN.right }}>
            {lane.zones.map(([from, to]) => (
              <span
                key={from}
                data-zone={`${Math.round(from)}-${Math.round(to)}`}
                className="absolute inset-y-0"
                style={{
                  left: `${((from - first) / span) * 100}%`,
                  width: `${((to - from) / span) * 100}%`,
                  minWidth: 3,
                  backgroundColor: lane.colour,
                  backgroundImage: lane.hatch,
                }}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function ChannelCard({
  rows,
  spec,
  colours,
  codes,
  fades,
}: {
  rows: TraceRow[];
  spec: TraceSpec;
  colours: PairColours;
  codes: Codes;
  fades?: FadeZones;
}) {
  const animation = useChartAnimation();
  const type = spec.step ? "stepAfter" : "monotone";
  return (
    <HeadToHeadCard eyebrow={spec.eyebrow} title={spec.title(rows, codes)} sub={spec.unit || undefined}>
      <ResponsiveContainer width="100%" height={spec.height}>
        <LineChart data={rows} margin={MARGIN}>
          <CartesianGrid {...chartTheme.grid} vertical={false} />
          <XAxis {...axisX} />
          <YAxis
            {...chartTheme.axis}
            width={AXIS_WIDTH}
            domain={spec.domain ?? ["auto", "auto"]}
            tickFormatter={spec.format}
          />
          <Tooltip {...chartTheme.tooltip} content={<TraceTooltip spec={spec} codes={codes} />} />
          <Line
            type={type}
            dataKey={spec.keys[0]}
            stroke={colours.a}
            strokeWidth={2}
            dot={false}
            {...animation.series}
          />
          <Line
            type={type}
            dataKey={spec.keys[1]}
            stroke={colours.b}
            strokeWidth={2}
            strokeDasharray={DASH_B}
            dot={false}
            {...animation.series}
          />
        </LineChart>
      </ResponsiveContainer>
      {fades && rows.length > 1 && <FadeLanes rows={rows} fades={fades} colours={colours} codes={codes} />}
      <DriverLegend colours={colours} codes={codes} />
    </HeadToHeadCard>
  );
}

/** The smoothed gap along the lap; it ends on the official lap-time gap. */
function DeltaCard({ rows, codes, colours }: { rows: TraceRow[]; codes: Codes; colours: PairColours }) {
  const animation = useChartAnimation();
  // A symmetric scale keeps the zero line meaningful even when one driver leads throughout.
  const limit = Math.max(0.01, ...rows.map((row) => Math.abs(row.delta))) * 1.12;
  const bandLabel = { fill: rc.ink2, fontSize: 11 };
  return (
    <HeadToHeadCard eyebrow="Delta" title={deltaTitle(rows, codes)} sub="Seconds, smoothed · ends at the official gap">
      <ResponsiveContainer width="100%" height={258}>
        <LineChart data={rows} margin={MARGIN}>
          <CartesianGrid {...chartTheme.grid} vertical={false} />
          <XAxis {...axisX} />
          <YAxis {...chartTheme.axis} width={AXIS_WIDTH} domain={[-limit, limit]} allowDataOverflow />
          <ReferenceArea
            y1={0}
            y2={limit}
            fill={colours.a}
            fillOpacity={0.14}
            label={{ ...bandLabel, value: `${codes.a} ahead`, position: "insideTopLeft" }}
          />
          <ReferenceArea
            y1={-limit}
            y2={0}
            fill={colours.b}
            fillOpacity={0.08}
            label={{ ...bandLabel, value: `${codes.b} ahead`, position: "insideBottomLeft" }}
          />
          <ReferenceLine y={0} stroke={rc.ink3} />
          <Tooltip {...chartTheme.tooltip} content={<TraceTooltip spec={null} codes={codes} />} />
          <Line type="monotone" dataKey="delta" stroke={rc.ink} strokeWidth={2} dot={false} {...animation.series} />
        </LineChart>
      </ResponsiveContainer>
    </HeadToHeadCard>
  );
}

/** The gap, speed, throttle, brake and gear against distance, each its own card with its own title. */
export function TelemetryTraces({
  rows,
  colours,
  codes,
  fades,
  miniSectorMap,
}: {
  rows: TraceRow[];
  colours: PairColours;
  codes: Codes;
  miniSectorMap?: ReactNode;
  /** Where each car slowed at full throttle; drawn as two lanes under the speed plot. */
  fades?: FadeZones;
}) {
  const [speed, ...rest] = SPECS;
  return (
    <>
      <div
        className={`grid items-start gap-5 lg:col-span-2 ${miniSectorMap ? "lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]" : ""}`}
      >
        {miniSectorMap}
        <DeltaCard rows={rows} codes={codes} colours={colours} />
      </div>
      <ChannelCard rows={rows} spec={speed} colours={colours} codes={codes} fades={fades} />
      {rest.map((spec) => (
        <ChannelCard key={spec.eyebrow} rows={rows} spec={spec} colours={colours} codes={codes} />
      ))}
    </>
  );
}
