# 4.17 · What must the original reader keep?

**Landed in [PR #356](https://github.com/bombadil-labs/rhizomatic/pull/356) · historical brief** for [Unit 4](../../ALG2.md#unit-4).
One private TypeScript PR by Opus 5.5.

Two stores report the same absence at n. Which receipt
proof does the archive need? If two names ask exactly
the same q, how can six accepted proof appearances give
four authentications? Why keep C’s revision when Relay
never calls Filter?

Produce one local [Replay](../../spec/alg2/15-replay.md)
under §§1–3. Exercise [Replay §§1–3 and 8–11](../../vectors/alg2/replay.md),
[handoff §§1–5](../../vectors/alg2/handoff.md),
[Basis §§9–12](../../vectors/alg2/basis.md#9-which-arguments-belong-to-the-explanation),
[invocations §§14–15](../../vectors/alg2/invocations.md#14-which-parent-authorized-the-same-scope)
and [discovery §18](../../vectors/alg2/discovery.md).
Read [10 §§1–3](../../spec/alg2/10-observations.md),
[13 §§1–2](../../spec/alg2/13-invocations.md),
[14 §§1–2](../../spec/alg2/14-basis.md),
[09 §§3–6](../../spec/alg2/09-programs.md),
[06](../../spec/alg2/06-receipts.md),
[04](../../spec/alg2/04-coverage.md),
[03](../../spec/alg2/03-proofs.md) and
[05](../../spec/alg2/05-typed-bytes.md).
Use [4.16](4-16-replay-reader.md) as the receiving check.
[16 §4](../../spec/alg2/16-files.md#4-export-one-successful-replay)
is a test of sufficiency. Leave export and 15 §4 verification
to later slices.

## One run

1. Give a trusted local caller one entry with the inputs
   of [4.10](4-10-produce-basis.md) at Replay only. Fix
   the level or require "replay" in its usual position.
   Also take one sealed Value for context, explicitly
   supplied even when the record is empty. Check the
   meter, selection and batch flag as in 4.10. Require
   a named record before reading the argument or table
   entries. Host misuse throws TypeError. Test only the
   type constructor here. The caller fixes all premises,
   declarations and evidence independently before the
   run, accepts the exact program and authority choices
   and may retain this evidence. See 15 §1. No implicit
   context from labels, routes, ambient state or delivered
   files. Each Bytes payload stays opaque.
2. Share the 4.10 path. One binding walk, one execution
   decision with the actual Replay request, no recordCalls,
   one strict true grant required and all other permission
   checks including idle flows as before. Keep context local
   to the caller. Add no disclosure to a callback. Build
   the genuine root after binding and before route preflight.
   Execute once. Preserve every reservation, request, reuse,
   correction, comparison and first failure. Produce the
   usual Basis and links once before assembling the evaluation.
   No rerun or second reading of the host inputs. No entry
   from a previous result, bare graph, decoded claim or
   caller-supplied list of dependencies.
3. On success give the ordinary outcome, Basis and links
   plus a sealed local record of the Replay below. Keep the
   projected observation at Candidates and the actual request
   on the run. The local record does not travel inside a
   result or give permission to disclose it. The recipient
   must still establish the original claim. No verified flag.
4. On a semantic refusal give only the earlier refusal,
   including its unchanged observation, reason and site.
   No run, root, Basis, links, evaluation, evidence or
   diagnostic. Attempt no assembly of either new item.
   Local stops and host exceptions propagate unchanged
   with no result. Retain the current program scope and
   earlier entries. In particular 4.10 can still produce
   just a Basis under a Replay request. Every reached
   request here is strict.

## What stays after the routes close

1. Keep the root binding of this execution. From it reach
   the selection, every standalone program in its closure
   and every selected publication with its path and exact
   body, even for idle imports. Keep the exact invocation
   bytes. Name their digest in the evaluation.
2. Take one revision per distinct bound component name,
   sorted by unsigned UTF-8 octets, proper prefix first.
   Include all root slots and all derived names, even at
   idle sites. Root slots and changed lists suffice. A
   retained parent adds no new name. Respect the binding
   walk’s inheritance and agreement. Exclude unrelated
   columns, union names and slots as such. Keep different
   names at equal coordinates. Write the complete context
   pair after revisions.
3. Take exactly the Basis table order. Use its links
   to reach each distinct run entry once. Use the whole
   triple, true and the ordered issuer, observer and
   observation Ref triples of that entry’s decided coverage.
   Keep silence. The table includes completed misses.
   Empty key sets add nothing. Do not infer a pin from
   a receipt, signer, answer or the issuer’s position.
4. Across those decisions take the set of all accepted
   author proofs of their observations and listed receipts.
   Order and deduplicate on the complete 167 octets.
   Retain distinct signatures for one signer and Ref.
   Include a proof used several times just once. Take
   nothing merely because it arrived, appears in context
   or occurs in a proof row. Reuse the established decisions.
   Do no new signature, row, coverage or consistency check.
5. Write Replay with the digest of this evaluation and
   that of this Basis, in that order. Keep both new
   items as sealed 4.16 items. A caller must be able to
   recover all four items and their exact commitments.
6. From an evaluation request position reach the original
   strict entry, its q, coverage and response. Existing
   sealed handles and their inspection functions suffice.
   Recover every pinned observation and receipt body with
   its accepted proofs or the observation of silence.
   Recover each standalone response including an empty one
   and each row’s supporting body, position or proof as
   applicable. Preserve the component and all logical uses
   through the links. A pointer target by itself adds no
   body. From each accepted coverage proof occurrence reach
   its position in the evaluation’s authentication list.
   From each such position recover every occurrence with its
   request position, issuer position, observation or
   receipt role and proof position within that body.
   Order occurrences by those fields, observation first. Use the
   original per-entry proofs even where routes supplied
   different subsets of the final set. These links describe
   local delivery. They add no byte or equality condition
   to either item.
7. Inspection does no callback, decoding, searching or
   hashing. Select directly by position. Existing inspection
   of one selected decision may copy its evidence. Share
   sealed handles and return independent copies of mutable
   data. Bad positions throw RangeError and forged, proxied
   or wrong-kind handles throw TypeError. Protect these
   guarantees on direct helper imports too. No caller
   hook receives private state or can issue a record.

## Work and local stops

- Keep all earlier ceilings. Use the inclusive 4.16
  limits for each new item, including distinct proofs
  after deduplication. Each proof appearance before
  deduplication already cost a delivered candidate under
  3.20. Preserve the joint 4,096 bound. Bound temporary
  work by the original acquisition, prefix, root and
  Basis budgets even when testing smaller output limits.
  Private limits can only lower, checked before callbacks.
- Check the evaluation, then Replay. For each, bound every
  sequence and the complete encoded size before allocating
  its output buffer or hashing it. Charge revision bytes
  once per bound name. Check context and keys with the
  landed pair limits and Number comparison guard. Use one
  fresh fraction budget for the whole evaluation. Charge
  repeated Values per appearance, the aggregate key nodes
  across keys only. Neither the root nor Basis spends this
  budget. Stop with ExecutionLimit on excess. Never trim
  the record to fit. A later stop returns no earlier item.
  Write each item once. The default 4.16 reader can check,
  hash once and seal it. A shape refusal here is a defect.
- Avoid a walk over inherited components for every call,
  a scan of all proofs for each proof or a copy of every
  response for each use. Use the program’s column positions
  and the 4.10 permutation. For revisions and proofs, a
  balanced merge sort with adjacent equality checks or
  an equally bounded method suffices. With N occurrences
  and B octets, allow O((N+B) log(N+1)) work for each sort
  and O(N+B) extra storage. Compare complete bytes, never
  digest equality alone. Keep both directions of links
  linear in appearances. Avoid materializing an unbounded
  serialization of a context that may share subvalues.
- Expose counters for the earlier work, assemblies, bound
  names, entries and authorities, proof appearances and
  distinct proofs, ordering comparisons and octets,
  links, pair work including fraction charges, octets sized
  and written and reader work including hashes. Count
  through stops. Allowances are fresh for each run, even
  nested on the same accumulating meter. Document charge
  points, temporary copies and storage outside counters.

## Evidence

Derive expectations independently before calling the
producer. Read the items again at their expected addresses
and compare both result projections. Close the routes
before inspection. Check the following in committed tests.

1. Reproduce §§1–2, the two-proof changes of §8 and every
   §9 run. Check both concatenations of new items and the
   two controls for the older items. Follow every proof
   occurrence both ways. In the four-proof case show each
   route’s original contributions. Repeat deliveries,
   reverse issuers, drop a silent observation and withhold
   one component’s supporting body. Reproduce the refusals
   at their sites. Reject a broken signature as sole
   evidence even though its proof shape passes 4.16.
2. Reproduce the §10 grid and all four concatenations.
   Show the unused argument, publication, program and idle
   restriction. Include an unbound column. Also vary
   trust, byte-equal revisions under distinct names,
   a component shared by slots and both derivations of D
   in Window with and without the call. Check the order
   of z and aa, empty and prefix names, U+E000 and U+10000.
3. Produce One at Withdraw byte for byte. Check §11 and
   the unchanged §5 spans, every body and proof in its
   own role and the two paths to the same miss. Recover exactly
   the 54 distinct members using only the success and a
   test walk under 16 §4. Compare with the committed file
   without building a new file entry. Withhold the receipt
   proof at acquisition. Cover the other five lab runs
   and the three tool runs of Basis §§11–12 and W from
   signed discovery §18. Use the handoff context on One
   and §11’s three fields on Two at all three snapshots.
   Reproduce Two at Withdraw. Authorize the tool and W
   cases directly with empty context. Compare with 4.10
   on decisions, callbacks, program work, links and Basis
   for a simple read and a correction. Include an ordinary
   read reused in discovery, the two equal Loose misses
   and a source read shared across targets.
4. Check changing inputs, permission denied solely on
   level, denial in an idle call, a root crossing before
   route access, route exceptions by identity, and a
   later semantic refusal against zero new allowances.
   Test malformed context including a tuple, opaque Bytes
   and a declaration-only change. Exercise positions,
   forged and proxied handles and meters, fresh copies,
   direct imports and each changed source module loaded
   first in a fresh process.
5. Fit and cross by one both item sizes, revision and
   request counts, authorities per entry and in total,
   distinct proofs and aggregate key nodes. Use private
   lowerings for unreachable or wasteful cases. Show that
   repeated copies fit at the distinct limit. Cross in
   the last request. Spend the fraction budget exactly
   across a record and a Number Target key, then add one
   unit. Check no write or hash of the crossing item and
   reuse the meter. Check growth for long common prefixes,
   repeated proof occurrences and a long revision shared
   by many uses. Test reentry from a decision and a route.
6. For each single fault run a named test alone green,
   then red for the intended reason in a disposable copy.
   Restore saved bytes and compare. Report approximations,
   repairs and survivors.

   - Bind twice. Read a route again. Skip an idle denial.
     Ask for recordCalls. Keep evidence on refusal.
     Assemble before success. Let 4.10 issue Replay.
   - Omit an idle derived name. Include an unbound column.
     Repeat a name per slot. Merge equal coordinates.
     Order names by UTF-16. Drop an unused publication.
     Substitute an empty context. Parse a Bytes payload.
   - Use first-use order. Drop a completed miss. Drop a
     silent issuer. Use issuer for observer. Use receipt
     Ref for observation Ref. Mark a strict request false.
     Omit the second valid receipt signature. Keep duplicate
     proof bytes. Include an indexed proof. Sort proofs by
     Ref first. Lose the second occurrence of a shared proof.
     Return request zero’s evidence for all entries.
   - Substitute the program pin for the invocation digest.
     Swap the Replay digests. Count appearances against
     the distinct proof ceiling. Reset fractions at keys.
     Reset authorities per entry. Hash a crossing item.
     Accept a forged record.

Run typecheck, the full suite at four workers and all 101
claims on Node 24.0.0 and 24.14.0. Compare claim stdout
byte for byte with the pin. Follow the branch’s install,
machine and probe rules. Only typescript/src and
typescript/test may change. Keep spec, vectors, dependencies,
claim runner and earlier behavior fixed.
