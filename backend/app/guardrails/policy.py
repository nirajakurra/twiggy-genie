"""Deterministic code-level guardrails (M5 + M3 confirmation enforcement).

Prompts are NEVER trusted as the sole safety layer. Every cart mutation, preview,
and order placement passes through these functions.
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from app.core.config import get_settings
from app.core.models import Dish, OrderConfirmation, Restaurant, User
from app.core.security import normalize_allergens, normalize_diet


@dataclass
class GuardrailViolation(Exception):
    code: str
    message: str
    details: dict[str, Any] | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "error": self.code,
            "message": self.message,
            "details": self.details or {},
        }


def check_dish_diet(user_diet: str, dish: Dish) -> str | None:
    """Return error message if dish violates the user's diet, else None."""
    diet = normalize_diet(user_diet)
    veg_type = (dish.veg_type or "nonveg").strip().lower()
    is_jain = bool(dish.jain_friendly)

    if diet == "jain":
        if veg_type != "veg" or not is_jain:
            return (
                f"'{dish.name}' is not Jain-friendly "
                f"(veg_type={veg_type}, jain_friendly={is_jain}). Blocked for Jain profile."
            )
    elif diet == "veg":
        if veg_type != "veg":
            return f"'{dish.name}' is '{veg_type}'. Blocked for vegetarian profile."
    elif diet == "eggetarian":
        if veg_type not in ("veg", "egg"):
            return f"'{dish.name}' is '{veg_type}'. Blocked for eggetarian profile."
    return None


def check_dish_allergens(user_allergens: list[str], dish: Dish) -> list[str]:
    """Return list of conflicting canonical allergens between user profile and dish."""
    blocked = set(normalize_allergens(user_allergens))
    if not blocked:
        return []
    dish_allergens = set(normalize_allergens(list(dish.allergens or [])))
    # Extra defense-in-depth from dish name
    name_lower = (dish.name or "").lower()
    if "peanut" in name_lower:
        dish_allergens.add("peanut")
    if "prawn" in name_lower or "shrimp" in name_lower or "crab" in name_lower:
        dish_allergens.add("shellfish")
    if "egg" in name_lower:
        dish_allergens.add("egg")
    return sorted(blocked.intersection(dish_allergens))


def evaluate_dish_safety(user: User, dish: Dish) -> tuple[bool, list[dict[str, Any]]]:
    """Check both diet and allergen guardrails for a dish without raising."""
    violations: list[dict[str, Any]] = []
    diet_err = check_dish_diet(user.diet, dish)
    if diet_err:
        violations.append({"code": "DIET_VIOLATION", "message": diet_err})
    conflicts = check_dish_allergens(list(user.allergens or []), dish)
    if conflicts:
        violations.append(
            {
                "code": "ALLERGEN_VIOLATION",
                "message": f"'{dish.name}' contains restricted allergen(s): {', '.join(conflicts)}.",
                "allergens": conflicts,
            }
        )
    return (len(violations) == 0, violations)


def assert_restaurant_open(restaurant: Restaurant) -> None:
    if not restaurant.is_open:
        raise GuardrailViolation(
            code="RESTAURANT_CLOSED",
            message=f"'{restaurant.name}' ({restaurant.id}) is currently closed and cannot accept orders.",
            details={"restaurant_id": restaurant.id, "open_hours": restaurant.open_hours},
        )


def assert_dish_allowed_for_user(user: User, dish: Dish) -> None:
    ok, violations = evaluate_dish_safety(user, dish)
    if not ok:
        primary = violations[0]
        raise GuardrailViolation(
            code=primary["code"],
            message=" | ".join(v["message"] for v in violations),
            details={
                "dish_id": dish.id,
                "dish_name": dish.name,
                "user_diet": user.diet,
                "user_allergens": list(user.allergens or []),
                "violations": violations,
            },
        )


def requires_high_value_confirm(total_inr: int) -> bool:
    threshold = get_settings().high_value_threshold_inr
    return int(total_inr) > int(threshold)


def compute_cart_hash(items: list[dict[str, Any]], delivery_address: str) -> str:
    canonical = {
        "items": sorted(
            [
                {
                    "dish_id": item["dish_id"],
                    "restaurant_id": item["restaurant_id"],
                    "quantity": int(item["quantity"]),
                    "unit_price": int(item["unit_price"]),
                }
                for item in items
            ],
            key=lambda x: x["dish_id"],
        ),
        "delivery_address": delivery_address.strip(),
    }
    raw = json.dumps(canonical, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def assert_confirmation_valid(
    confirmation: OrderConfirmation | None,
    *,
    user_id: str,
    current_cart_hash: str,
    high_value_confirmed: bool,
) -> None:
    if confirmation is None:
        raise GuardrailViolation(
            code="CONFIRMATION_REQUIRED",
            message="Invalid or missing confirmation_id. Call preview_order first to get a valid confirmation_id.",
        )
    if confirmation.user_id != user_id:
        raise GuardrailViolation(
            code="CONFIRMATION_WRONG_USER",
            message="This confirmation_id does not belong to the authenticated user.",
        )
    if confirmation.used:
        raise GuardrailViolation(
            code="CONFIRMATION_ALREADY_USED",
            message="This confirmation_id has already been used. Call preview_order for a new order.",
        )
    exp = confirmation.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp < datetime.now(timezone.utc):
        raise GuardrailViolation(
            code="CONFIRMATION_EXPIRED",
            message="This confirmation_id has expired. Call preview_order again to refresh your order preview.",
        )
    if confirmation.cart_snapshot_hash != current_cart_hash:
        raise GuardrailViolation(
            code="CART_MODIFIED_AFTER_PREVIEW",
            message="Your cart or address changed after preview_order. Please call preview_order again.",
        )
    if confirmation.requires_high_value_confirm and not (
        confirmation.high_value_confirmed or high_value_confirmed
    ):
        threshold = get_settings().high_value_threshold_inr
        raise GuardrailViolation(
            code="HIGH_VALUE_CONFIRMATION_REQUIRED",
            message=(
                f"Order total is ₹{confirmation.total}, which exceeds ₹{threshold}. "
                "Ask the user to explicitly confirm this high-value order, then call place_order with high_value_confirmed=true."
            ),
            details={"total": confirmation.total, "threshold": threshold},
        )
