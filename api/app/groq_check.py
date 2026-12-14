"""Check the Groq key and model with one short call (task A-07).

Usage (from api/, with GROQ_API_KEY in api/.env):
  python -m app.groq_check

Sends a fixed test message, in the same JSON mode the agent uses. Prints the
model, HTTP status, the first 80 characters of the reply and the token counts,
or Groq's error text if it refuses. Never prints the key.
Docs: https://console.groq.com/docs/api-reference
"""

import sys

import httpx

from app.agent.llm import GROQ_CHAT_URL, TIMEOUT_SECONDS, request_body
from app.config import Settings, get_settings

MESSAGES = [
    {"role": "system", "content": 'Answer with one JSON object: {"reply": "your short answer"}'},
    {"role": "user", "content": "Say good morning in Nigerian Pidgin."},
]


def check(http: httpx.Client, settings: Settings) -> int:
    key = settings.groq_api_key.get_secret_value()
    if not key:
        print("GROQ_API_KEY is missing in api/.env")
        return 2

    def show(line: str) -> None:
        print(line.replace(key, "[key hidden]"))  # in case an error ever quotes it

    show(f"model: {settings.groq_chat_model}")
    try:
        response = http.post(
            GROQ_CHAT_URL,
            headers={"Authorization": f"Bearer {key}"},
            json=request_body(settings.groq_chat_model, MESSAGES),
            timeout=TIMEOUT_SECONDS,
        )
    except httpx.HTTPError as error:
        show(f"no answer from Groq: {type(error).__name__}")
        return 1
    show(f"status: {response.status_code}")
    if response.status_code != 200:
        show(f"error: {response.text}")
        return 1
    data = response.json()
    usage = data.get("usage") or {}
    show(f"reply: {(data['choices'][0]['message'].get('content') or '')[:80]!r}")
    show(
        f"tokens: prompt {usage.get('prompt_tokens')}, completion {usage.get('completion_tokens')}, "
        f"total {usage.get('total_tokens')}"
    )
    return 0


def main() -> int:
    with httpx.Client() as http:
        return check(http, get_settings())


if __name__ == "__main__":
    sys.exit(main())
