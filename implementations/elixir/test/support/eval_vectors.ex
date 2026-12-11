defmodule Rhizomatic.EvalVectors do
  @moduledoc """
  Test-only helpers for `vectors/l1-eval/`: fixture deltas, registries and
  one-case runs. A fixture delta is `{name, id, claims}`; its id must
  recompute from the claims, so a fixture can never drift silently.
  """

  import ExUnit.Assertions

  alias Rhizomatic.{Eval, Registry, Term, Vectors}

  def load!(file), do: Vectors.load!("l1-eval/" <> file)

  @doc "Fixture deltas as evaluator records, with each id checked."
  def deltas!(%{"deltas" => list}), do: Enum.map(list, &delta!/1)

  def delta!(%{"id" => id, "claims" => claims} = d) do
    record = Eval.delta(Vectors.parse_claims!(claims))
    assert record.id == id, "fixture delta #{d["name"]}: id does not recompute"
    record
  end

  def registry!(file_json) do
    {:ok, reg} = Registry.build(file_json["schemas"] || [], file_json["readings"] || [])
    reg
  end

  def parse!(json) do
    case Term.parse(json) do
      {:ok, ast} -> ast
      {:error, e} -> flunk("term did not parse: #{inspect(e)}")
    end
  end

  @doc """
  Raw evaluation of a case; returns the canonical hex. A case that pins a
  JSON `expectedView` is compared with the View's JSON rendering too.
  """
  def run!(c, deltas, opts \\ []) do
    opts = Keyword.put_new(opts, :root, c["root"])
    {:ok, result} = Eval.eval_raw(parse!(c["term"]), deltas, opts)
    view!(c, result)
    Vectors.hex(Eval.canonical(result))
  end

  @doc """
  Assert a case's `expectedView` against a result. JSON numbers compare as
  floats, since a View has one number type (SPEC-5 §3); the comparison is
  strict (`===`), so `"1"`, `1.0` and `true` stay apart.
  """
  def view!(%{"expectedView" => expected}, result) when expected != nil do
    assert {:view, view} = result
    assert Rhizomatic.Resolve.view_json(view) === floats(expected)
  end

  def view!(_, _), do: :ok

  defp floats(i) when is_integer(i), do: i * 1.0
  defp floats(l) when is_list(l), do: Enum.map(l, &floats/1)
  defp floats(m) when is_map(m), do: Map.new(m, fn {k, v} -> {k, floats(v)} end)
  defp floats(x), do: x

  @doc """
  Assert that a reject fails at `stage`: `:parse` (the term does not parse),
  `:eval` (it parses, and evaluation fails) or `:insert` (the evaluator's set
  refuses an input delta whose id does not match its claims). Naming the
  stage keeps a reject from passing for a reason that is not its purpose.
  """
  def rejects!(term_json, stage, deltas, opts \\ []) do
    case {stage, Term.parse(term_json)} do
      {:parse, {:error, %{kind: _}}} ->
        :ok

      {:eval, {:ok, ast}} ->
        assert {:error, _} = Eval.eval_raw(ast, deltas, opts)

      {:insert, {:ok, ast}} ->
        assert {:error, message} = Eval.eval_raw(ast, deltas, opts)
        assert message =~ "does not match its claims"

      {stage, other} ->
        flunk("expected a #{stage} failure, got #{inspect(other)}")
    end
  end
end
