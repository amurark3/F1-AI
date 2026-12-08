import math
from types import SimpleNamespace

from structlog.testing import capture_logs

from app.ml import monitor

BAND = {"p10": 0.02, "p50": 0.04, "p90": 0.06}


def test_three_bad_races_in_a_row_raise_drift():
    with capture_logs() as logs:
        assert monitor.check_drift([0.01, 0.07, 0.08, 0.09], BAND)
    assert logs[0]["event"] == "ml.calibration_drift"
    assert logs[0]["races"] == 3


def test_two_bad_races_do_not():
    assert not monitor.check_drift([0.01, 0.07, 0.08], BAND)
    assert not monitor.check_drift([0.07, 0.01, 0.08, 0.09], BAND)


def test_a_provisional_result_is_skipped_not_scored():
    predictions = [{"driver_code": "VER", "podium_probability": 0.9}]
    assert math.isnan(monitor.race_podium_brier(predictions, {"VER": 1}, provisional=True))
    assert math.isnan(monitor.race_podium_brier([], {"VER": 1}))
    assert not monitor.check_drift([0.07, 0.08, math.nan, 0.09][:3], BAND)


def test_brier_counts_a_retirement_as_off_the_podium():
    predictions = [
        {"driver_code": "VER", "podium_probability": 1.0},
        {"driver_code": "HAM", "podium_probability": 0.5},
        {"driver_code": "ALO", "podium_probability": None},
    ]
    assert monitor.race_podium_brier(predictions, {"VER": 1, "HAM": None, "ALO": 2}) == (0 + 0.25) / 2


def _entry(probability: float) -> dict:
    return {
        "podium_probabilities": {"VER": probability},
        "actual_positions": {"VER": 10},
        "actual_provisional": False,
    }


def test_history_drift_scores_final_races_only(monkeypatch):
    monkeypatch.setattr(monitor, "load_calibration", lambda: SimpleNamespace(per_race_podium_brier=BAND))
    history = {f"(2026,{r})": _entry(0.9) for r in (1, 2, 3)}
    assert monitor.check_history_drift(history)
    history["(2026,3)"]["actual_provisional"] = True
    assert not monitor.check_history_drift(history)


def test_history_drift_without_a_calibration_is_off(monkeypatch):
    monkeypatch.setattr(monitor, "load_calibration", lambda: None)
    assert not monitor.check_history_drift({"(2026,1)": _entry(0.9)})


def test_a_recorded_call_with_probabilities_is_scored_not_nan(monkeypatch):
    from app.data.predictions.history import prediction_call

    monkeypatch.setattr(monitor, "load_calibration", lambda: SimpleNamespace(per_race_podium_brier=BAND))
    call = prediction_call({"predictions": [{"driver_code": "VER", "position": 1, "podium_pct": 90.0}]})
    entry = {**call, "actual_positions": {"VER": 10}, "actual_provisional": False}

    # A nan score would leave fewer than three scorable races, so drift would be False.
    assert monitor.check_history_drift({f"(2026,{r})": entry for r in (1, 2, 3)})
