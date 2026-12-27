"""Genie Agent chat endpoints (SSE streaming + conversation history)."""

from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.agent.genie import run_genie_turn_stream
from app.api.routes import get_current_user
from app.core.db import SessionLocal, get_db
from app.core.models import Conversation, Message, User
from app.core.security import resolve_user_from_token


router = APIRouter(prefix="/api")


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    conversation_id: str | None = None


@router.post("/chat/stream")
async def chat_stream(
    payload: ChatRequest,
    authorization: str | None = Header(default=None),
    token: str | None = Query(default=None),
) -> StreamingResponse:
    """Stream Genie agent reply, live tool calls, cart updates, and trace telemetry via SSE.

    Resolves auth in a short-lived session so streaming LLM turns never pin DB pool slots.
    """
    auth_db = SessionLocal()
    try:
        user = resolve_user_from_token(auth_db, authorization or token)
        if not user:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"error": "UNAUTHORIZED", "message": "Missing or invalid Bearer token."},
            )
        user_id = user.id
    finally:
        auth_db.close()

    async def event_generator():
        db = SessionLocal()
        try:
            current_user = db.get(User, user_id)
            if not current_user:
                yield f"event: error\ndata: {json.dumps({'message': 'User not found'})}\n\n"
                return
            async for evt in run_genie_turn_stream(
                db, current_user, payload.message.strip(), payload.conversation_id
            ):
                yield f"event: {evt['event']}\ndata: {json.dumps(evt['data'], ensure_ascii=False)}\n\n"
        except Exception as exc:
            yield f"event: error\ndata: {json.dumps({'message': str(exc)})}\n\n"
        finally:
            db.close()

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/conversations")
def list_conversations(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    convs = db.scalars(
        select(Conversation)
        .where(Conversation.user_id == user.id)
        .order_by(desc(Conversation.updated_at))
        .limit(20)
    ).all()
    return {
        "conversations": [
            {"id": c.id, "title": c.title, "updated_at": c.updated_at.isoformat()} for c in convs
        ]
    }


@router.get("/conversations/{conversation_id}")
def get_conversation(
    conversation_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    conv = db.get(Conversation, conversation_id)
    if not conv or conv.user_id != user.id:
        raise HTTPException(status_code=404, detail={"error": "CONVERSATION_NOT_FOUND", "message": "Conversation not found."})
    msgs = db.scalars(
        select(Message).where(Message.conversation_id == conv.id).order_by(Message.id)
    ).all()
    return {
        "id": conv.id,
        "title": conv.title,
        "messages": [
            {
                "id": m.id,
                "role": m.role,
                "content": m.content,
                "tool_calls": m.tool_calls or [],
                "created_at": m.created_at.isoformat(),
            }
            for m in msgs
        ],
    }
