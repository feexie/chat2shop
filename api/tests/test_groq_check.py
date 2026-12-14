"""python -m app.groq_check: prints the result, never the key. Groq is mocked."""

import httpx
import pytest

from app.config import Settings
from app.groq_check import check

KEY = "test-groq-key"


def run(response: httpx.Response, key: str = KEY) -> int:
    settings = Settings(_env_file=None, groq_api_key=key)
    with httpx.Client(transport=httpx.MockTransport(lambda request: response)) as http:
        return check(http, settings)


def test_a_good_answer(capsys):
    data = {
        "choices": [{"message": {"content": "x" * 100}}],
        "usage": {"prompt_tokens": 30, "completion_tokens": 12, "total_tokens": 42},
    }
    assert run(httpx.Response(200, json=data)) == 0
    assert capsys.readouterr().out.splitlines() == [
        "model: openai/gpt-oss-120b",
        "status: 200",
        f"reply: {'x' * 80!r}",
        "tokens: prompt 30, completion 12, total 42",
    ]


@pytest.mark.parametrize("status", [401, 403, 404])
def test_a_refusal_shows_the_error_without_the_key(capsys, status):
    assert run(httpx.Response(status, text=f"no access for {KEY}")) == 1
    out = capsys.readouterr().out
    assert f"status: {status}" in out and "no access for [key hidden]" in out
    assert KEY not in out


def test_a_missing_key_makes_no_call(capsys):
    assert run(httpx.Response(500), key="") == 2
    assert "missing" in capsys.readouterr().out
