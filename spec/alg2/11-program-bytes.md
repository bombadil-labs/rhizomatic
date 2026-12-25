# 11 · Program bytes, pins and publications

**Accepted · Generation 2, profile preview.1.** A reader receives a
published policy and a second program that imports it. Which bytes identify the policy?
Which bytes must change when the reader forks it? The [examples](../../vectors/alg2/program-bytes.md)
follow one edit through both pins and distinguish the signed publication from its payload.

This is the complete syntax for [chapter 09 programs](09-programs.md) in this profile.
It covers individual executable items and their resolution under supplied pins. Invocation
arguments, source bindings, observations and transport packages are separate inputs.

## 1. One program

Use [chapter 02 §1](02-assertion-bytes.md#1-byte-vocabulary) throughout. Each diagram gives
an exact CBOR array. Quoted words stand for literal Text, other names for one item each.
A sequence is one array of zero or more items unless restricted below. Every operation tag
is exact, case-sensitive Text. No aliases, optional trailing fields or implicit operands.

    ["rhizomatic.program", 2, "preview.1", parameters, slots, imports, instructions, outputs]

The last five items are sequences in declaration order. Their entries are

| Section | Entry |
|---|---|
| parameters | [name, kind, type] |
| slots | [name, mode] |
| imports | [name, pin, interface] |
| instructions | [name, operation] |
| outputs | [name, type, relation] |

Names here and references to them are nonempty Text. Kind is "value" or "relation".
Mode is "indexed" or "batch". Type is a fully expanded [chapter 05 type item](05-typed-bytes.md#2-schema-and-payload).
For a relation use the entire Set type, including on outputs. A pin is a Bstr of 32 octets.
An interface is [parameters, slots, ports] using the imported program's parameter and slot
sections and the sequence of [name, type] from its outputs, all in their declared order.
The caller writes the expected interface into the import. No imported body is inlined.
An expected interface must itself satisfy the declaration rules for these sections. Require
exact entry forms, valid kinds, modes and types, distinct names across parameters and slots,
distinct port labels and at least one port. A violation belongs to the import, even in a
standalone check.

A relation operand is [parameterName] for a relation parameter or [instructionName, resultLabel]
for one result of an earlier instruction. Use the exact result labels in chapter 09 §2,
including "rows" even when it is the sole result. A declaration's own name is never a default
result label. A source operand is the local slot name as a single Text item.

**Program pin.** Hash the complete program item once with SHA-256 as in chapter 02 §3.
Use the 32 raw digest octets. The literal domain, generation and profile are inside this
digest. The pin is independent of author, signature and carrier. It binds all declarations,
including unused ones. A hash can locate bytes before validation. It cannot make them valid.

## 2. Expressions

Each expression is one array. In the tables E, F, G and predicate positions are expressions,
and T is a type item. Apply the typing and evaluation rules of [chapter 07](07-relations.md).
Use one representation for access to record fields and scalar components. A selector is
a Text field name or a nonnegative integer tuple position. Empty Text is legal for a record
field. Scalar components have the exact Text names media, octets, scheme, locator, version,
ref and position under their respective types.

| Expression | Meaning |
|---|---|
| ["literal", pair] | One embedded [type, payload] from chapter 05 |
| ["param", name] | Value parameter |
| ["row"] | Whole current row |
| ["local", name] | Value bound by an enclosing option case |
| ["record", fields] | Sequence of [fieldName, E] in strictly increasing chapter 01 Text order |
| ["tuple", items] | Nonempty sequence of expressions in positional order |
| ["field", E, selector] | Select the given field or component of E |
| ["list", T, items] | List constructor, items a sequence of expressions of type T |
| ["set", T, items] | Set constructor with the same input form |
| ["inject", tag, E] | Inject a payload into Target |
| ["is", tag, E] | Test the variant of a Target |
| ["extract", tag, E] | Extract a Target variant as an Option |
| ["none", T] | None of T |
| ["some", E] | Some of E |
| ["case", E, F, name, G] | Inspect E, F on None, bind name to the payload in G on Some |
| ["if", E, F, G] | F when E is true, G otherwise |
| ["not", E] | Boolean negation |
| [binary, E, F] | One operation from the table below with left operand E and right operand F |

Tag is the integer variant code 0 through 9 in [chapter 02 §2](02-assertion-bytes.md#2-one-assertion).
The empty tuple constructor uses ["record", []]. Names introduced by case are nonempty Text.
A binder must differ from every parameter, slot, import and instruction name of its program,
including later ones, and from every binder whose Some arm encloses it, even across a §4 form.
Disjoint arms, expressions and rule tests may reuse a name. A violation belongs to the
instruction containing the binder.

Preserve expression order and repeats in both collection constructors. A literal set's
**payload** has the strict element order of chapter 05. A set constructor contains executable
expressions whose results coalesce during evaluation. They have distinct syntactic positions.

| Binary tag | Meaning in tag order |
|---|---|
| "and", "or" | Conjunction, disjunction |
| "eq", "ne", "lt", "le", "gt", "ge" | Equal, unequal, less, less or equal, greater, greater or equal |
| "member", "prefix" | E belongs to set F, Text E has prefix F |
| "occurrence" | Form an optional Occurrence from Ref E and Number F |
| "add", "sub", "mul", "div" | Exact arithmetic. Sub also covers Time minus Time |

A literal, a constructor and an expression evaluating to the same value can be distinct
programs. No constant folding, binder renaming, algebraic simplification or dead code
elimination is part of encoding. Within an expression tree use the sequence of zero-based
array indexes from its root to identify a subexpression, counting tags and nested arrays.
Identify the root itself by the array path from the instruction's operation item.

## 3. Instructions

A, B, K, D and roles are relation operands. S, H and P are source operands. Expression
positions use §2. Key expressions E and F in the binary relational operations see A and B
respectively. The tables give the operation item inside the instruction declaration.

| Operation item | Additional constraints |
|---|---|
| ["values", R, rows] | R is the record type item alone. Rows is a sequence of expressions of type R with no current row. |
| ["where", A, E] | Bool predicate |
| ["project", A, E] | Record result |
| ["expand", A, E] | Option, Set or List result |
| ["union", A, B] | Identical row types |
| ["match", A, B, E, F, mode] | Mode "present" or "absent" |
| ["join", A, B, E, F] | Equal key types |
| ["attach", A, B, E, F] | Equal key types |
| ["summarize", K, A, E, reducers] | E groups rows of A |
| ["walk", K, A] | A supplies edges |
| ["read", S, index, K] | Use the exact index key schema |
| ["probe", S, index, K] | Same keys as read |
| ["discover", S, K, roles, mode] | Mode "whole" or "whole-and-parts" |
| ["correct", D, S, roles, H, P, rule] | See §4 |
| ["call", importName, arguments, sources, selected] | See below |

Index is one of "body", "pointers", "incoming", "location", "author", "proof", "all".
The type of K fixes all constraint fields. No index key is inferred from the first actual row.

Reducers is a sequence of [fieldName, reducer] in declaration order. Use Text names,
possibly empty, distinct and excluding "key". Each reducer is one of the following items.

    ["count"]         ["collect", E]       ["list", E, order]
    ["first", order]  ["sum", E]           ["mean", E]

Order is a sequence of [E, direction] with direction "asc" or "desc". Every expression
here sees one row of A. Chapter 07 appends its whole-row comparison during evaluation.
Never append an extra order term during serialization.

For a call use the local import name. Arguments is a sequence of [name, kind, argument]
in the imported parameter order. Use the exact name and kind of each formal. A value argument
is an expression with no current row. A relation argument is a relation operand. Sources is
a sequence of [childSlotName, callerSlotName] in imported slot order. Selected is a nonempty
sequence of distinct child output labels, a subsequence of the imported port order.
Bindings and selections are by name. These orders give their unique spelling.

## 4. Correction rules

A rule is [tests, fallback]. Tests is a sequence of [E, disposition] in decision order.
Fallback and every disposition are one of "ignore", "dispute" and "suppress". Each E is
a Bool expression on the pair record, with these four additional forms from
[chapter 08 §4](08-discovery.md#4-one-decision-per-pair).

| Form | Current row inside its arguments |
|---|---|
| ["matching", predicate] | Predicate on (pair,p) |
| ["pointer", predicate] | Predicate on (pair,p) |
| ["exists", A, E, F, predicate] | E on pair, F on a row of A, predicate on (pair,g) |
| ["correlate", A, E, F, predicate] | E on (pair,p), F on a row of A, predicate on (pair,p,g) |

The records in parentheses use those literal Text field names. A is an earlier relation
operand. E and F are equal-typed keys in the last two forms. No argument expression here
can contain any of these four forms or capture an option binder from outside the form.
The four forms can occur wherever a test admits a Bool expression subject to these limits.
The two single-predicate forms differ in their pointer domains as specified in chapter 08.

Resolve the pair's type before ordinary expression checking. Start with source and target.
Collect explicit field selections directly on ["row"] where that row is the pair, and on
["field", ["row"], "pair"] where the row is one of the environments containing the pair.
For each such selection of sourceHeader, targetHeader, sourceSigners or targetSigners include
that field in the pair type throughout the rule. No other field is added. Inspect all tests
and all branches. An access on an earlier row or a separately constructed record cannot add
an endpoint. A use of the whole pair sees exactly this fixed type. An indirect expression
requiring a field absent from that type is ill-typed. No demand depends on type inference
through aliases, evaluation order or runtime values.

## 5. Publication

Publish a program through a [chapter 02 assertion](02-assertion-bytes.md). Exactly one
pointer in the body must have the role "rhizomatic.program". Require that pointer to have
no context and a Bytes target with media "application/cbor". Put the complete program
encoding in its contents. Other roles, including ordinary occasion or attribution pointers, and the
body's ordinary optional times are permitted. No extra wrapper or metadata inside the
program item is permitted. Verify a claim of authorship under [chapter 03](03-proofs.md)
over the assertion, which commits to the program bytes. Never use the program pin as the
assertion Ref in a signing input.

Admission of a selected publication precedes evaluation. Accept the assertion under chapter 02
with the expected Ref, preserving its refusal. Then require the designated pointer shape and
equality of the SHA-256 digest of its contents with the expected pin. A failure of either gives
`invalid-publication`, with no evaluation and no site. Admission does not parse the contents.
Section 6 alone decides whether they are a supported, valid program.

An additional ordinary pointer can change the publication Ref while leaving the program pin
unchanged. An assertion rejected as a publication can remain valid ordinary data. No other
pointer supplies instructions, grants authority or silently fills an import. A caller can
explicitly supply an unpublished program under its pin.

To make a publication findable by pin through the [chapter 04 `incoming` index](04-coverage.md#2-the-exact-question)
without a scan, emit contextless pointers in order: `"rhizomatic.program"` (`application/cbor`),
`"rhizomatic.program.pin"` (Bytes `"application/octet-stream"`, 32-octet pin), and when published
from [chapter 22 declarations](22-program-assertions.md), `"rhizomatic.program.entity"`
(`Entity(P)`). A canonical publication has no authored time (`authored`, `lower` and `upper` are
null). The standing publications of a pin at a revision are the output of the fixed lookup program
(pin `6d27e9a167ad2154b26ed4717a80dbe309858114cc42c4ad27aa1572f49143f7`) in history mode: an
assertion withdrawn (`negates`) by an accepted publisher at that revision is not a candidate, so a
reader needing a fixed answer names a revision. More than one standing publication of a pin is a
refusal unless the caller chooses by Ref; apply the choice before admission, and refuse if the
chosen or sole candidate fails admission.

## 6. Acceptance and cost

For one standalone program item apply these checks in order.

1. Apply the [chapter 02 limits](02-assertion-bytes.md#4-acceptance-and-cost). Require one
   complete restricted CBOR item consuming the input, an array with the literal program
   domain first. Otherwise report `invalid-encoding`.
2. Require the next two items to be integer 2 and Text "preview.1". Missing, mistyped or
   different values give `unsupported`.
3. Require the exact array arities, forms, spelling, type items, literals and orders above.
   A violation is `invalid-program`. Apply all local static checks of chapter 09 against the
   declared import interfaces. For a local structural failure use the declaration site
   rules below. A well-formed item alone cannot establish the existence or validity of
   any imported program.

For evaluation use the supplied root pin and program table. Resolve pins by raw byte equality
and recomputed digest. Collapse identical copies. Any unequal entries at one required pin
are nonunique. Never choose a matching copy from a nonunique resolution. The important
distinction is between framing and validating the executable closure.

- For each uniquely matching reachable item, require step 1 before interpreting its contents.
  A framing error is `invalid-encoding` before evaluation. Descend in chapter 09 import order
  only through supported prefixes. Locate imports at array index 5 when it is an array.
  Follow each entry that is an array with a 32-octet Bstr in its second position. Do this
  even if the interface or another declaration is faulty. No other data supplies pins.
  Visit each pin at most once in this pass. Skip missing, mismatched and nonunique resolutions.
- Apply [chapter 09 §4](09-programs.md#4-validation-binding-and-sites) to this closure.
  Profile checks precede structure checks. A missing, mismatched or nonunique resolution
  fails in the structure phase. In that phase put a wrong top-level arity or malformed
  section container at the program root. Put a malformed declaration or nested syntax at its
  declaration, including malformed expected interfaces at their import.
  Compare interfaces at the import before checking the child's declarations. If a child
  lacks a parameter, slot or output section in array form, or any entry there lacks the
  exact form of §1, the child has no interface and the fault is at the import. An output
  operand with the correct form but an invalid reference is a fault of the child's output.
  A malformed section
  cannot hide a profile failure in a structurally located import. Do not run standalone
  step 3 on each program and report whichever fails first.
- Apply actual bindings and demand only after those checks succeed. Execution authority and
  acceptance of publication evidence remain the caller's responsibility under chapter 09.

An encoder accepts only trees satisfying the standalone checks. Emit the exact declared
order for sequences and the prescribed order for mappings and selections. A decoder never
reorders, repairs or inserts defaults.

Charge bytes, type and expression depth, fully expanded types, validation work and the
reachable closure, including refusals. Index by required pin without scanning a store. Apply
host limits before expanding shared structures. No limit permits dropping an import or
changing an expression to fit. At a fixed syntactic position the enclosing form chooses one
grammar. Literal types, field order, declaration order and call ordering remove the remaining
choices. This gives one encoding per accepted program tree before hashing.
