"""One scrubber for secrets, shared by log lines and Sentry events.

Exception text is logged verbatim and an ``httpx`` error carries the request URL,
``appid=<key>`` included. :func:`redact` removes secrets by key name, by shape and
by the literal value of every secret environment variable.
"""

from __future__ import annotations

import os
import re
from typing import Any

REDACTED = "[redacted]"

# Env values shorter than this are skipped so a value like "1" cannot blank the logs.
_MIN_SECRET_LENGTH = 8

SECRET_ENV_VARS: tuple[str, ...] = (
    "DATABASE_URL",
    "GOOGLE_API_KEY",
    "TAVILY_API_KEY",
    "OPENWEATHERMAP_API_KEY",
    "PREDICTIONS_ADMIN_KEY",
    "SENTRY_DSN",
    "CHAT_SIGNING_KEY",
    "TOKENLAB_API_KEY",
    "HF_TOKEN",
    "GITHUB_TOKEN",
)

_SECRET_KEY = re.compile(r"(?i)(key|token|secret|password|passwd|dsn|authorization|cookie|database_url|signing)")
_URL_CREDENTIALS = re.compile(r"://[^/\s:@]+:[^/\s@]+@")
_QUERY_PARAM = re.compile(r"(?i)\b(appid|api_key|apikey|key|token|access_token)=[^&\s'\"]+")
_TOKEN_SHAPES = re.compile(r"Bearer\s+\S+|AIza[0-9A-Za-z_-]{35}|\b(?:tvly-|gsk_|sk-|hf_)\S+")


def _redact_text(text: str) -> str:
    for name in SECRET_ENV_VARS:
        value = os.getenv(name, "")
        if len(value) >= _MIN_SECRET_LENGTH:
            text = text.replace(value, REDACTED)
    text = _URL_CREDENTIALS.sub(f"://{REDACTED}@", text)
    text = _QUERY_PARAM.sub(rf"\1={REDACTED}", text)
    return _TOKEN_SHAPES.sub(REDACTED, text)


def redact(value: Any) -> Any:
    """A copy of ``value`` with secrets removed; the input is never mutated."""
    if isinstance(value, str):
        return _redact_text(value)
    if isinstance(value, dict):
        return {
            key: REDACTED if isinstance(key, str) and _SECRET_KEY.search(key) else redact(item)
            for key, item in value.items()
        }
    if isinstance(value, (list, tuple)):
        return type(value)(redact(item) for item in value)
    return value


def redact_event(event: dict[str, Any], _hint: dict[str, Any]) -> dict[str, Any]:
    """Sentry ``before_send`` hook: exception values, breadcrumbs and context included."""
    return redact(event)
