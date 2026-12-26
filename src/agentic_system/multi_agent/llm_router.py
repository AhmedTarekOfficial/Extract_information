"""
Multi-LLM Fallback Router (Groq + Google Gemini).

Automatically fails over across configured providers and models on:
- Rate limits (HTTP 429)
- Transient upstream outages (HTTP 500/502/503/504)
- Timeouts or tool-calling schema errors
- Auth/quota exhaustion on one provider (transparently switches to the next provider)
"""

from __future__ import annotations

import json
import logging
import re
import time
from functools import lru_cache
from typing import Any, Sequence, TypeVar

from langchain_core.messages import AIMessage, BaseMessage
from langchain_core.tools import BaseTool
from langchain_openai import ChatOpenAI
from pydantic import BaseModel

from .config import LLM_TIMEOUT_SECONDS, ModelCandidate, get_llm_fallback_chain

logger = logging.getLogger(__name__)
T = TypeVar("T", bound=BaseModel)


def _extract_json_block(text: str) -> str:
    """Extract a JSON object from raw or markdown-fenced LLM output."""
    cleaned = text.strip()
    # Strip <think>...</think> tags if emitted by reasoning models like Qwen
    cleaned = re.sub(r"<think>.*?</think>", "", cleaned, flags=re.DOTALL | re.IGNORECASE).strip()
    fence = re.search(r"```(?:json)?\s*(\{.*\})\s*```", cleaned, flags=re.DOTALL)
    if fence:
        return fence.group(1)
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end > start:
        return cleaned[start : end + 1]
    return cleaned


class MultiLLMFallbackClient:
    """Resilient chat + tool-calling + structured-output client with multi-provider fallback."""

    def __init__(self, candidates: list[ModelCandidate] | None = None) -> None:
        self.candidates = candidates if candidates is not None else get_llm_fallback_chain()
        if not self.candidates:
            raise RuntimeError(
                "No LLM API keys configured. Set GROQ_API_KEY and/or GEMINI_API_KEY in .env."
            )
        self._clients: dict[str, ChatOpenAI] = {}
        self._cooldown_until: dict[str, float] = {}

    def _ordered_candidates(self) -> list[ModelCandidate]:
        """Put healthy candidates first, keeping rate-limited ones at the tail as last resort."""
        now = time.monotonic()
        healthy = [c for c in self.candidates if self._cooldown_until.get(c.label, 0.0) <= now]
        cooling = [c for c in self.candidates if self._cooldown_until.get(c.label, 0.0) > now]
        return healthy + cooling

    def _note_failure(self, label: str, exc: Exception) -> None:
        msg = str(exc)
        if "429" in msg or "rate limit" in msg.lower() or "413" in msg or "503" in msg:
            self._cooldown_until[label] = time.monotonic() + 20.0

    def _get_chat_model(self, cand: ModelCandidate) -> ChatOpenAI:
        if cand.label not in self._clients:
            self._clients[cand.label] = ChatOpenAI(
                base_url=cand.base_url,
                api_key=cand.api_key,
                model=cand.model,
                temperature=cand.temperature,
                max_tokens=cand.max_tokens,
                timeout=LLM_TIMEOUT_SECONDS,
                max_retries=0,
            )
        return self._clients[cand.label]

    def available_models(self) -> list[str]:
        return [c.label for c in self.candidates]

    def invoke(
        self,
        messages: Sequence[BaseMessage],
        tools: Sequence[BaseTool] | None = None,
    ) -> tuple[AIMessage, str]:
        """
        Invoke the LLM chain with optional tool bindings, failing over automatically.

        Returns:
            (ai_message, model_label_that_succeeded)
        """
        errors: list[str] = []
        for cand in self._ordered_candidates():
            try:
                model = self._get_chat_model(cand)
                runnable = model.bind_tools(list(tools)) if tools else model
                response = runnable.invoke(list(messages))
                if not isinstance(response, AIMessage):
                    response = AIMessage(content=str(response))
                # Clean any leaked <think> blocks from visible text content
                if isinstance(response.content, str) and "<think>" in response.content:
                    response.content = re.sub(
                        r"<think>.*?</think>", "", response.content, flags=re.DOTALL | re.IGNORECASE
                    ).strip()
                return response, cand.label
            except Exception as exc:
                self._note_failure(cand.label, exc)
                err_msg = f"{cand.label} -> {type(exc).__name__}: {str(exc)[:180]}"
                logger.warning("LLM failover triggered: %s", err_msg)
                errors.append(err_msg)

        raise RuntimeError(
            "All configured LLM providers failed:\n" + "\n".join(f"  - {e}" for e in errors)
        )

    def invoke_json(
        self,
        messages: Sequence[BaseMessage],
        schema: type[T],
    ) -> tuple[T, str]:
        """
        Invoke the LLM chain and parse into a validated Pydantic schema with failover.
        Falls back to JSON extraction + Pydantic validation across providers so even
        models with slightly different structured-output quirks succeed reliably.
        """
        errors: list[str] = []
        for cand in self._ordered_candidates():
            try:
                model = self._get_chat_model(cand)
                response = model.invoke(list(messages))
                raw_text = response.content if isinstance(response.content, str) else str(response.content)
                json_str = _extract_json_block(raw_text)
                parsed_dict: dict[str, Any] = json.loads(json_str)
                validated = schema.model_validate(parsed_dict)
                return validated, cand.label
            except Exception as exc:
                self._note_failure(cand.label, exc)
                err_msg = f"{cand.label} -> {type(exc).__name__}: {str(exc)[:180]}"
                logger.warning("Structured JSON LLM failover: %s", err_msg)
                errors.append(err_msg)

        raise RuntimeError(
            f"All LLM providers failed to produce valid {schema.__name__}:\n"
            + "\n".join(f"  - {e}" for e in errors)
        )


@lru_cache(maxsize=1)
def get_llm_router() -> MultiLLMFallbackClient:
    """Return a cached singleton MultiLLMFallbackClient."""
    return MultiLLMFallbackClient()
