"""Application settings, read from environment variables (and a .env file if present)."""
from __future__ import annotations

import os
import secrets
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_DIR = BACKEND_DIR.parent
load_dotenv(PROJECT_DIR / ".env")
load_dotenv(BACKEND_DIR / ".env")

_EPHEMERAL_SECRET = secrets.token_urlsafe(48)


def _bool(name: str, default: bool) -> bool:
    return os.getenv(name, str(default)).strip().lower() in ("1", "true", "yes", "on")


@dataclass
class Settings:
    env: str
    database_url: str
    secret_key: str
    secret_is_ephemeral: bool
    token_hours: int
    gemini_api_key: str
    gemini_model: str
    gemini_timeout_s: float
    cors_origins: list
    enable_docs: bool
    chat_rate_limit: int
    auth_rate_limit: int
    demo_dir: Path


def get_settings() -> Settings:
    key = os.getenv("SECRET_KEY", "").strip()
    bad = (not key) or key.lower().startswith("change") or len(key) < 24
    return Settings(
        env=os.getenv("APP_ENV", "development"),
        database_url=os.getenv("DATABASE_URL", f"sqlite:///{(PROJECT_DIR / 'data' / 'ksrtc.db').as_posix()}"),
        secret_key=_EPHEMERAL_SECRET if bad else key,
        secret_is_ephemeral=bad,
        token_hours=int(os.getenv("TOKEN_EXPIRE_HOURS", "12")),
        gemini_api_key=os.getenv("GEMINI_API_KEY", "").strip(),
        gemini_model=os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip(),
        gemini_timeout_s=float(os.getenv("GEMINI_TIMEOUT_SECONDS", "15")),
        cors_origins=[o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",") if o.strip()],
        enable_docs=_bool("ENABLE_API_DOCS", os.getenv("APP_ENV", "development") != "production"),
        chat_rate_limit=int(os.getenv("CHAT_RATE_LIMIT_PER_MINUTE", "20")),
        auth_rate_limit=int(os.getenv("AUTH_RATE_LIMIT_PER_MINUTE", "10")),
        demo_dir=Path(os.getenv("DEMO_DATA_DIR", str(PROJECT_DIR / "data" / "demo"))),
    )


settings = get_settings()
