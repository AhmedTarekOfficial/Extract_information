"""
LangGraph Multi-Agent Orchestration Graph (`Supervisor <-> ReAct Sub-Workers`).

Flow:
    START
      └─> supervisor_plan (Reasoning + Scope Check + Task Decomposition)
            ├─ [off_topic] ──> END
            └─ [dispatch]  ──> dispatch_workers (Parallel/Concurrent ReAct Sub-Workers with Self-Verification)
                                 └─> supervisor_synthesize (BI Review + Plain-Language Translation)
                                       ├─ [redispatch] ──> dispatch_workers (bounded loop)
                                       └─ [ask_client | final_answer] ──> END
"""

from __future__ import annotations

import logging
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Any

from langgraph.graph import END, START, StateGraph

from .guardrails import apply_output_guardrails, check_input_guardrails
from .llm_router import MultiLLMFallbackClient, get_llm_router
from .memory import get_memory_manager
from .state import MultiAgentState, SubTask
from .supervisor import (
    build_memory_context_block,
    supervisor_plan_node,
    supervisor_synthesize_node,
)
from .workers import build_workers

logger = logging.getLogger(__name__)


def _dispatch_workers_node(
    state: MultiAgentState,
    llm_router: MultiLLMFallbackClient | None = None,
) -> dict:
    """
    Execute all pending SubTasks concurrently using their assigned ReAct Sub-Workers.
    Each worker runs its own Think -> Tool -> Observe -> Self-Evaluate loop.
    """
    router = llm_router or get_llm_router()
    workers = build_workers(llm_router=router)
    pending = state.get("pending_tasks") or []
    conv_summary = build_memory_context_block(state)

    existing_reports = list(state.get("worker_reports") or [])
    trace_entries = list(state.get("trace_log") or [])

    def _run_one(task_dict: dict) -> tuple[dict, list[dict]]:
        task = SubTask.model_validate(task_dict)
        worker = workers.get(task.assigned_worker) or workers["knowledge_engineer"]
        logger.info("Dispatching %s -> %s: %s", task.task_id, worker.spec.name, task.objective[:90])
        report, w_trace = worker.run(task=task, conversation_summary=conv_summary)
        return report.model_dump(), w_trace

    # Execute assigned subtasks sequentially to stay safely within Groq's TPM limits
    # while keeping each worker's ReAct tool loop fast and deterministic.
    new_reports: list[dict] = []
    for td in pending:
        try:
            rep, w_trace = _run_one(td)
            new_reports.append(rep)
            trace_entries.extend(w_trace)
        except Exception as exc:
            tid = td.get("task_id", "")
            logger.exception("Worker task %s failed: %s", tid, exc)
            new_reports.append(
                {
                    "task_id": tid,
                    "worker_name": td.get("assigned_worker", "unknown"),
                    "objective": td.get("objective", ""),
                    "summary": f"Worker execution failed: {exc}",
                    "technical_findings": [],
                    "equations_and_calculations": [],
                    "sources": [],
                    "missing_info_gaps": [],
                    "confidence": "low",
                    "react_steps_taken": 0,
                    "tools_used": [],
                    "llm_used": "",
                }
            )

    # Sort reports deterministically by task_id
    new_reports.sort(key=lambda r: str(r.get("task_id", "")))
    return {
        "worker_reports": existing_reports + new_reports,
        "pending_tasks": [],
        "trace_log": trace_entries,
    }


def _input_guardrail_node(state: MultiAgentState) -> dict:
    """First graph node: runs Input Guardrails BEFORE any Supervisor or Worker LLM call."""
    raw_msg = state.get("user_request", "")
    res = check_input_guardrails(raw_msg, use_model_classifier=True)
    trace_entries = list(state.get("trace_log") or [])
    trace_entries.append({"node": "input_guardrail", **res.to_dict()})

    guard_meta = dict(state.get("guardrails") or {})
    guard_meta["input"] = res.to_dict()

    if not res.allowed:
        return {
            "decision": "blocked_guardrail",
            "client_reply": res.block_reply,
            "plain_language_questions": [],
            "technical_brief": {},
            "guardrails": guard_meta,
            "trace_log": trace_entries,
        }

    return {
        "user_request": res.sanitized_text,
        "guardrails": guard_meta,
        "trace_log": trace_entries,
    }


def _output_guardrail_node(state: MultiAgentState) -> dict:
    """Final graph node: validates and sanitizes output BEFORE returning to the user."""
    clean_reply, clean_qs, clean_brief, res = apply_output_guardrails(
        reply=state.get("client_reply", ""),
        decision=state.get("decision", "final_answer"),
        user_role=state.get("user_role", "client"),
        clarification_questions=list(state.get("plain_language_questions") or []),
        technical_brief=dict(state.get("technical_brief") or {}),
    )
    trace_entries = list(state.get("trace_log") or [])
    trace_entries.append({"node": "output_guardrail", **res.to_dict()})

    guard_meta = dict(state.get("guardrails") or {})
    guard_meta["output"] = res.to_dict()

    return {
        "client_reply": clean_reply,
        "plain_language_questions": clean_qs,
        "technical_brief": clean_brief,
        "guardrails": guard_meta,
        "trace_log": trace_entries,
    }


def _route_after_input_guardrail(state: MultiAgentState) -> str:
    if state.get("decision") == "blocked_guardrail":
        return END
    return "supervisor_plan"


def _route_after_plan(state: MultiAgentState) -> str:
    if state.get("decision") in {"off_topic", "final_answer"} and state.get("client_reply"):
        return "output_guardrail"
    # Fast-path for direct simplification or pure memory recall when no worker tasks are needed
    if not (state.get("pending_tasks") or []):
        return "supervisor_synthesize"
    return "dispatch_workers"


def _route_after_synthesize(state: MultiAgentState) -> str:
    if state.get("decision") == "redispatch" and state.get("pending_tasks"):
        return "dispatch_workers"
    return "output_guardrail"


def build_multi_agent_graph(llm_router: MultiLLMFallbackClient | None = None):
    """Compile the LangGraph Guardrails + Supervisor + ReAct Workers workflow."""
    router = llm_router or get_llm_router()
    builder = StateGraph(MultiAgentState)

    builder.add_node("input_guardrail", _input_guardrail_node)
    builder.add_node("supervisor_plan", lambda s: supervisor_plan_node(s, llm_router=router))
    builder.add_node("dispatch_workers", lambda s: _dispatch_workers_node(s, llm_router=router))
    builder.add_node("supervisor_synthesize", lambda s: supervisor_synthesize_node(s, llm_router=router))
    builder.add_node("output_guardrail", _output_guardrail_node)

    builder.add_edge(START, "input_guardrail")
    builder.add_conditional_edges(
        "input_guardrail",
        _route_after_input_guardrail,
        {"supervisor_plan": "supervisor_plan", END: END},
    )
    builder.add_conditional_edges(
        "supervisor_plan",
        _route_after_plan,
        {
            "dispatch_workers": "dispatch_workers",
            "supervisor_synthesize": "supervisor_synthesize",
            "output_guardrail": "output_guardrail",
        },
    )
    builder.add_edge("dispatch_workers", "supervisor_synthesize")
    builder.add_conditional_edges(
        "supervisor_synthesize",
        _route_after_synthesize,
        {"dispatch_workers": "dispatch_workers", "output_guardrail": "output_guardrail"},
    )
    builder.add_edge("output_guardrail", END)
    return builder.compile()


_COMPILED_GRAPH = None


def get_multi_agent_graph():
    global _COMPILED_GRAPH
    if _COMPILED_GRAPH is None:
        _COMPILED_GRAPH = build_multi_agent_graph()
    return _COMPILED_GRAPH


def get_session(session_id: str) -> dict[str, Any]:
    return get_memory_manager().get_session_details(session_id)


def clear_session(session_id: str) -> None:
    get_memory_manager().clear_session(session_id)


def run_multi_agent(
    message: str,
    session_id: str = "default",
    user_role: str = "client",
) -> dict[str, Any]:
    """
    Execute one full turn of the Guardrailed Supervisor + ReAct Sub-Workers Multi-Agent System
    with persistent SQLite memory & rolling context summarization (scales to 200+ turns in O(1) tokens).
    """
    mem = get_memory_manager()
    mem_ctx = mem.get_prompt_context(session_id)

    initial_state: MultiAgentState = {
        "session_id": session_id,
        "user_role": user_role,
        "user_request": message.strip(),
        "is_simplification_request": False,
        "conversation_summary": mem_ctx["running_summary"],
        "extracted_facts": mem_ctx["extracted_facts"],
        "conversation_history": mem_ctx["recent_messages"],
        "worker_reports": [],
        "pending_tasks": [],
        "round_count": 0,
        "trace_log": [],
    }

    graph = get_multi_agent_graph()
    result: dict[str, Any] = graph.invoke(initial_state)

    reply = result.get("client_reply", "")
    decision = result.get("decision", "final_answer")
    questions = result.get("plain_language_questions") or []
    brief = result.get("technical_brief") or {}

    # Persist turn in SQLite & run incremental rolling context summarization if window overflowed
    mem_update = {"total_messages": mem_ctx["total_messages"], "summarized_now": False}
    if decision != "blocked_guardrail":
        sanitized_user_msg = result.get("user_request", message.strip())
        mem_update = mem.append_turn(
            session_id=session_id,
            user_message=sanitized_user_msg,
            assistant_reply=reply,
            user_role=user_role,
            technical_brief=brief if brief else None,
        )

    latest_ctx = mem.get_prompt_context(session_id)

    status_map = {
        "ask_client": "needs_clarification",
        "final_answer": "completed",
        "off_topic": "off_topic",
        "blocked_guardrail": "blocked_by_guardrail",
    }

    return {
        "session_id": session_id,
        "status": status_map.get(decision, "completed"),
        "decision": decision,
        "reply": reply,
        "clarification_questions": questions,
        "technical_brief": brief,
        "guardrails": result.get("guardrails") or {},
        "memory": {
            "total_messages": latest_ctx["total_messages"],
            "has_running_summary": bool(latest_ctx["running_summary"]),
            "summarized_now": mem_update.get("summarized_now", False),
            "extracted_facts_count": len(latest_ctx["extracted_facts"]),
        },
        "plan": result.get("plan") or {},
        "worker_reports": result.get("worker_reports") or [],
        "trace_log": result.get("trace_log") or [],
    }
