"use client";

import type { ReviewDriver, TeammateBattle } from "@/app/lib/server/champions";
import { getTeamColor } from "@/app/lib/teamColors";
import { DriverName } from "@/app/ui/names/DriverName";
import { TeamName } from "@/app/ui/names/TeamName";
import { Section } from "@/app/ui/section/Section";
import { EYEBROW } from "@/app/ui/typography";

import { useSeasonTeammates } from "../useChampionsSections";

import { matesFootnote, splitFlex, teamLabelFromId } from "./seasonReviewModel";

function Name({ driver, year, right = false }: { driver: ReviewDriver; year: number; right?: boolean }) {
  return (
    <p className={`min-w-0 truncate text-[13px] font-semibold text-rc-ink ${right ? "text-right" : ""}`}>
      <DriverName
        variant="codeLast"
        name={driver.name}
        lastName={driver.last_name}
        code={driver.code}
        id={driver.driver_id}
        year={year}
      />
    </p>
  );
}

function Split({
  label,
  counts,
  color,
  names,
}: {
  label: string;
  counts: [number, number];
  color: string;
  names: string;
}) {
  const flex = splitFlex(counts);
  const side = (n: number, w: number, lead: boolean, end: boolean) => (
    <div
      className={`flex min-w-7 items-center px-2 ${end ? "justify-end" : "justify-start"} ${lead ? "text-(--background)" : "bg-rc-dim text-rc-ink"}`}
      style={{ flex: w, ...(lead ? { backgroundColor: color } : {}) }}
    >
      {n}
    </div>
  );
  return (
    <div className="min-w-0">
      <p className={`${EYEBROW} mb-1 text-center text-[10px]`}>{label}</p>
      <div
        role="img"
        aria-label={`${label}: ${names}`}
        className="flex h-[22px] gap-0.5 font-mono text-[11px] font-semibold tabular-nums"
      >
        {side(counts[0], flex.a, flex.lead === "a", false)}
        {side(counts[1], flex.b, flex.lead === "b", true)}
      </div>
    </div>
  );
}

function Card({ team, year }: { team: TeammateBattle; year: number }) {
  const [a, b] = team.drivers;
  const label = teamLabelFromId(team.team_id);
  const color = getTeamColor(label);
  const last = (d: ReviewDriver) => d.last_name ?? d.name;
  const names = (pair: [number, number]) => `${last(a)} ${pair[0]}, ${last(b)} ${pair[1]}`;
  return (
    <li className="bg-(--surface) px-[18px] py-4">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <p className="flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-rc-ink-2">
          <i aria-hidden="true" className="h-3 w-[3px] rounded-[1px]" style={{ backgroundColor: color }} />
          <TeamName name={label} id={team.team_id} year={year} />
        </p>
        <p className="font-mono text-[11px] text-rc-ink-3">{team.shared_races} races together</p>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[110px_1fr_110px]">
        <Name driver={a} year={year} />
        <Split label="Qualifying" counts={team.qualifying} color={color} names={names(team.qualifying)} />
        <Name driver={b} year={year} right />
      </div>
      <div className="mt-2 grid grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1fr)] items-center gap-3 sm:grid-cols-[110px_1fr_110px]">
        <p className="font-mono text-xs text-rc-ink-3">{team.points[0]} pts</p>
        <Split label="Race" counts={team.race} color={color} names={names(team.race)} />
        <p className="text-right font-mono text-xs text-rc-ink-3">{team.points[1]} pts</p>
      </div>
    </li>
  );
}

/** Per team, who qualified and finished ahead, with the championship points. */
export function TeammateBattles({ year }: { year: number }) {
  const state = useSeasonTeammates(year);
  const d = state.data;
  const foot = d ? matesFootnote(d.teams) : null;
  return (
    <Section state={state} label="Teammate battles" skeletonClassName="h-[420px]">
      {d?.teams.length === 0 && <p className="text-sm text-rc-ink-3">No team has two drivers on record yet.</p>}
      {d && d.teams.length > 0 && (
        <ul
          aria-label={`${year} teammate battles`}
          className="grid grid-cols-1 gap-px border border-rc-line bg-rc-line lg:grid-cols-2"
        >
          {d.teams.map((team) => (
            <Card key={team.team_id} team={team} year={year} />
          ))}
        </ul>
      )}
      {foot && <p className="mt-3.5 font-mono text-xs leading-normal text-rc-ink-3">{foot}</p>}
    </Section>
  );
}
