"use client";

import { LocalTime } from "@/app/components/LocalTime";
import type { NextSeason, NextTesting, NextVenue, SeasonStatus } from "@/app/lib/server/seasonStatus";
import { Countdown } from "@/app/ui/Countdown";
import { EYEBROW } from "@/app/ui/typography";
import { useClock } from "@/app/ui/useClock";

import { dayMonth } from "../champions/[year]/seasonDetailModel";
import { StateTag } from "../grand-prix/StateTag";

import {
  countdownPlan,
  nextHeading,
  sourcesPhrase,
  unpublishedLine,
  venueFlagLabel,
  venueLabel,
} from "./offSeasonModel";

function Venue({ venue, lastSeason }: { venue: NextVenue; lastSeason: number }) {
  const flag = venueFlagLabel(venue.flag, lastSeason);
  return (
    <li className="space-y-1.5 bg-(--surface) px-3 py-2.5 font-mono text-xs text-rc-ink-2">
      <p className="flex flex-wrap items-center gap-1.5">
        <b className="font-semibold text-rc-ink">
          R{venue.round} {venueLabel(venue)}
        </b>
        {venue.sprint && <StateTag tone="blue">Sprint</StateTag>}
        {flag && <StateTag tone="blue">{flag}</StateTag>}
      </p>
      <p className="text-rc-ink-3">
        {venue.name} · {dayMonth(venue.date)}
      </p>
    </li>
  );
}

function Testing({ testing }: { testing: NextTesting }) {
  return (
    <p className="font-mono text-xs text-rc-ink-2">
      {testing.name}
      {testing.location && ` · ${testing.location}`} · <LocalTime value={testing.start} style="weekday" /> →{" "}
      <LocalTime value={testing.end} style="weekday" />
    </p>
  );
}

interface SwitchProps {
  switchesAt: string | null;
  waitsFor: SeasonStatus["switch_waits_for"];
}

/** When the page moves to next season's view: the date, or what it waits for, or nothing. */
function SwitchCaption({ year, switchesAt, waitsFor }: SwitchProps & { year: number }) {
  const caption = "mt-3 font-mono text-xs text-rc-ink-3";
  if (switchesAt) {
    return (
      <p className={caption}>
        Race Control moves to the {year} season view on <LocalTime value={switchesAt} style="stamp" /> your time.
      </p>
    );
  }
  if (waitsFor === "f1db_calendar") {
    return (
      <p className={caption}>
        Race Control moves to the {year} season view from 1 January (UTC), once f1db publishes its {year} calendar.
      </p>
    );
  }
  return null;
}

/** The calendar: beside the countdown on a wide screen, scrolling inside its box so it never stretches the row. */
// No tabIndex (the a11y lint rule forbids it on a region): browsers focus a scroller that has no focusable child.
function Calendar({ next }: { next: NextSeason }) {
  return (
    <div className="relative min-h-0 lg:min-h-[320px]">
      <div
        role="region"
        aria-label={`${next.year} calendar, scrollable`}
        className="max-h-[60vh] overflow-y-auto border border-rc-line lg:absolute lg:inset-0 lg:max-h-none"
      >
        <ol aria-label={`${next.year} calendar`} className="grid grid-cols-1 gap-px bg-rc-line sm:grid-cols-2">
          {next.venues.map((venue) => (
            <Venue key={venue.round} venue={venue} lastSeason={next.year - 1} />
          ))}
        </ol>
      </div>
    </div>
  );
}

function Published({ next, switchesAt, waitsFor }: { next: NextSeason } & SwitchProps) {
  const plan = countdownPlan(next, useClock());
  return (
    <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="min-w-0">
        {next.testing && <Testing testing={next.testing} />}
        {plan && (
          <div className="mt-3">
            <Countdown variant="panel" target={plan.target} daysOnly={plan.daysOnly} label={plan.label} />
            <p className="mt-3 font-mono text-xs text-rc-ink-3">{plan.caption}</p>
          </div>
        )}
        <SwitchCaption year={next.year} switchesAt={switchesAt} waitsFor={waitsFor} />
        {next.source && (
          <p className="mt-1 font-mono text-xs text-rc-ink-3">Calendar: {sourcesPhrase([next.source])}</p>
        )}
      </div>
      <Calendar next={next} />
    </div>
  );
}

function Unpublished({ next }: { next: NextSeason }) {
  return (
    <>
      <p className="mt-3 text-[15px] text-rc-ink-2">{unpublishedLine(next)}</p>
      <p className="mt-2 font-mono text-xs text-rc-ink-3">
        This panel fills in by itself when one does: rounds, sprint weekends, venues and a countdown to round 1. Nothing
        here is typed in by hand.
      </p>
    </>
  );
}

/**
 * What is known of next season: the unpublished state naming the sources asked, or the published
 * one with a countdown to round 1 and the calendar. Nothing is invented: the data is the status's.
 */
export function NextSeasonPanel({ next, switchesAt, waitsFor }: { next: NextSeason } & SwitchProps) {
  return (
    <section aria-label={`${next.year} season`} className="border border-rc-line bg-(--surface) p-5 lg:p-[22px]">
      <p className={EYEBROW}>Next season · {next.year}</p>
      <h2 className="mt-2 font-display text-[26px] font-bold uppercase leading-none text-rc-ink">
        {nextHeading(next)}
      </h2>
      {next.published ? (
        <Published next={next} switchesAt={switchesAt} waitsFor={waitsFor} />
      ) : (
        <Unpublished next={next} />
      )}
    </section>
  );
}
