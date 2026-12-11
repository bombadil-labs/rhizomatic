defmodule Rhizomatic.EvalResolveTest do
  use ExUnit.Case, async: true

  alias Rhizomatic.Eval
  alias Rhizomatic.EvalVectors, as: V

  @file_json V.load!("eval-resolve.json")
  @deltas V.deltas!(@file_json["fixture"])

  for c <- @file_json["cases"] do
    @c c
    test "eval-resolve: #{c["name"]}" do
      reg = V.registry!(@file_json)
      assert V.run!(@c, @deltas, registry: reg) == @c["expectedCanonicalHex"]
    end
  end

  # A reject's own `schemas` replace the file's; the readings stay
  # (GUESSES G25). The stage is asserted: the term parses, the gather
  # evaluates, and only the resolve fails.
  test "eval-resolve: the file holds one reject" do
    assert length(@file_json["rejects"]) == 1
  end

  for r <- @file_json["rejects"] do
    @r r
    test "eval-resolve reject: #{r["name"]}" do
      reg = V.registry!(%{"schemas" => @r["schemas"], "readings" => @file_json["readings"]})
      ast = V.parse!(@r["term"])
      {:resolve, _, gather} = ast
      assert {:ok, {:hview, _}} = Eval.eval_raw(gather, @deltas, registry: reg)
      assert {:error, message} = Eval.eval_raw(ast, @deltas, registry: reg)
      assert message =~ "reading"
    end
  end
end
