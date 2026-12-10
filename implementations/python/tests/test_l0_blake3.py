"""BLAKE3 against the public test vectors: the input is the byte sequence 0, 1, ..., 250, 0, 1, ..."""

import unittest

from rhizomatic.blake3 import blake3_256

# (input length, first 32 output bytes) from the BLAKE3 project's test_vectors.json.
PUBLIC_VECTORS = [
    (0, "af1349b9f5f9a1a6a0404dea36dcc9499bcb25c9adc112b7cc9a93cae41f3262"),
    (1, "2d3adedff11b61f14c886e35afa036736dcd87a74d27b5c1510225d0f592e213"),
    (1025, "d00278ae47eb27b34faecf67b4fe263f82d5412916c1ffd97c8cb7fb814b8444"),
    (2049, "5f4d72f40d7a5f82b15ca2b2e44b1de3c2ef86c426c95c1af0b6879522563030"),
    (31744, "62b6960e1a44bcc1eb1a611a8d6235b6b4b78f32e7abc4fb4c6cdcce94895c47"),
]


class Blake3(unittest.TestCase):
    def test_public_vectors(self):
        for length, expected in PUBLIC_VECTORS:
            with self.subTest(length=length):
                data = bytes(i % 251 for i in range(length))
                self.assertEqual(blake3_256(data).hex(), expected)


if __name__ == "__main__":
    unittest.main()
