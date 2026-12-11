defmodule Rhizomatic.EvalExpandTest do
  use ExUnit.Case, async: true

  alias Rhizomatic.EvalVectors, as: V

  @file_json V.load!("eval-expand.json")
  @deltas V.deltas!(@file_json["fixture"])

  for c <- @file_json["cases"] do
    @c c
    test "eval-expand: #{c["name"]}" do
      reg = V.registry!(@file_json)
      assert V.run!(@c, @deltas, registry: reg) == @c["expectedCanonicalHex"]
    end
  end
end
