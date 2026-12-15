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
| Before missing, after withheld | status with the two distinct side tags |
| After refuses as in §2, before succeeds | status with the nested site and the before result digest |
| After interrupted and before has no actual pin | status, decided before the missing pin check |
| Both sides succeed and are aligned but the verifier cannot retrieve the after item | Original report unverified, no new comparison |

The transported after refusal above is from the Inspect example. Use that run's own
accompanying pin if known. Do not claim that an execution of the synthetic label example
issued a pointers request.

## 5. Decoding and verification are separate

For these mutations request no expected digest unless specified. Adjust array lengths
where needed to keep the enclosing item well framed.

| Change | Expected |
|---|---|
| Append null to the first result or decode it as a support item | invalid-encoding |
| Change result generation to 3 and remove outputs | unsupported |
| Change generation to 3 and truncate a final row | invalid-encoding |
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
