# Pure relational instructions · preview.1

Astra derived these cases by hand for [chapter 07](../../spec/alg2/07-relations.md).
Each starts with complete typed inputs unless stated otherwise. Table headings name fields.
Parentheses in examples abbreviate rows in the stated column order. Braces denote sets and
square brackets denote lists. All letters used for IDs stand for distinct values of the named
type unless repeated. Text is case-sensitive. None of these invented rows asserts a lab finding.

## 1. Use a published result as input

An upstream rule returns R(method Entity, findings Set(Ref)) = {(m,{a,b}), (n,{b}), (o,{})}.
A new reader has R and wants to check who claimed authorship of each finding.

1. Expand findings. The three rows (left, value) are ((m,{a,b}),a), ((m,{a,b}),b)
   and ((n,{b}),b). The basis includes the empty expansion at o.
2. Project to (ref = value). The two body keys are a and b. Both contributions to b remain.
   Take the returned headers projected to (ref Ref, author Key) to be {(a,K), (b,J)}.
3. Join the expanded rows on value to those headers on ref, then project to
   (method = left.left.method, author = right.author). Get {(m,K), (m,J), (n,J)}.
4. Project R to (key = method). Summarize step 3 on method with collect(author).
   Get {(m,{J,K}), (n,{J}), (o,{})}. Using only the methods in step 3 as the requested domain
   would lose o. No author proof has been checked.

If the covered response for b is empty, only (m,K) survives step 3. An absent match from
step 1 against the returned headers finds **both** links to b. If b's response is missing,
the demanded strict read refuses incomplete. No author list follows.

Change findings to List(Ref), with m listing [b,a,b]. Its three expansions have
(position, value) = (0,b), (1,a), (2,b), each with the entire m row on the left.
Projecting to (method, ref) leaves two rows. To reconstruct [b,a,b] from the expanded
values, project to (method, position, ref) and list ref by ascending position.
Reordering the original list changes the left field too.

## 2. Options, targets and empty rows

| Expression or operation | Result |
|---|---|
| Expand None of Option(Ref) | Zero rows |
| Expand Some(None of Ref) | One row with value None of Ref |
| Expand Some(false) | One row with value false |
| Expand a list of sets [{1,2},{}] | Two rows, the second with position 1 and value {} |
| Expand value on those two rows | Two rows, both tracing to position 0 |
| Extract Ref then expand on Target values Ref(a), Text("a"), Entity(a-name) | One row, from Ref(a) |
| Extract Bool from Target Bool(false), case None → true, Some(x) → x | false |
| Form an Occurrence at position 3/2, then expand | Zero rows |
| Form one at position 3 without looking up the body, then expand | One row |
| Has prefix ("éclair", "e") and ("éclair", "") with initial U+00E9 | false and true |
| Is {1,2} a member of the set containing {2,1} alone? | true |
| Divide Number 0 by 0, then expand | Zero rows |
| Subtract Time(4) from Time(−3) | Number −7 |

For values with one field v of Number, supply [1,1,2] as the three field values.
Two rows survive. The basis of (v = 1) includes input positions 0 and 1.
Project each row to the empty record. The result has one row with two contributors.
The same projection on the empty relation has zero rows. Union the first projected result
with itself. It still has one row with both operand roles in its basis.

## 3. Connect two vocabularies

A candidate has (id Ref, filing Text, context Option(Text), role Text).
A mapping has (id Ref, filing Text, context Option(Text), role Text, field Entity).
Use Some for each nonempty context shown.

| id | filing | context | role |
|---|---|---|---|
| e | subject | build | status |
| s | subject | desk | verdict |
| b | subject | build | verdict |
| t | subject | None | verdict |

| id | filing | context | role | field |
|---|---|---|---|---|
| m | subject | build | status | release |
| n | subject | desk | verdict | release |
| p | subject | None | verdict | review |

Join on (filing, context, role) and project to the two IDs. Expect {(e,m),(s,n),(t,p)}.
The absent match gives {b} by ID. Its empty group is retained. Two separate tests of
context and role would let b borrow build from m and verdict from n. Dropping None keys
from both operands removes (t,p). Requiring context to be present on the mapping side alone
also places t in the absent match. A change of policy can therefore change which cases the
reader sees as unmapped.

## 4. Membership, unique lookup and pairs

A(review Ref, run Entity) = {(a,u),(b,u),(c,v)}.
B(use Ref, run Entity) = {(d,u),(e,u),(f,u),(g,w),(h,w)}.
Use run as both keys. Report rows below by their IDs.

| Operation | Outcome |
|---|---|
| Present match | a and b, each with the same three witnesses |
| Absent match | c |
| Attach | ambiguous at the instruction, no answer for c either |
| Join | (a,d), (a,e), (a,f), (b,d), (b,e), (b,f) |
| Project join to use | d, e and f, two contributors each |
| Join with the empty record as both keys | 15 pairs |
| Attach after removing e and f, delivering d twice | (a,Some(d)), (b,Some(d)), (c,None). The two rows on w cannot interfere. |
| Attach to B with no left rows | Empty relation |

For two matching pointer rows that agree except at position, attach refuses ambiguous.
Project away position first and attach succeeds with one distinct projected row. A rule asking
whether there is exactly one occurrence needs the first reading. On an empty left input,
a demanded failed read supplying the right input still refuses even for absent match.

## 5. Preserve an empty group and resolve ties

Request key Text values x, y and z. Group the following rows on item. tag and item are Text.
All other columns are Number. Supply the row tagged b twice.

| item | tag | rank | amount |
|---|---|---|---|
| x | a | 3 | 1/2 |
| x | b | 3 | −1 |
| x | c | 1 | 1/2 |
| y | d | 0 | 0 |
| w | e | 9 | 5 |

Take first and list in descending rank order. Whole-row ascending compares amount first.
Thus b precedes a. Display the winning whole row by tag and the list by amount.

| key | count | collect(amount) | list(amount) | first | sum(amount) | mean(amount) |
|---|---|---|---|---|---|---|
| x | 3 | {−1,1/2} | [−1,1/2,1/2] | Some(b) | Some(0) | Some(0) |
| y | 1 | {0} | [0] | Some(d) | Some(0) | Some(0) |
| z | 0 | {} | [] | None | None | None |

No w row appears. With no reducers the result is precisely the three requested keys.
With an empty order the tag sequence for x is b,c,a. With rank descending then tag ascending
it is a,b,c. Projecting to (item,amount) before summarizing gives x count 2, sum Some(−1/2)
and mean Some(−1/4). Reversing delivery order changes none of these results.

## 6. A verdict survives a loss of support

Take already eligible endorsements (link Ref, act Ref, author Key) =
{(z,q,Peer), (z,q2,Peer), (z,r,Other)}. Eligibility required verification by the claimed
author. Another signature by Other on q supplies no additional author row.
Use the fixed domain {z}. Summarize once by link on whole rows and once after projecting
to (link,author). Collect authors too.

| State | Acts | Author keys | At least one key | At least two keys |
|---|---|---|---|---|
| Initial | 3 | {Peer,Other} | true | true |
| Drop r | 2 | {Peer} | true | false |
| Also drop q2 | 1 | {Peer} | true | false |
| Also drop q | 0 | {} | false | false |

After the second change a reader who counted authors sees no change in that set.
The basis of (z,Peer) still loses q2. Expanding the collected keys alone cannot identify
the lost act. Retain the act output or inspect the basis to answer that question.

Expand the initial author set and the set after dropping r. The Peer rows are
((z,{Peer,Other}),Peer) and ((z,{Peer}),Peer). Whole-row difference loses one and adds one.
Project both to (link,author) first. Only (z,Other) is lost, and nothing is added.

### Same collection, different contributors

For (method Entity, act Ref, finding Ref) start with {(m,e1,f1),(m,e2,f2)}. Collect findings
by method and expand. Replace e2 by e3, keeping f2. Both collections are {f1,f2} and the two
expanded rows stay equal across evaluations. The complete group changes. The element f1 still
traces only to e1. For f2 the contributor changes from e2 to e3. Direct projection to
(method,finding) gives the same contributors. Add (m,e4,f2). The set still stays equal,
and f2 now traces to e3 and e4. List findings instead in ascending act order with e1 < e3 < e4.
The positions 0, 1 and 2 trace respectively to e1, e3 and e4, including the repeated f2.

## 7. Walk only the given edges

Use vertices (principal Key, run Entity). Start at (Root,u) and (Lone,u).
Supply Root → A on u, A → B on v, C → D and D → C on u. Each stated run appears
on both ends of its edge. Only the two seeds and (A,u) are reached.
Add A → C and Root → D on u. Now (C,u) and (D,u) are also reached. The reached
edge graph has five edges, including both directions of the cycle. It contains no edge
on v. Projecting away run **before** walking incorrectly reaches B for the scoped question.
Remove both edges from Root and recompute. Only the seeds remain.

## 8. Static refusals

Each change gives invalid-program before any source read, including in an unused instruction
or with empty input. Each is independent.

- Use a Text predicate, project to a scalar, expand a bare Ref or union records differing by one field.
- Compare a Target to a bare Text, match a Ref to Option(Ref) or use a tuple position as a Text name.
- Use a Some binder in the None arm, shadow a parameter, or put a read in a conditional arm.
- Form a List(Number) with one Time, divide a Time by a Number or give a conditional unlike arm types.
- Use two fields called key in a summary, repeat a reducer name, omit an order direction or sum Text.
- Use a walk with an extra edge label column or endpoints of different types.

### Same data, different parameter declarations

Use roster of type Set({signer Key}) containing one row (signer = K), and A with authors K
and J. Each column below is a separate program. Membership tests (signer = row.author) in
roster. Present match uses A on author and roster on signer.

| Declaration of roster | Filter A by membership | Present match against roster |
|---|---|---|
| Value | Only K | invalid-program |
| Relation | invalid-program | Only K |

For the value declaration put roster in a singleton row, expand and project the value field
as a whole record. The resulting relation is a valid right operand and matches K.
For the relation declaration collect whole rows on one requested constant key. The resulting
field contains exactly the supplied set, including when roster is empty.

### An empty answer can carry a large type

Start with no rows of type {v Number}. Project to {a = row, b = row} forty times. Every result
has zero rows. The last schema has 2^40 Number leaves. Expanding a singleton set expression
containing the current row at each step also doubles the leaves via left and value. Charge
type work and expanded schema size in both cases. This is a paper bound. A host limit stops
execution without a semantic result. No conformance check needs to allocate that schema.

## 9. Build a mapping key from a different schema

A reader has the [three keys p, m, n](typed-bytes.md#7-whole-mapping-keys)
as a **value** parameter called keys. A tool supplies one row at a
time. Its named fields are ticket, a record with area Option(Text)
and kind Text, and result, a tuple of two Texts. The labels below
are outside the data. They name examples in this table only.
In particular t has the absent context of §3, while u tests
Some("") separately.

| Row | ticket.area | ticket.kind | result | Key in keys | Decision |
|---|---|---|---|---|---|
| e | Some("build") | subject | (status, ship) | true | ship |
| s | Some("desk") | subject | (verdict, block) | true | block |
| b | Some("build") | subject | (verdict, ship) | false | unmapped |
| t | None | subject | (verdict, review) | true | review |
| r | Some("build") | reviewer | (status, ship) | false | unmapped |
| u | Some("") | subject | (verdict, review) | false | unmapped |

Construct the named key below. Each selection starts at the same
row. Positions start at zero.

    context = row.ticket.area
    filing  = row.ticket.kind
    role    = row.result[0]

Test membership of that record in keys. If true return row.result[1],
otherwise return the Text literal "unmapped". Thus e takes m,
s takes n and t takes p. No one key supplies b's context and role.
Testing only the set of accepted result strings would miss this
mistake because e also says ship.

Keep the expression and change the parameter. With {m} alone
only e passes. With the typed empty set all six return false and
"unmapped". Reversing the order of visits changes no decision.
With no rows, both expressions still have types, Bool and Text.

Each independent edit below gives invalid-program even with no rows.

- Declare keys as a relation of the same type, or as a value whose
  key field context has type Text.
- Use the whole ticket instead of its kind for filing, or use the
  Text name "0" to select the role from the tuple.
- Use a constant true condition and replace the other arm by
  row.result[2]. Separately replace it by row.ticket.area.
- Use the whole key as the condition, or select ticket without
  a current row.

## 10. Did the row match, and was the result Text?

Keep §9’s keys, ticket, role and whole membership test M.
Change the result tuple to (Text, Target). The tool can now
return a Bool or another kind of value at position 1.
The reader wants to keep every Text, even "" or a word
the display uses for a missing mapping.

Use the following two expressions. E has type Option(Option(Text)).
D displays it as Text. Quoted arm results denote Text literals.
The names answer and message bind only in their Some arms.

    E = if(M, some(extract(2, row.result[1])), none(Option(Text)))
    D = case(E, "unmapped", "answer",
             case(local("answer"), "non-text", "message", local("message")))

| Row | result[1] | E with p, m, n | D |
|---|---|---|---|
| e | Text("ship") | Some(Some("ship")) | "ship" |
| s | Bool(false) | Some(None) | "non-text" |
| b | Text("ship") | None | "unmapped" |
| t | Text("") | Some(Some("")) | "" |
| r | Text("ship") | None | "unmapped" |
| u | Text("review") | None | "unmapped" |
| e again | Text("unmapped") | Some(Some("unmapped")) | "unmapped" |

Only the second result component changes in the last row. With
{m} alone, keep both e answers and return None for every other
row. With the typed empty set every row returns None. Where E
returns None, D gives "unmapped". No visit depends on the last.

These [chapter 05 pairs](../../spec/alg2/05-typed-bytes.md#2-schema-and-payload)
keep the distinction even when the display loses it.

| E | Hex pair |
|---|---|
| None | `82820b820b0280` |
| Some(None) | `82820b820b028180` |
| Some(Some("ship")) | `82820b820b0281816473686970` |
| Some(Some("")) | `82820b820b02818160` |
| Some(Some("unmapped")) | `82820b820b02818168756e6d6170706564` |

**Which binding?** With no row, evaluate

    case(some(false), (true,true), "x",
         case(some(true), (local("x"),false), "y",
              (local("x"),local("y"))))

The tuple is (false,true). Replace only some(true) by none(Bool)
to get (false,false). Two sibling cases may each bind "x".
A case in the outer None arm can also bind "x" because the
outer payload is out of scope there.

Each independent edit gives invalid-program before any run.

- In E, replace row.result[1] by row.result[0] or, separately,
  by inject(2,false). In another edit drop the outer some
  and leave the other arm unchanged.
- In D, use local("answer") in place of E, or local("message")
  as the inner None arm. Replace local("message") by
  param("message") without declaring a parameter.
- Rename message and its use to answer, or declare an unused
  parameter called answer. Move the inner case into the outer
  None arm while keeping its reference to the outer payload.
- In the tuple example, replace the inner None arm by a Text
  literal. Separately replace that arm by
  `case(some(true),(true,true),"x",(true,false))`. The outer
  "x" is still in scope there.

## 11. Same display, different contributors

Supply the seven rows of [§10](#10-did-the-row-match-and-was-the-result-text)
together as a relation named tools. Call "e again" e2 here.
Only result and ticket are fields. Each label stands for its
entire input row, including in the contributor tables. The keys
parameter is still a value. Start with p, m and n.

In whole-row order, result precedes ticket. In the tie on
(status, Text("ship")), reviewer precedes subject. Within
verdict, Bool precedes Text. This gives the following decisions
for where(tools, M).

| Row | r | e | e2 | s | t | u | b |
|---|---|---|---|---|---|---|---|
| Keep | false | true | true | true | true | false | false |

Project tools to the named record {answer = E}. Then separately
project tools to {display = D}. Each projection starts from the
original seven rows. The tables list every distinct output row
in value order and all the inputs that produced it.

| answer Option(Option(Text)) | Contributors |
|---|---|
| None | r, u, b |
| Some(None) | s |
| Some(Some("")) | t |
| Some(Some("ship")) | e |
| Some(Some("unmapped")) | e2 |

| display Text | Contributors |
|---|---|
| "" | t |
| "non-text" | s |
| "ship" | e |
| "unmapped" | r, e2, u, b |

Now use the four kept rows as the input to each projection.
The answer row with None disappears. All four display rows
survive. Only e2 still contributes "unmapped". A reader comparing
display sets or their digests alone cannot see that change.

Change only the keys and start again from all seven rows.

- With {m}, only e and e2 pass. In the first projection on all
  rows, r, s, t, u and b give None. In the second, those five
  and e2 give "unmapped". Only e gives "ship". After filtering,
  the two display rows remain and only e2 gives "unmapped".
- With the typed empty key set, all seven fail. On all rows the
  projections still give one row apiece, None and "unmapped"
  respectively, each with all seven contributors. On the kept
  rows both projections are empty and retain their schemas.
- With no input rows, both projections are empty under every
  key set. There are no decisions or contributors. An omitted
  tools binding is invalid even with no keys.

These are SHA-256 digests of standalone [typed sets](../../spec/alg2/05-typed-bytes.md#1-one-value).
Use exactly the named fields above. No label or contributor
enters those bytes.

| Projection and input | Octets | Digest |
|---|---:|---|
| answer, all rows and all keys | 77 | `9e588366296673e5fa2c097d37056bf900d2469aa8af589ac705259517269d13` |
| answer, kept rows and all keys | 75 | `c9ca97cdb81449b25d6ed091f4500e72608233a0f1df4fc3cb9e12a5e3d46da5` |
| display, all or kept rows and all keys | 73 | `7ece29af750bd86b778abde72339f6d5f5ae92e6b6d574b1662e31ac9ca86ac8` |
| display, all or kept rows and {m} | 61 | `d9fb861ae11df1b6b7f3900e8b5a13b158087d59161debeb6952ddc0be6a52b0` |
| answer, all rows and no keys | 50 | `624f23de59ab11fd0a4086bf5f7dc42d0cf9afbd98ff0b8d5f3050252dcc0a3e` |
| answer, no rows | 48 | `ec04e007ca2bd5dc93024852b84a851ae24694c22d6d7e1b75d90b9b1c908d6c` |
| display, no rows | 45 | `cde3ca85563a03e342d0a082366d6bde140b810be869c10c6e47c05bb595a5c1` |

Reverse the supplied order and repeat e and b. Every decision
and contributor stays the same. The supplied set has seven
distinct rows. It carries no evidence of earlier duplicates.

## 12. Which mappings still support a match?

Use [the seven tool rows](#11-same-display-different-contributors)
as the left relation. Supply a second relation called mappings.
Each right row contains two fields, id Text and mapping of the
[whole key type](typed-bytes.md#7-whole-mapping-keys). Here id
is part of the data. The two rows with m’s key are distinct.

| id | mapping.context | mapping.filing | mapping.role |
|---|---|---|---|
| m | Some("build") | subject | status |
| n | Some("desk") | subject | verdict |
| p | None | subject | verdict |
| q | Some("build") | subject | status |

On the left construct the [§9 record](#9-build-a-mapping-key-from-a-different-schema)
from ticket.area, ticket.kind and result[0]. On the right take
row.mapping. Match on the whole record in each mode. The table
gives every requested group, including for rows the mode drops.

| Tool | Matching ids | Kept by |
|---|---|---|
| r | ∅ | absent |
| e | m, q | present |
| e2 | m, q | present |
| s | n | present |
| t | p | present |
| u | ∅ | absent |
| b | ∅ | absent |

The misses have different keys. r says reviewer. u has Some("")
where p has None. b would need build and verdict in one row.
For t the two None values match. The two modes partition tools.

1. Remove m. Each of e and e2 now has q alone. The results of
   both modes are byte-identical to their earlier results. The
   group changed from right positions [0,3] to [2]. Positions
   refer to the retained input of that run. The witnesses for s
   and t are still n and p, even though their positions move
   from 1 and 2 to 0 and 1 respectively.
2. Remove q as well. Now e and e2 move to the absent result.
3. With no mappings, present returns the typed empty relation
   and absent returns all tools. With no tools, both results are
   empty. An omitted argument never supplies an empty relation.

Separately, start with the original four mappings and change
only the id of m to "m2". Both results and every group position
stay fixed. Resolving [0,3] for e and e2 now gives m2 and q.

Reverse both inputs and repeat e, m and q in the initial case.
The groups and results stay the same. Each delivered copy of m
names the same row. m and q remain two witnesses. This example
makes no claim about their independence.

The following digests cover complete standalone [typed sets](../../spec/alg2/05-typed-bytes.md#1-one-value).
Tool labels and matching groups do not enter the result bytes.

| Set in row order | Octets | SHA-256 |
|---|---:|---|
| mappings with m, n, p, q | 179 | `ed593eaad3faa5ee377e8cb3cbc45d8b51c13dc79a6400a8aeec40c1d8dd665d` |
| r, e, e2, s, t, u, b | 290 | `1a8c2ee8911d315d439962c321e67f3f6d519f313df25282c25d66a2901fd4d8` |
| e, e2, s, t | 194 | `3c780b0b685430ba5d200d0b7828213f284af5b80ace67e49a8e2bceb9f786ea` |
| r, u, b | 171 | `def8b77acd1a107a05e37a8b2efcab94e84037a3e4321bcb6c69072d873ea770` |
| s, t | 126 | `65d176946a8dc8e09ae4f755b329ad91114b9ad4cd4fc56a2f2c7ca941f950e8` |
| r, e, e2, u, b | 239 | `bd67a4b6e16b01715b96365cb9291dbe703a2574308d4ab9369cfb2121cf11cb` |
| no tool rows | 75 | `1b2e817a81b6b99ace677a7e1fcc181d2c20afbcc4851a02d80b75b70129eb9f` |

## 13. Which pairs produced the same answer?

Join [the §12 relations](#12-which-mappings-still-support-a-match)
on the same keys. Each result is the named record with left the
whole tool row and right the whole mapping row. Order by left,
then right. Tool labels below still stand for entire rows.

| Output position | Tool | Mapping id | Input positions (left, right) |
|---:|---|---|---|
| 0 | e | m | (1,0) |
| 1 | e | q | (1,3) |
| 2 | e2 | m | (2,0) |
| 3 | e2 | q | (2,3) |
| 4 | s | n | (3,1) |
| 5 | t | p | (4,2) |

The three misses r, u and b have their distinct requested keys
and empty groups. None contributes a pair. Project the join to
row.left. The four rows e, e2, s and t have contributors [0,1],
[2,3], [4] and [5] respectively. This gives the same 194 octets
as the initial present match in §12. Projecting the join instead
to row.right gives the original mappings, with contributors
[0,2], [4], [5] and [1,3] for m, n, p and q.

- Remove m. The pairs are (e,q), (e2,q), (s,n), (t,p), with
  input positions (1,2), (2,2), (3,0), (4,1). Projecting left
  still gives the same four rows. Trace e2 through contributor
  [1] to tool position 2 and mapping position 2, now q alone.
- Remove q as well. Only (s,n) and (t,p) remain. Projecting left
  gives the 126 octets of §12.
- Separately replace m by m2 as in §12. Every position in the
  initial table stays fixed. Pairs 0 and 2 now contain m2.
- Deliver the initial inputs in reverse order with e, m and q
  repeated. The same six pairs and all their links return.
  An empty input on either side gives the same typed empty join.

Each digest covers the standalone [typed set](../../spec/alg2/05-typed-bytes.md#1-one-value)
of joined rows before projection. The links stay outside the bytes.

| Mapping ids with all seven tool rows | Octets | SHA-256 |
|---|---:|---|
| m, n, p, q | 483 | `cc4f9e6fcb2113e9a8cf4f98af386801ad91bd9723096d1cbba448110b84e813` |
| n, p, q | 361 | `2cd3978543aa3aaa70191aa428a908cfb7b558ea9a9ddf1c31c16f4650683e21` |
| n, p | 239 | `f555e29410f9a28ace00e6e7b5a06993cc9ed2d6bb9b9d9665d33d26d8e94018` |
| m2, n, p, q | 485 | `a0d340464762ec2ec09d41088462c0e2520fd6345af12c6f15e7cf14f9c84ea9` |
| none | 139 | `5d980b9faf868c23e04eaa3133f39d15d4fb3912ffdfe847fa421e6ba4371913` |

### Two tools on supplied rows

Isolate the matching step of [pressure test 1](../../spec/alg2/pressure-tests.md#1-can-a-stranger-connect-two-tools-without-teaching-them-each-others-vocabulary).
Start again with e, s and b from [§9](#9-build-a-mapping-key-from-a-different-schema).
Here result is the tuple (Text, Text), so s says "block".
Add a field source Text containing the label "e", "s" or "b".
Supply only m and n from §12. These Text ids are local examples.
The rows say nothing about authorship, corrections or coverage.

Join on the same whole key. Then project each pair to a named
record with three Text fields in this order.

    mapping = row.right.id
    source  = row.left.source
    value   = row.left.result[1]

| Mappings | Triples in order | Unmatched sources | Octets of triple set | SHA-256 |
|---|---|---|---:|---|
| m, n | (m,e,ship), (n,s,block) | b | 83 | `b48616359558b11b542b302c94387b4de3e2dea7ed1ebd5f476642da808ceb54` |
| m | (m,e,ship) | s, b | 72 | `3f793ae8bfb36222ffc7a1e66d2d159fa1a0f5ba6e558d32df7817cbd64b692e` |

Project the triples to {value = row.value}. The two results in
order are first "block", "ship" and then "ship" alone. Only e
supplies "ship". An extra match for b could hide in both displays.

## 14. Is the mapping unique?

Take the [§12 tools and mappings](#12-which-mappings-still-support-a-match)
and the same whole keys. Attach mappings to tools. Each result
has fields left (the tool row) and right (an Option of the whole
mapping row). The result order follows the left input. Below,
a letter in the right column means Some of that **row**. A dash
means None. Labels of tool rows stay outside the data.

With all seven tools and all four mappings the instruction refuses
`ambiguous`. Both e and e2 request a group with m and q. The
first row r misses, but even that row has no result. Asking with
just e or just e2 still refuses. Removing both of them leaves the
same two right rows in an unrequested group. The lookup succeeds.

| Tools in order | Mapping ids in order | Right answers in order | Right input positions |
|---|---|---|---|
| r, e, e2, s, t, u, b | n, p, q | – q q n p – – | – 2 2 0 1 – – |
| r, e, e2, s, t, u, b | m, n, p | – m m n p – – | – 0 0 1 2 – – |
| r, e, e2, s, t, u, b | none | – – – – – – – | – – – – – – – |
| none | m, n, p, q | no rows | no positions |
| r, s, t, u, b | m, n, p, q | – n p – – | – 1 2 – – |

Some means exactly one distinct row in the supplied right
relation has the requested key. None means no supplied row
has it. Neither establishes source coverage.

The two rows e and e2 may use the same singleton. Deliver q
twice in the first case and reverse both inputs. All rows and
links stay the same. Deliver m as well and the refusal returns.
In the last case t receives Some(p) even though its context is
None. The group of u is empty because Some("") differs from
None. The misses r, u and b keep three different requested keys.

### Which requests gave the same result?

Take the first success above with n, p and q. Project each
attached row to the named record `{right = row.right}`.

| right | Contributors in the attachment |
|---|---|
| None | [0,5,6] |
| Some(n) | [3] |
| Some(p) | [4] |
| Some(q) | [1,2] |

Trace None to r, u and b and recover each requested key.
Trace Some(q) to e and e2 and resolve both to right position 2.
This projected set takes 173 octets in the standalone encoding.
Its SHA-256 is `fdb60c2732914b2f584d33170ecd674e666d0a9c6bf71873f8d1a1ada3ac1038`.

### Ask for a unique key instead

Start again with all four mappings. Project to row.mapping,
dropping id. This gives the [three key rows](typed-bytes.md#7-whole-mapping-keys)
in order p, m, n. Their contributors in the original right
relation are [2], [0,3] and [1]. Here m names the key common to
m and q. Use this projection as the right relation and its whole
row as the right key. Now right has type Option of the key record.

Attach all seven tools. Right positions in order are – 1 1 2 0 – –.
Trace either e or e2 through position 1 to **both** m and q.
There is one key and there are two original mapping rows.
Project the attached rows to row.left and recover all seven tools,
including the three misses. Each has one contributor.

### Standalone results

Use [chapter 05](../../spec/alg2/05-typed-bytes.md#1-one-value)
for the complete result Set. None has payload `[]`. Some of a
row has payload `[row]` even when the row itself is empty.
No result bytes exist for the ambiguous case.

| Tools | Right input | Octets | SHA-256 |
|---|---|---:|---|
| all | n, p, q | 469 | `b51e6942084d8c453a598e45c75af2a02843d63dba28dd39959dc0f76e47cb39` |
| all | m, n, p | 469 | `ad57ddbe76ab5350d1b23cf91a276a1fd9f8f231a090d70eb4779c02a31125f1` |
| all | empty mappings | 370 | `e6f3eec7b99a1f75200077dcda5d683fea7c5fe58d89cb4e5da15e93976fb555` |
| none | m, n, p, q | 141 | `e09f5b79cccdec563ee5b9b33e1e577d7783a73e00c14657d4c12a4c17507121` |
| r, s, t, u, b | m, n, p, q | 345 | `700dfcc3057e5bd4d48c41da0def983bd7ab928e8cf378e349f998771b6dadb2` |
| all | projected keys | 440 | `a9a2048bb4c6694923a36569bbb4c6bdf6402b2a8422fc8588f2514b03a055bf` |

## 15. Which expressions supplied the question?

Use [values](../../spec/alg2/07-relations.md#2-construct-select-and-change-rows)
to construct a relation without an input row. The caller declares
the row type even for zero expressions. Positions below start at
zero in the expression sequence. Each contributor list belongs
to one distinct result row in chapter 01 order.

### Build the handoff rows

Take the five values instructions in [One and Two](handoff.md#2-run-each-rule)
in isolation. Supply report = Ref of [O1](at-references.md#1-source-and-observer),
budget = Ref of [E](handoff.md#1-what-to-trust-for-this-exercise), and
g of [type G](../../spec/alg2/21-lab-authority.md#3-the-portable-rule)
with the [edition 01 roster](lab-authority.md#1-fixed-inputs) and
its revision. Use these as stipulated value arguments. U below
is g.roster.use. This exercise constructs rows only. It establishes
no authority or coverage and makes no read.

| Instruction | Declared named row type | Row expressions in program order | Contributors in result order |
|---|---|---|---|
| 0 obs | ref Ref | {ref = report} | [0] |
| 6 limit | ref Ref | {ref = budget} | [0] |
| 12 keys | context Option(Text), role Text, target Target | {None, "measurement", inject(6, report)}, {None, "budget", inject(6, budget)} | [1], [0] |
| 23 roles | role Text | {role = "negates"} | [0] |
| 26 domain | key {budget Ref, report Ref, use U} | {key = {budget = budget, report = report, use = g.roster.use}} | [0] |

For keys use None of Text. Both contexts are equal and "budget"
precedes "measurement". Tag 6 carries a Ref. For domain the
outer field key encloses the whole question. That one row can
later be used to ask for a count even if no act survives.

| Relation | Standalone octets | SHA-256 |
|---|---:|---|
| obs | 76 | `c26a41e1ac98cd3d711705b13818f9710ac7e347f6b2667318c050bdb3ce5bb0` |
| limit | 76 | `c61752e98865222d4e38d856928b07d8e78ccd169f6120418f9092fe3a0cbf92` |
| keys | 158 | `57905d7cd27cc48b4db935e28fe6bba068eabb2a81449b4be6113576e89e3577` |
| roles | 51 | `9a1448080595a7778fde99e5415b90519bf535ed6166585a8404d7a26883d370` |
| domain | 209 | `71937530375af65f0c9136bf6fe77b124da06f992182cc8ff84d32261bde090f` |

### Same rows, different contributors

Use the obs row type. Supply the three expressions {ref = report},
{ref = budget}, {ref = report}. For the first and last positions
one may reuse a single expression. Let O stand for the Ref of O1
and B for the Ref of E. O begins with 74 hex and B with e8 hex.

| report | budget | Result ordered by ref | Contributors per result row |
|---|---|---|---|
| O | B | O, B | [0,2], [1] |
| B | O | O, B | [1], [0,2] |
| O | O | O | [0,1,2] |

The first two results have the same 111 octets and SHA-256
`f9c8e291bf5db6f28d697d3213ca167a6d99bb385876c74416317d4ec24fcfd0`.
The third equals obs. Omitting budget gives invalid-binding.
Attach the original obs on the left to each of the first two
results on the right, using ref on each side. Each lookup finds
one O at right position 0. Follow that position to [0,2] in
the first construction and [1] in the second.

### Empty and repeated rows

Use the empty record type. Zero expressions give no rows and
no contributor groups. Two empty record expressions give one
empty row with contributors [0,1]. The complete encodings are
the [two empty-record cases](typed-bytes.md#2-two-relations-of-the-empty-record-type).
For [§2](#2-options-targets-and-empty-rows) with v Number and
the three expressions for 1, 1 and 2, the contributor groups
are [0,1] and [2]. The result occupies 47 octets with SHA-256
`b7fe77533ba6e5a04171deb4eeb7ca73c1a86d3e42fa3098162e81db5d1c021f`.
Project to the empty record and follow [0,1] back to all three
expression positions.

## 16. What did the reader open?

Use [expand](../../spec/alg2/07-relations.md#2-construct-select-and-change-rows)
on supplied relations. Positions below start at zero. Each expanded
row carries the entire input row as left. Keep what the expression
returned for each input, including those with no output.

### Readings in the handoff

Take instructions 4 and 9 of [One and Two](handoff.md#2-run-each-rule)
in isolation. Use O and B from [§15](#15-which-expressions-supplied-the-question).
Stipulate the rows after the role and position filters. Each has
the [pointers result schema](../../spec/alg2/04-coverage.md#2-the-exact-question).
The field key holds {ref Ref} and value holds a Pointer. Use the
same Ref in the key and the Pointer. Both contexts are None.

| Input | Ref | Pointer position | Role | Target | Expansion | Selected option |
|---|---|---:|---|---|---|---|
| elapsed | O | 1 | elapsedMs | Number(1000) | ms | Some(1000) |
| seconds | B | 0 | limitSeconds | Number(4/5) | cap | Some(4/5) |

For each singleton input, expand `extract(1, row.value.target)`.
The result has one row with value Number and no position field
of its own. The pointer position still belongs to left.value.
For a separate type test, substitute Text("1000") for the first
Target. This synthetic row gives None. It produces the same
empty result as supplying zero input rows. Only the first run
has an input row with a selected None. Neither example checks a
source, the lab policy or the threshold.

### Findings by method

Instantiate [§1](#1-use-a-published-result-as-input) with method
Entities m, n and o of one octet each (6d, 6e, 6f hex).
Use O and B as the two distinct finding Refs. Expand row.findings.
Then project each result to {method = row.left.method, ref = row.value}.

| Input variant | Findings for m | For n | For o | Input order |
|---|---|---|---|---|
| Set(Ref) | {O,B} | {B} | {} | o, m, n |
| List(Ref) | [B,O,B] | [B] | [] | o, n, m |
| Reordered List(Ref) | [B,B,O] | [B] | [] | o, n, m |

The field findings sorts before method. O precedes B. The list
[B] is a proper prefix of either longer list. For o keep the
empty collection in every run. For each output below, the
method abbreviates the complete left row. The middle number in
a list expansion is the local position as a Number.

| Variant | Expanded rows in order | Projection contributors in order |
|---|---|---|
| Set | (m,O), (m,B), (n,B) | [0], [1], [2] |
| List | (n,0,B), (m,0,B), (m,1,O), (m,2,B) | [2], [1,3], [0] |
| Reordered list | (n,0,B), (m,0,B), (m,1,B), (m,2,O) | [3], [1,2], [0] |

Every projection gives (m,O), (m,B), (n,B). Follow (m,B)
through both list runs. Its two contributors reach positions
0 and 2 of m’s first list and 0 and 1 of the second. Even
the expanded row for position 0 changed because its left field
contains the whole list. No list position is a pointer address.

### Standalone results

| Result | Octets | SHA-256 |
|---|---:|---|
| ms | 218 | `c517a89797b60b4db34108a86dfc4b9768bf3153b11bdfe82c4314650e24e87d` |
| cap | 217 | `a35a8601da6590df8dc391d4d1d8102eddf937958d0dd603a12023705945a036` |
| Either empty reading result | 121 | `0f271e836d85ee2b59614608f8afe160e562c0bfa2834d3cfc3e12db706f9247` |
| Set expansion | 361 | `c9ad63050a72fbe269944ada60c9ecf5f65d89ab090f07339ce9eb6d0bab0620` |
| List expansion | 593 | `82c6518e14d1ebf3155418439295e382798cfeb92740c89a218bd14659d58b3e` |
| Reordered list expansion | 593 | `805ad4c52a215426850628edbe9c41a4008a61324aeac399827aa346aed63501` |
| Common projection | 161 | `f6683cf0c202fce2746eb7a608aed21a78dfb8351a17436100a42ca4ba260763` |

## 17. What does the count include?

Use [summarize](../../spec/alg2/07-relations.md#4-summarize-an-explicit-domain)
with an explicit domain K and supplied rows A. Positions below
are zero-based in the indicated ordered relation. A group lists
positions in A. A count describes only the distinct supplied
rows that match the requested key. No source coverage follows.

### Count the acts in the handoff

Take instruction 27 of [One and Two](handoff.md#2-run-each-rule)
in isolation. Use domain from [§15](#15-which-expressions-supplied-the-question)
for K. Call its one key x. For A use acts with row type {ref Ref}.
Write a and b for the Refs of the two mapping bodies in the
handoff. Ref b begins with b6 hex and sorts before a at d3.

Use the same value parameters as §15. The grouping expression
constructs {budget = budget, report = report, use = g.roster.use}
for each act. The only reducer is count named "total". The
result has fields key and total in that order. Supply the rows
directly, without doing the reads, corrections or budget test.

| Requested | Delivered acts | A in order | Group | Result rows | Refs kept at 1 | Refs kept at 2 |
|---|---|---|---|---|---|---|
| x | a, b, a | b, a | [0,1] | (x,2) | b, a | b, a |
| x | a | a | [0] | (x,1) | a | none |
| x | b | b | [0] | (x,1) | b | none |
| x | none | empty | [] | (x,0) | none | none |
| none | a, b | b, a | no request | empty | none | none |

The last two columns apply instructions 28 and 29. Keep summaries
where total is at least the indicated Number, then match acts
in present mode on the same expression against the summary key.
The b-only row is a separate substitution. The a-only and b-only
runs have the same summary and the same position list. Follow
the links into each bound A to identify which act was counted.
The last two rows distinguish a zero from no request. Omitting
either relation entirely supplies no answer.

### When a field name changes result order

Use the five distinct rows of [§5](#5-preserve-an-empty-group-and-resolve-ties),
including the repeated delivery of b. K has keys x, y, z in that
order. A in whole-row order has tags b, d, c, a, e because amount
comes first, then item, rank and tag. Group by item. The row
tagged e has item w and belongs to no request.

Each named reducer below is count. The first column gives names
in declaration order. The remaining columns follow **result**
order, with each group in ascending input position order.

| Names | Result fields | Result rows | Positions in K | Groups in A |
|---|---|---|---|---|
| "count" | count, key | (0,z), (1,y), (3,x) | 2,1,0 | [], [1], [0,2,3] |
| "total" | key, total | (x,3), (y,1), (z,0) | 0,1,2 | [0,2,3], [1], [] |
| "total", "" | "", key, total | (0,z,0), (1,y,1), (3,x,3) | 2,1,0 | [], [1], [0,2,3] |
| none | key | (x), (y), (z) | 0,1,2 | [0,2,3], [1], [] |

Now request w as well, with the one reducer "count". K has keys
w, x, y, z in that order and A is unchanged. The result rows are
(0,z), (1,w), (1,y), (3,x). Their positions in K are 3,0,2,1 and
their groups in A are [], [4], [1], [0,2,3]. The tie at one
falls to the key. Reading the positions in the other direction,
from K to the result, gives 1,3,2,0 and attaches the wrong acts.

Project A to (item,amount) first, with both fields named.
In order, the projected rows come from [0], [1], [2,3], [4].
Use "count" again. The x row now gives 2 and its group is
[0,2] in the projection. Following both links recovers [0,2,3]
in A. The other two groups are unchanged.

### Standalone results

| Result | Octets | SHA-256 |
|---|---:|---|
| Handoff 2 | 220 | `893fa06d5ad5b47544af7bfa26a96ce3d55d22185b6957d3dc898c4d56f3be5d` |
| Handoff 1, either act | 220 | `8e5d693912cd39e51f7c9a3d233fc4a53dcda5b15b4e7a54828eac16f5489ac4` |
| Handoff 0 | 220 | `bea8cf441c2e5bb00e332a6fd9198aa66dbb7223ca5835c2119d61e941646d5d` |
| Handoff without a request | 111 | `36ed627afec12e2969aaa7e351a0c30ee274b70d255cd2b584b37ef706a9ff48` |
| "count" | 67 | `a0c23b3d49531baf2516c6c54f6613bb8be8324792f0f0057b34ab3cf562f80f` |
| "count", w also requested | 73 | `46d5e71c69380a7497f678146bba366a8da3e3fb8fbe79a11348f9580f91ad3e` |
| "total" | 67 | `aaf4bab514850e166b1f2ab56b74e4f63bc88e0a49cfe6e125233aff93e59011` |
| "total", "" | 79 | `f13d090bf62af4046eeaf4a90e872f7b257ba2c0144f4d9391149558179b836a` |
| No reducers | 50 | `212971b0064585b124fa17a096264c58bb77da8a9105960efc3c59e552646aa0` |
| "count" after projection | 67 | `64bb52700d17625e81ce73a363657f811f15615a3a4b0caab9c3af3a53ec620f` |

## 18. Did the measurement exceed the budget?

Use the [two readings](#16-what-did-the-reader-open) in
[One and Two](handoff.md#2-run-each-rule). Stipulate that
instruction 5 kept all of ms as trusted. Join trusted on the
left with cap on the right, using Bool true for both keys
(instruction 10). Keep the resulting pair only where

    gt(row.left.value, mul(1000, row.right.value))

as in instruction 11. The literal 1000 is a Number. Write
over for the filtered relation. Each side supplies at most one
row. Each hit gives the entire pair, including both original
pointers and both extracted Numbers.

### A strict threshold

Put D = 2^54. Only the first row below uses both original
readings. In each substitution keep the same schema and Ref
fields to isolate the expression. Replace the indicated Target
before expansion. These synthetic rows make no claim about the
contents of the referenced bodies.

| Elapsed Target | Budget in seconds | Product in ms | Decisions on pairs | Rows in over |
|---|---|---|---|---:|
| Number(1000) | 4/5 | 800 | [true] | 1 |
| Number(1000) | 1 | 1000 | [false] | 0 |
| Number(1000) | (D−1)/D | 125(D−1)/2^51 | [true] | 1 |
| Number(1000) | (D+1)/D | 125(D+1)/2^51 | [false] | 0 |
| Text("1000") | 4/5 | No evaluation | [] | 0 |
| No elapsed row | 4/5 | No evaluation | [] | 0 |

Both neighboring products round to 1000 in binary64. Only
the lower one is strictly below the elapsed time. Equality,
an elapsed Target of the wrong variant and zero elapsed rows
all give the same empty over. Equality has a rejected pair.
Text has a selected None at the elapsed input. With zero rows
there is no selection. Omitting the relation entirely fails
binding before the run.

### Which acts reach the count?

Supply survivors with the [§17](#17-what-does-the-count-include)
act schema. Match them in present mode against over with both
keys Bool true (instruction 25). Every survivor requests the
same group, [0] on a hit or [] on a miss. Pass the matched
acts through instructions 26–29 with the one requested question.
The rows below give the kept Refs in result order.

| Rows in over | Supplied survivors | Count | One | Two |
|---:|---|---:|---|---|
| 1 | a, b | 2 | b, a | b, a |
| 1 | a | 1 | a | empty |
| 1 | none | 0 | empty | empty |
| 0 | a, b | 0 | empty | empty |

With one survivor and a passing measurement, Two drops the
summary at instruction 28. At equality both survivors miss
at instruction 25. Either path can end with no kept acts.
Follow the groups back to see where each decision was made.
Standing, eligibility and coverage are supplied premises here.

### Standalone results

For three more Number cases use 0 × (−7/9), (−7/9) × (6/35)
and ((A+1)/A) × (A/(A−1)) with A = 2^53. Reduce the last
product to (A+1)/(A−1). Its numerator and denominator are
odd and differ by two.

| Result | Octets | SHA-256 |
|---|---:|---|
| Number 800 | 35 | `e518cd6b97f9cfd08122cb10433b3c43deec6d6679ee5cc55cb592ce08beb8b6` |
| Number 1000 | 35 | `058211da148258f273148e6401954460c5b1c5ea70cf4307de386cfc6bdf0c2d` |
| Lower neighboring product | 49 | `b3a7b71ac30d7bc41d744819dfa4fc2875aac918155a58027885a076f24556ce` |
| Upper neighboring product | 49 | `ff123b8e2d93355bafbd186b838768500e4c5444babd7849e5a2dcc31bd97f50` |
| Original over | 420 | `6bcc83470092c54efcc2cd6e091c16a65ef5060adbfa28b99ef59f9966347d45` |
| Lower neighbor over | 452 | `9e95cafbe77f089ff3c4c0c1132cf97fbda9dd6ad94ccad7ba40824e8d8a83c5` |
| Empty over | 226 | `cddafabe70d14e19a7a309b4d9953b985d194c6d8ecf386599d004422900b6ed` |
| Number 0 | 33 | `e974494b034f83ca5d951796d37ba0f2a759a41926b7345455b74e7fe300b348` |
| Number −2/15 | 33 | `f53613cefc02a6795f7b339eff5d70e79498cb6fa3743773ee669a7806a9c405` |
| Number (A+1)/(A−1) | 49 | `b59c0e339a37091df33d83d4d920b4fdf6a6b379608ec0c4d0b54353fa4438b2` |

## 19. Are the sensors within tolerance?

Use [pressure test 12](../../spec/alg2/pressure-tests.md#12-can-two-labs-disagree-by-less-than-a-rounding-error)
with supplied observations. One sensor reports milliseconds and
another reports seconds. A mapping supplies the exact conversion
factor 1/1000. Ask whether the second reading differs from the
converted first by at most 2% of that positive baseline. Ask
again with a strict bound. Both questions exclude a zero baseline.

### Readings and differences

Use named records with id Text, ms Number and seconds Number.
Put u = 1/50 and ε = 1/2^60. Supply the eight rows below in
any order and repeat c. The distinct inputs sort by id.

| id | ms | seconds |
|---|---:|---:|
| a | 1000 | 49/50 |
| b | 1000 | 1 |
| c | 1000 | 51/50 |
| d | 1000 | 51/50 + ε |
| e | 1000 | 49/50 − ε |
| f | 0 | 0 |
| g | 0 | 1 |
| h | 2000 | 51/25 |

Project to the following named fields. Use B for the expression
mul(row.ms, 1/1000) and Δ for sub(row.seconds, B). Substitute
each expression wherever it occurs.

    delta     = Δ
    id        = row.id
    margin    = mul(B, u)
    relative  = div(Δ, B)

The fields delta and margin are Number, id is Text and relative
is Option(Number). Rows appear below in whole-row order. Each
input position counts from zero in the distinct input set.

| delta | id | margin | relative | Input |
|---:|---|---:|---|---:|
| −u−ε | e | u | Some(−u−ε) | 4 |
| −u | a | u | Some(−u) | 0 |
| 0 | b | u | Some(0) | 1 |
| 0 | f | 0 | None | 5 |
| u | c | u | Some(u) | 2 |
| u+ε | d | u | Some(u+ε) | 3 |
| 2u | h | 2u | Some(u) | 7 |
| 1 | g | 0 | None | 6 |

Here u+ε is 576460752303423513/28823037615171174400.
The denominator exceeds 2^64. Rounding the supplied seconds
to binary64 makes d coincide with c and e with a on that field.

Filter these rows with the following conditions in order.

- Inclusive requires margin > 0, add(delta,margin) ≥ 0 and
  delta ≤ margin. Keep positions [1,2,4,6], giving a,b,c,h.
- Strict requires margin > 0, add(delta,margin) > 0 and
  delta < margin. Keep position [2], giving b.

In projected order the inclusive decisions are [F,T,T,F,T,F,T,F]
and the strict decisions are [F,F,T,F,F,F,F,F]. A reading is
exactly at tolerance when only the inclusive test keeps it.
That puts a on the lower boundary and c and h on the upper
boundary. Neither d nor e passes either test. The positive
margin check matters at f.

### A present zero and two absent ratios

Expand relative on the entire projection before either filter.
Get e,a,b,c,d,h in that order. The selections at f and g are
None, each with an empty range. The selection at b gives a row
with value zero. Project those six rows to {ratio = row.value}.
The five ratios in order are −u−ε, −u, 0, u, u+ε. Their groups
of expanded positions are [0], [1], [2], [3,5], [4]. Follow
[3,5] through the expansion to projected positions 4,6 and
then input positions 2,7. The repeated delivery of c has no
extra position. The different reading h does.

An empty input gives the same declared projection type with
zero rows and no selections. An omitted relation fails binding.

### Signed and optional results

Use the [value cases](values.md#comparison) and [§2](#2-options-targets-and-empty-rows).
Divide 0 by 0 or 1 by 0 to get None of Number. Divide 0 by
−2 to get Some(0). Dividing 1 by −2 gives Some(−1/2).
Multiplying −1 by 1/2 gives the same rational without the
Option. Its numerator is −1 and denominator 2. Subtracting
Time(−1) from Time(2^64) gives Number(2^64+1) microseconds.
Subtracting a Number from a Time is invalid-program, as is
using a division result directly as a Number.

### Standalone results

| Result | Octets | SHA-256 |
|---|---:|---|
| Input | 185 | `5e5740013fe26a100a03cf5e82b9fd820503dd3f2ab3cdd50a523834dda6d1da` |
| Differences | 252 | `4a49fd02c557d746bdc543329dc9e7800deac3d498feee56926b52b7f26e1240` |
| Inclusive | 132 | `2c4e628b47b544f0cc60dc4578f60a021aa79a33ccbe7f3b19aff7db8df8ccb1` |
| Strict | 84 | `9e2e982950ed7d3d6910a3d3c7b6866cb35c810e9739b665cecadcf6a02b46fa` |
| Empty differences | 70 | `f630468a0c30f374f675bbd45af83ae455835cc8a385c19403589ae2f1bebab4` |
| Expanded relative | 312 | `48c580961b66f18dfb9d87b430ac2cd211c911fd51dbc4f5ccb46d1ebb9094c1` |
| Distinct ratios | 101 | `8909018ff1d1c588bc4272124d5511d3b9dad23dd227df102456d700582891f3` |
| None of Number | 33 | `a6062d06700ebb1b2d6c69a7e1f72f1ed1ab175874f5970ab0b9f55a7670d46d` |
| Some(0) | 36 | `4617f51ca98cac6f41682c54a3a932797b0c0c4b858a8da80c93c1389be51a72` |
| Some(−1/2) | 36 | `d4ff9cfd902eccdca62911520775f0ec34e4b881463384926a423d86640c81c2` |
| Time difference 2^64+1 | 43 | `2ccdf5aa36098a07ed9d78f04aefb91031c8187dd22c52347fd473aa27b4f7f4` |

## 20. Which readings did the mean count?

Use [summarize](../../spec/alg2/07-relations.md#4-summarize-an-explicit-domain)
to answer two questions from [pressure test 12](../../spec/alg2/pressure-tests.md#12-can-two-labs-disagree-by-less-than-a-rounding-error).
What is the mean relative error per reading? What is the mean
if each distinct relative error counts once?

In both questions K consists of named records with one Text
field key. Request "all" and "empty". Group every input row
under the literal Text "all". For a Number expression V use
these reducer names and declarations in this order.

    total = sum(V)
    n     = count
    avg   = mean(V)

In field order the result has avg Option(Number), key Text,
n Number and total Option(Number). Positions start at zero.

### Six readings or five distinct ratios

First use the expanded rows of [§19](#19-are-the-sensors-within-tolerance)
as A, with V = row.value. In order their IDs are e,a,b,c,d,h.
The opposite errors at e and d cancel, as do those at a and c.
The measured zero at b counts. The remaining error at h is
1/50. Neither f nor g supplied a ratio.

Then use the projection to distinct ratios as A, with V =
row.ratio. The two copies of 1/50 now contribute one term.
The positive and negative terms cancel exactly.

| Input | Result rows in order (avg, key, n, total) | Positions in K | Groups in A |
|---|---|---|---|
| Six readings | (None,empty,0,None), (Some(1/300),all,6,Some(1/50)) | 1,0 | [], [0,1,2,3,4,5] |
| Five distinct ratios | (None,empty,0,None), (Some(0),all,5,Some(0)) | 1,0 | [], [0,1,2,3,4] |
| No readings | (None,all,0,None), (None,empty,0,None) | 0,1 | [], [] |
| No requests, six readings | No rows | No positions | No groups requested |

Trace position 3 of the five ratios through [§19](#a-present-zero-and-two-absent-ratios)
to expanded positions 3 and 5 and then to c and h. Both
observations explain this one term. Another delivery of c
changes neither mean. Omitting K or A fails binding.

### A sum of zero and an empty group

Use [§5](#5-preserve-an-empty-group-and-resolve-ties) and
[the positions in §17](#when-a-field-name-changes-result-order).
Request x,y,z. Group on row.item and take V = row.amount.
Use the same field names and reducer sequence as above.

| Input | Result rows in order (avg, key, n, total) | Positions in K | Groups in A |
|---|---|---|---|
| Whole rows | (None,z,0,None), (Some(0),x,3,Some(0)), (Some(0),y,1,Some(0)) | 2,0,1 | [], [0,2,3], [1] |
| After projection to item and amount | (None,z,0,None), (Some(−1/4),x,2,Some(−1/2)), (Some(0),y,1,Some(0)) | 2,0,1 | [], [0,2], [1] |

The first x group contains −1, 1/2 and 1/2. The second has
one 1/2, from both c and a. The repeated delivery of b adds
nothing. No result mentions w.

Finally request w,x,y,z on the whole rows. Keep n. Set total
to sum(row.rank) and avg to mean(sub(0,row.amount)). The
reducers now read different expressions on the same group.

| avg | key | n | total | Position in K | Group in A |
|---|---|---:|---|---:|---|
| None | z | 0 | None | 3 | [] |
| Some(−5) | w | 1 | Some(9) | 0 | [4] |
| Some(0) | x | 3 | Some(7) | 1 | [0,2,3] |
| Some(0) | y | 1 | Some(0) | 2 | [1] |

### Standalone results

| Result | Octets | SHA-256 |
|---|---:|---|
| Six readings | 94 | `b81b9f1839449c5a3980f3ce8514102e6b36af6a3756cf335e8f785083d77357` |
| Five distinct ratios | 91 | `c485713b0b66820ae0c3d2e9b58a25d42f7ef569581e4097d30ce51f6052bd6c` |
| No readings | 85 | `270c208e8f7002f677f354f5b838256e3606709412571fcfab4ad9b9612398e3` |
| No requests | 63 | `6ad4c93ccaaa4c095edba73f38899461960ba85f140d2709abc19e46e8fa5337` |
| Whole rows | 99 | `349f9c3d165fd637c42a760cd225736d26bab862ef5203610118fc24a1079ae8` |
| After projection | 99 | `32034c4469de941c73a2a17f2eb6b23f70d3253d97667364ba5c7727d39bc628` |
| Two different expressions | 113 | `79457ee4d64e511a971bc367970706f55cc772e011365863d1d9c125a48228cd` |

## 21. Which acts support each collected finding?

Use the [same-collection case](#same-collection-different-contributors)
from §6 with a second method and a requested empty group.
The supplied rows make no claim about authorship or coverage.
Use one-octet Entities m, n, o and p (6d through 70 hex).
For these synthetic Ref values repeat one octet 32 times.
Use 01 through 07 hex for e1 through e7 and 11 and 22 hex
for f1 and f2 respectively.

Request K = {(key = m), (key = n), (key = o)}. In A the
fields in name order are act Ref, finding Ref and method Entity.
Start with the following five rows in whole-row order.

| act | finding | method |
|---|---|---|
| e1 | f1 | m |
| e2 | f2 | m |
| e5 | f2 | n |
| e6 | f1 | n |
| e7 | f1 | p |

In Replace, substitute e3 for e2 on the second row. In Add,
start from Replace and add (e4,f2,m). Also deliver this new
row twice and reverse delivery. The resulting input set is
still Add. All positions below start at zero.

### Same rows, different support

Group by row.method and declare findings = collect(row.finding).
The result fields in order are findings Set(Ref) and key Entity.
For Start, Replace and Add the rows are ({},o), ({f1,f2},m)
and ({f1,f2},n). Their positions in K are 2,0,1. Only the last
two result rows have elements. No request reaches e7.

| State | Key | Group in A | Producers of f1 in A | Producers of f2 in A |
|---|---|---|---|---|
| Start | m | [0,1] | [0] | [1] |
| Replace | m | [0,1] | [0] | [1] |
| Add | m | [0,1,2] | [0] | [1,2] |
| Start or Replace | n | [2,3] | [3] | [2] |
| Add | n | [3,4] | [4] | [3] |

The group for o is always empty. Expand row.findings.
The four rows in order have (left.key,value) equal to
(m,f1), (m,f2), (n,f1), (n,f2). Each left is the entire
summary row. The input ranges are [0,0), [0,2), [2,4).
For (m,f2), position 1 in Start resolves to e2 and position 1
in Replace to e3. In Add both e3 and e4 contribute. For
(n,f1) the position changes while the producer stays e6.

Separately on Add declare sources = collect(row.act) first,
then findings as above. The fields are findings, key, sources.
The rows still sort by keys o, m, n after comparing findings.
Their sources are {}, {e1,e3,e4}, {e5,e6}. Each source has
one producer at its own position in A. In m's row, element
1 of sources comes from [1] and element 1 of findings comes
from [1,2].

### Follow both copies

Return to findings alone. Project each summary row to
{findings = row.findings}. The rows holding {} and {f1,f2}
have contributors [0] and [1,2] in the summary. Expand
row.findings after this projection. The two output rows
hold f1 then f2. Follow both copies behind the nonempty set.

| State | Positions in A for f1 | For f2 | Acts for f1 | Acts for f2 |
|---|---|---|---|---|
| Start | [0,3] | [1,2] | e1,e6 | e2,e5 |
| Replace | [0,3] | [1,2] | e1,e6 | e3,e5 |
| Add | [0,4] | [1,2,3] | e1,e6 | e3,e4,e5 |

An unrelated supplied copy of the same projected set expands
to the same bytes. Without the producing runs its explanation
ends at the supplied rows. Equality alone gives no link.

With A empty and the original K, the summaries are ({},m),
({},n), ({},o). With K empty and Add as A there are no result
rows. Omitting either argument fails binding.

### Standalone results

| Result | Octets | SHA-256 |
|---|---:|---|
| Findings, all three states | 202 | `880aabecc4582e4453a5780444e94d300b957a25dd7753145c4f2b5e15e59333` |
| Direct expansion | 499 | `89addc49a9e1b42c4bc09654b232547a77d84d9fec2a0657a2d5c9b618034e6c` |
| Project to findings | 120 | `76ee2a4c5ec4293359cd76d3e969bb32776906d3a86520575e611303d473df07` |
| Expansion after projection | 275 | `bffdaa0c09edde74869fad457a8db9fa937d2ea7493681e0d5b10b74eb741e95` |
| Both collections on Add | 387 | `da4931f78f50dccf97077ed835ca65904d2ce9ecb280c30c500f14b6bd059180` |
| Findings with A empty | 66 | `1c035b78430574c5c8badd1bf9b138838fa242fc873b0d7e4883036f0fd67235` |
| Findings with K empty | 54 | `3fb1a8107da0391558b155dd2f68ed387a4e3839d66819e7b92744874f1f00e4` |
