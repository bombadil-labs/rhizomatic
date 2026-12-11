defmodule Rhizomatic.EvalAliasedTest do
  use ExUnit.Case, async: true

  alias Rhizomatic.{Alias, Registry, Term, Vectors}
  alias Rhizomatic.EvalVectors, as: V

  @file_json V.load!("eval-aliased.json")
  @deltas V.deltas!(@file_json["fixture"])
  @by_name Map.new(@file_json["fixture"]["deltas"], &{&1["name"], V.delta!(&1)})

  for c <- @file_json["cases"] do
    @c c
    test "eval-aliased: #{c["name"]}" do
      reg = V.registry!(@file_json)
      assert V.run!(@c, @deltas, registry: reg) == @c["expectedCanonicalHex"]
      if h = @c["termHash"], do: assert(Term.hash(@c["term"]) == h)

      # expectedClosure: the closure of the term's one aliased node over the
      # fixture (GUESSES G4, item 3).
      if expected = @c["expectedClosure"] do
        [node] = aliased_nodes(V.parse!(@c["term"]))

        ctx = %{
          input: Map.new(@deltas, &{&1.id, &1}),
          registry: Registry.empty(),
          root: nil,
          bindings: %{}
        }

        assert Alias.closure(node, ctx) == expected
      end
    end
  end

  for s <- @file_json["signatures"] do
    @s s
    test "eval-aliased signature: #{s["delta"]}" do
      {json, bytes} = Alias.signature(Map.fetch!(@by_name, @s["delta"]))
      assert json == @s["signature"]
      assert Vectors.hex(bytes) == @s["canonicalHex"]
    end
  end

  defp aliased_nodes({:aliased, _, _, _} = a), do: [a]

  defp aliased_nodes(t) when is_tuple(t),
    do: t |> Tuple.to_list() |> Enum.flat_map(&aliased_nodes/1)

  defp aliased_nodes(m) when is_map(m), do: m |> Map.values() |> Enum.flat_map(&aliased_nodes/1)
  defp aliased_nodes(l) when is_list(l), do: Enum.flat_map(l, &aliased_nodes/1)
  defp aliased_nodes(_), do: []
end
