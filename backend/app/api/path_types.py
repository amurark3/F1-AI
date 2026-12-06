"""Path parameters every year/round route shares, so an off-calendar value is a 422 before any work."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated

from fastapi import Path

FIRST_SEASON = 1950
MAX_ROUNDS = 30

Year = Annotated[int, Path(ge=FIRST_SEASON, le=datetime.now(UTC).year + 1)]
Round = Annotated[int, Path(ge=1, le=MAX_ROUNDS)]
