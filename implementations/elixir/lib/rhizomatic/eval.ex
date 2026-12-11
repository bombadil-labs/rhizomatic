defmodule Rhizomatic.Eval do
  @moduledoc """
  The evaluator of the operator algebra (SPEC-2 §4, §5).

  Two entry points (SPEC-2 §5): `eval_at/4` takes a required, finite `now`
  and evaluates over the effective set; `eval_raw/3` evaluates over every
  held delta and asserts no current validity.

  Context: `%{input: %{id => delta}, registry: registry, root: nil | id,
  bindings: %{name => prim}}`. A delta is `%{id: hex, claims: claims}`.

  Results:

      {:dset, %{id => delta}}
      {:annotated, %{id => delta}, MapSet.t(id)}     # mask(annotate), §4.3
      {:hview, hview}
      {:view, view}                                  # resolve, SPEC-5

      hview :: %{id: root, props: %{name => %{delta_id => entry}}, ran: MapSet.t(entity)}
      entry :: %{delta: delta, negated: boolean, exp: %{ptr_index => %{hview: hview, reading: hash | nil}}}

  An evaluation failure raises `Rhizomatic.Eval.Error`.
  """

  alias Rhizomatic.{Cbor, Delta, Pred, Registry, Resolve, Signer}

  defmodule Error do
    defexception [:message]
  end

  @doc false
  def fail(message), do: raise(Error, message: message)

  # ---------------------------------------------------------- entry points

  @doc "Raw evaluation over all held deltas (SPEC-2 §5)."
  def eval_raw(term, deltas, opts \\ []), do: run(term, deltas, opts)

  @doc "Evaluation at `now` over the effective set (SPEC-2 §5)."
  def eval_at(term, deltas, now, opts \\ []) do
    with {:ok, now} <- now(now), do: run(term, effective(deltas, now), opts)
  end

  @doc """
  Check a caller's `now` (SPEC-2 §5): a finite number. An integer is taken
  as the equal float when it is exactly an f64, as SPEC-1 §4.1 takes a
  number (GUESSES G53). `{:ok, float}` or `{:error, message}`.
  """
  def now(f) when is_float(f), do: {:ok, f}

  def now(i) when is_integer(i) do
    case Rhizomatic.Term.exact_float(i) do
      {:ok, f} -> {:ok, f}
      :error -> {:error, "now #{i} is not exactly an f64"}
    end
  end

  def now(other), do: {:error, "now must be a finite number, got #{inspect(other)}"}

  @doc "The deltas valid at `now`: validFrom <= now < validUntil (SPEC-2 §5)."
  def effective(deltas, now) do
    now =
      case now(now) do
        {:ok, f} -> f
        {:error, message} -> fail(message)
      end

    Enum.filter(deltas, fn d ->
      d.claims.valid_from <= now and
        case Map.fetch(d.claims, :valid_until) do
          {:ok, u} -> now < u
          :error -> true
        end
    end)
  end

  defp run(term, deltas, opts) do
    try do
      ctx = %{
        input: insert(deltas),
        registry: Keyword.get(opts, :registry, Registry.empty()),
        root: Keyword.get(opts, :root),
        bindings: %{}
      }

      {:ok, eval(term, ctx)}
    rescue
      e in Error -> {:error, e.message}
    end
  end

  # One traversal: each record is verified in the step that inserts it.
  defp insert(deltas) do
    Enum.reduce(deltas, %{}, fn d, acc ->
      verify!(d)
      Map.update(acc, d.id, d, &prefer(&1, d))
    end)
  end

  # Two valid copies of one id: the signed copy wins; between two signed
  # copies, the smaller sig hex. Arrival order never decides (GUESSES G55).
  defp prefer(%{sig: a} = x, %{sig: b} = y), do: if(b < a, do: y, else: x)
  defp prefer(%{sig: _} = x, _), do: x
  defp prefer(_, %{sig: _} = y), do: y
  defp prefer(x, _), do: x

  # SPEC-2 §4.3: a set verifies every id on insert. A record that carries a
  # `sig` is checked by the strict criterion of SPEC-1 §5.1 as well.
  defp verify!(d) do
    unless Delta.id_hex(d.claims) == d.id, do: fail("delta id #{d.id} does not match its claims")

    case d do
      %{sig: sig} ->
        unless Signer.verify(d.claims, sig, d.id),
          do: fail("delta #{d.id}: the signature does not verify")

      _ ->
        :ok
    end
  end

  @doc "A delta record from validated claims."
  def delta(claims), do: %{id: Delta.id_hex(claims), claims: claims}

  @doc """
  A signed delta record: the claims and the lowercase hex of the detached
  Ed25519 signature over the id (SPEC-1 §5). `{:ok, record}` when it
  verifies, else `{:error, :bad_signature}`.
  """
  def signed_delta(claims, sig_hex) do
    record = claims |> delta() |> Map.put(:sig, sig_hex)

    if Signer.verify(claims, sig_hex, record.id),
      do: {:ok, record},
      else: {:error, :bad_signature}
  end

  # ------------------------------------------------------------- operators

  @doc false
  def eval(:input, ctx), do: {:dset, ctx.input}

  def eval({:select, p, t}, ctx) do
    operand = dset!(eval(t, ctx), "select")
    lp = Pred.lower(p, ctx)
    {:dset, Map.filter(operand, fn {_, d} -> Pred.holds?(lp, d) end)}
  end

  def eval({:union, l, r}, ctx),
    do: {:dset, Map.merge(dset!(eval(l, ctx), "union"), dset!(eval(r, ctx), "union"))}

  def eval({:intersect, l, r}, ctx) do
    left = dset!(eval(l, ctx), "intersect")
    right = dset!(eval(r, ctx), "intersect")
    {:dset, Map.filter(left, fn {id, _} -> Map.has_key?(right, id) end)}
  end

  def eval({:mask, policy, t}, ctx) do
    operand = dset!(eval(t, ctx), "mask")

    candidates =
      case policy do
        {:trust, p} ->
          lp = Pred.lower(p, ctx)
          Map.filter(operand, fn {_, d} -> Pred.holds?(lp, d) end)

        _ ->
          operand
      end

    negated = negated_ids(operand, candidates)

    case policy do
      :annotate -> {:annotated, operand, negated}
      _ -> {:dset, Map.drop(operand, MapSet.to_list(negated))}
    end
  end

  def eval({:group, key, t}, ctx) do
    {members, negated} =
      case eval(t, ctx) do
        {:dset, m} -> {m, MapSet.new()}
        {:annotated, m, n} -> {m, n}
        other -> sort_error("group", other)
      end

    root = ctx.root || fail("group needs an ambient root (ERRATA-2 E9)")
    {:hview, group(key, root, members, negated)}
  end

  def eval({:prune, :all, t}, ctx), do: {:hview, hview!(eval(t, ctx), "prune")}

  def eval({:prune, keep, t}, ctx) do
    hv = hview!(eval(t, ctx), "prune")
    sm = Pred.lower_strmatch(keep, ctx)
    {:hview, %{hv | props: Map.filter(hv.props, fn {name, _} -> Pred.strmatch?(sm, name) end)}}
  end

  def eval({:expand, role, sref, rref, t}, ctx) do
    hv = hview!(eval(t, ctx), "expand")
    sm = Pred.lower_strmatch(role, ctx)
    schema = Registry.schema!(ctx.registry, sref)
    reading = rref && Registry.reading!(ctx.registry, rref).hash

    props =
      Map.new(hv.props, fn {name, entries} ->
        {name,
         Map.new(entries, fn {id, e} -> {id, expand_entry(e, sm, schema, reading, ctx)} end)}
      end)

    # `ran`: the entities at which this evaluation ran a schema (SPEC-17
    # §5 dynamic anchors). It is not part of the canonical form.
    ran =
      for {_, entries} <- props, {_, e} <- entries, {_, x} <- e.exp, reduce: hv.ran do
        acc -> acc |> MapSet.put(x.hview.id) |> MapSet.union(x.hview.ran)
      end

    {:hview, %{hv | props: props, ran: ran}}
  end

  def eval({:fix, sref, entity, bindings}, ctx) do
    schema = Registry.schema!(ctx.registry, sref)
    fix(schema, entity, bindings || %{}, ctx)
  end

  def eval({:resolve, schema, t}, ctx) do
    Resolve.refuse_aliased_readings!({:resolve, schema, t}, ctx.registry)
    hv = hview!(eval(t, ctx), "resolve")
    {:view, Resolve.resolve(schema, hv, ctx)}
  end

  # fix sets the ambient root explicitly; its bindings lay over the
  # inherited environment (GUESSES G15). The body must give an HView
  # (SPEC-2 §4.8, SPEC-3 §2; GUESSES G33).
  defp fix(schema, entity, bindings, ctx) do
    case eval(schema.body, %{ctx | root: entity, bindings: Map.merge(ctx.bindings, bindings)}) do
      {:hview, _} = hv ->
        hv

      other ->
        fail("fix: the body of #{schema.name} gave #{elem(other, 0)}, not an HView (SPEC-2 §4.8)")
    end
  end

  defp expand_entry(entry, sm, schema, reading, ctx) do
    exp =
      entry.delta.claims.pointers
      |> Enum.with_index()
      |> Enum.reduce(entry.exp, fn
        {%{role: role, target: {:entity, id, _}}, i}, acc ->
          if Pred.strmatch?(sm, role) do
            child = hview!(fix(schema, id, %{}, ctx), "expand child")
            # An earlier reading stays when a later expansion names none
            # (SPEC-2 §4.5, ERRATA-2 E27).
            prior = acc[i] && acc[i].reading
            Map.put(acc, i, %{hview: child, reading: reading || prior})
          else
            acc
          end

        _, acc ->
          acc
      end)

    %{entry | exp: exp}
  end

  # SPEC-2 §4.4: only EntityRef pointers at the root file; byTargetContext
  # files under each filing pointer's context, byRole under its role.
  defp group(key, root, members, negated) do
    props =
      Enum.reduce(members, %{}, fn {id, d}, props ->
        keys =
          for %{role: role, target: {:entity, ^root, c}} <- d.claims.pointers,
              k = if(key == :by_role, do: role, else: c),
              k != nil,
              uniq: true,
              do: k

        entry = %{delta: d, negated: MapSet.member?(negated, id), exp: %{}}

        Enum.reduce(keys, props, fn k, acc ->
          Map.update(acc, k, %{id => entry}, &Map.put(&1, id, entry))
        end)
      end)

    %{id: root, props: props, ran: MapSet.new()}
  end

  # ------------------------------------------------------------ negation

  # SPEC-2 §4.3. negated(d) = some candidate negator of d is not negated.
  # A revisit of an in-progress delta answers "not negated"; the memo keeps
  # only answers that no such cut touched (GUESSES G23).
  defp negated_ids(operand, candidates) do
    index =
      for {nid, n} <- candidates,
          %{role: "negates", target: {:delta, target, _}} <- n.claims.pointers,
          reduce: %{} do
        acc -> Map.update(acc, target, MapSet.new([nid]), &MapSet.put(&1, nid))
      end

    {set, _memo} =
      Enum.reduce(operand, {MapSet.new(), %{}}, fn {id, _}, {set, memo} ->
        {neg, _cut, memo} = walk(id, index, memo, MapSet.new())
        {if(neg, do: MapSet.put(set, id), else: set), memo}
      end)

    set
  end

  defp walk(id, index, memo, in_progress) do
    cond do
      Map.has_key?(memo, id) ->
        {memo[id], false, memo}

      MapSet.member?(in_progress, id) ->
        {false, true, memo}

      true ->
        negators = index |> Map.get(id, MapSet.new()) |> Enum.sort()
        progress = MapSet.put(in_progress, id)

        {neg, cut, memo} =
          Enum.reduce_while(negators, {false, false, memo}, fn n, {_, cut, memo} ->
            {n_neg, n_cut, memo} = walk(n, index, memo, progress)
            cut = cut or n_cut
            if n_neg, do: {:cont, {false, cut, memo}}, else: {:halt, {true, cut, memo}}
          end)

        memo = if cut, do: memo, else: Map.put(memo, id, neg)
        {neg, cut, memo}
    end
  end

  # ----------------------------------------------------------- sort checks

  @doc "The member deltas of a DSet-sort result (tags dropped)."
  def members({:dset, m}), do: Map.values(m)
  def members({:annotated, m, _}), do: Map.values(m)
  def members(other), do: sort_error("a DSet operand", other)

  defp dset!({:dset, m}, _), do: m
  # The annotate tag channel does not survive a DSet operator (§4.3).
  defp dset!({:annotated, m, _}, _), do: m
  defp dset!(other, op), do: sort_error(op, other)

  defp hview!({:hview, hv}, _), do: hv
  defp hview!(other, op), do: sort_error(op, other)

  defp sort_error(op, {sort, _}), do: fail("#{op}: wrong operand sort #{sort} (ERRATA-2 E9)")
  defp sort_error(op, {sort, _, _}), do: fail("#{op}: wrong operand sort #{sort} (ERRATA-2 E9)")

  # ----------------------------------------------------- canonical encodings

  @doc "Canonical CBOR bytes of a result (SPEC-2 §5, SPEC-5 §5)."
  def canonical(result), do: Cbor.encode(to_cbor(result))

  @doc false
  def to_cbor({:dset, m}), do: ids(Map.keys(m))

  def to_cbor({:annotated, m, neg}),
    do:
      {:map, [{{:tstr, "ids"}, ids(Map.keys(m))}, {{:tstr, "negated"}, ids(MapSet.to_list(neg))}]}

  def to_cbor({:hview, hv}), do: hview_cbor(hv)
  def to_cbor({:view, v}), do: Resolve.view_cbor(v)

  defp ids(l), do: {:arr, l |> Enum.sort() |> Enum.map(&{:tstr, &1})}

  @doc false
  def hview_cbor(hv) do
    props =
      Enum.map(hv.props, fn {name, entries} ->
        sorted =
          entries
          |> Enum.sort_by(fn {id, _} -> id end)
          |> Enum.map(fn {_, e} -> entry_cbor(e) end)

        {{:tstr, name}, {:arr, sorted}}
      end)

    {:map, [{{:tstr, "id"}, {:tstr, hv.id}}, {{:tstr, "props"}, {:map, props}}]}
  end

  # SPEC-2 §5 / ERRATA-2 E27: HVClaims holds author, pointers, timestamp.
  defp entry_cbor(e) do
    c = e.delta.claims

    pointers =
      c.pointers
      |> Enum.with_index()
      |> Enum.map(fn {p, i} ->
        target =
          case e.exp[i] do
            nil -> Delta.target_cbor(p.target)
            x -> expanded_cbor(x)
          end

        {:map, [{{:tstr, "role"}, {:tstr, p.role}}, {{:tstr, "target"}, target}]}
      end)

    claims =
      {:map,
       [
         {{:tstr, "author"}, {:tstr, c.author}},
         {{:tstr, "pointers"}, {:arr, pointers}},
         {{:tstr, "timestamp"}, {:float, c.timestamp}}
       ]}

    {:map,
     [{{:tstr, "id"}, {:tstr, e.delta.id}}, {{:tstr, "claims"}, claims}] ++
       if(e.negated, do: [{{:tstr, "negated"}, {:bool, true}}], else: []) ++
       case e.delta do
         %{sig: sig} -> [{{:tstr, "sig"}, {:tstr, sig}}]
         _ -> []
       end}
  end

  # SPEC-2 §4.5: the nested HView in place of the EntityRef, with the
  # reading's content address exactly when the expansion names one.
  defp expanded_cbor(%{hview: hv, reading: reading}) do
    {:map, pairs} = hview_cbor(hv)
    {:map, pairs ++ if(reading, do: [{{:tstr, "reading"}, {:tstr, reading}}], else: [])}
  end
end
