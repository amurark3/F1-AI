"use client";

import { useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, XAxis, YAxis } from "recharts";

import { useSeasonDirectory } from "@/app/race-control/profiles/EntityLinks";
import { chartTheme } from "@/app/ui/chartTheme";
import { TEAMMATE_DASH } from "@/app/ui/driverLineStyle";
import { FitAside } from "@/app/ui/FitAside";
import { Legend } from "@/app/ui/Legend";
import { DriverName } from "@/app/ui/names/DriverName";
import { TeamName } from "@/app/ui/names/TeamName";
import { PanelHeading } from "@/app/ui/PanelHeading";
import { Section } from "@/app/ui/section/Section";
import { SectionHead } from "@/app/ui/SectionHead";
import { Segmented } from "@/app/ui/Segmented";
import { rc } from "@/app/ui/tokens";
import { useChartAnimation } from "@/app/ui/useChartAnimation";

import {
  chartRows,
  contenders,
  entrantColor,
  entrantLabel,
  formatPct,
  oddsTitle,
  roundIndexOf,
  roundSummary,
  type OddsEntrant,
  type OddsKind,
  type OddsLine,
  type OddsRound,
  type TitleOddsResponse,
} from "./titleOddsModel";
import { useTitleOdds } from "./useStandingsSections";

const CARD = "rounded-md border border-rc-line bg-(--surface)";
const OPTIONS = [
  { value: "drivers", label: "Drivers" },
  { value: "constructors", label: "Constructors" },
] as const;
const TICKS = [0, 25, 50, 75, 100];
const MARGIN = { top: 14, right: 12, bottom: 0, left: 0 };
const AXIS_WIDTH = 44;
const PLURAL: Record<OddsKind, string> = { drivers: "drivers'", constructors: "constructors'" };

function EntrantName({ entrant, kind }: { entrant: OddsEntrant; kind: OddsKind }) {
  if (kind === "constructors") return <TeamName name={entrant.name} id={entrant.id} />;
  return (
    <DriverName
      name={entrant.name}
      lastName={entrant.last_name}
      code={entrant.code}
      id={entrant.id}
      variant="codeLast"
    />
  );
}

function Chart({
  rounds,
  lines,
  title,
  decided,
  selected,
  onSelect,
}: {
  rounds: OddsRound[];
  lines: OddsLine[];
  title: string;
  decided: TitleOddsResponse["decided"];
  selected: OddsRound;
  onSelect: (index: number | null) => void;
}) {
  const { series } = useChartAnimation();
  const decidedCode = rounds.find((r) => r.round === decided?.round)?.code;
  return (
    <div role="img" aria-label={title} className="h-[320px]">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={chartRows(rounds, lines)}
          margin={MARGIN}
          accessibilityLayer={false}
          onMouseMove={(state) => onSelect(roundIndexOf(state))}
          onTouchMove={(state) => onSelect(roundIndexOf(state))}
        >
          <CartesianGrid {...chartTheme.grid} vertical={false} />
          <XAxis dataKey="code" interval="preserveStartEnd" minTickGap={6} {...chartTheme.axis} />
          <YAxis type="number" domain={[0, 100]} ticks={TICKS} unit="%" width={AXIS_WIDTH} {...chartTheme.axis} />
          {decidedCode && (
            <ReferenceLine
              x={decidedCode}
              stroke={rc.gold}
              strokeDasharray="2 3"
              label={{ value: "DECIDED", position: "insideTopRight", fill: rc.gold, fontSize: 10 }}
            />
          )}
          <ReferenceLine x={selected.code} {...chartTheme.rule} />
          {[...lines].reverse().map(({ entrant, color, dashed }) => (
            <Line
              key={entrant.id}
              dataKey={entrant.id}
              stroke={color}
              strokeWidth={entrant.id === lines[0].entrant.id ? 2.5 : 1.75}
              strokeDasharray={dashed ? TEAMMATE_DASH : undefined}
              dot={false}
              activeDot={false}
              {...series}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** The chances after one round; read out politely as the round changes. */
function SidePanel({ round, data }: { round: OddsRound; data: TitleOddsResponse }) {
  const directory = useSeasonDirectory();
  const champion = data.decided && round.round >= data.decided.round ? data.decided.entrant : null;
  const { rows, rest, leader } = roundSummary(round, champion !== null);
  return (
    <FitAside label="Chance of the title" className="p-5 sm:p-6">
      <div aria-live="polite" aria-atomic="true">
        <PanelHeading
          eyebrow={`After round ${round.round} · ${round.code}`}
          title={
            champion ? (
              <span className="inline-block border border-rc-gold px-2 py-1 font-mono text-[11px] font-semibold tracking-[0.16em] text-rc-gold">
                Decided · {entrantLabel(champion, data.kind, directory)}
              </span>
            ) : (
              "Chance of the title"
            )
          }
          className="mb-3"
        />
        <ul>
          {rows.map(({ entrant, pct }) => (
            <li key={entrant.id} className="border-b border-rc-line-soft py-2">
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="h-3.5 w-[3px] shrink-0"
                  style={{ backgroundColor: entrantColor(entrant, data.kind) }}
                />
                <EntrantName entrant={entrant} kind={data.kind} />
                <span
                  className={`ml-auto font-mono text-sm font-semibold tabular-nums ${champion ? "text-rc-gold" : "text-rc-ink"}`}
                >
                  {formatPct(pct, champion !== null)}
                </span>
              </div>
              <div className="mt-1.5 h-1 bg-rc-line-soft">
                <div
                  className="h-full"
                  style={{ width: `${pct}%`, backgroundColor: entrantColor(entrant, data.kind) }}
                />
              </div>
            </li>
          ))}
        </ul>
        <p className="pt-3 font-mono text-xs text-rc-ink-3">
          {champion
            ? `No rival could catch ${entrantLabel(champion, data.kind, directory)} after round ${data.decided?.round}.`
            : [
                rest > 0 && `${rest} more under 0.5 %.`,
                leader &&
                  `Points after round ${round.round}: ${entrantLabel(leader.entrant, data.kind, directory)} ${leader.points}.`,
              ]
                .filter(Boolean)
                .join(" ")}
        </p>
      </div>
    </FitAside>
  );
}

function Footnote({ data, lines }: { data: TitleOddsResponse; lines: OddsLine[] }) {
  const { backtest } = data.model ?? {};
  return (
    <p className="border-t border-rc-line px-5 py-3 text-xs leading-relaxed text-rc-ink-3 sm:px-6">
      A model estimate, not a promise: it simulates the rest of the season from recent form and does not know about
      upgrades, penalties or driver changes still to come.
      {backtest &&
        ` Scored on ${backtest.seasons[0]}–${backtest.seasons[1]} seasons it had not seen, its Brier score was ${backtest.model} against ${backtest.leader} for "the leader wins" and ${backtest.points} for odds in proportion to points (lower is better).`}
      {lines.length > 0 && " Lines: those who reached 10 % at any point."}
    </p>
  );
}

function OddsBody({ data }: { data: TitleOddsResponse }) {
  const directory = useSeasonDirectory();
  const [picked, setPicked] = useState<number | null>(null);
  const { rounds } = data;
  const lines = contenders(rounds, data.kind);
  const title = oddsTitle(data, directory);
  const index = Math.min(picked ?? rounds.length - 1, rounds.length - 1);
  const selected = rounds[index];

  if (!data.available || !title || !selected) {
    return (
      <figure className={`${CARD} p-5 sm:p-6`}>
        <PanelHeading eyebrow="Odds after every round" sub={data.reason ?? "No odds have been published yet."} />
      </figure>
    );
  }
  const legend = [
    ...lines.map(({ entrant, color, dashed }) => ({
      label: entrantLabel(entrant, data.kind, directory),
      color,
      mark: dashed ? ("outline" as const) : ("swatch" as const),
    })),
    ...(lines.some((l) => l.dashed) ? [{ label: "dashed: the team's second driver" }] : []),
  ];
  return (
    <div className={CARD}>
      <div className="grid lg:grid-cols-[1fr_340px]">
        <figure className="min-w-0 p-5 sm:p-6 lg:border-r lg:border-rc-line">
          <PanelHeading
            eyebrow="Odds after every round"
            title={title}
            sub={`${rounds.length} rounds · probability of winning the ${PLURAL[data.kind]} title`}
          />
          <Chart
            rounds={rounds}
            lines={lines}
            title={title}
            decided={data.decided}
            selected={selected}
            onSelect={(next) => next !== null && setPicked(next)}
          />
          <Legend items={legend} label="Lines" className="mt-3.5" />
        </figure>
        <SidePanel round={selected} data={data} />
      </div>
      <div className="flex items-center gap-3 border-t border-rc-line px-5 py-3 font-mono text-xs text-rc-ink-3 sm:px-6">
        <span>R{rounds[0].round}</span>
        <input
          type="range"
          aria-label="Show the odds after round"
          aria-valuetext={`After round ${selected.round}, ${selected.code}`}
          min={0}
          max={rounds.length - 1}
          value={index}
          onChange={(event) => setPicked(Number(event.target.value))}
          className="min-w-0 flex-1 scheme-dark accent-f1-red"
        />
        <span>R{rounds[rounds.length - 1].round}</span>
      </div>
      <Footnote data={data} lines={lines} />
    </div>
  );
}

/** Each driver's (or constructor's) chance of the title after every round, simulated from current form. */
export function TitleOdds({ year }: { year: number }) {
  const [kind, setKind] = useState<OddsKind>("drivers");
  const state = useTitleOdds(year, kind);
  return (
    <section aria-labelledby="title-odds">
      <SectionHead
        index={3}
        id="title-odds"
        title="Title odds"
        aside={<Segmented options={OPTIONS} value={kind} onChange={setKind} label="Title odds for" />}
      />
      <Section state={state} label="Title odds" skeletonClassName="h-[460px]">
        {state.data && <OddsBody key={kind} data={state.data} />}
      </Section>
    </section>
  );
}
