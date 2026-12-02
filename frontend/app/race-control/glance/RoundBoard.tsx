"use client";

import Link from "next/link";

import { API_BASE } from "@/app/constants/api";
import { debriefHref, grandPrixHref, predictedOrderHref } from "@/app/lib/entityLinks";
import { DriverName } from "@/app/ui/names/DriverName";
import { useSection } from "@/app/ui/section/useSection";
import { RACE_VIEWS } from "@/app/ui/shell/navConfig";
import { EYEBROW } from "@/app/ui/typography";
import { useClock } from "@/app/ui/useClock";

import { hubTabLinks, lastRaceRound, podiumOf, winningMargin } from "./glanceModel";
import { GlanceArrow, GlanceTile } from "./GlanceTile";

import type { RaceEvent } from "../components/CommandCenterPanels";
import type { RaceResultsResponse, ResultRow } from "../grand-prix/resultsModel";
import type { PodiumPick } from "../weekend/PodiumPanel";

/** A classified race stops changing: no refetch on focus. */
const RESULT_CONFIG = { revalidateOnFocus: false, dedupingInterval: 120_000 };

function HubTile({ race }: { race: RaceEvent }) {
  const now = useClock();
  const tabs = hubTabLinks(race, now);
  return (
    <div className="flex min-w-0 flex-col overflow-hidden rounded-md border border-t-[3px] border-rc-line border-t-f1-red bg-(--surface) sm:col-span-2 xl:col-span-1 xl:row-span-2">
      <Link href={grandPrixHref(race.round)} className="group block px-5 pt-[18px] pb-4 hover:bg-rc-raised">
        <span className={EYEBROW}>Races · Grand Prix hub</span>
        <span className="mt-2.5 flex items-baseline justify-between gap-3 font-display text-[26px] font-extrabold uppercase leading-none text-rc-ink">
          <span className="min-w-0">{race.name}</span>
          <GlanceArrow />
        </span>
        <span className="mt-2 block text-[13px] text-rc-ink-2">
          Six views of the weekend, each opening as soon as it has data.
        </span>
      </Link>
      <ul className="mt-auto border-t border-rc-line">
        {tabs.map((tab, index) => {
          const row = (
            <>
              <span aria-hidden="true" className="font-mono text-[11px] text-rc-ink-3">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className={`text-[13px] font-semibold ${tab.locked ? "text-rc-ink-3" : "text-rc-ink"}`}>
                {tab.label}
              </span>{" "}
              <span className={`text-right font-mono text-[11px] ${tab.locked ? "text-rc-ink-3" : "text-rc-ink-2"}`}>
                {tab.hint}
              </span>
            </>
          );
          const grid = "grid grid-cols-[28px_1fr_auto] items-center gap-2.5 px-5 py-[11px]";
          return (
            <li key={tab.key} className="border-b border-rc-line-soft last:border-0">
              {tab.locked ? (
                <div className={grid}>{row}</div>
              ) : (
                <Link href={tab.href} className={`${grid} hover:bg-rc-raised`}>
                  {row}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Winner({ podium }: { podium: ResultRow[] }) {
  const [winner, second, third] = podium;
  const name = (row: ResultRow) => <DriverName name={row.driver_name} code={row.driver_code} variant="last" />;
  const margin = winningMargin(podium);
  return (
    <>
      <strong className="font-semibold text-rc-ink">{name(winner)}</strong> won
      {margin ? ` by ${margin}` : ""}
      {second && <> from {name(second)}</>}
      {third && <>, {name(third)} third</>}
    </>
  );
}

function PredictedOrder({ podium }: { podium: PodiumPick[] }) {
  const [first, ...rest] = podium;
  return (
    <>
      <strong className="font-semibold text-rc-ink">
        <DriverName name={first.driver_name} code={first.driver_code} variant="last" />
      </strong>{" "}
      to win
      {rest.length > 0 && (
        <>
          , then{" "}
          {rest.map((pick, index) => (
            <span key={pick.driver_code}>
              {index > 0 && " and "}
              <DriverName name={pick.driver_name} code={pick.driver_code} variant="last" />
            </span>
          ))}
        </>
      )}
    </>
  );
}

export interface RoundBoardProps {
  race: RaceEvent | null | undefined;
  /** The prediction segment's podium, once it lands. */
  podium: PodiumPick[] | undefined;
}

/** This round across the app: the hub's tabs, the prediction and telemetry. */
export function RoundBoard({ race, podium }: RoundBoardProps) {
  return (
    <section
      aria-label="This round"
      className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[1.35fr_1fr] xl:grid-rows-[auto_auto] [&>*]:min-w-0"
    >
      {race ? (
        <HubTile race={race} />
      ) : (
        <GlanceTile href={RACE_VIEWS["grand-prix"].href} eyebrow="Races · Grand Prix hub" title="Grand Prix">
          {RACE_VIEWS["grand-prix"].description}
        </GlanceTile>
      )}
      <GlanceTile href={predictedOrderHref(race?.round)} eyebrow="Races · Prediction" title="Predicted order">
        {podium?.length ? <PredictedOrder podium={podium} /> : "The race model's running order for this round"}
      </GlanceTile>
      <GlanceTile href={RACE_VIEWS.telemetry.href} eyebrow="Races · Telemetry" title="Telemetry lab">
        Laps, speed traces and tyre wear from every session
      </GlanceTile>
    </section>
  );
}

export interface LastRaceBoardProps {
  year: number;
  /** The round on now: the last race is this one once it is complete, else the one before. */
  race: RaceEvent | null | undefined;
}

/** The newest race already run: its debrief, led by the podium, and its rewind. */
export function LastRaceBoard({ year, race }: LastRaceBoardProps) {
  const last = lastRaceRound(race);
  const results = useSection<RaceResultsResponse>(
    last === null ? null : `${API_BASE}/api/race-control/results/${year}/${last}`,
    { config: RESULT_CONFIG },
  );
  const finishers = podiumOf(results.data);
  const provisional = results.data?.race?.final === false;
  const round = last === null ? "" : ` · R${last}`;

  return (
    <section aria-label="Last race" className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
      <GlanceTile href={debriefHref(last)} eyebrow={`Races · Debrief${round}`} title="Race debrief">
        {finishers.length > 0 ? (
          <>
            <Winner podium={finishers} />
            {provisional ? " · provisional" : ""}
          </>
        ) : (
          RACE_VIEWS.debrief.description
        )}
      </GlanceTile>
      <GlanceTile
        href={last === null ? RACE_VIEWS.rewind.href : `${RACE_VIEWS.rewind.href}?round=${last}`}
        eyebrow={`Races · Rewind${round}`}
        title="Race rewind"
      >
        {RACE_VIEWS.rewind.description}
      </GlanceTile>
    </section>
  );
}
