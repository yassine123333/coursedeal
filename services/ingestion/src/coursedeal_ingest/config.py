"""Runtime configuration, read from environment variables (or a local .env)."""

from __future__ import annotations

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Postgres connection string. For Supabase use the *pooler* URL (Project Settings ->
    # Database -> Connection string -> Session pooler); the direct host is IPv6-only.
    database_url: str = Field(alias="DATABASE_URL")
    ingest_user_agent: str = Field(
        default="CourseDealBot/0.2 (+https://coursedeal.example/bot)",
        alias="INGEST_USER_AGENT",
    )
    ingest_log_level: str = Field(default="INFO", alias="INGEST_LOG_LEVEL")
    # Set by GitHub Actions so a sync log can link back to the run.
    run_ref: str | None = Field(default=None, alias="INGEST_RUN_REF")
