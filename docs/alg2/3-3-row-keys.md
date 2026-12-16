# 3.3 · Can a reader write the key test once?

**Landed in [PR #295](https://github.com/bombadil-labs/rhizomatic/pull/295) · historical brief** of [Unit 3](../../ALG2.md#unit-3). One private TypeScript
PR. Check a reader’s expression against a tool’s schema without
seeing any rows. Run it on different rows and with different
sets of mapping keys. Use [the six decisions](../../vectors/alg2/relations.md#9-build-a-mapping-key-from-a-different-schema)
as the reader test. The witness must know nothing about tickets.

Use [07 §1](../../spec/alg2/07-relations.md#1-relations-and-expressions)
for typing, [01 §1](../../spec/alg2/01-values.md#1-types-and-comparison)
for equality, [09 §§1–4](../../spec/alg2/09-programs.md) for names,
kinds and the distinction between structure and binding, and
[11 §2](../../spec/alg2/11-program-bytes.md#2-expressions) for forms.
Check one expression in memory. This is a subset of the grammar,
with no program pin, byte parser, invocation or source.

## Check, then run

1. Check an expression given an optional current record type and
   a sequence of parameter declarations (name, kind, type). Use
   3.1 types. Names are distinct nonempty Text. A relation requires
   Set(R) for a record R. Check every declaration even if unused.
   Return a reusable checked expression with an inspectable result
   type, or `invalid-program` without a plan. No example argument
   or row is needed. Check every arm, even with a constant condition.
2. Run a checked expression with checked 3.1 Values for the current
   row when declared and every parameter by name. Require exactly
   those bindings, each once, with the entire declared type. Check
   unused bindings too. Return `invalid-binding` on a mismatch before
   executing the expression. A missing set never means empty.
   A success returns one checked Value of the inferred type.
   Give the tests access to the counters for each phase.
3. Keep the checked expression independent of caller storage.
   Changing syntax, declarations, inspected types or argument lists
   after a call cannot affect its results. Never execute a caller
   callback as an expression. Keep unchecked constructors and live
   byte storage private. Forged checked handles are API misuse
   (TypeError). Unexpected host errors propagate.

## Expression subset

Use chapter 11 arrays with exact tags and arities. Replace only
the literal pair by a checked Value. Selectors are Text or
nonnegative safe integer positions. Accept these forms only
through this private interface.

- `literal`, `row`, `param`. A row needs a current record. Only
  value parameters can appear as expressions. An unknown reference,
  a relation parameter or an attempted read gives `invalid-program`.
- `record`, `tuple`, `field` on records and tuples. Record entries
  are [name, expression] in strict Text order. Allow the empty
  name and empty record. Require a nonempty tuple. Resolve each
  selector against the declared type while checking. Keep zero
  distinct from "0". No access through Option or Target.
- `eq`, `ne`, `lt`, `le`, `gt`, `ge`, `member`. Use the landed
  exact order, whole types and binary membership, including
  for nested keys. A type error here is `invalid-program`.
- `not`, `and`, `or`, `if`. Require Bool for logical operands
  and conditions. Require identical arm types. Evaluate only the
  chosen arm of `if`. For this witness evaluate left before right
  and short-circuit conjunction and disjunction.

Reject malformed trees within this subset, including cycles.
Shared subexpressions are legal. Other chapter 07 forms, including
scalar component access, are outside this interface. Throw
Unimplemented for a deferred expression tag or a valid deferred
component selector. Checking this subset says nothing about
the validity of a whole program.

## Work and local limits

- Check a tree once. Resolve names to positions once. Use sorted
  names or another bounded lookup without string-content hash
  tables. Avoid scanning every declaration per reference. Charge
  type checking and Text work. A run may check supplied types
  but must not walk a set to bind it, copy a whole row to take a
  field, or rebuild checked subvalues through inspection, decoding
  or reduction. Reuse immutable parts.
- Allow 128 expression levels (root at one) and 65,536 expression
  occurrences per check, counting shared inputs per appearance.
  Each tagged expression counts once. Argument lists, selectors
  and field names add no expression nodes. Bound supplied counts
  before allocating from them. Give the current record type and
  all parameter declarations in one check a single shared allowance
  of 65,536 expanded type nodes, counted per appearance. Apply
  the 128-level limit to each. Stop before expanding past the
  allowance. Inferred types and constructed results keep their
  own 3.1 limits.
- Apply [3.1](3-1-typed-keys.md#one-order-and-bounded-work) limits
  to each type and constructed result. Check expanded type size
  and depth even in an unchosen arm. For a constructed result
  count its type and payload together, including every repeated
  subtree. Check before expanding shared structure. Keep the
  Number comparison guard. A host stop throws ExecutionLimit
  without a semantic result. No aggregate byte limit here.
- Report checked and executed expression counts separately,
  type and comparison work, expanded sizes, lookup costs and
  unmetered work. Preserve existing APIs and counters.

## Evidence for merge

1. Use the actual [127 and 63 octets](../../vectors/alg2/typed-bytes.md#7-whole-mapping-keys)
   with the same checked expression. Check every decision and
   static failure in §9, the extracted key and both result types.
   Count 12 checked occurrences for the membership test (the
   member, record and parameter plus 3 + 3 + 3 field and row
   occurrences). The decision checks 17 occurrences. A hit
   runs 16 and a miss runs 14.
   Permute declarations and supplied record fields independently.
   Check [§8’s roster](../../vectors/alg2/relations.md#same-data-different-parameter-declarations)
   as a value and as a relation for membership only.
2. Cover each form, including all six comparisons for less, equal
   and greater. Check distinct Target and scalar types, two empty
   sets of different types, nested sets, exact rationals, "" and
   `__proto__` field names, tuple positions 2 and 10, a missing
   field, duplicate and descending fields, and a bad last operand.
   Check missing, duplicate, extra and mistyped bindings including
   an unused parameter. Include missing, mistyped and extra
   current rows. Accept a relation of tuples and reject a scalar
   row type. Test mutation after checking and after running,
   forged handles, cycles and host error propagation.
3. With y = 2^8192, let E compare y/1 and 1/y for equality.
   Running E stops. A bad binding wins over that stop.
   `if(true, false, E)` and `and(false, E)` give false.
   `or(true, E)` gives true. Reverse each condition or first
   operand and require a stop.
   With 4,096 ordered Time elements a membership run needs at most
   14 element comparisons and no set traversal. Show repeated runs
   do no new expression checking.
4. Check 127 and 128 nested negations of a Bool. Starting
   at true, form `and(E,E)` fifteen times with shared inputs.
   The tree has 65,535 occurrences. One outer negation fits,
   two stop. For a row `{flags List(Bool)}`, construct the
   tuple (row,row). With 32,762 flags the result has 7 type nodes
   and 65,529 payload nodes. One more flag stops. For a record
   type of 256 Bool fields, a tuple of 256 references to the row
   needs 65,793 type nodes. Stop while checking, before any row
   is supplied.

   With no current row, 256 value parameters that share one tuple
   type of 255 Bool fields use exactly 65,536 type nodes and pass.
   Adding one Bool parameter, or an empty-record current row,
   gives `ExecutionLimit`. Use distinct names and a literal true
   expression so all the parameters are unused.
5. Show named failures for accepting a relation as a value,
   ignoring the unchosen arm during checking, evaluating it at
   run time and using a linear membership search. Use disposable
   copies, timeouts, a bounded Node heap and at most four workers.
   Follow the branch npm safeguards. Run the private check and
   unchanged 101 claim cases on Node 24.0.0 and 24.14.0.

Change only `typescript/src` and `typescript/test`. No new
dependency, command, relation instruction, program codec, source
read, file or AT dispatch, trial or archive work.
