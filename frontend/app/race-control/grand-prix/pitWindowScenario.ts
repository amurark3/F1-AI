import { PIT_LOSS_KEY, RACE_LAPS_KEY, rateKey, type PitData, type PitInput } from "./pitWindowModel";

/** The compounds a car can run, hardest first. */
export const COMPOUNDS = ["HARD", "MEDIUM", "SOFT"] as const;

/** What the reader has typed: every number as text, so a field can be cleared and retyped. */
export interface Scenario {
  car: string;
  rival: string;
  lapNow: string;
  gapToRival: string;
  carAge: string;
  rivalAge: string;
  rivalStopLap: string;
  carCompound: string;
  rivalCompound: string;
  newCompound: string;
  mode: "undercut" | "overcut";
  /** Typed values for the inputs the data could not give, by `MissingInput.key`. */
  manual: Record<string, string>;
}

export function initialScenario(): Scenario {
  return {
    car: "",
    rival: "",
    lapNow: "20",
    gapToRival: "1.0",
    carAge: "10",
    rivalAge: "10",
    rivalStopLap: "25",
    carCompound: "MEDIUM",
    rivalCompound: "MEDIUM",
    newCompound: "HARD",
    mode: "undercut",
    manual: {},
  };
}

function typed(text: string | undefined): number | null {
  if (text === undefined || text.trim() === "") return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/** The model's input, or null while something it needs is unread and not yet typed in. */
export function toPitInput(scenario: Scenario, data: PitData): PitInput | null {
  const raceLaps = data.race_laps ?? typed(scenario.manual[RACE_LAPS_KEY]);
  const pitLoss = data.pit_loss?.seconds ?? typed(scenario.manual[PIT_LOSS_KEY]);
  const rates: PitInput["rates"] = {};
  for (const compound of COMPOUNDS) {
    const read = data.compounds.find((entry) => entry.compound === compound);
    const manual = typed(scenario.manual[rateKey(compound)]);
    if (read) rates[compound] = { rate: read.rate, spread: read.spread };
    else if (manual !== null) rates[compound] = { rate: manual, spread: 0 };
  }
  const numbers = [scenario.lapNow, scenario.gapToRival, scenario.carAge, scenario.rivalAge, scenario.rivalStopLap].map(
    typed,
  );
  const used = [scenario.carCompound, scenario.rivalCompound, scenario.newCompound];
  if (raceLaps === null || pitLoss === null || numbers.includes(null) || !used.every((c) => c in rates)) return null;
  const [lapNow, gapToRival, carAge, rivalAge, rivalStopLap] = numbers as number[];
  if (rivalStopLap <= lapNow) return null;
  return {
    lapNow,
    raceLaps,
    gapToRival,
    carAge,
    carCompound: scenario.carCompound,
    rivalAge,
    rivalCompound: scenario.rivalCompound,
    newCompound: scenario.newCompound,
    rivalStopLap,
    pitLoss,
    rates,
    mode: scenario.mode,
  };
}
