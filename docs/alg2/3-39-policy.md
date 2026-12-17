# 3.39 · Can a reader run the lab policy from its pin?

**Landed in [PR #331](https://github.com/bombadil-labs/rhizomatic/pull/331) · historical brief** for [Unit 3](../../ALG2.md#unit-3).
One private TypeScript PR by Opus 5.5. Why does the same
verdict have a different witness at edition 02? At 03 did
the proof fail or did a later test reject the header?
Which instructions run for each output and where does
a missing answer first prevent it?

Run the actual [policy](../../vectors/alg2/lab/policy.cbor).
Give a reader the same way to run a different program
within these bounds. No recognition by pin, name, shape
of the lab data or fixed instruction positions.

Read [09](../../spec/alg2/09-programs.md),
[11](../../spec/alg2/11-program-bytes.md),
[21](../../spec/alg2/21-lab-authority.md),
[02 §§1 and 4](../../spec/alg2/02-assertion-bytes.md),
[05](../../spec/alg2/05-typed-bytes.md),
[04](../../spec/alg2/04-coverage.md),
[07](../../spec/alg2/07-relations.md) and
[10 §2](../../spec/alg2/10-observations.md).
Use [program bytes §§1–7](../../vectors/alg2/program-bytes.md#7-run-the-pinned-lab-policy),
[lab authority §§1–3](../../vectors/alg2/lab-authority.md),
[programs §5](../../vectors/alg2/programs.md#5-static-checks-precede-binding-and-data)
and the evidence linked there. Keep the landed contracts.

## One checked item

1. Take one Uint8Array or Buffer. Use the intrinsic extent
   even on shadowed views. Own a snapshot before parsing.
   Follow 11 §6 standalone. Frame the entire restricted item
   and check its domain first (`invalid-encoding`, no site).
   Missing, mistyped or wrong generation or profile then
   gives `unsupported` at root. Require the exact eight
   items, five section arrays and at least one output.
   Structural and typing faults give `invalid-program` at
   root or the responsible declaration as in 09 §4. Use
   section and zero-based ordinal, including on malformed
   entries. A refusal carries only its reason and applicable
   site. Hash the exact accepted bytes for the program pin.
2. Support no imports, zero or one indexed slot and zero
   or more strict read instructions at the start, with
   keys from relation parameters. Support every bounded
   index of 04 §2. After the reads accept any sequence
   of where, project and match, including absent. Use
   the expressions of 11 §2 already implemented for
   [3.5](3-5-filter-project.md) and [3.6](3-6-match.md).
   Allow a program with no instructions.
3. Stop locally with Unimplemented on a nonempty imports
   section, multiple slots, batch, later or computed reads,
   other known operations, list, set, prefix, occurrence
   and deferred scalar components. Stop at the first
   deferred declaration. A fault in an earlier declaration
   still refuses first. A local stop makes no validity
   claim about the program. In the supported
   part refuse unknown tags, illegal correction forms,
   the `all` index on an indexed slot, wrong kinds, indexes,
   modes, arities, literal pairs, field orders and result
   labels at their declarations. Never fix up a received order.
4. Check all declarations in order before binding, even
   unused ones. Keep the complete local namespace for
   case binders, including later instructions. A look
   ahead for names must preserve the earliest fault.
   Enforce distinct locals across sections. Output labels
   have their own namespace. Distinguish [parameter] from
   [earlierInstruction,"rows"]. Only relation parameters
   and earlier results supply relations. Only value
   parameters supply param. Check exact fully expanded
   types, including key, inferred read result and output
   types, without sampling any data. Both named and
   positional record types can supply relation rows.
5. Return a sealed plan. Expose fresh copies of its bytes,
   pin and ordered interface. By declaration position give
   access to the names, operations, indexes, modes, slot,
   relation operand links, value parameter references and
   result types as applicable, including output links.
   Preserve expression positions through the original
   bytes. Reuse the checked type, literal, expression and
   operation code. An internal adapter may supply earlier
   results as checked relations. Preserve both operand
   positions on a self match. Keep any internal names
   private and disjoint from caller references.

## One authorized run

1. Take the checked plan, named arguments with genuine
   Values, requested output labels, a common clock and
   one ordered array of [3.24 columns](3-24-acquire.md)
   for the sole slot. Use an empty array for no binding.
   The caller has matched the exact pin, established the
   roster and authorized execution and all flows, including
   sending the keys at every declared site, combining
   columns and reusing answers. These are premises even
   for unused declarations. No authority follows from
   successful execution.
2. For well-formed host inputs check binding in 09 §4
   order. Require a nonempty selection of distinct declared
   labels in any order. Invalid selection, excess argument
   name or columns with no slot give `invalid-binding` at
   root. Missing, repeated or mistyped arguments go to
   their parameter in declaration order. Require the same
   type even for an empty relation. A declared slot with
   no binding fails at slots[0]. Check even unused inputs
   before requests. Use the same host safeguards as
   [3.25](3-25-reuse.md) for the clock, columns, names
   and routes. With no demanded step still check all
   columns as for an empty sequence. A demanded read on
   empty keys still requires the strict route.
3. Mark backwards from the selected labels through all
   relation operands. Run precisely the marked instructions
   once each in declaration order. Use one 3.25 sequence
   of strict steps for all marked reads, including steps
   with no keys. Each uses the entire slot in order.
   Preserve joint identity, inventory, implied rows,
   exact reuse, budgets and first failure. Map a failing
   step to its original instruction ordinal. No subsequent
   requests or partial run. On sequence success use the
   [strict assembler](3-23-strict.md) per step. Run the
   checked pure operations on the actual Values, without
   rechecking syntax, re-encoding rows or rebuilding the
   program for each selection.
4. Return exactly the selected typed results in declaration
   order. Seal the run privately. Keep the plan, arguments,
   selection and step mapping. From each selected label
   reach its result by index. By instruction ordinal
   distinguish skipped from executed, recover the Value
   and its strict read and sequence step or its operation
   run. Follow each relation operand to its parameter or
   earlier result. Also identify the value arguments each
   instruction uses. Preserve the landed access to rejected
   rows, proof groups, equal contributors, completed misses,
   questions and uses, including shared entries. Inspection
   does no new execution, search over the run or callback.

## Bounds and ownership

- Use the existing byte and Value safeguards. Take array
  lengths, own entries and required fields once per
  appearance and snapshot as read. Check all host inputs
  needed for a run before invoking a route. Refuse malformed
  views, clock, columns, holes, inherited entries and forged
  or proxied handles and meters with TypeError. Reject bad
  inspection positions with RangeError. Propagate host
  exceptions. Keep nested and repeated runs independent.
- Use local ceilings of 16,777,216 program octets before
  copying, 65,536 framed items before building syntax,
  64 parameters, 64 instructions, 64 outputs, 16 initial
  reads and 128 expression levels. Bound arguments and
  selection at 128 entries each. Bound lengths before
  allocating or reading entries. Frame iteratively.
  Enforce landed type, literal, fraction, operation and
  Value limits. Bound expanded types before materializing
  them. Retain per-operation allowances, including 65,536
  expression occurrences per operation. One set of 3.25
  limits covers the sequence. ExecutionLimit is a local
  stop. Limits may only be lowered for private tests.
- Count framing and checked syntax, expanded type work,
  declarations, demand edges, marked and executed
  instructions, steps, uses, output sizes and retained
  links. Expose landed work, including expression,
  acquisition and assembly counts. Include refusals.
  Index declarations once, mark each producer once and
  keep work proportional to syntax, types, actual
  dependencies and the work of the landed operations.
  Account for any repeated type checks, temporary copies
  and storage outside counters. Avoid copying or scanning
  earlier relations just to bind them.

## Evidence for merge

1. Before running the witness independently derive the
   [§7 bytes](../../vectors/alg2/program-bytes.md#7-run-the-pinned-lab-policy),
   sites, result links and work. Rebuild the policy from
   21 §3 and compare to the file. Run the file and both
   changed programs from bytes. Reuse one checked plan
   across all three g inputs and selections. Check every
   argument, instruction and output against hand bytes.
   On O1 use the R observations at Withdraw and check
   the questions and evidence against the file. For both
   outputs expect two demands, four lookups, five
   verifications, ten candidates and 2,944 delivered octets
   per run. The four pure instructions check 14, 7, 11
   and 5 occurrences. They execute 37 in total at 01 and
   02, 21 at 03. Support alone saves five at 01. Empty q
   gives zero executions of expressions and no requests.
2. Run every [signer and body case](../../vectors/alg2/lab-authority.md#3-which-signer-which-body).
   Follow both matches for A through to the contributing
   proofs. Keep C inspectable. Give the split stores
   distinct source coordinates. Check a completed miss,
   withholding, both orders of the inconsistent reads
   in §7 and changed bindings between runs. Check all
   six §7 selections and the failure sites.
   Show the exact requests and no extra callbacks.
3. Run P and Q and the standalone variations of §§4–6
   within scope. Include wrong domain, truncation,
   nonminimal framing, wrong profile plus a bad root,
   malformed type and literal, duplicate names, a later
   local conflicting with a binder, disjoint binders,
   unselected faults, a wrong key type on empty input,
   forward and self references and competing faults.
   Show local stops on a parent, a deferred expression
   and a computed read. Run a self match, absent, a
   renamed program, a tuple row, two labels for one argument with
   no instructions, and a slot with no demanded read.
4. Check each binding fault and its order with routes
   armed to throw. Include offset, Buffer, shared and
   shadowed views, changed input and inspected copies,
   hostile getters, single reads, invalid handles and
   positions, nested calls and reused meters. Check
   exact fit and one over for instructions, reads,
   expression depth and a shared acquisition bound.
   Use lowered private bounds for bytes and framed items.
   An excessive declared length in a short truncated
   item must fail framing without a large allocation.
5. Give each fault a named small test. Run it alone green,
   then alone red on a disposable mutant. Restore from
   a saved copy and compare after each probe.
   - Hash only the interface. Check profile before framing.
     Repair field order. Accept a later binder collision.
     Skip an unused instruction check. Treat a parameter
     as a result. Accept a forward reference.
   - Skip an unused argument or slot check (probe each).
     Report arguments in caller order on failure. Execute
     every read. Drop an indirect dependency. Execute a
     shared producer twice. Return selection order.
   - Restart comparison per read. Lose one use on reuse.
     Turn withholding into a miss. Report a compressed
     step number. Skip proof demand with an empty roster.
     Lose one of two proofs. Reuse a result after rebinding.

Only typescript/src and typescript/test change. No new
dependencies, releases, live services or archive work.
Require typecheck, full private suite and 101 unchanged
claims on Node 24.0.0 and 24.14.0. Use branch install
safeguards, core dumps off, time and memory limits,
at most four workers and private scratch. Remove only
your own temporary directory. Leave general encoding
from host trees, publication, pin tables, calls, computed
reads, corrections in programs, invocation authority,
lab attribution, Basis and Replay for later work.
