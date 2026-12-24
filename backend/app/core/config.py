"""Application configuration loaded from environment variables."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT_DIR = Path(__file__).resolve().parents[3]
DATA_DIR = ROOT_DIR / "data"
FRONTEND_DIST_DIR = ROOT_DIR / "frontend" / "dist"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ROOT_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = "development"
    app_name: str = "Twiggy Genie"
    app_version: str = "1.0.0"
    host: str = "0.0.0.0"
    port: int = 8000
    secret_key: str = "dev-twiggy-genie-secret-change-in-production"
    allowed_origins: str = "*"

    database_url: str = ""

    # Inference Router LLM providers (all optional; falls back gracefully)
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3-flash-preview"
    groq_api_key: str = ""
    groq_model: str = "llama-3.3-70b-versatile"
    openrouter_api_key: str = ""
    openrouter_model: str = "meta-llama/llama-3.3-70b-instruct:free"
    openai_api_key: str = ""
    openai_model: str = "gpt-4o-mini"

    # Guardrail policy parameters
    confirmation_ttl_seconds: int = 600
    high_value_threshold_inr: int = 2000
    default_delivery_fee_inr: int = 29
    free_delivery_above_inr: int = 499
    tax_rate: float = 0.05
    token_ttl_days: int = 30

    # Order lifecycle simulator
    order_step_seconds: int = 12

    @property
    def resolved_database_url(self) -> str:
        if self.database_url:
            url = self.database_url.strip()
            # Normalize legacy Heroku/Render/Neon URLs for SQLAlchemy 2.x
            if url.startswith("postgres://"):
                url = url.replace("postgres://", "postgresql://", 1)
            return url
        db_path = ROOT_DIR / "twiggy_genie.db"
        return f"sqlite:///{db_path}"

    @property
    def cors_origins(self) -> list[str]:
        if self.allowed_origins.strip() == "*":
            return ["*"]
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
