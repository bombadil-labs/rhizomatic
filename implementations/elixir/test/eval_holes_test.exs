defmodule Rhizomatic.EvalHolesTest do
  use ExUnit.Case, async: true

  alias Rhizomatic.{Eval, Term}
  alias Rhizomatic.EvalVectors, as: V

  @file_json V.load!("eval-holes.json")
  @deltas V.deltas!(@file_json["fixture"])

  for c <- @file_json["cases"] do
    @c c
    test "eval-holes: #{c["name"]}" do
      reg = V.registry!(@file_json)
      assert V.run!(@c, @deltas, registry: reg) == @c["expectedCanonicalHex"]
      # termHash is the content address of the case term (GUESSES G4, item 2)
      assert Term.hash(@c["term"]) == @c["termHash"]
    end
  end

  # GUESSES G14: an unbound hole fails the evaluation; it never matches.
  test "an unbound hole fails loudly" do
    reg = V.registry!(@file_json)
    ast = V.parse!(%{"op" => "fix", "schema" => "ViewAsOf", "entity" => "movie:matrix"})
    assert {:error, message} = Eval.eval_raw(ast, @deltas, registry: reg)
    assert message =~ "asOf"
  end
end
