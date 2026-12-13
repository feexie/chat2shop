"""Settings from environment variables (and api/.env in development).

Every variable name is listed, with a comment, in the root .env.example.
Values are read once per process; tests build Settings() directly.
Docs: https://docs.pydantic.dev/latest/concepts/pydantic_settings/
"""

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

API_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=API_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",  # api/.env may hold the web variables too
    )

    app_env: Literal["development", "production", "test"] = "development"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"

    # Supabase project URL and service role key. The key bypasses row-level
    # security, so every query in api/ must filter by vendor_id itself.
    supabase_url: str = ""
    supabase_service_role_key: SecretStr = SecretStr("")

    # Meta app (one app for WhatsApp, Instagram and Messenger).
    # App secret: signs every webhook (X-Hub-Signature-256). Verify token: any
    # random string, also typed into the Meta app's webhook settings.
    meta_app_secret: SecretStr = SecretStr("")
    meta_verify_token: SecretStr = SecretStr("")

    @property
    def supabase_configured(self) -> bool:
        return bool(self.supabase_url and self.supabase_service_role_key.get_secret_value())


@lru_cache
def get_settings() -> Settings:
    return Settings()
