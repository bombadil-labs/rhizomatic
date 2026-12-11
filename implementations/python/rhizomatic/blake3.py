"""BLAKE3, the default hash mode with a 32-byte output, written from the BLAKE3 specification.

Python's standard library has no BLAKE3. This module holds the whole input in memory and walks
the tree by recursion: the left subtree takes the largest power-of-two count of chunks that
leaves at least one byte for the right subtree (BLAKE3 specification, section 2.1).
"""

from __future__ import annotations

_MASK = 0xFFFFFFFF

_IV = (
    0x6A09E667,
    0xBB67AE85,
    0x3C6EF372,
    0xA54FF53A,
    0x510E527F,
    0x9B05688C,
    0x1F83D9AB,
    0x5BE0CD19,
)

_PERMUTATION = (2, 6, 3, 10, 7, 0, 4, 13, 1, 11, 12, 5, 9, 14, 15, 8)

_CHUNK_START = 1
_CHUNK_END = 2
_PARENT = 4
_ROOT = 8

_BLOCK_LEN = 64
_CHUNK_LEN = 1024


def _g(state, a, b, c, d, mx, my):
    state[a] = (state[a] + state[b] + mx) & _MASK
    x = state[d] ^ state[a]
    state[d] = ((x >> 16) | (x << 16)) & _MASK
    state[c] = (state[c] + state[d]) & _MASK
    x = state[b] ^ state[c]
    state[b] = ((x >> 12) | (x << 20)) & _MASK
    state[a] = (state[a] + state[b] + my) & _MASK
    x = state[d] ^ state[a]
    state[d] = ((x >> 8) | (x << 24)) & _MASK
    state[c] = (state[c] + state[d]) & _MASK
    x = state[b] ^ state[c]
    state[b] = ((x >> 7) | (x << 25)) & _MASK


def _compress(cv, block_words, counter, block_len, flags):
    """The compression function. Returns the 16 words of the output state."""
    state = [
        cv[0], cv[1], cv[2], cv[3], cv[4], cv[5], cv[6], cv[7],
        _IV[0], _IV[1], _IV[2], _IV[3],
        counter & _MASK, (counter >> 32) & _MASK, block_len, flags,
    ]  # fmt: skip
    m = list(block_words)
    for round_index in range(7):
        _g(state, 0, 4, 8, 12, m[0], m[1])
        _g(state, 1, 5, 9, 13, m[2], m[3])
        _g(state, 2, 6, 10, 14, m[4], m[5])
        _g(state, 3, 7, 11, 15, m[6], m[7])
        _g(state, 0, 5, 10, 15, m[8], m[9])
        _g(state, 1, 6, 11, 12, m[10], m[11])
        _g(state, 2, 7, 8, 13, m[12], m[13])
        _g(state, 3, 4, 9, 14, m[14], m[15])
        if round_index < 6:
            m = [m[i] for i in _PERMUTATION]
    for i in range(8):
        state[i] ^= state[i + 8]
        state[i + 8] ^= cv[i]
    return state


def _words(block: bytes):
    return [int.from_bytes(block[i : i + 4], "little") for i in range(0, 64, 4)]


def _chunk_cv(chunk: bytes, chunk_counter: int, root: bool):
    """The chaining value of one chunk (at most 1024 bytes). The empty chunk has one empty block."""
    cv = _IV
    blocks = [chunk[i : i + _BLOCK_LEN] for i in range(0, len(chunk), _BLOCK_LEN)] or [b""]
    last = len(blocks) - 1
    for index, block in enumerate(blocks):
        flags = 0
        if index == 0:
            flags |= _CHUNK_START
        if index == last:
            flags |= _CHUNK_END
            if root:
                flags |= _ROOT
        padded = block + bytes(_BLOCK_LEN - len(block))
        cv = _compress(cv, _words(padded), chunk_counter, len(block), flags)[:8]
    return cv


def _subtree_cv(data: bytes, chunk_counter: int, root: bool):
    if len(data) <= _CHUNK_LEN:
        return _chunk_cv(data, chunk_counter, root)
    # The largest power of two of whole chunks that leaves at least one byte on the right.
    left_chunks = 1
    while left_chunks * 2 * _CHUNK_LEN < len(data):
        left_chunks *= 2
    left_len = left_chunks * _CHUNK_LEN
    left = _subtree_cv(data[:left_len], chunk_counter, False)
    right = _subtree_cv(data[left_len:], chunk_counter + left_chunks, False)
    flags = _PARENT | (_ROOT if root else 0)
    return _compress(_IV, list(left) + list(right), 0, _BLOCK_LEN, flags)[:8]


def blake3_256(data: bytes) -> bytes:
    """The 32-byte BLAKE3 hash of ``data``."""
    cv = _subtree_cv(bytes(data), 0, True)
    return b"".join(word.to_bytes(4, "little") for word in cv)
