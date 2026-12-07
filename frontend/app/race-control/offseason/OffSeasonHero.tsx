"use client";

import Link from "next/link";

import type { SeasonDetail } from "@/app/lib/server/champions";
import { DriverName } from "@/app/ui/names/DriverName";
import { PageHero } from "@/app/ui/PageHero";
import { Section } from "@/app/ui/section/Section";
import { StatTile, StatTiles } from "@/app/ui/StatTile";
import { rc } from "@/app/ui/tokens";

import { seasonMeta, seasonTiles } from "../champions/[year]/seasonDetailModel";
import { useSeasonDetail } from "../champions/useChampionsSections";

import { EXIT_LINK, reviewHref } from "./offSeasonModel";

function Eyebrow({ season }: { season: number }) {
  return <span className="text-rc-gold">Off-season · {season} season complete</span>;
}

function Hero({ d }: { d: SeasonDetail }) {
  const driver = d.driver_champion;
  return (
    <>
      <PageHero
        eyebrow={<Eyebrow season={d.season} />}
        accent={driver ? rc.gold : undefined}
        title={
          driver ? (
            <>
              <DriverName name={driver.name} lastName={driver.last_name} code={driver.code} year={d.season} />,{" "}
              {d.season} World Champion
            </>
          ) : (
            "No champion recorded"
          )
        }
        meta={seasonMeta(d)}
      >
        <Link href={reviewHref(d.season)} className={EXIT_LINK}>
          See the {d.season} season review →
        </Link>
      </PageHero>
      <StatTiles className="mt-8">
        {seasonTiles(d).map((tile) => (
          <StatTile key={tile.label} {...tile} />
        ))}
      </StatTiles>
    </>
  );
}

/**
 * The finished season's champion, how the title was decided, and four figures (the champions
 * page's own model). The page's `h1` shows at once and is replaced when the season arrives.
 */
export function OffSeasonHero({ season }: { season: number }) {
  const state = useSeasonDetail(season, null);
  return (
    <>
      {state.data === undefined && (
        <PageHero eyebrow={<Eyebrow season={season} />} title={`${season} season`} accent={rc.gold} />
      )}
      <Section state={state} label={`${season} season`} skeletonClassName="h-[330px]">
        {state.data && <Hero d={state.data} />}
      </Section>
    </>
  );
}
