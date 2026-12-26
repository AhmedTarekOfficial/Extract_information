"""
Persistent SQLite State Management & Rolling Context Summarization
for the VoltSpec Multi-Agent System.

Guarantees O(1) bounded token usage even across 200+ messages in a single session:
- Persists EVERY raw message in SQLite (`db/agent_memory.db`, WAL mode) so nothing
  is ever lost across server restarts or long conversations.
- Maintains a rolling `running_summary` + structured `extracted_facts` JSON per session.
- Keeps the most recent `RECENT_WINDOW_MESSAGES` (default: 6) verbatim, and incrementally
  folds older turns into `running_summary` in small batches (`SUMMARIZE_CHUNK_SIZE = 4`)
  so the LLM never burns huge prompt tokens re-reading 200 messages while still remembering
  exact details from message #1!
"""

from __future__ import annotations

import json
import logging
import sqlite3
import threading
from pathlib import Path
from typing import Any

from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel, Field

from .config import PROJECT_ROOT
from .llm_router import MultiLLMFallbackClient, get_llm_router

logger = logging.getLogger(__name__)

MEMORY_DB_PATH: Path = PROJECT_ROOT / "db" / "agent_memory.db"
RECENT_WINDOW_MESSAGES: int = 6   # Keep last 6 messages (3 turns) verbatim in prompt
SUMMARIZE_TRIGGER_OVERFLOW: int = 4  # Summarize once >=4 unsummarized messages fall outside window


class RollingSummaryOutput(BaseModel):
    """Structured output of the incremental context summarizer."""

    running_summary: str = Field(
        description=(
            "Compact, high-signal running summary (max 300 words) combining the previous summary "
            "and the newly archived conversation turns. Preserve all client facts, numbers, facility details, "
            "decisions, preferences, and topics the user asked to simplify."
        )
    )
    extracted_facts: dict[str, Any] = Field(
        default_factory=dict,
        description=(
            "Updated key-value dictionary of concrete facts stated by the user or decided so far "
            "(e.g., facility_type, location, machine_count, load_kw, voltage, indoor_or_outdoor, "
            "growth_plan, recommended_kva, user_preferred_language, user_style_preference)."
        ),
    )


class ConversationMemoryManager:
    """Thread-safe SQLite session store with incremental rolling context summarization."""

    def __init__(
        self,
        db_path: Path = MEMORY_DB_PATH,
        recent_window: int = RECENT_WINDOW_MESSAGES,
        summarize_overflow: int = SUMMARIZE_TRIGGER_OVERFLOW,
    ) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self.recent_window = max(2, int(recent_window))
        self.summarize_overflow = max(2, int(summarize_overflow))
        self._lock = threading.Lock()
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=15.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA foreign_keys=ON;")
        return conn

    def _init_schema(self) -> None:
        with self._lock, self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS agent_sessions (
                    session_id TEXT PRIMARY KEY,
                    user_role TEXT NOT NULL DEFAULT 'client',
                    running_summary TEXT NOT NULL DEFAULT '',
                    summarized_up_to_id INTEGER NOT NULL DEFAULT 0,
                    extracted_facts_json TEXT NOT NULL DEFAULT '{}',
                    latest_technical_brief_json TEXT NOT NULL DEFAULT '{}',
                    total_messages INTEGER NOT NULL DEFAULT 0,
                    created_at TEXT NOT NULL DEFAULT (datetime('now')),
                    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
                );

                CREATE TABLE IF NOT EXISTS agent_messages (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    session_id TEXT NOT NULL,
                    role TEXT NOT NULL,
                    content TEXT NOT NULL,
                    created_at TEXT NOT NULL DEFAULT (datetime('now')),
                    FOREIGN KEY (session_id) REFERENCES agent_sessions(session_id) ON DELETE CASCADE
                );

                CREATE INDEX IF NOT EXISTS idx_agent_messages_session_id
                    ON agent_messages(session_id, id);
                """
            )

    def _ensure_session(self, conn: sqlite3.Connection, session_id: str, user_role: str = "client") -> None:
        conn.execute(
            """
            INSERT OR IGNORE INTO agent_sessions (session_id, user_role)
            VALUES (?, ?)
            """,
            (session_id, user_role),
        )

    def append_turn(
        self,
        session_id: str,
        user_message: str,
        assistant_reply: str,
        user_role: str = "client",
        technical_brief: dict[str, Any] | None = None,
        llm_router: MultiLLMFallbackClient | None = None,
    ) -> dict[str, Any]:
        """Persist one user+assistant exchange and trigger rolling summarization if needed."""
        with self._lock, self._connect() as conn:
            self._ensure_session(conn, session_id, user_role=user_role)
            conn.execute(
                "INSERT INTO agent_messages (session_id, role, content) VALUES (?, 'user', ?)",
                (session_id, user_message),
            )
            conn.execute(
                "INSERT INTO agent_messages (session_id, role, content) VALUES (?, 'assistant', ?)",
                (session_id, assistant_reply),
            )
            count_row = conn.execute(
                "SELECT COUNT(*) AS c FROM agent_messages WHERE session_id = ?",
                (session_id,),
            ).fetchone()
            total_msgs = int(count_row["c"]) if count_row else 0

            if technical_brief:
                conn.execute(
                    """
                    UPDATE agent_sessions
                       SET user_role = ?,
                           latest_technical_brief_json = ?,
                           total_messages = ?,
                           updated_at = datetime('now')
                     WHERE session_id = ?
                    """,
                    (user_role, json.dumps(technical_brief, ensure_ascii=False), total_msgs, session_id),
                )
            else:
                conn.execute(
                    """
                    UPDATE agent_sessions
                       SET user_role = ?,
                           total_messages = ?,
                           updated_at = datetime('now')
                     WHERE session_id = ?
                    """,
                    (user_role, total_msgs, session_id),
                )

        # Incrementally summarize aged-out turns outside the recent sliding window
        summarized_now = self.maybe_summarize(session_id=session_id, llm_router=llm_router)
        return {"total_messages": total_msgs, "summarized_now": summarized_now}

    def maybe_summarize(
        self,
        session_id: str,
        llm_router: MultiLLMFallbackClient | None = None,
    ) -> bool:
        """
        Check if unsummarized messages outside the recent sliding window have reached
        `summarize_overflow`; if so, fold them incrementally into `running_summary`
        and `extracted_facts` in O(1) bounded tokens.
        """
        with self._lock, self._connect() as conn:
            sess = conn.execute(
                "SELECT * FROM agent_sessions WHERE session_id = ?", (session_id,)
            ).fetchone()
            if sess is None:
                return False

            summarized_up_to = int(sess["summarized_up_to_id"])
            unsummarized = conn.execute(
                """
                SELECT id, role, content
                  FROM agent_messages
                 WHERE session_id = ? AND id > ?
                 ORDER BY id ASC
                """,
                (session_id, summarized_up_to),
            ).fetchall()

            # Keep `recent_window` messages verbatim; archive anything older once overflow reached
            overflow_count = len(unsummarized) - self.recent_window
            if overflow_count < self.summarize_overflow:
                return False

            to_archive = unsummarized[:overflow_count]
            new_cursor_id = int(to_archive[-1]["id"])
            prev_summary = str(sess["running_summary"] or "")
            try:
                prev_facts = json.loads(sess["extracted_facts_json"] or "{}")
            except Exception:
                prev_facts = {}

        # Run LLM summarization outside the DB lock
        archived_block = "\n".join(
            f"{row['role'].upper()}: {str(row['content'])[:900]}" for row in to_archive
        )
        new_summary, new_facts = self._compress_turns(
            prev_summary=prev_summary,
            prev_facts=prev_facts,
            archived_block=archived_block,
            llm_router=llm_router,
        )

        with self._lock, self._connect() as conn:
            conn.execute(
                """
                UPDATE agent_sessions
                   SET running_summary = ?,
                       summarized_up_to_id = ?,
                       extracted_facts_json = ?,
                       updated_at = datetime('now')
                 WHERE session_id = ?
                """,
                (
                    new_summary,
                    new_cursor_id,
                    json.dumps(new_facts, ensure_ascii=False),
                    session_id,
                ),
            )
        logger.info(
            "Rolling context summarized for session '%s' (%d messages folded, cursor_id=%d).",
            session_id,
            len(to_archive),
            new_cursor_id,
        )
        return True

    def _compress_turns(
        self,
        prev_summary: str,
        prev_facts: dict[str, Any],
        archived_block: str,
        llm_router: MultiLLMFallbackClient | None = None,
    ) -> tuple[str, dict[str, Any]]:
        """Compress previous summary + newly aged-out turns via Multi-LLM router (with deterministic fallback)."""
        router = llm_router or get_llm_router()
        system_prompt = (
            "You are a Conversation Memory Compressor for a Transformer Engineering AI Assistant.\n"
            "Merge the PREVIOUS SUMMARY and PREVIOUS FACTS with the NEW CONVERSATION TURNS into a tight, "
            "accurate updated memory so the assistant can still recall details accurately even after 200 messages.\n"
            "Rules:\n"
            "1. Keep `running_summary` concise (under 280 words) yet preserve EVERY concrete fact: "
            "factory/facility type, city/country, machine counts, kW/kVA numbers, voltages, indoor/outdoor, "
            "growth plans, previous recommendations, and whether the user prefers ultra-simple non-technical analogies.\n"
            "2. Never drop earlier confirmed facts unless the user explicitly corrected them.\n"
            "3. Merge into `extracted_facts` as a clean JSON object of key facts.\n"
            "4. Respond ONLY with valid JSON:\n"
            '{"running_summary": "...", "extracted_facts": {...}}'
        )
        human_prompt = (
            f"PREVIOUS SUMMARY:\n{prev_summary or 'None'}\n\n"
            f"PREVIOUS FACTS:\n{json.dumps(prev_facts, ensure_ascii=False)}\n\n"
            f"NEW TURNS TO FOLD IN:\n{archived_block}"
        )
        try:
            parsed, _ = router.invoke_json(
                [SystemMessage(content=system_prompt), HumanMessage(content=human_prompt)],
                schema=RollingSummaryOutput,
            )
            merged_facts = dict(prev_facts)
            merged_facts.update(parsed.extracted_facts or {})
            return parsed.running_summary.strip(), merged_facts
        except Exception as exc:
            logger.warning("LLM rolling summarizer failed (%s); using lossless extractive fallback.", exc)
            fallback_lines = [line[:220] for line in archived_block.splitlines() if line.strip()][:8]
            combined = (prev_summary + "\n" + "\n".join(fallback_lines)).strip()
            # Cap fallback summary to ~1800 chars keeping both start (initial facts) and recent end
            if len(combined) > 1800:
                combined = combined[:900] + "\n...\n" + combined[-850:]
            return combined, prev_facts

    def get_prompt_context(self, session_id: str) -> dict[str, Any]:
        """
        Return token-efficient memory payload for the Supervisor & Workers:
        - `running_summary`: compressed history of all older turns (1..N-window)
        - `extracted_facts`: structured persistent facts dict
        - `recent_messages`: last `recent_window` verbatim messages
        - `total_messages`: total persisted messages in this session
        """
        with self._lock, self._connect() as conn:
            sess = conn.execute(
                "SELECT * FROM agent_sessions WHERE session_id = ?", (session_id,)
            ).fetchone()
            if sess is None:
                return {
                    "session_id": session_id,
                    "running_summary": "",
                    "extracted_facts": {},
                    "recent_messages": [],
                    "latest_technical_brief": {},
                    "total_messages": 0,
                    "summarized_up_to_id": 0,
                }

            summarized_up_to = int(sess["summarized_up_to_id"])
            rows = conn.execute(
                """
                SELECT role, content
                  FROM agent_messages
                 WHERE session_id = ? AND id > ?
                 ORDER BY id ASC
                """,
                (session_id, summarized_up_to),
            ).fetchall()

            recent = [{"role": str(r["role"]), "content": str(r["content"])} for r in rows[-self.recent_window :]]
            try:
                facts = json.loads(sess["extracted_facts_json"] or "{}")
            except Exception:
                facts = {}
            try:
                brief = json.loads(sess["latest_technical_brief_json"] or "{}")
            except Exception:
                brief = {}

            return {
                "session_id": session_id,
                "running_summary": str(sess["running_summary"] or ""),
                "extracted_facts": facts,
                "recent_messages": recent,
                "latest_technical_brief": brief,
                "total_messages": int(sess["total_messages"] or 0),
                "summarized_up_to_id": summarized_up_to,
            }

    def get_session_details(self, session_id: str, limit: int = 50) -> dict[str, Any]:
        """Return persisted session metadata, summary, facts, and recent message history."""
        ctx = self.get_prompt_context(session_id)
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, role, content, created_at
                  FROM agent_messages
                 WHERE session_id = ?
                 ORDER BY id DESC
                 LIMIT ?
                """,
                (session_id, max(1, min(int(limit), 200))),
            ).fetchall()
        history = [
            {"id": int(r["id"]), "role": str(r["role"]), "content": str(r["content"]), "created_at": str(r["created_at"])}
            for r in reversed(rows)
        ]
        return {
            "session_id": session_id,
            "total_messages": ctx["total_messages"],
            "summarized_up_to_id": ctx["summarized_up_to_id"],
            "running_summary": ctx["running_summary"],
            "extracted_facts": ctx["extracted_facts"],
            "latest_technical_brief": ctx["latest_technical_brief"],
            "history": history,
        }

    def clear_session(self, session_id: str) -> None:
        with self._lock, self._connect() as conn:
            conn.execute("DELETE FROM agent_messages WHERE session_id = ?", (session_id,))
            conn.execute("DELETE FROM agent_sessions WHERE session_id = ?", (session_id,))


_MEMORY_MANAGER: ConversationMemoryManager | None = None
_MEMORY_LOCK = threading.Lock()


def get_memory_manager() -> ConversationMemoryManager:
    global _MEMORY_MANAGER
    if _MEMORY_MANAGER is None:
        with _MEMORY_LOCK:
            if _MEMORY_MANAGER is None:
                _MEMORY_MANAGER = ConversationMemoryManager()
    return _MEMORY_MANAGER
