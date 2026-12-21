# An alert survives a withdrawal · preview.1

A lab reports a run in milliseconds. Engineering gives a budget in seconds.
A curator signs two mappings relating that report to that budget. One reader
accepts either mapping. A second reader forks the published rule to require
two. What does each reader see when the curator withdraws one mapping?

This is a synthetic [cross-chapter check](../../spec/alg2/README.md).
The [complete file](handoff/withdrawal.cbor) is the first reader's Replay
after the withdrawal. A recipient can check that decision and try the
[fork](handoff/two.cbor) offline. The other snapshots below are worked inputs.
No lab, repository or network access is needed.

## 1. What to trust for this exercise

Use history, no batch access, no cutoffs, no call restrictions. Reader T
authorizes these programs, slots, combinations, flows, output and evidence
disclosures. Accept these choices and the pins in this document independently
of the file. T makes the following direct choices at Time(0). All keys are
public test fixtures. Repeated roles of one key are separate choices.

- R holds [O1 and K's proof](at-references.md). T identifies O1 as the
  experiment report. Use its Ref as value argument report. This asks about
  the signed observation. No claim of repository inclusion, correct
  transcription, current availability or lab publication is made.
- Use the [lab policy](lab/policy.cbor), [roster 01](lab/roster-1.cbor) and
  [its proof](lab/proof-1.cbor) from [the lab cases](lab-authority.md).
  T accepts J as issuer for exactly that report use U and selects edition 01
  by Ref. Check [chapter 21 §2](../../spec/alg2/21-lab-authority.md#2-supply-a-signed-roster)
  and pass the resulting value g. Only K is eligible.
- E holds the [budget](handoff/budget.cbor). T selects its Ref directly
  as argument budget. J is the claimed author. No proof of that authorship
  is supplied or needed for this choice. The question fixes the two input
  versions. It tests the standing of mappings only.
- T accepts J as curator and as publisher of [One](handoff/one.cbor).
  Select [the publication](handoff/publication.cbor) at the root and
  check [its proof](handoff/publication-proof.cbor). The import is direct.
  For Two supply its own pin directly and clear the root publication.
  Do not transfer J's signature to the fork.

The following bodies claim J. All times and contexts are absent. Entries
give pointers in position order. Letters used as Ref targets denote the
exact body digests. Entity payloads are hex.

| Body | Pointers | Author proof |
|---|---|---|
| E | limitSeconds Number(4/5) | None |
| [a](handoff/a.cbor) | measurement Ref(O1), budget Ref(E), basis Entity(01) | [a](handoff/a-proof.cbor) |
| [b](handoff/b.cbor) | measurement Ref(O1), budget Ref(E), basis Entity(02) | [b](handoff/b-proof.cbor) |
| [n](handoff/n.cbor) | negates Ref(b) | [n](handoff/n-proof.cbor) |
| [m](handoff/m.cbor) | negates Ref(n) | [m](handoff/m-proof.cbor) |

Both mappings have one author and rely on the same measurement. Distinct
basis tokens distinguish the two acts. The rule counts distinct mapping
Refs. It establishes no independence between the acts.

| Object | SHA-256 |
|---|---|
| E | `e8a4e771cf5e92e5e825b8f85b22a120097713320e198f559994fcda8403bb49` |
| a | `d321507d0977592640756d1ce30c53a963910091d44aa014ad64e31d00d89c86` |
| b | `b6e17c100e1af5b21bd4d78130d3f9e81b5ecd109ef6ef5720522fb1b5fac576` |
| n | `edbdbe4e118c6f503a56dec796c7c5928df3d1d7fa90d86142e0f7aaf1cbcb7a` |
| m | `0dcd1b9c3d5d9b908f57f7f9d2cb52a8da91c67804bf5304b317a3f6d14d4631` |
| One | `c60fb884bb5f2ec97133e89d4f7bf9b1b665a9c5c3ba3f491c05754b60e3cefa` |
| Two | `61af292106c2bd28f6a5911703acb7680fa35efbb6b389e7286beb4d2e42a5c8` |
| Publication of One | `ff3e561dabd266a26127ab77636188c5c91cafee07be9186030f165b1ab16b7b` |

## 2. Run each rule

Bind indexed slots lab, engineering, maps and changes to R, E, M and the
ordered union (M,A) respectively. A is an archive. M is the same component
in both slots. The table lists all holdings with their stated proofs.
R and E remain at revision 01. Request Replay with verdicts selected
and support designated as a candidate.

| Snapshot | M | A | Standing mappings | One witnesses | Two witnesses |
|---|---|---|---|---|---|
| Start | 01 holds a,b | 01 empty | a,b | a,b | a,b |
| Withdraw | 02 holds a,b,n | 01 empty | a | a | ∅ |
| Restore | 02 holds a,b,n | 02 holds m | a,b | a,b | a,b |

Read the two 4,311-octet programs under [chapter 11](../../spec/alg2/11-program-bytes.md).
Their only difference is byte offset 3633 (zero-based), changing the
numerator of the threshold at instruction 28 from 1 to 2. Work the rows
in this order for each program.

| Root instructions | Derivation |
|---|---|
| 0–5 | Call the lab policy with the singleton O1 key, g and R, selecting verdicts. K signed O1 and belongs to the roster. Match the eligible Ref to O1's numeric elapsedMs at position 1. This yields 1000. |
| 6–11 | Extract numeric limitSeconds at position 0 of E. Each side has at most one reading, so the constant-key join makes at most one pair. The test 1000 > 1000 × 4/5 passes. |
| 12–17 | Ask M for incoming measurement at Ref(O1) and budget at Ref(E), both with context None. Require positions 0 and 1 respectively and the same containing Ref. Project a,b. |
| 18–22 | Read the M headers and proofs. Require claimed author J and a matching proof on (Ref, claimed author). Both pass. |
| 23–24 | Use only negates, with changes as S, H and P and [verified self-retraction](../../spec/alg2/08-discovery.md#example-policy-for-verified-self-retraction). At Withdraw, n suppresses b. At Restore, m suppresses n, making n's edge ineffective. |
| 25–29 | Keep surviving Refs when over budget. Count them for the one requested question, including a zero count. Keep those acts only if the threshold passes. |
| 30–31 | Project one support triple per kept act and project verdicts from those triples. Both acts give the same verdict. Thus the support operand is already demanded. |

Write x for the named record (budget = Ref(E), report = Ref(O1), use = U).
Each witness w in the table means (question = x, verdict = true, witness = Ref(w)).
A nonempty column gives the single verdict (x,true). An empty column gives
no verdict. It says nothing about whether the measurement met the budget.

## 3. What changed?

Use [chapter 12](../../spec/alg2/12-result-bytes.md), actual and expected
pins equal to the corresponding rule, labels verdicts and support and unit
"mapping Ref". Compare Candidates in the direction Start to Withdraw.

- [One](handoff/loss.cbor) has only removedSupport = {(x,true,b)}.
  The Answer alone conceals this change. With only that disclosure the
  comparison yields `insufficient-observation`.
- [Two](handoff/stop.cbor) has only removedVerdicts = {(x,true)}.
  No support loss is reported for a verdict that disappeared. Even a
  is absent from the support output, while its standing survives in the Basis.
- Withdraw to Restore reverses the two changes. Start to Restore has
  all six relations empty, yet the later Basis retains both correction
  decisions. Comparing just the endpoints misses the intervening loss.
- Comparing One to Two at Withdraw gives only removedVerdicts = {(x,true)}.
  Both use the same evidence. The changed threshold accounts for the
  difference. Neither this comparison nor one across snapshots infers a cause
  from the set difference alone.

| Chapter 12 item | Octets | SHA-256 |
|---|---|---|
| Answer with x | 248 | `cbfc9fc92e67435f90911152e6fcb60461e849d7bc55b18aca59efcd5234de19` |
| Empty verdicts | 141 | `cc72f6f5791bdfa7d8727e0199a973a3b012fc335041ab306cb394949c79f9af` |
| Candidates b,a in Ref order | 647 | `2e5459b585e270c8dcfe1b135c28e59dd019c26571c96ac37f6f74660056bec3` |
| Candidates a only | 506 | `87e298d27c35abee9d30d74a4ddca229a5b75f19eedfbbaaac8459fc3cbaeffa` |
| Both labels present, both empty | 258 | `b3c9a9d2522b2101d0d3226ab7b1f6e3f6930d48c68eb9d16cf997e0282d10a4` |
| One, loss | 540 | `b3050856d6900d55ddd0802bdd98586a1990c57e80e320351e58536e0a3ec91f` |
| Two, stop | 506 | `906af38dbff87800ad24c466009a43ea1a72cf29bf4a26227bd540386c62b306` |
| incomplete at instructions[24] | 66 | `2f65145175d0e8b13501f3d846de07ddbb86d96b55d8da0c9b1749f0e05cb3a9` |

To check these reports under [chapter 12 §4](../../spec/alg2/12-result-bytes.md#4-decode-and-check),
use [Start Candidates](handoff/start.cbor) for either rule. Project One
at Withdraw from the file's Basis. Use [Two at Withdraw](handoff/two-withdraw.cbor)
for the other after side. Verify each side against its independently chosen
pin, alignment and digest. The withdrawal file alone lacks Start and cannot
verify either comparison. Without Start the reports remain unverified.
The two extra items allow checking the differences. They give no Replay
of the Start run and are outside the 54-member export.

## 4. What must travel?

For this fixture each source identifier is the ASCII octet of the
component name, boundary 01 means the complete stated holdings, and
revisions are single hex octets. Trust is (ASCII T, hex 01). T accepts
only K as coverage issuer and J as observer for every request. Use
qualification 1, one complete receipt per request and observation token
01 with that one receipt as its entire membership. Use deterministic
author signatures with the [test keys](proofs.md). For this exercise
T accepts exactly the observation pins derived this way from the
stipulated holdings, independently of the supplied file.

At Withdraw count each (component, index, typed key) once, preserving
all uses. The correction role requests omit context.

| Component | Distinct strict requests | Total | Covered empty |
|---|---|---|---|
| R | body, proof and pointers of O1 | 3 | 0 |
| E | pointers of E | 1 | 0 |
| M | two link keys, body and proof of a,b,n, incoming negates at a,b,n | 11 | 2 |
| A | incoming negates at a,b,n, body of b,n and proof of n | 6 | 6 |

The target header lookup of b in M already occurred at instruction 18.
Start has 14 requests. Reaching n adds two incoming, three new header
requests and two proofs. Reaching m adds two incoming, two headers and
two proofs for 27 at Restore. These totals are identical across the fork.
Results and their discriminating evidence are hand derived.

Under [chapter 15](../../spec/alg2/15-replay.md) the context record has
four Bytes fields. Use application/cbor for publicationProof, roster and
rosterProof with the exact files from §1. The terms field is text/plain,
the following single ASCII line without a newline.

    terms declares these four fields. At Time(0) reader T directly accepted the experiment report use in g, J as its roster issuer and exactly the edition in roster under rosterProof. Reader T chose O1 as the report, E by Ref as its budget and J as mapper and program publisher under publicationProof. roster is the roster body. The two proofs are selected author proofs.

Use [chapter 16 §4](../../spec/alg2/16-files.md#4-export-one-successful-replay).
One at Withdraw requires 4 identity and observation items below, 2 standalone
programs, 1 selected publication, 5 evidence bodies (O1,E,a,b,n) and 42
coverage and observation bodies. The 42 coverage signatures are in the
evaluation. The four indexed signatures are in the Basis. The roster and
publication proof travel in context. No loose proof is required.

| Item | Octets | SHA-256 |
|---|---|---|
| Invocation | 461 | `b8d1b6e7edc8b936e49c29302e7a00c622a76001afe8c3ad8f2d111ab266e05c` |
| Basis | 7480 | `d66c6bf844da72f835527bc95cbf15ed9cebacb84142199be622d578108b20ca` |
| Evaluation | 11856 | `983c7d2c339083616bbf5cca0985ceec2ca83e5697f81313bf1911ac7218e492` |
| Replay | 98 | `ef1507419a79f2a1f65789a48a2ad4a4ca28f69626aade2810e4162bb8b3d126` |
| Exact file | 41847 | `fe562eadc1a4b32e9bfafcfbf659a82b55a57e6f4c1823189f553760f156cd97` |

At [chapter 17](../../spec/alg2/17-at-records.md) all 54 members fit
inline. The largest is the evaluation. Reassembling those members from
any delivery order gives the same file. The envelope itself has no record.
Transport alone supplies neither permission nor a current repository head.

## 5. Try to get the wrong answer

Reset to Withdraw before each variation. A fresh run always requires its
own authorization. A change to holdings uses a new revision with fresh
complete coverage unless this table explicitly withholds evidence.

| Variation | Required distinction |
|---|---|
| Verify One, then run Two from the same source evidence | Change the invocation, clear the publication selection, remove publicationProof and rewrite terms to declare only the remaining fields and premises. Retain the independent roster checks. Every q is reusable. Two returns no verdict. |
| Omit just the archive observation for incoming negates at n | Prior Replay unverifiable from this subset. A fresh run using those incomplete inputs refuses `incomplete` at instructions[24] for either rule. Comparison with that refusal yields status. |
| Offer m alongside the file without changing the archive revision | The exact file changes. The historical Replay still checks and n remains effective. To restore b use the new archive revision and complete its requests. |
| Withhold R's proof response for O1 | A fresh run refuses `incomplete` at instructions[1]/instructions[1]. A new complete R revision with no proof instead yields no verdict. |
| Add a signed link with measurement at 0 but budget only at 2, and another with budget at 1 but no measurement | Both incoming keys have hits. Neither new Ref passes instructions 14–16. One retains only a. |
| Replace O1 by O2 in the report argument and supply O2 with a valid K proof in R | 1100 still exceeds 800. Both existing mappings cite O1. Neither rule alerts. Same native locator does not align versions. |
| Repeat the delivery of a or give a another valid proof under J | Repetition changes nothing. Another proof changes the proof group under new coverage. Neither produces a second act. |
| Use a fork that additionally reads proof(E) from engineering | The file has no receipt for that key. A new strict read refuses `incomplete` even though the stated holdings allow a fresh issuer to certify an empty set. |

These checks distinguish the signed acts from the decisions a reader makes
about them. They do not measure utility, independence, live service behavior
or a witness's cost.

## 6. Check One with the reader's own pins

Give the reader the §1 choices, §2 Withdraw binding and §4 premises
independently of any delivery. Keep the expected Replay digest of §4.
For this exercise T accepts the following [observation choices](handoff/withdraw-pins.json)
as derived from the stipulated holdings. These are synthetic inputs,
with no authority outside the exercise. The JSON file is a transcription
aid for this case. It defines no new exchange format.

Each row gives the component name, complete q in hex and the Ref of J's
observation in hex. Look up the name and the exact question together.
K and J have the roles in §4 in every row. Number the rows from zero
in [Basis order](basis.md#6-which-empty-answer-would-be-missing).
Reordering this aid changes no choice. An unknown question has no
established pin here.

To reproduce the choices without opening withdrawal.cbor, use the
following steps.

1. Enumerate §4's requests on §2's revisions. For measurement and
   budget include context None in the incoming key. For negates
   omit the context field. Use [06 §1](../../spec/alg2/06-receipts.md#1-request-bytes)
   for q. Build the exact typed Set of rows from the holdings.
   Use the published O1 and its proof from [AT references §1](at-references.md#1-source-and-observer).
   Take the other bodies and proofs from §1. Sort by typed order.
2. For each response, hash the complete standalone typed value.
   Build K's receipt with qualification 1, then J's observation with
   token 01 and the one receipt Ref under [06 §2](../../spec/alg2/06-receipts.md#2-two-ordinary-assertions).
   Hash the observation body. Computing these expected Refs needs
   no signing key. Checking the delivered evidence still requires
   each actual proof.
3. Check the four concatenations of q, observations, receipts and
   responses in [Replay §11](replay.md#11-which-receipt-backs-the-archive-miss).
   Concatenating the 21 observation Refs gives 672 octets at
   `b6b9dece6da4d8d7883929014842bd11844a24186efa7cbf0b5f5ddf9021eb3b`.
   The table occupies 5,910 octets as written, including line feeds,
   at `1eb552c671b7756e32ebba9828958af2cc586a30dfa8819333d4deec676078ad`.
   The names, q and Refs before JSON and hex cost 21 + 2,103 + 672
   octets without separators. This excludes the other required choices.

With all 54 members the positions of the corresponding observation
bodies are

    6 7 19 20 21 12 17 8 9 10 22 23 24 25 26 13 14 15 11 18 16

Entries 4 and 12 both answer incoming negates at n with a complete
empty Set. Check the separate observation and receipt links in
[Replay §11](replay.md#11-which-receipt-backs-the-archive-miss). Give
the recipient entry 12's pin at 4. Verification fails even with the
entire original file. Separately reverse the rows of the independent
table while keeping each triple together. Verification succeeds.

Change only the delivered set for each row below. Identify positions
in the original file, re-encode under [16 §1](../../spec/alg2/16-files.md#1-one-file)
and supply no expected file digest. The reader still chooses the
original Replay. Each file has a different digest from the exact export.

| Change | Octets | File SHA-256 | Prior Replay |
|---|---:|---|---|
| Remove import 1 | 40907 | `112cbf8f8ff1edc18f459605c3013ead716064590ed33bbc3da4257fec0fe80c` | Unverified |
| Remove One at 2, leave its publication at 5 | 37533 | `a4f858bdfd52007d4bd328d75b5957dca4ce82c4b3d6f4d0e5165e72c2654ec9` | Unverified |
| Remove archive observation 21 | 41542 | `16f1de7eba750a85f214a4ccfb139abe292c6cce58b7ec644dd4b1ca81f93c6e` | Unverified |
| Remove archive receipt 44 | 41581 | `a387ccc620fc0f40d809ed809925cbad779dbc7d34ac6afc1eb3b11eba00f1d2` | Unverified |
| Remove O1 at 50 | 41627 | `417adbf767f158709636df4139c5f0d09db843bd852736a882635be7df25ea7b` | Unverified |
| Add just the assertion m from §1 | 41966 | `fa769e82356c495ba04cffd8a2503265b301fc9ad2478d45c29356dfa721076b` | Verified, still a alone |

In each removal, give a second file with just the missing member.
The original Replay verifies again, in either delivery order, even
with repeated deliveries. For the missing observation alone, grant
a separate fresh run on the reduced set. Its failure is the §3
66-octet refusal. Verification alone never returns that diagnosis.

## 7. Change the threshold at Withdraw

One and Two name rules. O1 names the measurement report. Use the
[§6](#6-check-one-with-the-readers-own-pins) file and independent
inputs for One. Supply [Two](handoff/two.cbor) separately. T chooses
its §1 pin directly, permits this new execution and its disclosures,
and keeps the same use, roster, mapper, report, budget, revisions,
slots, clock and coverage choices. The byte change at 3633 in §2
does not authorize the new question.

Keep the policy import from the file. Select no publication for
Two. Give [Replay §11's three-field context](replay.md#what-can-two-reuse).
The terms alone occupy 351 ASCII octets without a newline, SHA-256
`4d400d8119d4b9804e49fef309033df75bb2c9603981011ad5cd7bb90c50f08c`.
Check the [root and child](invocations.md#6-which-lab-question-survived-the-withdrawal),
[Basis](basis.md#11-what-returned-with-the-second-mapping),
context, evaluation and Replay there. The child pin and arguments
stay fixed. Its parent digest changes. No signature on One names Two.

For both rules [the steps at Withdraw](program-bytes.md#13-which-withdrawal-changed-the-alert)
use 21 entries 22 times. Compare the question bytes, responses,
revisions and authentications exactly. Follow a through standing
and the group of size one before looking at emitted witnesses.
The first difference in instruction **results** is at 28, with one
row for One and zero for Two. Both rules agree the run exceeded
the budget. Only One emits a verdict. Neither the empty support
output of Two nor the comparison implies that a was withdrawn.

Use [§3](#3-what-changed)'s alignment on both sides. In the first
row below, take One's Candidates from its verified Basis. Take
Two's from the new execution. Each side has its own actual and
expected pin. In row 2 exchange the **entire** sides. Rows 3 and
4 disclose just the Answer on each side. In row 5 keep the original
verified One side, but for Two remove observation 21 as in §6
before the new run. Supply Two's actual pin and its §3 refusal
directly. That row uses two different evidence sets.

| Before → after | Outcome under chapter 12 §3 | Octets | SHA-256 |
|---|---|---:|---|
| One → Two | Only removedVerdicts = {(x,true)} | 506 | `ceabf842b023fe0dcfccfbdfdbe07495d3ab107347562505bdb2df3e42b747a3` |
| Two → One | Only addedVerdicts = {(x,true)} | 506 | `0926e6126c54a9a2f99db7de9309fcafc1e84123049a93113e3599aeb2e44d5e` |
| One → Two, Answer | insufficient-observation | 338 | `100daaa50a162d47d36790fa6f1ae1223917eeb29c756955d4877f8e65119024` |
| One at Start → One, Answer | insufficient-observation | 338 | `ade65f0e2ecacb75856d2236198007306ceda6aba699df81dc21e22d6587f6c7` |
| One → Two, archive gap on the right | status | 318 | `f0f3f124ad16d8cd20134c70b1809f91e18dcac93d616d4ef3ed60a87a2da448` |

To derive row 1, take [stop](handoff/stop.cbor). Keep the after
side and the entire changes item. On the before side replace
both copies of Two's pin with One's, and replace the digest of
Start Candidates with that of Candidates a only. Re-encode.
The two comparisons have the same change, direction of removal
and length. Substituting one report for the other fails [12 §4](../../spec/alg2/12-result-bytes.md#4-decode-and-check)
even if both result lookups are available. Separately clear
removedVerdicts in row 1 and keep all six empty relations. The
399-octet item at `1439370970e79a4bd84713c73fb23c58017a2608304c9976c3b9ab2917cafaf3`
decodes but fails recomputation.

For the earlier snapshot supply [Start Candidates](handoff/start.cbor)
independently. For this comparison alone stipulate that the same
item is the disclosed result of each rule at Start, with each
corresponding pin. Use the two new sides at Withdraw to reproduce
both §3 comparisons with Start. Check [loss](handoff/loss.cbor)
and [stop](handoff/stop.cbor) against these observations. Without
the Start item both checks lack a required success. Neither these
checks nor row 4 establish a Start Replay.

Finally remove observation 21 **before both sides**. One's prior
report is unverified. A separate grant to run Two still gives
the refusal of row 5. With only these inputs a reader cannot use
One as a verified success for row 5 or report a verdict change.
