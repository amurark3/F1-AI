"""Tests for app.ml.calibration: temperature fit, point-in-time calibrators, the artifact."""

from __future__ import annotations

import json
import logging

import numpy as np
import pytest

from app.ml import calibration as cal_module
from app.ml.calibration import (
    Calibration,
    RaceFold,
    calibrate,
    fit_calibrators,
    fit_tau,
    load_calibration,
    probability_metrics,
    save_calibration,
    score_walk_forward,
)

CARS = 10


def _folds(
    tau: float, races: int, *, seed: int = 0, first_year: int = 2021, per_year: int = 10, cars: int = CARS
) -> list[RaceFold]:
    rng = np.random.default_rng(seed)
    folds = []
    for i in range(races):
        scores = rng.normal(0, 3, cars)
        keys = -scores / tau + rng.gumbel(size=cars)
        finish = (np.argsort(np.argsort(-keys)) + 1).astype(float)
        finish[rng.random(cars) < 0.1] = np.nan  # retirements
        classified = ~np.isnan(finish)
        finish[classified] = np.argsort(np.argsort(finish[classified])) + 1
        folds.append(
            RaceFold(
                year=first_year + i // per_year,
                round=i % per_year + 1,
                scores=scores,
                grid=scores + rng.normal(0, 1, cars),
                dnf_prob=np.full(cars, 0.1),
                finish=finish,
                street=i % 4 == 0,
            )
        )
    return folds


@pytest.mark.unit
def test_tau_recovers_a_known_temperature():
    assert fit_tau(_folds(2.0, 400)) == pytest.approx(2.0, abs=0.3)


@pytest.mark.unit
def test_calibration_flattens_an_overconfident_model():
    rng = np.random.default_rng(1)
    raw = rng.random(8000)
    truth = (rng.random(8000) < 0.5 + 0.3 * (raw - 0.5)).astype(float)
    fitted = fit_calibrators(
        dict.fromkeys(cal_module.TARGETS, raw[:4000]), dict.fromkeys(cal_module.TARGETS, truth[:4000])
    )
    after = fitted["win"].predict(raw[4000:])
    assert probability_metrics(after, truth[4000:])["ece"] < probability_metrics(raw[4000:], truth[4000:])["ece"]


@pytest.mark.unit
def test_calibrators_never_see_the_race_they_score(monkeypatch):
    folds = _folds(2.0, 60)
    seen: list[int] = []
    real = cal_module.fit_calibrators

    def spy(raw, truth):
        seen.append(len(raw["win"]))
        return real(raw, truth)

    monkeypatch.setattr(cal_module, "fit_calibrators", spy)
    scored = score_walk_forward(folds, 2.0, n=200)

    scored_races = np.unique(scored.fold_index)
    assert seen == [CARS * int(i) for i in scored_races]  # exactly the earlier races, never the scored one
    assert scored_races[0] * CARS >= cal_module.MIN_CALIBRATION_ROWS


@pytest.mark.unit
def test_too_little_history_is_an_error():
    with pytest.raises(ValueError, match="earlier driver-races"):
        score_walk_forward(_folds(2.0, 5), 2.0, n=100)


@pytest.mark.unit
def test_the_artifact_round_trips(tmp_path, monkeypatch):
    artifact = calibrate(_folds(2.0, 60), "test-v1", n=200)
    monkeypatch.setenv("RACE_PREDICTOR_MODEL_PATH", str(tmp_path / "race_predictor.joblib"))

    save_calibration(artifact, tmp_path)

    assert load_calibration() == artifact
    assert set(artifact.calibrators) == set(cal_module.TARGETS)
    assert artifact.model_version == "test-v1"


@pytest.mark.unit
def test_a_missing_or_unreadable_artifact_loads_as_none_and_logs_once(tmp_path, monkeypatch, caplog):
    monkeypatch.setenv("RACE_PREDICTOR_MODEL_PATH", str(tmp_path / "unique-dir" / "race_predictor.joblib"))
    with caplog.at_level(logging.WARNING):
        assert load_calibration() is None
        assert load_calibration() is None
    assert len(caplog.records) == 1

    (tmp_path / "unique-dir").mkdir()
    (tmp_path / "unique-dir" / cal_module.CALIBRATION_FILE).write_text(json.dumps({"tau": 1}))
    assert load_calibration() is None


@pytest.mark.unit
def test_segments_report_street_and_reg_reset_but_not_wet():
    artifact = calibrate(_folds(2.0, 60, first_year=2021, per_year=40), "v", n=200)

    assert set(artifact.segments) == {"street", "reg_reset"}  # 2022 is a reset season
    assert set(artifact.segments["street"]) == set(cal_module.TARGETS)
    assert artifact.seasons == [2021, 2022]
    assert artifact.races == 60
    assert isinstance(artifact, Calibration)


@pytest.mark.unit
def test_a_segment_with_no_races_is_left_out():
    folds = [f for f in _folds(2.0, 60) if not f.street]  # no street races, no reset seasons
    artifact = calibrate(folds, "v", n=200)
    assert artifact.segments.keys() <= {"reg_reset"}
    assert "street" not in artifact.segments


@pytest.mark.unit
def test_the_report_carries_coverage_and_the_grid_baseline():
    artifact = calibrate(_folds(2.0, 60), "v", n=200)

    assert 0.0 <= artifact.interval_coverage <= 1.0
    assert set(artifact.grid_baseline_brier) == set(cal_module.TARGETS)
    assert list(artifact.per_race_podium_brier) == ["p10", "p50", "p90"]
    assert all(m["reliability"] for m in artifact.metrics.values())


@pytest.mark.unit
def test_coverage_credits_half_for_an_endpoint_and_full_for_a_pinned_interval():
    finish = np.array([1.0, 2.0, 3.0, 4.0, 5.0, np.nan])
    p10 = np.array([2.0, 2.0, 2.0, 2.0, 5.0, 2.0])
    p90 = np.array([4.0, 4.0, 4.0, 4.0, 5.0, 4.0])

    hit = cal_module.interval_hits(finish, p10, p90)

    assert hit[:5].tolist() == [0.0, 0.5, 1.0, 0.5, 1.0]
    assert np.isnan(hit[5])
    assert cal_module.interval_hits(finish, p10, p90, inclusive=True)[:5].tolist() == [0.0, 1.0, 1.0, 1.0, 1.0]


@pytest.mark.unit
def test_actuals_from_the_models_own_distribution_cover_about_eighty_percent():
    scored = score_walk_forward(_folds(2.0, 100, seed=3, cars=22), 2.0, n=2000)

    assert np.nanmean(scored.hit) == pytest.approx(0.80, abs=0.03)
    assert np.nanmean(scored.hit_inclusive) > 0.84  # 22 cars, as on a real grid


@pytest.mark.unit
def test_the_self_consistency_figure_is_inclusive_coverage_of_the_models_own_draws():
    artifact = calibrate(_folds(2.0, 60), "v", n=500)

    assert artifact.interval_coverage_self_inclusive > 0.84
    assert artifact.interval_coverage_inclusive >= artifact.interval_coverage
