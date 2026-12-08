import Rhizomatic
import Lean

/-
  The audit of the Lean model. CI runs it from `formal/`:
    lake env lean -DwarningAsError=true CheckAxioms.lean
  1. It lists every `.lean` file under the directory of this script, at any depth.
     It skips only the build directory `.lake` beside this script.
     Each file must be `Rhizomatic.lean`, a file under `Rhizomatic/`, or this script.
     It refuses any other file by name.
     Each allowed file other than this script must be a module that `import Rhizomatic` loaded.
  2. It audits every declaration of each loaded module whose name is `Rhizomatic` or starts with
     the component `Rhizomatic`, and every local declaration.
     Check 1 makes this selection complete.
     It refuses an `axiom` directly. It runs `collectAxioms` on each other declaration.
     It allows only `propext`, `Quot.sound` and `Classical.choice`.
  3. It fails when it selected no module or checked no declaration.
  A declaration below the `#eval` is not audited.
-/

open Lean in
#eval show CoreM Unit from do
  let env ← getEnv
  -- The project directory is the directory of this script, not the working directory.
  let script : System.FilePath := (← getFileName)
  let dir : System.FilePath := match script.parent with
    | some p => if p.toString.isEmpty then "." else p
    | none => "."
  unless (← (dir / "lakefile.toml").pathExists) && (← (dir / "Rhizomatic.lean").pathExists) do
    throwError "the directory {dir} of {script} holds no lakefile.toml and Rhizomatic.lean"
  -- 1. Every `.lean` file under the project directory is in the model's name space, and loaded.
  -- Only the build directory `dir / ".lake"` is skipped. A `.lake` directory elsewhere is walked.
  let files ← System.FilePath.walkDir dir (fun p => pure (p != dir / ".lake"))
  let skip := dir.components.length
  let self := dir / (script.fileName.getD "")
  let loaded : Std.HashSet Name := Std.HashSet.ofArray env.header.moduleNames
  let mut project : Std.HashSet Name := {}
  let mut outside : Array System.FilePath := #[]
  let mut missing : Array System.FilePath := #[]
  for file in files.qsort (·.toString < ·.toString) do
    if file.extension != some "lean" || file == self || (← file.isDir) then
      continue
    let parts := (file.withExtension "").components.drop skip
    unless parts.head? == some "Rhizomatic" do
      outside := outside.push file
      continue
    let modName := parts.foldl Name.mkStr Name.anonymous
    if loaded.contains modName then
      project := project.insert modName
    else
      missing := missing.push file
  unless outside.isEmpty do
    for file in outside do
      IO.println s!"OUTSIDE THE MODEL: {file}"
    throwError "The model is one library. Each .lean file under {dir} must be Rhizomatic.lean, a file under Rhizomatic/, or {self}."
  unless missing.isEmpty do
    for file in missing do
      IO.println s!"NOT IMPORTED: {file} is not a module that `import Rhizomatic` loads"
    throwError "Found Lean files that the build does not check!"
  IO.println s!"Matched {project.size} files to modules that Lean loaded"
  -- 2. Every declaration of a model module, and every local declaration, has allowed axioms.
  --    A model module is a loaded module whose root name component is `Rhizomatic`.
  let isModel (modName : Name) : Bool := modName.getRoot == `Rhizomatic
  let modelCount := (env.header.moduleNames.filter isModel).size
  let allowed : Std.HashSet Name := Std.HashSet.ofList [`propext, `Quot.sound, `Classical.choice]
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
    | _ =>
      let priv := if isPrivateName name then 1 else 0
      let axioms ← collectAxioms name
      let disallowed := axioms.toList.filter (fun a => !allowed.contains a)
      let bad' := if !disallowed.isEmpty then bad.push (name, disallowed) else bad
      pure (checked + 1, checkedPrivate + priv, bad')
  -- 2a. Every imported constant from a model module, including `private` declarations whose
  --     internal names are rooted at `_private`.
  for (name, cinfo) in env.constants.map₁.toList do
    match env.getModuleIdxFor? name with
    | some modIdx =>
      let modName := env.header.moduleNames[modIdx.toNat]!
      if isModel modName then
        let (c, cp, b) ← checkEntry name cinfo checked checkedPrivate bad
        checked := c; checkedPrivate := cp; bad := b
    | none => pure ()
  -- 2b. Every local constant in `map₂` (public or private), so local probes cannot escape.
  for (name, cinfo) in env.constants.map₂.toList do
    let (c, cp, b) ← checkEntry name cinfo checked checkedPrivate bad
    checked := c; checkedPrivate := cp; bad := b
  IO.println s!"Checked {checked} declarations ({checkedPrivate} private) across {modelCount} model modules"
  -- 3. An audit that selected nothing proves nothing.
  if project.size == 0 || modelCount == 0 || checked == 0 then
    throwError "The audit selected no module or checked no declaration."
  if !bad.isEmpty then
    for (n, ax) in bad do
      IO.println s!"DISALLOWED AXIOM in {n}: {ax}"
    throwError "Found disallowed axioms or sorryAx!"
  else
    IO.println "OK: zero sorryAx, zero custom axioms (only propext, Quot.sound, Classical.choice)."
