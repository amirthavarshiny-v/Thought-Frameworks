
from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application configuration, loaded from TF_* environment variables / .env."""

    model_config = SettingsConfigDict(env_prefix="TF_", env_file=".env", extra="ignore")

    data_dir: Path = Path("./data")
    cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173", "https://www.figma.com", "https://figma.com"]
    max_upload_mb: float = 25
    lock_timeout_seconds: float = 10
    seed_demo_data: bool = True
    mongo_uri: str | None = None
    mongo_db: str = "thought_frameworks"
    generator: Literal["template"] = "template"
    generation_concurrency: int = 4
    actor_name: str = "Organization Admin"
    gemini_api_key: str | None = None
    gemini_model: str = "gemini-2.5-flash"
    openai_api_key: str | None = None
    openai_image_model: str = "gpt-image-1"

    @property
    def max_upload_bytes(self) -> int:
        return int(self.max_upload_mb * 1024 * 1024)


@lru_cache
def get_settings() -> Settings:
    return Settings()
