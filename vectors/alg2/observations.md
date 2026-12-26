# Observation and support cases · preview.1

Astra derived these cases by hand under [chapter 10](../../spec/alg2/10-observations.md).
Each comparison runs from before to after. Inputs are synthetic. Unless varied, both sides
succeed, have the same declarations, bindings and time, and expose Replay. Use the actual
program pins. In the support tables parentheses abbreviate the named fields in chapter 10 §4.
An unlisted delta relation is typed and empty on a successful comparison.

## 1. Two acts, one fewer author

A program takes already eligible rows E(link Ref, act Ref, author Key). Project E to
(question = link, verdict = true, witness = author) as keys. Project keys to
(question, verdict) as accepted. Export both. Select accepted and designate keys as a
candidate. Use unit "verified claimed author Key". The inputs assume verification upstream.
The projection by itself checks no signature.

| Run | E | accepted | keys |
|---|---|---|---|
| A | (z,q,K), (z,r,J) | (z,true) | (z,true,K), (z,true,J) |
| B | (z,q,K), (z,s,K) | (z,true) | (z,true,K) |
| C | (z,q,K) | (z,true) | (z,true,K) |
| D | empty | empty | empty |

| Pair | Answer equal | Candidates equal | Basis equal | Replay equal | Nonempty comparison relations |
|---|---|---|---|---|---|
| A to B | yes | no | no | no | removedSupport = {(z,true,J)} |
| B to C | yes | yes | no | no | none |
| C to D | no | no | no | no | removedVerdicts = {(z,true)} |
| B to A | yes | no | no | no | addedSupport = {(z,true,J)} |

In B the witness K has contributors q and s. In C only q remains. Comparing author counts
alone from B to C cannot reveal this change. In D there is no continuing verdict
against which to report a loss of K.

Fork the program, project act in place of author and declare "endorsement Ref" on both
sides. A to B gives removedSupport = {(z,true,r)} and addedSupport = {(z,true,s)}.
There are two acts each time. A report of zero net change in count would miss the turnover.
Comparing this fork's act triples directly to the original program's author triples gives
incompatible comparison. A new Ref is not evidence of a new person.

## 2. A verdict can persist without a witness

A reader explicitly keeps a verdict until superseded. Use Q = Ref, V = Text and W = Key.
The verdict sets before and after are

    A = {(x,review), (x,hold), (y,review)}
    B = {(x,review), (x,ship), (y,review)}

The declared support inputs are

    before = {(x,review,K), (x,hold,J), (x,ship,L), (u,hold,J)}
    after  = {(x,ship,J), (x,hold,J), (y,review,L), (u,hold,J)}

Use one common unit "signer Key". Both (x,review) and (y,review) persist. The exact result is

| Relation | Rows |
|---|---|
| addedVerdicts | (x,ship) |
| removedVerdicts | (x,hold) |
| addedSupport | (y,review,L) |
| removedSupport | (x,review,K) |
| unmatchedBefore | (x,ship,L), (u,hold,J) |
| unmatchedAfter | (x,hold,J), (u,hold,J) |

J backing both old hold and new ship does not make them one verdict. The unmatched triple for
u appears on both sides. It cannot establish an actual hold verdict.

## 3. An unavailable comparison supplies no deltas

Start with A to B of §1. Each row is a separate change. For the refusal row and the
refusal comparisons below, extend the program with a slot and a nonempty body key
parameter. Add strict body and pointers reads of those keys at instructions[2] and [3].
Select both extra outputs as well. Supply both complete responses on success. To refuse
at [2], omit the body response. To refuse at [3], supply the body response and omit the
pointers response.

| Change | Outcome |
|---|---|
| Supply only Answer after, omit keys | insufficient observation |
| Supply both relations but omit the actual root pin before | insufficient observation |
| Supply the wrong pin in the comparison contract | incompatible comparison |
| Call one unit "signer Key" and the other "verified claimed author Key", both typed Key | incompatible comparison |
| Keep unit names equal but use a Text witness in place of Key on one side | incompatible comparison |
| Withhold keys and declare incompatible unit names | insufficient observation |
| After refuses incomplete at instructions[2] | before success, after refusal with that reason and site |
| Before is withheld and after interrupted | before withheld, after interrupted |

No row produces six empty relations. Two incomplete refusals at instructions[2] compare equal
as outcomes at every level. Move one to instructions[3] and they differ at every level.
Neither pair supports a verdict comparison.

## 4. Evidence that only a stronger observation can see

Use an eligible body x and a successful proof read at x in a program that exports only the
distinct signer keys. Designate no candidates. Each variation describes two coherent runs.
When inputs change, include fresh coverage where needed.

| Change | First level that differs | Reason |
|---|---|---|
| Add a valid signature by a different signer | Answer | One more signer row |
| Add a distinct valid proof under the same key | Basis | One more proof row and contributor |
| Add an agreeing issuer to the accepted coverage roster | Basis | Changed authority set |
| Add an accepted issuer established silent | Basis | Silence is recorded even though it supplies no vote |
| Move the supporting proof from one union component to another, with bodies in both | Basis | Component hits and misses reverse |
| Change the selected program publication to another author of the same program | Basis | Different publication Ref |
| Change only the revision of an unused slot | Replay | Same sites and authority, different snapshot |
| Advance the used revision, preserving successful rows, roster, dispositions and qualifications | Replay | The full questions and coverage evidence change |
| Replace a receipt observation by a newly pinned observation of the identical set | Replay | The exact observation changes |
| Add a second accepted author proof to a coverage receipt, preserving its body | Replay | Distinct authentication of the same receipt |
| Add a co-signature or an invalid proof to the coverage receipt | None | Neither supplies an author authentication |
| Deliver the same item twice or move the intact package to a different carrier | None | No logical record changes |

The second row can use P and P2 of [the proof cases](proofs.md). The proof read observes
both. By contrast, the tenth row changes only evidence authenticating coverage.

In a separate program export the rows of A(n Number) kept by
`if on then row.n > limit else true`. Change only the root value argument limit from
5 to 6 in each variant. No candidate labels are designated.

| Variant | First level that differs |
|---|---|
| on is false and A contains (6) | Basis, even in the unchosen arm |
| on is true and A is empty | Basis, even without a predicate application |
| Only an undemanded instruction mentions limit, export A directly | Replay |
| on is true and A contains (6) | Answer, the row drops out |

### Same answer, different scope or judgment

- Call [Inspect](programs.md#4-authority-across-calls) for present at a missing key.
  Narrow the child to an authorized subview with its own covered miss. Both answers
  are empty. Basis changes at the slot mapping and the request.
- Probe one key and project the probe result to the key alone. Change complete to
  unavailable under fresh coverage. The projected key stays fixed. Basis changes at
  the disposition. No index rows are inferred on either side.
- Select only survivors for d. Compare no incoming edges with one effective dispute.
  Then add an effective suppression of the disputing source. All three answers are {d}.
  Basis distinguishes no pair, an effective dispute and an ineffective dispute. The
  third graph retains the decision and the cause of its source's suppression.

## 5. A negative read and a rejected alternative

Start with a finding x and require a matching grant. In run A, the key for x is requested,
the strict grant response is complete and empty, and the present match rejects x.
In B, no finding is supplied, so the key relation and grant result are both empty and
the grant site issues no request. In C, x is supplied and an eligible grant g is returned.
Export just the matched findings. No candidate labels are designated.

- A to B preserves Answer and Candidates. The basis loses the key, the request, the covered
  miss and the rejected row. The empty grant result alone cannot distinguish the two runs.
- A to C adds x to the answer. A prior proof that the finding existed could never establish
  the grant miss. A cache must check that miss again when the relevant snapshot changes.
- Add a second grant to C. A present match keeps x once. Its witness group gains a member.
  Selecting a single winner physically cannot erase that alternative from the basis.

## 6. An unchanged element in a changed group

Take the [collection case](relations.md#same-collection-different-contributors). One branch
collects {f1,f2} for m from e1 and e2. A second branch collects the identical set from e5
for f1 and e6 for f2. Union the two summary rows. Pass the result as a relation argument,
project the set unchanged and expand it. The single expanded value f1 for m has contributors
e1 and e5. The value f2 has e2 and e6. Replacing e2 by e3 changes only the latter contributor
set. The whole group changes in the first branch. Both expanded values remain equal.

Instead use one row holding both sets in separate fields and expand a conditional choosing
the first field. Only e1 contributes f1. An equal value in the unselected field gives no
additional contributor. Record the conditional input separately. Keep both branches' records
when both branches actually supplied that row.

## 7. Asking for more than this run computed

In [Inspect](programs.md#2-evidence-for-an-additional-output), select present. Designating
marked as a candidate is invalid-binding at root. Its producing instruction is undemanded.
Select marked instead. Now present can be a candidate because its operand supplies the
pointers keys. With that response missing, the invocation refuses incomplete at instructions[2].
No present candidate list is returned with the refusal.

Take the [Any and Both parent forks](programs.md#1-fork-one-published-policy). Align their
queue outputs explicitly. With both links, Answer agrees while Basis differs at least in
the program pins. Removing one link from **both** inputs separates the two queues. Comparing
Any with two links to Both with one changes policy and evidence together. The two additional
runs (Any with one, Both with two) reveal that either change alone preserves the original
answer. The combination matters. Equal names alone never align the internal instructions.

## 8. Same answer and count, different tool records

Use [Connect](two-tools.md) on 05. Call the second reader Loose.
Start Loose from [the same program](connect.cbor). At instruction 33,
in each of the join's two key expressions, remove the named field
`field` and its term. Keep context and role. Re-encode the two
shorter field arrays. Change nothing else. The 5,704 octets have
SHA-256 `7e58d33a9f03a14566dc882e57583590f1f7016f77c912c55b476af71b43511a`.

Run Loose on **01**. Authorize both pins independently. Select
`answer` and designate `contributors` in each run. The 01 example
already asks for b's pointers. Loose admits the build verdict at
33, so at 37 supply two additional complete empty answers to I(b),
one from each tool, with evidence as in [§3](two-tools.md#3-which-questions-disappear).
Ask I(b) before I(e) and I(s). Loose uses 23 questions.
Connect at 05 uses 25, adding the body, proof, incoming negates
and pointers of p to the 21 at 01.

Both readers return count 3 and values {block, ship} for the
same key. Block comes from position 2. Ship comes from 0 and 1.
Read the **rows** at those positions. Use release and R and
the columns of [§2](two-tools.md#2-follow-the-positions).
Each row below gives mapping, source, filing position, value
and value position.

| Reader | 0 | 1 | 2 |
|---|---|---|---|
| Connect at 05 | m,e,0,ship,1 | p,e,0,ship,1 | n,s,1,block,0 |
| Loose at 01 | m,b,0,ship,1 | m,e,0,ship,1 | n,s,1,block,0 |

The answer relations agree. The contributors differ even though
the producer positions agree. These are [chapter 05](../../spec/alg2/05-typed-bytes.md)
standalone values, with SHA-256 over each complete item.

| Value | Octets | Digest |
|---|---:|---|
| answer, either | 110 | `59498728bd2c2a7f1c0d93472c18a3a0606dd298256b4db8ca33ad4c9af2f980` |
| contributors, Connect | 387 | `ccd8faedc0ab0629c52dc218dd62043d5dbf8a0accab69ffcdc9e8709ddb7772` |
| contributors, Loose | 387 | `0177e9526ee6b0890bed478ecc37038af039e4062abb1e5582b3127d38051fde` |

- Compare at Answer and get equal. Compare at Candidates and
  get different. Project both to Answer and get equal again.
  If either success supplies only Answer, comparison at Candidates
  is unavailable. With no designation on either side the two
  Candidates observations agree too.
- Select contributors alone. Both skip 0 and 39. Designating
  answer now gives `invalid-binding` at the root before access.
  Selecting both as answers instead makes Answer different.
- Withhold either additional I(b) response from Loose. The run
  refuses `incomplete` at instructions[37] even at Answer with no
  designation. These two refusals agree. Neither gives zero
  contributors. Connect at 03 can show an empty contributor
  relation and a count of zero. Its Candidates observation differs
  from the same run with no labels designated.
- For a control change just one input at a time. Connect on 01
  has count 2. Loose on 05 admits b under **both** m and p and
  has count 5. Supply both extra I(b) answers there too, for
  27 questions in all. The equal count on the diagonal alone
  does not isolate either change.

| Loose on 05 | Octets | Digest |
|---|---:|---|
| answer | 110 | `bce9604245dbbe7c7500d21594f954f2f33c296b4a6b6ff5444f67328848fa05` |
| contributors | 567 | `0f9465fb9be819307bd274cd38ed25757c48ab18f12cb384892711ac40b086e7` |

## 9. Which equal rows can be named?

Build Twin with the [type T of P](program-bytes.md#1-a-filter-and-its-fork)
and no slots or imports. Substitute T in each declaration.

    parameters    [["r","relation",T],["t","relation",T]]
    instructions  [["f",["where",["r"],["field",["row"],"ok"]]],
                   ["g",["where",["r"],["field",["row"],"ok"]]],
                   ["h",["project",["f","rows"],["row"]]]]
    outputs       [["keep",T,["f","rows"]],["copy",T,["g","rows"]],
                   ["also",T,["f","rows"]],["input",T,["r"]],
                   ["other",T,["t"]],["pass",T,["h","rows"]]]

The 297 octets have SHA-256
`f30983769d20bb67549232816368a94e8eaa893889bb9f6790bd5024efddb1d3`.
Give r and t the very same one-row relation with ok = true.
Every output, when selected, has that value.

For each label choose answer, candidate or neither. Require at
least one answer. Of the 729 assignments this leaves 665.
Mark only the operands of the answers. Marking h also marks f.
Marking either filter marks r. No other mark follows. A candidate
is valid exactly when its operand is marked. This gives **177**
valid assignments and **488** root binding refusals. The 63
assignments without candidates run 120 instructions in total.
Repeat with both inputs empty. The marks and counts stay fixed.

For keep alone, also and input qualify. Neither copy nor other
nor pass qualifies. With pass alone both keep and also qualify
together. With input alone, even designating both keep and pass
cannot bring f into demand. For a direct parameter case, append a
seventh label exposing r as well. It qualifies with input alone,
while other still fails. Duplicate, overlapping and unknown
designations fail before any instruction, even at Answer.

## 10. Which results of a call can be named?

Use the [parent of Inspect](programs.md#2-evidence-for-an-additional-output)
whose call selects present and marked. Keep queue. Append flags,
exporting the call's marked. Supply every response. Start each
variation from this parent.

- Select queue and designate flags. Valid. The parent runs 0
  and the child runs 0–4, as with no designation. flags = {(x)}.
- Withhold pointers(x). Refuse `incomplete` at
  instructions[0]/instructions[2] with or without the designation.
  No flags.
- Let the call select present alone. Exporting flags is
  `invalid-program` at outputs[1].
- Append instruction 1, an identical second call with its own
  name, and export its marked as twin. Select queue and designate
  twin. Refuse `invalid-binding` at the root.

Use the [parent of Echo](programs.md#3-the-cost-of-supplying-an-argument)
with keys = {(x)} and a complete miss at x. Append looked,
exporting 1.rows.

- Select repeated. Designate looked, original or both. Valid.
  looked is a designated empty relation. keys is an argument of
  the demanded call.
- Select original alone. Designating looked or repeated gives
  `invalid-binding` at the root. No request.
- Withhold the response at x and select repeated. Refuse
  `incomplete` at instructions[0] with or without a designation.
