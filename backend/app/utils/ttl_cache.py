"""A small thread-safe cache whose entries expire.

For answers that are right for a while and then need reading again, such as a
race result that a stewards' decision can still change. Each entry carries its
own lifetime, so a caller can keep a real answer longer than an empty one.

Callers key it by values a visitor chooses (any year and round in a URL), so
it holds at most ``max_entries``: a full cache first forgets what has expired,
then the entry that would expire soonest.
"""

from __future__ import annotations

from collections.abc import Callable, Hashable
import threading
import time

MAX_ENTRIES = 1024


class TtlCache[K: Hashable, V]:
    """Values by key, each forgotten once its lifetime has passed."""

    def __init__(self, clock: Callable[[], float] = time.monotonic, max_entries: int = MAX_ENTRIES) -> None:
        self._clock = clock
        self._max_entries = max_entries
        self._entries: dict[K, tuple[float, V]] = {}
        self._lock = threading.Lock()

    def __len__(self) -> int:
        with self._lock:
            return len(self._entries)

    def get(self, key: K) -> V | None:
        """The value kept for ``key``, or ``None`` when there is none or it has expired."""
        with self._lock:
            hit = self._entries.get(key)
        if hit is None or self._clock() >= hit[0]:
            return None
        return hit[1]

    def put(self, key: K, value: V, lifetime: float) -> None:
        """Keep ``value`` for ``lifetime`` seconds."""
        with self._lock:
            now = self._clock()
            if key not in self._entries and len(self._entries) >= self._max_entries:
                self._entries = {k: hit for k, hit in self._entries.items() if hit[0] > now}
                if len(self._entries) >= self._max_entries:
                    del self._entries[min(self._entries, key=lambda k: self._entries[k][0])]
            self._entries[key] = (now + lifetime, value)
