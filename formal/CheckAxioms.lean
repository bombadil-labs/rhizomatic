import Rhizomatic
import Lean

open Lean in
#eval show CoreM Unit from do
  let env ← getEnv
  let allowed : Std.HashSet Name := Std.HashSet.ofList [`propext, `Quot.sound, `Classical.choice]
  let isRhizomaticMod (modName : Name) : Bool :=
    modName == `Rhizomatic || modName.getRoot == `Rhizomatic
  let mut checked := 0
  let mut checkedPrivate := 0
  let mut bad : Array (Name × List Name) := #[]
  let checkEntry (name : Name) (cinfo : ConstantInfo)
      (checked checkedPrivate : Nat) (bad : Array (Name × List Name)) :
      CoreM (Nat × Nat × Array (Name × List Name)) := do
    match cinfo with
    | .axiomInfo _ =>
      let priv := if isPrivateName name then 1 else 0
      pure (checked + 1, checkedPrivate + priv, bad.push (name, [name]))
    | .thmInfo _ | .defnInfo _ | .opaqueInfo _ =>
      let priv := if isPrivateName name then 1 else 0
      let axioms ← collectAxioms name
      let disallowed := axioms.toList.filter (fun a => !allowed.contains a)
      let bad' := if !disallowed.isEmpty then bad.push (name, disallowed) else bad
      pure (checked + 1, checkedPrivate + priv, bad')
    | _ => pure (checked, checkedPrivate, bad)
  -- 1. Every imported constant originating from any `Rhizomatic` or `Rhizomatic.*` module,
  --    including `private` declarations whose internal names are rooted at `_private`.
  for (name, cinfo) in env.constants.map₁.toList do
    match env.getModuleIdxFor? name with
    | some modIdx =>
      let modName := env.header.moduleNames[modIdx.toNat]!
      if isRhizomaticMod modName then
        let (c, cp, b) ← checkEntry name cinfo checked checkedPrivate bad
        checked := c; checkedPrivate := cp; bad := b
    | none => pure ()
  -- 2. Every local constant in `map₂` (public or private), so local probes cannot escape.
  for (name, cinfo) in env.constants.map₂.toList do
    let (c, cp, b) ← checkEntry name cinfo checked checkedPrivate bad
    checked := c; checkedPrivate := cp; bad := b
  IO.println s!"Checked {checked} declarations ({checkedPrivate} private) across Rhizomatic.*"
  if !bad.isEmpty then
    for (n, ax) in bad do
      IO.println s!"DISALLOWED AXIOM in {n}: {ax}"
    throwError "Found disallowed axioms or sorryAx!"
  else
    IO.println "OK: zero sorryAx, zero custom axioms (only propext, Quot.sound, Classical.choice)."
