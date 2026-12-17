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

## 7. Run the pinned lab policy

Start with [P and Q](#1-a-filter-and-its-fork) on the two rows
of §2, then on the empty input. Here and below hash a complete
[standalone value](../../spec/alg2/05-typed-bytes.md) for each
argument or result. Program pins hash the program item itself.

| keep | Octets | SHA-256 |
|---|---:|---|
| P, true row | 42 | `1b53d802eddd57cfadaffcee12dc65373f8a8b2fd5b492d2d4beba7daa9e1a60` |
| Q, false row | 42 | `ecee467be6b5395939a7b343aec6ee7ed8bac5294fc2f16fe897505f93593190` |
| Either, empty | 40 | `d306b45d927a551308f6bc2346146c94947aea6fb07989a752257744a94521d5` |

Now take the [937 policy octets](lab/policy.cbor), pin and
[three roster editions](lab-authority.md#1-fixed-inputs).
Use the types and names of [21 §3](../../spec/alg2/21-lab-authority.md#3-the-portable-rule).
Supply g with the edition's assertion Ref and the roster value
inside that assertion. Assume the reader has already checked
and authorized the inputs. Use history and one component R in s.
For q ask for O1 alone, using questions 0 and 1 at Withdraw with
[these responses](coverage.md#6-what-backs-each-response-at-withdraw)
and [these observations](receipts.md#all-21-questions-at-withdraw).
Ask for both output relations here so the witness column can be
compared directly. No comparison record is needed.

| Value | Octets | SHA-256 |
|---|---:|---|
| q | 76 | `c26a41e1ac98cd3d711705b13818f9710ac7e347f6b2667318c050bdb3ce5bb0` |
| g at 01 | 227 | `4ce955a6f45b62dbbec0602aeb52d58bada06d35bb3d5f4983383e58ad03a682` |
| g at 02 | 227 | `4458cde4b0b24bdb0e5ae7d249d3bdb965e8e4b14a266c2bf9e62f2d922a5d6d` |
| g at 03 | 193 | `f13c9bb785fc095c883756ba5df8ee1df236004b9f4b22e3d537a95b40d851d1` |
| h and v, also m at 01 and 02 | 251 | `618e7d0ecd2a2ca8dd05e9589847b7a4eca09fb370eec9c50c1f88c3fea43f88` |
| p | 374 | `d9d55ea4b1fc8854c94047afa9dcde55b4714cad850b3f0d7545d089cbf79b4f` |
| m at 03 | 130 | `aef49b8e9abead844a3a0d56130c2a92154724c3bfd865b05cb1bb20f3cb1948` |
| d, verdicts at 01 and 02 | 179 | `35d20855b5ce250bc23c48c561e0c9d48328cca7bfe7181cdf529d5996cd93fc` |
| w, support at 01 | 223 | `83307787589c55e3bc56cfcc02a2868cb573ff94a15bc35d26f966aae7649004` |
| w, support at 02 | 223 | `10ce1b3e4b1e52c500b2b1e938b0f5b2143c96c0a64eac68175dca8e506d3729` |
| d at 03 | 106 | `7327c8aa7647f2749b059a06fbb2e937dba22ec3af6de1a73c317c463df4ad9f` |
| w at 03 | 116 | `4424edad257ec94c1e8fdf4b538a19c5ee7709547c3bb9aa7d1fbf15370e58d3` |

At 02 the roster Ref changes. The projection d drops the
witness field, so the verdict stays fixed. At 03 the same
header still matches the proof. The membership test at m
rejects that header. With q empty, w and d have the same
empty values as at 03, but m has no input row to reject.

For the [two-body examples](lab-authority.md#3-which-signer-which-body)
with all four proofs, h has B then A. In p the order is Q,
C, P, P2. B matches row 0 and A matches rows 2 and 3.
Row 1 signs the right Ref under the wrong key. The two
matches for A give one header at v.

### Change one test

Wrap only the predicate of m in ["not", predicate]. This
exercise uses a different rule with the same interface.
The 942 octets have pin
`798d44bf44d15e4f31a2c96e34c0b4f5492b8273fd985c22e765e80ced99ea97`.
On O1 the new rule gives empty d and w at 01 and 02.
At 03 it gives the original 01 verdict and support with
r3 instead of r1. That support occupies 223 octets with
digest `f0a2bae064d41faf0bd77e506ef82d2ed3d7a6a5c1c916f9d58b01207a59e3b2`.
This fork confers no authority to speak for the lab.

### Ask for a different output

Start again from the original policy. Insert this declaration
immediately after h, then append three outputs in the order shown.
Use H for the entire type of h.rows, including Set and key.

    ["again",["read","s","body",["q"]]]

    ["asked",I,["q"]]
    ["headers",H,["h","rows"]]
    ["copy",H,["again","rows"]]

The 1,216 octets have pin
`45188720f356eeec0cc13096a79c9d3862a35f65802178e8b198f5421d072bc5`.
On O1 at 01 the results named in the original policy stay
the same. Number each distinct request from zero on first use.

| Selected labels in caller order | Instructions run in order | Request number per read | Labels returned in order |
|---|---|---|---|
| asked | none | none | asked |
| copy | 1 | 0 | copy |
| copy, headers | 0, 1 | 0, 0 | headers, copy |
| support | 0, 2, 3, 4, 5 | 0, 1 | support |
| verdicts | 0, 2, 3, 4, 5, 6 | 0, 1 | verdicts |
| copy, support, verdicts | 0 through 6 | 0, 0, 1 | verdicts, support, copy |

Withhold the proof answer. The first three selections
still succeed. The last three refuse `incomplete` at
instructions[2], including when that is only the second
read run. Omit g instead and even asked alone refuses
`invalid-binding` at parameters[1]. Give d a forward
reference by appending a new instruction and making d
read its rows. Even asked alone then refuses `invalid-program`
at instructions[6].

Finally take the original policy with fresh evidence at R.
Commit to a complete empty body answer for O1 and retain
the proof answer with its required body. Each response
passes alone. Read together they expose the missing header
at instructions[1]. Swap the h and p declarations and the
second read still refuses `incomplete`. A complete empty
proof answer beside a present header is consistent and
yields empty verdicts and support.

## 8. Which mappings earn a second lookup?

Use the common middle of [One and Two](handoff.md#2-run-each-rule).
The report and budget each have an incoming link. The reader needs
both links on the same act, at the right positions, then a proof
from its claimed author J. This question stops before correction.
A withdrawn mapping can still pass it.

### The program

Keep the program prefix of One, its first two parameters report
and budget, its single slot declaration for maps and no imports.
Take instructions 12 through 22 inclusive in order, unchanged.
Renumber from zero. Append this instruction and use exactly these
three outputs. I is Set({ref Ref}) and H is the complete body
response type Set({key {ref Ref}, value Header}).

    ["again",["read","maps","body",["d","rows"]]]

    ["found",I,["ids","rows"]]
    ["signed",I,["d","rows"]]
    ["checked",H,["again","rows"]]

The 1,422 program octets have pin
`7d695490646524fc1c9f62ea07bc144127e0bc00e9d93609bb87795210b052aa`.
The instructions from Two give the same bytes. The repeated read
makes the dependency on the proof visible even when the earlier
headers already supply every answer.

Use [Withdraw](handoff.md#4-what-must-travel), report O1,
budget E and maps bound to M alone. Use the two Ref values,
without wrapping them in records. Keep the stipulated permissions,
history, revisions and trust. Use [these question numbers](receipts.md#4-which-question-did-the-archive-answer)
and [row witnesses](coverage.md#6-what-backs-each-response-at-withdraw).
Give each answer one copy of each required body, with no extras.
Number distinct requests from zero on first use.

| Local instruction | Rows in order or inputs kept | Question numbers | Request numbers |
|---|---|---|---|
| 0 keys | budget E from expression 1, measurement O1 from 0 | | |
| 1 hits | b at 1, a at 1, b at 0, a at 0 | 5, 4 | 0, 1 |
| 2 reports | hits 2, 3 | | |
| 3 limits | hits 0, 1 | | |
| 4 both | reports 0 matches limits 0, reports 1 matches limits 1 | | |
| 5 ids | b, a | | |
| 6 bodies | b, a | 8, 6 | 2, 3 |
| 7 proofs | b, a | 9, 7 | 4, 5 |
| 8 issued | bodies 0, 1 | | |
| 9 verified | issued 0 matches proofs 0, issued 1 matches proofs 1 | | |
| 10 d | b, a | | |
| 11 again | b, a | 8, 6 | 2, 3 |

In hits, context is None on both keys and budget sorts first.
Within each key, b precedes a by Ref. At 6 and 11 both local
demands 1 refer to the same request 3. One key comes from ids
and the other from d. The latter depends on the proof for a at 7.

Hash each [standalone typed value](../../spec/alg2/05-typed-bytes.md).
The last four lines concatenate whole items in the indicated order
for transcription only. Use raw observation Refs for pins.

| Item | Octets | SHA-256 |
|---|---:|---|
| keys | 158 | `57905d7cd27cc48b4db935e28fe6bba068eabb2a81449b4be6113576e89e3577` |
| hits | 658 | `599dccc16ae1a57e0fe3805c6fb05e6c78d2e02509ef8c71f705ad7bb355c140` |
| reports, both | 402 | `789c98b39ac1f63441aa92d639ad9f04037b398e470a1670f021235992a4ab99` |
| limits | 382 | `94541c667a64fcfc8b5f96694369674ae349a03cd940442338379d9b2702bca8` |
| ids, d | 111 | `1486c930ba7e9997fb352c0c2211eee5bf8ef82b9ceeb6199c353162513a300d` |
| bodies, issued, verified, again | 372 | `55592ef7bcf9b9917f805eb6fb2fd90079fc719c088dcd8f4d18d641699e59ee` |
| proofs | 666 | `2d7ce94d7bc1c58860be9f72e9c05d2211111fadd73c0ce007bc9881ba3679e3` |
| All twelve results, instruction order | 4,378 | `2b7c8f06d9e58c55904cfe7a6529821edbd38cf4b3ea658fe92796990fa20294` |
| Questions, request order 0–5 | 613 | `870670f49bf1cde0c3e840815efd560f1dd54d467206dc168919940ad884da98` |
| Pins, same order | 192 | `f314c27e5af376ed5a6c4c5c44c2e29ee564ec973bfac79c561e572741538c87` |
| Responses, same order | 2,034 | `45b9bff763ed463d83a4e7b264d5437a681c4afea4384da8ba6c14df79d6a6a0` |

Select found alone to run 0–5. Adding signed runs 0–10.
Selecting checked alone runs 0–11. Asking for checked, signed,
found in that order returns found, signed, checked. No output
selection changes the program pin.

### Same incoming links, different proofs

Start each variation afresh. For changed commitments stipulate
fresh evidence and a new revision throughout. Keep the order
and numbers above as names for the corresponding questions.

- Give a complete empty proof answer for b. Both links and
  headers remain. Row 0 of issued has an empty match group.
  Row 1 matches proof row 0. Now d contains only a (76 octets,
  `e073e3f7f8b4b663a58d540801a8f61ecf696e7e92ef93f9ca5578551f5ca0a3`).
  At 11 local demand 0 reuses request 3, local demand **1**
  at 6. The one header occupies 251 octets with digest
  `ee1a487fb36adb7847c9752a8499e5ecdf0af0106dc6bb8d1cd2445484d1ebe8`.
- With both proof answers empty, d is empty (41 octets,
  `9e33819608f6e29b2504c5bb86cc5da9daac19758760cab103b1aff04c7bec6b`).
  The demanded read at 11 takes zero keys. Its empty H is
  the 130-octet value in §7.
- Withhold b's proof response instead. For checked or signed
  refuse `incomplete` at instructions[7]. Finish both questions
  there. Return no found rows even if found was selected too.
  Found alone still succeeds.
- Commit to an empty **body** answer for b. Its incoming
  occurrences already established that header in M. Refuse
  `incomplete` at instructions[6] before requesting proofs.
  Withhold the body answer and the same site refuses, even
  though earlier evidence carries the bytes.
- Remove b only from the budget response. Its measurement
  witness implies the missing occurrence. Refuse at 1 even
  for found alone. Remove b from both incoming responses
  instead and the remaining act a passes. With both incoming
  responses empty, checked executes all four reads. Only
  the first issues requests.

### All first stops

For checked, vary each incoming answer independently over
withholding and complete commitments to each subset of a,b.
For each reached header and proof question vary the answer
over withholding, a committed empty set and the original row.
A withheld answer supplies no candidates. For a returned subset
supply only the bodies behind its rows. Stop varying a branch
once that read has refused. These are checks of the supplied
evidence, including deliberately contradictory commitments.

| Outcome | Distinct deliveries | Derivation |
|---|---:|---|
| incomplete at 1 | 21 | Of 25 pairs of incoming answers only four equal, supplied subsets pass. |
| incomplete at 6 | 12 | For the four subsets of sizes 0,1,1,2 there are 1 + 3 + 3 + 9 header deliveries. Only four supply every required header. |
| incomplete at 7 | 7 | Of the corresponding 16 proof deliveries, 1 + 2 + 2 + 4 are complete. |
| Success | 9 | Each act is absent, present without proof or present with proof. |

Keep every surviving act in found and only those with a proof
in signed. Checked takes the headers for signed. None of the
49 deliveries requires a second physical answer for a question.

## 9. The same policy at two call sites

Can two checks of one report share every request and reach
different decisions? Use [§7](#7-run-the-pinned-lab-policy)
with the same history, authorizations, lab, report O1 and
signed answers. Authorize both argument flows, both uses
of R and reuse of the observations. For this comparison
the reader accepts each named roster separately. Supply
the [policy](lab/policy.cbor) directly by its exact pin.

### Three parents

Take [One](handoff/one.cbor) or [Two](handoff/two.cbor).
For Gate keep the prefix through the profile, parameters
report and g in order, only the lab slot, the eligible
import and instructions 0 and 1 unchanged. Give Gate just
this output, writing V and W for the full types of
verdicts and support in the imported interface.

    ["before",V,["check","verdicts"]]

For Twice start from Gate. Append a value parameter next
of the same type as g. Append this instruction and then
these two output declarations, in order.

    ["recheck",["call","eligible",
      [["q","relation",["obs","rows"]],["g","value",["param","next"]]],
      [["s","lab"]],["verdicts","support"]]]

    ["after",V,["recheck","verdicts"]]
    ["support",W,["recheck","support"]]

For Outer keep Twice's prefix, parameters and slot. Replace
the rest. The only import is compare with Twice's exact pin
and interface. Give Outer this one instruction and output.

    ["run",["call","compare",
      [["report","value",["param","report"]],["g","value",["param","g"]],
       ["next","value",["param","next"]]],
      [["lab","lab"]],["before","after"]]]

    ["decision",V,["run","after"]]

The last three rows use [the §7 fork](#change-one-test).
Change only the required pin in each importer, through the
root. The interfaces stay fixed.

| Program | Octets | SHA-256 |
|---|---:|---|
| Gate | 755 | `9b472320a91de4db5a604d39634ddfd9f034ea935f0d5aed0b6e1a57fea6351c` |
| Twice | 1,163 | `d58e8e7eaa6d4009a040d236c113c64bd808b97bb967a414c76adbbcf0de88da` |
| Outer | 1,010 | `1e505807b1823f164f5348825147db716513af1879a4270183357b734181e819` |
| Gate with fork | 755 | `076efe1ff69bcd4d3fdd16c9b584c0ca26f7a22884e759e646f8cbf71c345d5d` |
| Twice with fork | 1,163 | `2c1bfa9bd53190b91ad95c324ebbdc95dd103e19e6221672ab0867d0c28f5fc9` |
| Outer with fork | 1,010 | `5bf330a84b593f15c78e54d0a499b6e70176a324f1a3a0b756b6cff068e8a586` |

### Which roster did each check use?

Bind report to Ref O1 and lab to R. Use g at 01 and
next at 02 first. Select before in Gate, all three
labels in Twice and decision in Outer. The verdicts are
byte-identical. Twice's two w rows name different roster
Refs. Only the second call exports support to Twice.
Use the [§7 bytes](#7-run-the-pinned-lab-policy) for
each argument, intermediate row set and result.

In Twice, obs constructs q once. Each demanded call runs
the six policy instructions in order. Write 1/0 for
instructions[1]/instructions[0]. Number distinct requests
from zero. In all cases only R's body and proof questions
are sent, once each, in that order.

| Twice selection | Read sites in order | Shared entries | Root result order |
|---|---|---|---|
| before | 1/0, 1/1 | 0,1 | before |
| support | 2/0, 2/1 | 0,1 | support |
| after | 2/0, 2/1 | 0,1 | after |
| support, after | 2/0, 2/1 | 0,1 | after, support |
| support, before | 1/0, 1/1, 2/0, 2/1 | 0,1,0,1 | before, support |
| after, before | 1/0, 1/1, 2/0, 2/1 | 0,1,0,1 | before, after |
| support, after, before | 1/0, 1/1, 2/0, 2/1 | 0,1,0,1 | before, after, support |

Even for support alone the call at 2 selects both outputs
and runs d. Outer consumes only after. Its call selects
before too, so prefix the last row's four sites by 0.
The call at 0/2 still returns support to Twice. Outer
cannot name that port on run.

Vary g and next independently over the three editions.
Before follows g. After and support follow next. At 03
v still keeps O1, m rejects it and both results of that
policy are empty. Thus for 01 and 03, before accepts and
after is empty. Reverse the arguments and the judgments
reverse on the same two requests. The fork accepts only
03. Its support at 03 has the §7 fork digest.

### Which path failed?

Each variation starts afresh. Adjust pins through the
root after edits unless the test breaks resolution itself.

- Withhold R's proof answer. Gate refuses `incomplete`
  at 1/1. In Twice use the first proof site of the
  selection above. In Outer the failure is at 0/1/1.
  Return nothing else. Withhold the body instead and
  stop one instruction earlier in that same child.
- Supply Outer and Twice but omit the policy, or supply
  only the fork at the original policy pin. Refuse
  `invalid-program` at imports[0]/imports[0]. With a
  matching policy whose v names an unknown operand,
  append instructions[2] to that import path. Changing
  the selection cannot hide either fault.
- Keep Gate's call as written but export support from
  check. Refuse `invalid-program` at outputs[0]. The
  same label exists in the interface but was never
  selected. In Twice omit the binding of next. Even
  before alone gives `invalid-binding` at parameters[2].
- In Outer change compare's selection to after alone.
  Withhold the proof. Now the refusal moves to 0/2/1.
  Keep the new Outer but supply only the fork of Twice
  under the unchanged import pin. Validation now fails
  at imports[0] before any request.

### A contradiction across a call

Use the two individually valid responses at the end of
[§7](#ask-for-a-different-output). At one revision R
commits to an empty body answer for O1 and a proof answer
carrying O1. Let Body and Proof each declare the
policy's q and s alone. Give each one instruction, h or p
respectively from the policy. Each exports that instruction's
rows as result at its exact response type. Each succeeds
alone. Body records a miss.

Use a parent taking the same q and s. For each operation
below use either the corresponding read directly, or a
call to the indicated import with q, s and result selected.
Use distinct instruction names. Export and request both
relations. For either order of the root selection the
answer is `incomplete` at the following site.

| Instruction 0 | Instruction 1 | First contradiction |
|---|---|---|
| Read body | Call Proof | 1/0 |
| Call Body | Read proof | 1 |
| Call Body | Call Proof | 1/0 |
| Call Proof | Call Body | 1/0 |

In each row request just the output of instruction 1
instead. Only that operation runs and it succeeds.

### Two calls to Body

At a fresh revision give R the O1 body and no body for
[budget E](handoff.md#1-what-to-trust-for-this-exercise).
Supply complete signed answers to both body questions.
Use Body from above. The parent takes two relation
parameters first and second of q's type, bound to {O1}
and {E} respectively. Map s to the same lab slot at
both calls. Call Body with first then with second and
export both result ports under distinct labels.

Ask for both outputs. Request 0 asks about O1 and
returns the §7 header. Request 1 asks about E and
returns the empty header relation of §7. Each call
has local demand 0, its own argument and its own key.
Only the second records a miss. Swap the arguments
on the same plan. The question order and results
reverse and the miss moves to the first call.

## 10. One store in two slots

Which read needs the archive's answer even when M has
both headers? Use the [Withdraw bindings](handoff.md#2-run-each-rule),
the four indexed slot declarations of One or Two and
the [signed evidence](handoff.md#4-what-must-travel).
Authorize these programs, combinations, argument flows,
key flows and reuse. There are no restrictions at calls.
This question concerns the headers alone. A header in
this result says nothing about standing.

### Two directions

Use the [§8](#8-which-mappings-earn-a-second-lookup)
types I and H. Take q of type I with keys b and n in
that order. Each program starts with the prefix through
the profile in chapter 11. Here are the remaining five
sections of the child, Compare, in order.

    [["q","relation",I]]
    [["look","indexed"],["check","indexed"]]
    []
    [["h",["read","look","body",["q"]]],
     ["ids",["project",["h","rows"],["field",["row"],"key"]]],
     ["v",["read","check","body",["ids","rows"]]]]
    [["seen",H,["h","rows"]],["again",H,["v","rows"]]]

For the parent use the same parameter section. Copy the
slot section of One unchanged, in order lab, engineering,
maps, changes. Write C for Compare's pin and F for its
exact interface, with ports seen and again. Use these
imports, instructions and outputs.

    [["compare",C,F]]
    [["out",["call","compare",[["q","relation",["q"]]],
             [["look","maps"],["check","changes"]],["again"]]],
     ["back",["call","compare",[["q","relation",["q"]]],
              [["look","changes"],["check","maps"]],["seen","again"]]]]
    [["viaMaps",H,["out","again"]],
     ["viaChanges",H,["back","again"]],
     ["allChanges",H,["back","seen"]]]

Bind lab to R, engineering to E, maps to M and changes
to (M,A). Writing changes as (M,(A,M)) gives the same
binding. Lab and engineering must be bound even though
neither receives a question. Ask for all three labels.

| Item | Octets | SHA-256 |
|---|---:|---|
| Compare | 407 | `9e06a073938c6d268ab01690dcd418c229e8935f73f4a455eb9ac728c8c61ef3` |
| Parent | 947 | `05cd958ddd66319a07d0d4aa230ac744f2ea8c53bb2870b111c61c55061c59fd` |
| q and both ids | 111 each | `f52553f0750c0a820bb9fff197af2fe8baa82a3a0c343f46a2b5c51bad47b236` |
| Each h and v, hence each root result | 372 each | `cc4f2ac2a70f3be9d72283ba5d2eabb98314174b2e04e3758f6c3fc791067305` |

### Same rows, different uses

Number requests from zero at first use. Use the
[question numbers and row witnesses](coverage.md#6-what-backs-each-response-at-withdraw)
and the [path notation](#9-the-same-policy-at-two-call-sites)
of §9. Within a read take each key in turn and visit the
slot's components in order. The last column lists local
demand positions with a complete empty answer.

| Site | Root slot | Questions | Entries | Misses |
|---|---|---|---|---|
| 0/0 | maps | 8,10 | 0,1 | none |
| 0/2 | changes | 8,18,10,19 | 0,2,1,3 | 1,3 |
| 1/0 | changes | 8,18,10,19 | 0,2,1,3 | 1,3 |
| 1/2 | maps | 8,10 | 0,1 | none |

- Both header rows come from M. Follow n at row 1
  to demand 1 in maps and demand 2 in changes. Both
  point to local row 0 of entry 1. In changes demand
  3 records A's miss for the same key. At 0/2 the
  key came from ids row 1 through h row 1. At 1/0
  it came directly from q.
- Use the following checks on concatenations in entry
  order 8,10,18,19, with no framing. Pins are the four
  raw observation Refs. Responses are standalone values.

| Items | Octets | SHA-256 |
|---|---:|---|
| Questions | 356 | `886c6b6a585d0f03d80ba8aa7a8675821fcac1f1f5519fef6b2a7b45ed2a1fc5` |
| Pins | 128 | `fd71018322987d66d175e81465b4400d575de45692a5ae589d84f4ab284bdb14` |
| Responses | 762 | `67dcc9706774a85b520d5b20ca0295cb9e31d6e100926a02016272be86251d0c` |

Each variation starts afresh.

- Reverse changes to (A,M). The wide reads now use
  entries 2,0,3,1. The misses move to 0,2 and n comes
  from demand 3. The outputs stay fixed.
- Select allChanges alone. Back still selects again.
  The sites are 1/0 and 1/2. Number entries afresh in
  question order 8,18,10,19. The last read uses 0,2.
  Select viaMaps alone instead and keep the first
  two rows of the original table.
- Withhold A's answer at b. Refuse incomplete at 0/2,
  or at 1/0 with only allChanges selected. Withhold
  M's answer at n instead and stop at 0/0 or 1/0
  respectively. Ask no later question.
- Replace the holdings at fresh revisions. Let M have
  only n and A only b. Give complete signed answers.
  Out asks changes only about n. Back asks it about
  both keys, including the first use of A at b.
  Both viaMaps and viaChanges contain n alone, while
  allChanges contains b and n. The n-only header
  relation is 251 octets with digest
  `b072300fa4eecb79d6d370968f977d5af9d8f94c6a0362982fa9e0c17035fcb3`.
  Now withhold A's answer at b. Refuse at 1/0 for
  all labels. Selecting viaMaps alone succeeds.
- Give A a copy of both bodies at a fresh revision
  while M retains both. Each changes row now has two
  contributors. The maps rows still have one apiece
  and all three output values keep their bytes.
- Omit engineering and refuse invalid-binding at
  slots[1] before any request. Also omit q and the
  first fault moves to parameters[0]. An additional
  binding of an unknown slot moves it to root.

## 11. Which keys may reach a narrower store?

A parent can see b and n. Its last call returns only n.
Can that child still learn the key of b? Who had to allow
the disclosure? Use [§10](#10-one-store-in-two-slots),
[authority across calls](programs.md#4-authority-across-calls)
and [immediate parent positions](invocations.md#2-pass-one-narrowed-source).
Count paths in call instruction ordinals, starting at zero.

### Give the child the keys

Keep Compare and Parent from §10 byte for byte. Use Parent's
pin and exact interface for P and F below. Add this root,
Window, using the same prefix, q, I and H as §10.

    [["q","relation",I]]
    [["lab","indexed"],["engineering","indexed"],["catalog","indexed"]]
    [["pair",P,F]]
    [["h",["read","catalog","body",["q"]]],
     ["ids",["project",["h","rows"],["field",["row"],"key"]]],
     ["ask",["call","pair",[["q","relation",["ids","rows"]]],
             [["lab","lab"],["engineering","engineering"],
              ["maps","catalog"],["changes","catalog"]],
             ["viaMaps","viaChanges","allChanges"]]]]
    [["original",H,["h","rows"]],["limited",H,["ask","viaChanges"]]]

Window occupies 1,017 octets with pin
`c390d557fd84853b3ba22ab81fa6b917f770c69f6cb19a60f1a07941f4694006`.
Supply q with b and n. Use history and the Withdraw
bindings, with lab = R, engineering = E, catalog = (A,M).
Authorize the closure, all resulting slots, combinations,
restrictions, argument disclosures, key flows and reuse.
For this exercise use the fixed trust choice (54,08)
in hex for all components, K as issuer and J as observer.
Request both outputs. Apply these restrictions in the
notation of [13 §2](../../spec/alg2/13-invocations.md#restrictions-at-calls).

    [[[2],2,[[1]]],
     [[2],3,[[1,"D",h'03',[]]]],
     [[2,1],1,[[0,"D",h'03',[]]]]]

Boundary 03 of M excludes b and admits n. Establish it
as a proper narrowing of 01. D keeps source 4d, revision
02, no cutoffs and M's trust choice. Give it fresh
complete receipts with qualification 1 and observations
with token 01, signed as in [06 §2](../../spec/alg2/06-receipts.md#2-two-ordinary-assertions).
Use the empty H at b and the n-only H at n. Supply n
again as a witness there. Use the §10 evidence for A
and M. Never use a receipt for M to cover D.

| Item | Octets | SHA-256 |
|---|---:|---|
| D body b | 89 | `33b3d3a04014241bba41df634a33c3f7776a181705ba0793739b29f6a017000f` |
| D body n | 89 | `b611d303ae7b7df2a04c62e869c18b63a9a398bb1bdce04c1b6d80cfbc090475` |
| D observation Refs, b then n | 64 | `632805dd9b0ccb202c750825aa680cbf651a5987cb0d711513afa05361b49ee7` |
| All questions | 534 | `e00ba71ae6406a84d4381149ef2bd09e6dc143037b0d695477928eae11ffaa21` |
| All responses | 1,143 | `2b86159432973a202a5f1a254ccb3a8a1b59376a7506110df37ad8e1897912f5` |

Concatenate without framing in first-use order. The first
four questions are 18,8,19,10. The final two go to D.

### Follow the decision to disclose

| Read | Slot | Components | Entry numbers | Local misses | Rows by Ref |
|---|---|---|---|---|---|
| 0 | catalog | A,M | 0,1,2,3 | 0,2 | b,n |
| 2/0/0 | look | M | 1,3 | — | b,n |
| 2/0/2 | check | D | 4,5 | 0 | n |
| 2/1/0 | look | D | 4,5 | 0 | n |
| 2/1/2 | check | D | 5 | — | n |

- Original is §10's 372-octet H. Limited is its 251-octet
  n-only relation. The two arguments passed by Parent
  both contain b and n. Even the second Compare, with D
  in both slots, receives b from Window's ids. Its first
  read sends b to D. Its second read sends only n.
- Entry 5 has three uses. At 2/0/2 and 2/1/0 follow D
  through changes to position 1 of catalog. At 2/1/2
  follow D to position 0 of maps, then M to position 1
  of catalog. These are two different derivations of
  one component. All three uses lead to its one answer.

Start each change from the original inputs.

| Change | Outcome |
|---|---|
| Select limited alone | All five reads, only limited returned |
| Select original alone | Only read 0, no call entered |
| Withhold D's empty answer at b | incomplete at 2/0/2, even for limited alone |
| Also keep M unchanged at changes by using [[1]] there | incomplete at 2/1/2 |
| Remove the restriction at 2/1 only | Same outputs, last read uses entry 3 at M |
| Use parent position 1 at 2/1 instead of 0 | invalid-binding at instructions[2]/instructions[1]/slots[1] |
| Remove only the restriction on maps | Same fault, since position 0 now names A |
| Remove the restriction on maps and use position 1 at 2/1 | Same outputs as the original run. Read 2/0/0 uses entries 0,1,2,3 with misses 0,2. The last use of D now derives from position 1 of maps |
| Change D's source, revision or trust alone | invalid-binding at instructions[2]/slots[3] |
| Deny the transfer of ids to Parent | invalid-binding at instructions[2] |
| Deny the second transfer of q to Compare | invalid-binding at instructions[2]/instructions[1] |
| Deny sending keys at the second Compare's last read | invalid-binding at instructions[2]/instructions[1]/instructions[2] |

All binding failures above hold even with original alone,
before any question leaves Window. Combine the last two
denials and the call fails first. Add a denial at 2/0/2
and that earlier read now wins. Add a restriction naming
a call through instruction 1 of Window, which is a projection,
and the fault moves to root. At the valid path [2,1] a
restriction for slot 2 belongs to the call at 2/1.

## 12. Which mappings reached the threshold?

The same alert can have two witnesses or just one.
Hold the measurement, the budget and all four stores fixed.
Give the reader an explicit choice among verified mappings.
This experiment leaves open which withdrawals should stand.

### Two working programs

Start with [One](handoff/one.cbor) and [Two](handoff/two.cbor)
respectively. Form At1 and At2 by making exactly three edits
to each root under [chapter 11](../../spec/alg2/11-program-bytes.md).

1. Append parameter 3, `["allow","relation",[13,[14,[["ref",6]]]]]`.
   Write I for its type.
2. Replace the entire declaration at instruction 24 with

       ["standing",["match",["d","rows"],["allow"],["row"],["row"],"present"]]

3. At instruction 25 change only the first operand from
   `["standing","survivors"]` to `["standing","rows"]`.

Keep instruction 23 and the original import of eligible.
Supply each new pin directly. Neither root carries a publication.
The only difference between the two new items is at octet
3306, starting at zero. The numerator in the test at 28
is 1 in At1 and 2 in At2.

| Program | Octets | SHA-256 |
|---|---:|---|
| At1 | 3,984 | `4fe23b64a8b1c48b4bf3447066b9755d02a3a6fd25fab5d135f20c0bfa4b0ff7` |
| At2 | 3,984 | `81ac46ad2b786e40529178b156673b799f0249ae4f4ec7c64ea25ad208f4f024` |

Use [the handoff](handoff.md) §§1, 2 and 4 at Withdraw.
T authorizes these two roots, their inputs including allow,
the same slots, flows and disclosures. Use history, edition 01,
no restrictions and no cutoffs. Keep changes bound to (M,A).
Supply allow with one row per Ref b,a,n in that order.
Select support and verdicts as ordinary outputs. A closed
run here needs only the specified evidence from the file.
It makes no claim about Replay.

### From the pointers to the one verdict

Use x and the witness notation of handoff §2. Positions below
start at zero in each input separately.

| Instructions | What survives and why |
|---|---|
| 0–1 | The policy of §7 keeps O1. Its verdict is the only selected port. All six child instructions run. |
| 2–5 | The two R pointers are observed and elapsedMs. Only row 1 passes at 3. Opening Some(1000) at 4 gives one row from input 0. Its Ref finds policy group [0] at 5. |
| 6–9 | E has one limitSeconds pointer at position 0. Opening Some(4/5) gives one row from input 0. |
| 10–11 | Both keys are true. Pair 0 comes from (0,0). It passes because 1000 > 1000 × 4/5. |
| 12–22 | Use §8 through d. Both mapping acts have the two required pointers, the claimed author J and J's proof. The rows of d are b,a. |
| 23–24 | Skip roles. Request each whole row of d. The allow groups are [0] and [1]. Row 2 of allow has no request. No lookup of n follows. |
| 25–27 | Both remaining mappings match group [0] of over. Request x once. Both acts have key x. The group [0,1] gives total 2. |
| 28–31 | Either threshold passes. Both acts find the same row of enough. Project support in order b,a. The sole verdict (x,true) has support contributors [0,1]. |

The count measures mapping acts. Both acts share an author,
measurement and budget. Reading just the verdict hides which
acts qualified. With support alone omit only instruction 31
from this run. With verdicts alone still compute support.
When returning both labels put verdicts first.

### Change the choice

Keep any subset of the three rows of allow. Adding or
removing n has no effect on any result below. With just
a as input, b misses and a finds [0] at 24. With just b
the reverse holds. In each case counts has exactly the
same bytes and its contributor list is [0]. Follow that
position through acts to recover the difference.

| Allowed mappings | counts row | At1 support | At2 support |
|---|---|---|---|
| b,a | (x,2) | b,a | b,a |
| a | (x,1) | a | empty |
| b | (x,1) | b | empty |
| neither | (x,0) | empty | empty |

In every column of support the verdict is present exactly
when support has a row. With one mapping At2 still has
a passing measurement and a signed act. The rejection is
at 28. With neither mapping the request for x remains.

These are complete [chapter 05](../../spec/alg2/05-typed-bytes.md)
values before any chapter 12 wrapping. The pair at 10 and
over at 11 have identical bytes in the main run.

| Value | Octets | SHA-256 |
|---|---:|---|
| allow b,a,n | 146 | `114316e3e231709e063440c95b19d463d2d48fad513ebd8cca75aa516c3d3286` |
| ms | 218 | `c517a89797b60b4db34108a86dfc4b9768bf3153b11bdfe82c4314650e24e87d` |
| cap | 217 | `a35a8601da6590df8dc391d4d1d8102eddf937958d0dd603a12023705945a036` |
| over | 420 | `6bcc83470092c54efcc2cd6e091c16a65ef5060adbfa28b99ef59f9966347d45` |
| counts 2 | 220 | `893fa06d5ad5b47544af7bfa26a96ce3d55d22185b6957d3dc898c4d56f3be5d` |
| counts 1 | 220 | `8e5d693912cd39e51f7c9a3d233fc4a53dcda5b15b4e7a54828eac16f5489ac4` |
| counts 0 | 220 | `bea8cf441c2e5bb00e332a6fd9198aa66dbb7223ca5835c2119d61e941646d5d` |
| support b,a | 410 | `39952d6ed4cd735e480d4c314afcf1a53cfc3b91084d93b834047af5a64a1559` |
| support a | 269 | `62cc55c9037691aab464e175f04e6a836cb4018867075b872a58fd6df2200e4b` |
| support b | 269 | `de8d5f1175024ffc10a12241ce1d8a1a34bb588f622f69939f3c94a5c23e6ac0` |
| support empty | 128 | `5b2340a17a13d07e72d56e351caf2dbd13503a2e53aa407e27f3bbaeca080960` |
| verdicts with x | 225 | `35164e510d1faf67ba81f763b387ba220a15c9a5be97667b694ae2d117763adc` |
| verdicts empty | 118 | `560c8c39c37355574306ce6d06ec187408cb3a3e0fea9d2f54d490dd22efd52c` |

### What the stores must answer

Use the numbers in [coverage §6](coverage.md#6-what-backs-each-response-at-withdraw).
The sites are instruction ordinals through calls. Each
entry has one use. The order is independent of allow,
threshold and selection among the two outputs.

| Site | Store and index | Coverage questions | Run entries |
|---|---|---|---|
| 1/0 | R body | 0 | 0 |
| 1/1 | R proof | 1 | 1 |
| 2 | R pointers | 2 | 2 |
| 7 | E pointers | 3 | 3 |
| 13 | M incoming | 5,4 | 4,5 |
| 18 | M body | 8,6 | 6,7 |
| 19 | M proof | 9,7 | 8,9 |

Concatenate in entry order without separators. Use the
32-octet observation Refs for the pins.

| Items | Octets | SHA-256 |
|---|---:|---|
| Questions | 978 | `ba7a27c8882f7f9c5061656d0e65742b66ddc86a5c354b9350ac276b20ae29b4` |
| Pins | 320 | `cbb2eb996b43086abdcd607d816839e6a1e8cd43d67fcf424474f7c1a8a97e6a` |
| Responses | 3,252 | `b9eec251ab0d8745d911c82fa5102dc9cfd5bc02a25355fff62ee564d4e5d059` |
| Questions at Time(7) | 978 | `4578243702c92aeca60326be6c1a5e0592f69fa2e8f5934e628c70636d6d8a42` |

Run each change separately with the full allow input.

- Replace history by validity at Time(7) throughout.
  The bodies have no validity bounds. Keep the rows.
  Derive fresh receipts, observations, signatures and
  accepted pins for the ten changed questions as in
  handoff §4. A history observation cannot cover one.
- Edition 02 leaves both outputs fixed. At 03 the lab
  proof still matches but membership fails. At 5 the
  request misses. At 10 the right key is still true
  and the left is empty. No test runs at 11. Both
  acts pass 24 but miss at 25. The count is zero.
- At a fresh M revision remove b's author proof.
  Supply fresh coverage including the complete empty
  proof response at b. Both mappings still have headers.
  Only a reaches d, and the count is one.
- Withhold b's proof answer instead. Refuse incomplete
  at 19. A committed empty header answer for b at a
  fresh revision contradicts the incoming evidence at
  18. Refuse incomplete there before asking for proofs.
- Withhold the R proof, R pointers, E pointers or an
  M incoming answer. Refuse incomplete respectively at
  1/1, 2, 7 or 13. A refusal gives no partial output.
- Omit allow. Refuse invalid-binding at parameters[3]
  before asking a store.
- Append output `["signed",I,["d","rows"]]`. Selecting
  signed alone runs just 12–22, returning b,a. The
  whole program still checks and all declared flows
  still require permission.

## 13. Which withdrawal changed the alert?

Run the original [One](handoff/one.cbor) and [Two](handoff/two.cbor)
at Start, Withdraw and Restore. Use [handoff §§1–2 and 4](handoff.md)
with the accepted pins, choices, inputs and holdings there. Take
verdicts and support as ordinary outputs. Supply the checked roster
value of edition 01. Use history. Keep the question and output
orders below separate from transport and file order.

The only changed octet between the roots is 3633, the threshold
at 28. Neither program has an allow argument. Through instruction
22 take the derivation of §12. At 23 construct the singleton role
negates. Instruction 24 takes d = b,a in Ref order and the roles
from 23. It uses changes, the ordered union (M,A), three times.

### Follow the decisions

Use the [nine typed results](discovery.md#bytes-of-each-result)
for Start, Withdraw and Restore and the [standing links](discovery.md#a-withdrawal-loses-its-effect).
Every pair has one occurrence at position 0. The two tests give
false,true. Both claimed authors are J and the correcting
assertion has J's proof. Test 1 selects suppress in each case.
Which source stands depends on the rest of the graph.

| Snapshot | Visits | Effective suppression | At 25 | Count at 27 | Pass at 28 in One / Two | Support in One / Two |
|---|---|---|---|---:|---|---|
| Start | b,a | none | b,a | 2 | yes / yes | b,a / b,a |
| Withdraw | b,a,n | n → b | a | 1 | yes / no | a / empty |
| Restore | b,a,n,m | m → n | b,a | 2 | yes / yes | b,a / b,a |

Use the §12 bytes for counts, support and verdicts. At Withdraw
both programs retain the same surviving act a. Two rejects the
count, so its empty verdict says nothing about whether a survived.
At Restore follow cause row 3 to decision 1. Decision 0 still
records the suppression of b, now ineffective. Projecting away
the two witnesses at 31 again gives one verdict with contributors
[0,1]. Support alone skips 31. Verdicts alone still needs 30.

### The questions in execution order

Use [coverage §6](coverage.md#6-what-backs-each-response-at-withdraw)
numbers as templates. Replace revisions, rows and signed coverage
as in handoff §4 at each snapshot. At Start, 13 is empty. At
Restore, 17 has m at position 0. Add the following questions at
Restore only. Use the same negates key shape with context omitted.

| Number | Component | Index and key | Row witness |
|---:|---|---|---|
| 21 | M | body m | empty |
| 22 | A | body m | m |
| 23 | M | proof m | empty |
| 24 | A | proof m | m with J's proof |
| 25 | M | incoming negates m | empty |
| 26 | A | incoming negates m | empty |

Each line below gives one batch. Count steps, demands, rows and
entries from zero. The first seven steps use the same ten questions
as §12. All further batches belong to step 7 at instruction 24.

| Site or visit | Questions in demand order | Entry numbers at Withdraw and Restore |
|---|---|---|
| 1/0 | 0 | 0 |
| 1/1 | 1 | 1 |
| 2 | 2 | 2 |
| 7 | 3 | 3 |
| 13 | 5,4 | 4,5 |
| 18 | 8,6 | 6,7 |
| 19 | 9,7 | 8,9 |
| b incoming | 13,16 | 10,11 |
| n → b fields | 10,19,11,20,8,18 | 12,13,14,15,6,16 |
| a incoming | 12,15 | 17,18 |
| n incoming | 14,17 | 19,20 |
| m → n fields, Restore only | 21,22,23,24 | 21,22,23,24 |
| m incoming, Restore only | 25,26 | 25,26 |

At Start skip the field batch at b and finish at a with entries
12,13. At Withdraw and Restore the second use of entry 6 is
endpoint demand 4. M already supplied b's header to 18. A must
still supply its own empty response at entry 16.

At Restore follow both decisions in both directions.

- For n → b, incoming demand 0 row 0 comes from entry 10.
  The signer comes from read 1, endpoint demand 2 row 0,
  entry 14. Demand 3 at entry 15 is a completed miss.
- For m → n, incoming demand 5 row 0 comes from entry 20.
  The signer comes from read 4, endpoint demand 9 row 0,
  entry 24. Demand 8 at entry 23 is a completed miss.
- The target header for m → n comes from **read 0**, also
  the source header for n → b. Its M row is endpoint
  demand 0 row 0 at entry 12. Its A miss is entry 13.
  The two fields share a read inside the correction.
  There is no second pair of demands for that header.

Hash concatenations without separators. Uses includes the repeated
8. Entries takes each q once on first use. Responses takes the
corresponding standalone typed answers in entry order.

| Snapshot and sequence | Octets | SHA-256 |
|---|---:|---|
| Start uses and entries | 1,430 | `e6a43883313300afcd9d81865ffe9ddc1042dd06ea152f3507db524447bb4ca2` |
| Start responses | 3,708 | `a7bb4d428dc382b7a77aa7356aa0edf438e6835edfe024c7260d624305e4d623` |
| Withdraw uses | 2,192 | `c325c45e47a773667703e9cbc7b2351d6488c18b6f63b1a7466dad5e2957c818` |
| Withdraw entries | 2,103 | `a73f44287bc2290e1b63e4e397be14193de86c51bdfc21c0b6a785e3bb564b7e` |
| Withdraw responses | 5,032 | `b665358e9f0621a758b1b5b9634e690a8aa5aa5f9f1f00f4c16a5eff8d4b8f7e` |
| Restore uses | 2,776 | `aa2d303dacc32bcab9a2be325948dfde0ade7c5ee6898f51159cb517daee3022` |
| Restore entries | 2,687 | `94e0419c05613fc215e193065da944c527561c87b57d4599a556e55acaf62e01` |
| Restore responses | 6,226 | `c3f157f044eaddf183c4c1c7290fe423fc9a00f386a23512d2e15b755a116399` |

### Select an explanation

Make Trace from One by appending four output declarations. Use
each operand's exact result type. Supply the pin directly and
authorize the new outputs. The 4,528 octets have SHA-256
`06360b43f95315fd384c236d769bd7464c292c589204df04a1a120743826000a`.

| Label | Operand |
|---|---|
| signed | `["d","rows"]` |
| survivors | `["standing","survivors"]` |
| causes | `["standing","causes"]` |
| decisions | `["standing","decisions"]` |

Select signed alone. Only 12–22 run. Select any one of the
last three alone. Exactly 12–24 run, including the full correction.
The policy call stays idle in both cases. The authorization
checks still cover it and the correction. At Withdraw, omit
only A's observation for 17. Signed still gives b,a. Each of
the last three selections now refuses incomplete at 24.
Deny the correction's key flows instead. Even signed alone
refuses invalid-binding at 24 before the first request.

For the original programs with either output selected at Withdraw,
withholding any one archive response (15–20) gives incomplete at
24. Without 17 the reader can judge n → b but cannot establish
whether n stands.

Withhold only the response at 8. Both stop at 18. Withhold 20 instead.
Both still visit a, never visit n and refuse incomplete at 24.
Withhold just 16. M still witnesses n → b. Neither test needs
matching. Both visit n before refusing incomplete at 24. Withhold
the response at 1 instead. Both refuse at 1/1 in the policy.
