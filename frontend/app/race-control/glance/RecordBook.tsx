"use client";

import Link from "next/link";

import { FIRST_SEASON } from "@/app/lib/server/champions";
import { ENGINEER_LINK, REFERENCE } from "@/app/ui/shell/navConfig";
import { EYEBROW } from "@/app/ui/typography";

import { heroCopy, type HeroFact } from "../champions/championsModel";
import { useChampionStats, useLatestChampion } from "../champions/useChampionsSections";

import { titleRecords } from "./glanceModel";
import { GlanceArrow, GlanceFigure, GlanceTile } from "./GlanceTile";

const [CHAMPIONS, RULEBOOK] = REFERENCE.links;

function FactRows({ facts }: { facts: HeroFact[] }) {
  return (
    <ul className="mt-auto grid gap-x-6 pt-5 md:grid-cols-2">
      {facts.map((fact) => (
        <li
          key={fact.caption}
          className="flex items-baseline gap-3.5 border-t border-rc-line-soft py-[11px] text-[13px] text-rc-ink-2"
        >
          <b className="min-w-[52px] font-display text-[22px] font-extrabold leading-none text-rc-ink">{fact.value}</b>
          <span>{fact.caption}</span>
        </li>
      ))}
    </ul>
  );
}

/** The latest champion's records and the all-time title records, each line computed from f1db. */
function TriviaCard() {
  const latest = useLatestChampion(null).data;
  const stats = useChampionStats(null).data;
  const copy = latest ? heroCopy(latest) : null;
  const [lead, ...facts] = copy?.facts ?? [];
  const rows = [...facts, ...(stats ? titleRecords(stats) : [])];
  return (
    <Link
      href={CHAMPIONS.href}
      className="group flex min-w-0 flex-col rounded-md border border-t-[3px] border-rc-line border-t-rc-gold bg-(--surface) px-5 py-[18px] hover:bg-rc-raised lg:row-span-2"
    >
      <span className={EYEBROW}>Reference · Champions</span>
      <span className="flex flex-wrap items-end gap-x-6 gap-y-2">
        {lead && <GlanceFigure value={lead.value} gold className="text-[64px]" />}
        <span className="min-w-0 flex-1 basis-56">
          <span className="flex items-baseline justify-between gap-3 font-display text-lg font-extrabold uppercase leading-none text-rc-ink">
            <span className="min-w-0">{copy?.title ?? "World champions"}</span>
            <GlanceArrow />
          </span>
          <span className="mt-1.5 block text-[13px] text-rc-ink-2">
            {lead?.caption ?? `Every title since ${FIRST_SEASON}`}
          </span>
        </span>
      </span>
      {rows.length > 0 && <FactRows facts={rows} />}
    </Link>
  );
}

export interface RecordBookProps {
  /** The round on now, for the engineer's prompt. */
  raceName: string | undefined;
}

/** Champions trivia, the archive, the rulebook and the AI Engineer. */
export function RecordBook({ raceName }: RecordBookProps) {
  return (
    <section aria-label="Record book" className="grid gap-3 lg:grid-cols-[2fr_1fr_1fr] [&>*]:min-w-0">
      <TriviaCard />
      <GlanceTile href={CHAMPIONS.href} eyebrow="Reference · Champions" title="Every champion">
        Drivers and constructors, every season since {FIRST_SEASON}
      </GlanceTile>
      <GlanceTile href={RULEBOOK.href} eyebrow="Reference · Rulebook" title="FIA regulations">
        {RULEBOOK.description}
      </GlanceTile>
      <GlanceTile href={ENGINEER_LINK.href} eyebrow="AI Engineer" title="Ask the engineer" className="lg:col-span-2">
        Ask about {raceName ?? "this weekend"}, the rules, or any season since {FIRST_SEASON}
      </GlanceTile>
    </section>
  );
}
