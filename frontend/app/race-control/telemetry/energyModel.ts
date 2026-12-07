/**
 * Full-throttle speed loss, estimated from the head-to-head speed trace.
 *
 * A run is a stretch of flat throttle with no brake. Its fade runs from the
 * run's top speed to its end: the car slowing with the throttle still down.
 * F1 publishes no energy data, so this is an estimate (battery derating, drag
 * from active aero or a tow can all look the same).
 */

import type { Codes } from "./headToHeadInsights";
import type { TraceRow } from "./headToHeadModel";
import type { CornerMarker } from "./telemetryModel";

export const FULL_THROTTLE = 99;
export const MIN_RUN_M = 150;
export const MIN_LOSS_KMH = 5;

export type Side = "a" | "b";

interface Point {
  distance: number;
  speed: number;
}

/** One full-throttle run; distances may run past the lap's length when it crosses the line. */
export interface Run {
  start: number;
  end: number;
  topAt: number;
  top: number;
  exit: number;
  loss: number;
  fadeM: number;
}

export interface CornerDistance {
  label: string;
  distance: number;
}

/** Distance ranges along the lap where each car faded. */
export type FadeZones = Record<Side, Array<[number, number]>>;

export interface Straight {
  name: string;
  start: number;
  a: Run | null;
  b: Run | null;
}

export function fades(run: Run | null): run is Run {
  return run !== null && run.loss >= MIN_LOSS_KMH;
}

function measure(points: Point[]): Run {
  const top = points.reduce((best, point) => (point.speed > best.speed ? point : best), points[0]);
  const last = points[points.length - 1];
  return {
    start: points[0].distance,
    end: last.distance,
    topAt: top.distance,
    top: top.speed,
    exit: last.speed,
    loss: Math.round(top.speed - last.speed),
    fadeM: Math.round(last.distance - top.distance),
  };
}

/** The lap's full-throttle runs of at least `MIN_RUN_M`, the start/finish straight joined across the line. */
export function fullThrottleRuns(rows: TraceRow[], side: Side): Run[] {
  const length = rows.at(-1)?.distance ?? 0;
  const groups: Point[][] = [];
  let open: Point[] | null = null;
  for (const row of rows) {
    if (row[`throttle_${side}`] >= FULL_THROTTLE && row[`brake_${side}`] <= 0) {
      open = open ?? [];
      open.push({ distance: row.distance, speed: row[`speed_${side}`] });
      if (open.length === 1) groups.push(open);
    } else {
      open = null;
    }
  }
  const touchesEnd = open !== null;
  if (groups.length > 1 && touchesEnd && groups[0][0].distance === rows[0].distance) {
    const head = groups.shift()!;
    groups[groups.length - 1].push(...head.map((point) => ({ ...point, distance: point.distance + length })));
  }
  return groups.map(measure).filter((run) => run.end - run.start >= MIN_RUN_M);
}

/** Where each corner sits along the lap: where the map passes closest to it. */
export function cornerDistances(
  map: { distance: number[]; x: number[]; y: number[] } | undefined,
  markers: CornerMarker[] | undefined,
): CornerDistance[] {
  if (!map || !markers) return [];
  return markers
    .map((marker) => {
      let nearest = 0;
      let best = Infinity;
      map.distance.forEach((_, index) => {
        const gap = Math.hypot(map.x[index] - marker.x, map.y[index] - marker.y);
        if (gap < best) [best, nearest] = [gap, index];
      });
      return { label: `T${marker.label}`, distance: map.distance[nearest] };
    })
    .sort((left, right) => left.distance - right.distance);
}

function overlaps(left: Run, right: Run, length: number): boolean {
  return [-length, 0, length].some((shift) => left.start < right.end + shift && right.start + shift < left.end);
}

/** The straight is named for the first corner after it ends, or "from {m} m" when no corners are known. */
function nameStraight(start: number, end: number, length: number, corners: CornerDistance[]): string {
  if (corners.length === 0) return `from ${Math.round(start % length)} m`;
  const at = end % length;
  const corner = corners.find((entry) => entry.distance >= at) ?? corners[0];
  return `into ${corner.label}`;
}

/** The straights where either car faded, the two cars' runs paired by overlapping distance. */
export function straights(rows: TraceRow[], corners: CornerDistance[]): Straight[] {
  const length = rows.at(-1)?.distance ?? 0;
  const a = fullThrottleRuns(rows, "a");
  const b = fullThrottleRuns(rows, "b");
  const paired = a.map((run) => ({ a: run, b: b.find((other) => overlaps(run, other, length)) ?? null }));
  const alone = b.filter((run) => !a.some((other) => overlaps(run, other, length))).map((run) => ({ a: null, b: run }));
  return [...paired, ...alone]
    .filter((pair) => fades(pair.a) || fades(pair.b))
    .map((pair) => {
      const runs = [pair.a, pair.b].filter((run): run is Run => run !== null);
      const start = Math.min(...runs.map((run) => run.start));
      const end = Math.max(...runs.map((run) => run.end));
      return { ...pair, start, name: nameStraight(start, end, length, corners) };
    })
    .sort((left, right) => left.start - right.start);
}

/** Total metres a driver faded over the lap. */
export function fadedMetres(found: Straight[], side: Side): number {
  return found.reduce((sum, straight) => {
    const run = straight[side];
    return fades(run) ? sum + run.fadeM : sum;
  }, 0);
}

/** One driver's fade zones as distance ranges along the lap; a zone across the line is split in two. */
export function fadeZones(found: Straight[], side: Side, length: number): Array<[number, number]> {
  return found.flatMap((straight) => {
    const run = straight[side];
    if (!fades(run)) return [];
    if (run.end <= length) return [[run.topAt, run.end] as [number, number]];
    const wrapped: Array<[number, number]> = [[0, run.end - length]];
    return run.topAt >= length ? [[run.topAt - length, run.end - length]] : [[run.topAt, length], ...wrapped];
  });
}

export function energyTitle(found: Straight[], codes: Codes): string {
  const a = fadedMetres(found, "a");
  const b = fadedMetres(found, "b");
  if (a === 0 && b === 0) return "Neither car faded at full throttle";
  return `${codes.a} faded at full throttle over ${a} m, ${codes.b} over ${b} m`;
}
