defmodule Rhizomatic.EvalTimeTest do
  use ExUnit.Case, async: true

  alias Rhizomatic.{Eval, SchemaDeltas, Vectors}
  alias Rhizomatic.EvalVectors, as: V

  @file_json V.load!("eval-time.json")

  # The fixture is an object keyed by delta name (GUESSES G4, item 6).
  @deltas Map.new(@file_json["fixture"], fn {name, d} ->
            {name, V.delta!(Map.put(d, "name", name))}
          end)

  # A grouped case names its root; the others read no root (GUESSES G41,
  # closed by issue #260).
  for c <- @file_json["cases"] do
    @c c
    test "eval-time: #{c["name"]}" do
      input = Enum.map(@c["input"], &Map.fetch!(@deltas, &1))
      now = @c["now"]
      {:ok, result} = Eval.eval_at(V.parse!(@c["term"]), input, now, root: @c["root"])
      assert Vectors.hex(Eval.canonical(result)) == @c["expectedCanonicalHex"]
      V.view!(@c, result)
    end
  end

  # vectors/README.md, "Non-finite numbers": the string stands for the IEEE-754
  # value. The BEAM has no NaN or infinite float, so the test passes the atom
  # that stands for it; the evaluator must refuse it (SPEC-2 §5).
  @non_finite %{"NaN" => :nan, "Infinity" => :infinity, "-Infinity" => :neg_infinity}

  test "eval-time: the file holds three rejects" do
    assert length(@file_json["rejects"]) == 3
  end

  for r <- @file_json["rejects"] do
    @r r
    test "eval-time reject: #{r["name"]}" do
      now = Map.fetch!(@non_finite, @r["now"])
      input = Enum.map(@r["input"], &Map.fetch!(@deltas, &1))
      assert {:error, message} = Eval.eval_at(V.parse!(@r["term"]), input, now)
      assert message =~ "finite"
    end
  end

  for e <- @file_json["expiringDefinitions"] do
    @e e
    test "eval-time expiringDefinitions: #{e["kind"]} #{e["entity"]}" do
      d = V.delta!(Map.put(@e, "name", @e["entity"]))
      assert d.id == @e["id"]

      load =
        case @e["kind"] do
          "hyperschema" -> &SchemaDeltas.load_hyperschema_at/3
          "schema" -> &SchemaDeltas.load_schema_at/3
        end

      assert {:ok, loaded} = load.([d], @e["entity"], @e["validAt"])
      assert loaded.name == @e["expectedName"]
      assert load.([d], @e["entity"], @e["expiredAt"]) == :absent
    end
  end
end
