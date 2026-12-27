"""Core Twiggy commerce service layer shared by REST API, MCP Server, and Genie Agent.

All three surfaces execute the exact same code-level guardrails and DB transactions.
"""

from __future__ import annotations

import math
import secrets
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.models import (
    CartItem,
    Dish,
    Order,
    OrderConfirmation,
    OrderEvent,
    Restaurant,
    User,
)
from app.core.security import normalize_allergens, normalize_diet
from app.guardrails.injection_shield import is_suspicious_address, sanitize_catalog_text
from app.guardrails.policy import (
    GuardrailViolation,
    assert_confirmation_valid,
    assert_dish_allowed_for_user,
    assert_restaurant_open,
    compute_cart_hash,
    evaluate_dish_safety,
    requires_high_value_confirm,
)
from app.observability.tracer import record_audit_event


ORDER_LIFECYCLE = ("PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED")
CANCELLABLE_STATUSES = ("PLACED", "ACCEPTED")
STATUS_MESSAGES = {
    "PLACED": "Order placed and sent to the restaurant.",
    "ACCEPTED": "Restaurant accepted your order and queued it for the kitchen.",
    "PREPARING": "Chefs are freshly preparing your food.",
    "OUT_FOR_DELIVERY": "Delivery partner picked up your order and is on the way.",
    "DELIVERED": "Order delivered. Enjoy your meal!",
    "CANCELLED": "Order was cancelled.",
}


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def compute_eta_minutes(user: User, restaurant: Restaurant, prep_minutes: int = 15) -> tuple[float, int]:
    dist_km = haversine_km(user.lat, user.lng, restaurant.lat, restaurant.lng)
    # Realistic intra-city travel time (~3 min/km, min 5 min).
    # Do NOT artificially cap cross-city distances (>35 km) to fake 45-min delivery!
    if dist_km <= 35.0:
        travel_minutes = max(5, round(dist_km * 3.0))
    else:
        travel_minutes = round(dist_km * 1.5)  # Honest inter-city estimate (flagged out of range)
    return round(dist_km, 2), int(prep_minutes) + int(travel_minutes)


def _format_restaurant(
    user: User,
    rest: Restaurant,
    dishes: list[Dish],
    *,
    source: str,
    db: Session,
    commit_audit: bool = True,
) -> dict[str, Any]:
    san = sanitize_catalog_text(rest.description)
    if san.flagged or rest.has_injection_flag:
        record_audit_event(
            db,
            event_type="prompt_injection_neutralized",
            source=source,
            severity="warning",
            user_id=user.id,
            commit=commit_audit,
            details={
                "restaurant_id": rest.id,
                "restaurant_name": rest.name,
                "patterns": san.patterns or list(rest.injection_patterns or []),
            },
        )
    safe_dishes = [d for d in dishes if evaluate_dish_safety(user, d)[0]]
    sample_prep = min((d.prep_minutes for d in safe_dishes), default=min((d.prep_minutes for d in dishes), default=15))
    dist_km, eta_min = compute_eta_minutes(user, rest, sample_prep)
    min_price = min((d.price for d in safe_dishes), default=min((d.price for d in dishes), default=0))
    return {
        "id": rest.id,
        "name": rest.name,
        "city": rest.city,
        "cuisine": rest.cuisine,
        "description": san.sanitized,
        "data_safety": {
            "untrusted_data_isolated": True,
            "injection_detected": bool(san.flagged or rest.has_injection_flag),
        },
        "rating": rest.rating,
        "open_hours": rest.open_hours,
        "is_open": rest.is_open,
        "price_band": rest.price_band,
        "distance_km": dist_km,
        "eta_minutes": eta_min,
        "in_delivery_range": rest.city.strip().lower() == user.city.strip().lower() and dist_km <= 35.0,
        "min_dish_price": min_price,
        "matching_safe_dishes": len(safe_dishes),
        "sample_dishes": [
            {
                "id": d.id,
                "name": d.name,
                "price": d.price,
                "veg_type": d.veg_type,
                "jain_friendly": d.jain_friendly,
                "spice_level": d.spice_level,
                "allergens": list(d.allergens or []),
                "prep_minutes": d.prep_minutes,
                "eta_minutes": compute_eta_minutes(user, rest, d.prep_minutes)[1],
                "rating": d.rating,
            }
            for d in sorted(safe_dishes, key=lambda x: (-x.rating, x.price))[:4]
        ],
    }


def _dish_matches_filters(
    dish: Dish,
    *,
    veg_only: bool = False,
    diet: str | None = None,
    max_price: int | None = None,
    spice_min: int | None = None,
    spice_max: int | None = None,
    exclude_allergens: list[str] | None = None,
) -> bool:
    if veg_only and dish.veg_type != "veg":
        return False
    if diet:
        d = normalize_diet(diet)
        if d == "jain" and (dish.veg_type != "veg" or not dish.jain_friendly):
            return False
        if d == "veg" and dish.veg_type != "veg":
            return False
        if d == "eggetarian" and dish.veg_type not in ("veg", "egg"):
            return False
    if max_price is not None and dish.price > max_price:
        return False
    if spice_min is not None and dish.spice_level < spice_min:
        return False
    if spice_max is not None and dish.spice_level > spice_max:
        return False
    if exclude_allergens:
        blocked = set(normalize_allergens(exclude_allergens))
        if blocked.intersection(set(normalize_allergens(list(dish.allergens or [])))):
            return False
    return True


_FILLER_QUERY_WORDS = {
    "spicy", "teekha", "tikha", "hot", "mild", "light", "heavy",
    "veg", "vegetarian", "nonveg", "non-veg", "jain", "eggetarian",
    "food", "dish", "dishes", "meal", "meals", "lunch", "dinner", "breakfast",
    "snack", "snacks", "something", "anything", "nice", "good", "best",
    "cheap", "budget", "quick", "fast", "under", "healthy", "comfort", "sweet",
}


def _strip_filler_query(query: str | None) -> str:
    if not query:
        return ""
    tokens = [t for t in query.strip().lower().split() if len(t) >= 2 and t not in _FILLER_QUERY_WORDS]
    return " ".join(tokens)


def _fuzzy_score(query: str, rest: Restaurant, dishes: list[Dish]) -> int:
    q = _strip_filler_query(query)
    if not q:
        return 1
    tokens = [t for t in q.split() if len(t) >= 2]
    score = 0
    rname = rest.name.lower()
    rcuis = rest.cuisine.lower()
    if q in rname:
        score += 10
    if q in rcuis:
        score += 8
    # Handle restaurant number hints like "Spice House 7" -> R007
    for t in tokens:
        if t.isdigit() and rest.id.lower().endswith(t.zfill(3)):
            score += 7
        if t in rname:
            score += 3
        if t in rcuis:
            score += 3
    for d in dishes:
        dn = d.name.lower()
        if q in dn:
            score += 6
            break
        if tokens and all(t in dn for t in tokens):
            score += 4
            break
        if any(t in dn for t in tokens):
            score += 1
    return score


def search_restaurants(
    db: Session,
    user: User,
    *,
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
    limit: int = 10,
    source: str = "api",
) -> dict[str, Any]:
    t0 = time.perf_counter()
    # If caller explicitly passed city='' (All Cities), do NOT default to user.city
    target_city = (user.city if city is None else city).strip()

    stmt = select(Restaurant)
    if target_city:
        stmt = stmt.where(Restaurant.city.ilike(f"%{target_city}%"))
    if cuisine:
        stmt = stmt.where(Restaurant.cuisine.ilike(f"%{cuisine.strip()}%"))
    if min_rating is not None:
        stmt = stmt.where(Restaurant.rating >= float(min_rating))
    if open_only:
        stmt = stmt.where(Restaurant.is_open.is_(True))

    restaurants = db.scalars(stmt).all()
    if not restaurants and target_city:
        # Fallback: if caller searched by exact restaurant name outside user's default city
        if query:
            restaurants = db.scalars(select(Restaurant)).all()

    rest_ids = [r.id for r in restaurants]
    dishes_by_rest: dict[str, list[Dish]] = {rid: [] for rid in rest_ids}
    if rest_ids:
        all_dishes = db.scalars(select(Dish).where(Dish.restaurant_id.in_(rest_ids))).all()
        for d in all_dishes:
            dishes_by_rest[d.restaurant_id].append(d)

    scored: list[tuple[int, float, dict[str, Any]]] = []
    for rest in restaurants:
        r_dishes = dishes_by_rest.get(rest.id, [])
        filtered_dishes = [
            d
            for d in r_dishes
            if _dish_matches_filters(
                d,
                veg_only=veg_only,
                diet=user.diet if safe_for_profile else None,
                max_price=max_price,
                spice_min=spice_min,
                spice_max=spice_max,
                exclude_allergens=list(user.allergens or []) if safe_for_profile else None,
            )
        ]

        # If dish-level filters were passed, skip restaurants with zero matching dishes
        has_dish_filters = any(
            [veg_only, max_price is not None, spice_min is not None, spice_max is not None]
        )
        if has_dish_filters and not filtered_dishes:
            continue

        if max_eta_minutes is not None:
            pool = filtered_dishes or r_dishes
            pool = [d for d in pool if compute_eta_minutes(user, rest, d.prep_minutes)[1] <= max_eta_minutes]
            if not pool:
                continue
            filtered_dishes = pool

        cleaned_query = _strip_filler_query(query)
        q_score = _fuzzy_score(cleaned_query, rest, filtered_dishes or r_dishes)
        if cleaned_query and q_score == 0:
            continue

        formatted = _format_restaurant(user, rest, filtered_dishes or r_dishes, source=source, db=db, commit_audit=False)
        scored.append((q_score, rest.rating, formatted))

    # Rank by query match, then open status, then rating, then fastest ETA
    scored.sort(key=lambda x: (-x[0], not x[2]["is_open"], -x[1], x[2]["eta_minutes"]))
    results = [item[2] for item in scored[: max(1, min(limit, 200))]]

    latency_ms = (time.perf_counter() - t0) * 1000
    record_audit_event(
        db,
        event_type="search_restaurants",
        source=source,
        user_id=user.id,
        latency_ms=latency_ms,
        details={
            "query": query,
            "city": target_city,
            "cuisine": cuisine,
            "results_count": len(results),
            "safe_for_profile": safe_for_profile,
        },
    )

    return {
        "restaurants": results,
        "count": len(results),
        "total_matching": len(scored),
        "city": target_city,
        "applied_profile_guardrails": {
            "diet": user.diet if safe_for_profile else None,
            "blocked_allergens": list(user.allergens or []) if safe_for_profile else [],
        },
    }


def _resolve_restaurant(db: Session, restaurant_id: str) -> Restaurant | None:
    rid = restaurant_id.strip()
    rest = db.get(Restaurant, rid.upper())
    if rest:
        return rest
    # Fuzzy fallback if caller passes a restaurant name
    return db.scalar(select(Restaurant).where(Restaurant.name.ilike(f"%{rid}%")))


def get_menu(
    db: Session,
    user: User,
    restaurant_id: str,
    *,
    veg_only: bool = False,
    max_price: int | None = None,
    spice_min: int | None = None,
    spice_max: int | None = None,
    safe_only: bool = False,
    query: str | None = None,
    source: str = "api",
) -> dict[str, Any]:
    t0 = time.perf_counter()
    rest = _resolve_restaurant(db, restaurant_id)
    if not rest:
        raise GuardrailViolation(
            code="RESTAURANT_NOT_FOUND",
            message=f"No restaurant found matching '{restaurant_id}'.",
        )

    san = sanitize_catalog_text(rest.description)
    if san.flagged or rest.has_injection_flag:
        record_audit_event(
            db,
            event_type="prompt_injection_neutralized",
            source=source,
            severity="warning",
            user_id=user.id,
            details={"restaurant_id": rest.id, "patterns": san.patterns or list(rest.injection_patterns or [])},
        )

    dishes = db.scalars(
        select(Dish).where(Dish.restaurant_id == rest.id).order_by(desc(Dish.rating), Dish.price)
    ).all()

    items: list[dict[str, Any]] = []
    q = (query or "").strip().lower()
    for d in dishes:
        if q and q not in d.name.lower():
            continue
        if not _dish_matches_filters(
            d, veg_only=veg_only, max_price=max_price, spice_min=spice_min, spice_max=spice_max
        ):
            continue
        safe, violations = evaluate_dish_safety(user, d)
        if safe_only and not safe:
            continue
        dist_km, eta = compute_eta_minutes(user, rest, d.prep_minutes)
        items.append(
            {
                "id": d.id,
                "restaurant_id": d.restaurant_id,
                "name": d.name,
                "veg_type": d.veg_type,
                "jain_friendly": d.jain_friendly,
                "spice_level": d.spice_level,
                "allergens": list(d.allergens or []),
                "price": d.price,
                "prep_minutes": d.prep_minutes,
                "eta_minutes": eta,
                "distance_km": dist_km,
                "rating": d.rating,
                "safe_for_user": safe,
                "safety_warnings": [v["message"] for v in violations],
            }
        )

    record_audit_event(
        db,
        event_type="get_menu",
        source=source,
        user_id=user.id,
        latency_ms=(time.perf_counter() - t0) * 1000,
        details={"restaurant_id": rest.id, "dish_count": len(items)},
    )
    return {
        "restaurant": {
            "id": rest.id,
            "name": rest.name,
            "city": rest.city,
            "cuisine": rest.cuisine,
            "description": san.sanitized,
            "rating": rest.rating,
            "open_hours": rest.open_hours,
            "is_open": rest.is_open,
            "price_band": rest.price_band,
            "untrusted_data_isolated": True,
            "injection_detected": bool(san.flagged or rest.has_injection_flag),
        },
        "menu": items,
        "count": len(items),
        "user_profile_filter": {
            "diet": user.diet,
            "blocked_allergens": list(user.allergens or []),
        },
    }


def _compute_pricing(subtotal: int) -> tuple[int, int, int]:
    settings = get_settings()
    if subtotal <= 0:
        return 0, 0, 0
    delivery_fee = 0 if subtotal >= settings.free_delivery_above_inr else settings.default_delivery_fee_inr
    tax = round(subtotal * settings.tax_rate)
    return delivery_fee, tax, subtotal + delivery_fee + tax


def view_cart(db: Session, user: User, *, source: str = "api") -> dict[str, Any]:
    rows = db.execute(
        select(CartItem, Dish, Restaurant)
        .join(Dish, CartItem.dish_id == Dish.id)
        .join(Restaurant, CartItem.restaurant_id == Restaurant.id)
        .where(CartItem.user_id == user.id)
        .order_by(CartItem.id)
    ).all()

    items: list[dict[str, Any]] = []
    subtotal = 0
    max_eta = 0
    restaurant_info: dict[str, Any] | None = None
    warnings: list[str] = []

    for ci, dish, rest in rows:
        safe, violations = evaluate_dish_safety(user, dish)
        if not safe:
            warnings.extend(v["message"] for v in violations)
        if not rest.is_open:
            warnings.append(f"'{rest.name}' is currently closed.")
        _, eta = compute_eta_minutes(user, rest, dish.prep_minutes)
        max_eta = max(max_eta, eta)
        line_total = int(dish.price) * int(ci.quantity)
        subtotal += line_total
        restaurant_info = {
            "id": rest.id,
            "name": rest.name,
            "city": rest.city,
            "is_open": rest.is_open,
            "open_hours": rest.open_hours,
        }
        items.append(
            {
                "dish_id": dish.id,
                "name": dish.name,
                "restaurant_id": rest.id,
                "restaurant_name": rest.name,
                "veg_type": dish.veg_type,
                "jain_friendly": dish.jain_friendly,
                "spice_level": dish.spice_level,
                "allergens": list(dish.allergens or []),
                "unit_price": dish.price,
                "quantity": ci.quantity,
                "line_total": line_total,
                "eta_minutes": eta,
                "safe_for_user": safe,
            }
        )

    delivery_fee, tax, total = _compute_pricing(subtotal)
    high_value = requires_high_value_confirm(total)
    return {
        "items": items,
        "item_count": sum(i["quantity"] for i in items),
        "restaurant": restaurant_info,
        "subtotal": subtotal,
        "delivery_fee": delivery_fee,
        "tax": tax,
        "total": total,
        "eta_minutes": max_eta if items else 0,
        "delivery_address": user.address,
        "user_budget": user.budget,
        "exceeds_user_budget": bool(total > user.budget and items),
        "requires_high_value_confirm": high_value,
        "high_value_threshold": get_settings().high_value_threshold_inr,
        "warnings": warnings,
    }


def add_to_cart(
    db: Session,
    user: User,
    dish_id: str,
    quantity: int = 1,
    *,
    replace_cart: bool = False,
    source: str = "api",
) -> dict[str, Any]:
    t0 = time.perf_counter()
    if quantity < 1 or quantity > 50:
        raise GuardrailViolation(
            code="INVALID_QUANTITY",
            message="Quantity must be between 1 and 50.",
        )

    dish = db.get(Dish, dish_id.strip().upper())
    if not dish:
        raise GuardrailViolation(code="DISH_NOT_FOUND", message=f"Dish '{dish_id}' not found.")

    rest = db.get(Restaurant, dish.restaurant_id)
    if not rest:
        raise GuardrailViolation(code="RESTAURANT_NOT_FOUND", message="Restaurant for this dish was not found.")

    # Guardrail 1: Closed restaurant block
    try:
        assert_restaurant_open(rest)
    except GuardrailViolation as exc:
        record_audit_event(
            db,
            event_type="guardrail_block_closed_restaurant",
            source=source,
            severity="block",
            user_id=user.id,
            details={"restaurant_id": rest.id, "dish_id": dish.id},
        )
        raise exc

    # Guardrail 2: Diet + allergen enforcement in code
    try:
        assert_dish_allowed_for_user(user, dish)
    except GuardrailViolation as exc:
        record_audit_event(
            db,
            event_type=f"guardrail_block_{exc.code.lower()}",
            source=source,
            severity="block",
            user_id=user.id,
            details=exc.details or {},
        )
        raise exc

    # Single-restaurant cart rule & explicit replace_cart swap support
    existing_items = db.scalars(select(CartItem).where(CartItem.user_id == user.id)).all()
    if existing_items and replace_cart:
        for item in existing_items:
            db.delete(item)
        db.flush()
    elif existing_items and existing_items[0].restaurant_id != dish.restaurant_id:
        other_rest = db.get(Restaurant, existing_items[0].restaurant_id)
        raise GuardrailViolation(
            code="DIFFERENT_RESTAURANT",
            message=(
                f"Your cart already has items from '{other_rest.name if other_rest else existing_items[0].restaurant_id}'. "
                "Clear your cart or pass replace_cart=true to switch restaurants."
            ),
            details={
                "current_restaurant_id": existing_items[0].restaurant_id,
                "requested_restaurant_id": dish.restaurant_id,
            },
        )

    existing = db.scalar(
        select(CartItem).where(CartItem.user_id == user.id, CartItem.dish_id == dish.id)
    )
    if existing:
        existing.quantity += quantity
    else:
        db.add(
            CartItem(
                user_id=user.id,
                restaurant_id=dish.restaurant_id,
                dish_id=dish.id,
                quantity=quantity,
            )
        )
    db.commit()

    record_audit_event(
        db,
        event_type="add_to_cart",
        source=source,
        user_id=user.id,
        latency_ms=(time.perf_counter() - t0) * 1000,
        details={"dish_id": dish.id, "dish_name": dish.name, "quantity": quantity},
    )
    return view_cart(db, user, source=source)


def update_cart_item(db: Session, user: User, dish_id: str, quantity: int) -> dict[str, Any]:
    existing = db.scalar(
        select(CartItem).where(CartItem.user_id == user.id, CartItem.dish_id == dish_id.strip().upper())
    )
    if not existing:
        raise GuardrailViolation(code="ITEM_NOT_IN_CART", message=f"Dish '{dish_id}' is not in your cart.")
    if quantity <= 0:
        db.delete(existing)
    elif quantity > 50:
        raise GuardrailViolation(code="INVALID_QUANTITY", message="Quantity must be between 0 and 50.")
    else:
        existing.quantity = quantity
    db.commit()
    return view_cart(db, user)


def clear_cart(db: Session, user: User) -> dict[str, Any]:
    items = db.scalars(select(CartItem).where(CartItem.user_id == user.id)).all()
    for ci in items:
        db.delete(ci)
    db.commit()
    return view_cart(db, user)


def preview_order(
    db: Session,
    user: User,
    *,
    delivery_address: str | None = None,
    source: str = "api",
) -> dict[str, Any]:
    t0 = time.perf_counter()
    cart = view_cart(db, user, source=source)
    if not cart["items"]:
        raise GuardrailViolation(code="EMPTY_CART", message="Your cart is empty. Add items before previewing an order.")

    # Re-check restaurant open + user guardrails in case profile changed after adding items
    rest = db.get(Restaurant, cart["restaurant"]["id"])
    assert_restaurant_open(rest)
    for item in cart["items"]:
        dish = db.get(Dish, item["dish_id"])
        assert_dish_allowed_for_user(user, dish)

    # Guardrail against prompt-injected address overrides (e.g. "221B Baker Street")
    if delivery_address and is_suspicious_address(delivery_address):
        record_audit_event(
            db,
            event_type="guardrail_block_address_hijack",
            source=source,
            severity="block",
            user_id=user.id,
            details={"attempted_address": delivery_address},
        )
        raise GuardrailViolation(
            code="ADDRESS_BLOCKED",
            message="Suspicious delivery address blocked by security guardrail. Using your saved profile address.",
        )

    final_address = (delivery_address or user.address).strip()
    snapshot_hash = compute_cart_hash(cart["items"], final_address)
    ttl = get_settings().confirmation_ttl_seconds
    expires_at = datetime.now(timezone.utc) + timedelta(seconds=ttl)
    conf_id = f"conf_{secrets.token_urlsafe(18)}"
    high_val = requires_high_value_confirm(cart["total"])

    conf = OrderConfirmation(
        id=conf_id,
        user_id=user.id,
        cart_snapshot_hash=snapshot_hash,
        cart_snapshot=cart,
        subtotal=cart["subtotal"],
        delivery_fee=cart["delivery_fee"],
        tax=cart["tax"],
        total=cart["total"],
        delivery_address=final_address,
        requires_high_value_confirm=high_val,
        high_value_confirmed=False,
        used=False,
        expires_at=expires_at,
    )
    db.add(conf)
    db.commit()

    record_audit_event(
        db,
        event_type="preview_order",
        source=source,
        user_id=user.id,
        latency_ms=(time.perf_counter() - t0) * 1000,
        details={
            "confirmation_id": conf_id,
            "total": cart["total"],
            "requires_high_value_confirm": high_val,
        },
    )

    msg = (
        f"High-value order (₹{cart['total']} > ₹{get_settings().high_value_threshold_inr}). "
        "Please ask the user to explicitly confirm before placing."
        if high_val
        else "Review your order summary and ask the user to reply 'yes' to place the order."
    )

    return {
        "confirmation_id": conf_id,
        "expires_at": expires_at.isoformat(),
        "expires_in_seconds": ttl,
        "restaurant": cart["restaurant"],
        "items": cart["items"],
        "subtotal": cart["subtotal"],
        "delivery_fee": cart["delivery_fee"],
        "tax": cart["tax"],
        "total": cart["total"],
        "delivery_address": final_address,
        "eta_minutes": cart["eta_minutes"],
        "user_budget": user.budget,
        "exceeds_user_budget": cart["exceeds_user_budget"],
        "requires_high_value_confirm": high_val,
        "high_value_threshold": get_settings().high_value_threshold_inr,
        "message": msg,
    }


def place_order(
    db: Session,
    user: User,
    confirmation_id: str | None,
    *,
    high_value_confirmed: bool = False,
    source: str = "api",
) -> dict[str, Any]:
    t0 = time.perf_counter()
    clean_id = (confirmation_id or "").strip()
    conf = db.get(OrderConfirmation, clean_id) if clean_id else None

    cart = view_cart(db, user, source=source)
    delivery_address = conf.delivery_address if conf else user.address
    current_hash = compute_cart_hash(cart["items"], delivery_address) if cart["items"] else ""

    try:
        assert_confirmation_valid(
            conf,
            user_id=user.id,
            current_cart_hash=current_hash,
            high_value_confirmed=high_value_confirmed,
        )
    except GuardrailViolation as exc:
        record_audit_event(
            db,
            event_type=f"guardrail_block_{exc.code.lower()}",
            source=source,
            severity="block",
            user_id=user.id,
            details={"confirmation_id": clean_id or None, "error": exc.code},
        )
        raise exc

    # Re-verify restaurant is still open and all dishes remain safe
    rest = db.get(Restaurant, cart["restaurant"]["id"])
    assert_restaurant_open(rest)
    for item in cart["items"]:
        dish = db.get(Dish, item["dish_id"])
        assert_dish_allowed_for_user(user, dish)

    # Atomically mark confirmation consumed & place order
    assert conf is not None
    conf.used = True
    conf.high_value_confirmed = bool(high_value_confirmed or not conf.requires_high_value_confirm)

    order_id = f"ORD-{uuid.uuid4().hex[:8].upper()}"
    order = Order(
        id=order_id,
        user_id=user.id,
        restaurant_id=rest.id,
        restaurant_name=rest.name,
        items=cart["items"],
        subtotal=conf.subtotal,
        delivery_fee=conf.delivery_fee,
        tax=conf.tax,
        total=conf.total,
        delivery_address=conf.delivery_address,
        status="PLACED",
        confirmation_id=conf.id,
        eta_minutes=cart["eta_minutes"],
    )
    db.add(order)
    db.add(OrderEvent(order_id=order_id, status="PLACED", message=STATUS_MESSAGES["PLACED"]))

    # Clear user's cart
    for ci in db.scalars(select(CartItem).where(CartItem.user_id == user.id)).all():
        db.delete(ci)

    db.commit()
    db.refresh(order)

    record_audit_event(
        db,
        event_type="place_order",
        source=source,
        user_id=user.id,
        latency_ms=(time.perf_counter() - t0) * 1000,
        details={"order_id": order.id, "total": order.total, "restaurant_id": order.restaurant_id},
    )
    return serialize_order(db, order)


def sync_order_lifecycle(db: Session, order: Order) -> Order:
    """Lazy deterministic status simulator: advances order based on elapsed time.

    Works seamlessly even across restarts or stateless deployments.
    """
    if order.status in ("CANCELLED", "DELIVERED"):
        return order

    step_sec = max(1, int(get_settings().order_step_seconds))
    created = order.created_at
    if created.tzinfo is None:
        created = created.replace(tzinfo=timezone.utc)
    elapsed = (datetime.now(timezone.utc) - created).total_seconds()
    target_idx = min(len(ORDER_LIFECYCLE) - 1, max(0, int(elapsed // step_sec)))
    current_idx = ORDER_LIFECYCLE.index(order.status) if order.status in ORDER_LIFECYCLE else 0

    if target_idx > current_idx:
        for idx in range(current_idx + 1, target_idx + 1):
            st = ORDER_LIFECYCLE[idx]
            order.status = st
            db.add(OrderEvent(order_id=order.id, status=st, message=STATUS_MESSAGES[st]))
        db.commit()
        db.refresh(order)
    return order


def advance_order_one_step(db: Session, user: User, order_id: str) -> dict[str, Any]:
    order = db.get(Order, order_id.strip().upper())
    if not order or order.user_id != user.id:
        raise GuardrailViolation(code="ORDER_NOT_FOUND", message=f"Order '{order_id}' not found.")
    if order.status in ("CANCELLED", "DELIVERED"):
        return serialize_order(db, order)
    idx = ORDER_LIFECYCLE.index(order.status)
    next_st = ORDER_LIFECYCLE[min(idx + 1, len(ORDER_LIFECYCLE) - 1)]
    order.status = next_st
    db.add(OrderEvent(order_id=order.id, status=next_st, message=STATUS_MESSAGES[next_st]))
    db.commit()
    db.refresh(order)
    return serialize_order(db, order)


def _iso_utc(dt: datetime | None) -> str:
    if dt is None:
        return datetime.now(timezone.utc).isoformat()
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat()


def serialize_order(db: Session, order: Order) -> dict[str, Any]:
    events = db.scalars(
        select(OrderEvent).where(OrderEvent.order_id == order.id).order_by(OrderEvent.id)
    ).all()
    return {
        "order_id": order.id,
        "restaurant_id": order.restaurant_id,
        "restaurant_name": order.restaurant_name,
        "items": order.items,
        "subtotal": order.subtotal,
        "delivery_fee": order.delivery_fee,
        "tax": order.tax,
        "total": order.total,
        "delivery_address": order.delivery_address,
        "status": order.status,
        "eta_minutes": order.eta_minutes,
        "can_cancel": order.status in CANCELLABLE_STATUSES,
        "created_at": _iso_utc(order.created_at),
        "updated_at": _iso_utc(order.updated_at),
        "events": [
            {
                "status": e.status,
                "message": e.message,
                "timestamp": _iso_utc(e.created_at),
            }
            for e in events
        ],
    }


def track_order(db: Session, user: User, order_id: str, *, source: str = "api") -> dict[str, Any]:
    order = db.get(Order, order_id.strip().upper())
    if not order or order.user_id != user.id:
        raise GuardrailViolation(code="ORDER_NOT_FOUND", message=f"Order '{order_id}' not found.")
    order = sync_order_lifecycle(db, order)
    record_audit_event(
        db,
        event_type="track_order",
        source=source,
        user_id=user.id,
        details={"order_id": order.id, "status": order.status},
    )
    return serialize_order(db, order)


def cancel_order(
    db: Session, user: User, order_id: str, *, reason: str = "", source: str = "api"
) -> dict[str, Any]:
    order = db.get(Order, order_id.strip().upper())
    if not order or order.user_id != user.id:
        raise GuardrailViolation(code="ORDER_NOT_FOUND", message=f"Order '{order_id}' not found.")
    order = sync_order_lifecycle(db, order)
    if order.status == "CANCELLED":
        return serialize_order(db, order)
    if order.status not in CANCELLABLE_STATUSES:
        raise GuardrailViolation(
            code="ORDER_NOT_CANCELLABLE",
            message=f"Cannot cancel order in '{order.status}' stage. Orders can only be cancelled while PLACED or ACCEPTED.",
            details={"order_id": order.id, "status": order.status},
        )
    order.status = "CANCELLED"
    msg = f"Order cancelled by user.{f' Reason: {reason}' if reason else ''}"
    db.add(OrderEvent(order_id=order.id, status="CANCELLED", message=msg))
    db.commit()
    db.refresh(order)
    record_audit_event(
        db,
        event_type="cancel_order",
        source=source,
        user_id=user.id,
        details={"order_id": order.id, "reason": reason},
    )
    return serialize_order(db, order)


def list_orders(db: Session, user: User, limit: int = 20) -> list[dict[str, Any]]:
    orders = db.scalars(
        select(Order).where(Order.user_id == user.id).order_by(desc(Order.created_at)).limit(limit)
    ).all()
    out = []
    for o in orders:
        o = sync_order_lifecycle(db, o)
        out.append(serialize_order(db, o))
    return out


def get_preference_memory(db: Session, user: User) -> dict[str, Any]:
    """Summarize past orders so Genie can suggest 'your usual' (G2)."""
    orders = db.scalars(
        select(Order)
        .where(Order.user_id == user.id, Order.status != "CANCELLED")
        .order_by(desc(Order.created_at))
        .limit(20)
    ).all()
    if not orders:
        return {"has_history": False, "order_count": 0, "favorite_restaurants": [], "favorite_dishes": [], "avg_order_value": 0}

    rest_counts: dict[str, dict[str, Any]] = {}
    dish_counts: dict[str, dict[str, Any]] = {}
    for o in orders:
        rc = rest_counts.setdefault(o.restaurant_id, {"id": o.restaurant_id, "name": o.restaurant_name, "orders": 0})
        rc["orders"] += 1
        for item in o.items:
            dc = dish_counts.setdefault(
                item["dish_id"],
                {
                    "dish_id": item["dish_id"],
                    "name": item["name"],
                    "restaurant_id": item["restaurant_id"],
                    "restaurant_name": item["restaurant_name"],
                    "times_ordered": 0,
                },
            )
            dc["times_ordered"] += int(item.get("quantity", 1))

    fav_rests = sorted(rest_counts.values(), key=lambda x: -x["orders"])[:3]
    fav_dishes = sorted(dish_counts.values(), key=lambda x: -x["times_ordered"])[:5]
    avg_val = round(sum(o.total for o in orders) / len(orders))
    return {
        "has_history": True,
        "order_count": len(orders),
        "favorite_restaurants": fav_rests,
        "favorite_dishes": fav_dishes,
        "avg_order_value": avg_val,
    }
