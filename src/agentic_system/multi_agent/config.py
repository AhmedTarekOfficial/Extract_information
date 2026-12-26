"""
Configuration for the VoltSpec Transformer Manufacturing Multi-Agent System.
Loads API keys and model fallback chain from `.env`.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

PROJECT_ROOT: Path = Path(__file__).resolve().parents[3]
load_dotenv(PROJECT_ROOT / ".env")

GROQ_BASE_URL: str = "https://api.groq.com/openai/v1"
GEMINI_OPENAI_BASE_URL: str = "https://generativelanguage.googleapis.com/v1beta/openai/"
TAVILY_SEARCH_URL: str = "https://api.tavily.com/search"

MAX_REACT_STEPS: int = 4           # Max Thought->Tool->Observe->Evaluate cycles per worker
MAX_SUPERVISOR_ROUNDS: int = 2     # Max Supervisor re-dispatch rounds per user turn
LLM_TIMEOUT_SECONDS: float = 25.0  # Per-model timeout before failing over to next LLM


@dataclass(frozen=True)
class ModelCandidate:
    """Single LLM provider+model entry in the multi-LLM fallback chain."""

    provider: str
    model: str
    base_url: str
    api_key_env: str
    temperature: float = 0.25
    max_tokens: int = 2048

    @property
    def api_key(self) -> str | None:
        val = os.getenv(self.api_key_env, "").strip()
        if not val and self.api_key_env == "GEMINI_API_KEY":
            val = os.getenv("GOOGLE_API_KEY", "").strip()
        return val or None

    @property
    def label(self) -> str:
        return f"{self.provider}:{self.model}"


def get_llm_fallback_chain() -> list[ModelCandidate]:
    """
    Return the ordered list of configured LLM candidates for automatic fallback.
    Combines Groq (fast high-reasoning models) and Google Gemini models.
    """
    candidates = [
        ModelCandidate(
            provider="groq",
            model=os.getenv("GROQ_PRIMARY_MODEL", "openai/gpt-oss-120b"),
            base_url=GROQ_BASE_URL,
            api_key_env="GROQ_API_KEY",
            temperature=0.1,
            max_tokens=2048,
        ),
        ModelCandidate(
            provider="groq",
            model=os.getenv("GROQ_SECONDARY_MODEL", "qwen/qwen3.8-27b"),
            base_url=GROQ_BASE_URL,
            api_key_env="GROQ_API_KEY",
            temperature=0.1,
            max_tokens=2048,
        ),
        ModelCandidate(
            provider="gemini",
            model=os.getenv("GEMINI_SECONDARY_MODEL", "gemini-3.1-flash-lite"),
            base_url=GEMINI_OPENAI_BASE_URL,
            api_key_env="GEMINI_API_KEY",
            temperature=0.1,
            max_tokens=2048,
        ),
        ModelCandidate(
            provider="groq",
            model=os.getenv("GROQ_FALLBACK_MODEL", "openai/gpt-oss-20b"),
            base_url=GROQ_BASE_URL,
            api_key_env="GROQ_API_KEY",
            temperature=0.1,
            max_tokens=2048,
        ),
        ModelCandidate(
            provider="gemini",
            model=os.getenv("GEMINI_PRIMARY_MODEL", "gemini-3.5-flash"),
            base_url=GEMINI_OPENAI_BASE_URL,
            api_key_env="GEMINI_API_KEY",
            temperature=0.1,
            max_tokens=2048,
        ),
    ]
    return [c for c in candidates if c.api_key]


def get_tavily_api_key() -> str | None:
    val = os.getenv("TAVILY_API_KEY", "").strip()
    return val or None
