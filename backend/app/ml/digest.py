"""SHA-256 digest that binds the model pickle to the build the promotion gate approved."""

from __future__ import annotations

import hashlib
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from pathlib import Path


def digest_path(model_path: Path) -> Path:
    return model_path.with_name("model.sha256")


def file_digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def write_digest(model_path: Path) -> Path:
    target = digest_path(model_path)
    target.write_text(file_digest(model_path) + "\n")
    return target


def matches_digest(model_path: Path) -> bool:
    """True only when a digest file exists beside the model and equals its hash."""
    try:
        return digest_path(model_path).read_text().strip() == file_digest(model_path)
    except OSError:
        return False
