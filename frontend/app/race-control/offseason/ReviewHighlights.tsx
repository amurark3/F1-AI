"use client";

import Link from "next/link";

import { SectionHead } from "@/app/ui/SectionHead";

import { SeasonAwards } from "../champions/[year]/SeasonAwards";

import { awardsHref, EXIT_LINK, REVIEW_AWARDS } from "./offSeasonModel";

/** Four of the season's awards, each a way into the season review, with a link to the whole of it. */
export function ReviewHighlights({ season }: { season: number }) {
  const href = awardsHref(season);
  return (
    <section aria-labelledby="offseason-review">
      <SectionHead
        index={1}
        id="offseason-review"
        title={`${season} in review`}
        aside={
          <Link href={href} className={EXIT_LINK}>
            Full season review →
          </Link>
        }
      />
      <SeasonAwards year={season} only={REVIEW_AWARDS} tileHref={href} />
    </section>
  );
}
