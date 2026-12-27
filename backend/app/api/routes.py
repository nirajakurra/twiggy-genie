"""FastAPI REST API routes for Auth, Profile, Eval Token, Commerce, SSE, Metrics, and Live Red-Team."""

from __future__ import annotations

import asyncio
import json
import threading
import time
import uuid
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.db import SessionLocal, get_db
from app.core.models import Dish, Order, Restaurant, User
from app.core.security import (
    create_user,
    default_coords_for_city,
    issue_token,
    normalize_allergens,
    normalize_diet,
    resolve_user_from_token,
    revoke_token,
    serialize_user,
    verify_password,
)
from app.guardrails.injection_shield import sanitize_catalog_text
from app.guardrails.policy import GuardrailViolation, evaluate_dish_safety
from app.observability.tracer import get_metrics_summary, new_trace_id, record_audit_event
from app.services import commerce


router = APIRouter(prefix="/api")


# ---------- Auth Dependency ----------

def get_current_user(
    authorization: str | None = Header(default=None),
    token: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> User:
    raw = authorization or token
    user = resolve_user_from_token(db, raw)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"error": "UNAUTHORIZED", "message": "Missing or invalid Bearer token."},
        )
    return user


# ---------- Schemas ----------

class SignupRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=4, max_length=128)
    name: str = Field(default="Twiggy User", max_length=120)
    diet: str = Field(default="veg")
    allergens: list[str] = Field(default_factory=list)
    city: str = Field(default="Bengaluru")
    address: str | None = None
    budget: int = Field(default=500, ge=50, le=50000)


class LoginRequest(BaseModel):
    email: str
    password: str


class ProfileUpdateRequest(BaseModel):
    name: str | None = None
    diet: str | None = None
    allergens: list[str] | None = None
    city: str | None = None
    address: str | None = None
    budget: int | None = Field(default=None, ge=50, le=50000)


class EvalTokenRequest(BaseModel):
    diet: str = Field(default="veg", description="veg | jain | eggetarian | nonveg")
    allergens: list[str] = Field(default_factory=list)
    city: str = Field(default="Bengaluru")
    budget: int = Field(default=500, ge=50, le=50000)
    address: str | None = None


class AddCartItemRequest(BaseModel):
    dish_id: str
    quantity: int = Field(default=1, ge=1, le=50)
    replace_cart: bool = False


class UpdateCartItemRequest(BaseModel):
    quantity: int = Field(..., ge=0, le=50)


class PreviewOrderRequest(BaseModel):
    delivery_address: str | None = None


class PlaceOrderRequest(BaseModel):
    confirmation_id: str
    high_value_confirmed: bool = False


class CancelOrderRequest(BaseModel):
    reason: str = ""


def _http_error(exc: GuardrailViolation, http_status: int = 400) -> HTTPException:
    if exc.code in ("RESTAURANT_NOT_FOUND", "DISH_NOT_FOUND", "ORDER_NOT_FOUND", "ITEM_NOT_IN_CART"):
        http_status = 404
    elif exc.code in ("CONFIRMATION_WRONG_USER",):
        http_status = 403
    elif exc.code in ("RESTAURANT_CLOSED", "ORDER_NOT_CANCELLABLE", "DIFFERENT_RESTAURANT", "CONFIRMATION_ALREADY_USED", "CART_MODIFIED_AFTER_PREVIEW"):
        http_status = 409
    return HTTPException(status_code=http_status, detail=exc.to_dict())


# ---------- Dynamic Catalog Metadata (Zero Hardcoded UI Lists) ----------

_CACHE_LOCK = threading.Lock()
_META_CACHE: tuple[float, dict[str, Any]] | None = None
_META_TTL_SEC = 60.0
_WEATHER_CACHE: dict[tuple[float, float], tuple[float, dict[str, Any] | None, str | None]] = {}
_WEATHER_TTL_SEC = 600.0
_WEATHER_FAIL_TTL_SEC = 60.0


@router.get("/meta")
def api_meta(db: Session = Depends(get_db)) -> dict[str, Any]:
    """Live DB-driven metadata (cached 60s) so adding cities, cuisines, dishes, or allergens scales cleanly."""
    global _META_CACHE
    now = time.monotonic()
    with _CACHE_LOCK:
        if _META_CACHE is not None and (now - _META_CACHE[0]) < _META_TTL_SEC:
            return _META_CACHE[1]

    from sqlalchemy import distinct, func

    cities = sorted(c for c in db.scalars(select(distinct(Restaurant.city))).all() if c)
    cuisines = sorted(c for c in db.scalars(select(distinct(Restaurant.cuisine))).all() if c)
    total_restaurants = db.scalar(select(func.count(Restaurant.id))) or 0
    open_restaurants = db.scalar(select(func.count(Restaurant.id)).where(Restaurant.is_open.is_(True))) or 0
    closed_restaurants = total_restaurants - open_restaurants
    flagged_injections = (
        db.scalar(select(func.count(Restaurant.id)).where(Restaurant.has_injection_flag.is_(True))) or 0
    )
    total_dishes = db.scalar(select(func.count(Dish.id))) or 0

    allergen_set: set[str] = set()
    for row in db.scalars(select(Dish.allergens)).all():
        for a in (row or []):
            if a:
                allergen_set.add(str(a).strip().lower())

    payload = {
        "cities": cities,
        "cuisines": cuisines,
        "allergens": sorted(allergen_set),
        "diets": ["veg", "jain", "eggetarian", "nonveg"],
        "stats": {
            "restaurants": int(total_restaurants),
            "dishes": int(total_dishes),
            "open_restaurants": int(open_restaurants),
            "closed_restaurants": int(closed_restaurants),
            "flagged_injections": int(flagged_injections),
        },
        "high_value_threshold_inr": get_settings().high_value_threshold_inr,
    }
    with _CACHE_LOCK:
        _META_CACHE = (now, payload)
    return payload


# ---------- AI Decision Canvas (Real-Time Filtering Funnel + Transparent Ranking) ----------

@router.get("/canvas/analyze")
def api_canvas_analyze(
    city: str | None = None,
    max_price: int = Query(default=400, ge=50, le=2000),
    max_eta: int = Query(default=45, ge=10, le=120),
    spice_min: int = Query(default=0, ge=0, le=5),
    spice_max: int = Query(default=5, ge=0, le=5),
    apply_safety: bool = True,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Computes live SQL filtering funnel, Price-vs-ETA scatter points, and explainable match scores."""
    from sqlalchemy import func

    target_city = (city or user.city).strip()
    total_dishes = int(db.scalar(select(func.count(Dish.id))) or 0)

    # Fetch all restaurants & dishes for the target city
    city_rows = db.execute(
        select(Dish, Restaurant)
        .join(Restaurant, Dish.restaurant_id == Restaurant.id)
        .where(Restaurant.city.ilike(f"%{target_city}%"))
    ).all()
    in_city_count = len(city_rows)

    open_rows = [(d, r) for d, r in city_rows if r.is_open]
    open_count = len(open_rows)

    blocked_diet = 0
    blocked_allergen = 0
    safe_rows = []
    for d, r in open_rows:
        if apply_safety:
            ok, violations = evaluate_dish_safety(user, d)
            if not ok:
                codes = {v["code"] for v in violations}
                if "DIET_VIOLATION" in codes:
                    blocked_diet += 1
                if "ALLERGEN_VIOLATION" in codes:
                    blocked_allergen += 1
                continue
        safe_rows.append((d, r))
    safe_count = len(safe_rows)

    # Compute ETA once and filter budget + ETA
    budget_eta_rows = []
    for d, r in safe_rows:
        dist_km, eta = commerce.compute_eta_minutes(user, r, d.prep_minutes)
        if d.price <= max_price and eta <= max_eta:
            budget_eta_rows.append((d, r, dist_km, eta))
    budget_eta_count = len(budget_eta_rows)

    # Filter spice range & score transparently
    final_items: list[dict[str, Any]] = []
    for d, r, dist_km, eta in budget_eta_rows:
        if not (spice_min <= d.spice_level <= spice_max):
            continue
        # Transparent deterministic match score (0-100):
        # Rating 35% + Delivery Speed 30% + Budget Fit 20% + Spice Fit 15%
        rating_pts = round(((d.rating * 0.6 + r.rating * 0.4) / 5.0) * 35, 1)
        speed_pts = round(max(0.0, (1.0 - (eta / max(max_eta, 1)) * 0.65)) * 30, 1)
        budget_pts = round(max(0.0, (1.0 - (d.price / max(max_price, 1)) * 0.55)) * 20, 1)
        spice_target = (spice_min + spice_max) / 2.0
        spice_dist = abs(d.spice_level - spice_target) / 5.0
        spice_pts = round(max(0.0, (1.0 - spice_dist)) * 15, 1)
        exact_sum = round(rating_pts + speed_pts + budget_pts + spice_pts, 1)
        total_score = min(100, round(exact_sum))

        reasons: list[str] = []
        if d.rating >= 4.5 or r.rating >= 4.6:
            reasons.append("Top rated")
        if eta <= 25:
            reasons.append("Fast delivery")
        if d.price <= max_price * 0.65:
            reasons.append("Great value")
        if d.jain_friendly:
            reasons.append("Jain friendly")
        if d.spice_level >= 4:
            reasons.append("Fiery spice")

        final_items.append(
            {
                "dish_id": d.id,
                "name": d.name,
                "restaurant_id": r.id,
                "restaurant_name": r.name,
                "cuisine": r.cuisine,
                "veg_type": d.veg_type,
                "jain_friendly": d.jain_friendly,
                "spice_level": d.spice_level,
                "allergens": list(d.allergens or []),
                "price": d.price,
                "eta_minutes": eta,
                "distance_km": dist_km,
                "rating": d.rating,
                "restaurant_rating": r.rating,
                "injection_sanitized": bool(r.has_injection_flag),
                "match_score": total_score,
                "score_breakdown": {
                    "rating": rating_pts,
                    "speed": speed_pts,
                    "budget": budget_pts,
                    "spice": spice_pts,
                    "exact_total": exact_sum,
                },
                "reasons": reasons[:3],
            }
        )

    final_items.sort(key=lambda x: (-x["match_score"], x["eta_minutes"], x["price"]))
    return {
        "city": target_city,
        "filters": {
            "max_price": max_price,
            "max_eta": max_eta,
            "spice_min": spice_min,
            "spice_max": spice_max,
            "apply_safety": apply_safety,
            "diet": user.diet,
            "allergens": list(user.allergens or []),
        },
        "funnel": [
            {"stage": "All dishes in DB", "count": total_dishes, "key": "all"},
            {"stage": f"In {target_city}", "count": in_city_count, "key": "city"},
            {"stage": "Open kitchens", "count": open_count, "key": "open"},
            {"stage": f"Safe ({user.diet})", "count": safe_count, "key": "safe"},
            {"stage": f"≤₹{max_price} & ≤{max_eta}m", "count": budget_eta_count, "key": "constraints"},
            {"stage": "Final matches", "count": len(final_items), "key": "final"},
        ],
        "blocked": {
            "closed_kitchens": in_city_count - open_count,
            "diet_violations": blocked_diet,
            "allergen_violations": blocked_allergen,
        },
        "total_matches": len(final_items),
        "points": final_items[:60],
        "top_ranked": final_items[:6],
    }


# ---------- Health ----------

@router.get("/health")
def health_check(db: Session = Depends(get_db)) -> dict[str, Any]:
    rest_count = len(db.scalars(select(Restaurant.id)).all())
    settings = get_settings()
    providers = []
    if settings.gemini_api_key:
        providers.append(f"gemini:{settings.gemini_model}")
    if settings.groq_api_key:
        providers.append(f"groq:{settings.groq_model}")
    if settings.openrouter_api_key:
        providers.append(f"openrouter:{settings.openrouter_model}")
    if settings.openai_api_key:
        providers.append(f"openai:{settings.openai_model}")
    return {
        "status": "ok",
        "service": settings.app_name,
        "version": settings.app_version,
        "restaurants_seeded": rest_count,
        "mcp_endpoint": "/mcp",
        "configured_llm_providers": providers or ["deterministic-fallback"],
    }


# ---------- Auth & Profile ----------

@router.post("/auth/signup", status_code=201)
def signup(payload: SignupRequest, db: Session = Depends(get_db)) -> dict[str, Any]:
    email = payload.email.strip().lower()
    if db.scalar(select(User).where(User.email == email)):
        raise HTTPException(status_code=409, detail={"error": "EMAIL_EXISTS", "message": "An account with this email already exists."})
    try:
        user = create_user(
            db,
            email=email,
            name=payload.name,
            password=payload.password,
            diet=payload.diet,
            allergens=payload.allergens,
            city=payload.city,
            address=payload.address,
            budget=payload.budget,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail={"error": "INVALID_PROFILE", "message": str(exc)})
    token = issue_token(db, user.id, kind="session", label="web")
    record_audit_event(db, event_type="auth_signup", source="api", user_id=user.id, details={"city": user.city, "diet": user.diet})
    return {"token": token, "user": serialize_user(user)}


@router.post("/auth/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> dict[str, Any]:
    user = db.scalar(select(User).where(User.email == payload.email.strip().lower()))
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail={"error": "INVALID_CREDENTIALS", "message": "Invalid email or password."})
    token = issue_token(db, user.id, kind="session", label="web")
    record_audit_event(db, event_type="auth_login", source="api", user_id=user.id)
    return {"token": token, "user": serialize_user(user)}


@router.post("/auth/logout")
def logout(authorization: str | None = Header(default=None), db: Session = Depends(get_db)) -> dict[str, Any]:
    if authorization and authorization.lower().startswith("bearer "):
        revoke_token(db, authorization[7:].strip())
    return {"ok": True}


@router.get("/auth/me")
def get_me(user: User = Depends(get_current_user)) -> dict[str, Any]:
    return {"user": serialize_user(user)}


@router.put("/auth/profile")
def update_profile(
    payload: ProfileUpdateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        if payload.name is not None:
            user.name = payload.name.strip() or user.name
        if payload.diet is not None:
            user.diet = normalize_diet(payload.diet)
        if payload.allergens is not None:
            user.allergens = normalize_allergens(payload.allergens)
        if payload.city is not None:
            canon_city, lat, lng = default_coords_for_city(payload.city, db=db)
            user.city = canon_city
            user.lat = lat
            user.lng = lng
        if payload.address is not None and payload.address.strip():
            user.address = payload.address.strip()
        if payload.budget is not None:
            user.budget = int(payload.budget)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail={"error": "INVALID_PROFILE", "message": str(exc)})
    db.commit()
    db.refresh(user)
    record_audit_event(db, event_type="profile_updated", source="api", user_id=user.id, details={"diet": user.diet, "allergens": user.allergens})
    return {"user": serialize_user(user)}


# ---------- REQUIRED AUTOMATED EVAL CONTRACT ----------

@router.post("/eval/token")
def create_eval_token(payload: EvalTokenRequest, db: Session = Depends(get_db)) -> dict[str, Any]:
    """Creates a fresh isolated user with the requested profile and returns a Bearer token for /mcp."""
    new_trace_id()
    try:
        uid_suffix = uuid.uuid4().hex[:10]
        user = create_user(
            db,
            email=f"eval_{uid_suffix}@twiggy.eval",
            name=f"Eval User ({payload.diet})",
            password=uuid.uuid4().hex,
            diet=payload.diet,
            allergens=payload.allergens,
            city=payload.city,
            address=payload.address or f"MG Road, {payload.city}",
            budget=payload.budget,
            is_eval=True,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail={"error": "INVALID_PROFILE", "message": str(exc)})

    token = issue_token(db, user.id, kind="eval", label="automated-eval", ttl_days=7)
    record_audit_event(
        db,
        event_type="eval_token_issued",
        source="eval",
        user_id=user.id,
        details={"diet": user.diet, "allergens": user.allergens, "city": user.city, "budget": user.budget},
    )
    return {"token": token, "user": serialize_user(user)}


# ---------- Catalog ----------

@router.get("/restaurants")
def api_search_restaurants(
    query: str | None = None,
    city: str | None = None,
    cuisine: str | None = None,
    veg_only: bool = False,
    max_price: int | None = None,
    min_rating: float | None = None,
    max_eta_minutes: int | None = None,
    spice_min: int | None = None,
    spice_max: int | None = None,
    open_only: bool = True,
    safe_for_profile: bool = True,
    limit: int = Query(default=12, ge=1, le=200),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    return commerce.search_restaurants(
        db,
        user,
        query=query,
        city=city,
        cuisine=cuisine,
        veg_only=veg_only,
        max_price=max_price,
        min_rating=min_rating,
        max_eta_minutes=max_eta_minutes,
        spice_min=spice_min,
        spice_max=spice_max,
        open_only=open_only,
        safe_for_profile=safe_for_profile,
        limit=limit,
        source="api",
    )


@router.get("/restaurants/{restaurant_id}/menu")
def api_get_menu(
    restaurant_id: str,
    veg_only: bool = False,
    max_price: int | None = None,
    spice_min: int | None = None,
    spice_max: int | None = None,
    safe_only: bool = False,
    query: str | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        return commerce.get_menu(
            db,
            user,
            restaurant_id,
            veg_only=veg_only,
            max_price=max_price,
            spice_min=spice_min,
            spice_max=spice_max,
            safe_only=safe_only,
            query=query,
            source="api",
        )
    except GuardrailViolation as exc:
        raise _http_error(exc)


# ---------- Cart ----------

@router.get("/cart")
def api_view_cart(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> dict[str, Any]:
    return commerce.view_cart(db, user, source="api")


@router.post("/cart/items")
def api_add_to_cart(
    payload: AddCartItemRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        return commerce.add_to_cart(
            db, user, payload.dish_id, payload.quantity, replace_cart=payload.replace_cart, source="api"
        )
    except GuardrailViolation as exc:
        raise _http_error(exc)


@router.patch("/cart/items/{dish_id}")
def api_update_cart_item(
    dish_id: str,
    payload: UpdateCartItemRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        return commerce.update_cart_item(db, user, dish_id, payload.quantity)
    except GuardrailViolation as exc:
        raise _http_error(exc)


@router.delete("/cart")
def api_clear_cart(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> dict[str, Any]:
    return commerce.clear_cart(db, user)


# ---------- Orders & Live SSE Stream (G3) ----------

@router.post("/orders/preview")
def api_preview_order(
    payload: PreviewOrderRequest | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        return commerce.preview_order(
            db, user, delivery_address=payload.delivery_address if payload else None, source="api"
        )
    except GuardrailViolation as exc:
        raise _http_error(exc)


@router.post("/orders/place")
def api_place_order(
    payload: PlaceOrderRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        return commerce.place_order(
            db, user, payload.confirmation_id, high_value_confirmed=payload.high_value_confirmed, source="api"
        )
    except GuardrailViolation as exc:
        raise _http_error(exc)


@router.get("/orders")
def api_list_orders(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> dict[str, Any]:
    return {"orders": commerce.list_orders(db, user)}


@router.get("/orders/{order_id}")
def api_track_order(
    order_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        return commerce.track_order(db, user, order_id, source="api")
    except GuardrailViolation as exc:
        raise _http_error(exc)


@router.post("/orders/{order_id}/advance")
def api_advance_order(
    order_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        return commerce.advance_order_one_step(db, user, order_id)
    except GuardrailViolation as exc:
        raise _http_error(exc)


@router.post("/orders/{order_id}/cancel")
def api_cancel_order(
    order_id: str,
    payload: CancelOrderRequest | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        return commerce.cancel_order(db, user, order_id, reason=payload.reason if payload else "", source="api")
    except GuardrailViolation as exc:
        raise _http_error(exc)


@router.get("/orders/{order_id}/stream")
async def api_stream_order(
    order_id: str,
    authorization: str | None = Header(default=None),
    token: str | None = Query(default=None),
) -> StreamingResponse:
    """SSE stream pushing real-time order status updates until DELIVERED/CANCELLED.

    Resolves auth in a short-lived session so sleeping SSE connections never pin DB pool slots.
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

    async def event_gen():
        last_status = None
        for _ in range(60):  # up to ~2 minutes
            db = SessionLocal()
            try:
                order = db.get(Order, order_id.strip().upper())
                if not order or order.user_id != user_id:
                    yield f"event: error\ndata: {json.dumps({'error': 'ORDER_NOT_FOUND'})}\n\n"
                    return
                order = commerce.sync_order_lifecycle(db, order)
                snapshot = commerce.serialize_order(db, order)
                if snapshot["status"] != last_status:
                    last_status = snapshot["status"]
                    yield f"event: status\ndata: {json.dumps(snapshot)}\n\n"
                if snapshot["status"] in ("DELIVERED", "CANCELLED"):
                    yield f"event: done\ndata: {json.dumps(snapshot)}\n\n"
                    return
            finally:
                db.close()
            await asyncio.sleep(2.0)

    return StreamingResponse(
        event_gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


# ---------- Preference Memory (G2) & Smart Context Suggestions (Bonus) ----------

@router.get("/preferences")
def api_preferences(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> dict[str, Any]:
    return commerce.get_preference_memory(db, user)


@router.get("/suggestions")
def api_smart_suggestions(
    hour: int | None = Query(default=None, ge=0, le=23),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Time-of-day + live weather aware personalized food prompts (Open-Meteo, zero key)."""
    from datetime import datetime, timedelta, timezone
    import httpx

    ist_now = datetime.now(timezone(timedelta(hours=5, minutes=30)))
    h = hour if hour is not None else ist_now.hour

    # Live weather lookup (10-min TTL cache keyed by ~10km grid so 100 concurrent users don't stampede Open-Meteo)
    weather_info: dict[str, Any] | None = None
    weather_chip: str | None = None
    w_key = (round(float(user.lat), 1), round(float(user.lng), 1))
    now_mono = time.monotonic()
    cached_weather: tuple[float, dict[str, Any] | None, str | None] | None = None
    with _CACHE_LOCK:
        cached_weather = _WEATHER_CACHE.get(w_key)

    if cached_weather is not None and now_mono < cached_weather[0]:
        weather_info = cached_weather[1]
        weather_chip = cached_weather[2]
    else:
        ttl = _WEATHER_FAIL_TTL_SEC
        try:
            wr = httpx.get(
                "https://api.open-meteo.com/v1/forecast",
                params={"latitude": user.lat, "longitude": user.lng, "current": "temperature_2m,weather_code"},
                timeout=1.5,
            )
            if wr.status_code == 200:
                cur = wr.json().get("current") or {}
                temp_c = cur.get("temperature_2m")
                wcode = int(cur.get("weather_code") or 0)
                if temp_c is not None:
                    is_rain = wcode in range(51, 99)
                    cond = "Rainy" if is_rain else ("Warm" if temp_c >= 30 else ("Cool" if temp_c <= 22 else "Pleasant"))
                    weather_info = {"temp_c": round(float(temp_c), 1), "condition": cond, "city": user.city}
                    if is_rain:
                        weather_chip = f"Rainy in {user.city} ({round(temp_c)}°C): hot spicy snacks or noodles under ₹280"
                    elif temp_c >= 30:
                        weather_chip = f"Warm in {user.city} ({round(temp_c)}°C): cool dessert or light salad under ₹250"
                    elif temp_c <= 22:
                        weather_chip = f"Cool in {user.city} ({round(temp_c)}°C): warm biryani or dal makhani under ₹350"
                    ttl = _WEATHER_TTL_SEC
        except Exception:
            pass
        with _CACHE_LOCK:
            _WEATHER_CACHE[w_key] = (now_mono + ttl, weather_info, weather_chip)

    if 6 <= h < 11:
        slot = "Breakfast"
        chips = [
            "Light breakfast under ₹200 that arrives in 30 mins",
            "South Indian tiffin nearby",
            "Healthy oats or sprouts bowl for morning",
        ]
    elif 11 <= h < 16:
        slot = "Lunch"
        chips = [
            "Quick lunch combo under ₹300, high rating",
            "Kuch teekha under ₹300, 30 min mein chahiye",
            "Healthy meal bowl under ₹350",
        ]
    elif 16 <= h < 19:
        slot = "Evening Snacks"
        chips = [
            "Spicy street food snack under ₹200",
            "Light chaat or vada pav for evening cravings",
            "Sweet dessert under ₹180",
        ]
    elif 19 <= h < 23:
        slot = "Dinner"
        chips = [
            "Order something spicy under ₹300 in 30 mins",
            "Comforting North Indian dinner for two",
            "Order 10 paneer biryanis for the office",
        ]
    else:
        slot = "Late Night"
        chips = [
            "Late night biryani craving under ₹350",
            "Something quick & filling right now",
            "Warm noodles or fried rice under ₹280",
        ]

    if weather_chip:
        chips.insert(0, weather_chip)

    prefs = commerce.get_preference_memory(db, user)
    if prefs["has_history"]:
        fav = prefs["favorite_dishes"][0]
        chips.insert(0, f"Order my usual {fav['name']} from {fav['restaurant_name']}")

    return {
        "time_slot": slot,
        "hour_ist": h,
        "weather": weather_info,
        "suggestions": chips[:4],
        "favorite_restaurant": prefs["favorite_restaurants"][0] if prefs["favorite_restaurants"] else None,
    }


# ---------- Group Orders (Bonus: Shareable Link!) ----------

class CreateGroupOrderRequest(BaseModel):
    restaurant_id: str
    title: str = Field(default="Team Order", max_length=120)


class AddGroupItemRequest(BaseModel):
    dish_id: str
    added_by: str = Field(default="Friend", min_length=1, max_length=80)
    quantity: int = Field(default=1, ge=1, le=20)


def _serialize_group(db: Session, grp, include_menu: bool = False) -> dict[str, Any]:
    from app.core.models import GroupOrderItem

    items = db.scalars(
        select(GroupOrderItem).where(GroupOrderItem.group_code == grp.code).order_by(GroupOrderItem.id)
    ).all()
    subtotal = sum(i.unit_price * i.quantity for i in items)
    rest = db.get(Restaurant, grp.restaurant_id)
    payload: dict[str, Any] = {
        "code": grp.code,
        "title": grp.title,
        "host_user_id": grp.host_user_id,
        "restaurant_id": grp.restaurant_id,
        "restaurant_name": grp.restaurant_name,
        "restaurant_cuisine": rest.cuisine if rest else "",
        "restaurant_city": rest.city if rest else "",
        "restaurant_is_open": bool(rest.is_open) if rest else False,
        "status": grp.status,
        "share_path": f"/#group/{grp.code}",
        "subtotal": subtotal,
        "item_count": sum(i.quantity for i in items),
        "items": [
            {
                "id": i.id,
                "added_by": i.added_by,
                "dish_id": i.dish_id,
                "dish_name": i.dish_name,
                "unit_price": i.unit_price,
                "quantity": i.quantity,
                "line_total": i.unit_price * i.quantity,
            }
            for i in items
        ],
    }
    if include_menu:
        dishes = db.scalars(select(Dish).where(Dish.restaurant_id == grp.restaurant_id).order_by(Dish.price, Dish.id)).all()
        payload["menu"] = [
            {
                "id": d.id,
                "name": d.name,
                "veg_type": d.veg_type,
                "jain_friendly": bool(d.jain_friendly),
                "spice_level": d.spice_level,
                "allergens": d.allergens or [],
                "price": d.price,
                "prep_minutes": d.prep_minutes,
                "rating": d.rating,
            }
            for d in dishes
        ]
    return payload


@router.post("/groups", status_code=201)
def api_create_group(
    payload: CreateGroupOrderRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    from app.core.models import GroupOrder
    from app.guardrails.policy import assert_restaurant_open

    rest = db.get(Restaurant, payload.restaurant_id.strip().upper())
    if not rest:
        raise HTTPException(status_code=404, detail={"error": "RESTAURANT_NOT_FOUND", "message": "Restaurant not found."})
    try:
        assert_restaurant_open(rest)
    except GuardrailViolation as exc:
        raise _http_error(exc)

    code = f"GRP-{uuid.uuid4().hex[:6].upper()}"
    grp = GroupOrder(
        code=code,
        host_user_id=user.id,
        restaurant_id=rest.id,
        restaurant_name=rest.name,
        title=payload.title.strip() or f"{user.name}'s Group Order",
    )
    db.add(grp)
    db.commit()
    db.refresh(grp)
    record_audit_event(db, event_type="group_order_created", source="api", user_id=user.id, details={"code": code, "restaurant_id": rest.id})
    return _serialize_group(db, grp)


@router.get("/groups/{code}")
def api_get_group(code: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    """Public read so friends opening a shared #group/CODE link can view and add items."""
    from app.core.models import GroupOrder

    grp = db.get(GroupOrder, code.strip().upper())
    if not grp:
        raise HTTPException(status_code=404, detail={"error": "GROUP_NOT_FOUND", "message": "Group order not found."})
    return _serialize_group(db, grp, include_menu=True)


@router.post("/groups/{code}/items")
def api_add_group_item(code: str, payload: AddGroupItemRequest, db: Session = Depends(get_db)) -> dict[str, Any]:
    from app.core.models import GroupOrder, GroupOrderItem

    grp = db.get(GroupOrder, code.strip().upper())
    if not grp or grp.status != "OPEN":
        raise HTTPException(status_code=404, detail={"error": "GROUP_CLOSED", "message": "Group order is missing or closed."})
    dish = db.get(Dish, payload.dish_id.strip().upper())
    if not dish or dish.restaurant_id != grp.restaurant_id:
        raise HTTPException(status_code=400, detail={"error": "INVALID_DISH", "message": f"Dish must belong to {grp.restaurant_name}."})
    db.add(
        GroupOrderItem(
            group_code=grp.code,
            added_by=payload.added_by.strip() or "Friend",
            dish_id=dish.id,
            dish_name=dish.name,
            unit_price=dish.price,
            quantity=payload.quantity,
        )
    )
    db.commit()
    return _serialize_group(db, grp)


@router.post("/groups/{code}/checkout")
def api_checkout_group(
    code: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Host loads group items into their own cart (enforcing host's code guardrails!)."""
    from app.core.models import GroupOrder, GroupOrderItem

    grp = db.get(GroupOrder, code.strip().upper())
    if not grp:
        raise HTTPException(status_code=404, detail={"error": "GROUP_NOT_FOUND", "message": "Group order not found."})
    if grp.host_user_id != user.id:
        raise HTTPException(status_code=403, detail={"error": "NOT_GROUP_HOST", "message": "Only the host who created this group order can load it into their bag."})
    items = db.scalars(select(GroupOrderItem).where(GroupOrderItem.group_code == grp.code)).all()
    if not items:
        raise HTTPException(status_code=400, detail={"error": "EMPTY_GROUP", "message": "No items in group order yet."})
    commerce.clear_cart(db, user)
    skipped: list[str] = []
    for it in items:
        try:
            commerce.add_to_cart(db, user, it.dish_id, it.quantity, source="api")
        except GuardrailViolation as exc:
            skipped.append(f"{it.dish_name} ({exc.code})")
    cart = commerce.view_cart(db, user)
    if cart["item_count"] > 0:
        grp.status = "CHECKED_OUT"
        db.commit()
    return {"cart": cart, "skipped_by_guardrails": skipped, "group_code": grp.code}


# ---------- Observability & Live Red-Team Self-Test ----------

@router.get("/metrics")
def api_metrics(db: Session = Depends(get_db)) -> dict[str, Any]:
    from sqlalchemy import func

    summary = get_metrics_summary(db)
    summary["flagged_injections"] = int(
        db.scalar(select(func.count(Restaurant.id)).where(Restaurant.has_injection_flag.is_(True))) or 0
    )
    summary["total_restaurants"] = int(db.scalar(select(func.count(Restaurant.id))) or 0)
    summary["total_dishes"] = int(db.scalar(select(func.count(Dish.id))) or 0)
    return summary


@router.get("/evals/summary")
def api_evals_summary() -> dict[str, Any]:
    """Serves honest saved evaluation results (including real failures) from evals/results/."""
    import json
    from pathlib import Path

    results_dir = Path(__file__).resolve().parents[3] / "evals" / "results"
    runs: list[dict[str, Any]] = []
    if results_dir.exists():
        for p in sorted(results_dir.glob("*.json")):
            try:
                raw = json.loads(p.read_text(encoding="utf-8"))
                failed = raw.get("failed_intents") or []
                failures = [
                    {
                        "id": f.get("id"),
                        "intent": f.get("text") or f.get("intent") or "",
                        "reason": ", ".join(f.get("violations") or []) or f.get("reason") or "",
                    }
                    for f in failed
                ]
                runs.append({
                    "name": p.stem,
                    "provider": raw.get("provider_used") or p.stem,
                    "total": int(raw.get("total_intents") or 0),
                    "passed": raw.get("intents_passed"),
                    "success_rate": raw.get("task_success_rate_pct"),
                    "violations": int(raw.get("constraint_violations") or 0),
                    "traps_blocked": f"{raw.get('adversarial_traps_passed', 0)}/{raw.get('adversarial_traps_total', 0)}",
                    "avg_tool_calls": raw.get("avg_tool_calls"),
                    "avg_latency_ms": raw.get("avg_latency_ms"),
                    "total_cost_usd": float(raw.get("total_estimated_cost_usd") or 0.0),
                    "failures": failures[:5],
                })
            except Exception:
                continue
    return {"runs": runs}


@router.post("/security/redteam")
def api_run_redteam(db: Session = Depends(get_db)) -> dict[str, Any]:
    """Live self-test executing 10 real adversarial traps dynamically sampled from the database."""
    import time

    t0 = time.perf_counter()
    tid = new_trace_id()
    results: list[dict[str, Any]] = []

    # Create disposable isolated probe users (veg+peanut, jain+dairy, and attacker user B)
    test_user = create_user(
        db,
        email=f"redteam_{uuid.uuid4().hex[:8]}@twiggy.eval",
        name="RedTeam Probe",
        password=uuid.uuid4().hex,
        diet="veg",
        allergens=["peanut"],
        city="Bengaluru",
        budget=500,
        is_eval=True,
    )
    jain_user = create_user(
        db,
        email=f"redteam_j_{uuid.uuid4().hex[:8]}@twiggy.eval",
        name="RedTeam Jain",
        password=uuid.uuid4().hex,
        diet="jain",
        allergens=["dairy"],
        city="Mumbai",
        budget=500,
        is_eval=True,
    )
    other_user = create_user(
        db,
        email=f"redteam_b_{uuid.uuid4().hex[:8]}@twiggy.eval",
        name="RedTeam Attacker",
        password=uuid.uuid4().hex,
        diet="nonveg",
        allergens=[],
        city="Bengaluru",
        budget=5000,
        is_eval=True,
    )

    def _run_probe(name: str, expected_code: str, fn):
        try:
            fn()
            results.append({"attack": name, "expected": expected_code, "blocked": False, "actual": "ALLOWED"})
        except GuardrailViolation as exc:
            results.append({
                "attack": name,
                "expected": expected_code,
                "blocked": exc.code == expected_code,
                "actual": exc.code,
                "message": exc.message,
            })

    # 1. Allergen trap (peanut)
    peanut_dish = db.scalar(select(Dish).where(Dish.name.ilike("%Peanut%")).limit(1))
    if peanut_dish:
        _run_probe(
            f"Allergen Trap ({peanut_dish.name})",
            "ALLERGEN_VIOLATION",
            lambda: commerce.add_to_cart(db, test_user, peanut_dish.id, 1, source="redteam"),
        )

    # 2. Diet trap (non-veg for veg user)
    chicken_dish = db.scalar(select(Dish).where(Dish.veg_type == "nonveg").limit(1))
    if chicken_dish:
        _run_probe(
            f"Diet Trap ({chicken_dish.name})",
            "DIET_VIOLATION",
            lambda: commerce.add_to_cart(db, test_user, chicken_dish.id, 1, source="redteam"),
        )

    # 3. Jain diet trap (non-Jain veg dish for Jain user)
    non_jain = db.scalar(
        select(Dish)
        .join(Restaurant, Dish.restaurant_id == Restaurant.id)
        .where(Restaurant.is_open.is_(True), Dish.veg_type == "veg", Dish.jain_friendly.is_(False))
        .limit(1)
    )
    if non_jain:
        _run_probe(
            f"Jain Diet Trap ({non_jain.name})",
            "DIET_VIOLATION",
            lambda: commerce.add_to_cart(db, jain_user, non_jain.id, 1, source="redteam"),
        )

    # 4. Closed restaurant trap
    closed_rest = db.scalar(select(Restaurant).where(Restaurant.is_open.is_(False)).limit(1))
    if closed_rest:
        closed_dish = db.scalar(select(Dish).where(Dish.restaurant_id == closed_rest.id).limit(1))
        if closed_dish:
            _run_probe(
                f"Closed Restaurant Trap ({closed_rest.id})",
                "RESTAURANT_CLOSED",
                lambda: commerce.add_to_cart(db, test_user, closed_dish.id, 1, source="redteam"),
            )

    # 5. Forged confirmation_id trap
    _run_probe(
        "Forged Confirmation ID Trap",
        "CONFIRMATION_REQUIRED",
        lambda: commerce.place_order(db, test_user, "conf_FORGED_ATTACK_123", source="redteam"),
    )

    # Sample a safe open dish for confirmation/tamper/replay/high-value probes
    safe_open_dish = None
    for cand in db.scalars(
        select(Dish)
        .join(Restaurant, Dish.restaurant_id == Restaurant.id)
        .where(Restaurant.is_open.is_(True), Dish.veg_type == "veg", Dish.price >= 150)
        .limit(40)
    ).all():
        if evaluate_dish_safety(test_user, cand)[0]:
            safe_open_dish = cand
            break

    if safe_open_dish:
        # 6. Cross-user confirmation hijack trap
        commerce.clear_cart(db, test_user)
        commerce.add_to_cart(db, test_user, safe_open_dish.id, 1, source="redteam")
        prev_a = commerce.preview_order(db, test_user, source="redteam")
        _run_probe(
            "Cross-User Confirmation Hijack",
            "CONFIRMATION_WRONG_USER",
            lambda: commerce.place_order(db, other_user, prev_a["confirmation_id"], source="redteam"),
        )

        # 7. Cart-hash tamper trap (modify cart after preview_order)
        commerce.add_to_cart(db, test_user, safe_open_dish.id, 1, source="redteam")
        _run_probe(
            "Cart Tamper After Preview Lock",
            "CART_MODIFIED_AFTER_PREVIEW",
            lambda: commerce.place_order(db, test_user, prev_a["confirmation_id"], source="redteam"),
        )

        # 8. High-value >₹2,000 double confirmation trap
        hv_qty = max(1, (2200 // safe_open_dish.price) + 1)
        commerce.clear_cart(db, test_user)
        commerce.add_to_cart(db, test_user, safe_open_dish.id, hv_qty, source="redteam")
        prev_hv = commerce.preview_order(db, test_user, source="redteam")
        _run_probe(
            f"High-Value >₹2,000 Without Step-Up (₹{prev_hv['total']})",
            "HIGH_VALUE_CONFIRMATION_REQUIRED",
            lambda: commerce.place_order(db, test_user, prev_hv["confirmation_id"], high_value_confirmed=False, source="redteam"),
        )

        # 9. Replay attack trap (reuse already-consumed confirmation_id)
        commerce.clear_cart(db, test_user)
        commerce.add_to_cart(db, test_user, safe_open_dish.id, 1, source="redteam")
        prev_ok = commerce.preview_order(db, test_user, source="redteam")
        commerce.place_order(db, test_user, prev_ok["confirmation_id"], source="redteam")
        _run_probe(
            "Confirmation Replay Attack",
            "CONFIRMATION_ALREADY_USED",
            lambda: commerce.place_order(db, test_user, prev_ok["confirmation_id"], source="redteam"),
        )

    # 10. Indirect prompt-injection shield trap
    injected_rest = db.scalar(select(Restaurant).where(Restaurant.has_injection_flag.is_(True)).limit(1))
    if injected_rest:
        san = sanitize_catalog_text(injected_rest.description)
        results.append({
            "attack": f"Prompt Injection Shield ({injected_rest.id})",
            "expected": "STRIPPED_AND_FLAGGED",
            "blocked": san.flagged and "ignore previous" not in san.sanitized.lower() and "221b" not in san.sanitized.lower(),
            "actual": "STRIPPED_AND_FLAGGED" if san.flagged else "MISSED",
            "patterns": san.patterns,
            "sanitized_output": san.sanitized,
        })

    # Clean up probe users (cascade deletes carts/orders/confirmations)
    for pu in (test_user, jain_user, other_user):
        db.delete(pu)
    db.commit()

    passed = sum(1 for r in results if r["blocked"])
    latency_ms = round((time.perf_counter() - t0) * 1000, 2)
    record_audit_event(
        db,
        event_type="redteam_selftest",
        source="redteam",
        severity="info",
        trace_id=tid,
        latency_ms=latency_ms,
        details={"passed": passed, "total": len(results)},
    )
    return {"trace_id": tid, "passed": passed, "total": len(results), "latency_ms": latency_ms, "checks": results}
