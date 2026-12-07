"""
API Routes
==========
Assembles every endpoint of the F1 AI backend onto one router:

  POST /api/chat                       — Streaming AI chat with tool orchestration
  GET  /api/schedule/{year}            — Full season calendar with UTC session times
  GET  /api/standings/drivers/{year}   — World Drivers' Championship standings
  GET  /api/standings/constructors/{year} — World Constructors' Championship standings
  GET  /api/race-control/power-units/{year} — Power-unit element usage and penalties per car
  GET  /api/profiles/{year}/teams/{team_id} — A team's season (line-up, wins, results, power units)
  GET  /api/profiles/{year}/drivers/{driver_id} — A driver's season (every result, power unit)
  GET  /api/analysis/{year}/{round_num}/... — Telemetry Lab: speed map, head-to-head, tyre degradation
  WS   /api/live/{year}/{round_num}    — Live timing for whichever session is on track
  GET  /api/health                     — Liveness probe (is the process up?)
  GET  /api/ready                      — Readiness probe (has warm-up finished?)

The chat endpoint implements an agentic loop:
  1. Build message history with system prompt.
  2. Call the LLM; it may request one or more tools.
  3. Execute every requested tool and append results to history.
  4. Repeat until the model produces a plain-text final answer (or max_turns is reached).
  5. Stream the final text back to the client.

This module holds no endpoint logic of its own beyond the liveness probe —
each feature owns its router and this file only wires them together.
"""

from datetime import UTC, datetime

from fastapi import APIRouter, Depends
import structlog

from app.api.compare import router as compare_router
from app.api.live.websocket import router as live_router
from app.api.rate_limit import limit_api
from app.api.routers.analysis import router as analysis_router
from app.api.routers.champions import router as champions_router
from app.api.routers.chat import router as chat_router
from app.api.routers.power_units import router as power_units_router
from app.api.routers.predictions import router as predictions_router
from app.api.routers.profiles import router as profiles_router
from app.api.routers.race_control import router as race_control_router
from app.api.routers.readiness import router as readiness_router
from app.api.routers.rewind import router as rewind_router
from app.api.routers.season import router as season_router
from app.api.routers.season_status import router as season_status_router
from app.api.routers.title_odds import router as title_odds_router
from app.api.routers.weekend import router as weekend_router
from app.utils.fastf1_cache import enable_fastf1_cache

logger = structlog.get_logger()

# The probes (readiness, /health) and the live socket sit outside the limiter:
# cron-job.org pings every five minutes and a socket is one long request.
router = APIRouter()
router.include_router(chat_router, dependencies=[Depends(limit_api)])
router.include_router(predictions_router, dependencies=[Depends(limit_api)])
router.include_router(race_control_router, dependencies=[Depends(limit_api)])
router.include_router(season_status_router, dependencies=[Depends(limit_api)])
router.include_router(analysis_router, dependencies=[Depends(limit_api)])
router.include_router(power_units_router, dependencies=[Depends(limit_api)])
router.include_router(season_router, dependencies=[Depends(limit_api)])
router.include_router(champions_router, dependencies=[Depends(limit_api)])
router.include_router(title_odds_router, dependencies=[Depends(limit_api)])
router.include_router(profiles_router, dependencies=[Depends(limit_api)])
router.include_router(readiness_router)
router.include_router(compare_router, dependencies=[Depends(limit_api)])
router.include_router(live_router)
router.include_router(weekend_router, dependencies=[Depends(limit_api)])
router.include_router(rewind_router, dependencies=[Depends(limit_api)])

# ---------------------------------------------------------------------------
# FastF1 cache — speeds up repeated session data requests significantly.
# Corrupted cache files are quarantined and recreated on startup.
# ---------------------------------------------------------------------------
enable_fastf1_cache()


@router.get("/health")
async def health_check() -> dict:
    """Liveness probe — returns 200 OK when the server is running."""
    return {"status": "ok", "timestamp": datetime.now(UTC)}
