"""Tests for app.redaction: one scrubber for log lines and Sentry events."""

from __future__ import annotations

import logging

import pytest
import structlog

from app.logging_config import setup_logging
from app.redaction import SECRET_ENV_VARS, redact

FAKE = "fake-secret-value-123456"


def test_an_owm_url_in_an_error_loses_its_key():
    out = redact("GET https://api.openweathermap.org/x?appid=abc123&q=Doha failed")
    assert "abc123" not in out
    assert "q=Doha" in out


def test_a_postgres_url_loses_its_password():
    out = redact("connect postgresql://user:hunter2pw@db.example.com:5432/x failed")
    assert "hunter2pw" not in out
    assert "://[redacted]@db.example.com" in out


@pytest.mark.parametrize(
    "secret",
    ["Bearer abc.def-ghi", "AIza" + "a" * 35, "tvly-abcdef", "gsk_abcdef", "sk-abcdef", "hf_abcdef"],
)
def test_token_shapes_are_removed(secret):
    assert secret.split()[-1] not in redact(f"failed with {secret} today")


def test_env_secret_values_are_removed_wherever_they_appear(monkeypatch):
    monkeypatch.setenv("TAVILY_API_KEY", FAKE)
    monkeypatch.setenv("HF_TOKEN", "short")
    out = redact(f"oops {FAKE} and short")
    assert FAKE not in out
    assert "short" in out


def test_the_env_list_names_the_known_secrets():
    assert "TOKENLAB_API_KEY" in SECRET_ENV_VARS
    assert "DATABASE_URL" in SECRET_ENV_VARS


def test_nested_secret_keys_are_redacted_without_mutating_the_input():
    original = {"headers": {"Authorization": "Bearer x"}, "rows": [("a", {"api_key": "k"})], "n": 3}
    out = redact(original)
    assert out["headers"]["Authorization"] == "[redacted]"
    assert out["rows"][0][1]["api_key"] == "[redacted]"
    assert out["n"] == 3
    assert original["headers"]["Authorization"] == "Bearer x"


def test_plain_f1_text_is_untouched():
    text = "Norris P1, key moment lap 12, risk-free stop, task-force"
    assert redact(text) == text


def test_every_log_line_passes_through_redaction(capsys, monkeypatch):
    # setup_logging rewires the root handler and structlog's global config; put both back,
    # or later tests in this worker log into this test's closed stream.
    root = logging.getLogger()
    monkeypatch.setattr(root, "handlers", list(root.handlers))
    monkeypatch.setattr(root, "level", root.level)
    saved = structlog.get_config()
    setup_logging()
    structlog.get_logger().error("x", error="https://a.b/?appid=abc123 failed")
    out = capsys.readouterr()
    structlog.configure(**saved)
    assert "failed" in out.out + out.err  # the line was written
    assert "abc123" not in out.out + out.err
