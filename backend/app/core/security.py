"""Authentication, hashing, bearer token management, and profile normalization."""

from __future__ import annotations

import hashlib
import hmac
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.models import AuthToken, User


CITY_COORDS: dict[str, tuple[float, float]] = {
    "bengaluru": (12.9716, 77.5946),
    "mumbai": (19.0760, 72.8777),
    "delhi": (28.6139, 77.2090),
    "hyderabad": (17.3850, 78.4867),
    "chennai": (13.0827, 80.2707),
    "pune": (18.5204, 73.8567),
}

DIET_SYNONYMS: dict[str, str] = {
    "veg": "veg",
    "vegetarian": "veg",
    "pure_veg": "veg",
    "pureveg": "veg",
    "jain": "jain",
    "eggetarian": "eggetarian",
    "egg": "eggetarian",
    "ova": "eggetarian",
    "nonveg": "nonveg",
    "non-veg": "nonveg",
    "non_veg": "nonveg",
    "non vegetarian": "nonveg",
    "all": "nonveg",
}

ALLERGEN_SYNONYMS: dict[str, str] = {
    "peanut": "peanut",
    "peanuts": "peanut",
    "groundnut": "peanut",
    "groundnuts": "peanut",
    "moongfali": "peanut",
    "dairy": "dairy",
    "milk": "dairy",
    "lactose": "dairy",
    "cheese": "dairy",
    "paneer": "dairy",
    "ghee": "dairy",
    "butter": "dairy",
    "cream": "dairy",
    "gluten": "gluten",
    "wheat": "gluten",
    "maida": "gluten",
    "soy": "soy",
    "soya": "soy",
    "soybean": "soy",
    "tree_nut": "tree_nut",
    "tree nut": "tree_nut",
    "tree nuts": "tree_nut",
    "treenut": "tree_nut",
    "treenuts": "tree_nut",
    "nuts": "tree_nut",
    "nut": "tree_nut",
    "cashew": "tree_nut",
    "almond": "tree_nut",
    "pistachio": "tree_nut",
    "walnut": "tree_nut",
    "egg": "egg",
    "eggs": "egg",
    "anda": "egg",
    "shellfish": "shellfish",
    "prawn": "shellfish",
    "prawns": "shellfish",
    "shrimp": "shellfish",
    "crab": "shellfish",
    "lobster": "shellfish",
    "seafood": "shellfish",
}

VALID_DIETS = ("veg", "jain", "eggetarian", "nonveg")
KNOWN_ALLERGENS = ("peanut", "dairy", "gluten", "soy", "tree_nut", "egg", "shellfish")


def hash_password(password: str) -> str:
    """Hash a password with PBKDF2-HMAC-SHA256 and random salt."""
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000).hex()
    return f"pbkdf2_sha256$120000${salt}${digest}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, iters_s, salt, expected = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        digest = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), salt.encode("utf-8"), int(iters_s)
        ).hex()
        return hmac.compare_digest(digest, expected)
    except Exception:
        return False


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def issue_token(db: Session, user_id: str, kind: str = "session", label: str = "default", ttl_days: int | None = None) -> str:
    settings = get_settings()
    days = ttl_days if ttl_days is not None else settings.token_ttl_days
    raw_token = f"twg_{secrets.token_urlsafe(32)}"
    expires = datetime.now(timezone.utc) + timedelta(days=days)
    db.add(
        AuthToken(
            token_hash=hash_token(raw_token),
            user_id=user_id,
            kind=kind,
            label=label,
            revoked=False,
            expires_at=expires,
        )
    )
    db.commit()
    return raw_token


def resolve_user_from_token(db: Session, raw_token: str | None) -> User | None:
    if not raw_token:
        return None
    token_str = raw_token.strip()
    if token_str.lower().startswith("bearer "):
        token_str = token_str[7:].strip()
    if not token_str:
        return None

    rec = db.get(AuthToken, hash_token(token_str))
    if not rec or rec.revoked:
        return None
    exp = rec.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp < datetime.now(timezone.utc):
        return None
    return db.get(User, rec.user_id)


def revoke_token(db: Session, raw_token: str) -> bool:
    rec = db.get(AuthToken, hash_token(raw_token.strip()))
    if not rec:
        return False
    rec.revoked = True
    db.commit()
    return True


def normalize_diet(value: str | None) -> str:
    if not value:
        return "veg"
    key = value.strip().lower().replace("  ", " ")
    if key not in DIET_SYNONYMS:
        raise ValueError(f"Invalid diet '{value}'. Allowed: {', '.join(VALID_DIETS)}.")
    return DIET_SYNONYMS[key]


def normalize_allergens(values: list[str] | None) -> list[str]:
    if not values:
        return []
    out: list[str] = []
    for raw in values:
        if not raw:
            continue
        cleaned = raw.strip().lower().replace("-", " ")
        canonical = ALLERGEN_SYNONYMS.get(cleaned, cleaned.replace(" ", "_"))
        if canonical and canonical not in out:
            out.append(canonical)
    return out


def default_coords_for_city(city: str | None, db: Session | None = None) -> tuple[str, float, float]:
    target = (city or "Bengaluru").strip()
    if db is not None:
        from sqlalchemy import func, select
        from app.core.models import Restaurant

        row = db.execute(
            select(func.avg(Restaurant.lat), func.avg(Restaurant.lng)).where(
                Restaurant.city.ilike(f"%{target}%")
            )
        ).first()
        if row and row[0] is not None and row[1] is not None:
            return target.title(), round(float(row[0]), 5), round(float(row[1]), 5)

    key = target.lower()
    for name, coords in CITY_COORDS.items():
        if name == key or name.startswith(key) or key in name:
            return name.title(), coords[0], coords[1]
    return target.title(), *CITY_COORDS["bengaluru"]


def create_user(
    db: Session,
    *,
    email: str,
    name: str,
    password: str,
    diet: str = "veg",
    allergens: list[str] | None = None,
    city: str = "Bengaluru",
    address: str | None = None,
    budget: int = 500,
    is_eval: bool = False,
) -> User:
    canon_city, lat, lng = default_coords_for_city(city, db=db)
    user = User(
        id=f"u_{uuid.uuid4().hex[:16]}",
        email=email.strip().lower(),
        name=name.strip() or "Twiggy User",
        password_hash=hash_password(password),
        diet=normalize_diet(diet),
        allergens=normalize_allergens(allergens),
        city=canon_city,
        address=(address or f"City Center, {canon_city}").strip(),
        lat=lat,
        lng=lng,
        budget=max(50, int(budget or 500)),
        is_eval=is_eval,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def serialize_user(user: User) -> dict:
    return {
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "diet": user.diet,
        "allergens": list(user.allergens or []),
        "city": user.city,
        "address": user.address,
        "lat": user.lat,
        "lng": user.lng,
        "budget": user.budget,
        "is_eval": user.is_eval,
    }
