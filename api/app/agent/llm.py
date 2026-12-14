"""One chat completion on Groq, answered as a JSON object.

Docs (checked 14 Dec 2026):
  https://console.groq.com/docs/api-reference (POST /openai/v1/chat/completions)
  https://console.groq.com/docs/structured-outputs (JSON Object Mode, all models)
  https://console.groq.com/docs/deprecations (check before choosing GROQ_CHAT_MODEL)

Errors carry a short code only: Groq's error text can quote the prompt, and
the prompt holds the buyer's message.
"""

import json
from typing import Any

import httpx

from app.config import Settings

GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions"
TIMEOUT_SECONDS = 12.0
# Reasoning models spend part of this before they answer.
MAX_COMPLETION_TOKENS = 1500


class LlmError(Exception):
    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def request_body(model: str, messages: list[dict[str, str]]) -> dict[str, Any]:
    return {
        "model": model,
        "messages": messages,
        "temperature": 0.2,
        "max_completion_tokens": MAX_COMPLETION_TOKENS,
        "response_format": {"type": "json_object"},
    }


def complete_json(http: httpx.Client, settings: Settings, messages: list[dict[str, str]]) -> dict[str, Any]:
    try:
        response = http.post(
            GROQ_CHAT_URL,
            headers={"Authorization": f"Bearer {settings.groq_api_key.get_secret_value()}"},
            json=request_body(settings.groq_chat_model, messages),
            timeout=TIMEOUT_SECONDS,
        )
    except httpx.TimeoutException:
        raise LlmError("llm_timeout") from None
    except httpx.HTTPError:
        raise LlmError("llm_network_error") from None
    if response.status_code != 200:
        raise LlmError(f"llm_http_{response.status_code}")
    try:
        answer = json.loads(response.json()["choices"][0]["message"]["content"])
    except (ValueError, KeyError, IndexError, TypeError):
        raise LlmError("llm_bad_answer") from None
    if not isinstance(answer, dict):
        raise LlmError("llm_bad_answer")
    return answer
