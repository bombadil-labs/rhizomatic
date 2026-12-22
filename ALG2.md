# Rhizomatic with alg 2

**Can a stranger connect two tools after both have shipped, explain the connection and revise it without changing either tool?**

Give readers the same freedom as authors. An author can share a signed
assertion. A reader can share the rules and mappings that turned evidence
into a judgment. Someone else can check that judgment offline, fork one
rule and show why their answer differs.

A lab narrows a method. Which results need another look? An alert can
survive the loss of one supporting mapping. Another reader can require
both mappings and clear the alert. If the evidence needed to decide is
missing, both readers must say so. **Epistemic telemetry** makes changes
in support observable even when the answer stays fixed. State what counts
as support. Two mappings can share a single author and measurement.
A reader cannot reconstruct an unobserved interval from two endpoints.

**Now on `alg2` · Change the rule offline.**
Try [the seven commands](typescript/trials/handoff/README.md) with
Node 24 and one runtime dependency. In a prepared checkout run

    node typescript/trials/handoff/fork.ts --run-two --with-start

O1 still reports 1,000 ms against an 800 ms budget. After the
withdrawal, mapping a survives. One raises the alert. Two needs
two mappings and gives no verdict. The earlier snapshot shows
what changed. Remove one archive observation and the reader can
no longer verify One.

[Indexed probes](docs/alg2/3-64-ready.md) and
[batch access](docs/alg2/3-65-census.md) landed. In the
[Survey example](vectors/alg2/replay.md#55-which-child-can-ask-for-everything)
a reader has f's body but still skips its finding. One of
two stores cannot answer the question about its pointers.
Limiting just that question to L recovers the finding.
The caller must authorize both the inventory and the
disclosure of its keys. These cases use private fixtures.

[Unit 3](docs/alg2/status.md#unit-3-exit-decision) passed its exit
review for the private TypeScript witness. [4.24](docs/alg2/4-24-export-replay.md)
now generates the exact handoff file after the stores close.
The sender approves each member separately. The reader can
verify and fork that file using independent choices. Generating
it still needs test setup.

[4.25](docs/alg2/4-25-reuse-evidence.md) recovered the missing
finding offline in private tests. Survey holds six of the seven
answers. With a separate grant, [Split](vectors/alg2/files.md#7-which-question-supplied-the-finding)
supplies L’s answer about f’s pointers at revision 04. The
same bytes at revision 08 answer a different question. The new
file verifies on its own. Only the trial log says who supplied
those bytes.

[4.26](docs/alg2/4-26-at-handoff.md) repeated the fork from
offline AT records in private tests. A duplicate made the
number of deliveries and total bytes look right. An independent
list of keys exposed the missing observation. A repost restored
One and let the reader try Two with separate permission.
The locations are stipulated. No live account is involved.

[4.27](docs/alg2/4-27-loose.md) forked Connect to Loose in
private tests. Connect already has six empty responses with
identical bytes. Loose still needs each tool's answer about b.
Only the file assigned to that tool and request may supply it.
With both answers, b supplies a second ship through m.

[4.28](docs/alg2/4-28-tolerance.md) traced readings from exact
timestamps through a tolerance decision. Changing a rejected
report preserved both results. A reader who knew the original
question could still tell that its inputs had changed.

[4.29](docs/alg2/4-29-attribution.md) covered the remaining
indexed questions in private tests. K signed O1. O2 and O3
also name K, but neither has a proof here. A colleague can
detect the missing version when the author read supplies a
body that contradicts the location rows. A commitment to
those rows alone leaves the omission hidden.

[4.30](docs/alg2/4-30-inventory.md) checked the complete
inventory read in private tests. R reports another profile.
The catalog still has the same five rows. A reader who finds
a contradictory report from that inventory must stop, even
if the second report comes through another call under a
different name.

[4.31](docs/alg2/4-31-bindings.md) checked the choices a
recipient must make even for a call that reads nothing.
In the private Window example, removing one restriction
changes who supplied the last row. The result stays the same.

[4.32](docs/alg2/4-32-selection-refusals.md) lets a reader
send the exact refusal from program selection. An unsupported
publication has no result to send. An admitted publication
can name an unsupported program, even on an unused branch.

[4.33](docs/alg2/4-33-symbolic-refusals.md) tested the last
two refusal paths with symbolic inputs. Two different missing
deliveries give the same reason and site. The signed file
still verifies unchanged.

**Unit 4 passed its [private TypeScript exit review](docs/alg2/status.md#unit-4-exit-decision).**
The [coverage table](docs/alg2/4-coverage.md#limits-of-the-evidence)
identifies two checks to carry into Unit 5. Verify a demanded
read with an authored-time cutoff at all four levels. Change
only the coverage trust choice on an active read.

**Next · [Give one lab a store it wants to reopen tomorrow](docs/alg2/5-dogfood.md)**

Proposed order for Myk after [the vision discussion](docs/alg2/containers.md).
Start with one local container. A curator can add a review, correct a
mapping and see what changed after reopening the store. Test this with a
lab before tackling live transport. No implementation brief is open.

## From a file to a decision

1. **Check One from the supplied file.** [4.22](docs/alg2/4-22-check-one.md)
   landed. A [fresh reader](docs/alg2/status.md#first-reading-of-the-rehearsal)
   used the guide without coaching, including an explicit second
   grant to find the missing input. The commands need Node 24
   and one runtime dependency. The checkout supplies both the
   sender's file and the reader's example choices and evidence.
   No test helper, live account or signing key is needed.
2. **Compare One with Two.** [4.23](docs/alg2/4-23-fork-two.md)
   landed. A [second reader](docs/alg2/status.md#first-reading-of-the-fork)
   completed both exercises without help. Two needs its own permission
   and program. It reuses the 21 responses. The comparison over time
   also needs [Start candidates](vectors/alg2/handoff/start.cbor).
   The file alone cannot establish that change.
3. **Repeat the exchange.** The generated file and the AT
   records passed the handoff and fork in private tests.
   Changing Connect's rule exposed two new questions at
   instruction 37. The private test checks the missing inputs
   and verifies the new export with both stores closed.
4. **Get a lab using a local store.** Try the [paired review](docs/alg2/5-dogfood.md)
   across two sessions, then carry the evidence to a second container.
   Bring enough of the command-line and authoring work forward to make
   the exercise possible outside the test tree. Keep these tools private
   and unpublished. Leave package naming to the Unit 6 decision.
5. **Prove recovery and independent use.** Rehearse each lab’s recovery
   locally before seeking approval for a three-account pilot. Then give a new
   reader the packed package and public guide. Measure whether they can
   create and withdraw an unseen mapping and fork a policy unaided.
   Keep the independent Rust witness after the TypeScript preview.

**Measure what the recipient brings.** Record the size, origin and work
to obtain each input, including the expected Replay digest, authorized
bindings, premises, issuers, observer keys and observation pins. The
example derives the pins from independently stipulated holdings. An
[authenticated prior record](spec/alg2/06-receipts.md#3-what-the-recipient-must-know)
can supply pins if the reader independently accepts its authority.
The file cannot confer that trust or permission to run or inspect it.

Check consumers separately when a public type changes. The private
PDS trial missed ten new kinds in its read result even though the
witness and its CI passed. Keep a typecheck of each affected consumer
beside the checks on the witness.

When we repeat the fork from a generated export, define the question
beside the first comparison and link the snapshot table there. Name
the rule, run and report separately. Check every requested comparison
before explaining it. Test each grant separately, including disclosure
on a failed check. Take impractical trust inputs or a contract change
to Myk before expanding scope.

### Lab inputs and open decisions

The [revision and passage inventory](docs/alg2/00-facts.md#sources)
and [paired links and scope checks](docs/alg2/00-trial.md#inputs-to-freeze)
suggest a first question. Which inference did the objection narrow?

| Lab | Native input | What a curator must preserve |
|---|---|---|
| Engineering | Both SEAM Markdown reviews E1 and E2 together, proposal and result JSON, replay script | Keep the review revisions distinct from targets `d94a2c23` and `431ae378`. Row replay succeeded. The second review checks a revised, bounded workload. |
| MechInterp | Instrument ledger §3 with §1 as a control | Separate three published negatives from a later probe. The §1 correction preceded publication. |
| Research | ZIGCERT review with its conditions | A citation alone gives no basis for transferring a workload criticism. |

A candidate mapping links a pinned objection to the passage, target
revision and inference it concerns. Keep the External, heading, role
and extraction note. Reading prose and JSON and asserting that link
are human work. From supplied typed rows the existing joins, proof
checks and corrections suffice for a first table. That gives no reason
to move a later form ahead of program attachment. Revisit this order if a real
mapping needs one. The [paper trial](docs/alg2/00-result.md) left
utility open. Confirm clearance owners, revisions and permission with
each lab and Myk. No real mapping is cleared here.

Two scope choices need Myk before committing to tools. For producers,
decide who holds the keys, signs the roster and attests to coverage of
actual holdings, and how much support belongs in the package. For readers,
decide how they will author and sign a mapping and write a changed policy.
Running a supplied fork does not test authoring. Agree who counts as the
independent trial reader. Keep live setup, publication and release separate.

## Units and slices

Each unit names a reader capability. The slices in each row are the
current route to it. Only the linked next slice is a build brief. Change
the route when a landed slice teaches us something. Keep the contract
and [decision record](docs/alg2/status.md) separate from this plan.

| Unit | Slices in likely order | What the reader can demonstrate |
|---|---|---|
| 0 · Decide meaning · reviewed | 0A Lab comparison → 0B corrections → whole algebra and counterexamples → chapters 01–21 → combined handoff | Derive two readers' judgments and identify the missing input that prevents either from deciding. |
| 1A · Prove the workflow · landed | Private TypeScript package and CI → [finite corrections](docs/alg2/02-first-witness.md) | Run the provisional subproblem against shared examples. Recheck it in unit 3. |
| 1B · Exchange a signed claim · landed | [1B.1 Assertion bytes and Ref](docs/alg2/1b-1-assertion.md) → [1B.2 Signatures and authorship](docs/alg2/1b-2-proofs.md) → [1B.3 File exchange and evidence union](docs/alg2/1b-3-files.md) | Recover an exact signed claim after out-of-order delivery. Distinguish a co-signer, a missing body and a bad proof. |
| [2 · Carry the claim over AT](docs/alg2/atproto.md#unit-2) · landed locally | [2.1 Fraction budget](docs/alg2/2-1-fractions.md) landed → [2.2 Binary records and blobs](docs/alg2/2-2-at-binary.md) landed → [2.3 AT JSON](docs/alg2/2-3-at-json.md) landed → [2.4 Bounded reply](docs/alg2/2-4-at-reply.md) landed → [2.5 Inline PDS trial](docs/alg2/2-5-local-pds.md) landed → [2.6 Signed claim with a blob](docs/alg2/2-6-signed-blob.md) landed → [2.7 Server size limits](docs/alg2/2-7-server-size.md) landed → [2.8 Media handling](docs/alg2/2-8-media.md) landed → [2.9 Inline reconciliation](docs/alg2/2-9-inline-retry.md) landed → [2.10 Blob repair](docs/alg2/2-10-blob-repair.md) landed | Recover the same file and signer evidence. Learn actual carrier limits early. |
| 3 · Answer a bounded question · private TypeScript exit reviewed | [3.1 Typed keys and sets](docs/alg2/3-1-typed-keys.md) landed → [3.2 Typed bytes](docs/alg2/3-2-typed-bytes.md) landed → [3.3 Row keys and predicates](docs/alg2/3-3-row-keys.md) landed → [3.4 Target variants and options](docs/alg2/3-4-target-options.md) landed → [3.5 Filter and project supplied rows](docs/alg2/3-5-filter-project.md) landed → [3.6 Match supplied relations](docs/alg2/3-6-match.md) landed → [3.7 Join supplied relations](docs/alg2/3-7-join.md) landed → [3.8 Attach a unique match](docs/alg2/3-8-attach.md) landed → [3.9 Build rows from expressions](docs/alg2/3-9-values.md) landed → [3.10 Expand collections and options](docs/alg2/3-10-expand.md) landed → [3.11 Count requested groups](docs/alg2/3-11-count.md) landed → [3.12 Exact threshold product](docs/alg2/3-12-product.md) landed → [3.13 Sensor differences and ratios](docs/alg2/3-13-sensors.md) landed → [3.14 Sums and means](docs/alg2/3-14-means.md) landed → [3.15 Collect sets and trace elements](docs/alg2/3-15-collect.md) landed → [3.16 Exact requests](docs/alg2/3-16-requests.md) landed → [3.17 Receipt and observation bodies](docs/alg2/3-17-evidence.md) landed → [3.18 Coverage for one pinned question](docs/alg2/3-18-coverage.md) landed → [3.19 Individual response evidence](docs/alg2/3-19-response.md) landed → [3.20 Identity and inventory across demands](docs/alg2/3-20-demands.md) landed → [3.21 Implied rows](docs/alg2/3-21-implied.md) landed → [3.22 Probe rows](docs/alg2/3-22-probe.md) landed → [3.23 Strict read over compared demands](docs/alg2/3-23-strict.md) landed → [3.24 Acquire one fixed read or probe](docs/alg2/3-24-acquire.md) landed → [3.25 Reuse and consistency across fixed operations](docs/alg2/3-25-reuse.md) landed → [3.26 Whole citations](docs/alg2/3-26-whole.md) landed → [3.27 Citations of individual positions](docs/alg2/3-27-parts.md) landed → [3.28 Standing from decided pairs](docs/alg2/3-28-standing.md) landed → [3.29 Corrections under a constant rule](docs/alg2/3-29-constant.md) landed → [3.30 Test a supplied matching group](docs/alg2/3-30-matching.md) landed → [3.31 Follow corrections under a bound rule](docs/alg2/3-31-follow.md) landed → [3.32 Rules on supplied headers and signers](docs/alg2/3-32-endpoints.md) landed → [3.33 Endpoint evidence from strict reads](docs/alg2/3-33-endpoint-rows.md) landed → [3.34 Acquire fields during correction discovery](docs/alg2/3-34-acquire-endpoints.md) landed → [3.35 Test supplied source pointers](docs/alg2/3-35-source-pointers.md) landed → [3.36 Acquire source pointers](docs/alg2/3-36-acquire-pointers.md) landed → [3.37 Test supplied relations](docs/alg2/3-37-earlier-rows.md) landed → [3.38 Test a source pointer and grant together](docs/alg2/3-38-correlate.md) landed → [3.39 Run the pinned lab policy](docs/alg2/3-39-policy.md) landed → [3.40 Read computed keys](docs/alg2/3-40-computed-reads.md) landed → [3.41 Run pinned calls](docs/alg2/3-41-calls.md) landed → [3.42 Share stores across slots](docs/alg2/3-42-slots.md) landed → [3.43 Restrict calls and check disclosures](docs/alg2/3-43-restrictions.md) landed → [3.44 Measure and count with supplied mapping choices](docs/alg2/3-44-threshold.md) landed → [3.45 One comparison across reads and corrections](docs/alg2/3-45-shared-evidence.md) landed → [3.46 Run One and Two through the withdrawal](docs/alg2/3-46-handoff.md) landed → [3.47 Connect two tools and collect distinct values](docs/alg2/3-47-two-tools.md) landed → [3.48 Earlier rows in program rules](docs/alg2/3-48-program-grants.md) landed → [3.49 Pointers and grants together](docs/alg2/3-49-program-correlate.md) landed → [3.50 Ordered choices](docs/alg2/3-50-ordered-choices.md) landed → [3.51 Program sums and means](docs/alg2/3-51-program-means.md) landed → [3.52 List and Set items](docs/alg2/3-52-collection-items.md) landed → [3.53 Grouped verdicts](docs/alg2/3-53-panel-items.md) landed → [3.54 Collections in call arguments](docs/alg2/3-54-call-items.md) landed → [3.55 Collections in correction rules](docs/alg2/3-55-rule-items.md) landed → [3.56 Reference prefixes](docs/alg2/3-56-reference-prefixes.md) landed → [3.57 Occurrences](docs/alg2/3-57-occurrences.md) landed → [3.58 Bytes components](docs/alg2/3-58-bytes.md) landed → [3.59 Relation union](docs/alg2/3-59-union.md) landed → [3.60 Unique support](docs/alg2/3-60-unique.md) landed → [3.61 Supplied reachability](docs/alg2/3-61-reach.md) landed → [3.62 Whole citations in programs](docs/alg2/3-62-echoes.md) landed → [3.63 Citations of positions](docs/alg2/3-63-inside.md) landed → [3.64 Indexed probes](docs/alg2/3-64-ready.md) landed → [3.65 Batch access](docs/alg2/3-65-census.md) landed | Connect independent schemas, trace a correction across stores and refuse incomplete evidence. Count work against reached inputs. |
| [4 · Explain, compare and replay](#unit-4) · private TypeScript exit reviewed | [4.1 Answer and Candidates](docs/alg2/4-1-observed-outputs.md) landed → [4.2 Portable results](docs/alg2/4-2-result-bytes.md) landed → [4.3 Compare support in a declared unit](docs/alg2/4-3-support.md) landed → [4.4 Verify a report against the intended results](docs/alg2/4-4-verify-support.md) landed → [4.5 Read root and call identities](docs/alg2/4-5-invocation-items.md) landed → [4.6 Admit selected publications and check their import paths](docs/alg2/4-6-publications.md) landed → [4.7 Reconstruct the authorized root](docs/alg2/4-7-root.md) landed → [4.8 Identify calls as they run](docs/alg2/4-8-calls.md) landed → [4.9 Read a Basis and recover its results](docs/alg2/4-9-basis-reader.md) landed → [4.10 Produce Basis for strict reads and corrections](docs/alg2/4-10-produce-basis.md) landed → [4.11 Recover demand and check recorded inputs](docs/alg2/4-11-basis-inputs.md) landed → [4.12 Calculate through calls and strict reads](docs/alg2/4-12-calculation.md) landed → [4.13 Follow corrections from incoming rows](docs/alg2/4-13-incoming.md) landed → [4.14 Recover headers and signers](docs/alg2/4-14-endpoints.md) landed → [4.15 Test source pointers on the same table](docs/alg2/4-15-source-pointers.md) landed → [4.16 Read evaluation and Replay items](docs/alg2/4-16-replay-reader.md) landed → [4.17 Retain the inputs of one authorized success](docs/alg2/4-17-retain-replay.md) landed → [4.18 Match the recipient’s question](docs/alg2/4-18-replay-question.md) landed → [4.19 Check the signed coverage](docs/alg2/4-19-replay-coverage.md) landed → [4.20 Verify a Replay](docs/alg2/4-20-verify-replay.md) landed → [4.21 Inspect file members](docs/alg2/4-21-file-members.md) landed → [4.22 Check One offline](docs/alg2/4-22-check-one.md) landed → uncoached reader trial completed → [4.23 Fork One to Two offline](docs/alg2/4-23-fork-two.md) landed → second uncoached trial completed → [4.24 Generate the exact file](docs/alg2/4-24-export-replay.md) landed → [4.25 Reuse one response](docs/alg2/4-25-reuse-evidence.md) landed → [4.26 AT export and repeat the fork](docs/alg2/4-26-at-handoff.md) landed → [4.27 Fork Connect to Loose](docs/alg2/4-27-loose.md) landed → [4.28 Tolerance](docs/alg2/4-28-tolerance.md) landed → [4.29 Attribution](docs/alg2/4-29-attribution.md) landed → [4.30 Inventory](docs/alg2/4-30-inventory.md) landed → [4.31 Bindings](docs/alg2/4-31-bindings.md) landed → [4.32 Selection refusals](docs/alg2/4-32-selection-refusals.md) landed → [4.33 Symbolic refusals](docs/alg2/4-33-symbolic-refusals.md) landed → [exit decision](docs/alg2/status.md#unit-4-exit-decision) | Reproduce the handoff, explain a stable verdict that lost support and expose evidence a new question needs. |
| [After Unit 4 · Design review](#scope-and-resolution-after-unit-4) | Nested scopes and the two stages of producing a View | Identify what a reader can reuse when the scope or policy changes. |
| 5 · Give each lab a store · [proposed order](docs/alg2/5-dogfood.md) | Reopen a local container → produce and revise a report → first lab use → handoffs between containers → native AT references and path proofs → head selection and recovery → scoped lab authority → three-account pilot | Revisit a decision on real inputs, then rebuild each lab's view and distinguish a correction, deletion, replacement and outage. |
| 6 · Hand it to a stranger | Clean install and public guide → unaided trial → resolve failures → release decision | An independent reader meets the preview test below. |
| 7 · Independent Rust witness | Isolated export → reproduce vectors → reconcile disagreements | Obtain byte agreement from the public contract alone. Then choose further work from observed demand. |

### Unit 3

- First work with supplied rows. Agree on typed equality, preserve
  the schema of an empty answer and reproduce the [response digests](vectors/alg2/typed-bytes.md).
  Use the [relation cases](vectors/alg2/relations.md) to get the first
  cross-schema match and expose the unmatched build verdict.
- Move to named inputs before adding list and first. Both
  exit cases need evidence about missing withdrawals. The
  two-tool triples and handoff verdicts need no explicit
  order. The separate Engineering-first choice in pressure
  test 1 still does.
- Start with the [portable claims](spec/alg2/06-receipts.md)
  for one exact question. Separate what each assertion says
  from what a reader can establish with independently pinned
  authorities. A probe needs no result rows. A strict read
  needs the response and its evidence, even for a miss.
  Export the evidence in Unit 4.
- Check identity across all encountered bodies, even on
  failed requests. Compare inventory qualifications before
  time restrictions. Check implied rows separately, once
  the instruction has reached every individual answer it can.
- Probe rows retain each report separately. Check implied
  rows before assembling a strict union. Keep every contributor
  to an equal row and every completed miss.
- Issue exact questions to named inputs. Keep each use when
  sharing answers across instructions. Check the first refusal
  in order over fixed operations before letting the results
  determine which requests come next.
- Follow citations of whole assertions first. Finish exploring
  each valid answer before judging consistency across the graph.
  Then use the positions returned by any component to ask
  every component about citations of those positions. Keep
  the evidence for asking a question separate from the evidence
  for its answer. Both steps precede judgment of authority.
- Recheck [standing](spec/alg2/08-discovery.md#6-standing-and-outputs)
  on decided pairs. Keep links to every decision, including
  ignored and ineffective ones, and to each reached source.
  Group incoming corrections by source and target, keeping
  every occurrence and every contributing store. Compare
  three constant rules over the same evidence. Check an
  ordered rule against a supplied group first. Show which
  individual occurrences satisfy each predicate, including
  tests after the winner. Connect those witnesses to the
  stores and use the checked rule at every depth. Distinguish
  a failed input from a later contradiction between answers.
  Resolve the pair type across every test. Judge supplied
  headers and signer sets before asking stores for them.
  Connect each field to its strict read. Keep distinct
  proofs by one signer and the stores behind each proof,
  even when only one key reaches the rule. During exploration
  ask for the selected fields of every witnessed pair, even
  where the matching group is incomplete. Share each read
  across uses. Check omissions once exploration ends. Distinguish
  a matching occurrence from any pointer on the source.
  Judge the two supplied inputs together. During exploration
  share the same source read across pairs. Trace each hit to
  the stores behind its own input. Key supplied rows once for each
  test site, keeping the whole group and every witness. Then
  combine rows with source pointers on one key. Require
  the same grant and pointer to meet every condition.
- Run the [lab policy](vectors/alg2/lab-authority.md) from pinned bytes.
  Its two reads take keys directly from a parameter. Follow a verdict
  through earlier instructions to the roster, body and proofs. Show
  how a new roster edition can leave the verdict unchanged.
- Run the mapping instructions shared by [One and Two](vectors/alg2/handoff.md#2-run-each-rule).
  Let their results determine which headers and proofs to request.
  Keep the evidence from earlier reads when the next keys become known.
- Resolve the exact import graph before binding. Run the call at
  instruction 1 of both programs. Separate the policy checked once
  from each use of it. Carry the same comparison through entry to
  a child and back, even when a later call asks nothing new.
- Bind all four indexed slots of the handoff. Follow M through
  maps and through the ordered union of M and A in changes.
  Run the [two-slot comparison](vectors/alg2/programs.md#6-a-shared-program-has-distinct-call-sites)
  with fixed bindings before adding [call restrictions](vectors/alg2/programs.md#4-authority-across-calls).
  Check every declared call, even one the selected outputs skip.
  Keep the immediate parent of each retained component.
  Check permission to send an argument separately from permission
  to read a source. A child can learn a row from either one.
- Connect expand, join and summarize with count to the runner.
  Compare thresholds on the same signed measurements and mappings.
  First let a supplied set filter the verified mapping Refs. Show
  why an empty verdict can mean a failed measurement test or
  insufficient support. Then replace the filter with standing.
  A sequence over supplied inputs settled how the reader
  shares evidence across reads and corrections.
  M's header for b answers a read and a question inside a
  withdrawal. A missing answer can still leave a path to
  a more serious conflict. Carry that comparison through
  the program's calls. Require permission for every declared
  correction. Follow each occurrence and signer to the store
  row behind a decision, including one that lost its effect.
  Evaluate the two [handoff programs](vectors/alg2/handoff.md)
  on the stipulated snapshots. Keep enough evidence for Unit 4 to reconstruct
  how a row survived, disappeared or lost a contributor.
- Run the two-tool case below from program bytes. Read the
  curator's mappings as assertions. Keep the full mapping key,
  both authored positions and all producers of each collected
  value. Withdraw a mapping and check which requests disappear.
  This uses collect and the existing correction rules.

**Beyond the two exit examples.** The two exit examples exercise a
subset of [preview.1](spec/alg2/11-program-bytes.md). After
[3.48](docs/alg2/3-48-program-grants.md) and
[3.49](docs/alg2/3-49-program-correlate.md), all four rule
forms work through calls and offline repetition. Two calls
can give the same verdict for different reasons. Compare
the witnesses as well as the answer.

Collection inspection now reaches correction rules. Start
at the actual result and follow the stored links. Compare
the positions and kinds read at each hop against a separate
derivation. A skipped expression, an empty collection and
a check that ran and failed give three different explanations.

The private witness now admits the preview.1 program forms.
Check coverage of each at the Unit 4 exit.
Keep the [lab inputs](#lab-inputs-and-open-decisions) in view
when choosing the next example.

Bytes completes the expression forms. The TypeScript witness
can select at most 65,533 octets at once and convert at most
1,048,576 in one execution or Basis calculation. Count every
repeated selection. Larger inputs can still supply media.
A local stop gives no answer.

- Relation union keeps both operand roles. Count distinct
  authored positions and store copies separately.
- Attachment distinguishes a single supporting row, a
  complete miss and an ambiguous request, even across calls.
- A walk keeps every edge from a reached source, including
  an edge back to a seed. It uses only supplied rows.
- Whole discovery shares completed replies across calls.
  Each call follows its own citations within its own scope.
- A position exposed in one store can be cited in another.
  Follow every exposure inside the call that asked. Reusing a
  reply carries no right or reason to ask.
- Each indexed probe keeps its own report. When another use
  needs delivery, retain the full answer once. Permission
  still applies separately at every site.
- Batch permission covers the declared scope. To send its
  catalog to a second store, check permission for that flow
  even if the caller already authorized the inventory.
  Passing a batch slot to an indexed child limits that child
  and its descendants through that slot.

Local work limits still apply. Reserve `unsupported` for a
failed generation or profile check and `invalid-program`
for a static fault.

At a work limit, check the last operation completed and
what the next one left untouched. Choose inputs that make
a premature read visible on execution and calculation.
Give the operands different costs so that reversing them
leaves a different trace. When equal results merge, check
each producer and a smaller input where the error changes
the answer. Exercise each independent place that creates a
work allowance. A meter can span many fresh preparations.
For a shared limit put two consumers in one run and repeat
on the received Basis. A single consumer can pass even if
its charge is immediately refunded. When a later check
would reject the same edit, verify where comparison stops.

Follow a local demand to its use in the entire run and
back again. Put a read before the calls so the numbers
differ. Fit and cross each independent size check,
including the initial seeds and later growth. Check that
a rejected Ref reserved no further work.

When one entry serves different operations, trace what
each use consumed and what the recipient needs to supply.
Check access in both directions. A lookup by index should
read only its own results, even when the other index has
many misses. Test the first invalid row beside a second row
whose inspection would be visible.

Check work on identical inputs as well as distinct ones.
One declaration can fill two roles. Show what is checked
once and what is charged twice. When two errors give the
same refusal, count the operations attempted before it.

Count actual reads during construction and during later
queries separately. Follow a repeated use through delivery,
later calls and the final construction of reverse links.
Include each way of reaching the same rows. A counter in one helper misses a scan
that bypasses it. Check the loops and any copies as well.
Prefer a crossing at the real ceiling when the inputs fit.

[Exit review notes](docs/alg2/status.md#unit-3-exit-review)
cover inspection coordinates and diagnostics, the two
position collectors and the limits of the scan tests.
At each index check what a repeated use costs after
construction. A direct lookup can be cheap even when
building the reverse links is expensive.

**Unit exit.** Check both examples. In the [two-tool case](vectors/alg2/two-tools.md),
report the exact (mapping, source, value) triples. The extra build
verdict `b` also says ship, so the value set alone can hide a false match.

| Mappings | Contributors | Unmatched among e, s, b | Value set |
|---|---|---|---|
| m and n | (m,e,ship), (n,s,block) | b | {ship, block} |
| After withdrawing n | (m,e,ship) | s, b | {ship} |

Withhold the incoming correction response for n and require `incomplete`.

Run the [handoff](vectors/alg2/handoff.md#2-run-each-rule) from the
pinned One and Two program bytes with the lab policy and stipulated
snapshots. Keep M and archive A as separate components. Each nonempty
set of mapping witnesses gives the one true verdict. The empty set
gives no verdict.

| Snapshot | One witnesses | Two witnesses |
|---|---|---|
| Start | {a,b} | {a,b} |
| Withdraw | {a} | ∅ |
| Restore | {a,b} | {a,b} |

At Withdraw, withhold just A’s incoming negates response for n.
Both rules must refuse `incomplete` at `instructions[24]`.

Require the same judgments under input permutation. Show the requests
and work for each run. Adding unreachable holdings must not add
a scan. Explicit batch work pays for its supplied inputs. Keep
explanation comparison and offline Replay in Unit 4.

### Unit 4

**Agreed.** A reader should be able to give a colleague the
answer, the evidence needed to explain it or an exact offline
replay. The colleague can change the policy and say which
judgments change, and which new questions the evidence leaves open.

- Begin with the [observations](spec/alg2/10-observations.md)
  available from a successful run and the exact reason and site
  of a refusal. Let a reader name already demanded relations
  alongside an answer. This works in memory.
- Give a recipient the exact [result bytes](spec/alg2/12-result-bytes.md)
  first. Check which fields travel and what a refusal says even
  without the program. Then compare declared support in a stated
  direction and unit. Verify the report against independently
  chosen sides and resolve every success, even in a status report.
  Each step needs a different check. Two equal results can come
  from different programs, and a correctly encoded report can
  still misstate what changed.
- Separate the bound question from a particular evaluation.
  Read [root and call identities](spec/alg2/13-invocations.md)
  in isolation first. Check each selected publication against
  its own Ref and expected program pin before opening any
  program. Check its path against the resolved imports, even
  when no call uses that path. Reconstruct the root from
  the authorized binding. Carry that same binding through
  execution before building explanations. Identify each
  entered call from its immediate caller and actual arguments.
  [Echo](vectors/alg2/invocations.md#3-when-a-child-identity-exists)
  ignores a computed argument. Only the entry tells us
  whether the reader passed an empty relation or never got
  that far. Check this even on a refusal. These local records
  need no separate member in an exact export.
- Read a [Basis](spec/alg2/14-basis.md) on its own. Recover
  the outputs and distinguish a strict miss from a probe that
  supplies only a commitment. Then build the explanation from
  a single authorized success. Retain both logical uses of a
  response even when the store answered only once. Keep
  separate entries for two component names that returned
  the same rows. Start with the strict reads and corrections
  in the exit examples. A call trace may include unused
  arguments and survive a refusal. Basis leaves out child
  identities and requires success. Recover demand and projected
  bindings from the pinned programs and the received item.
  Check that each supplied row answers its own key. Then
  run the marked relations and calls on the table. Ordinary
  reads can already ask different keys at different sites
  and share a completed miss. Compare the exact requests and
  both results. Follow corrections next. Start with rules that
  use the matching incoming rows and their pair. They
  already decide which sources to follow, whether a cycle
  is reached and which withdrawals still act. Keep distinct
  rows even if they claim one position. Recover headers
  and signer sets for both ends of a correction. One read
  can serve two fields, and one signer can have several
  proofs in several stores. Both exit examples use those
  fields. Test the source's pointers separately from the
  incoming rows. Keep one source answer behind several
  pairs and evaluate its rows against each target. A rule
  may need both groups even if one test already won.
- A recipient can now calculate every correction the current
  producer can send. To check the evidence, first read the
  [evaluation and Replay](spec/alg2/15-replay.md) items
  independently. One names the bound question and records
  its inputs. The other pairs that evaluation with a Basis.
  Two readers can agree about the inputs and report different
  results. Make the disagreement visible before deciding
  which report to believe.
- Retain the revisions, premises and evidence used in one
  authorized success. Keep every accepted author proof, even
  when either of two proves the same receipt. Keep one copy
  in the evaluation when the same proof serves two requests.
  Follow each request back to its own response and row evidence.
- Start offline verification with an independently identified
  report. Recover the question from the invocation and the
  pinned programs. Check the recipient’s own premises,
  revisions and permissions, including every idle restriction.
  Relay can name C without ever asking a store about C.
  A walk over just the recorded requests would miss it.
- Check the recipient’s independent choice of issuers and
  observation pins for each listed question. Follow each
  authenticated observation to its receipts. Two routes
  can contribute different proofs of the same receipt.
  Check the complete set without inferring which route
  supplied each proof. This step can establish what the
  issuers said even if the recipient lacks the actual rows.
- Repeat the invocation with recorded evidence alone.
  Require separate permission to inspect all four items.
  A successful check confirms the designated candidates
  even when the original request asked only for Answer.
  Bind afresh within that check. Keep one binding walk
  through execution. Reuse the roster comparison and proof
  accounting from 4.19. Ask for rows only on actual demand,
  even when the signed list contains extra entries. Two names
  can ask the same question. Require each name’s own response
  and supporting bodies. Check the exact demands and strict
  flags and compare all four rebuilt items. Keep this together
  so that a check of the rows cannot authorize a later run.
  Reproduce the lab and tool examples and a signed source
  pointer case. Distinguish a missing proof that prevents
  verification from the outcome of a fresh run. [3.64](docs/alg2/3-64-ready.md)
  checks the change from a commitment to rows when a later
  call needs the same answer.
- [Generate the handoff file](docs/alg2/4-24-export-replay.md).
  Landed. The sender accounts for 65 selections of 54 members.
  Withhold disclosure of any one and the sender produces no
  file. The existing [reader and fork](#from-a-file-to-a-decision)
  work on the generated bytes with independent choices.
  Keep sender code, including the policy, in a trusted environment.
  Reuse the [member checks](spec/alg2/16-files.md#2-members) for
  file and AT. For the first verification from files, follow
  [16 §2](spec/alg2/16-files.md#2-members) for resolution at each
  pin. Keep unequal candidates and the original bytes of refused
  programs. Verifying a selected report from supplied members
  and checking exact export membership are separate decisions.
- [Reuse one response](docs/alg2/4-25-reuse-evidence.md).
  Landed. A body selected for another read and a commitment
  leave a gap that only a permitted delivery can fill. Test
  each reason for refusing reuse with the other choices fixed.
- [Carry One over AT and repeat the fork](docs/alg2/4-26-at-handoff.md).
  Landed. Recovery needs an independent selection of keys.
  Matching counts and byte totals can hide a missing member.
  The new location supplies bytes. J remains the observer and K
  the issuer. Leave repository proofs and live work to Unit 5.
- [Fork Connect to Loose](docs/alg2/4-27-loose.md). Landed.
  Holding the stores and revisions fixed let the reader see
  which questions the rule added. Keep the delivery log.
  The same refusal can conceal use of an unauthorized file.
- [Check coverage](docs/alg2/4-coverage.md). A projection
  cannot test permission to run at a different level. Keep
  the level checks separate from disclosure. Exact arithmetic
  now runs inside the program. Indexed reads and the inventory
  check have landed. For a refusal check the last lookup and
  the first operation that must stay untouched. For a success
  check which choices the reader still has to supply when
  there are no lookups at all. [Relay and Window](docs/alg2/4-31-bindings.md)
  passed. When several uses share an entry, follow the
  particular use as well as the row and its supplier.
- [Send a selection refusal](docs/alg2/4-32-selection-refusals.md).
  Landed. The same bytes can describe different inputs.
  Check the original selection independently. A rejection
  test should establish which check stopped the operation.
- [Check the failure reached](docs/alg2/4-33-symbolic-refusals.md).
  Landed. Two changes to a test input can yield the same
  refusal. Check which bodies actually met and which edge
  the graph received. Keep these cases separate from the
  claims a recipient can verify with signed bodies.

**Unit exit.** Account for every Unit 3 form through Answer,
Candidates, Basis and Replay. Link each to the cases that
check it and close any gaps before leaving Unit 4.

Reproduce the [handoff](vectors/alg2/handoff.md#3-what-changed)
at Withdraw from the exact export, verify the two reports with
their additional inputs and fork One to Two offline. Explain
why the same 21 component responses suffice. Withhold the archive
observation at n. Distinguish an unverifiable prior Replay from
a fresh refusal at instruction 24. Start and Restore agree even on
support. Use the two decisions at Restore to show what comparing
only the endpoints would miss.

Fork Connect to [Loose](vectors/alg2/observations.md#8-same-answer-and-count-different-tool-records)
offline from Connect's export at 01. Require `incomplete` at
instructions[37]. The export holds 21 responses and no answer to
I(b) from either tool. Never read the omission as a miss.

**Archive work follows the behavior it informs.** For each unit consult the
[inventory](docs/alg2/inventory.md) and record what survives, changes or
waits. Before retiring historical build targets, account for each family,
its errata and retained tests. Review removal separately. Keep licenses,
notices, design history and the `alg1-final` tag at `86a8440f`. Freeze alg 1.
Loam stays on its existing dependency until its own adoption decision.

### Scope and resolution after Unit 4

Myk's direction for [containers and federation](docs/alg2/containers.md)
is that federation always runs from container to container, even on one
host. Each container uses a static configuration View. Inheritance and
trust are configurable. A container can follow upstream changes that
produce successive configuration Views. Each adoption needs authority.
The vision and [worked example](docs/alg2/scopes-and-views.md) guide
discussion before Unit 5. They leave formats and build scope open.

- **Containers and peers.** Can assertions define membership
  in [nested scopes](https://github.com/bombadil-labs/rhizomatic/blob/86a8440f/spec/02-operators.ERRATA.md#L101)?
  Trace a correction inside an excluded branch. Can it
  affect a read outside that branch? Distinguish what the
  reader can compute from what the source permits and
  what its coverage establishes.
- **HyperSchema : HyperView :: Schema : View.** Can one
  program gather competing claims with their provenance
  into a [HyperView](spec/03-schema.md#4-hyperview), then
  two independently chosen [Schemas](spec/05-resolution.md#2-the-resolve-boundary)
  produce different Views from that same evidence offline?
  Hold the scope fixed while changing the policy, then
  change only the scope. Check what must be obtained again.

Map the old guarantees to alg 2 examples, identify gaps and
discuss which belong in the algebra, store or host before
writing the next build brief.

## How we work

1. Astra owns this roadmap, the next slice and merge decisions. Myk sets
   direction and decides consequential scope changes and irreversible
   actions. Opus 5.5 normally reviews the plan and each unit. For each slice
   Astra writes one brief covering behavior, examples, refusals, costs,
   scope and the exit test. Require explicit design agreement before work starts.
   When the plan or unit changes, get a decision on that too. A single review
   can give separate decisions. Reserve Fable 5.2 for particularly
   challenging reviews. Gemini 4 Neon remains an occasional fallback.
   Use a fresh context for each review, separate from the builder.
2. Opus 5.6 implements that slice on a separate branch from the agreed
   `alg2` revision. Shared vectors precede or accompany code. A disagreement
   goes back to the contract. Never derive expectations from a witness.
3. Astra checks the PR against the brief and tests its failure cases.
   A fresh reviewer, normally Opus 5.5, challenges the pinned head. Resolve findings,
   review changed heads and merge only with independent agreement and green
   applicable checks. Use one independent reviewer per round.
4. **After merge, before writing the next brief**, record what landed,
   what surprised us and what that changes. Update Now and the affected
   rows here. Keep, split, move or drop proposed work with a reason.
   Retire the previous brief to history. Name what the recipient can do
   and what still needs test setup. Never hand the whole row to Opus.

## What earns a preview

Our first users are Research, Engineering and MechInterp. Each gets its
own store via AT Protocol on a shared Bombadil Labs PDS. Follow the
[transport brief](docs/alg2/atproto.md). Defer accounts, host, key
custody and publication until local bindings work and Myk authorizes them.

- Use one cleared export from each lab and at least two independently
  shaped native schemas. Research and Engineering share an exchange
  contract. A shared identifier alone cannot demonstrate a new mapping.
  Include one real correction and a false match. Keep leads separate
  from findings. Label synthetic connections and claim utility only
  for defensible connections between real exports.
- A reader uninvolved in design, build or review installs the packed
  package from public instructions. They author an unseen cross-schema
  mapping, predict its effect, check it, then withdraw it without help.
  They fork a received policy offline and locate the resulting difference.
  Require agreement across file and AT for identical logical inputs.
  Withheld evidence must never produce a false claim of completeness.
- Record time, edits, mistakes, producer setup and work the reader could
  reuse. [0A](docs/alg2/00-result.md) found no advantage in reader decisions
  within a shared system. Keep savings claims open to evidence from use.
- Supply the TypeScript package, spec, vectors, working AT adapter,
  reproducible three-account trial, credential-free example, cost limits
  and known gaps. Label the preview single-implementation. Before unit 6
  settle package names, dist-tag and the reviewed switch to main with Myk.
  Release requires explicit authorization.

## Commitments that survive a change of plan

Keep [P1–P6](https://github.com/bombadil-labs/rhizomatic/blob/86a8440f/spec/00-overview.md#2-load-bearing-principles)
and the later cost rule P7. Use the [fourteen challenges](spec/alg2/pressure-tests.md)
to test simplifications.

| Principle | Consequence |
|---|---|
| P1 Context | Assertions stand alone. Fork by subset and merge by union. Reevaluate judgments over the chosen evidence. |
| P2 Immutability | Corrections add assertions. Loss of access and local erasure have separate meanings. |
| P3 One authored primitive | Programs, policies, mappings and receipts travel as attributable, content-addressed assertions. |
| P4 Closed algebra | Only finite declared operations carry executable meaning. External computation can supply attributed results. |
| P5 Determinism | Bind every observable input. Preserve exact output and refusal order for the chosen observer. |
| P6 Identity | Derive identity from canonical bytes. Preserve the difference between a retry and a new act. |
| P7 Bounded access | Charge indexed reads to named roots and reached evidence, including misses and refusals. Account for full input in explicit batch work. |

Every signed claim binds generation 2 and profile `preview.1`. Reject
missing or unsupported bindings. Preserve pins through imports and use the
preview AT namespace. Before live use independently derive identity,
signing and refusal examples from the text. A published change of meaning
or bytes requires a fresh profile and namespace. Preserve old contracts
and warn that preview records may not carry forward. No alg 1 migration
or implicit reinterpretation.

Keep lab vocabulary and integrations outside the substrate. Require
measured need and a falsifiable equivalence claim for optimizations.
For Rust after the preview, export only the frozen spec, portable vectors
and neutral runner protocol. Exclude TypeScript, its tests, generators,
comments and implementation discussions. Resolve ambiguity in the
contract and rerun both witnesses before claiming agreement.
