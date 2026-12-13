"""The one Supabase client for api/, using the service role key.

The service role bypasses row-level security: every query must filter by
vendor_id itself (docs/ARCHITECTURE.md).
Docs: https://supabase.com/docs/reference/python/initializing
"""

from functools import lru_cache

from supabase import Client, create_client
from supabase.client import ClientOptions

from app.config import Settings, get_settings


class SupabaseNotConfigured(RuntimeError):
    pass


def build_client(settings: Settings) -> Client:
    if not settings.supabase_configured:
        raise SupabaseNotConfigured("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in api/.env")
    return create_client(
        settings.supabase_url,
        settings.supabase_service_role_key.get_secret_value(),
        # A server key: no user session to keep or refresh.
        options=ClientOptions(auto_refresh_token=False, persist_session=False, postgrest_client_timeout=10),
    )


@lru_cache
def get_db() -> Client:
    """Created on first use, so the service starts (and /health answers) without Supabase."""
    return build_client(get_settings())
