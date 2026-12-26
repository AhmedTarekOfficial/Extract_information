"""
Reasoning Scratchpad / Sequential Thinking Sketch Engine for MCP.

Implements structured step-by-step draft reasoning (combining Anthropic's
Sequential Thinking MCP pattern with Sketch-of-Thought engineering drafts):
- Allows an LLM agent to write intermediate reasoning drafts before calling tools
  or producing final engineering outputs.
- Supports dynamic thought-count adjustment, explicit revision of earlier thoughts
  (`is_revision=True, revises_thought=k`), and alternative design branching
  (`branch_id="dry_type"` vs `branch_id="oil_onan"`).
- Maintains thread-safe, per-session scratchpads that can be read back for verification
  and audit tracing without leaking raw internal scratchwork to non-technical clients.
"""

from __future__ import annotations

import threading
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from typing import Any


@dataclass
class ThoughtEntry:
    thought_number: int
    total_thoughts: int
    stage: str
    thought: str
    next_thought_needed: bool
    is_revision: bool = False
    revises_thought: int | None = None
    branch_id: str | None = None
    branch_from_thought: int | None = None
    timestamp: str = field(
        default_factory=lambda: datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    )


class ReasoningScratchpadStore:
    """Thread-safe store of structured reasoning sketches keyed by session_id."""

    def __init__(self, max_sessions: int = 200) -> None:
        self._lock = threading.Lock()
        self._sessions: dict[str, list[ThoughtEntry]] = {}
        self._max_sessions = max_sessions

    def record_thought(
        self,
        thought: str,
        thought_number: int,
        total_thoughts: int,
        next_thought_needed: bool,
        stage: str = "draft_sketch",
        session_id: str = "default",
        is_revision: bool = False,
        revises_thought: int | None = None,
        branch_id: str | None = None,
        branch_from_thought: int | None = None,
    ) -> dict[str, Any]:
        """Append a structured reasoning step or revision/branch to the session scratchpad."""
        clean_thought = (thought or "").strip()
        if not clean_thought:
            return {"status": "error", "message": "thought cannot be empty."}

        t_num = max(1, int(thought_number))
        t_total = max(t_num, int(total_thoughts))
        valid_stages = {"problem_framing", "draft_sketch", "verification", "revision", "synthesis"}
        norm_stage = stage.strip().lower() if stage and stage.strip().lower() in valid_stages else "draft_sketch"

        entry = ThoughtEntry(
            thought_number=t_num,
            total_thoughts=t_total,
            stage=norm_stage,
            thought=clean_thought,
            next_thought_needed=bool(next_thought_needed),
            is_revision=bool(is_revision),
            revises_thought=int(revises_thought) if revises_thought is not None else None,
            branch_id=branch_id.strip() if branch_id and branch_id.strip() else None,
            branch_from_thought=int(branch_from_thought) if branch_from_thought is not None else None,
        )

        with self._lock:
            if session_id not in self._sessions and len(self._sessions) >= self._max_sessions:
                oldest = next(iter(self._sessions))
                self._sessions.pop(oldest, None)
            history = self._sessions.setdefault(session_id, [])
            history.append(entry)
            branches = sorted({e.branch_id for e in history if e.branch_id})
            revisions = sum(1 for e in history if e.is_revision)
            history_len = len(history)

        return {
            "status": "recorded",
            "session_id": session_id,
            "thought_number": entry.thought_number,
            "total_thoughts": entry.total_thoughts,
            "stage": entry.stage,
            "next_thought_needed": entry.next_thought_needed,
            "is_revision": entry.is_revision,
            "revises_thought": entry.revises_thought,
            "branch_id": entry.branch_id,
            "thought_history_length": history_len,
            "revisions_count": revisions,
            "active_branches": branches,
            "guidance": (
                "Continue with the next reasoning step or verify your draft using RAG / Tavily / Calculator."
                if entry.next_thought_needed
                else "Draft reasoning complete. Proceed to produce your verified output."
            ),
        }

    def get_sketch(self, session_id: str = "default") -> dict[str, Any]:
        """Return the complete reasoning sketch history for `session_id`."""
        with self._lock:
            entries = list(self._sessions.get(session_id, []))
        return {
            "session_id": session_id,
            "total_entries": len(entries),
            "branches": sorted({e.branch_id for e in entries if e.branch_id}),
            "thoughts": [asdict(e) for e in entries],
        }

    def clear_sketch(self, session_id: str = "default") -> None:
        with self._lock:
            self._sessions.pop(session_id, None)


# Singleton scratchpad store shared by the MCP server
SCRATCHPAD_STORE = ReasoningScratchpadStore()
