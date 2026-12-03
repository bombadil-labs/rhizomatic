import Rhizomatic
import Lean

open Lean in
#eval show CoreM Unit from do
  let env ← getEnv
  let allowed : Std.HashSet Name := Std.HashSet.ofList [`propext, `Quot.sound, `Classical.choice]
  let allEntries := env.constants.map₁.toList ++ env.constants.map₂.toList
  let mut checked := 0
  let mut bad : Array (Name × List Name) := #[]
  for (name, cinfo) in allEntries do
    if name.getRoot == `Rhizomatic then
      match cinfo with
      | .axiomInfo _ =>
        checked := checked + 1
        bad := bad.push (name, [name])
      | .thmInfo _ | .defnInfo _ | .opaqueInfo _ =>
        checked := checked + 1
        let axioms ← collectAxioms name
        let disallowed := axioms.toList.filter (fun a => !allowed.contains a)
        if !disallowed.isEmpty then
          bad := bad.push (name, disallowed)
      | _ => pure ()
  IO.println s!"Checked {checked} declarations under Rhizomatic.*"
  if !bad.isEmpty then
    for (n, ax) in bad do
      IO.println s!"DISALLOWED AXIOM in {n}: {ax}"
    throwError "Found disallowed axioms or sorryAx!"
  else
    IO.println "OK: zero sorryAx, zero custom axioms (only propext, Quot.sound, Classical.choice)."
