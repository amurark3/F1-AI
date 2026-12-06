/**
 * The 2026 Mexico City Grand Prix (round 19) debrief, as the four endpoints serve it.
 *
 * Captured on 2026-11-18 by calling the backend's own builders (`build_race_debrief`,
 * `build_debrief_laps`, `build_debrief_penalties`, `build_debrief_overtakes`) for
 * (2026, 19) in one script, on f1db v2026.20.0. The FIA store was seeded with every
 * R19 document (`backend/tests/fixtures/fia_documents`, so the final classification is
 * document 86 and the penalties and grid come from the FIA's own text). OpenF1 was read
 * live. `summary` and `penalties` are therefore the real payloads; `laps` and `overtakes`
 * are OpenF1's rows as of the capture.
 *
 * `DEBRIEF_RADIO_R19` is `radio_payload(radio_inputs())` (`backend/app/services/debrief_radio.py`) over the
 * R19 fixtures in `backend/tests/fixtures/mexico_2026_r19` (OpenF1 team radio, pit, laps, race control),
 * captured 2026-11-23 on the local f1db.
 */

import type {
  DebriefLaps,
  DebriefOvertakes,
  DebriefPenalties,
  DebriefRadio,
  DebriefSummary,
  RacePace,
} from "@/app/race-control/debriefs/debriefTypes";

import raw from "./debrief-2026-r19.json";
import radioRaw from "./debrief-radio-2026-r19.json";

export const DEBRIEF_R19 = raw as unknown as {
  summary: DebriefSummary;
  laps: DebriefLaps;
  penalties: DebriefPenalties;
  overtakes: DebriefOvertakes;
};

export const DEBRIEF_RADIO_R19 = radioRaw as DebriefRadio;

/**
 * The shape of `/debrief/2026/19/pace` over the R19 classification above. The numbers are made up for the
 * tests (nothing was captured), so no page may show them as data.
 */
export const DEBRIEF_PACE_R19: RacePace = {
  drivers: [
    {
      driver_code: "HAM",
      corrected_s: 0,
      raw_s: 0.15,
      laps_used: 41,
      finish: { position: 2, status: "finished" },
      quali: { gap_pct: 0.12, rank: 3, phase: "Q3" },
    },
    {
      driver_code: "VER",
      corrected_s: 0.09,
      raw_s: 0,
      laps_used: 40,
      finish: { position: 1, status: "finished" },
      quali: { gap_pct: 0, rank: 1, phase: "Q3" },
    },
    {
      driver_code: "ANT",
      corrected_s: 0.2,
      raw_s: 0.3,
      laps_used: 39,
      finish: { position: 3, status: "finished" },
      quali: { gap_pct: 0.05, rank: 2, phase: "Q3" },
    },
    {
      driver_code: "ALO",
      corrected_s: 0.8,
      raw_s: 0.9,
      laps_used: 12,
      finish: { position: null, status: "dnf" },
      quali: null,
    },
  ],
  race_gap_pct: { HAM: 0, VER: 0.1, ANT: 0.22, ALO: 0.88 },
  fuel_s_per_lap: 0.031,
  traffic_filter: true,
  too_few_laps: ["STR"],
};
