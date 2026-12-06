export const CALIBRATION_TARGETS = ["win", "podium", "points", "dnf"] as const;
export type CalibrationTarget = (typeof CALIBRATION_TARGETS)[number];

/** One probability band: the mean chance the model gave, how often it came true (both %), and the calls in it. */
export interface ReliabilityBin {
  pred: number;
  obs: number;
  n: number;
}

export interface TargetCalibration {
  brier: number;
  grid_baseline_brier: number;
  calls: number;
  reliability: ReliabilityBin[];
}

export interface CalibrationResponse {
  targets: Record<CalibrationTarget, TargetCalibration>;
  races: number;
  seasons: [number, number];
  generated_at: string;
}

export const TARGET_LABELS: Record<CalibrationTarget, string> = {
  win: "Win",
  podium: "Podium",
  points: "Points",
  dnf: "DNF",
};

/** Bands below this are the long tail of near-zero chances, which say little about a call worth making. */
const HEADLINE_MIN_PRED = 20;

/** The busiest band among those where the model gave a real chance (20% or more). */
export function headline(reliability: ReliabilityBin[]): { pred: number; obs: number } | null {
  const busiest = reliability
    .filter((bin) => bin.pred >= HEADLINE_MIN_PRED)
    .reduce<ReliabilityBin | null>((best, bin) => (best === null || bin.n > best.n ? bin : best), null);
  return busiest && { pred: busiest.pred, obs: busiest.obs };
}

/** The panel's finding, computed from the busiest band; null when no band reaches 20%. */
export function calibrationTitle(reliability: ReliabilityBin[]): string | null {
  const found = headline(reliability);
  return found && `When it says ${Math.round(found.pred)}%, it happens ${Math.round(found.obs)}% of the time`;
}
