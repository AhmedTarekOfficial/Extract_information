"""
Unified Model Context Protocol (MCP v2) Package for VoltSpec Multi-Agent System.

Exposes:
- `mcp_server`        : Official MCP v2 server (`voltspec-engineering-mcp`) providing
                        `reasoning_sketchpad` (Sequential Thinking / Draft Sketch),
                        `get_reasoning_sketch`, `rag_search_fundamentals`, `rag_list_topics`,
                        `tavily_web_search`, and `transformer_engineering_calculator`.
- `MCPClientManager`  : Unified MCP client + LangChain StructuredTool adapter.
- `get_mcp_client`    : Cached singleton client used by all agents.
- `SCRATCHPAD_STORE`  : Per-session reasoning scratchpad store.
"""

from .client import ExternalMCPServerConfig, MCPClientManager, get_mcp_client
from .scratchpad import SCRATCHPAD_STORE, ReasoningScratchpadStore
from .server import mcp_server

__all__ = [
    "ExternalMCPServerConfig",
    "MCPClientManager",
    "ReasoningScratchpadStore",
    "SCRATCHPAD_STORE",
    "get_mcp_client",
    "mcp_server",
]
