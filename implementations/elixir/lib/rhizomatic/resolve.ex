defmodule Rhizomatic.Resolve do
  @moduledoc "Resolution (SPEC-5). Placeholder until eval-resolve."

  def resolve(_schema, _hv, _ctx), do: Rhizomatic.Eval.fail("resolve is not built yet")
  def view_cbor(_v), do: Rhizomatic.Eval.fail("resolve is not built yet")
end
