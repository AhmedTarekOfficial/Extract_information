"""
Routes: Multi-Agent Transformer Manufacturing Assistant (`/agent`).

Exposes the LangGraph Supervisor + ReAct Sub-Workers system over FastAPI:
- POST   /agent/chat                  — Run one conversation turn (client or engineer)
- GET    /agent/sessions/{session_id} — Inspect conversation history & latest technical brief
- DELETE /agent/sessions/{session_id} — Reset a session
- GET    /agent/health                — Report LLM fallback chain, Tavily & ChromaDB status
"""

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from src.agentic_system.knowledge.Retrival import FundamentalsVectorStore
from src.agentic_system.mcp_server import SCRATCHPAD_STORE, get_mcp_client
from src.agentic_system.multi_agent import (
    clear_session,
    get_llm_fallback_chain,
    get_session,
    run_multi_agent,
)
from src.agentic_system.multi_agent.config import get_tavily_api_key


class AgentChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=6000)
    session_id: str = Field(default="default", min_length=1, max_length=120)
    user_role: Literal["client", "engineer"] = Field(default="client")


class AgentRoutes:
    """Supervisor + ReAct Sub-Workers API — /agent"""

    router = APIRouter(prefix="/agent", tags=["Multi-Agent AI Assistant"])

    @router.get("/health", summary="Check Multi-Agent LLM fallback chain, MCP tools, Tavily & RAG readiness")
    async def agent_health():
        chain = [c.label for c in get_llm_fallback_chain()]
        try:
            rag_count = FundamentalsVectorStore().count()
        except Exception:
            rag_count = 0
        mcp_tools = get_mcp_client().list_tool_metadata()
        return {
            "status": "ok" if chain else "degraded",
            "llm_fallback_chain": chain,
            "mcp_server": "voltspec-engineering-mcp",
            "mcp_tools_count": len(mcp_tools),
            "mcp_tools": mcp_tools,
            "guardrails": {
                "input_prompt_injection": "deterministic_rules + groq:meta-llama/llama-prompt-guard-2-86m",
                "input_hv_safety_gate": True,
                "input_secret_pii_redaction": True,
                "tool_indirect_injection_sanitizer": True,
                "output_secret_and_prompt_leak_blocker": True,
                "output_engineer_signoff_enforcer": True,
                "output_client_jargon_audit": True,
            },
            "tavily_configured": bool(get_tavily_api_key()),
            "rag_collection": "fundamentals",
            "rag_records": rag_count,
        }

    @router.post("/chat", summary="Send a message to the Transformer Multi-Agent Supervisor")
    def agent_chat(payload: AgentChatRequest):
        try:
            return run_multi_agent(
                message=payload.message,
                session_id=payload.session_id,
                user_role=payload.user_role,
            )
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Multi-agent execution error: {exc}") from exc

    @router.get("/sessions/{session_id}", summary="Get conversation history and latest technical brief")
    async def agent_session(session_id: str):
        return get_session(session_id)

    @router.get("/sessions/{session_id}/sketch", summary="Inspect MCP Reasoning Scratchpad drafts for a session")
    async def agent_session_sketch(session_id: str):
        return SCRATCHPAD_STORE.get_sketch(session_id=f"{session_id}:supervisor")

    @router.delete("/sessions/{session_id}", summary="Clear a conversation session")
    async def delete_agent_session(session_id: str):
        clear_session(session_id)
        SCRATCHPAD_STORE.clear_sketch(session_id=f"{session_id}:supervisor")
        return {"cleared": session_id}
