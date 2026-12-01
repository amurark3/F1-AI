"""A round's tyre allocation and circuit layout, from its FIA Pirelli preview and circuit map.

Each comes from the highest-numbered document of its kind that parses: the FIA
re-issues both (V2, V3) and a later issue supersedes the earlier. When
documents exist but none parses, the reason is returned instead of a guess.
"""

from __future__ import annotations

from dataclasses import asdict
import re
from typing import TYPE_CHECKING

from app.data.fia_documents import feed, store
from app.data.fia_documents.kinds import KIND_PIRELLI, document_kind
from app.data.fia_documents.listing import title_number
from app.data.fia_documents.parsers.circuit_map import parse_circuit_map
from app.data.fia_documents.parsers.pirelli import parse_pirelli_preview
from app.data.fia_documents.text import DocumentParseError
from app.utils.ttl_cache import TtlCache

if TYPE_CHECKING:
    from collections.abc import Callable

    from app.data.fia_documents.document import SourceDocument

#: The ingest runs every five minutes, so a minute's reuse loses nothing new.
CIRCUIT_NOTES_TTL_SECONDS = 60.0
_CIRCUIT_MAP_TITLE = re.compile(r"circuit\s+map", re.IGNORECASE)
_CACHE: TtlCache[tuple[int, int], dict] = TtlCache()


def _newest_first(documents: tuple[SourceDocument, ...]) -> list[SourceDocument]:
    return sorted(documents, key=lambda document: title_number(document.title) or 0, reverse=True)


def _source(document: SourceDocument) -> dict:
    return {
        "number": title_number(document.title),
        "title": document.title,
        "url": document.url,
        "published_at": feed.published_at(document.published),
    }


def _read(documents: list[SourceDocument], parse: Callable[[str], object]) -> tuple[dict | None, str | None]:
    """The newest document that parses, as its data plus ``source``; else the newest one's reason."""
    reason = None
    for document in documents:
        if document.text is None:
            reason = reason or document.error or "the document's text was not collected"
            continue
        try:
            parsed = parse(document.text)
        except DocumentParseError as exc:
            reason = reason or str(exc)
        else:
            return {**asdict(parsed), "source": _source(document)}, None
    return None, reason


def build_circuit_notes(year: int, round_number: int) -> dict:
    """The round's tyres and layout (each ``None`` with a reason when its documents do not parse).

    Raises :class:`~app.data.fia_documents.store.FiaStoreError` when the store cannot be read.
    """
    cached = _CACHE.get((year, round_number))
    if cached is not None:
        return cached
    event = feed.fia_event(year, round_number)
    documents = _newest_first(store.load_event(year, event)) if event else []
    previews = [item for item in documents if document_kind(item.title) == KIND_PIRELLI]
    maps = [item for item in documents if _CIRCUIT_MAP_TITLE.search(item.title)]
    tyres, tyres_unread = _read(previews, parse_pirelli_preview)
    layout, layout_unread = _read(maps, parse_circuit_map)
    body = {
        "year": year,
        "round": round_number,
        "tyres": tyres,
        "tyres_unread": tyres_unread,
        "layout": layout,
        "layout_unread": layout_unread,
    }
    _CACHE.put((year, round_number), body, CIRCUIT_NOTES_TTL_SECONDS)
    return body
