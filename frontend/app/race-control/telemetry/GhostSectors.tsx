import { rc } from "@/app/ui/tokens";

import { markAt, type MapTrack, type SectorSplit, type TrackMark } from "./ghostModel";

import type { Codes } from "./headToHeadInsights";
import type { PairColours } from "./headToHeadModel";

const HEAD = "px-1.5 py-1.5 text-left font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-rc-ink-3";
const CELL = "px-1.5 py-1.5 font-mono text-xs tabular-nums text-rc-ink-2";
/** Half-lengths across the track and the label offset, in track-stroke widths. */
const START_HALF = 2.4;
const SECTOR_HALF = 1.6;
const LABEL_OFFSET = 3.6;

/** A point `offset` along the mark's normal, in SVG space (y down). */
function across(mark: TrackMark, offset: number): { x: number; y: number } {
  return { x: mark.x + mark.nx * offset, y: -(mark.y + mark.ny * offset) };
}

function Tick({
  mark,
  half,
  colour,
  width,
  testId,
}: {
  mark: TrackMark;
  half: number;
  colour: string;
  width: number;
  testId: string;
}) {
  const from = across(mark, -half);
  const to = across(mark, half);
  return <line data-testid={testId} x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={colour} strokeWidth={width} />;
}

function Label({ mark, offset, fontSize, text }: { mark: TrackMark; offset: number; fontSize: number; text: string }) {
  const at = across(mark, offset);
  return (
    <text
      x={at.x}
      y={at.y}
      fill={rc.ink3}
      fontSize={fontSize}
      textAnchor="middle"
      dominantBaseline="middle"
      className="font-mono"
    >
      {text}
    </text>
  );
}

interface TrackMarksProps {
  map: MapTrack;
  /** Trace metres in a lap. */
  lapLength: number;
  /** Where sectors 1 and 2 end, in trace metres; empty when unknown. */
  ends: number[];
  stroke: number;
  fontSize: number;
}

/** The start/finish line across the track, and the sector ends with S1–S3 at each sector's middle. */
export function TrackMarks({ map, lapLength, ends, stroke, fontSize }: TrackMarksProps) {
  const at = (distance: number) => markAt(map, lapLength, distance);
  const start = at(0);
  const bounds = [0, ...ends, lapLength];
  const middles = ends.length > 0 ? bounds.slice(1).map((end, index) => (bounds[index] + end) / 2) : [];
  return (
    <g>
      <Tick mark={start} half={stroke * START_HALF} colour={rc.ink} width={stroke * 0.6} testId="ghost-start" />
      <Label mark={start} offset={-stroke * (LABEL_OFFSET + 1)} fontSize={fontSize} text="Start/Finish" />
      {ends.map((end) => (
        <Tick
          key={end}
          mark={at(end)}
          half={stroke * SECTOR_HALF}
          colour={rc.ink3}
          width={stroke * 0.4}
          testId="ghost-sector-end"
        />
      ))}
      {middles.map((middle, index) => (
        <Label
          key={middle}
          mark={at(middle)}
          offset={stroke * LABEL_OFFSET}
          fontSize={fontSize}
          text={`S${index + 1}`}
        />
      ))}
    </g>
  );
}

const split = (value: number | null): string => (value === null ? "—" : value.toFixed(3));

function Faster({ row, codes }: { row: SectorSplit; codes: Codes }) {
  if (row.faster === null || row.a === null || row.b === null) return <>—</>;
  if (row.faster === "even") return <>Level</>;
  return <>{`${codes[row.faster]} ${Math.abs(row.a - row.b).toFixed(3)}`}</>;
}

interface SectorTableProps {
  rows: SectorSplit[];
  codes: Codes;
  colours: PairColours;
}

/** Official sector times, each revealed as that car's clock passes it; the quicker split is bold. */
export function SectorTable({ rows, codes, colours }: SectorTableProps) {
  if (rows.length === 0) return null;
  const tone = (row: SectorSplit, car: "a" | "b") => (row.faster === car ? "font-semibold text-rc-ink" : "");
  return (
    <table className="mt-4 w-full border-collapse">
      <caption className="sr-only">Sector times, shown as each car completes the sector</caption>
      <thead>
        <tr className="border-b border-rc-line">
          <th className={HEAD}>Sector</th>
          {(["a", "b"] as const).map((car) => (
            <th key={car} className={HEAD}>
              <i className="mr-1.5 inline-block h-2.5 w-[3px] align-middle" style={{ background: colours[car] }} />
              {codes[car]}
            </th>
          ))}
          <th className={HEAD}>Faster</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.sector} className="border-b border-rc-line-soft">
            <th scope="row" className={`${CELL} text-left font-normal text-rc-ink-3`}>
              S{row.sector}
            </th>
            <td className={`${CELL} ${tone(row, "a")}`}>{split(row.a)}</td>
            <td className={`${CELL} ${tone(row, "b")}`}>{split(row.b)}</td>
            <td className={CELL}>
              <Faster row={row} codes={codes} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
