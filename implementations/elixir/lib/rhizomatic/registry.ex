defmodule Rhizomatic.Registry do
  @moduledoc """
  The schema registry (SPEC-2 §4.8, SPEC-3 §3, §6): HyperSchemas
  `{name, alg, body}` indexed by name and by the term hash of the body, and
  resolution Schemas ("readings") indexed by name and by content address.

  Registry construction rejects an `alg` it does not implement, duplicate
  names, unresolved refs (gather and reading) and reference cycles.
  """

  alias Rhizomatic.Term

  @alg 1.0

  def empty, do: %{schemas: %{}, by_hash: %{}, readings: %{}, readings_by_hash: %{}}

  @doc "Build from JSON lists. `{:ok, registry}` or `{:error, reason}`."
  def build(schemas_json, readings_json \\ []) do
    with {:ok, reg} <- add_schemas(empty(), schemas_json),
         {:ok, reg} <- add_readings(reg, readings_json),
         :ok <- check_refs(reg),
         :ok <- check_cycles(reg) do
      {:ok, reg}
    end
  end

  defp add_schemas(reg, list) do
    Enum.reduce_while(list, {:ok, reg}, fn s, {:ok, reg} ->
      with {:ok, entry} <- hyperschema(s),
           :ok <- unique(reg.schemas, entry.name, :duplicate_name) do
        {:cont,
         {:ok,
          %{
            reg
            | schemas: Map.put(reg.schemas, entry.name, entry),
              by_hash: Map.put(reg.by_hash, entry.hash, entry)
          }}}
      else
        e -> {:halt, e}
      end
    end)
  end

  defp unique(_, nil, _), do: :ok

  defp unique(index, name, tag),
    do: if(Map.has_key?(index, name), do: {:error, {tag, name}}, else: :ok)

  defp hyperschema(%{"name" => name, "alg" => alg, "body" => body} = s)
       when map_size(s) == 3 and is_binary(name) do
    with {:ok, a} <- alg(alg),
         {:ok, ast} <- Term.parse(body) do
      {:ok, %{name: name, alg: a, body: ast, json: body, hash: Term.hash(body)}}
    end
  end

  defp hyperschema(_), do: {:error, :malformed_hyperschema}

  # SPEC-2 §8: reject an alg this witness does not implement.
  defp alg(a) when is_integer(a) or is_float(a) do
    if a == @alg, do: {:ok, @alg}, else: {:error, {:unsupported_alg, a}}
  end

  defp alg(_), do: {:error, :malformed_alg}

  defp add_readings(reg, list) do
    Enum.reduce_while(list, {:ok, reg}, fn json, {:ok, reg} ->
      with {:ok, schema} <- Term.parse_schema(json),
           name = json["name"],
           :ok <- unique(reg.readings, name, :duplicate_reading) do
        entry = Map.put(schema, :hash, Term.schema_hash(json))
        readings = if name, do: Map.put(reg.readings, name, entry), else: reg.readings

        {:cont,
         {:ok,
          %{
            reg
            | readings: readings,
              readings_by_hash: Map.put(reg.readings_by_hash, entry.hash, entry)
          }}}
      else
        e -> {:halt, e}
      end
    end)
  end

  @doc "Look up a HyperSchema by ref; raise an evaluation error when absent."
  def schema!(reg, ref) do
    case lookup(reg, ref) do
      {:ok, s} -> s
      :error -> Rhizomatic.Eval.fail("unresolved schema ref #{inspect(ref)}")
    end
  end

  @doc "Look up a reading by ref; raise an evaluation error when absent."
  def reading!(reg, ref) do
    case lookup_reading(reg, ref) do
      {:ok, s} -> s
      :error -> Rhizomatic.Eval.fail("unresolved reading ref #{inspect(ref)}")
    end
  end

  @doc "Look up a HyperSchema by ref: `{:ok, s}` or `:error`; nil holds none."
  def fetch_schema(nil, _ref), do: :error
  def fetch_schema(reg, ref), do: lookup(reg, ref)

  @doc "Look up a reading by ref: `{:ok, s}` or `:error`; nil holds none."
  def fetch_reading(nil, _ref), do: :error
  def fetch_reading(reg, ref), do: lookup_reading(reg, ref)

  defp lookup(reg, {:name, n}), do: Map.fetch(reg.schemas, n)
  defp lookup(reg, {:pinned, h}), do: Map.fetch(reg.by_hash, h)
  defp lookup_reading(reg, {:name, n}), do: Map.fetch(reg.readings, n)
  defp lookup_reading(reg, {:pinned, h}), do: Map.fetch(reg.readings_by_hash, h)

  @doc "Every `{kind, ref}` a term names: `:schema` (expand, fix) or `:reading`."
  def refs(:input), do: []
  def refs({:select, _, t}), do: refs(t)
  def refs({:mask, _, t}), do: refs(t)
  def refs({:group, _, t}), do: refs(t)
  def refs({:prune, _, t}), do: refs(t)
  def refs({:resolve, _, t}), do: refs(t)
  def refs({op, l, r}) when op in [:union, :intersect], do: refs(l) ++ refs(r)
  def refs({:fix, s, _, _}), do: [{:schema, s}]

  def refs({:expand, _, s, r, t}),
    do: [{:schema, s}] ++ if(r, do: [{:reading, r}], else: []) ++ refs(t)

  defp check_refs(reg) do
    Enum.find_value(Map.values(reg.schemas), :ok, fn s ->
      Enum.find_value(refs(s.body), fn
        {:schema, r} ->
          if lookup(reg, r) == :error, do: {:error, {:unresolved_ref, s.name, r}}

        {:reading, r} ->
          if lookup_reading(reg, r) == :error, do: {:error, {:unresolved_reading, s.name, r}}
      end)
    end)
  end

  # SPEC-3 §3: the schema reference graph must be acyclic.
  defp check_cycles(reg) do
    edges =
      Map.new(reg.schemas, fn {name, s} ->
        {name, for({:schema, r} <- refs(s.body), do: elem(lookup(reg, r), 1).name)}
      end)

    Enum.reduce_while(Map.keys(edges), {:ok, MapSet.new()}, fn n, {:ok, done} ->
      case dfs(n, edges, MapSet.new(), done) do
        {:ok, done} -> {:cont, {:ok, done}}
        e -> {:halt, e}
      end
    end)
    |> case do
      {:ok, _} -> :ok
      e -> e
    end
  end

  defp dfs(n, edges, path, done) do
    cond do
      MapSet.member?(done, n) ->
        {:ok, done}

      MapSet.member?(path, n) ->
        {:error, {:reference_cycle, n}}

      true ->
        Enum.reduce_while(edges[n], {:ok, done}, fn m, {:ok, done} ->
          case dfs(m, edges, MapSet.put(path, n), done) do
            {:ok, done} -> {:cont, {:ok, done}}
            e -> {:halt, e}
          end
        end)
        |> case do
          {:ok, done} -> {:ok, MapSet.put(done, n)}
          e -> e
        end
    end
  end
end
