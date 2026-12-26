# 07 · From evidence to judgments

**Accepted · Generation 2, profile preview.1.** A published rule returns
a set of findings for each method. A second reader wants to check the authors of those findings.
They must be able to use the first rule's result, keep the link to each method and distinguish
a finding listed twice from two distinct findings.

This chapter defines the pure part of the language, including one addition to
[the design](algebra.PROPOSAL.md#53-relational-core). `expand` lets an explicitly selected
collection or optional value supply rows for the next instruction. The [cases](../../vectors/alg2/relations.md)
exercise that choice, competing mappings, empty groups and changes in support.
The notation specifies operations on typed values. Program bytes, calls, acquisition, correction
and the full explanation format have their own contracts.

## 1. Relations and expressions

A relation of R is a Set(R) where R is a single record type. Use [chapter 01](01-values.md)
for every value, type, equality test and ordering, including inside a key or a collection.
Whole equal rows coalesce at **each** relation boundary. A reader needing to distinguish
two contributions must retain a distinguishing field, such as the occurrence or assertion Ref.
The basis keeps the contributors even when the answer drops that field.

Every input relation of a demanded instruction must succeed, even if another input is empty.
A failed source read cannot yield an empty relation, None or a failed predicate. In particular
a negative match cannot succeed on an unanswered lookup. The caller can instead shape a question
using [a probe](04-coverage.md#probe) before issuing the read.

A row expression is a finite tree. It can refer to the current whole row, its bound value
parameters and local bindings introduced by option cases. With no current row, only parameters,
constants and local bindings are available. An expression cannot refer to an instruction by name,
capture another input's row, initiate a read, call a program or evaluate data as instructions.

Declare each parameter as a value or a relation. Either can have type Set(R) for a record R.
Only a relation parameter or earlier relation result can supply a relation operand. Only a
value parameter can occur in an expression. A Set field inside a row is an ordinary value.
To open a set parameter declared as a value, put it in a row with `values` and use `expand`.
To put a relation into a field, `summarize` with a singleton requested key, a constant matching
key and `collect` of the whole row. Even an empty relation then supplies a set.

The following forms are exhaustive. Each has one result type determined before reading data.
T and U denote types. Indexes, component names, field names, variant choices and
comparison operators in expressions are fixed in the program.

| Form | Type and result |
|---|---|
| Literal, parameter, current row or local variable | Its declared type and value. A literal must be a valid typed value. |
| Named record or positional tuple of expressions | The corresponding record of results. Names must be distinct. |
| Field of a record | Its declared value. Use a Text name for named fields and a zero-based position for tuples. The field must exist. |
| Component of Bytes, External or Occurrence | Exactly the components and types in chapter 01 §1. For Occurrence use ref and position. |
| List or Set of expressions of T | List(T) or Set(T). Supply T even when empty. Preserve list order and repeats. Coalesce equal set elements. |
| Inject value of a Target variant | Target with that tag and payload. |
| Test Target for a variant, or extract that variant T | Bool for the test. Extraction returns Option(T), Some(payload) on a match and None otherwise. |
| None of T, Some(e) for e of T | Option(T). |
| Case on Option(T) | Evaluate the None arm on None. On Some(x), bind x of T only in the Some arm and evaluate that arm. Both arms must have the same type U. |
| Conditional on Bool | Value of the chosen arm. Both arms must have the same type. |
| Boolean negation, conjunction, disjunction | Bool operands and the ordinary two-valued Bool result. |
| Equal, unequal, less, less or equal, greater, greater or equal | Two operands of the same type, Bool result under the total order. |
| Member of set | T and Set(T) give Bool by exact equality. |
| Has prefix | Text and Text give Bool. The second scalar sequence must be an initial segment of the first. Empty matches every Text. |
| Form Occurrence from Ref and Number | Option(Occurrence) as in chapter 01 §3. |
| Number addition, subtraction, multiplication, division | Exact Number for the first three. Option(Number) for division, None only for divisor zero. |
| Time minus Time | Exact Number of microseconds. |

Check every arm even on a known constant, every unused expression and every instruction over
an empty relation. Reject any violation as `invalid-program` before source access. There is no
implicit unwrapping, type conversion, refinement after filtering or truth test of a collection.
Case bindings cannot shadow in-scope names. All well-typed expressions are total in the finite
model. A host limit has no value in this language.

## 2. Construct, select and change rows

| Instruction | Result |
|---|---|
| values(R, rows) | A relation of R from a finite sequence of expressions of type R with no current row. Zero expressions give the typed empty relation. |
| where(A, p) | Those rows a of A where p(a) is true. Require Bool. |
| project(A, e) | The set of records e(a) for a in A. The expression must return a record. Renaming is projection. |
| union(A, B) | Set union. Require identical row types. |
| expand(A, e) | For each a in A evaluate e(a) and emit the rows below. |

For expansion let R be the row type of A. The following are named records with exact fields.
Each left field contains the entire input row a. No expression in this instruction runs once
per element of the returned collection. Use a subsequent instruction to process the rows.

| Type returned by e | Output schema | Rows for a |
|---|---|---|
| Option(T) | left R, value T | One with value x for Some(x), zero for None |
| Set(T) | left R, value T | One for each distinct element |
| List(T) | left R, position Number, value T | One for each zero-based position, including repeats |

Only one level opens. Some(None) emits one row with value None. A list position is local
to that list. It confers no assertion address. Preserve the requested keys separately if
a later stage must report empty collections. A collected set cannot recover discarded
multiplicity or attest to the eligibility of its members. Since left includes the whole
collection when it is a field of a, a change to a sibling can change every expanded row.
Project to stable keys before comparing support across evaluations. A receiver needs the underlying
evidence to check that judgment.

## 3. Test, pair or require uniqueness

For relations A of R and B of S, let k on R and h on S be expressions of the same type.
For each a in A use the group G(a) = {b in B with h(b) equal to k(a)}. Test every component
of a composite key against the **same** b. The key may be the whole row. None matches None
when the key type is Option. Filter explicitly if absent keys should never match.

| Instruction | Exact result |
|---|---|
| match(A, B, k, h, present) | Keep a iff G(a) is nonempty. |
| match(A, B, k, h, absent) | Keep a iff G(a) is empty. |
| join(A, B, k, h) | Emit (left = a, right = b) for each b in G(a), with field types R and S. |
| attach(A, B, k, h) | Emit (left = a, right = None) for an empty G(a), or (left = a, right = Some(b)) for a singleton. The right field has type Option(S). |

The two match modes return relations of R. Join and attach return named records. If any
**requested** group in attach contains more than one distinct whole row, the instruction refuses
`ambiguous`. No partial answer survives. Other group sizes cannot cause this refusal. Matching
a constant to the same constant in join pairs every row with every other input row.
Computing a pair never authors a relationship.

## 4. Summarize an explicit domain

`summarize(K, A, h, reducers)` requires K of named records with exactly one field key of type T.
The expression h maps each row of A to T. For every (key = t) in K emit one named record
with key = t and one field per reducer over G = {a in A with h(a) equal to t}. The finite
sequence of reducers has distinct Text names excluding key. Each expression and order sees
one whole input row of A. No reducer can read another's output. Zero reducers return K.
An unrequested group produces no output.

| Reducer | Type | Result |
|---|---|---|
| count | Number | Number of rows in G, zero on empty |
| collect(e) | Set(U) for e of U | Distinct e(a), empty set on empty |
| list(e, order) | List(U) for e of U | Every e(a) in row order, empty list on empty |
| first(order) | Option(R) for A of R | Some(whole least row under order), None on empty |
| sum(e) | Option(Number) for e of Number | Some(exact sum) for nonempty G, None on empty |
| mean(e) | Option(Number) for e of Number | Some(exact sum divided by count) for nonempty G, None on empty |

An order is a finite sequence of expressions, each with an explicit ascending or descending
direction. Compare their results in sequence, reversing the comparison for descending.
Break every remaining tie by the **entire input row ascending**, even after a descending term.
An empty sequence therefore orders by whole row. Distinct rows cannot tie after that comparison.
A field ignored by the explicit order can still change the winner. Project before ordering
when that distinction should disappear, accounting for any coalescing that results.

## 5. Reachability over supplied edges

`walk(K, E)` takes named records with exactly vertex of type T in K and exactly from and to
of that same type in E. Return the same schema as K. Start with its vertices. For every reached
v add every destination w of a supplied edge (from = v, to = w). Stop when no new vertex can be
added. Retain seeds with no edge. A cycle with no reachable entry contributes nothing.
A reachable cycle closes normally. No new lookup or test of standing occurs inside walk.

The result is the least closed superset of the seeds. Induction on path length requires
every closed superset to include every reached vertex. Each addition extends a path from a seed,
so no other vertex enters. At most the seeds and edge destinations can enter. To report results
per root, carry the root in each vertex and in both endpoints of the corresponding edges.
Without that distinction, walk returns the union of all reached vertices.

## 6. Explanations and bounds

For a successful basis retain the instruction, parameters, input relations and output, even
on empty. For values record contributing expression positions. For where retain each row's
decision. For project, union and expand retain all contributing input rows and their operand
roles per result. For expand retain the collection for each input, including empty cases,
and list positions. Keep these links through later coalescing.

For match, join and attach retain the requested keys, corresponding left rows and each complete
matching group including misses. Record both inputs to each joined pair. A positive match
retains every witness. A negative one depends on the completed group. For summarize keep each
requested key, group, order and winning row where applicable.

For collect retain every group row that produced each distinct element. For list retain the
producing row at each position, even when the values repeat. When expand opens that collection,
link each value to those contributors in addition to the dependency of the whole row on the
complete group. A changed group alone does not establish changed support for each element.
These links can be derived from the group and rule. A collection supplied without its basis
exposes only the immediate input, with no inferred upstream contributors.

For walk keep seeds and every
supplied edge with a reached source, including edges to already reached vertices. No enumeration
of paths is required. Sharing a group or subgraph must preserve all these dependencies.

For input sizes m and n, where and project emit at most m rows, union at most m+n.
Expansion emits exactly the sum of the selected cardinalities over distinct input rows, counting
list positions and treating None and Some as zero and one. Match and successful attach emit at
most m rows. Join emits the sum over matching keys of the products of the two group sizes.
Summarize emits exactly the size of K and can sort a group of size g in O(g log g) comparisons
per order. Walk can index the supplied edges once and visit every reached vertex and outgoing
edge once. No instruction needs to scan unrelated holdings.

Charge expanded schema size and type-checking work even for empty relations. Charge input
and intermediate values, expressions, comparisons, numeric work, group and
edge visits, basis records and expanded output bytes. For example, expanding a list in one
row of length n can repeat that entire row n times. Even n result rows can cost quadratic
bytes. An unserialized intermediate may be charged at its shared storage size, including
references. Charge actual work on every use and the full expanded bytes for serialization.
