defmodule Rhizomatic.EvalTimeTest do
  use ExUnit.Case, async: true

  alias Rhizomatic.{Eval, SchemaDeltas, Vectors}
  alias Rhizomatic.EvalVectors, as: V

  @file_json V.load!("eval-time.json")

  # The fixture is an object keyed by delta name (GUESSES G4, item 6).
  @deltas Map.new(@file_json["fixture"], fn {name, d} ->
            {name, V.delta!(Map.put(d, "name", name))}
          end)

  # The cases group with no `root`; every filing pointer targets
  # `entity:time`, so the test supplies that root (GUESSES G41).
  @root "entity:time"

  for c <- @file_json["cases"] do
    @c c
    test "eval-time: #{c["name"]}" do
      input = Enum.map(@c["input"], &Map.fetch!(@deltas, &1))
      now = @c["now"]
      {:ok, result} = Eval.eval_at(V.parse!(@c["term"]), input, now, root: @root)
      assert Vectors.hex(Eval.canonical(result)) == @c["expectedCanonicalHex"]
      V.view!(@c, result)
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
