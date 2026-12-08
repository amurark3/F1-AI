"use client";

import Link from "next/link";

import { standingsLabel } from "@/app/lib/standingsFreshness";
import { getTeamColor } from "@/app/lib/teamColors";
import { DriverName } from "@/app/ui/names/DriverName";
import { TeamName } from "@/app/ui/names/TeamName";
import { RankBars, type RankBarItem } from "@/app/ui/RankBars";
import { Section } from "@/app/ui/section/Section";
import { SectionHead } from "@/app/ui/SectionHead";
import { EYEBROW } from "@/app/ui/typography";

import { DriverLink, TeamLink } from "../profiles/EntityLinks";
import { formatPoints, type DriverStanding, type Team, type TeamsResponse } from "../standings/teamsModel";
import { useTeams } from "../standings/useStandingsSections";

import { placeTone } from "./offSeasonModel";

import type { ReactNode } from "react";

const TOP_DRIVERS = 10;
const STANDINGS_HREF = "/race-control/standings";

const place = (position: number) => <span className={placeTone(position)}>{position}</span>;

function driverItems(rows: readonly DriverStanding[]): RankBarItem[] {
  return rows.slice(0, TOP_DRIVERS).map((row) => ({
    id: row.driver,
    rank: place(row.position),
    label: (
      <DriverLink code={row.code} name={row.driver}>
        <DriverName name={row.driver} code={row.code} variant="full" />
      </DriverLink>
    ),
    detail: row.code,
    value: row.points,
    valueText: formatPoints(row.points),
    color: getTeamColor(row.team),
  }));
}

function teamItems(rows: readonly Team[]): RankBarItem[] {
  return rows.map((row) => ({
    id: row.slug,
    rank: place(row.position),
    label: (
      <TeamLink id={row.slug} name={row.name}>
        <TeamName id={row.slug} name={row.name} />
      </TeamLink>
    ),
    value: row.points,
    valueText: formatPoints(row.points),
    color: getTeamColor(row.name),
  }));
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-w-0 border border-rc-line bg-(--surface) p-5">
      <Link href={STANDINGS_HREF} className={`${EYEBROW} mb-2.5 inline-block hover:text-rc-ink`}>
        {title} →
      </Link>
      {children}
    </div>
  );
}

function Tables({ data }: { data: TeamsResponse }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title={`Drivers · top ${TOP_DRIVERS}`}>
        <RankBars items={driverItems(data.drivers ?? [])} label="Drivers' championship points" />
      </Panel>
      <Panel title="Constructors">
        <RankBars items={teamItems(data.teams)} label="Constructors' championship points" />
      </Panel>
    </div>
  );
}

/** The drivers' top ten and every constructor, from the standings the season ended on. */
export function FinalStandings({ season }: { season: number }) {
  const teams = useTeams(season, null);
  return (
    <section aria-labelledby="final-standings">
      <SectionHead index={2} id="final-standings" title="Final standings" aside={standingsLabel(teams.data)} />
      <Section state={teams} label="Final standings" skeletonClassName="h-[420px]">
        {teams.data && <Tables data={teams.data} />}
      </Section>
    </section>
  );
}
