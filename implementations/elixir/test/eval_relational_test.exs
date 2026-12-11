defmodule Rhizomatic.EvalRelationalTest do
  use ExUnit.Case, async: true

  alias Rhizomatic.EvalVectors, as: V

  @file_json V.load!("eval-relational.json")
  @deltas V.deltas!(@file_json["fixture"])

  for c <- @file_json["cases"] do
    @c c
    test "eval-relational: #{c["name"]}" do
      assert V.run!(@c, @deltas) == @c["expectedCanonicalHex"]
    end
  end

  # Every reject here is a product-shaped term: a parse failure (SPEC-2 §8).
  test "eval-relational: the file holds three rejects" do
    assert length(@file_json["rejects"]) == 3
  end

  for r <- @file_json["rejects"] do
    @r r
    test "eval-relational reject: #{r["name"]}" do
      V.rejects!(@r["term"], :parse, @deltas)
    end
  end
end
