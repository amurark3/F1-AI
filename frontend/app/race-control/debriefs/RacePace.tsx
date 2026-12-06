"use client";

import { useSeasonDirectory } from "@/app/race-control/profiles/EntityLinks";
import { DriverName } from "@/app/ui/names/DriverName";
import { PanelHeading } from "@/app/ui/PanelHeading";
import { RankBars, type RankBarItem } from "@/app/ui/RankBars";

import { finishText, paceRows, paceTitle, type PaceRow } from "./paceModel";

import type { DebriefSummary, RacePace as RacePaceData } from "./debriefTypes";

const CARD = "rounded-md border border-rc-line bg-(--surface) p-5 sm:p-6";

function toItem({ driver, car, color }: PaceRow): RankBarItem {
  const finish = finishText(driver.finish);
  return {
    id: driver.driver_code,
    label: <DriverName name={car?.driver_name ?? driver.driver_code} code={driver.driver_code} />,
    detail: driver.driver_code,
    value: driver.corrected_s,
    valueText: driver.corrected_s === 0 ? "fastest" : `+${driver.corrected_s.toFixed(3)} s`,
    marker: driver.raw_s,
    aside:
      finish === null ? undefined : (
        <span className={driver.finish?.position === 1 ? "text-rc-gold" : ""}>{finish}</span>
      ),
    color,
  };
}

function footnote(pace: RacePaceData): string {
  const fuel =
    pace.fuel_s_per_lap === null
      ? "No fuel correction for this race."
      : `Fuel effect: ${pace.fuel_s_per_lap.toFixed(3)} s per lap.`;
  const traffic = pace.traffic_filter
    ? ", and laps close behind the car ahead"
    : ". No interval data for this race, so laps in traffic are kept";
  const unranked =
    pace.too_few_laps.length > 0 ? ` Not ranked, too few clean laps: ${pace.too_few_laps.join(", ")}.` : "";
  return `Excluded: in- and out-laps, laps under safety car, VSC or red flag, restarts, rain and slow outliers${traffic}. ${fuel} Thin tick = uncorrected median.${unranked}`;
}

/** Each car's median green-flag lap with tyre age and fuel taken out, as a gap to the fastest. */
export function RacePace({ pace, summary }: { pace: RacePaceData; summary: DebriefSummary }) {
  const directory = useSeasonDirectory();
  const rows = paceRows(pace, summary);
  if (rows.length === 0) {
    return (
      <div className={CARD}>
        <PanelHeading eyebrow="Race pace · corrected" />
        <p className="text-sm text-rc-ink-3">There are not enough clean laps in this race to rank the cars.</p>
      </div>
    );
  }
  const scale = Math.max(...rows.flatMap(({ driver }) => [driver.corrected_s, driver.raw_s]));
  return (
    <figure className={CARD}>
      <PanelHeading
        eyebrow="Race pace · corrected"
        title={paceTitle(rows, directory)}
        sub="Median green-flag lap, corrected for tyre age and fuel, against the fastest car"
      />
      <RankBars label="Corrected race pace, gap to the fastest car" items={rows.map(toItem)} max={scale} />
      <figcaption className="mt-4 text-xs text-rc-ink-3">{footnote(pace)}</figcaption>
    </figure>
  );
}
