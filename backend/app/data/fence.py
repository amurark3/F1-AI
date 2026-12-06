"""Fence-escaping shared by every place third-party text is quoted to the model."""

from __future__ import annotations

import re


def escape_fence(text: str, tag: str) -> str:
    """Neutralise any opening or closing ``tag`` in ``text`` so quoted data cannot close its own fence."""
    return re.sub(rf"<(/?{tag})", "\u2039\\1", text, flags=re.IGNORECASE)
