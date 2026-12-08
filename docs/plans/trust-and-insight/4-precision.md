# Phase 4: Precision (calibrated probabilities)

Read `PLAN.md` first. This phase touches only `backend/app/ml/**`, `backend/app/data/predictions/**` and the prediction tool, so it can run beside Phases 1–3 in its own worktree. Model changes are gated by the backtest (`app/ml/evaluate.py`, `promote.py`), as before.

---

### Task M1: Finish simulator

**Files:**
- Create: `backend/app/ml/simulate.py`
- Test: `backend/tests/test_ml_simulate.py`

**Interfaces:**
- Produces:
  - ```python
    @dataclass(frozen=True)
    class FinishDistribution:
        win: np.ndarray       # per driver, P(classified P1)
        podium: np.ndarray    # P(top 3)
        points: np.ndarray    # P(top 10)
        dnf: np.ndarray       # P(not classified)
        p10: np.ndarray       # 10th percentile finishing position, over the simulations where the driver finished
        p50: np.ndarray
        p90: np.ndarray
        mode: np.ndarray      # most frequent finishing position, same condition
        n: int

    def simulate_finishes(scores: np.ndarray, dnf_prob: np.ndarray, tau: float,
                          n: int = 10_000, seed: int = 0) -> FinishDistribution
    ```
  - `scores`: lower is better (the model's convention). Each simulation is a Plackett–Luce draw with the Gumbel trick, vectorised over `n` (no Python loop per simulation):

    ```python
    keys = -scores / tau + rng.gumbel(size=(n, k))
    out = rng.random((n, k)) < dnf_prob
    keys[out] = -np.inf          # non-finishers sort last
    order = np.argsort(-keys, axis=1)
    ```

    Finishing positions count classified cars only.

- [ ] **Step 1: Write the failing tests**

```python
def test_the_same_seed_gives_the_same_distribution(): ...
def test_win_probabilities_sum_to_one_minus_everyone_retiring(): ...   # dnf=0 → sum == 1 ± 1e-9
def test_podium_probabilities_sum_to_three_with_no_retirements(): ...
def test_a_tiny_tau_reproduces_the_score_order(): ...                  # tau=1e-6 → win[argmin]==1
def test_equal_scores_split_the_win_evenly(): ...                      # 5 drivers, |win-0.2| < 0.02
def test_a_certain_retirement_never_wins_and_has_no_range(): ...       # dnf=1 → win 0, p10..p90 nan
def test_ten_thousand_draws_for_22_cars_take_under_half_a_second(): ...
```

- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: Plackett-Luce finish simulator`

---

### Task M2: Fit tau, calibrate, measure, gate

**Files:**
- Create: `backend/app/ml/calibration.py`
- Modify: `backend/app/ml/train.py` (write the artifact), `backend/app/ml/evaluate.py` (calibration metrics and segments), `backend/app/ml/promote.py` (gates), `.github/workflows/retrain.yml` (print the summary)
- Test: `backend/tests/test_ml_calibration.py`, `backend/tests/test_ml_evaluate.py`, `backend/tests/test_ml_promote.py`

**Interfaces:**
- Consumes: `simulate_finishes` (M1); walk-forward folds from `train.walk_forward_validation` / `fit_as_of`; DNF probabilities from `risk_predict.risk_probabilities`.
- Produces:
  - `fit_tau(folds) -> float`: maximises the summed log-likelihood of the actual classified order under Plackett–Luce over the held-out races. Use a 1-D bounded search (`scipy.optimize.minimize_scalar`, bounds 0.05–20).
  - `fit_calibrators(raw: dict[str, np.ndarray], truth: dict[str, np.ndarray]) -> dict[str, IsotonicRegression]` for `win`, `podium`, `points` and `dnf`, with `out_of_bounds="clip"`.
  - `Calibration`, frozen, written to `calibration.json` next to the model file (`RACE_PREDICTOR_MODEL_PATH`'s folder). Fields:
    - `tau`
    - isotonic `x`/`y` thresholds per target
    - `races`, `seasons`, `calls`
    - per target: `brier`, `log_loss`, `ece` (10 equal-width bins), `reliability: list[{pred, obs, n}]`
    - `grid_baseline_brier` per target: the same pipeline with `scores = grid position`
    - `interval_coverage`: share of finishers inside `p10`–`p90`
    - `per_race_podium_brier: {p10, p50, p90}`
    - `segments`: the same metrics for `street` (f1db `circuit.type == "STREET"`), `wet` (the race's weather flag, where features carry it; otherwise omit the segment and say so in the report) and `reg_reset` (seasons 2014, 2022, 2026)
    - `generated_at`, `model_version`
  - `load_calibration() -> Calibration | None`: `None` when the file is missing or unreadable, logged once.
  - Promotion gates in `promote.py`, added to the existing Spearman gate:
    - new podium Brier ≤ current podium Brier + 0.002;
    - `interval_coverage` within [0.75, 0.85];
    - podium Brier < `grid_baseline_brier` for podium.
    
    A failure prints which gate failed and sets the `promote=false` output.
  - Calibrators are fitted on folds strictly before each held-out race (point-in-time). A test proves no future race leaks in.

- [ ] **Step 1: Write the failing tests:**
  - `test_tau_recovers_a_known_temperature`: simulate orders with `tau=2`, fit, assert within ±0.3
  - `test_calibration_flattens_an_overconfident_model`: ECE after < ECE before on synthetic data
  - `test_calibrators_never_see_the_race_they_score`
  - `test_the_artifact_round_trips`
  - `test_promotion_refuses_worse_brier`
  - `test_promotion_refuses_coverage_outside_the_band`
  - `test_segments_report_street_and_reg_reset`
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them, then a real backtest:** `.venv/bin/python -m app.ml.evaluate`. Record the results (Brier vs grid baseline, coverage, ECE, segments) in `docs/DECISIONS.md` with the date. If coverage misses the band, report it to the user before going on; don't widen the band.
- [ ] **Step 5: Commit** `feat: calibrated finish probabilities with a promotion gate`

---

### Task M3: Probabilities in every prediction

**Files:**
- Modify: `backend/app/data/predictions/compute.py` (`_rank` / `_response`), `backend/app/api/tools/predictions.py` (what the AI Engineer reads)
- Test: `backend/tests/test_predictions_compute.py`, `backend/tests/test_tools_predictions.py`

**Interfaces:**
- Consumes: `simulate_finishes` (M1), `load_calibration` (M2).
- Produces, per driver in `predictions`:
  - `win_pct`, `podium_pct`, `points_pct`, `dnf_pct`: `float | None`, calibrated, rounded to 0.1;
  - `finish_p10`, `finish_p50`, `finish_p90`: `int | None`.
  
  Response level: `probabilities: {"simulations": 10000, "calibrated_on_races": int, "method": "plackett-luce+isotonic", "calibration_generated_at": str} | None`.
  - With no calibration artifact, every new field is `None` and `warnings` gains "Probabilities unavailable: the model has no calibration yet." Never fall back to `_compute_confidence`.
  - The seed is fixed per (year, round, phase, model_version), so a reload shows the same numbers.
  - `confidence_low/high` stay until U1 removes them in the same PR as the UI switch.
  - Chat tool output: "Norris: 34% win, 71% podium, likely P1–P4 (calibrated over 135 races)". The tool states the method in one line, so the model never calls it a certainty.

- [ ] **Step 1: Write the failing tests:**
  - `test_each_driver_gets_calibrated_probabilities`
  - `test_win_percentages_sum_to_about_100`
  - `test_the_same_round_gives_the_same_numbers_on_reload`
  - `test_without_calibration_fields_are_null_and_a_warning_is_shown`
  - `test_the_tool_reports_probabilities_and_the_method`
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the full backend suite.** Expected: PASS at 100%.
- [ ] **Step 5: Commit** `feat: predictions carry calibrated win, podium, points and DNF chances`
