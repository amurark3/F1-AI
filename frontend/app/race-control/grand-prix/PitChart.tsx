"use client";

import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, XAxis, YAxis } from "recharts";

import { chartTheme } from "@/app/ui/chartTheme";
import { rc } from "@/app/ui/tokens";
import { useChartAnimation } from "@/app/ui/useChartAnimation";

import type { PitPoint } from "./pitWindowModel";

const MARGIN = { top: 12, right: 16, bottom: 8, left: 4 };
const BEST_RADIUS = 6;
const RADIUS = 3.5;

interface DotProps {
  cx?: number;
  cy?: number;
  payload?: PitPoint;
}

/** Positions gained, in `rc-gain`; every other stop lap in the quiet ink, and the best lap ringed. */
export function PitDot({ cx, cy, payload, bestLap }: DotProps & { bestLap: number }) {
  if (cx === undefined || cy === undefined || payload === undefined) return <g />;
  const best = payload.lap === bestLap;
  return (
    <circle
      cx={cx}
      cy={cy}
      r={best ? BEST_RADIUS : RADIUS}
      fill={payload.gap > 0 ? rc.gain : rc.ink3}
      stroke={best ? rc.ink : "none"}
      strokeWidth={2}
    />
  );
}

const signed = (value: number) => `${value > 0 ? "+" : ""}${value.toFixed(1)} s`;

/** The gap to the rival for each lap the car could stop on, with the tyre model's band behind it. */
export function PitChart({
  points,
  bestLap,
  rival,
  label,
}: {
  points: PitPoint[];
  bestLap: number;
  rival: string;
  label: string;
}) {
  const { series } = useChartAnimation();
  const data = points.map((p) => ({ ...p, band: [p.low, p.high] }));
  return (
    <div role="img" aria-label={label} className="overflow-x-auto">
      <div className="min-w-[640px]">
        <ResponsiveContainer width="100%" height={260}>
          <ComposedChart data={data} margin={MARGIN}>
            <CartesianGrid {...chartTheme.grid} vertical={false} />
            <XAxis {...chartTheme.axis} dataKey="lap" tickFormatter={(lap: number) => `L${lap}`} />
            <YAxis {...chartTheme.axis} width={56} tickFormatter={signed} />
            <ReferenceLine
              y={0}
              stroke={rc.ink3}
              label={{ value: `AHEAD OF ${rival} ↑`, position: "insideTopLeft", fill: rc.gain, fontSize: 10 }}
            />
            <ReferenceLine
              y={0}
              stroke="none"
              label={{ value: "BEHIND ↓", position: "insideBottomLeft", fill: rc.ink3, fontSize: 10 }}
            />
            <Area dataKey="band" stroke="none" fill={rc.dim} fillOpacity={0.45} {...series} />
            <Line
              dataKey="gap"
              stroke={rc.ink}
              strokeWidth={2}
              dot={(props: DotProps) => <PitDot {...props} bestLap={bestLap} />}
              activeDot={false}
              {...series}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
