defmodule Rhizomatic.Anchored do
  @moduledoc """
  Anchored reads (SPEC-17 proposal, §4 to §6): the scope S(E) of a set of
  entities, the static anchor analysis of a gather term, and the anchored
  read with scope discovery.
  """

  alias Rhizomatic.{Eval, Registry}

  # ------------------------------------------------------------- scope

  @doc """
  S(E) over the admitted deltas D (SPEC-17 §4): every delta with a pointer
  whose target entity is in E, and every delta that negates a member,
  transitively.
  """
  def scope(deltas, entities) do
    entities = MapSet.new(entities)

    s0 =
      for d <- deltas,
          Enum.any?(d.claims.pointers, fn
            %{target: {:entity, e, _}} -> MapSet.member?(entities, e)
            _ -> false
          end),
          into: %{},
          do: {d.id, d}

    negators =
      for n <- deltas,
          %{role: "negates", target: {:delta, x, _}} <- n.claims.pointers,
          reduce: %{} do
        acc -> Map.update(acc, x, [n], &[n | &1])
      end

    close(Map.keys(s0), s0, negators)
  end

  defp close([], members, _), do: members

  defp close([x | rest], members, negators) do
    new = negators |> Map.get(x, []) |> Enum.reject(&Map.has_key?(members, &1.id))
    members = Enum.reduce(new, members, &Map.put(&2, &1.id, &1))
    close(Enum.map(new, & &1.id) ++ rest, members, negators)
  end

  # ---------------------------------------------------------- analysis

  @doc """
  The static anchor analysis (SPEC-17 §5): `{:anchored, sorted_static_anchors}`
  or `{:unanchored, reason}`. Reasons: `"result-sort"`, `"unknown-schema"`,
  `"aliased"`, `"reflection"`, `"acts-for"`.
  """
  def analyze(term, registry) do
    with :ok <- result_sort(term, registry) do
      case walk(term, registry, %{}) do
        {:ok, anchors} -> {:anchored, anchors |> Enum.uniq() |> Enum.sort()}
        {:error, reason} -> {:unanchored, reason}
      end
    end
  end

  # A read gives an HView (or a View through resolve); a DSet root is not
  # a read of an entity (GUESSES G47).
  defp result_sort(t, reg) do
    case t do
      {op, _, _} when op in [:group, :prune] -> :ok
      {:expand, _, _, _, _} -> :ok
      {:resolve, _, inner} -> result_sort(inner, reg)
      {:fix, ref, _, _} -> with {:ok, s} <- schema(reg, ref), do: result_sort(s.body, reg)
      _ -> {:unanchored, "result-sort"}
    end
  end

  defp schema(reg, ref) do
    try do
      {:ok, Registry.schema!(reg, ref)}
    rescue
      Eval.Error -> {:unanchored, "unknown-schema"}
    end
  end

  # Returns {:ok, static_anchors} or {:error, reason}; walks in field order.
  defp walk(:input, _, _), do: {:ok, []}
  defp walk({:select, p, t}, reg, env), do: all([pred(p, reg, env), walk(t, reg, env)])

  defp walk({op, l, r}, reg, env) when op in [:union, :intersect],
    do: all([walk(l, reg, env), walk(r, reg, env)])

  defp walk({:mask, {:trust, p}, t}, reg, env), do: all([pred(p, reg, env), walk(t, reg, env)])
  defp walk({:mask, _, t}, reg, env), do: walk(t, reg, env)
  defp walk({:group, _, t}, reg, env), do: walk(t, reg, env)
  defp walk({:prune, keep, t}, reg, env), do: all([strmatch(keep), walk(t, reg, env)])
  # A reading has no source, but a byPred order may hold aliased (SPEC-9 §4).
  # ERRATA-5 R10 calls such a read unanchored (issue #258).
  defp walk({:resolve, s, t}, reg, env),
    do: all(Enum.map(reading_preds(s), &pred(&1, reg, env)) ++ [walk(t, reg, env)])

  defp walk({:expand, role, ref, _, t}, reg, env) do
    case schema(reg, ref) do
      {:ok, s} -> all([strmatch(role), walk(s.body, reg, env), walk(t, reg, env)])
      {:unanchored, reason} -> {:error, reason}
    end
  end

  defp walk({:fix, ref, entity, bindings}, reg, env) do
    case schema(reg, ref) do
      {:ok, s} -> all([{:ok, [entity]}, walk(s.body, reg, Map.merge(env, bindings || %{}))])
      {:unanchored, reason} -> {:error, reason}
    end
  end

  defp pred(p, reg, env) do
    case p do
      x when x in [:ptrue, :pfalse] -> {:ok, []}
      {:match, _, _, _} -> {:ok, []}
      {op, a, b} when op in [:and, :or] -> all([pred(a, reg, env), pred(b, reg, env)])
      {:not, a} -> pred(a, reg, env)
      {:has_pointer, pp} -> all([strmatch(pp.role), strmatch(pp.context)])
      {:acts_for, _, _} -> {:error, "acts-for"}
      {:in_view, t, _, _} -> in_view(t, reg, env)
    end
  end

  defp reading_preds(%{props: props, default: default}),
    do: Enum.flat_map(Map.values(props) ++ [default], &policy_preds/1)

  defp policy_preds({:absent_as, _, then}), do: policy_preds(then)
  defp policy_preds({:merge, _}), do: []
  defp policy_preds({:all, o, _}), do: order_preds(o)
  defp policy_preds({_, o}), do: order_preds(o)

  defp order_preds({:by_pred, p, then}), do: [p | order_preds(then)]
  defp order_preds({:chain, orders}), do: Enum.flat_map(orders, &order_preds/1)
  defp order_preds(_), do: []

  defp strmatch({:aliased, _, _, _}), do: {:error, "aliased"}
  defp strmatch(_), do: {:ok, []}

  # inView is anchored only through a select with a usable pin among the
  # conjuncts of its predicate; the first pin in conjunct order wins.
  defp in_view({:select, p, operand}, reg, env) do
    case Enum.find_value(conjuncts(p), &pin(&1, env)) do
      nil -> {:error, "reflection"}
      {:static, e} -> all([{:ok, [e]}, pred(p, reg, env), walk(operand, reg, env)])
      :dynamic -> all([pred(p, reg, env), walk(operand, reg, env)])
    end
  end

  defp in_view(_, _, _), do: {:error, "reflection"}

  defp conjuncts({:and, a, b}), do: conjuncts(a) ++ conjuncts(b)
  defp conjuncts(p), do: [p]

  defp pin({:has_pointer, %{target_entity: {:lit, e}}}, _), do: {:static, e}
  defp pin({:has_pointer, %{target_entity: :root_var}}, _), do: :dynamic

  defp pin({:has_pointer, %{target_entity: {:hole, n}}}, env) do
    case Map.get(env, n) do
      {:string, e} -> {:static, e}
      _ -> nil
    end
  end

  defp pin(_, _), do: nil

  defp all(results) do
    Enum.reduce_while(results, {:ok, []}, fn
      {:ok, a}, {:ok, acc} -> {:cont, {:ok, acc ++ a}}
      {:error, _} = e, _ -> {:halt, e}
    end)
  end

  # -------------------------------------------------------------- read

  @doc """
  An anchored read at `root` over the admitted deltas (SPEC-17 §6): discover
  E* in rounds, then evaluate over S(E*). Returns
  `{:ok, %{result, scope, members}}` or `{:error, reason}`.
  """
  def read(term, deltas, root, registry) do
    case analyze(term, registry) do
      {:anchored, static} -> discover(term, deltas, root, registry, MapSet.new([root | static]))
      {:unanchored, reason} -> {:error, {:unanchored, reason}}
    end
  end

  # The rounds evaluate the gather under any `resolve`, since a View keeps
  # no record of where a schema ran; the last step evaluates the term.
  defp discover(term, deltas, root, registry, entities) do
    members = scope(deltas, entities)
    opts = [root: root, registry: registry]

    case Eval.eval_raw(gather(term), Map.values(members), opts) do
      {:ok, {:hview, hv}} ->
        if MapSet.subset?(hv.ran, entities) do
          with {:ok, result} <- Eval.eval_raw(term, Map.values(members), opts),
               do: {:ok, %{result: result, scope: entities, members: members}}
        else
          discover(term, deltas, root, registry, MapSet.union(entities, hv.ran))
        end

      {:ok, _} ->
        {:error, {:unanchored, "result-sort"}}

      {:error, _} = e ->
        e
    end
  end

  defp gather({:resolve, _, inner}), do: gather(inner)
  defp gather(t), do: t
end
