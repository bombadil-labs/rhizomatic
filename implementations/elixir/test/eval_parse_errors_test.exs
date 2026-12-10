defmodule Rhizomatic.EvalParseErrorsTest do
  use ExUnit.Case, async: true

  alias Rhizomatic.{EvalVectors, Term}

  @file_json EvalVectors.load!("eval-parse-errors.json")

  # `parse` names the entry point; `error.paths` lists the allowed paths
  # (GUESSES G4, item 1).
  for c <- @file_json["cases"] do
    @c c
    test "eval-parse-errors: #{c["name"]}" do
      result =
        case @c["parse"] do
          "term" -> Term.parse(@c["input"])
          "pred" -> Term.parse_pred(@c["input"])
        end

      assert {:error, %{kind: kind, path: path, message: message}} = result
      assert is_binary(message)
      assert kind == @c["error"]["kind"]
      assert path in (@c["error"]["paths"] || [@c["error"]["path"]])
    end
  end
end
