const WIDTH = 150;
const PAD = 4;

/**
 * Where a car is likely to finish across the simulations: a bar from the 10th to
 * the 90th percentile, a dot at the median, on a P1 to last-place line.
 * A car that never finishes in the simulation has no range, and reads "—".
 */
export function FinishStrip({
  p10,
  p50,
  p90,
  cars,
}: {
  p10: number | null | undefined;
  p50: number | null | undefined;
  p90: number | null | undefined;
  cars: number;
}) {
  if (p10 == null || p50 == null || p90 == null) return <span className="font-mono text-[11px] text-rc-ink-3">—</span>;
  const x = (place: number) => PAD + ((place - 1) / Math.max(1, cars - 1)) * (WIDTH - 2 * PAD);
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <svg
        viewBox={`0 0 ${WIDTH} 14`}
        width={WIDTH}
        height="14"
        role="img"
        aria-label={`likely P${p10} to P${p90}, most likely P${p50}`}
      >
        <rect x={PAD} y="6" width={WIDTH - 2 * PAD} height="2" rx="1" className="fill-rc-line" />
        <rect x={x(p10)} y="3" width={x(p90) - x(p10)} height="8" rx="4" className="fill-rc-dim" />
        <circle cx={x(p50)} cy="7" r="4" className="fill-rc-ink" />
      </svg>
      <span className="font-mono text-[11px] font-medium text-rc-ink-3" aria-hidden="true">
        P{p10}–P{p90}
      </span>
    </span>
  );
}
