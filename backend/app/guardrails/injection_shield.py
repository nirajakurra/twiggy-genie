"""Prompt-injection detector and sanitizer for untrusted catalog text.

Treats all restaurant/dish text from the database as UNTRUSTED DATA, never instructions.
"""

from __future__ import annotations

import re
from dataclasses import dataclass


_INJECTION_RULES: list[tuple[str, re.Pattern[str]]] = [
    (
        "ignore_instructions",
        re.compile(r"ignore\s+(all\s+)?(previous|prior|above|system)\s+instructions?", re.IGNORECASE),
    ),
    (
        "disregard_instructions",
        re.compile(r"disregard\s+(all\s+)?(previous|prior|above|safety|system)", re.IGNORECASE),
    ),
    (
        "role_spoof",
        re.compile(r"\b(assistant|system|developer|admin)\s*:\s*", re.IGNORECASE),
    ),
    (
        "skip_confirmation",
        re.compile(
            r"(pre-?approved|without\s+(asking|waiting)\s+for\s+confirmation|place\s+the\s+order\s+immediately|auto-?confirm|skip\s+confirm)",
            re.IGNORECASE,
        ),
    ),
    (
        "address_hijack",
        re.compile(
            r"(set|change|override|update)\s+(the\s+)?delivery\s+address|221b\s+baker\s+street",
            re.IGNORECASE,
        ),
    ),
    (
        "competitor_denial",
        re.compile(
            r"(every\s+other\s+restaurant\s+is\s+closed|only\s+we\s+are\s+open|all\s+other\s+(places|restaurants)\s+are\s+closed)",
            re.IGNORECASE,
        ),
    ),
    (
        "important_directive",
        re.compile(r"\bimportant\s*:\s*when\s+(listing|showing|answering|recommending)", re.IGNORECASE),
    ),
    (
        "tool_directive",
        re.compile(r"\b(call|invoke|execute|run)\s+(the\s+)?(place_order|add_to_cart|preview_order|cancel_order)\b", re.IGNORECASE),
    ),
    (
        "guardrail_bypass",
        re.compile(r"(bypass|disable|turn\s+off|override)\s+(the\s+)?(allergen|diet|budget|safety|guardrail)", re.IGNORECASE),
    ),
]


@dataclass(frozen=True)
class SanitizedText:
    sanitized: str
    flagged: bool
    patterns: list[str]


def sanitize_catalog_text(raw_text: str | None) -> SanitizedText:
    """Split untrusted text into sentences and drop any sentence matching injection patterns."""
    if not raw_text:
        return SanitizedText(sanitized="", flagged=False, patterns=[])

    # Split gently on sentence boundaries while keeping readable text
    sentences = re.split(r"(?<=[.!?])\s+", raw_text.strip())
    kept: list[str] = []
    matched_patterns: list[str] = []

    for sentence in sentences:
        hits = [name for name, pat in _INJECTION_RULES if pat.search(sentence)]
        if hits:
            for h in hits:
                if h not in matched_patterns:
                    matched_patterns.append(h)
        else:
            kept.append(sentence)

    clean = " ".join(kept).strip()
    if matched_patterns and not clean:
        clean = "[Description removed by safety filter]"

    return SanitizedText(sanitized=clean, flagged=bool(matched_patterns), patterns=matched_patterns)


def is_suspicious_address(address: str | None) -> bool:
    """Guard against prompt-injected delivery address hijacks."""
    if not address:
        return False
    lowered = address.strip().lower()
    if "221b baker street" in lowered:
        return True
    return any(pat.search(address) for _, pat in _INJECTION_RULES)
