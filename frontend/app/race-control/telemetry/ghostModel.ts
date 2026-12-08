/**
 * Pure maths for the ghost replay: each lap's time at every distance, worked
 * out from its speed trace and scaled to the official lap time. Modelled, like
 * the head-to-head's other distance-axis charts, not GPS.
 */

import type { Codes } from "./headToHeadInsights";
import type { ComparisonResponse } from "./telemetryModel";

const KMH_TO_MS = 1 / 3.6;
/** Floor for the average speed of a step (m/s), so a standing start cannot divide by zero. */
const MIN_SPEED_MS = 0.1;
/** Splits are rounded to the millisecond, so their sum can pass the lap time by a few: still show the last sector at the line. */
const SPLIT_SLACK_S = 0.01;
/** How far along the map to look for the track's direction at a mark, as a share of the lap. */
const DIRECTION_SHARE = 0.002;
const SECTOR_COUNT = 3;

export interface TimeCurve {
  distance: number[];
  /** Seconds from the start at each distance; the last entry is the official lap time. */
  time: number[];
  /** km/h at each distance. */
  speed: number[];
}

export interface MapTrack {
  distance: number[];
  x: number[];
  y: number[];
}

export interface Point {
  x: number;
  y: number;
}

export type Leader = "a" | "b" | "even";

export interface GhostFrame {
  distanceA: number;
  distanceB: number;
  /** Seconds the car behind needs to reach the leader's distance. */
  gapSeconds: number;
  /** Metres between the cars along the lap. */
  gapMetres: number;
  leader: Leader;
  speedA: number;
  speedB: number;
  /** In the map's own frame (y up). */
  posA: Point;
  posB: Point;
}

/** Linear interpolation of `ys` over ascending `xs`, held at the first and last value outside them. */
export function interpolate(xs: number[], ys: number[], x: number): number {
  if (xs.length === 0) return 0;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[xs.length - 1]) return ys[xs.length - 1];
  let low = 0;
  let high = xs.length - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (xs[mid] < x) low = mid;
    else high = mid;
  }
  return ys[low] + ((ys[high] - ys[low]) * (x - xs[low])) / (xs[high] - xs[low]);
}

/** Integrates distance over speed, then stretches the result to the official lap time. */
export function buildCurve(distance: number[], speed: number[], lapTime: number): TimeCurve {
  const raw = distance.reduce<number[]>((times, d, index) => {
    if (index === 0) return [0];
    const mean = ((speed[index - 1] + speed[index]) / 2) * KMH_TO_MS;
    return [...times, times[index - 1] + (d - distance[index - 1]) / Math.max(mean, MIN_SPEED_MS)];
  }, []);
  const total = raw.at(-1) ?? 0;
  const scale = total > 0 ? lapTime / total : 0;
  return { distance, time: raw.map((t) => t * scale), speed };
}

export const timeAt = (curve: TimeCurve, distance: number): number => interpolate(curve.distance, curve.time, distance);

/** The inverse of `timeAt`: how far round the lap the car is after `time` seconds. */
export const distanceAt = (curve: TimeCurve, time: number): number => interpolate(curve.time, curve.distance, time);

const last = (values: number[]): number => values[values.length - 1];

/** A car's place on the map by its own fraction of the lap. */
function placeOnMap(map: MapTrack, curve: TimeCurve, distance: number): Point {
  const along = (distance / last(curve.distance)) * last(map.distance);
  return { x: interpolate(map.distance, map.x, along), y: interpolate(map.distance, map.y, along) };
}

function leaderOf(shareA: number, shareB: number): Leader {
  if (shareA === shareB) return "even";
  return shareA > shareB ? "a" : "b";
}

interface Car {
  curve: TimeCurve;
  at: number;
}

/** Seconds the trailing car takes to reach the leader's distance; 0 when level. */
function gapAtLeader(leader: Leader, cars: { a: Car; b: Car }): number {
  if (leader === "even") return 0;
  const [ahead, behind] = leader === "a" ? [cars.a, cars.b] : [cars.b, cars.a];
  return timeAt(behind.curve, ahead.at) - timeAt(ahead.curve, ahead.at);
}

/** Both cars `time` seconds into the replay. */
export function ghostFrame(a: TimeCurve, b: TimeCurve, map: MapTrack, time: number): GhostFrame {
  const distanceA = distanceAt(a, time);
  const distanceB = distanceAt(b, time);
  const shareA = distanceA / last(a.distance);
  const shareB = distanceB / last(b.distance);
  const leader: Leader = leaderOf(shareA, shareB);
  const gapSeconds = gapAtLeader(leader, { a: { curve: a, at: distanceA }, b: { curve: b, at: distanceB } });
  return {
    distanceA,
    distanceB,
    gapSeconds: Math.abs(gapSeconds),
    gapMetres: Math.abs(distanceA - distanceB),
    leader,
    speedA: interpolate(a.distance, a.speed, distanceA),
    speedB: interpolate(b.distance, b.speed, distanceB),
    posA: placeOnMap(map, a, distanceA),
    posB: placeOnMap(map, b, distanceB),
  };
}

/** The replay runs until the slower lap is done. */
export const replayEnd = (a: TimeCurve, b: TimeCurve): number => Math.max(last(a.time), last(b.time));

export function ghostTitle(leader: Leader, codes: Codes): string {
  return leader === "even" ? "Level" : `${leader === "a" ? codes.a : codes.b} ahead`;
}

type Splits = Array<number | null>;

export interface GhostInputs {
  a: TimeCurve;
  b: TimeCurve;
  map: MapTrack;
  /** Each car's official sector times. */
  splits: { a: Splits; b: Splits };
}

/** The three splits, or null when one is missing. */
function fullSplits(splits: Splits): number[] | null {
  if (splits.length !== SECTOR_COUNT || splits.some((split) => split === null)) return null;
  return splits as number[];
}

/** Running totals of the splits: the clock time at the end of each sector. */
const sectorClock = (splits: number[]): number[] =>
  splits.reduce<number[]>((totals, split) => [...totals, (totals.at(-1) ?? 0) + split], []);

/**
 * Where sectors 1 and 2 end along the lap (trace metres): the distance at which
 * each car's modelled clock reaches its official split, averaged over the two
 * cars. Empty when a split is missing.
 */
export function sectorEnds(a: TimeCurve, b: TimeCurve, splitsA: Splits, splitsB: Splits): number[] {
  const fullA = fullSplits(splitsA);
  const fullB = fullSplits(splitsB);
  if (!fullA || !fullB) return [];
  const clockA = sectorClock(fullA);
  const clockB = sectorClock(fullB);
  return [0, 1].map((index) => (distanceAt(a, clockA[index]) + distanceAt(b, clockB[index])) / 2);
}

/** Who is ahead and by how much, in seconds rounded to the millisecond (official timing precision). */
export interface Margin {
  leader: Leader;
  seconds: number;
}

/** The margin between two times where lower is better: "a" leads when its time is lower. */
function marginOf(timeA: number, timeB: number): Margin {
  const seconds = Math.round(Math.abs(timeA - timeB) * 1000) / 1000;
  return { leader: seconds === 0 ? "even" : leaderOf(timeB, timeA), seconds };
}

export interface SectorSplit {
  sector: number;
  /** The split once that car's clock has passed the sector, else null. */
  a: number | null;
  b: number | null;
  /** The gap within this sector, once both cars are through it. */
  gap: Margin | null;
  /** The gap from the start of the lap to the end of this sector, once both cars are through it. */
  net: Margin | null;
}

/** The sector table `time` seconds into the replay; empty without three splits per car. */
export function sectorSplits(splitsA: Splits, splitsB: Splits, time: number): SectorSplit[] {
  const fullA = fullSplits(splitsA);
  const fullB = fullSplits(splitsB);
  if (!fullA || !fullB) return [];
  const clockA = sectorClock(fullA);
  const clockB = sectorClock(fullB);
  return fullA.map((splitA, index) => {
    const a = time + SPLIT_SLACK_S >= clockA[index] ? splitA : null;
    const b = time + SPLIT_SLACK_S >= clockB[index] ? fullB[index] : null;
    const through = a !== null && b !== null;
    return {
      sector: index + 1,
      a,
      b,
      gap: through ? marginOf(a, b) : null,
      net: through ? marginOf(clockA[index], clockB[index]) : null,
    };
  });
}

export interface TrackMark extends Point {
  /** Unit normal across the track, in the map's frame. */
  nx: number;
  ny: number;
}

/** A point on the map `distance` trace metres round a lap of `lapLength`, with the normal for a line across the track. */
export function markAt(map: MapTrack, lapLength: number, distance: number): TrackMark {
  const mapLength = last(map.distance);
  const along = (distance / lapLength) * mapLength;
  const step = mapLength * DIRECTION_SHARE;
  const [from, to] = along + step <= mapLength ? [along, along + step] : [along - step, along];
  const at = (d: number): Point => ({ x: interpolate(map.distance, map.x, d), y: interpolate(map.distance, map.y, d) });
  const start = at(from);
  const end = at(to);
  const length = Math.hypot(end.x - start.x, end.y - start.y) || 1;
  const point = at(along);
  return { ...point, nx: -(end.y - start.y) / length, ny: (end.x - start.x) / length };
}

/** The trace columns a replay needs, or null when one is missing or too short. */
function replayTrace(trace: ComparisonResponse["trace"]) {
  const distance = trace?.distance;
  const speedA = trace?.speed_a;
  const speedB = trace?.speed_b;
  return distance && speedA && speedB && distance.length >= 2 ? { distance, speedA, speedB } : null;
}

/** Both curves and the map from a comparison, or null when the payload cannot support a replay. */
export function ghostInputs(data: ComparisonResponse): GhostInputs | null {
  const { map } = data;
  const lapA = data.a?.lap;
  const lapB = data.b?.lap;
  const columns = replayTrace(data.trace);
  if (!map || !columns || !lapA?.time || !lapB?.time) return null;
  return {
    a: buildCurve(columns.distance, columns.speedA, lapA.time),
    b: buildCurve(columns.distance, columns.speedB, lapB.time),
    map,
    splits: { a: lapA.sectors, b: lapB.sectors },
  };
}
