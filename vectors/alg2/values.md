# Values and assertions · semantic cases

These [chapter 01](../../spec/alg2/01-values.md) cases were derived by hand.
The [review record](../../docs/alg2/status.md#chapter-01) identifies the authors and checks.
They test abstract values before encoding. They specify no digest bytes, cryptographic proofs or
runner syntax. A portable fixture must preserve these answers when the byte contract is defined.

## Comparison

The operands in each row are typed as shown. Quoted strings are Text. U+ denotes a scalar in hex.
Brackets are lists, braces are sets unless field names are given, and angle brackets are tuples.
Each opaque symbol X in Entity, Ref and Key stands for the same illustrative octets within its type.
The two opaque names L and H have octets 7f and 80 respectively. The expressions in the Number
cases denote arithmetic on exact values.

| Case | Left | Right | Expected |
|---|---|---|---|
| rational | 1/10 + 2/10 | 3/10 | equal |
| large | 9007199254740992 | 9007199254740993 | less |
| negative | −2/3 | −3/5 | less |
| time | Time(−1) − Time(2) | Number(−3) | equal |
| clock | Time(0) | Number(0) | ill-typed |
| spelling | Text(U+00E9) | Text(U+0065 U+0301) | greater |
| scalar-order | Text(U+E000) | Text(U+10000) | less |
| prefix | "a" | Text(U+0061 U+0000) | less |
| media | Bytes("a/b",ff) | Bytes("a/c",00) | less |
| opaque | Key(L) | Key(H) | less |
| location | External("s","l","v1") | External("s","l","v2") | less |
| position | Occurrence(Ref(X),2) | Occurrence(Ref(X),10) | less |
| separate | Entity(X) | Ref(X) | ill-typed |
| tagged | Target(Entity(X)) | Target(Ref(X)) | less |
| key-tag | Target(Ref(X)) | Target(Key(X)) | less |
| optional | None of Option(Bool) | Some(false) | less |
| fields | {z=0,a=1} | {a=0,z=2} | greater |
| record-order | {z=0,a=1} | {a=1,z=0} | equal |
| tuple | ⟨0,1⟩ | ⟨1,0⟩ | less |
| list | [1,1,2] | [1,2] | less |
| set | {2,1,2} | {1,2} | equal |
| nested | {{1,3},{2}} | {{2},{1,4}} | less |

The scalar-order case catches implementations that compare UTF-16 code units. The fields case
compares a first. The nested case compares the sorted sets {1,3} and {1,4} first.
Separately, division of 1 by 0 yields None, division of 0 by 1 yields Some(0), and extracting
Ref from Target(Entity(X)) yields None. None of these three operations refuses.

## Whole mapping keys

Take the three mapping keys from [the two vocabularies](relations.md#3-connect-two-vocabularies).
Use a named record with filing Text, context Option(Text) and role
Text. The letters below label the input positions only. Write
present contexts as their Text and use None for an absent context.

| Label | filing | context | role |
|---|---|---|---|
| m | subject | build | status |
| n | subject | desk | verdict |
| p | subject | None | verdict |
| b | subject | build | verdict |
| r | reviewer | build | status |
| t | subject | Some("") | verdict |

Construct a set from n, m, p, m, with the second m supplying its
fields in reverse order. Expect three keys in order p, m, n.
Membership for m, n, p, b, r, t is true, true, true, false, false,
false. With all six keys the order is p, t, r, m, b, n. Compare
context first, then filing, then role. None precedes Some. Here t
is an ordinary record, outside assertion pointer validation.
Changing context to plain Text changes the type even on an empty
set. Comparing or testing membership at that other type is ill-typed.

## More comparison cases

Use the comparison notation above. The octet string X here is 32
zero octets. Empty containers always carry the indicated type.

| Left | Right | Expected |
|---|---|---|
| Number(9007199254740992/9007199254740993) | Number(9007199254740993/9007199254740994) | less |
| Text("aa") | Text("z") | less |
| Bytes("a/b",00) | Bytes("a/b",0000) | less |
| External("a","z","z") | External("b","","") | less |
| External("a","b","z") | External("a","c","") | less |
| Target(Time(0)) | Time(0) | ill-typed |
| Target(Key(X)) | Target(External("","","")) | less |
| None of Option(Option(Text)) | Some(None of Option(Text)) | less |
| List(Bool) [false] | List(Bool) [false,false] | less |
| Set(Number) {1,3} | Set(Number) {1,2,4} | greater |
| Empty Set(Ref) | Empty Set(Key) | ill-typed |
| Empty tuple | Empty named record | equal |
| Tuple ⟨true⟩ | Named record with Text name "0" and value true | ill-typed |
| Set of empty records with zero rows | Same type with one empty row | less |
| Set of empty records with two empty rows supplied | Same type with one empty row | equal |

For the fractions put a = 2⁵³. The right cross product (a+1)²
exceeds a(a+2) by one. For the two sets of numbers, the second
element decides before length can decide. For the empty record
rows compare the [two distinct envelopes](typed-bytes.md#2-two-relations-of-the-empty-record-type).

## Authored bodies

Let B have generation 2, profile preview.1, claimed Key(K), no authored time and validity [0,10)
in microseconds. Its pointer list follows. Text in the role column is literal.

| Position | Role | Target | Context |
|---|---|---|---|
| 0 | subject | Entity(X) | Some("work") |
| 1 | object | Entity(X) | None |
| 2 | object | Entity(X) | None |
| 3 | object | Text("X") | None |

Use B afresh in every row. The label r stands for its Ref. A comparison with B asks about complete
body equality. Use history mode unless a case specifies a time. The responses at r are complete
except where explicitly omitted.

| Case | Input or question | Expected |
|---|---|---|
| original | Check B without evidence or held targets | accepted |
| generation | Remove generation and empty the pointer list | unsupported |
| profile | Replace profile with preview.2 | unsupported |
| absent-profile | Remove profile | unsupported |
| generation-type | Replace generation with Text("2") | unsupported |
| empty | Empty the pointer list | invalid body |
| extra-field | Add an unlisted field to B | invalid body |
| bounds | Set upper bound to Time(0) | invalid body |
| role | Use empty role at position 1 | invalid body |
| context | Set context at position 1 to Some("") | invalid body |
| kind | Set context at position 3 to Some("work") | invalid body |
| empty-media | Set the target at position 3 to Bytes("", no octets) | invalid body |
| validity | Ask at Times −1, 0, 9, 10 respectively | false, true, true, false |
| intersection | Require role object and context Some("work") together | no occurrences |
| reflexive | Exclude filing 0 and keep object positions | 1, 2, 3 in order |
| projection | Count those occurrences, then count distinct typed targets | 3, 2 |
| pointer-order | Compare pointer 0 with a copy having role "z" and context None | greater |
| address | Construct with r and Number(2), then resolve | Some(Occurrence(r,2)), then pointer 2 |
| component | Compare the position of Occurrence(r,2) with Number(2) | equal |
| fraction | Construct with r and Number(1/2) | None |
| negative-position | Construct with r and Number(−1) | None |
| dangling | Construct with r and Number(4), then resolve | Some(Occurrence(r,4)), then dangling |
| uncovered | Resolve Occurrence(r,4) with pointer response omitted | incomplete |
| expired | Resolve Occurrence(r,2) in validity mode at Time(10), then in history mode | dangling, then pointer 2 |
| absent-body | Resolve Occurrence(r,0) with a complete response and no body at r | dangling |
| duplicate | Swap positions 1 and 2 | same body |
| order | Swap positions 2 and 3 | different body, unchanged object target set |
| no-clock | Set authored time to Some(Time(0)) | different body |
| retry | Merge two copies of B | one body |
| co-sign | Add only a valid proof under a different key | same body and r, no verified authorship by K |
| invalid-proof | Supply only an invalid proof claiming K | same body and r, no verified authorship by K |
| upgrade | Add a valid proof under K | same body and r, verified authorship by K |
| conflict | Supply B and an unequal body at r in either order, then look up r | identity-conflict |
| conflict-position | Supply B and an unequal body at r agreeing at position 0, then resolve Occurrence(r,0) | identity-conflict |

In pointer-order, Some("work") follows None even though "subject" precedes "z".
The conflict is a symbolic input to lookup. It requires no choice of hash or construction of a collision.
