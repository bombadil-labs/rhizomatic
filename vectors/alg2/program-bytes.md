# Program bytes and publications · preview.1

Astra assembled these examples by hand under [chapter 11](../../spec/alg2/11-program-bytes.md).
Each hex block is one complete item. Ignore whitespace. All digests use SHA-256 over the
decoded octets. Diagrams below abbreviate the arrays using the chapter's notation.

## 1. A filter and its fork

The row type R is [14,[["ok",0]]], with a single Bool field. Let T = [13,R].
Program P has one relation parameter r of type T. It has no slots or imports.
Instruction f filters r on ok. Export f.rows under the label keep.

    parameters    [["r","relation",T]]
    instructions  [["f",["where",["r"],["field",["row"],"ok"]]]]
    outputs       [["keep",T,["f","rows"]]]

P occupies 110 octets.

```text
88727268697a6f6d617469632e70726f6772616d0269707265766965772e3181
8361726872656c6174696f6e820d820e8182626f6b0080808182616683657768
65726581617283656669656c648163726f77626f6b8183646b656570820d820e
8182626f6b0082616664726f7773
```

Pin `f8c0de9410e071966b4d0fb0fd937bc92b032d2be8bf9e081eecc229082050cd`.

Fork Q wraps just the predicate in ["not", predicate]. It occupies 115 octets.
The additional octets are 82 63 6e6f74. The interface is unchanged.

```text
88727268697a6f6d617469632e70726f6772616d0269707265766965772e3181
8361726872656c6174696f6e820d820e8182626f6b0080808182616683657768
65726581617282636e6f7483656669656c648163726f77626f6b8183646b6565
70820d820e8182626f6b0082616664726f7773
```

Pin `9c35d83042ac093f87eb57ff85ae652f237d29f673125041d646e4b6e544400e`.

## 2. A program that calls the filter

Use the same parameter declarations as P. No slots. The local import p pins P and its
interface. Instruction c binds r by name, selects keep and returns it to the parent.

    imports       [["p",pin(P),[parameters,[],[["keep",T]]]]]
    instructions  [["c",["call","p",[["r","relation",["r"]]],[],["keep"]]]]
    outputs       [["keep",T,["c","keep"]]]

Parent of P, 195 octets

```text
88727268697a6f6d617469632e70726f6772616d0269707265766965772e3181
8361726872656c6174696f6e820d820e8182626f6b0080818361705820f8c0de
9410e071966b4d0fb0fd937bc92b032d2be8bf9e081eecc229082050cd838183
61726872656c6174696f6e820d820e8182626f6b00808182646b656570820d82
0e8182626f6b0081826163856463616c6c6170818361726872656c6174696f6e
8161728081646b6565708183646b656570820d820e8182626f6b00826163646b
656570
```

Pin `5432a29d711a223ad5b8909f4edbab9d2e93f10f686970f4b65f5cbe8ecf0ab4`.

Parent of Q, 195 octets. Replace only the 32 octets of the child pin.

```text
88727268697a6f6d617469632e70726f6772616d0269707265766965772e3181
8361726872656c6174696f6e820d820e8182626f6b00808183617058209c35d8
3042ac093f87eb57ff85ae652f237d29f673125041d646e4b6e544400e838183
61726872656c6174696f6e820d820e8182626f6b00808182646b656570820d82
0e8182626f6b0081826163856463616c6c6170818361726872656c6174696f6e
8161728081646b6565708183646b656570820d820e8182626f6b00826163646b
656570
```

Pin `a14d68708f8412153401cb89c5cb0995ed442ffe9e5a32487401fd9179985a84`.

With r containing (ok = false) and (ok = true), P and its parent keep only the true row.
Q and its parent keep only the false row. With r empty all four return the same typed
empty relation. No two of the four program pins agree.

## 3. Publish P

Use K from [the proof cases](proofs.md), all times absent and one contextless pointer with
role "rhizomatic.program". Its target is Bytes with media "application/cbor" and contents P.
The contents start with length header 58 6e. The whole assertion occupies 223 octets.

```text
88747268697a6f6d617469632e617373657274696f6e0269707265766965772e
315820d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f7
07511af6f6f68183727268697a6f6d617469632e70726f6772616d8303706170
706c69636174696f6e2f63626f72586e88727268697a6f6d617469632e70726f
6772616d0269707265766965772e31818361726872656c6174696f6e820d820e
8182626f6b008080818261668365776865726581617283656669656c64816372
6f77626f6b8183646b656570820d820e8182626f6b0082616664726f7773f6
```

Ref `fa632fb79094fad8c6436d994048c21dca35f08f304bba58a346f046072e8681`.

Use this Ref in the chapter 02 signing message. Replacing K by J gives a different publication
of P. The author proof must cover the new Ref. Adding a pointer with a different role also
changes the Ref while preserving P's pin. Repeating the program pointer gives a valid ordinary
assertion that cannot serve as a program publication. Replacing the contents by the raw pin
of P fails admission against the expected pin of P. No example here supplies a signature or permission to execute.

## 4. Syntax distinctions

The following are expression and operation fragments. Names in prose below stand for
well-typed operands. Treat each complete expression as checked in the stated environment.

| Item | Meaning or result |
|---|---|
| ["literal",[1,[1,2]]] | Number 1/2 |
| ["none",[11,1]] | None of Option(Number) |
| ["some",["none",1]] | Some(None of Number), a different value of the same type |
| ["record",[]] | Empty record, also the empty tuple |
| ["tuple",[]] | invalid-program |
| ["field",["row"],0] | First field of a nonempty tuple, invalid on named record R |
| ["set",0,[["literal",[0,true]],["literal",[0,true]]]] | Valid constructor with two contributing expression positions, one resulting Bool |
| ["literal",[[13,0],[true,true]]] | invalid-program, duplicate literal set member |
| ["values",[14,[]],[]] | Empty relation of empty records |
| ["values",[14,[]],[["record",[]]]] | Singleton containing the empty record |
| ["values",[13,[14,[]]],[]] | invalid-program, first argument must be a record type |

### Endpoint or earlier row

For [the same-named field case](discovery.md#4-which-proof-does-the-reader-need) let G be
the relation parameter "grants", and let "K" be a Key value parameter. Inside a correct rule
the following test checks a previously supplied signer set.

    ["exists", ["grants"],
      ["field",["row"],"source"],
      ["field",["row"],"ref"],
      ["member",["param","K"],["field",["field",["row"],"g"],"sourceSigners"]]]

No endpoint lookup is named. Replace "g" in the predicate with "pair". Now every candidate
pair requires the strict source proof response. Access to the same field in a later test,
including an unchosen branch, also binds it for the entire rule. Outside a correction rule
the exists form is invalid. The constant suppress rule is [[], "suppress"].

## 5. Refusals and order

Vary P or its parent independently. For byte changes use valid adjusted lengths, hashes and
import pins except where the fault itself concerns them. Keep the expected interface fixed
unless a row says otherwise. Standalone checks do not bind arguments or resolve imports.

| Variation | Expected |
|---|---|
| Append null to P or encode generation 2 as 18 02 | invalid-encoding |
| Replace generation by 3 and truncate the last octet | invalid-encoding |
| Replace profile by "preview.2" and remove the output section | unsupported |
| Replace the domain by "rhizomatic.value" | invalid-encoding |
| Use "WHERE" or give where one extra operand | invalid-program at instructions[0] |
| Give the output type R instead of T | invalid-program at outputs[0] |
| Replace "rows" with "keep" in P's output operand | invalid-program at outputs[0] |
| In the parent change the call argument kind to "value" | invalid-program at instructions[0] |
| In the parent repeat "keep" in the call selection | invalid-program at instructions[0] |
| Parent alone with a well-formed import | Standalone valid, evaluation invalid-program at imports[0] without P |
| Parent supplied Q instead of P at the unchanged child pin | invalid-program at imports[0] |
| Parent supplied P and Q under P's pin | invalid-program at imports[0] |
| Parent with faulty call and matching child of generation 3 | unsupported at imports[0] |
| Parent with faulty call and matching truncated child | invalid-encoding before evaluation |
| Parent with omitted child and unrelated malformed table entry | invalid-program at imports[0] |

For a call to a child declaring parameters z then a and ports y then b, assign z before a
and select y before b when both are requested. Reversing either sequence gives invalid-program
at the call. A record constructor with fields z then a has the opposite constraint. Its field
names must be in Text order, a then z. The program decoder never fixes either order.

## 6. Boundaries between checks

Fable supplied the following variations. Each starts afresh. Use the original interface
where an altered child is pinned.

### Import or child

- Give the parent of P the empty expected interface [[],[],[]], no instructions and the
  output ["keep",T,["r"]]. Those 118 octets have digest
  `f1e6296175d514d394d4c6de05c0fac140c8f3073a7f9aa8296b91c3a66253f2`.
  Even standalone, refuse invalid-program at imports[0]. A duplicate port label or a
  shared name between a parameter and slot of the interface fails there too.
- Append null as a fourth item inside P's output declaration. The resulting 111 octets
  have digest `6805a3caa83bb5c4c4d56164230e5b4b409c2ee003e03f3a3d46128f977d1b12`.
  Alone this gives invalid-program at outputs[0]. Its re-pinned parent has digest
  `3cd866bc4155f4f70b4b5bf92ff6e7b3ae785784b792281e9e7969e95b2d27fb`.
  With both supplied refuse invalid-program at imports[0]. There is no child interface.
- Instead give P the well-shaped output operand ["missing","rows"]. The interface
  agrees. Its re-pinned parent fails invalid-program at imports[0]/outputs[0].
- Give a parent two pinned imports, the first of generation 3 and the second truncated.
  Framing the reachable items gives invalid-encoding before either profile is judged.

### Binder scope

In a correction rule use one case on sourceHeader and another in a later test on
targetHeader. Bind h in each Some arm and return a Bool in every arm. With h otherwise
unused these disjoint bindings are legal. Move the second case into the first Some arm,
accessing the same targetHeader. Reusing h gives invalid-program at the correction
instruction. The same applies if the second case is inside a matching predicate there,
accessing targetHeader through its pair. Even one binder h conflicts with a later
instruction named h. The fault is at the instruction containing the binder.

### Publication or program

Take P with the tag "WHERE" in place of "where". The 110 octets have digest
`7ddbc64d035dc2244f4c3faf1d1bbf1370e542ae4cba9560edf2f2928963b179`.
Publish as in §3, recomputing the Ref and using that digest as expected pin. Admission
succeeds. Evaluation refuses invalid-program at instructions[0]. With the expected pin
of the original P instead, refuse invalid-publication without evaluation. With both the
old Ref and old pin, address-mismatch comes first. With a matching Ref and digest, a
truncated program also passes publication admission, then fails framing with invalid-encoding.
