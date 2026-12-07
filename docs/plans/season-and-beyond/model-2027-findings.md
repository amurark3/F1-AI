# 2027 model readiness: phase 1 findings (measurement only)

Date 2026-12-06, branch `feat/model-2027`. No model code, features, weights or artifacts were changed. The measuring scripts were throwaway (not committed); the method is described per section so the numbers can be rebuilt.

## Method

- Data: `app.ml.train.collect_data()` against the local f1db (read-only). Two windows:
  - **Project window**: 2018+ rows, held-out 2021-2026 (137 races). Reproduces `evaluate.backtest` exactly: ensemble Spearman 0.6835, model 0.6822, grid baseline 0.659, 137 races.
  - **Extended window**: 2010+ rows, held-out 2014-2026 (275 races). Needed because the project's data starts in 2018 and so cannot test the 2014 and 2017 rule changes.
- Per race: `evaluate._ranking_metrics` (Spearman, podium hit, winner, points, MAE) for the model, the production ensemble (0.80 model + 0.20 heuristic) and the grid baseline. A season is scored with a model trained on earlier seasons only (same as `evaluate.backtest`).
- Differences are paired per race: ensemble minus grid. Quoted as mean ± standard error. Most buckets are small (3 to 40 races), so a difference under about 2 SE is not distinguishable from noise.
- Serving-style transforms (what the live path feeds the model, see Q2 and Q3): R1 standings from the previous season's final table, recent form padded with the last season's tail when fewer than 2 races, circuit history limited to the previous 3 calendar years.
- Heavy runs went through the shared lock, `nice -n 10`.

## 1. Pipeline at 2027 round 1

**Answer: no. `compute_race_predictions(2027, 1)` returns 0 predictions today, and would still return 0 once f1db has the calendar, until FP1 has run.** The model, features and standings carry-over are fine; the roster and the calendar are the blockers.

Dry run (`compute_race_predictions(2027, 1)`, OpenF1/FastF1 loaders and risk/history stubbed, local f1db only, no write endpoint called): result `"No driver data available for predictions"`, `predictions: []`, data sources only `constructor_standings` and `driver_standings`. Warnings:
`Could not load event schedule: f1db has no calendar for 2027 yet`, `No qualifying or practice data available`, `Circuit history missing for 2024/2025/2026`, `No entry list or championship roster available for this round`.

Trace and every place that assumes the current season exists:

| # | Where | Behaviour at 2027 R1 |
|---|---|---|
| 1 | `f1db_calendar.py:94-103` `season_schedule(2027)` raises `CalendarUnavailableError` | Caught in `compute.py:123-149` `_load_event_context`: `circuit_key` becomes `"round_1"`, `event_row` and `schedule` are `None` |
| 2 | `compute.py:204-247` `circuit_editions(year, "round_1")` | Circuit history is empty for every round while the calendar is missing (not only returning circuits) |
| 3 | `sessions.py:211-230` `_weekend_has_started(None)` is True, `should_use_qualifying(None, …)` is True | With no schedule the code tries the qualifying/practice/entry-list loads for a weekend that is months away (stubbed in my dry run; unstubbed they are network calls) |
| 4 | `openf1/sessions.py:126-130` `find_meeting` -> `event_date(year, round)` reads f1db | OpenF1 has the 2027 calendar but is keyed through f1db's date, so `load_weekend_entry_list` returns UNAVAILABLE even during FP1 until f1db carries the calendar |
| 5 | `compute.py:270-275` `_season_history`: `driver_standings_detailed(2027)` and `season_seats(2027, 1)` | Both read the 2027 season only; empty at R1 |
| 6 | `compute.py:255-267` `_previous_weekend_entry_list` -> `_previous_started_round` (`sessions.py:233`) | Looks only at earlier rounds of the same season; R1 has none, and there is no fallback to the previous season's last weekend |
| 7 | `weekend_grid.py:292-312` `resolve_grid` | With no entry list and no championship roster it returns no drivers; this is the 0-prediction cause |
| 8 | `train.py:64` `TRAIN_YEARS = range(2018, 2027)` | Fixed list; 2027 results only enter a retrain after editing it |

What already works at R1 (checked):
- Standings: `f1db_standings.py:331-346` uses the previous season's final table for round 1.
- Recent form: `form.py:62-90` pads with the last 5 finishes of the previous season when fewer than 2 this season.
- Sprint form: season-scoped and empty at R1; matches training (fallback 0.0).
- The API path allows 2027 (`api/path_types.py:13`, `le=now.year+1`).
- Feeding a 22-driver 2026 final roster plus a calendar stub for Bahrain (`circuit_id=bahrain`) and for Portimão (`portimao`) gives a full ranked grid with `last_5_races` and `trained_ml_model` sources. Bahrain pulls 2024 and 2025 circuit history; Portimão has none (warnings list 2024-2026 missing).
- Do not feed the whole 2026 championship table as the roster: it has 25 cars (Haas 4, Racing Bulls 3) and `roster_violation` correctly rejects it (`predictions.roster_invalid`).

## 2. Accuracy by round of season

Ensemble Spearman (production blend), and paired difference to the grid baseline. Project window, 137 races:

| Rounds | n | ens | grid | ens - grid |
|---|---|---|---|---|
| 1-3 | 18 | 0.659 | 0.626 | +0.033 ± 0.023 |
| 4-8 | 30 | 0.723 | 0.697 | +0.025 ± 0.010 |
| 9+ | 89 | 0.675 | 0.653 | +0.022 ± 0.008 |

Rule-change seasons (project window: 2022, 2026) versus others, ens / grid / difference:

| Rounds | rule-change n | rule-change | other n | other |
|---|---|---|---|---|
| 1-3 | 6 | 0.628 / 0.611 / +0.017 ± 0.067 | 12 | 0.674 / 0.633 / +0.041 ± 0.014 |
| 4-8 | 10 | 0.599 / 0.587 / +0.013 ± 0.013 | 20 | 0.784 / 0.753 / +0.032 ± 0.014 |
| 9+ | 29 | 0.702 / 0.679 / +0.023 ± 0.014 | 60 | 0.662 / 0.640 / +0.022 ± 0.010 |

Extended window (2014-2026, 275 races; includes 2014 and 2017):

| Rounds | all n | ens - grid | rule-change (2014, 2017, 2022, 2026) n | ens / grid / diff |
|---|---|---|---|---|
| 1-3 | 39 | +0.029 ± 0.017 | 12 | 0.630 / 0.600 / +0.030 ± 0.045 |
| 4-8 | 65 | +0.013 ± 0.009 | 20 | 0.622 / 0.595 / +0.027 ± 0.009 |
| 9+ | 171 | +0.023 ± 0.006 | 52 | 0.694 / 0.651 / +0.043 ± 0.012 |

Per rule-change season, rounds 1-3 (n=3 each), extended window, ens / grid: 2014 0.571 / 0.543, 2017 0.690 / 0.635, 2022 0.572 / 0.564, 2026 0.684 / 0.659.

**Read-out as the backtest reports it:** early rounds are slightly harder for everyone (grid 0.626 in R1-3 vs 0.653 in R9+), the model beats the grid in every bucket, and the rule-change seasons' rounds 4-8 are the hardest stretch for model and grid alike (0.599 vs 0.784 in other seasons). The model's edge is not smaller after a rule change (R9+ extended: +0.043 vs +0.014).

**That read-out is wrong for round 1, because of a train/serve leak.** `train.py:102` and `:112` take standings `max(1, round_num - 1)`, so at round 1 they use the standings after round 1 of the same season, which already contains the result being predicted. Serving uses the previous season's final table (`f1db_standings.py:331`). Round 1 alone: ens - grid is +0.122 ± 0.035 in the backtest (n=6; +0.127 ± 0.027, n=13, extended) and -0.002 ± 0.010 (n=6; -0.004 ± 0.011, n=13) with serve-style inputs.

Decomposition (extended window, test-time transform only, model trained as today): the R1 standings fix alone turns R1-3 from +0.029 ± 0.017 to -0.016 ± 0.010; the form carry-over and the 3-year circuit window change R1-3 by +0.003 and +0.002. So the honest early-season number is **parity with the grid, not an edge**:

| Training and test both leak-free (T1 aligned, extended) | n | ens | grid | ens - grid | MAE gain vs grid |
|---|---|---|---|---|---|
| Rounds 1-3 | 39 | 0.621 | 0.630 | -0.009 ± 0.010 | -0.084 |
| Rule-change seasons, rounds 1-3 | 12 | 0.568 | 0.600 | -0.032 ± 0.023 | -0.300 |
| Rounds 4+ | 236 | 0.668 | 0.643 | +0.024 ± 0.005 | +0.117 |

By season (R1-3, ens - grid): 2014 -0.056, 2017 +0.054, 2022 -0.099, 2026 -0.028, three races each. After a rule change the model may be worse than the grid in the first three rounds (-0.032 ± 0.023, 12 races, 1.4 SE; not conclusive). Using prior-year standings or neutral (10) standings at R1 gives the same numbers to three decimals, so the carry-over adds nothing but also costs nothing.

Side effect of the leak: R1 rows are about 4.5% of training rows, and training on leak-free R1 rows improves every later round: R2+ Spearman +0.0041 ± 0.0018 (project window, n=131) and +0.0046 ± 0.0017 (extended, n=262), ensemble MAE -0.033 ± 0.013 and -0.024 ± 0.012 positions (lower is better). The production artifact and `calibration.json` were trained on the leaky rows.

## 3. Returning circuits

How circuit history enters:
- Training (`train.py:215-260`): `circuit_avg` and `grid_delta_avg` are the mean over **all** earlier editions at the circuit since 2018, any age. Fallbacks 10.0 and 0.0 (`features.py:33-38`). The `train.py` header says "last 3 editions"; the code does not do that.
- Serving (`form.py:20`, `:169`): the previous 3 **calendar years** (`range(year-1, year-4, -1)`), so a circuit last raced 4+ years ago gets nothing and the fallback applies. Training and serving disagree on the window, but see the ablations below.
- Circuits are keyed by f1db `circuit_id`, so a return is recognised (Portimão is `portimao`, Istanbul Park is `istanbul`, Madrid is `madring`, first raced 2026).

Cases (f1db circuit last raced 4+ seasons earlier, 2014-2026): Red Bull Ring 2014 (gap 11), Mexico City 2015 (23), Paul Ricard 2018 (28), Nürburgring 2020 (7), Imola 2020 (14), Istanbul Park 2020 (9), Zandvoort 2021 (36), Shanghai 2024 (5), Sepang 2026 (9, as f1db lists it). **n = 9 races. Ensemble Spearman 0.659 vs grid 0.633, difference +0.026 ± 0.021 (model ahead in 7 of 9 races), against +0.021 for the other 266 races.** That is not distinguishable from normal; 9 races cannot show more. Feature coverage in those races: 0 of 20 drivers had circuit history at 5 of the 9 (the rest: Nürburgring 8, Istanbul 3, Shanghai 15, Sepang 9 of 20-22), so for most returns the circuit features were fallbacks and the model still held its edge.

Ablation (circuit_avg and grid_delta_avg fixed at their fallbacks for every row, train and test): Spearman changes by -0.0006 ± 0.0021 (project window) and +0.0001 ± 0.0012 (extended). Serving-style 3-year window instead of all history: ±0.001, no measurable change. The circuit features carry no measurable ranking accuracy at all, so a missing or stale circuit history for Portimão, Istanbul Park or Madrid cannot be a material source of error; the same holds for the `round_N` key fallback in Q1 item 2. The heuristic's 0.20 circuit weight (`config.py:290`) is part of that 0.20 share of the blend, so its effect is bounded as well.

## 4. Sprint weekends

How sprints enter (`features.py:21-30`, `:87-104`):
- `sprint_position` (same-weekend sprint finish, fallback 0.0), `had_sprint` (0/1), `recent_sprint_avg` (mean of the driver's last 3 sprints this season, fallback 0.0, season-scoped as in serving `form.py:97`).
- The heuristic uses a 0.30 sprint weight and cuts qualifying to 0.20 on sprint weekends (`evaluate._heuristic_scores`); a missing sprint result is scored as 18 (`driver_score.py:_MISSING_SPRINT_POSITION`).
- Production Ridge coefficients (standardized): grid 2.394, driver_standing 0.885, team_standing 0.642, circuit_avg 0.355, recent_form 0.200, grid_delta 0.190, recent_sprint_avg 0.139, sprint_position -0.034, had_sprint 0.007. The same-weekend sprint result carries almost no weight in the model. As a standalone order it correlates worse with the race than the grid does (sprint finish order Spearman 0.489 vs grid 0.613 on the 30 sprint weekends; corr with finish 0.495 vs 0.616).
- 2021-2026 sprint weekends: 3, 3, 6, 6, 6, 6 = 30 of 137. 2027 would be 10 of about 24 (42%).

Accuracy, project window (ensemble, grid baseline in brackets):

| | n | Spearman | podium hit | MAE | ens - grid |
|---|---|---|---|---|---|
| Sprint weekends | 30 | 0.633 (0.613) | 0.622 (0.611) | 3.540 (3.661) | +0.020 ± 0.012 |
| Non-sprint | 107 | 0.698 (0.672) | 0.701 (0.660) | 3.157 (3.273) | +0.026 ± 0.008 |

Sprint weekends are harder for the model and for the grid alike (about -0.06 Spearman both); the model's edge over the grid is the same size (+0.020 vs +0.026, well inside the error). Per season the sprint edge is positive in 2021, 2022, 2023, 2025, 2026 and negative only in 2024 (-0.023 ± 0.030, n=6).

Do the sprint features help? Zeroing `sprint_position`, `had_sprint`, `recent_sprint_avg` for train and test (this also drops the heuristic's sprint weighting, since that keys off `had_sprint`, so it is an upper bound on the features' value): sprint weekends lose 0.010 ± 0.005 Spearman (n=30), non-sprint -0.0004 ± 0.0007, all -0.0025 ± 0.0012. Real but small. The `recent_sprint_avg` fallback of 0.0 reads as "better than P1" for drivers with no sprint yet (1754 of 3965 rows); replacing it with 10.0 changes Spearman by +0.0006 ± 0.0011, so it is harmless. In f1db the sprint order includes retirements (`position_display_order`), so no zero from a retired driver reaches the model in training; the OpenF1 fallback for the sprint result in `sessions.py:163` was not checked for the same.

## 5. Fixes the numbers justify, ranked

1. **Fix the round-1 standings leak in training** (`train.py:102`, `:112`: at round 1 use the previous season's final table, as `f1db_standings.driver_standings_before_round` does for serving). Expected: R2+ Spearman +0.004 (about 2.3 SE), MAE about -0.03; honest R1 numbers; training stops teaching the model a signal that is unavailable at round 1. Risk: low; changes the model artifact and `calibration.json` (the same rows feed `build_folds`), so retrain and recalibrate. Measure: `evaluate.py` backtest with the corrected collection, paired per-race against the current numbers on R2+ (the harness already gives the 137-race baseline 0.6835 / 0.659); ship if R2+ is not worse and R1 reports about the grid. Expect the headline 137-race number to drop by about 0.002 from removing the R1 inflation, and the reported R1 edge to fall to about zero.
2. **Make a round-1 prediction possible** (not a model change; this is the blocker for 2027 R1). Two pieces: (a) the roster: when neither the weekend entry list nor the season's championship roster exists, fall back to the previous season's last-weekend entry list or `current_holders` of last season's seats, labelled provisional, and never the full 25-car table; (b) the calendar: when f1db has no calendar for the year, use the OpenF1/Jolpica calendar the off-season status API already reads, so `circuit_key` stops being `round_N` and `find_meeting`/entry-list lookups work from FP1. Expected: 22 ranked drivers at R1. Risk: medium (stand-ins and transfers make a provisional lineup wrong for some seats; the labelling already exists in `weekend_grid`). Measure: not `evaluate.py`; unit tests plus the dry run in section 1 against a stubbed 2027 calendar and 2026 roster, and a check that the result is rejected by `roster_violation` when over 22 cars.
3. **Early-season policy (rounds 1-3), only after more evidence.** With leak-free inputs the model sits at -0.009 ± 0.010 vs grid in R1-3 and -0.032 ± 0.023 in rule-change seasons (12 races). The ceiling for any early-season blend toward the grid is therefore about +0.009 to +0.03 Spearman on 3 races per year. Not justified yet: 39 races to tune on invites overfitting. Revisit with the first 2027 rounds (rule change plus 10 sprints). Measure: `evaluate.py` with a round-conditioned blend weight (for example 0.5 for rounds 1-3), paired on R1-3 over all 13 extended seasons; ship only if the gain is above 2 SE and R4+ is unchanged.
4. **No change** for circuit features, returning circuits, `recent_sprint_avg` fallback and sprint handling: the ablations are all within 1 SE of zero. Optional housekeeping with no expected accuracy effect: align the `train.py` header ("last 3 editions") with the code, or put training on the same 3-year window as serving (measured ±0.001). Madrid/Portimão/Istanbul Park need nothing special.

Caveats: extended-window models for 2014 and 2017 train on 4 and 7 earlier seasons (2010+), unlike the project's 2018+ window; rule-change cells have 3 races per season and 12 in total; the production model and `evaluate.py` are untouched.

## 6. Task 5A result: round-1 leak fixed, retrained, recalibrated (2026-12-06)

Training now calls the same `driver_standings_before_round` / `constructor_standings_before_round` that serving uses (round 1 reads the previous season's final table, round N reads round N-1). Project window, 137 races (2021-2026), ensemble = 0.80 model + 0.20 heuristic, paired per race, mean ± SE. Three columns:
- **Before (as measured by the old harness)**: leaky training and leaky test rows.
- **Before, honest**: the current (leaky-trained) model scored on leak-free test rows, which is what serving sees.
- **After**: leak-free training and test rows.

| Slice | n | Before (old harness) Spearman / MAE | Before, honest Spearman / MAE | After Spearman / MAE | Grid Spearman / MAE | After edge vs grid, Spearman | After edge vs grid, MAE gain |
|---|---|---|---|---|---|---|---|
| Overall | 137 | 0.6857 / 3.232 | 0.6797 / 3.266 | 0.6821 / 3.239 | 0.6590 / 3.358 | +0.0230 ± 0.0058 | +0.119 ± 0.038 |
| R2+ | 131 | 0.6847 / 3.237 | 0.6847 / 3.237 | 0.6873 / 3.210 | 0.6627 / 3.339 | +0.0246 ± 0.0060 | +0.129 ± 0.039 |
| R1 | 6 | 0.7077 / 3.138 | 0.5713 / 3.911 | 0.5679 / 3.876 | 0.5786 / 3.776 | -0.0107 ± 0.0249 | -0.100 ± 0.121 |

Paired, after minus current model: R2+ Spearman +0.0026 ± 0.0014, MAE -0.026 ± 0.010 positions (better); overall (honest) +0.0024 ± 0.0014. The old harness's R1 edge (+0.129 ± 0.033) was the leak; honestly R1 is parity with the grid (-0.011 ± 0.025, 6 races). The headline overall drops 0.6857 to 0.6821 because the inflated R1 rows are gone; R2+ improves, as predicted (+0.0026 vs the +0.004 estimated).

Gates: R2+ not worse (pass); beats the grid overall (pass, +0.0230 ± 0.0058).

Calibration (`models/calibration.json`, `ridge@2026R23`, 137 races, 2485 calls), before to after:

| | Before | After |
|---|---|---|
| tau | 2.519 | 2.511 |
| Interval coverage (whole-number aware, band 0.75-0.85) | 0.8437 | 0.8401 (pass) |
| Interval coverage, inclusive | 0.9109 | 0.9053 |
| Win Brier / ECE (grid 0.0311) | 0.0292 / 0.0127 | 0.0299 / 0.0053 |
| Podium Brier / ECE (grid 0.0710) | 0.0672 / 0.0074 | 0.0679 / 0.0096 |
| Points Brier / ECE (grid 0.1559) | 0.1445 / 0.0206 | 0.1456 / 0.0208 |
| DNF Brier / ECE | 0.1264 / 0.0126 | 0.1264 / 0.0126 |

The probability Briers rise by about 0.001 because the folds no longer contain the leaked round-1 rows; every target still beats the grid baseline. `promote.failed_gates` passes (podium Brier within 0.002 of the old).
