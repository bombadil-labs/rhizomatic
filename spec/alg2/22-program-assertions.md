# 22 · Programs as assertions

**Accepted · Generation 2, profile preview.1.** A program is data like any other claim.
This chapter represents a [chapter 11 program](11-program-bytes.md) as ordinary
[chapter 02 assertions](02-assertion-bytes.md), one per declaration, and specifies the fixed
gathering program and deterministic assembly that recover the exact chapter 11 item.
The chapter 11 grammar, program pin, evaluator and store do not change.
The [census vector](../../vectors/alg2/program-assertions.md) gives all eight declarations
and their assembled bytes.

## 1. Declarations

Represent one program under a nonempty Entity identifier `P`. Author one assertion per
parameter, slot, import, instruction and output. Every pointer on a declaration MUST have
`context = None`. Every declaration carries these four common roles, each once:

| Role | Target | Meaning |
|---|---|---|
| `rhizomatic.program.decl` | Entity(`P`) | Program identifier, read through `incoming`. |
| `section` | Text | One of `param`, `slot`, `import`, `instruction`, `output`. |
| `order` | Number | Exact rational position within its section. |
| `name` | Text | Nonempty local declaration name (or output label). |

An author can insert between two declarations using a rational `order` between theirs.
Flat fields use scalar pointers. A relation operand `[name]` uses one Text pointer for the
role name; `[name, label]` adds an optional Text pointer `<role>Label`. List fields repeat
one role in authored order.

Nested syntax trees stay opaque inside Bytes pointers with media `"application/cbor"`,
holding the exact canonical CBOR item that [chapter 05](05-typed-bytes.md) or
[chapter 11](11-program-bytes.md) defines for that part alone: types, expressions, reducers,
correction rules, call arguments, call sources and import interfaces. They stay opaque
because [chapter 01](01-values.md#1-types-and-comparison) forbids recursive types, so no
finite alg 2 relation type can express an arbitrary expression or type tree. Import pins
use Bytes with media `"application/octet-stream"` and 32 raw octets, never a Ref.

### Section roles

| Section | Additional roles |
|---|---|
| `param` | `kind` Text (`value` or `relation`), `type` CBOR(type) |
| `slot` | `mode` Text (`indexed` or `batch`) |
| `import` | `pin` Bytes(`application/octet-stream`, 32 octets), `interface` CBOR(interface) |
| `instruction` | `op` Text (operation tag) plus the operation roles below |
| `output` | `type` CBOR(type), `relation` Text, optional `relationLabel` Text |

### Instruction roles

Every relation operand `<r>` denotes required `<r>` Text and optional `<r>Label` Text.

| `op` | Roles in chapter 11 operand order |
|---|---|
| `values` | `type` CBOR(type), zero or more `rows` CBOR(expr) in authored order |
| `where`, `project`, `expand` | `input` rel, `expr` CBOR(expr) |
| `union` | `left` rel, `right` rel |
| `match` | `left` rel, `right` rel, `leftKey` CBOR(expr), `rightKey` CBOR(expr), `mode` Text (`present` or `absent`) |
| `join`, `attach` | `left` rel, `right` rel, `leftKey` CBOR(expr), `rightKey` CBOR(expr) |
| `summarize` | `keys` rel, `input` rel, `group` CBOR(expr), `reducers` CBOR(reducers) |
| `walk` | `seeds` rel, `edges` rel |
| `read`, `probe` | `slot` Text, `index` Text (one of the 7 chapter 04 index names), `keys` rel |
| `discover` | `slot` Text, `seeds` rel, `roles` rel, `mode` Text (`whole` or `whole-and-parts`) |
| `correct` | `seeds` rel, `slot` Text, `roles` rel, `headers` Text, `proofs` Text, `rule` CBOR(rule) |
| `call` | `import` Text, `arguments` CBOR(callArgs), `sources` CBOR(callSources), one or more `selected` Text in authored order |

## 2. Gathering program

One fixed chapter 11 program gathers standing declarations for `P` from a single indexed
slot `s`. Its parameters are `program` (value Entity) and `authors` (value Set(Key)).

1. Strictly read `incoming` on `s` with key `(context = None, role = "rhizomatic.program.decl", target = Entity(program))`.
2. Read `body` and `proof` on `s` for each distinct Ref. Keep assertions whose claimed author
   belongs to `authors` and appears in `proof` as `signer`.
3. Run `correct` on `s` for role `"negates"` using `s` for headers and proofs. Suppress an
   edge `n -> t` when `n` has a `sourceHeader` whose author belongs to both `sourceSigners`
   and `authors`; otherwise ignore.
4. Read `pointers` on `s` for `standing.survivors`, group by Ref with `summarize` using a
   `list` reducer ordered by `position` ascending to preserve authored pointer order, and
   join with the surviving headers.
5. Output one relation `declarations` with row `{ author: Key, pointers: List({ context: Option(Text), role: Text, target: Target }), ref: Ref }`.

The gathering program never resolves conflicts between declarations. It is a fixed point:
expressing its 19 declarations under §1, running it over them and assembling under §3
reproduces its own exact bytes. Supply it under its SHA-256 pin:

    ee064b67dd46977fc9b14485130318ac8445324e9d4902e9f964ada299f81b10

## 3. Assembly and refusals

Assembly is a deterministic pure function from the `declarations` relation to a chapter 11
program item. It never repairs input, drops a declaration or breaks a tie.

1. **Per-declaration checks.** For each row `r`, require every pointer to have `context = None`,
   all four common roles once, a valid `section`, a reduced rational `order` with positive
   denominator, a nonempty well-formed `name`, and a matching `rhizomatic.program.decl`
   Entity across all rows. Reject any unknown role, missing required role, repeated single
   role, wrong target kind, wrong media type or wrong pin length, naming `r` (or both Refs
   for mismatched program entities).
2. **Opaque CBOR parts.** Before splicing any `application/cbor` part into the output,
   require it to be exactly one complete canonical restricted CBOR item consuming the
   entire byte string (no trailing octets, no second item, minimal integers, valid UTF-8).
   Decode and validate it against the exact chapter 05 / 11 grammar expected at that role
   (rejecting rule-only forms outside `rule`, unsorted record fields, empty tuples, bad
   literals or unknown tags). Refuse naming `r` on any fault or per-part host limit stop.
3. **Ordering and uniqueness.** Partition declarations by `section`. Sort each section by
   rational `order` under [chapter 01](01-values.md#1-types-and-comparison). Refuse naming
   both Refs if two declarations share `(section, order)`. Refuse naming both Refs if two
   declarations share a `name` across `{param, slot, import, instruction}` or within `output`.
4. **Emit and check.** Write `["rhizomatic.program", 2, "preview.1", params, slots, imports, instructions, outputs]`
   using the exact chapter 11 entry forms and validated part bytes. Run standalone
   [chapter 11 §6](11-program-bytes.md#6-acceptance-and-cost) validation on the result and
   pass any refusal and site through unchanged.

## 4. Cost

Charge declaration count, pointer count, every CBOR part's octets, framed items, expanded
nodes and nesting depth, rational comparison width products during sorting, output octets
and full chapter 11 validation under the host limits. Reject any part exceeding item octet
or nesting limits before decoding it. No assembly step reads a store or performs I/O.
