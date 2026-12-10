defmodule Rhizomatic.Pred do
  @moduledoc """
  Predicate evaluation (SPEC-2 §3). A predicate is first *lowered* against
  the evaluation context: holes take their bindings, the root variable takes
  the ambient root, `inView` becomes a constant string set (§3.1) and
  `aliased` becomes its closure (SPEC-9 §4.1). The lowered predicate then
  sees one delta at a time.

  A delta is `%{id: hex, claims: claims}` (see `Rhizomatic.Delta`).
  """

  alias Rhizomatic.Eval

  # ------------------------------------------------------------- lowering

  @doc "Lower a parsed predicate against `ctx` (see `Rhizomatic.Eval`)."
  def lower(:ptrue, _), do: :ptrue
  def lower(:pfalse, _), do: :pfalse
  def lower({:and, a, b}, ctx), do: {:and, lower(a, ctx), lower(b, ctx)}
  def lower({:or, a, b}, ctx), do: {:or, lower(a, ctx), lower(b, ctx)}
  def lower({:not, a}, ctx), do: {:not, lower(a, ctx)}
  def lower({:match, f, cmp, c}, ctx), do: {:match, f, cmp, lower_const(c, ctx)}

  def lower({:has_pointer, pp}, ctx) do
    {:has_pointer,
     %{
       pp
       | role: lower_strmatch(pp.role, ctx),
         context: lower_strmatch(pp.context, ctx),
         target_entity: lower_entity(pp.target_entity, ctx),
         target_value: lower_valmatch(pp.target_value, ctx)
     }}
  end

  # SPEC-2 §3.1: the sub-term runs over the ambient input, with the same
  # root and hole bindings; a mask(annotate) sub-result gives its members.
  def lower({:in_view, t, field, extract}, ctx) do
    members = Eval.members(Eval.eval(t, ctx))
    {:in_strset, field, extract_set(extract, members)}
  end

  # SPEC-14 §5: evaluation needs an explicit principal resolver. This
  # witness has none, so it fails loudly (GUESSES G12).
  def lower({:acts_for, _, _}, _),
    do: Eval.fail("actsFor needs a principal resolver (SPEC-14 §5); this evaluator has none")

  defp lower_const({:hole, name}, ctx), do: {:prim, binding!(name, ctx)}
  defp lower_const(c, _), do: c

  defp lower_entity(nil, _), do: nil
  defp lower_entity({:lit, _} = e, _), do: e
  # SPEC-2 §4.8: with no ambient root the root variable matches nothing.
  defp lower_entity(:root_var, %{root: nil}), do: :none
  defp lower_entity(:root_var, %{root: r}), do: {:lit, r}

  # A hole bound to a non-string names no entity (GUESSES G15).
  defp lower_entity({:hole, name}, ctx) do
    case binding!(name, ctx) do
      {:string, s} -> {:lit, s}
      _ -> :none
    end
  end

  defp lower_valmatch({:vcmp, cmp, {:hole, name}}, ctx),
    do: {:vcmp, cmp, {:prim, binding!(name, ctx)}}

  defp lower_valmatch(v, _), do: v

  @doc "Lower a StrMatch: an `aliased` node becomes its closure set."
  def lower_strmatch({:aliased, _, _, _} = a, ctx),
    do: {:in_mset, MapSet.new(Rhizomatic.Alias.closure(a, ctx))}

  def lower_strmatch(s, _), do: s

  # An unbound hole fails the evaluation; it never matches silently (G14).
  defp binding!(name, ctx) do
    case Map.fetch(ctx.bindings, name) do
      {:ok, v} -> v
      :error -> Eval.fail("hole #{inspect(name)} has no binding")
    end
  end

  defp extract_set({:field, :author}, ds), do: MapSet.new(ds, & &1.claims.author)
  defp extract_set({:field, :id}, ds), do: MapSet.new(ds, & &1.id)

  defp extract_set({:role, r}, ds) do
    for d <- ds,
        %{role: ^r, target: t} <- d.claims.pointers,
        s = extract_target(t),
        s != nil,
        into: MapSet.new(),
        do: s
  end

  defp extract_target({:entity, id, _}), do: id
  defp extract_target({:delta, id, _}), do: id
  defp extract_target({:string, s}), do: s
  defp extract_target(_), do: nil

  # ------------------------------------------------------------ evaluation

  @doc "Does the lowered predicate hold for this delta?"
  def holds?(:ptrue, _), do: true
  def holds?(:pfalse, _), do: false
  def holds?({:and, a, b}, d), do: holds?(a, d) and holds?(b, d)
  def holds?({:or, a, b}, d), do: holds?(a, d) or holds?(b, d)
  def holds?({:not, a}, d), do: not holds?(a, d)
  def holds?({:match, f, cmp, c}, d), do: cmp_holds?(cmp, field(f, d), c)
  def holds?({:in_strset, f, set}, d), do: MapSet.member?(set, elem(field(f, d), 1))

  def holds?({:has_pointer, pp}, d),
    do: Enum.any?(d.claims.pointers, &pointer_holds?(pp, &1))

  defp field(:author, d), do: {:string, d.claims.author}
  defp field(:id, d), do: {:string, d.id}
  defp field(:timestamp, d), do: {:number, d.claims.timestamp}

  defp cmp_holds?(:in_set, v, {:set, l}), do: Enum.any?(l, &(compare(v, &1) == :eq))
  defp cmp_holds?(cmp, v, {:prim, c}), do: cmp_holds?(cmp, v, c)
  defp cmp_holds?(:eq, v, c), do: compare(v, c) == :eq
  defp cmp_holds?(:neq, v, c), do: compare(v, c) != :eq
  defp cmp_holds?(:lt, v, c), do: compare(v, c) == :lt
  defp cmp_holds?(:lte, v, c), do: compare(v, c) != :gt
  defp cmp_holds?(:gt, v, c), do: compare(v, c) == :gt
  defp cmp_holds?(:gte, v, c), do: compare(v, c) != :lt
  # prefix holds only between two strings (GUESSES G10)
  defp cmp_holds?(:prefix, {:string, v}, {:string, c}), do: byte_prefix?(v, c)
  defp cmp_holds?(:prefix, _, _), do: false

  # All given fields must hold on the SAME pointer (SPEC-2 §9).
  defp pointer_holds?(pp, %{role: role, target: target}) do
    opt(pp.role, &strmatch?(&1, role)) and
      opt(pp.target_entity, &entity?(&1, target)) and
      opt(pp.target_delta, &delta_ref?(&1, target)) and
      opt(pp.context, &context?(&1, target)) and
      opt(pp.target_is_primitive, &(&1 == primitive?(target))) and
      opt(pp.target_value, &valmatch?(&1, target))
  end

  defp opt(nil, _), do: true
  defp opt(x, fun), do: fun.(x)

  defp entity?(:none, _), do: false
  defp entity?({:lit, id}, {:entity, id, _}), do: true
  defp entity?(_, _), do: false

  defp delta_ref?(id, {:delta, id, _}), do: true
  defp delta_ref?(_, _), do: false

  # Only EntityRef and DeltaRef targets carry a context (SPEC-1 §2).
  defp context?(sm, {:entity, _, c}) when is_binary(c), do: strmatch?(sm, c)
  defp context?(sm, {:delta, _, c}) when is_binary(c), do: strmatch?(sm, c)
  defp context?(_, _), do: false

  defp primitive?({k, _}) when k in [:string, :number, :boolean], do: true
  defp primitive?(_), do: false

  # Bytes and refs satisfy no value predicate (SPEC-2 §3).
  defp valmatch?(vm, {k, _} = v) when k in [:string, :number, :boolean], do: val_holds?(vm, v)
  defp valmatch?(_, _), do: false

  defp val_holds?({:vcmp, cmp, c}, v), do: cmp_holds?(cmp, v, c)
  defp val_holds?({:between, lo, hi}, v), do: compare(lo, v) != :gt and compare(v, hi) != :gt
  defp val_holds?({:in_set, l}, v), do: Enum.any?(l, &(compare(v, &1) == :eq))

  @doc "Does a (lowered) StrMatch accept the string?"
  def strmatch?({:exact, s}, x), do: x == s
  def strmatch?({:prefix, s}, x), do: byte_prefix?(x, s)
  def strmatch?({:in_set, l}, x), do: x in l
  def strmatch?({:in_mset, set}, x), do: MapSet.member?(set, x)

  defp byte_prefix?(x, pre) do
    n = byte_size(pre)
    byte_size(x) >= n and binary_part(x, 0, n) == pre
  end

  @doc """
  The canonical total order (SPEC-2 §3): type rank first (bool < number <
  string), then value; strings by the bytes of their UTF-8 encoding.
  """
  def compare({ta, a}, {tb, b}) when ta == tb do
    cond do
      a == b -> :eq
      a < b -> :lt
      true -> :gt
    end
  end

  def compare({ta, _}, {tb, _}), do: if(rank(ta) < rank(tb), do: :lt, else: :gt)

  defp rank(:boolean), do: 0
  defp rank(:number), do: 1
  defp rank(:string), do: 2
end
