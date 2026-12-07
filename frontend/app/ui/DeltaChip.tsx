export interface DeltaChipProps {
  /** Places gained: positive moved up the order, negative dropped back, zero held station. */
  delta: number;
  /** `neutral` reads a change that is neither good nor bad (a shift in odds): the sign, no gain or loss colour. */
  tone?: "trend" | "neutral";
  /** What the change counts, for a screen reader: "places" (default) or "points". Singular is the plural without its "s". */
  unit?: string;
  className?: string;
}

type Trend = "gain" | "loss" | "even";

/**
 * Gained places read in `--rc-gain`, lost places in red text, no change in a
 * neutral tone. Never the DRS or sector colours: those keep their F1 meaning.
 */
const TREND: Record<Trend, { sign: string; tone: string }> = {
  gain: { sign: "+", tone: "bg-rc-gain/14 text-rc-gain" },
  loss: { sign: "−", tone: "bg-rc-red-text/14 text-rc-red-text" },
  even: { sign: "", tone: "bg-rc-ink/8 text-rc-ink-2" },
};

function trendOf(delta: number): Trend {
  if (delta > 0) return "gain";
  if (delta < 0) return "loss";
  return "even";
}

const VERBS = {
  trend: { gain: "gained", loss: "lost", even: "" },
  neutral: { gain: "up", loss: "down", even: "" },
} satisfies Record<string, Record<Trend, string>>;

/** The change in words, for a screen reader: the sign and colour alone carry no meaning there. */
function spoken(trend: Trend, amount: number, unit: string, neutral: boolean): string {
  if (trend === "even") return "no change";
  const noun = amount === 1 ? unit.replace(/s$/, "") : unit;
  return `${VERBS[neutral ? "neutral" : "trend"][trend]} ${amount} ${noun}`;
}

/**
 * Places gained or lost, as a small signed chip: "+3", "−2", "0".
 *
 * Renders nothing for a value that is not a number, since a made-up zero
 * would read as "held position". A retirement or a pit-lane start is the
 * caller's to label.
 */
export function DeltaChip({ delta, tone = "trend", unit = "places", className = "" }: DeltaChipProps) {
  if (!Number.isFinite(delta)) return null;
  const trend = trendOf(delta);
  const places = Math.abs(delta);
  const neutral = tone === "neutral";
  return (
    <span
      data-trend={trend}
      className={`inline-flex items-center rounded-sm px-[5px] py-[3px] font-mono text-[11px] font-semibold leading-none tabular-nums ${TREND[neutral ? "even" : trend].tone} ${className}`}
    >
      <span aria-hidden="true">
        {TREND[trend].sign}
        {places}
      </span>
      <span className="sr-only">{spoken(trend, places, unit, neutral)}</span>
    </span>
  );
}
