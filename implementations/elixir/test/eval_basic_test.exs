defmodule Rhizomatic.EvalBasicTest do
  use ExUnit.Case, async: true

  alias Rhizomatic.EvalVectors, as: V

  @file_json V.load!("eval-basic.json")
  @deltas V.deltas!(@file_json["fixture"])

  for c <- @file_json["cases"] do
    @c c
    test "eval-basic: #{c["name"]}" do
      assert V.run!(@c, @deltas) == @c["expectedCanonicalHex"]
    end
  end
end
