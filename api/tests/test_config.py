from app.config import Settings


def test_reads_environment_variables(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "service-key")
    monkeypatch.setenv("LOG_LEVEL", "DEBUG")
    settings = Settings(_env_file=None)
    assert settings.supabase_url == "https://example.supabase.co"
    assert settings.supabase_service_role_key.get_secret_value() == "service-key"
    assert settings.log_level == "DEBUG"
    assert settings.supabase_configured


def test_the_service_key_is_never_printed(monkeypatch):
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "service-key")
    settings = Settings(_env_file=None)
    assert "service-key" not in repr(settings)
    assert "service-key" not in str(settings.model_dump())


def test_missing_supabase_settings_mean_not_configured():
    assert not Settings(_env_file=None).supabase_configured


def test_every_api_variable_is_in_env_example():
    from pathlib import Path

    example = (Path(__file__).resolve().parents[2] / ".env.example").read_text(encoding="utf-8")
    for name in Settings.model_fields:
        assert f"{name.upper()}=" in example, f"{name.upper()} missing from .env.example"
