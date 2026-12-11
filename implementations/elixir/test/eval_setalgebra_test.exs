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

  # The stage of each reject. The HView-operand reject gets an ambient root,
  # so that its group succeeds and the sort check is what fails (GUESSES G30).
  @stages %{
    "unknown-op-rejected" => {:parse, []},
    "intersect-wrong-operand-keys-rejected" => {:parse, []},
    "intersect-hview-operand-rejected" => {:eval, [root: "movie:matrix"]},
    "removed-difference-rejected" => {:parse, []}
  }

  for r <- @file_json["rejects"] do
    @r r
    test "eval-setalgebra reject: #{r["name"]}" do
      {stage, opts} = Map.fetch!(@stages, @r["name"])
      V.rejects!(@r["term"], stage, @deltas, opts)
    end
  end
end
