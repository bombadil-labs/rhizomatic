# Check One offline

A synthetic, offline rehearsal of the [handoff](../../../vectors/alg2/handoff.md).
A reader T receives one file, the withdrawal export of a report called One.
T checks it against choices T made independently of the file. Which mapping
supports the alert? Why does the archive's signed empty answer matter? What
did T have to decide before opening the file?

No network, account, service, signing key or published package is involved.
All names, keys and measurements are synthetic test fixtures.

## Setup

You need Node 24 and a checkout of the `alg2` branch. From the repository root:

    npm --prefix "$PWD/typescript" ci --ignore-scripts --omit=dev

This installs the one runtime dependency, `@noble/ed25519`. Development
dependencies are not needed to run the commands.

## Four commands

Run each from the repository root.

    node typescript/trials/handoff/one.ts
    node typescript/trials/handoff/one.ts --without-archive-observation
    node typescript/trials/handoff/one.ts --without-archive-observation --run-again
    node typescript/trials/handoff/one.ts --run-again

| Command | What happens | Status |
|---|---|---:|
| 1 | The check verifies One and prints the explanation | 0 |
| 2 | One member is withheld first. The check cannot verify | 1 |
| 3 | As 2, and T grants a separate fresh run. That run refuses `incomplete` at `instructions[24]` | 1 |
| 4 | As 1, and the fresh run reproduces the Replay `ef150741…` | 0 |

Status 0 means the check completed and verified. Status 1 means the check
completed and did not verify. Status 2 means a usage error or a local
interruption. A status 2 is never a negative verification. The status
reports the check only. The fresh run never changes it.

Options are checked before any evidence is read. An unknown or repeated
option gives status 2. Node may print a type-stripping warning on stderr.

## The inputs

The check takes two kinds of input. One is the delivered file. The other is
T's own choices, kept in [choices.ts](choices.ts) and four small files. The
file cannot supply T's choices. In particular the context inside the file
repeats the roster and both proofs, but the check takes them from T's own
copies and compares the whole context.

| Input | Size | Origin | Who decides | Work to obtain |
|---|---|---|---|---|
| Expected Replay digest | 32 octets | Named by the reporting reader, handoff §4 | T accepts it | A channel T trusts |
| One's pin and its import's pin | 2 × 32 | handoff §1, files §5 | T | Read from the publisher |
| Publication Ref, publisher J | 32 + 32 | handoff §1 | T | Choose a publisher |
| Report Ref O1, budget Ref E | 2 × 32 | handoff §1 | T | Choose the question |
| Use U, roster issuer J, edition 01 by Ref, expected members {K} | 31 + 32 + 32 + 32 | lab-authority §1 | T | Agree on a use and an issuer with the lab |
| Mapper J | 32 | handoff §1 | T | Choose a curator |
| Coverage issuer K, observer J | 2 × 32 | handoff §4 | T, for every question | Choose who vouches for holdings |
| Table: R, E, M, A with revisions 01, 01, 02, 01, boundary 01, trust (T, 01) | 4 columns | handoff §§2, 4 | T | Fix the snapshot |
| Slots, clock, labels, level, 15 granted decisions | constants | handoff §2, One's program | T | Read One's program |
| Terms | 367 ASCII octets | handoff §4 | T | Write the declaration |
| Permissions: inspect, disclose, repeat | 3 flags | this exercise | T | T's own decision |
| Fresh run | `--run-again` | the command line | the person running it | An explicit grant |
| Observation pins | 21 rows, file of 5,910 octets | [withdraw-pins.json](../../../vectors/alg2/handoff/withdraw-pins.json) | T | See below |
| Roster body, roster proof | 282 + 167 octets | [lab/roster-1.cbor](../../../vectors/alg2/lab/roster-1.cbor), [lab/proof-1.cbor](../../../vectors/alg2/lab/proof-1.cbor) | J signs, T selects | Obtain from the issuer |
| Publication proof | 167 octets | [publication-proof.cbor](../../../vectors/alg2/handoff/publication-proof.cbor) | J signs, T selects | Obtain from the publisher |
| The file | 41,847 octets, 54 members | [withdrawal.cbor](../../../vectors/alg2/handoff/withdrawal.cbor) | The sender | Delivery |

Three kinds of input appear here. Stipulations are T's choices and need no
bytes from anyone. The roster, its proof, the publication proof and the pins
are actual bytes T obtains on its own. The file supplies everything else,
and the check must still verify each part of it: the Replay, the evaluation,
the Basis and the root, two programs, the publication body, five evidence
bodies and 42 coverage bodies.

**The observation pins.** Each row names a component, its complete question
q and the Ref of J's observation. The 21 rows hold 21 name octets, 2,103
q octets and 672 Ref octets, or 2,796 octets before JSON and hex. T can
compute every Ref without receiving the report and without a signing key
(handoff §6). Enumerate the questions of One on the stipulated holdings.
Build each exact response, then K's receipt and J's observation, and hash
the observation body. So the pins commit, through the receipts, to the
response digests of the stipulated holdings. A pass therefore confirms
signatures, binding and repetition **under those assumptions**. It cannot
establish what the components actually held. How a real reader obtains
equivalent authority is an open question.

**Roles.** J appears four times: roster issuer, mapper, publisher and
observer. K appears twice: sole coverage issuer and the expected roster
member. Each is a separate constant in `choices.ts`. The check never takes
coverage authority from roster membership or from a signature it receives.

## How the check works

[check.ts](check.ts) is the consumer. It uses only the public modules of
`typescript/src` and Node built-ins.

1. It checks T's inspection permission and the limits: at most four files
   and 262,144 file octets in all, before reading any file.
2. It opens each file with the public file reader and indexes every member
   by the SHA-256 of its original bytes. Exact copies combine. Unequal
   members at one digest all stay.
3. It checks the roster under chapter 21 §2 for T's edition, issuer, use and
   members, then builds g. It admits T's publication and verifies J's proof.
4. It finds the Replay at T's digest, then the evaluation, Basis and root it
   names. It resolves the program closure only at T's two pins.
5. It calls `verifyReplay`. That answer is only yes or no.
6. Only on yes, it calculates the received Basis and follows its links for
   the explanation.
7. Only with `--run-again`, it runs the same question again with
   `runReplay` on the same evidence: a new binding and a new decision walk.

## Reading the results

**Command 1.** One verifies. The alert holds because the report O1 measured
1000 ms against a budget E of 4/5 s, and mapping a connects them. Mapping b
connects them too, but n withdraws b. The decision counts surviving mappings.
One needs one, so the verdict stays. The archive A and the maps M each signed
a complete empty answer to "incoming negates at n". That is why n still acts.
Had the archive held a withdrawal of n, b could stand again. The output lists
every entry, observation, receipt and proof position behind these steps.

**Command 2.** The file lacks J's observation for the archive's answer at n.
The prior Replay does not reproduce. The check gives no verdict, no claim
that anything is absent and no refusal site. It says only that this evidence
does not support the report.

**Command 3.** T also grants a fresh run on the reduced file. That run asks
for the archive's observation, finds no body for it and refuses `incomplete`
at `instructions[24]`, the withdrawal. This is a new run's outcome. It is not
the reason for the result of the check, which never names a reason.

**Command 4.** The fresh run on the complete file reproduces the same Replay.

## What it cannot establish

A pass confirms signatures, bindings and one repetition of One under T's
stipulated choices. It is a verified prior decision, not a fact about the
world. The measurement is synthetic. It does not show that the components
held nothing else, that any lab published these records, or that two
mappings by one curator are independent.

## Interruptions

A local limit (`ExecutionLimit`) or a deferred program form
(`Unimplemented`) can stop the check. The command then prints
`INTERRUPTED`, gives status 2 and reports no partial result. That is not
a failed verification. A missing fixture file also gives status 2.

## Work

The last two lines count the consumer's own work: files and octets read,
members inspected, index entries built, and the digest and question lookups
of the check with the candidates they visited. Building the index is counted
apart from lookups. An unrelated extra file raises only the first group.
