import { f1 } from "@/app/ui/tokens";

import type { Anchor, CircuitLayout } from "./circuitNotes";

const HEAD = "pb-2.5 pr-3 text-left font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-rc-ink-3";
const CELL = "border-b border-rc-line-soft py-2.5 pr-3 align-top text-rc-ink-2";

const text = (anchor: Anchor | null): string => anchor?.text ?? "Not given";

/**
 * What the FIA note says about overtaking, under the hero: where each
 * straight-mode zone opens in normal and low grip (quoted, not recomputed),
 * the overtake detection and activation points, and how zone ends are drawn.
 */
export function CircuitZones({ layout }: { layout: CircuitLayout }) {
  return (
    <section aria-label="Straight-mode zones" className="grid gap-8 lg:grid-cols-[5fr_6fr]">
      <p className="max-w-[60ch] text-[13px] leading-relaxed text-rc-ink-2">
        <strong className="font-semibold text-rc-ink">Where overtakes happen.</strong> Straight mode opens at the point
        the FIA sets and closes when the driver brakes, so each zone is drawn to the next corner. A car within one
        second at the detection point gets overtake mode. In low grip, race control can move the zones later or shut
        them.
      </p>
      <div className="min-w-0 overflow-x-auto">
        <table className="w-full border-collapse text-[13px] tabular-nums">
          <thead>
            <tr>
              <th className={HEAD}>Zone</th>
              <th className={HEAD}>Opens · normal grip</th>
              <th className={HEAD}>Opens · low grip</th>
            </tr>
          </thead>
          <tbody>
            {layout.straight_mode.map((zone) => (
              <tr key={zone.zone}>
                <th scope="row" className={`${CELL} whitespace-nowrap text-left font-mono font-semibold text-rc-ink`}>
                  <span
                    aria-hidden="true"
                    className="mr-2 inline-block size-2.5 rounded-[2px]"
                    style={{ backgroundColor: f1.straightMode }}
                  />
                  {zone.zone}
                </th>
                <td className={CELL}>{zone.normal_grip.text}</td>
                <td className={`${CELL} ${zone.low_grip ? "" : "text-rc-ink-3"}`}>
                  {zone.low_grip ? zone.low_grip.text : "Closed"}
                </td>
              </tr>
            ))}
            <tr>
              <th scope="row" className={`${CELL} whitespace-nowrap text-left font-mono font-semibold text-rc-ink`}>
                Overtake
              </th>
              <td className={CELL}>Detection · {text(layout.overtake.detection)}</td>
              <td className={CELL}>Activation · {text(layout.overtake.activation)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
