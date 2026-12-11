"""Shared helpers for the conformance tests: where the vectors are, and how to load them."""

from __future__ import annotations

from pathlib import Path

from rhizomatic.delta import loads_profile

VECTORS = Path(__file__).resolve().parents[3] / "vectors"


def load(relative: str):
    """Parse one vector file with the profile's JSON rules (correctly rounded, no repeated key)."""
    return loads_profile((VECTORS / relative).read_text(encoding="utf-8"))
