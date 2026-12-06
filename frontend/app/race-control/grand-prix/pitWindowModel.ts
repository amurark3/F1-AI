/** How many laps after the rival's stop an overcut is tried for. */
export const OVERCUT_LAPS = 12;

export interface TyreRate {
  /** Seconds lost per lap of tyre age. */
  rate: number;
  /** Interquartile width of the wear rate, in the same unit. */
  spread: number;
}

export interface PitInput {
  lapNow: number;
  raceLaps: number;
  /** Seconds the car is behind the rival now. */
  gapToRival: number;
  carAge: number;
  carCompound: string;
  rivalAge: number;
  rivalCompound: string;
  /** The set both cars fit at their stop. */
  newCompound: string;
  rivalStopLap: number;
  pitLoss: number;
  rates: Record<string, TyreRate>;
  mode: "undercut" | "overcut";
}

export interface PitPoint {
  lap: number;
  /** Seconds the car is ahead of the rival once both have stopped; negative when behind. */
  gap: number;
  low: number;
  high: number;
}

export interface PitVerdict {
  bestLap: number;
  bestGap: number;
  worksFrom: number | null;
  worksTo: number | null;
  /** Half the band's width at the best lap. */
  spread: number;
}

interface Run {
  time: number;
  /** Sum of spread x tyre age over the laps run. */
  uncertainty: number;
}

/** Laps `lapNow + 1 .. evalLap` for one car that stops at the end of lap `stopLap` onto `newCompound`. */
function run(input: PitInput, car: { age: number; compound: string; stopLap: number }, evalLap: number): Run {
  let time = 0;
  let uncertainty = 0;
  for (let lap = input.lapNow + 1; lap <= evalLap; lap += 1) {
    const stopped = lap > car.stopLap;
    const { rate, spread } = input.rates[stopped ? input.newCompound : car.compound];
    const age = stopped ? lap - car.stopLap : car.age + lap - input.lapNow;
    time += rate * age + (lap === car.stopLap ? input.pitLoss : 0);
    uncertainty += spread * age;
  }
  return { time, uncertainty };
}

function point(input: PitInput, stopLap: number): PitPoint {
  const evalLap = Math.max(stopLap, input.rivalStopLap) + 1;
  const car = run(input, { age: input.carAge, compound: input.carCompound, stopLap }, evalLap);
  const rival = run(
    input,
    { age: input.rivalAge, compound: input.rivalCompound, stopLap: input.rivalStopLap },
    evalLap,
  );
  const gap = rival.time - car.time - input.gapToRival;
  const band = Math.hypot(car.uncertainty, rival.uncertainty);
  return { lap: stopLap, gap, low: gap - band, high: gap + band };
}

/** The laps a stop is tried on: up to the rival's stop for an undercut, the twelve after it for an overcut. */
function candidates(input: PitInput): number[] {
  const first = input.mode === "undercut" ? input.lapNow + 1 : input.rivalStopLap + 1;
  const last = Math.min(
    input.mode === "undercut" ? input.rivalStopLap : input.rivalStopLap + OVERCUT_LAPS,
    input.raceLaps - 1,
  );
  return Array.from({ length: Math.max(last - first + 1, 0) }, (_, index) => first + index);
}

/** The gap to the rival for each lap the car could stop on. */
export function pitCurve(input: PitInput): PitPoint[] {
  return candidates(input).map((lap) => point(input, lap));
}

/** The best stop lap and the laps on which a stop leaves the car ahead; null with no laps to try. */
export function verdict(points: PitPoint[]): PitVerdict | null {
  if (points.length === 0) return null;
  const best = points.reduce((top, next) => (next.gap > top.gap ? next : top));
  const ahead = points.filter((p) => p.gap > 0).map((p) => p.lap);
  return {
    bestLap: best.lap,
    bestGap: best.gap,
    worksFrom: ahead.length > 0 ? Math.min(...ahead) : null,
    worksTo: ahead.length > 0 ? Math.max(...ahead) : null,
    spread: (best.high - best.low) / 2,
  };
}

/** The finding as a sentence, computed from the verdict; "ahead of" only when a stop gets the car there. */
export function pitTitle(found: PitVerdict | null, car: string, rival: string): string | null {
  if (found === null) return null;
  if (found.bestGap <= 0) return `No stop lap gets ${car} ahead of ${rival}`;
  return `Stopping on lap ${found.bestLap} puts ${car} ${found.bestGap.toFixed(1)} s ahead of ${rival}`;
}

/** What the backend read for the round (`/api/race-control/pit-window`). */
export interface PitData {
  race_laps: number | null;
  pit_loss: { seconds: number; spread: number; stops: number; source: { year: number; round: number } } | null;
  compounds: Array<{ compound: string; rate: number; spread: number; laps: number; source: "practice" | "last_year" }>;
  unread: string | null;
}

/** An input the data could not give, which the page asks to have typed in. */
export interface MissingInput {
  key: string;
  label: string;
}

export const RACE_LAPS_KEY = "raceLaps";
export const PIT_LOSS_KEY = "pitLoss";
export const rateKey = (compound: string) => `rate:${compound}`;

export function missingInputs(data: PitData, compounds: readonly string[]): MissingInput[] {
  const have = new Set(data.compounds.map((entry) => entry.compound));
  return [
    ...(data.race_laps === null ? [{ key: RACE_LAPS_KEY, label: "Race laps" }] : []),
    ...(data.pit_loss === null ? [{ key: PIT_LOSS_KEY, label: "Pit lane loss (s)" }] : []),
    ...[...new Set(compounds)]
      .filter((compound) => !have.has(compound))
      .map((compound) => ({ key: rateKey(compound), label: `${compound} wear rate (s/lap)` })),
  ];
}
