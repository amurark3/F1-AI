"use client";

import { useEffect, useState, type ChangeEvent } from "react";

import { useSeasonDirectory } from "@/app/race-control/profiles/EntityLinks";
import { DeltaChip } from "@/app/ui/DeltaChip";
import { driverLabel } from "@/app/ui/names/names";
import { PanelHeading } from "@/app/ui/PanelHeading";
import { Section } from "@/app/ui/section/Section";

import { EntrantName } from "./EntrantName";
import { entrantColor, formatPct, type OddsKind } from "./titleOddsModel";
import { useTitleOdds, useWhatIf } from "./useStandingsSections";
import {
  actualLine,
  defaultDriverId,
  finishOptions,
  oddsChange,
  whatIfScenario,
  type WhatIfResponse,
  type WhatIfScenario,
} from "./whatIfModel";

const CARD = "mt-4 rounded-md border border-rc-line bg-(--surface) p-5 sm:p-6";
/** The slider can sweep many rounds a second; each scenario is a heavy simulation, so wait for it to rest. */
const SETTLE_MS = 400;
const SELECT =
  "rounded-sm border border-rc-line bg-rc-raised px-2.5 py-1.5 font-mono text-xs font-semibold text-rc-ink scheme-dark";
const TH =
  "border-b border-rc-line py-1.5 pl-3 text-right font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-rc-ink-3 first:pl-0 first:text-left";
const TD = "border-b border-rc-line-soft py-2 pl-3 text-right first:pl-0 first:text-left";

function useSettled(value: number): number {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

interface ScenarioProps {
  year: number;
  kind: OddsKind;
  round: { round: number; code: string };
  defaultDriver: string;
}

function Unavailable({ eyebrow, reason }: { eyebrow: string; reason: string | null }) {
  return (
    <div className={CARD}>
      <PanelHeading eyebrow={eyebrow} sub={reason ?? "No what-if is available for this round."} className="mb-0" />
    </div>
  );
}

function Table({ data, caption, afterRound }: { data: WhatIfResponse; caption: string; afterRound: number }) {
  return (
    <div className="rc-scroll mt-3.5 overflow-x-auto">
      <table className="w-full min-w-[420px] border-collapse font-mono text-[13px] tabular-nums">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col" className={TH}>
              {data.kind === "drivers" ? "Driver" : "Team"}
            </th>
            <th scope="col" className={TH}>
              After round {afterRound}
            </th>
            <th scope="col" className={TH}>
              With this result
            </th>
            <th scope="col" className={TH}>
              Change
            </th>
          </tr>
        </thead>
        <tbody>
          {data.rows.map((row) => (
            <tr key={row.entrant.id}>
              <td className={`${TD} font-sans text-rc-ink`}>
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="h-3.5 w-[3px] shrink-0"
                    style={{ backgroundColor: entrantColor(row.entrant, data.kind) }}
                  />
                  <EntrantName entrant={row.entrant} kind={data.kind} />
                </span>
              </td>
              <td className={`${TD} text-rc-ink-2`}>{formatPct(row.before, false)}</td>
              <td className={`${TD} font-semibold text-rc-ink`}>{formatPct(row.after, false)}</td>
              <td className={TD}>
                <DeltaChip delta={oddsChange(row)} tone="neutral" unit="points" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One scenario: pick the driver and the finish, and read each contender's odds with and without it. */
function Scenario({ year, kind, round, defaultDriver }: ScenarioProps) {
  const directory = useSeasonDirectory();
  const [choice, setChoice] = useState<{ driver?: string; finish?: string }>({});
  const driver = choice.driver ?? defaultDriver;
  const finish = choice.finish ?? "1";
  const state = useWhatIf({ year, kind, afterRound: round.round, driver, finish });
  const { data } = state;
  const scenario = data ? whatIfScenario(data, directory) : null;
  const eyebrow = `What if · after round ${round.round} · ${round.code}`;

  // The last round of the season has nothing after it: the backend refuses (422), and there is nothing to show.
  if (state.status === "failed" && state.reason?.includes("422")) return null;

  const pick = (key: "driver" | "finish") => (event: ChangeEvent<HTMLSelectElement>) =>
    setChoice((previous) => ({ ...previous, [key]: event.target.value }));

  return (
    <Section state={state} label="What-if" skeletonClassName="mt-4 h-[360px]">
      {data &&
        (!scenario ? (
          <Unavailable eyebrow={eyebrow} reason={data.reason} />
        ) : (
          <WhatIfCard
            data={data}
            scenario={scenario}
            eyebrow={eyebrow}
            round={round.round}
            driver={driver}
            finish={finish}
            pick={pick}
            refreshing={state.refreshing}
            directory={directory}
          />
        ))}
    </Section>
  );
}

function WhatIfCard({
  data,
  scenario,
  eyebrow,
  round,
  driver,
  finish,
  pick,
  refreshing,
  directory,
}: {
  data: WhatIfResponse;
  scenario: WhatIfScenario;
  eyebrow: string;
  round: number;
  driver: string;
  finish: string;
  pick: (key: "driver" | "finish") => (event: ChangeEvent<HTMLSelectElement>) => void;
  refreshing: boolean;
  directory: ReturnType<typeof useSeasonDirectory>;
}) {
  const actual = actualLine(data, directory);
  return (
    <div className={`${CARD} transition-opacity ${refreshing ? "opacity-60" : ""}`} aria-busy={refreshing}>
      <div aria-live="polite" aria-atomic="true">
        <PanelHeading eyebrow={eyebrow} title={scenario.title} className="mb-3.5" />
      </div>
      <div className="flex flex-wrap items-center gap-2.5 font-mono text-xs text-rc-ink-3">
        <select aria-label="Driver" value={driver} onChange={pick("driver")} className={SELECT}>
          {data.field.map((entrant) => (
            <option key={entrant.id} value={entrant.id}>
              {driverLabel(
                { name: entrant.name, lastName: entrant.last_name, code: entrant.code, id: entrant.id },
                "codeLast",
                directory,
              )}
            </option>
          ))}
        </select>
        finishes
        <select aria-label="Finish" value={finish} onChange={pick("finish")} className={SELECT}>
          {finishOptions(data.field.length).map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        in round {scenario.round}
        <span className="sm:ml-auto">
          {scenario.sprint ? "The sprint and every later round are" : "Every later round is"} simulated ·{" "}
          {data.simulations.toLocaleString("en-US")} seasons
        </span>
      </div>
      <Table data={data} caption={scenario.title} afterRound={round} />
      {actual && <p className="mt-2.5 font-mono text-xs leading-relaxed text-rc-ink-3">{actual}</p>}
    </div>
  );
}

/**
 * Under the title odds: pick a driver and a finish for the round after the selected one, and see how
 * each contender's chance moves. It opens on the second-placed contender winning.
 */
export function WhatIf({ year, kind, round }: { year: number; kind: OddsKind; round: number }) {
  const settled = useSettled(round);
  // A fixed result is always a driver's, so the default comes from the drivers' odds in either view.
  const odds = useTitleOdds(year, "drivers");
  const found = odds.data?.rounds.find((r) => r.round === settled);
  const defaultDriver = defaultDriverId(found);
  return (
    <Section state={odds} label="What-if" skeletonClassName="mt-4 h-[360px]">
      {found && defaultDriver && (
        <Scenario key={settled} year={year} kind={kind} round={found} defaultDriver={defaultDriver} />
      )}
    </Section>
  );
}
