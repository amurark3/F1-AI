"""Tests for mcp_server: the AI Engineer's tools over the Model Context Protocol.

The server must advertise exactly the chat agent's tools, under the same names
and descriptions, and call the same functions, so an MCP client and the web chat
cannot drift apart. `main` must keep stdout free for the protocol.
"""

from __future__ import annotations

import asyncio
import os
from typing import TYPE_CHECKING

from app.api.tools import TOOL_LIST
import mcp_server

if TYPE_CHECKING:
    from pathlib import Path

    import pytest


def test_server_lists_every_ai_engineer_tool_with_its_description() -> None:
    listed = asyncio.run(mcp_server.build_server().list_tools())

    assert [t.name for t in listed] == [t.name for t in TOOL_LIST]
    assert [t.description for t in listed] == [t.description for t in TOOL_LIST]
    sql = next(t for t in listed if t.name == "query_f1_database")
    assert "SCHEMA:" in sql.description
    assert sql.inputSchema["required"] == ["sql"]


def test_calling_a_tool_runs_the_ai_engineer_function(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        "app.api.tools.predictions.get_cached_race_prediction",
        lambda _year, _round: None,
    )

    content, _structured = asyncio.run(
        mcp_server.build_server().call_tool("get_race_predictions", {"year": 2027, "round_num": 1}),
    )

    assert content[0].text.startswith("No prediction is stored for 2027 Round 1 yet.")


def test_main_runs_from_backend_with_logging_set_up(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    calls: list[str] = []
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(mcp_server, "load_dotenv", lambda path: calls.append(f"env {path}"))
    monkeypatch.setattr(mcp_server, "setup_logging", lambda: calls.append(f"logging in {os.getcwd()}"))
    monkeypatch.setattr(mcp_server.FastMCP, "run", lambda _self: calls.append("run"))

    mcp_server.main()

    backend = mcp_server.BACKEND_DIR
    assert calls == [f"env {backend / '.env'}", f"logging in {backend}", "run"]
