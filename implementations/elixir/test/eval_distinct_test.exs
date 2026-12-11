defmodule Rhizomatic.EvalDistinctTest do
  use ExUnit.Case, async: true

  alias Rhizomatic.EvalVectors, as: V

  @file_json V.load!("eval-distinct.json")
  @deltas V.deltas!(@file_json["fixture"])

  for c <- @file_json["cases"] do
    @c c
    test "eval-distinct: #{c["name"]}" do
      reg = V.registry!(@file_json)
      assert V.run!(@c, @deltas, registry: reg) == @c["expectedCanonicalHex"]
    end
  end

  # Each reject is a Schema the parser refuses (SPEC-5 §7, ERRATA-5 R9).
  test "eval-distinct: the file holds three rejects" do
    assert length(@file_json["rejects"]) == 3
  end

  for r <- @file_json["rejects"] do
    @r r
    test "eval-distinct reject: #{r["name"]}" do
      V.rejects!(@r["term"], :parse, @deltas)
    end
  end
end
