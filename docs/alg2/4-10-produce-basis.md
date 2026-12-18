# 4.10 · Which responses explain this result?

**Landed in [PR #349](https://github.com/bombadil-labs/rhizomatic/pull/349) · historical brief** for [Unit 4](../../ALG2.md#unit-4).
One private TypeScript PR by Opus 5.5.

Why does changing a limit that nobody tested change one
explanation and leave another alone? Which two uses lead
to table position 7 at Withdraw? If a recipient has Connect's 21
responses at 01, which two empty answers does Loose still need?

Produce the [chapter 14 §§1–2](../../spec/alg2/14-basis.md)
item for the programs the witness can run. Use the
[Basis cases](../../vectors/alg2/basis.md), especially §§9–12.
Read [09 §§3–6](../../spec/alg2/09-programs.md),
[10 §§1–2](../../spec/alg2/10-observations.md),
[13 §§1–2](../../spec/alg2/13-invocations.md),
[12 §§1–2](../../spec/alg2/12-result-bytes.md),
[05](../../spec/alg2/05-typed-bytes.md),
[06](../../spec/alg2/06-receipts.md) and 14 §§3–4.
Use [4.9](4-9-basis-reader.md) as the receiving check.
Keep the existing [program scope](4-8-calls.md), including
its local stops. Every reached request here is strict.
Program probes, including shared probe and strict uses,
come with that operator.

## One authorized success

1. Give a trusted local caller one entry with the inputs of
   [4.8](4-8-calls.md), restricted to requests for Basis or
   Replay. Check the level at its usual preflight position.
   Any other level here throws TypeError. Keep earlier entries
   unchanged. Take the caller's sealed [Selection](4-6-publications.md).
   Do not accept a bare graph, a previous run or binding, a
   decoded claim or a caller's description of dependencies.
2. Use the [4.7](4-7-root.md) execution decision with the
   actual requested level, batch flag, publications and both
   label lists. Preserve them on inspection. Only strict true
   grants it. Keep all decisions including idle sites. Ask
   once. No permission for a local call trace is needed or
   requested. Leave recordCalls absent. The local caller is
   authorized to see the explanation. Publication and further
   disclosure require separate authority.
3. Bind once. Build the genuine root before route preflight,
   with the same checks and limits even for inputs that the
   Basis omits. Continue in the same execution. Preserve
   demand, reservations, callback order, evidence checks,
   work and first failures. No second read of caller inputs,
   second walk from the selected outputs, repeated execution,
   call item or new source request.
4. On success give the usual local run and Candidates
   observation, plus a sealed [BasisItem](../../typescript/src/basis.ts)
   and the local links below. Keep the root binding private.
   Both levels produce Basis here.
   Replay remains a request. Neither the projected observation
   nor a portable result carries a link back. Keep local links
   separate from a received item. Do not mark any item verified.
5. On a semantic refusal give just the ordinary 4.1 refusal
   with reason, full site and refusal observation. Expose no
   run, root, calls, links, partial results or Basis. Do no
   Basis assembly on this path. Host exceptions and local
   stops propagate and give no result. Keep handles genuine
   and snapshots owned even through direct helper imports.
   No caller may install an execution hook, read retained
   views or alter a later emission through an inspection copy.

## Project the actual inputs

- Keep the exact root pin, selected publications at **all**
  paths and clock. Include each demanded root parameter
  once, in ordinal order, with the entire checked pair.
  Preserve the original ordinal across gaps. Reuse 4.1's
  relation marks, including direct outputs. Include every
  value parameter mentioned by a demanded instruction,
  even in unchosen arms, over zero input rows, in a reducer
  or in an argument the child ignores. Use the checked
  dependencies. A designation adds no demand.
- Keep all root slots and their checked flattened order.
  For each appearance keep name, source, boundary and
  cutoffs. Omit trust coordinates. Keep exactly the changed
  bindings at demanded calls, in 13 §2 order, even when
  the child reads nothing. Preserve each chosen parent
  ordinal, unchanged retained member and complete narrowing.
  Use the actual instance path. Drop idle restrictions.
- Take one entry per distinct reached request from the
  successful comparison. Use both the [read](3-40-computed-reads.md)
  and [shared correction](3-45-shared-evidence.md) paths.
  Keep the component name, index and exact key pair.
  Include each accepted issuer in Key order and whether
  it spoke, and the common qualification. Keep the whole
  typed response, even on a miss. Restore its standalone
  prefix to check the same commitment. Include every
  indexed proof in full. Leave out observers, revisions,
  receipt evidence, supporting bodies as separate objects
  and unused holdings. No child identities travel.
- Sort strictly by name, index and then the complete encoded
  key pair as in 14 §2. Equal coordinates under distinct
  names have separate entries. Never merge by digest or
  response equality. An equal triple at two distinct run
  entries would be a witness defect. Throw on such a defect.
- Keep the exact [4.2](4-2-result-bytes.md) outputs and
  candidates pairs, in Text order within each record.
  Both 4.9 projections must equal the corresponding local
  result bytes. Compare Bases with sameBasis.
- Give local links both ways between zero-based table
  positions and distinct run entries in order of first use.
  One permutation and its inverse suffice. Reach every use
  through the existing entry links, including its step,
  kind where applicable, instance and site. No change to
  the numbering in the run. Require constant work per
  position lookup, RangeError for a bad position and
  TypeError for a forged handle. Inspection needs no
  callbacks, sorting, hashing or decoding.

## Work and stops

Keep the root and program limits. Only after execution
succeeds apply the [4.9 ceilings](4-9-basis-reader.md#work-and-local-stops)
to the projected item. Every item returned must pass that
default reader at its digest. No new wire rule.

- Bound the whole item including its envelope before
  allocating a buffer for it. Count shared data at every
  appearance. Use bounded sizing for checked Values and
  record wrappers as in 4.2 and 4.7. In particular, avoid
  expanding an oversized result once per alias. Raising
  a ceiling through a helper must be impossible.
- One fresh allowance of 1,048,576 fraction units covers
  **all** pairs together, including Numbers inside Targets.
  Root sizing and evidence checks spend none of this allowance.
  Keep the guard on actual Set neighbours. An argument
  repeated in a result counts again. A crossing gives
  ExecutionLimit, never a refusal or a weaker result.
- A bounded assembly followed by the default reader to
  check and seal the bytes is fine. It can enforce remaining
  aggregate and fraction limits. Charge the work, including
  a final check that stops. A shape refusal of bytes the
  witness assembled is a defect and throws. Avoid a second
  whole-item hash when one suffices.
- Use bounded sorting. For N entries with B total name,
  index and key octets, spend at most O((N+B) log(N+1))
  work ordering them. For example, in each balanced merge
  round charge a comparison to the entry taken. Prepare
  each key once. No scan of all requests for each use or
  sort of the rows inside a checked response.
- In addition to existing meters expose work for selection
  of arguments and restrictions, distinct entries, issuers,
  comparisons and octets examined, links, typed sizing,
  measured and written octets, checking and hashes. Preserve
  work on stops. Give nested and successive calls on one
  meter fresh allowances. Bound storage by reached inputs,
  checked plans, links and item sizes. Document copies,
  temporary storage and costs outside the counts.

## Evidence for merge

Derive each expected item independently before calling the
witness. Use signed deliveries for actual reads. Check exact
bytes, lengths and digests, decode at the expected digest
and rebuild from inspection. Check both projections. No
spec, vector, dependency or 101-claim change.

1. Reproduce [§§11–12](../../vectors/alg2/basis.md#11-what-returned-with-the-second-mapping)
   in full, including member 52, the six lab runs and the
   three tool runs. Compare per-run permissions, requests,
   uses and results with the existing runner. Walk the
   permutation both ways and follow every use. At Withdraw
   distinguish 4 from 12 and both uses of 7. At Restore
   trace both decisions through the run. At Withdraw withhold
   question 17, table position 4. Check the missing request
   itself. For Loose withhold each I(b) separately. Check
   refusal bytes, site, callback prefix and zero Basis attempts.
2. Run [§§9–10](../../vectors/alg2/basis.md#9-which-arguments-belong-to-the-explanation)
   including every grid case and both concatenations.
   Reverse inputs without changing their meaning. Vary only
   publication, trust choice, revision, effective time and
   slot order separately. Reproduce the three Window items
   with restrictions supplied in both orders. Trace all three
   uses of D at n. Try the impossible grandchild position
   even with original alone. Cover a value parameter used
   only in collect, a value passed to an ignoring child,
   a direct relation parameter and two equal relations with
   only one demanded.
3. Reproduce both P items, S, K alone, the [covered hit](../../vectors/alg2/replay.md#2-one-covered-read)
   and the direct export in §5. Supply the issuers out of
   order. Change only an established silence, then change
   a qualification under fresh coverage. Include two
   distinct proofs by one signer. Use z and aa as request
   names and as targets, U+E000 and U+10000 as names, two
   incoming key schemas, long common prefixes and reversed
   tool order. Check a correction inside a child and a
   correction that demands source pointers. Confirm that
   a program probe still stops with Unimplemented.
4. Cross denial, root sizing, route failure, semantic
   refusal and Basis sizing. Deny an idle flow and deny
   only the requested level. A refusal beats a lowered
   Basis limit. Lower only the 4.8 call total until the
   trace stops. The same inputs still produce a Basis.
   Arm every callback after execution. Try
   changing getters, host throws, nested execution, shared
   meters, forged and proxied handles, inspection copies,
   bad positions and direct helper imports.
5. Fit and cross total octets, request count, issuer
   appearances, request nodes, record nodes and fractions.
   Use private lower limits for costly or unreachable cases.
   Use A of §9 and the program below. Give r the single
   row with n = 2^4088 / (2^8184 + 1). Select out,
   direct supply, history, no slots, batch false, Basis.

       [["r","relation",A]]
       []
       []
       []
       [["out",A,["r"]],["also",A,["r"]]]

   The 92-octet program pin is
   `b5ab973325bceb14b6f089c8f793b0561a1c01b2c2112ed2096f215503c3f1d4`.
   The argument and output each cost 512 × 1,024 fraction
   units. The 3,199-octet Basis fits exactly with digest
   `81e96850901fc2a228f08da17e842dfd24b26d739da1b7a6f5aa3e34d9b3d84a`.
   Designate also. Root and Candidates each fit separately.
   The combined Basis must stop. Check a filtered result
   with newly adjacent Numbers at and across the guard.
   Show sorting and link counts with growing tables and
   repeated uses. Count the positions examined per lookup.
6. In disposable copies run each fault separately. Require
   one named test green alone then red alone for the
   intended reason. Restore saved bytes and compare.
   - Bind twice. Ask for recordCalls. Skip a denial in an
     idle child. Inspect the wrong level. Read routes before
     the root. Attempt assembly on a refusal. Read a store
     again to assemble.
   - Include an unused argument. Renumber after a gap.
     Drop a direct export's argument. Require dynamic use
     of a value parameter. Drop an ignored call argument
     dependency. Drop an unused publication. Emit trust.
     Omit an unused root slot. Include idle restrictions.
     Drop a restriction on a child with no reads. Substitute
     a different permitted parent. Keep a restriction with
     original alone. Take D’s entry from its parent M.
   - Emit in first-use order. Compare names as UTF-16.
     Compare keys by typed value. Collapse two equal empty
     responses. Repeat an entry on reuse. Drop a silent
     issuer. Fix qualification at 1. Drop a proof. Omit
     an endpoint entry. Swap the links of two misses.
     Discard a designated field.
   - Count a shared pair once. Reset fractions at the result.
     Leave out the envelope when sizing. Skip the neighbour
     check on a result. Scan all entries for each lookup.

Run typecheck, the full private suite at four workers and
the 101 claims on Node 24.0.0 and 24.14.0. Compare claim
stdout with the pin. No new operators, graph reconstruction
from claims, Replay evidence, file or AT work in this PR.
