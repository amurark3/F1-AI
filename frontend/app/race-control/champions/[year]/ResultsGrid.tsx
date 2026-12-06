"use client";

import type { GridDriver, GridRound } from "@/app/lib/server/champions";
import { getTeamColor } from "@/app/lib/teamColors";
import { Legend, type LegendItem } from "@/app/ui/Legend";
import { DriverName } from "@/app/ui/names/DriverName";
import { PanelHeading } from "@/app/ui/PanelHeading";
import { Section } from "@/app/ui/section/Section";
import { rc } from "@/app/ui/tokens";

import { useSeasonResultsGrid } from "../useChampionsSections";

import { cellModel, gridTitle, teamLabelFromId, type CellKind } from "./seasonReviewModel";

const CELL: Record<CellKind, string> = {
  p1: "bg-rc-gold font-bold text-(--background)",
  p2: "bg-rc-silver font-bold text-(--background)",
  p3: "bg-rc-bronze font-bold text-(--background)",
  points: "bg-rc-raised text-rc-ink",
  nopoints: "text-rc-ink-3",
  unclassified: "border border-dashed border-rc-dim text-[9.5px] text-rc-ink-2",
  absent: "text-rc-dim",
  unrun: "",
};

const LEGEND: readonly LegendItem[] = [
  { label: "Win", color: rc.gold },
  { label: "P2", color: rc.silver },
  { label: "P3", color: rc.bronze },
  { label: "Points", color: rc.raised },
  { label: "No points: position only" },
  { label: "DNF did not finish, DNS did not start, NC not classified" },
  { label: "· did not take part" },
  { label: "Blue code: still to run", color: rc.blue },
];

function Cell({ round, row }: { round: GridRound; row: GridDriver }) {
  const cell = cellModel(
    round,
    row.results.find((r) => r.round === round.round),
  );
  return (
    <td title={cell.label} className="h-[30px] min-w-[30px] text-center">
      <span
        aria-hidden="true"
        className={`inline-flex h-[22px] w-7 items-center justify-center rounded-[2px] ${CELL[cell.kind]}`}
      >
        {cell.text}
      </span>
      <span className="sr-only">{cell.label}</span>
    </td>
  );
}

function Row({ row, rounds, year }: { row: GridDriver; rounds: readonly GridRound[]; year: number }) {
  const { driver } = row;
  return (
    <tr className="group border-b border-rc-line-soft">
      <th
        scope="row"
        className="sticky left-0 z-[1] whitespace-nowrap bg-(--surface) py-0 pr-3.5 pl-3 text-left font-normal group-hover:bg-rc-raised"
      >
        <span className="flex h-[30px] items-center gap-2 text-xs text-rc-ink-2">
          <span className="w-[18px] text-right font-mono text-[11px] text-rc-ink-3">{row.position}</span>
          <i
            aria-hidden="true"
            className="h-3.5 w-[3px] rounded-[1px]"
            style={{ backgroundColor: getTeamColor(teamLabelFromId(driver.team_id)) }}
          />
          <DriverName
            variant="codeLast"
            name={driver.name}
            lastName={driver.last_name}
            code={driver.code}
            id={driver.driver_id}
            year={year}
            className="font-medium text-rc-ink"
          />
        </span>
      </th>
      {rounds.map((round) => (
        <Cell key={round.round} round={round} row={row} />
      ))}
      <td className="px-3.5 text-right font-semibold whitespace-nowrap text-rc-ink group-hover:bg-rc-raised">
        {row.points}
      </td>
    </tr>
  );
}

/** Every driver's Grand Prix finish in every round, in championship order; rounds still to run stay empty. */
export function ResultsGrid({ year }: { year: number }) {
  const state = useSeasonResultsGrid(year);
  const d = state.data;
  const title = d ? gridTitle(d) : null;
  return (
    <Section state={state} label="Results grid" skeletonClassName="h-[640px]">
      {d && title === null && <p className="text-sm text-rc-ink-3">No race has a result yet.</p>}
      {d && title !== null && (
        <figure className="rounded-md border border-rc-line bg-(--surface) pt-[18px] sm:pt-6">
          <PanelHeading
            inset
            eyebrow="Every race, every driver"
            title={title}
            sub="Grand Prix finishing position, sprints left out. Ordered by the championship; points are the table's, sprints included."
          />
          <div className="mt-4 overflow-x-auto border-t border-rc-line">
            <table className="w-full border-collapse font-mono text-xs font-medium tabular-nums">
              <caption className="sr-only">{`${year}: ${title}`}</caption>
              <thead>
                <tr className="border-b border-rc-line text-[10px] tracking-[0.06em] text-rc-ink-3">
                  <th scope="col" className="sticky left-0 z-[1] h-[34px] bg-(--surface) pl-3 text-left font-medium">
                    Driver
                  </th>
                  {d.rounds.map((round) => (
                    <th
                      key={round.round}
                      scope="col"
                      title={`Round ${round.round}${round.run ? "" : ", still to run"}`}
                      className={`font-medium ${round.run ? "" : "text-rc-blue"}`}
                    >
                      {round.code}
                    </th>
                  ))}
                  <th scope="col" className="px-3.5 text-right font-medium">
                    PTS
                  </th>
                </tr>
              </thead>
              <tbody>
                {d.drivers.map((row) => (
                  <Row key={row.driver.driver_id} row={row} rounds={d.rounds} year={year} />
                ))}
              </tbody>
            </table>
          </div>
          <Legend label="Grid key" items={LEGEND} className="p-4" />
        </figure>
      )}
    </Section>
  );
}
