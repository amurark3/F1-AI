"""The fitted title-odds model on disk (``season_odds.json``) and the gate that lets it be served."""

from __future__ import annotations

from dataclasses import asdict, dataclass
import json
import os
from pathlib import Path

ARTIFACT_FILE = "season_odds.json"


@dataclass(frozen=True)
class Brier:
    """Held-out Brier score summed over entrants, averaged over rounds; lower is better."""

    model: float
    leader: float
    points: float


@dataclass(frozen=True)
class SeasonOddsArtifact:
    form_races: int
    tau: float
    simulations: int
    #: First and last held-out season of the walk-forward backtest.
    seasons: tuple[int, int]
    brier: Brier
    generated_at: str

    def passes_gate(self) -> bool:
        """Served only if the model beats both "leader wins" and "odds in proportion to points"."""
        return self.brier.model < self.brier.leader and self.brier.model < self.brier.points


def artifact_path() -> Path:
    return Path(os.getenv("RACE_PREDICTOR_MODEL_PATH", "models/race_predictor.joblib")).parent / ARTIFACT_FILE


def save_artifact(artifact: SeasonOddsArtifact, directory: Path) -> Path:
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / ARTIFACT_FILE
    path.write_text(json.dumps(asdict(artifact), indent=2) + "\n")
    return path


def load_artifact() -> SeasonOddsArtifact | None:
    """The shipped artifact, or ``None`` when it is missing or unreadable."""
    try:
        raw = json.loads(artifact_path().read_text())
        return SeasonOddsArtifact(**{**raw, "seasons": tuple(raw["seasons"]), "brier": Brier(**raw["brier"])})
    except (OSError, ValueError, TypeError, KeyError):
        return None
