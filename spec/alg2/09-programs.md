# 09 · Programs, calls and authority

**Accepted · Generation 2, profile preview.1.** A reader publishes a
rule that identifies findings needing review. A colleague adds a second output restricted
to findings confirmed as published. A package may answer the original question yet lack
the evidence for the new one. Which parts of the fork have to be checked? Which run?

This chapter defines the abstract executable input to an evaluation, including its static
checks, calls, demand and refusal sites. [Worked programs](../../vectors/alg2/programs.md)
use symbolic pins and abbreviated expressions. The exact syntax bytes, publication records,
identity digests and explanation encoding remain separate contracts. No surface notation
in these examples is executable by itself.

## 1. What can run

An invocation supplies one root program, a finite table of pinned programs, typed arguments,
a read context and a nonempty selection of named outputs. It specifies the observation
requested and whether the caller permits batch evaluation. All executable material is fixed
before any source instruction. The caller chooses the root and authorizes use of the exact
closure. An assertion carrying a program grants no such permission. Resolving a mutable
name, finding publications and deciding whose rule to use are prior, separately recorded
decisions. An evaluation cannot replace any of those inputs by looking up a newer program.

A program consists of a generation and profile followed by these ordered sections. Each
section is a finite sequence. A declaration has one local name, a nonempty Text compared
exactly under [chapter 01](01-values.md#1-types-and-comparison).

| Section | Declaration |
|---|---|
| parameters | Kind value or relation and exact type. A relation has type Set(R) for a record R. |
| slots | A source input, with access mode indexed or batch. |
| imports | An exact program pin and its expected interface. |
| instructions | One operation and all its operands. |
| outputs | One relation operand and its exact declared type. Require at least one output. |

Parameters, slots, imports and instructions have distinct names in a single local namespace.
An output label is in a separate namespace and must be unique among outputs. Two labels may
export the same operand. Field names, result labels and names in another program never bind
local variables. Expression binders must avoid shadowing any local declaration or enclosing binder under
[chapter 07](07-relations.md#1-relations-and-expressions).
A program's interface is the ordered parameter, slot and output declarations including
names, kinds, modes and types, excluding the operands behind output labels.

A pin identifies the exact program content, including generation, profile, ordered declarations,
typed constants, names and the import pins and interfaces in that program. Check the expected
interface by exact equality. Every transitive dependency is thereby fixed. Two publications
can carry the same program. Retain the publication choices and authorization separately in
the invocation. A change of publisher can matter to a reader even with identical instructions.
An interface-compatible replacement with a different pin requires a new importing program.
Continue that change through the affected import chain. Other programs can still be shared.

A policy is a program used for its declared decision outputs. It has the same binding rules
as any other program. A correction rule is the bounded test inside a specific correct
instruction. Publish the program containing that instruction to share or fork its decisions.
A mapping supplied as evidence or a relation can change the rows, keys and roles computed
by a program. A row, including one containing program bytes, never introduces a new operation,
import, slot or call.

## 2. Operands and results

A relation operand selects a relation parameter or one result of an earlier instruction
in the same program. Output declarations can select from the entire instruction sequence.
A forward reference, including a self-reference, is invalid. A value argument is a
[chapter 07 expression](07-relations.md#1-relations-and-expressions) without a current row.
It can use value parameters. Use relation arguments for computed rows, even for a singleton.
Neither kind implicitly converts to the other.

| Operation | Static contract | Result labels |
|---|---|---|
| values, where, project, union, expand, match, join, attach, summarize, walk | [Chapter 07](07-relations.md) | rows |
| read, probe | Slot, fixed index and relation of exact keys under [chapter 04](04-coverage.md#2-the-exact-question) | rows |
| discover | [Chapter 08 §2](08-discovery.md#2-discovers-k-roles-mode) | rows |
| correct | [Chapter 08 §§3–6](08-discovery.md#3-correctd-s-roles-h-p-rule) | survivors, causes, decisions |
| call | One local import with complete arguments, slot assignments and selected outputs under §3 | Selected output labels of that import |

These are all operations. Fix each index, key schema, operator, role operand, result
selection and source slot reference statically. The rows of a role operand may be computed.
Check the full signature of each instruction, including every earlier relation referenced
inside a correction rule. Enforce the chapter 08 distinction between a field on the pair
and the same name on an earlier row. All result types must be determined before reading data.

Only a batch slot can use the all index, including for probe. An indexed slot can never
supply a batch slot of a child. A batch slot can supply an indexed one, which loses batch
access for that call and its descendants through that slot. Other indexes still use the
bounded access rules. Batch permission never licenses a fallback scan on an indexed request.

## 3. Calls

A call supplies exactly one argument per imported parameter by name, using the required
kind and type. It maps every child slot by name to one declared caller slot. That slot can
already be a union. It chooses a nonempty set of distinct declared child output labels.
An omitted, duplicate or extra assignment, a kind or type mismatch, an unknown label or a
slot outside the caller's declarations gives `invalid-program`. Imported programs cannot
capture names from a parent. Calls are per instruction, never implicit per row.

The caller's read context binds root slots and can restrict each slot passed at a specific
call path. By default pass the mapped binding unchanged. A restriction can select a nonempty
subsequence of its flattened components and narrow individual scopes as in
[chapter 04 §1](04-coverage.md#1-what-the-caller-fixes). Each retained component must derive
from the corresponding parent component. Preserve the source authority, revision and coverage
trust choices for the retained authority boundary. Give a narrowed component a distinct name
and its own requests and observations. Record the parent and child bindings. The caller must
establish permission for each resulting binding and combination. An unestablished restriction
cannot count as a narrowing. The entire invocation shares one time mode and effective time.
No call rebinds a component name to a different meaning. Attribute a conflict to the later
slot in binding order.

Slot restrictions limit source requests. Arguments are also explicit disclosures to the child.
Narrowing a slot cannot redact an argument computed earlier from broader evidence. The context
must authorize the argument flows and the keys sent to each source at their declared sites
before execution, without testing the values of future query results. If that cannot be
established, reject the binding. A denied key flow belongs to its source instruction.
No program conveys permission to publish an output or its basis. A host cannot silently remove evidence or
substitute a less privileged binding to make an unauthorized invocation succeed.

## 4. Validation, binding and sites

A refusal is one reason and one logical site. A site is a path of section and zero-based
ordinal pairs ending at the responsible declaration, or the program root for a fault of
the program as a whole. The outer root is the empty path. An imported program is prefixed
by its import declaration during static checks. A child instance is prefixed by its call
instruction during binding and execution. Use declaration positions, never source file offsets,
host iteration order or the first key that happened to fail.

Use the phases below in order. Within a phase choose the first fault in declaration order
under §1, visiting the root before its declarations. Visit a nested program at the corresponding
import or call before the next sibling, with the enclosing declaration first. A fault internal
to an expression, rule, operand, assignment or result selection belongs to its enclosing
declaration. A duplicate name is faulty at the later declaration. Missing sections or an empty
output section belong to that program's root.

1. **Profile.** Require integer 2 and Text "preview.1" on every supplied reachable program,
   including unused imports. Otherwise refuse `unsupported`. Visit imports in order, descending
   only through supported programs. Skip missing, mismatched or nonunique resolutions and
   already visited pins in this pass.
   A supplied unsupported program at its own exact pin is reachable even if its interface
   differs from the declared one.
   Use only the supplied material structurally referenced from the root. Unrelated entries
   in a package cannot affect validation.
2. **Structure.** Refuse `invalid-program` for a violation of the static program rules of
   §§1–3 or chapters 04, 07 and 08. Check the caller's actual inputs and authority only in phase 3.
   A missing, nonunique or mismatched program for a required pin
   fails at that import, or the root for the root pin. Equal copies count once. Unequal entries
   supplied under a required pin make it nonunique even if one matches. Apply this rule in
   both passes. A missing import declaration referenced by a call fails at the call. Check each import's interface
   at the import. An import naming a program on the active import path fails at that closing
   import. Otherwise check each shared body once at its first visit. Check **all** declarations,
   including unused imports, calls, instructions, tests and branches. No program lookup
   against a source is allowed during validation.
3. **Binding.** Refuse `invalid-binding` for an invalid invocation. Require authorization to
   run the pinned material, a valid selection of root outputs, exact named root arguments
   and bindings for every declared root slot. Require batch permission for a batch root slot.
   Validate [source bindings](04-coverage.md#1-what-the-caller-fixes) and call restrictions,
   including unused declarations. Check argument and key flows at every declared site of
   the root and every call instance, even when the selection does not demand the site.
   An invalid selection, excess argument or slot, unrecognized call path or missing execution
   authorization belongs to the root. A context fault belongs to the root only if it affects
   the invocation as a whole, such as a missing or invalid time mode.
   A restriction at a valid call path naming no corresponding slot belongs to that call.
   Missing, duplicate or mistyped root arguments belong to their parameter. Missing, duplicate,
   unauthorized or incompatible slot bindings belong to their slot, including in a child.
   This includes an undefined component or union, a cyclic union, a component of another
   profile, an attempted time override at a call or a conflicting component name.
   A denied argument flow at a call belongs to that call. This phase validates authority
   and input shape without demanding coverage or looking at computed rows.
4. **Execution.** Process demanded instructions as in §5. Stop at the first failing instruction
   in that order. At one instruction give precedence to `identity-conflict`, then `incomplete`,
   then `ambiguous`, then `cycle`, applying the closure rules of chapter 08 before deciding.
   A child refusal retains its full path. No partial output accompanies a refusal.

These phases start with abstract programs and bindings. Byte framing and admission of
publication evidence precede them. Failure to supply a required executable pin differs from
omission of a demanded **data** response. The latter is judged at the read. Host resource
failure, cancellation or a lack of indexed access provides no semantic outcome.

## 5. What runs

Mark the relation operands of the selected root outputs. Trace backwards through earlier
instructions to obtain precisely the demanded instructions of this instance.

- A needed result demands its producing instruction once, with all its operands. Demand all
  earlier relations used in any rule test. A demanded correct computes all three results.
  A relation parameter terminates this backwards step.
- A needed result of a call demands **all** its argument operands in the parent and **all**
  outputs explicitly selected by that call in the child. A parent that uses just one of those
  results still made the full selection at that call site. To ask for fewer, narrow the
  selection in the call itself. Other declared child outputs introduce no demand.
- No instruction is demanded solely by a declaration, a shared import or an unselected output.
  No slot initiates a request merely by being bound. Empty key relations issue no requests.
  Output selection is a set. Returning the selected relations uses their declaration order.

Run the marked instructions in declaration order in each instance. Evaluate a call in place
with the supplied arguments and bindings, recursively using the child's order. Every instance
participates in the same consistency checks against earlier observations under chapter 04,
including calls to the same program. Neither validation sharing nor a cache can erase a call
site, an argument dependency, a completed miss or a contradiction. Equal answers at two sites
do not imply equal authority or evidence.

On success return exactly the requested named typed relations. For the basis retain the pinned
programs, choices of publications, call sites, argument and slot mappings, selections, demanded
instructions, result links and logical dependencies specified in chapters 04, 07 and 08.
A caller selecting only the answer can forgo materializing the basis. Neither the execution
order nor the answer changes with that choice.

## 6. Bounds

The typed program and its import graph are finite and acyclic. Induct in instruction order,
substituting calls in place. Earlier operands have unique types and, when demanded, unique
results or a prior refusal. A call descends in the finite import graph. The other operations
terminate on finite inputs by chapters 04, 07 and 08. Only the first demanded failure in
the prescribed order is observable. A host may choose another physical plan only if it
preserves that outcome and every dependency promised to the observer.

Charge the supplied closure, all validation and binding work, expanded types, instance paths,
arguments, logical requests, result sizes and the work of each instruction. Even a small
acyclic graph can give exponentially many call instances. A chain of programs each calling
the next twice to supply both sides of a union can double the instance count at every level
while leaving one output row. Shared computation is allowed. Bound expansion and charge every
required site and dependency. No check needs to scan unrelated holdings.
