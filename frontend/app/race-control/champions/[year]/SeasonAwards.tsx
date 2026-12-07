"use client";

import Link from "next/link";

import type { Award, ReviewDriver } from "@/app/lib/server/champions";
import { getTeamColor } from "@/app/lib/teamColors";
import { DriverName } from "@/app/ui/names/DriverName";
import { Section } from "@/app/ui/section/Section";
import { EYEBROW } from "@/app/ui/typography";

import { useSeasonAwards } from "../useChampionsSections";

import { awardFigure, awardsAside, nextLine, tileLinkName, visibleWinners } from "./seasonReviewModel";

/** The widest row follows the tile count, up to four, so a short list leaves no empty slot. */
const LG_COLUMNS: Record<number, string> = { 1: "lg:grid-cols-1", 2: "lg:grid-cols-2", 3: "lg:grid-cols-3" };

const TONE = { gold: "text-rc-gold", gain: "text-rc-gain", ink: "text-rc-ink" } as const;

function Winner({ driver, year }: { driver: ReviewDriver; year: number }) {
  return (
    <li className="flex items-center gap-2 text-[15px] font-semibold text-rc-ink">
      <i
        aria-hidden="true"
        className="h-4 w-[3px] shrink-0 rounded-[1px]"
        style={{ backgroundColor: getTeamColor(driver.team_name) }}
      />
      <DriverName name={driver.name} lastName={driver.last_name} code={driver.code} id={driver.driver_id} year={year} />
    </li>
  );
}

const TILE = "flex min-h-[168px] flex-col gap-2.5 p-4 lg:p-[18px]";

/** `href` makes the whole tile a link, named in full; the grid is flush, so the focus ring draws inside. */
function Tile({ award, year, href }: { award: Award; year: number; href?: string }) {
  const { shown, more } = visibleWinners(award.winners);
  const figure = awardFigure(award);
  const sub = [nextLine(award), award.note].filter(Boolean).join(" · ");
  const body = (
    <>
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
        <small className="ml-1.5 text-xs font-medium tracking-normal text-rc-ink-3">{award.unit}</small>
      </p>
      {sub && <p className="mt-auto font-mono text-xs leading-snug text-rc-ink-3">{sub}</p>}
    </>
  );
  return (
    <li className="border-r border-b border-rc-line bg-(--surface)">
      {href ? (
        <Link
          href={href}
          aria-label={tileLinkName(award, year)}
          className={`${TILE} h-full transition-colors hover:bg-rc-hero focus-visible:-outline-offset-2`}
        >
          {body}
        </Link>
      ) : (
        <div className={`${TILE} h-full`}>{body}</div>
      )}
    </li>
  );
}

/** The season's awards: caption for the head, and the tiles. Ties are listed, an award with no qualifier is not sent. */
export function AwardsAside({ year }: { year: number }) {
  const d = useSeasonAwards(year).data;
  return d ? <p className={EYEBROW}>{awardsAside(d)}</p> : null;
}

/** `only` keeps the awards with these ids, in the payload's order; `tileHref` makes each tile a link (the off-season page shows four). */
export function SeasonAwards({ year, only, tileHref }: { year: number; only?: readonly string[]; tileHref?: string }) {
  const state = useSeasonAwards(year);
  const d = state.data;
  const awards = d && (only ? d.awards.filter((award) => only.includes(award.id)) : d.awards);
  return (
    <Section state={state} label="Season awards" skeletonClassName="h-[360px]">
      {awards && (
        <ul
          aria-label={`${year} season awards`}
          className={`grid grid-cols-2 border-t border-l border-rc-line ${LG_COLUMNS[awards.length] ?? "lg:grid-cols-4"}`}
        >
          {awards.map((award) => (
            <Tile key={award.id} award={award} year={year} href={tileHref} />
          ))}
        </ul>
      )}
    </Section>
  );
}
