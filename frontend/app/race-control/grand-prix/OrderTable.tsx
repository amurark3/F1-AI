"use client";

import { getTeamColor } from "@/app/lib/teamColors";
import { DriverName } from "@/app/ui/names/DriverName";
import { driverLabel } from "@/app/ui/names/names";
import { PanelHeading } from "@/app/ui/PanelHeading";

import { Panel } from "../components/RaceControlPrimitives";
import { DriverLink } from "../profiles/EntityLinks";

import { FinishStrip } from "./FinishStrip";
import { gridColumnNote, gridDelta, gridDeltaCell } from "./gridDelta";
import { chanceState, driverDisplayName, favourite, formatChance, type ChanceState } from "./predictionHelpers";
import { StateTag } from "./StateTag";

import type { StartingGridResponse } from "./gridModel";
import type { DriverLookup, DriverPrediction, PredictionPhase, PredictionsResponse } from "./predictionModel";

const HEAD = "pr-2.5 pb-2.5 font-mono text-[10px] font-semibold uppercase leading-none tracking-[0.16em] text-rc-ink-3";
const NUM = "text-right font-mono text-[12px] font-semibold";
const CELL = "border-b border-rc-line-soft py-2.5 pr-2.5 align-middle";

function OrderRow({
  prediction,
  lookup,
  grid,
  showGrid,
  cars,
  isFavourite,
}: {
  prediction: DriverPrediction;
  lookup: DriverLookup;
  grid?: StartingGridResponse;
  showGrid: boolean;
  cars: number;
  isFavourite: boolean;
}) {
  const color = getTeamColor(prediction.team);
  const name = driverDisplayName(prediction, lookup);
  const vsGrid = gridDeltaCell(gridDelta(prediction, grid));
  return (
    <tr>
      <td className={`${CELL} w-12 font-mono text-[13px] font-semibold text-rc-ink-3`}>P{prediction.position}</td>
      <td className={CELL}>
        <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 font-semibold text-rc-ink">
          <span className="h-4 w-[3px] shrink-0 rounded-full" style={{ background: color }} />
          <DriverLink code={prediction.driver_code} name={name}>
            <DriverName code={prediction.driver_code} name={name} />
          </DriverLink>
          <span className="font-mono text-[11px] font-medium text-rc-ink-3">{prediction.driver_code}</span>
          {prediction.seat_tbc && (
            <span title={prediction.seat_tbc_reason ?? undefined}>
              <StateTag>Seat TBC</StateTag>
            </span>
          )}
        </span>
      </td>
      <td className={`${CELL} max-sm:hidden`}>
        <FinishStrip p10={prediction.finish_p10} p50={prediction.finish_p50} p90={prediction.finish_p90} cars={cars} />
      </td>
      <td className={`${CELL} ${NUM} ${isFavourite ? "text-rc-gold" : "text-rc-ink-2"}`}>
        {formatChance(prediction.win_pct)}
      </td>
      <td className={`${CELL} ${NUM} text-rc-ink-2 max-sm:hidden`}>{formatChance(prediction.podium_pct)}</td>
      <td className={`${CELL} ${NUM} text-rc-ink-2`}>{formatChance(prediction.points_pct)}</td>
      <td className={`${CELL} ${NUM} text-rc-ink-3 max-sm:hidden`}>{formatChance(prediction.dnf_pct)}</td>
      {showGrid && (
        <td
          className={`${CELL} pr-0 text-right font-mono text-[12px] font-semibold ${vsGrid.className}`}
          title={vsGrid.note}
        >
          {vsGrid.text}
          <span className="sr-only"> ({vsGrid.note})</span>
        </td>
      )}
    </tr>
  );
}

/** The finding, from the rows: the favourite and their win chance, or the order's first two when there are no chances. */
export function orderTitle(predictions: DriverPrediction[], lookup: DriverLookup): string {
  const surname = (prediction: DriverPrediction) =>
    driverLabel({ name: driverDisplayName(prediction, lookup), code: prediction.driver_code }, "last");
  const top = favourite(predictions);
  if (top) {
    const win = formatChance(top.win_pct);
    return Number(top.win_pct) >= 50
      ? `${surname(top)} wins ${win} of simulations`
      : `${surname(top)} the favourite, but wins only ${win} of simulations`;
  }
  const [first, second] = predictions;
  if (!second) return `${surname(first)} is called to win`;
  return `${surname(first)} is called to win, ${surname(second)} to follow`;
}

const STATE_NOTE: Record<ChanceState, string> = {
  ready: "",
  legacy: "Computed before probabilities existed.",
  unavailable: "Probabilities unavailable: the model has no calibration yet.",
};

/**
 * The called finishing order: position, driver, the likely finish range and
 * the calibrated win, podium, points and DNF chances, and after qualifying the
 * places against the starting grid.
 */
export function OrderTable({
  predictions,
  driverLookup,
  phase,
  grid,
  gridLoading,
  data,
}: {
  predictions: DriverPrediction[];
  driverLookup: DriverLookup;
  phase: PredictionPhase;
  grid?: StartingGridResponse;
  gridLoading: boolean;
  data?: PredictionsResponse;
}) {
  const showGrid = phase === "post_qualifying";
  const sources = data?.data_sources?.join(", ");
  const state = chanceState(predictions, data);
  const probabilities = state === "ready" ? data?.probabilities : null;
  const top = favourite(predictions);
  return (
    <Panel as="section" className="p-5">
      <PanelHeading
        eyebrow={`Predicted order · ${predictions.length} cars`}
        title={orderTitle(predictions, driverLookup)}
        sub={`${probabilities ? `Chance of each result across ${probabilities.simulations.toLocaleString("en-US")} simulated races` : "The called order"}${showGrid ? "" : " · vs grid joins after qualifying"}`}
        aside={probabilities ? <StateTag>Calibrated</StateTag> : undefined}
      />
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-rc-line">
            <th className={HEAD}>P</th>
            <th className={HEAD}>Driver</th>
            <th className={`${HEAD} max-sm:hidden`}>Likely finish</th>
            <th className={`${HEAD} text-right`}>Win</th>
            <th className={`${HEAD} text-right max-sm:hidden`}>Podium</th>
            <th className={`${HEAD} text-right`}>Points</th>
            <th className={`${HEAD} text-right max-sm:hidden`}>DNF</th>
            {showGrid && <th className={`${HEAD} pr-0 text-right`}>vs grid</th>}
          </tr>
        </thead>
        <tbody>
          {predictions.map((prediction) => (
            <OrderRow
              key={prediction.driver_code}
              prediction={prediction}
              lookup={driverLookup}
              grid={grid}
              showGrid={showGrid}
              cars={predictions.length}
              isFavourite={prediction === top}
            />
          ))}
        </tbody>
      </table>
      <p className="mt-4 font-mono text-[10px] leading-relaxed tracking-[0.04em] text-rc-ink-3">
        {phase === "post_qualifying" ? "Post-qualifying" : "Pre-qualifying"} projection
        {sources ? ` · sources: ${sources}` : ""}
        {probabilities
          ? ` · ${probabilities.simulations.toLocaleString("en-US")} simulations, calibrated against ${probabilities.calibrated_on_races} past races · bar = middle 80% of simulated finishes, dot = most likely`
          : ` · ${STATE_NOTE[state]}`}
        {showGrid ? ` · ${gridColumnNote(grid, gridLoading)}` : ""}
      </p>
    </Panel>
  );
}
