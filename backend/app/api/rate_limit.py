"""A per-visitor cap on requests, so one script cannot spend the engines' daily quota.

shortcut: in memory and per process; move to a shared store if the backend
ever runs more than one process.
"""

from __future__ import annotations

from collections import deque
import ipaddress
import os
import threading
import time
from typing import TYPE_CHECKING

from fastapi import HTTPException, Request
import structlog

if TYPE_CHECKING:
    from collections.abc import Callable

    from starlette.requests import HTTPConnection

logger = structlog.get_logger()

# Cloudflare (in front of Render) overwrites this, so a client cannot forge it
# there. True-Client-IP is not read: nothing in front of us sets it, so a
# caller could pick its own key. X-Forwarded-For is no use either: Render's
# proxy only appends to it.
_CLIENT_IP_HEADER = "cf-connecting-ip"
_IPV6_PREFIX = 64
_SWEEP_SECONDS = 60.0


def client_ip(request: HTTPConnection) -> str:
    """The visitor's address as the edge saw it, or the socket peer without an edge.

    An IPv6 address is reduced to its /64, the block one subscriber controls,
    so a client cannot take a fresh budget by rotating addresses within it.
    """
    raw = (request.headers.get(_CLIENT_IP_HEADER) or "").strip() or (
        request.client.host if request.client else "unknown"
    )
    try:
        address = ipaddress.ip_address(raw)
    except ValueError:
        return raw
    if address.version == 6:
        return str(ipaddress.ip_network(f"{address}/{_IPV6_PREFIX}", strict=False).network_address)
    return raw


class RateLimiter:
    """At most ``count`` requests per ``window`` seconds, for each of several windows."""

    def __init__(self, limits: tuple[tuple[int, float], ...], clock: Callable[[], float] = time.monotonic) -> None:
        self._limits = limits
        self._longest = max(window for _, window in limits)
        self._clock = clock
        self._hits: dict[str, deque[float]] = {}
        self._swept_at = clock()
        self._lock = threading.Lock()

    def allow(self, key: str) -> bool:
        """Count a request for ``key``; False when one of the windows is already full."""
        now = self._clock()
        with self._lock:
            self._sweep(now)
            hits = self._hits.setdefault(key, deque())
            while hits and now - hits[0] >= self._longest:
                hits.popleft()
            if any(sum(1 for hit in hits if now - hit < window) >= count for count, window in self._limits):
                return False
            hits.append(now)
            return True

    def _sweep(self, now: float) -> None:
        """Forget keys with nothing left in any window, so idle visitors do not accumulate."""
        if now - self._swept_at < _SWEEP_SECONDS:
            return
        self._swept_at = now
        self._hits = {key: hits for key, hits in self._hits.items() if hits and now - hits[-1] < self._longest}


# A person asks a question every few seconds at most; a day's cap keeps one
# visitor from using up the free engine's 20 requests a day many times over.
chat_limiter = RateLimiter(((6, 60.0), (100, 24 * 3600.0)))

# A page makes a dozen or so calls; 120 a minute is a person clicking fast.
api_limiter = RateLimiter(((120, 60.0),))

# Routes that read a lot of data or call a model. 20 a minute covers scrubbing
# through a telemetry session; 300 a day is far above a race weekend's use.
heavy_limiter = RateLimiter(((20, 60.0), (300, 24 * 3600.0)))


def _local_dev(ip: str) -> bool:
    """Loopback outside production: the dev server and its own SSR fetches all share 127.0.0.1."""
    if os.getenv("ENVIRONMENT", "").lower() == "production":
        return False
    try:
        return ipaddress.ip_address(ip).is_loopback
    except ValueError:
        return False


def _enforce(limiter_name: str, limiter: RateLimiter, request: Request, detail: str) -> None:
    from app.api.request_log import ip_hash, route_template

    ip = client_ip(request)
    if limiter_name != "chat" and _local_dev(ip):
        return  # the chat limit still applies locally: it guards the shared LLM quota
    if not limiter.allow(ip):
        logger.warning(
            "security.rate_limited", limiter=limiter_name, route=route_template(request), ip_hash=ip_hash(ip)
        )
        raise HTTPException(status_code=429, detail=detail)


def limit_chat(request: Request) -> None:
    """FastAPI dependency: 429 once a visitor is over the chat limits."""
    _enforce("chat", chat_limiter, request, "Too many questions in a short time. Wait a minute, then ask again.")


def limit_api(request: Request) -> None:
    """FastAPI dependency for every ``/api`` route except the probes and the socket."""
    _enforce("api", api_limiter, request, "Too many requests. Wait a minute, then try again.")


def limit_heavy(request: Request) -> None:
    """FastAPI dependency for routes that do real work per call."""
    _enforce("heavy", heavy_limiter, request, "Too many heavy requests. Wait a minute, then try again.")
