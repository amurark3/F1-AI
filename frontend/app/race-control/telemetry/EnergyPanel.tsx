import { energyTitle, fades, type Run, type Straight } from "./energyModel";
import { DriverLegend, HeadToHeadCard } from "./HeadToHeadCard";

import type { Codes } from "./headToHeadInsights";
import type { PairColours } from "./headToHeadModel";

const HEAD = "px-2 py-1.5 text-left font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-rc-ink-3";
const TOP = "hidden sm:table-cell";
const CELL = "px-2 py-2 font-mono text-xs tabular-nums text-rc-ink-2";

function Top({ run }: { run: Run | null }) {
  return <td className={`${CELL} ${TOP}`}>{run ? `${run.top} km/h` : "—"}</td>;
}

function Loss({ run }: { run: Run | null }) {
  return (
    <td className={CELL}>
      {fades(run) ? (
        <>
          <b className="font-semibold text-rc-ink">−{run.loss} km/h</b> over {run.fadeM} m
        </>
      ) : (
        "—"
      )}
    </td>
  );
}

/** The straights where a car slowed with the throttle flat, one row per straight; an estimate from the speed trace. */
export function EnergyPanel({ found, codes, colours }: { found: Straight[]; codes: Codes; colours: PairColours }) {
  return (
    <HeadToHeadCard
      eyebrow="Energy"
      title={energyTitle(found, codes)}
      sub="Where a car slowed with the throttle flat and no brake, from its top speed to the end of the straight. Estimated from the speed trace."
      wide
    >
      {found.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full sm:min-w-[34rem] border-collapse">
            <thead>
              <tr className="border-b border-rc-line">
                <th className={HEAD}>Straight</th>
                <th className={`${HEAD} ${TOP}`}>{codes.a} top</th>
                <th className={HEAD}>{codes.a} loss</th>
                <th className={`${HEAD} ${TOP}`}>{codes.b} top</th>
                <th className={HEAD}>{codes.b} loss</th>
              </tr>
            </thead>
            <tbody>
              {found.map((straight) => (
                <tr key={straight.start} className="border-b border-rc-line-soft">
                  <th scope="row" className={`${CELL} text-left font-medium text-rc-ink`}>
                    {straight.name}
                  </th>
                  <Top run={straight.a} />
                  <Loss run={straight.a} />
                  <Top run={straight.b} />
                  <Loss run={straight.b} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <DriverLegend colours={colours} codes={codes} />
      <p className="mt-3 text-xs leading-relaxed text-rc-ink-3">
        A run counts from 150 m of flat throttle with no brake; a loss counts from 5 km/h. F1 publishes no energy data,
        so a car slowing at full throttle may be the battery running dry, drag from active aero, or a tow: read it as an
        estimate.
      </p>
    </HeadToHeadCard>
  );
}
