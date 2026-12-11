defmodule Rhizomatic.EvalAnchoredTest do
  use ExUnit.Case, async: true

  alias Rhizomatic.{Anchored, Eval, Vectors}
  alias Rhizomatic.EvalVectors, as: V

  @file_json V.load!("eval-anchored.json")
  @deltas V.deltas!(@file_json["fixture"])
  @names Map.new(@file_json["fixture"]["deltas"], &{&1["id"], &1["name"]})
  @ids Map.new(@file_json["fixture"]["deltas"], &{&1["name"], &1["id"]})

  defp names(members),
    do: members |> Map.keys() |> Enum.map(&Map.fetch!(@names, &1)) |> Enum.sort()

  # scopeCases: S(E) over the deltas that the host selection admits;
  # `excluded` names the deltas it does not admit (GUESSES G4, item 7).
  for c <- @file_json["scopeCases"] do
    @c c
    test "eval-anchored scope: #{c["name"]}" do
      out = MapSet.new(@c["excluded"] || [], &Map.fetch!(@ids, &1))
      admitted = Enum.reject(@deltas, &MapSet.member?(out, &1.id))
      assert names(Anchored.scope(admitted, @c["entities"])) == Enum.sort(@c["expectedMembers"])
    end
  end

  test "eval-anchored: the file holds 13 analysis cases and 1 reading" do
    assert {length(@file_json["analysisCases"]), length(@file_json["readings"])} == {13, 1}
  end

  for c <- @file_json["analysisCases"] do
    @c c
    test "eval-anchored analysis: #{c["name"]}" do
      reg = V.registry!(@file_json)

      expected =
        if @c["expected"]["anchored"],
          do: {:anchored, @c["expected"]["anchors"]},
          else: {:unanchored, @c["expected"]["reason"]}

      assert Anchored.analyze(V.parse!(@c["term"]), reg) == expected
    end
  end

  # readCases: the anchored read at `root` over the deltas valid at `now`
  # gives the scope, the members and the bytes; a whole-set evaluation of
  # the same term gives the same bytes (the file note).
  for c <- @file_json["readCases"] do
    @c c
    test "eval-anchored read: #{c["name"]}" do
      reg = V.registry!(@file_json)
      ast = V.parse!(@c["term"])
      admitted = Eval.effective(@deltas, @c["now"] * 1.0)

      assert {:ok, read} = Anchored.read(ast, admitted, @c["root"], reg)
      assert Enum.sort(read.scope) == Enum.sort(@c["expectedScope"])
      assert names(read.members) == Enum.sort(@c["expectedMembers"])
      assert Vectors.hex(Eval.canonical(read.result)) == @c["expectedCanonicalHex"]

      {:ok, whole} = Eval.eval_at(ast, @deltas, @c["now"] * 1.0, root: @c["root"], registry: reg)
      assert Vectors.hex(Eval.canonical(whole)) == @c["expectedCanonicalHex"]
    end
  end

  # GUESSES G49: a resolve over an expanding gather discovers the same scope
  # as the gather alone, and gives the bytes of a whole-set evaluation. The
  # prune keeps only `name`, so no legacy expansion is resolved.
  test "an anchored read through resolve discovers the expanded children" do
    reg = V.registry!(@file_json)
    schema = %{"default" => %{"pick" => %{"order" => %{"byTimestamp" => "desc"}}}}
    gather = %{"op" => "fix", "schema" => "BedTree", "entity" => "bed:1"}
    pruned = %{"op" => "prune", "keep" => %{"exact" => "name"}, "in" => gather}
    ast = V.parse!(%{"op" => "resolve", "schema" => schema, "in" => pruned})
    admitted = Eval.effective(@deltas, 38.0)

    assert {:ok, g} = Anchored.read(V.parse!(gather), admitted, "bed:1", reg)
    assert {:ok, read} = Anchored.read(ast, admitted, "bed:1", reg)
    assert read.scope == g.scope
    assert Enum.sort(read.scope) == ["bed:1", "plant:a", "plant:b", "plant:c"]
    {:ok, whole} = Eval.eval_at(ast, @deltas, 38.0, root: "bed:1", registry: reg)
    assert Eval.canonical(read.result) == Eval.canonical(whole)
  end
end
