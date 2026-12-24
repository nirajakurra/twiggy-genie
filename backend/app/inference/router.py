"""Inference Engineering Layer: Multi-provider LLM Router with fallback, retries & cost telemetry.

All configured providers use OpenAI-compatible Chat Completions tool calling:
  1. Gemini (Google AI Studio free tier OpenAI-compat endpoint)
  2. Groq   (Free fast inference fallback)
  3. OpenRouter (Optional free/paid model router)
  4. OpenAI (Optional)
"""

from __future__ import annotations

import asyncio
import time
from dataclasses import dataclass
from typing import Any

import httpx

from app.core.config import get_settings


# Approximate USD per 1M tokens (for transparent eval cost reporting)
MODEL_PRICING_PER_1M: dict[str, tuple[float, float]] = {
    "gemini-3-flash-preview": (0.15, 0.60),
    "gemini-3.8-flash": (0.15, 0.60),
    "gemini-3.5-flash": (0.15, 0.60),
    "gemini-3.5-flash-lite": (0.075, 0.30),
    "gemini-3.1-flash-lite": (0.075, 0.30),
    "gemini-2.5-flash": (0.15, 0.60),
    "llama-3.3-70b-versatile": (0.59, 0.79),
    "gpt-4o-mini": (0.15, 0.60),
}


@dataclass(frozen=True)
class ProviderSpec:
    name: str
    model: str
    base_url: str
    api_key: str


@dataclass
class LLMCallResult:
    provider: str
    model: str
    content: str
    tool_calls: list[dict[str, Any]]
    latency_ms: float
    prompt_tokens: int
    completion_tokens: int
    estimated_cost_usd: float


def get_configured_providers() -> list[ProviderSpec]:
    s = get_settings()
    providers: list[ProviderSpec] = []
    if s.gemini_api_key.strip():
        key = s.gemini_api_key.strip()
        primary = s.gemini_model.strip() or "gemini-3-flash-preview"
        # Top working Gemini 3.x cascade: full non-lite Gemini 3 Flash first,
        # then ultra-fast 3.5-flash-lite, then 3.1-flash-lite. (Override GEMINI_MODEL
        # in .env to gemini-3.8-flash / gemini-pro-latest if using a billed tier.)
        chain = [primary]
        for fallback_model in ("gemini-3-flash-preview", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"):
            if fallback_model not in chain:
                chain.append(fallback_model)
        for idx, model_name in enumerate(chain):
            providers.append(
                ProviderSpec(
                    name="gemini" if idx == 0 else "gemini-fallback",
                    model=model_name,
                    base_url="https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
                    api_key=key,
                )
            )
    if s.groq_api_key.strip():
        providers.append(
            ProviderSpec(
                name="groq",
                model=s.groq_model,
                base_url="https://api.groq.com/openai/v1/chat/completions",
                api_key=s.groq_api_key.strip(),
            )
        )
    if s.openrouter_api_key.strip():
        providers.append(
            ProviderSpec(
                name="openrouter",
                model=s.openrouter_model,
                base_url="https://openrouter.ai/api/v1/chat/completions",
                api_key=s.openrouter_api_key.strip(),
            )
        )
    if s.openai_api_key.strip():
        providers.append(
            ProviderSpec(
                name="openai",
                model=s.openai_model,
                base_url="https://api.openai.com/v1/chat/completions",
                api_key=s.openai_api_key.strip(),
            )
        )
    return providers


# Short in-memory circuit-breaker cooldown so subsequent tool-calling rounds
# inside a turn skip models that just returned 429/503/timeout.
_MODEL_COOLDOWN_UNTIL: dict[tuple[str, str], float] = {}
_COOLDOWN_SECONDS = 45.0


def _estimate_cost(model: str, prompt_tokens: int, completion_tokens: int) -> float:
    pin, pout = MODEL_PRICING_PER_1M.get(model, (0.0, 0.0))
    return round((prompt_tokens * pin + completion_tokens * pout) / 1_000_000, 6)


async def route_chat_completion(
    messages: list[dict[str, Any]],
    tools: list[dict[str, Any]] | None = None,
    *,
    temperature: float = 0.2,
    timeout_seconds: float = 12.0,
) -> LLMCallResult | None:
    """Attempts each configured LLM provider in priority order with retry + backoff.

    Returns None if no provider is configured (caller uses deterministic fallback).
    """
    providers = get_configured_providers()
    if not providers:
        return None

    last_error: Exception | None = None
    now = time.monotonic()
    # Put healthy models first; keep cooled-down models as a last-resort tail.
    healthy = [p for p in providers if _MODEL_COOLDOWN_UNTIL.get((p.name, p.model), 0.0) <= now]
    cooling = [p for p in providers if _MODEL_COOLDOWN_UNTIL.get((p.name, p.model), 0.0) > now]
    ordered = healthy + cooling

    async with httpx.AsyncClient(timeout=timeout_seconds) as client:
        for spec in ordered:
            payload: dict[str, Any] = {
                "model": spec.model,
                "messages": messages,
                "temperature": temperature,
            }
            if tools:
                payload["tools"] = tools
                payload["tool_choice"] = "auto"

            headers = {
                "Authorization": f"Bearer {spec.api_key}",
                "Content-Type": "application/json",
            }
            if spec.name == "openrouter":
                headers["HTTP-Referer"] = "https://twiggy-genie.local"
                headers["X-Title"] = "Twiggy Genie"

            key = (spec.name, spec.model)
            for attempt in range(2):
                t0 = time.perf_counter()
                try:
                    resp = await client.post(spec.base_url, json=payload, headers=headers)
                    latency_ms = (time.perf_counter() - t0) * 1000
                    if resp.status_code in (429, 500, 502, 503, 504):
                        last_error = RuntimeError(f"{spec.name} HTTP {resp.status_code}: {resp.text[:200]}")
                        # Mark model in short cooldown and fail over right away on 429/503.
                        _MODEL_COOLDOWN_UNTIL[key] = time.monotonic() + _COOLDOWN_SECONDS
                        if resp.status_code in (429, 503) or attempt == 1:
                            break
                        await asyncio.sleep(0.5)
                        continue
                    resp.raise_for_status()
                    _MODEL_COOLDOWN_UNTIL.pop(key, None)
                    data = resp.json()
                    choice = data["choices"][0]
                    msg = choice.get("message", {})
                    usage = data.get("usage") or {}
                    p_tok = int(usage.get("prompt_tokens") or 0)
                    c_tok = int(usage.get("completion_tokens") or 0)
                    return LLMCallResult(
                        provider=spec.name,
                        model=spec.model,
                        content=msg.get("content") or "",
                        tool_calls=msg.get("tool_calls") or [],
                        latency_ms=round(latency_ms, 2),
                        prompt_tokens=p_tok,
                        completion_tokens=c_tok,
                        estimated_cost_usd=_estimate_cost(spec.model, p_tok, c_tok),
                    )
                except Exception as exc:
                    last_error = exc
                    _MODEL_COOLDOWN_UNTIL[key] = time.monotonic() + _COOLDOWN_SECONDS
                    if attempt == 0 and isinstance(exc, httpx.ConnectError):
                        await asyncio.sleep(0.4)
                        continue
                    break

    raise RuntimeError(f"All configured LLM providers failed. Last error: {last_error}")
