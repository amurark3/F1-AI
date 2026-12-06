"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  XAxis,
  YAxis,
} from "recharts";

import { API_BASE } from "@/app/constants/api";
import { chartTheme } from "@/app/ui/chartTheme";
import { PanelHeading } from "@/app/ui/PanelHeading";
import { Section } from "@/app/ui/section/Section";
import { useSection } from "@/app/ui/section/useSection";
import { Segmented } from "@/app/ui/Segmented";
import { StatTile, StatTiles } from "@/app/ui/StatTile";
import { rc } from "@/app/ui/tokens";
import { useChartAnimation } from "@/app/ui/useChartAnimation";

import { Panel } from "../components/RaceControlPrimitives";

import {
  CALIBRATION_TARGETS,
  calibrationTitle,
  TARGET_LABELS,
  type CalibrationResponse,
  type CalibrationTarget,
  type ReliabilityBin,
} from "./calibrationModel";

const URL = `${API_BASE}/api/predictions/calibration`;
const CONFIG = { revalidateOnFocus: false, dedupingInterval: 600_000 };
const OPTIONS = CALIBRATION_TARGETS.map((value) => ({ value, label: TARGET_LABELS[value] }));
const TICKS = [0, 25, 50, 75, 100];
const AXIS_WIDTH = 40;
const MARGIN = { top: 10, right: 12, bottom: 0, left: 0 };
const DIAGONAL = [
  { x: 0, y: 0 },
  { x: 100, y: 100 },
] as const;
/** The fetcher's message for a 404, which is how the route says no calibration ships yet. */
const NOT_SHIPPED = "404";

function Chart({ bins }: { bins: ReliabilityBin[] }) {
  const { series } = useChartAnimation();
  const x = { type: "number", dataKey: "pred", domain: [0, 100], ticks: TICKS, ...chartTheme.axis } as const;
  return (
    <div className="mt-5">
      <div className="h-[220px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={bins} margin={MARGIN}>
            <CartesianGrid {...chartTheme.grid} />
            <XAxis {...x} unit="%" />
            <YAxis type="number" domain={[0, 100]} ticks={TICKS} unit="%" width={AXIS_WIDTH} {...chartTheme.axis} />
            <ReferenceLine segment={[...DIAGONAL]} stroke={rc.dim} strokeDasharray="4 4" ifOverflow="visible" />
            <Line
              dataKey="obs"
              stroke={rc.ink2}
              strokeWidth={1.5}
              dot={{ r: 4, fill: rc.ink, stroke: rc.ink }}
              activeDot={false}
              {...series}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="h-[56px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={bins} margin={MARGIN}>
            <XAxis {...x} hide />
            <YAxis hide width={AXIS_WIDTH} />
            <Bar dataKey="n" fill={rc.dim} barSize={14} {...series} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.1em] text-rc-ink-3">
        predicted chance, % · bars: calls per band
      </p>
    </div>
  );
}

/** The chart's numbers for screen readers, which cannot read dots. */
function BinTable({ label, bins }: { label: string; bins: ReliabilityBin[] }) {
  return (
    <table className="sr-only">
      <caption>{label} chances against how often they came true</caption>
      <thead>
        <tr>
          <th scope="col">Predicted %</th>
          <th scope="col">Happened %</th>
          <th scope="col">Calls</th>
        </tr>
      </thead>
      <tbody>
        {bins.map((bin) => (
          <tr key={bin.pred}>
            <td>{bin.pred.toFixed(0)}</td>
            <td>{bin.obs.toFixed(0)}</td>
            <td>{bin.n}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function CalibrationBody({ data }: { data: CalibrationResponse }) {
  const [target, setTarget] = useState<CalibrationTarget>("podium");
  const current = data.targets[target];
  const [first, last] = data.seasons;
  const label = TARGET_LABELS[target];
  return (
    <Panel as="section" className="p-5 sm:p-6">
      <PanelHeading
        as="h2"
        eyebrow="How often the model is right"
        title={calibrationTitle(current.reliability)}
        sub={`${label} calls, ${data.races} races, ${first}–${last}, each scored on a race the model had not seen`}
        aside={<Segmented options={OPTIONS} value={target} onChange={setTarget} label="Chance type" />}
      />
      <StatTiles>
        <StatTile
          label="Brier score"
          value={current.brier.toFixed(3)}
          sub={`grid order alone ${current.grid_baseline_brier.toFixed(3)}`}
        />
        <StatTile label="Calls scored" value={current.calls.toLocaleString("en-GB")} sub="driver-race chances scored" />
      </StatTiles>
      <Chart bins={current.reliability} />
      <BinTable label={label} bins={current.reliability} />
      <p className="mt-3 text-xs leading-relaxed text-rc-ink-3">
        Dots on the dashed line mean &ldquo;when we say 30%, it happens 30% of the time&rdquo;. Lower Brier is better.
      </p>
    </Panel>
  );
}

function NotShippedYet() {
  return (
    <Panel as="section" className="p-5 sm:p-6">
      <PanelHeading as="h2" eyebrow="How often the model is right" />
      <p className="text-sm leading-relaxed text-rc-ink-2">
        Not available yet. This panel needs the model&rsquo;s calibration from its past races, and none has been
        published.
      </p>
    </Panel>
  );
}

/** How often the model's chances come true, from the backtest the model shipped with. */
export function ModelCalibration() {
  const state = useSection<CalibrationResponse>(URL, { config: CONFIG });
  if (state.status === "failed" && state.reason?.includes(NOT_SHIPPED)) return <NotShippedYet />;
  return (
    <Section state={state} label="Model calibration" skeletonClassName="h-[460px]">
      {state.data && <CalibrationBody data={state.data} />}
    </Section>
  );
}
