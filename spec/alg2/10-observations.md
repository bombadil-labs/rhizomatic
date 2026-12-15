# 10 · Observations and changes in support

**Accepted · Generation 2, profile preview.1.** A finding still qualifies.
One of its two endorsing authors withdrew. A second act by the remaining author keeps the
number of endorsements at two. Which observations changed?

A reader must specify the verdict and what counts as a witness. This chapter defines equality
of observations, the evidence behind a successful judgment and comparison of declared support.
It calls this use of recorded changes *epistemic telemetry*. The [cases](../../vectors/alg2/observations.md)
distinguish loss of an act, replacement of an author, disappearance of a verdict and loss of
the ability to check anything. Byte formats and carriage are separate contracts.

## 1. Four questions about one run

Use the [invocation and selection of chapter 09](09-programs.md). The **answer** consists of
all selected root output labels, types and relations. No output can be silently dropped.
Compare by label and [typed equality](01-values.md#1-types-and-comparison). Declaration order
governs presentation. The order in which a caller listed names has no effect.

The invocation may designate additional root output labels as **candidates**. Each must expose
a relation already demanded for the answer. For example, a program can export the rows fed to
a count as well as the verdict obtained by thresholding that count. It can also export a result
of a demanded correct or a selected result of a demanded call. Use the operand of the named
export. This designation never selects an additional call output or demands another instruction.
A relation parameter qualifies when used as a demanded operand. An undemanded result equal
to a demanded one does not qualify. Candidate labels must be
distinct, declared and disjoint from the answer selection. Default to none. Check against
static demand after program validation. An invalid designation is `invalid-binding` at the
root before data access. To run an additional branch, explicitly change the selection.

Choose a level for the observation. On success, compare exactly the information in its row,
including the preceding levels. A stronger observation can be projected to a weaker one.

| Level | Additional information compared |
|---|---|
| Answer | The named answer above, including schemas even for empty relations |
| Candidates | The designated labels, types and candidate relations |
| Basis | The logical dependencies in §2, including rejected alternatives and completed misses |
| Replay | The fixed inputs and evidence in §3 |

Select the level independently of candidate designation. An Answer observation alone exposes
no candidates. A difference at a weaker level implies a difference at every stronger level. The converse
can fail at each step. Compare at a stated level available on both sides. An absent level is
unavailable for comparison. A successful empty relation is fully observable.

A semantic refusal has exactly the [reason and site](09-programs.md#4-validation-binding-and-sites)
at every level. Two refusals compare equal iff both fields agree. They never equal a success.
They supply no candidate or support rows. Keep authorized diagnostics separate. No evaluation,
a host interruption and a withheld observation supply no semantic outcome to the recipient.
Do not turn them into refusals or zero-row successes.

## 2. What the basis contains

The basis is a finite, labeled dependency graph. Use the following facts as its equality test.
Include exactly the listed inputs and logical records, once per distinct identity. Types travel
with values. Compare by the stated labels and contents. Neither graph traversal order nor
object sharing participates. A record can contain a reference to another record. Comparing two
references compares their labels, without recursively expanding the referenced subgraph.

### Sites and relations

- Record the root program pin, transitive program pins, selected publication Refs (including
  explicit absence), root output selection and candidate designation. Record the time mode
  and effective time. A pin fixes the declarations, including literal values and rules.
- Identify an instance by root pin and the ordered path of call instruction ordinals from
  that root. Record its program pin. Within an instance label each declaration by section
  and ordinal as in chapter 09. Include the root instance and each demanded call instance.
- For every demanded instruction record its site, all operand links by syntactic position,
  and every result by result label, type and full relation. Record all demanded parameter
  values at their declarations. A value parameter is demanded iff it occurs in any expression
  of a demanded instruction, including an unchosen arm, a later test or an expression applied
  to no row. Every argument of a demanded call is also demanded. Keep argument and slot
  assignments, child selections and links back from each call result to
  the child output. Link each observed output to its operand. A direct parameter export
  can have no producing instruction.
- Label a row by the producing relation (parameter or site and result label) and its whole
  typed value. Record a relation even when it has no rows. Equal rows at different sites
  remain distinct. Changes to neighboring rows never rename this row. A changed field,
  including a collection inside the row, can change its identity.
- For the root and each demanded child retain each slot's ordered component names, authority,
  boundary, restrictions, parent mapping where present, generation and profile. Record
  revisions separately at Replay. An unused source contributes no requests.

### Requests and evidence

For each demanded component request use its site, slot, component name, operation (probe
or strict) and [question](06-receipts.md#1-request-bytes) **with the revision omitted** as
its basis label. This shortening applies only to logical comparison. Always use the complete
q for authorization, validation, receipt matching, reuse and replay. Link every logical use
to its request, including repeated uses in a recursive instruction. Use the instruction's
input key row or the generating target, occurrence, pair and rule input role as applicable.

Record the accepted issuer set for that request. For each issuer retain established silence
or its accepted disposition, qualification and response digest if complete. On success all
nonsilent issuers agree. Retain the probe result even for unavailable. A probe supplies no
result rows from the index. A strict request includes its entire typed response, including
an empty relation on a miss. Link a union row to every contributing component response.
Keep the key request for a component that returned no row.

Link each returned Header or Pointer to its assertion Ref, each Pointer to its exact occurrence,
and each Proof row to its body Ref, signer and full proof identity. A different valid signature
can change the basis even when the signer set stays fixed. Include the verified rows demanded
by the index. Authentication of the coverage statements themselves belongs to Replay.
A response a host happened to have cached supplies no fact unless logically requested.

### Local decisions and alternatives

In addition to the records above, include the logical links required by
[chapter 07 §6](07-relations.md#6-explanations-and-bounds) and
[chapter 08](08-discovery.md). Their labels are local to the generating site.

| Operation | Distinguishing labels and dependencies |
|---|---|
| values, where, project, union | Expression position or input role and row. Include every predicate outcome and every contributor to a coalesced result. |
| expand | Input row, selected value and, for a list, position. Retain empty expansions. |
| match, join, attach | Typed key, complete groups on each requested key, left rows and outcomes. A pair references both rows. A miss references the empty group and its input relation. |
| summarize | Requested key, input group and reducer name. For collect link each value to all producing rows. For list link each position to its producing row. For first identify the winner or None. |
| walk | Seeds and every edge from a reached vertex, including back edges and alternatives. |
| discover | Seeds, reached Refs, targets, occurrence positions, exact role requests and returned pointers. |
| correct | Seeds, reached Refs, matching groups per ordered pair, rule inputs, tests by position, witnesses, selected disposition, admitted graph, standing, effective pairs and direct causes. |

For a rule existence test distinguish occurrences of the test by their position in the
expression tree. Keep each required pointer, keyed group, miss and satisfying combination.
Record each test outcome even where another test already selected the disposition.
For a call use the child records above. No logical links arise from a host's optimizer.

For collection elements retain local contributors at the producer. Follow exact copies through
field selection, record construction, retention of a row or its parts by a relational
instruction, argument passing and output links. Follow the contributing rows and the field
expression. For a list constructor follow the element at the given position. For a set
constructor follow every expression producing the element. For a conditional or option
case follow the chosen value arm and retain the choice input as a separate dependency. Opening
a collected set or list preserves the producer's element links through such copies, including
**all** contributing copies after coalescing. Equality with an unrelated collection never creates
a link. At a supplied parameter with no producing call argument the explanation stops. A caller
cannot recover discarded acts merely by knowing the same set of authors.

The program, bound inputs and logical responses determine these local links. A representation
may derive them when asked. It must reproduce exactly these relationships, including the
alternative that lost an ordering decision. Do not require a copied tree per result or a list
of every path. The graph records how an answer was computed. A dependency alone does not say
that removing it would change the answer.

## 3. What replay adds

Retain the exact supported program closure and selected publications, invocation arguments
including unused ones, selections, requested observer, clock, permissions, binding restrictions
and all resolved bindings with their revisions, including unused slots. Retain the verification
rules and inputs relied upon, and for each demanded request the complete q, pinned authority
observations including silence, receipts and their distinct accepted authentications. Include
the actual strict responses and required canonical body and proof witnesses. Compare the
logical sets of evidence with duplicates removed. Ignore delivery order, transport envelopes,
unrequested files and local cache state unless separately admitted as explicit inputs.

The accepted authentications of a demanded observation or receipt are all distinct valid
proofs under its claimed author among the evidence fixed for this evaluation. Stopping after
one success does not reduce this set. Co-signatures and invalid proofs are not members.

An offline replay checks the pins and repeats the same invocation from this evidence.
No ambient fetch or substitution of a newer authority observation is allowed. Compare the
result at the level claimed. Reusing the evidence under a changed policy or selection creates
a new invocation. A new question without exact coverage cannot be answered by treating an
omission as a miss. A publication transported by a different party retains its authorship.

Share only authorized material. If the recipient cannot inspect all dependencies, offer the
level that can actually be disclosed or an attributed report. A disclosed answer alone does
not establish independent replay. Missing proof of a promised response can make replay refuse
even though the original reader succeeded. Report the two outcomes separately.

## 4. Comparing declared support

Use two successful observations and an explicit comparison contract. On each side it identifies
the exact program pin and two distinct observed root labels. Each label must be present at the
level supplied, either as an answer or as a designated candidate. Require the actual root pin
alongside each observation. It can accompany an answer without entering Answer equality.
For each side give a nonempty Text name for the witness unit. Require exact agreement.
Examples are endorsement Ref and verified claimed author Key. The party making the comparison is responsible for the alignment. A program publisher can supply this contract.
Distinct keys alone never establish that they represent distinct people.

Require exactly the following named record schemas, identical on both sides by chapter 01.
Q, V and W are statically known types. Include any domain, scope or question version that must
distinguish rows in the question key itself.

| Relation | Fields |
|---|---|
| Verdicts | question Q, verdict V |
| Supports | question Q, verdict V, witness W |

Multiple verdicts for one question are permitted. Compare the full pair. A witness counts
once per pair. It can support several verdicts. For each side retain only support triples whose
pair is present in that side's verdict relation. Report the other triples separately as
unmatched on that side. They cannot support any reported verdict there.

Let A and B be the old and new verdict sets, and S and T the respective retained support
sets. Let C be the intersection of A and B. Use the following six typed relations.

| Output | Exact contents |
|---|---|
| addedVerdicts | B minus A |
| removedVerdicts | A minus B |
| addedSupport | Triples in T minus S whose pair belongs to C |
| removedSupport | Triples in S minus T whose pair belongs to C |
| unmatchedBefore | Old support input minus S |
| unmatchedAfter | New support input minus T |

The first two have the verdict schema. The last four have the support schema. A verdict
replacement appears as removal and addition, even when the same witness backs both. There is
no support delta for an added or removed verdict. A persisting verdict with zero witnesses on
one side still participates. Count by projecting to the intended unit **before** comparison.
Retain the actual triples. Equal counts can hide a complete change of witnesses.

Apply these checks in order before computing any differences.

1. Unless both observations are successes, report the status of each side (success, refusal,
   missing, withheld or interrupted). Include the reason and site for each refusal.
   Show the root pins where available. Equal sites in two forks can name different operations.
2. If either actual pin or requested relation is unavailable at the supplied level, report
   insufficient observation.
3. For any other violation of this contract, including a wrong pin, wrong schema or unequal
   unit names, report incompatible comparison.

These comparison outcomes supply none of the six relations. They introduce no new evaluation
refusal codes. Comparison never runs an undemanded branch to obtain missing information.

## 5. Comparing the rest of the explanation

Compare each available level separately. Equality at a given level is independent of any
alignment chosen for a human explanation. At one program pin align sites by §2 labels and
compare their facts by typed set difference in both directions. Report separately the changes
in output rows, candidates, programs and publications, bound inputs, component requests and
coverage, decisions, alternatives and, at Replay, revisions and evidence. Report missing
levels as unavailable. Changing effective time, boundary or cutoffs replaces the affected
request labels even if every returned row still aligns. Do not attribute a change of coverage to a change of belief.

Across root pins report the changed programs. For a row or site difference require labels paired
explicitly by the caller. Use one-to-one alignments of outputs with equal types or of instructions with
the same operation and result labels and types. Report the two original identities, the
alignment and differences in rules and bindings alongside any aligned values. An unpaired
site is unaligned. Its absence from the comparison means no claim about a corresponding
site. A reused name, ordinal or equal output never establishes policy equivalence.

A comparison of two runs can show several simultaneous changes. To attribute a difference
to a single input, evaluate again holding the other relevant inputs fixed. Record the added
evaluation and any coverage gaps. Do not treat a changed explanation as a diagnosis of intent,
truth, independence or a person's internal reasoning.

Charge the observations inspected, type sizes, row and evidence comparisons, group links,
alignment and output bytes. A keyed comparison of verdicts and witnesses can group by the
full pair without forming products of witness sets. Walking the explanation for one question
may still visit its entire dependency graph. Charge shared records and actual uses. No
comparison requires expanding all derivation paths or looking up unrelated source data.
