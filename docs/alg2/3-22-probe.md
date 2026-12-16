# 3.22 · Who reported that the answer was available?

**Landed in [PR #314](https://github.com/bombadil-labs/rhizomatic/pull/314) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR. A reader has six signed reports and
no response rows. Can they tell which component reported
unavailability, which issuers spoke or stayed silent, and
why projecting to the three keys hides the change?

Implement the result of one [probe](../../spec/alg2/04-coverage.md#probe)
over already compared demands. Read [04 §§1–5](../../spec/alg2/04-coverage.md),
[01 §1](../../spec/alg2/01-values.md#1-types-and-comparison),
[05](../../spec/alg2/05-typed-bytes.md),
[06](../../spec/alg2/06-receipts.md),
[07 §§1 and 6](../../spec/alg2/07-relations.md),
[09 §§1–2](../../spec/alg2/09-programs.md),
[10 §2](../../spec/alg2/10-observations.md#requests-and-evidence),
[11 §3](../../spec/alg2/11-program-bytes.md#3-instructions),
[13 §2](../../spec/alg2/13-invocations.md#2-source-choices) and
[14 §2](../../spec/alg2/14-basis.md#2-the-request-table).
Use [coverage §§1–2 and 6–9](../../vectors/alg2/coverage.md),
[receipts §§1–6](../../vectors/alg2/receipts.md),
[typed bytes §§2–3](../../vectors/alg2/typed-bytes.md),
[observations §4](../../vectors/alg2/observations.md#same-answer-different-scope-or-judgment)
and [Basis §§2–3](../../vectors/alg2/basis.md#2-a-strict-read-and-a-probe).

## Assemble one report relation

1. Take the fixed index, the original key relation K as a
   checked Value, the distinct component names of one
   already flattened slot in declaration order and a genuine
   passed [3.20 comparison](3-20-demands.md) for exactly
   this operation. The caller supplies the positional
   association of names to demands, as in 3.20. It has
   established authorization, binding, observation pins,
   common clock and any batch permission. This private
   helper does no program checking or acquisition.
2. Require K to have type Set(R) for an exact key schema
   of this index, even with zero rows. Share the schema
   rules of [3.16](3-16-requests.md), including all four
   forms of incoming. A Set of bare Refs cannot stand for
   body keys. For all distinguish zero keys from a single
   empty record. Require a nonempty sequence of exact Text
   names. Keep distinct names at identical coordinates.
3. Let k be the number of keys in chapter 01 order and c
   the number of names. Demand position i × c + j must
   be a probe at the given index and exactly key i for
   component j. Require exactly k × c positions, including
   zero for empty K. Check each q against K, including
   its key type. Each component must have the same scope
   across its keys, including revision, cutoffs and at.
   The [3.21 prefix](3-21-implied.md) suffices. Never
   infer a name, trust choice or a pin from q. Document
   that the caller establishes the common clock across
   columns and assigns each report to its name. Even a
   swap for one key can go undetected at equal coordinates.
4. Emit a checked Set of named records with exactly these
   fields in order. Use the original key type on empty too.

   | Field | Type | Value |
   |---|---|---|
   | component | Text | Component name at j |
   | disposition | Text | complete or unavailable |
   | key | R | Input key at i |
   | qualification | Text | 0 gives other-profiles-observed, 1 none-observed, 2 unknown |

   Each demand gives exactly one row, including unavailable.
   Use whole-row order. A name and key identify one demand
   even when many issuers agree, or all but one stay silent.
   Agreement on a complete digest alone gives no index
   rows. No response, reader, provider or raw receipt
   argument belongs here. A refusal in 3.20 already ends
   this attempt. No partial relation can be assembled.
   With probes alone there are no rows to test in 3.21.
5. Retain the index, K, names in slot order, comparison and
   result, even on empty. For each result position provide
   direct access to its input key position, component
   position and demand position. Following that demand
   through the original comparison must recover the exact
   q and [3.18 decision](3-18-coverage.md), including
   digest or null, all pins, receipts, silence and proofs.
   Keep the ordinary relation usable by [project](3-5-filter-project.md)
   and other checked operations. A row position only makes
   sense together with its run.

## Private inputs and work

- Misuse of this assembly interface throws TypeError.
  Check genuine handles and meter first, then index and
  key schema, then the name array, then the product limit,
  count and positions in that order. Reject malformed
  Text, holes and duplicate names. Read the length and
  each caller entry once, in sequence. Check uniqueness
  after reading the names. Preserve host exceptions. Bad
  result positions throw RangeError. Inspection gives
  independent copies or immutable handles. Do not expose
  private states, constructor privileges or live arrays.
- Apply the 3.20 ceiling of 1,024 to c before reading
  names, and to k × c before any allocation by that
  product. Exceeding either throws ExecutionLimit with
  no run. These are local limits. For k × c in range
  but unequal to the supplied count, throw TypeError.
  A shorter sequence cannot turn a missing decision into
  a covered absence. Do not allocate based on a forged
  length. Count the work on input Text, including long
  equal prefixes. Keep names as immutable strings.
- Sort name ordinals once in chapter 01 Text order.
  For each component visit the increasing key positions
  with complete first, then those with unavailable.
  A stable partition or two passes suffice. Qualification
  never breaks a tie. Equivalent bounded work is fine.
  Use O(c log(c+1)) whole name comparisons, O(k × c)
  checks and emissions after ordering names, and O(c + k × c)
  extra positions. No search of all keys per demand or
  repeated scans for a result link. Avoid hashing arbitrary
  caller strings or sorting all output rows on long names.
- Use checked keys directly. No new fraction validation,
  decoding, proof checks, hashes or lookups. Keep existing
  Number comparison limits. Do not turn a host stop into a
  decision. Avoid copying observations, receipts, proofs
  or coordinates per field. Bound work on q by the supplied
  request octets plus key comparisons. Use private access
  to checked data where needed. Keep existing APIs and
  counter meanings. No unchecked way to manufacture a
  Value or a successful run.
- Use the existing combined limit of 65,536 nodes. For
  key type size d and key payload sizes p(i), charge
  d + 6 + c × Σ(4 + p(i)) including the Set payload.
  Each key type and payload has at most five nodes, so
  even 1,024 reports fit in 9,227. Preserve correct sizes
  on reuse. Serialization has its own byte ceiling. Report
  retained storage, name comparisons, key checks, result
  nodes and costs outside counters, including inspection
  and repeated Text in a serialized result.

## Evidence for merge

1. Derive all 13 lengths and hashes in
   [coverage §9](../../vectors/alg2/coverage.md#9-which-component-reported-availability)
   independently. Use real pins and author proofs through
   3.20. For Withdraw use the six signed reports in the
   withdrawal file. No strict responses. Require six
   demands, 12 lookups, 12 verifications, 24 candidates,
   6,072 charged octets and zero response decodes. Keep
   these counts fixed during assembly. Require 51 nodes
   in the result. Check every link and commitment. Reverse
   the slot and permute the input keys including a repeat.
   Change the dispositions as in the cases and follow each
   projection through its contributors to every pin.
2. Compare P alone, P with SJ and P with PJ, then T alone.
   Preserve established silence. Withhold the observation
   proof for 17 and test S2 alone. Require 3.20 to fail.
   Show that a complete report needs neither the actual
   empty answer nor any nonempty one. Repeat with two
   names at the same q, both agreeing and disagreeing on
   disposition. Change only the complete commitment and
   inspect the evidence behind identical report bytes.
   Exercise all three qualifications. Show a conflicting
   qualification for the same inventory fails in 3.20.
3. Check each index and each incoming shape with empty
   and nonempty K. Check exact schemas. Use role and
   explicit None versus omitted context. Include a Number
   key in Target and keys ordered differently from their
   wire bytes. Ask separately with only the denominator
   changed and require a key mismatch. Accept the empty
   Text as a component name. Require UTF-8 order, including
   U+E000 before U+10000, distinct composed and decomposed
   names and a literal leading U+FEFF. Reuse the result
   and one row inside a constructor with the same node
   costs as equal rebuilt values.
4. Reject forged handles, invalid index and key types,
   duplicate names, unpaired surrogates, an empty slot,
   a missing or extra position, a strict entry, a wrong
   index with the same key schema, a key of another legal
   incoming shape, swapped unequal keys and a changed scope
   midway through a column. Vary the revision alone and
   a redundant cutoff alone. Test single reads, hostile
   array methods, mutated copies and bindings, repeated
   calls on one meter and bad positions. Arm every lookup
   to throw after comparison. No second lookup may occur.
5. Check 1,024 distinct names on empty K and stop before
   any entry at 1,025. Use 32 distinct keys and 32 names
   with a passed empty comparison. The product fits and
   the count mismatch throws TypeError. Add one key and
   require ExecutionLimit before the mismatch. Assemble
   at least 128 signed positions on a smaller rectangle.
   Bound ordering and key checks by counters or probes.
   For a single incoming key use Target(Number) with
   numerator X(512) and denominator X(1024)+1, where
   X(w) = 256^(w−1). With one speaking issuer its two
   coverage bodies spend exactly 1,048,576 fraction units
   in 3.20. Make K and q on separate meters first. Assembly
   on the spent comparison meter must still pass.
6. Demonstrate small named failures for dropping unavailable,
   using slot order, sorting key before disposition, merging
   distinct names at equal q, exchanging two qualifications,
   taking the inverse demand permutation, losing one link
   from a projected key to its demands, accepting a swapped key,
   ignoring a changed cutoff, accepting strict entries and
   revalidating the wide fraction. Each selected test must
   pass alone on the original before it fails alone on its
   mutant. Use a disposable copy, restore from a saved copy
   and compare after each. Keep inputs small and safe even
   with guards removed. Use core dumps off, time and heap
   limits and at most four workers. Run the private check
   and unchanged 101 claims on Node 24.0.0 and 24.14.0.
   Follow the branch npm safeguards.

Only typescript/src and typescript/test change. A dedicated
helper is fine. Reuse the hand fixtures. No new dependency,
network service, archive, other witness or live account.
Defer checking program instructions, binding and flattening
slots, acquisition, strict union assembly, recursive closure,
refusal sites, cross-instruction reuse, Basis and Replay.
