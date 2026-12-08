"""Title odds: the chance each driver or constructor wins the championship, after every round."""

import asyncio
from typing import Literal

from fastapi import APIRouter

from app.api.errors import GENERIC_ERROR_MESSAGE, client_error
from app.api.path_types import Year
from app.data.title_odds import get_title_odds, unavailable

router = APIRouter(tags=["title-odds"])


@router.get("/standings/{year}/title-odds")
async def title_odds(year: Year, kind: Literal["drivers", "constructors"] = "drivers") -> dict:
    """Odds of winning the title after each round so far, simulated from recent form."""
    try:
        return await asyncio.to_thread(get_title_odds, year, kind)
    except Exception as exc:
        return {**unavailable(year, kind, GENERIC_ERROR_MESSAGE), **client_error("title_odds.failed", exc, year=year)}
