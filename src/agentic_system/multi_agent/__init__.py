"""
Modular Supervisor + ReAct Sub-Workers Multi-Agent System for Transformer
Manufacturing Automation.

Modules:
- `config.py`        : API keys, verified Groq + Gemini fallback chain, loop limits.
- `llm_router.py`    : Resilient Multi-LLM failover client (Groq -> Gemini).
- `state.py`         : Typed LangGraph state & Pydantic plan/worker/synthesis schemas.
- `tools.py`         : ChromaDB `fundamentals` RAG, Tavily web search, deterministic calculator.
- `react_worker.py`  : Self-validating ReAct tool loop (Think -> Tool -> Observe -> Evaluate).
- `workers.py`       : 4 specialist workers (requirements, knowledge RAG, standards, calculation).
- `supervisor.py`    : BI Supervisor (reasoning, decomposition, plain-language <-> technical translation).
- `graph.py`         : LangGraph StateGraph orchestrator & session runner.
"""

from .config import get_llm_fallback_chain
from .graph import clear_session, get_multi_agent_graph, get_session, run_multi_agent
from .guardrails import apply_output_guardrails, check_input_guardrails, sanitize_tool_output
from .llm_router import MultiLLMFallbackClient, get_llm_router
from .memory import ConversationMemoryManager, get_memory_manager

__all__ = [
    "ConversationMemoryManager",
    "MultiLLMFallbackClient",
    "apply_output_guardrails",
    "check_input_guardrails",
    "clear_session",
    "get_llm_fallback_chain",
    "get_llm_router",
    "get_memory_manager",
    "get_multi_agent_graph",
    "get_session",
    "run_multi_agent",
    "sanitize_tool_output",
]
