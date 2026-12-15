# 21 · Which keys may speak for a lab?

**Accepted · Generation 2, profile preview.1.** Engineering republishes a
Research observation. A reader still has the author's proof. Which lab
recognizes that key for reporting this experiment? What can the reader
check after the lab rotates keys?

This chapter specifies one **pilot policy**. Use it for the
[three-lab trial](../../docs/alg2/atproto.md). Other readers can publish
and fork their own rules. It uses ordinary signed assertions, a program
and independently accepted premises. It adds no operation, privileged
signer or implicit meaning to the underlying algebra. The [cases](../../vectors/alg2/lab-authority.md)
use synthetic identities only.

## 1. Ask a narrow question

For each requested assertion, is its verified claimed author on a
particular lab roster for this use? Give the use as one named record U.
Compare all four fields together by [chapter 01 equality](01-values.md).

| Field | Type | Meaning |
|---|---|---|
| account | Text | The lab's DID under [chapter 18 §1](18-at-references.md#1-exact-reference) |
| lab | Entity | The lab identifier accepted by the reader |
| purpose | Text | A nonempty, exact purpose name |
| scope | Entity | The subject or boundary for this purpose |

Fix the meanings of these names, the intended U, the accepted roster
issuer Key for U and the exact roster assertion Ref independently of the
offered data. Retain who authorized the choice, when and on what evidence.
A direct decision by the reader suffices if declared. An assertion offered
by a new issuer cannot appoint that issuer. A handle, repository key,
co-signature or authority to answer coverage requests confers no roster
authority. An existing key can serve more than one role only by separate
choices. There is no implicit delegation.

The answer concerns eligibility **under that roster revision**. A separate
mapping or rule must establish that a particular assertion is a report
about the experiment. A key on the list can also sign unrelated statements.
Never present this test alone as evidence of subject, intent, standing,
truth, historical signing time or publication by the lab. For example, a
policy requiring publication must also check the specific member at the
expected account and commit under [chapters 17](17-at-records.md) and
[19](19-at-paths.md). Being carried elsewhere neither grants nor cancels
eligibility.

## 2. Supply a signed roster

Use one [chapter 02 assertion](02-assertion-bytes.md) by the issuer. All
three times are absent. Its sole pointer has role `rhizomatic.roster`, no
context and a Bytes target with media application/cbor. Its contents are
one complete [chapter 05 standalone value](05-typed-bytes.md#1-one-value)
of the following named record type R.

| Field | Type | Meaning |
|---|---|---|
| edition | Entity | Issuer's identifier for this act of selection |
| members | Set(Key) | Every recognized author key for U in this edition |
| use | U | The exact use defined in §1 |

Reuse the body and edition for a retry. For a new act use a fresh edition,
even when the set repeats. The Ref identifies the revision. No ordering
or freshness follows from edition, Ref, repository revision or delivery
order. Edition alone never selects a roster. An empty set is an explicit
decision. Each roster replaces the entire set for a reader selecting it.
Never union rosters or resolve changes by alternating retractions.

Before attributing a run to this policy require all of the following.

1. The reader accepts exactly one choice from §1 for this run. Resolve
   the assertion uniquely at the expected Ref. Require the exact shape,
   type and values above, including equality to the intended U.
2. Require the claimed author to equal the accepted issuer and verify
   the selected detached author proof under [chapter 03](03-proofs.md).
   Designate one exact proof as part of the evidence. An unsigned roster
   or a different author's assertion co-signed by the issuer cannot pass.
3. Construct the program argument g as the named record with revision
   equal to that Ref and roster equal to that complete R. Require exact
   equality to any supplied g, including its members and use. Fix the
   program pin, requested Refs and authorized evidence slot independently.

If a condition fails the lab attribution is **unestablished**. Never supply
an empty roster as a substitute. This is a check on the premises for a
policy claim. It introduces no semantic refusal and cannot change a prior
run's result. An evaluation with arbitrary arguments can compute a relation
without establishing any lab authority.

## 3. The portable rule

Use the following exact [chapter 11 program](11-program-bytes.md).
Notation below expands to arrays. A name in a type diagram abbreviates the
entire type item. Use the stated order, including in the field sequences.

    U = [14,[["account",2],["lab",5],["purpose",2],["scope",5]]]
    R = [14,[["edition",5],["members",[13,7]],["use",U]]]
    G = [14,[["revision",6],["roster",R]]]
    I = [13,[14,[["ref",6]]]]
    Q = [14,[["ref",6],["use",U]]]
    V = [13,[14,[["question",Q],["verdict",0]]]]
    W = [13,[14,[["question",Q],["verdict",0],["witness",6]]]]

    A = ["field",["row"],"value"]
    F = ["field",A,"ref"]
    K = ["field",A,"author"]
    S = ["field",A,"signer"]
    B = ["param","g"]
    T = ["field",B,"roster"]
    X = ["record",[["ref",F],["use",["field",T,"use"]]]]

    ["rhizomatic.program",2,"preview.1",
     [["q","relation",I],["g","value",G]],[["s","indexed"]],[],
     [
      ["h",["read","s","body",["q"]]],
      ["p",["read","s","proof",["q"]]],
      ["v",["match",["h","rows"],["p","rows"],
            ["tuple",[F,K]],["tuple",[F,S]],"present"]],
      ["m",["where",["v","rows"],["member",K,["field",T,"members"]]]],
      ["w",["project",["m","rows"],["record",[
            ["question",X],["verdict",["literal",[0,true]]],
            ["witness",["field",B,"revision"]]]]]],
      ["d",["project",["w","rows"],["record",[
            ["question",["field",["row"],"question"]],
            ["verdict",["field",["row"],"verdict"]]]]]]
     ],
     [["verdicts",V,["d","rows"]],["support",W,["w","rows"]]]]

Select verdicts and designate support as a candidate. For each Ref in q,
strictly read both indexes in s, including with an empty roster. Match a
header to a proof on **both** the Ref and the header's claimed author.
Only then test membership. Apply the normal time mode and coverage rules.
A missing response refuses the read. A complete miss yields no positive
row. No negative assertion is authored. Preserve the reason for exclusion
in the Basis, including missing matches and rejected rows.

Use [chapter 10 §4](10-observations.md#4-comparing-declared-support)
with unit "selected roster Ref". A new roster can change this witness
without changing the eligible author. The question retains U so a change
of scope cannot pass for a change of support for the same use. To ask
whether a different key or different proof was used, inspect those facts
in the Basis or explicitly publish another comparison rule.

## 4. Rotation, replay and cost

Changing the roster or its issuer requires a new independently accepted
choice. Preserve the original for historical checks where authorized.
Changing g changes the invocation. Losing the issuer binding can prevent
verification without changing any calculation. A later roster cannot
reconstruct an earlier missing edition. A newly authorized key can qualify
an older signature under this policy. A reader requiring authority at the
time of an act needs evidence of that time and a separate rule, as in
[pressure test 11](pressure-tests.md#11-can-a-delegate-backdate-a-withdrawal).

Bind the §1 premises, their meanings, roster body and selected proof in
[chapter 15 context](15-replay.md#1-the-evaluation), using complete Bytes
with media application/cbor for the body and proof. A recipient must
re-establish these premises and repeat the argument check and the run.
An earlier caller's access grants the recipient no authority. Proving
a roster was current requires an independently accepted selection at the
stated time. Even a [current AT collection](20-at-sync.md) containing
several signed editions cannot make that choice.

Charge the entire supplied roster, its verification, membership tests,
and the reached headers and proofs. Per component there are two logical
requests per distinct requested Ref. No operation enumerates the lab's
repository or discovers every grant ever issued. This policy supports
a finite explicit roster for one use at a time.
