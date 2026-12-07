"""Title odds: the chance each driver or constructor wins the championship, after every round."""

import asyncio
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from app.api.errors import GENERIC_ERROR_MESSAGE, client_error
from app.api.path_types import MAX_ROUNDS, Year
from app.api.rate_limit import limit_heavy
from app.data.title_odds import get_title_odds, unavailable
from app.data.title_odds_what_if import WhatIfError, get_what_if

router = APIRouter(tags=["title-odds"])


@router.get("/standings/{year}/title-odds")
async def title_odds(year: Year, kind: Literal["drivers", "constructors"] = "drivers") -> dict:
    """Odds of winning the title after each round so far, simulated from recent form."""
    try:
        return await asyncio.to_thread(get_title_odds, year, kind)
    except Exception as exc:
        return {**unavailable(year, kind, GENERIC_ERROR_MESSAGE), **client_error("title_odds.failed", exc, year=year)}


class WhatIfQuery(BaseModel):
    after_round: int = Field(ge=1, le=MAX_ROUNDS)
    driver: str = Field(min_length=1, max_length=64)
    finish: str = Field(min_length=1, max_length=8)
    kind: Literal["drivers", "constructors"] = "drivers"


@router.get("/standings/{year}/title-odds/what-if", dependencies=[Depends(limit_heavy)])
async def title_odds_what_if(year: Year, query: Annotated[WhatIfQuery, Query()]) -> dict:
    """Title odds before and with one driver's fixed result in the Grand Prix after ``after_round``."""
    request = (query.after_round, query.driver, query.finish)
    try:
        return await asyncio.to_thread(get_what_if, year, query.kind, request)
    except WhatIfError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        return {
            **unavailable(year, query.kind, GENERIC_ERROR_MESSAGE),
            **client_error("title_odds.what_if_failed", exc, year=year),
        }
