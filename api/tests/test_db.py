import pytest
from supabase import Client

from app.config import Settings
from app.db import SupabaseNotConfigured, build_client


def test_client_needs_url_and_service_key():
    with pytest.raises(SupabaseNotConfigured):
        build_client(Settings(_env_file=None))


def test_builds_a_service_role_client_without_a_session(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    # Any non-empty string: nothing is sent over the network here.
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "sb_secret_test")
    client = build_client(Settings(_env_file=None))
    assert isinstance(client, Client)
    assert client.options.auto_refresh_token is False
    assert client.options.persist_session is False
