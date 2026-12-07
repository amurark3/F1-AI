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

export interface GhostInputs {
  a: TimeCurve;
  b: TimeCurve;
  map: MapTrack;
}

/** Both curves and the map from a comparison, or null when the payload cannot support a replay. */
export function ghostInputs(data: ComparisonResponse): GhostInputs | null {
  const { trace, map } = data;
  const timeA = data.a?.lap.time;
  const timeB = data.b?.lap.time;
  const distance = trace?.distance;
  const speedA = trace?.speed_a;
  const speedB = trace?.speed_b;
  if (!map || !distance || !speedA || !speedB || !timeA || !timeB || distance.length < 2) return null;
  return { a: buildCurve(distance, speedA, timeA), b: buildCurve(distance, speedB, timeB), map };
}
