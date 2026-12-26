from __future__ import annotations

import secrets
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
REPORTS_DIR = DATA_DIR / "reports"


def _load_or_create_local_jwt_secret() -> str:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    secret_file = DATA_DIR / ".jwt_secret"
    if secret_file.exists():
        val = secret_file.read_text(encoding="utf-8").strip()
        if len(val) >= 32:
            return val
    val = secrets.token_urlsafe(48)
    secret_file.write_text(val, encoding="utf-8")
    return val


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR.parent.parent / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "AI Finance Agent API"
    app_env: str = "development"
    log_level: str = "INFO"

    # Database (100% free local SQLite by default; Supabase PostgreSQL ready via migrations)
    database_path: str = str(DATA_DIR / "finance.db")

    # Security & Auth
    jwt_secret_key: str = ""
    jwt_expire_minutes: int = 60 * 24 * 7  # 7 days
    cookie_secure: bool = False  # Set True in HTTPS production
    allowed_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    # Rate limits & input limits
    rate_limit_general_per_min: int = 120
    rate_limit_auth_per_min: int = 20
    rate_limit_analysis_per_hour: int = 40
    max_analysis_text_length: int = 10_000
    max_csv_size_bytes: int = 2 * 1024 * 1024  # 2 MB
    max_csv_rows: int = 2_000

    # LLM Provider (100% free local_free default; supports gemini, ollama, openai, anthropic)
    default_llm_provider: str = "local_free"
    fallback_llm_provider: str = "local_free"

    # Optional external free/paid provider keys (NEVER hardcoded)
    google_api_key: str = ""
    gemini_model_extraction: str = "gemini-3.5-flash-lite"
    gemini_model_analysis: str = "gemini-3.8-flash"

    ollama_base_url: str = "http://127.0.0.1:11434"
    ollama_model: str = "llama3.2"

    openai_api_key: str = ""
    openai_model_extraction: str = "gpt-6-luna"
    openai_model_analysis: str = "gpt-6.2-sol"
    openai_model_critic: str = "gpt-6.1-terra"

    anthropic_api_key: str = ""
    claude_model_analysis: str = "claude-sonnet-5-6"

    def get_jwt_secret(self) -> str:
        if self.jwt_secret_key and len(self.jwt_secret_key) >= 32:
            return self.jwt_secret_key
        return _load_or_create_local_jwt_secret()

    def get_allowed_origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]


settings = Settings()
DATA_DIR.mkdir(parents=True, exist_ok=True)
REPORTS_DIR.mkdir(parents=True, exist_ok=True)
