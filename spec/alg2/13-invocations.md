# 13 · Invocation identity

**Accepted · Generation 2, profile preview.1.** A lab asks every week which findings
need review. The source advances. A colleague forks the review policy. A third reader
uses the original policy but restricts a call to public evidence. Which of these readers
asked the same question?

An invocation identifies a **bound question**. A program pin alone leaves the arguments,
authority boundaries and requested observation open. An evaluation also fixes revisions
and evidence. A result can recur across all three kinds of change. The
[examples](../../vectors/alg2/invocations.md) separate them.

## 1. The root

Use [chapter 02 §1](02-assertion-bytes.md#1-byte-vocabulary) throughout. Each diagram gives
one exact array. Quoted words are literal Text. Sequences are arrays. All ordinals are
nonnegative integers counted from zero in declaration order. Every digest, pin and Ref is
a Bstr of 32 octets. Hash the entire encoded item once with SHA-256 to identify it.

    ["rhizomatic.invocation", 2, "preview.1", root, publications, arguments,
     outputs, candidates, level, at, batch, slots, restrictions]

- root is the [program pin](11-program-bytes.md#1-one-program). It commits to the ordered
  interface, operations, call selections and import pins, including unused declarations.
- publications is a sequence of [path, Ref]. A path is a sequence of **import** ordinals
  starting at the root. The empty path selects the root publication. At each step enter
  the program pinned by that import. Each entry names one selected publication of the
  program at its path. Absence of an entry means explicitly supplied without a selected
  publication there. Include selections even on unused imports. Two paths to the same
  program can use different publications. All calls through one path share its choice.
  Require strictly increasing paths in lexicographic integer order, proper prefix first.
- arguments is a sequence of [chapter 05 embedded pairs](05-typed-bytes.md#1-one-value),
  one per root parameter in parameter order, including unused ones. Retain the full type
  and payload. The pinned parameter gives the name and kind. Require that exact type.
  A relation uses the whole Set type even when empty.
- outputs and candidates are each a strictly increasing sequence of **output** ordinals.
  outputs is nonempty. Use the disjoint selections and static demand test of
  [chapter 10 §1](10-observations.md#1-four-questions-about-one-run).
  Record candidates even at Answer. A label and its ordinal correspond through the pin.
- level is one of "answer", "candidates", "basis" or "replay". The requested level
  stays fixed if the holder later discloses a weaker observation.
- at is null for history or the integer effective time in microseconds for validity.
  batch is the caller's Boolean permission for batch evaluation, even with no batch slot.
- slots and restrictions are the two sequences of §2. Always encode both.

## 2. Source choices

Each entry of slots is the nonempty sequence of components of one root slot, in
[flattened order](04-coverage.md#1-what-the-caller-fixes). Include every root slot once
in declaration order. Resolve aliases and check the original bindings before flattening.
A repeated name in a union contributes only its first occurrence. Two different names
remain distinct even at equal coordinates.

    component = [name, source, boundary, cutoffs, trust]
    trust     = [authority, choice]

Name is the component's exact Text name. Source, boundary and cutoffs use
[chapter 06 §1](06-receipts.md#1-request-bytes). In particular, source and boundary are
nonempty Bstr. Keep every distinct cutoff triple in the prescribed order.

Trust names the caller's fixed choice of which coverage issuers to accept for each
request. Authority is a nonempty Entity payload naming the authority for this choice,
which may be the reader. Choice is a nonempty Bstr immutable under that authority.
Compare both by exact bytes. Like a boundary, this coordinate must never be reassigned.
The caller must independently establish its meaning. It grants no rights and runs no code.
A different trust choice changes the invocation. The issuer set for a fixed choice can depend on the exact q.
The resulting issuer keys, observer pins and authentication evidence are evaluation inputs
under [chapter 06 §3](06-receipts.md#3-what-the-recipient-must-know). Preserve them for each demanded request. A coordinate
alone cannot establish any of them.

Use a single meaning for a component name throughout. At evaluation bind exactly one
revision to each such name, including unused components. A derived component inherits
its parent's revision. Different derivations can share a name across slots exactly
when the entire component and its revision agree. Use the complete revision in **every** q. Never use an invocation digest
to select a revision, answer a request or establish coverage.

### Restrictions at calls

Each restriction is [path, slot, retained]. Here path is a **nonempty** sequence of call
**instruction** ordinals from the root, and slot is a slot ordinal of the resulting child.
Order entries strictly by path as in §1, then by slot. Include only changed bindings.
Missing entries pass through the binding selected by the call. Resolve each entry against
the child's mapped slot in its **immediate caller**, after applying all ancestor restrictions.

Retained is a nonempty sequence with strictly increasing parent component ordinals i.
Each entry has one of two forms.

| Entry | Result |
|---|---|
| [i] | Retain component i unchanged |
| [i, name, boundary, cutoffs] | Narrow component i to this scope under a distinct Text name, inheriting source and trust |

Use the same field types as in component. Boundary and cutoffs give the complete
resulting scope. Do not append the parent's cutoffs. A narrowing must change boundary or cutoffs
and must be established as a permitted restriction under
[chapter 09 §3](09-programs.md#3-calls). A mere change of name is invalid. Never repeat
a name within a resulting slot. Omit a restriction that would retain every component
unchanged. Keep the parent ordinal even when two parent components would permit the
same narrowed scope. The derivation records which authority the caller passed on.

Record restrictions even on unused calls. All execution, combination, scope and flow
checks still apply at all declared sites. The pin, resolved slots, selections, paths
and batch flag identify what was authorized. Keep the evidence establishing permission
for Replay. A recipient must establish permission independently.

## 3. Each entered call

    ["rhizomatic.call", 2, "preview.1", parent, instruction, arguments]

Parent is the invocation digest of the immediate caller, using §1 for the outermost
caller and this section thereafter. Instruction is the call instruction's ordinal there.
Use §1's argument form with the child's parameter declarations and the actual values
passed, including computed relations and arguments the child ignores. The chain to the
root fixes the called program, publication, child selection and source restrictions.

Form this identity on entering a demanded call with all its arguments available. A child
that then refuses still has that identity. An unused call or a call whose argument
production failed has no such item. An updated source can change a computed argument
and hence a child digest while leaving the root invocation unchanged. Two invocations
of one import at different sites remain distinct even with equal arguments.

## 4. Checking an identity

These items record bindings established under [chapter 09 §4](09-programs.md#4-validation-binding-and-sites).
They are claims about a run. They cannot initiate one by themselves. A framing or
publication failure, or a refusal before binding completes, needs no invocation item.
Preserve the original failure and site where defined. An execution refusal can accompany
an established invocation.

For a run, the caller supplies an expected program pin with each selected publication
Ref. Apply [publication admission](11-program-bytes.md#5-publication) in §1 path order
before program framing. The first failure decides. In the binding phase, a path that
does not resolve through the pinned closure, or whose program has a different pin,
gives `invalid-binding` at the root. A valid path already fixes that pin, so the
invocation item does not repeat it.

For either item in isolation apply these checks in order.

1. Apply [chapter 02 limits](02-assertion-bytes.md#4-acceptance-and-cost). Require one
   complete restricted CBOR array consuming the input, with the expected literal domain
   first. Otherwise give `invalid-encoding`.
2. Require integer 2 and Text "preview.1" next. Missing, mistyped or different values
   give `unsupported`.
3. Require the exact forms, field types, nonemptiness, orders and uniqueness above,
   including valid embedded pairs, disjoint ordinal sets, distinct names within each root
   slot and equal components for a repeated root name. Within one restriction, require
   distinct names among its narrowed entries. Defer every other name comparison
   involving a restriction. Defer checks requiring other
   items, declarations, derived bindings or authority. A violation gives `invalid-invocation`.
4. If given an expected digest, require equality or give `address-mismatch`.

To verify a claim, independently reconstruct the item from the authorized run and
require byte equality. This checks paths, arities, choices, demand and types against
the exact closure and bindings, and child arguments against their producers. Apply
[publication admission](11-program-bytes.md) for each selected Ref against the pin at
that path. Never infer a missing choice from other publications in a package. A failed
comparison or unavailable prerequisite leaves the claim unverified. It cannot change
the outcome of that run. The evaluation and replay formats are separate contracts.

For fixed inputs the pinned declarations give all positional meanings. Strict order
fixes the selections and sparse entries. Restoring defaults and applying restrictions
in path order recovers all derived slots by induction. Entered calls then have one
encoding each by induction on depth. This identifies choices, without testing for
logical equivalence of different programs or scopes.

Charge input and expanded type sizes, binding validation, instance paths, argument
values, all emitted bytes and hashing. Look up selected paths through the pinned
closure. Omitted publication entries require no enumeration of possible import paths.
The [call expansion bound](09-programs.md#6-bounds) still applies. No source scan or
disclosure of an unrelated record is needed.
