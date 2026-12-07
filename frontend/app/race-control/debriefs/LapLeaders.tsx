"use client";

import { getTeamColor } from "@/app/lib/teamColors";
import { useSeasonDirectory } from "@/app/race-control/profiles/EntityLinks";
import { Legend, type LegendItem } from "@/app/ui/Legend";
import { DriverName } from "@/app/ui/names/DriverName";
import { driverLabel } from "@/app/ui/names/names";
import { PanelHeading } from "@/app/ui/PanelHeading";
import { f1, rc } from "@/app/ui/tokens";

import { redFlagLap } from "../grand-prix/strategyModel";

import { leaderRuns, stripRuns, stripSub, stripTitle } from "./lapsModel";

import type { DebriefLaps } from "./debriefTypes";

const CARD = "rounded-md border border-rc-line bg-(--surface) p-5 sm:p-6";

/** One labelled block per stint in the lead, split at the red flag. */
export function LapLeaders({ laps }: { laps: DebriefLaps }) {
  const directory = useSeasonDirectory();
  if (!laps.available) {
    return (
      <div className={CARD}>
        <PanelHeading eyebrow="Lap leaders" />
        <p className="text-sm text-rc-ink-3">{laps.reason}</p>
      </div>
    );
  }
  const colorOf = (code: string | null) =>
    code === null ? rc.dim : getTeamColor(laps.drivers.find((driver) => driver.driver_code === code)?.team ?? "");
  const redLap = redFlagLap(laps.neutralisations);
  const leaders = [...new Set(laps.leaders.filter((code): code is string => code !== null))];
  const items: LegendItem[] = leaders.map((code) => ({
    label: driverLabel(
      { name: laps.drivers.find((driver) => driver.driver_code === code)?.driver_name ?? code, code },
      "last",
      directory,
    ),
    color: colorOf(code),
  }));
  if (redLap !== null) items.push({ label: `Red flag after lap ${redLap}`, color: f1.red, mark: "rule" });
  const runs = leaderRuns(laps.leaders, redLap);
  const tracks = runs.flatMap((run) => {
    const width = `minmax(2rem, ${run.endLap - run.startLap + 1}fr)`;
    return run.endLap === redLap ? [width, "2px"] : [width];
  });
  return (
    <div className={CARD}>
      <PanelHeading eyebrow="Lap leaders" title={stripTitle(laps, directory)} sub={stripSub(laps, directory)} />
      <div className="rc-scroll overflow-x-auto">
        <div className="grid gap-[3px]" style={{ gridTemplateColumns: tracks.join(" ") }}>
          {runs.map(({ code, startLap, endLap }) => (
            <span key={startLap} className="contents">
              <span
                data-lead-run=""
                className="min-w-0 rounded-sm border-b-4 bg-rc-line-soft py-1 text-center font-mono text-[11px] font-semibold text-rc-ink"
                style={{ borderColor: colorOf(code) }}
                title={startLap === endLap ? `Lap ${startLap}` : `Laps ${startLap}–${endLap}`}
                aria-hidden="true"
              >
                {code ? <DriverName variant="code" name={code} code={code} /> : "—"}
              </span>
              {redLap === endLap && <span aria-hidden="true" data-red-flag="" className="bg-f1-red" />}
            </span>
          ))}
        </div>
      </div>
      <ul className="sr-only">
        {stripRuns(laps).map((run) => (
          <li key={run.range}>{`${run.range}: ${run.name}`}</li>
        ))}
      </ul>
      <Legend items={items} label="Lap leaders" className="mt-3.5" />
    </div>
  );
}
