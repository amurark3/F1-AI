import qualifyingLaps from "../../test/fixtures/qualifying-laps-mexico-2026.json";
import monzaTrace from "../../test/fixtures/telemetry-trace-monza-2026.json";

import { E2E_API_ORIGIN, fulfillJson } from "./mockBackend";

import type { Page } from "@playwright/test";

const SESSIONS = {
  available: true,
  pending: false,
  sessions: [{ code: "Q", name: "Qualifying", date_start: qualifyingLaps.session.date_start, started: true }],
};

/** One lap's worth of speed map: 200 points round an oval, enough for the map to draw. */
function pointsFor(): Record<string, number[]> {
  const index = Array.from({ length: 200 }, (_, step) => step);
  const angle = (step: number) => (step / 200) * 2 * Math.PI;
  return {
    distance: index.map((step) => step * 20),
    x: index.map((step) => Math.cos(angle(step)) * 1000),
    y: index.map((step) => Math.sin(angle(step)) * 600),
    speed: index.map((step) => 120 + (step % 100) * 2),
    throttle: index.map(() => 100),
    brake: index.map(() => 0),
    gear: index.map(() => 6),
  };
}

const LAP_LENGTH = monzaTrace.distance.at(-1) ?? 1;
const onOval = (distance: number) => ({
  x: Math.cos((distance / LAP_LENGTH) * 2 * Math.PI) * 1000,
  y: Math.sin((distance / LAP_LENGTH) * 2 * Math.PI) * 600,
});
/** Corners on the lap after each Monza straight, so the straights read "into T1" and so on. */
const CORNER_AT = [800, 2000, 2800, 3800, 5000];

/** A head-to-head over the real Monza 2026 laps (Antonelli L53, Verstappen L37) standing in for the first two drivers. */
function comparisonFor(): Record<string, unknown> {
  const [first, second] = qualifyingLaps.drivers;
  const side = (driver: (typeof qualifyingLaps.drivers)[number], number: number, time: number) => ({
    driver: { number: driver.number, code: driver.code, name: driver.name, team: driver.team, colour: driver.colour },
    lap: {
      number,
      time,
      sectors: [null, null, null],
      speed_traps: { i1: null, i2: null, speed_trap: null },
      deleted: false,
      pit_out: false,
      is_fastest: true,
    },
  });
  return {
    available: true,
    pending: false,
    modeled: ["distance", "delta"],
    a: side(first, 53, 83.504),
    b: side(second, 37, 84.242),
    gap: 0.738,
    trace: monzaTrace,
    mini_sectors: [],
    sectors: [],
    map: {
      distance: monzaTrace.distance,
      x: monzaTrace.distance.map((distance) => onOval(distance).x),
      y: monzaTrace.distance.map((distance) => onOval(distance).y),
    },
    corner_markers: CORNER_AT.map((distance, index) => ({
      number: index + 1,
      label: String(index + 1),
      ...onOval(distance),
      angle: 0,
    })),
  };
}

/** The Telemetry Lab's qualifying answers: Mexico City 2026's real lap list, and the segment's fastest valid lap as the map. */
export async function mockTelemetry(page: Page): Promise<void> {
  const base = `${E2E_API_ORIGIN}/api/analysis/2026/19`;
  await page.route(`${base}/sessions`, (route) => fulfillJson(route, SESSIONS));
  await page.route(`${base}/laps?*`, (route) => fulfillJson(route, qualifyingLaps));
  await page.route(`${base}/compare?*`, (route) => fulfillJson(route, comparisonFor()));
  await page.route(`${base}/track-map?*`, (route) => {
    const query = new URL(route.request().url()).searchParams;
    const driver =
      qualifyingLaps.drivers.find((entry) => entry.code === query.get("driver")) ?? qualifyingLaps.drivers[0];
    const segment = Number(query.get("segment") ?? 3);
    const time = driver.segment_bests[segment - 1];
    const lap = driver.laps.find((entry) => entry.time === time);
    return fulfillJson(route, {
      available: true,
      pending: false,
      driver: { number: driver.number, code: driver.code, name: driver.name, team: driver.team, colour: driver.colour },
      lap: {
        number: lap?.number ?? 0,
        time,
        sectors: [null, null, null],
        speed_traps: { i1: null, i2: null, speed_trap: null },
        deleted: false,
        pit_out: false,
        is_fastest: true,
      },
      points: pointsFor(),
    });
  });
}
