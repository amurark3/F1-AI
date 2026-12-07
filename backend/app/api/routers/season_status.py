"""``GET /race-control/season-status``: whether Race Control shows the season or the off-season."""

from __future__ import annotations

from fastapi import APIRouter

from app.api.errors import client_error
from app.data.season_status import season_status

router = APIRouter(prefix="/race-control", tags=["race-control"])


@router.get("/season-status")
def get_season_status() -> dict:
    try:
        return season_status()
    except Exception as exc:
        return client_error("season_status.failed", exc)
