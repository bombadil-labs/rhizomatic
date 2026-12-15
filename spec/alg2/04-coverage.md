# 04 · Sources, coverage and absence

**Accepted · Generation 2, profile preview.1.** Two readers see the same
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

A revision fixes a source's own snapshot of bodies, proofs and availability. Other authorities
can issue statements about that snapshot later. Pin their observations separately under §3.
An export retains the binding and observation pins. A repository commit or file name alone cannot
substitute for them. The caller can combine snapshots taken at different instants.

A source slot names a component or a nonempty union. Flatten nested unions in declaration order,
keeping the first occurrence of each component name. The caller must have permission to combine their
evidence. A call inherits the caller's generation, profile, time mode and effective time. It passes
a component unchanged or narrows it. A narrower scope creates a distinct component with its own
name, requests, coverage and qualification under the same source authority and revision.
Parent coverage cannot answer the narrower question. A child cannot regain excluded access.

A call naming a source outside its caller's declared slots is `invalid-program`. After program
validation reject unauthorized or widened bindings, reuse of a name for unequal bindings, undefined
or cyclic unions, time overrides and mixed profiles as `invalid-binding`. Both checks precede data
access. A valid binding supplies no information outside its boundary, including through negative
answers, diagnostics or probes.

A top-level invocation selects history or validity at one explicit Time. Apply any scope restrictions and
the [validity rule](01-values.md#2-authored-bodies) uniformly to **all** indexes before returning rows.
For an incoming occurrence apply validity to the assertion containing the occurrence. Never require
its target to be present. A separate authored-time restriction must specify the comparison, cutoff
and treatment of untimed bodies. Record it in the scope. A later filter on candidates changes no
other source. Compare two times through separate top-level invocations.

## 2. The exact question

A component request q names the source coordinates (source authority, revision, authorized scope),
generation, profile, time mode and any effective time, index, typed key with constraints, and output
schema. The schema requests every field listed below. A projection happens after the read.

The component name, caller's accepted authorities, authentication evidence and replay pin belong to
the binding or evaluation. Changing them changes the evaluation and leaves q unchanged. Two names
for equal source coordinates supply no independent support. A program variable or union alias does
not change q either. Record the slot and site that issued it in the basis. Only the key and the
information needed to identify q travel to the component. Unrelated columns stay local.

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

Receipt identity is the tuple (issuing authority, q, disposition, qualification, digest if complete).
Keep multiple authentications of one tuple as separate evidence for one receipt.

The qualification is one of `other-profiles-observed`, `none-observed` or `unknown`. Determine it
over the authorized inventory at the revision, **before** applying validity or authored-time
restrictions. It is independent of the requested key. Unknown means the inventory cannot establish
either observation. Never report on hidden holdings. Only the requested profile contributes rows.
An observation about other profiles changes no membership rule.

The caller relies on an attributable declaration of completeness within the bound scope. It cannot
establish that a peer told the truth or that a statement is absent everywhere. A local snapshot
can serve as the authority for its own indexed requests. A claim about coverage that is published
as data must use ordinary authorship. Reading a statement about coverage does not make it trusted.

### Preserving disagreement

For each demanded q, pin an observation of **every authority accepted for q** under the binding.
For each authority establish either its complete set of accepted receipts or that it issued none
as of that observation. Keep established silence in the basis. A failed, interrupted or unrecorded
lookup establishes neither and gives `incomplete` for both operations. A silent authority supplies
no vote and does not block agreement among the others.

The pin identifies the observation of each authority's statements. The source revision alone does
not fix it. Reuse the same pinned observations on repeated requests under the binding. Later
statements about the same q leave this observation unchanged. Using them requires a new pin and
a new evaluation.

Take the union of the established sets. Retain all distinct receipts, including conflicting ones.
A duplicate counts once. An untrusted, unauthenticated or unrelated statement supplies no receipt.
The absence of an acceptable statement in a file cannot by itself establish silence.

An offline reader must have evidence for each observation, including each set's membership and
any established silence. The trusted snapshot or an authenticated record of the original observation
must establish these pins independently of the subset being checked. Losing one of two receipts
invalidates replay even when the remaining receipt says complete. A reader choosing a different
authority set has a new binding and a new evaluation. No search for every statement anyone might
have published is implied. The exchange contract must specify how to carry these trust inputs.

## 4. Deciding a request

Both operations take a bound slot, one index and a relation of keys. For every distinct key resolve
one q per component. An empty key set demands nothing and returns the typed empty relation.
The singleton empty record used by `all` demands one request per component.

### Probe

For each q require the evidence in §3 and at least one receipt in the union. All receipts must agree on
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
identical rows. An encountered body is any body accepted under chapter 02 within the authorized
boundary and supplied for a demanded strict request, even if its response fails another check.
Check for unequal bodies at the same Ref across all such bodies, including across components.
A known conflict gives `identity-conflict` even where the projected values agree. A pointer naming
a Ref supplies no body to compare.

Union the result rows only after all components answer completely. Preserve the set of contributing
components for each row and all completed misses in the basis. The program sees one copy of an equal
row. It can bind individual components separately if provenance affects its judgment. A nonempty
answer from one component cannot compensate for an unanswered request in another.

### Consistency and refusal

First decide each component request on its own. A strict response passing its own checks is
**individually valid**. For recursive acquisition, complete the instruction's closure over all
individually valid responses. A failed request adds no edges. Continue through every other
established branch. A local rule still decides which eligible edges to follow.

Then compare the instruction's receipts and individually valid responses with each other and with
those of earlier demanded instructions in this evaluation, including calls. A contradiction belongs
to the instruction that first exposes it in declared program order. It never invalidates one side
selectively, removes an edge or stops the exploration.

- Two inventory qualifications for the same authorized inventory give `incomplete`. Compare the
  same source authority, revision, authorization boundary and profile before time restrictions.
- For each body or verified proof supporting a row of an individually valid strict response,
  every individually valid strict response in the same component must include all rows implied
  by that evidence for its requested key. A missing implied row gives `incomplete`, even if
  the separately supplied digests match. Check also within a single response. Probe commitments
  alone supply no rows or witnesses.
- For this row test, the same component means equal source coordinates, generation, profile, time
  mode and effective time. Include aliases. Never infer rows between a component and its narrower
  restriction. Disagreement across those boundaries can remain undetected. Identity conflicts
  still apply to all encountered bodies.

At the end of the instruction report `identity-conflict` if any was observed over its closure,
otherwise `incomplete` for any failed request or inconsistency. Return no partial result. A call
that succeeds in isolation can refuse after an earlier observation exposes a contradiction.
A reused result must participate in the same comparisons as a fresh one. No extra requests are
made. A false statement about undisclosed data can still go undetected.

For per-key availability, explicitly probe known keys, report unavailable components and strictly
read only keys complete in every component.

## 5. Replay, changes and cost

Keep the exact request, component response evidence, authority observations including silence,
accepted receipts, qualifications, misses and revision bindings for the promised observation.
A changed request needs its own coverage. This chapter permits reuse by exact request equality. No implicit inference from a broader request or
older revision is allowed. An offline fork may ask a question its package cannot answer.
Report that gap. A missing input cannot serve as an empty response.

A receipt issued for one component never becomes a receipt for a merged snapshot. A new proof,
changed permission, revision, clock boundary, commitment or first hit on a previously empty request
can change the observation. Recheck authorization before reuse. Preserve evidence changes even
when a consumer's projection remains equal.

Charge distinct component requests including misses, each authority lookup, receipt and witness
checks, rows, bytes and consistency checks over reached observations. Use keyed access to the demanded evidence and
the corresponding receipt sets. No ordinary online read can search the whole store to verify a miss,
validate its plan or discover contradictions. An unsupported route or exhausted execution budget
is a host failure with no semantic answer. A provider's recorded unavailability is a different input.
