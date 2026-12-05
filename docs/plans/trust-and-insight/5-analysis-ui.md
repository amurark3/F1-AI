# Phase 5: Analysis views

Read `PLAN.md` first, and open `mockup.html` beside this file. The mockup is the reference for layout, copy and colour use; its numbers are sample data.

Each panel is its own `useSection` fetch with its own skeleton, keeps stale data on refresh failure, and computes its title from data. Reuse the UI kit before building anything: `PanelHeading`, `Segmented`, `StatTile`, `RankBars`, `SlopeChart`, `Legend`, `Tooltip`, `chartTheme`, `useChartAnimation`, `DriverName`.

---

### Task U1: Probabilities in the prediction table and podium cards

Depends on M3.

**Files:**
- Modify: `frontend/app/race-control/grand-prix/OrderTable.tsx`, `predictionModel.ts`, `predictionHelpers.ts`, `frontend/app/race-control/weekend/PodiumPanel.tsx`, `frontend/app/race-control/components/CommandCenterPanels.tsx`
- Modify: backend `app/data/predictions/scoring.py` (delete `_compute_confidence`), `driver_score.py`, `compute.py` (drop `confidence_low/high`)
- Create: `frontend/app/race-control/grand-prix/FinishStrip.tsx` (the P1→P22 range strip: an `rc-dim` bar from p10 to p90 and an `rc-ink` dot at p50, with an aria-label "likely P{p10} to P{p90}, most likely P{p50}")
- Test: matching `*.test.tsx` and backend tests

**Interfaces:**
- Consumes: M3 fields.
- Table columns: P, Driver, Likely finish (hidden below `sm`), Win, Podium (hidden below `sm`), Points, DNF (hidden below `sm`).
  - Values under 1% show "<1%".
  - The highest Win value is `text-rc-gold`, and nothing else is.
  - The title reads "{surname} the favourite, but wins only {win}% of simulations"; when the top win% is ≥ 50: "{surname} wins {win}% of simulations".
  - The footnote states simulations, races calibrated on and the range meaning.
- Snapshots from before M3: Win, Podium, Points and DNF render "—" and the footnote says "Computed before probabilities existed." (Review focus 2.)

- [ ] **Step 1: Write the failing tests:**
  - `"shows calibrated chances with the favourite in gold"`
  - `"hides podium, DNF and the strip on small screens"` (class assertions)
  - `"renders an old snapshot with dashes and the note, not 0%"`
  - `"FinishStrip names its range for screen readers"`
  - `"computes the title from the top win chance"`
  - backend: `test_predictions_no_longer_carry_confidence_fields`
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Delete every `confidence_low/high` reader (`grep -rn "confidence_low\|confidenceLow"`).
- [ ] **Step 4: Run all frontend and backend gates.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: prediction table shows calibrated chances and a likely-finish range`

---

### Task U2: "How often the model is right" panel

Depends on M2.

**Files:**
- Create: backend route `GET /api/predictions/calibration` in `backend/app/api/routers/predictions.py`; `frontend/app/race-control/grand-prix/ModelCalibration.tsx`, `calibrationModel.ts`
- Modify: the Prediction tab's Model review area (beside `PredictionResultsReview.tsx`)
- Test: `backend/tests/test_routers_predictions.py`, `calibrationModel.test.ts`, `ModelCalibration.test.tsx`

**Interfaces:**
- Endpoint: `{targets: {win|podium|points|dnf: {brier, grid_baseline_brier, calls, reliability: [{pred, obs, n}]}}, races, seasons: [first, last], generated_at}`, or `404 {"error": "No calibration yet"}`.
- `headline(reliability) -> {pred, obs} | null`: the bin with the most calls among bins whose `pred` ≥ 20. Title: "When it says {pred}%, it happens {obs}% of the time".
- Chart: Recharts scatter plus line over a dashed `rc-dim` diagonal, and a calls-per-band bar row under it. `Segmented` switches Win, Podium (default), Points and DNF. Two `StatTile`s: Brier with "grid order alone {x}", and Calls scored.

- [ ] **Step 1: Write the failing tests:**
  - `"headline picks the busiest bin at or above 20%"`
  - `"switching target redraws and retitles"`
  - `"no calibration shows the empty state, not a broken chart"`
  - backend: `test_calibration_route_serves_the_artifact_and_404s_without_one`
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the gates.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: model calibration panel`

---

### Task U3: Pit window, manual mode

**Files:**
- Create: `backend/app/services/pit_window.py`; route `GET /api/race-control/pit-window/{year}/{round_num}` in `race_control.py` (under `limit_heavy`)
- Create: `frontend/app/race-control/grand-prix/pitWindowModel.ts`, `PitWindow.tsx`, `PitInputs.tsx`
- Modify: the Weekend tab, beside the tyre allocation
- Test: `backend/tests/test_services_pit_window.py`, `pitWindowModel.test.ts`, `PitWindow.test.tsx`

**Interfaces:**
- Backend `build_pit_window(year, round_num) -> dict` returns:

  ```jsonc
  {
    "race_laps": 58,
    "pit_loss": {"seconds": 21.4, "spread": 0.8, "stops": 31, "source": {"year": 2025, "round": 24}} | null,
    "compounds": [{"compound": "HARD", "rate": 0.041, "spread": 0.012, "laps": 64, "source": "practice" | "last_year"}],
    "unread": "No race here last year" | null
  }
  ```

  Pit loss follows the PLAN decision (in-lap + out-lap − 2 × median green-flag lap, over last year's real stops via `pit_sheet.without_suspension`). Tyre rates follow the PLAN decision, using `compound_summary`.
- `pitWindowModel.ts`:
  ```ts
  type PitInput = { lapNow: number; gapToRival: number; carAge: number; carCompound: string;
    rivalAge: number; rivalCompound: string; newCompound: string; rivalStopLap: number;
    pitLoss: number; rates: Record<string, { rate: number; spread: number }>; mode: "undercut" | "overcut" };
  type PitPoint = { lap: number; gap: number; low: number; high: number };
  export function pitCurve(input: PitInput): PitPoint[];
  export function verdict(points: PitPoint[]): { bestLap: number; bestGap: number; worksFrom: number | null; worksTo: number | null; spread: number } | null;
  ```
  - The gap is positive when the car is ahead of the rival once both have stopped. Evaluate at lap `max(p, rivalStopLap) + 1`:
    `gap(p) = (rivalTime − carTime) − gapToRival`.
  - Each car's time is the sum over laps `lapNow+1 … evalLap` of `rate[compound] × tyreAge`, plus `pitLoss` on its stop lap. Tyre age resets to 1 on the new compound. Base lap time cancels out.
  - `low`/`high` = gap ∓ √(Σcar² + Σrival²), where each Σ sums `spread × tyreAge` over that car's laps.
  - Undercut candidates: `lapNow+1 … rivalStopLap`. Overcut candidates: `rivalStopLap+1 … rivalStopLap+12`. Both are clipped to `race_laps − 1`.
- UI follows mockup panel 3:
  - inputs: car and rival pickers from the roster, a gap stepper (0.1 s), tyre-age steppers, compound `Segmented`;
  - Recharts line with a band, the zero line labelled "ahead of {rival}" and "behind";
  - points above zero in `rc-gain` (positions gained), the others `rc-ink-3`;
  - a verdict row;
  - title "Stopping on lap {best} puts {car} {gap} s ahead of {rival}", or "No stop lap gets {car} ahead of {rival}" when every gap is ≤ 0.
- Review focus 3: when `pit_loss` is `null` or a compound has no rate, the panel names the missing input and shows a manual number field for it. It never draws from defaults.

- [ ] **Step 1: Write the failing tests:**
  - model: `"equal tyres and zero gap give zero"`; `"an older rival tyre favours the undercut"` (hand-computed 3-lap case); `"the band widens with laps on old tyres"`; `"verdict finds the best lap and the working range"`; `"overcut candidates start after the rival stops"`
  - backend: `test_pit_loss_uses_in_and_out_laps_of_real_stops`, `test_red_flag_tyre_changes_are_not_stops`, `test_thin_practice_falls_back_to_last_year`, `test_a_new_circuit_reports_unread`
  - UI: `"asks for pit loss when the backend has none"`, `"title says no stop works when every gap is negative"`
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the gates.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: pit window calculator`

---

### Task U4: removed 2026-12-05

Live mode needed paid OpenF1 access, which was declined. The pit window (U3) works from typed-in values.

---

### Task U5: Corrected race pace, and Saturday vs Sunday

**Files:**
- Create: `backend/app/services/race_pace.py`; route `GET /api/race-control/debrief/{year}/{round_num}/pace` in `race_control.py`
- Create: `frontend/app/race-control/debriefs/RacePace.tsx`, `SatVsSun.tsx`, `paceModel.ts`
- Modify: `frontend/app/ui/RankBars.tsx` (add an optional `marker?: number` per row, drawn as a thin `rc-ink-3` tick), `DebriefSections.tsx`, `useDebriefSections.ts`
- Test: `backend/tests/test_services_race_pace.py`, `paceModel.test.ts`, `RacePace.test.tsx`, `SatVsSun.test.tsx`, `RankBars.test.tsx`

**Interfaces:**
- `build_race_pace(year, round_num) -> dict` returns:

  ```jsonc
  {
    "drivers": [{"driver_code": "VER", "corrected_s": 0.0, "raw_s": 0.21, "laps_used": 41,
                 "finish": {"position": 2, "status": "finished" | "dnf" | "dsq" | "dns"},
                 "quali": {"gap_pct": 0.12, "rank": 3, "phase": "Q3"} | null}],
    "race_gap_pct": {"VER": 0.0},
    "fuel_s_per_lap": 0.031,
    "traffic_filter": true,
    "too_few_laps": ["STR"]
  }
  ```

  - Gaps are measured to the fastest corrected driver; the method follows the PLAN decision. A driver with fewer than 10 laps used goes into `too_few_laps`, never ranked.
  - Finish status comes from the FIA classification path the debrief already uses. Never infer it.
- `RacePace`: `RankBars` in team colours with the raw-median marker, values in a fixed column, and "finished P{n}" or "DNF" on the right (gold only for P1).
  - Title: "{surname} had the fastest race car, by {gap} s a lap — and finished P{n}". When the fastest car won: "{surname} won with the fastest race car, by {gap} s a lap".
- `SatVsSun`: `SlopeChart`, qualifying rank on the left and race-pace rank on the right. Drivers whose rank changed are drawn in team colour; the rest in `rc-dim`. Labels read "P{n} {code} +{gap}%".
  - Title: the biggest rank gain, "{surname}: P{q} on Saturday pace, P{r} on Sunday". With no change: "Saturday's order held on Sunday".

- [ ] **Step 1: Write the failing tests:**
  - backend: `test_neutralised_and_pit_laps_are_excluded`, `test_fuel_and_tyre_corrections_apply`, `test_a_retirement_reads_dnf_not_a_position`, `test_quali_falls_back_to_openf1_when_f1db_lacks_the_round`, `test_too_few_clean_laps_is_listed_not_ranked`, `test_traffic_filter_off_when_no_interval_data`
  - frontend: `"title names the fastest car and its finish"`, `"won with the fastest car reads differently"`, `"slope title picks the biggest gain"`, `"no change reads as held"`, `"RankBars draws the marker tick"`
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the gates.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: corrected race pace and Saturday-vs-Sunday pace in debriefs`

---

### Task U6: Command Center cards

Depends on U1 and U5.

**Files:**
- Modify: `frontend/app/race-control/CommandCenterView.tsx` and `components/CommandCenterPanels.tsx` ("01 This round" card, "02 Last race" card)
- Create: `frontend/app/race-control/components/PaceGlance.tsx`
- Modify: `frontend/app/lib/entityLinks.ts` (`racePaceHref`)
- Test: matching tests, plus `frontend/e2e/command-center.spec.ts`

**Interfaces** (mockup panel 6):
- **01 This round:** top 3 by win %, with the title "{surname} {win}% to win", linking to the prediction.
- **02 Last race:** "Fastest race car: {surname}" with the pace gap, the Saturday→Sunday rank and the finish, linking to the debrief pace section.
- Each card is its own `useSection` with a skeleton. When its data is missing, it hides; it never shows zeros.

- [ ] **Step 1: Write the failing tests:**
  - `"pace glance links to the debrief pace section"`
  - `"a missing section hides its card"`
  - e2e: Command Center loads with both cards present against mocked data
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run every frontend gate**, including `npx playwright test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: Command Center cards for chances and race pace`
