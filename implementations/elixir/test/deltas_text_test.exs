defmodule DeltasTextTest do
  use ExUnit.Case, async: true

  alias Rhizomatic.{Cbor, Delta, Vectors}

  # l0-delta/deltas-text.json — text strings keep every code point, a leading
  # U+FEFF too (ERRATA D18, issue #215). Each case must encode to the pinned
  # bytes, and the pinned bytes must decode and encode back unchanged.
  for vector <- Vectors.load!("l0-delta/deltas-text.json") do
    @vector vector
    test @vector["name"] do
      claims = Vectors.parse_claims!(@vector["claims"])
      assert Vectors.hex(Delta.canonical_bytes(claims)) == @vector["canonicalCborHex"]
      assert Delta.id_hex(claims) == @vector["id"]

      bytes = Vectors.unhex(@vector["canonicalCborHex"])
      assert {:ok, decoded} = Cbor.decode_exact(bytes)
      assert Cbor.encode(decoded) == bytes
    end
  end

  test "the CBOR decoder keeps a leading U+FEFF of a text string" do
    # 0x66, then EF BB BF 74 61 67: the text string "﻿tag".
    bytes = Vectors.unhex("66efbbbf746167")
    assert {:ok, {:tstr, "﻿tag"}} = Cbor.decode_exact(bytes)
    assert Cbor.encode({:tstr, "﻿tag"}) == bytes
  end
end
