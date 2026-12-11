defmodule Rhizomatic.ReviewFixesTest do
  @moduledoc "Rails for the findings of the independent review of PR #240."
  use ExUnit.Case, async: true

  alias Rhizomatic.{Cbor, Eval, Registry, SchemaDeltas, Vectors}
  alias Rhizomatic.EvalVectors, as: V

  @basic V.load!("eval-basic.json")
  @deltas V.deltas!(@basic["fixture"])
  @published V.load!("schema-deltas.json")["published"]
  @published_schema V.load!("schema-deltas.json")["publishedSchema"]

  # Finding 1: a set verifies each id on insert (SPEC-2 §4.3).
  test "the evaluator refuses a delta whose id does not match its claims" do
    [d | _] = @deltas
    changed = %{d | claims: %{d.claims | author: "did:key:zMallory"}}
    assert {:error, message} = Eval.eval_raw(:input, [changed])
    assert message =~ "id"
    assert {:ok, {:dset, _}} = Eval.eval_raw(:input, [d])
  end

  # Finding 2: the `.defines` pointer itself names the entity (SPEC-3 §5, S6).
  for {vocab, p, load} <- [
        {"hyperschema", @published, &SchemaDeltas.load_hyperschema/2},
        {"schema", @published_schema, &SchemaDeltas.load_schema/2}
      ] do
    @vocab vocab
    @p p
    @load load
    test "the #{vocab} loader refuses a definition of another entity" do
      claims = misfiled(@p["claims"], "rhizomatic.#{@vocab}.defines")
      d = Eval.delta(Vectors.parse_claims!(claims))
      assert @load.([d], "requested") == :absent
      assert {:ok, _} = @load.([d], "elsewhere")
    end
  end

  # The `.defines` pointer goes to `elsewhere`; an unrelated pointer files
  # the delta at `requested` under `definition`.
  defp misfiled(claims, defines) do
    pointers =
      Enum.map(claims["pointers"], fn
        %{"role" => ^defines} = p ->
          %{p | "target" => %{"id" => "elsewhere", "context" => "definition"}}

        p ->
          p
      end)

    %{
      claims
      | "pointers" =>
          pointers ++
            [%{"role" => "x", "target" => %{"id" => "requested", "context" => "definition"}}]
    }
  end

  # Finding 3: a signed entry keeps its `sig` in the canonical HView (SPEC-2 §5).
  test "a canonical HVEntry keeps the sig of a signed delta" do
    v =
      Enum.find(
        Vectors.load!("l0-delta/deltas-signed.json"),
        &(&1["name"] == "signed-entity-ref")
      )

    claims = Vectors.parse_claims!(v["claims"])
    assert {:ok, d} = Eval.signed_delta(claims, v["sig"])
    assert {:error, _} = Eval.signed_delta(claims, String.duplicate("0", 128))

    [{:entity, root, _} | _] = for %{target: {:entity, _, _} = t} <- claims.pointers, do: t
    term = {:group, :by_role, :input}
    assert {:ok, hv} = Eval.eval_raw(term, [d], root: root)
    {:ok, {:map, top}} = Cbor.decode_exact(Eval.canonical(hv))
    {:map, props} = :proplists.get_value({:tstr, "props"}, top)
    [{_, {:arr, [{:map, entry}]}} | _] = props
    assert :proplists.get_value({:tstr, "sig"}, entry) == {:tstr, v["sig"]}
  end

  # Finding 4: a fix body must give an HView (SPEC-2 §4.8, SPEC-3 §2).
  test "fix refuses a body whose result is not an HView" do
    {:ok, reg} = Registry.build([%{"name" => "WrongSort", "alg" => 1, "body" => "input"}])
    ast = V.parse!(%{"op" => "fix", "schema" => "WrongSort", "entity" => "e"})
    assert {:error, message} = Eval.eval_raw(ast, @deltas, registry: reg)
    assert message =~ "HView"
  end

  # Finding 5: `now` is a finite number; an integer equals the float.
  test "timed reads refuse a now that is not a number, and take an integer now" do
    assert {:error, _} = Eval.eval_at(:input, @deltas, :bogus)
    assert {:error, _} = Eval.eval_at(:input, @deltas, "100")
    assert {:error, _} = Eval.eval_at(:input, @deltas, 9_007_199_254_740_993)
    assert Eval.eval_at(:input, @deltas, 150) == Eval.eval_at(:input, @deltas, 150.0)

    d =
      V.delta!(%{"id" => @published["deltaId"], "claims" => @published["claims"], "name" => "p"})

    e = @published["schemaEntity"]
    assert {:error, _} = SchemaDeltas.load_hyperschema_at([d], e, :bogus)
    assert {:error, _} = SchemaDeltas.load_schema_at([d], e, nil)

    assert SchemaDeltas.load_hyperschema_at([d], e, 1000) ==
             SchemaDeltas.load_hyperschema_at([d], e, 1000.0)
  end

  # Finding 6: an expectedView is compared, so a tampered one fails.
  test "a tampered expectedView fails the View check" do
    file = V.load!("eval-resolve.json")
    deltas = V.deltas!(file["fixture"])
    reg = V.registry!(file)
    c = hd(file["cases"])
    assert V.run!(c, deltas, registry: reg) == c["expectedCanonicalHex"]

    for bad <- [
          Map.put(c["expectedView"], "title", "x"),
          Map.put(c["expectedView"], "releaseYear", "1999")
        ] do
      assert_raise ExUnit.AssertionError, fn ->
        V.run!(%{c | "expectedView" => bad}, deltas, registry: reg)
      end
    end
  end
end
