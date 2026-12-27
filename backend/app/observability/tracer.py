"""Structured observability & audit logging (Forward-Deployed Engineer style)."""

from __future__ import annotations

import json
import logging
import uuid
from contextvars import ContextVar
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from app.core.models import AuditLog


logger = logging.getLogger("twiggy.audit")
current_trace_id: ContextVar[str] = ContextVar("current_trace_id", default="")


def new_trace_id() -> str:
    tid = f"tr_{uuid.uuid4().hex[:12]}"
    current_trace_id.set(tid)
    return tid


def get_trace_id() -> str:
    return current_trace_id.get() or new_trace_id()


def record_audit_event(
    db: Session,
    *,
    event_type: str,
    source: str = "api",
    severity: str = "info",
    user_id: str | None = None,
    details: dict[str, Any] | None = None,
    latency_ms: float | None = None,
    trace_id: str | None = None,
    commit: bool = True,
) -> None:
    tid = trace_id or get_trace_id()
    payload = details or {}
    try:
        db.add(
            AuditLog(
                trace_id=tid,
                user_id=user_id,
                source=source,
                event_type=event_type,
                severity=severity,
                details=payload,
                latency_ms=round(latency_ms, 2) if latency_ms is not None else None,
            )
        )
        if commit:
            db.commit()
    except Exception:
        if commit:
            db.rollback()

    logger.info(
        json.dumps(
            {
                "ts": datetime.now(timezone.utc).isoformat(),
                "trace_id": tid,
                "source": source,
                "event": event_type,
                "severity": severity,
                "user_id": user_id,
                "latency_ms": round(latency_ms, 2) if latency_ms is not None else None,
                "details": payload,
            },
            default=str,
        )
    )


def get_metrics_summary(db: Session) -> dict[str, Any]:
    total_events = db.scalar(select(func.count(AuditLog.id))) or 0
    guardrail_blocks = (
        db.scalar(select(func.count(AuditLog.id)).where(AuditLog.severity == "block")) or 0
    )
    avg_latency = db.scalar(
        select(func.avg(AuditLog.latency_ms)).where(AuditLog.latency_ms.is_not(None))
    )
    by_event = db.execute(
        select(AuditLog.event_type, func.count(AuditLog.id))
        .group_by(AuditLog.event_type)
        .order_by(desc(func.count(AuditLog.id)))
        .limit(12)
    ).all()
    recent_blocks = db.scalars(
        select(AuditLog)
        .where(AuditLog.severity.in_(["block", "warning"]))
        .order_by(desc(AuditLog.id))
        .limit(15)
    ).all()

    return {
        "total_events": int(total_events),
        "guardrail_blocks": int(guardrail_blocks),
        "avg_latency_ms": round(float(avg_latency), 2) if avg_latency is not None else 0.0,
        "events_by_type": {k: int(v) for k, v in by_event},
        "recent_security_events": [
            {
                "trace_id": row.trace_id,
                "source": row.source,
                "event_type": row.event_type,
                "severity": row.severity,
                "details": row.details,
                "created_at": row.created_at.isoformat(),
            }
            for row in recent_blocks
        ],
    }
