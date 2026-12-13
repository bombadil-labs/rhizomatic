defmodule Rhizomatic.EvalSetalgebraTest do
  use ExUnit.Case, async: true

  alias Rhizomatic.EvalVectors, as: V

  @file_json V.load!("eval-setalgebra.json")
  @deltas V.deltas!(@file_json["fixture"])

  for c <- @file_json["cases"] do
    @c c
    test "eval-setalgebra: #{c["name"]}" do
      assert V.run!(@c, @deltas) == @c["expectedCanonicalHex"]
    end
  end

  # The stage of each reject (GUESSES G30). The HView-operand reject names its
  # root, so its group succeeds and the sort check is what fails (issue #260).
  # The forged-id rejects must fail when the evaluator inserts its input into
  # its set, with the insert's own refusal (SPEC-2 §4.3).
  @stages %{
    "unknown-op-rejected" => :parse,
    "intersect-wrong-operand-keys-rejected" => :parse,
    "intersect-missing-operand-rejected" => :parse,
    "intersect-hview-operand-rejected" => :eval,
    "removed-difference-rejected" => :parse,
    "forged-id-rejected" => :insert,
    "forged-held-id-rejected" => :insert
  }

  test "eval-setalgebra: each reject has a stage, and each stage a reject" do
    assert Enum.sort(Enum.map(@file_json["rejects"], & &1["name"])) ==
             Enum.sort(Map.keys(@stages))
  end

  for r <- @file_json["rejects"] do
    @r r
    test "eval-setalgebra reject: #{r["name"]}" do
      stage = Map.fetch!(@stages, @r["name"])
      # A forged delta is refused in either order of arrival (issue #276).
      V.rejects!(@r["term"], stage, @deltas ++ forged(@r), root: @r["root"])
      V.rejects!(@r["term"], stage, forged(@r) ++ @deltas, root: @r["root"])
    end
  end

  # The forged delta keeps its given id: the evaluator, not this test, must check it.
  defp forged(%{"forgedDelta" => %{"id" => id, "claims" => claims}}),
    do: [%{id: id, claims: Rhizomatic.Vectors.parse_claims!(claims)}]

  defp forged(_), do: []
end
