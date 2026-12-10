defmodule Rhizomatic.Term do
  @moduledoc """
  The term JSON profile (SPEC-2 §9), the Pred grammar (SPEC-2 §3, SPEC-9 §4,
  SPEC-14 §5) and the Schema JSON profile (SPEC-5 §7): a fail-closed parser
  and the canonical CBOR of a term (SPEC-2 §7).

  Input is JSON-decoded Elixir data. Every object node is a closed record
  except `fix.bindings` and a Schema's `props` (SPEC-2 §8). A failure is
  `{:error, %{kind: kind, path: json_pointer, message: text}}`, where `kind`
  is `"unknown-op"`, `"unknown-key"` or `"invalid-shape"` (SPEC-2 §8).

  AST (tagged tuples, so text, numbers and booleans never blur):

      term :: :input
            | {:select, pred, term} | {:union, term, term} | {:intersect, term, term}
            | {:mask, :drop | :annotate | {:trust, pred}, term}
            | {:group, :by_target_context | :by_role, term}
            | {:prune, :all | strmatch, term}
            | {:expand, strmatch, ref, ref | nil, term}
            | {:fix, ref, entity :: String.t(), bindings :: map() | nil}
            | {:resolve, schema, term}
      ref  :: {:name, String.t()} | {:pinned, String.t()}
      prim :: {:string, s} | {:number, float} | {:boolean, b}
  """

  alias Rhizomatic.{Cbor, Hash}

  import Bitwise

  @ops ~w(select union intersect mask group prune expand fix resolve)
  @pred_arms ~w(match hasPointer and or not inView actsFor)
  @strmatch_arms ~w(exact prefix inSet aliased)
  @valmatch_arms ~w(vcmp between inSet)
  @cmps %{
    "eq" => :eq,
    "neq" => :neq,
    "lt" => :lt,
    "lte" => :lte,
    "gt" => :gt,
    "gte" => :gte,
    "prefix" => :prefix,
    "inSet" => :in_set
  }
  @policy_arms ~w(pick all merge conflicts absentAs)
  @order_arms ~w(byTimestamp byValidFrom byAuthorRank byPred chain)
  @merge_fns %{
    "max" => :max,
    "min" => :min,
    "sum" => :sum,
    "count" => :count,
    "and" => :and,
    "or" => :or,
    "concatSorted" => :concat_sorted
  }

  # Where a predicate sits decides which forms it may hold (SPEC-2 §3.1, §9;
  # SPEC-9 §4.1). `inview`: inView is legal. `aliased`: an aliased StrMatch
  # is legal. `holes`: a hole leaf is legal.
  @select_site %{inview: true, aliased: true, holes: true}
  @policy_site %{inview: false, aliased: true, holes: true}

  # ------------------------------------------------------------ entry points

  @doc "Parse a Term. `{:ok, ast}` or `{:error, %{kind, path, message}}`."
  def parse(json), do: term(json, "")

  @doc "Parse a Pred at the select site (the `parse: \"pred\"` entry point)."
  def parse_pred(json), do: pred(json, "", @select_site)

  @doc "Parse a resolution Schema (SPEC-5 §7)."
  def parse_schema(json), do: schema(json, "")

  @doc """
  The canonical CBOR value of a parsed JSON structure (SPEC-2 §7): object to
  map, array to array, string to tstr, number to float, boolean to bool. Call
  it only on JSON that parsed, so the structure is the normalized one.
  """
  def json_to_cbor(m) when is_map(m),
    do: {:map, Enum.map(m, fn {k, v} -> {{:tstr, k}, json_to_cbor(v)} end)}

  def json_to_cbor(l) when is_list(l), do: {:arr, Enum.map(l, &json_to_cbor/1)}
  def json_to_cbor(s) when is_binary(s), do: {:tstr, s}
  def json_to_cbor(b) when is_boolean(b), do: {:bool, b}
  def json_to_cbor(f) when is_float(f), do: {:float, f}

  def json_to_cbor(i) when is_integer(i) do
    {:ok, f} = exact_float(i)
    {:float, f}
  end

  @doc "Content address (lowercase hex multihash) of a JSON term or Schema."
  def hash(json), do: json |> json_to_cbor() |> Cbor.encode() |> Hash.id_hex()

  @doc """
  Content address of a resolution Schema (SPEC-3 §5.2 `schemaHash`). It
  covers `props` and `default` as authored, never `name` or `alg`: the
  vectors pin this, against ERRATA-3 S6 (GUESSES G20).
  """
  def schema_hash(json), do: hash(schema_body(json))

  @doc "The Schema JSON without its registry metadata (`name`, `alg`)."
  def schema_body(json), do: Map.drop(json, ["name", "alg"])

  # ------------------------------------------------------------------ terms

  defp term("input", _path), do: {:ok, :input}

  defp term(m, path) when is_map(m) do
    case Map.fetch(m, "op") do
      {:ok, op} when op in @ops ->
        op_node(op, m, path)

      {:ok, "difference"} ->
        err(
          "unknown-op",
          path <> "/op",
          "the operator `difference` was removed (issue #202); use select with {\"and\": [p, {\"not\": q}]}"
        )

      {:ok, op} ->
        err("unknown-op", path <> "/op", "unknown operator #{inspect(op)}" <> skew())

      :error ->
        err("unknown-op", path <> "/op", "a term object needs an `op`")
    end
  end

  defp term(_, path), do: err("invalid-shape", path, "a term is \"input\" or an object")

  defp op_node("select", m, p) do
    with :ok <- closed(m, p, ~w(op pred in), []),
         {:ok, pr} <- pred(m["pred"], p <> "/pred", @select_site),
         {:ok, t} <- term(m["in"], p <> "/in"),
         do: {:ok, {:select, pr, t}}
  end

  defp op_node(op, m, p) when op in ["union", "intersect"] do
    with :ok <- closed(m, p, ~w(op left right), []),
         {:ok, l} <- term(m["left"], p <> "/left"),
         {:ok, r} <- term(m["right"], p <> "/right"),
         do: {:ok, {String.to_atom(op), l, r}}
  end

  defp op_node("mask", m, p) do
    with :ok <- closed(m, p, ~w(op policy in), []),
         {:ok, pol} <- mask_policy(m["policy"], p <> "/policy"),
         {:ok, t} <- term(m["in"], p <> "/in"),
         do: {:ok, {:mask, pol, t}}
  end

  defp op_node("group", m, p) do
    with :ok <- closed(m, p, ~w(op key in), []),
         {:ok, k} <- group_key(m["key"], p <> "/key"),
         {:ok, t} <- term(m["in"], p <> "/in"),
         do: {:ok, {:group, k, t}}
  end

  defp op_node("prune", m, p) do
    with :ok <- closed(m, p, ~w(op keep in), []),
         {:ok, k} <- keep(m["keep"], p <> "/keep"),
         {:ok, t} <- term(m["in"], p <> "/in"),
         do: {:ok, {:prune, k, t}}
  end

  defp op_node("expand", m, p) do
    with :ok <- closed(m, p, ~w(op role schema in), ["reading"]),
         {:ok, role} <- strmatch(m["role"], p <> "/role", @select_site),
         {:ok, s} <- schema_ref(m["schema"], p <> "/schema"),
         {:ok, r} <- optional(m, "reading", &schema_ref(&1, p <> "/reading")),
         {:ok, t} <- term(m["in"], p <> "/in"),
         do: {:ok, {:expand, role, s, r, t}}
  end

  defp op_node("fix", m, p) do
    with :ok <- closed(m, p, ~w(op schema entity), ["bindings"]),
         {:ok, s} <- schema_ref(m["schema"], p <> "/schema"),
         {:ok, e} <- string(m["entity"], p <> "/entity"),
         {:ok, b} <- optional(m, "bindings", &bindings(&1, p <> "/bindings")),
         do: {:ok, {:fix, s, e, b}}
  end

  defp op_node("resolve", m, p) do
    with :ok <- closed(m, p, ~w(op schema in), []),
         {:ok, s} <- schema(m["schema"], p <> "/schema"),
         {:ok, t} <- term(m["in"], p <> "/in"),
         do: {:ok, {:resolve, s, t}}
  end

  defp mask_policy("drop", _), do: {:ok, :drop}
  defp mask_policy("annotate", _), do: {:ok, :annotate}

  defp mask_policy(m, p) when is_map(m) do
    with :ok <- closed(m, p, ["trust"], []),
         {:ok, pr} <- pred(m["trust"], p <> "/trust", @select_site),
         do: {:ok, {:trust, pr}}
  end

  defp mask_policy(_, p), do: err("invalid-shape", p, "a mask policy is drop, annotate or trust")

  defp group_key("byTargetContext", _), do: {:ok, :by_target_context}
  defp group_key("byRole", _), do: {:ok, :by_role}

  # The removed `const` key is reported first, whatever else the object
  # holds (eval-parse-errors.json pins it; GUESSES G7).
  defp group_key(m, p) when is_map(m) do
    if Map.has_key?(m, "const") do
      err(
        "unknown-key",
        p <> "/const",
        "the group key `const` was removed (issue #202); use \"byTargetContext\" or \"byRole\""
      )
    else
      with :ok <- closed(m, p, [], []),
           do: err("invalid-shape", p, "a group key is \"byTargetContext\" or \"byRole\"")
    end
  end

  defp group_key(_, p),
    do: err("invalid-shape", p, "a group key is \"byTargetContext\" or \"byRole\"")

  defp keep("all", _), do: {:ok, :all}
  defp keep(m, p), do: strmatch(m, p, @select_site)

  defp schema_ref(s, _) when is_binary(s), do: {:ok, {:name, s}}

  defp schema_ref(m, p) when is_map(m) do
    with :ok <- closed(m, p, ["pinned"], []),
         {:ok, h} <- string(m["pinned"], p <> "/pinned"),
         do: {:ok, {:pinned, h}}
  end

  defp schema_ref(_, p), do: err("invalid-shape", p, "a schema ref is a name or {pinned}")

  # fix.bindings is an OPEN node: its keys are hole names (SPEC-2 §8).
  defp bindings(m, p) when is_map(m) do
    Enum.sort(m)
    |> Enum.reduce_while({:ok, %{}}, fn {k, v}, {:ok, acc} ->
      case primitive(v, p <> "/" <> escape(k)) do
        {:ok, prim} -> {:cont, {:ok, Map.put(acc, k, prim)}}
        e -> {:halt, e}
      end
    end)
  end

  defp bindings(_, p), do: err("invalid-shape", p, "bindings is an object of primitives")

  # -------------------------------------------------------------- predicates

  defp pred("true", _, _), do: {:ok, :ptrue}
  defp pred("false", _, _), do: {:ok, :pfalse}

  defp pred(m, p, site) when is_map(m) do
    with {:ok, arm} <- one_of(m, p, @pred_arms, "a predicate") do
      pred_arm(arm, m[arm], p, p <> "/" <> arm, site)
    end
  end

  defp pred(_, p, _),
    do: err("invalid-shape", p, "a predicate is \"true\", \"false\" or an object")

  defp pred_arm("match", m, _, p, site) do
    with :ok <- closed(m, p, ~w(field cmp const), []),
         {:ok, field} <-
           enum(m["field"], p <> "/field", %{
             "author" => :author,
             "timestamp" => :timestamp,
             "id" => :id
           }),
         {:ok, cmp} <- enum(m["cmp"], p <> "/cmp", @cmps),
         {:ok, c} <- match_const(cmp, m["const"], p <> "/const", site),
         do: {:ok, {:match, field, cmp, c}}
  end

  defp pred_arm("hasPointer", m, _, p, site) do
    known = ~w(role targetEntity targetDelta context targetIsPrimitive targetValue)

    with :ok <- closed(m, p, [], known),
         :ok <- nonempty(m, p),
         {:ok, role} <- optional(m, "role", &strmatch(&1, p <> "/role", site)),
         {:ok, te} <- optional(m, "targetEntity", &target_entity(&1, p <> "/targetEntity", site)),
         {:ok, td} <- optional(m, "targetDelta", &string(&1, p <> "/targetDelta")),
         {:ok, ctx} <- optional(m, "context", &strmatch(&1, p <> "/context", site)),
         {:ok, tip} <- optional(m, "targetIsPrimitive", &boolean(&1, p <> "/targetIsPrimitive")),
         {:ok, tv} <- optional(m, "targetValue", &valmatch(&1, p <> "/targetValue", site)) do
      {:ok,
       {:has_pointer,
        %{
          role: role,
          target_entity: te,
          target_delta: td,
          context: ctx,
          target_is_primitive: tip,
          target_value: tv
        }}}
    end
  end

  defp pred_arm(op, l, _, p, site) when op in ["and", "or"] do
    case l do
      [a, b] ->
        with {:ok, pa} <- pred(a, p <> "/0", site),
             {:ok, pb} <- pred(b, p <> "/1", site),
             do: {:ok, {String.to_atom(op), pa, pb}}

      _ ->
        err("invalid-shape", p, "`#{op}` takes exactly two predicates")
    end
  end

  defp pred_arm("not", x, _, p, site) do
    with {:ok, px} <- pred(x, p, site), do: {:ok, {:not, px}}
  end

  defp pred_arm("inView", _, node, _, %{inview: false}),
    do: err("invalid-shape", node, "inView is not legal here (SPEC-2 §3.1 sites)")

  defp pred_arm("inView", m, _, p, _site) do
    with :ok <- closed(m, p, ~w(term field extract), []),
         {:ok, t} <- inview_term(m["term"], p <> "/term"),
         {:ok, f} <- enum(m["field"], p <> "/field", %{"author" => :author, "id" => :id}),
         {:ok, x} <- extract(m["extract"], p <> "/extract"),
         do: {:ok, {:in_view, t, f, x}}
  end

  defp pred_arm("actsFor", m, _, p, _site) do
    with :ok <- closed(m, p, ~w(root policy), []),
         {:ok, root} <- string(m["root"], p <> "/root"),
         {:ok, pol} <- acts_for_policy(m["policy"], p <> "/policy"),
         do: {:ok, {:acts_for, root, pol}}
  end

  defp acts_for_policy(m, p) when is_map(m) do
    with :ok <- closed(m, p, ~w(kind scope), []),
         {:ok, kind} <- enum(m["kind"], p <> "/kind", %{"exact" => :exact, "prefix" => :prefix}),
         {:ok, scope} <- string(m["scope"], p <> "/scope"),
         do: {:ok, {kind, scope}}
  end

  defp acts_for_policy(_, p), do: err("invalid-shape", p, "an actsFor policy is {kind, scope}")

  # inView.term: a DSet root from the allowlist, with no inView inside.
  @inview_site %{inview: false, aliased: true, holes: true}

  defp inview_term("input", _), do: {:ok, :input}

  defp inview_term(m, p) when is_map(m) do
    case Map.fetch(m, "op") do
      {:ok, "select"} ->
        with :ok <- closed(m, p, ~w(op pred in), []),
             {:ok, pr} <- pred(m["pred"], p <> "/pred", @inview_site),
             {:ok, t} <- inview_term(m["in"], p <> "/in"),
             do: {:ok, {:select, pr, t}}

      {:ok, "union"} ->
        with :ok <- closed(m, p, ~w(op left right), []),
             {:ok, l} <- inview_term(m["left"], p <> "/left"),
             {:ok, r} <- inview_term(m["right"], p <> "/right"),
             do: {:ok, {:union, l, r}}

      {:ok, "mask"} ->
        with :ok <- closed(m, p, ~w(op policy in), []),
             {:ok, pol} <- inview_mask_policy(m["policy"], p <> "/policy"),
             {:ok, t} <- inview_term(m["in"], p <> "/in"),
             do: {:ok, {:mask, pol, t}}

      {:ok, op} when op in @ops ->
        err("invalid-shape", p, "inView.term must be input, select, union or mask (SPEC-2 §3.1)")

      {:ok, op} ->
        err("unknown-op", p <> "/op", "unknown operator #{inspect(op)}" <> skew())

      :error ->
        err("unknown-op", p <> "/op", "a term object needs an `op`")
    end
  end

  defp inview_term(_, p), do: err("invalid-shape", p, "inView.term is a DSet term")

  defp inview_mask_policy(m, p) when is_map(m) do
    with :ok <- closed(m, p, ["trust"], []),
         {:ok, pr} <- pred(m["trust"], p <> "/trust", @inview_site),
         do: {:ok, {:trust, pr}}
  end

  defp inview_mask_policy(x, p), do: mask_policy(x, p)

  defp extract(m, p) when is_map(m) do
    with {:ok, arm} <- one_of(m, p, ["field", "role"], "an extract") do
      case arm do
        "field" ->
          with {:ok, f} <- enum(m["field"], p <> "/field", %{"author" => :author, "id" => :id}),
               do: {:ok, {:field, f}}

        "role" ->
          with {:ok, r} <- string(m["role"], p <> "/role"), do: {:ok, {:role, r}}
      end
    end
  end

  defp extract(_, p), do: err("invalid-shape", p, "an extract is {field} or {role}")

  defp target_entity(s, _, _) when is_binary(s), do: {:ok, {:lit, s}}

  defp target_entity(%{"var" => _} = m, p, _) do
    with :ok <- closed(m, p, ["var"], []) do
      if m["var"] == "root",
        do: {:ok, :root_var},
        else: err("invalid-shape", p <> "/var", "the only variable is \"root\"")
    end
  end

  defp target_entity(%{"hole" => _} = m, p, site), do: hole(m, p, site)

  defp target_entity(m, p, _) when is_map(m) do
    with :ok <- closed(m, p, [], ["var", "hole"]),
         do: err("invalid-shape", p, "targetEntity is a string, {var} or {hole}")
  end

  defp target_entity(_, p, _),
    do: err("invalid-shape", p, "targetEntity is a string, {var} or {hole}")

  defp hole(m, p, site) do
    with :ok <- closed(m, p, ["hole"], []),
         {:ok, name} <- string(m["hole"], p <> "/hole") do
      if site.holes,
        do: {:ok, {:hole, name}},
        else: err("invalid-shape", p, "a hole is not legal here (SPEC-9 §4.1)")
    end
  end

  # match const: Primitive | Hole | [Primitive...] (array only with inSet).
  defp match_const(:in_set, l, p, _) when is_list(l), do: prim_list(l, p)

  defp match_const(:in_set, _, p, _),
    do: err("invalid-shape", p, "cmp inSet needs an array const")

  defp match_const(_, l, p, _) when is_list(l),
    do: err("invalid-shape", p, "an array const needs cmp inSet")

  defp match_const(cmp, %{} = m, p, site),
    do: with({:ok, h} <- hole(m, p, site), do: prefix_ok(cmp, h, p))

  defp match_const(cmp, v, p, _) do
    with {:ok, prim} <- primitive(v, p), do: prefix_ok(cmp, {:prim, prim}, p)
  end

  defp prefix_ok(:prefix, {:prim, {t, _}}, p) when t != :string,
    do: err("invalid-shape", p, "prefix needs a string operand")

  defp prefix_ok(_, c, _), do: {:ok, c}

  defp prim_list(l, p) do
    l
    |> Enum.with_index()
    |> Enum.reduce_while({:ok, []}, fn {v, i}, {:ok, acc} ->
      case primitive(v, p <> "/#{i}") do
        {:ok, prim} -> {:cont, {:ok, [prim | acc]}}
        e -> {:halt, e}
      end
    end)
    |> case do
      {:ok, acc} -> {:ok, {:set, Enum.reverse(acc)}}
      e -> e
    end
  end

  defp valmatch(m, p, site) when is_map(m) do
    with {:ok, arm} <- one_of(m, p, @valmatch_arms, "a value match") do
      ap = p <> "/" <> arm

      case arm do
        "vcmp" ->
          v = m["vcmp"]

          with :ok <- closed(v, ap, ~w(cmp value), []),
               {:ok, cmp} <- enum(v["cmp"], ap <> "/cmp", Map.delete(@cmps, "inSet")),
               {:ok, c} <- vcmp_value(v["value"], ap <> "/value", site),
               {:ok, c} <- prefix_ok(cmp, c, ap <> "/value"),
               do: {:ok, {:vcmp, cmp, c}}

        "between" ->
          case m["between"] do
            [lo, hi] ->
              with {:ok, a} <- primitive(lo, ap <> "/0"),
                   {:ok, b} <- primitive(hi, ap <> "/1"),
                   do: {:ok, {:between, a, b}}

            _ ->
              err("invalid-shape", ap, "between takes two primitives")
          end

        "inSet" ->
          with {:ok, {:set, l}} <-
                 (is_list(m["inSet"]) && prim_list(m["inSet"], ap)) || not_list(ap),
               do: {:ok, {:in_set, l}}
      end
    end
  end

  defp valmatch(_, p, _), do: err("invalid-shape", p, "a value match is an object")

  defp not_list(p), do: err("invalid-shape", p, "expected an array")

  defp vcmp_value(%{} = m, p, site), do: hole(m, p, site)
  defp vcmp_value(v, p, _), do: with({:ok, prim} <- primitive(v, p), do: {:ok, {:prim, prim}})

  defp strmatch(m, p, site) when is_map(m) do
    with {:ok, arm} <- one_of(m, p, @strmatch_arms, "a string match") do
      ap = p <> "/" <> arm

      case arm do
        "exact" ->
          with {:ok, s} <- string(m[arm], ap), do: {:ok, {:exact, s}}

        "prefix" ->
          with {:ok, s} <- string(m[arm], ap), do: {:ok, {:prefix, s}}

        "inSet" ->
          with {:ok, l} <- string_list(m[arm], ap), do: {:ok, {:in_set, l}}

        "aliased" ->
          aliased(m[arm], ap, site)
      end
    end
  end

  defp strmatch(_, p, _), do: err("invalid-shape", p, "a string match is an object")

  # SPEC-9 §4: name, via and trust admit no holes; trust admits no aliased
  # and no inView.
  @alias_trust_site %{inview: false, aliased: false, holes: false}

  defp aliased(_, p, %{aliased: false}),
    do: err("invalid-shape", p, "aliased is not legal inside an aliased trust predicate")

  defp aliased(m, p, _) when is_map(m) do
    with :ok <- closed(m, p, ["name"], ["via", "trust"]),
         {:ok, name} <- string(m["name"], p <> "/name"),
         {:ok, via} <- optional(m, "via", &string(&1, p <> "/via")),
         {:ok, trust} <- optional(m, "trust", &pred(&1, p <> "/trust", @alias_trust_site)),
         do: {:ok, {:aliased, name, via, trust}}
  end

  defp aliased(_, p, _), do: err("invalid-shape", p, "aliased is an object")

  # ------------------------------------------------------- Schemas (SPEC-5)

  defp schema(m, p) when is_map(m) do
    with :ok <- closed(m, p, ["default"], ["props", "name", "alg"]),
         {:ok, props} <- optional(m, "props", &props(&1, p <> "/props")),
         {:ok, default} <- policy(m["default"], p <> "/default"),
         {:ok, _} <- optional(m, "name", &string(&1, p <> "/name")),
         {:ok, _} <- optional(m, "alg", &number(&1, p <> "/alg")) do
      {:ok, %{props: props || %{}, default: default, json: m}}
    end
  end

  defp schema(_, p), do: err("invalid-shape", p, "a Schema is an object")

  # Schema props is an OPEN node: its keys are property names (SPEC-2 §8).
  defp props(m, p) when is_map(m) do
    Enum.sort(m)
    |> Enum.reduce_while({:ok, %{}}, fn {k, v}, {:ok, acc} ->
      case policy(v, p <> "/" <> escape(k)) do
        {:ok, pol} -> {:cont, {:ok, Map.put(acc, k, pol)}}
        e -> {:halt, e}
      end
    end)
  end

  defp props(_, p), do: err("invalid-shape", p, "props is an object of policies")

  defp policy(m, p) when is_map(m) do
    with {:ok, arm} <- one_of(m, p, @policy_arms, "a policy") do
      ap = p <> "/" <> arm
      v = m[arm]

      case arm do
        "pick" ->
          with :ok <- closed(v, ap, ["order"], []),
               {:ok, o} <- order(v["order"], ap <> "/order"),
               do: {:ok, {:pick, o}}

        "all" ->
          with :ok <- closed(v, ap, ["order"], ["distinct"]),
               {:ok, o} <- order(v["order"], ap <> "/order"),
               {:ok, d} <- optional(v, "distinct", &distinct(&1, ap <> "/distinct")),
               do: {:ok, {:all, o, d == true}}

        "merge" ->
          with {:ok, f} <- enum(v, ap, @merge_fns), do: {:ok, {:merge, f}}

        "conflicts" ->
          with :ok <- closed(v, ap, ["order"], []),
               {:ok, o} <- order(v["order"], ap <> "/order"),
               do: {:ok, {:conflicts, o}}

        "absentAs" ->
          with :ok <- closed(v, ap, ["const", "then"], []),
               {:ok, c} <- primitive(v["const"], ap <> "/const"),
               {:ok, t} <- policy(v["then"], ap <> "/then"),
               do: {:ok, {:absent_as, c, t}}
      end
    end
  end

  defp policy(_, p), do: err("invalid-shape", p, "a policy is an object")

  defp distinct(true, _), do: {:ok, true}

  defp distinct(_, p),
    do: err("invalid-shape", p, "distinct is the literal true only (ERRATA-5 R9)")

  defp order("lexById", _), do: {:ok, :lex_by_id}

  defp order(m, p) when is_map(m) do
    with {:ok, arm} <- one_of(m, p, @order_arms, "an order") do
      ap = p <> "/" <> arm
      v = m[arm]
      dirs = %{"desc" => :desc, "asc" => :asc}

      case arm do
        "byTimestamp" ->
          with {:ok, d} <- enum(v, ap, dirs), do: {:ok, {:by_timestamp, d}}

        "byValidFrom" ->
          with {:ok, d} <- enum(v, ap, dirs), do: {:ok, {:by_valid_from, d}}

        "byAuthorRank" ->
          with {:ok, l} <- string_list(v, ap), do: {:ok, {:by_author_rank, l}}

        "byPred" ->
          with :ok <- closed(v, ap, ["pred", "then"], []),
               {:ok, pr} <- pred(v["pred"], ap <> "/pred", @policy_site),
               {:ok, t} <- order(v["then"], ap <> "/then"),
               do: {:ok, {:by_pred, pr, t}}

        "chain" ->
          case v do
            [_ | _] ->
              v
              |> Enum.with_index()
              |> Enum.reduce_while({:ok, []}, fn {o, i}, {:ok, acc} ->
                case order(o, ap <> "/#{i}") do
                  {:ok, x} -> {:cont, {:ok, [x | acc]}}
                  e -> {:halt, e}
                end
              end)
              |> case do
                {:ok, acc} -> {:ok, {:chain, Enum.reverse(acc)}}
                e -> e
              end

            _ ->
              err("invalid-shape", ap, "chain is a non-empty array of orders")
          end
      end
    end
  end

  defp order(_, p), do: err("invalid-shape", p, "an order is \"lexById\" or an object")

  # ---------------------------------------------------------------- helpers

  # A closed record: report the first unknown key in byte order, then the
  # first absent required key (at the node, GUESSES G8).
  defp closed(m, p, required, optional) when is_map(m) do
    case Enum.sort(Map.keys(m) -- (required ++ optional)) do
      [k | _] ->
        err("unknown-key", p <> "/" <> escape(k), "unknown key #{inspect(k)}" <> skew())

      [] ->
        case Enum.find(required, &(not Map.has_key?(m, &1))) do
          nil -> :ok
          k -> err("invalid-shape", p, "missing key #{inspect(k)}")
        end
    end
  end

  defp closed(_, p, _, _), do: err("invalid-shape", p, "expected an object")

  # A one-of node: an unknown key first, then exactly one arm (GUESSES G6).
  defp one_of(m, p, arms, what) do
    with :ok <- closed(m, p, [], arms) do
      case Map.keys(m) do
        [arm] -> {:ok, arm}
        [] -> err("invalid-shape", p, "#{what} needs one arm")
        _ -> err("invalid-shape", p, "#{what} carries exactly one arm; this one is ambiguous")
      end
    end
  end

  defp nonempty(m, p) when map_size(m) == 0, do: err("invalid-shape", p, "an empty PPred")
  defp nonempty(_, _), do: :ok

  defp optional(m, key, fun) do
    case Map.fetch(m, key) do
      {:ok, v} -> fun.(v)
      :error -> {:ok, nil}
    end
  end

  defp enum(v, p, table) do
    case is_binary(v) and Map.fetch(table, v) do
      {:ok, a} -> {:ok, a}
      _ -> err("invalid-shape", p, "unknown tag #{inspect(v)}" <> skew())
    end
  end

  defp string(s, _) when is_binary(s), do: {:ok, s}
  defp string(_, p), do: err("invalid-shape", p, "expected a string")

  defp boolean(b, _) when is_boolean(b), do: {:ok, b}
  defp boolean(_, p), do: err("invalid-shape", p, "expected a boolean")

  defp number(v, p) when is_integer(v) or is_float(v) do
    case exact_float(v) do
      {:ok, f} -> {:ok, f}
      :error -> err("invalid-shape", p, "a number that is not exactly an f64")
    end
  end

  defp number(_, p), do: err("invalid-shape", p, "expected a number")

  defp string_list(l, p) when is_list(l) do
    case Enum.find_index(l, &(not is_binary(&1))) do
      nil -> {:ok, l}
      i -> err("invalid-shape", p <> "/#{i}", "expected a string")
    end
  end

  defp string_list(_, p), do: err("invalid-shape", p, "expected an array of strings")

  @doc false
  def primitive(s, _) when is_binary(s), do: {:ok, {:string, s}}
  def primitive(b, _) when is_boolean(b), do: {:ok, {:boolean, b}}

  def primitive(v, p) when is_integer(v) or is_float(v) do
    with {:ok, f} <- number(v, p), do: {:ok, {:number, f}}
  end

  def primitive(_, p), do: err("invalid-shape", p, "expected a primitive")

  # SPEC-1 §4.1 applied to terms (GUESSES G11): an integer token is a float
  # spelling; a value that is not exactly an f64 is refused, never rounded.
  @doc false
  def exact_float(f) when is_float(f), do: {:ok, f + 0.0}

  def exact_float(i) when is_integer(i) do
    if abs(i) <= 1 <<< 53 do
      {:ok, 1.0 * i}
    else
      try do
        f = 1.0 * i
        if trunc(f) == i, do: {:ok, f}, else: :error
      rescue
        ArithmeticError -> :error
      end
    end
  end

  # RFC 6901 escaping of one reference token.
  defp escape(k), do: k |> String.replace("~", "~0") |> String.replace("/", "~1")

  defp skew,
    do: " — this term may come from a newer rhizomatic; check whether support for it shipped"

  defp err(kind, path, message), do: {:error, %{kind: kind, path: path, message: message}}
end
