"""Server-signed assistant turns: history the browser sends back is only trusted if we wrote it."""

import hashlib
import hmac
import os
import uuid

import structlog

from app import config
from app.api.schemas.chat import Turn

logger = structlog.get_logger()

_SEP = "\x1f"


def sign_turn(thread_id: str, index: int, content: str) -> str:
    """Hex HMAC-SHA256 of one assistant turn at its place in its thread; empty without a key."""
    key = config.CHAT_SIGNING_KEY
    if not key:
        return ""
    payload = f"{thread_id}{_SEP}{index}{_SEP}{content}".encode()
    return hmac.new(key.encode(), payload, hashlib.sha256).hexdigest()


def _mac(message: str) -> str:
    return hmac.new(config.CHAT_SIGNING_KEY.encode(), message.encode(), hashlib.sha256).hexdigest()


def issue_user_token() -> str:
    """A fresh `<uuid>.<hmac>` identity for a browser; empty without a key (no memory then)."""
    if not config.CHAT_SIGNING_KEY:
        return ""
    user = uuid.uuid4().hex
    return f"{user}.{_mac(user)}"


def user_id_from_token(token: str | None) -> str | None:
    """The user a token names, only if we signed it; anything else is logged and gets no memory."""
    if not token:
        return None
    user, _, mac = token.partition(".")
    if config.CHAT_SIGNING_KEY and hmac.compare_digest(_mac(user), mac):
        return user
    logger.warning("security.bad_user_token")
    return None


def _is_signed(turn: Turn, thread_id: str, index: int) -> bool:
    expected = sign_turn(thread_id, index, turn.content)
    return bool(expected) and hmac.compare_digest(expected, getattr(turn, "sig", None) or "")


def verified_messages(messages: list[Turn], thread_id: str) -> tuple[list[Turn], int]:
    """The turns to trust (user turns, and assistant turns we signed) and how many were dropped."""
    kept = [turn for index, turn in enumerate(messages) if turn.role == "user" or _is_signed(turn, thread_id, index)]
    dropped = len(messages) - len(kept)
    if dropped:
        logger.warning("security.forged_turn", count=dropped)
    return kept, dropped


def warn_if_key_missing() -> None:
    """Production without a key drops all history; say so loudly at boot rather than crash."""
    if os.getenv("ENVIRONMENT", "").lower() == "production" and not config.CHAT_SIGNING_KEY:
        logger.error("security.signing_key_missing")
