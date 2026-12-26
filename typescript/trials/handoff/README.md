# Check One offline, then fork it to Two

One and Two are rules. O1 is the measurement report. The first exercise
checks One. The [second exercise](#fork-one-to-two) runs the fork Two on
the same evidence and compares the two rules.

A synthetic, offline rehearsal of the [handoff](../../../vectors/alg2/handoff.md).
A reader T receives one file, the withdrawal export of a report called One.
T checks it against choices T made independently of the file. Which mapping
supports the alert? Why does the archive's empty answer matter? What
did T have to decide before opening the file?

Running the commands adopts T's choices for this exercise only. All names,
keys and measurements are synthetic fixtures. Once set up, the rehearsal
runs offline without an account, service or signing key.

## Setup

Use Node 24 in a generation 2 checkout. If the TypeScript dependencies are
already installed, skip to the commands. In a clean checkout, run this
once from the repository root. It replaces `typescript/node_modules`.

    npm --prefix "$PWD/typescript" ci --ignore-scripts --omit=dev

npm may need network access to install the one runtime dependency,
`@noble/ed25519`. No development dependencies are needed. With a
populated npm cache you can add `--offline --no-audit --no-fund`
to the setup command.

## Four commands

Run these separately from the repository root. Commands 2 and 3
intentionally exit with status 1. They make a smaller file in memory
and leave the original unchanged.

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

Status 0 means One verified under T's choices. Status 1 means the check
could not establish One. `PREMISE REJECTED` means a required choice
or proof failed. `NOT VERIFIED` in commands 2 and 3 means the prior
report failed verification. Status 2 means a usage error or a local
interruption with no verification result. A fresh run never changes
the status of the check.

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

**Roles.** T chooses J separately as roster issuer, mapper, publisher
and observer. T chooses K as the sole coverage issuer and expects K to
be the sole roster member. Each choice has its own field in `choices.ts`.
Roster membership and signatures alone confer no coverage authority.

**Who signed the inputs?** K signed O1. The lab policy checks that
proof (Basis entry 20) and K's roster membership. The budget E names
J as author, but no author proof for E is supplied. T accepts this
exact budget directly by its Ref. The signatures on coverage evidence
for E do not prove who wrote E.

## How the check works

[check.ts](check.ts) is the consumer. It uses only the public modules of
`typescript/src` and Node built-ins.

1. It checks T's inspection permission and the limits: at most four files
   and 262,144 file octets in all, before opening the envelopes.
2. It opens each file with the public file reader and indexes every member
   by the SHA-256 of its original bytes. Exact copies combine. Unequal
   members at one digest all stay.
3. One requires J as mapping author at instructions 18–22. The check
   first confirms that T accepts that mapper, independently of who
   published One. It checks the roster under chapter 21 §2 for T's edition,
   issuer, use and members, then builds g. It admits T's publication
   and verifies its author proof. A rejected premise blocks both
   repetition and fresh execution.
4. It finds the Replay at T's digest, then the evaluation, Basis and root it
   names. It resolves the program closure only at T's two pins.
5. It calls `verifyReplay`. That answer is only yes or no.
6. Only on yes, it calculates the received Basis and follows its links.
   T also checks the surviving mapping's author and proof against the
   accepted curator. A mismatch withholds the verdict and stops any fresh run.
7. Only with `--run-again`, it runs the same question again with
   `runReplay` on the same evidence: a new binding and a new decision walk.

## Reading the results

**Command 1.** One verifies. The alert holds because the report O1 measured
1000 ms against budget E of 4/5 s (800 ms). Mapping a links O1 to E
through its pointers 0 and 1. Mapping b links them too, but n withdraws b.
One needs one surviving mapping, so a alone supports the alert.
Instruction 11 tests `1000 > 1000 × 4/5`. The display interprets
`elapsedMs` as milliseconds and `limitSeconds` as seconds and shows
both quantities in milliseconds.

A withdrawal of n could restore b. The maps M and archive A each report
no incoming negation of n. K signed a separate receipt for each answer
and J signed an observation of each receipt. Even though both answers
contain the same empty set, each covers only its own component. The
output names both entries and their proof positions. Positions start at 0.
An entry indexes the Basis request table. A member indexes the delivered
file. A proof number beside an observation or receipt indexes the
evaluation's authentication list.

**Command 2.** The file lacks J's observation for the archive's answer at n.
The prior Replay does not reproduce. The check gives no verdict, no claim
that anything is absent and no refusal site. It says only that this evidence
does not support the report.

**Command 3.** T also grants a fresh run on the reduced file. That run asks
for the archive's observation, finds no body for it and refuses `incomplete`
at `instructions[24]`, the withdrawal. Only the fresh run reports
this site. Its line includes the SHA-256 digest of the 66-octet refusal.

**Command 4.** The fresh run on the complete file reproduces the same Replay.
Compare its full digest with the [handoff table in §4](../../../vectors/alg2/handoff.md).

## What it cannot establish

A pass confirms signatures, bindings and one repetition of One under T's
stipulated choices. This checks a prior decision about a synthetic
measurement. It does not show that the components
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

# Fork One to Two

Can T change the rule and keep the same evidence? One raises the alert
when at least one mapping survives. Two is a fork of One that needs two.
At Withdraw the curator J has withdrawn mapping b, so only a survives.
This exercise checks One, runs Two under a new grant and compares them.

## Three commands

Run these separately from the repository root, after the setup above.

    node typescript/trials/handoff/fork.ts --run-two
    node typescript/trials/handoff/fork.ts --run-two --with-start
    node typescript/trials/handoff/fork.ts --run-two --without-archive-observation

| Command | What happens | Status |
|---|---|---:|
| 1 | One verifies. Two completes with Replay `90bb631c…`. The comparison One → Two is checked | 0 |
| 2 | As 1, and T also supplies Start. Both comparisons from Start to Withdraw are checked | 0 |
| 3 | One file is reduced once for both readers. One does not verify. Two refuses `incomplete` at `instructions[24]`. No comparison | 1 |

Status 0 needs all of these: a verified One, a successful Two, a checked
comparison and, with `--with-start`, both Start comparisons checked.
Status 1 means at least one of them could not be established. Status 2
means a usage error, a missing fixture or a local stop. A local stop
gives no conclusion about either rule.

`--run-two` is required. It is T's grant to execute Two. A grant for
One gives none for Two, and no run of One takes place here. The other
two options cannot be combined. Options can come in either order. An
unknown, repeated or missing option gives status 2 before any input is
read. The command reads `start.cbor` only with `--with-start`.

## The added inputs

The fork keeps all the inputs of the first exercise, including the
sender's file. T adds these, and nothing comes from One's publication.

| Input | Size | Origin | Who decides | How T gets it |
|---|---|---|---|---|
| Two's program | 4,311 octets at `61af2921…` | [two.cbor](../../../vectors/alg2/handoff/two.cbor), handoff §1 | T chooses it directly by its pin | Supplied apart from the file. Checked for size and SHA-256 before use |
| Two's terms | 351 ASCII octets | replay §11, "What can Two reuse?" | T | T writes the declaration |
| Two's 15 decisions, disclosure choice and grant | constants, `--run-two` | Two's program and this exercise | T | T's own decision |
| Expected results and reports | 32 octets each, with sizes | handoff §§3 and 7 | T, before any run | A channel T trusts |
| Start Candidates (only with `--with-start`) | 647 octets at `2e5459b5…` | [start.cbor](../../../vectors/alg2/handoff/start.cbor), handoff §3 | T supplies it and stipulates its origin | Supplied apart from the file |

T permits disclosure of each rule's record separately. Withholding
permission for one leaves the other choice intact.

Two selects no publication. J's publication and its proof belong to One.
They do not name Two, and they give Two no authority. Two still needs the
lab policy that One imports. T takes it from the file at the same pin.
Two's context has three fields: the roster, its proof and the new terms.

**What is reused, and whose it is.** Two uses the same report O1,
budget E, use, roster, mapper, revisions, slots, clock and coverage
choices as One. Its run reads the file's recorded questions, answers,
coverage bodies and author proofs. Those are the sender's evidence.
T's 21 observation pins decide which observation backs each answer.
Two's run uses none of One's recorded outputs, its verified decision or
its verdict. Each question is matched by component name and the whole
question. The result is T's run of Two on that evidence. It is not a
report from J or from the sender.

**Start.** Start is a supplied result. For this exercise T stipulates
that it is One's result at Start, and separately that it is Two's.
The command does not reproduce Start or Restore.

## Reading the results

**Command 1.** One verifies, as in the first exercise. Two completes
and gives four new items: the root, the Basis, the evaluation and the
Replay. No new file is made. Under both rules O1 measures 1000 ms
against a budget of 800 ms, and mapping a survives while n withdraws b.
The count is 1 under both. The programs differ in one octet, 3633:
01 in One and 02 in Two. Handoff §2 reads it as the threshold at
instruction 28. So the first different result is at instruction 28:
one row under One, none under Two.

Compare the full Replay digest printed for Two with the
[example in Replay §11](../../../vectors/alg2/replay.md#what-can-two-reuse).
The command checks the comparison against T's expectations. It reports
the digest of T's fresh run without requiring a previously known Replay.
Changing T's terms can change that digest even when the verdicts agree.

Two has no verdict and no support. This is a success with empty
results, not a false verdict and not a refusal. Two still finds the run
over budget and still keeps mapping a. The comparison One → Two has only
`removedVerdicts = {(x, true)}`, unit "mapping Ref", in 506 octets at
`ceabf842…`. T checks it with `verifySupport` against T's own expected
sides and against the report T expected. The comparison states what
changed. It does not say why.

**Command 2.** From Start to Withdraw One loses witness b and keeps
its verdict: `removedSupport = {(x, true, b)}`, 540 octets at
`b3050856…`. The Answer alone hides this change. Two loses its verdict:
`removedVerdicts = {(x, true)}`, 506 octets at `906af38d…`. A verdict
that disappears has no lost witness to report, even though a still
stands in Two's Basis.

**Command 3.** The file without the archive observation is prepared
once and given to both readers. One does not verify, so no successful
One side exists and no comparison is printed. T's separate grant runs
Two on the reduced file. It refuses `incomplete` at `instructions[24]`
with the 66-octet refusal `2f651451…`. The output gives no change, no
verdict, no claim that anything is absent and no account of standing.

## How the fork works

[fork.ts](fork.ts) is the command. [two.ts](two.ts) runs Two and
[compare.ts](compare.ts) compares the rules. Both use only the public
modules of `typescript/src` and Node built-ins.

1. Intake happens once. One's check and Two's run share the index of the
   file and T's observation table.
2. One's check is the first exercise's check, unchanged, without a new run.
3. Two checks its own premises: T's grant, the mapper J, the roster and
   Two's program bytes. A failed premise stops Two with no site.
4. Two resolves its closure: Two from its own bytes and the policy from
   the file. Then `runReplay` runs Two with its own binding and decisions.
5. The new Basis is calculated and followed through standing, count,
   threshold, support and verdict. The root results are compared in
   instruction order, empty relations included.
6. Only with a verified One and an outcome for Two, `compareSupport`
   makes the report and `verifySupport` checks it. The guide explains
   a change only if the check passes and the report matches T's
   independently chosen digest and size.

## Work

The work lines count the shared intake once, then One's check, Two's
run and the comparisons apart. Two's run answers 21 pin and 21 answer
questions, looks up 42 coverage bodies and 15 pairs of an entry and a
row body, and makes 2 program lookups. Each lookup touches only its key
and candidates. Building the answer table takes one pass over the
recorded entries. A valid Basis has one entry per component, index
and typed key under [chapter 14 §2](../../../spec/alg2/14-basis.md#2-the-request-table).
The lookup rejects duplicate keys.

The counters omit storage for the answer and proof indexes, the decoded
items and their byte copies, the instruction results and the local table
of result bytes used to check comparisons. The command also compares
the two programs and their instruction results byte by byte outside
these counts.

## What it cannot establish

The fork is supplied ready-made, so this exercise does not test writing
a rule or a mapping. Two's result holds only under T's stipulated
choices. Two mappings by one curator that rely on one measurement are
not two independent lines of support. The count does not show that.
