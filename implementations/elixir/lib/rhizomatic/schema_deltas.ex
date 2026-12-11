defmodule Rhizomatic.SchemaDeltas do
  @moduledoc """
  Schemas as deltas (SPEC-3 §5, ERRATA-3 S1-S3, S6): the bootstrap gather,
  and the eager loaders of a HyperSchema and of a resolution Schema from
  their definition deltas.

  A loader evaluates the bootstrap body at the schema entity, takes the
  `definition` entries, chooses the latest by claimed timestamp with the
  ascending id as tiebreak (S3), and decodes the term blob. The decoder
  re-encodes and compares bytes, so a non-canonical blob is refused.
  """

  alias Rhizomatic.{Cbor, Eval, Term}

  @prefix "rhizomatic"

  @doc "The body of `rhizomatic.HyperSchemaSchema` and `rhizomatic.SchemaSchema` (SPEC-3 §2, §5)."
  def bootstrap_json do
    %{
      "op" => "group",
      "key" => "byTargetContext",
      "in" => %{
        "op" => "select",
        "pred" => %{"hasPointer" => %{"targetEntity" => %{"var" => "root"}}},
        "in" => %{"op" => "mask", "policy" => "drop", "in" => "input"}
      }
    }
  end

  def hyperschema_schema_name, do: @prefix <> ".HyperSchemaSchema"
  def schema_schema_name, do: @prefix <> ".SchemaSchema"

  @doc "Load a HyperSchema: `{:ok, %{name, alg, json, hash}}`, `:absent` or `{:error, reason}`."
  def load_hyperschema(deltas, entity), do: load(deltas, entity, "hyperschema", &Term.parse/1)

  @doc "Load a resolution Schema: `{:ok, %{name, alg, json, hash}}`, `:absent` or `{:error, reason}`."
  def load_schema(deltas, entity), do: load(deltas, entity, "schema", &Term.parse_schema/1)

  @doc "Load a HyperSchema from the deltas valid at `now` (SPEC-2 §5, SPEC-3 §5.1)."
  def load_hyperschema_at(deltas, entity, now),
    do: at(now, fn now -> load_hyperschema(Eval.effective(deltas, now), entity) end)

  @doc "Load a resolution Schema from the deltas valid at `now`."
  def load_schema_at(deltas, entity, now),
    do: at(now, fn now -> load_schema(Eval.effective(deltas, now), entity) end)

  # SPEC-2 §5: `now` is a finite number; an integer is the equal float.
  defp at(now, fun) do
    case Eval.now(now) do
      {:ok, f} -> fun.(f)
      {:error, message} -> {:error, {:invalid_now, message}}
    end
  end

  # A definition of the entity is a delta whose own `.defines` pointer
  # targets the entity with context "definition" (SPEC-3 §5, S6). A delta
  # that another pointer files there is not one (GUESSES G51).
  defp load(deltas, entity, vocab, parse) do
    {:ok, body} = Term.parse(bootstrap_json())
    defines = "#{@prefix}.#{vocab}.defines"

    with {:ok, {:hview, hv}} <- Eval.eval_raw(body, deltas, root: entity) do
      hv.props
      |> Map.get("definition", %{})
      |> Map.values()
      |> Enum.filter(fn e -> defines?(e.delta, defines, entity) end)
      |> latest()
      |> case do
        nil -> :absent
        entry -> decode(entry.delta, vocab, parse)
      end
    end
  end

  defp defines?(delta, role, entity) do
    Enum.any?(
      delta.claims.pointers,
      &match?(%{role: ^role, target: {:entity, ^entity, "definition"}}, &1)
    )
  end

  # Latest claimed timestamp; equal timestamps choose the ascending id (S3).
  defp latest([]), do: nil

  defp latest(entries) do
    Enum.min_by(entries, fn e -> {-e.delta.claims.timestamp, e.delta.id} end)
  end

  defp decode(delta, vocab, parse) do
    roles = for p <- [:name, :alg, :term], do: "#{@prefix}.#{vocab}.#{p}"
    [name_role, alg_role, term_role] = roles

    with {:ok, {:entity, _, _}} <- one(delta, "#{@prefix}.#{vocab}.defines"),
         {:ok, {:string, name}} <- one(delta, name_role),
         {:ok, {:number, alg}} <- one(delta, alg_role),
         {:ok, {:string, hex}} <- one(delta, term_role),
         {:ok, bytes} <- unhex(hex),
         {:ok, ast} <- Cbor.decode_exact(bytes),
         true <- Cbor.encode(ast) == bytes || {:error, :non_canonical_blob},
         {:ok, json} <- to_json(ast),
         {:ok, _} <- parse.(json) do
      {:ok, %{name: name, alg: alg, json: json, hash: Rhizomatic.Hash.id_hex(bytes)}}
    else
      {:ok, _} -> {:error, :malformed_definition}
      {:error, _} = e -> e
      other -> {:error, other}
    end
  end

  # Exactly one pointer with the role, or the definition is malformed.
  defp one(delta, role) do
    case for(%{role: ^role, target: t} <- delta.claims.pointers, do: t) do
      [t] -> {:ok, t}
      _ -> {:error, {:malformed_definition, role}}
    end
  end

  defp unhex(hex) do
    case Base.decode16(hex, case: :lower) do
      {:ok, b} -> {:ok, b}
      :error -> {:error, :blob_not_lowercase_hex}
    end
  end

  # The generic CBOR data model back to JSON data (SPEC-2 §7, in reverse).
  defp to_json({:map, pairs}) do
    Enum.reduce_while(pairs, {:ok, %{}}, fn
      {{:tstr, k}, v}, {:ok, acc} ->
        case to_json(v) do
          {:ok, j} -> {:cont, {:ok, Map.put(acc, k, j)}}
          e -> {:halt, e}
        end

      _, _ ->
        {:halt, {:error, :non_text_map_key}}
    end)
  end

  defp to_json({:arr, items}) do
    Enum.reduce_while(items, {:ok, []}, fn v, {:ok, acc} ->
      case to_json(v) do
        {:ok, j} -> {:cont, {:ok, [j | acc]}}
        e -> {:halt, e}
      end
    end)
    |> case do
      {:ok, l} -> {:ok, Enum.reverse(l)}
      e -> e
    end
  end

  defp to_json({:tstr, s}), do: {:ok, s}
  defp to_json({:float, f}), do: {:ok, f}
  defp to_json({:bool, b}), do: {:ok, b}
  defp to_json(_), do: {:error, :not_a_json_value}
end
