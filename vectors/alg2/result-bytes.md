# Result and support bytes · preview.1

Astra assembled these items by hand under [chapter 12](../../spec/alg2/12-result-bytes.md).
Ignore whitespace inside hex. Each block is a complete item. Digests are SHA-256 over
the decoded octets. Symbolic program pins in §3 carry no claim of actual execution.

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
