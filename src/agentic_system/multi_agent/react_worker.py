"""
Self-Validating ReAct Sub-Worker Engine.

Enforces the exact workflow requested:
- A worker NEVER blindly forwards its first tool result to the Supervisor.
- Each worker runs an iterative ReAct loop:
    Thought -> Tool Action -> Observation -> Self-Verification Reflection
- If tool observations are weak, off-topic, incomplete, or miss citations/standards,
  the worker refines its query/metadata filters or switches to a complementary tool
  (e.g., RAG <-> Tavily) until it reaches a verified answer or hits MAX_REACT_STEPS.
- Always returns a structured `WorkerReport` with citations, missing client gaps,
  tools used, step count, and which fallback LLM served the run.
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from typing import Sequence

from langchain_core.messages import BaseMessage, HumanMessage, SystemMessage, ToolMessage
from langchain_core.tools import BaseTool

from .config import MAX_REACT_STEPS
from .llm_router import MultiLLMFallbackClient, get_llm_router
from .state import SubTask, WorkerReport
from src.agentic_system.mcp_server.scratchpad import SCRATCHPAD_STORE

logger = logging.getLogger(__name__)

_REPORT_JSON_INSTRUCTIONS = """
Once you have VERIFIED that your tool observations accurately and completely answer your assigned objective
(or you have exhausted the available sources and identified exact missing client details), respond with ONLY
a valid JSON object matching this schema (no extra prose outside JSON):
{
  "summary": "Concise, verified technical synthesis answering the objective.",
  "technical_findings": ["Concrete verified engineering finding 1", "..."],
  "equations_and_calculations": ["Equation or verified numeric calculation with inputs/units (if applicable)"],
  "sources": ["Book Title | Chapter | p.X-Y  OR  Web Title (URL)  OR  Deterministic Calculator"],
  "missing_info_gaps": ["Specific technical input still missing from the client, if any"],
  "confidence": "high | medium | low"
}
""".strip()


@dataclass
class WorkerSpec:
    """Configuration for a specialized ReAct Sub-Worker Agent."""

    name: str
    title: str
    expertise: str
    system_prompt: str
    tools: tuple[BaseTool, ...]
    require_tool_use: bool = True
    max_steps: int = MAX_REACT_STEPS


class ReActSubWorker:
    """Executes a single SubTask using a bounded, self-evaluating ReAct tool loop."""

    def __init__(
        self,
        spec: WorkerSpec,
        llm_router: MultiLLMFallbackClient | None = None,
    ) -> None:
        self.spec = spec
        self.llm = llm_router or get_llm_router()
        self._tool_map: dict[str, BaseTool] = {t.name: t for t in spec.tools}

    def run(
        self,
        task: SubTask,
        conversation_summary: str = "",
    ) -> tuple[WorkerReport, list[dict]]:
        """
        Execute the ReAct loop for `task`.

        Returns:
            (verified_worker_report, detailed_step_trace)
        """
        sketch_session_id = f"{task.task_id}_{self.spec.name}"
        full_system = (
            f"{self.spec.system_prompt}\n\n"
            "=== MANDATORY MCP + REACT SELF-VERIFICATION PROTOCOL ===\n"
            "1. ALL your tools are exposed uniformly via Model Context Protocol (MCP).\n"
            f"2. STRUCTURED DRAFT REASONING: For complex analysis, hypotheses, or design trade-offs, "
            f"use the MCP `reasoning_sketchpad` tool (with `session_id='{sketch_session_id}'`) to draft your "
            "thinking step-by-step, branch alternatives, or explicitly revise an earlier assumption (`is_revision=True`).\n"
            "3. EVIDENCE GROUNDING: Never guess engineering facts, standards, or numbers. Ground your findings using "
            "your domain MCP tools (`rag_search_fundamentals`, `tavily_web_search`, `transformer_engineering_calculator`).\n"
            "4. SELF-EVALUATION: NEVER forward the first tool output blindly! After every tool result, "
            "critically evaluate whether the retrieved data accurately and completely answers your objective. "
            "If weak, irrelevant, or incomplete, refine your query/filter or call another MCP tool.\n"
            "5. When you are satisfied with your verified evidence, write a concise plain-text summary of your "
            "verified findings, calculations, sources, and any missing client information (do NOT call any tool when done)."
        )

        user_prompt = (
            f"Assigned Task ID: {task.task_id}\n"
            f"Assigned Objective: {task.objective}\n"
            f"Context from Supervisor: {task.context or 'None'}\n"
        )
        if conversation_summary:
            user_prompt += f"\nConversation Context:\n{conversation_summary}\n"

        messages: list[BaseMessage] = [
            SystemMessage(content=full_system),
            HumanMessage(content=user_prompt),
        ]

        trace: list[dict] = []
        tools_used: list[str] = []
        last_model_used = ""
        steps_taken = 0
        final_raw_text = ""

        for step in range(1, self.spec.max_steps + 1):
            steps_taken = step
            ai_msg, model_used = self.llm.invoke(messages, tools=self.spec.tools)
            last_model_used = model_used
            messages.append(ai_msg)

            tool_calls = getattr(ai_msg, "tool_calls", None) or []

            # Guardrail: if worker skipped tools on step 1 when tool grounding is required
            if not tool_calls and step == 1 and self.spec.require_tool_use and self.spec.tools:
                trace.append(
                    {
                        "worker": self.spec.name,
                        "task_id": task.task_id,
                        "step": step,
                        "event": "nudge_tool_grounding",
                        "llm": model_used,
                    }
                )
                messages.append(
                    HumanMessage(
                        content=(
                            "Hold on: before finalizing your report, verify your analysis with at least one "
                            "of your tools (RAG knowledge base, Tavily web search, or engineering calculator) "
                            "so your findings are grounded in real sources or deterministic calculations."
                        )
                    )
                )
                continue

            if not tool_calls:
                # Worker has self-verified and produced its final answer
                final_raw_text = ai_msg.content if isinstance(ai_msg.content, str) else str(ai_msg.content)
                trace.append(
                    {
                        "worker": self.spec.name,
                        "task_id": task.task_id,
                        "step": step,
                        "event": "verified_final_report",
                        "llm": model_used,
                    }
                )
                break

            # Execute every requested tool call
            step_tool_summaries: list[str] = []
            for tc in tool_calls:
                t_name = tc.get("name", "")
                t_args = tc.get("args") or {}
                t_id = tc.get("id") or f"call_{step}_{t_name}"
                tool_obj = self._tool_map.get(t_name)

                if tool_obj is None:
                    obs = json.dumps({"status": "error", "message": f"Tool '{t_name}' not available to this worker."})
                else:
                    try:
                        obs = str(tool_obj.invoke(t_args))
                    except Exception as exc:
                        obs = json.dumps({"status": "error", "message": f"Tool execution error: {exc}"})
                    if t_name not in tools_used:
                        tools_used.append(t_name)

                messages.append(ToolMessage(content=obs, tool_call_id=t_id, name=t_name))
                step_tool_summaries.append(f"{t_name}({list(t_args.keys())})")
                trace.append(
                    {
                        "worker": self.spec.name,
                        "task_id": task.task_id,
                        "step": step,
                        "event": "mcp_tool_call",
                        "tool": t_name,
                        "args": t_args,
                        "obs_preview": obs[:220],
                        "llm": model_used,
                    }
                )

            # Explicit ReAct self-verification nudge after observing tool results
            has_domain_evidence = any(
                t not in {"reasoning_sketchpad", "get_reasoning_sketch"} for t in tools_used
            )
            if step < self.spec.max_steps:
                if not has_domain_evidence and self.spec.require_tool_use:
                    nudge = (
                        f"Good draft via {', '.join(step_tool_summaries)}. Now execute your domain MCP tool(s) "
                        "(RAG search, Tavily web search, or deterministic calculator) to verify your draft with real evidence."
                    )
                else:
                    nudge = (
                        f"You just observed MCP tool output(s) from {', '.join(step_tool_summaries)}. "
                        "STOP AND SELF-EVALUATE: Are these results genuinely accurate, relevant, and complete "
                        "enough to answer your assigned objective?\n"
                        "- If NO (weak relevance, missing details, no results, or needs revision): "
                        "revise your thought via `reasoning_sketchpad` or call a refined/complementary MCP tool now.\n"
                        "- If YES: do NOT call more tools; write your concise verified summary with citations and missing gaps."
                    )
                messages.append(HumanMessage(content=nudge))
            else:
                messages.append(
                    HumanMessage(
                        content=(
                            "Maximum research steps reached. Write your concise verified summary using ONLY "
                            "the observations you already gathered (no invented facts)."
                        )
                    )
                )
                final_ai, final_model = self.llm.invoke(messages, tools=None)
                last_model_used = final_model
                final_raw_text = (
                    final_ai.content if isinstance(final_ai.content, str) else str(final_ai.content)
                )

        # Clean structured JSON formatting step (NO tools bound -> avoids Groq tool-call JSON confusion)
        format_messages: list[BaseMessage] = [
            SystemMessage(
                content=(
                    "You convert a specialist worker's verified notes into a strict JSON object. "
                    "Preserve ONLY facts, equations, and sources actually present in the notes.\n\n"
                    f"{_REPORT_JSON_INSTRUCTIONS}"
                )
            ),
            HumanMessage(
                content=(
                    f"Task Objective: {task.objective}\n"
                    f"Worker Verified Notes:\n{final_raw_text}"
                )
            ),
        ]
        try:
            fmt_ai, fmt_model = self.llm.invoke(format_messages, tools=None)
            last_model_used = fmt_model
            fmt_text = fmt_ai.content if isinstance(fmt_ai.content, str) else str(fmt_ai.content)
        except Exception:
            fmt_text = final_raw_text

        report = _parse_worker_report(
            raw_text=fmt_text,
            task=task,
            worker_name=self.spec.name,
            steps_taken=steps_taken,
            tools_used=tools_used,
            llm_used=last_model_used,
        )
        # Attach any structured reasoning sketchpad entries to trace for full transparency
        sketch = SCRATCHPAD_STORE.get_sketch(session_id=sketch_session_id)
        if sketch.get("total_entries", 0) > 0:
            trace.append(
                {
                    "worker": self.spec.name,
                    "task_id": task.task_id,
                    "event": "reasoning_sketch_summary",
                    "sketch": sketch,
                }
            )

        return report, trace


def _parse_worker_report(
    raw_text: str,
    task: SubTask,
    worker_name: str,
    steps_taken: int,
    tools_used: list[str],
    llm_used: str,
) -> WorkerReport:
    """Parse raw worker JSON into a validated WorkerReport with graceful fallback."""
    from .llm_router import _extract_json_block

    cleaned = _extract_json_block(raw_text or "")
    try:
        data = json.loads(cleaned)
        return WorkerReport(
            task_id=task.task_id,
            worker_name=worker_name,
            objective=task.objective,
            summary=str(data.get("summary") or raw_text[:600]).strip(),
            technical_findings=[str(x) for x in (data.get("technical_findings") or []) if str(x).strip()],
            equations_and_calculations=[
                str(x) for x in (data.get("equations_and_calculations") or []) if str(x).strip()
            ],
            sources=[str(x) for x in (data.get("sources") or []) if str(x).strip()],
            missing_info_gaps=[str(x) for x in (data.get("missing_info_gaps") or []) if str(x).strip()],
            confidence=data.get("confidence") if data.get("confidence") in ("high", "medium", "low") else "medium",
            react_steps_taken=steps_taken,
            tools_used=tools_used,
            llm_used=llm_used,
        )
    except Exception:
        logger.warning("Worker %s returned non-JSON text; wrapping safely.", worker_name)
        return WorkerReport(
            task_id=task.task_id,
            worker_name=worker_name,
            objective=task.objective,
            summary=(raw_text or "No output returned.").strip()[:1200],
            technical_findings=[],
            equations_and_calculations=[],
            sources=[],
            missing_info_gaps=[],
            confidence="low",
            react_steps_taken=steps_taken,
            tools_used=tools_used,
            llm_used=llm_used,
        )
