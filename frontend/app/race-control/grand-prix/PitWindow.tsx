"use client";

import { useState } from "react";

import { API_BASE } from "@/app/constants/api";
import { PanelHeading } from "@/app/ui/PanelHeading";
import { Section } from "@/app/ui/section/Section";
import { useSection } from "@/app/ui/section/useSection";
import { Segmented } from "@/app/ui/Segmented";

import { Panel } from "../components/RaceControlPrimitives";

import { PitChart } from "./PitChart";
import { CarInputs, CompoundInputs, ManualInputs } from "./PitInputs";
import { missingInputs, pitCurve, pitTitle, verdict, type PitData, type PitVerdict } from "./pitWindowModel";
import { initialScenario, toPitInput, type Scenario } from "./pitWindowScenario";

import type { DriversResponse } from "./hubSeed";
import type { DriverStanding } from "./predictionModel";

const CONFIG = { revalidateOnFocus: false, dedupingInterval: 120_000 };
const MODES = [
  { value: "undercut", label: "Undercut" },
  { value: "overcut", label: "Overcut" },
] as const;
const FOOT =
  "A model, not a call from the pit wall: it assumes no safety car and clear laps after the stop, and both cars fit the same new set. Pit lane loss is measured over last year's race here (in-lap + out-lap against green-flag pace); tyre rates come from this weekend's long runs, or last year's race when there are too few.";

function pickDriver(drivers: DriverStanding[], code: string, otherwise: number): DriverStanding {
  return drivers.find((driver) => driver.code === code) ?? drivers[otherwise];
}

function VerdictRow({ found }: { found: PitVerdict }) {
  return (
    <div className="mt-3.5 flex flex-wrap gap-6 border-t border-rc-line-soft pt-3.5 text-[13px] text-rc-ink-2">
      <p>
        Best lap to stop <b className="font-semibold text-rc-ink">{found.bestLap}</b>
      </p>
      <p>
        {found.worksFrom === null ? (
          "No stop lap leaves the car ahead"
        ) : (
          <>
            Works from lap <b className="font-semibold text-rc-ink">{found.worksFrom}</b> to{" "}
            <b className="font-semibold text-rc-ink">{found.worksTo}</b>
          </>
        )}
      </p>
      <p>
        Spread <b className="font-semibold text-rc-ink">±{found.spread.toFixed(1)} s</b> (tyre model)
      </p>
    </div>
  );
}

function Source({ data }: { data: PitData }) {
  const loss = data.pit_loss;
  return (
    <p className="mt-2 font-mono text-[10px] text-rc-ink-3">
      {loss
        ? `Pit lane loss ${loss.seconds.toFixed(1)} s: median of ${loss.stops} stops in the ${loss.source.year} race here. `
        : ""}
      {data.compounds
        .map((entry) => `${entry.compound} ${entry.rate} s/lap from ${entry.source.replace("_", " ")}`)
        .join(" · ")}
    </p>
  );
}

function Calculator({ data, drivers }: { data: PitData; drivers: DriverStanding[] }) {
  const [scenario, setScenario] = useState<Scenario>(initialScenario);
  const change = (patch: Partial<Scenario>) => setScenario((current) => ({ ...current, ...patch }));
  const car = pickDriver(drivers, scenario.car, 0);
  const rival = pickDriver(drivers, scenario.rival, 1);
  const shown = { ...scenario, car: car.code, rival: rival.code };
  const missing = missingInputs(data, [scenario.carCompound, scenario.rivalCompound, scenario.newCompound]);
  const input = toPitInput(scenario, data);
  const points = input ? pitCurve(input) : [];
  const found = verdict(points);
  const title = pitTitle(found, car.code, rival.code);
  return (
    <>
      <PanelHeading
        as="h2"
        eyebrow={`Pit window · ${scenario.mode}`}
        title={title ?? undefined}
        sub={`Gap to ${rival.code} once both have stopped, if ${rival.code} stays out until lap ${scenario.rivalStopLap}`}
        aside={
          <Segmented label="Strategy" value={scenario.mode} onChange={(mode) => change({ mode })} options={MODES} />
        }
      />
      <CarInputs scenario={shown} drivers={drivers} onChange={change} />
      <CompoundInputs scenario={scenario} onChange={change} />
      <ManualInputs missing={missing} unread={data.unread} scenario={scenario} onChange={change} />
      {found && title ? (
        <>
          <PitChart points={points} bestLap={found.bestLap} rival={rival.code} label={title} />
          <VerdictRow found={found} />
        </>
      ) : (
        <p className="text-sm text-rc-ink-3">
          {missing.length > 0
            ? "The window is drawn once the missing numbers are typed in."
            : "Set the rival's stop for a lap after the current lap."}
        </p>
      )}
      <Source data={data} />
      <p className="mt-3.5 font-mono text-[10px] leading-relaxed tracking-[0.04em] text-rc-ink-3">{FOOT}</p>
    </>
  );
}

/**
 * The undercut and overcut calculator: where a stop puts the car against a
 * rival once both have stopped. The inputs come from the backend or are typed;
 * the page never fills a gap in the data with a default.
 */
export function PitWindow({ year, round }: { year: number; round: number }) {
  const pit = useSection<PitData>(`${API_BASE}/api/race-control/pit-window/${year}/${round}`, { config: CONFIG });
  const roster = useSection<DriversResponse>(`${API_BASE}/api/race-control/drivers/${year}`, { config: CONFIG });
  const drivers = roster.data?.drivers ?? [];
  return (
    <Panel as="section" className="p-5">
      <Section state={pit} label="Pit window" skeletonClassName="h-[460px]">
        <Section state={roster} label="Driver list" skeletonClassName="h-[460px]">
          {pit.data && drivers.length >= 2 ? (
            <Calculator data={pit.data} drivers={drivers} />
          ) : (
            <p className="text-sm text-rc-ink-3">The pit window needs two drivers on the entry list.</p>
          )}
        </Section>
      </Section>
    </Panel>
  );
}
