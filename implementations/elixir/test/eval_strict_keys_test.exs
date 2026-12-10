defmodule Rhizomatic.EvalStrictKeysTest do
  use ExUnit.Case, async: true

  alias Rhizomatic.{EvalVectors, Term}

  @file_json EvalVectors.load!("eval-strict-keys.json")

  # Each reject is a whole Term that the parser refuses (SPEC-2 §8). The
  # file pins no kind and no path; the test checks that a kind is given.
  for r <- @file_json["rejects"] do
    @r r
    test "eval-strict-keys: #{r["name"]}" do
      assert {:error, %{kind: kind}} = Term.parse(@r["term"])
      assert kind in ["unknown-op", "unknown-key", "invalid-shape"]
    end
  end
end
