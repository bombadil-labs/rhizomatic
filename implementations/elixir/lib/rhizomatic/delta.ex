defmodule Rhizomatic.Delta do
  @moduledoc """
  The delta (SPEC-1): claims validation at the boundary (reject, never
  repair), canonical serialization (§4.1), and content addressing.

  In-memory claims form (all boundary-validated):

      %{
        timestamp: float(),           # finite f64; a native integer is REJECTED (D14)
        author: String.t(),           # non-empty, valid UTF-8 (byte-honest, D16)
        pointers: [pointer]           # at least one
      }

      pointer :: %{role: String.t(), target: target}
      target ::
          {:string, String.t()}
        | {:number, float()}
        | {:boolean, boolean()}
        | {:entity, id :: String.t(), context :: String.t() | nil}
        | {:delta, hex :: String.t(), context :: String.t() | nil}
        | {:bytes, mime :: String.t(), payload :: binary()}

  The host-boundary numeric policy (SPEC-1 §4.1 / ERRATA D14): on the BEAM,
  `42` and `42.0` are distinct terms, so claim construction rejects native
  integers everywhere a number is expected. The one blessed coercion point is
  the JSON debug profile parser (`Rhizomatic.Profile`), where an integer
  token is unambiguously a float spelling.
  """

  alias Rhizomatic.{Cbor, Hash}

  @type target ::
          {:string, String.t()}
          | {:number, float()}
          | {:boolean, boolean()}
          | {:entity, String.t(), String.t() | nil}
          | {:delta, String.t(), String.t() | nil}
          | {:bytes, String.t(), binary()}

  @type pointer :: %{role: String.t(), target: target()}
  @type claims :: %{
          timestamp: float(),
          valid_from: float(),
          author: String.t(),
          pointers: [pointer()]
        }

  # ------------------------------------------------------------- validation

  @doc """
  Validate claims at the boundary. Returns `{:ok, claims}` or
  `{:error, reason}`. Reject, never repair (SPEC-4 §2).
  """
  @spec validate(term()) :: {:ok, claims()} | {:error, term()}
  def validate(
        %{timestamp: ts, valid_from: valid_from, author: author, pointers: pointers} = claims
      )
      when map_size(claims) in [4, 5] do
    with :ok <- validate_timestamp(ts),
         :ok <- validate_valid_from(valid_from),
         :ok <- validate_valid_until(claims, valid_from),
         :ok <- validate_nonempty_string(author, :author),
         :ok <- validate_pointers(pointers) do
      {:ok, claims}
    end
  end

  def validate(_), do: {:error, :malformed_claims}

  defp validate_timestamp(ts) when is_float(ts) do
    # NaN/Infinity are not representable as Elixir floats; finiteness holds
    :ok
  end

  defp validate_timestamp(ts) when is_integer(ts), do: {:error, {:native_integer, :timestamp}}
  defp validate_timestamp(_), do: {:error, :timestamp_not_a_number}

  defp validate_valid_from(value) when is_float(value), do: :ok

  defp validate_valid_from(value) when is_integer(value),
    do: {:error, {:native_integer, :valid_from}}

  defp validate_valid_from(_), do: {:error, :valid_from_not_a_number}

  defp validate_valid_until(claims, valid_from) do
    case Map.fetch(claims, :valid_until) do
      :error when map_size(claims) == 4 -> :ok
      {:ok, end_time} when is_float(end_time) and end_time > valid_from -> :ok
      _ -> {:error, :invalid_valid_until}
    end
  end

  defp validate_pointers(pointers) when is_list(pointers) and pointers != [] do
    Enum.reduce_while(pointers, :ok, fn p, :ok ->
      case validate_pointer(p) do
        :ok -> {:cont, :ok}
        {:error, e} -> {:halt, {:error, e}}
      end
    end)
  end

  defp validate_pointers([]), do: {:error, :pointers_empty}
  defp validate_pointers(_), do: {:error, :pointers_not_a_list}

  defp validate_pointer(%{role: role, target: target} = p) when map_size(p) == 2 do
    with :ok <- validate_nonempty_string(role, :role), do: validate_target(target)
  end

  defp validate_pointer(_), do: {:error, :malformed_pointer}

  defp validate_target({:string, s}), do: validate_string(s, :string_primitive)
  defp validate_target({:number, f}) when is_float(f), do: :ok
  defp validate_target({:number, i}) when is_integer(i), do: {:error, {:native_integer, :target}}
  defp validate_target({:boolean, b}) when is_boolean(b), do: :ok

  defp validate_target({:entity, id, context}) do
    with :ok <- validate_nonempty_string(id, :entity_id), do: validate_context(context)
  end

  defp validate_target({:delta, hex, context}) do
    with :ok <- validate_nonempty_string(hex, :delta_ref), do: validate_context(context)
  end

  defp validate_target({:bytes, mime, payload}) do
    cond do
      not is_binary(payload) -> {:error, :bytes_value_not_binary}
      true -> validate_nonempty_string(mime, :mime)
    end
  end

  defp validate_target(_), do: {:error, :malformed_target}

  defp validate_context(nil), do: :ok
  defp validate_context(c), do: validate_nonempty_string(c, :context)

  # D16: strings are byte-honest — any VALID UTF-8 is admitted; NFC is authoring
  # hygiene (SPEC-5 §6), not a boundary law. `String.valid?` stays: on the BEAM a
  # binary can be arbitrary bytes, and a text field must still be text.
  defp validate_nonempty_string(s, field) do
    cond do
      not is_binary(s) -> {:error, {:not_a_string, field}}
      s == "" -> {:error, {:empty_string, field}}
      true -> validate_string(s, field)
    end
  end

  defp validate_string(s, field) do
    if is_binary(s) and String.valid?(s), do: :ok, else: {:error, {:not_a_string, field}}
  end

  # --------------------------------------------------------- canonical form

  @doc "Canonical deterministic-CBOR bytes of validated claims (SPEC-1 §4.1)."
  @spec canonical_bytes(claims()) :: binary()
  def canonical_bytes(claims) do
    Cbor.encode(to_cbor(claims))
  end

  @doc "Lowercase-hex multihash id of validated claims."
  @spec id_hex(claims()) :: String.t()
  def id_hex(claims), do: Hash.id_hex(canonical_bytes(claims))

  @doc "34 raw multihash bytes of the id (the Ed25519 signing message, §5)."
  @spec id_bytes(claims()) :: binary()
  def id_bytes(claims), do: Hash.content_address(canonical_bytes(claims))

  @doc false
  @spec to_cbor(claims()) :: Cbor.t()
  def to_cbor(
        %{timestamp: ts, valid_from: valid_from, author: author, pointers: pointers} = claims
      ) do
    {:map,
     [
       {{:tstr, "author"}, {:tstr, author}},
       {{:tstr, "pointers"}, {:arr, Enum.map(pointers, &pointer_to_cbor/1)}},
       {{:tstr, "timestamp"}, {:float, ts}},
       {{:tstr, "validFrom"}, {:float, valid_from}}
     ] ++
       case Map.fetch(claims, :valid_until) do
         {:ok, end_time} -> [{{:tstr, "validUntil"}, {:float, end_time}}]
         :error -> []
       end}
  end

  defp pointer_to_cbor(%{role: role, target: target}) do
    {:map,
     [
       {{:tstr, "role"}, {:tstr, role}},
       {{:tstr, "target"}, target_to_cbor(target)}
     ]}
  end

  @doc "The SPEC-1 §4.1 CBOR value of one pointer target."
  def target_cbor(target), do: target_to_cbor(target)

  defp target_to_cbor({:string, s}), do: {:tstr, s}
  defp target_to_cbor({:number, f}), do: {:float, f}
  defp target_to_cbor({:boolean, b}), do: {:bool, b}

  defp target_to_cbor({:entity, id, context}),
    do: {:map, [{{:tstr, "id"}, {:tstr, id}} | context_pair(context)]}

  defp target_to_cbor({:delta, hex, context}),
    do: {:map, [{{:tstr, "delta"}, {:tstr, hex}} | context_pair(context)]}

  defp target_to_cbor({:bytes, mime, payload}),
    do: {:map, [{{:tstr, "mime"}, {:tstr, mime}}, {{:tstr, "value"}, {:bstr, payload}}]}

  defp context_pair(nil), do: []
  defp context_pair(c), do: [{{:tstr, "context"}, {:tstr, c}}]
end
