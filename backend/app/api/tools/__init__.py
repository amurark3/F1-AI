"""
LLM-Callable Tools
==================
Each function decorated with @tool is registered as a callable tool that the
chat engine (app/api/llm.py) can invoke during the agentic loop in the chat router.

Available tools
---------------
  get_race_predictions        — Probabilistic race outcome predictions with calibrated chances.
  query_f1_database           — Read-only text-to-SQL over the f1db dataset (1950–present).
  get_race_anomalies          — Statistical anomalies/upsets detected in a race result.
  get_pit_strategy            — Pit strategy analysis with stint data and undercut/overcut.
  get_weather_conditions      — Real weather data for F1 circuits (replaces old stub).
  perform_web_search          — Real-time web search via Tavily API.
  get_sprint_results          — Sprint race (Saturday short race) classification.
  get_sprint_qualifying_results — Sprint Qualifying / Shootout results split by SQ1/SQ2/SQ3.
  get_qualifying_results      — Main Qualifying results split by Q1/Q2/Q3.
  compare_drivers             — Fastest qualifying lap, sector by sector, between two drivers.
  get_race_results            — Full race classification with grid delta and points.
  consult_rulebook            — Semantic search of FIA regulations via pgvector.
  get_driver_standings        — World Drivers' Championship table, its round and title state.
  get_constructor_standings   — World Constructors' Championship table, its round and title state.
  get_season_schedule         — Full season calendar with completed/upcoming status.
  get_power_unit_usage        — PU element usage vs allowance per car, and the penalties (FIA documents).

Tools are grouped by the data they reach for — ``sessions``, ``race`` and
``standings`` read f1db (and OpenF1 until f1db holds a round), ``external`` leaves the building — so a change
to one source touches one module. This package assembles them into the registry
below. The chat router binds the whole ``TOOL_LIST`` on every request and
dispatches each call by name through ``TOOL_MAP``. Every schema is re-sent on
every turn of the agent loop, so each one costs prompt tokens.

Keep descriptions to what the model needs in order to CHOOSE the tool and fill
its arguments. Implementation notes belong in comments in the function body:
docstrings here are re-sent to the model on every turn.
"""

from app.api.tools.external import get_weather_conditions, perform_web_search
from app.api.tools.power_units import get_power_unit_usage
from app.api.tools.predictions import get_pit_strategy, get_race_predictions
from app.api.tools.race import compare_drivers, get_race_anomalies, get_race_results
from app.api.tools.reference import consult_rulebook, query_f1_database
from app.api.tools.sessions import (
    get_qualifying_results,
    get_sprint_qualifying_results,
    get_sprint_results,
)
from app.api.tools.standings import (
    get_constructor_standings,
    get_driver_standings,
    get_season_schedule,
)

# ---------------------------------------------------------------------------
# Tool registry — imported by the chat router
# ---------------------------------------------------------------------------
TOOL_LIST = [
    get_race_predictions,
    query_f1_database,
    get_race_anomalies,
    get_pit_strategy,
    get_weather_conditions,
    perform_web_search,
    get_sprint_results,
    get_sprint_qualifying_results,
    get_qualifying_results,
    compare_drivers,
    get_race_results,
    consult_rulebook,
    get_driver_standings,
    get_constructor_standings,
    get_season_schedule,
    get_power_unit_usage,
]

# Map tool name → tool object for O(1) dispatch in the agentic loop.
TOOL_MAP = {t.name: t for t in TOOL_LIST}

__all__ = ["TOOL_LIST", "TOOL_MAP"]
