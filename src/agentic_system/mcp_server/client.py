"""
Unified MCP Client & LangChain Tool Adapter (`MCPClientManager`).

Provides ONE standardized MCP interface for every agent in the Multi-Agent System:
- Discovers tools dynamically via the official MCP `list_tools()` protocol.
- Executes tools uniformly via MCP `call_tool(name, arguments)` — supporting BOTH:
    1. In-process `MCPServer` dispatch (zero subprocess overhead for our built-in
       `voltspec-engineering-mcp` server, 100% identical MCP tool schemas & envelopes).
    2. External MCP servers over official `stdio` transport (`mcp.ClientSession` +
       `stdio_client`), so plugging in any third-party MCP server (ERP, CAD, BOM,
       GitHub, PostgreSQL, etc.) requires zero changes to agent code!
- Wraps every discovered MCP tool into a typed LangChain `StructuredTool` built
  directly from the MCP tool's JSON `inputSchema`.
"""

from __future__ import annotations

import asyncio
import json
import logging
import threading
from dataclasses import dataclass, field
from functools import lru_cache
from typing import Any, Optional, Sequence

from langchain_core.tools import BaseTool, StructuredTool
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from pydantic import BaseModel, Field, create_model

from .server import mcp_server as BUILTIN_MCP_SERVER

logger = logging.getLogger(__name__)

_JSON_TYPE_MAP: dict[str, Any] = {
    "string": str,
    "integer": int,
    "number": float,
    "boolean": bool,
    "array": list[Any],
    "object": dict[str, Any],
}


@dataclass(frozen=True)
class ExternalMCPServerConfig:
    """Connection config for plugging in any external stdio MCP server."""

    name: str
    command: str
    args: tuple[str, ...] = field(default_factory=tuple)
    env: dict[str, str] | None = None


def _run_async(coro):
    """Run an async MCP coroutine safely whether or not an event loop is already running."""
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return asyncio.run(coro)

    # Inside FastAPI/uvicorn's running event loop, execute in a clean worker thread
    result_box: dict[str, Any] = {}
    err_box: dict[str, BaseException] = {}

    def _runner() -> None:
        try:
            result_box["value"] = asyncio.run(coro)
        except BaseException as exc:
            err_box["error"] = exc

    t = threading.Thread(target=_runner, daemon=True)
    t.start()
    t.join()
    if "error" in err_box:
        raise err_box["error"]
    return result_box.get("value")


def _extract_mcp_result_text(call_result: Any) -> str:
    """Normalize MCP `CallToolResult` / content blocks into a single clean string."""
    # MCPServer.call_tool may return a tuple (content_blocks, structured_dict) or CallToolResult
    if isinstance(call_result, tuple) and call_result:
        blocks = call_result[0]
    elif hasattr(call_result, "content"):
        blocks = call_result.content
    elif isinstance(call_result, list):
        blocks = call_result
    else:
        return str(call_result)

    texts: list[str] = []
    for block in blocks:
        if hasattr(block, "text") and block.text is not None:
            texts.append(str(block.text))
        elif isinstance(block, dict) and "text" in block:
            texts.append(str(block["text"]))
        else:
            texts.append(str(block))
    return "\n".join(texts).strip()


def _schema_to_pydantic_model(tool_name: str, input_schema: dict[str, Any]) -> type[BaseModel]:
    """Convert an MCP JSON Schema `inputSchema` into a Pydantic BaseModel for LangChain."""
    props = input_schema.get("properties") or {}
    required = set(input_schema.get("required") or [])
    fields: dict[str, Any] = {}

    for prop_name, prop_def in props.items():
        desc = prop_def.get("description") or ""
        # Handle JSON Schema `anyOf: [{"type": "string"}, {"type": "null"}]`
        raw_type = prop_def.get("type")
        is_nullable = False
        if not raw_type and "anyOf" in prop_def:
            types = [opt.get("type") for opt in prop_def["anyOf"] if isinstance(opt, dict)]
            is_nullable = "null" in types
            non_null = [t for t in types if t and t != "null"]
            raw_type = non_null[0] if non_null else "string"

        py_type = _JSON_TYPE_MAP.get(str(raw_type), Any)
        if prop_name in required and not is_nullable:
            fields[prop_name] = (py_type, Field(..., description=desc))
        else:
            default = prop_def.get("default", None)
            fields[prop_name] = (Optional[py_type], Field(default=default, description=desc))

    model_name = f"MCP_{tool_name}_Args"
    return create_model(model_name, **fields)


class MCPClientManager:
    """
    Unified MCP tool registry and invocation bridge used by all agents.
    Connects to the built-in `voltspec-engineering-mcp` server plus any optional
    external stdio MCP servers.
    """

    def __init__(
        self,
        external_servers: Sequence[ExternalMCPServerConfig] = (),
        use_stdio_for_builtin: bool = False,
    ) -> None:
        self._builtin_server = BUILTIN_MCP_SERVER
        self._external_servers = list(external_servers)
        self._use_stdio_for_builtin = use_stdio_for_builtin
        self._tool_cache: dict[str, StructuredTool] | None = None
        self._tool_origins: dict[str, str] = {}

    async def _call_stdio_server(
        self,
        cfg: ExternalMCPServerConfig,
        tool_name: str,
        arguments: dict[str, Any],
    ) -> str:
        params = StdioServerParameters(command=cfg.command, args=list(cfg.args), env=cfg.env)
        async with stdio_client(params) as (read, write):
            async with ClientSession(read, write) as session:
                await session.initialize()
                res = await session.call_tool(tool_name, arguments=arguments)
                return _extract_mcp_result_text(res)

    async def _list_stdio_server_tools(self, cfg: ExternalMCPServerConfig) -> list[Any]:
        params = StdioServerParameters(command=cfg.command, args=list(cfg.args), env=cfg.env)
        async with stdio_client(params) as (read, write):
            async with ClientSession(read, write) as session:
                await session.initialize()
                listed = await session.list_tools()
                return list(listed.tools)

    def call_tool(self, tool_name: str, arguments: dict[str, Any] | None = None) -> str:
        """Invoke any registered MCP tool uniformly by name through MCP protocol."""
        clean_args = {k: v for k, v in (arguments or {}).items() if v is not None}
        origin = self._tool_origins.get(tool_name, self._builtin_server.name)

        raw_text: str | None = None
        for cfg in self._external_servers:
            if cfg.name == origin:
                raw_text = _run_async(self._call_stdio_server(cfg, tool_name, clean_args))
                break

        if raw_text is None:
            if self._use_stdio_for_builtin:
                import sys

                builtin_cfg = ExternalMCPServerConfig(
                    name=self._builtin_server.name,
                    command=sys.executable,
                    args=("-m", "src.agentic_system.mcp_server.server"),
                )
                raw_text = _run_async(self._call_stdio_server(builtin_cfg, tool_name, clean_args))
            else:
                res = _run_async(self._builtin_server.call_tool(tool_name, clean_args))
                raw_text = _extract_mcp_result_text(res)

        # Indirect Prompt Injection & Secret Redaction Guardrail on MCP tool outputs
        from src.agentic_system.multi_agent.guardrails import sanitize_tool_output

        return sanitize_tool_output(tool_name, raw_text)

    def discover_tools(self, refresh: bool = False) -> dict[str, StructuredTool]:
        """Discover all tools from built-in and external MCP servers and wrap as LangChain tools."""
        if self._tool_cache is not None and not refresh:
            return dict(self._tool_cache)

        discovered: dict[str, StructuredTool] = {}
        self._tool_origins.clear()

        def _register_tool(server_name: str, mcp_tool: Any) -> None:
            t_name = mcp_tool.name
            t_desc = (mcp_tool.description or f"MCP tool '{t_name}' from {server_name}").strip()
            schema = (
                getattr(mcp_tool, "input_schema", None)
                or getattr(mcp_tool, "inputSchema", None)
                or {"type": "object", "properties": {}}
            )
            args_model = _schema_to_pydantic_model(t_name, schema)
            self._tool_origins[t_name] = server_name

            def _invoke_wrapper(**kwargs: Any) -> str:
                return self.call_tool(t_name, kwargs)

            discovered[t_name] = StructuredTool.from_function(
                func=_invoke_wrapper,
                name=t_name,
                description=t_desc,
                args_schema=args_model,
            )

        # 1. Discover from built-in VoltSpec Engineering MCP server
        builtin_tools = _run_async(self._builtin_server.list_tools())
        for mt in builtin_tools:
            _register_tool(self._builtin_server.name, mt)

        # 2. Discover from any configured external stdio MCP servers
        for cfg in self._external_servers:
            try:
                ext_tools = _run_async(self._list_stdio_server_tools(cfg))
                for mt in ext_tools:
                    _register_tool(cfg.name, mt)
            except Exception as exc:
                logger.warning("Failed to discover tools from external MCP server '%s': %s", cfg.name, exc)

        self._tool_cache = discovered
        return dict(discovered)

    def get_langchain_tools(self, names: Sequence[str] | None = None) -> tuple[BaseTool, ...]:
        """Return LangChain StructuredTools for the requested MCP tool names (or all)."""
        all_tools = self.discover_tools()
        if names is None:
            return tuple(all_tools.values())
        selected: list[BaseTool] = []
        for n in names:
            if n in all_tools:
                selected.append(all_tools[n])
            else:
                logger.warning("Requested MCP tool '%s' was not found on any MCP server.", n)
        return tuple(selected)

    def list_tool_metadata(self) -> list[dict[str, str]]:
        """Return tool names, server origins, and short descriptions for health/diagnostics."""
        tools = self.discover_tools()
        return [
            {
                "name": name,
                "server": self._tool_origins.get(name, self._builtin_server.name),
                "description": (tool.description or "").splitlines()[0][:140],
            }
            for name, tool in tools.items()
        ]


@lru_cache(maxsize=1)
def get_mcp_client() -> MCPClientManager:
    """Return a cached singleton MCPClientManager shared by all agents."""
    return MCPClientManager()
