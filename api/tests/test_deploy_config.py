"""The Vercel deploy settings stay as the docs require.

https://vercel.com/docs/frameworks/backend/fastapi (entrypoint in pyproject.toml)
https://vercel.com/docs/functions/runtimes/python/python-version (Python version)
"""

import importlib
import tomllib
from pathlib import Path

from fastapi import FastAPI

API_DIR = Path(__file__).resolve().parents[1]


def test_vercel_entrypoint_is_the_fastapi_app():
    config = tomllib.loads((API_DIR / "pyproject.toml").read_text(encoding="utf-8"))
    entrypoint = config["tool"]["vercel"]["entrypoint"]
    assert entrypoint == "app.main:app"
    module, name = entrypoint.split(":")
    assert isinstance(getattr(importlib.import_module(module), name), FastAPI)


def test_python_is_pinned_to_3_12_in_the_vercel_root_directory():
    assert (API_DIR / ".python-version").read_text(encoding="utf-8").strip() == "3.12"


def test_runtime_dependencies_are_pinned():
    lines = [
        line.strip()
        for line in (API_DIR / "requirements.txt").read_text(encoding="utf-8").splitlines()
        if line.strip() and not line.startswith("#")
    ]
    assert lines and all("==" in line for line in lines)
    assert any(line.startswith("fastapi==") for line in lines)


def test_vercel_and_render_install_the_same_packages():
    # Vercel installs from pyproject.toml; Render and local setup from requirements.txt.
    config = tomllib.loads((API_DIR / "pyproject.toml").read_text(encoding="utf-8"))
    requirements = [
        line.strip()
        for line in (API_DIR / "requirements.txt").read_text(encoding="utf-8").splitlines()
        if line.strip() and not line.startswith("#")
    ]
    assert sorted(config["project"]["dependencies"]) == sorted(requirements)


def test_tests_and_secrets_are_not_uploaded_to_vercel():
    ignored = (API_DIR / ".vercelignore").read_text(encoding="utf-8").splitlines()
    for entry in (".env", ".venv/", "tests/"):
        assert entry in ignored


def test_api_and_web_run_in_paris_and_skip_builds_without_own_changes():
    import json

    config = json.loads((API_DIR / "vercel.json").read_text(encoding="utf-8"))
    # Same place as Supabase (eu-west-3); Hobby allows one region.
    assert config["regions"] == ["cdg1"]
    web = json.loads((API_DIR.parent / "web" / "vercel.json").read_text(encoding="utf-8"))
    # The dashboard runs next to Supabase too (Yusuf, 13 Dec 2026).
    assert web["regions"] == ["cdg1"]
    assert config["ignoreCommand"] == web["ignoreCommand"]
    assert 'git diff --quiet "$VERCEL_GIT_PREVIOUS_SHA" HEAD -- .' in config["ignoreCommand"]
    # A dashboard Redeploy of the same commit must build (e.g. after changing a secret).
    assert '[ "$VERCEL_GIT_PREVIOUS_SHA" = "$(git rev-parse HEAD)" ]; then exit 1' in config["ignoreCommand"]
