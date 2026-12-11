"""The delta set and its algebra (SPEC-1 section 8), and the set digest (ERRATA D10)."""

from __future__ import annotations

from typing import Callable, Iterable

from . import cbor
from .delta import Delta, DeltaError, content_address, delta_id


class DeltaSet:
    """A grow-only set of deltas, deduplicated by id. Iteration is in ascending id order."""

    def __init__(self, deltas: Iterable[Delta] = ()):
        self._by_id = {}
        for delta in deltas:
            self.add(delta)

    def add(self, delta: Delta) -> bool:
        """Add one delta. Returns False for a duplicate id.

        The id must recompute from the claims (SPEC-2 section 4.3: "Sets verify every id on insert").
        """
        if delta_id(delta.claims) != delta.id:
            raise DeltaError("the id does not recompute from the claims")
        if delta.id in self._by_id:
            return False
        self._by_id[delta.id] = delta
        return True

    def __contains__(self, delta_id) -> bool:
        if isinstance(delta_id, Delta):
            delta_id = delta_id.id
        return delta_id in self._by_id

    def get(self, delta_id: str):
        return self._by_id.get(delta_id)

    def __len__(self) -> int:
        return len(self._by_id)

    def __iter__(self):
        for delta_id in sorted(self._by_id):
            yield self._by_id[delta_id]

    def ids(self):
        return sorted(self._by_id)

    def __eq__(self, other):
        return isinstance(other, DeltaSet) and self.ids() == other.ids()

    def __hash__(self):
        return hash(tuple(self.ids()))

    def merge(self, other: "DeltaSet") -> "DeltaSet":
        result = DeltaSet(self)
        for delta in other:
            result.add(delta)
        return result

    def fork(self, predicate: Callable[[Delta], bool]) -> "DeltaSet":
        return DeltaSet(delta for delta in self if predicate(delta))

    def federate(self, other: "DeltaSet", predicate: Callable[[Delta], bool]) -> "DeltaSet":
        return self.merge(other.fork(predicate))

    def digest(self) -> str:
        return set_digest(self.ids())


def set_digest(ids: Iterable[str]) -> str:
    """ERRATA D10: the content address of the canonical CBOR array of the sorted id strings."""
    return content_address(cbor.encode(sorted(set(ids))))
