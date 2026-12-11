defmodule Rhizomatic.Resolve do
  @moduledoc """
  Resolution (SPEC-5): `resolve(schema, hview)` and `apply_policy/4`.

  A View value is tagged, so text, numbers, booleans and bytes never blur:

      view :: {:string, s} | {:number, f} | {:boolean, b} | {:bytes, mime, payload}
            | {:list, [view]} | {:obj, %{name => view}}

  A policy result is `{:present, view}` or `:absent` (SPEC-5 §2).
  """

  alias Rhizomatic.{Cbor, Eval, Pred, Registry}

  @aliased_reading_order "aliased is not allowed in a reading order (ERRATA-5 R11)"

  @doc """
  The byPred predicates of a reading's orders: the properties in ascending
  name order (bytewise, the canonical string order), then the default
  (SPEC-17 §5).
  """
  def reading_preds(%{props: props, default: default}) do
    policies = props |> Map.keys() |> Enum.sort() |> Enum.map(&Map.fetch!(props, &1))
    Enum.flat_map(policies ++ [default], &policy_preds/1)
  end

  defp policy_preds({:absent_as, _, then}), do: policy_preds(then)
  defp policy_preds({:merge, _}), do: []
  defp policy_preds({:all, o, _}), do: order_preds(o)
  defp policy_preds({_, o}), do: order_preds(o)

  defp order_preds({:by_pred, p, then}), do: [p | order_preds(then)]
  defp order_preds({:chain, orders}), do: Enum.flat_map(orders, &order_preds/1)
  defp order_preds(_), do: []

  defp holds_aliased?({:has_pointer, pp}), do: aliased?(pp.role) or aliased?(pp.context)

  defp holds_aliased?({op, a, b}) when op in [:and, :or],
    do: holds_aliased?(a) or holds_aliased?(b)

  defp holds_aliased?({:not, a}), do: holds_aliased?(a)
  defp holds_aliased?(_), do: false

  defp aliased?({:aliased, _, _, _}), do: true
  defp aliased?(_), do: false

  # SPEC-5 §3, ERRATA-5 R11: a reading order has no alias closure. The
  # refusal depends on the reading alone, never on the entries.
  defp refuse_aliased_preds!(preds) do
    if Enum.any?(preds, &holds_aliased?/1), do: Eval.fail(@aliased_reading_order)
    :ok
  end

  @doc "Raise when an order of this reading holds `aliased` (ERRATA-5 R11)."
  def refuse_aliased_reading!(schema), do: refuse_aliased_preds!(reading_preds(schema))

  @doc """
  Check every reading that a resolve applies before it evaluates anything:
  its own, and the reading of each expand it reaches through the registry
  (ERRATA-5 R11).
  """
  def refuse_aliased_readings!(term, reg) do
    readings(term, reg, MapSet.new())
    :ok
  end

  defp readings(:input, _reg, seen), do: seen
  defp readings({:select, _, t}, reg, seen), do: readings(t, reg, seen)
  defp readings({:mask, _, t}, reg, seen), do: readings(t, reg, seen)
  defp readings({:group, _, t}, reg, seen), do: readings(t, reg, seen)
  defp readings({:prune, _, t}, reg, seen), do: readings(t, reg, seen)

  defp readings({op, l, r}, reg, seen) when op in [:union, :intersect],
    do: readings(r, reg, readings(l, reg, seen))

  defp readings({:resolve, s, t}, reg, seen) do
    refuse_aliased_reading!(s)
    readings(t, reg, seen)
  end

  defp readings({:expand, _role, ref, reading, t}, reg, seen) do
    with r when r != nil <- reading, {:ok, s} <- Registry.fetch_reading(reg, r) do
      refuse_aliased_reading!(s)
    end

    body(ref, reg, readings(t, reg, seen))
  end

  defp readings({:fix, ref, _, _}, reg, seen), do: body(ref, reg, seen)

  defp body(ref, reg, seen) do
    if MapSet.member?(seen, ref) do
      seen
    else
      seen = MapSet.put(seen, ref)

      case Registry.fetch_schema(reg, ref) do
        {:ok, s} -> readings(s.body, reg, seen)
        :error -> seen
      end
    end
  end

  @doc "Resolve an HView under a parsed Schema; the View is an `{:obj, map}`."
  def resolve(schema, hv, ctx) do
    refuse_aliased_reading!(schema)
    names = Enum.uniq(Map.keys(schema.props) ++ Map.keys(hv.props))

    obj =
      for name <- names, reduce: %{} do
        acc ->
          policy = Map.get(schema.props, name, schema.default)
          entries = hv.props |> Map.get(name, %{}) |> Map.values()

          case apply_policy(policy, entries, hv.id, ctx) do
            {:present, v} -> Map.put(acc, name, v)
            :absent -> acc
          end
      end

    {:obj, obj}
  end

  @doc """
  The pure property operation of SPEC-5 §2: a Policy over the HVEntries of
  one property, with `root` for candidate extraction.
  """
  def apply_policy(policy, entries, root, ctx) do
    refuse_aliased_preds!(policy_preds(policy))

    case policy do
      {:pick, order} ->
        case sorted(order, entries, ctx) do
          [] -> :absent
          [e | _] -> {:present, value(e, root, ctx)}
        end

      {:all, order, distinct} ->
        values = Enum.map(sorted(order, entries, ctx), &value(&1, root, ctx))
        values = if distinct, do: dedup(values), else: values
        # GUESSES G37: `all` over no candidates is absent.
        if values == [], do: :absent, else: {:present, {:list, values}}

      {:conflicts, order} ->
        values = sorted(order, entries, ctx) |> Enum.map(&value(&1, root, ctx)) |> dedup()
        if length(values) >= 2, do: {:present, {:list, values}}, else: :absent

      {:merge, fun} ->
        by_id = Enum.sort_by(entries, & &1.delta.id)
        merge(fun, by_id, Enum.map(by_id, &value(&1, root, ctx)))

      {:absent_as, const, then} ->
        case apply_policy(then, entries, root, ctx) do
          :absent -> {:present, const}
          present -> present
        end
    end
  end

  # ------------------------------------------------------------- merge

  # SPEC-5 §3: fold in ascending delta-id order; non-primitive candidates
  # are skipped by every MergeFn except count; no candidate is absent.
  defp merge(:count, entries, _),
    do: if(entries == [], do: :absent, else: {:present, {:number, length(entries) * 1.0}})

  defp merge(fun, _entries, values) do
    prims = Enum.filter(values, &primitive?/1)

    domain =
      case fun do
        :sum -> Enum.filter(prims, &match?({:number, _}, &1))
        f when f in [:and, :or] -> Enum.filter(prims, &match?({:boolean, _}, &1))
        _ -> prims
      end

    case {fun, domain} do
      {_, []} ->
        :absent

      {:max, [h | t]} ->
        {:present, Enum.reduce(t, h, &if(Pred.compare(&1, &2) == :gt, do: &1, else: &2))}

      {:min, [h | t]} ->
        {:present, Enum.reduce(t, h, &if(Pred.compare(&1, &2) == :lt, do: &1, else: &2))}

      {:sum, [{:number, h} | t]} ->
        fold_sum(t, h)

      {:and, l} ->
        {:present, {:boolean, Enum.all?(l, &(&1 == {:boolean, true}))}}

      {:or, l} ->
        {:present, {:boolean, Enum.any?(l, &(&1 == {:boolean, true}))}}

      {:concat_sorted, l} ->
        {:present, {:list, Enum.sort(l, &(Pred.compare(&1, &2) != :gt))}}
    end
  end

  # Finite claims can overflow. A View holds only finite numbers (SPEC-1
  # §2.1), so a sum whose fold is not finite is absent (SPEC-5 §3, ERRATA-5
  # R10, issue #257). A BEAM float cannot hold an infinity: the addition
  # that overflows raises, and the fold stops there.
  defp fold_sum(t, h) do
    {:present, {:number, Enum.reduce(t, h, fn {:number, x}, acc -> acc + x end)}}
  rescue
    ArithmeticError -> :absent
  end

  defp primitive?({k, _}) when k in [:string, :number, :boolean], do: true
  defp primitive?(_), do: false

  # Keep the first occurrence of each value; equality is the bytes of the
  # canonical CBOR of the View (SPEC-5 §3, ERRATA-5 R9).
  defp dedup(values) do
    {kept, _} =
      Enum.reduce(values, {[], MapSet.new()}, fn v, {kept, seen} ->
        bytes = Cbor.encode(view_cbor(v))

        if MapSet.member?(seen, bytes),
          do: {kept, seen},
          else: {[v | kept], MapSet.put(seen, bytes)}
      end)

    Enum.reverse(kept)
  end

  # ------------------------------------------------------------- orders

  # Every order ends in the implicit ascending-id tiebreak (SPEC-5 §3).
  defp sorted(order, entries, ctx) do
    order = lower_order(order, ctx)

    Enum.sort(entries, fn a, b ->
      case compare(order, a, b) do
        :lt -> true
        :gt -> false
        :eq -> a.delta.id <= b.delta.id
      end
    end)
  end

  defp lower_order({:by_pred, p, then}, ctx),
    do: {:by_pred, Pred.lower(p, ctx), lower_order(then, ctx)}

  defp lower_order({:chain, l}, ctx), do: {:chain, Enum.map(l, &lower_order(&1, ctx))}
  defp lower_order(o, _), do: o

  # :lt means "a comes first".
  defp compare(:lex_by_id, a, b), do: cmp(a.delta.id, b.delta.id)

  defp compare({:by_timestamp, dir}, a, b),
    do: directed(dir, cmp(a.delta.claims.timestamp, b.delta.claims.timestamp))

  defp compare({:by_valid_from, dir}, a, b),
    do: directed(dir, cmp(a.delta.claims.valid_from, b.delta.claims.valid_from))

  # First match ranks first; unlisted authors rank last, and tie (SPEC-5 §7).
  defp compare({:by_author_rank, list}, a, b), do: cmp(rank(list, a), rank(list, b))

  defp compare({:by_pred, p, then}, a, b) do
    case {Pred.holds?(p, a.delta), Pred.holds?(p, b.delta)} do
      {true, false} -> :lt
      {false, true} -> :gt
      _ -> compare(then, a, b)
    end
  end

  defp compare({:chain, orders}, a, b) do
    Enum.find_value(orders, :eq, fn o ->
      case compare(o, a, b) do
        :eq -> nil
        r -> r
      end
    end)
  end

  defp rank(list, e), do: Enum.find_index(list, &(&1 == e.delta.claims.author)) || length(list)

  defp directed(:asc, r), do: r
  defp directed(:desc, :lt), do: :gt
  defp directed(:desc, :gt), do: :lt
  defp directed(:desc, :eq), do: :eq

  defp cmp(a, b) when a < b, do: :lt
  defp cmp(a, b) when a > b, do: :gt
  defp cmp(_, _), do: :eq

  # ------------------------------------------------ candidate extraction

  # SPEC-5 §2.1: filing pointers are left out; zero others give true, one
  # gives its rendered target, several give an object by role.
  defp value(entry, root, ctx) do
    rendered =
      entry.delta.claims.pointers
      |> Enum.with_index()
      |> Enum.reject(fn {p, _} -> match?({:entity, ^root, _}, p.target) end)
      |> Enum.map(fn {p, i} -> {p.role, render(p.target, entry.exp[i], ctx)} end)

    case rendered do
      [] ->
        {:boolean, true}

      [{_, v}] ->
        v

      many ->
        many
        |> Enum.group_by(fn {role, _} -> role end, fn {_, v} -> v end)
        |> Map.new(fn
          {role, [v]} -> {role, v}
          {role, vs} -> {role, {:list, vs}}
        end)
        |> then(&{:obj, &1})
    end
  end

  # An expansion resolves through its own reading; a legacy expansion with
  # no reading fails loudly (SPEC-5 §4).
  defp render(_target, %{hview: child, reading: nil}, _ctx),
    do:
      Eval.fail(
        "expansion at #{child.id} names no reading; no parent-Schema fallback (SPEC-5 §4)"
      )

  defp render(_target, %{hview: child, reading: hash}, ctx),
    do: resolve(Registry.reading!(ctx.registry, {:pinned, hash}), child, %{ctx | root: child.id})

  defp render({:entity, id, _}, nil, _), do: {:string, id}
  defp render({:delta, id, _}, nil, _), do: {:string, id}
  defp render(prim, nil, _), do: prim

  @doc """
  The JSON rendering of a View (SPEC-5 §5), for inspection only: CBOR is
  normative. A bytes leaf renders as `{mime, value}` with the value in
  canonical base64url.
  """
  def view_json({tag, v}) when tag in [:string, :number, :boolean], do: v

  def view_json({:bytes, mime, payload}),
    do: %{"mime" => mime, "value" => Rhizomatic.Base64Url.encode(payload)}

  def view_json({:list, l}), do: Enum.map(l, &view_json/1)
  def view_json({:obj, m}), do: Map.new(m, fn {k, v} -> {k, view_json(v)} end)

  # ------------------------------------------------- canonical encoding

  @doc "The canonical CBOR value of a View (SPEC-5 §5)."
  def view_cbor({:string, s}), do: {:tstr, s}
  def view_cbor({:number, f}), do: {:float, f}
  def view_cbor({:boolean, b}), do: {:bool, b}

  def view_cbor({:bytes, mime, payload}),
    do: {:map, [{{:tstr, "mime"}, {:tstr, mime}}, {{:tstr, "value"}, {:bstr, payload}}]}

  def view_cbor({:list, l}), do: {:arr, Enum.map(l, &view_cbor/1)}
  def view_cbor({:obj, m}), do: {:map, Enum.map(m, fn {k, v} -> {{:tstr, k}, view_cbor(v)} end)}
end
