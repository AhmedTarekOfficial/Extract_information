"""
Typed state and structured schemas for the Supervisor + ReAct Sub-Workers Multi-Agent Graph.
"""

from __future__ import annotations

from typing import Any, Literal, TypedDict

from pydantic import BaseModel, Field

WorkerName = Literal[
    "requirements_analyst",
    "knowledge_engineer",
    "standards_researcher",
    "calculation_engineer",
    "cad_design_engineer",
]


class SubTask(BaseModel):
    """Single atomic task delegated by the Supervisor to one specialized sub-worker."""

    task_id: str = Field(description="Short unique ID such as T1, T2, T3.")
    assigned_worker: WorkerName = Field(
        description="Specialist worker best suited for this task."
    )
    objective: str = Field(
        description="Clear, specific engineering/analysis goal for this worker."
    )
    context: str = Field(
        default="",
        description="Relevant facts extracted from the user request or earlier turns.",
    )


class SupervisorPlan(BaseModel):
    """Supervisor's initial reasoning and task decomposition output."""

    reasoning: str = Field(
        description="Brief internal analysis of the user's request and what specialists are needed."
    )
    is_in_scope: bool = Field(
        default=True,
        description="False only if the user's request is completely unrelated to transformers or electrical engineering.",
    )
    off_topic_reply: str = Field(
        default="",
        description="Polite refusal & redirect if is_in_scope is False.",
    )
    user_language: str = Field(
        default="Arabic",
        description="Primary language of the user's message (e.g., 'Arabic', 'English').",
    )
    subtasks: list[SubTask] = Field(
        default_factory=list,
        description="Ordered list of focused subtasks to delegate to specialist ReAct workers.",
    )


class WorkerEvaluation(BaseModel):
    """Self-verification judgment produced by a ReAct worker before reporting to Supervisor."""

    sufficient: bool = Field(
        description="True ONLY if tool results accurately and completely satisfy the assigned task."
    )
    critique: str = Field(
        description="Why the result is sufficient or what exact gap requires another tool call."
    )


class WorkerReport(BaseModel):
    """Verified report returned by a ReAct Sub-Worker Agent to the Supervisor."""

    task_id: str
    worker_name: str
    objective: str
    summary: str
    technical_findings: list[str] = Field(default_factory=list)
    equations_and_calculations: list[str] = Field(default_factory=list)
    sources: list[str] = Field(default_factory=list)
    missing_info_gaps: list[str] = Field(
        default_factory=list,
        description="Technical info still missing from the client (Supervisor will translate into plain non-technical questions).",
    )
    confidence: Literal["high", "medium", "low"] = "medium"
    react_steps_taken: int = 0
    tools_used: list[str] = Field(default_factory=list)
    llm_used: str = ""


class SupervisorSynthesis(BaseModel):
    """Final Supervisor BI decision after reviewing all worker reports."""

    decision: Literal["final_answer", "ask_client", "redispatch"] = Field(
        description=(
            "'ask_client' if critical client details are missing and must be asked in simple non-technical language; "
            "'redispatch' if an additional specialist worker task is needed before replying; "
            "'final_answer' if enough verified information exists to give a complete answer/brief."
        )
    )
    reasoning: str = Field(
        description="Supervisor BI reasoning linking worker findings to the client's request."
    )
    client_reply: str = Field(
        description=(
            "Direct response to the user in their language (simple, warm, jargon-free when speaking to a non-technical client). "
            "If decision=='ask_client', naturally weave in at most 3 easy, everyday questions."
        )
    )
    plain_language_questions: list[str] = Field(
        default_factory=list,
        description="Up to 3 plain-language, non-technical questions for the client (NO raw jargon).",
    )
    technical_brief: dict[str, Any] = Field(
        default_factory=dict,
        description=(
            "Structured engineering brief for the company's engineer containing: "
            "confirmed_requirements, inferred_engineering_specs, calculations_and_equations, "
            "sources, risks_or_compatibility_flags, next_step."
        ),
    )
    followup_subtasks: list[SubTask] = Field(
        default_factory=list,
        description="Only populated when decision=='redispatch'.",
    )


class MultiAgentState(TypedDict, total=False):
    """Shared state passed through the LangGraph Supervisor <-> Workers graph."""

    session_id: str
    user_role: str                        # "client" (default, non-technical) or "engineer"
    user_request: str
    is_simplification_request: bool       # True when user asks "بسطلي / مش فاهم / explain simply"
    conversation_summary: str             # Rolling compressed summary of older turns (O(1) tokens)
    extracted_facts: dict[str, Any]       # Persistent structured facts across 200+ messages
    conversation_history: list[dict[str, str]]
    plan: dict[str, Any]
    pending_tasks: list[dict[str, Any]]
    worker_reports: list[dict[str, Any]]
    decision: str                         # "final_answer" | "ask_client" | "redispatch" | "off_topic" | "blocked_guardrail"
    client_reply: str
    plain_language_questions: list[str]
    technical_brief: dict[str, Any]
    guardrails: dict[str, Any]
    round_count: int
    trace_log: list[dict[str, Any]]
