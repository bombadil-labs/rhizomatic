defmodule Rhizomatic.EvalBytesTest do
  use ExUnit.Case, async: true

  alias Rhizomatic.{Cbor, Eval, Resolve, Vectors}
  alias Rhizomatic.EvalVectors, as: V

  @file_json V.load!("eval-bytes.json")
  @deltas V.deltas!(@file_json["fixture"])

  for c <- @file_json["cases"] do
    @c c
    test "eval-bytes: #{c["name"]}" do
      reg = V.registry!(@file_json)
      assert V.run!(@c, @deltas, registry: reg) == @c["expectedCanonicalHex"]

      # leafProp / leafCanonicalHex: the canonical CBOR of one View property
      # (GUESSES G4, item 4).
      if prop = @c["leafProp"] do
        {:ok, {:view, {:obj, obj}}} = Eval.eval_raw(V.parse!(@c["term"]), @deltas, registry: reg)
        leaf = obj |> Map.fetch!(prop) |> Resolve.view_cbor() |> Cbor.encode()
        assert Vectors.hex(leaf) == @c["leafCanonicalHex"]
      end
    end
  end
end
