defmodule Rhizomatic.Alias do
  @moduledoc "The aliased closure (SPEC-9 §4.1). Placeholder until eval-aliased."

  def closure(_a, _ctx), do: Rhizomatic.Eval.fail("aliased is not built yet")
end
