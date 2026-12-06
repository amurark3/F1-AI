"""One ``http.request`` log line per request, tied together by a request id."""

from __future__ import annotations

from datetime import UTC, date, datetime
import hashlib
import re
import secrets
import time
from typing import TYPE_CHECKING
import uuid

import structlog

from app.api.rate_limit import client_ip

if TYPE_CHECKING:
    from collections.abc import Awaitable, Callable

    from fastapi import Request, Response

logger = structlog.get_logger()

REQUEST_ID_HEADER = "X-Request-ID"
_SAFE_ID = re.compile(r"^[A-Za-z0-9-]{8,64}$")
_PROBE_ROUTES = frozenset({"/api/health", "/api/ready", "/api/health/deep"})
_HASH_LENGTH = 12
_API_PREFIX = "/api"

# In memory only and replaced at UTC midnight, so hashes can't be linked across days.
_salt: tuple[date, bytes] | None = None


def _today() -> date:
    return datetime.now(UTC).date()


def ip_hash(ip: str) -> str:
    """The first 12 hex characters of a keyed blake2b of ``ip``, keyed by a daily salt."""
    global _salt
    today = _today()
    if _salt is None or _salt[0] != today:
        _salt = (today, secrets.token_bytes(16))
    return hashlib.blake2b(ip.encode(), key=_salt[1]).hexdigest()[:_HASH_LENGTH]


def _route_template(request: Request) -> str:
    """The matched route's template; FastAPI reports routes of an included router without their prefix."""
    template = getattr(request.scope.get("route"), "path", None)
    if template is None:
        return "unmatched"
    if request.url.path.startswith(_API_PREFIX) and not template.startswith(_API_PREFIX):
        return _API_PREFIX + template
    return template


async def request_log(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
    """Bind a request id, echo it on the response and log the request without its path, query or address."""
    incoming = request.headers.get(REQUEST_ID_HEADER, "")
    request_id = incoming if _SAFE_ID.match(incoming) else uuid.uuid4().hex
    structlog.contextvars.clear_contextvars()
    structlog.contextvars.bind_contextvars(request_id=request_id)
    started = time.perf_counter()
    response = await call_next(request)
    route = _route_template(request)
    log = logger.debug if route in _PROBE_ROUTES else logger.info
    log(
        "http.request",
        method=request.method,
        route=route,
        status=response.status_code,
        duration_ms=round((time.perf_counter() - started) * 1000),
        ip_hash=ip_hash(client_ip(request)),
    )
    response.headers[REQUEST_ID_HEADER] = request_id
    return response
