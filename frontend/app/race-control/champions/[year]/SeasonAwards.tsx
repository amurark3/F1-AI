"use client";

import type { Award, ReviewDriver } from "@/app/lib/server/champions";
import { getTeamColor } from "@/app/lib/teamColors";
import { DriverName } from "@/app/ui/names/DriverName";
import { Section } from "@/app/ui/section/Section";
import { EYEBROW } from "@/app/ui/typography";

import { useSeasonAwards } from "../useChampionsSections";

import { awardFigure, awardsAside, awardUnit, nextLine, teamLabelFromId, visibleWinners } from "./seasonReviewModel";

const TONE = { gold: "text-rc-gold", gain: "text-rc-gain", ink: "text-rc-ink" } as const;

function Winner({ driver, year }: { driver: ReviewDriver; year: number }) {
  return (
    <li className="flex items-center gap-2 text-[15px] font-semibold text-rc-ink">
      <i
        aria-hidden="true"
        className="h-4 w-[3px] shrink-0 rounded-[1px]"
        style={{ backgroundColor: getTeamColor(teamLabelFromId(driver.team_id)) }}
      />
      <DriverName name={driver.name} lastName={driver.last_name} code={driver.code} id={driver.driver_id} year={year} />
    </li>
  );
}

function Tile({ award, year, roundsRun }: { award: Award; year: number; roundsRun: number }) {
  const { shown, more } = visibleWinners(award.winners);
  const figure = awardFigure(award);
  const sub = [nextLine(award), award.note].filter(Boolean).join(" · ");
  return (
    <li className="flex min-h-[168px] flex-col gap-2.5 bg-(--surface) p-4 lg:p-[18px]">
      <p className={EYEBROW}>{award.label}</p>
      <ul className="flex flex-col gap-1.5">
        {shown.map((driver) => (
          <Winner key={driver.driver_id} driver={driver} year={year} />
        ))}
      </ul>
      {more > 0 && <p className="font-mono text-xs text-rc-ink-3">+{more} more</p>}
      <p
        className={`font-mono text-4xl font-semibold leading-none tracking-[-0.02em] tabular-nums lg:text-[44px] ${TONE[figure.tone]}`}
      >
        {figure.text}
        <small className="ml-1.5 text-xs font-medium tracking-normal text-rc-ink-3">
          {awardUnit(award, roundsRun)}
        </small>
      </p>
      {sub && <p className="mt-auto font-mono text-xs leading-snug text-rc-ink-3">{sub}</p>}
    </li>
  );
}

/** The season's awards: caption for the head, and the tiles. Ties are listed, an award with no qualifier is not sent. */
export function AwardsAside({ year }: { year: number }) {
  const d = useSeasonAwards(year).data;
  return d ? <p className={EYEBROW}>{awardsAside(d)}</p> : null;
}

export function SeasonAwards({ year }: { year: number }) {
  const state = useSeasonAwards(year);
  const d = state.data;
  return (
    <Section state={state} label="Season awards" skeletonClassName="h-[360px]">
      {d && (
        <ul
          aria-label={`${year} season awards`}
          className="grid grid-cols-2 gap-px border border-rc-line bg-rc-line lg:grid-cols-4"
        >
          {d.awards.map((award) => (
            <Tile key={award.id} award={award} year={year} roundsRun={d.rounds_run} />
          ))}
        </ul>
      )}
    </Section>
  );
}
