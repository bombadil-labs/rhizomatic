defmodule Rhizomatic.Alias do
  @moduledoc """
  The `aliased` StrMatch (SPEC-9 §4.1) and relation signatures (SPEC-9 §5).

  closure(A, D): trust-filter the ambient input, keep the survivors of a
  drop mask within the trusted set, read mapping pairs (fragment, slot),
  restrict them to the slots of `via` when given, then walk name → slots →
  fragments once. The name is always in its own closure.
  """

  alias Rhizomatic.{Cbor, Eval, Pred}

  @p "rhizomatic.alias."

  @doc "The closure of an `aliased` node over the ambient input, sorted bytewise."
  def closure({:aliased, name, via, trust}, ctx) do
    trusted =
      case trust do
        nil ->
          ctx.input

        p ->
          lp = Pred.lower(p, ctx)
          Map.filter(ctx.input, fn {_, d} -> Pred.holds?(lp, d) end)
      end

    {:dset, survivors} = Eval.eval({:mask, :drop, :input}, %{ctx | input: trusted})
    deltas = Map.values(survivors)

    pairs = Enum.flat_map(deltas, &mappings/1)

    pairs =
      case via do
        nil ->
          pairs

        concept ->
          slots =
            deltas |> Enum.flat_map(&declarations/1) |> Enum.filter(&(elem(&1, 1) == concept))

          slots = MapSet.new(slots, &elem(&1, 0))
          Enum.filter(pairs, fn {_, s} -> MapSet.member?(slots, s) end)
      end

    name_slots = for {^name, s} <- pairs, into: MapSet.new(), do: s
    fragments = for {f, s} <- pairs, MapSet.member?(name_slots, s), do: f

    [name | fragments] |> Enum.uniq() |> Enum.sort()
  end

  # SPEC-9 §3: a mapping has a fragment pointer with a string target and a
  # slot pointer with an EntityRef target; it asserts every pair. The slot
  # pointer's context is not checked (GUESSES G43).
  defp mappings(d) do
    fragments = for %{role: @p <> "fragment", target: {:string, f}} <- d.claims.pointers, do: f
    slots = for %{role: @p <> "slot", target: {:entity, s, _}} <- d.claims.pointers, do: s
    for f <- fragments, s <- slots, do: {f, s}
  end

  # SPEC-9 §2: a slot declaration pairs a slot pointer and a concept pointer,
  # both EntityRefs (GUESSES G43).
  defp declarations(d) do
    slots = for %{role: @p <> "slot", target: {:entity, s, _}} <- d.claims.pointers, do: s
    concepts = for %{role: @p <> "concept", target: {:entity, c, _}} <- d.claims.pointers, do: c
    for s <- slots, c <- concepts, do: {s, c}
  end

  @doc """
  The relation signature of a delta (SPEC-9 §5): `[role, context]` (or
  `[role]`) for each EntityRef pointer, sorted by canonical CBOR bytes.
  Returns `{json_pairs, canonical_bytes}`.
  """
  def signature(d) do
    pairs =
      for %{role: role, target: {:entity, _, c}} <- d.claims.pointers do
        if c, do: [role, c], else: [role]
      end
      |> Enum.map(fn pair -> {pair, Cbor.encode({:arr, Enum.map(pair, &{:tstr, &1})})} end)
      |> Enum.sort_by(&elem(&1, 1))

    json = Enum.map(pairs, &elem(&1, 0))

    {json,
     Cbor.encode({:arr, Enum.map(json, fn pair -> {:arr, Enum.map(pair, &{:tstr, &1})} end)})}
  end
end
