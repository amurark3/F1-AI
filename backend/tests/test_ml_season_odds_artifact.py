"""Tests for app.ml.season_odds_artifact: round trip, missing file, and the gate."""

from __future__ import annotations

import pytest

from app.ml import season_odds_artifact as sa

pytestmark = pytest.mark.unit


def _artifact(model=0.3, leader=0.5, points=0.4):
    return sa.SeasonOddsArtifact(
        10, 12.0, 10_000, (2016, 2025), sa.Brier(model, leader, points), "2026-12-06T00:00:00+00:00"
    )


def test_artifact_round_trips_through_disk(tmp_path, monkeypatch):
    monkeypatch.setenv("RACE_PREDICTOR_MODEL_PATH", str(tmp_path / "race_predictor.joblib"))
    sa.save_artifact(_artifact(), tmp_path / "nested")
    monkeypatch.setenv("RACE_PREDICTOR_MODEL_PATH", str(tmp_path / "nested" / "race_predictor.joblib"))
    assert sa.load_artifact() == _artifact()


@pytest.mark.parametrize("content", [None, "not json", '{"form_races": 1}'])
def test_missing_or_broken_artifact_loads_as_none(tmp_path, monkeypatch, content):
    monkeypatch.setenv("RACE_PREDICTOR_MODEL_PATH", str(tmp_path / "race_predictor.joblib"))
    if content is not None:
        (tmp_path / sa.ARTIFACT_FILE).write_text(content)
    assert sa.load_artifact() is None


def test_gate_needs_to_beat_both_baselines():
    assert _artifact().passes_gate()
    assert not _artifact(model=0.45, points=0.4).passes_gate()
    assert not _artifact(model=0.55, leader=0.5).passes_gate()
