"""
F1 AI — MCP Server
===================
Exposes the AI Engineer's tools (``app.api.tools.TOOL_LIST``) over the Model
Context Protocol, so Claude Desktop, Claude Code, Cursor or any MCP client
calls the same f1db / OpenF1 / FIA code the web chat does, with the same
source lines in every answer.

Usage:
  .venv/bin/python mcp_server.py    # stdio transport, local only

See the README's "MCP Server" section for client setup.
"""

import os
from pathlib import Path

from dotenv import load_dotenv
from mcp.server.fastmcp import FastMCP

from app.logging_config import setup_logging

BACKEND_DIR = Path(__file__).resolve().parent


def build_server() -> FastMCP:
    """One MCP tool per AI Engineer tool: same name, same description (f1db schema included), same function."""
    # Imported here, after `main` has pointed logging at stderr: importing the
    # tools already logs, and stdout is the protocol channel.
    from app.api.tools import TOOL_LIST

    server = FastMCP("F1 Race Engineer")
    for tool in TOOL_LIST:
        server.add_tool(tool.func, name=tool.name, description=tool.description)
    return server


def main() -> None:
    # f1db, the rulebook years and the caches use paths relative to backend/,
    # and an MCP client starts the server from its own directory.
    os.chdir(BACKEND_DIR)
    load_dotenv(BACKEND_DIR / ".env")
    setup_logging()
    build_server().run()


if __name__ == "__main__":
    main()
