"use client";

import type { SeasonStatus } from "@/app/lib/server/seasonStatus";

import { FinalStandings } from "./FinalStandings";
import { NextSeasonPanel } from "./NextSeasonPanel";
import { OffSeasonHero } from "./OffSeasonHero";
import { ReviewHighlights } from "./ReviewHighlights";

import type { ReactNode } from "react";

/**
 * The Command Center once the season is over: the finished season, then what is known of the
 * next, then the existing glance boards (`children`). Each section loads on its own.
 */
export function OffSeasonView({ status, children }: { status: SeasonStatus; children: ReactNode }) {
  return (
    <div className="space-y-12">
      <div className="space-y-8">
        <OffSeasonHero season={status.season} />
        <NextSeasonPanel next={status.next} switchesAt={status.switches_at} waitsFor={status.switch_waits_for} />
      </div>
      <ReviewHighlights season={status.season} />
      <FinalStandings season={status.season} />
      {children}
    </div>
  );
}
