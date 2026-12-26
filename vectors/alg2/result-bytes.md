# Result and support bytes · preview.1

Astra assembled these items by hand under [chapter 12](../../spec/alg2/12-result-bytes.md).
Ignore whitespace inside hex. Each block is a complete item. Digests are SHA-256 over
the decoded octets. Symbolic program pins in §§3–4 and §§9–11 carry no claim of actual execution.

## 1. Same result from different programs

With an empty input the [two filters and their parents](program-bytes.md) give the same
Answer. The single field keep has type Set({ok Bool}) and zero rows. The result has
59 octets. Its final 81 80 is a one-field record containing the empty set.

```text
85717268697a6f6d617469632e726573756c740269707265766965772e316661
6e7377657282820e8182646b656570820d820e8182626f6b008180
```

Digest `7f38bb6bf61b54051842b8cc034b8def876f77af9c265236fa68f10baa062060`.

With both Boolean rows as input, P and its parent return one true row. The 61 octets end
in a record containing a singleton set containing a one-field record.

```text
85717268697a6f6d617469632e726573756c740269707265766965772e316661
6e7377657282820e8182646b656570820d820e8182626f6b00818181f5
```

Digest `036b51430082be1757b8602f586b59548664d6f29872bb53435387c9b017aa49`.

Return to the empty input and request Candidates with no designated labels. The additional
pair is [[14,[]],[]]. This observation occupies 68 octets.

```text
86717268697a6f6d617469632e726573756c740269707265766965772e316a63
616e6469646174657382820e8182646b656570820d820e8182626f6b00818082
820e8080
```

Digest `ac7f14394c72abe7b41658c1d328679b71bfc6a44d83a08d35a5bfe8e7093750`.
Projection to Answer gives the first block exactly. A different program exposing a candidate
field also of type Set({ok Bool}) with zero rows must retain that field and its type.
It cannot use this Candidates item even though both observations have zero candidate rows.

## 2. A refusal inside a call

Use the [parent that requests both Inspect outputs](programs.md#2-evidence-for-an-additional-output).
Its pointers response is missing. Every level yields incomplete at instructions[0]/instructions[2].
The two path steps have integer ordinals. The refusal occupies 80 octets.

```text
86717268697a6f6d617469632e726573756c740269707265766965772e316772
65667573616c6a696e636f6d706c65746582826c696e737472756374696f6e73
00826c696e737472756374696f6e7302
```

Digest `dfb031f7214ba0266562085ef40ddff061ecc20948c6c980c749af5fa0780b47`.
A different root program giving this same reason and path has the same refusal bytes.
Changing the final ordinal from 2 to 3 changes the refusal. Delivering the result via a
different repository changes neither the bytes nor that path.

## 3. Same answer, one fewer witness

Use verdict label v, candidate label s and unit "label". Q is Text, V is Bool and W is Text.
The question is "z" and verdict true. The witness labels are Text "J" and "K", with no claim
of authorship. The two runs expose the same Answer of 76 octets.

```text
85717268697a6f6d617469632e726573756c740269707265766965772e316661
6e7377657282820e81826176820d820e8282687175657374696f6e0282677665
726469637400818182617af5
```

Digest `09277c48de2a5648fdd1b9e4c653f81d1e7a890788ba4803e667bd25f82a726e`.

Before, Candidates has both witnesses, 137 octets.

```text
86717268697a6f6d617469632e726573756c740269707265766965772e316a63
616e6469646174657382820e81826176820d820e8282687175657374696f6e02
82677665726469637400818182617af582820e81826173820d820e8382687175
657374696f6e028267766572646963740082677769746e65737302818283617a
f5614a83617af5614b
```

Digest `2941926369ba56098dc0cc54548b8fe9954a76ce8cdaff60eac2f2e425f9ed72`.

After, Candidates has only K, 131 octets.

```text
86717268697a6f6d617469632e726573756c740269707265766965772e316a63
616e6469646174657382820e81826176820d820e8282687175657374696f6e02
82677665726469637400818182617af582820e81826173820d820e8382687175
657374696f6e028267766572646963740082677769746e65737302818183617a
f5614b
```

Digest `cedd29dd57369cc4eedb7bc5eaa1888d74b4553593806dd7bd1d448a33ca65b5`.

Use one symbolic root pin consisting of 32 octets of 01 in all four positions.
The two result digests above occur in order. The last array contains "changes", type
items 2, 0, 2 and six set payloads. Only removedSupport, the fourth set, is nonempty.
The comparison occupies 305 octets.

```text
86727268697a6f6d617469632e737570706f72740269707265766965772e3186
5820010101010101010101010101010101010101010101010101010101010101
010161766173656c6162656c5820010101010101010101010101010101010101
0101010101010101010101010101826a63616e64696461746573582029419263
69ba56098dc0cc54548b8fe9954a76ce8cdaff60eac2f2e425f9ed7286582001
0101010101010101010101010101010101010101010101010101010101010161
766173656c6162656c5820010101010101010101010101010101010101010101
0101010101010101010101826a63616e646964617465735820cedd29dd57369c
c4eedb7bc5eaa1888d74b4553593806dd7bd1d448a33ca65b58a676368616e67
65730200028080808183617af5614a8080
```

Digest `c5c09719ac87bf23ac415acd684714e87192529e4e4bf5f199313791bf053283`.

## 4. Changes of direction, disclosure and status

Start from §3 and vary one condition. Supply the corresponding actual result item when
changing an observation. Keep labels v and s. Compare each outcome exactly.

| Change | Outcome |
|---|---|
| Swap both sides | addedSupport contains ("z",true,"J"), all other sets empty |
| Supply the after observation on both sides | changes with all six sets empty |
| Supply the after Answer alone | insufficient-observation, s is unavailable |
| Supply the after Candidates but no actual program pin | insufficient-observation |
| Supply both Candidates but change one unit to "person" | incompatible-comparison |
| Change the expected pin alone on one side | incompatible-comparison |
| A pinned import fails framing before evaluation | status with missing on that side |
| A selected publication fails admission | status with missing on that side |
| A started evaluation halts at a host limit | status with interrupted on that side |
| Before missing, after withheld | status with the two distinct side tags |
| After refuses as in §2, before succeeds | status with the nested site and the before result digest |
| After interrupted and before has no actual pin | status, decided before the missing pin check |
| Both sides succeed and are aligned but the verifier cannot retrieve the after item | Original report unverified, no new comparison |

The transported after refusal above is from the Inspect example. Use that run's own
accompanying pin if known. Do not claim that an execution of the synthetic label example
issued a pointers request.

### Zero witnesses or no witness list

Keep the §3 verdict and designate s after, but return no support rows. In the after
Candidates item replace the final `81 83 617a f5 614b` with `80`. The resulting 125 octets
have digest `24315f0f6fc1370565f4d4679e4be410268af15eceb35a325fee7b71743eef0f`.
Use that digest in the comparison and replace removedSupport with
`82 83 617a f5 614a 83 617a f5 614b`. Both J and K have disappeared. The comparison
occupies 311 octets with digest `38f1bb29d538b992df914184786ecbbe23739c68aa1aaa6a92222b97c84f9ee9`.

Instead designate no candidate labels after. The empty candidate record lacks s. The outcome
is insufficient-observation. Neither removal follows.

## 5. Decoding and verification are separate

For these mutations request no expected digest unless specified. Adjust array lengths
to keep the item well framed except in the first and third rows. Those edit raw octets
with no other change.

| Change | Expected |
|---|---|
| Append the octet `f6` after the complete first result, or decode that result as a support item | invalid-encoding |
| Change result generation to 3 and remove outputs | unsupported |
| In the second result of §1, change generation to 3 and delete the final octet `f5` | invalid-encoding |
| Give an answer the empty record instead of outputs | invalid-result |
| Give outputs a field of type Bool instead of Set(Record) | invalid-result |
| Repeat the keep field in candidates or repeat a row within keep | invalid-result |
| Supply fields z then aa in outputs, even if that is declaration order | invalid-result |
| Substitute a Text ordinal, negative ordinal or empty site in §2 | invalid-result |
| Substitute invalid-publication for the reason in §2 | invalid-result |
| Use the first Answer digest as the expected digest of its Candidates item | address-mismatch |
| Omit the sixth set in changes or duplicate the removed triple | invalid-comparison |
| Use status with the original two successful sides | invalid-comparison |
| Change the removed witness J to K in §3, leaving both sides intact | Decodes, verification fails |
| Swap the two digests in §3 without changing the claimed loss | Decodes, verification fails |
| Supply a different unit on both sides of the report while the verifier expects "label" | Decodes, verification fails against the intended alignment |

## 6. Which contributors travel?

Use [Connect at 05 and Loose at 01](observations.md#8-same-answer-and-count-different-tool-records).
Select answer. Designate contributors unless stated otherwise.
Encode each relation inside its named record. Each result below
includes the domain, generation, profile and form.

The two Answer items are byte-identical. In the Candidates items
the outputs pair still agrees. Of the three contributor rows, the
last is unchanged. The first two now name (m,b) and (m,e) in
place of (m,e) and (p,e). A recipient sees the change of records.
Checking why b entered requires more evidence.

| Result | Octets | SHA-256 |
|---|---:|---|
| Either Answer | 131 | `bd891b6d247bd1e531a12883fa7fb683bc27b4dfae2fdebee2d7aa31c1510ee9` |
| Connect Candidates | 512 | `abf698199da827adfd83b5a4839d2c8e050a0d60bccd606f4323ecaef463b211` |
| Loose Candidates | 512 | `45bb166e600d672457a3981383c10b80a01d9114960590389e0378263828e043` |
| Either Candidates, no designation | 140 | `1efb334d82b87e2c9a26d505c38d2ef947e5877d1406f8387fc5c75d2c4f4c2f` |
| Loose, withhold either I(b), incomplete at instructions[37] | 66 | `b40ed8e539204ba5f81b2f6bd4be7b72731ec3ea2ef6c73c4ff99a4e3e69de10` |

Repeat with [Connect at 03](two-tools.md#2-follow-the-positions).
One answer row reports zero contributions. The designated
contributors field has its entire schema and zero rows. Remove
the designation and the record itself has no fields. Projecting
either Candidates item gives the same Answer.

| Result | Octets | SHA-256 |
|---|---:|---|
| Answer | 120 | `7543d5ea0516562e24d280dcc8722a7ff0b4bb5c50b8a3fb6113b8c09e8f6c3e` |
| Candidates with contributors | 230 | `4d774ec651c9bc3a6f50e7ffdd613926be7a00716ca83494adca59b28e7d6e8b` |
| Candidates without contributors | 129 | `77775b0df9500e89873702c62f2678d012aaddf4f232c5926e4887ef706742c2` |

Use [One and Two](handoff.md#3-what-changed) at all three snapshots.
The five successful result items and the refusal there apply.
Start and Restore give the same Candidates bytes. Now use
[Trace](program-bytes.md#select-an-explanation). Select survivors
and designate decisions, signed and causes. The declaration order
of these candidates is signed, causes, decisions. The wire order is
causes, decisions, signed. The survivor rows again agree at Start
and Restore. Projecting to Answer gives identical bytes at
those snapshots. The causes and decisions in Candidates now
distinguish them. The signed rows still agree.

| Result | Octets | SHA-256 |
|---|---:|---|
| Trace Answer at Start and Restore | 135 | `74a452df28b38d657d88645179389cd9acd7d23fb667cbe6a30a6a9f83274363` |
| Trace Answer at Withdraw | 100 | `47f8e8cae8cd92e2c4b69b55d0416b49715919b8fb2279b4d714cd92f6d08a58` |
| Trace Candidates at Start | 421 | `8fd3b83439cef3ece700f87ac91a4e97601c509315a8b3b2ab5ecd0e560a891d` |
| Trace Candidates at Withdraw | 536 | `b098b523bf17b3dc15f98e94fcbf0665c66e116c6d01c75d7736a6ba9d1ef37b` |
| Trace Candidates at Restore | 687 | `b56bccdfa085be8e35c712c969f6f1701713b071a2cc260b488a513698605289` |

## 7. Which order survives?

Give a program four relation parameters of type Set({ok Bool}).
Export each directly. Use the following output labels in declaration
order. Each U+ expression stands for one scalar. Select all four in
reverse order. The table gives the ok values in each relation.

| Label | Rows |
|---|---|
| U+10000 | false, true |
| z | true |
| U+E000 | none |
| aa | false |

The Answer fields travel in order aa, z, U+E000, U+10000.
Put their payloads in that order too. Shorter encoded strings
first would move z ahead of aa. UTF-16 order would reverse the
last two. Either change to the received schema gives
`invalid-result`, even with matching payload changes.
Exchanging only the payloads of aa and z gives a different,
well-formed answer. This check cannot tell which input was used.

| Result | Octets | SHA-256 |
|---|---:|---|
| Four fields | 112 | `9f64df20444e76e90f9e73716db89bc2fdd15c13bd14522f10bd922b894933dd` |

## 8. Which declaration refused?

Start with §2. Add an identical second call of Inspect and export
its present port under a new label. Select only that label with
the same missing pointers response. The call still selects both
ports. The length and last step of the site remain unchanged.
Only the call ordinal changes. Compare the two refusals at
either level. They differ.

Next compare two `invalid-binding` refusals at ordinal zero.
Omit the first parameter in one run. In the other supply it
and deny the key flow at instruction zero. Use Inspect itself
with present selected and catalog supplied. Only the
section changes. These two refusals differ too.

| Result | Octets | SHA-256 |
|---|---:|---|
| incomplete at instructions[1]/instructions[2] | 80 | `e727ea2c8af8f60dedadb11295b0b207f7de532ea4a0cb40125b71efb31b8ea3` |
| invalid-binding at parameters[0] | 68 | `e71c310f1848a69f5d6d0e4f18e477a547f435c3955c4773f86a160baebfab06` |
| invalid-binding at instructions[0] | 70 | `2c7acf6d3b08f5363e27b6293af35bf60e9dc6b18b2e7c564a31829a5d776f64` |
| unsupported at imports[0] | 61 | `73d0f7518ee814e0ce68566a616de3c2a87d2dcc44b461d8926bbb23e8e35ec1` |
| incomplete at instructions[9007199254740993] | 73 | `88be1deb1e0ca4bb977bfd190aa5350e8d6b42ad5a0e98b8082abd5a113397be` |
| incomplete at instructions[18446744073709551619] | 75 | `2df3f8875b41b76e22a066eca821d01881f6a5252646930759a95f8a9c161110` |

The last three rows test representation alone. An unsupported
import is a result under preview.1. Changing the outer profile
to an unknown one gives the decoder error `unsupported` with
no result.

The first large ordinal is 2⁵³ + 1. Its spelling ends in
`1b 00 20 00 00 00 00 00 01`. It differs from 2⁵³ and must
stay exact. Check the transition from 2⁶⁴ − 1 to 2⁶⁴ as well.
The last ordinal is 2⁶⁴ + 3. Its spelling ends in
`c2 49 01 00 00 00 00 00 00 00 03`. It differs from 2⁶⁴ + 2.
No program of that size is supplied or needed.

## 9. Where did the witness go?

Use [the continuing verdicts](observations.md#2-a-verdict-can-persist-without-a-witness)
with all six changes. Each of u, x and y is a Ref consisting of
32 repetitions of one hex octet, respectively 00, 11 and 22.
Use 33, 44 and 55 in the same way for Keys J, K and L.
These are synthetic values. Q, V and W have type codes 6, 2 and 7.
Use unit "signer Key". Use 32 repetitions of 01 for the before
program pin and of 02 for the after pin, both expected and actual.

- Before X discloses **Answer**. Both relations are outputs.
  Label the verdicts v and the support s. Write s first.
- After Y discloses **Candidates**. The only output is backing,
  the support relation. The only candidate is decisions, the
  verdict relation. Align v to decisions and s to backing.

The verdict (x,hold) disappears and (x,ship) appears. J moves
between those pairs. Neither pair continues, so neither gets a
support delta. The two continuing pairs move in opposite directions.
Only (x,review,K) leaves and only (y,review,L) joins their support.
Both unmatched sets begin with (u,hold,J). Then come (x,ship,L)
before and (x,hold,J) after. In reverse, exchange the two side
records, swap additions with removals and swap the unmatched sets.

| Item | Octets | SHA-256 |
|---|---:|---|
| X | 534 | `ec74c7d46f418fb12bc43b9b75e17da3c706857545dd752c9700e03cf9c77d0e` |
| Y | 557 | `b2ea7a932473509141fdd71c2d7061cfc0ae7009cbfb81bfe6343ead73c349fe` |
| X to Y | 847 | `8b5450b84a93c6398f8ae3c5be56e1bd26194534c968e95c5c518593bdef17b1` |
| Y to X | 847 | `ea763be54c2dfb850ce9ad13666352f1f281aaba8f7c4aa372b09923c99ff04b` |
| X to X | 597 | `068e66ed0d7a7a3b1708ae6f39c45375654cceec984f3d72bab51a97dbdbaf25` |
| X to projected Y | 324 | `36879fa1c524260afd588736c6f03bd76e56c55866e68b188ac8dae6f1a8f84f` |
| X to Y with empty unit after | 316 | `db4c6f492ddf850fa2b4582d7a64eec71213eb8aad4a2600d65341e0e9ce7641` |
| X to Y with null actual pin before | 295 | `14d067cfef96a96b0126e342c2b5e0e7d1722f1f0e3dd0f5aa3a9e6f3495f9c9` |
| Same null pin, replace Y with the refusal below | 289 | `212e9173c8a5cc444ef45b3fe66232bd3657652a43cd52f63fd1b08f518a4a7c` |

Projecting Y removes decisions. This gives `insufficient-observation`,
as does the missing actual pin. The empty unit gives
`incompatible-comparison`. Combine the empty unit with the
projection and the missing relation wins. In the final row
keep Y's pin, alignment and original unit. Supply the refusal
`incomplete` at instructions[1]/instructions[9007199254740993].
Use `status`, even though X lacks an actual pin.

Check these further changes separately.

- X to X repeats both unmatched rows in **both** unmatched sets.
  Its other four sets are empty. Equal digests do not justify
  skipping the comparison.
- Put both relations of X in outputs and also disclose an empty
  candidate record. Use this success against X. The six sets
  stay the same. The new side names Candidates and its digest.
- Ask for v twice on X. The labels are available but identical.
  This is incompatible. Ask for an empty label instead. It is
  unavailable. Repeat with an additional pin mismatch.
- Use [Connect and Loose](#6-which-contributors-travel) with
  their own matching pins, labels answer and contributors and
  unit "tool Ref". Both Candidates items supply the labels.
  Neither gives the declared verdict and support schemas.
  The comparison is incompatible. Projecting either to Answer
  makes it insufficient. Withhold either I(b) on Loose and
  compare with the resulting refusal. Now the outcome is status.

## 10. Witness order inside a continuing verdict

Set Q to Number, V to Option(Text), W to Set(Text). Use the pin
of 32 octets of 03 throughout, labels v and s and unit "tags".
Both results are Candidates with only v in outputs and only s
in candidates. Keep the two verdicts (1/3,None) and (1/2,Some("ok")).
Start with no support. End with two witnesses per verdict, the
singleton sets {"aa"} and {"z"}. Only addedSupport has rows.

The changes item starts with "changes", 1, [11,2], [13,2].
Its third set payload is exactly

    [[[1,3],[],["aa"]], [[1,3],[],["z"]],
     [[1,2],["ok"],["aa"]], [[1,2],["ok"],["z"]]]

The fractions use numeric order and the inner texts use Text
order. Sorting encoded rows or encoded witness sets reverses
a required comparison.

| Item | Octets | SHA-256 |
|---|---:|---|
| Before | 140 | `0b19945e382ffd1f8a406120089804df0ba5751390b0eb343f9e541d24a1fb24` |
| After | 180 | `f88430b23fd45af306665a317db40e88ae0d994d3a80723db99f34ca1e0a5884` |
| Before to after | 341 | `4e6a1cbee6b8bee01342ed4ccf10ba30e6525abe1a575aec555d7cee0d3e7e23` |

Swap the two groups, swap the first two rows, replace ["aa"]
with ["z","aa"], duplicate an element inside W or use 2/6.
Each change alone is `invalid-comparison`. Replace the first
witness with the empty set. That reported calculation is false
but the item still decodes. A receiver needs both inputs to check it.

## 11. Two verdicts for one question

Use §3's pin, labels, unit, types and Candidates disclosure.
Take every subset of the six rows below. Number the rows from
zero in this order. Bit i of a mask includes row i.

| Bit | Field | Row |
|---:|---|---|
| 0 | v | ("x",false) |
| 1 | v | ("x",true) |
| 2 | s | ("x",false,"J") |
| 3 | s | ("x",false,"K") |
| 4 | s | ("x",true,"J") |
| 5 | s | ("x",true,"K") |

Keep both fields even on mask 0. Compare the 64 results in all
4,096 directions. Concatenate the whole support items with no
separator, increasing before mask first as the outer loop and
increasing after mask as the inner loop. The 1,302,528 octets
have SHA-256 `2fa69244487acec07700edde759ce009f9f0310262f4a852ee029af55910581f`.

Total rows in the six sets in wire order are 2,048, 2,048,
1,024, 1,024, 4,096 and 4,096. Exactly 25 reports have all
six empty. For each verdict either it is absent with no
witnesses on either side, or it is present on both with one
of four identical witness subsets. The two verdicts vary
independently.

## 12. What can the recipient reject before recomputing?

Take the two side records of §3. Vary only the observation
and actual pin on each. Independently choose the original
Candidates entry, its Answer projection with the Answer digest,
the refusal of §2, missing, withheld or interrupted. Independently
keep each actual pin or use null. These are synthetic side records
for **decoding**. They make no assertion about which program ran.

For each of the 144 pairs try the four outcome forms of chapter
12 §3. Use the unchanged §3 changes item for the fourth form.

| Side records | Pairs | Outcomes that decode |
|---|---:|---|
| At least one nonsuccess | 128 | Only status |
| Two successes, at least one null actual pin | 12 | Only insufficient-observation |
| Two successes, both actual pins | 4 | Everything except status |

Of 576 reports, 152 decode. The other 424 give
`invalid-comparison`. For instance two Answer sides with pins
and a claim that J was removed decode. Computing on those inputs
instead gives `insufficient-observation`. Neither Answer carries s.

## 13. Did the colleague check the right report?

Use [chapter 12 §4](../../spec/alg2/12-result-bytes.md#4-decode-and-check).
Keep three things separate. The recipient decides which comparison
to check. A sender supplies a report. Someone supplies result items
that might establish its two successes. The sender cannot decide
the first question just by writing two side records.

### Which mapping disappeared?

Take the pins, labels and direction of [handoff §3](handoff.md#3-what-changed)
from that exercise. Supply Start and the corresponding Withdraw
Candidates items by their stated digests. Both loss and stop verify.
Try each change separately.

- Remove Start. Each report remains unverified, even if both
  after items are present. The 248-octet Answer with x cannot
  fill the gap. Restore's exact Candidates bytes can. This
  establishes the same comparison of results. It establishes
  nothing about when the earlier run took place.
- Keep loss and expect Two's comparison. The substitution
  fails even without Start. The same Start digest under the
  two rules does not make their pins interchangeable.
- In loss replace just the last Ref, b, with a. Leave both
  side records intact. The 540 octets now have SHA-256
  `b023f27d6d16021fef63b2e1c181f6ab2f5b917cc93e662ad911f2b32840949e`.
  This item decodes. With both successes it fails verification.
  With only Start it remains unverified. A count of one loss
  cannot settle which mapping remains.
- Expect One at Start against One at Restore. Supply just one
  copy of the 647 octets. The report with the same digest on
  both sides and all six sets empty verifies. Compare also
  [X against X](#9-where-did-the-witness-go). One copy of X
  suffices, but claiming six empty sets there fails.

### Whose choice of direction and unit?

Use §3. Call the 137-octet Candidates item JK, the 131-octet
item K and the common 76-octet Answer V. Unless specified,
expect the original six fields on each side, JK before and
K after. Give the recipient both items. Every report in this
table decodes. Each change starts from the original report.

| Report | Octets | SHA-256 |
|---|---:|---|
| Claim that K left instead of J | 305 | `923ffe58bbad42ec2cc8f280e4bf532760c1049c273c6368da321179deba03b0` |
| Exchange the two result digests alone | 305 | `1895002d95a3984bab5d622840283f93a8ce22750ddbcda18922034806045360` |
| Reverse both sides and move J to addedSupport | 305 | `b4ace1cb87cbcf74f8ce84e3fce2b3d2bd08116ad43a18fcaf50fcefd1661e72` |
| Change both units to "person" | 307 | `7a12217494e52c7aa46659a5594818af51e9191b71e5ffe1373a3159598bce5e` |

- The original verifies. All four alternatives fail under
  the original expectation. Only the first needs the results
  to show the error.
- Expect the reverse. The second still fails, this time on
  the calculation. The third verifies.
- Independently choose "person" on both sides. The fourth
  verifies under that choice. This says nothing about whether
  J and K stand for distinct people.
- Omit K. The original and the first alternative remain
  unverified. Try V, the zero-witness item of §4 and a second
  copy of JK in its place. None can supply K. Repeated equal
  copies of K in either delivery order suffice.
- Keep JK and K but **claim Answer at K's Candidates digest**
  on the after side. Use insufficient-observation. The 304
  octets hash to `6ed329f5a68e959a0d6e8e8f4a96887781f74bcbd35c0e2ef6acaa7a0c899f81`.
  Even if the intended records repeat this mistake, the exact
  item contradicts its declared level. Verification fails.
  Without that item the mistake remains unverified.

### A status still names a success

Use the artificial pins and labels of §12. Start with JK before.
Give the after side the full refusal of §2, retaining both
`instructions` steps. Use status. The 294 octets hash to
`5c2815584920d9e07ec1610656620ecc25c7b8d1c078ad50831ebf11812fe44d`.
One supplied JK suffices. The refusal is already present. Without
JK the report remains unverified. Changing just the first call
ordinal in the recipient's expectation makes verification fail.

Replace the refusal in both the expectation and report with
missing. The 252 octets hash to
`590269e1328b41e8fcf611d6f9a2d6b171db398ef0199f690a357d7da2529f48`.
Again JK is required. The claim that the second evaluation
was missing differs from being unable to obtain the first result.

### Checking a digest

- Take the exact SHA-256 of the §2 refusal, the §3 report itself
  or the first 130 octets of K. In turn put each digest in
  place of K's in the intended and reported Candidates sides.
  Supply JK and those exact bytes. All three fail. A refusal,
  another domain and a truncated item cannot supply a success.
- Omit the exact bytes in each case. A wrong digest alone
  cannot establish what the missing item would have said.
  Leave the claim unverified.
- Supply those exact bytes but omit JK. Each report stays
  unverified. An absent success decides before a supplied
  match is read. A well-framed result under another profile
  at its own digest fails when JK is present, and stays
  unverified when JK is absent.
- Simulate an identity conflict at JK's address. Assume two
  unequal strings both match it. Try V and JK, then JK and
  a truncated copy of JK, in either order. The conflict must
  be reported even if K's own address is unavailable. Equal
  copies alone never have this effect. Use symbolic addresses
  only for this test. Ordinary SHA-256 gives different addresses
  to all three strings.

## 14. Which of the reports can be verified?

Use the 152 decodable reports of §12. Generate the intended
records from that exercise independently, before changing the
outcome. Supply each subset of JK, K and V from §13. A success
at a named level requires its exact item. Do not derive V from
another disclosure in this exercise.

| Available | Verified | Failed | Unverified |
|---|---:|---:|---:|
| None | 64 | 0 | 88 |
| JK alone | 80 | 0 | 72 |
| K alone | 80 | 0 | 72 |
| V alone | 100 | 2 | 50 |
| JK and K | 100 | 2 | 50 |
| JK and V | 120 | 4 | 28 |
| K and V | 120 | 4 | 28 |
| All three | 144 | 8 | 0 |

There are 64 pairs with no success. All verify from the
independent status or refusal choices alone. Another 64 name
one success. For each of the four pairs of success levels
there are six reports. Three have an absent pin. With both
pins present three outcomes decode and exactly one verifies.

For example, with V on both sides and both pins, claim J
left as in §3. The 297 octets hash to
`da694af5d3cfaf0dede6c068a11ef727ce86e89495f1360c6442dd1cb56f5acc`.
One V suffices to establish the calculation is false. No V
leaves it unverified. Knowing a digest from another example
does not supply the missing record.

For a byte check, enumerate before choices, then after choices
within each. On each side use the order Candidates, Answer,
refusal, missing, withheld, interrupted, trying the actual pin
then null within each choice. Within each pair try status,
insufficient-observation, incompatible-comparison and changes,
keeping only the items that decode. Concatenate the 152 items
once in that order. The 34,540 octets hash to
`5c963ab0a1b975b16103979cb4f277eb9a1005d3b03de58f917063c1a6b7c57e`.

## 15. The work behind two digests

Use the symbolic pins, labels, unit and Candidates placement of
§3 on each side. In each example the verdict value is true,
one verdict leaves and one enters. The support differences and
both unmatched sets are empty.

**A new comparison.** Use Number questions and Text witnesses.
Before, the question is 1/2^8184. After, it is 2^8192.
Both support relations are empty. No input or output set
contains two rows. To establish the differences, the comparison
still has to distinguish the two questions.

**Two expensive inputs.** Use Text questions and Number
witnesses. Before, the question is "a". After, it is "b".
Give each verdict one witness, 2^8184 / (2^8184 + 1).
Each result contains one fraction with a numerator and
denominator of 1,024 octets each. Neither fraction travels
in the comparison.

| Item | Octets | SHA-256 |
|---|---:|---|
| Number questions, before | 1,153 | `f0dda4ea9adc95f7ae4cc9291e184d357618e2ee4a05582d2993e562948865ea` |
| Number questions, after | 1,154 | `9f68d480c9101bbf7f0b5d3dab496913cc4bc92704800c42a33cd505003ac137` |
| Number questions, report | 2,364 | `9ba7958483035c63c7b3ba61a1d5a00156af5a0c513250bb8aa5f99295312856` |
| Number witnesses, before | 2,186 | `edcbd0be7ca6f85bb088f461aac8b16fc6cd2b13c8ee6ec67f57fdfd6071c836` |
| Number witnesses, after | 2,186 | `f3d54bf1712a5aa2af5ec0f419805632ea65be3bd8d5a9fe4fa9a38bcf5d1d51` |
| Number witnesses, report | 307 | `9d6fc7645ef262c3a1bfbed7ee69c13d79885d570d75103593b83e08de781719` |

Both calculations are exact. A reader that stops at a local
arithmetic limit gives no decision about the claim. The limit
does not change the contents of a set or of either report.

## 16. Which failure can I send?

A colleague cannot open a program. Did the publication fail
admission, or did it name a program this reader cannot run?
Admission failure alone gives no program refusal to send.

Use [P](program-bytes.md#1-a-filter-and-its-fork) and
[K's simple publication](invocations.md#11-what-did-the-author-sign).
P3 changes just P's generation to 3. In each row supply P3
as root at its own pin. Select its simple publication at []
with the expected pin of P3 and the actual Ref of the supplied
assertion. Start again for each change.

- Set the assertion generation to 3 too. Admission fails
  `unsupported` before program lookup. No site, no result.
- Keep the assertion at generation 2. Admission succeeds.
  The program refuses `unsupported` at []. This is a
  preview.1 result. Changing the **result** generation to 3
  gives the decoder error `unsupported`, with no result.
- Separately supply P3's pin but no program table entry.
  The valid publication cannot supply the missing program.
  Refuse `invalid-program` at [].

| Refusal at [] | Octets | SHA-256 |
|---|---:|---|
| unsupported | 51 | `99d0efc5cb8e007c38d6f0cb33360fee270390cc5659fe0293d608c6b12a89f7` |
| invalid-program | 55 | `16fe49a5658e04028db9fb458248a1d7e6ed0c429e02286c319fe2ebd817789c` |
| invalid-binding (grid row 2) | 55 | `bf5a84e4a7d78a343af1c7cbe5c3fa7335c13374297d0c559dfd31070dc50251` |

### An unused branch

Vary [Branches](invocations.md#12-two-paths-to-p). Keep
H as import p at 0. At positions 1 through j−1 import H
again as copy1, copy2 and so on in decimal. At j name
the import other. Its program is H with just P's pin
replaced by the pin of X. Keep the original expected
interfaces. Recompute every enclosing pin. The only call
still uses p. Supply each program once at its own pin
unless omitted below. Select no publication except in
the second row.

Check these program inputs before comparing refusals.
H′ is the program imported as other.

| Program | Octets | SHA-256 |
|---|---:|---|
| P3 | 110 | `8c936e8188f56ed7a8d736ac3c5c644016f7a5663e6fc96717ea511b1d296b11` |
| H′ with X = Q | 195 | `a14d68708f8412153401cb89c5cb0995ed442ffe9e5a32487401fd9179985a84` |
| Root with j = 24 and X = Q | 2,202 | `e5f49cea77fddc03960720cbe6471aa0d8cdfb8f58963841655f090fac48fdc3` |

Take j = 1, 23, 24 in order. For each take P present,
then P missing. For each take these eight rows in order.
I, O and T abbreviate imports, outputs and instructions.

| X and change | P present | P missing |
|---|---|---|
| Q | Selection succeeds | invalid-program I0/I0 |
| Q, select KP at [j,0] with P's pin | invalid-binding [] | invalid-program I0/I0 |
| Q, omit Q | invalid-program Ij/I0 | invalid-program I0/I0 |
| P with a fourth item null in its output declaration | invalid-program Ij/I0 | invalid-program I0/I0 |
| P with output operand ["missing","rows"] | invalid-program Ij/I0/O0 | invalid-program I0/I0 |
| W | invalid-program Ij/I0/T0 | invalid-program I0/I0 |
| P3 | unsupported Ij/I0 | unsupported Ij/I0 |
| S | invalid-encoding, no result | invalid-encoding, no result |

Use [Q, W, S and KP](invocations.md#11-what-did-the-author-sign).
S lacks the last octet. Framing precedes profile checks,
which precede structure. The child with a malformed output
declaration lacks an interface. The child whose output
names a missing operand has the expected interface.
[Program bytes §6](program-bytes.md#import-or-child)
explains the different sites. Only after successful
resolution can the selection of KP for Q fail at binding.

At j = 24 the first ordinal of Ij/I0 takes two octets,
`18 18`. Compare these results with P present.

| Refusal | Octets | SHA-256 |
|---|---:|---|
| invalid-program I24/I0 | 76 | `a7955a80a43baf1f8013ac699173cd58cbadceeb3ce9722e9306e57d1564ef93` |
| invalid-program I24/I0/O0 | 86 | `8ce996d6012a4e49d73e9d39bfde0d291e8d2ef02a5ab074f19a8ea322a98456` |
| invalid-program I24/I0/T0 | 91 | `3d0c97123a0212614abac101bcef87fb7bfaaddf4380cc649c17f48ffe699964` |
| unsupported I24/I0 | 72 | `82df08b48e589b92d734dc779d00f0bc0e108c11f3d9d31dd51afb00e85fe9a5` |

Of the 48 selections, three succeed and six fail framing.
Concatenate only the 39 refusal items, keeping repeats,
without framing. There are 14 distinct items. The 2,922
octets have SHA-256
`b6b498d649ff533c204b90d8d3e9fb33e0b3601ec9ac40c1c27d8e417af1b258`.
No execution is requested. These bytes identify neither
the program nor the publication. To check the diagnosis,
repeat selection from the independently supplied inputs.

## 17. Which failure was reached?

At Withdraw a reader needs the archive's empty response about
n. What if an earlier step has already failed? Can the recipient
tell which empty response went missing from the result alone?

Use [One at Withdraw](handoff.md#2-run-each-rule) with its
publication, policy, four components and reader choices.
Select verdicts and designate support. Use the questions of
[Coverage §6](coverage.md#6-what-backs-each-response-at-withdraw)
and the [order of use](program-bytes.md#the-questions-in-execution-order).
Start again at each level, Answer through Replay.

Two inputs below are **symbolic**, as in [Discovery](discovery.md).
They test the refusal rules. There is no claim of a signed cycle
or of unequal bodies with a common digest. Keep all actual Refs,
bodies, requests, checks and proofs intact.

1. For the continuing identity comparison only, use each body's
   own address, then file n with b, then n with a, then a
   with b. Start fresh each time. Each change puts two
   different bodies at one symbolic address.
   Keep individual response checks at their actual addresses.
2. Withhold no delivery, or withhold just the response and
   candidates to question 16, 17 or 1 respectively. Leave its
   observation and receipt available. A withheld response only
   matters if asked for.
3. At standing, use the original decided groups or supply
   one additional pair. In the latter case, when asked for
   n's group, give b → n as a dispute. The decided edge n → b
   suppresses b, so together they form a cycle. This is a
   change to the graph supplied to standing alone. If execution
   stops before standing, never supply the extra pair.

For each comparison take each delivery choice and within it
each graph in that order. Each row below gives the outcome
on the original graph then on the graph with the extra pair.
T means instructions. An entry count gives the prefix of
distinct requests in first-use order, including any withheld
response. Entry counts for the identity-conflict rows and
the order of the standing lookups record the TypeScript
plan of Program bytes §13, permitted by [09 §6](../../spec/alg2/09-programs.md#6-bounds).
A conforming witness may issue any prefix from the exposing
response through the full closure (11–21 at 24, 5–6 at 13).
Those ranges assume the listed order. Other physical plans
must preserve the outcome and every promised dependency.

| Comparison | Withheld | Original | Extra pair | Entries |
|---|---|---|---|---:|
| Own addresses | None | One succeeds | cycle T24 | 21 |
| Own addresses | 16 or 17 | incomplete T24 | incomplete T24 | 21 |
| n with b | None, 16 or 17 | identity-conflict T24 | identity-conflict T24 | 12 |
| n with a | None, 16 or 17 | identity-conflict T24 | identity-conflict T24 | 12 |
| a with b | None, 16 or 17 | identity-conflict T13 | identity-conflict T13 | 6 |
| Any | 1 | incomplete T1/T1 | incomplete T1/T1 | 2 |

Question 1 is R's proof for O1 in the policy call. At 13
both link questions expose a and b. At 24, question 13
exposes n in M, in the same batch as 16 in A. A conflict
there wins even if 16 fails. Without that conflict, M
still witnesses n → b and the rule needs no matching
group. Continue through 17. The two different missing
archive responses give one refusal. Only the complete
case with distinct addresses reaches standing. Its groups
in this plan's visit order are b, a, n. Only the last
group changes. Earlier failures prevent the extra pair
from being supplied.

Filing n with a checks the comparison across instructions.
The body of a appeared at 13 and 18 and its proof at 19.
Instruction 24 uses a's Ref and receives empty answers
about a. It never receives a's body. By contrast, it
reuses b's header from question 8. A reader comparing
only the bodies supporting this instruction could still
detect n with b, but would miss n with a.

| Result | Octets | SHA-256 |
|---|---:|---|
| incomplete T1/T1 | 80 | `eeaf89a36447b9d5b0ba10d944bfa6835ace7ab85bfaf6ea72328b7c6a5278a5` |
| identity-conflict T13 | 72 | `a1e2aefe5a165faeab8b8ab6511e24b7baff520a48812c6103cb1c8e0add1521` |
| identity-conflict T24 | 73 | `c58f6860ee943561db41187e2a644d77395f2d8584d17084deac926d50dced6c` |
| incomplete T24 | 66 | `2f65145175d0e8b13501f3d846de07ddbb86d96b55d8da0c9b1749f0e05cb3a9` |
| cycle T24 | 61 | `3d031f8b8414cdb8426261ac43f869e7d40db3ddac94ca17061728595f3614ed` |

Per level there are 32 cases. The TypeScript plan uses
322 entries across runs. Concatenate the 31 refusal items
in enumeration order with repeats and no framing.
The 2,273 octets have SHA-256
`a327f2536f6a809f3f62d3ec97cf2640f60e9e7ba1ecf96aec499a6f23c52e74`.
Only the unchanged success supplies the observations of
[Replay §19](replay.md#19-what-survives-a-change-in-disclosure).
A failed calculation on a [claimed Basis](basis.md#22-which-cycles-are-reached)
alone gives no such refusal item.
