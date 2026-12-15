# 04 · Sources, coverage and absence

**Draft for independent review · Generation 2, profile preview.1.** Two readers see the same
claim and no withdrawal. One checked the relevant indexes. The other has a package missing the
reviewer's response. Only the first reader can establish the absence of a withdrawal in that scope.

This chapter defines the logical requests, responses and judgments for `read` and `probe`.
The [cases](../../vectors/alg2/coverage.md) use symbolic commitments. The encoding of typed
relations, coverage evidence and replay packages belongs to subsequent chapters.

## 1. What the caller fixes

A read context pins a finite set of components. Each component has a stable Text name, a source authority,
an immutable revision under that authority, an authorized scope, a generation and profile, and the
authorities whose coverage statements the caller accepts for each request. The binding fixes the
evidence used to authenticate those authorities. A receipt cannot grant its issuer that authority.
The same component name must resolve to the same binding throughout an evaluation.

A revision fixes the observed bodies, proofs, availability and coverage of that component. An export
retains the binding. A repository commit or file name alone cannot substitute for it. Separate
components can have different revisions. The caller is choosing a combination of snapshots without
claiming they existed simultaneously.

A source slot names a component or a nonempty union. Flatten nested unions in declaration order,
keeping the first occurrence of each component name. The caller must have permission to combine their
evidence. A restriction can only narrow the authorized scope. A child cannot regain access excluded
by its caller. Reject unauthorized bindings, undefined or cyclic unions and mixed profiles as
`invalid-binding` before data access. A valid binding supplies no information outside its boundary,
including through negative answers, diagnostics or probes.

An invocation selects history or validity at one explicit Time. Apply any scope restrictions and
the [validity rule](01-values.md#2-authored-bodies) uniformly to **all** indexes before returning rows.
For an incoming occurrence apply validity to the assertion containing the occurrence. Never require
its target to be present. A separate authored-time restriction must specify the comparison, cutoff
and treatment of untimed bodies. Record it in the scope. A later filter on candidates changes no
other source. Compare two times through two invocations.

## 2. The exact question

A component request q names the component binding, including scope and revision, generation,
profile, time mode and any effective time, index, typed key with constraints, and output schema.
The schema requests every field listed below. A projection happens after the read. A program
variable or union alias does not change the underlying component request. Record the slot and
site that issued it in the basis. Only the key and the information needed to identify q travel to
the component. Unrelated columns in the caller's rows stay local.

Each index is a finite relation over the authorized assertions at that revision and time. A key is
a record with the named fields below. Results are records (key, value) with that exact input key.
Labels in the tables are literal field names. The following three record types define value.

| Record | Fields |
|---|---|
| Header | ref Ref, generation Number, profile Text, author Key, authored Option(Time), lower Option(Time), upper Option(Time) |
| Pointer | ref Ref of the containing assertion, position Number, role Text, target Target, context Option(Text) |
| Proof | ref Ref, signer Key, proof Bytes as defined in [chapter 03](03-proofs.md#1-the-evidence-record) |

| Index | Key fields | Value rows |
|---|---|---|
| body | ref Ref | Header at ref |
| pointers | ref Ref | One Pointer per position at ref |
| incoming | target Target, optionally role Text and independently context Option(Text) | Each Pointer matching all supplied fields at one position |
| location | scheme Text, locator Text | Each Pointer to an External with that scheme and locator, preserving the version |
| author | author Key | Every Header claiming that author, including unsigned bodies |
| proof | ref Ref | Every verified Proof for the body at ref in this component |
| all | Empty record | All Headers, only for an explicitly declared batch read |

In `incoming`, omitting context means any context. Supplying None selects contextless occurrences.
The key schema is fixed per instruction. All keys in that instruction have exactly its fields.
Compare by [typed equality](01-values.md#1-types-and-comparison). A missing body in a complete view
gives no header, pointers or proofs there. This does not erase incoming references to that body.
Each proof must verify with its body in the **same component**. A refused proof item contributes no
row under [chapter 03 §4](03-proofs.md#4-from-proofs-to-an-observation).

## 3. Coverage evidence

A receipt states who answers for q. It binds the issuing authority, q, one profile qualification
and one of these two dispositions.

- `complete` binds the digest of the entire canonical typed set of result rows for q, including
  the attached keys and schema. An empty result has its own commitment.
- `unavailable` reports that the requested evidence could not be supplied at that revision.
  It carries no result digest.

The qualification is one of `other-profiles-observed`, `none-observed` or `unknown`. It describes
the authorized inventory at this revision independently of the requested key. Use unknown when the
inventory cannot establish either observation. Never report on hidden holdings. Only the requested
profile contributes rows. An observation about other profiles changes no membership rule.

The caller relies on an attributable declaration of completeness within the bound scope. It cannot
establish that a peer told the truth or that a statement is absent everywhere. A local snapshot
can serve as the authority for its own indexed requests. A claim about coverage that is published
as data must use ordinary authorship. Reading a statement about coverage does not make it trusted.

### Preserving disagreement

For each demanded q the component binding fixes the **set of accepted receipts** at the revision.
Determine it from the caller's pinned authorities and their authenticated statements for q. Retain
every distinct accepted receipt, including conflicting ones. A duplicate counts once. A statement by
an untrusted party, for a different q, or without valid authentication supplies no receipt.

An offline reader must have evidence for the exact set fixed for q. A replay pin commits to the
membership of that set as well as its statements. The original trusted snapshot or an authenticated
record of the original observation must establish this pin independently of the subset being checked.
Losing one of two receipts invalidates replay even when the remaining receipt says complete.
A receiver who instead trusts a different set has a new binding and a new evaluation. No scan for
every statement anyone might have published is implied. A future exchange contract must show how
to carry the pin and its evidence. This chapter assumes that trust input explicitly.

## 4. Deciding a request

Both operations take a bound slot, one index and a relation of keys. For every distinct key resolve
one q per component. An empty key set demands nothing and returns the typed empty relation.
The singleton empty record used by `all` demands one request per component.

### Probe

For each q require the exact set of accepted receipts and at least one member. All must agree on
disposition, qualification and any digest. A missing, unestablished or contradictory set gives
`incomplete`. A dropped page, an absent file and a failed fetch cannot manufacture a report of
unavailability.

On success return one record per (key, component) with fields key, component Text, disposition Text
and qualification Text. Do not fetch or inspect result rows for this operation. A complete probe says
the authority reported a complete answer. The recipient can still lack the rows needed to use it.
An unavailable probe row requires an affirmative, consistent statement of unavailability.

### Strict read

For each q require the same agreement as for a probe, a complete disposition and the actual complete
response. Require an explicit response even for zero rows. Validate the records against §2, require
the evidence described below for each row and compare the digest of their typed set to the accepted commitment.
For headers and occurrences require their canonical bodies. For proofs require the corresponding body
and proof. Check each body under [chapter 02](02-assertion-bytes.md) and proof under chapter 03 before
relying on its fields. An index cannot turn a mislabeled row into evidence.

A missing response, omitted witness, wrong key, failed validation, row outside the binding, torn page
sequence or differing digest gives `incomplete`. Page and delivery order are irrelevant. Coalesce only
identical rows. Check for unequal bodies at every encountered Ref in the authorized evidence, including
across components. A known conflict gives `identity-conflict` even when the rows would project to the
same value. A reference in a pointer alone supplies no body to compare.

Union the result rows only after all components answer completely. Preserve the set of contributing
components for each row and all completed misses in the basis. The program sees one copy of an equal
row. It can bind individual components separately if provenance affects its judgment. A nonempty
answer from one component cannot compensate for an unanswered request in another.

### Consistency and refusal

All successful responses must be consistent with the same snapshot. Compare the receipts and
evidence consulted so far in the invocation, including called programs. A component reporting two
inventory qualifications for the same authorized inventory gives `incomplete`. For each body or
verified proof materialized as evidence, every completed strict response in that component whose
key it matches must contain the rows it implies. Missing such a row gives `incomplete`, even if
each separate digest matches. For this test use the bodies and verified proofs supporting rows
of successful strict responses, including the responses under consideration. Do not borrow evidence
across component bindings. Probe commitments alone supply no rows or witnesses for this test.
No extra requests are made. A false statement about undisclosed data can still go undetected.

At each demanded instruction, check all its requested keys. Give `identity-conflict` precedence over
`incomplete` among faults observable there. A probe alone inspects no bodies. Detect cross-request
inconsistency at the instruction that first brings both observations into scope, in declared program
order. A refusal yields no partial answer. A program wanting per-key availability can explicitly probe
known keys, report unavailable components and strictly read only keys complete in every component.

## 5. Replay, changes and cost

Keep the exact request, component response evidence, accepted receipts, qualifications, misses and
revision bindings for the promised observation. A changed request needs its own coverage. This
chapter permits reuse by exact request equality. No implicit inference from a broader request or
older revision is allowed. An offline fork may ask a question its package cannot answer.
Report that gap. A missing input cannot serve as an empty response.

A receipt issued for one component never becomes a receipt for a merged snapshot. A new proof,
changed permission, revision, clock boundary, commitment or first hit on a previously empty request
can change the observation. Recheck authorization before reuse. Preserve evidence changes even
when a consumer's projection remains equal.

Charge distinct component requests including misses, receipt and witness checks, rows, bytes,
and consistency checks over reached observations. Use keyed access to the demanded evidence and
the corresponding receipt sets. No ordinary online read can search the whole store to verify a miss,
validate its plan or discover contradictions. An unsupported route or exhausted execution budget
is a host failure with no semantic answer. A provider's recorded unavailability is a different input.
