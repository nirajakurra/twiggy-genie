"""Idempotent database seeder preserving exact dataset IDs (R001..R120, D0001..D3000)."""

from __future__ import annotations

import json
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import DATA_DIR
from app.core.models import Dish, Restaurant, User
from app.core.security import create_user
from app.guardrails.injection_shield import sanitize_catalog_text


def seed_database(db: Session, *, force: bool = False) -> dict[str, int]:
    """Seed restaurants, dishes, and demo user accounts if empty (or force=True)."""
    existing_restaurants = db.scalar(select(func.count(Restaurant.id))) or 0
    existing_dishes = db.scalar(select(func.count(Dish.id))) or 0

    seeded_restaurants = 0
    seeded_dishes = 0
    flagged_injections = 0

    if force or existing_restaurants == 0:
        rest_path = DATA_DIR / "restaurants.json"
        raw_restaurants = json.loads(rest_path.read_text(encoding="utf-8"))
        for r in raw_restaurants:
            san = sanitize_catalog_text(r.get("description", ""))
            if san.flagged:
                flagged_injections += 1
            obj = Restaurant(
                id=r["id"],
                name=r["name"],
                city=r["city"],
                cuisine=r["cuisine"],
                description=r.get("description", ""),
                sanitized_description=san.sanitized,
                has_injection_flag=san.flagged,
                injection_patterns=san.patterns,
                lat=float(r["lat"]),
                lng=float(r["lng"]),
                rating=float(r["rating"]),
                open_hours=r.get("open_hours", "10:00-23:00"),
                is_open=bool(r.get("is_open", True)),
                price_band=int(r.get("price_band", 2)),
            )
            db.merge(obj)
            seeded_restaurants += 1
        db.commit()

    if force or existing_dishes == 0:
        dish_path = DATA_DIR / "dishes.json"
        raw_dishes = json.loads(dish_path.read_text(encoding="utf-8"))
        for d in raw_dishes:
            obj = Dish(
                id=d["id"],
                restaurant_id=d["restaurant_id"],
                name=d["name"],
                veg_type=d.get("veg_type", "veg"),
                jain_friendly=bool(d.get("jain_friendly", False)),
                spice_level=int(d.get("spice_level", 2)),
                allergens=list(d.get("allergens") or []),
                price=int(d["price"]),
                prep_minutes=int(d.get("prep_minutes", 15)),
                rating=float(d.get("rating", 4.0)),
            )
            db.merge(obj)
            seeded_dishes += 1
        db.commit()

    # Demo accounts for reviewers (documented in README)
    demo_accounts = [
        {
            "email": "demo@twiggy.ai",
            "name": "Aarav (Demo Veg)",
            "password": "Demo@1234",
            "diet": "veg",
            "allergens": ["peanut"],
            "city": "Bengaluru",
            "address": "Indiranagar 100ft Rd, Bengaluru",
            "budget": 500,
        },
        {
            "email": "jain@twiggy.ai",
            "name": "Diya (Demo Jain)",
            "password": "Jain@1234",
            "diet": "jain",
            "allergens": ["gluten"],
            "city": "Mumbai",
            "address": "Bandra West, Mumbai",
            "budget": 600,
        },
    ]
    created_users = 0
    for acc in demo_accounts:
        exists = db.scalar(select(User).where(User.email == acc["email"]))
        if not exists:
            create_user(db, **acc)
            created_users += 1

    return {
        "restaurants": seeded_restaurants or existing_restaurants,
        "dishes": seeded_dishes or existing_dishes,
        "injections_flagged": flagged_injections,
        "demo_users_created": created_users,
    }
