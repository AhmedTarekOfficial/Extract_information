"""
Unified MCP Tool Accessor for the Multi-Agent System.

All tools are hosted on the official MCP v2 server (`src.agentic_system.mcp_server.server`)
and discovered/invoked uniformly through `get_mcp_client()` so there is a single
protocol and zero duplicated tool implementations.
"""

from __future__ import annotations

from typing import Sequence

from langchain_core.tools import BaseTool

from src.agentic_system.mcp_server import get_mcp_client


def get_mcp_tools(names: Sequence[str] | None = None) -> tuple[BaseTool, ...]:
    """Return LangChain StructuredTools backed uniformly by MCP."""
    return get_mcp_client().get_langchain_tools(names=names)
