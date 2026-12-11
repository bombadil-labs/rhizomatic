defmodule Rhizomatic.EvalStrictKeysTest do
  use ExUnit.Case, async: true

  alias Rhizomatic.{EvalVectors, Term}

  @file_json EvalVectors.load!("eval-strict-keys.json")

  # Each reject is a whole Term that the parser refuses (SPEC-2 §8), with the
  # pinned kind, and the pinned path where the file gives one.
  test "eval-strict-keys: the file holds 24 rejects" do
    assert length(@file_json["rejects"]) == 24
  end

  for r <- @file_json["rejects"] do
    @r r
    test "eval-strict-keys: #{r["name"]}" do
      assert {:error, %{kind: kind, path: path}} = Term.parse(@r["term"])
      assert kind == @r["error"]["kind"]
      if Map.has_key?(@r["error"], "path"), do: assert(path == @r["error"]["path"])
    end
  end
end
