# 4.11 · Which inputs fit the pinned program?

**Landed in [PR #350](https://github.com/bombadil-labs/rhizomatic/pull/350) · historical brief** for [Unit 4](../../ALG2.md#unit-4).
One private TypeScript PR by Opus 5.5.

Why can a recipient spot an omitted limit before testing
any rows, while an omitted archive answer escapes this check?
How can changing one restriction make the same name D
refer to two sources?
Which changes to a proof row can a recipient reject without
ever reading a signature?

Recover the static part of the graph and check the inputs
required before calculation by [14 §3 step 1](../../spec/alg2/14-basis.md#3-recovering-the-graph).
Use the [Basis cases §§1–16](../../vectors/alg2/basis.md),
especially [§§13–16](../../vectors/alg2/basis.md#13-can-these-arguments-belong-to-this-selection).
Read 14 in full, [09 §§1–6](../../spec/alg2/09-programs.md),
[10 §§1–2](../../spec/alg2/10-observations.md),
[13 §§1–2 and 4](../../spec/alg2/13-invocations.md),
[04 §§1–2](../../spec/alg2/04-coverage.md),
[05](../../spec/alg2/05-typed-bytes.md) and
[06 §1](../../spec/alg2/06-receipts.md).
Keep the [existing program scope](4-10-produce-basis.md).
Every operation that can demand a response here is strict.
A program probe or batch slot still stops at program checking.

## One local check

- The trusted recipient has permission to examine these
  inputs and the exact closure. Take a sealed
  [BasisItem](4-9-basis-reader.md), a separately resolved
  [ProgramGraph](../../typescript/src/program.ts) and an
  optional meter. No lookup or callback. No host description
  of a dependency, Selection, argument default, run, invocation,
  revision, trust or evidence input. Apply the same checks to
  local and received items. Keep existing entries unchanged.
- Return either a sealed description of the recovered inputs
  or a single negative answer with no partial data. This is
  a private check. It issues no wire refusal, site, verified
  flag, execution grant or prior-run verdict. A mismatch
  with the supplied graph says only that this pair fails.
  A negative answer leaves both inputs usable.
- Validate handles and meter first. Misuse throws TypeError.
  Then check root pin and publication paths, bound expansion,
  check selections and demand, arguments, slots and restrictions,
  then table entries in order. Stop at failure. Local limits
  throw ExecutionLimit and give no answer. Preserve this order
  when faults coincide. Use counters and limit crossings
  to show the order. Do no expression evaluation, route
  access, signature checking, result assembly or whole-item
  decoding or hashing.

## Recover the declarations and links

1. Require exact root pin equality. Walk every publication
   path by import ordinal from the graph root, idle imports
   included. Keep its destination body and the item's Ref.
   Absence means direct supply. Resolve the path only.
   The item cannot establish what a Ref published or who
   signed it. [Admission for a run](4-6-publications.md)
   remains separate. Compare every ordinal to its actual
   range before converting it to an array position.
2. Recover the answer and candidate selections by exact
   label. Require the declared relation type for each,
   even on empty sets. Keep the link between each field in
   Text order and its output ordinal. Start demand solely
   at the answers. Use 09 §5 in each instance. Mark every
   operand of a demanded instruction, including all argument
   producers. A demanded call creates one child at that
   instruction with all ports selected by that declaration.
   A correct supplies all its results. Check candidates
   against those marks, including direct parameters. Values,
   equal instructions and common pins cannot stand in for
   the named operand. Do not inspect result rows to do this.
3. Require exactly the demanded root arguments, with their
   original ordinals and types. A direct export demands its
   parameter. Include every value parameter mentioned by a
   marked instruction, even in an untested arm, a correction
   rule, a reducer or an ignored call argument. An argument
   supplied to a demanded child belongs to the call even
   when unused inside it. Retain the links to the actual
   operands or value expressions. Child values wait for
   calculation. Never fabricate a complete 4.7 binding.
4. Match every root slot in order, even unused ones. For
   each demanded call use the actual instruction path and
   each child slot's mapped slot in its immediate parent.
   Missing restrictions pass the entire effective list
   unchanged. Consume each supplied restriction exactly
   once at a demanded child slot, even if that slot makes
   no requests. Reject unknown or idle paths and excess
   slots. Apply each ancestor before its children.
5. Keep each retained parent ordinal. Reject an out-of-range
   position or explicit retention of the entire list unchanged.
   A narrowing changes name and changes boundary or cutoffs.
   Inherit source and use the complete new scope. Require
   distinct resulting names within a slot, including unchanged
   members. Every occurrence of a name throughout must agree
   on source, boundary and cutoff triples. Preserve empty Text,
   U+FEFF and scalar distinctions. Keep two derivations even
   if both reach one component. No scope permission or truth
   of a narrowing follows from its fields.

## Check the supplied rows

Require each entry's name among these components, and a
full response pair, including for a miss. Check every
supplied row, even in an entry the program might never use.
Require typed equality of its attached key with the entire
entry key. Independently check its value against that key.
For this match test only the fields in the table below.
A matching row can pass even when no [authored body](../../spec/alg2/01-values.md#2-authored-bodies)
could carry it. Examples include a context on an External
target, an empty context, a Header of another generation
or profile and validity bounds out of order. Of the 48
passing incoming items in §15, 32 hold such a Pointer.
So does the §16 context edit.

| Index | Required match |
|---|---|
| body, pointers, proof | Header, containing assertion or Proof ref respectively |
| incoming | Exact Target including variant, and each supplied role and context. Omission allows any value. None allows only None. |
| location | External target, exact scheme and locator. Preserve its version. |
| author | Exact Header author |
| all | Empty key |

Across **all** Header rows in body, author and all, require
at most one distinct complete Header per Ref. Equal repeats
stay at their own positions. Include all fields and optional
times. Neither sorting by Ref alone nor checking within each
response suffices. A Proof's Bytes remain opaque. Preserve
issuers and qualifications through the original item.
Leave authority, qualification agreement, implied rows,
validity and other evidence checks to verification against
a run. Never create a checked coverage or signed read handle
from a claimed row.

Defer the test that a particular instruction actually made
a request, at which key, how often, and whether the table
has exactly the right entries. This includes missing and
extra entries for bound names and use of the all index.
Even in S, where the key comes straight from r, defer the
missing-entry check. In §16 both removing entry 4 and
supplying only its digest defeat the full calculation.
Only the digest substitution fails this preliminary check.
Every supported request requires rows. Likewise compare
declared result types now and result contents only later.

## Inspection and bounds

- A successful description identifies the exact item and
  graph. Expose the field and argument links, publication
  destinations and demanded instances in preorder. At each
  instance recover body, parent and call instruction, child
  links, selected ports, marked instructions and parameter
  uses. Checked declarations may supply operand and argument
  links. Recover each effective slot in order, its parent
  slot and each immediate parent position, the restriction
  position if present and each projected component.
  From an entry reach the one projected component of its
  name. From a slot position reach that component and its
  parent link. Never list every occurrence of a name.
  Never report an actual read or entered call. A claimed
  success can lie.
- Use direct positional access. A bad position throws
  RangeError. Return fresh copies of lists, records and bytes.
  Sealed immutable handles may be shared. No retained view,
  forged description or bypass via a direct helper import.
  Inspection never repeats the check.
- Keep the graph and reader ceilings at their own boundaries.
  Before expanding instances apply the program runner's
  inclusive 256 declared instances including root and idle
  sites. Count subtrees once per body, saturating at one
  over the allowance. Follow call edges, never enumerate
  import paths. Allow a private lower limit for tests.
  Reuse checked types and dependency lists. Mark once per
  instance. Share unchanged slots and implicit parent links.
  Never copy every inherited component per slot or path.
- Bound work by the reached declarations, dependencies,
  path steps, binding entries, type checks and supplied data.
  Index exact names and Header Refs. Allow linear indexing
  or bounded sorting with logarithmically many rounds.
  No all-pairs comparisons, repeated expansion of inherited
  source bytes, unbounded string hash collision chains,
  digest shortcut or scan per lookup. Charge repeated
  comparisons against a representative to the incoming
  occurrence. Canonical field equality suffices. Avoid
  arithmetic on wide fractions just to check equality.
- Count pin and path checks, expansion work, instances,
  marks and edges, parameter uses, types, slots, retained
  positions, names, table entries, rows, Header checks,
  comparisons and data examined. Show how to bound any
  unmetered work and storage, including preparation and
  inspection copies. Counts accumulate on failure and stops.
  Allowances are per check, even on a reused meter.

## Evidence for merge

1. Derive all four grids in §§13–15 before calling the
   witness. Assert both concatenations per grid and every
   individual decision. Start each case with a fresh decode
   at its digest. Show why an impossible claim can decode.
   Inspect the successful links, including both derivations
   of D and the change of maps that makes one impossible.
2. Check both P items, S and the [covered hit](../../vectors/alg2/replay.md#2-one-covered-read),
   F and the direct export with and without r. Cover every
   supported change of §§3–5. Require the §9–12 successes
   to pass, including the Relay and Pair grids, the six lab
   and three tool items. For signed controls compare the
   recovered declarations and bindings with the 4.10 run.
   Arm every callback after production. Check every §16
   edit, both projections and the two Loose omissions.
3. Vary an empty result's schema, a final label, a last
   pin octet, an idle publication path, a Ref at a valid
   path and ordinals across 2^53 and 2^64. Include Gate,
   an ignored call argument, a direct parameter, a sibling
   correction result, a second selected call port, two
   instances of one pin and an idle equal producer. Isolate
   a value parameter mentioned only by a rule over no seeds.
   Omit a root slot that issues no requests. Mix unchanged
   and narrowed members with a duplicate resulting name.
   Vary only source, boundary or a cutoff flag across
   derivations. Keep complete scopes and both parent links.
4. Test each index, including a wrong attached key with
   a matching value, a matching key with a wrong value,
   a fault in the last row, different Target variants,
   version and context controls and equal versus unequal
   Headers across names and indexes. Change a time alone.
   Include a known name with an extra entry, an unbound
   name, changes to silence and qualification, opaque proof
   contents and two conflicting Headers inside one response.
   Use a Header of generation 3 and a changed Proof signer
   as passing controls. Check each independently.
5. Fit and cross the instance bound on a shared graph.
   Cross it with a bad pin, path, label and row separately.
   Exercise repeated meters, late differences on long
   names, an inherited long source, the [shorter prefixes](4-6-publications.md),
   many equal Headers and the 4.10 fraction boundary.
   Test forged, proxied and wrong handles, bad positions,
   direct imports, independent copies and growth of the
   counters. For the 4.10 regression tests isolate the key
   checks on produceRootWith and assembleBasis with genuine
   other inputs. Check the exact Loose refusal bytes and
   propagation of the very exception thrown by a route.
6. In disposable copies run each fault separately. Require
   a named test green alone then red alone for the intended
   reason. Restore saved bytes and compare.
   - Skip the pin. Skip an idle publication. Follow a call
     ordinal as an import. Round or truncate a large ordinal
     into range. Ignore the candidate schema. Mark from a
     designation. Merge two sites by pin. Skip a selected
     child port. Skip the producer of an ignored argument.
     Ignore a direct export. Drop a rule-only parameter.
     Allow an extra parameter. Renumber after a gap.
   - Omit an unused slot. Allow an idle restriction. Resolve
     against the root instead of the parent. Lose the parent
     position. Allow a full unchanged list. Permit a rename
     alone. Ignore a source difference. Ignore a cutoff flag.
     Allow a duplicate between retained and narrowed members.
   - Accept an unknown name. Accept a digest as rows. Ignore
     the attached key. Ignore a proof Ref. Treat omitted
     context as None. Ignore an External version in incoming.
     Reject a versioned External in location. Compare Headers
     only within one entry. Ignore a change to the Header
     author when comparing Headers. Parse a proof. Require
     qualification agreement. Accept a forged handle. Count
     only demanded sites at the ceiling.

Run typecheck, the full private suite at four workers and the
101 claims on Node 24.0.0 and 24.14.0. Compare claim stdout
with the pin. Only private TypeScript source and tests.
No spec, vector, dependency or claim changes, new operators,
calculation, Replay, file or AT work.
