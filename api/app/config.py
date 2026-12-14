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
    # Graph API version for sending (task A-04). Checked 13 Dec 2026.
    meta_graph_api_version: str = "v27.0"

    # Send tokens (task A-04). Pilot only: one token per channel, from env.
    # Per-vendor tokens move to Supabase Vault with channel connection (O-03).
    # WhatsApp: System User token with whatsapp_business_messaging.
    whatsapp_access_token: SecretStr = SecretStr("")
    # Messenger: Page access token with pages_messaging.
    meta_page_access_token: SecretStr = SecretStr("")
    # Instagram (Instagram API with Instagram Login): Instagram User access
    # token with instagram_business_basic and instagram_business_manage_messages.
    instagram_access_token: SecretStr = SecretStr("")

    # Sales agent (task A-07). No default model: Groq retires models, so the
    # choice is made in the environment. https://console.groq.com/docs/deprecations
    groq_api_key: SecretStr = SecretStr("")
    groq_chat_model: str = ""

    @property
    def agent_configured(self) -> bool:
        return bool(self.groq_api_key.get_secret_value() and self.groq_chat_model)

    @property
    def supabase_configured(self) -> bool:
        return bool(self.supabase_url and self.supabase_service_role_key.get_secret_value())


@lru_cache
def get_settings() -> Settings:
    return Settings()
