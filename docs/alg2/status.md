# Alg 2 decision record

## Roadmap

- Myk asked Astra to lead, Fable 5.2 to challenge each unit and Opus 5.5 to implement.
  Start with TypeScript. Give Rust the frozen spec and vectors after the shareable preview.
- Fable requested revisions to `fc157add`. The second draft `a9b64c4e` restored the principles, required forkable rules,
  moved the value test forward, added native AT references and isolated the provisional profile.
- Fable authorized agreement conditional on three exact changes. [The amended roadmap](../../ALG2.md)
  at `e2e18bad` applies all three. Require independent schemas, independent scoring with a release stop,
  and signature binding of generation and profile on every preview claim.
  The roadmap agreement covers no unit. The branch override in `44024eee` records Myk's process directions.
- Unit [0A](00-result.md) is complete. The result is inconclusive.
- Myk specified [three intended account names](atproto.md) and separate stores via AT Protocol.
  Defer live setup until the bindings are ready. No domain or provisioning decision yet. Use disposable identities locally.

## Historical inputs

Keep the [archive](https://github.com/bombadil-labs/rhizomatic/tree/alg1-final) and outstanding
[algebra proposal](https://github.com/bombadil-labs/rhizomatic/pull/205),
[verification work](https://github.com/bombadil-labs/rhizomatic/pull/278) and
[erasure work](https://github.com/bombadil-labs/rhizomatic/pull/99) as evidence during inventory.
No alg 1 merges are planned.

## Unit 0A

Fable confirmed the roadmap and requested five amendments to the experiment at `defb078d`.
The revised [packet](00-trial.md) attributes the coverage inference to the reader, freezes [shared facts](00-facts.md),
tests both citation and scope, includes a positive publication case and fixes [setup costs](00-capabilities.md).
It also specifies independent traces, symmetric repairs and a stop on an inconclusive result.
Fable's review of `59b43a1a` granted agreement on adoption of three specified edits.
This freeze applies all three. The package declares publication coverage, the setup recount can erase a win,
and a control failure cannot give the other arm a correctness advantage. That agreement covered inputs only.

Astra checked the full E1 report, including its reference to published vectors.
The [pinned source C](00-facts.md#sources) names the public MechInterp ledger on line 11.
Sections 1 and 3 are used as documentary examples only. Lines 70–77 and 79–84 cover SEAM and ZIGCERT
within their stated scope. No approval for new scientific claims or lab publication is inferred.
Both arms receive the same 24 extracted rows, nine source files and three publication checks.

The freeze is `cc2ba809`. The independent submissions are preserved at `93562dc2`.
[The checked result and repair log](00-result.md) record one round for each author.
Both corrected paper traces pass the tasks. Neither has an advantage across plausible recounts.
Under the original plan this returned the value question to Myk. He asked Astra to exercise judgment
about the cost of that pause. Astra retired the comparative gate. The result stands.
Observe integration work during the working pilot. Continue with [unit 0B](01-corrections.md).
No second market test or additional scoring round is planned.

## Units 0B and 1A

Fable agreed to the revised roadmap and finite corrections at `e3e40f6e`.
It checked the twelve cases by hand and requested a dispute-only cycle in the vectors.
The [first TypeScript unit](02-first-witness.md) brings up that operation with its own CI.
Its scope supersedes the older bootstrap order for this unit. Archive removal remains separate.

Fable agreed to 1A at `206c3d73`. [PR 279](https://github.com/bombadil-labs/rhizomatic/pull/279)
merged at `71b6c9b1` with 95 passing tests. The implementation is provisional.
Myk restored the original order. The whole algebra comes first. Stop implementation and test the design
against hypothetical uses and counterexamples. The earlier local agreements do not approve the whole.

## Whole algebra review

Astra's [proposal](../../spec/alg2/algebra.PROPOSAL.md) defines the meaning of a read from inputs through
explanation and replay. [Fourteen worked cases](../../spec/alg2/pressure-tests.md) give predicted outcomes
and counterexamples. These are paper derivations. The existing TypeScript tests cover a subproblem only.

The first independent review by Fable at `8663757e` returned REVISE. Revision `303e6aa6` addresses the
following objections. The second review found six resolved and one interaction still open.

| Objection | Proposed resolution | Worked case |
|---|---|---|
| A withdrawal held by another peer can disappear | Combine covered incoming evidence at every reached key before judgment | 7 |
| A subset can retain a stale completeness claim | Bind each response to its authority, request, revision and exact row set | 7, 8 |
| Foreign profiles can mislead readers | Name the interpreted profile and preserve inventory qualifications | 7 |
| A reader cannot expose partial availability | Probe explicitly, then read the covered keys strictly | 8 |
| A fixed correction role and two dispositions misclassify evidence | Bind roles and endpoint sources, ignore ineligible pairs and judge verified withdrawals against the claimed target key | 5, 7, 9, 11 |
| A challenge cannot name one inference | Allow an occurrence address as a pointer target | 10 |
| The reader must guess how deep a dependency chain goes | Discover indexed incoming uses, judge them, then walk the admitted graph | 10 |

Astra added explicit keyed joins after working through case 2. An authored relationship and a computed
pair have different authority. The new design also makes exact arithmetic, approval intervals and
comparison of declared support explicit. These choices remain open to review. No implementation authorized.

### Cross-check of the worked cases

Fable returned REVISE at `303e6aa6`. It checked that covered sources, withdrawal across repositories
and profile limits worked together. It found a missing dependency when a chain alternated between
a whole assertion and a pointer inside another assertion. Four other cases needed a more precise rule.

Astra revised the [proposal](../../spec/alg2/algebra.PROPOSAL.md) and
[worked cases](../../spec/alg2/pressure-tests.md) at `a61dce2e`.

| Question | Predicted result under the stated reading |
|---|---|
| Does a co-signature on another author's endorsement replace a withdrawn endorsement? | No. Case 6 counts distinct rostered authors whose own proofs verify. |
| Can a reader call contradictory receipts an outage? | No. Both probe and read refuse incomplete in case 8. |
| Does replacing a replacement revive the original? | No. Case 9 separates succession from withdrawal. A withdrawn last successor can leave no current act. Concurrent successors can leave several. |
| Can a query follow a citation to one position at an unknown depth? | Yes. Case 10 retains the exact citation and shows the cost of requesting every in-scope position. The resulting path indicates possible impact. |
| Can grant scope and grant time come from different records? | No. Case 11 checks the same pointer and the same grant row together, including the independently established scope of the target. |

Fable 5.2 returned **AGREE** on the [semantic proposal](https://github.com/bombadil-labs/rhizomatic/blob/a61dce2edd29926165efd912931584b245eedd87/spec/alg2/algebra.PROPOSAL.md)
and [cases](https://github.com/bombadil-labs/rhizomatic/blob/a61dce2edd29926165efd912931584b245eedd87/spec/alg2/pressure-tests.md)
at `a61dce2e`. Fable independently derived cases 6 and 8–11 and closed all five objections.
Astra adopted Fable's optional wording in §9 to distinguish an interrupted read from an accepted
report of unavailability. The outcomes in §§4 and 5.2 are unchanged.

**Whole design reviewed.** The review establishes agreement
on the paper model and worked answers. Canonical bytes, proof and receipt formats, program grammar,
resource limits and cross-implementation conformance remain unverified. The existing corrections
witness is provisional.

## From design to specification

Myk gave the overall design his support and asked Astra to keep the project focused. He did not
review or approve every rule. Astra owns routine decisions and will bring back changes to the goal,
consequential tradeoffs and irreversible choices. The [specification index](../../spec/alg2/README.md)
records the promise to readers and the status of each contract.

## Chapter 01

[Values and assertions](../../spec/alg2/01-values.md) is accepted for abstract semantics.
At `fe7dba0a`, Fable independently derived all 47 named answers and three additional operations
in Astra's [hand-derived cases](../../vectors/alg2/values.md). All agreed. Fable made agreement
conditional on four clarifications. Astra applied all four. A conflicted Ref cannot resolve even
at a shared position. Resolution uses the chosen scope and time mode. Component types are explicit.
Pointers are named records, so comparison starts with context.

Fable supplied six new cases. Astra checked their outcomes and added three for pointer order,
a mistyped generation and invalid proof evidence. The latter three are Astra's derivations.
The chapter also makes extra fields, generation and profile types and invalid proofs explicit.
These are paper cases. No byte encoding, proof algorithm or executable witness was validated.
Implementation remains paused.

## Chapter 02

The [byte contract](../../spec/alg2/02-assertion-bytes.md) and [worked examples](../../vectors/alg2/assertion-bytes.md)
at `86d769c1` received Fable’s **AGREE**. Astra chose a fixed layout in deterministic CBOR so the
signed body can travel unchanged across files and repositories. Fixed positions avoid map ordering,
and integer pairs preserve exact fractions. The preview profile fixes SHA-256 and a 32-octet address.
That departs from the archive's BLAKE3 multihash. It keeps the algorithm decision in the profile
and permits a reader to check an address with widely available tools. Supporting another digest
would require a new profile and an explicit decision on references across profiles.

Astra hand-assembled both examples and checked their digests with sha256sum and OpenSSL.
Before opening the vectors Fable independently derived both complete bodies, both addresses, both
signing messages and four refusal outcomes. The original file listed only A's message. Astra checked
B's message against the same signing layout and the separately recomputed digest and added it.
Fable also checked all nine original fragments and fifteen refusals against the text.

Astra adopted the three wording clarifications, added the empty External case and nine more refusal
cases from Fable's review. A different profile can have a different byte vocabulary.
No decoder, software witness, signature verification, carrier round trip or live publication was
tested here. The acceptance covers canonical assertions, addresses and signing inputs only.

## Chapter 03

[Detached proofs](../../spec/alg2/03-proofs.md) and their [cases](../../vectors/alg2/proofs.md)
at `e1cb2ed1` received Fable’s **AGREE**. The chapter gives a proof its exact byte identity.
A co-signature can change the evidence set without changing the assertion's author or address.

Astra chose canonical, nonidentity points in the prime-order subgroup. The archive admitted some
mixed-order keys. Excluding them gives the preview a single key domain independent of the message.
A proof item refused by the verifier supplies no row. A promised item that is missing prevents a complete read.

Astra used OpenSSL with the two public RFC test fixtures to produce the three signature examples.
Libsodium verified all three, rejected the altered scalar, switched signer and switched message checks,
and rejected the archived mixed-order point. These checks used standard tools on fixture data only.
They do not establish full equivalence of any library to the proposed predicate. No witness was built.

Fable reproduced P, Q and C from the text and the two published RFC test identities before seeing
the expected proof records. All three matched byte for byte. Both authors used OpenSSL for signing.
Fable independently checked the point and scalar rules and the verification predicate using integer
arithmetic. Neither review ran a Rhizomatic decoder.

Fable supplied four further verification cases. Astra added them to the shared cases, including
two valid proof identities for the same assertion and key. The three point exclusions must operate
within verification of the complete proof. Counting distinct proofs must remain separate from
counting their signers. The new cases change no signing rule.

## Chapter 04

Astra wrote [the coverage contract](../../spec/alg2/04-coverage.md) and
[its logical cases](../../vectors/alg2/coverage.md) at `d117b90a`. Fable reproduced the original worked answers by hand.
Two rules matter for a reader who takes evidence offline.

- A receipt committing to rows can detect the loss of a row. A separate commitment to the accepted
  receipt set for a request can detect the loss of dissent. The original observation or trusted
  snapshot must fix that set. A subset cannot vouch for its own completeness.
- Two strict answers can each agree with their receipts yet contradict each other. Compare evidence
  already reached within a component, including through calls. Do not search the rest of a store.

The cases assume authenticated inputs. The chapter does not specify the portable bytes for those
commitments or how a provider demonstrates them. Implementation remains paused.

Fable returned REVISE with conditional agreement on seven amendments. Astra applied all seven
and accepts chapter 04 for logical coverage. The source request excludes the reader's trust choices.
Pin every accepted authority's observation, including established silence, separately from the source
revision. Treat multiple authentications as evidence of one receipt. Determine inventory qualifications
before time restrictions. Give a narrowed component its own name and coverage and inherit the clock.
Separate undeclared access in a program from an unauthorized binding. Complete recursive discovery
over individually valid responses before checking their consistency together.

Fable supplied the silence versus failed lookup, restricted child, omitted position and recursive
counterexamples. Astra checked both root orders and added cases for aliases, lost evidence of silence,
a later dissent, duplicate authentication, qualification, escalation and invalid branches.
No encoder or runtime was used to derive the outcomes.

## Chapter 05

[Typed values and response digests](../../spec/alg2/05-typed-bytes.md) received Fable's **AGREE**
at `71f0c628`. Before opening [the cases](../../vectors/alg2/typed-bytes.md), Fable independently
derived the five original encodings and digests. All five matched. Fable also checked the embedded
pairs and refusals by hand. The review text reversed "aa" and "z" once. Chapter 01's Text order
and the published bytes put "aa" first. Astra added that explanation and two more hand-derived
empty incoming results suggested by Fable. The two additions have local digest checks only.

Astra checked all seven published digests with OpenSSL and sha256sum. This establishes agreement
on the listed inputs. No decoder, signed coverage record or replay package has been tested here.

## Chapter 06

Astra wrote [portable requests, receipts and observations](../../spec/alg2/06-receipts.md) and
[their cases](../../vectors/alg2/receipts.md) at `9553bf24`. Fable returned **AGREE**.
The caller fixes who may attest to coverage and who may establish the set of attestations.
Both roles may use the same key. An offline recipient needs an independent reason to accept
the original pins. This detects evidence lost after the observation. An observer trusted in
error can still misreport what it saw.

Astra verified the four hex blocks against their lengths and SHA-256 digests with OpenSSL and
sha256sum, checked the embedded request and member addresses, and compared the body Ref and
row digest to chapters 02 and 05. The cases assume the specified author proof outcomes.

Fable independently derived the four encodings from the text before opening the chapter's
cases. All matched byte for byte. Fable also reproduced the ten request variations and eighteen
offline decisions by hand. Astra clarified full input consumption and added Fable's two cases
for conflicts reached through a valid observation and hidden behind an unauthenticated one.
Neither author generated signatures for these three bodies.

## Chapter 07

Astra wrote [the pure relational instructions](../../spec/alg2/07-relations.md) and
[their cases](../../vectors/alg2/relations.md) at `5855b93c`. Fable reproduced the eight original sections and
returned REVISE with conditional agreement on three changes.

The reviewed proposal could return a set of findings per method. It lacked a direct way
for the next rule to use those findings as body keys. Chapter 07 adds one operation, `expand`.
It opens one level of a Set, List or Option and keeps the input row. Lists also keep position.
This lets a rule select the matching payload of a Target without inventing a fallback value.
The cost includes every element and the full size of any repeated data on serialization.

The support case distinguishes losing an author from losing one of that author's two acts.
The collected set of keys can support a new query. To identify the lost act a recipient needs
the acts or the basis. No implementation or claim of conformance follows from these examples.

Astra accepts chapter 07 with all three amendments and their cases. A declaration distinguishes
a value parameter from a relation parameter even at the same type. A collected element or list
position retains its own contributors in addition to the whole group's dependencies. Expanded
schemas and type checking count even on zero rows. Fable supplied the examples of a changed
sibling, an unchanged set with a replaced contributor and exponential type growth. Astra added
the repeated list and parameter conversion cases. The type bound was derived on paper.

## Chapter 08

Astra wrote [discovery and correction](../../spec/alg2/08-discovery.md) and
[the worked judgments](../../vectors/alg2/discovery.md) at `23ef168f`. Fable returned REVISE with conditional
agreement on two amendments.

Discovery preserves each citation and position. A reader who removes withdrawn links must
recompute reachability from the seeds. Correction admits edges by an explicit rule before
judging standing. In the three-repository example, removing a vocabulary mapping and adding
a withdrawal of a correction both leave the original finding standing. The decisions, causes
and evidence distinguish the two outcomes.

Chapter 08 makes one choice about failure order explicit. A valid component can reveal a
correction while another component fails. Exploration can follow that pair under a constant
rule. A rule inspecting all matching occurrences needs the complete group first. Neither
case can give a successful judgment. The distinction determines whether a deeper conflict
is reached. The provisional evaluator only receives an already decided graph. It remains
untouched during specification.

Astra accepts chapter 08 with both amendments. The joint suppression and dispute case names
the rule selecting the suppressor. Only access to a field on the pair itself demands its
endpoint lookup. Fable supplied the example with a same-named field in a prior relation,
the individually valid but inconsistent header and the partial pointer lookup. Astra added
those cases and made the finite index assumption explicit. Fable derived the other judgments
and checked the restricted correction fixtures by hand. The full operation has no witness yet.

## Chapter 09

Astra wrote [programs, calls and authority](../../spec/alg2/09-programs.md) and
[the invocation cases](../../vectors/alg2/programs.md) at `f1d048c2`. Fable reproduced the six original
sections and granted agreement conditional on two amendments.

The chapter separates the identity of a rule from a reader's choice of publication. A parent
pins the exact program and checks its interface. Forking the rule changes the pins along
the import path even when both policies currently return the same rows.

The chapter validates the full closure before accessing evidence. At execution a demanded
call requires every supplied argument and all outputs selected at its call site. Selecting
one output in the parent cannot silently narrow an explicit request for two inside a call.
A source slot declares indexed or batch access so a child cannot turn an indexed argument
into a whole-source read. Restricting a source cannot retract data already passed as an
argument. The caller must authorize those disclosures separately.

These are hand-derived abstract cases. No program encoding, decoder or evaluator was exercised.

Astra accepts chapter 09 with both amendments. Authorization covers every declared flow,
including unused call sites. Evidence is demanded only for selected work. A fork adding
a forbidden flow can therefore require a reader to use the earlier pin or a narrower program.
Slot-specific faults belong to the slot, so an earlier missing parameter wins over an
undefined component. Fable supplied both counterexamples and the duplicate pin clarification.
Astra added cases for those, an unused call and a missing invocation clock.

## Chapter 10

Astra wrote [observations and changes in support](../../spec/alg2/10-observations.md) and
[the cases](../../vectors/alg2/observations.md) at `fd7ab582`. Fable derived the support deltas and
granted agreement conditional on three amendments.

The chapter lets the reader expose candidates already computed for the selected answer.
Naming a candidate cannot add a read. A separate comparison names the verdict relation,
the support relation and the unit counted on each side. Only continuing verdicts have a
support delta. Unmatched support rows stay visible, and a missing observation cannot show
that support disappeared.

The explanation distinguishes a contributing act from the author key it supplies, a covered
miss from no request and a policy change from a change of publication. Revision changes alone
remain visible at Replay without renaming the rows used in the explanation. The final case
compares both policies against both inputs so a reader can see an interaction that a single
before-and-after comparison would obscure. These are hand derivations with no witness code.

Astra accepts chapter 10 with all three amendments. Static demand includes value arguments
in unevaluated arms and tests over empty inputs. Replay retains every distinct valid author
proof fixed for each demanded coverage record. The refusal example now selects actual reads.
Fable supplied those counterexamples. Astra added cases for a narrowed child, an unavailable
probe and a dispute that loses its effect. The review covers semantic equality and explanation
only. It supplies no evidence of binary interchange or implementation conformance.

## Chapter 11

Astra wrote [program bytes, pins and publications](../../spec/alg2/11-program-bytes.md) and
[the byte cases](../../vectors/alg2/program-bytes.md) at `373ba0d3`. Fable independently reproduced all
five encodings and digests before opening the cases.

The chapter uses the existing restricted CBOR and typed value encodings. Operation names
are literal Text. An importing program commits to the exact program pin and expected
interface. A signed publication commits to the complete program payload. This lets two
authors publish the same rule and lets another reader change that rule without changing
the original publication.

Astra assembled the five complete examples by hand. OpenSSL and sha256sum agreed on all
five hashes. The two parent programs differ only in the child pin. The publication contains
the exact original filter bytes. These checks did not run a decoder or sign the publication.

Astra accepts chapter 11 after applying Fable's three conditions. A malformed interface
fails at the import. Disjoint case binders can share a name. Publication admission checks
the assertion, pointer shape and pin before interpreting the payload. Astra reproduced
the four additional digests in Fable's counterexamples. The chapter now distinguishes
a refused publication from an admitted publication carrying an invalid program.

## Chapter 12

Astra wrote [result bytes and portable comparisons](../../spec/alg2/12-result-bytes.md)
and [their cases](../../vectors/alg2/result-bytes.md) at `a265871b`. Fable independently derived all
eight items and digests before reading the cases. All matched byte for byte.

Two programs can have distinct pins and the same Answer digest. A Candidates digest also
binds the named candidate relations. A report of changed support names its inputs in order,
the output labels, program pins and declared witness units. Checking that calculation
requires the actual observations. Establishing how each program obtained them requires replay.

Astra assembled eight complete items by hand and checked lengths and hashes with OpenSSL
and sha256sum. The embedded outputs agree with their Answer projections. The comparison
contains the two Candidates digests in the intended order and one removed witness. The
comparison uses a symbolic program pin. No decoder, evaluator or replay engine was used.

Astra accepts chapter 12 with both of Fable's required amendments. The two framing
mutations now name the exact octets. A publication or framing failure before evaluation
gives missing, distinct from an interrupted run and a withheld observation. Fable supplied
the zero-witness contrast. Astra checked its 125-octet Candidates item and 311-octet
comparison with both digest utilities. A missing label supplies no evidence of a loss.

## Chapter 13

Astra wrote [invocation identity](../../spec/alg2/13-invocations.md) and its
[worked cases](../../vectors/alg2/invocations.md) at `eb2419c5`. Fable independently
reproduced the five complete items and the two program pins before opening the cases.

The root binds the program, publications, arguments, output choices, observer, clock,
batch permission, source scopes, coverage trust choices and restrictions. A later
revision can answer the same question. Keep actual revisions and verification inputs
in the evaluation. Each entered call binds its site and what the child received,
including an argument it ignores. A digest grants no authority.

Astra assembled five items by hand and checked their lengths and SHA-256 digests
with sha256sum and OpenSSL. The two additional program pins match the chapter 11
programs after inserting the slot declarations, updating the child pin and passing
the slot through the call. No decoder, evaluator or witness was run.

Astra accepts chapter 13 with Fable's two amendments. Only repeated explicit narrowing
names within a restriction fail the standalone name check on that restriction. Check
the resulting slot at binding. Admit publications in path order with caller-supplied
expected pins before program framing, then check those paths against the closure at
binding. Astra reproduced the digest Fable supplied for the child of E.

## Chapter 14

Astra wrote [the Basis format](../../spec/alg2/14-basis.md) and its
[reconstruction cases](../../vectors/alg2/basis.md) at `84b8867d`. Fable independently
derived all seven items before seeing the cases and reproduced them byte for byte.

The format keeps observed outputs and the inputs needed to recover their logical
dependencies with the pinned programs. Repeated uses of one component request
share storage. Each use retains its own site and role. Checking the calculation
assumes the recorded inputs. A recipient needs further evidence to verify that
the original run had authority, coverage and the claimed snapshot.

Astra assembled five Basis items and two programs by hand. OpenSSL and sha256sum
agreed on the digests. The examples reuse the earlier program and publication pins,
request key, typed empty response, commitment and Answer projection. Removing the
silent issuer changes the Basis digest while preserving the result. These are byte
checks and hand derivations. No decoder, evaluator or witness was run.

Astra accepts chapter 14 with both required amendments. A directly exported
parameter is demanded. The calculation check requires consistent projected bindings,
matching keys and a single Header per Ref. Full evidence checks belong to verification.
Astra reproduced Fable's four additional digests for the miskeyed response,
direct export and its complete and incomplete Basis items.

## Chapter 15

Astra wrote [evaluation and replay](../../spec/alg2/15-replay.md) and its
[worked cases](../../vectors/alg2/replay.md) at `5e21237a`. Fable independently
reproduced both runs' items and digests, both signatures and both size totals.

The evaluation digest commits to a successful run's inputs independently of
the reported result. Replay pairs it with the Basis digest. A recipient needs
independent authority to rely on the declared trust choices and repeat the run.
The evaluation retains additional verification premises as a typed record. A reader
who cannot establish those premises cannot attest to full replay.

Astra assembled a filter example and a strict body lookup with signed coverage.
OpenSSL signed and verified the two coverage messages with public test fixtures.
OpenSSL and sha256sum agreed on the digests. A second construction of the read's
Basis from chapter 14's empty response example reproduced the same bytes.
The system CBOR library checked framing and outer arities of thirteen items.
The examples total 500 and 2,012 octets respectively before carrier framing.
No witness, full profile verifier or replay engine ran.

Astra accepts chapter 15 with Fable's amendment. The record commits to the
declaration of each verification premise, so the same Boolean cannot silently
stand for two checks. An extra proof delivered outside the recorded evidence
cannot invalidate the original claim. No example bytes changed.

## Chapter 16

Astra wrote [file exchange](../../spec/alg2/16-files.md) and the
[cases and binary fixtures](../../vectors/alg2/files.md) at `ba260923`.
Fable independently reconstructed all three binary files and compared
them byte for byte. The file sizes were visible before derivation, while
the orders, contents and digests were unseen.

The format separates envelope acceptance, member inspection and verification of
a chosen claim. An exact Replay export keeps the standalone program closure
even when a publication also contains a program. A recipient can verify a
Replay from several deliveries without granting authority to any carrier.

Astra assembled three files with literal headers and previously specified
members. The signed claim occupies 278 octets. The two Replay exports occupy
539 and 2,060 octets. OpenSSL and sha256sum agreed on all seven file digests.
The system CBOR library checked member boundaries and content against the
selected bytes. OpenSSL verified the extracted claim signature and rejected
the one-bit change. These checks used no project witness or replay engine.

Fable agreed without conditions. Astra accepts chapter 16 and made the optional
clarification explicit. If a requested member fails inspection the exporter
cannot silently omit it. Fable recovered both exact exports from the union,
checked each single-member omission, verified the test signatures and checked
the envelope mutations. Neither review executed the replays.

## Chapter 17

Astra wrote [AT Protocol records](../../spec/alg2/17-at-records.md), the
[Lexicon](../../spec/alg2/pub.rhizomatic.object2p1.json) and the
[carrier cases](../../vectors/alg2/at-records.md) at `e7799372`.
Fable agreed without conditions. Astra accepts chapter 17 and clarified
content-dependent media types, the boundary for pin resolution and recovery
of an unavailable blob under continuing publication authority.

The [earlier bridge](https://github.com/bombadil-labs/rhizomatic-atp/blob/4b74d3155fc6728afb4f85f85c5364d33e33a7c5/src/map.ts)
derives an unsigned delta with the repository DID as author. Chapter 17 preserves
each standalone member, including each detached proof, under a key derived from
its bytes. The repository location and record CID stay separate. Unknown proofs
and incoming corrections need indexed discovery. A member key alone cannot find them.

Astra chose the provisional NSID pub.rhizomatic.object2p1, inline data through
32 KiB and blobs above that through 8 MiB. These are carrier choices. Check
domain control before live use. The [AT data model](https://atproto.com/specs/data-model),
[Lexicon](https://atproto.com/specs/lexicon), [record key](https://atproto.com/specs/record-key),
[repository](https://atproto.com/specs/repository) and [blob](https://atproto.com/specs/blob)
specifications informed the draft.

Astra assembled literal record headers and checked five keys and record CIDs.
The installed AT libraries accepted the Lexicon and reproduced the bytes and CIDs
for the body, proof and three size boundaries. All 15 members of the three
chapter 16 files survived binary and JSON conversion and reconstructed the exact
files in reversed delivery order. The checks used @atproto/lexicon 0.7.21,
lex-cbor 0.1.11, lex-json 0.1.10, lex-data 0.1.11 and syntax 0.7.9.
No PDS, live account or Rhizomatic implementation was used. Server acceptance
of this collection, blob metadata, limits and retries still need a local trial.

Fable reproduced all five keys and record CIDs, both raw CIDs, the three
binary fixtures and their JSON values, and rebuilt all three chapter 16 files.
Two fixture sizes were visible beforehand. Fable corrected a nonminimal
integer in its own first derivation of B after comparison. Its AT library
check also reproduced the three fixture CIDs. Media type detection and
upload limits are explicit [local trial cases](atproto.md#local-carrier-trial).
Neither review exercised a server.

## Chapter 18

Astra drafted [native AT citations](../../spec/alg2/18-at-references.md)
and [the measurement cases](../../vectors/alg2/at-references.md) at
`09380407`. Fable conditioned agreement on specifying the entire content
test and adding the nested $type example. Both changes are in place.
Astra accepts chapter 18 and also clarified that an established CID and
established absence at one commit conflict.

Astra chose a restricted DID-based locator, an exact record CID and a
separate content check. The generic assertion remains readable even when
its target fails the native check. The worked case changes a measurement
without changing the verdict. A return to the same bytes at a later commit
also tests which changes are visible only at Replay.

Astra assembled the two record blocks and observer bodies from literal
bytes and produced the example signature with OpenSSL. The installed AT
CBOR library reproduced the record bytes and CIDs and round-tripped the
printed body and proof. Node verified the signature and both Refs.
The path facts are assumptions for this unit. Repository verification
and synchronization remain separate. No service or witness was used.

Fable independently reproduced both block CIDs, both assertion Refs and
the first body and proof bytes. Its separate checker agreed on the native
content cases. Astra verified the additional 44-octet block and CID.
The support comparisons were hand-derived, without executing a replay.

## Chapter 19

Astra drafted [repository path verification](../../spec/alg2/19-at-paths.md)
and [signed tree cases](../../vectors/alg2/at-paths.md) at `dbf09f14`.
Fable conditioned agreement on three right-child cases. All three
are included. Astra accepts chapter 19 and added a successful descent
on the right and a trailing-octet case.

The proof establishes the result of one search at a pinned signed commit.
A missing child block leaves the path unknown. A null link in the selected
gap establishes absence. Authority for that commit's key is a separate
premise. An unvisited subtree can still be malformed. A single proof
cannot establish the head, a collection inventory or a lab's endorsement.

Astra assembled the three nodes and unsigned commit with literal headers.
@atproto/repo 0.11.7 built the same root from the three entries in reverse
order and recovered all six lookup results from the supplied nodes.
@atproto/crypto 0.5.8 produced two fixed signatures with disposable keys.
Only public points and signatures were retained. The AT library and Python
cryptography verified both signatures. Astra checked every block digest
and both signed commit encodings. The failure cases are hand derivations.
No Rhizomatic witness, DID resolution or service was used.

Fable reproduced the tree and unsigned commit before opening the examples,
having seen fixture sizes. It checked both signatures and commit CIDs.
Its checker matched 180 searches on six generated trees. A mutant treating
every right link as null passed the original cases. The added Run-6 case
requires a missing block instead of absence. Astra checked the changed
root's CID and the layers of the new leaf entries.

## Chapter 20

Astra drafted [collection synchronization](../../spec/alg2/20-at-sync.md)
and [recovery cases](../../vectors/alg2/at-sync.md) at `6c5dc00c`.
Fable conditioned agreement on specifying which observations support
a current answer. The rule and cases are in place. Astra accepts chapter
20. A later trusted report of a different CID blocks current selection
even if the reader cannot yet check its commit. An older reconfirmation
cannot shorten the freshness window. Reconfirming the same head leaves
recovery progress intact. A missing record fails before its key check.

The preview uses a pinned batch search. The observed head can advance before
a new inventory or member snapshot is ready. One refused or unavailable
occupant blocks a complete member snapshot. Independent point proofs
and authorized historical snapshots remain usable. The [AT sync](https://atproto.com/specs/sync)
and [revision](https://atproto.com/specs/tid) specifications informed this
choice. No continuous subscription or live lab setup is required here.

Astra assembled the new tree block with literal headers and the chapter 17
record CIDs. @atproto/repo 0.11.7 built the same root in reverse insertion
order. @atproto/crypto 0.5.8 signed the example with a disposable key.
Astra reconstructed the signed bytes from the earlier fixture, verified
the signature with Python cryptography and checked both CIDs, the three
revision timestamps and the evidence sizes. The checkpoint, authority
and failure scenarios are hand derivations. No implementation or PDS
was exercised for recovery.

Fable independently derived the collection node and unsigned commit,
verified the signed bytes and timestamps and matched 400 random tree
inventories against direct filtering. Withholding a visited block
always left a gap. The head and restart sequences were checked by hand.

## Chapter 21

Astra drafted [the lab policy](../../spec/alg2/21-lab-authority.md) and
[seven binary fixtures with worked cases](../../vectors/alg2/lab-authority.md)
at `f37cb069`. The first Fable request
hit a provider usage limit before review. Myk authorized Gemini 4 Neon
as an occasional fallback. Astra sent the same pinned unit to Gemini
and cancelled the scheduled Fable retry.

The policy tests verified claimed authors against one signed roster for
a specific account, lab, purpose and scope. The reader pins the issuer
and edition independently. A separate mapping must establish what the
claim is about. The selected roster Ref is the support unit. Reissuing
the roster can change the support without changing the eligible key.

Astra encoded literal program arrays and roster values with @atproto/lex-cbor,
then compared the decoded program to the expanded chapter 21 diagram.
Node signed with the published test 2 fixture. Astra also reconstructed
the three bodies with literal byte headers, verified the proofs with
Python cryptography and checked all seven digests. The policy judgments
are hand derivations. No program evaluator, live key or lab account was used.

Gemini 4 Neon agreed without amendments. The provider reported
`gemini-4-neon-high`. Astra accepts chapter 21 as a pilot policy.
Gemini independently derived all seven files before opening the cases,
matched every byte and verified the three signatures. It checked program
typing, strict demand, the support comparison, scope, rotation and replay
by reasoning. Neither review ran the policy through a witness.

## Cross-chapter validation

Astra traced the [fourteen design challenges](validation.md) against
chapters 01–21 and drafted a [single offline handoff](../../vectors/alg2/handoff.md).
It imports the accepted lab policy, counts mapping acts, checks corrections
across two stores and changes the threshold in a fork. Implementation stays paused.

Astra derived the judgments, request sets and changes by hand. The programs,
claims, responses and expected results were assembled from literal arrays
with @atproto/lex-cbor and Node crypto using the public test fixtures.
A separate check with Python cbor2 and cryptography re-encoded all 54
members, checked the digest links, receipt commitments, supplied signatures
and the projected Candidates digest. These checks used no project code.
They cannot establish that either program executes as predicted.

Fable 5.2 returned **AGREE** at `5a9ef242` without conditions. Astra
accepts the combined design check. Fable independently rebuilt the
41,847-octet export in scratch work from the specification, including
all signed coverage evidence. All 54 members matched and omitting any
one prevented verification with the stipulated trust inputs. The two
programs demanded 14, 21 and 27 distinct component requests at Start,
Withdraw and Restore respectively. Both comparisons, all eight variations
and the refusal sites agreed.

Fable derived the request sets before reading the totals. The holdings
table also revealed the expected verdicts and the digests were visible
before the scratch evaluation. The byte reconstruction used no project
implementation. Static checks and the fourteen design challenges were
reviewed by reasoning. The run did not exercise every operation, call
restrictions, validity mode, host limits or repository synchronization.
This is evidence for one complete interaction, with no claim of general
conformance, live service behavior or independent witness parity.

Astra corrected the section links, made the fork's changed context explicit
and supplied the separate Start and Two-at-Withdraw Candidates items.
Their hashes match the already reviewed comparison inputs. Checking a
difference needs both sides. Replaying one decision does not supply its
history. No existing fixture or normative rule changed.

Proceed to specify one signed claim in a file with a portable test corpus.
The older 1A packet remains historical. Neither code nor archive removal
is authorized by this review.

## Unit 1B · Signed claim exchange

Astra prepared the [first claim packet](03-signed-claim.md) and
[101 portable cases](../../vectors/alg2/claim.md). The
[archive inventory](inventory.md#claim-scope-for-unit-1b) records the
claim-specific decisions. No build has begun.

Astra transcribed the reviewed examples, expanded the literal edits,
added boundary and ordering cases and derived the outcomes from the
chapters. Python cbor2 and cryptography checked the positive bodies,
digests, signature inputs, selected file contents and member shapes.
A pointer length error in the draft was corrected before submission.
Node reproduced all three signing outputs. The three point failures can
pass a library equation check. Their expected refusals come from the
independently derived chapter 03 cases. No witness supplied expectations.

Fable 5.2 returned **AGREE** on the packet, test interface and corpus at
`8299051a`. Astra accepts the unit contract. Fable's independent scratch
reader matched every one of the 101 rows, reproduced the three signatures
and both signed exports, and checked the refusal order. It also checked
60 regroupings of deliveries and the round trip of every accepted
single-byte substitution in A and B. The latter checks preservation,
without an independent acceptance judgment on each substitution.

The JSON detected 29 of 37 changes to Fable's reader. The eight surviving
changes motivated [supplementary checks](../../vectors/alg2/claim.md#checks-beyond-the-json-suite)
for the future build. Astra checked the five structural edits for
canonical framing, recomputed S + L from P, confirmed rejection of that
proof with Python cryptography and checked the two point encodings.
The 101-row JSON and its digest are unchanged. These additions document
existing requirements after review. They were outside the reviewed commit.

The review checked the contract without using a project implementation.
Runner failures, the TypeScript dependency choice, resource limits,
conflicting addresses, CI and Rust agreement remain untested for 1B.
Implementation and archive removal remain paused.

## Iterative build · 1B.1

Myk authorized the build on a rolling basis. [ALG2.md](../../ALG2.md)
is the single plan. Fable 5.2 challenges the roadmap, unit and active
slice. Opus 5.5 builds that slice after agreement. Astra and a fresh
reviewer check the PR. Record the outcome, surprises and changes of
direction here before selecting the next slice.

The accepted unit 1B contract stands. Its earlier combined build brief
is historical. The first [slice](1b-1-assertion.md) isolates the
assertion and its Ref so we can check canonical identity before adding
signatures. Astra counted the body cases directly from the reviewed
corpus. The other 54 rows remain required at unit exit. Fable 5.2 agreed
to the roadmap and unit split at `02928e18` and conditioned agreement
on 1B.1 on the additional evidence below. Astra adopted the amendment.

Fable's scratch reader reproduced all 47 body results. Faulty variants
still passed after changing width boundaries, allowed contexts and the
order of checks with a wrong pin. A recursive reader survived 4,096
wrappers. The brief adds fixed width cases, valid contexts on both
reference kinds, competing faults and 100,000 wrappers. Fable derived
the eight Time encodings and Refs. Astra checked the shortest widths and
independently matched all eight digests with sha256sum on the original
A bytes with only the target replaced. Include these cases in the neutral
export before Rust work. The approved 101-row corpus is unchanged.

This agreement covers 1B.1 only. The unit exit checks from the combined
packet still bind the unit until a recorded decision changes one. The
implementation and its review are separate steps.

## 1B.1 · Unsigned identity landed

[PR #280](https://github.com/bombadil-labs/rhizomatic/pull/280) merged at
`7542284e`. The tree matches reviewed head `9c994ec3`. Opus 5.5 built the
codec and command. Astra fixed host error handling and made the command
itself re-encode every accepted assertion. A deliberately wrong encoder
had passed the standalone command while failing the repository tests.
The raw inventory is checked before projecting the 47 body rows.

Fable 5.2 matched 80,000 generated cases against an independent reader
at `9fbd8a3e` and found that Node 24.0.0 could exit zero without running
the command. Astra removed the entry guard and added five malformed
inputs that catch previously surviving mutations. A fresh Fable 5.2
review cleared `9c994ec3`. All 142 tests passed on Linux x64 with Node
24.0.0 and 24.14.0, and [CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/49682522095/job/153035312757).
Neither the SHA-256 input ceiling nor a real host memory ceiling was
exercised. Add the five malformed inputs to the neutral Rust export.

**What changes next.** Keep the planned signature slice. The reader
already separates whole-item framing from typed reads. Both passes
inspect headers, but framing must still catch a late fault before any
profile decision. Share that boundary with proofs. Avoid a second parser
or an eager general value tree. Keep key admissibility out of the body
reader. A structural key can be carried even when it cannot authenticate
a proof. Check actual output as well as exit status at the supported
runtime floor. Keep the 31 file, export and receive cases for the next
slice after signatures. No production evidence collection is needed yet.

## 1B.2 · Single-proof brief agreed

Fable 5.2 agreed to the roadmap at `8adb0613` and conditioned agreement
on two additions to the [brief](1b-2-proofs.md). Astra adopted both.
A signature over the reconstructed message can still verify after
someone alters the proof record's domain or profile. Check each field
independently, including a missing binding and a short Ref. A point
decoder can also throw the same class of error for invalid input and
an unrelated host failure. Require the latter to propagate unchanged.

Fable's feasibility probe matched the 23 signing and verification rows
on Node 24.0.0 and 24.14.0. Bypassing the point checks admitted all
three equation-valid negative examples. This supports the one pinned
dependency for public points. No library audit or implementation
approval follows from that probe. Keep the new proof variations with
the 1B.1 boundary cases for the neutral export.

## 1B.2 · Signatures and authorship landed

[PR #281](https://github.com/bombadil-labs/rhizomatic/pull/281) merged at
`4d260c37` with the tree of reviewed head `23e8abf0`. Opus 5.5 built
explicit author and co-signing modes and single-proof verification.
Astra fixed a race between reading shared bytes and retaining or hashing
them, and narrowed the recognition of point errors. A reader now checks
one private copy of shared input. Writers still coordinate an atomic handoff.

All 181 tests passed on Linux x64, Node 24.0.0 and 24.14.0.
[TypeScript CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/49685640269/job/153046097386).
Astra reproduced 32 additional signing examples with Python cryptography.
Fable 5.2 independently cleared the head using separate CBOR and curve
arithmetic on 2,987 proof cases. It also saw unchanged assertion outcomes
on 141,000 mutations. The command passes 70 of 101 distributed rows.

Keep the extra point checks. Bypassing the point and scalar checks gave
170 wrong answers on Fable's torsion cases. The provider also enforces
the scalar bound, so the scalar call site could be removed without a
test failure. Recheck it on provider changes. Thrown provider errors
escape. A provider that silently returns false on internal failure would
be indistinguishable from a bad signature. No such failure was observed.
Neither the provider nor its dependencies have been audited here.

**What changes next.** Keep file inspection, export and receipt in one
slice. They share one exact member set, and the critical case spans all
three operations. The landed proof reader already separates shape from
verification against a decoded body. Reuse those steps and index the
batch once. Check retained member bytes against later mutation. Keep
source coverage and Replay outside the signed claim subset.

Fable saw high memory use on deep nesting. Definite-length framing
only needs to know how many items remain across all open arrays.
Use that count in the shared scanner, keeping the check on bignum
contents. This avoids a stack per nesting level and preserves the
distinction between malformed bytes and a local resource ceiling.
No new limit on the wire. File intake still costs at least the supplied
bytes. Revisit application budgets before exposing a live adapter.

## 1B.3 · File exchange brief agreed

Fable 5.2 agreed to the roadmap at `dbebe0ab` and conditioned agreement
on four amendments to the [file brief](1b-3-files.md). Astra adopted all
four. The local result distinguishes an absent proof, a pending proof
and one that failed verification even when the portable fields agree.
The caller retains the delivery. The 101-row contract is unchanged.

Test envelope headers and all ten deferred member domains. Exercise the
actual body index, including unrelated claims and conflicts. Receive
stops at the first refusal or capability error in delivery order.
Standalone inspection still reports ordinary member refusals as data.
Keep this batch precondition local when designing the AT adapter.

Fable's scratch framing check agreed with the existing scanner on
400,000 inputs and deep wrappers. Astra independently matched the five
file sizes and hashes using the original members and literal headers.
Carry the extra envelope edits into the neutral export. This agreement
covers the brief only. The unit exit still requires reviewed code.

## 1B.3 · Signed file exchange landed

[PR #282](https://github.com/bombadil-labs/rhizomatic/pull/282) merged
at `cc7d0df3` with the reviewed tree of `c5b8cdad`.
Opus 5.5 built the exchange. Astra found that reading a later entry
could change an already checked body, and a failed delivery could touch
the next file. Three new tests failed before the fix. Export now owns
the checked bytes and receive stops at the first refusal. Assertions
and files share the byte writer. Framing tracks outstanding items
without keeping a stack of open arrays.

**Unit 1B passed its [exit checks](03-signed-claim.md).** On Linux x64
both Node 24.0.0 and 24.14.0 passed 241 tests. All six operations
matched all 101 ordered [cases](../../vectors/alg2/claim.md) with
identical command output. The inventory, malformed and altered suites,
supplementary body and point checks, deferred domains, symbolic conflicts
and exact export checks passed. [TypeScript CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/49689613381/job/153059645881).
The second reader recovered the 278-octet file without a signing key.
It can distinguish pending and failed proofs, a co-signer and the
verified author. The duplicate batch test checked only the two relevant
distinct proofs, without hashing a body again per proof.

Astra checked 384 resolutions over all subsets of seven members.
Fable 5.2 independently recommended merge after comparing 40,000 file
inputs and 1,500 batches with separate models. All seven of its mutations
failed tests. Neither the symbolic index test nor the shared-buffer
checks exercise a real hash collision or concurrent writers.

**What changes next.** Fable measured 21.7 seconds to check one
64,086-octet body containing a fraction made of consecutive Fibonacci
numbers. The file meter counted 18 items and one body. It missed the
cost of Euclid's algorithm. This matters even for a requested claim
whose own body is cheap. Receive must inspect the other delivered
bodies too. Start unit 2 with a local budget for fraction checks,
including aggregate work across a batch. A host stop establishes no
semantic result. Keep the exact number language and the wire unchanged.

Then reuse single-member inspection, proof verification and the exact
file writer for [AT](atproto.md). Keep each record's outcome independent.
The strict receive operation for one selected file batch cannot decide
what a failed AT delivery says about another record. Keep the retry
and partial-transfer cases from the [inventory](inventory.md). Defer
journal formats. A real lab delivery still needs carrier checks,
independent evidence for repository inclusion, source coverage and
scoped lab authority. Ten other member domains, Replay and Rust parity
remain outside this unit.

## 2.1 · Fraction budget agreed

Fable 5.2 agreed to the roadmap and the [unit 2](atproto.md#unit-2)
sequence at `2cf8513f`. Astra adopted both conditions for agreement
on the [fraction brief](2-1-fractions.md). In a sorted file the (1,1)
member spends one unit first with role "x". With role "y" it follows
the member that spends the whole budget. The over-budget unreduced
pair must stop before division. Astra checked both orders, the exact
Ref and the 2,135-octet example from the chapter 02 layout. These are
local tests. The portable contract stays unchanged.

Carry two questions into 2.2. Use assertion examples at the inline
and blob boundaries, including the media detection trial. The existing
typed value examples cannot yet complete standalone inspection.
Set the budget scope for independent records. Keep an unfinished check
distinct from a refusal, an absent record and a pending proof. A local
arithmetic stop alone tells us nothing about what a server accepts.

## 2.1 · Fraction budget landed

[PR #283](https://github.com/bombadil-labs/rhizomatic/pull/283) merged
at `1df19c0b`. Opus 5.5 implemented a common check for encoding and
decoding. Each meter pays for both operand widths before division.
A charge above the remaining budget stops the operation. The reader
cannot report a refusal or partial result from that stop.

Astra found that writing an observable counter could invoke a caller's
setter between checking bytes and retaining them. Private counters fixed
the problem. Fable 5.2 gave MERGE at `f965dbc5` after comparing 1,536
bodies with an independent oracle. Astra compared 4,464 pairs with
Python. Neither comparison found a difference. Resetting the meter
per body failed 13 tests. Moving the charge after division survived
Fable's mutations. On future reduction changes repeat the disposable
probe that replaces the first remainder with a throw. A small valid
pair must hit the throw. An over-budget pair must stop before it.

Fable found that the private counters disappeared from JSON diagnostics.
It requested no further round. Astra restored the ten fields in a
snapshot and corrected a test title at `f5226d4f`. The new regression
test failed before the fix. On the merged tree both Node 24.0.0 and
24.14.0 passed 284 tests and the same 101 portable rows. Astra repeated
the remainder probe. [TypeScript CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/49693681900/job/153073477613).
The budget covers reduction alone. Decoding, memory and other request
costs still matter.

**What changes next.** Give each independent AT record its own meter.
Keep a host stop separate from a failed record and an unavailable blob.
Use the existing shared file budget when explicitly rechecking a whole
delivery. Start with binary records and blobs. That is enough to test
the exact file, both identities and out-of-order delivery offline.
Separate JSON intake because preserving duplicate field names and
numeric spellings needs its own checks before conversion to binary.
Keep the local server trial after both representations.

## 2.2 · Binary AT exchange agreed

Fable 5.2 agreed to the roadmap, unit split and [binary record brief](2-2-at-binary.md)
at `07878ba8` without conditions. Before opening the new [cases](../../vectors/alg2/at-records.md#5-signed-assertions-at-the-size-boundaries)
or fixtures, Fable independently rebuilt the assertions, proof, record
keys and CIDs. Both binary records matched byte for byte, as did the
size and digest of the recovered 32,970-octet file.

Check for `blob-mismatch` on a same-length substitution. A later key
check could otherwise hide a skipped blob check. Keep the filter and
read file recoveries open until their member domains are implemented.
Set whole-request limits before server intake, including memory for
dense assertions with many small pointers. This agreement covers the
offline design and examples only.

## 2.2 · Binary AT exchange landed

[PR #284](https://github.com/bombadil-labs/rhizomatic/pull/284) merged at
`6eb43a7d`. Opus 5.5 separated preparation, carrier checks and standalone
inspection. A proof can arrive before the body. A reader allowed to
combine deliveries can recover the exact 278-octet file or the 32,970-octet
file with a blob. Only verification against the body establishes the signer.
Repository inclusion is still unproven.

Astra reproduced two faults. A shared record could be copied before
checking its size. A caller's subarray method could return P after
the reader checked A's CID. The fix bounds the view first and keeps
the same bytes through extraction. Removing the blob digest check
gave `member-mismatch` instead of `blob-mismatch` in two cases.
All 670 proper prefixes of the four signed-claim records failed even
with fresh CIDs. Both Node 24.0.0 and 24.14.0 passed 378 tests and
all 101 claim cases. [TypeScript CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/49696486978/job/153082918484).

Fable 5.2 gave MERGE at `3c54b93b` after checking 54,664 record variants
and 768 fault combinations. The implementation checked literal fields
and shortest lengths correctly, but removing some checks left tests green.
Carry four binary regressions into 2.3. Change the collection literal
in both layouts and the descriptor's size key without changing lengths.
Use a two-octet header for a data length below 24.

**What changes next.** Keep JSON before the disposable server trial.
Reconstruct the binary record from the raw JSON and reuse the checked
path. Keep names and number tokens intact until validation. An ordinary
object can already have lost evidence of duplicate fields. Retain the
separate carrier operation for deferred members. File recovery for
filter and read has shown byte equality only. Their program and Replay
checks remain open. Bound whole requests and dense assertion costs
before server intake.

## 2.3 · AT JSON exchange agreed

Fable 5.2 agreed to the roadmap at `30a9c35e` and approved the amended
[brief](2-3-at-json.md) and [cases](../../vectors/alg2/at-records.md#6-json-and-binary-representations)
at `6da646d7`. Fable independently derived the one-octet candidate,
its key and record CID. The carrier accepts the bytes. Member inspection
then reports `invalid-encoding`.

Rebuilding the blob descriptor from constants could conceal a change
of media type even when the advertised CID and blob still match.
Check the supplied descriptor literals before reconstruction. Test
omissions and duplicate names at every level. The 524,288-octet ceiling
applies only to raw JSON in this witness. Exceeding it stops the check.

For the later server trial, preserve the raw bytes of the record inside
the response and settle how to handle a repeated `value` field in the
wrapper. Parsing the entire response into an ordinary object first
could erase the very distinctions this slice checks.

## 2.3 · AT JSON exchange landed

[PR #285](https://github.com/bombadil-labs/rhizomatic/pull/285) merged at
`e164aec3`. Opus 5.5 added JSON preparation and intake. The reader checks
decoded names, integer spelling, descriptor literals and padding before
reconstructing the binary record. Both formats then share the same checks.
Astra fixed a double read of a growable buffer's length and a catch that
turned unexpected decoder failures into record refusals.

Fable 5.2 gave MERGE at `075c09d2`. Its independent reader agreed on
40,000 inputs. Results, throws and counters matched the previous binary
reader on 60,000 calls. Astra checked 10,117 JSON variants independently
and recovered both signed files exactly. Each required mutation failed
a named test. Node 24.0.0 and 24.14.0 passed all 554 tests and 101
portable rows. [TypeScript CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/49701154159/job/153098562105).
Neither review used a concurrent writer.

**What changes next.** Separate one complete reply from server setup.
The [getRecord output](https://github.com/bluesky-social/atproto/blob/main/lexicons/com/atproto/repo/getRecord.json)
requires uri and value but allows a missing cid. Chapter 17 requires
an advertised CID. An incomplete reply cannot supply a verified delivery
or prove absence. Preserve the original value bytes through this boundary.

Fable found that 524,287 spaces followed by hex 80 fail UTF-8 validation
without charging any bytes. Astra reproduced it. Count the attempt before
decoding. Also bound pointer expansion before accepting external data.
An 8 MiB blob can fit 1,198,361 copies of A's seven-octet pointer,
each of which becomes multiple objects. Keep these local costs separate
from carrier limits. The disposable server trial follows this check.

## 2.4 · One bounded getRecord reply agreed

Fable 5.2 agreed to the roadmap at `4f462d52` and gave conditional
agreement to the [reply brief](2-4-at-reply.md). The two required
amendments landed at `211d13a7`. Fable independently reproduced all
three fixture offsets and lengths and both dense assertion hashes.

Broken JSON anywhere in the reply makes it unavailable. An unpaired
surrogate in a wrapper name, uri or cid does too. Preserve the exact
token for a syntactically valid value, including number spellings that
the record reader will refuse. Astra checked six grammar faults against
the JSON parser and the existing record reader on both Node versions.
The size token 032769 breaks the reply. The token 32769.0 survives
extraction and then fails record checking.

Carry the streaming limit, HTTP status and content type into the local
trial. Keep the trial isolated even if a service would relay a request
for a DID it does not host. This agreement covers only offline work.

## 2.4 · One bounded getRecord reply landed

[PR #286](https://github.com/bombadil-labs/rhizomatic/pull/286) merged at
`d5230c70`. Opus 5.5 added exact token extraction, charged invalid UTF-8
and bounded pointer expansion. Astra found that a shadowed length could
hide an oversized reply and a proxy supplying a negative pointer count
could produce bytes the decoder refused. The reader now uses built-in
view getters. The writer checks for a positive safe integer before
applying the ceiling. Both regressions failed before the fixes.

Fable 5.2 gave MERGE at `dd5ee8f7`. Its independent tokenizer agreed on
119,987 whole replies. Astra checked 30,000 inner tokens on each runtime.
All four required mutations failed named tests. Node 24.0.0 and 24.14.0
passed 626 tests and all 101 portable cases.
[TypeScript CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/49704576145/job/153109918405).

The retained count covers the value bytes and excludes the decoded CID
string, which can consume much of the reply limit. The growth tests
exercise the bounded view directly. They miss a reader that snapshots
the original input after bounding it. Neither review used a concurrent
writer. An unsafe proxy count gives `invalid-body`. Real arrays cannot
report that count.

**What changes next.** The complete reply check starts after buffering.
Enforce the limit during transfer and record actual response lengths
independently of the witness counters. Try inline records first. This
isolates server setup, unknown Lexicon handling and the reply shape from
upload limits and media detection. Carry the [partial transfer and retry
questions](inventory.md) forward to the later trial. Preserve the separate
checks for each delivery. No archived bridge code or live identity is needed.

## 2.5 · Local PDS inline round trip agreed

Fable 5.2 agreed to the roadmap and unit split at `163dd9e2`.
Its conditional agreement on the [trial brief](2-5-local-pds.md)
applies with the four amendments in `9d9a7858`.

The two repositories return identical A bytes. After a successful first
recovery, fail the repost read and check that the second selection
stays pending. Require source DIDs and test reuse of the earlier A.
Check the unknown Lexicon message in a working session. A generic
client error could hide a wrong record key. Exercise a slow stream
against an absolute deadline and reject excessive response headers.

Astra received HTTP 200 from the health endpoint of @atproto/pds 0.7.1
on Node 24.14.0 over isolated loopback. No account or record was created.
In a separate timeout probe, the child at PID 1 outlasted the initial
termination signal. A forced stop with unshare's kill-child option
left no visible process in the temporary network namespace. The outer
process removed its temporary directory. Require the inner command to
verify network isolation before starting services. The namespace does
not restrict access to the owner's files.

The trial has two repositories on one host. It cannot demonstrate
recovery after a host outage. Leave upload limits, media detection,
redirects and occupied keys to later work.

## 2.5 · Inline claim through a local PDS landed

[PR #287](https://github.com/bombadil-labs/rhizomatic/pull/287) merged
at `762e8e94`. Opus 5.5 built the [private trial](../../typescript/trials/pds/README.md).
On @atproto/pds 0.7.1, omitting the validate flag let both repositories
serve A. Requesting strict validation of P returned HTTP 400 naming
the unknown Lexicon. The service removed P’s base64 padding. The
reader still recovered all 278 octets and verified K with either
copy of A. After a successful recovery, withholding the requested
repost left P pending in that selection. This preserves the partial
transfer distinction in the [inventory](inventory.md).

Astra corrected HTTP parsing, startup and cleanup. Fable 5.2 requested
changes at `7577f3cb`. Node’s header limit ignored some wire bytes,
and interruption could leave services or start another run. The client
now counts from the status line through the terminating blank line.
The outer process cancels every remaining run. Fable gave MERGE on
`c75b07ea` after 73 hand-built responses, 3,000 mutations, interruption
probes and a repeat of both service runs. The [report](../../typescript/trials/pds/REPORT.md)
records 39 tests and four mutation controls. Both witness runtimes
passed 626 tests and agreed on all 101 portable cases.
[TypeScript CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/49712156624/job/153135053516).

Signal the outer process or group. Signalling only npm can leave the
trial running. Closing stdout can interrupt cleanup and leave disposable
secrets on disk. Fable observed a launch race when killing unshare
directly, never through the command. SIGKILL of the outer process
remains outside the cleanup guarantee. Chunk framing has no raw byte
limit. Two repositories on one host establish neither host failover
nor repository inclusion.

**What changes next.** Protect cleanup on a broken output pipe before
extending the trial. Start with Large and its detached proof on the same
server settings. This isolates a new question. When can the reader
trust the bytes fetched through a record’s blob link? Vary size and
media limits separately. The pinned server defaults to 5 MiB and
can infer media type from bytes. Its upload reply can also differ from
metadata retained for an earlier pending upload. These are observations
from the package source to test, not format rules. Leave reconciliation,
re-upload and occupied paths to a later slice.

## 2.6 · Signed claim with a blob agreed

Fable 5.2 agreed to the roadmap and unit 2 split at `6ce4e98f`.
Its conditional agreement on the [blob brief](2-6-signed-blob.md)
applies with all four amendments in `18cbe97f`.

A different size can give a valid descriptor at the same key. Astra
independently confirmed Fable’s alternate record CID. Check the selected
CID before fetching. After a successful recovery test both a failed
transfer and a complete wrong body. Neither can reuse earlier evidence.
Include HTTP 400 with `BlobNotFound` from the pinned server’s source
alongside the 404 control. Wait for summary writes and test a broken
pipe both between runs and at the final summary. A late error could
otherwise leave a successful exit code.

This is design agreement. Blob behavior on the running server remains
to be measured. Keep the settings fixed for this slice.

## 2.6 · Signed claim with a blob landed

[PR #288](https://github.com/bombadil-labs/rhizomatic/pull/288) merged
at `bba2398a`. Opus 5.5 extended the [local trial](../../typescript/trials/pds/REPORT.md).
On @atproto/pds 0.7.1 the upload and record replies used different
field orders for the same descriptor. A checked record and one download
of 32,769 octets supplied Large. Together with Proof it gave K and the
exact 32,970-octet file. The six additional requests carried 33,573
body octets out and 34,490 back. A failed download or a completed
substitute after success still left Proof pending in the new selection.

Astra corrected transfer counts on failed reads, checked download
targets and tested a broken pipe at the first summary. Separate probes
covered 64 damaged downloads and four malformed upload replies. Fable
5.2 independently rebuilt the claim and returned MERGE at `23260913`
after two runs with 30 checks each, nine isolation tests, 72 HTTP
controls and seven mutations. It also checked output failures including
a full device. Both witness runtimes passed 626 tests and agreed on
all 101 portable cases. [TypeScript CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/49720518917/job/153162702711).
Only the control server supplied redirects, missing blobs and Marked.
Inclusion and independent host recovery remain unproven. A broken
pipe is caught on the next write. SIGKILL can still prevent cleanup.

**What changes next.** The [inventory](inventory.md) asks what survives
partial delivery. Fable found a second distinction outside the fixed
selections. With A, P and a damaged copy of P, the trial exported just
A and P. Astra also reproduced this with an unrelated proof or body.
The verified author is correct. The smaller file cannot stand for the
whole selection. The witness already refuses an explicit failed proof
under [chapter 16 §3](../../spec/alg2/16-files.md#3-export-one-signed-claim).
Guard exact export in the trial before widening its inputs. Also pin
the missing-read check and clarify when body counts are available.

Keep size separate from media handling. Large fits both the landed
download cap and the server default. Maximum fits neither. Test the
same bytes with two server settings while retaining the tight bound
for each requested member. Later vary the content and pending upload
history at a fixed size. This separates a host limit from a changed
descriptor and leaves retry decisions for their own test.

## 2.7 · Server size limits agreed

Fable 5.2 agreed to the roadmap and unit 2 update at `b1633d85`.
Its conditional agreement to the [size trial](2-7-server-size.md)
applies with all three amendments in `0d77ec08`. Fable independently
rebuilt the size fixtures and reproduced the exact export gap.

An early refusal can be lost while the client is still sending bytes.
In Fable’s loopback control, nine of 100 immediate refusals for Maximum
appeared as connection failures. Only a complete 413 with the expected
error and the effective server limit establishes the cause in this
trial. A reset leaves the upload unresolved. Test both separately.

Use the same writer for the oversized selection and a successful pair.
Count calls at the control server and log each request in the transport
so a skipped upload or second download cannot pass unnoticed. Check the
two settings separately and require both. The actual service behavior
at the size boundary remains to be measured.

## 2.7 · Exact exports and server size limits landed

[PR #289](https://github.com/bombadil-labs/rhizomatic/pull/289) merged
at `015164e2`. Opus 5.5 extended the [trial](../../typescript/trials/pds/REPORT.md).
The writer sent nothing for a selection containing Over. With Maximum
it received a complete HTTP 413 `PayloadTooLarge` at the default 5 MiB
limit. At 8 MiB one download supplied all 8,388,608 bytes. No signer
followed from that unsigned body. A failed extra proof or missing
read now prevents exporting a smaller file as the selected claim,
while preserving evidence that verified. This answers the partial
transfer question in the [inventory](inventory.md) for these selections.

Astra caught the writer using the caller’s changed buffer after an
earlier request and the log missing requests still in flight. The
writer now sends its checked snapshot and the transport logs at
dispatch. Astra repeated both settings twice, checked the reply hashes
independently and corrected the distinction between Over and a host
refusal. A broad mutation run reached about 5.5 GiB resident in one
worker. Run the full controls on the baseline, then the named test
for each mutation. Fable 5.2 measured 25 seconds and about 265 MB in
the largest process for the revised run.

Fable gave MERGE at `9d6b2945`. It repeated all four service runs,
9 isolation tests, 92 HTTP controls, 13 named mutations and 16 more
of its own. Both Node versions passed 626 witness tests with identical
output on the 101 portable cases. [TypeScript CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/49728161072/job/153187602908).
Only controls showed interrupted uploads. A reset can hide a refusal.
A generic 413 alone cannot say which service refused a transfer.
Inclusion and recovery across hosts remain unproven.

**What changes next.** Hold the size at 32,769 bytes. The locked
detector recognized DICM in both Text samples. The locked server
source also suggests a second upload can report a match while a
pending blob still has its first media type. Test both with the
earlier successful Large delivery as a control. Keep retry separate.
Include the download ceiling in the service request check and show
the setting argument in the launch example, as Fable noted.

## 2.8 · Media handling agreed

Fable 5.2 reviewed `37685ef9` and agreed to the [media trial](2-8-media.md)
and [record cases §7](../../vectors/alg2/at-records.md#7-media-type-at-a-fixed-length).
Its roadmap agreement applies with the correction above the unit table.
A and P gave the 278-octet file. Large and Proof gave a different
32,970-octet file. Chapter 17 fixes the carrier form by member length.

Fable independently derived all four members’ identifiers. With the
locked blob store code offline it observed both DICM detections and
a matching upload reply followed by a stored media type conflict.
The next trial checks what reaches the client over HTTP. Keep the
accounts separate and check the request type for each upload. Only
the later conflict can show that earlier metadata affected the write.

## 2.8 · What the service remembered

[PR #290](https://github.com/bombadil-labs/rhizomatic/pull/290)
merged as `5a3d2309`. Opus 5.5 extended the [local trial](../../typescript/trials/pds/REPORT.md).
With size fixed at 32,769 octets, DICM at offset 128 caused the
server to return application/dicom for B-marked and Marked. The
writer sent no create for Marked. In the second account a pending
PDF upload affected a later create for Large. Its upload matched
but the create returned 400 InvalidMimeType. Proof alone stayed
pending. The first account’s reads still gave K and all 32,970 octets.

Astra reproduced two changes of request bytes when a caller reused
its buffers. Copying the four inputs before their respective sequences
costs 131,076 octets. Both controls now pass. The two settings ran twice
each with 25 and 6 requests after startup. Fable 5.2 independently
reproduced the identifiers and observed replies, repeated the service
runs and gave MERGE at `5d28d067`. All 9 isolation tests, 107 HTTP
controls and 15 named mutations passed. Both witness runtimes passed
626 tests and agreed on all 101 portable rows.
[TypeScript CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/49733360289/job/153204480721).

**What changes next.** The [inventory](inventory.md) asks what a
recipient can verify after interrupted delivery. Reconcile an inline
create from one fresh point read first. Keep blob repair separate
because it adds an upload authorization decision and a second source
of missing evidence. A failed run can currently print HTTP 200 for
an unsent create, describe an acknowledgment as unresolved or label
a local stop as a status error. Fable found these gaps in the summary.
Fix them when adding the next delivery outcomes.

An install during review reached a parent project outside the export.
The branch instructions now require verifying the target and using
an absolute npm prefix before installing dependencies.

## 2.9 · Inline reconciliation agreed

Fable 5.2 reviewed `57f995a5` and agreed to the roadmap, the unit
split and the install safeguard. Its agreement to the
[brief](2-9-inline-retry.md) and [retry cases](../../vectors/alg2/at-records.md#an-uncertain-create-at-as-key)
applies with four amendments, now incorporated.

A different record with a checked CID can settle a conflict before
any blob download. Astra rebuilt the 138-octet example from the
record grammar and by changing only the link digest in B. The two
records matched. A retry requires a vacancy established after that
attempt’s last dispatch and still requires an unresolved attempt.
The trial checks the identical create requests, the withheld reply
boundary and a complete 500 InternalServerError. That response is
a prediction from the locked source. The experiment must report a
difference. Keep the HTTP status and XRPC error on failed reads
without inferring vacancy from either.

## 2.9 · Two attempts, two independent reads

[PR #291](https://github.com/bombadil-labs/rhizomatic/pull/291)
merged as `bdf475ee`. Opus 5.5 extended the [local trial](../../typescript/trials/pds/REPORT.md).
The first publisher lost a matching acknowledgment at the client
boundary. The second tried the same create after a stipulated
earlier dispatch and vacancy. The service returned a complete 500
InternalServerError. That error alone establishes no occupancy.
Each fresh read of A independently gave the 278-octet file and K
with the earlier P. The six additional requests sent 1,104 body
octets and received 1,979. Both publishers used one local session.
Inclusion remains unproven.

Astra reproduced a concurrent double retry, a borrowed settlement,
a repeated retry and changed bytes during a delayed send. The fix
binds one observation to its attempt, consumes the retry before
dispatch and preserves the exact bytes. Fable 5.2 gave MERGE on
`78589732` after repeating the trial and racing two publishers against
a control store. Both settings ran twice with 25 and 12 requests.
All 9 isolation tests, 151 HTTP controls and 19 mutations passed.
Both witness runtimes passed 626 tests and agreed on all 101 rows.
[TypeScript CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/49739230030/job/153223665388).
The three 2.8 reporting defects are fixed.

**What changes next.** The inline trial takes one read per attempt.
Fable showed that a later standalone read can settle while the old
retry remains usable. A throwing resolver loses the returned attempt,
so the binding must signal failure with null. A wrong session consumes
the retry. Current removal and permission premises must reach dispatch.
Revisit these limits before generalizing retries. Keep the next
[partial transfer case](inventory.md) separate. Repairing a blob
never needs a create or vacancy. The locked server updates a temporary
key only while a blob is pending. Even a matching re-upload might
leave a missing permanent file unavailable. Test that prediction
and distinguish the server outcome from the reader’s success rule.

## 2.10 · Blob repair agreed

Fable 5.2 reviewed `2ba34e12` and agreed to the roadmap and unit
update. The [brief](2-10-blob-repair.md) and [cases](../../vectors/alg2/at-records.md#an-unavailable-blob-at-larges-key)
now include all three conditions for agreement. Keep the unresolved
repair visible after a later successful read. Check both conflicting
records before and after the upload. Test both complete missing-blob
responses, an unrelated message and a refused upload separately.

Astra rebuilt Large, the changed size descriptor and Marked from
literal chapter 17 headers and the §5 member recipe. All three
138-octet records gave the published CIDs. Fable independently
reproduced the file and checked the locked server source. The
prediction that a matching upload leaves the permanent file
missing still needs a service run.

## 2.10 · A re-upload can leave the blob missing

[PR #292](https://github.com/bombadil-labs/rhizomatic/pull/292)
merged as `dac1bd34`. Opus 5.5 extended the [local trial](../../typescript/trials/pds/REPORT.md).
A missing permanent file produced the same complete 400 InvalidRequest
before and after the matching 200 upload. Both reads left Proof
pending. After a separate restoration, a fresh download yielded
the 32,970-octet file and K. The repair stayed unresolved.

Astra found two ambiguous error replies that triggered an upload.
Both now produce zero writes. Fable 5.2 gave MERGE at `4b315e56`.
It checked 20,000 error bodies, three simulated disk and cleanup
failures, and both settings twice with 32 and 12 requests. All
30 host tests, 207 HTTP controls and 23 named mutations passed.
[TypeScript CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/49745532035/job/153244138343).
One earlier command failed before the repair when the size trial
saw EPIPE. The cause is unknown. Keep the complete 413 requirement.

**Unit 2 closes locally.** The first account’s proof and either
account’s copy of A gave the same signed claim. The separate blob
case exposed a host limit and a recovery limit. The service binding
was fixed. Fable showed a missing download at X could precede a
write to Y if the binding changes. Carry this into [unit 5](atproto.md#local-carrier-trial).
The trial accepts a complete close-delimited error body and assumes
no competing process under the same user. Repository inclusion, live
accounts and a general retry client remain outside this result.

**What changes next.** Return to the [inventory](inventory.md)
questions on typed identity, aliases, exact coverage and cost.
Start with whole keys on supplied rows before adding reads. A
mapping must match every field together. A missing delivery must
remain distinct from a checked empty set. The [first challenge](../../spec/alg2/pressure-tests.md#1-can-a-stranger-connect-two-tools-without-teaching-them-each-others-vocabulary)
exercises both distinctions and gives Unit 3 a concrete exit test.
Keep the earlier signed claim and AT checks as regressions.

## 3.1 · Typed keys and sets agreed

Fable 5.2 reviewed `5db00651` against `dac1bd34` and agreed on the
local close of Unit 2, the [first brief](3-1-typed-keys.md) and
[comparison cases](../../vectors/alg2/values.md). Its independent
model checked the mapping permutations, comparison cases and limits.

The [Unit 3 exit](../../ALG2.md#unit-3) adopts both conditions for
agreement. An extra build verdict can repeat ship without changing
the answer, so check the contributing triples and unmatched sources
before and after withdrawal. Run both pinned handoff rules across
separate mapping and archive components. Check restoration after
a correction to a correction and the exact refusal site when the
archive response is withheld. These are unit goals. Only 3.1 is
ready to build.

## 3.1 · A match needs the whole key

[PR #293](https://github.com/bombadil-labs/rhizomatic/pull/293)
merged as `07fb77a0`. The TypeScript witness checks typed values,
canonicalizes sets and probes them by binary search. All 24 orders
of the four supplied inputs give p, m, n. The build verdict b,
reviewer r and empty context t all miss. A different schema gives
`ill-typed` even on an empty set.

Opus 5.5 built the slice. Astra corrected runtime construction,
byte snapshots and local limits. Fable 5.2 requested revision at
`f6ea8f82`. Long distinct strings of equal length caused quadratic
work hidden by string-keyed tables. We now retain immutable text,
charge each appearance, compare Unicode scalars and search sorted
field names. No encoded copy is kept per appearance. The private
counters still impose no total byte or comparison ceiling.

A fresh Fable 5.2 review gave MERGE at `bb41cf68` after comparing
40,000 text pairs and checking 1,500 random schemas. All 712 tests
and 101 claim cases passed on Node 24.0.0 and 24.14.0.
[CI passed on that head](https://github.com/bombadil-labs/rhizomatic/actions/runs/49752505577/job/153267116366).
Keep tests of charges for equal text, a proper prefix and astral
characters when touching the comparator again. Counters alone
cannot expose a cache that charges full work but still hashes by
content. Check for that by reading the code.

**What changes next.** Carry the same keys into chapter 05.
Measure expanded output before repeated inputs can amplify a
small checked value into a large allocation. Check received order
before any normalization. Keep the value codec and response digests
together because the standalone encoding is exactly what gets
hashed. Defer enabling new member domains in files and AT to
Unit 4’s export work. The claim runner has its own narrow vocabulary
and several existing tests explicitly require a capability stop.
Revisit those tests and the typed AT boundary cases together.

## 3.2 · Proposed typed bytes

Astra derived the [mapping and nested set cases](../../vectors/alg2/typed-bytes.md#7-whole-mapping-keys)
from chapter 05 and the chapter 01 examples. A scratch Python
encoder using literal type codes, restricted CBOR heads and hashlib
reproduced the seven earlier standalone examples and ten pairs.
The mapping schema takes 33 octets after the 29-octet prefix.
The array head and three rows add 65 octets. The empty payload
adds just one. No witness supplied an expected result.

The [proposed brief](3-2-typed-bytes.md) uses a 16 MiB local item
limit. This leaves room for chapter 17’s over-carrier case and
makes output expansion testable without approaching a host limit.
The separate member dispatch work remains open.

## 3.2 · Typed bytes agreed

Fable 5.2 agreed on the roadmap at `58033e53` and on the
[brief](3-2-typed-bytes.md) once the expectation check was pinned.
A caller’s getter can change the input between decoding and hashing.
Check and copy the expectation first, then take the input, and
compare the types only after validating the whole item. This fixes
both which bytes supply the digest and which failure comes first.
Astra verified the 31-octet Bool example with hashlib and sha256sum.
The [refusal cases](../../vectors/alg2/typed-bytes.md#5-refusals)
also cover five more malformed schema and payload shapes.

Keep the 16 MiB ceiling per form. When reconstructing standalone
responses from pairs, allow for the extra 28 octets or report a
host stop. Until Unit 4 a typed member can still interrupt a whole
file inspection or claim batch with a capability error.

## 3.2 · The answer carries its type

[PR #294](https://github.com/bombadil-labs/rhizomatic/pull/294)
merged as `e468234d`. The tree matches reviewed head `d5dbdc90`.
The private TypeScript witness checks standalone values and embedded
pairs. It hashes the entire standalone form, including the type.
All 24 author orders give the same 127 octets for the mapping set.
The empty set still needs 63 octets. A decoder rejects disorder
and repeats. A digest alone cannot establish coverage.

Opus 5.5 built the codec. Astra reproduced a change to the input
through a caller’s meter accessor between decoding and hashing.
It paired false with the digest of true. Use private counter access
throughout the operation. Charge integer widths even when a later
denominator fails. Three new tests failed on the first build.
A separate Python encoder agreed on 2,112 cases on both runtimes.

Fable 5.2 gave MERGE after checking 120,216 cases per runtime
against an independent model. All 837 tests and the 101 portable
claim cases passed on Node 24.0.0 and 24.14.0.
[TypeScript CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/49757152959/job/153282701968).
The final expectation comparison does count type checks. The
encoder’s sizing pass remains unmetered. Swapping the expectation
check and snapshot survived the ordinary view test. Fable verified
the correct result on shared input too. Repeat the getter test
on shared storage next time the codec tests change.

**What changes next.** We can exchange keys, but the caller still
has to construct each one. Start expressions with a reusable row
test against this exact set. Make schema errors visible without
rows, resolve selectors once and keep the input values checked.
A complete copy or revalidation of a set at each probe would undo
the bounded lookup in 3.1. This carries forward the
[inventory’s](inventory.md) questions about typed references and
query cost. Keep arithmetic, opening collections and matching
two relations separate until we know what this first test costs.
Program bytes, coverage and the Unit 3 exit stay where they are.

## 3.3 · Proposed row keys and predicates

The [next brief](3-3-row-keys.md) asks a reader to construct
a whole key from a different row shape. Astra derived
[the decisions](../../vectors/alg2/relations.md#9-build-a-mapping-key-from-a-different-schema)
by matching three fields together. A small independent Python
reader checked the published 127 octets and digest and reproduced
e, s, t with all three keys, e with m alone and no hits with
an empty set. The label t here follows relations §3. The extra
Some("") case has its own label u.

Check structure before binding data. Keep the first expression
subset small enough to test this distinction through dead arms,
empty inputs and repeated probes. A tuple of two copies of a row
with one List(Bool) field has seven type nodes. Its payload takes
one tuple node and twice the row, list and contents. That reaches
65,536 total at 32,762 flags. Tests can bound expanded size while
the implementation shares the checked row.

## 3.3 · Row keys and predicates agreed

Fable 5.2 agreed on the roadmap and Unit 3 at `153cdb3a` and
on [the brief](3-3-row-keys.md) with one shared allowance for
the current row type and all parameter types. We adopted that
condition. Repeating a small shared declaration could otherwise
exhaust the heap before any individual type reached its limit.
A tuple of 255 Bool fields costs 256 type nodes. Repeating that
declaration 256 times fills the allowance, even when the expression
uses none of the parameters. The next scalar or empty record
would exceed it. This is a local check on expansion.

Fable independently confirmed the keys, digests, decisions and
bounds. The conditional checks 12 occurrences for membership,
one for the conditional itself, three for the selected result
field and one for the fallback. Execution visits only the
chosen arm. Keep the plan independent of caller accessors and
count the contents of checked sets after coalescing when using
them in a larger result. Repeated comparisons of large inputs
still cost work on every use.

## 3.3 · The first reusable rule

[PR #295](https://github.com/bombadil-labs/rhizomatic/pull/295)
merged as `c8a9b2ea`, with the same tree as reviewed head
`db19c408`. The checker takes a schema and declarations without
a sample row. The same checked rule accepts e, s and t with the
received keys, just e with m alone and no rows with the empty
set. The build verdict b misses, even though it also says ship.
These are decisions on supplied rows. The caller still supplies
the key set and visits each row.

Opus 5.5 built the evaluator. Astra found that a proxy could
supply a negative count and produce an empty tuple the codec
would refuse. A meter getter could change a binding. Both tests
failed on the first build. Check counts before traversal, use
private counters and share binary searches across value and
expression operations. A separate Python model agreed on 4,096
runs on both Node versions.

Fable 5.2 gave MERGE. Its model agreed on 90,000 expressions
and three runs each for the 23,655 valid ones. All 875 tests and
101 claim cases passed on Node 24.0.0 and 24.14.0.
[TypeScript CI passed on that head](https://github.com/bombadil-labs/rhizomatic/actions/runs/49762110869/job/153299332573).
Add tests for a constructed result of 65,537 nodes and an excessive
binding count before reading any entries. Check for hidden set
copies at binding by reading the code.

**Cost lessons.** Caching expanded sizes adds measurable work
even to values that never enter an expression. On Node 24.14.0
Fable measured median construction of 21,000 records with an
optional Bool at 36.3 ms after the change, previously 15.9 ms.
Decoding took 12.6 ms, previously 4.6 ms. A flat set of Times
showed no slowdown. Keep the counts for now. Revisit the storage
choice when measuring real relational workloads.

Repeated equality checks between separately declared types can
dominate checking. Fable measured 535,773,184 type checks for an
expression within the occurrence limit. Astra reproduced the
multiplication with 1,024 equalities on independent 1,024-node
types. Give checking its own limit on visits before introducing
more ways to compare arms. This still leaves aggregate Text work
and execution costs open before untrusted programs.

**What changes next.** A single fallback string in §9 can also
be data. Carry the distinction in the result type. Add Target
tests and extraction together with Option cases so the reader
can act on a match without coercing values. This continues the
[inventory’s](inventory.md) typed reference checks. Keep arithmetic
and collection expansion separate. They introduce different
costs. The Unit 3 exit stays unchanged.

## 3.4 · Proposed Target variants and options

The [next brief](3-4-target-options.md) keeps the result typed
before choosing a display. Astra derived the five [§10 pairs](../../vectors/alg2/relations.md#10-did-the-row-match-and-was-the-result-text)
with a small independent Python encoder for short arrays, unsigned
codes and Text. The type is [11,[11,2]]. Each present layer adds
a one-element array. The standalone lengths in table order are
35, 36, 41, 37 and 45 octets. Counting the trees gives M, E and
D sizes of 12, 19 and 25.

One equality of independent tuples with 1,023 scalar children
visits 1,024 type nodes. Doubling ten times spends 2^20 visits.
On the merged evaluator that check and one extra Bool equality
gave 1,048,576 and 1,048,577 visits respectively. Take the
first as a local inclusive limit. This allows sixteen complete
65,536-node comparisons per check. Revisit it with real programs.
Keep supplied types under one shared bound even when embedded
in expressions. No new wire rule or change to the Unit 3 exit.

## 3.4 · Target variants and options agreed

Fable 5.2 agreed on the roadmap, the Unit 3 update and the
[3.4 brief](3-4-target-options.md) at `230616b4` without conditions.
Its independent checker, evaluator and encoder confirmed all 21
decisions, five pairs, 11 invalid edits, scope examples and
occurrence counts. It also reproduced the visit boundary on 3.3.

Both "unmapped" and "non-text" can be actual Text results.
Keep the typed answer for later use. The display alone loses
information. Include Fable’s suggested checks for a local after
an inner case returns, supplied Options, computed and supplied
Targets and the None payload at the node limit. Clarify the two
counters in the brief. The active binder scan is bounded in depth
but can repeat long name comparisons. Ask for its cost in the PR.

## 3.4 · Typed outcomes can share a display

[PR #296](https://github.com/bombadil-labs/rhizomatic/pull/296)
merged at `34c587b2`. Its tree `2c2bf4be` matches the reviewed
head `7ef37ac7`. Opus 5.5 added the seven forms and a per-check
allowance for structural equality. A case checks its Option
operand first, checks both arms and binds the name only in the
Some arm. The chosen arm alone runs. The two display collisions
involving "unmapped" and "non-text" preserve distinct typed answers.

Astra checked 18,432 nested assignments per Node version against
expected Option bytes and added tests for the last allowed root
visit, membership and conditional arms. Five changes dropping
the allowance failed the tests. Fable 5.2 gave MERGE in a fresh
context. Its independent model agreed on 32,000 small programs
and its 16 mutations all failed the tests. All 907 tests and 101
portable cases passed on Node 24.0.0 and 24.14.0.
[TypeScript CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/49767271984/job/153316766901).

**Cost lessons.** Structural equality now stops before visit
1,048,577 in one check. On a stop, `declarationNodes` can omit
the unfinished type. Consult `typeNodes` for visits. Fable
reproduced 8,001 comparisons at 126 active binders. Lengthening
the names took the Text charge from 141,166 to 264,237,412
octets. Aggregate Text and execution costs still matter before
accepting untrusted programs. Pay for binding once per operation
when applying the same rule to many rows.

**What changes next.** The [two-tool example](../../spec/alg2/pressure-tests.md#1-can-a-stranger-connect-two-tools-without-teaching-them-each-others-vocabulary)
and the [handoff](../../vectors/alg2/handoff.md#2-run-each-rule)
both select and project. The current expressions suffice to
exercise those operations now. Move them ahead of arithmetic
and collection construction. Projection to the display can merge
a genuine Text answer with three misses. Keep the contributing
input rows even when the output set stays fixed. This exercises
the [inventory’s](inventory.md) questions about observers, loss
of identity and query cost. Keep full Basis, support comparison
and Replay in Unit 4. The Unit 3 exit stays unchanged.

## 3.5 · Proposed filtering and projection

[The brief](3-5-filter-project.md) asks for one operation over
a supplied relation. The reader can pass the filtered set to
another checked operation. Keep all immediate contributors,
including those that produce an equal value. This tests one
part of chapter 10 without claiming a full explanation.

For [§11](../../vectors/alg2/relations.md#11-same-display-different-contributors)
Astra sorted by result then ticket, using the role and Target
variant before comparing payloads. The seven rows give four hits
and three misses. Each projection adds one record node per input.
The typed projection therefore runs 4 × 18 + 3 × 14 + 7 = 121
occurrences. The display projection runs 143, or 92 after filtering.
The last two display outputs have the same four rows.

An independent Python encoder for short arrays, Text and unsigned
codes first reproduced the 36-octet one-empty-row digest in
typed-bytes §2. For the projections use type codes 13 and 14,
one field, then either [11,[11,2]] or 2. The standalone items
in table order have 77, 73, 50, 48 and 45 octets. Hash each
complete item once. No contributor labels enter the digest.

One legal expression can already run 65,536 occurrences. Repeating
it over thousands of rows multiplies that work. A short equality
can also visit thousands of components per row. Propose separate
local allowances for execution and comparisons. Neither is a wire
rule or a bound on total octets. Revisit both with larger queries.

## 3.5 · Filtering and projection agreed

Fable 5.2 agreed on the roadmap, the Unit 3 order and the
[brief](3-5-filter-project.md) at `76e5bfae` without conditions.
Its independent model reproduced all five digests, the row order,
groups and counts. A disposable prototype reached the two exact
run limits and stopped one visit later.

Include Fable’s four suggested checks. With all keys, e2 moves
from position 2 to position 1. Follow the row across the two
retained sets. A large empty input catches a second charge for
the row type. Astra independently encoded the kept typed answers
and the two display strings under {m} from chapter 05. The 75
and 61 octets and their digests agree with Fable’s derivation
and now appear in [§11](../../vectors/alg2/relations.md#11-same-display-different-contributors).
A contributor link names an immediate input. A reader still needs
the bound keys to see what changed between runs.

## 3.5 · Filtering and projection landed

[PR #297](https://github.com/bombadil-labs/rhizomatic/pull/297)
merged at `5cb48cce` with the same tree `b7da92bf` as the
[green head](https://github.com/bombadil-labs/rhizomatic/actions/runs/49772265914/job/153333761618)
`a0386317`. Opus 5.5 built the first revision. Astra checked
and revised it. Fable 5.2 recommended merge in a fresh context.
The builder and independent reviewer were from the same model family.

All 938 tests passed on Node 24.0.0 and 24.14.0. The 101 claim
outputs agreed. Astra checked 12,288 runs on each version across
all subsets of twelve rows. Fable separately derived all seven
digests and compared 5,600 random runs with per-row expression
execution and grouping by encoded bytes. All agreed.

**What changed.** An empty result still needs one payload node.
The first build let a projection return 65,537 nodes if the
schema alone filled the allowance. Check the empty Set after
binding. Require both names in an earlier-instruction reference
to be valid and nonempty before deferring it. Each run owns its
allowances even when several runs share a meter. Aggregate Text,
byte and integer costs remain open.

**What a reader can see.** In [§11](../../vectors/alg2/relations.md#11-same-display-different-contributors)
the same 73 display octets hide the loss of three contributors.
Kept position 1 leads to original position 2, e2. Original
position 1 would credit e. Each position needs its operand and
ordered set. Filtering keeps the false decisions too.

**What changes next.** Membership in a supplied set of keys loses
the identity of distinct mappings with the same key. Take two
supplied relations next and keep each complete matching group.
This answers the [inventory](inventory.md) question about identity
and query cost for a second operand. The [two-tool case](../../spec/alg2/pressure-tests.md#1-can-a-stranger-connect-two-tools-without-teaching-them-each-others-vocabulary)
needs whole keys. Test the evidence for a match before a join can
multiply the output or attach can refuse an ambiguous group.
The Unit 3 exit stays unchanged.

Seventeen of Fable’s twenty mutations failed. Carry checks for
nested Option comparison costs, cached sizes of reused results
and copies of both filter link arrays into the next operation
work. Correct the comment that counts four nodes as three.

## 3.6 · Proposed matching of supplied relations

[The brief](3-6-match.md) gives both modes the same whole-key
groups. For [§12](../../vectors/alg2/relations.md#12-which-mappings-still-support-a-match)
Astra took the §11 rows in result then ticket order and compared
the three fields against each mapping. e and e2 request one key
with two witnesses. Removing m leaves q. Only after losing both
does either tool row move to the absent answer.

A separate Python encoder for the short CBOR items first
reproduced the 73-octet display and 127-octet mapping key set.
For each tool row supply the result tuple with a tagged Target
then the ticket with area and kind. The typed empty tools Set
uses 75 octets including the empty array. The two partitions
therefore check by length too. Both 194 + 171 and 126 + 239
equal 290 + 75. The left key uses one record and three chains
of three occurrences each. The right selector uses two, for
7 × 10 + 4 × 2 = 78 visits.

Keep one group of right positions available to all left rows
that request its key. With 4,096 rows on each side one constant
key already describes 16,777,216 pairs. A reader can inspect
the whole group without writing or copying that many links.
Test the comparison budget across grouping and both expressions.
Keep the wider Unit 3 route provisional.

## 3.6 · Matching supplied relations agreed

Fable 5.2 agreed on the roadmap, Unit 3 order and the
[brief](3-6-match.md) at `0a1d8a33` without conditions.
Its separate model reproduced the seven digests, both partitions
and all groups. A disposable prototype on both Node versions
kept one group of 4,096 right positions for the constant key.

Adopt the suggested [§12 cases](../../vectors/alg2/relations.md#12-which-mappings-still-support-a-match).
Astra checked both against the ordered mapping rows. Removing m
moves n and p while preserving their identities. Renaming m to
m2 changes the row at position 0 while leaving all positions
fixed. Resolve positions within each run before comparing rows.
Count retained right positions even for unrequested groups.
Each execution spends ten occurrences per left row and two per
right row. During checking, 512 equalities on each side at 1,024
visits apiece exhaust the shared allowance just before the final
key type comparison.

## 3.6 · Matching supplied relations landed

[PR #298](https://github.com/bombadil-labs/rhizomatic/pull/298)
merged at `4a2f2f5b` with the same tree `f7781488` as the
[green head](https://github.com/bombadil-labs/rhizomatic/actions/runs/49777060330/job/153350309321)
`c5273c40`. Opus 5.5 implemented both modes. Astra checked them
and added tests for shared limits, including a stop between sorting
and grouping with no left rows. Fable 5.2 recommended merge in a
fresh context. Builder and reviewer were from the same model family.

On Node 24.0.0 and 24.14.0 all 977 tests passed and all 101 claim
outputs agreed. Astra checked 16,384 runs per version against a
direct comparison across all subsets of six left tuples and seven
right records. Fable compared 3,000 random cases in both modes on
both versions with all pairs, including nested and rational keys.
Neither check found a difference.

**Reading the evidence.** In [§12](../../vectors/alg2/relations.md#12-which-mappings-still-support-a-match)
losing m leaves both answers unchanged. Renaming m to m2 leaves
even the positions fixed. Resolve them against the retained rows.
A decision records whether the mode kept the left row. In absent
mode a hit gives false. Keep that distinction in Unit 4.

**Work.** One common key across 4,096 rows per side took 32,767
comparisons and one shared group of 4,096 positions. Fable caught
30 of 31 mutations. Evaluating right keys first escaped the tests.
Add a regression that distinguishes the first stopping side.
Aggregate Text, byte and integer costs remain open.

**What changes next.** The [two-tool case](../../spec/alg2/pressure-tests.md#1-can-a-stranger-connect-two-tools-without-teaching-them-each-others-vocabulary)
and the [handoff](../../vectors/alg2/handoff.md#2-run-each-rule)
both need to use joined rows. A single shared group can imply
16,777,216 pairs in the example above. Use the group sizes and
row sizes to bound output before expanding it. This continues the
[inventory](inventory.md) work on identity and query cost. Keep
attach separate because it adds a refusal for ambiguous requested
groups. The Unit 3 exit stays unchanged.

## 3.7 · Proposed joins on supplied relations

[The brief](3-7-join.md) turns each group from match into pairs
usable by another rule. In [§13](../../vectors/alg2/relations.md#13-which-pairs-produced-the-same-answer)
Astra worked in left order, then right order within each group.
Each of e and e2 adds two pairs. The two singletons s and t
supply the last two. Projecting left gives exactly the present
match. Losing m changes the join and leaves this projection
unchanged. The separate two-tool case uses the Text results of
§9 and supplied local IDs. It checks the relational step only.
Withdrawal by a correction and refusal on missing evidence
remain part of the Unit 3 exit.

An independent Python encoder first reproduced the 290 and 179
octets and digests for the two §12 inputs. Encode the pair type
with fields left and right around the two row types. A direct
nested comparison gave the pair positions, then the five
standalone joins took 483, 361, 239, 485 and 139 octets. The
two projections to Text triples took 83 and 72 octets. Hash
each complete item as in chapter 05.

Size the group before allocating pairs. With two one-field
Time schemas, the result costs seven nodes plus five per pair.
With a List of f Bools opposite one Time, the base costs eight
nodes and each pair costs 5 + f. The largest fitting f is
65,523 for one pair or 32,759 for two pairs repeating that list.
Count every appearance in either operand role. Preserve the
early stop even for a join whose logical product is enormous.

## 3.7 · Joins on supplied relations agreed

Fable 5.2 agreed on the roadmap, Unit 3 order and [brief](3-7-join.md)
at `974277bb` without conditions. Its independent model reproduced
all seven §13 digests. Its prototype on both Node versions stopped
before forming any pair in the oversized cases.

**Test the whole group.** Fable substituted the first right row’s
size for every row in its group. All earlier size examples still
passed. Add a constant-key group with an empty list and a list
of f flags. Astra counted the expanded records independently.
The type and Set payload cost eight nodes. The two pairs cost
five and five plus f. At 65,518 flags the result fits exactly.
One more exceeds the limit, even though the input fits. Require
this mutation to fail. In [§4](../../vectors/alg2/relations.md#4-membership-unique-lookup-and-pairs)
six pairs of seven payload nodes each give 51 nodes with the
schema and Set. The unrequested group adds none.

## 3.7 · A reader can trace each joined pair

[PR #299](https://github.com/bombadil-labs/rhizomatic/pull/299)
merged as `5e894542` with the tree reviewed at `87f908fe`.
Opus 5.5 implemented the join. Astra kept a position for each
left hit so that output work scales with the number of pairs even
when almost every request misses. A one-to-one join now returns
512 pairs at exactly 1,048,576 executed steps. This tests a
successful boundary without relying on which limit message a
constant-key join gives.

**Evidence.** [CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/49781544532/job/153365787143).
Astra and fresh reviewer Fable 5.2 each passed 1,008 tests and
the unchanged 101 claim cases on Node 24.0.0 and 24.14.0.
On each version Astra compared 8,192 subsets with a nested loop,
including 12,288 pairs and 14,336 misses. Fable agreed to merge
after 400 independent comparisons, tracing both projections and
catching all 19 mutations. An unequal three-pair result fit at
65,536 nodes. One more node stopped it before any pair formed.
The 4,096 by 4,096 constant-key case also formed zero pairs.
Aggregate Text, byte and integer work remains open.

**What changed.** Fable substituted a role-only key in the
[two-tool example](../../vectors/alg2/relations.md#two-tools-on-supplied-rows).
Both displays had the same bytes. The extra pair (b,n) behind
“ship” exposed the fault. The supplied-row part of the Unit 3
exit now works. The withdrawal still needs an actual correction,
and withholding evidence must still give an incomplete judgment.

**Next.** Keep unique attachment separate, as planned. In the
[incident response case](../../spec/alg2/pressure-tests.md#2-does-that-survive-a-move-from-dashboards-to-incident-response)
all six pairs matter to one reader. A reader asking for one
deployment per review needs a refusal. Reuse the whole-key groups
and test which groups can cause that refusal before adding other
relations. This preserves the [inventory](inventory.md) questions
about identity, absence and bounded query cost. The unit exit
and later units stay unchanged.

## 3.8 · Proposed attachment of a unique match

[The brief](3-8-attach.md) tests the first execution refusal in
the private relation interface. [§14](../../vectors/alg2/relations.md#14-is-the-mapping-unique)
uses the same whole keys twice. Asking for one mapping fails
because m and q differ in id. Projecting to the key first
coalesces those rows. The projection keeps [0,3], so another
reader can still trace the attached key to both mappings.

**Derivation.** Astra used a separate Python encoder for the
chapter 05 arrays, Text, small integers and false. It first
reproduced the two §12 inputs, the six-pair §13 join and the
127-octet key set with their published digests. For each tool
row select the right positions by comparing the three fields
together. Encode the selected list of zero or one row directly
as the Option payload. This gives the six lengths 469, 469,
370, 141, 345 and 440 and their §14 hashes. With n, p, q,
the seven left payloads cost 55 nodes. The four hits add
7 + 7 + 7 + 6. The Set and seven record and Option wrappers
add 15, for 97 payload nodes. The type costs 18.

**Limits.** An id and a flags row give eight type nodes and one
Set node. Each hit adds six plus the flag count. Two left rows
can repeat the same large right payload. Test ambiguity before
sizing those rows so the local evaluator never builds a partial
result to discover a later refusal. This ordering is a private
implementation choice. Program sites and precedence between
instructions remain for the program work.

## 3.8 · Unique attachment agreed

Fable 5.2 agreed to the roadmap, Unit 3 order and [brief](3-8-attach.md)
at `f67dda9e` without conditions. Its independent encoder matched all
six attachment digests. Its prototype exercised the size limits and
refused the later ambiguity before sizing the repeated large row.

**Which inputs?** Some and None describe the supplied right
relation only. Follow the [projection to right](../../vectors/alg2/relations.md#which-requests-gave-the-same-result)
to see why three misses coalesce. Astra grouped the seven answers
by mapping id with absence first. Positions [0,5,6] give None
and [1,2] give Some(q). A separate chapter 05 encoder reproduced
the 127-octet keys and 179-octet mappings. The prefix, projected
type and payload take 29 + 62 + 82 = 173 octets and the digest
agrees with Fable’s calculation.

**When to stop.** Check for ambiguity at each lookup in left order.
With two equal list keys on the right, sorting and grouping use
two comparisons. The first lookup adds one. Each visits a List
and 1,023 flags. That gives 3,072 component visits at the refusal.
Looking up all 1,023 requests first would require 1,049,600.
Use nonempty inputs to show that adding the Set node to a schema
at the limit stops execution before key evaluation.

**Later order.** Astra independently decoded the instruction lists
in [One and Two](../../vectors/alg2/handoff.md#2-run-each-rule).
Each uses five values, two expand and one summarize. Neither
uses union or walk. Favor those three operations after attachment
when revisiting the route. Keep the next decision open until the
attachment result lands.

## 3.8 · A reader can require a unique match

[PR #300](https://github.com/bombadil-labs/rhizomatic/pull/300)
merged as `67a746c6` with the tree reviewed at `087b5a37`.
Opus 5.5 implemented attachment. Astra found that an inherited
`reason` field could let internal rows escape on success. A private
symbol now identifies ambiguity. A regression covers that field
and another covers a stop while grouping with no left rows.
The implementation still assumes normal built-ins. Fable showed
that a setter on Array.prototype can observe internal rows in
both join and attach. Keep that boundary explicit.

**Evidence.** [CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/49785786427/job/153380342822).
Astra and fresh reviewer Fable 5.2 each passed 1,045 tests on Node
24.0.0 and 24.14.0. All 101 claim cases agreed with the base.
Astra compared 16,384 pairs of subsets on each version. Fable
compared 3,000 random cases, recovered the keys of every miss
after projection and recommended merge. Of 21 mutations, only
two that recomputed the correct sizes survived. The first
ambiguous lookup stopped at 3,072 component visits in the long
key example. Aggregate Text, byte and integer costs remain open.

**What changes next.** The trace through projection works in
both directions. Dropping a mapping id before attachment can
turn two rows into one key. Projecting to right afterwards can
merge three misses into one None. Keep the positions behind a
coalesced result when its inputs are expressions too. This takes
up the [inventory](inventory.md) questions about identity, order
and query cost.

Move values, expand and summarize ahead of union and walk.
In [both handoff programs](../../vectors/alg2/handoff.md#2-run-each-rule),
instructions 0 and 6 construct the report and budget rows, 12
builds incoming keys, 23 names the correction role and 26 gives
the question to count even when no act survives. Each uses values.
Instructions 4 and 9 open extracted Numbers and 27 counts the
surviving acts. Keep this order provisional. The Unit 3 exit
still requires the pinned programs, corrections and incomplete
evidence across stores.

## 3.9 · Proposed · Build the question from expressions

[The proposal](3-9-values.md) takes the five values instructions
from the pinned programs in isolation. Astra decoded both programs
and derived the [§15 examples](../../vectors/alg2/relations.md#15-which-expressions-supplied-the-question)
with a separate Python encoder using chapters 01 and 05. It
reproduced the 35 and 36 octet empty-record examples before
encoding the new rows. Hashing the literal O1 body and the
budget file gives the two Ref arguments. The five relations
occupy 76, 76, 158, 51 and 209 octets.

Swapping the arguments in a separate three-expression example
leaves all 111 result octets and the attachment position fixed.
The expression positions supporting that lookup change from
[0,2] to [1]. Keep those links through coalescing. Program
decoding, lab authority and source coverage remain open.

## 3.9 · Building rows from expressions agreed

Fable 5.2 agreed to the roadmap, Unit 3 order and [brief](3-9-values.md)
at `f4397181` without conditions. Its independent encoder reproduced
the five handoff relations and the other four results. Its prototype
met the proposed bounds on both Node versions. Two faulty versions
reset allowances between expressions and escaped the proposed tests.

Astra checked the counts independently. Fourteen doublings of a
literal with `and` give 32,767 occurrences. The record constructor
adds one per row, so two rows exactly fit. For a tuple T of n Bools,
R = {a Option(T)} costs n + 3 nodes. Each of the two `none(T)` types
adds n + 1. The total 3n + 5 jumps from 65,534 to 65,537. Require
both boundary tests and both mutations. Check that separate
expressions can reuse a binder name, alongside the refusal for
a reference outside its scope.

Both pinned handoffs also use `mul` once in the threshold at
instruction 11. Revisit arithmetic after expand and summarize.

## 3.9 · Trace the expressions behind each question

[PR #301](https://github.com/bombadil-labs/rhizomatic/pull/301)
merged as `56322072` with the tree reviewed at `3daaf353`.
Opus 5.5 gave values its own checked handle because it takes
no input relation. It shares row ordering and coalescing with
projection. Astra corrected the byte annotations and checked
empty bindings, single reads and the size of a reused result.

**Evidence.** [CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/49789959740/job/153394695508).
Astra and fresh reviewer Fable 5.2 each passed 1,079 tests on
Node 24.0.0 and 24.14.0. All 101 claim cases agreed with the base.
On each version Astra tried all 6,561 bindings of eight arguments
to three Time values. Seven sets covered all the answers. Following
a projection through 18,915 intermediate rows recovered every
expression position. Fable decoded both pinned programs, confirmed
the five hand translations, matched 11 examples and 3,000 random
items against an independent model and compared 2,100 earlier
operations with the base. Only an equivalent mutation survived
out of 23. Fable recommended merge.

**What changes next.** The [inventory](inventory.md) asks when
identity and order matter to a reader. Coalescing equal rows can
hide different contributing expressions. Opening a list must
preserve repeated elements by position before any projection.
Opening an option can instead yield no row. Keep expand next.
Both handoff programs use it to open Numbers before comparing
the report with the budget. Summarize still follows provisionally.

**Carry forward.** When the declared row type fails checking,
`declarationNodes` can omit declarations already visited. The
underlying type meter and limit still apply. Revisit reporting
across checkers together. Aggregate Text, byte and integer costs
remain open. Recheck the five items from their pinned bytes when
program decoding lands. Today's handoff inputs are stipulated.

## 3.10 · Proposed · Open options and collections

[The proposal](3-10-expand.md) keeps one selection per input,
including None. A reader can distinguish a row whose Target had
the wrong variant from no input row even when the two empty
results have identical bytes. A list can also contain the same
finding twice. Its positions remain visible through the links
after projection.

Astra decoded both pinned handoffs and reconstructed the pointer
rows from the literal O1 body and the budget file. A separate
Python encoder reproduced obs and keys from §15 before deriving
[§16](../../vectors/alg2/relations.md#16-what-did-the-reader-open).
The prefix and type use 29 + 91 octets for both expansions.
The two payloads use 98 and 97. In the list example, changing
the order changes all three expanded m rows because each contains
the whole list. The projected 161 octets stay fixed.

Use stored sizes before forming rows. A row containing n flags
has n + 2 payload nodes. Each of its n expanded rows adds three
more nodes for the outer record, position and value. Together
with seven type nodes and one Set payload node this gives 65,282
nodes at 253 flags and 65,794 at 254. Keeping a shared reference
saves storage without reducing the size of the encoded result.

## 3.10 · Expansion agreed

Fable 5.2 agreed to the roadmap, Unit 3 order and [brief](3-10-expand.md)
at `2c7b5fc1` without conditions. Its independent encoder matched
all seven digests. The review prototype distinguished the two
empty answers and traced both repeated findings on Node 24.0.0
and 24.14.0. Keep the width check at position 256 and the
cumulative limit at 6,553 flags. Each caught a distinct fault.

**When to stop.** Size each selection immediately. Later inputs
cannot reduce this sum. Require the exact total at 253 flags and
zero comparisons when the expression makes none. For a parameter
of 4,096 flags on {id Time} rows, the base is seven nodes and
each input adds 4,096 × 5. Astra checked that the fourth input
exceeds the limit. A fifth makes any extra evaluation visible.

**Probe safety.** The reviewer ran the full product on two
mutants with weakened sizing despite the exclusion in the draft.
Both hit the heap cap. The reviewer reported deleting the two
1.7 GB crash dumps it generated. Use five inputs for the executable
test. Even a broken guard can then emit at most 20,480 rows
instead of 16,777,216. Keep the full product as a calculation.
The branch instructions now require bounding probes independently
of the guard under test.

## 3.10 · Open both readings and trace repeated positions

[PR #302](https://github.com/bombadil-labs/rhizomatic/pull/302)
merged as `4f22fd4c` with the tree reviewed at `ed6fc0ff`.
Opus 5.5 implemented expand. Each input retains its selection
and a half-open output range. Each list occurrence keeps its
own position. A later size or comparison stop forms zero rows.

**Evidence.** [CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/49795108720/job/153412416668).
Astra and fresh reviewer Fable 5.2 each passed 1,115 tests
and the unchanged 101 claim cases on Node 24.0.0 and 24.14.0.
On each version Astra enumerated 4,883 assignments to four
inputs. A separate encoder and direct enumeration agreed on
the expanded bytes and links through projection for 24,912 rows
and 2,852 empty selections. Fable reproduced all seven digests,
checked 1,500 random cases per version and caught 21 mutations
on 24.14.0. Fable recommended merge without conditions.

**What surprised us.** Two tests passed in the suite and
failed alone because earlier tests supplied their data.
Astra gave each test its own inputs. A wrong global list
position then failed the isolated trace for the intended reason.
Keep named mutation controls runnable alone. Cover consecutive
empty ranges and a stop after a productive selection.

**What changes next.** The [inventory](inventory.md) asks how
identity and absence affect an answer. The same projection
hid a move from list positions 0 and 2 to 0 and 1. A count
can likewise hide a replacement. Both pinned lab programs
use only count at instruction 27. Split summarize here. Start
with explicit requests, complete supplied groups and count,
including zero reducers. Revisit the threshold multiplication
before taking on collection, ordering and exact arithmetic
across groups. Source coverage, correction and authority still
belong to later work. The Unit 3 exit stays the same.

**Carry forward.** Update stale operation comments on the next
edit. Aggregate Text, byte and integer work remains open.

## 3.11 · Proposed · Count the supplied acts

[The proposal](3-11-count.md) covers zero reducers and count.
With the same request, a group containing a and a group
containing b both give one. Each even has position [0].
A reader needs the bound relation to tell them apart.

Astra decoded and re-encoded both pinned lab programs independently.
Instruction 27 is identical. It constructs the key in six expression
occurrences and names the count "total". The next instruction
compares that Number against one or two. A separate Python encoder
used O1's literal bytes, the budget and the roster to reproduce
the 209-octet domain before deriving [§17](../../vectors/alg2/relations.md#17-what-does-the-count-include).
The prefix, result type and singleton payload take 29, 81 and
110 octets. With no request the payload takes one.

In the amount example the count name can change the output
order. "count" precedes "key" and "total" follows it. Keep
the request and group with each result through this permutation.
For count alone the schema and the number of requests fix
the added size before any grouping. Each reducer adds one
type node and one payload node per request. Other reducers
can require inspecting the groups first.

## 3.11 · Counting requested groups agreed

Fable 5.2 agreed to the roadmap and Unit 3 order at `a45cf37e`,
and to the [brief](3-11-count.md) on adoption of one amendment.
Every original result permutation was its own inverse. A reader
could follow a link backwards and still reproduce every §17 example.

Astra applied the amendment in full. Requesting w as well puts
z first, then w and y tied at one, then x. Astra sorted the
[§5 rows](../../vectors/alg2/relations.md#5-preserve-an-empty-group-and-resolve-ties)
using exact fractions and reproduced the original 67 octets
and the new 73 octets and digests by hand encoding the fields.
Result positions lead to requests [3,0,2,1]. The inverse
[1,3,2,0] would explain z's zero with x's three rows. Require
that fault to fail a named test.

## 3.11 · Landed · Count supplied acts and trace each group

[PR #303](https://github.com/bombadil-labs/rhizomatic/pull/303)
landed as `90fd443c` with the tree of [green head `f7d2cde5`](https://github.com/bombadil-labs/rhizomatic/actions/runs/49800069242/job/153429597206).
Opus 5.5 built [count](3-11-count.md). Astra shared the group
index with match, join and attach and connected instructions
26–29 by hand. The count includes a zero for an empty requested
group. No request gives no row. An omitted relation fails binding.

Astra and fresh reviewer Fable 5.2 passed 1,161 private tests
and the same 101 claim cases on Node 24.0.0 and 24.14.0. On each
version Astra checked 30,000 summaries and 8,000 earlier runs
against direct grouping and the previous code respectively.
Of the summaries, 1,076 had a permutation different from its
inverse. Fable independently reproduced all ten §17 digests,
checked 4,000 random summaries and compared 2,800 earlier runs.
All 29 review mutations failed. Fable ran the whole summary
test file per mutation despite the instruction to isolate each
target. The 700 MB heap and 90 second limits held. Keep future
mutation runs to individual named tests.

**Lesson and order.** Swapping a for b keeps the same 220
octets and the same group [0]. Only the retained input tells
which act survived. Both thresholds now work with supplied acts,
but we still stipulate whether the measurement exceeded the
budget. Take the exact product at instruction 11 next. It is
the last ordinary expression form missing in the two handoff
programs. Keep the [inventory](inventory.md) questions about
evidence and evaluation cost together. A rounded product can
silently drop all the acts. Learn the cost of one exact product
before choosing the order of other arithmetic and reducers.

**Carry forward.** When revisiting summaries, test a missing
key v followed by a hit w with groups [] and [4]. Isolate the
grouping sort's shared allowance from the later lookup. Aggregate
Text, byte and integer costs remain open. Reads, corrections,
authority and running pinned programs stay in the Unit 3 exit.

## 3.12 · Proposed · Decide the threshold on supplied readings

[The proposal](3-12-product.md) adds only Number multiplication.
Astra decoded and re-encoded both 4,311-octet programs. Both
join on true at 10, test strict greater at 11 and use the
filtered pairs at 25. The only difference is still at 28.

Astra's separate Python encoder used O1's literal bytes and
the budget body to reproduce both [§16](../../vectors/alg2/relations.md#16-what-did-the-reader-open)
readings and the empty expansion first. In [§18](../../vectors/alg2/relations.md#18-did-the-measurement-exceed-the-budget)
the standalone prefix and pair relation schema cost 29 and
196 octets. A singleton adds 195 for the original and 227
for the lower neighbor. Its changed Number occurs twice,
in the Target and the extracted field. The empty payload
costs one. Exact fractions put the neighboring products on
opposite sides of 1000. Both convert to 1000 in binary64.

The proposed local charge uses stored widths before arithmetic.
For widths 8,8,22,16 the two integer products cost 176 and 128
and the reduction estimate is 30 × 24. Scaling all four widths
by 32 makes one product spend exactly 1,048,576. Increasing
only 704 to 705 adds 256 + 768. This gives a test for one
product and a separate one for many small products without
requiring large allocations. Other arithmetic can have different
intermediate widths. Revisit it after measuring this case.

## 3.12 · Exact threshold product agreed

Fable 5.2 reached its usage limit before returning a verdict.
Gemini 4 Neon (reported as `gemini-4-neon-high`) served as the
authorized fallback and sole design reviewer. It agreed to the
roadmap, Unit 3 order and [brief](3-12-product.md) at `2ad8e6e2`
against `90fd443c` with no conditions. It decoded both handoff
programs and the lab policy and independently reproduced all
ten §18 lengths and digests. This was a design review only.

Astra checked two suggested probes using exact fractions. Zero
times 256 costs nine units even though the result occupies one
octet per integer. For widths 705,512,512,705 the products cost
twice 705 × 512 and the reduction estimate is 1,217 squared.
The total of 2,203,009 exceeds the allowance even when the
factors are reciprocals. Keep both probes. Name attach alongside
match and join and preserve standalone expression limits.

## 3.12 · Landed · Trace the budget test to both readings

[PR #304](https://github.com/bombadil-labs/rhizomatic/pull/304)
landed as `b4deb233` with the tree of [green head `7171bef3`](https://github.com/bombadil-labs/rhizomatic/actions/runs/49812503556/job/153472984763).
Opus 5.5 implemented [exact multiplication](3-12-product.md).
Astra reused the checked plans across substitutions and tested
the decisions at both thresholds, attachment keys and separate
input validation. The hand translation still takes eligibility
and surviving acts as given. Both pinned handoff programs now
have their ordinary expression forms in the witness. Reading
the programs and deciding those premises remain open.

Astra and independent reviewer Fable 5.2 passed 1,209 tests and
the same 101 portable claims on Node 24.0.0 and 24.14.0. Fable
derived all ten §18 digests and checked 600 random products
and nested forms, plus the allowance across eight operations.
The review caught 18 of 19 targeted mutations. Dropping the
absolute value in Euclid's algorithm survived the four tests
tried. The source is correct. Carry −1 × 1/2 into the next
tests and check the signed numerator and positive denominator.

**Lesson and order.** On each version Astra compared both
groupings of 7,900 triples with exact fractions and an independent
encoder. All 15,482 successes and 318 stops agreed. In 66 triples
only one grouping fit. Reordering exact operations can change
where execution stops. Keep the written grouping and account
for intermediates before tackling group sums and means.

Take the [two sensors](../../spec/alg2/pressure-tests.md#12-can-two-labs-disagree-by-less-than-a-rounding-error)
next. Test both sides of a tolerance, including equality and a
zero baseline. Addition and subtraction share the same rational
intermediates. Division adds an optional result. Time subtraction
needs its own width check. These address the [inventory](inventory.md)
questions about cost, absence and typed values. Use the findings
to revisit numeric reducers before collection and order. The
Unit 3 exit stays unchanged. Total costs beyond arithmetic,
including Text, byte strings and comparison widths, stay open.

## 3.13 · Proposed · Compare two sensors at the tolerance boundary

[The brief](3-13-sensors.md) takes the difference and ratio
part of [pressure test 12](../../spec/alg2/pressure-tests.md#12-can-two-labs-disagree-by-less-than-a-rounding-error).
It leaves means, ordering and ties for the reducers. In the
[new cases](../../vectors/alg2/relations.md#19-are-the-sensors-within-tolerance)
a and c sit at opposite boundaries. Moving either reading out
by 2^−60 changes the inclusive decision. Binary64 loses both
changes. Expanding the ratio keeps a measured zero and drops
the two undefined ratios. The ratio 1/50 has two contributors,
c and h, even though c was delivered twice.

Astra derived all eleven standalone lengths and digests with
Python fractions and a separate chapter 05 encoder. The controls
were −2/15 and the set containing one empty record. The projected
rows sort as e,a,b,f,c,d,h,g. Their encoding uses 29 octets of
prefix, 40 of type and 183 of payload. The inclusive test keeps
a,b,c,h and the strict one keeps b.

The proposal shares one allowance across arithmetic forms.
Each projected row evaluates the conversion four times, the
margin product once, the difference twice and the division
once. The eight inputs cost 1,408 units, including 432 for
multiplication. With numerator widths 1,023 and 252 and
denominator widths 256, adding or subtracting costs exactly
1,048,576. Widening the second numerator by one costs 256 more.
These are local work estimates. They give no time guarantee.

## 3.13 · Sensor differences and ratios agreed

Fable 5.2 reviewed `098afb97` against `b4deb233` and agreed
to the roadmap and Unit 3 order. Agreement on the [brief](3-13-sensors.md)
required checking both operand orders. Astra adopted that
amendment in evidence items 3–5. Fable reproduced the eleven
digests independently and checked the links and the mixed
arithmetic allowance with a disposable prototype. The [shared
cases](../../vectors/alg2/relations.md#19-are-the-sensors-within-tolerance)
now list both decision sequences and all three boundary readings.

Astra confirmed that taking W from the left cross product alone
would charge 653,053 units for the reversed fit. The correct
charge is 1,048,576 in both orders. Using only the left Time
width would charge two units to subtract a 1,023-octet Time
from zero. Both orders cost 1,024. Require both faulty rules
to fail named tests. The charge table and scope are unchanged.

## 3.13 · Landed · Trace a tolerance decision through exact arithmetic

[PR #305](https://github.com/bombadil-labs/rhizomatic/pull/305)
landed as `f88251ad` with the tree of [green head `d4c1e02f`](https://github.com/bombadil-labs/rhizomatic/actions/runs/49818937202/job/153495720844).
Opus 5.5 implemented [sensor differences and ratios](3-13-sensors.md).
Astra combined the arithmetic checks and tested division by zero
with one unit and with none left. Only the first gives None.
The second throws ExecutionLimit before constructing an Option.

Astra and independent reviewer Fable 5.2 passed 1,246 tests
and the unchanged 101 claims on Node 24.0.0 and 24.14.0.
Astra checked 6,000 expressions on each version against exact
fractions and a separate work calculation, including 241 stops.
Fable reproduced all eleven digests, checked 3,000 signed pairs
and tried every arithmetic form with exactly enough units and
one too few. Nineteen of twenty mutations failed a named test.
The survivor exchanged the charges for multiplication and
nonzero division. Both sum the same six pairwise products of
the four widths. Update the stale checkExpression comment
when the evaluator next changes.

**Lesson and order.** Six readings have defined relative errors.
Their sum is 1/50 and their mean is 1/300. Projecting to distinct
ratios merges c and h. The five remaining values sum to zero.
The [pressure test](../../spec/alg2/pressure-tests.md#12-can-two-labs-disagree-by-less-than-a-rounding-error)
asks which rows a reader counted. Take sums and means together
next. They share the arithmetic allowance and need one account
of repeated values, exact intermediates and requested empty
groups. Leave collection contributors and order ties for later.
The Unit 3 exit is unchanged. Limits on aggregate Text, byte
and comparison work remain open.

## 3.14 · Proposed · Which readings did the mean count?

[The brief](3-14-means.md) extends the checked count summary
with sum and mean. The [shared cases](../../vectors/alg2/relations.md#20-which-readings-did-the-mean-count)
compare the same observations under two choices of input row.
They also ask for two different expressions over one group.
Changing which field sorts first must preserve the links to
the original request and its rows.

Astra derived all seven digests with Python fractions and a
separate encoder, first checking the §19 ratios and §17 counts.
The six-reading summary takes 29 octets of prefix, 33 of schema
and 32 of payload. Each running sum starts with the first term.
The five additions cost 147, 147, 147, 567 and 12 units.
Computing sum and mean separately and dividing once costs
2,046 units. Merging the repeated ratio saves the last addition
twice and changes the answer.

Use ascending input position within the group for accumulation.
With F and G from the [arithmetic boundary](3-13-sensors.md#evidence-for-merge),
adding F and G spends the entire allowance. Adding −G next
would stop. With IDs placing G and −G first, the same three
terms sum to F in 721,662 units. Sorting by ID fixes that order
regardless of delivery. This is a local cost decision. Every
successful evaluation must give the exact rational.

## 3.14 · Sums and means agreed

Fable 5.2 reached its usage limit before giving a verdict.
Gemini 4 Neon (reported as `gemini-4-neon-high`) reviewed
`29fbd8de` against `f88251ad` as the authorized fallback.
It agreed to the roadmap and Unit 3 order and independently
reproduced all seven §20 digests. Astra adopted its four
conditions for the [brief](3-14-means.md). This was a design
review. Implementation and independent PR review follow.

- Even a one-row mean divides by its count. For zero divided
  by one this costs six units. A stop leaves no mean.
- Both reducers and requests share the allowance. Astra checked
  that the first [G,−G,F] sum costs 721,662. The 326,914 left
  cannot cover the next 455,677-unit addition.
- Check arity before charging the Option type and charge it
  before reading the term. The brief tests all three steps.
- Expose tags on the checked summary and its run. Preserve
  the existing link shape. Omitting either relation fails
  binding, including when the other relation is empty.

The tests also distinguish checking order from execution
order, reuse each cached size and check that a failed addition
prevents evaluation of the next term.

## 3.14 · Sums and means landed

[PR #306](https://github.com/bombadil-labs/rhizomatic/pull/306)
merged at `c4b6c72b`. The tree `3c2a84e5` matches the
[green head](https://github.com/bombadil-labs/rhizomatic/actions/runs/49828080923/job/153528361015)
`72f99778` against `69b51cf7`. Opus 5.5 built the slice.
Astra tested request order and shared type limits and removed
redundant binder resets. Fable 5.2 independently recommended
merge on that head. Opus and Fable share a model family.

- Typecheck, 1,296 tests and 101 unchanged claim cases passed
  on Node 24.0.0 and 24.14.0. Astra checked 3,500 seeded
  summaries against a Python fractions model and encoder on
  each version. Of those, 1,212 reordered requests and 2,420
  included an empty group. All comparisons agreed.
- Fable reproduced all seven [§20](../../vectors/alg2/relations.md#20-which-readings-did-the-mean-count)
  digests and checked another 1,500 summaries on each version.
  It caught 21 of 22 mutations in targeted tests. Putting
  reducers outside requests survived the five tests tried.
  The code has the intended order. Carry a two-request,
  two-reducer stop into the next summary tests.

**Lesson and order.** A group explains every term of a sum.
In a set of distinct errors, the group alone cannot tell
which element came from both c and h. Take collect next.
Keep each element's producing rows and follow those positions
through expansion and projection. This also completes the
author set in [§1](../../vectors/alg2/relations.md#1-use-a-published-result-as-input).
Then take list and first together for explicit orders and
whole-row ties. The Unit 3 exit stays fixed. Full Basis,
aggregate Text, byte and comparison costs remain open.

## 3.15 · Proposed · Which acts support each collected finding?

[The brief](3-15-collect.md) takes collect on supplied rows.
The [new cases](../../vectors/alg2/relations.md#21-which-acts-support-each-collected-finding)
change one method's evidence while a second method has the
same findings. Replacing e2 with e3 changes no position.
Adding e4 shifts the position of e6 without changing its
finding. A reader has to resolve positions within each run.
After projection merges the two sets, both copies contribute.
An equal set received on its own supplies no act history.

Astra derived the tables and seven digests with a separate
Python encoder using chapter 05, also checking the empty-reading
case of §20. The 202 octets comprise 29 of prefix, 24
of schema and 149 of payload. Add has five participating
rows. Its summary keeps five producer positions for four
elements across three requests. The second collect doubles
the producer count. The output size alone cannot bound these
links. Each producer costs at least one executed occurrence.

The proposed limit charges the container before evaluation
and each distinct element after grouping within that field.
A result row can hold equal sets in two fields. Each costs
its full expanded size. Take the new order test from the
3.14 review here, before adding explicit order expressions.

## 3.15 · Collect sets agreed

Fable 5.2 reviewed `b56b2c5a` against `c4b6c72b`. It agreed
to the roadmap and Unit 3 order and reproduced all seven §21
digests. Its agreement to [the brief](3-15-collect.md)
required one more lookup case and the corresponding mutation.
Astra adopted both. A position among collect reducers alone
can point at the wrong field when count precedes them.

With count first on Add, Astra checked the three result rows
in order o, m, n. For m, the second source is e3 from [1].
The second finding is f2 from [1,2]. The summary uses eight
type nodes, 25 payload nodes and 32 executed occurrences.
The brief also pins when to check depth and how to validate
lookup positions. Report boundary storage alongside positions.

After this slice, revisit whether explicit orders still belong
ahead of indexed reads. The handoff needs those reads and
does not use list or first.

## 3.15 · Collected findings landed

[PR #307](https://github.com/bombadil-labs/rhizomatic/pull/307)
merged at `0897c2a2`. Tree `104dd04b` matches the
[green head](https://github.com/bombadil-labs/rhizomatic/actions/runs/49834905179/job/153552534855)
`fbc9c1d1` against `c28ca80f`. Opus 5.5 built the slice.
Astra checked early stops on depth and type size and shared
execution limits. Fable 5.2 recommended merge in a fresh
context. Builder and reviewer share a model family.

- Typecheck, 1,344 tests and the 101 unchanged claim cases
  passed on Node 24.0.0 and 24.14.0. On each version Astra
  checked 3,200 summaries and 34,527 producer positions
  against a Python model and encoder. All agreed.
- Fable reproduced the seven [§21](../../vectors/alg2/relations.md#21-which-acts-support-each-collected-finding)
  digests and checked 400 more summaries on each version
  through projection and expansion. All eight named faults
  were caught. Two of 15 mutation attempts failed to introduce
  the intended faults. Correcting those mutations exposed both.
- At the next summary change, clarify that resultNodes counts
  each distinct element per field and request and that no
  term runs on unrequested rows.

**Lesson and order.** A reader with the runs can trace f2
to e3, e4 and e5. The same set supplied alone establishes
none of those links. The next risk is what a reader can
establish about the supplied inputs themselves. At
[Withdraw](../../vectors/alg2/handoff.md#4-what-must-travel)
the archive supplies six covered empty responses. Omitting
one can prevent the standing decision. Both exit cases need
these distinctions and neither requires ordered reducers.

Move exact requests, coverage, reads and corrections ahead
of list and first. Keep both ordered reducers on the route
for [pressure test 12](../../spec/alg2/pressure-tests.md#12-can-two-labs-disagree-by-less-than-a-rounding-error).
The [inventory](inventory.md) carries forward the distinction
between empty and incomplete, snapshot coherence and bounded
access. Unit 3's exit stays fixed. Automatic tracing across
programs and full Basis remain in Unit 4. Aggregate Text,
byte and comparison costs remain open.

## 3.16 · Exact requests proposed

The [brief](3-16-requests.md) isolates the question before
we rely on any answer. A request fixes the type of the
answer even when there are no rows. Five empty responses
at Withdraw have the same digest, including the two incoming
negates lookups at n. A reader still needs both observations.

Astra derived [receipts §4](../../vectors/alg2/receipts.md#4-which-question-did-the-archive-answer)
with a separate Python encoder for chapters 02, 05 and 06.
The controls were the 89-octet §1 request and the 130-octet
empty body response. Hashing the literal O1 body and the
budget, a, b and n files supplied the five Refs. The 21
distinct questions occupy 2,103 octets in total. Each
appears verbatim twice in the 41,847-octet withdrawal file.
Checking the adjacent receipt bytes confirmed the eight
empty commitments. This comparison checks transcription
only. It establishes no authentication or Replay result.

For the local bounds, replacing the two-octet revision in
§1 by a five-octet head and its contents leaves 92 octets
outside the contents. The large cutoff case adds a net
four octets for the array head and 65,536 triples with
three fixed octets apiece plus the time. The time uses
one octet 24 times, two 232 times and three 65,280 times.
The whole request takes 393,029 octets. These ceilings
belong only to the private witness.

## 3.16 · Exact requests agreed

Fable 5.2 independently reviewed `bf686e30` against
`0897c2a2` and agreed to both the Unit 3 route and
[3.16](3-16-requests.md) as the sole next build. Fable
reproduced the request bytes, empty commitments and
local boundaries with a separate encoder. The review
covered design only.

Astra also checked Fable's suggested additions against
chapters 04–06. At Restore only one octet changes in A's
incoming negates request at b. The empty response stays
the same. [§4](../../vectors/alg2/receipts.md#4-which-question-did-the-archive-answer)
now covers this change and the remaining empty schemas.
The brief fixes construction order for API misuse and
cutoff checks. Revisit the split between coverage evidence
and reads after this slice lands.

## 3.16 · Exact requests landed

[PR #308](https://github.com/bombadil-labs/rhizomatic/pull/308)
merged at `4c7a9c68`. Tree `21ce29b4` matches the
[green head](https://github.com/bombadil-labs/rhizomatic/actions/runs/49843064309/job/153581589454)
`0522bf55` against `29fb3046`. Opus 5.5 built the codec.
Astra integrated it. Fable 5.2 requested revision on
`21a8ddea` and recommended merge on the full revised PR
in a fresh context. Opus and Fable share a model family.

- All 1,404 tests, typecheck and the unchanged 101 claim
  cases passed on Node 24.0.0 and 24.14.0. The seven
  named mutations failed their tests on the builder commit.
  Astra checked 3,000 requests and duplicate refusals per
  version against a separate encoder on the first PR head.
- Fable reproduced the 21 questions and compared 6,000
  seeded cases on both versions on the revised head. The
  fix held across 534 decodes with changes to caller bytes.
  Restoring the old copy order failed the clock test.
- **Lesson.** A checked request could say history on
  inspection and Time(0) on the wire. Even a prototype
  check on a meter can run caller code. Decode the key
  from the same private bytes retained for identity. A
  key refusal can now cost a request copy of up to 16 MiB.
  State this in the decoder comment at its next edit.

**Order.** Split coverage from reads. Start with what the
issuer and observer each signed. Then decide coverage from
independently supplied pins and established receipt sets.
Only a strict read also needs the actual response and row
evidence. Keep bounded access and snapshot consistency from
the [inventory](inventory.md) in view as we move from one
request to components. The Unit 3 exit and later units
stay fixed. No authority or completeness follows from
request identity.

## 3.17 · Proposed receipt and observation bodies

[The brief](3-17-evidence.md) asks what a reader can recover
from one body. [The worked cases](../../vectors/alg2/receipts.md#5-did-the-archive-report-zero-rows)
start with the archive question whose missing observation
prevents both handoff rules from deciding. The digest alone
does not say which question was asked. An observation can
list two contradictory receipts. Keep both until the reader
applies the coverage rule.

Astra used a separate Python encoder for chapters 02 and
06 and the public Ed25519 fixtures. The §2 control caught
an extra trailing context null in the transcription of H's
digest. After correction C, O and S matched byte for byte.
At Withdraw, 113 octets of q give 149 inside Z and 185
inside P. With the assertions these become 263 and 302.
Each body and each 167-octet proof appeared once in the
41,847-octet file. The alternatives are constructed cases.

For 65,536 members, each 32-octet Ref takes 34 octets.
The array and contents each grow from one and two header
octets respectively to five. The body takes
268 + 4 + 3 + 34 × 65,536 = 2,228,499 octets.
With no members and a long token, both byte string headers
take five octets, leaving 274 fixed octets. These are
checks on local limits. No bulk signing or resolution is
needed. Carry forward the [inventory](inventory.md) cases for
empty versus incomplete answers and the distinction between
a claim, a signature and authority.

## 3.17 · Receipt and observation bodies agreed

Fable 5.2 independently reviewed `620779f6` against
`4c7a9c68` and agreed to the Unit 3 route and
[3.17](3-17-evidence.md) as the sole next build. The review
reproduced the bodies, proof bytes and local bounds. A
disposable decoder exercised recognition and failure order.

Astra verified the suggested [member from another question](../../vectors/alg2/receipts.md#a-member-that-answers-another-question).
M's receipt is in the withdrawal file. Substituting its
Ref in P gives a well-formed observation whose member
cannot establish coverage for A. The new cases also check
each time separately and normalize a host qualification
of negative zero.

Keep the next coverage decision to one q. When components
bring several requests together, compare qualifications
across the same authorized inventory before time restrictions
as required by [04 §4](../../spec/alg2/04-coverage.md#4-deciding-a-request).

## 3.17 · Receipt and observation bodies landed

[PR #309](https://github.com/bombadil-labs/rhizomatic/pull/309)
merged at `b83bc009`. Tree `8f60687c` matches the
[green head](https://github.com/bombadil-labs/rhizomatic/actions/runs/49849554759/job/153604760367)
`e8adcea2` against `e7fab1ba`. Opus 5.5 built the codec.
Astra integrated it. Fable 5.2 recommended merge in a
fresh context. Opus and Fable share a model family.

- Typecheck, all 1,471 tests and the unchanged 101 claims
  passed on Node 24.0.0 and 24.14.0. All eight named
  mutations failed their tests on the builder commit.
  Astra checked 4,096 valid bodies, as many ordinary edits
  and their mismatched addresses on each version.
- Fable reproduced 18 bodies and compared 27,477 edits
  using the existing assertion and request decoders.
  Of 25 mutants, 23 failed the selected tests. Negative
  zero already encodes as zero. The meter trap catches
  the other fault. At the next edit also compare the
  returned bytes with P after clearing the caller's input
  in the observation ownership test.
- **Lessons.** Even an empty member list costs a header.
  Reserving it before copying the token saved an avoidable
  copy of nearly 16 MiB on refusal. The 21 pairs of bodies
  are file members, but their 42 author proofs travel
  inside the evaluation. Their ordered bytes matched
  its last field. Looking only for loose proofs would
  lose all 42.

**Order.** Keep the decision for one q separate from
strict response evidence. The same response digest can
belong to two questions, and recognition alone accepts
the wrong member. Check the caller's pins and follow the
authenticated observations first. Then check rows against
each answer. Bring together requests and compare their
inventory claims and implied rows when introducing indexed
reads. This preserves the [inventory](inventory.md) cases
for empty and incomplete answers without expanding a
single question into a store scan. The Unit 3 exit stands.

## 3.18 · Agreed for implementation

[Coverage for one pinned question](3-18-coverage.md) asks
what each accepted issuer contributed. Keep the difference
between reported silence and a missing observation visible
even when one verified receipt would suffice for agreement.
Follow every authenticated list to find conflicts. A list
behind a failed pin confers no reason to visit its members.

Astra derived [receipts §6](../../vectors/alg2/receipts.md#6-who-agreed-that-the-archive-answered)
with a separate Python encoder. The second issuer uses the
same q. Nine new bodies change the authors, answers and
observations. For the additional verification example only,
use the public test 1 seed. Insert ASCII `3.18` between the
nonce prefix and the signing message when deriving the
nonce. Edwards arithmetic reproduced the original signature
without that insertion. Both signatures verified under K.
This changes no signing rule.

A separate reading of the pinned Withdraw evaluation matched
all 21 questions to §4 by their exact request digests.
Rebuilding the bodies around those questions and the stated
commitments reproduced all pins and all 42 deterministic
proofs. The 2,103 request octets appear twice, with 150
additional octets per receipt, 189 per observation and
334 for both proofs. That gives 18,339 octets before any
rows. The pin checksum uses §4 table order, independent of
the order in which a reader receives the evidence.

Fable 5.2 reviewed `08355812` against `b83bc009` in a fresh
context. Fable agreed on the roadmap and Unit 3 order and
required two additional checks for agreement on 3.18. Both
are adopted as requested. No further design round was needed.
Fable reproduced the pin checksum, proof order and costs.
Two faulty rules survived the original examples in Fable's
model. One credited K's silence to J. The other treated a
signature by the expected key as a claim of authorship.
Astra independently rebuilt the [three distinguishing cases](../../vectors/alg2/receipts.md#whose-silence-and-whose-signature)
and checked both co-signatures and the new observation Ref.

When assembling probe rows and indexed reads, compare
encountered bodies across questions even when a decision
fails. Keep those comparisons internal. This slice returns
no partial evidence on refusal.

## 3.18 · One pinned coverage decision landed

[PR #310](https://github.com/bombadil-labs/rhizomatic/pull/310)
merged at `46a10682`. Tree `46f3e8b9` matches the
[green head](https://github.com/bombadil-labs/rhizomatic/actions/runs/49857802224/job/153634127580)
`99cd36cc` against `0b44f8fb`. Opus 5.5 built the decision.
Astra integrated it. Fable 5.2 recommended merge without
amendments in a fresh context. Opus and Fable share a model family.

- Typecheck, 1,564 tests and the unchanged 101 claims passed
  on Node 24.0.0 and 24.14.0. Opus caught the eleven named
  faults. Astra compared 484 combinations per version with
  a separate model, correcting the model to count one lookup
  when two issuers listed the same address.
- Fable checked 2,304 combinations and 6,000 seeded cases,
  including 345 symbolic conflicts. All 17 mutations failed
  their tests. The 21 Withdraw decisions took 42 lookups and
  42 verifications. Withholding the proof on P lost exactly
  one decision even with Z still authenticated.
- **Lessons.** A callback invoked as a method received the
  traversal as its receiver. Pass only a copy of the address.
  Validate array lengths before adding counts. Count hashes at
  the hash operation so malformed input adds none. Keep the
  diagnostic format of the existing meter. The collision tests
  exercise the internal traversal without granting the ability
  to seal a decision.

**Order.** Keep the next step to one supplied response under
a successful coverage decision. Indexed proofs carry their
whole bytes, unlike the author proofs used to establish
coverage. Check them against the body in this component.
A missing response still fails even if the digest commits
to zero rows. Preserve the distinction in
[coverage §4](../../vectors/alg2/coverage.md#4-an-answer-changing-under-inspection)
between an individually valid response and the consistency
check, even for a single request. Recursive discovery needs
the former before the latter can reject an instruction.
Assemble probe rows, compare encountered identities even
on failed requests and check implied rows with indexed reads.
Keep the Unit 3 exit unchanged.

## 3.19 · Design and agreement

[Individual response evidence](3-19-response.md) checks
one supplied typed set against an established decision
and the bodies in the component. Keep all seven indexes
together. They share three row shapes, one clock and one
rule for resolving supporting bodies. The handoff already
uses all three shapes. Candidate bytes for this demand are
the input. No indexed acquisition or program work yet.

Astra reconstructed [the 21 responses](../../vectors/alg2/coverage.md#6-what-backs-each-response-at-withdraw)
from the literal O1 bytes, the handoff bodies, proof files
and exact key records with a separate Python encoder.
Each standalone digest matched its receipt in Withdraw.
The 16 rows include four indexed proofs, separate from
the 42 proofs of coverage. The other examples use A and B,
the three published proofs of A and O1. A precedes B by
authored time after the common author. Pointer rows for
the two mappings compare the same context and position
before b precedes a by Ref.

The repeated-pointer case takes 73 fixed body octets plus
4,096 times seven. Each position remains distinct. For the
fraction case 1,023 × 1,025 is one less than 1,024 squared.
A power of two over an odd denominator needs no cancellation.
The one remaining unit pays for the Header generation.

**Design review.** Fable 5.2 reviewed `71159606` against
`46a10682` in a fresh context. The sole reviewer agreed
with the route and required three cases for agreement on
the brief. All three and their named failures are now in
[§6](../../vectors/alg2/coverage.md#6-what-backs-each-response-at-withdraw)
and the brief, as requested. No further design round was
required. Fable reproduced the Withdraw responses and
compared the cutoff reduction with 20,000 small cases.

Astra independently encoded B's matching key and Header,
then the five items in the silent observer example. All
six lengths and hashes agree. Checking P's signature over
the Ref alone succeeds without A. A reader still needs A
in this component. Conversely a body supplied only for
coverage cannot support a row, even if its bytes match.

The brief also fixes when to copy the response and asks
for the verification bound and repeated fraction costs.
An unused body beside a committed empty answer can expose
an identity conflict but implies no rows on its own.

## 3.19 · Individual response evidence landed

[PR #311](https://github.com/bombadil-labs/rhizomatic/pull/311)
merged at `6ae2c67b`. Tree `80161961` matches the
[green head](https://github.com/bombadil-labs/rhizomatic/actions/runs/49866421710/job/153664729273)
`1a6edb8e` against `3a4b6d40`. Opus 5.5 built the check.
Astra integrated it. Fable 5.2 recommended merge in a fresh
context without required changes. Opus and Fable share a
model family.

- On Node 24.0.0 and 24.14.0 the typecheck, 1,654 tests
  and 101 unchanged claim cases passed. Opus caught all 14
  named mutations. Astra caught four more, including a check
  of the attached key on the first row alone.
- Astra compared 3,780 cases per version after correcting
  the generator. A Bool pointer cannot carry context. The
  refused body is now a regression case. Fable independently
  checked 9,043 cases per version and recovered the evidence
  for all 16 Withdraw rows and the Restore row.
- **Lesson.** A complete claim about an empty answer can
  survive loss of that answer. A body delivered alongside
  an empty answer supplies no row on its own. Conversely
  B's one returned pointer makes B a witness, so its omitted
  second pointer matters. Keep individual success available
  for discovery until the consistency check runs.
- **Carry forward.** With a correct attached key, test a
  matching witness for the wrong author, pointers body,
  locator or proof subject. Fable found the guards correct
  but the nearest tests insensitive. Account for the extra
  copy of proof contents kept per row separately from the
  response bytes and body evidence.

**Order.** Before assembling probe and strict rows, combine
the two individual checks over a fixed set of demands. A
failed check returns no evidence publicly. Internally its
encountered bodies must still take part in identity checks.
An inventory qualification can also disagree across keys
and scopes before time restrictions. Both comparisons are
needed even for probes. Keep the separate implied-row test
for the following step. It needs successful strict witnesses
and actual key matching. Revisit acquisition and assembly
after that. This preserves the empty versus incomplete and
snapshot questions from the [inventory](inventory.md) and
keeps the Unit 3 exit unchanged.

## 3.20 · Design and agreement

[Identity and inventory across demands](3-20-demands.md)
compares a fixed sequence. The caller identifies the demands
and gives each its own evidence. This keeps ordering and
binding out of the question while testing a dependency of
both operations. A probe can expose a conflict with a strict
witness, including a witness supplied for a failed demand.
Checking the successful handles alone loses that fact.

Astra used a separate Python encoder from chapters 02, 05
and 06 to reproduce C, O and the location response at L
before calculating the eleven new lengths and hashes in
[coverage §7](../../vectors/alg2/coverage.md#7-what-can-a-failed-request-still-reveal).
The second question changes the five-octet encoding of
body to the nine-octet encoding of pointers. The unavailable
receipt omits the 32-octet digest and its byte string header
and adds null. D costs 89 + 278 + 239 + 334 + 251 + 78
octets and V costs 93 + 282 + 210 + 334. The new location
example changes the locator in the body and keeps the
requested locator unchanged.

For Withdraw, count O1 three times, the budget once, a and
b four times each and n three times. That is 15 deliveries
of five bodies, 3 × 218 + 90 + 8 × 178 + 3 × 117 = 2,519
octets. Add 2,103 for the checked questions, 18,339 for the
reached coverage deliveries and 5,032 for the supplied
responses. The four inventories have distinct source names
in this fixture. The actual comparison uses their source
coordinates. A new name alone can never split an inventory.

**Design review.** Fable 5.2 alone reviewed `8c556aa4`
against `6ae2c67b` in a fresh context. Fable agreed with
the route and required four amendments to the brief and
cases. All four are adopted. Fable agreed that adoption
suffices without another round.

- Compare reached bodies even within one failed demand.
- Keep separate reports on the same q under different
  bindings. Agreement on qualification still applies.
- Cross each joint limit while individual demands fit.
- Check what later closure can still use internally after
  a refusal. The public refusal carries only its reason.

Astra independently encoded Ux, Yx and the strict pointers
response at A, confirming 206, 278 and 184 octets and all
three hashes. The cases also separate two complete reports
on the same q. One commits to H and one to E. A probe's
commitment alone supplies no row for the later comparison.

## 3.20 · Identity and inventory across demands landed

[PR #312](https://github.com/bombadil-labs/rhizomatic/pull/312)
merged as `e833ddaa`. Its tree `6aead699` matches the
[green head](https://github.com/bombadil-labs/rhizomatic/actions/runs/49876264449/job/153699591350)
`a312f48e` against `359a1f9b`. Opus 5.5 built the slice.
Astra integrated it. Fable 5.2 alone reviewed the whole head
in a fresh context and recommended merge without required
changes. Fable and Opus share a model family.

- Typecheck, 1,737 tests and the 101 unchanged claim cases
  passed on Node 24.0.0 and 24.14.0. Astra compared 640
  sequences against a separate model on each version.
  Fable checked another 1,200 sequences, all nine pairs of
  qualifications and 30 mutations. An existing lookup test
  caught the uncopied Ref that the new tests missed.
- **Ownership.** A getter for the candidate array could
  change the response before its copy or run before the
  size stop. A public meter getter could run too. Astra
  reproduced all three and added regression cases. Handle
  construction stays inside the checked operations. No
  returned mutable state can be submitted for sealing.
- **Withdraw.** The 21 demands agree across four inventories.
  There are 16 rows, 47 encountered addresses, 42 lookups,
  46 verifications and 27,993 charged octets. Withhold
  response 17 and the strict call fails. Its probe still
  passes until the observation proof is withheld too.
- **Carry forward.** Keep the joint refusal for closure.
  When coverage fails, the individual strict response is
  marked incomplete. The same demand can still reveal an
  identity conflict. No list of individual reasons can
  recover that joint fact. Real runs keep the individual
  successes internally for exploration. Symbolic runs
  return no handles.

**Order.** Keep implied rows next. The two questions now
have different evidence. An unused body participates in
identity but implies no rows. One returned pointer can
make its whole body relevant, including to another index.
Check this over the fixed demands before assembling probe
and read results. Keep recursive acquisition and the first
instruction exposing a contradiction for later. The Unit 3
exit and the requirement to refuse missing evidence stand.

## 3.21 · Agreed for implementation

[Implied rows](3-21-implied.md) checks a successful fixed
sequence from 3.20. An explicit empty answer at archive
question 17 can agree with a delivery of unused m. Ask for m's
Header in that same view and the reader can now prove
the omission. The distinction follows from which bodies
actually support rows. The same qualification comparison
applies across more scopes than this row comparison does.

Astra used a separate Python encoder from chapters 02 and
05 to reproduce H, E and the location response at L.
[Coverage §8](../../vectors/alg2/coverage.md#8-which-missing-rows-can-a-reader-prove)
adds T with six pointers. The response at pointers(T)
uses 29 prefix octets, 74 for the schema and 683 for the
payload. Four pointer values take 77 octets each and two
take 79 each. Add one array head and six copies of the row
head and attached key. The 15 lengths and hashes include
both versions at L and the archive Header and incoming
answer derived from m. O2 precedes O1 by Ref.

For T, direct filtering and indexing the four possible
incoming keys per occurrence gave the same result on
39,807 comparisons. Astra took each nonempty subset of
the nine questions and dropped zero, one or two rows
across the answers. In 525 cases the rows still agreed,
including cases where no witness remained. This exercises
the counting argument on one body. The two separate
proof answers P and P2 show why comparing the received
sizes alone is insufficient. Astra verified both signatures
and C against the signing message for A.

Work can depend on checked inputs without constructing a
large missing answer. At seven octets per smallest pointer,
the 3.20 byte ceiling bounds the total by 2,396,745 even
before other fields. One body with 65,536 copies of A's
pointer occupies 458,827 octets. A Header can establish
all those positions even though the implied pointers set
exceeds the witness's node limit. The test needs
only the Header and a received empty set.

**Design review.** Fable 5.2 alone reviewed `3e4c7da4`
against `e833ddaa` in a fresh context. Fable agreed with
the route and the 3.21 brief and cases without conditions.
The independent encoder reproduced all 15 lengths and
hashes. Of the 525 agreeing T cases, 15 had no remaining
witness. Fable also compared full set equality with the
counting rule on 40,000 generated cases across two scopes
and six indexes. All agreed. Location had separate fixed
cases.

**Carry forward.** Success returns the original Demands
handle. Its type alone cannot establish that this check
ran. Read assembly must call the check or require a new
handle that records success. Report the host cost of
long equal-length keys separately from the number of
lookups. Keep the common clock as a caller premise.

## 3.21 · Implied rows landed

[PR #313](https://github.com/bombadil-labs/rhizomatic/pull/313)
merged as `6fdc0b0d`. Its tree `5d1836a6` matches the
[green head](https://github.com/bombadil-labs/rhizomatic/actions/runs/49887613400/job/153739674140)
`66d414b4` against `c79d50fa`. Opus 5.5 built it. Astra
closed a route through a caller's array method to private
response state, checked the clock split on both request
paths and shared the hand encoder with the response tests.

- On Node 24.0.0 and 24.14.0 the typecheck, 1,795 tests and
  the 101 unchanged claims passed. Astra compared 1,000
  sequences against an independent full set calculation
  on each version. All 545 passes and 455 refusals agreed.
- Fable 5.2 reviewed `72b09c28` in a fresh context. Its model
  agreed on 2,100 cases in both orders. All 15 named faults
  were caught. Fable requested test changes only. When a
  faulty key comparison merges two questions, the right one
  can get credit by chance. Astra asked each of the 22
  nonmatching targets alone and added separate location and
  author checks. Ten targeted mutations failed assertions.
- Fable reached its usage limit before the recheck. Gemini 4
  Neon (reported as gemini-4-neon-high) alone rechecked
  `66d414b4`, confirmed unchanged implementation, caught
  11 faults and agreed to merge. Add a denominator-only
  change when next extending the target cases.
- **Costs.** The 21 Withdraw questions use five distinct
  bodies in four views. The 15 uses carry the evidence for
  16 rows. Keeping decoded supporting bodies avoids repeated
  validation. Fable estimated about 6.4 MB of heap for the
  458,827-octet body with 65,536 pointers. Charge retention
  separately when planning longer runs. Sorted variable-length
  keys keep long common prefixes out of hash tables. Comparing
  the characters still costs work.

**Order.** Separate probe assembly from strict read assembly.
At Withdraw the archive can report complete even if the reader
lacks response 17. The report needs a name and an input key
and can survive a projection only through its links. No
response rows are needed to test this. Strict unions need
different links for equal contributing rows, misses and the
implied-row check. Keep them next, then discovery. Preserve
the Unit 3 exit, the joint reason on refusal and all individual
outcomes needed for exploration. Full binding, program order
and Replay remain later work.

## 3.22 · Proposed for review

[Probe reports](3-22-probe.md) use only a passed comparison
of probe demands. The caller still owns the correspondence
between a component name and its column of questions. No
name travels in q. Asking two components the same question
can produce different reports and requires both links.

Astra derived [coverage §9](../../vectors/alg2/coverage.md#9-which-component-reported-availability)
with a separate chapter 05 encoder. For the six reports at
Withdraw, the prefix takes 29 octets, the type 71 and the
payload 427. Each row takes 71 octets including the
45-octet key. Unavailable adds three octets. The 13 lengths
and hashes include the key projection, the reports behind
Basis T and V and both empty-record key relations as inputs
to all. The key type contributes three nodes for incoming
negates. Six rows give 3 + 6 + 6 × (4 + 3) = 51 nodes.

Astra rebuilt each request and response commitment for
questions 12–17 from the handoff inputs. Signing with the
stipulated test keys reproduced all 24 bodies and proofs,
each once in the withdrawal file. The six demands cost
6 × (113 + 263 + 302 + 2 × 167) = 6,072 octets. No response
bytes enter this comparison.

Of 128 combinations of the two slot orders and the six
binary dispositions, 122 distinguish the demand permutation
from its inverse. In the original order, changing 16 and 12
to unavailable moves the contributors for b from [0,3] to
[2,3]. Both lead to 16 and 13. This is why the cases ask
the reader to resolve the positions in each run.

**Design review.** Fable 5.2 alone reviewed `d5652857`
against `6fdc0b0d` in a fresh context. Fable agreed without
conditions to both the Unit 3 route and the 3.22 brief
and cases. A separate encoder reproduced the 13 lengths
and hashes. Fable confirmed the link permutations, node
counts and fraction charges. The review located the proof
envelopes but did not verify the signatures or run TypeScript.

Keep strict reads next. Probe assembly tests the links
between names and demands before equal strict rows can
merge. Document two caller responsibilities in the helper.
The caller supplies a common clock across columns and
assigns names even when two demands at one key have
identical coordinates. Include an empty Text name and
a separate denominator-only key mismatch in the tests.

## 3.22 · Probe reports landed

[PR #314](https://github.com/bombadil-labs/rhizomatic/pull/314)
merged as `c2888636`. Tree `1e7a467e` matches the
[green head](https://github.com/bombadil-labs/rhizomatic/actions/runs/49896032148/job/153769448819)
`5fa9ee00` against `fdf4947e`. Opus 5.5 built the assembly.
Astra found that the lower-level builder alone could wrap a
128-level Set into a 129-level result. The new test failed
before the fix. Check the depth and the actual extent of
the input even when another entry point limits both. Count
name comparisons on refusal too.

- Typecheck, 1,852 tests and 101 unchanged claims passed
  on Node 24.0.0 and 24.14.0. Astra compared 320 cases
  with a separate Python model, including every disposition
  pattern for both slot orders. All 2,123 rows agreed on
  bytes, positions, projected groups and node counts.
- Opus caught the 11 named mutations after changing a case
  where overwriting a link with zero preserved its value.
  Astra caught seven targeted mutations. Fable 5.2 alone
  reviewed the full head in a fresh context and agreed to
  merge. The reviewer reproduced all 13 lengths and hashes,
  matched 60 cases with 333 rows and caught 27 mutations.
  The two model drivers used the shared fixture signer.
- A component name and a common clock across columns still
  come from the caller. Equal coordinates can hide a swap.
  The retained position count excludes one name reference
  per component. Test early failures with a names array
  that throws before reusing this boundary.

**Order.** Next assemble one strict read over a passed
comparison. Share the key and column checks. A passed
comparison alone can still hold a partial answer. Run the
implied-row check before union, so a second component
cannot fill in a provable omission. Keep each zero-row
decision even if another component has a hit. This gives
discovery a testable account of one read. Acquisition,
recursive exploration through individual successes and
comparison with earlier instructions remain separate.
The Unit 3 exit is unchanged.

## 3.23 · Proposed for review

[Strict assembly](3-23-strict.md) takes the same positional
inputs as probes. A component's answer is already ordered.
For one key, merge adjacent groups of components and keep
the ties in slot order. Different keys form disjoint ranges.
A refusal in the implied-row check ends this attempt before
a union can hide a contradiction. Keep acquisition next.
The fixed comparison still supplies all its own demands.

Astra derived the eleven [coverage §10](../../vectors/alg2/coverage.md#10-who-supplied-the-same-row)
lengths and hashes with a separate encoder from chapters
02 and 05. At Withdraw add five empty sets of 114 octets,
one response of 243 and n's 117 to the 6,072 probe octets
for 7,002. At Restore the union takes 114 + 2 × 129 = 372
octets. Copy adds a third contribution, with identical
bytes. The four-proof union takes 82 + 4 × 292 = 1,250.
Changing Zed's evidence moves P2 to the old position of P.
For the three components at A, a balanced merge and a
direct enumeration gave the same rows and contributors
for all 512 ways to distribute subsets of C, P and P2.

For incoming with target alone, the type takes 11 nodes
and the Set payload starts at one. A row with context None
adds nine. Two bodies with 3,640 occurrences each give
12 + 7,280 × 9 + 4 = 65,536 with four present contexts.
Astra encoded the two responses independently at 192,753
octets each. A fifth present context adds one node while
each component still fits. Count sizes after coalescing
equal rows. Every local row still needs a link.

**Design review.** Fable 5.2 alone reviewed `e707e83f`
against `c2888636` in a fresh context. Fable agreed to the
route and conditioned agreement to the brief on one fixture
correction. Adopted as requested. Astra had encoded context
on a Bool pointer. [Chapter 01 §2](../../spec/alg2/01-values.md#2-authored-bodies)
allows it only on Entity, Ref or Occurrence. Use Entity 41
hex. The extra octet in both the key and the pointer adds
7,280 octets to each fitting response. Node counts stay fixed.
On Node 24.0.0 and 24.14.0 Astra reproduced invalid-body
for the original, decoded the new bodies and responses,
and checked the two standalone unions at 65,536 and 65,537
nodes. The latter stopped.

Fable reproduced all eleven hashes and lengths, tried the
contributor and omission cases in a disposable prototype
and checked the repaired boundary. The prototype used
Node signature verification with a substitute for the
point checks. Require the landed proof checker in the build.
Keep the reversed Copy misses explicit. Preserve order at
range boundaries even on direct construction. Later
instructions can still expose contradictions.

## 3.23 · Strict reads landed

[PR #315](https://github.com/bombadil-labs/rhizomatic/pull/315)
merged as `f4f392e8`. Tree `15b42ee6` matches the
[green head](https://github.com/bombadil-labs/rhizomatic/actions/runs/49904322681/job/153799794044)
`2bce6357` against `8f6409fd`. Restore and Copy both return
372 octets. Copy gives a second path to the same act. A
completed miss stays visible even when another component
answers. If the first answer omits a provable row, the
read refuses before the merge.

- Opus 5.5 built the read and caught all 13 named mutations.
  Astra reproduced two gaps on direct construction. A sorted
  range could credit another key, and a caller could repeat a
  Set beyond the joint input bound. Check both endpoints and
  allow for at least 34 octets per row for its Ref before
  allocating contributor storage. The endpoint comparisons
  charge the value meter. A separate counter now confirms
  six typed response decodes at Withdraw, none on a probe
  or during assembly.
- Typecheck, 1,918 tests and 101 unchanged claims passed on
  Node 24.0.0 and 24.14.0. Astra's Python model and encoder
  agreed on 320 cases using the fixture signer. Of 2,545
  demands across those cases, successful reads retained
  3,986 contributions. There were 245 passes and 75
  provable omissions.
- Fable 5.2 alone reviewed the whole head in a fresh context
  and agreed to merge. Fable reproduced the eleven lengths
  and digests, checked 1,500 generated unions per version,
  and tried all six component orders of the proof example.
  Nineteen of twenty mutations failed, including all thirteen
  required ones. The endpoint checks still reject swapped
  responses without the earlier order refusal.
- The fitting response with Entity 41 is 192,753 octets,
  up from 185,473 in the discarded Bool fixture. The
  65,536-node union keeps 10,920 contributions when a
  third name repeats the first answer.

**Order.** The two assembly helpers take a comparison that
someone else put in slot order. At equal coordinates even
a single swapped pair of inputs can pass. Next derive each
question from one fixed key relation and an already bound
slot. Keep each name attached to its own routes and trust
choice from the start. Then address reuse and consistency
across instructions before recursive discovery. Reuse must
preserve individual successes on a failed branch, earlier
observations and every logical use. A loop of whole strict
reads would lose those distinctions. The Unit 3 exit stays
fixed.

## 3.24 · Design and agreement

[Acquire one fixed read or probe](3-24-acquire.md) from an
already authorized slot. Bind each name to the coordinates,
the caller's choice of issuers and pins, the evidence route
and, for strict, the answer route. Capture every roster
before asking a store for rows. These are synchronous calls
in the private witness. Their order sets no transport rule.
The checks apply even when a caller supplies different routes
for identical questions. No host can establish a correct
binding merely by inspecting the replies.

Astra derived all thirteen [coverage §11](../../vectors/alg2/coverage.md#11-which-questions-leave-the-reader)
lengths and hashes with a separate Python encoder from
chapters 02, 05 and 06 and the fixed response digests.
Hash the handoff bodies to get b, a, n in Ref order.
The twelve distinct permutations of n, a, b, a each give
13,16,12,15,14,17 in M,A order. The six questions occupy
678 octets. With the stipulated issuer, observer and token
each reconstructed receipt and observation occurs once
in the withdrawal file. Losing 13's observation proof
removes one member lookup, leaving eleven.

At Time(0), n remains valid. Excluding untimed assertions
removes the second contribution alone. The first strict
run costs 230 question octets, 302 + 263 + 306 + 267 for
evidence bodies, 668 for four proofs, 357 for the two
responses and 117 for n, or 2,510. The answer bytes stay
fixed when the second column starts admitting n too.

**Limits.** Bound the input columns even with no keys,
and check the combined question size before any disclosure.
For the body example a revision with a five-octet Bstr
head adds its payload length to 42 for the prefix through
history or to 92 for q. Two prefixes or two requests reach
16 MiB at the respective sizes in the brief. Check room
for each reply against the running total before copying
it. The joint comparison still counts every q once. Reuse
across sites and discovery remain later work.

**Design review.** Fable 5.2 alone reviewed `2bafbae5`
against `f4f392e8` in a fresh context. Fable agreed without
conditions to the route and to 3.24. A separate encoder
reproduced all thirteen lengths and hashes and located the
twelve evidence bodies in the file. A disposable prototype
on Node 24.14.0 confirmed the two slot orders, the Timed
and Mirror cases, missing evidence, the request and prefix
bounds and the fraction charge. It used Node signature
verification with a substitute for the point checks. Use
the landed proof checker in the build.

Keep refusals to the reason alone. In a probe only the
caller's pin function receives q. Batch access still permits
an indexed body hit. Check the shared candidate ceiling
across the answer and evidence passes. With empty K the
run has names but no requests. Recover the clock and
coordinates from the binding when building Invocation
and Basis.

Astra checked D on the landed comparison with the real
proof checker on Node 24.0.0 and 24.14.0. A and 4,091
empty byte strings plus the four evidence items fit exactly.
Adding one empty string left 4,095 candidates charged after
the observation. The receipt lookup ran but neither array
entry was read. Require the same result through acquisition.

## 3.24 · Fixed acquisition landed

[PR #316](https://github.com/bombadil-labs/rhizomatic/pull/316)
merged as `f9e4757b`. Tree `a0c6aaaa` matches the
[green head](https://github.com/bombadil-labs/rhizomatic/actions/runs/49912685640/job/153829878351)
`ad1c5122` against `f23063d0`. At Withdraw the reader
builds six questions and takes all six pins before asking
either store for rows. Withhold the archive response at n
and the probe still reports complete. The strict read refuses.
The other store's empty answer cannot repair it.

- Opus 5.5 built acquisition and caught all fifteen named
  faults. Astra called an internal helper directly with
  1,025 requests. It called pins 1,025 times and counted
  zero demands. The public call checked the product.
  The comparison now prepares its own inputs and owns
  its limits. Keep raw snapshot comparison private.
  Both request paths share the scope codec. Only the
  current key needs an encoding kept across columns.
- Astra's separate Python model and encoder agreed on
  280 body-index operations using the fixture signer,
  with 165 passes and 115 refusals on each Node version.
  Six additional mutations were caught. Typecheck, 1,991
  tests and 101 unchanged claims passed on Node 24.0.0
  and 24.14.0.
- Fable 5.2 alone reviewed the head in a fresh context
  and agreed to merge. Fable reproduced the thirteen
  lengths and hashes, checked 2,302 generated questions
  against standalone construction and caught all fifteen
  named faults plus twelve of fourteen additional ones.
  Two direct probes passed where the closest tests could
  miss a regression. Let a candidates getter clear the
  response and let a slot inherit a column through its
  prototype. Carry both into the next tests.

**Order.** A single acquisition keeps separate answers
for two names at identical coordinates. Across acquisitions
we also need the converse. A probe and two reads of the
same question under one binding need just one set of
pinned observations and one response, with three uses.
Compare against earlier evidence even when the current
operation reuses an answer. Start with fixed operations
in order so we can locate the first refusal without the
additional problem of generating requests from returned
rows. Then tackle discovery, where a failed branch cannot
hide a conflict reached through another. Keep the Unit 3
exit and the separate ordered reducers on the route.

## 3.25 · Design and agreement

[Reuse across fixed operations](3-25-reuse.md) keeps
one decision per name and exact q. An earlier probe
can pay for coverage. The first strict use still has to
obtain the response and its own witnesses. Once a new
answer establishes a body, an earlier miss can become
provably wrong. Follow [coverage §12](../../vectors/alg2/coverage.md#12-when-does-a-repeated-question-need-another-answer)
through to the first step that can tell. Keep the checked
demands per step so existing assemblers can address
positions locally.

Astra used a separate Python encoder from chapters 02,
05 and 06. The six reconstructed observations and six
receipts each occur once in the withdrawal file. The
fifteen q occupy 1,695 octets. The six first uses and
six first strict uses each occupy 678, in different
orders. A report row costs 71 octets over a fixed 101.
Steps 0 and 3 give 385 and 243 octets. The latter length
also fits the strict hit, with different bytes. The four
new Refs for the small example follow from the empty
body and pointers sets of 130 and 104 octets.

Each first use costs 113 + 302 + 263 + 334 = 1,012
delivered octets. Step 0 pays four times that. Step 1
adds two such charges, three misses of 114 and a hit of
243 plus 117 for n. Step 2 adds two more misses. This
gives 4,048 then 6,774 then 7,002. A small model checked
all 120 step orders with everything supplied and with
each of six observation proofs or six responses withheld
alone. In 1,560 cases the first failure and callback
counts agreed with counting first uses and first strict
uses over the reached steps.

The sixteen-step ceiling is a local choice. It bounds
repeated checks against earlier strict answers while
we learn how much work sharing the evidence saves.
At most sixteen applications of 3.21 can each walk
the witnesses from one joint delivery budget. Count
that work even when a caller requests just the verdict.
Do not carry this repeated scan into recursive discovery.

**Design review.** Fable 5.2 alone reviewed `8b4918a6`
against `f9e4757b` in a fresh context and agreed without
conditions to the roadmap, Unit 3 order and 3.25. Fable
independently reproduced the five transcriptions, four
new Refs, callback counts and delivery totals. A model
using the landed checks matched the §12 outcomes. It
reran checks over distinct entries and did not test the
new sharing mechanism.

Take all four suggestions. Mirror's supplied empty answer
can still contradict H. With H followed by P carrying unused
B, an omission and a symbolic identity conflict first arise
at the same step. The conflict wins. Count comparisons on
long keys sharing a prefix. At Withdraw separate the two
cumulative row checks from the three checks the caller
pays for when assembling strict results.

## 3.25 · Reuse across fixed operations landed

[PR #317](https://github.com/bombadil-labs/rhizomatic/pull/317)
merged as `f9d77892`. Tree `a2b802bb` matches the
[green head](https://github.com/bombadil-labs/rhizomatic/actions/runs/49921234437/job/153860154642)
`82f909aa` against `17e2d016`. Fifteen uses at Withdraw
share six decisions and six responses. Withhold the archive
response at n and step 2 fails. Withhold its observation
proof and step 0 fails. Both completed misses at that key
remain traceable when the run succeeds.

- Opus 5.5 built the fixed sequence. Astra reproduced a
  caller changing the checked bytes of a response and its
  supporting body through a newly exported helper. Only
  the decision module now seals snapshots. Check the index
  before reading keys. Keep those two regressions covered.
- Within a column compare the exact question suffix.
  A compressed prefix tree replaces digest buckets so
  each comparison advances over fresh octets even on long
  common prefixes. Astra checked 128,000 lookups and
  compared 320 generated sequences with a separate Python
  model. All agreed, including the first refusal in 260.
- Fable 5.2 alone reviewed the full change in a fresh
  context and agreed to merge. Fable caught the sixteen
  named faults and three more, checked 45,000 index lookups
  and compared 900 sequences with fresh checks at each
  prefix. This reuses the earlier individual checks.
  Fable corrected an early report after both outputs
  arrived. Both agreed. The second run overlapped scratch
  mutations after startup and the shell failed on cleanup.
  Astra and Fable separately passed typecheck, 2,069 tests
  and the unchanged 101 claims on Node 24.0.0 and 24.14.0.

**Order.** A later step can expose an earlier omission.
The fixed sequence checks four then six strict entries
at Withdraw, separately from the caller's three assemblies.
Sixteen such checks could copy 256 MiB of requests. Repeating
that scan at every hop would make the cost of a long chain
grow quadratically. A recursive instruction has one point
of refusal. Explore from each individually valid response
and compare implied rows once at the end. A missing branch
cannot cut off a conflict on another.

Begin with whole citations across components. That isolates
the change from predetermined questions to questions
generated by rows. Add the pointers lookup for individual
positions next, then decide which correction pairs to follow
and compute standing. Keep the Unit 3 exit cases unchanged.

## 3.26 · Design and agreement

[Whole discovery](3-26-whole.md) starts with b alone.
The two components at Withdraw receive four questions.
At Restore one answer generates two more requests about
m. In [discovery §8](../../vectors/alg2/discovery.md#8-which-whole-assertions-did-the-reader-have-to-ask-about)
this changes the order twice. We first find n, then m.
The Pointer relation puts m first. At Copy there are
two component links to n, still one occurrence. Keep
each link even when its destination has already been
visited. No decision about standing follows from a citation.

Astra derived the bytes with a separate Python encoder
from chapters 02, 05 and 06 and the stipulated bodies.
The four receipts and four observations at Withdraw
each occur once in the file. A demand with an empty
answer costs 113 + 302 + 263 + 334 + 114 = 1,126
delivered octets. Each hit adds 129 for its row and
117 for its body. Start, Withdraw, Restore and Copy
have 2, 4, 6 and 6 demands with 0, 1, 2 and 3 hits.
Removing the attached key gives 83 octets per Pointer
over 80 fixed octets here.

In the two-role example the twenty questions cost
2,220 octets. Their observations and receipts cost
20 × (302 + 263) − 80 because the shorter roles save
40 octets in each series. Add 40 proofs of 167 octets,
3,526 response octets and 1,532 body octets for 25,178.
Deliver a four times, b once, c twice and d once.
A queue and a separate iteration to a fixed point agreed
on reached Refs and contributing occurrences over all
32 seed sets, four role sets, 128 subsets of the seven
nonempty responses withheld and both slot orders. The
32,768 comparisons model exploration only. Separately,
omitting c's first position while supplying its second
still reaches d. Withholding both responses leaves d
unreachable unless another path or seed reaches c.

The output ceiling needs its own check. Two components
can deliver 5,460 and 5,461 copies at distinct positions.
Their responses cost 649,576 and 649,697 octets with
one context in the second. Each fits separately. The
result has eight type nodes, one Set payload node and
10,921 × 6 + 1 row nodes. Never require an intermediate
relation with all the attached keys. The existing demand
ceiling bounds the queue when there are roles. With
none, retain the seed relation directly.

**Design review.** Fable 5.2 alone reviewed `57af85fa`
against `f9d77892` in a fresh context. Fable agreed to
the roadmap and Unit 3 order, and to 3.26 on adding
one case and its mutation. Both are included. With two
roles, changing one report can reveal disagreement in
a single visit. A reader forgetting earlier inventories
could still pass that test.

At Withdraw give A qualification 1 at b and 2 at n.
Astra used the landed checks in a disposable export,
with signed evidence in both slot orders. Each visit
passed separately. All four responses passed individually
and their implied rows agreed. Only the comparison across
visits refused incomplete. The control with 1 at both
visits passed. Each run charged 4,750 octets. This tests
the example before the recursive runner exists.

Fable also confirmed the 32,768 exploration comparisons
and the result ceiling. Take the two clarifications.
With no roles there are no visits, even if the seeds
outnumber the demand limit. At Restore m adds a target
and A's revision changes its earlier questions too.
Keep position discovery next so we can exercise the same
closure with a second way to generate a target before
introducing correction rules.

## 3.26 · Whole citations landed

[PR #318](https://github.com/bombadil-labs/rhizomatic/pull/318)
merged as `f1dc6ba2`. Tree `135ce728` matches the
[green head](https://github.com/bombadil-labs/rhizomatic/actions/runs/49929857195/job/153890252362)
`46543869` against `e17bf9b9`. Starting at b, the reader
now finds n, then m at Restore, and can account for
the two final misses. At Withdraw, merely delivering m
beside the archive's committed empty answer adds no edge.
The passing test settles an ambiguity in the build report.

- Opus 5.5 built whole discovery and reported catching the
  eighteen named faults. Astra reproduced four gaps on
  `bb5a73b5`. Forged operands must fail before the meter.
  Check the exact incoming key schema and own entries
  of the reached array. Even a directly called helper
  must enforce the Value limit. A legal relation of
  21,844 roles expanded to 65,537 key nodes. The usual
  demand ceiling had hidden this. All four guards pass
  after integration. A separate mutation now isolates
  two otherwise equal positions in one body at one store.
- Astra compared a Python fixed-point model and independent
  byte encoder with the witness on 216 graphs, using the test
  signer for evidence. Schedules for 2,937 demands and the results of
  140 successful runs agreed after correcting a generator that used
  an empty role in a body. Empty Text is legal in a query.
- Fable 5.2 alone reviewed the full change in a fresh
  context and recommended merge. Fable independently checked
  1,050 graphs and 11,181 demands per version including
  328 symbolic conflicts. Thirteen of fourteen further
  mutations were detected. The other removed a redundant
  disagreement check. Astra and Fable separately passed
  typecheck, 2,134 tests and the unchanged 101 claims
  on Node 24.0.0 and 24.14.0.
- Keep the reviewed head. Correct one comment with the
  next discovery change. The marks counter counts visited-set
  lookups for received rows. Seed insertions have their
  own count. Neither counter affects the answer.

**Order.** Keep citations of positions next. Whole discovery
established that one valid response can open a path despite
a missing reply elsewhere. Now a position returned by one
store can cause a question at another. Reading the witness
body to infer positions would bypass the first store's
response and might expose a conflict outside the reachable
graph. Keep the two sources of evidence distinguishable.
Exercise that boundary before correction rules introduce
a policy decision on every path. The Unit 3 exit stands.

## 3.27 · Design and agreement

[Position discovery](3-27-parts.md) asks who cited an
inference. In [discovery §9](../../vectors/alg2/discovery.md#9-which-store-exposed-the-position-and-which-found-its-citation)
L supplies position 1 in row 0. Context sorts before
position. R has no copy of that inference, yet R supplies
the citation. Look back from output row 0 through demand
13 to the position supplied by demand 6. Another copy of
a adds support both for exposing the position and for a's
citation of f. Neither the targets nor the result change.

Astra built a separate Python encoder from chapters 02,
05 and 06. There are eight pointers questions at 93 octets,
eight whole questions at 110 and ten position questions
at 111. The 2,734 question octets plus 14,282 for coverage
bodies, 52 × 167 for proofs, 3,794 for responses and
90 + 2 × (136 + 115 + 114) for witnesses give 30,314.
Copy adds 125 and 212 response octets and delivers a twice
more. The revisions change the question bytes. The demand
count stays fixed. Removing the seed body
removes two incoming questions. With two roles, only the
incoming count doubles.

Astra passed the independently encoded demands with the
fixture signer through the landed individual, joint and
implied-row checks in a disposable export. Both slot orders,
Copy, the absent seed body and the second role passed at
30,314 / 30,314 / 30,923 / 27,892 / 50,720 delivered octets.
Four more cases passed the joint check and failed the row
check. Supply just position 0, just 1 or neither at L for a,
or give L's committed miss beside R's copy. These require
12, 24, 10 and 26 demands respectively with the actual
rows determining exploration. The mixed runner is still
to be built.

Separately a queue and iteration to a fixed point agreed
on Refs and targets for 16 seed subsets of f,a,g,h,
32 subsets of the five exposed positions and eight subsets
of the three incoming rows. Of the 256 cases starting
only at f, 32 reach g. They need a's citation of f, its
position 1 and g's citation of that position. Availability
of the five other rows cannot change that reach. This
model checks reachability alone.

Reserve pointers and whole demands on entering the queue.
Only a returned position can incur its incoming demands.
With one role in a single component, 1,022 positions fit
the demand ceiling. A signed full run at 1,024 demands
would already use all 4,096 candidates for coverage
before the first row witness. Use missing pins for the
incoming requests to isolate the demand ceiling.

**Design review.** Fable 5.2 alone reviewed `e95c3c0f`
against `f1dc6ba2` in a fresh context. Fable agreed to the
roadmap, the Unit 3 order and 3.27 as the sole next build
without required changes. An independent encoder and
closure model confirmed the published bytes, all nine
conflict cases in both orders and the three rows needed
to reach g. Fable also checked signed demands through
the landed checks, including the fraction boundary and
the single returned position 1,022.

Take two optional suggestions. In the fitting large case
check that position 2 precedes 10. Small examples would
miss a text sort. Astra rederived and added the three
variant pin digests, checking the original and reversed
pins plus all question and response digests in the same
pass. Keep the existing permission to stop on a known
conflict. Checking it at the end of the pointers batch
before reserving new positions follows the whole runner.
A host stop still gives no semantic answer.

## 3.27 · Citations of individual positions landed

[PR #319](https://github.com/bombadil-labs/rhizomatic/pull/319)
merged as `321f5705`. Tree `7f34d8a7` matches the
[green head](https://github.com/bombadil-labs/rhizomatic/actions/runs/49937448326/job/153916505428)
`dea7d486` against `c93ec2fd`. At a, L's row 0 exposes
position 1. R supplies no positions there, yet returns g
when asked who cited that position. Both links and R's
miss survive. The 26 questions cost 30,314 delivered
octets. A partial answer exposing only position 1 can
still lead to a conflict at g. Inferring the position
from the body when only 0 was returned would change
which refusal the reader sees.

- Opus 5.5 built the change, corrected the marks comment
  and caught the 19 named faults. Astra found that the
  new pointers key helper called directly accepted an
  imitation meter. The regression failed on `ec6454df`.
  Integration checks the private brand and tests the
  links both ways across roles and stores. Five further
  mutations failed, including emitting pointers after
  also removing the type guard that caught the first fault.
- Astra's separate Python encoder, signer and model agreed
  with the witness on 160 graphs and 4,089 demands on
  each Node version. The 89 successes had 438 exposed
  positions and 338 contributions. The other 71 refused
  incomplete. The graphs were small, acyclic and in history.
- Fable 5.2 alone independently reviewed the whole head
  in a fresh context and recommended merge. All 19 named
  mutations failed again. Fable compared 1,000 graphs
  across both modes and Node versions, including symbolic
  conflicts, with independent logic and the test encoder.
  Astra and Fable separately passed typecheck, 2,197 tests
  and the unchanged 101 claims on Node 24.0.0 and 24.14.0.
  Keep the reviewed head. A target inspection returns a
  fresh mutable object. Editing it cannot change the run.

**Order.** Keep the evidence that led to a question distinct
from what establishes the answer. A similar distinction
matters for corrections. Several positions and stores
can establish one pair, and the reader's decision on that
pair can later prove ineffective. The provisional witness
has no ignored pairs or typed decision relation. Recheck
standing on a supplied graph first. Link each direct cause
to its decision, each target to all its decisions and each
decision to its source if reached. This also lets us test
cycles without constructing mutually dependent hashes.
Then acquire groups
under constant rules. A constant ignore can cut off a branch
that ordinary discovery would follow, so running discovery
first and filtering its rows would ask too much. Add rules
that require more inputs after that distinction is observable.
The Unit 3 exit stays fixed.

## 3.28 · Design and agreement

[Standing](3-28-standing.md) takes grouped, already decided
pairs. Leave the earlier finite witness provisional. Compare
against its 26 symbolic fixtures under the restriction in
[08 §6](../../spec/alg2/08-discovery.md#6-standing-and-outputs).
Keep an index of the reached inputs so the judgment step
can later run after exploration has resolved identity,
coverage and consistency. Only that earlier work can
justify a claim that the groups are complete.

In [discovery §10](../../vectors/alg2/discovery.md#10-which-corrections-still-act)
Fork has eight reached targets, eleven decisions and seven
direct cause elements. Changed has seven targets, eleven
decisions and six elements. Both give just f. The loss of
one suppressor at d moves the other link from decision 8
to decision 9. At Restore in the handoff, n's decision
about b remains and its effect disappears. At Withdraw
and in Fork, ordering causes by target would point the
reader at the wrong evidence.

Astra derived the rows with a Python model that closes
over admitted pairs, then recursively checks every source
before deciding the target. It matched the provisional
expectations after translating the fixture inputs. A
separate work list starting at sources agreed with this
model on the complete outputs or cycle for all nonempty
seed subsets and all assignments of absent, ignored,
disputed or suppressing pairs on two vertices including
loops and three vertices without loops. Of 768 and 28,672
cases respectively, 208 and 11,968 succeeded.

Astra encoded the eighteen table entries from chapters
01 and 05, hashing the four handoff bodies for their Refs.
On Node 24.14.0 the landed codec decoded, rebuilt and
reproduced every value. For Fork the three constructions
cost 6, 47 and 62 nodes. A separate check with the landed
constructor fit 16,382 empty causes rows at 65,536 and
13,105 decision rows at 65,532. Adding one cause element
or one decision stopped. These checks cover values only.
The standing step and its links remain to be built.

**Design review.** Fable 5.2 alone reviewed `b9dd7954`
against `321f5705` in a fresh context. Fable agreed to
the roadmap and Unit 3 order and conditioned agreement
to 3.28 on one amendment. Fable independently reproduced
the eighteen encodings, provisional cases and small graph
counts and checked the two construction limits.

Adopt the amendment in full. Direct causes alone leave
both b and a at Restore with no links. A reader needs
to follow b to decision 0, then to n at causes row 3,
then to decision 1. Keep every target's decision list
and a source row or null per decision. In Fork n's ignore
still leads to a standing source. The ignore by q has
no reached source. The brief now tests both cases and
the loss of an ineffective decision. Astra rederived
all five lists of lists and the corresponding source
positions from the graph inputs and handoff Refs.
The three result schemas and all published bytes stand.
This satisfies the review without another round.

## 3.28 · Standing from decided pairs landed

[PR #320](https://github.com/bombadil-labs/rhizomatic/pull/320)
merged as `b9faeeb3`. Tree `a35a0de6` matches the
[green head](https://github.com/bombadil-labs/rhizomatic/actions/runs/49943707132/job/153937966853)
`b05f345c` against `0694651c`. At Restore a and b both
stand with empty direct cause sets. Only b leads to an
ineffective suppression. The reader can follow it to n,
then to the effective correction by m. The three outputs
are checked relations. The 26 earlier fixtures agree
under their restriction. Keep that witness provisional.

- Opus 5.5 built the standing step. On `615ff0a0` Astra
  found a direct constructor that accepted a 31-octet Ref
  and shared writable graph storage with checked values.
  Editing a Ref changed previously returned bytes. Remove
  that constructor. Use ordinary checked construction and
  recover the row positions with one indexed pass. The
  added copies fit the output bounds. Regression tests
  also cover private limits and forged value meters.
- Astra compared a separate Python evaluator and encoder on
  30,290 cases per Node version. The 12,592 successes agreed
  on order, bytes by digest and links for 38,655 decisions.
  Another 340 refused incomplete and 17,358 refused cycle.
  All 20 named faults and six more were detected on the
  integrated code. Two failed at guards.
- Fable 5.2 alone reviewed the head in a fresh context and
  recommended merge. The reviewer checked 35,446 cases per
  version with a separate model after reading the witness
  and reproduced the eighteen published encodings. Of 35
  final mutations detected, one ran against two tests
  together. Astra and Fable each passed typecheck, 2,287
  tests and the unchanged 101 claims on Node 24.0.0 and
  24.14.0.

**Order.** The pair is now an address for a decision in
the explanation. Next connect that decision to all the
matching positions and copies across stores. Use a constant
fallback first. It can act on a witnessed pair even if a
second store fails. A test on the matching group needs all
the answers at that target. Keep those tests next so we can
observe how the change affects reach before reading any
endpoint evidence. The Unit 3 exit stays fixed.

## 3.29 · Design and agreement

[Corrections under a constant rule](3-29-constant.md)
connect the strict answers of [3.26](3-26-whole.md) to
the judgments of [3.28](3-28-standing.md). No tests means
a single witnessed pair can already trigger the next request.
An ignore still needs the answers at the target. Running
whole discovery first could expose a conflict behind that
ignore or stop on a Pointer union the reader never asked
for. Keep the groups and their links without building it.

At Restore all three rules leave a and b standing. Ignore
asks four questions. Dispute and suppress ask eight each.
Only suppress shows n losing its effect. In the two-role
example, one decision about f needs six links. At c the
reader asks each question once even though two different
pairs led there. Asking only once must preserve both pairs.

Astra rebuilt the five two-role bodies and hashed the four
handoff bodies. A separate Python encoder and graph model
reproduced the earlier three handoff judgments and the
twenty-demand question, pin and response hashes in §8.
It rebuilt the six Withdraw receipts and observations,
each present once in the file. The delivery totals for
Start, Withdraw, Restore and Copy are 4,504, 7,002, 9,500
and 9,746 octets counting 167 per proof. The two-role case
gives 25,178 for a rule that follows and 6,461 for ignore.
The first check also compared reversed requests to the
forward digest. Restrict that comparison to the published
order and check the renumbered links separately.

For [discovery §11](../../vectors/alg2/discovery.md#11-which-occurrences-led-to-one-correction-decision)
the model grouped ordered pairs and judged standing
recursively. On Node 24.14.0 the landed 3.28 step matched
all 27 relation hashes across nine inputs and all twenty
decisions with their source links. In a separate reach
check give each of the seven nonempty responses its rows,
a withheld response or a committed miss. Across all three
fallbacks a queue and repeated expansion agreed on all
6,561 reached sets. They reached d in 498. This compares
reach only, before testing for omissions. These exercises
do not verify signatures or run a combined instruction.

**Fixture correction.** The 3.26 Start test uses M revision
02 for an empty answer at b. The [handoff](../../vectors/alg2/handoff.md#2-run-each-rule)
puts M at 01 there. The two encodings have equal length.
Pin the actual question bytes by digest for Start with b
alone and with both seeds. Correct that test alongside the
new cases. No change to discovery behavior.

**Design review.** Fable 5.2 alone reviewed `565275dd`
against `b9faeeb3` in a fresh context. Fable agreed to the
roadmap, Unit 3 order and 3.29 as the sole next build. A
separate model reproduced all seventeen §11 digests and the
reach counts. With a disposable traversal and signed evidence
on Node 24.14.0, Fable checked the three rules, both slot
orders, lost inputs, reachable conflicts and selected limits.
The full links, costs and mutation checks remain for the build.

Adopt the four clarifications. With n seeded under ignore
all three seeds survive. With the original seeds the reader
never asks at n under ignore, so a qualification change there
matters only under the other rules. At a limit of five demands,
four are already reserved for b and a. Reserving two for n
stops the run after b. Astra also re-encoded the two-role
graph with context added at position 0 of a. Four copies of
that body grow by one octet each and two rows by two each.
The new Refs move a → f from decision 2 to 4 under dispute.

**Correction to the §11 table.** Opus found two transposed
positions in the dispute column at `378e647d`. Astra copied
them incorrectly and the design review missed the swap.
Under [01 §1](../../spec/alg2/01-values.md#1-types-and-comparison)
both records start with dispute, true and c. Compare their
targets. b starts with 57 hex and a with 6f, so c → b goes
at row 3 and c → a at 4. Astra encoded both orders independently.
Both occupy 469 octets. The correct order reproduces the
published SHA-256 beginning `7e8877a4`. The transposition
gives `9fa40b16`. Correct just the two cells. The contract,
digests, other links and agreed build scope stand.

## 3.29 · Corrections under a constant rule landed

[PR #321](https://github.com/bombadil-labs/rhizomatic/pull/321)
landed at `8016b403`. Tree `82b9ae74` matches the
[green head](https://github.com/bombadil-labs/rhizomatic/actions/runs/49950466297/job/153960789184)
`4b1c06c2` against `ce599ead`. At Restore all three rules
keep a and b. Ignore needs four questions. Dispute and
suppress each need eight. Six links from two stores can
now lead to one decision and back, even when it had no
effect. Grouping directly also passed with 16,381 links
where a union of all Pointers would exceed the node limit.

- Opus 5.5 built the helper and found the table error
  recorded above. The Start test now checks M's actual
  revision. All 21 named faults failed on disposable
  copies during the build. Five stopped at internal guards.
- Astra shared the visit loop with whole discovery. Only
  the treatment of individually valid rows differs. Keep
  lower limits inside traversal tests and reuse standing
  without adding a new entry point. Nine further mutations
  failed by assertion. The separate signed graph model gave
  222 successes, 36 omissions and 30 lost responses per
  Node version. All 4,069 demands and 2,787 links agreed.
- Fable 5.2 alone reviewed the integrated head in fresh
  context and recommended merge. Fable reproduced the
  digests and compared 2,340 cases, 1,646 links and 483
  limit pairs. Fable caught 18 distinct faults. Two hit
  guards. The older whole discovery tests passed against
  the new source. Astra and Fable each passed typecheck,
  2,349 tests and 101 unchanged claims on Node 24.0.0 and
  24.14.0. No peak heap measurement. Count the open link
  lists, position maps and temporary sort arrays among
  the linear costs when revisiting the grouping code.

**Order.** A constant can follow the first witness. A
rule testing the group needs every answer at the target,
even when a true first test would decide it. Separate two
questions. First, which occurrences satisfy each predicate,
including a predicate in an unselected arm? Then, which
further requests are justified when a store fails? Check
the first on supplied groups before connecting it to the
shared queue. This keeps binding and evaluation costs
visible before adding another reason to stop a branch.
Keep the Unit 3 exit unchanged.

## 3.30 · Design and agreement

**Agreed.** [Test one supplied matching
group](3-30-matching.md) against an ordered rule. Use
[discovery §12](../../vectors/alg2/discovery.md#12-must-the-same-occurrence-satisfy-both-conditions).
In a → f three authored positions give six contributions.
Two satisfy the role test and a third supplies the context.
A reader who needs both on one occurrence must put both
conditions inside one matching form. Keep the position of
each form in each test, even for repeated syntax.

- Astra rebuilt f and a from chapter 02 and encoded the
  pair and three predicate environments from chapter 05
  in Python. The pair needs 119 octets. The environments
  need 260, 260 and 264. The last adds two octets for the
  longer role and two for the context. All four round trips
  through the landed decoder and encoder preserved the bytes.
- Enumerating two Boolean properties on one through four
  occurrences gives 4 + 16 + 64 + 256 groups. Comparing
  a row scan with intersection of the two position sets
  gave the same winners. In 220 groups the first test
  wins, in 64 only separate witnesses work and in 56
  the unconditional third choice wins.
- The predicates have 41 expression nodes, counting
  repeated appearances. The outer trees have 17 including
  the seven matching leaves. On three pointers the six
  simple predicates spend 90 steps. The conjunction spends
  18 plus five for each occurrence of the wanted role.
  The outer trees spend 14. With the three bindings that
  gives 132, 127 and 122. Astra ran the ordinary expressions
  with literal Booleans in place of matching after running
  each predicate separately on Node 24.0.0 and 24.14.0.
  All three traces agreed. This checks the examples only.
  Rule scope, sharing and limits still need a build.

**Boundary.** Let the caller supply the checked group in
position order. No intermediate Set of Pointer is needed.
Preserve the distinction between a group's index and an
authored position. Compile once and bind once before
visiting pairs. A static indication that the rule needs
the group will let the next slice decide when a failed
sibling prevents further requests. Keep that part and
the shared budget across visits for the next review.

**Design review.** Fable 5.2 alone reviewed `d86d4d64`
against `8016b403` in fresh context. Fable agreed to the
roadmap, Unit 3 order and 3.30 as the sole next build.
An independent encoder reproduced all four §12 digests.
Fable reproduced the 340 cases and tried the scope, depth,
step and witness cases on a disposable prototype on Node
24.0.0 and 24.14.0. Host inputs, split comparison and
arithmetic allowances and retained handles await the build.

Adopt the three clarifications. The fixed pair can fail
an equality check against a wider parameter before a later
test asks for sourceSigners. Resolve the whole rule's pair
type before checking expressions when endpoints arrive.
Use checked declaration order by name for inspecting
bindings. For b → f with "uses", six simple predicates
spend 30 steps. The conjunction stops after the first
operand for six steps. The outer tests spend 1 + 2 + 2 +
6 + 3 steps, giving 50 in all.

## 3.30 · Ordered tests on a supplied group landed

[PR #322](https://github.com/bombadil-labs/rhizomatic/pull/322)
landed at `c2c09f79`. Tree `bbd564b4` matches the
[green head](https://github.com/bombadil-labs/rhizomatic/actions/runs/49957845781)
`fee0ee4d` against `4e4474d0`. At a → f one condition needs
a single occurrence with both properties. It fails. The next
condition accepts separate witnesses and wins with dispute.
A reader can distinguish that winner from the same fallback
and recover the witnesses in all seven lists.

- Opus 5.5 built the checker, binding and judgment. The
  19 named mutations failed their selected tests. Astra
  found that a forged nested meter could survive until a
  binding refusal and moved validation to construction.
  Ten integration mutations failed by assertion. A separate
  Python model matched 2,000 judgments and 28,096 links
  per Node version.
- Fable 5.2 alone reviewed the integrated head in fresh
  context and recommended merge. A separate checker and
  evaluator agreed on 12,000 rules and 21,634 judgments
  per version. All 28 faults were caught, one by a thrown
  Unimplemented. Astra and Fable each passed typecheck,
  2,411 tests and 101 unchanged claims on Node 24.0.0
  and 24.14.0. No peak heap measurement. Messages for
  lowered test limits still quote the defaults.

**Order.** The plan already tells us whether any test
needs the matching group. Use that fact during exploration,
even for a site hidden behind a winner. A failed incoming
answer can block that group. A contradiction between
individually valid answers cannot take their rows back.
Check this distinction before introducing other slots.
Carry one expression allowance across pairs or the cost
bound for one pair would multiply by the graph size.
Keep the endpoint fields with the work that resolves the
pair type across all tests, ahead of source pointers and
earlier rows. The Unit 3 exit stays the same.

## 3.31 · Design and agreement

**Agreed.** [Follow corrections under a bound
rule](3-31-follow.md) with [discovery §13](../../vectors/alg2/discovery.md#13-which-answers-let-the-reader-follow-a-correction).
The same seed falls under both bindings. Switching wanted
to "quotes" removes the visit to a, its four questions and
one judgment at a. The ignored decision on a → f still
keeps every occurrence and all six links.

- Astra wrote a separate Python encoder and evaluator for
  §§8 and 13. Rebuilding the requests, observations, receipts
  and responses reproduced §8's three hashes. The shorter
  run uses 20,418 octets, down from 25,178. The first rule
  application takes 132 steps with "uses" and 127 with
  "quotes". The totals are 132 + 50 + 3 × 55 and
  127 + 55 + 2 × 50. With the slot reversed the visits
  to a and b change order only in the longer run.
- On Node 24.0.0 and 24.14.0 Astra fed the derived groups
  to 3.30 and the resulting decisions to 3.28. All witness
  lists, winners, step counts and output bytes agreed.
  Subtracting two validation comparisons per occurrence
  leaves 74 − 14 and 62 − 12 expression components.
  This checks the two ends of the proposed operation.
  Signed acquisition, reach and shared budgets await the build.
- At f vary each response independently over failure and
  every subset of its rows. The four requests give
  3 × 5 × 5 × 5 = 375 deliveries. Enumerating the rule
  choices gives 351 visits to a under P, 126 under H,
  90 under S and none under T. By hand P misses a in
  2 × 3 × 2 × 2 cases. H needs four answers, leaving
  128 combinations, two without a. S needs a quote from
  at least one store and a use from either, giving
  3 × 2 × 15. T needs both properties at one position.
  These counts concern reach before consistency.

**Design review.** Fable 5.2 alone reviewed `751798cc`
against `c2c09f79` in a fresh context. Fable agreed to the
roadmap, Unit 3 order and 3.31 as the sole next build.
A separate encoder and evaluator reproduced all eight
§13 digests, the three §8 digests, visits, links, winners,
work totals and the four reach counts over 375 deliveries.

A disposable prototype on Node 24.14.0 matched the loss
and conflict cases in both slot orders. It confirmed the
step, comparison and arithmetic boundaries and kept 16,381
links for 10,921 hits with the third name. Six changes to
the rules for exploration changed the expected results.
The prototype used node:crypto for signatures with a
stand-in for curve point checks. Its assertions also passed
on 24.0.0. It omitted standing, sealed inspection and host
misuse checks. Fable did not run the full suite.

The brief takes up all four notes. Count a blocked visit
even without rows. On a known conflict stop before judging
that visit. Return null for rule and judgment on constant
calls and preserve their sort counts on refusal.

## 3.31 · Following corrections under a bound rule landed

[PR #323](https://github.com/bombadil-labs/rhizomatic/pull/323)
landed at `0be1f763`. Tree `b5ee2d5e` matches the
[green head](https://github.com/bombadil-labs/rhizomatic/actions/runs/49964446549)
`054e81be` against `3871a113`. Both readers lose f. Under
"uses" the dispute on a → f leads to four questions about a.
Under "quotes" the first test ignores the pair. All six
contributions remain visible even when no visit follows.

- Opus 5.5 implemented the traversal, judgments and links.
  All 21 named faults were caught on both Node versions at
  the builder commit, five by guards or exceptions.
- At `dae7a317` Astra changed a checked response through
  a borrowed Ref and obtained a judgment with a repeated
  position. Both helpers exposed unchecked internals.
  The integrated path borrows a checked Pointer Value,
  validates the group and keeps the allowance private.
  Both correction paths share grouping and ordering.
  A mutation that corrupted a Ref on first access escaped
  a comparison against a copy taken too late. Compare to
  independent bytes. All eleven integration probes then
  failed by assertion on Node 24.14.0.
- Astra compared the 375 deliveries above under four rules
  with a separate Python model. Signed runs using the test
  fixtures and a symbolic conflict at a agreed on all 1,500
  outcomes, requests, judgments and blocked counts. There
  were 567 conflicts, 919 incomplete runs and 14 successes.
- Fable 5.2 alone reviewed the integrated head in fresh
  context and recommended merge. A separate model agreed on
  4,000 signed graphs with up to six bodies. Another 1,200
  constant calls matched the base, including original counts.
  All 26 reviewer mutants were caught on 24.14.0, eight
  through guards or exceptions. The large case relies on
  the committed test with 16,381 links. No heap measurement.
- Both Astra and Fable checked types, 2,474 private tests
  and 101 unchanged claims on Node 24.0.0 and 24.14.0.
  Opus and Fable share a model family.

**Order after 3.31.** A later test can determine the type
seen by an earlier one. Resolve that type before checking
any test. First judge on supplied endpoint values, with
no question about delivery or proof validity. Otherwise
a wrong signer set could come from the type checker, a
projection or a store. Then acquire those values and keep
the links to proof rows and completed misses. A missing
input can block a decision even when its test would lose.
The same question may serve several pairs. Retain every
use. The Unit 3 exit stays the same.

## 3.32 · Design and agreement

**Agreed.** [Resolve the whole rule's pair
type](3-32-endpoints.md) with [discovery §14](../../vectors/alg2/discovery.md#14-which-endpoints-does-the-whole-rule-need).
Test 0 compares the whole pair with expected. Only a
skipped operand in test 3 selects targetSigners. Removing
that test makes the original comparison ill-typed.
Keeping it and changing the target set can change the
winner. No request is issued by this step.

- Astra wrote a separate Python encoder from chapters 02
  and 05. It reproduced f, a, the narrow pair and the last
  environment of §12. Changing a's author to J changes
  its Ref and leaves its length at 247 octets. The
  verified self-retraction pair takes 29 + 219 + 310
  octets. W takes 29 + 237 + 345. Across the sixteen
  subsets the two headers each add 176 octets when
  present and the two signer sets add 87 and 53.
  Thus 16 × 119 + 8 × (352 + 87 + 53) = 5,840.
- Vary the two source authors, both header presences and
  both signer memberships. Only four of 32 cases have
  both headers and the author's signature. Two suppress
  and two dispute. With both headers claiming K, an
  empty signer set and {J} both pass the second test.
  In each case the first wins and ignores.
- The landed ordinary evaluator on Node 24.0.0 and
  24.14.0 agreed on all 32 outcomes and execution counts
  and compared all sixteen rows with parameters. Astra
  ran the last predicate separately on W's environments
  and put a false literal in place of the skipped matching
  leaf. The four outer tests and predicate check 44 nodes.
  Execution takes 3 + 23 + 2 steps outside and 6 + 6 + 11
  inside. W compares in 1 + 2 + 9 + 3 + 9 + 2 = 26
  components. Two comparisons and the four individual
  fields give 52 + 23 = 75. This checks the expected
  values. Whole-rule resolution, binding and judgment
  on those rows await the build.
- A new pass over the caller's arrays could type different
  syntax from the syntax that selected the fields. Keep
  one bounded snapshot per appearance. An endpoint rule
  must stop before any store call on the older traversal
  until H and P have actual routes.

**Design review.** Fable 5.2 alone reviewed `652dc6ee`
against `0be1f763` in fresh context. Fable agreed to the
roadmap and Unit 3 order and required one amendment to
3.32 as the sole next build. The brief adopts it. No
further round is required.

A later pointer predicate can select sourceSigners on
its pair. That makes an earlier indirect use legal. On
Node 24.0.0 and 24.14.0 Astra reproduced invalid-program
on the narrow checker and Unimplemented with the tests
reversed. Both expressions check with the wider type.
Stop on the deferred form during resolution in either
order. Keep nested correction forms invalid inside
matching. The brief also clarifies shared row syntax,
early host stops and the caller's consistency duty for
a self-pair.

Fable's separate encoder reproduced all eleven §14 lengths
and digests. The independent truth table agreed on all
32 cases. A disposable prototype on both Node versions
confirmed the sixteen subsets in both locations, W and W0,
the step and comparison boundaries and the occurrence and
declaration totals. It re-read syntax and omitted header Ref
checks. Ownership, those checks, depth and sparse inputs
remain for the build.

## 3.32 · Rules on supplied headers and signer sets landed

[PR #324](https://github.com/bombadil-labs/rhizomatic/pull/324)
landed at `03453d1a`. Tree `f7d7169c` matches the
[green head](https://github.com/bombadil-labs/rhizomatic/actions/runs/49970305563)
`630757d9` against `371bc527`. A reader can ask a checked
plan which fields every pair needs. A selection behind
a true disjunction counts. In two of the 32 policy
cases the headers agree about the author but the proof
set lacks that key. Ignore wins over suppress.

- Opus 5.5 implemented resolution, inspection and judgment.
  After correcting a test filter that ran zero tests, Opus
  caught all 20 faults. The occurrence probe used a separate
  small test with a reduced ceiling.
- On `494a63db` Astra supplied Bool on the first read of
  an ordinary none type and null on the second. Checking
  failed. The compiler now reads the type once. A wrong
  target offset in a mutant sent an Option to byte comparison
  and could mask a mismatch. Check the resolved position
  and test a wrong target even without that guard.
- Astra crossed sixteen selected sets with sixteen required
  sets, two locations and two uses. Whole-row equality
  requires the same type. Indirect selection requires a
  subset. That gives 2 × (16 + 81) = 194 valid rules out
  of 1,024. All 3,104 judgments and wrong-target controls
  agreed on both versions. Ten integration mutants were
  caught on Node 24.14.0. The committed occurrence test now
  scales with the ceiling and checks that typing never began.
- Fable 5.2 alone reviewed the head in fresh context and
  recommended merge. Its resolver and evaluator agreed on
  15,000 rules and 33,471 judgments. Another 6,000 rules
  without endpoint fields matched the base. All 22 mutants
  were caught on 24.14.0. Arithmetic, Time, parameters
  and nested matching errors relied on the suite and
  code review. No peak heap measurement.
- Astra and Fable checked types, 2,527 private tests and
  all 101 unchanged claims on Node 24.0.0 and 24.14.0.
  Fable and Opus share a model family.

**Order after 3.32.** Separate converting strict rows
to rule inputs from deciding which questions to ask next.
Two proofs by K give a single key. Two stores can hold
the same proof. Losing one copy, losing a whole proof and
losing a signer are three different changes. Check these
links first on fixed reads, where a completed miss is
already distinguishable from a missing response. Then
acquire endpoints during exploration. A failed input can
block only the pairs that require it. A later inconsistency
cannot prune the graph. Keep the Unit 3 exit unchanged.

## 3.33 · Design and agreement

**Agreed.** [Project endpoint fields](3-33-endpoint-rows.md) with
[discovery §15](../../vectors/alg2/discovery.md#15-which-proofs-support-one-signer).
Use existing strict reads and the plan's selected fields.
A key with a complete miss keeps all its component answers.
A key outside K has no answer. Keep links from every field
use to its own read and key, then through every contributing
row to the component evidence. An equal Key at the other
end of a pair can have entirely different support.

- Astra wrote a separate Python encoder from chapters
  03 and 05 and the published bodies and proofs. The
  original proof union reproduces the 1,250 octets and
  digest of coverage §10. Dropping either P2 or C costs
  292 octets. Only dropping C changes the signer set.
  The 614-octet A → B has the same schema as W with
  three extra time payloads. B → X takes 614 − 85
  − 2 × 34 = 461 octets. It loses the untimed header
  and two signer elements.
- For A, each of C, P and P2 can occur in any subset
  of three stores. A proof in the union has seven
  possible distributions. Of 512 cases, 343 give
  all three proofs, 98 give C and one K proof, 49
  give both K proofs alone, 21 give one proof and
  one gives none. The landed signed comparison and
  strict assembly on Node 24.14.0 agreed on all signer
  groups and proof contributions. Within this profile
  the signer occupies the same 32 octets before the
  signature. Sorting whole proof rows already puts
  equal signers together at one Ref.
- In a disposable export on Node 24.0.0 and 24.14.0,
  Astra used the witness test encoder and signer for
  fresh receipts, observations and endpoint proofs.
  Two fixed steps and strict assembly gave the stated
  links and misses. Withholding the empty Alpha answer
  at X or A's body at Zed refused at step 1. Rebuilding
  from inspection copies reproduced all fifteen byte
  strings and the five a → f inputs. Projecting each
  full pair as the sole row of a Set costs two more
  nodes than the pair. Subtracting those two gave
  60, 50, 58 and 59.
- For a proof read the Set and row types cost eight
  nodes together. The Set payload costs one and each
  row seven. At most 9,361 distinct rows fit. A full
  pair has 31 type nodes and at most 3 + 24 + 2
  payload nodes before counting signer elements.
  Even two uses of 9,361 elements fit. This bound
  applies to the fixed reads here. Recursive acquisition
  must consider its own limits. The scratch projection
  used copies and rebuilt sets. Sharing, safe handles,
  direct inspection and the work counts await the build.

**Design review.** Fable 5.2 alone reviewed `9068ca39`
against `03453d1a` in fresh context. Fable agreed to the
roadmap and Unit 3 order and to 3.33 with discovery §15
as the sole next build. No conditions or further round.
The brief now names the losing test on W0, distinguishes
A from a, lists all five excluded indexes and clarifies
which of the 32 keys has rows.

Fable's separate Python encoder reproduced all fifteen
lengths and digests, the links, misses and node counts.
A disposable probe with signed reads on Node 24.0.0 and
24.14.0 reproduced the three changes of support, W and
W0 and the five-field pairs. A proof and an empty body
answer for A in the same scope refused at step 1 in both
orders. A different source permitted the miss. Fable ran
197 existing tests on Node 24.14.0. The probe copied
values. Sharing, work counts, inspection and mutation
sensitivity remain for the build and its review.

## 3.33 · Endpoint evidence from strict reads landed

[PR #325](https://github.com/bombadil-labs/rhizomatic/pull/325)
landed at `71c0c66f`. Tree `31dd49a3` matches the
[green head](https://github.com/bombadil-labs/rhizomatic/actions/runs/49975955583)
`dba389ae` against `ab9b973a`. A field use identifies its
own read and key even when all stores answered empty.
At A, removing a copy of P moves a link. Removing P2
removes a row. Only removing C loses J and shortens A → B
from 614 to 580 octets.

- Opus 5.5 implemented the projections, pair assembly
  and links. All 18 named faults were caught at
  `f251d4a8`, five by exceptions.
- Astra reproduced three faults in direct helper calls.
  Reading a changing boundary twice could move B's header
  to X. A changing projection could give two signer sets
  for a self-pair. A key count of 1,025 reached a getter.
  Read each boundary and shared projection once and check
  the bound first. The sealed path had stable inputs.
  All eight focused mutations failed on 24.14.0, seven
  by assertion and one by TypeError.
- Astra checked all 512 proof distributions again with
  the new helpers. A set model and the hand encoder
  agreed on 2,304 proof contributions and 12,288 pair
  encodings and use lists across all sixteen selections.
- Fable 5.2 alone reviewed the head in fresh context
  and recommended merge. A separate model agreed on 844
  pair attempts and 138 row links across 62 scenarios.
  It used the shared receipt and observation fixtures.
  Of 26 mutants on 24.14.0, only dropping the pair size
  guard survived. Genuine fixed reads cannot reach it.
  On a direct call a supplied set of 33,000 signers fits
  once and stops when used twice. Protect that guard at
  a small scale and document the temporary arrays and
  type checks when next changing that helper.
- Astra and Fable checked types, all 2,559 private tests
  and the 101 unchanged claims on Node 24.0.0 and 24.14.0.
  No peak heap measurement. Opus and Fable share a model
  family.

**Order after 3.33.** The two paths now meet. The 3.31
loop can skip grouping a visit blocked by a failed
incoming request. With endpoint selections even that
visit can expose a pair and require a proof request
that finds a conflict. Conversely the 3.23 strict
assembler checks omissions before returning a read.
Calling it during exploration could prune a valid path.
Use the checked rows to form each complete input, keep
the component links and defer the joint verdict until
closure. Test this with the existing rule evaluator
before adding source pointers or earlier relations.
Keep the Unit 3 exit unchanged.

## 3.34 · Design and agreement

**Agreed.** [Acquire endpoint fields](3-34-acquire-endpoints.md) with
[discovery §16](../../vectors/alg2/discovery.md#16-which-endpoint-requests-survive-a-blocked-path).
Use S = L,R with H = E,L and P = R,L. One column per
name fixes its coordinates, pins function and routes.
Keep the incoming numbering. Give a body or proof read
one position on first use and link every use to it.
The same proof for c supports two ineffective decisions
by c and one effective decision against it.

- Astra wrote a separate Python encoder and evaluator
  using the fixture seeds with Ed25519. The §8 incoming
  questions, pins and responses and the §14 W0 match.
  The first draft put standing in the causes bytes.
  Chapter 08 §6 gives only disputes, suppressors and
  target. With that correction all three §11 suppress
  hashes agree. Binding expected to W0 removes just
  the incoming batch at a. That gives §13's quotes
  requests while all twenty endpoint questions stay.
- The ten H demands and ten P demands cost 1,790
  question octets, 4,477 response octets, 4,790 for
  receipts, 5,570 for observations, 40 × 167 for
  their proofs and 724 + 881 for supporting bodies.
  Total 24,912. Add 25,178 or 20,418 for incoming.
  Six proof rows add six verifications. The L and R
  copies of K's proof at a both count. Five pairs
  run 51 + 39 + 3 × 34 steps. Lose c → a and save 34.
- In a disposable export of the landed code on Node
  24.0.0 and 24.14.0, Astra supplied the derived
  demands and used the hand signer for coverage proofs.
  The joint comparison and row check passed on both
  sequences. Counts matched. Standalone judgment with
  the existing test syntax and the separately encoded
  pairs and groups agreed on winners, empty witness
  lists and steps. On a committed L body miss at a
  and separately an alias missing K's proof at c the
  joint comparison passed and the row check refused.
  Changing only L's proof qualification at a refused
  in the joint comparison.
- In a separate model vary delivery of L's ten endpoint
  responses and its quotes replies at f,a,b,c. R still
  supplies a and b at f. For expected W, of 16,384
  combinations, 512 reach a, 512 reach b, 120 reach c
  and 15 reach d. All 120 reaching c demand proof(d).
  Following the queue and evaluating the path conditions
  agreed on every reached Ref and question. The last
  three independent requirements are the quotes reply
  at c and both L endpoint responses about d.
- These checks supply fixed demands or simulate the
  traversal. Scheduling, ownership, shared allowances,
  sealing and links across both kinds of demand await
  the build. Keep a single instruction here. Prior
  operations in one program can also expose omissions
  and share answers. That integration belongs with
  program execution.

**Design review.** Fable 5.2 alone reviewed `677efd4d`
against `71c0c66f` in fresh context. Fable agreed to
the roadmap and Unit 3 order and to 3.34 with discovery
§16 as the sole next build. No conditions or further
round. The second path through b explains why both
bindings ask the same endpoint questions here. The
two-test example now names f. Compare outcomes,
requests and judgments with 3.31 because it skips
grouping at a blocked visit. Keep the alias omission
at c in the tests. A committed miss and a withheld
response at a alone can give the same visits and refusal.

Fable's independent encoder, signer and model reproduced
all seven §16 lengths and digests, the work table and the
16,384 delivery cases. In a disposable export on Node
24.0.0 and 24.14.0 the existing checks distinguished
the omitted proof from a miss under a different boundary.
One-key unions and projections worked with checked rows.
The nine judgments across both bindings took 192 and 158
steps respectively. Fable checked symbolic conflicts
by reachability and reasoned about the qualification
row. No full suite or mutation runs for this design.
The combined traversal and its evidence remain to build.

## 3.34 · Acquire fields during correction discovery landed

[PR #326](https://github.com/bombadil-labs/rhizomatic/pull/326)
landed at `969a1a5a`. Tree `f2e43726` matches the
[green head](https://github.com/bombadil-labs/rhizomatic/actions/runs/49983233344)
`d72f440e` against `75a71076`. In [discovery §16](../../vectors/alg2/discovery.md#16-which-endpoint-requests-survive-a-blocked-path)
W0 skips the four incoming questions at a. Both bindings
still need ten endpoint reads. The rule needs a's fields
to ignore a → f, and b still leads to c. Make c cite
only a and W0 needs just six reads.

- Opus 5.5 implemented the traversal, shared reads and
  links at `b89b611b`. All 21 named mutations were caught,
  two through errors on fields. A disagreement between
  inventories must never block a later judgment. Count
  individual failures separately. On a known identity
  conflict the loop can stop before counting failed reads
  in that batch.
- Astra reproduced three problems in helper calls. A
  shadowed length admitted a short Ref. Reading a field
  could change both endpoint Refs. Mutating the traversal
  Refs returned by a comparison could change the judged
  pair. Take a private copy of each 32-octet Ref before
  reading fields. Also require own entries, check each
  union width once and share the field checks. The pair
  at c → a fits 57 nodes and stops at 56. Ten focused
  mutations failed by assertion on Node 24.14.0.
- On each of Node 24.0.0 and 24.14.0 Astra checked two
  graphs, three bindings and 96 deliveries against the
  path conditions. The test fixtures supplied signing
  and delivery. All 11,660 questions, judgment counts and
  outcomes agreed across 576 runs per version. Sixteen
  passed and 560 refused incomplete.
- Fable 5.2 alone reviewed the pinned head in fresh
  context and recommended merge without changes. Fable
  and Opus share a model family. Fable compared 2,150
  signed graphs under real and symbolic addresses using
  the test encoders and routes. Requests, refusals and
  counts agreed. Successes also agreed on survivors,
  decisions and links. The model omitted the causes Set.
  All 21 named faults and five more were caught, three
  through exceptions. Neither comparison measured peak
  memory.
- Astra and Fable each confirmed typecheck, all 2,619
  tests and the 101 unchanged claims on both versions.

**Order after 3.34.** Adding a source read changes what
a predicate can see. At a → f the incoming group excludes
position 3 because it cites a part. The same occurrence
can decide a source predicate. Even the indices of the
shared occurrences can differ in the two inputs. Settle
the evidence and work of each predicate on supplied rows
first. Then ask for the source once across pairs and
check which paths a failed read blocks. Earlier relations
add keyed groups and combinations after that. Keep the
Unit 3 exit unchanged.

## 3.35 · Design and agreement on supplied source pointers

[Brief](3-35-source-pointers.md) and [discovery §17](../../vectors/alg2/discovery.md#17-which-pointer-did-the-rule-inspect).
At a → f the two hits in the winning test both say 2.
One is a citation of part of f, the other quotes all
of f. To interpret either number the reader needs its
site's input and that input's order. Use the keyed
one-source Set directly. This keeps the position in
the read available for later links to stores. Even
an empty input needs its own Ref because there is no
key left in the rows.

- Astra encoded the §8 bodies, §12 environments and
  five new values separately in Python. The four-row
  Set has 104 octets before rows. Each row adds 36
  for its key and enclosing record, then the Pointer.
  In order the additions total 116 + 116 + 117 + 120
  octets. The Occurrence target adds one octet to the
  environment at position 0 when replacing that
  pointer with position 3.
- Three matching sites inspect three entries each.
  Five source sites inspect four each. Seven simple
  predicates take five nodes each, the conjunction
  eleven. Add eleven outer nodes for 57. The simple
  runs cost 5 × (9 + 16) steps. Test 1 costs 4 × 6
  plus five more at position 3 inside the predicate.
  Ten outer steps give 164. Test 3 skips one leaf
  and still keeps three hits from its predicate.
- Vary the supplied inputs independently. Seven
  nonempty subsets of the matching positions times
  sixteen source subsets give 112 local judgments.
  Test 2 wins 4 × 8 times. Only a group with quotes
  alone and a source with no uses can reach fallback,
  twice. Test 3 wins the other 78. These are inputs
  for exploration, including inconsistent ones.
- In a disposable export on Node 24.0.0 and 24.14.0,
  Astra checked the five values and ran the landed
  ordinary evaluator over each supplied environment,
  substituting the resulting Bools as leaves in the
  outer tests. Witness indices, test outcomes, winners
  and step totals matched the separate subset model
  in all 112 cases on each version. This exercise uses
  the existing test constructors. It leaves resolution,
  scope, input checks, shared allowances and retention
  in the integrated rule evaluator to the build.

**Design review.** Fable 5.2 alone reviewed `7f26a1df`
against `969a1a5a` in fresh context. Fable agreed to the
roadmap and Unit 3 order and to 3.35 with discovery §17
as the sole next build. No required changes or further
round. Keep this step before source acquisition. The
[delegated grant](../../vectors/alg2/discovery.md#6-a-grant-must-fit-one-withdrawal)
will need the source's scope pointer alongside an earlier
row. Neither Unit 3 exit example requires that whole test.

Fable's independent encoder and evaluator reproduced
the five §17 values, the §12 pair and environments,
the main counts and the 112 judgments. A disposable
prototype on Node 24.14.0 confirmed the limits on
steps, components, arithmetic and levels. It omitted
input validation, sealed links, combined endpoint
selection and the stops on older paths. No suite or
mutations in this review. The brief now gives the
four source indices for §14's equalities. The added
negation case shows how an empty Set can select
suppression while a missing response blocks judgment.

## 3.35 · Test supplied source pointers landed

[PR #327](https://github.com/bombadil-labs/rhizomatic/pull/327)
landed at `0532d89b`. Tree `30aeb92b` matches the
[green head](https://github.com/bombadil-labs/rhizomatic/actions/runs/49989130411)
`40fd8bad` against `42d5c3bf`. Both hits in [§17 test 2](../../vectors/alg2/discovery.md#one-index-two-witnesses)
say 2. Follow the site kind as well as the index.
One leads to position 3 citing part of f, the other
to position 2 quoting f. An empty Set can win a
negated test. A missing input permits no judgment.

- Opus 5.5 implemented preparation, checking, execution
  and inspection at `4e786d6d`. All 21 named mutations
  were caught. The omitted-row probe supplied null.
  The new file runs 66 tests. The temporary 8 KiB
  bitmap detects repeated positions across contexts.
- Astra kept site kinds in one sequence during compilation
  and opened each prepared handle once per judgment.
  Check a nonempty answer missing one row, a repeated
  position separated by another row and a hidden selection
  in a full deferred form. Eight focused mutations failed
  by assertion on Node 24.14.0.
- Astra compared eight rule variants on the 112 input
  subsets against a Python model. The driver used the
  test constructors. On both Node versions all 896
  judgments agreed on outcomes, kinds, witnesses, their
  positions and work. Exact step totals fit and one
  fewer stopped.
- Fable 5.2 alone reviewed the head in fresh context and
  recommended merge without changes. Fable and Opus share
  a model family. Fable reproduced the five §17 values
  and three §12 environments independently. A separate
  model agreed on 3,000 random judgments per version
  including exact step limits. It omitted arithmetic
  and endpoints. All 30 mutations were caught on
  24.14.0. Peak memory was not measured.
- Astra and Fable each confirmed typecheck, 2,685 tests
  and all 101 unchanged claims on Node 24.0.0 and 24.14.0.

**Order after 3.35.** A source input is a keyed Set
whose row indices already identify its contributors
in a strict union. Keep those numbers through acquisition.
One source can correct two targets. Its answer or failure
is shared while the judgment depends on the target.
Bring that read into the 3.34 traversal before earlier
relations add another index and combinations of witnesses.
Keep the Unit 3 exit unchanged.

## 3.36 · Design and agreement on acquiring source pointers

[The brief](3-36-acquire-pointers.md) brings the supplied
input of 3.35 into 3.34's traversal. Use one batch for
all new inputs after incoming at each target. No field
depends on any other answer in that batch. Give source
reads their own numbers so adding them preserves the
endpoint and incoming paths a reader already has.

[Discovery §18](../../vectors/alg2/discovery.md#18-one-source-read-behind-two-judgments)
asks why the same source c gives two different witness
lists. The pointer that cites a is at row 0 and the one
that cites b at row 1. Both rows go into both judgments.
A failed read blocks both. An independently seeded c
still lets the reader reach d through d's own pointers.

Astra derived the four new digests with a separate
Python encoder. The eight source questions add 744
octets, the replies 2,236, receipts 1,944, observations
2,256, sixteen proofs 2,672 and five body deliveries
881. That adds 10,733 octets and 37 candidates to
each run. Test 0 adds five outer steps per pair and
four more at a → f. Test 5 adds two per pair. Add
fourteen steps for each source row per use and five
for each incoming group entry. With W this adds
35 + 4 + 140 + 35 to 192. With W0 it adds
28 + 4 + 112 + 30 to 158.

With W vary which of the eight source answers are
withheld. Of 256 patterns each of a and b is reached
in 64. Either suffices to ask about c's pointers,
giving 112 patterns. Both answers there are needed
to reach c, leaving 28. Both about d leave seven.
A separate queue model reproduced those counts.

In a disposable export on Node 24.0.0 and 24.14.0
Astra used the landed test constructors and signed
routes. Four strict reads reproduced the four digests.
Judging the §16 pairs separately with the prepared
sources gave 406 and 332 steps in total and the
predicted witnesses for the target test. Fixed
sequences of all the questions gave 48 and 44 demands,
215 and 198 candidates and 60,823 and 56,063 octets.
Committing to empty pointers(c) at L refused incomplete
at the final step with the original snapshot coordinates
and a new observation token. These probes check the
parts. The combined schedule, sharing, refusal paths
and evidence links remain for the build.

Fable 5.2 alone reviewed `9378e0e0` including `da4308f4`
against `0532d89b` in fresh context. Fable agreed to
the roadmap, Unit 3 record and order after PR #327,
and to 3.36 with discovery §18 as the only next build
for Opus 5.5. No changes were required. The reviewer
and builder share a model family.

Fable's independent encoder reproduced the four digests.
A separate model agreed on the visits, witnesses and
loss cases. On Node 24.14.0 a disposable traversal
prototype reproduced both totals, the exact limits
and all twelve loss cases in both S orders. It did
not check the sealed inspection paths. Substituting
the proof slot for S survived the prototype's checks
because both contain L and R. Test their order and
the exact demand and local row numbers. The examples
now give both paths to position 2 and specify where
the read of c starts when S is reversed.

## 3.36 · Source reads during correction discovery landed

[PR #328](https://github.com/bombadil-labs/rhizomatic/pull/328)
landed as `b746c719` on `ae42e76f`. Its tree `d11edfb2`
matches head `493cdfd7`. [TypeScript passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/49996495240/job/154112325188).
Only the private TypeScript source and tests changed.

- Opus 5.5 built `a3f22c06`. One additional batch per
  visit takes endpoint then source questions. A failed
  read blocks all pairs that need it. At a → f pointer
  hit 2 leads to position 3 and matching hit 2 to
  position 2. The stores agree but the local rows differ.
  Opus reported all 23 named faults caught. Two hit
  guards. Two used approximations for a failure treated
  as empty and an omission treated as a failure.
- The first build charged rules without a pointer site
  for new empty indexes and one position per pair.
  The §16 counts rose from 348 and 314 to 356 and 321.
  Astra shared the indexing pass and kept those entries
  out of runs without a source read. Both examples
  regained all previous counter values. Check the full
  callback trace and exact limits for both bindings.
  The same body in incoming and pointers costs 360,001
  and 720,002 fraction units separately. The shared
  allowance stops the combined delivery.
- Astra compared signed runs against a Python model for
  all 256 source losses in each S order. Seven in each
  order reached the symbolic conflict. All 512 agreed
  on visits, source scheduling, outcomes and rule work.
  Six additional mutations failed by assertion on
  Node 24.14.0.
- Fable 5.2 alone reviewed the head in fresh context
  and recommended merge without required changes.
  Fable and Opus share a model family. Fable compared
  60 runs without pointer sites to the base and 480
  runs to a separate graph model. All agreed. Both
  models used the test fixtures. Fable caught 17
  mutations. A comment in SourceRun still describes
  a sentinel where the array is empty. Correct it
  when that file next changes.
- Astra and Fable each confirmed typecheck, 2,742 tests
  and 101 unchanged claims on Node 24.0.0 and 24.14.0.
  Neither measured peak memory for one call.

**Order after 3.36.** The rule session already spans
the whole traversal. A supplied relation can use that
lifetime for a keyed index shared across judgments.
Exercise the same evaluator on supplied and acquired
pairs together. Reading a field on a grant must leave
the store schedule alone. Moving that selection to
the pair can add a proof request. Settle this before
one source pointer and one earlier row must jointly
satisfy a predicate. The Unit 3 exit stays unchanged.

## 3.37 · Design and agreement on tests over supplied relations

[The brief](3-37-earlier-rows.md) connects the keyed
groups of 3.6 to the rule sessions of 3.31 and 3.36.
Each exists site has its own key expressions and
relation binding. A session can build that index once
and use it for every judgment. No additional store
operation is needed to read a relation parameter.
Selecting a field on the pair itself can still require
a store, even in a predicate with no rows to test.

In [discovery §19](../../vectors/alg2/discovery.md#19-which-earlier-rows-support-this-decision)
the same two grants apply to c at both targets. One
names b and the other includes K. Combining them
would suppress b and lose its dispute at f. At a → f
one witness can disappear without changing any output.
Losing both changes an ineffective decision while
leaving survivors and direct causes fixed.

Astra used a separate Python encoder and recursive
standing calculation. For each of the 128 subsets of G,
f survives 80 times with K and 24 with J. There are two
distinct survivors relations, seven causes relations
and ten decisions relations across the 256 runs.
In a disposable export the landed 3.6 match supplied
both groups for every pair. A small driver applied the
first predicate and sent the dispositions to 3.28.
On Node 24.0.0 and 24.14.0 all 2,560 groups and all
three output digests per case agreed with the model.
The second outer expression is always false. These
checks do not exercise the new compiler path, site
evidence or acquisition under loss.

By hand the tests have 18 and 14 occurrences. The
first predicate takes eight steps on each of eight
rows and five more on the six with the right target.
The second takes seven on each of ten rows. The
skipped exists leaf costs nothing but its witnesses
still cost those 70 steps. Add 15 outer steps and
48 for both sets of keys. Rebuilding both indexes
for each of five pairs would spend 112 more steps.

Fable 5.2 alone reviewed `6f941389` including `a710437a`
against `b746c719` in fresh context. Fable agreed to
the roadmap, Unit 3 record and order after PR #328.
Agreement on 3.37 with discovery §19 as the sole next
build for Opus 5.5 required one correction to §19.
Fable and Opus share a model family.

With "K" bound to J, Astra's text overlooked the
effective suppression of b. Fable identified grant 5.
Astra rechecked the five decisions from the table.
d disputes c, so c stands and suppresses b. Of the two
suppressions of f only a's acts. The example now says
both. This meets the condition without another round.

Fable reproduced the six digests and the subset counts.
A disposable prototype checked the execution totals
on supplied groups. Signed routes and inspection still
need testing. Two separate faults in the treatment of
F require two tests. The brief now covers both field
paths and gives comparison bounds for the landed index.
After combining pointers with earlier rows, reassess
whether the pinned exit programs can run before the
ordered reducers.

## 3.37 · Tests on supplied relations landed

[PR #329](https://github.com/bombadil-labs/rhizomatic/pull/329)
landed as `b8cabb9d` on `3bf9515d`. Its tree `b114a3d7`
matches reviewed head `0bfa9ad7`. Only private TypeScript
source and tests changed. [CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/50004769637).

- The [rule evaluator](3-37-earlier-rows.md) indexes the
  supplied rows once for each site in a session. A key
  that missed keeps its typed value. A group that failed
  keeps every rejected row. Both judgments by c use
  grants 5 and 6 and only the one at a finds a witness.
  The five judgments cost 227 steps together and 339
  separately. Reusing an index still requires testing
  the group for each pair.
- Opus 5.5 built `f6b2054e` and reported all 22 faults
  caught. Chapter 01 §1 settles the question about tuple
  rows. Each tuple is a record with positional fields.
  Astra added a test with nonadjacent group members and
  a test stopping inside E before any F evaluation.
  Both mutations failed by assertion.
- Astra compared signed runs with a separate Python
  model on all 128 grant subsets and both keys. The
  driver varied route and S order by subset. On each
  Node version the 256 runs agreed on visits, requests
  by count, group and hit positions, requested keys,
  all three output digests and 33,536 steps in total.
  It reused the tests' signed routes.
- Fable 5.2 alone reviewed the head in fresh context
  and recommended merge without required changes. Fable
  and Opus share a model family. Fable reproduced the
  six digests and compared 4,800 judgments on 400 rules
  per version with a separate model. All agreed. The
  random runs used supplied inputs. Fable caught 26
  mutations by assertion. Two comments still count two
  site kinds. Update them when adding the next kind.
- Astra and Fable each confirmed typecheck, 2,788 tests
  and 101 claims on Node 24.0.0 and 24.14.0. Neither
  measured peak memory per call. The reviewer reported
  removing temporary claim directories by a shared
  prefix. Astra's runs had finished. All 189 affected
  tests passed again under a private temporary directory
  on 24.14.0. Use a private TMPDIR for probes and remove
  only the exact directory created for that run.

**Order after 3.37.** Combine one source pointer with
one earlier row next. The two existing indexes answer
different questions. At a given source, the pointer
position can determine which grants apply. One list
of numbers can no longer identify the witnesses.

Astra decoded the pinned lab policy and One and Two
from the shared vectors. The policy has six instructions.
Each handoff program has 32, including one call, one
correction and one summary using count alone. None of
the three uses list or first. Move the pinned runs
ahead of ordered reducers. Prove the request schedule
and first failing instruction across calls sooner.
Keep the remaining forms and the Unit 3 exit unchanged.

## 3.38 · Design and agreement on source pointers and earlier rows

[The brief](3-38-correlate.md) joins one pointer and
one earlier row before testing either as a witness.
In [discovery §6](../../vectors/alg2/discovery.md#6-a-grant-must-fit-one-withdrawal)
a scope pointer for u cannot borrow v's time interval.
A grant in force on the asserted date still leaves open
when the reader first had evidence of the withdrawal.

[Discovery §20](../../vectors/alg2/discovery.md#20-which-pointer-and-grant-work-together)
distinguishes grant rows, pointer positions and store
copies. Four hits support an ineffective suppression.
Keeping just one grant or just one pointer can leave
two hits in different ways. A pair of numbers addresses
one hit. The ordinary site list gives just the source
indices with hits. Keep the complete combinations and
each lookup separately. That lets a reader distinguish
an empty source, a key that missed and a group that
failed the predicate.

Astra derived the seven digests with a Python encoder
and standing model. Varying every subset of the seven
grants and both keys gives 256 cases per role. The seed
survives 112 with "uses" and 48 with "quotes". The main
case has 20 combinations. Of these, 14 reach target
equality, 12 reach role equality and eight or four reach
membership. The predicate costs 20 × 8 + 14 × 8 + 12 × 6
plus five per membership. Add 40 steps for E, 21 for F
and five outer leaves. The index takes 19 comparisons
to build and 25 to probe. The one lookup for None
takes three comparisons at one component each. All
others cost two each. This gives 85 components before
the predicates.

Astra used a disposable export on Node 24.0.0 and
24.14.0. A landed pointer test following every pair
took 28 demands, 56 lookups and verifications, 125
candidates and 35,911 octets. Evaluating the two keys
and predicate separately on these signed inputs gave
the four input digests, all hits and 445 or 425 steps
before the five leaves. This probe rebuilt environments
and compared key bytes. The combined session must still
demonstrate typed comparison, sharing, work limits and
the two paths back to the evidence.

Fable 5.2 alone reviewed `00abc859`, including `d13cca79`,
against `b8cabb9d` in fresh context. Fable agreed to the
roadmap, the Unit 3 record and order, and 3.38 with
discovery §20 as the sole next build for Opus 5.5.
No changes were required. Reviewer and builder share
a model family.

Fable's independent encoder and model reproduced all seven
digests, the three reused §19 results and both subset
counts. Fable counted 35 checked occurrences, 450 and
430 steps, and 139 and 135 comparison components. A
disposable prototype ran signed cases in both S orders
on Node 24.0.0 and 24.14.0, including the loss table.
Fable tried §6 only on supplied inputs. Of 443 related
tests, 438 passed and five expected the old deferral.
Signed §6, inspection and the full checks remain for
the build.

Fable decoded all three pinned programs and confirmed
that instruction 24 in each handoff is the correction.
The roadmap now distinguishes a local stop for a form
the witness lacks from the program refusals. When we
plan execution, show how correction demands join the
identity, inventory and implied-row checks across earlier
reads and calls. The existing sequence covers only fixed
operations.

## 3.38 · Tests on source pointers and grants landed

[PR #330](https://github.com/bombadil-labs/rhizomatic/pull/330)
landed as `3ee07063` on `8ebcda68`. Its tree `b2b7415d`
matches reviewed head `24150100`. Only private TypeScript
source and tests changed. [CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/50014001501).

- [Correlate](3-38-correlate.md) keeps each successful
  combination of source row and grant row. In §20 four
  hits lead to eight store links. The suppression they
  support is ineffective. A failed lookup, a group
  with no successful combination and a withheld answer
  have different consequences. The inputs explain a
  rejected combination without naming a failed conjunct.
- Opus 5.5 built `4c65b469` and reported all 25 named
  faults caught, including two approximations for copy
  counting and omitted rows. Astra changed inspection to
  visit only source rows with hits. A new test caught
  three faults by assertion, including a site offset
  that lost both grants at the last row.
- Astra compared 512 signed runs on Node 24.14.0 with
  a separate Python model and encoder. The driver used
  the test stores and varied their order across all grant
  subsets, keys and roles. All three relations agreed
  byte for byte, as did the groups, keys, witnesses,
  combinations and counts. Across 5,120 predicate runs
  there were 960 hits. The seed survived 112 of 256
  cases with "uses" and 48 of 256 with "quotes".
- Fable 5.2 alone reviewed the head in fresh context
  and recommended merge without required changes. The
  reviewer and builder share a model family. Fable
  reproduced the four input digests, checked 2,000
  random rules on supplied inputs and caught 28 of
  29 faults. Building the index before the first E
  survived the targeted test. A direct probe confirmed
  the order on the head. When changing correlate next,
  stop inside the first E and require zero F evaluations.
- Astra and Fable each confirmed typecheck, 2,827 tests
  and 101 claims on Node 24.0.0 and 24.14.0. Neither
  measured peak memory per call.

**Order after 3.38.** All four correction forms now run
with supplied relations. Earlier instruction operands
still need a program. Start with the actual six-instruction
lab policy. Its body and proof reads take the same input
keys, so [3.25](3-25-reuse.md) already knows how to compare
them. The other four instructions can run on checked
results, with their own evidence links. This tests demand,
earlier operands and declaration sites on a real program
before the first import.

Astra decoded and re-encoded the three pinned items. Both
handoff programs call the policy at 1, after computing its
keys at 0. At 18 and 19 they need keys computed from
earlier reads. At 24 they need recursive correction with
the same M seen earlier in a different slot. Carry identity,
inventory and implied rows across those boundaries. A
sequence of independent successful calls cannot establish
that all their observations agree. Reassess the split after
running the policy. Keep the Unit 3 exit unchanged.

## 3.39 · Design and agreement on running the pinned lab policy

[The brief](3-39-policy.md) starts from one program item
and separates checking the bytes from running the checked
plan. [Program bytes §7](../../vectors/alg2/program-bytes.md#7-run-the-pinned-lab-policy)
varies the test, the outputs, the selection and the evidence.
An extra read between h and p makes a skipped instruction
visible in the refusal site. Two uses of the same question
must remain visible too.

- Astra decoded and re-encoded the policy and three roster
  assertions with a separate Python reader. From the typed
  schemas, O1, its proof and each roster I formed the input
  and result bytes, including the empty results. I changed
  the arrays directly to compute the two new pins.
- With one body candidate for each answer, the two
  questions take 179 octets, the responses 625 and
  the two copies of O1 436. The receipts take 479,
  observations 557 and four evidence proofs 668.
  That gives 2,944 octets. The proof inside the proof
  response needs one more verification. I found both
  receipt and observation bodies in the withdrawal file.
- In a disposable export I supplied the two fixed steps
  to 3.25 and passed their assembled rows to 3.6 and
  3.5. I adapted the operand names and supplied the
  literal separately. The four checked operations gave
  the expected bytes across editions on Node 24.0.0 and
  24.14.0. On one row per input each side of match
  takes seven expression steps. Membership adds seven.
  At 01 and 02 the projections add eleven and five.
  At 03 those last two operations process no rows.
- The same sequence accepted a repeated body read.
  A committed empty body response beside the proof
  failed at step 1 in either order. These probes join
  the landed pieces by hand. They leave program parsing,
  static sites, binding, dependency selection, ownership
  and the combined limits for the build and its review.

The policy takes an already checked roster. The run can
show which revision supported the answer. Establishing
who may issue it and whether to accept it for the chosen
use remains a separate obligation under [21 §2](../../spec/alg2/21-lab-authority.md#2-supply-a-signed-roster).

Fable 5.2 alone reviewed `a85a030d`, including `636837b8`,
against `3ee07063` in fresh context. Fable agreed to the
roadmap, the Unit 3 record and order, and 3.39 with
program bytes §7 as the sole next build for Opus 5.5.
No changes were required. Reviewer and builder share a
model family.

Fable rebuilt the 937 policy octets from the chapters
and reproduced all §7 lengths and digests. A separate
adapter over the landed operations gave the six selections,
the five signer cases and the same counts on Node 24.0.0
and 24.14.0. With the extra body read skipped, the missing
proof belongs to instruction 2 even though its step is 1.
The adapter left program checking, binding, ownership and
limits to the build.

I took all three optional clarifications. An earlier
declaration fault precedes a later deferred form.
Inspection identifies the value arguments too. Give
the split stores distinct source coordinates so their
different answers can describe different inventories.

## 3.39 · Running the pinned lab policy landed

[PR #331](https://github.com/bombadil-labs/rhizomatic/pull/331)
landed as `1bba0c15` on `0187616a`. Its tree `70673650`
matches reviewed head `78160406`. Only private TypeScript
source and tests changed. [CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/50027874039).

- The [runner](3-39-policy.md) checks the 937 policy octets
  once. At 02 membership still passes and the last projection
  drops the changed roster Ref. At 03 the proof still matches
  but membership rejects the header. A withheld proof stops
  at the read's original position even after a skipped read.
- Opus 5.5 built `67824579` and reported all 21 named
  faults caught. Astra fixed exposed state, raised limits,
  shadowed meters, snapshots of arguments and columns and
  inherited cutoff entries. Seven tests failed on the
  builder head. Another checks large signed integers.
- On `68afa36b` Astra compared 780 generated pure programs
  per Node version with a Python encoder and evaluator.
  Pins, outputs, demand and intermediate values agreed.
  A separate model of all 31 nonempty selections of the
  extended policy across three editions and four withholding
  patterns agreed on 120 successes and 252 refusals per
  version. The driver used the test signer and fixtures.
- Fable 5.2 reviewed that head in fresh context. Fable
  reproduced the policy and caught 32 faults. Of 80,000
  generated examples, ten gave different checking results.
  Nine arose from the reviewer's checker. The last looked
  similar but was not inspected. All 2,065 comparable
  pure runs agreed. Fable recommended merge and reported
  that 2,308 octets could retain about 634 MB of types.
- Astra took that finding and the note on bad read references
  before merge. The checker now shares immutable types and
  charges their full expanded sizes. Six projections that
  double the row type followed by six filters build 18 type
  nodes instead of 2,889 and still charge 1,341 declaration
  nodes. Invalid initial read references now fail at the
  read. A reference to an earlier result still stops locally.
  Four more small mutants failed by assertion.
- Fable 5.2 reviewed `78160406` independently in fresh
  context and recommended merge. Each round had one
  reviewer from the builder's model family. Fable measured
  about 0.52 MB retained after collection on the 2,308-octet
  case, checked 7,344 single-node replacements and caught
  eight faults. Peak heap remains unmeasured. The review
  used the suite for signed evidence. Astra and Fable each
  confirmed typecheck, 2,931 tests and 101 claims on
  Node 24.0.0 and 24.14.0.

**Order after 3.39.** The runner can list every question
before it has read a single row. That ceases to hold both
inside the handoff and across a call. First change this
one assumption. Instructions 12 through 22 of both
[handoff programs](../../vectors/alg2/handoff.md#2-run-each-rule)
need one indexed slot, values, three strict reads and the
three pure operations already in the runner. They let a
reader check mappings on real file evidence before adding
imports. In particular the first read can expose an
omission at the second. Reuse the same comparison when
the third read needs proofs. Check earlier result schemas
even when the result will be empty.

Then revisit import resolution, shared plans and distinct
call sites. The same evidence must survive entry to and
return from a child, then discovery at instruction 24.
Keep the Unit 3 exit unchanged.

## 3.40 · Design and agreement on reading computed keys

[The brief](3-40-computed-reads.md) extends the pinned runner
to values and strict reads anywhere in the instruction order.
[Program bytes §8](../../vectors/alg2/program-bytes.md#8-which-mappings-earn-a-second-lookup)
adds one read to the common mapping instructions. A proof
can change which header is wanted again without changing
any earlier body answer. After a complete miss on b's proof,
the later read still asks about a. Its local demand changes
from 1 to 0. Its shared request number stays 3.

- Astra decoded and re-encoded both handoff programs in
  Python. I took the eleven identical declarations from
  each, changed the wrapper and added the final read.
  I constructed the typed rows from the mapping bodies
  and proofs, ordered them by key and value and checked
  the six responses against the Basis in the withdrawal
  file. The questions and pins match the evidence bodies
  there. The first two responses each need b and a. Each
  later fresh answer needs one of them. Eight copies of
  178 octets add 1,424 to the 613 request, 2,034 response,
  1,513 receipt, 1,747 observation and 2,004 evidence proof
  octets. The repeated questions add 178 logical octets.
- In a private export I adapted the expressions to
  3.9, 3.5 and 3.6. The declared input types came from
  the hand-built values. The operations produced the
  expected bytes, checking 65 occurrences and executing
  144. I supplied the derived keys to one fixed 3.25
  sequence with signed routes using the policy fixtures.
  All four assembled sets matched. The six pins, eight
  uses, 32 candidates, 9,335 delivered octets, 12 lookups
  and 14 verifications agree with the hand counts.
- The 49 deliveries vary only the reads reached before
  the run ends. Twenty-one fail at incoming, twelve
  at body and seven at proof. Nine permit a result.
  I ran the 49 fixed sequences with the predicted keys,
  checking pin order, refusal step or final header bytes.
  The probes reused the example coordinates in isolated
  runs with replacement commitments. The shared cases
  require fresh revisions for changed inventories.
  Results agreed on Node 24.0.0 and 24.14.0.
- These checks supply future keys in advance. They leave
  the changing sequence, the check of a computed operand,
  the refusal path through the program and the links
  from one instruction to the next to the build. Keep
  the old preflight for known sizes. Reserve a computed
  read's uses when its actual key count becomes available.

Fable 5.2 alone reviewed `72637a29`, including `f41896bb`,
against `1bba0c15` in fresh context. Fable agreed to the
roadmap, Unit 3 record and order, and 3.40 with program
bytes §8 as the sole next build for Opus 5.5. No changes
were required. Reviewer and builder share a model family.

Fable's separate Python codec, evaluator and coverage
model reproduced the 1,422 program octets, all the
digests and counts, the contributing positions and the
49 outcomes. Fable checked the order against the landed
runner by reading. Keeping unfinished state private
while extending the sequence remains a build risk.

I took both suggestions. The roadmap names the slots
and operations needed before the full handoff. The
brief adds a computed read followed by a read whose
key count is already known. One available use must
stop the first read before any callback.

## 3.40 · Reading computed keys landed

[PR #332](https://github.com/bombadil-labs/rhizomatic/pull/332)
landed as `d43ca152` on `fed239e8`. Its tree `74ecd20b`
matches reviewed head `d279af98`. Only private TypeScript
source and tests changed. [CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/50037975169).

- The [runner](3-40-computed-reads.md) runs instructions
  12–22 of One and Two inside the [§8 program](../../vectors/alg2/program-bytes.md#8-which-mappings-earn-a-second-lookup).
  The last read needs a header again for a different
  reason. Its local demand can move while the shared
  question number stays fixed. A committed empty proof
  can drop one result. An empty header that contradicts
  the incoming rows stops the program before proofs.
- Opus 5.5 built `013a295c` and reported 23 isolated
  fault probes caught, two by assembly checks. Astra
  got a genuine sequence of 73 invented entries from
  an exported session constructor without a request.
  An empty key Set could also exceed the node ceiling
  by its payload node. Both tests failed before the
  fixes. Incremental entry and sealing now require a
  private key held by the runner. There is no constructor
  registration. Keep that boundary across calls.
- On each of Node 24.0.0 and 24.14.0 Astra checked
  all 49 deliveries in all 15 orders of nonempty output
  selections. The model reused test encoders and signed
  stores. 154 passed. At instructions 1, 6 and 7 the
  counts of first stops were 315, 168 and 98. Selecting
  found alone avoids every header and proof failure.
- Fable 5.2 alone recommended merge on `d279af98` in
  fresh context. Reviewer and builder share a model
  family. Fable reproduced §8 with a separate encoder,
  compared 2,400 random programs per version against
  the previous fixed sequence and caught 12 faults on
  24.14.0. The comparison used body and proof reads.
  The guard adds cyclic imports. Fable tried each source
  module first on both versions. Initialization and the
  guard held. Keep the guard out of module initialization
  and update the old sequence constructor diagnostic
  when touching it. Peak heap remains unmeasured.
  Astra and Fable each confirmed typecheck, 2,998 tests
  and 101 claims on both versions.

**Order after 3.40.** One continuing comparison can now
take a key as soon as an instruction computes it. This
removes the need to predict a child's keys. Both handoff
programs start with the same two instructions. A single
lab slot suffices to run those two with the actual policy.
Keep that slot unchanged across calls for now. Check the
import closure and exercise it in the same slice so a
reader can trace an actual child result. A checked child
can be shared while its arguments, demands and results
differ at every use. Bound the number of instances before
expanding them.

Then add the other bindings and operations, including
the shared M in maps and changes. Correction discovery
must join the same comparison at instruction 24. Keep
the Unit 3 exit unchanged.

## 3.41 · Design and agreement on calls to the pinned lab policy

[The brief](3-41-calls.md) takes one unchanged indexed
binding across calls. [Program bytes §9](../../vectors/alg2/program-bytes.md#9-the-same-policy-at-two-call-sites)
starts with the actual call at instruction 1 of One and
Two. Twice asks a second time with a different roster.
Outer uses a single result but requires both checks.

- Astra decoded and re-encoded both handoff files and
  the policy with a separate Python codec. The prefix,
  report and g declarations, lab slot, eligible import
  and first two instructions are identical. The expected
  interface matches the policy's declarations and ports.
  I built Gate, Twice and Outer and changed the pin through
  both levels for the negated policy. The six lengths
  and digests are in §9. A different pin changes all
  three parents even when the types stay the same.
- Twice checks 37 occurrences in the policy, two for
  obs and one for each value argument. With g at 01 and
  next at 02 both calls spend 37 in the policy, giving
  78 executed in total. At 03 a rejected header saves
  11 in w and five in d. The fork spends one more on
  negation in each call. At the two sites the same
  proof can support opposite decisions.
- I enumerated both policies, nine ordered pairs of
  editions and seven nonempty selections. Of 126 runs,
  54 need both calls and 24 give opposite verdicts
  across those two calls. Expect 360 read steps with
  108 reuses and 5,742 expression steps. Withhold the
  proof instead and 72 first failures go through call
  1, the other 54 through call 2.
- In a private export I substituted both six-instruction
  policy bodies directly into a single program with obs
  and all three outputs. I renamed locals and used the
  corresponding root roster at each use. On both Node
  versions this straight-line control matched all nine
  pairs of editions on signed Withdraw evidence, using
  the landed test fixtures. The four steps used entries
  0,1,0,1 and 358 logical octets. At 01 and 02 it spent
  76 occurrences because the two value arguments were
  already substituted. It exercises neither import
  checking nor the call boundary.
- A small graph can double the work at each level.
  Count instances by call declaration before expanding
  them. Preserve pin sharing during static checks and
  separate paths during demand. A later failure must
  never expose a child that ran earlier. The cost of
  checking a closure, nested demand and sealed links
  remain to be demonstrated by the build.

Fable 5.2 alone reviewed `0f401387` including `f7d1d614`
against `d43ca152` in fresh context. Fable agreed to
the roadmap, Unit 3 record and order. Agreement on
3.41 as the sole next private TypeScript PR by Opus
5.5 required three changes. Fable said adopting them
sufficed without another round. Reviewer and builder
share a model family.

- Fable measured 15.7 MB retained by one leaf with
  64 filters on 10,000 rows. Four calls to a program
  with 62 calls to that leaf fit in 253 instances.
  The 248 leaves could retain about 3.9 GB. This was
  an extrapolation. Neither of us ran that expansion.
  I added both required totals across all instances.
  The expression ceiling allows 64 times 1,048,576
  steps. The operand ceiling allows 64 times two
  inputs of 65,536 rows. These bounds preserve the
  previous single-program allowance. Test with small
  lowered limits. They do not establish peak memory.
- Forwarding an argument directly to a child preserves
  known size. Passing through an output port makes keys
  computed, even when Echo returns its input. Test when
  the first callback occurs under a one-use limit.
- The original pair of policy calls changed only value
  arguments. A mistaken cache of relation arguments
  could survive. The [new case](../../vectors/alg2/program-bytes.md#two-calls-to-body)
  changes the keys between two calls to Body. Require
  the question and completed miss to follow the binding.

Fable reproduced the pins and counts with an independent
codec and checked the 126 cases on both Node versions
after substituting the policy instructions directly.
The review added back the work of call arguments and
of a projection omitted by that substitution. It left
the four contradictions across calls to the build.
I also took the notes on interface comparison, Outer
and the place for restrictions and two slots.

## 3.41 · Calls to the pinned lab policy landed

[PR #333](https://github.com/bombadil-labs/rhizomatic/pull/333)
landed as `c8ad4aca` on `807c30b2`. Tree `b847d048`
matches reviewed head `84c8d231`. Seven private TypeScript
source and test files changed.
[CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/50095496262).

- [Twice](../../vectors/alg2/program-bytes.md#9-the-same-policy-at-two-call-sites)
  uses one body answer and one proof answer across two
  calls. Each call still has its own roster argument,
  membership decision and output rows. In Outer a
  selected port that the parent never returns can
  decide where a missing proof first stops the run.
- Opus 5.5 built `0655acb5` and reported all 29 targeted
  faults caught, one through a sealing guard. Astra
  reproduced two defects. A five-step allowance admitted
  a sixth evaluation before throwing. An output with three
  items but a malformed operand escaped the interface
  check. At `6f3017cf` the evaluator charges before each
  occurrence and the resolver distinguishes bad operand
  form from an unresolved reference. A separate import
  count preserves the previous declaration counts.
- At that head Astra used the signed test fixtures for
  all 15 selection orders, both policies and nine edition
  pairs on each Node version. Of 270 successful runs,
  180 needed both calls and 80 gave opposite decisions.
  Withholding each answer gave 540 expected first stops.
  A separate encoder and model checked 448 nested runs
  and 640 leaf instances per version.
- Fable 5.2, sole reviewer in fresh context, reported
  agreement on 18,000 generated resolutions and 7,500
  execution graphs but found a blocker in a small unused
  import. A Set(Bool) port passed standalone and could
  move the fault into the child. The same relation test
  now checks parameters, ports and outputs. Under
  [05 §2](../../spec/alg2/05-typed-bytes.md#2-schema-and-payload)
  a tuple is a positional record. Named and positional
  rows both pass. Set(Bool) remains legal as a value.
- On `84c8d231` Astra checked 68 refusals, 20 acceptances
  and ten typed results per version with a separate
  encoder. The new regression failed alone on restoring
  the faulty port check. Fable 5.2 alone recommended
  merge in fresh context. A separate 569 expectations
  passed per version, with 60 differences on the preceding
  head. Fable caught eight more mutations. Reviewer and
  builder share a model family. Both Astra and Fable
  confirmed typecheck, 3,128 tests and 101 unchanged
  claims on Node 24.0.0 and 24.14.0. Neither measured
  peak heap at the run ceilings.

**Order after 3.41.** A call already keeps its arguments
separate. Every read still goes to the whole array of
columns. That assumption fails as soon as maps asks M
and changes asks M and A. Settle binding order, sharing
and the reason for each use with fixed, authorized slots.
An empty archive answer can be essential even when the
same header is available in M. The binding must survive
a call that makes no requests.

Then add restrictions and flow checks at every declared
instance, including the ones that demand skips. A restriction
uses the immediate caller's order. The evidence acquired
on the wider binding cannot answer for a narrower scope.
Keep the remaining handoff operations and the Unit 3 exit
in the [roadmap](../../ALG2.md#unit-3).

## 3.42 · Design and agreement on sharing across indexed slots

The [next brief](3-42-slots.md) uses the exact four slot
declarations of One and Two. Its [two calls](../../vectors/alg2/program-bytes.md#10-one-store-in-two-slots)
read M and the ordered union of M and A in opposite
directions. On the original holdings, all three results
are equal. On split holdings, the parent can see b only
through changes. The second call can then be the first
to need A's answer about b.

- Astra used a separate Python codec on the handoff
  programs, bodies and withdrawal file. The child and
  parent take 407 and 947 octets. The prior test helpers
  gave the same bytes. Four questions of 89 octets each
  account for 356 delivered and 1,068 logical octets.
  Add 762 for responses, 956 for receipts, 1,112 for
  observations, 1,336 for eight proofs and 178 and 117
  for b and n. The total is 4,817. Four groups of four
  evidence items and two bodies give 18 candidates.
- With all outputs, the two calls each pass two rows,
  read twice on two keys and project two rows. That
  gives 16 operand rows. The projection checks two
  occurrences once and runs them on four rows. The
  width sum is 1 + 2 + 2 + 1. The four reads make
  twelve uses. Only the first two add entries.
- For each of M and A at each of b and n, supply a
  header, commit an empty answer or withhold the answer.
  Count all 81 assignments, including choices never
  reached. The first call starts with 36 complete M
  assignments and ends with 25 successes. Per key an
  empty M permits all three A choices and a present M
  requires one of two complete A choices. The second
  call needs all four answers, giving 16 successes.

  | Demanded calls | Stop at 0/0 | At 0/2 | At 1/0 | Pass |
  |---|---:|---:|---:|---:|
  | out | 45 | 11 | 0 | 25 |
  | back | 0 | 0 | 65 | 16 |
  | both | 45 | 11 | 9 | 16 |

- In a private export at `c8ad4aca`, the landed fixed
  sequence and strict assembler agreed with the model
  for 486 signed sequences per Node version, 24.0.0
  and 24.14.0. That covers the three demand patterns
  in both union orders. Two further runs per version
  used the file evidence. The probe supplied keys and
  slot positions in advance. It did not run the new
  programs, validate unions or exercise the proposed
  inspection links. The instruction and operand counts
  above are hand derivations.

**Agreement.** Fable 5.2 alone reviewed `47f9742d` and
`57a0e5fe` against `c8ad4aca` in fresh context and agreed
to the roadmap, order and brief. A separate encoder
reproduced §10. A disposable runner with already flattened
slots reproduced the two calls, the split holdings, the
81 assignments in each order and the two-name contradiction
at 1/0. Union validation, ownership and inspection remain
for the build. The reviewer and Opus 5.5 share a model
family.

We took all five optional suggestions. Check the old
shorthand after unresolved imports and before binding.
Check assignment shapes before deciding binding faults.
Inspect position zero consistently even for negative zero.
Read in the middle of two swaps and exercise a binder
that collides with the second slot.

## 3.42 · Shared stores across indexed slots landed

[PR #334](https://github.com/bombadil-labs/rhizomatic/pull/334)
landed at `b3018165` on `daf13856`. The tree `059cef1f`
equals the reviewed head `887bd518`. The
[TypeScript job](https://github.com/bombadil-labs/rhizomatic/actions/runs/50107310472/job/154494660734)
passed. Only private TypeScript source and tests changed.

- Opus 5.5 built `d0e5949d` and reported 25 named faults
  caught. The two calls use four answers twelve times.
  A name can serve both slots. Two names for the same
  coordinates require two routes and one consistency check.
- Astra found that even a run about to stop for excess
  steps could scan one wide binding for each read across
  256 instances. In `887bd518` the runner counts every
  width but visits at most 1,024 positions to find the
  routes. Eight targeted faults failed alone on Node
  24.14.0, one by tripping the unused route.
- Astra ran the model above against the full runner with
  signed routes from the tests. Each union order gives
  one selection of out, three of back and three of both.
  Of 1,134 runs per version, 242 passed. The stops were
  360 at 0/0, 88 at 0/2 and 444 at 1/0. Another 400
  generated runs included 180 passes and 12 stops at 1/2.
  The model agreed on requests, refusals, result bytes,
  widths, misses and links.
- Fable 5.2 alone recommended merge in fresh context.
  Its encoder reproduced §10 and its model agreed on
  150 two-level graphs. All 33 mutations failed, 18 in
  isolation. The armed inspection test covers the new
  accessors. Older ones have separate coverage. In the
  test comment read five raw members for the original
  binding, as the assertion says. Reviewer and builder
  share a model family. Astra and Fable confirmed typecheck,
  3,206 tests and the unchanged 101 claims on Node 24.0.0
  and 24.14.0. Peak heap at the ceilings remains unmeasured.

**Order after 3.42.** A step's slot already tells us
which stores must answer. A map of executed steps cannot
tell us what an unused call was allowed to receive.
Validate the whole declared call tree before selecting
work. Preserve the explicit derivation of a narrower
scope even when two parents could have passed it on.
A parent can still give the child an argument from a
wider scope, so check that disclosure independently.
Keep the remaining handoff operations and Unit 3 exit
in the [roadmap](../../ALG2.md#unit-3).

## 3.43 · Design and agreement on restrictions and disclosure checks

The [next brief](3-43-restrictions.md) uses
[Window](../../vectors/alg2/program-bytes.md#11-which-keys-may-reach-a-narrower-store).
Window passes b and n to Parent. Parent sends both to a
child whose slots exclude b. A reader must be able to
see that disclosure even when the output contains only
n. Denying it also blocks a selection that skips the call.

- Keep the caller responsible for establishing scope
  containment and the meaning of its trust choices.
  Ask for a decision at every declared site. The example
  needs one execution decision, eleven slots (3 + 4 + 2 + 2),
  three argument transfers and five key flows. There are
  only four instances, including the root. Original alone
  needs all twenty decisions and one read.
- The added root projects ids from the union of A and M.
  Each narrower slot retains a position in its immediate
  parent. Entry 5 serves three uses. The last one derives
  from maps at position 0, the others from catalog via
  changes. Replacing the last 0 with catalog's 1 would
  try to pass a nonexistent component.
- Astra's separate encoder reconstructed the §10 pins,
  the new 1,017-octet root, both new questions and the
  two pins using b, n and the stipulated coverage. Eleven
  uses cost 979 logical octets. Six questions, six answers,
  six receipts and observations, twelve proofs, b and two
  deliveries of n give 534 + 1,143 + 6 × (239 + 278 +
  334) + 178 + 234 = 7,195 octets. Two checked projections
  visit 2 + 2 + 1 rows at two occurrences each. The
  operand row counts by instance are 6 + 4 + 6 + 4.
- Independently keep M or narrow to D at changes and
  at the last check. Request original only or both
  labels. For each of the eight cases withhold any
  subset of six answers. Of 512 assignments, 480 stop
  at the root read. Of the other 32, six stop at 2/0/2,
  three at 2/1/2 and 23 pass. The five cases that
  never ask D each pass all four remaining assignments.
- A disposable patch of `b3018165` supplied the chosen
  lists at the two call levels. On Node 24.0.0 and
  24.14.0, the signed runs agreed on those 512 outcomes,
  request order and result bytes, and the full run
  matched the counts and entries. This exercised the
  landed runner with known bindings. The new authority
  checks, rejection order, ownership and inspection
  still need implementation and review.

**Agreement.** Fable 5.2 alone reviewed `0631917f` and
`e569a8d3` against `b3018165` in fresh context. Fable
agreed to the roadmap and order and required an evidence
change for the brief. We adopted it as sufficient without
another round. Opus 5.5 and Fable share a model family.

A lookup keyed only by site could approve (A,M) while
the runner used D. Require the exact inputs of all twenty
decisions in order, including the restricted columns,
immediate parent positions and effective read slots.
Test each mismatch on its own. Fable's independent encoder
and binding model reproduced §11. A separate scratch
runner with supplied lists reproduced the 512 outcomes.

We also clarified empty argument lists, column identity
during decisions and the limit of the one-name table.
A history prefix here costs 39 octets. The two M to D
comparisons each charge 39 + 39 + 4, so 164 fits and
163 stops. Explicit batch permissions remain open for
the later work on batch reads. Neither handoff uses them.

## 3.43 · Checking what a child may learn landed

[PR #335](https://github.com/bombadil-labs/rhizomatic/pull/335)
landed at `b9f656b6` on `1b2d1ad9`. Tree `26ee6928`
matches the reviewed head `f10c35ca`.
[CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/50121425883).
Only private TypeScript source and tests changed.

- Opus 5.5 built `e3b77775` and reported 29 named
  faults caught. Even when only the root runs, the
  caller must permit every disclosure in the declared
  tree. Unchanged child slots share a list and imply
  i at i. Inspection expands those positions on request.
- Astra found that reading the trust choice could
  overwrite the earlier authority or shrink its buffer
  to zero. Own the first field before reading the next.
  A run selecting original alone also counted eight
  executed mappings instead of zero. All three assertions
  failed before `f10c35ca` and passed after it.
- Astra used the signed fixtures with a separate model
  on Node 24.14.0. For each catalog order a parent slot
  can contain A, M, D, both A and M, or both A and D
  in that order of inheritance. The two uses of each
  slot give 1² + 2² + 1² + 5² + 3² = 40 choices.
  Both slots and both orders give 3,200 runs. All 64,000
  decisions, parent positions, request orders, entries,
  misses and output bytes agreed. Selecting original
  alone and rotating the denied site gave 3,200 refusals
  without a store call.
- Fable 5.2 alone recommended merge in fresh context.
  A separate encoder reproduced §11 and a binder agreed
  on 23,000 generated cases with empty keys. Of 28 review
  mutations 26 failed, one was equivalent and forcing
  history escaped. Fable checked that the actual runner
  passes history and times 0, 7 and −1 correctly. Add a
  signed validity case on this entry in the next build.
  The outer items of a restriction are read before its
  nested lists. The checked lists are the ones used.
  Reviewer and builder share a model family. Astra and
  Fable confirmed typecheck, 3,310 tests and the unchanged
  101 claims on Node 24.0.0 and 24.14.0. Peak heap at the
  ceilings remains unmeasured.

**Order after 3.43.** The two handoff programs share the
same inputs and declared permissions. Only the threshold
differs. Test expand, join and the count summary in one
run with an explicit choice among the verified mappings.
This isolates the measurement test and the count from
the later question of which mapping corrections stand.
The next build must leave the real correction instruction
at its local stop. Keep both original runs and the
[Unit 3 exit](../../ALG2.md#unit-3) unchanged.

## 3.44 · Design and agreement on measurement and threshold runs

The [next brief](3-44-threshold.md) uses
[program bytes §12](../../vectors/alg2/program-bytes.md#12-which-mappings-reached-the-threshold).
One extra relation lets the reader take either, both
or neither of the verified mappings. Adding n never
increases the count. The explicit match gives a
different program pin and supplies no evidence that
a withdrawal stands. Keep the original two pins for
the next test of correction across calls.

- Astra used a separate Python codec on the handoff
  items. Three edits give two 3,984-octet roots that
  differ at offset 3306. The codec built the §12
  values and ten responses from the assertions and
  proofs. All ten response digests agree with the
  receipts. Changing the clock to 7 changes all ten
  questions.
- Both outputs at edition 01 with b,a,n check
  164 + 37 expression occurrences and execute
  278 + 37. The last eight instructions cost
  5 + 3 + 7 + 12 + 4 + 14 + 20 + 10. Operand
  rows total 60 + 7. For the two expansions the
  types cost 13 each and the payloads 12 each.
  The join costs 26 + 24 and the summary 11 + 11.
  A run with many calls can keep many products.
  Bound all three new forms together while retaining
  their existing checks before allocation.
- The seven cumulative comparisons check 1, 2, 3, 4,
  6, 8 and 10 entries. Each entry supplies four
  coverage candidates. Twelve assertion deliveries
  bring the total to 52. The three author proofs
  travel inside their response rows.
  Count 978 question, 3,252 response, 2,478 receipt,
  2,868 observation, 3,340 coverage proof and 2,168
  row evidence octets. That gives 15,084 in all.
- A disposable adapter over the landed operations
  ran 2 thresholds × 8 choices × 3 editions × 3
  selections on each of Node 24.0.0 and 24.14.0.
  All 144 signed runs per version agreed on output
  bytes and request order. On 24.14.0 both roots
  also passed with fresh signed answers
  at Time(7). The adapter did not test the new total
  node limit, full static checks or inspection links.

**Agreement.** Fable 5.2 alone reviewed `a71d255c` and
`69e0d010` against `b9f656b6` in fresh context. Fable
agreed on the roadmap and order and required one change
to the work table. We adopted it as sufficient without
another round. Opus 5.5 and Fable share a model family.

Astra's adapter had also delivered three loose proofs
as assertion candidates. The checker rejected all three.
Fable reproduced both deliveries and caught the extra
501 octets. Astra confirmed the corrected total above
against the file and coverage §6. The twelve bodies cost
3 × 218 for O1, 90 for E and 4 × 178 for each mapping.
The three embedded proofs still require verification.
No example or digest in §12 changes.

Fable's independent codec and evaluator reproduced §12.
A disposable patch matched 216 signed context runs
and 192 runs through the slots entry. The summary is
last among the new operations in §12. Testing a join
after a summary also checks that its cost reduces the
remaining allowance. Record only completed results on
the node meter. Keep the existing name checks after
reading the reducer entries.

## 3.44 · Measurement and threshold runs landed

[PR #336](https://github.com/bombadil-labs/rhizomatic/pull/336)
landed at `e882f798` on `e8b2545a`. Tree `458f974f`
matches reviewed head `3ed7968b`. Only private TypeScript
source and tests changed. Both forks take an explicit
choice of mappings. At2 rejects a single verified act
at instruction 28 even when the measurement passed.
With both acts, verdict row 0 leads to support rows
0 and 1 and from there to separate proofs.

- Opus 5.5 built `fbf2b9f4`. The suite runs 192 signed
  cases over two thresholds, three editions, eight choices
  and four selections, plus a signed validity run at 7.
  Opus reported all 28 faults caught after repairing a
  binder test that failed for another reason. Substituting
  the supplied choice and resetting the evaluator per
  child approximate two of the faults.
- Astra checked 512 generated programs on Node 24.0.0
  and 24.14.0, including 6,254 links, 70 permutations
  and 1,536 stops. On 24.14.0 a separate model varied both
  thresholds, four proof subsets at M, three editions,
  eight choices and history or time 0 or 7. In 576 runs
  with the signed fixtures, 408 counted zero, 144 one
  and 24 two. All 192 acts traced to their expected proof
  demands. The 96 alerts had 120 supporting rows.
- Fable 5.2 alone reviewed each head in fresh context.
  Fable and Opus share a model family. The first review
  recommended merge after 400 generated programs per
  version and a stop in the fifth call at 4,177,915
  completed nodes under the default ceiling.
  [CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/50136357633).
  One of 18 faults escaped. A late size check can give
  the right refusal after wasting work on the group key.
- Astra changed tests only in `3ed7968b`. At 121 nodes
  the stop must come after 255 expression steps. Moving
  the check gave 267. Start a second signed run when the
  first has 22 of its 122 nodes left. Both fit on one
  meter with separate allowances. Both targeted faults
  failed. Arm all four callbacks during signed inspection.
- Fable recommended merge again. All 16 probes caught
  their faults. Nesting worked at all 40 store callbacks.
  Fable also walked the single-act and zero-count cases
  with callbacks armed. Astra and Fable each checked
  types, 3,419 tests and 101 unchanged claims on both
  Node versions. Claim output agreed (`1a248a8d…6433d`).
  [Final CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/50139339501).
  Peak memory at the ceilings remains unmeasured.

**Order after 3.44.** Only instruction 24 still stops
the original handoff. The fixed reader commits each
step after checking all answers so far. Discovery can
need several batches after an individual failure.
Calling the two readers independently would ask M
twice for b's header and could miss a contradiction
across them. Treat a whole correction as one step.
Settle that boundary on supplied inputs first, then
run the original instructions with their own bindings
and permission checks. Keep the Unit 3 exit unchanged.

## 3.45 · Design and agreement on shared evidence

[Brief](3-45-shared-evidence.md) and
[discovery §21](../../vectors/alg2/discovery.md#21-which-answer-served-both-the-reader-and-the-withdrawal).
Supply the keys and the bound rules. The first correction
consumes the header from the preceding step. The next read
uses a proof obtained during that correction. A second
rule can reach a different decision on the very same
answers. Let the later program work decide when an
instruction is needed and who can learn its keys.

- Astra decoded One and the Withdraw file with a separate
  Python codec. All fourteen response digests rebuilt from
  §6 of coverage match their receipts. The two tests in
  One cost 14 and 11 executed occurrences on n → b.
  Only the disposition changes in the second rule.
- The four operations build 178, 1,214, 180 and 988
  question octets. On first uses count 1,393 question,
  2,656 response, 3,493 receipt, 4,039 observation and
  4,676 coverage signature octets. The six assertion
  deliveries cost 3 × 178 + 3 × 117. Together these
  give 17,142 octets. The 56 coverage candidates and
  six bodies include no loose author proofs. Two proof
  rows bring the verifications to 30.
- Before any column entry reserve four fixed read uses
  and eight incoming seed uses. Each correction adds
  six endpoint uses. Only the first follows n and adds
  two incoming uses. Checks over 2, 13 and 14 distinct
  answers suffice. The last correction has no new
  entry. Checking each batch as a finished step can
  stop before the conflict at n.
- In a disposable export Astra ran the two corrections
  separately using the signed file and the existing test
  routes. Their order, output digests and 25 steps each
  matched on Node 24.0.0 and 24.14.0. Withholding each
  answer alone gave all 22 predicted discovery traces
  per version. On both versions the fixed sequence over the
  same 26 demands gave 14 entries, 12 hits and the
  delivery totals above. Its 13 fixed reads made eight
  cumulative checks over 67 entries. That exercise
  checks the accounting only. The separate readers
  cannot run the mixed sequence yet.
- A separate Python model varied the presence of each
  of the fourteen responses over all 24 step orders.
  Among 393,216 runs the first refusal came at position
  0, 1, 2 or 3 in 343,944, 45,080, 4,138 and 30 cases.
  All 24 complete deliveries passed. This model
  considers withholding alone, with no disagreement
  or symbolic conflict.

**Agreement.** Fable 5.2 alone reviewed `ec050f6e` and
`6e51ffc7` against `e882f798` in fresh context. Fable
agreed on the roadmap, Unit 3 record and order, and on
3.45 with discovery §21 as the sole next build. No
required changes or further round. Opus 5.5 and Fable
share a model family.

Fable independently reproduced the twelve sizes and
digests, the request order and both dispositions. The
withholding model agreed over all 393,216 cases. Fable
also confirmed the standalone traces, the fixed sequence
counts and the 3,419 tests, types and 101 claims on
Node 24.14.0. The mixed path remains to be built.

Keep the indexed restriction explicit. Exercise both
missing headers as well as the missing proof. A failed
response can still deliver a candidate showing a conflict.
For an inventory disagreement check the questions at n.
The same final refusal can hide an incorrect early stop.
Keep the cycle check at the standing layer.

## 3.45 · Shared evidence landed

[PR #337](https://github.com/bombadil-labs/rhizomatic/pull/337)
landed at `0ab434fa` on `75ef9220`. Tree `a97e8ddd`
matches reviewed head `726bf177`. Only private TypeScript
source and tests changed. The [four operations](../../vectors/alg2/discovery.md#21-which-answer-served-both-the-reader-and-the-withdrawal)
make 26 uses of 14 answers. The last correction asks
nothing new. It ignores n → b and stops before visiting n.
A received empty answer can license a decision that a
withheld answer would block.

- Opus 5.5 built `6d3b748a` and reported 25 faults caught.
  Astra integrated `8c215b9d`, closed a writable allowance,
  preserved standalone limit access and tested separate
  resets of steps, comparison and arithmetic. A model
  using the signed fixtures agreed on 480 runs, including
  279 first refusals. Across the grid Astra counted 5,413 uses,
  1,704 reuses, 317 judgments and 738 cumulative checks.
- Fable 5.2 reviewed that head independently and agreed to
  merge. Its 250 cases included 187 passes and 18 symbolic
  conflicts. The model exposed a missing test for a store
  used only for proofs. Astra added that case and armed
  all three routes throughout the signed trace. Each of
  four targeted faults made a passing test fail.
- Fable 5.2 in fresh context approved the revised head.
  Opus and Fable share a model family. Fable traced
  the occurrence and signer rows both ways with the
  routes armed. Of 17 faults, two that swapped row
  contributors only on the shared path escaped the
  new tests. The standalone suites caught the same swaps when
  applied to the common code. Keep the exact row links in the
  program tests. Astra and Fable each checked types,
  3,502 tests and 101 claims on Node 24.0.0 and 24.14.0.
  Claim output agreed (`1a248a8d…6433d`).
  [CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/50155316714).
  Peak heap at the ceilings remains unmeasured.

**Order after 3.45.** A whole correction now shares the
reader's comparison. The two [original roots](../../vectors/alg2/handoff.md)
need that boundary where computed keys meet computed roles.
Connect it at instruction 24. Start and Restore agree on
both outputs, yet Restore has two decisions and Start has
none. Keep both decisions, the call and the earlier proof
links through selection and refusal. The Unit 3 exit and
the later work on ordered reducers stay unchanged.

## 3.46 · Design and agreement on the handoff run

[Brief](3-46-handoff.md) and
[program bytes §13](../../vectors/alg2/program-bytes.md#13-which-withdrawal-changed-the-alert).
Run the pinned roots through the correction. Their D and
roles are earlier instruction results. Neither test needs
an earlier relation inside the rule. Leave that dependency
for the next step. Keep the distinction between an earlier
result used as a seed and one indexed for every pair.

- Astra decoded the two roots, policy and Withdraw file
  with a separate Python codec. The two root programs differ
  only at the threshold octet 3633. Appending the
  four outputs to One gives Trace. The nine result
  digests derived from the edges match discovery §10.
- Take the Withdraw response pairs from the Basis.
  Rebuild each request from its coordinates, index and key.
  The 21 receipt bodies and 21 observations rebuilt from
  the responses and test choices match the file. Change
  M's revision and remove n for Start. For Restore change
  A's revision and supply m, including its proof in the
  one proof row. Use new coverage on every changed q.
- The first seven reads have ten entries. At b the six
  field demands add five entries when n is present. At
  Restore the second pair uses the same header of n
  in another field. Only four further field demands
  remain. This explains why the run has one global
  reuse even though both headers serve twice.
- Delivery counts in entry order include each question
  once, each committed response, one receipt and one
  observation, their two signatures and the needed
  assertion bodies. Count an author proof within its
  row. Each extra correction contributes three body
  deliveries of 117 octets each.

  | Snapshot | q | Responses | Receipts | Observations | Signatures | Bodies |
  |---|---:|---:|---:|---:|---:|---:|
  | Start | 1,430 | 3,708 | 3,530 | 4,076 | 4,676 | 2,168 |
  | Withdraw | 2,103 | 5,032 | 5,253 | 6,072 | 7,014 | 2,519 |
  | Restore | 2,687 | 6,226 | 6,737 | 7,790 | 9,018 | 2,870 |

- The root checks 162 ordinary occurrences and two rule
  tests of 16 and 13. Add 37 ordinary occurrences for
  the policy. With both headers present, each judgment
  executes 14 and 11. For ordinary work take §12 with
  allow equal to the survivors. Remove one row expression
  per d and allow row at 24. Execute the two occurrences
  at 23. Replace the match's operands with d and roles.
- In an isolated export on Node 24.0.0 and 24.14.0,
  Astra used the existing signer and routes with the
  independently assembled inputs. Seven supplied reads
  and one correction gave the predicted orders, standing,
  work and delivery totals at all three snapshots. Passing
  those survivors to At1 and At2 gave all six expected
  support and verdict results and the adjusted costs
  in the brief. These were separate runs. Program checking,
  permission, mixed inspection and execution together
  on the original pins remain to be built.

**Agreement.** Fable 5.2 alone reviewed `fd2819bf` and
`3fe9a3f3` against `0ab434fa` in fresh context. Fable
agreed to the roadmap, Unit 3 record and order, and to
3.46 with program bytes §13 as the sole next build.
No required changes or further round. Fable and the
builder Opus 5.5 share a model family.

Fable derived the pins, eight concatenations and nine
standing results independently. A disposable prototype
ran One, Two and Trace and withheld each answer singly
across all three snapshots, 62 cases per original root.
It also ran a child twice with a narrower second binding.
The prototype left namespace checking, known seed
reservation, the combined allowance and mixed inspection
to the build. The unmodified suite passed on Node 24.14.0.

Record the consequence of losing any archive answer,
including 17 when the reader has judged n → b. Keep
the rule's two passes in order even on a deferred form.
After landing, reconsider when to run the two-tool exit
case in light of the dependencies it actually needs.

## 3.46 · The original handoff programs landed

[PR #338](https://github.com/bombadil-labs/rhizomatic/pull/338)
landed at `2bfebdca` on `34994460`. Tree `71b82858` equals
reviewed head `d8ebfd69`. Only private TypeScript source and
tests changed. Both [original roots](../../vectors/alg2/program-bytes.md#13-which-withdrawal-changed-the-alert)
now run from their bytes with the pinned policy. At Withdraw
both keep only a. One alerts and Two rejects the count at 28.
At Restore m suppresses n. The suppressed n still has a decision
against b, now ineffective. Without archive answer 17 a reader
can judge the pair yet cannot establish that n stands. Both
roots refuse at 24.

- Opus 5.5 built `e9641d95` and reported all 29 named faults
  caught after repairing the argument reuse test. Four probes
  used approximate faults or downstream failures. Astra put
  supplied and computed steps through one executor and used the
  direct incoming demand index to avoid copying every name.
  A matching hit and a source hit can both say zero yet lead
  to different authored positions. The new test follows both.
- Astra's separate schedule model used the signed fixtures and
  result encoders. A first draft assigned the report read to
  engineering. The handoff puts it in the lab. Across 400 runs
  the corrected model agreed on the 12 successes, 256 logical
  uses with links in both directions, 248 single omissions and
  140 multiple omissions. Of the 388 refusals, 232 came at 24.
  Four targeted mutations each failed its named test by assertion.
- Fable 5.2 in fresh context approved `d8ebfd69`. Opus and Fable
  share a model family. Fable compared programs with supplied
  steps and reported agreement. The reported outcome counts
  do not sum to the stated sample size. Of 42 faults, three
  survived the handoff tests. Pin the sum of unequal slot widths,
  known seeds with computed roles and the entry link count on
  a mixed run when testing the next program.
- Astra and Fable each ran typecheck, 3,613 tests and 101 claims
  on Node 24.0.0 and 24.14.0. Astra checked byte equality of
  claim output (`1a248a8d…6433d`).
  [CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/50170039841).
  Peak heap at the ceilings remains unmeasured.

**Order after 3.46.** Try the [two-tool case](../../spec/alg2/pressure-tests.md#1-can-a-stranger-connect-two-tools-without-teaching-them-each-others-vocabulary)
next. Earlier [supplied rows](../../vectors/alg2/relations.md#two-tools-on-supplied-rows)
settled which keys match. The program can now discover the
mapping and source rows, check the curator and judge withdrawals
at both stages. No grant relation is needed in either rule.
Bring collect into programs here. A requested empty group and
the producer positions behind each distinct answer matter more
in this case than the ordering of alternatives. Keep the program
grant forms and ordered reducers on the route. This changes
the order only. Both exit examples and the later preview bar stand.

## 3.47 · Design and agreement on the two-tool run

[Connect](../../vectors/alg2/two-tools.md) puts the reader
in charge of a dictionary between two shipped tools. Engineering
and Support have separate records, signing keys and stores. The
curator's dictionary is also signed data. At 05 two mappings
connect the same Engineering act to ship. The program counts
three contributing rows for two values. At 06 a repeated context
prevents a proposed mapping from legitimizing the build verdict.
At 09 the source falls while its mapping stands.

**Derivation.** Astra wrote the 40 instruction items from
chapter 11 and encoded the 5,779 octets with a separate Python
encoder. A model generated the Refs, author proofs, expected
rows, question batches, responses and coverage from the tables.
Changing the contributor layout to include both Entities exposed
a stale position in the model's value projection. Value is at
5, with root at 3. The cost of the skipped destination check at
17 is six occurrences per other role. These changes to the
derivation leave the result sets block and ship, ship alone and
the requested empty set at 01–03.

- At 01–03 write M for the number of standing mappings
  (2,1,0), F for compatible filings (3,2,0) and T for final
  links (2,1,0). Count 241 ordinary expression occurrences
  and two 46-occurrence rules. Walking ordinary expressions
  over the reached rows gives 851, 492 and 89 steps. Both
  tests run even after a winner. On each verified retraction
  they cost 23 and 19 steps. Count 167, 101 and 27 operand
  rows, counting each operand role.
- At 14, 18, 22, 23 and 24 charge 7 + 20M, 14 + 33M,
  25 + 21M, 38 + 33M and 51 + 45M result nodes. At 31
  charge 23 + 41F. A filing has context and its companion
  pointer has none. At 33, 34 and 39 charge 30 + 27T,
  32 + 29T and 15 + T. The last formula uses distinct values
  only and needs adjustment at 05. The first three totals
  are 776, 526 and 235.
- Count six reads and two corrections. The catalog uses
  four single reads and three correction positions. The
  tools use two double reads and six correction positions.
  First uses alone supply physical costs. Each checked
  response adds four coverage items and the distinct bodies
  behind its rows. At 02 both the header and proof of n
  have already been paid for. At 03 the last two steps
  need no requests.

**Feasibility.** In a disposable export of `2bfebdca`,
Astra allowed collect through the existing program summary
check. The test used Python's signed deliveries and the
landed column adapters. Node 24.14.0 matched both result
bytes, use indices and physical answer order for all nine
cases. It refused at the predicted declaration for each of
the 55 single omissions in 01–03. The combined step and
node totals fitted exactly in all three cases. One short
on either stopped. At 01 a node limit of 773 stopped before
grouping with 837 steps spent. Node 24.0.0 matched the
selected results, instruction, width and entry link counts
in 24 runs with reordered inputs and both orders of the tools slot.
The prototype used neither new inspection code nor a second
evaluator. The [agreed build](3-47-two-tools.md) must still
prove the element links, limits, refusal traces and sensitivity
to a wrong policy. No witness changes are included here.

**Agreement.** Fable 5.2 reviewed `56649acc` including
`85876f33` against `2bfebdca`. It agreed on the roadmap,
Unit 3 record and order. Agreement on 3.47 required two
changes to the text, both adopted here. The pin stays fixed.

- All nine original cases still gave the same results without
  the two curator filters. At 0a J co-signs z by K. At 0b
  K signs n by J. The two cases now isolate the claimed
  author and the signer. Astra independently reproduced z's
  158 octets and Ref and checked both filters from the pin.
- The [example withdrawal policy](../../spec/alg2/08-discovery.md#example-policy-for-verified-self-retraction)
  needs only the source's proof. Connect requires both.
  With E at 03, the target e lacks its proof. Both tests
  fail at the second membership check and e contributes.
  Astra counted 18 steps per test, 36 in all.
- Fable independently reproduced the original bytes and
  work table and checked 110 single omissions across both
  tool orders in a disposable prototype. It reported that
  the new cases distinguish the policy changes. The plan
  will also show each reducer tag and the span of each
  collect term. At 39 values precedes count in the
  program and follows it in the result.
  After landing, reassess the remaining Unit 3 operators
  against the work needed to compare explanations in Unit 4.

**Correction during the build.** Opus 5.5 found that the
brief at `489e7f2e` gave V the span of the whole reducer.
Astra decoded instruction 39 again from the pinned bytes.
The reducer begins at 5552. Its array header and the text
`collect` take nine octets, so the field expression at
`[4,0,1,1]` spans [5561,5579). Only the example in the
brief needed correction. The expression path, program bytes
and expected results stay the same.

## 3.47 · Two independent tools landed

[PR #339](https://github.com/bombadil-labs/rhizomatic/pull/339)
landed as `3ebc4058` on `e03c5168`. Its tree `bc381595` equals
reviewed head `7bf4ab54`. Opus 5.5 built `b99d4aa2`.
Astra added an independent omission count per case and checks
of the signed evidence behind each value. Seven files changed,
all private TypeScript source or tests. Programs now accept
collect alongside count. The existing evaluator already kept
all producers and charged distinct elements across calls.

- Typecheck, 3,682 tests and 101 claims passed on Node 24.0.0
  and 24.14.0. Claim output stayed byte-identical. [CI](https://github.com/bombadil-labs/rhizomatic/actions/runs/50183547739)
  passed on the reviewed commit. Peak heap at the limits is unknown.
- Opus reports 30 named faults caught after fixing an inert mutant
  and adding a parent summary followed by a child expansion.
  The flattening mutant approximated the fault by merging inner sets.
  Opus used the brief's work totals. Astra independently walked
  the expression trees and counted operand rows for 01–03 again.
  All totals in the [brief](3-47-two-tools.md) held.
- Astra checked 480 generated programs on each Node version
  against a separate grouping and encoding model, including
  1,193 elements with several producers and 746 empty groups.
  Four evidence mutants failed individually. With the builder's
  signed fixtures, all 486 pairs of omissions across 01–03
  stopped at the first affected site. No later question ran.
- Fable 5.2 independently recommended merge in fresh context
  on the exact head. Fable and Opus share a model family.
  All 14 review mutants were caught. Fable checked 136 single
  omissions under both tool orders, and followed m and p at 05
  to separate signed mappings and the same pointer of e. That
  full second trace was a review probe. The committed 05 test
  reaches the join. The 01 signed trace relies on coincident
  dictionary and proof positions in that case.

**What changed the order.** Fable removed field from the join
at 33 in a disposable fork. On 01 the fork admitted b. Its
answer equalled the correct 05 answer byte for byte. Both the
count and the two values agreed. Only the contributors revealed
that the third row came from the wrong record. The normal 01
fixture stops that fork at an unexpected question about b.
Give it the extra answers to test the distinction itself.

Both [Unit 3 exit examples](../../ALG2.md#unit-3) now run.
The next useful question is which existing rows a recipient
can see when two answers agree. Neither example needs more
operators to ask it. Propose starting Unit 4 now, returning
to grant operands, explicit orders and remaining Unit 3 forms
after the first support comparison. Keep the preview bar.
From the [inventory](inventory.md), carry forward observer
distinctions, scoped evidence, empty versus incomplete results
and the cost of checking a replay. Leave the old command
encodings and incremental engine in the archive.

## 4.1 · Design and agreement on observed outputs

[Brief](4-1-observed-outputs.md) and [new cases](../../vectors/alg2/observations.md#8-same-answer-and-count-different-tool-records)
after the roadmap update at `fb120687`. Astra checked whether
the proposed first two levels of observation can use the landed
runner without new questions.

- A separate Python codec rebuilt the fork of Connect, both typed
  contributor relations and their common answer. Dropping field
  from each join key removes 75 octets. Loose admits b under m
  and, when p is present, under p too. Moving from 01 to 05 adds
  four questions about p. Loose adds just two about b. The two
  readers at 01 give counts 2 and 3. At 05 they give 3 and 5.
  All four keep the same two distinct values.
- On each of Node 24.0.0 and 24.14.0 Astra ran all four cases
  in both tool orders with four ordinary output lists, using
  3.47's signing fixtures plus coverage for I(b). All 32 runs
  succeeded. Where 39 ran, the counts and ship multiplicities
  agreed. The two cases with count 3 matched the independently
  encoded relations in every order. Withholding either added
  answer in Loose gave 32 more runs per version, all incomplete
  at 37.
- A second model gave each of Twin's six labels three choices.
  Removing the 64 assignments without answers leaves 665. The
  answer operands alone decide which others qualify. Exactly
  177 pass and 488 fail. The existing runner executed the 63
  answer selections over a shared singleton on each version,
  120 instructions as predicted. It has no candidate entry yet.
- Use the same root marks for validation and execution. Keep
  designation visible to the trusted decision even when the
  recipient gets only Answer. A refused or interrupted run
  cannot donate any partial fields. Leave portable encoding and
  support changes to later slices.

**Agreement.** Fable 5.2 reviewed `540c79b5`, including
`fb120687`, against `3ebc4058` in fresh context. Fable agreed
on the roadmap and landing record. Agreement on Unit 4 and
the brief required the three changes below. Fable said adopting
them sufficed without another round. Astra adopted all three.

- Put the remaining forms back in the Unit 3 row. After the
  support comparison, cover the exit examples first in Basis
  and Replay. Bring each remaining form through all four levels
  before the Unit 4 exit.
- Give the offline fork a test. Connect on 01 exports 21
  responses. Loose needs I(b) from both tools at 37. That
  export alone gives `incomplete` there.
- Put [the call cases](../../vectors/alg2/observations.md#10-which-results-of-a-call-can-be-named)
  in the shared vectors. Inspect exposes an unused selected
  port. Echo demands the producer of an unused argument.
  A second call to the same pin needs its own demand.

Fable independently reproduced the pins, typed values, Twin
counts and question counts from the contract without running
the witness. Astra checked the added Loose control digests
with a separate encoder. Candidates shows which sources differ.
The local trace through 33 explains why. The brief now fixes
the order of comparisons and adds tests for disclosure and
availability. Keep [support comparison](../../spec/alg2/12-result-bytes.md#3-one-comparison-in-a-specified-direction)
separate later. There a side's status comes before insufficient
observation. Only 4.1 is agreed for implementation.

## 4.1 · Answer and Candidates landed

[PR #340](https://github.com/bombadil-labs/rhizomatic/pull/340)
landed at `6ac7eae1` over `05abbdf2`. Its tree `602f0f04`
matches the reviewed head `a28f39cc`. Nine files changed in
TypeScript source and tests.

- Opus 5.5 built `3927bc85` and reported 27 named faults caught.
  The authorized run takes the level and both lists. One walk from
  the answers determines which other outputs the caller may name.
  Even a direct parameter can qualify. Equal rows from another call
  confer no such right. A local run retains the links. The recipient
  sees only the permitted fields or a refusal.
- Astra unified the demand walk, closed access to an internal
  mutable index and prevented projection from caller-supplied
  state. Integration also checked nested meters, the proof and
  miss links, and reversed tool order. On each Node version a
  separate Python model agreed on 7,200 runs over 180 generated
  programs and their reordered forms. Of 10,232 comparisons
  across requests, 2,014 were equal, 6,482 different and 1,736
  unavailable. Another 14,400 compared within a request.
  Eight targeted mutants failed as expected.
- Fresh reviewer Fable 5.2 recommended merge. Opus and Fable
  share a model family. A separate model of eight labels over
  two calls found 1,495 valid assignments out of 6,305 at each
  level. All 8,970 comparisons agreed. The review caught 26
  brief faults and two extra faults. Two more changes survived
  the committed tests. Direct probes confirmed that equal-length
  sites with different call prefixes differ, as do sites differing
  only by section. Carry both cases into portable results.
- On the reviewed head Fable passed typecheck, 3,753 tests
  and 101 claims on Node 24.0.0 and 24.14.0. The claim output
  stayed identical, SHA-256
  `1a248a8d94e08265bd7fb60055fa9309d28912f88fa28a82bcf03a6514e6433d`.
  [CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/50196208673).
  Peak memory at the limits remains unmeasured.

Connect at 05 and Loose at 01 agree on the answer. Their
contributors differ. The local reader can follow b to the wrong
role at 33. Candidates alone shows the differing sources. One
also keeps its verdict through Withdraw while losing b. Start
and Restore agree even at Candidates.

**Change of order proposed.** Separate the result itself, the
support calculation and verification of the report. A recipient
must first be able to check the disclosed fields and every step
of a refusal without a local run. The result may even contain an
ordinal outside the local runner's range. The next comparison
needs an explicit alignment and counts a missing side before a
missing label. Verification additionally needs independent access
to the two inputs. Treating a valid encoding as a verified report
would miss a substituted witness. Keep the exit examples and
return to the remaining forms after these checks, with Basis
and Replay for the examples first.

## 4.2 · Design and agreement on result bytes

[Brief](4-2-result-bytes.md) and [recipient cases](../../vectors/alg2/result-bytes.md#6-which-contributors-travel)
after the roadmap change at `e7df9306`. Astra worked from
[chapter 12](../../spec/alg2/12-result-bytes.md), the typed
schemas in the programs and the published rows and Refs.

- A separate Python encoder rebuilt the five successes of
  handoff §3 and the refusal at 24. Start and Two at Withdraw
  matched the two supplied binary items byte for byte. The
  two tool results at count three share a 131-octet Answer
  but differ at Candidates, both 512 octets. At zero, sending
  the empty contributors field takes 101 more octets than
  designating nothing. Trace at Restore carries the ineffective
  withdrawal and the effective one. Its candidate labels sort
  as causes, decisions, signed.
- In a disposable export of `6ac7eae1` Astra joined 4.1 fields
  into record pairs using the existing typed codec. The complete
  items agreed with the independent bytes on Node 24.0.0 and
  24.14.0. Each version ran One, Two and Trace at all three
  snapshots and the three tool cases with and without designation
  in both tool orders. Each pair decoded and encoded again
  unchanged. The four direct outputs in §7 also agreed.
- At each version Inspect and the two-call parent reproduced
  [both refusal contrasts](../../vectors/alg2/result-bytes.md#8-which-declaration-refused).
  The local comparisons distinguished each pair at both levels.
  The existing restricted reader kept the ordinal 2⁶⁴ + 3 exact.
  Keep this precision when receiving results. The local program
  limit cannot decide what another reader may have reported.
- A record of two fields with one tuple of one List(Bool) each
  needs nine type nodes. The payload adds seven containers and
  the elements of both lists. Two lengths of 32,760 therefore
  fit exactly. Adding one Bool stopped the pair decoder. The
  fields fit separately. Wrapping an empty set of tuples whose
  field nests Bool under 124 lists reached 128 levels including
  the outer record. One more list stopped on both versions.

This exercise checked composition and the landed pair reader.
It did not build the result decoder or measure peak heap.
The adapter could copy a large relation before it learned the
size of the enclosing result. Require sizing first in the build.

**Agreement.** Fable 5.2 reviewed `43e5c414`, including
`e7df9306`, against `6ac7eae1` in fresh context. Fable agreed
on the roadmap and landing record. Agreement on Unit 4 and
4.2 required the changes below. Fable said adopting them
sufficed without another round. Astra adopted all three.

- Align the Unit 3 row and its return point with Unit 4.
  Compare support and check reports first. Cover the two exit
  examples through Basis and Replay before returning to the
  remaining language forms.
- Test ordinary unsigned integers above 2⁵³ as well as the
  bignum path. A decoder could round the first while handling
  the second correctly. Astra rebuilt the 73-octet result at
  2⁵³ + 1, its neighbor and both sides of the 2⁶⁴ transition.
- Apply the shape limits after generation and profile. A
  well-framed generation 3 result within the octet allowance
  with 1,025 site steps still gives `unsupported`.

Fable independently reproduced the result sizes and digests
from the contract without running the witness. Astra also
rebuilt the two projected Trace answers directly from the
mapping Refs. The 135 octets at Start recur at Restore.
Withdraw gives 100. The brief distinguishes a malformed
embedded pair from an error in the outer framing.

**Local limit.** Two 40,000-node relations can each fit locally
yet exceed the limit of one enclosing pair, even when the two
labels share a value. The observation survives that stop.
The wire contract sets no such node limit. Only 4.2 is agreed
for implementation.

## 4.2 · Portable results landed

[PR #341](https://github.com/bombadil-labs/rhizomatic/pull/341)
merged at `9235289a` on `086299ce`. Its tree `9a9f389a` equals
that of the reviewed head `464563de`. Ten private TypeScript
source and test files changed. [CI](https://github.com/bombadil-labs/rhizomatic/actions/runs/50206383260)
passed on that head. On Node 24.0.0 and 24.14.0 typecheck and
3,807 tests passed. The 101 claims kept their exact output.

- Opus 5.5 built `481b34bd` and caught 28 named faults.
  Astra found a caller's array method could see a private payload.
  Reading a record directly could also bypass framing or keep
  a mutable Buffer view. The integration commit owns the arrays,
  reads intrinsic views, frames each pair again within the owned
  input and accounts for that scan. The result encoder checks
  the labels before the lower-level writer sees them.
- Astra checked 640 runs and 7,824 fields per Node version
  against an independent encoder. Of 5,467 reason and section
  paths through four steps, 55 were legal. All 22,950 single-byte
  substitutions of a nested refusal agreed with a separate
  decoder on the first error under a wrong digest. Eight
  disposable faults were caught on the integration files.
- Fable 5.2 reviewed both commits in fresh context and recommended
  merge. Fable and Opus share a model family. Fable's independent
  decoder matched 1,564,617 inputs per version and its writer
  matched 500 runs per version. All nine probes were caught.
  Early hashing survived the test named for digest order and
  failed the adjacent-phase test. Test the hash charge directly
  in the next reader. Peak heap at the ceilings is unmeasured.

**Keep the split.** A colleague can see b enter the contributor
rows while the Answer stays fixed. Those rows still lack the
verdict and witness fields needed for a declared support comparison.
Use the handoff to test the calculation. Its two rules even
share the same Start result bytes, so a report needs each
program pin separately. Keep calculation and the representation
of a report together. A recipient can check its shape without
the referenced successes. Establishing the intended sides and
checking what the report claims still take a separate step.

## 4.3 · Design and agreement on declared support

After `dd01fc3f`, the [brief](4-3-support.md) takes the disclosed
results and separate pins. It computes a directional report and
checks a received item's representation. Verifying the claims
against independently established sides stays next.

- Astra wrote a separate Python encoder from chapters 02, 05,
  10 and 12. The label example gives 305 and 311 octets.
  Rebuilding x from E, O1 and the lab use gave the exact Start
  and Two at Withdraw files. One loses b while Two loses the
  verdict. The two reports match the committed 540 and 506 octets.
  There are only 16 distinct reports from the 36 ordered pairs
  of runs. Start and Restore supply the same inputs per rule.
- In a disposable export of `9235289a` Astra ran both programs
  on all three signed fixtures. After arming the routes, a
  small adapter took the fields of their received results,
  computed the six differences and wrote the 36 items. They
  matched the independent bytes on Node 24.0.0 and 24.14.0.
- In [the new cases](../../vectors/alg2/result-bytes.md#9-where-did-the-witness-go),
  labels and disclosure levels differ across the two sides.
  A support row can be unmatched on both. Even comparing X
  with itself gives two rows in each unmatched set. The six
  sets together distinguish replacing a verdict, losing a
  witness and retaining a verdict with no witnesses.
- A second adapter merged the four ordered relations of §11
  by pair, then compared witnesses within each continuing pair.
  Each of the 4,096 reports matched the Python set calculation
  on both versions. Each verdict enters in one quarter of all
  pairs. Each of four triples joins continuing support in one
  sixteenth, or is unmatched before in one quarter. These
  account for 2,048 added verdict rows, 1,024 added support
  rows and 4,096 unmatched rows before. The reverse totals agree.
- For the node limit, a Set of triples over Text, Bool and
  List(Bool) has six type nodes. One row adds the Set, record,
  Text, Bool and List payload nodes before the list elements.
  The limit applies to each implied relation on receipt.
  On calculation each relation is a subset of one checked
  input and the complete report can still cross the byte limit.

These probes tested composition with 4.2. They did not build
a general comparison, a report decoder or any verification.
The archived materialization cases inform the distinction
between absent and empty evidence. No archived bytes or
counts supply the new expectations.

**Agreement.** Fable 5.2 reviewed `ae9bc530`, including
`dd01fc3f`, against `9235289a` in fresh context. Fable agreed
on the roadmap, Unit 4 landing record, order after PR #341 and
4.3 as the sole next build in one private TypeScript PR. No
changes were required. Fable independently reproduced both
handoff reports, the new result and report digests, all 4,096
calculations and the split of the 576 decoding cases into
152 accepted and 424 refused. The review used a separate
encoder and set calculation without running the witness.

Astra adopted Fable's clarifications. Check that the outcome
form is possible given the two sides before reading any set
payload. The level and node ceilings can be reached on receipt.
During calculation the outer record of each 4.2 input has
already taken one level and two nodes. The caller remains
responsible for disclosure. For the later verification brief,
consider which errors a recipient can establish when a
referenced success is missing.

## 4.3 · Compare support in a declared unit landed

[PR #342](https://github.com/bombadil-labs/rhizomatic/pull/342)
merged at `80b6ce50` on `8a3730ea`. Its tree `a8b63bdf` equals
that of the reviewed head `04eac3f4`. Thirteen private TypeScript
source and test files changed. [CI](https://github.com/bombadil-labs/rhizomatic/actions/runs/50220263338)
passed on that head. On Node 24.0.0 and 24.14.0 typecheck and
3,889 tests passed. The 101 claims kept their exact output.

- Opus 5.5 built `ebe0ffa3` and caught 30 named faults.
  Astra found a direct import could write a received delta under
  another prefix. A forged meter also passed an early return.
  At `3cb8d7dc` the writer belongs to one calculation. The two
  readers share refusal checks. On each Node version Astra's
  separate model matched 1,700 pairs and all 5,467 reason and
  section paths through four steps, standalone and on either side.
- Fable 5.2 requested revision on `3cb8d7dc`. Its model matched
  4,000 pairs and its 20 faults were caught. Yet a result with
  150 unmatched triples cost 614,400 fraction units. Comparing
  it with itself sent those triples twice. The sender produced
  41,993 octets that a fresh reader could not accept.
- Astra reproduced that stop and two more. A 4.2 result can
  repeat a field under two labels. Removing a middle row can
  also make two Numbers neighbours that cost too much to compare.
  Both writers now check one fresh reader's numeric limits before
  allocating output. The two comparison passes use at most twice
  the input row count in comparisons. When widths could cross the
  guard, sizing also checks actual neighbours in typed order.
- Against the previous readers on both Node versions, 420 of
  538 reports and 84 of 160 results kept their exact bytes.
  The writers stopped on the other 194. Six additional faults
  were caught. A fresh Fable 5.2 review of `04eac3f4` recommended
  merge after checking the boundary at 128 and 129 triples,
  nested Targets, new neighbours, reuse and ten mutations.
  Fable and Opus share a model family. Peak heap at the ceilings
  remains unmeasured.

**Keep verification next.** One loses b. Two loses its verdict.
A report that says One lost a instead can pass every check on
its representation. A recipient needs the intended direction,
the alignment and both exact successes to check that claim.
The withdrawal export alone lacks Start. Use separately supplied
results now and revisit their provenance with Basis and Replay.
Keep the archive's distinction between partial delivery and a
change to the underlying evidence.

The converse of the new sizing guarantee fails. Comparing a
verdict at 1/2^8184 against one at 2^8192 needs a cross product
of widths 1,024 and 1,025. A report with one row in each of two
sets reads without that comparison. Recomputing can stop locally
even when every required item is present. Preserve that stop
separately from missing evidence and a false report.

## 4.4 · Design and agreement on checking the intended results

After `f7d2aee6`, the [brief](4-4-verify-support.md) keeps
the recipient's expectations separate from the reported sides.
The handoff tests a false statement with a real consequence.
Substitute a for b in loss. The verdict and the number of
missing witnesses still look right.

- Check the two sides before any lookup. A recipient can
  reject a substituted side even without Start. With both
  sides as intended, first resolve every referenced success,
  even for status. Treat a gap as unverified before trying
  to refute the outcome. This gives one reproducible whole
  comparison check. A different exercise could ask what
  contradictions follow from a report alone.
- Astra used a separate Python encoder and a table of choices
  from [result bytes §§3 and 12](../../vectors/alg2/result-bytes.md#12-what-can-the-recipient-reject-before-recomputing).
  Of the 152 reports, 64 request nothing, 70 need one distinct
  item and 18 need two. The one-item cases include six reports
  naming the same Answer twice. Over eight subsets of the
  three results there are 848 requests. Every item is present
  in half the subsets. Only 70 × 4 + 18 × 2 = 316 checks have
  at least one success and all requested results available.
  They decode 70 × 4 + 18 × 2 × 2 = 352 items. Add the 512
  checks with no success for 828 recomputations. Of these,
  808 agree and 20 fail. The other 388 lack a result.
- In a disposable export of `80b6ce50`, Astra combined the
  landed readers and calculation with those choices on Node
  24.0.0 and 24.14.0. The lookup counts, exact bytes and
  outcomes agreed. This checked composition given matching
  sides. It did not exercise independent side validation,
  hostile replies or collisions.
- Astra encoded both [numeric examples](../../vectors/alg2/result-bytes.md#15-the-work-behind-two-digests)
  separately. On both versions the 2,364-octet report reads
  but its calculation stops. Two distinct results of 2,186
  octets use 1,048,576 fraction units apiece and yield the
  exact 307-octet report. Give each distinct item a fresh
  reader and count every decode. No change to the portable
  number domain or to a reused 4.2 reader's allowance.

**Agreement.** Fable 5.2 reviewed `2be7a5df`, including
`f7d2aee6`, against `80b6ce50` in fresh context. Fable agreed
on the roadmap, Unit 4 record and order after PR #342. Its
independent encoder reproduced the new lengths and digests.
Its case analysis matched all eight rows of §14.

Astra adopted both conditions for agreement on 4.4 without
another round. The shared examples now keep the unusable
match and omit the other success. Absence wins before either
decode. When both matches are present, check each use through
its level before decoding the next item. A wrong level before
therefore decides the claim even if reading the after item
would cross a private limit. Only 4.4 goes to Opus 5.5.

## 4.4 · Checking a support report landed

[PR #343](https://github.com/bombadil-labs/rhizomatic/pull/343)
landed as `7b15b4d3` on `abbcac64`. Its tree `dc504beb` matches
the reviewed head `b22e0752`. Eight private TypeScript source
and test files changed. [CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/50227527835).
Typecheck, 3,967 tests and the same 101 claims passed on Node
24.0.0 and 24.14.0. The [brief](4-4-verify-support.md) is history.

- Opus 5.5 built `9b6e2682` and reported 31 named faults caught.
  The 36 transported handoff pairs and all 1,216 choices of
  [§14](../../vectors/alg2/result-bytes.md#14-which-of-the-reports-can-be-verified)
  agree. A colleague can reject a reversed direction before
  looking up either success. With the expected sides intact,
  only the exact items let the colleague check which witness
  disappeared. A refusal carries its own site. A success on
  the other side still has to be supplied.
- Astra closed the meter's public update paths and counted
  the nested hashes separately from their octets. A separate
  Python encoder and delivery model tried 11 claims. Six need
  two distinct digests, four need one and one needs none.
  Each reply has 1 + 5 + 25 possible sequences. On each Node
  version all 5,891 decisions, lookup logs and work counts
  agreed, including 20,680 views. There were 765 verified,
  764 failed and 4,362 unverified. Eleven individual mutation
  probes on 24.14.0 turned their named tests red.
- Fable 5.2 independently recommended merge at `b22e0752` and
  repeated both gates. Fable and Opus share a model family.
  A separate model matched 16,220 received reports and 1,141
  local calculations. Eighteen host cases passed, including
  checks at the default byte limits. Peak heap is unmeasured.
  Fourteen of 17 reviewer mutations failed their named tests.
  The digest check in the reader repeats an earlier check.
  A symbolic collision exercises resolution through the choice
  to decode, without replacing SHA-256 in the verifier.
  The empty view lacked a test. Astra checked it in both
  directions on this head. Its own digest resolves to a real
  item of length zero. Decoding fails if both items arrive.
  With either absent there is no decode. Keep this distinction
  when resolving later identities.

**Split invocation from evaluation.** One at Start and One
at Restore have byte-identical results. One and Two at Start
also have byte-identical results. In the first pair the source
revisions changed. In the second the program and publication
choice changed. A support comparison establishes neither fact
on its own. Keep the [inventory](inventory.md) questions about
transitive pins and coherent snapshots separate. First check
exact root and call items on receipt, including sparse paths,
scopes, trust and complete typed arguments. Then admit selected
publications and check the identities against the authorized
run. A standalone reader cannot decide whether an import
exists or an ignored argument reached a call. Revisions and
evidence still belong with evaluation and Replay.

## 4.5 · Read root and call identities · agreed

After `5c0d93da`, the [agreed brief](4-5-invocation-items.md)
covers only the two standalone readers in chapter 13. It
prepares the fields shared with [Basis](../../spec/alg2/14-basis.md).
The root includes even unused arguments and restrictions.
Basis will keep only demanded arguments and the restrictions
on demanded calls. Do not discard the difference on receipt.

- Astra wrote a separate Python encoder and reader for
  [invocations §§6–9](../../vectors/alg2/invocations.md#6-which-lab-question-survived-the-withdrawal).
  All 26 original lengths and SHA-256 digests match the tables. One's
  461 octets match member 53 of the 54-member delivery.
  Its sole publication takes 37 octets including the list.
  Direct supply replaces that list with one octet. Both
  forks call the policy at 1 with the same singleton and g.
  Changing the root alone changes their 311-octet calls.
- Window's three restrictions use four path ordinals and
  three retained positions. The two 147-octet Compare items
  differ only at offset 62. The sparse case has 14 import
  ordinals and five call ordinals, six retained entries
  and seven cutoffs. These path sizes count occurrences.
  Never allocate by the largest ordinal.
- For [§10](../../vectors/alg2/invocations.md#10-which-repeated-names-can-the-recipient-reject)
  choose one meaning of A. Each slot has six ordered pairs
  from three distinct names. The two choices of A share the
  four configurations using only B and C. This gives
  2 × 36 − 4 = 68 root choices. Each admits 4 × 3 pairs of
  narrowing names. Enumeration over all 4,096 choices and
  a separate hex construction over just the 816 accepted
  choices gave the same 141,984 bytes.
- Astra tried the landed framing and embedded pair reader in
  a disposable export of `7b15b4d3` on Node 24.0.0 and 24.14.0.
  The 26 original items gave 58 argument pairs and A–E gave
  five. The children of the last three roots in §6 each gave
  two more, for 69. Each re-encoded exactly. A List of
  65,533 Bools fit and one more stopped. The invocation reader
  does not exist yet. These checks say nothing about admission,
  correct execution or peak memory.

**Agreement.** Fable 5.2 reviewed `184ca63f` including
`5c0d93da` against `7b15b4d3` in a fresh context. It agreed
with the landing record and order, and with 4.5 on condition
that the brief settle which fault wins inside the shape check.
Its own encoder reproduced the original 26 rows and §10.
It ran no TypeScript. Fable and Opus share a model family.

- The brief now requires both counterexamples as tests. Read
  fields in wire order. Check counts before entries. Finish
  each argument before adding its nodes to the aggregate.
  A bad level precedes excess restrictions. A malformed fifth
  pair still fails as a pair when four Lists fill the allowance.
  Astra checked framing of both examples and their controls
  and the pair costs on both Node versions at `7b15b4d3`.
- Added exact root name cases and a 27th row. Replacing the
  last two call paths in §9 adds seven and eight octets.
  Astra's encoder and a direct splice of the original bytes
  agree on all 723 octets. The published call still uses the
  original parent.
- Revisit the split between publication admission and
  reconstruction after this reader lands. The exact export
  needs the root. Reconstructing each entered call separately
  may have a different place in the sequence.

## 4.5 · Root and call identities landed

[PR #344](https://github.com/bombadil-labs/rhizomatic/pull/344)
landed as `70836ac6` on `16239bfb`. Its tree `f3e0b8fb` matches
the reviewed head `56f2eef6`. Nine private TypeScript source
and test files changed. [CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/50236784345).
Typecheck, 4,067 tests and the same 101 claims passed on Node
24.0.0 and 24.14.0. The [brief](4-5-invocation-items.md) is history.

- Opus 5.5 built `c56d41b0` and reported 33 faults caught.
  The reader preserves all typed arguments and exact ordinals.
  The policy calls differ only in the parent digest. A store
  revision alone leaves One's invocation unchanged. Window's
  impossible parent position passes the standalone checks.
- Astra counted completed pair scans even on a type limit,
  excluded Text headers from name widths and checked the
  handoff envelope. On `3a086ae1` a separate encoder gave
  4,480 cases on each Node version. All 640 successes and
  3,840 refusals agreed. Four focused mutations failed.
- Fable 5.2 required a revision. Long names of equal length
  could make a host string index compare the same prefixes
  repeatedly without charging the work. Astra reproduced this
  in root slots and narrowings. Doubling 256 names to 512
  took the root case from 45 to 166 ms in one local run.
  The fix uses compressed radix trees over the original UTF-8.
  Each input octet pays for at most one branch lookup or one
  edge comparison. The same two cases took 12 and 20 ms.
  Tests require the bound by counts. Astra's separate model
  used the longest prior common prefix of each name. All
  2,560 outcomes and 301,854 index steps on 419,506 name
  octets agreed on both versions. Thirteen more mutations
  failed their named tests on 24.14.0.
- A fresh Fable 5.2 review recommended merge on `56f2eef6`.
  Both reviews repeated the gates. Fable and Opus share a
  model family. The final reviewer checked 6,000 generated
  cases and three near-limit items. Peak heap is unmeasured.
  One test gap remains. A shorter name can be followed by
  bytes spelling the rest of an earlier name. Try aAS then a
  with source 53 in hex, or xA followed by U+0002 then x
  with boundary 02. Astra confirmed both cases on the pin
  on both versions. Add them when next touching those tests.

**Split publication checks from reconstruction.** The handoff
needs J's publication and its proof, One's program and the
policy it imports. These play different roles. A publication
can pass admission even when its contents fail framing. A
perfectly valid publication can name the wrong import.
Check selected bodies first, then resolve the separately
supplied programs and follow the selected import paths.
Keep choices on unused paths for [Basis](../../spec/alg2/14-basis.md).
This needs no call arguments or source access. Reconstruct
the root and entered calls from an authorized run later.
The [exact export](../../spec/alg2/16-files.md#4-export-one-successful-replay)
carries only the root identity. Separate call items are
useful for checking a claim about a child.

## 4.6 · Admit publications and check their import paths · agreed

After `d0775d62`, the [agreed brief](4-6-publications.md)
takes a caller's own choices. The question in [invocations
§§11–13](../../vectors/alg2/invocations.md#11-what-did-the-author-sign)
is how much they establish before anyone supplies the arguments
or authorizes a run.

- Astra wrote a separate Python encoder for the programs,
  assertions, signing messages and invocation items. The
  first three programs and K's publication of P match the
  committed hex. Signing with the public Ed25519 test keys
  reproduces the handoff's 4,425 publication octets and
  167 proof octets for One. The edit at 3633 changes
  the body Ref. A proof can support K's authorship of
  the uppercase WHERE variant even though that program
  fails at instruction 0.
- Branches imports the same parent twice. Its three
  distinct programs take 278 + 195 + 110 = 583 octets.
  Four selections take 392 + 308 + 223 + 384 = 1,307
  assertion octets with 693 designated contents octets.
  The last selection adds two import ordinals, 38 octets
  to the root item and no new program. The four choices
  of publication list give four distinct invocation
  digests, including a choice on the unused branch.
- For a given admission fault in §13, its first appearance
  after zero through three passing digits gives
  512 + 192 + 72 + 27 = 803 stops. Seven digits require
  trying a body and two reach a contents hash. That gives
  5,621 admissions and 1,606 contents hashes. The 81 rows
  that reach resolution need 243 lookups. The three
  nonempty paths cost 36 + 48 + 32 = 116 steps over
  those rows, stopping at the first wrong destination.
  The 16 successful lists each carry one array header.
  Each of the four entries occurs eight times. That gives
  16 + 8 × 149 = 1,208 octets.
- After deriving the tables, Astra used a private export
  of `70836ac6` on Node 24.0.0 and 24.14.0. The assertion
  reader accepted all eleven bodies. The proof checker
  accepted all five proofs and refused the substitution.
  The invocation reader accepted the four Branches items.
  The resolver agreed on W, S, empty contents, the two
  handoff closures, the shared graph and missing P.
  A scratch driver using these landed pieces reproduced
  the §13 counts in forward order on both versions.
  This checks feasibility. The new entries, ownership,
  work bounds, failure order across host permutations
  and fault probes still need implementation and review.

**Agreement.** Fable 5.2 reviewed `7cf972da`, including
`d0775d62`, against `70836ac6` in a fresh context. It agreed
with the landing record, roadmap and Unit 4 order, and with
4.6 as one PR. Its independent encoder and Ed25519 signer
reproduced the examples, proofs and counts. This was a paper
review. Fable and Opus share a model family.

- The accepted clarifications distinguish two truncations
  by the lookup log, check a new expected Ref on identical
  publication bytes, and count the attempt at a missing
  edge. J's test key is public. The substitution test asks
  whether the committed proof still works.
- Across the 81 rows reaching the graph, a pin check at
  a path requires all earlier digits to be 0 or 1 and
  this digit to be 1 or 2. Later digits can be 0, 1 or 2.
  This gives 54 + 36 + 24 + 16 = 130 destination checks.
- Astra replaced C's ordinal with 2²⁵⁶−1 and 2²⁵⁶.
  The 171 and 172 octet items both decoded with exact
  paths on `70836ac6` on both Node versions. The selection
  entry limits each ordinal to 256 bits. Carry this local
  limit into reconstruction. Revisit whether to separate
  root and call reconstruction once selection lands.

## 4.6 · Publication admission and selected paths landed

[PR #345](https://github.com/bombadil-labs/rhizomatic/pull/345)
landed as `12dcf640` on `ff378976`. Its tree `29fdaafe`
matches reviewed head `f747ba52`. Only private TypeScript
source and tests changed. [CI](https://github.com/bombadil-labs/rhizomatic/actions/runs/50244633281)
passed on that head. Typecheck, all 4,136 tests and the
unchanged 101 claims passed on Node 24.0.0 and 24.14.0.
The [brief](4-6-publications.md) is history.

- Opus 5.5 built `fae4406d`. All 34 disposable faults
  failed their named tests after extending the inspection
  trace for one original miss. All 4,096 choices of §13
  agreed in both orders. Four selections on Branches reach
  three programs. The reverse links from P keep KP and DP
  separate. J's old proof on JTwo fails against the new
  Ref. K's signed W admits and fails at instruction 0.
- Astra found that a proxy could remove an own entry after
  reporting it and substitute an inherited one. The new
  regression failed on that head. The integration commit
  reads each entry through a single own descriptor. Eight
  focused mutations failed, including both shorter-name
  cases from 4.5. On both Node versions a separate Python
  model agreed on 1,600 generated selections, 6,388 lookup
  visits and 1,102 links on the 468 successes.
- Fable 5.2 recommended merge in a fresh review of both
  commits, repeated the gates and checked 3,000 selections
  against its own model on both Node versions. All 18
  focused mutants failed. Fable and Opus share a model
  family. Peak memory and the cost of using the full
  fraction allowance in every body remain unmeasured.
  A view beyond a resized buffer still reads as empty
  under the same convention as 4.5. Detached views throw.

**Separate root binding from entered calls.** The selected
graph now fixes every program and publication. The declared
binding walk already establishes even unused slots and
restrictions before any source access. This suffices to
reconstruct the [root](../../spec/alg2/13-invocations.md#1-the-root).
A child may need a computed argument. Echo can even receive
two different arguments and return the same answer. A
failure before entry and a refusal inside the child need
different evidence. Leave call identities for execution.
Keep the root first because the exact handoff carries it
and the [Basis](../../spec/alg2/14-basis.md) reuses its
choices with a narrower rule for what travels.

## 4.7 · Reconstruct the authorized root · agreed

After `12dcf640`, [the next brief](4-7-root.md) asks which
question the local reader can establish before a single
request. The caller supplies its own [selected graph](4-6-publications.md)
and authorizations. Compare the resulting root byte for byte
with a received claim. Keep that comparison separate from
both permission and execution.

- Astra built [Relay](../../vectors/alg2/invocations.md#14-which-parent-authorized-the-same-scope)
  with a separate Python encoder. The child reproduces the
  121-octet pin of §2. Its publication takes 234 octets,
  the parent 329. The publication follows import 0. The
  restriction follows call 1. Even if the caller does
  not enter the child, two ways of authorizing the same
  C differ at octet 174 of the 184-octet root.
- Of 65 ways to assign roles to four outputs with at least
  one answer, 5 × 3 designate a call output without demanding
  the call. The four levels and three binary choices give
  50 × 32 = 1,600 distinct roots and 15 × 32 = 480 refusals.
  The successful roots concatenate to 296,880 octets.
  Four decisions per success and one per refusal give 6,880.
- On Node 24.0.0 and 24.14.0 the landed selection resolved
  Relay with its child publication. The 4.5 reader accepted
  all 2,080 proposed items. At Answer and Candidates the
  4.1 runner agreed on 800 successes, 240 root refusals
  and 3,440 decisions per version. The probe also checked
  the first fault on missing z, an undemanded designation,
  a denied argument or child slot, an unchanged restriction,
  the wrong path, revision drift and unchanged scope.
- The runner reads route properties when preparing execution
  even for Relay, which never calls a store. A throwing getter
  exposed that boundary. Stop before it. Keep the same decisions
  and checked bindings for construction. The probe used the
  older runner with throwing route functions and externally
  supplied bytes. It exercised neither a new writer nor the
  higher levels or batch permission in a decision.

**Agreement.** Fable 5.2 reviewed `df432bd5` including
`2852374d` against `12dcf640` in a fresh context. Fable
agreed separately on the roadmap, landing record and
split, and on the 4.7 brief and shared cases. Fable's
independent encoder reproduced the eleven Relay rows,
the grid and the four Branches roots. The review covered
the design. It did not run the witness or repeat CI.

- Astra adopted the suggested controls. The two shorter
  E roots take 134 and 127 octets. A separate encoding
  reproduced both digests. With a cutoff on A, Relay
  gains four octets in the root slot alone. C keeps its
  own complete cutoff list. The grid stays unchanged.
- The brief locates binding in phase 3, requires a denial
  at the last decision to precede output sizing and tests
  omission of the batch flag from that decision.
- Revisit the place of entered calls when 4.7 lands.
  The exact export carries the root. Basis can use that
  choice without a separate child digest.

## 4.7 · The authorized root landed

[PR #346](https://github.com/bombadil-labs/rhizomatic/pull/346)
landed at `160d8f3e` on `a0a75140`. Its tree `f88243ea`
matches reviewed head `8063b39e`. The fifteen changed files
are private TypeScript source and tests. The [brief](4-7-root.md)
is now historical.

- Opus 5.5 built `f8f6e015`. One binding walk reconstructs
  the root before route access. All 35 named faults failed
  their tests. For three faults Opus used Relay's difference
  of one between ordinals, its direct parent and an authority
  in place of the trust choice.
- Astra found that direct imports of helpers could expose
  mutable bytes. In one probe a decoded root could be zeroed
  without changing its digest. Four ownership tests failed
  before the fix. Two strengthened size tests exposed missed
  work on interrupted argument sizing. One stop showed 70
  octets after measuring 49,204. All six pass at `8063b39e`.
- On both Node 24.0.0 and 24.14.0 a separate Python encoder
  and binding model agreed on 800 further cases using the
  Relay and Filter programs. The 552 roots matched over
  1,937,561 octets. The 123 bad designations and 125 denied
  child slots matched on site and decision order. Typecheck,
  all 4,232 tests and the unchanged 101 claims passed on
  both versions. [CI](https://github.com/bombadil-labs/rhizomatic/actions/runs/50253730308)
  passed on the reviewed head.
- Fable 5.2 recommended merge in a fresh review of both
  commits and repeated the gates. Fable and Opus share
  a model family. Twelve of thirteen mutations failed.
  Emitting restrictions in host order passed. Reversing
  Window's three restrictions gave the right bytes on
  the reviewed head. Keep that probe in the next suite.
  Peak memory at the ceilings remains unmeasured.

**Keep call entry next.** The [exact export](../../spec/alg2/16-files.md#4-export-one-successful-replay)
omits separate call items. The reason to do this now is
to exercise the transition from binding to execution once,
before Basis relies on the same inputs. The current binder
stops before even looking at routes. A second run could see
a different argument or authority decision. One continuous
run can establish what was actually passed and distinguish
a failed argument producer from a failure inside its child.
Only the latter has a child identity. Neither gives a
partial Basis.

## 4.8 · What did the child actually receive? · agreed

After `160d8f3e`, [the agreed brief](4-8-calls.md)
joins root binding and execution. Record the arguments at
entry, including those a child ignores. Require the trusted
caller's execution decision to cover this local diagnostic
even on refusal. The semantic refusal stays just a reason
and site. Keep the requested level in the root. Offer at
most Candidates in the observation until the stronger
levels land.

- Astra derived [§§16–18](../../vectors/alg2/invocations.md#16-did-echo-receive-an-empty-argument)
  with a separate Python encoder and traversal. The five
  program diagrams reproduce the pins. An empty second
  argument takes 35 fewer octets. Scan returns the same
  99-octet Answer either way. A missing body response
  prevents Echo's entry. A missing pointer response finds
  Inspect already entered.
- Across 216 Pair executions there are 264 entries to Scan,
  counting both sites. Of these, 80 fail on
  their read. The rest enter Echo. Consequently the call
  sequence takes 264 × 112 + 92 × (125 + 160) = 55,788
  octets. The 240 physical answer requests include no
  repeats within a case.
- On Node 24.0.0 and 24.14.0, Astra checked the 216 cases
  and six Scan and Queue cases in an export of the landed
  code. Binding at each requested level reproduced every
  root. Pair asked 2,376 binding decisions. A separate
  execution with signed coverage matched the answer
  request order, success or refusal site and all 452
  calls. A temporary probe at recursive entry built the
  call items from the actual values using the pair writer.
  The invocation reader accepted each with its digest.
  The Scan and Queue successes under repeated and queue
  also matched the hand result bytes.
- This probe used the Candidates runner for the execution
  part of Basis and Replay cases. It used the independently
  bound root for the first parent digest. It did not check
  a single continuous authorization, emission under limits
  or inspection after failure. Those are build obligations.
- Fable 5.2 independently reviewed `95597bea` including
  `d9e07dc6` against `160d8f3e`. Fable agreed with the
  roadmap, the landing record and the sole next brief.
  The separate encoder matched every item and both
  concatenations in §§16–18. This was a paper review.
  Fable and the intended builder, Opus 5.5, share a model
  family.
- Adopted Fable's optional clarifications on the single
  execution grant, inspection, lower projections, refusal
  diagnostics, empty traces and small test limits. Astra
  independently encoded the nine additional result cases
  in §18 and matched Fable's lengths and digests.

## 4.8 · Calls entered during one authorized run · landed

[PR #347](https://github.com/bombadil-labs/rhizomatic/pull/347)
landed as `eb646bcd` on `b5b81cc0`. Its tree matches the reviewed
head `137efcfc`. Fourteen files changed, all under the private
TypeScript source and tests. [The brief](4-8-calls.md) is history.

- Opus 5.5 built `4c3e8394`. The execution decision covers
  recording. A denied binding gives no trace. A later refusal
  preserves the root and entered calls in a separate local
  diagnostic. Basis and Replay requests still expose at most
  Candidates. The 216 Pair cases pass in both answer orders.
  All 38 named faults were caught, three by internal invariants.
  The [PR](https://github.com/bombadil-labs/rhizomatic/pull/347)
  records the approximations.
- Astra reproduced two ways to bypass the public entry through
  internal imports. A caller could get the root writer before
  authorization or intercept child arguments and change the
  run. The integration commit guards both continuations and
  checks invalid positions even on a refused run. Six further
  disposable faults failed their named tests.
- On each Node version Astra's separate encoder and walk of
  120 generated graphs matched 480 successes, 480 denials and
  480 stops one octet short. The successes contained 2,519
  entries in 306,989 octets, 221 at ordinals of at least 24.
  Another 432 signed Pair runs using the test delivery helpers
  gave 272 successes, 160 refusals, 896 entries and 480 requests.
  All 432 lowered stops matched the expected prefixes too.
- Fable 5.2 independently recommended merge on both commits
  with no required changes. Fable reproduced the 216 cases,
  compared 108 against the earlier runner and caught 20 further
  faults. Fable and Opus share a model family. The guard adds
  a module cycle. Each of nine modules loaded first on both
  Node versions. Keep the guard out of top-level initialization.
- Typecheck, 4,314 tests and the unchanged 101 claims passed on
  Node 24.0.0 and 24.14.0. [Hosted TypeScript](https://github.com/bombadil-labs/rhizomatic/actions/runs/50263790226)
  passed on the head. Expensive cases used lowered ceilings.
  Peak memory at the defaults remains unmeasured.

**What changes next.** The local trace can distinguish failure
before a call from failure inside it. Neither supplies a Basis.
Even on success a trace has information a recipient need never
receive. Start with what the recipient can recover from one
Basis item. Then produce it from the same authorized execution,
check the calculation given its stated inputs and use Replay
to check those inputs against evidence. Keep permission for
local call recording separate from disclosure.

## 4.9 · What can a recipient read from a Basis? · agreed

After `eb646bcd`, [the agreed brief](4-9-basis-reader.md)
starts with a recipient who has only a Basis item. The table
can preserve a miss, an unavailable probe or a commitment
without rows. The recipient can recover
the results before deciding whether to run the program.
Checking the calculation needs the program. Checking what a
source actually supplied needs evidence.

- Astra used a separate Python reader and encoder for
  [§§6–8](../../vectors/alg2/basis.md#6-which-empty-answer-would-be-missing).
  The 54 members of the handoff file re-encoded exactly.
  Member 52 has eight empty responses. Five share a digest,
  including A's answer at n. Removing that entry saves 201
  octets. Replacing its rows with the digest saves 52.
  Changing the last proof preserves the length. All three
  edits preserve both result records byte for byte.
- Mixed covers the ten key schemas. The two Text target
  payloads sort by encoded length here because the key types
  agree and the first differing octet is a Text head. The
  same strings as names sort by scalar sequence. For the
  two-entry exercise six triples give 15 increasing pairs.
  Four issuer lists, three qualifications and three response
  forms give 540 accepted items in 208,440 octets.
- On Node 24.0.0 and 24.14.0 Astra probed the landed readers
  on the original and three altered handoff claims, S, T, V,
  Mixed and Wide. Each version accepted 18 argument pairs,
  112 keys in test requests with fixed sample coordinates,
  109 strict response pairs under their derived schemas and
  18 result projections. All strict commitments and Answer
  projections matched the separate encoder.
- The 4.4 verifier accepted the loss report against Start
  and each of the four handoff Candidates items. With Start
  omitted it returned unverified each time. This gives the
  reader a way to demonstrate the boundary of that check.
  These probes exercised existing parts separately. No Basis
  reader, aggregate allowance, reconstruction or verification
  of the underlying run was tested.
- Fable 5.2 reviewed `e7d6e3a0` including `e97da8c8` against
  `eb646bcd` in a fresh context. Fable agreed with the roadmap,
  Unit 4 split and landing record, and conditioned agreement
  on the sole next brief on two changes. Both were adopted
  as requested. Fable's separate encoder reproduced §§6–8,
  including all 540 accepted items in the two-entry exercise.
  This was a paper review. Fable and Opus 5.5 share a model
  family.
- Compare request names in UTF-8 order. Astra reproduced
  both 610-octet cases and confirmed that JavaScript string
  comparison reverses U+E000 and U+10000. Check triple order
  before charging the current key to the aggregate. A duplicate
  at the crossing key gives `invalid-basis`. An increasing
  triple crosses the limit instead.
- Astra also checked the 7,313-octet claim with opaque proof
  contents and the common response digest at entries 0 and 1.
  The brief now distinguishes a visible pair of input rows
  from an explanation of which rule rejected one of them.

## 4.9 · Read a Basis and recover its results · landed

[PR #348](https://github.com/bombadil-labs/rhizomatic/pull/348)
landed on `alg2` as `fdb90932` on `95b94c17`. Tree `c8a732ab`
matches the reviewed head `b20df428`. Ten private TypeScript
source and test files changed. [TypeScript passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/50275484904).

- The [reader](../../typescript/src/basis.ts) checks the representation
  and expected digest, exposes the fields in order and derives the
  commitment for each strict response. A probe may instead carry
  only a digest, or report unavailable. S and V agree on a digest.
  T and V agree on both result records. All three Bases differ.
- Entry 4 of [member 52](../../vectors/alg2/basis.md#6-which-empty-answer-would-be-missing)
  answers A's incoming negates question at n. Entry 12 answers
  the same key under M. Dropping 4, replacing its rows by a
  commitment or changing the final proof preserves both results.
  The 4.4 loss report still verifies against Start in every case.
  That check cannot tell which explanation the sender supplied.
- Opus 5.5 built `db710a61`. All 35 named mutations failed
  their tests after Opus corrected one faulty mutation and
  isolated one assertion. Astra found that replacing a method
  on the newly exported parser prototype could expose a writable
  view of a retained pin. The integration commit keeps that
  class private, counts sequence heads including empty and
  over-limit lists, and tests the 462-octet hit and a strict
  response at 65,536 and 65,537 nodes.
- Astra's separate encoder supplied 250 items with 2,500
  requests, 1,261 strict commitments and 500 result projections.
  Both Node versions matched them and rejected 2,750 malformed
  variants before hashing. Eight focused faults each failed
  their named test. The final head passed typecheck, all 4,374
  tests and the same 101 claims on Node 24.0.0 and 24.14.0.
- Fable 5.2 reviewed both commits in a fresh context and
  recommended merge with no required change. Fable and Opus
  share a model family. Fable repeated both local runs, checked
  the 9,720 cases and both projections, and rebuilt all 9,807
  accepted items among 31,873 byte variants. All 28 independent
  mutations failed. Fable relied on the suite for the loss
  report, F and the covered hit. Peak heap remains unmeasured.
- The triple comparison follows the complete key check. An
  excessive key can therefore stop before a descending name
  is reported. A duplicate triple still wins over the aggregate
  charge for that key. Invalid positions follow 4.5 and throw
  RangeError. A shared component type permits absent trust
  fields only on the Basis path. A private limit message changed.

**Next.** Produce the same bytes from one authorized success.
The checked runner handles strict reads and corrections in both
exit examples. It still stops locally on a program probe. Return
to probe-only commitments and mixed uses with that operator.
Keep calculation checking and verification of evidence separate.

## 4.10 · Which responses explain this result? · agreed

The [brief](4-10-produce-basis.md) starts from a single
authorized run. The local caller needs the explanation on
success without having to request the call diagnostic that
can survive failure. Keep the selection, decisions and checked
evidence together through the final projection.

- Astra used a separate Python encoder for [§§9–12](../../vectors/alg2/basis.md#9-which-arguments-belong-to-the-explanation).
  Gate uses the syntax of chapter 11. Its eight runs separate
  an untested parameter from an undemanded instruction.
  Relay has 800 successes but only 95 distinct explanations.
  A changed parent position matters only at a demanded call.
  Pair has 68 successes and 76 entries for 88 reads.
- For the six lab runs Astra started with member 52 of the
  withdrawal file. Remove seven requests and empty one
  response for Start. For Restore change the archive miss
  to a hit and add six requests. Use the two committed
  Candidates results and change the pin and publication
  for Two. The per-snapshot entry arrays agree across readers.
- For the two tools Astra assembled the bodies from the
  pointer lists, signed the dictionary proofs with the
  public J fixture and ordered the rows by their typed
  fields. The three tables have 21, 25 and 23 entries.
  Removing the two I(b) answers from Loose leaves the
  exact entry arrays of Connect at 01.
- On Node 24.0.0 and 24.14.0 the landed runner and reader
  agreed with these hand items on 1,770 projected results
  from 885 successes, the included argument values and
  269 entries serving 285 uses. Astra checked the Withdraw
  permutation in both programs. Those checks used the
  existing fixtures and authorized call entry. They did
  not exercise a Basis producer or verify a claimed run.
- In a separate size probe the direct export fits the
  fraction allowance at 3,199 octets. Adding the alias
  gives 4,761 octets. The root and the Candidates item
  still fit individually. The combined item stops in the
  4.9 reader before hashing on both Node versions. These
  are private witness limits.
- Fable 5.2 reviewed `1d3f8c48` including `bcfdfdb5` against
  `fdb90932` in a fresh context. Fable agreed with the roadmap,
  Unit 4 order and landing record. Agreement on the sole build
  required pinning Window after an independent byte check and
  identifying the withheld archive response. Both are done.
  Fable independently reproduced Gate, both grids, the lab
  items and the size case. For the tools Fable checked counts
  and positions only. This was a paper review. Fable and
  Opus 5.5 share a model family.
- Astra built the three Window items from the bodies of b
  and n and the declared restrictions. All three digests
  matched Fable’s. On both Node versions, with restrictions
  supplied in either order, the reader’s projections matched
  the signed runs. The keys and rows matched at all 11 uses
  when limited was selected and all four with original alone.
  The three uses of D at n reach table position 3.
- At Withdraw remove question 17 at table position 4.
  Table position 17 holds M’s proof of n, question 11.
  Astra withheld each in turn from One and Two on both
  Node versions. The 66 refusal octets at instruction 24
  were identical. The archive omission took 84 callbacks
  and the missing proof took 76.
- The sender keeps its root binding private even on success.
  A caller needing both a call diagnostic and a Basis will
  need two authorized executions in this slice.

## 4.10 · Produce a Basis from one success · landed

[PR #349](https://github.com/bombadil-labs/rhizomatic/pull/349)
landed on `alg2` as `039e8799` on `973fdd09`. Tree `5b8ba8bd`
matches reviewed head `0e741f44`. Thirteen private TypeScript
source and test files changed. [TypeScript passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/50289204011).

- [runBasis](../../typescript/src/produce.ts) binds once,
  builds the root before opening routes and uses one execution
  for the local Candidates observation, portable Basis and
  links in both directions between requests and run entries.
  Both Basis and Replay requests yield that much. A refusal
  exposes neither links nor a Basis. The 4.8 diagnostic still
  requires its own authorized run.
- One at Withdraw reproduces member 52. Request 7 in table
  order supplies the read at 18 and the correction at 24.
  Dropping the archive answer at 4 defeats the run. Both
  omissions of I(b) in Loose fail at 37, even though each
  missing response would have been empty. Each run still
  asks all 23 questions. Window reaches D at n three times
  through two derivations. The portable table keeps one entry.
- Opus 5.5 built `19dc7ff7` and caught all 36 listed faults
  after repairing three ineffective mutations. Astra found
  that inspection dropped batch and publications from the
  grant when call recording was absent. The integration commit
  fixes that copy, reuses the relation marks, keeps extra
  first-use references local to production, encodes a requested
  column name once and sizes the same pieces it writes.
  Added signed cases cover silence becoming speech, two proofs
  by one signer, long names with two incoming schemas and a
  correction requiring the source pointers.
- Astra's separate Python model covered 1,995 assignments at
  each of two levels. On each Node version 1,314 successes
  matched 271,428 octets and 2,676 designations refused at
  the root. All eleven integration mutations failed their
  named test, two at internal checks. Typecheck, all 4,476
  tests and the same 101 claims passed on Node 24.0.0 and
  24.14.0. Claim output matched the base byte for byte.
- A fresh Fable 5.2 reviewed both commits and recommended
  merge with no required changes. Fable and Opus share a
  model family. Fable repeated both suites and claims,
  typechecked on 24.14.0 and caught all 36 listed faults
  (seven at internal checks) and 14 of 20 additional faults.
  Direct probes confirmed two private key checks and a value
  parameter used only by a correction rule. The tests did
  not isolate those cases. Carry them forward. Also pin the
  Loose refusal bytes and the identity of a route exception.
  Private ceiling validation has redundant checks. Slot name
  copies before sizing are bounded by the root. First-use
  references can accumulate before a later refusal. Peak
  memory at the ceilings remains unmeasured.

**Next.** Split the [calculation check](../../spec/alg2/14-basis.md#3-recovering-the-graph)
at its first step. The producer had full arguments, permissions
and signed evidence. The recipient has sparse arguments and
projected bindings. Recover the demanded sites and check those
inputs, including row keys and Header agreement, before using
any responses. This already distinguishes conflicting
derivations of D from two valid paths to one component. Finding
a missing question at n requires following the correction.
Keep that calculation separate from both the preliminary
checks and later verification of the evidence.

## 4.11 · Which inputs fit the pinned program? · agreed

The [brief](4-11-basis-inputs.md) takes a received Basis and
a separately resolved program graph. Recover the declarations,
static demands and effective components. Check supplied rows
against their own questions before any calculation. Within
the supported programs every supplied response must carry
rows. A complete check still needs the actual keys reached,
the exact demand set and both results. Evidence comes later.

- Astra built [four grids](../../vectors/alg2/basis.md#13-can-these-arguments-belong-to-this-selection)
  with a separate Python encoder. For Relay use the pin and
  two Boolean rows. Five idle selections and 45 active ones
  with three choices of binding give 140 of 2,080. Window
  uses the committed bodies of b and n. Each active selection
  allows 18 of 63 choices. Original alone allows one.
- Starting with S and the standalone H, seven of 25 pairs
  supply matching keys and compatible Headers. For incoming,
  six matching context combinations, four role combinations
  and two versions give 48 of 288. R only reads body. The
  matching pointers illustrate why checking each supplied
  row cannot establish use.
- In a private export of `039e8799`, on both Node 24.0.0 and
  24.14.0, the 4.9 reader accepted all 2,582 at their own
  digests, returned the same bytes and produced both
  projections. A separate scratch walk of the inspected
  Relay and Window graphs and checks of the two grids of
  rows agreed on each decision. This exercise checked the
  varied conditions, not a general recovery algorithm.
- Astra separately edited member 52. All eight items in
  [§16](../../vectors/alg2/basis.md#16-which-change-needs-the-calculation),
  counting the original once, gave the same 248 and 506
  octets on both versions. Checking the attached keys and
  row fields caught the changed Ref and role. A commitment
  by itself lacks rows. Removing entry 4 escapes all three
  tests. No signature, correction or prior run was checked.
- Fable 5.2 reviewed `ed3a2c73` including `99486342` against
  `039e8799` in a fresh context. Fable agreed with the landing
  record, roadmap and Unit 4 split. Agreement on the sole
  brief required clarifying what a row match tests and which
  link an entry exposes. Both changes are in place. Fable
  reproduced all eight grid digests and the seven edits to
  member 52 from the text and committed fixtures. This was
  a paper review. Fable and Opus 5.5 share a model family.
- Astra confirmed that 32 of 48 matching incoming cases
  give an External target a context. The row check only
  tests the fields constrained by the key. For two further
  controls Astra changed the Header generation in the
  462-octet hit and the Proof signer at offset 6983 in
  member 52. The 4.9 reader on both Node versions retained
  the changes, matching attached keys and Refs and the
  original projection lengths. The checks grant no authority.
  From an entry follow one component. From each slot position
  follow its own parent link.
- When planning calculation, distinguish a missing key
  from an impossible body and consider conflicting Pointers
  at one position. Keep the body and evidence checks of a
  prior run with Replay. No such verification occurs here.

## 4.11 · Recover demand and check recorded inputs · landed

[PR #350](https://github.com/bombadil-labs/rhizomatic/pull/350)
landed as `21552c8f` on `cd417ae4`. Tree `974f5877` matches
the reviewed head `5b2a0bdc`. Nine private TypeScript files
changed. [Hosted TypeScript](https://github.com/bombadil-labs/rhizomatic/actions/runs/50302810399/job/155160854826)
passed. The [brief](4-11-basis-inputs.md) is historical.

- The recipient can now tell why Gate needs the limit
  in an untested arm and why D can have two derivations
  but only one source. An omitted archive answer still
  escapes this check. A changed proof Ref fails against
  its key. Neither a changed signer nor opaque proof bytes
  alone break that match.
- Opus 5.5 built `5b68fed9` from the agreed revision. The
  four grids gave 140 of 2,080, 37 of 189, 7 of 25 and
  48 of 288, with all eight concatenations as published.
  The tests also recover inputs for 877 produced successes.
  Opus reported 35 red fault probes. The idle import,
  proof parsing and forged handle probes used particular
  examples. Window exercises the retained parent position.
- Astra measured 98 copied octets where the checker copied
  130 and three units for a five-octet label. The integration
  counts commitments and narrowing copies even on early
  failure, compares Text by scalar with UTF-8 charges,
  indexes output labels by octets and reuses checked output
  types. It also pins both Loose refusals. Twelve further
  mutations failed their named tests.
- Astra's separate Python encoder varied two sites of one
  import, selections, sources and restrictions. On each
  Node version the checker matched all 3,800 decisions
  (332 positive) and 750 parent, component and source links.
  Typecheck and all 4,538 tests passed on Node 24.0.0 and
  24.14.0. The 101 claims matched the base byte for byte.
- Fresh reviewer Fable 5.2 recommended merge on both commits
  with no required change. Fable and Opus share a model
  family. Fable repeated the runs and base comparison and
  challenged immediate parents, idle slots, handles and
  work. Two distinct faults survived the tests. Carry
  forward an undemanded direct parameter as candidate and
  Headers differing only in a Number denominator. Both
  already fail correctly. Scanning idle declarations during
  sizing and marking costs at most the graph's instructions
  times the instance bound. Peak memory remains unmeasured.

**Next.** Keep the sealed inputs as the starting point.
The existing evaluator expects a complete environment.
Relay omits a value parameter even while a call runs.
Reconstruct sparse bindings, ordinary strict reads and
in-place calls together. Window already needs computed keys,
different orders for slots and entries, and repeated uses
of D. This supplies a full conditional check on programs
without a demanded correction. Add recursive discovery and
standing in a later slice. They generate questions from
reached rows and need their own links and work bounds.
Keep verification of bodies, pointer positions, proofs,
authority and implied rows with the run evidence.

## 4.12 · Which questions did the calculation need? · agreed

The [brief](4-12-calculation.md) follows marked calls and
ordinary reads through both results. A demanded correction
stops locally before execution in this slice. The recipient
has the checked inputs of 4.11 and no store or evidence
handles. Sparse bindings must leave the existing complete
binding checks intact.

- Astra derived [§§17–20](../../vectors/alg2/basis.md#17-did-the-candidate-come-from-this-input)
  in Python using a separate byte encoder. Starting with
  program declarations and member 52 reproduced Gate,
  Compare, Parent, Window, the first Gate control, the three
  Window items and both §14 concatenations. The model
  varied candidate contents independently of the Answer.
  Of 256 Gate claims, 64 give the right Answer and 16
  give both results.
- In Compare the first read fixes which keys need a second
  answer. For each key one first miss in both components
  or three possible first hits with two possible second
  responses give seven choices. Among 2,916 claims, the
  49 successes use 280 entries 364 times. In Window
  all 37 claims passing the first check have the exact
  table. Four still predict n where the second Compare
  gets an empty response from A.
- In a private export of `21552c8f` on Node 24.0.0 and
  24.14.0, Astra read all 3,361 claims from the three grids
  at their digests. The input check accepted 256, 2,916
  and 37. A separate scratch calculation using the inspected
  fields, slot links and response sizes reproduced the
  passing bytes for 16, 49 and 33. That calculation relied
  on the fixed hit rows in these grids. It exercised
  neither a general evaluator nor the new work bounds.
- The six extra controls in §§17 and 20 all decoded on
  both versions. The input check rejected just the idle
  direct parameter and the unequal Header fractions.
  For the two Pointer claims, distinguish preserving
  every supplied typed row in a calculation from proving
  a body can supply them. A full run needs the body.
  Correction discovery can depend directly on occurrences.
  Check the treatment of conflicting positions again
  before extending the calculation to discovery.
- Fable 5.2 reviewed `a848bd8c` including `eb89ded4` against
  `21552c8f` in a fresh context. Fable agreed with the 4.11
  landing record, roadmap and split and separately agreed
  to the sole build brief. The independent paper model
  reproduced the three grids, controls and links in §§17–20.
  Fable and Opus 5.5 share a model family.
- Following review Astra rebuilt Filter and checked that
  it keeps the true row. The five idle and 45 active Relay
  choices give 140 passes. Pair gives 68 passes and 88
  uses. The 48 incoming claims lack R's required body
  entry. That failure precedes the check for extra entries.
- To isolate the second Number comparison Astra varied
  just the denominator in the claimed result of §20.
  The new control and the two original Header items decode
  on Node 24.0.0 and 24.14.0 at `21552c8f`. The input check
  accepts the new control. Comparing the claimed relation
  with either identical supplied relation detects the
  mismatch. Probe this separately from Header agreement.
  When extending the check to corrections, a cycle defeats
  the claimed success under 14 §3 step 4.

## 4.12 · Calculate through calls and strict reads · landed

[PR #351](https://github.com/bombadil-labs/rhizomatic/pull/351)
landed as `4a4f921f` on `501553bf`. Tree `7e87ef80` equals
that of the reviewed head `b2fef903`. Thirteen private
TypeScript files changed. [Hosted TypeScript](https://github.com/bombadil-labs/rhizomatic/actions/runs/50316360337)
passed. The [brief](4-12-calculation.md) is historical.

- Only 212021 of the three explanations in §18 supplies
  exactly the answers demanded. In §19 the questions alone
  justify all 37 tables. Four still claim n when A misses
  it. The check compares both results after all entries
  have a use. A demanded correction still stops locally.
- Opus 5.5 built `a8c6603d`. Gate gave 16 of 256 and
  Compare 49 of 2,916, with the published totals and
  concatenations. All 140 Relay cases and all 68 Pair
  successes passed. Opus reported 35 red fault probes,
  six through errors caused by the faults. Two altered
  the shared evaluator.
- Astra imported the key module first and obtained the
  sparse evaluator. Loading the calculator then failed.
  Keep the symbol inside its owner. Moving defaults out
  of the resulting import cycle let every reader load
  first. The tests now close the actual producer callbacks,
  calculate after transport and count Gate's executed
  branches. Seven more single faults failed their tests.
- A separate Python encoder built two calls to one body
  reader sharing a component. On each Node version Astra
  matched 665 omissions, 64 wrong outputs, 64 wrong
  candidates and 64 successes with all ranges, uses and
  contributors. The 857 cases cost 3,259 lookups and 448
  field comparisons. On Node 24.0.0 and 24.14.0 all 73
  modules loaded first, typecheck and 4,602 tests passed
  and the 101 claims matched the base byte for byte.
- Fable 5.2 recommended merge on both commits in a fresh
  review. Fable and Opus share a model family. Fable
  derived Gate and Compare counts independently, repeated
  both runs and import checks and caught ten targeted
  faults. Three surviving inspection faults deserve tests
  for the projected component number, a non-null clock
  and the full response schema. The code gave the right
  answers. A fourth removed a defensive check for a missing
  value that 4.11 already rejects. Keep that check private.
  Peak memory remains unmeasured.

**Next.** Separate following and judging incoming rows
from acquiring extra rule inputs. The authorized runner
can group verified positions by number. A recipient may
see distinct Pointers claiming the same position, even
within a pair. Chapter 08 §§3–4 uses the returned Pointers
and 14 §3 leaves body consistency to verification. A test
must still see both. Start with matching, recursion and
standing on the supplied table. These suffice to make an
earlier withdrawal ineffective, and already need shared rule
budgets and all three ports. Add endpoint and source reads
after that. Their projections and reuse have separate costs.
Member 52 needs endpoints, so its omission stays open.

## 4.13 · Which withdrawal still acts? · agreed

The [brief](4-13-incoming.md) extends the same calculation
through incoming groups and standing. The test is whether
a recipient can follow a withdrawal of a withdrawal and
recover the ineffective decision even when A survives.
Headers, proofs and extra source pointers wait.

- Astra built [§§21–24](../../vectors/alg2/basis.md#21-which-withdrawal-still-acts)
  with a separate Python encoder and a small graph model.
  The model assigns roles to four possible edges, follows
  admitted sources and evaluates a target once all those
  sources have standing. Of the 512 cases, 48 with act false
  and 135 with act true reach a cycle. The 329 successes
  keep 688 pairs. Of those, 192 are ignored, 448 act and
  48 admitted pairs lose their effect. An initial encoding
  omitted the record payload array around survivors. The
  4.9 reader caught that shape error. All figures use the
  corrected record.
- In a private export of `4a4f921f` on Node 24.0.0 and
  24.14.0 both programs resolved and all 532 claims
  decoded at their own digests, passed 4.11 and stopped
  at the existing correction boundary. On the 530 cases
  before §24 a separate scratch driver read the fields,
  applied the two fixed role tests and used the landed
  standing function. It agreed on 335 successes, 185
  cycles, six omissions, three wrong results and one extra
  table. This checked the fixture, without a general
  matching evaluator or contributor links.
- For §24 the encoder took the fourth slot and six entries
  of member 52. The 4.10 producer using signed Withdraw
  inputs reproduced the 1,941 octets at Basis and Replay on
  both versions. The reduced program isolates question 17
  without involving the original rule's endpoint checks.
  The 1,740-octet omission must fail at the last use.
- The existing rule entry checks supplied groups for
  increasing integer positions and valid context and role.
  The existing rule binder also needs every parameter.
  Keep both contracts. A sparse conditional calculation
  needs its own checked route to shared evaluation. In §23
  choosing a single Pointer by position could reverse the
  decision. Applying the earlier host checks could reject
  the question before the reader sees either test.
- Fable 5.2 reviewed `e49fb034` including `d747d027`
  against `4a4f921f` in a fresh context, as sole reviewer.
  Fable agreed with the landing record, split and roadmap
  and required one change to agree on the build. Fable
  independently reproduced the figures and pointed out
  that every cycle in the grid claims empty causes. A
  reader that let every disputed Ref stand would reject
  those claims on the rows alone.
- Added both requested [§22 controls](../../vectors/alg2/basis.md#22-which-cycles-are-reached)
  outside the grid. False 1011 and the d self-loop now
  also claim the results of letting every Ref stand.
  Astra independently encoded the 2,304 and 794 octets
  and matched Fable's digests. In the same two Node
  versions at `4a4f921f` both new claims and their empty
  controls decoded at their digests, passed 4.11 and
  stopped at the 4.12 boundary. The brief requires both
  new claims to fail by the answer alone. This settles
  the review. The brief also specifies how to share the
  step budget, test the reached Set bound and load each
  module first in a fresh process.

## 4.13 · Corrections from incoming rows landed

[PR #352](https://github.com/bombadil-labs/rhizomatic/pull/352)
landed as `77b1bbf1` on `4a6ec96f`. Its tree `9dae172c`
equals the reviewed head's tree. Ten private TypeScript
files changed. [Hosted TypeScript](https://github.com/bombadil-labs/rhizomatic/actions/runs/50340557210)
passed on `45cedfc8`. The [brief](4-13-incoming.md) is historical.

- In §21 A survives both versions of 2020. Only the reader
  who admits the first withdrawal needs the two answers
  at C. In §23 the second role changes the decision even
  though both Pointers claim one position. In §24 the last
  use needs the archive's own miss. The reduced program
  reproduces the 1,941 octets from the signed inputs at
  Basis and Replay. One still needs headers and proofs.
- Opus 5.5 built `5dc20bc6`. All 329 successes and 183
  cycles in §22 matched. Both all-standing controls failed.
  Opus reported 34 red probes, five through errors caused
  by the faults. In `bfc93c43` Astra kept grouping counts
  through local stops, indexed decisions before inspection
  and checked a predicate costing twelve arithmetic units.
  A separate model on 600 claims matched 437 successes,
  163 cycles, 568 pairs, 2,614 uses and 1,159 contributor
  links on both Node versions. Eight further faults failed
  and each of the 73 modules loaded first.
- Fable 5.2 reviewed `bfc93c43` and matched 1,500 more
  generated cases. Fable requested coverage of discovery
  §§11–13, later visits and repeated key charges. Astra
  added those tests in `5c95a3eb`. A fresh Fable review
  confirmed all four fixes but showed that a correction
  after an ordinary read could lose its offset undetected.
  Fable and Opus share a model family.
- Astra's tests in `45cedfc8` caught six faults that had
  survived all 53 incoming tests. A use number belongs to
  the whole calculation. A row offset belongs to one
  correction. A visit with no pairs can still ask four
  questions. Test each direction, including after other
  work. Fable reached its usage limit before returning a
  verdict on this head. Gemini 4 Neon (High) conducted the
  independent cross-family recheck and recommended merge.
  It confirmed all four reported faults were caught.
  Astra and Gemini each passed typecheck and 4,656 tests
  on Node 24.0.0 and 24.14.0. All 101 claims matched base
  stdout byte for byte. Peak memory remains unmeasured.

**Next.** Separate endpoint fields from source pointer
tests. Both lab policies and both tools need endpoint
fields. An authorized proof read can exploit the order
of verified proof contents. A supplied Proof can carry
arbitrary Bytes. A recipient must recover a sorted set
of signers even when two rows for one signer surround
a different signer. Preserve all three rows and their
contributors. Check the full archive omission here.
A separate source pointer test adds another group of
occurrences and another kind of witness.

## 4.14 · Which proof changed the withdrawal? · agreed

The [brief](4-14-endpoints.md) extends the same recipient
calculation to the four endpoint fields. The
[shared examples](../../vectors/alg2/basis.md#25-which-change-makes-the-archive-question-disappear)
separate a missing answer, a changed contributor and a
changed judgment. No new authority comes with the rows.

- Astra decoded and re-encoded the withdrawal file and
  member 52 with a separate Python codec. Moving the row
  about n to A changes its contributor but keeps J in
  the signer Set. Replacing J with K at M makes ignore
  win. The table then has two extra entries. Removing
  those fixes the requests. Restoring support b,a fixes
  the calculation. It still cannot validate that proof.
  A small model followed the fixed lab questions, rule
  and result choices on thirteen inputs.
- The encoder reproduced Review before building Check.
  A source or target passes Check's author test in two
  of eight states. With act false both targets must pass,
  giving 2 × 2 × 8 tables. With act true, B passing
  suffices for both admissions. Otherwise A and C must
  pass, giving 8 × 2 × 8 + 2 × 6 × 2. A second pass
  over encoded entries reconstructed the decisions,
  requests and results. Of 1,024 tables, 672 leave six
  extras, 168 leave one and 184 use every entry.
- In a private export of `77b1bbf1` on Node 24.0.0 and
  24.14.0 both programs resolved. The 13 lab controls,
  1,024 grid items, two shortened tables and five
  omissions decoded at their digests, passed 4.11 and
  stopped on endpoint demand. The verified projection
  helper rejected the 457-octet union with signer order
  K,J,K on both versions, as expected. The new path must
  derive J,K and preserve the nonadjacent rows behind K.
- Within one correction two fields may share a read.
  Across corrections they can share a table entry while
  requiring separate uses. Incoming blocks can now be
  separated by endpoint questions. The brief carries
  forward the review lesson on offsets and requires both
  directions after earlier reads, including in a child.
- Fable 5.2 reviewed `aa0fbddc` including `a67e7ea2`
  against `77b1bbf1` in a fresh context as sole reviewer.
  Fable agreed with the roadmap, split and landing record,
  independently reproduced the lab edits, field links and
  grid counts, and required one correction. Astra's encoder
  had set C's Pointer at B to position 3, while the prose
  borrowed position 5 from §21. Astra rebuilt both variants.
  Position 3 matched all thirteen claim and concatenation
  digests in §§26–27. Position 5 matched only the shortened
  007 table, which omits that row. The new §26 states both
  positions directly as Fable requested. This settles the
  review. The digests and the separate §21 case stand.

## 4.14 · Recover headers and signers · landed

[PR #353](https://github.com/bombadil-labs/rhizomatic/pull/353)
landed as `4f078825` on `cf956eb3`. Its tree `19b1d98f`
equals the reviewed head's tree. Ten private TypeScript
files changed. [Hosted TypeScript](https://github.com/bombadil-labs/rhizomatic/actions/runs/50355831840)
passed on `a9b4344b`. The [brief](4-14-endpoints.md) is historical.

- The recipient recalculates the six lab and three tool
  examples with the routes closed. At Withdraw the archive
  can supply the only proof row about n while answering
  body(n) with a miss. This explains a claim conditional
  on supplied inputs. Verification still needs the body
  in the same component. Changing J to K in entry 17
  makes the rule ignore the withdrawal. Two incoming
  questions vanish. The table fails before either result
  comparison.
- Opus 5.5 built `74550035` and reported 34 isolated
  faults caught. Some failed during checking or execution
  before the intended assertion. All 184 exact tables
  in §27 passed. For the 840 with extras the tests check
  counts on the full table and inspect the order of uses
  on the shortened one. A negative exposes no trace.
- Astra added the direct path from a component row to
  its union row and signer in `a9b4344b`. Store a miss
  number once and count links even if a later read stops.
  An independent encoder reproduced Check and varied its
  proof answers across one to five components. Both Node
  versions matched 200 items, 3,044 union rows, 3,695
  copies and 162 misses. Eight focused faults failed
  individual tests. The trace test missed a local miss
  number that the inspection test caught.
- Fable 5.2 reviewed both commits in a fresh context as
  sole reviewer and recommended merge. Fable and Opus
  share a model family. Fable checked four components
  with nonadjacent signers, child offsets and 15 faults.
  Astra and Fable each passed typecheck and 4,711 tests
  on Node 24.0.0 and 24.14.0. All 101 claims matched
  base stdout byte for byte. Peak heap remains unmeasured.

**Next.** The authorized runner can already test a
source's pointers. Close that gap before adding Replay.
A source read may serve two different targets. Share the
rows and their contributors. Judge separately. Test the
incoming offsets with several roles and components across
both endpoint and source reads. Compare standing vertex by
vertex as well as through the output relations. The
remaining forms that use earlier relations still wait
for the return to Unit 3.

## 4.15 · Which pointer counted for each target? · agreed

The [brief](4-15-source-pointers.md) takes the last
correction form the current program runner accepts.
[Split](../../vectors/alg2/basis.md#28-which-pointer-counted-for-each-target)
keeps two candidate pairs fixed. The incoming answers
say who cites each target. The rule also asks for all
the source's pointers. Even a complete miss there says
nothing about whether the incoming answers were complete.

- Astra's separate Python encoder reproduced the Check pin
  and true 2020 before building Split. The first draft
  constructed the empty signer Set. The program checker
  still stops locally on a Set constructor. A typed empty
  literal gives the same comparison within the agreed
  scope. The revised program has 680 octets.
- In true 35 the two suppressions use source rows 2 and
  0. Both tests for an Occurrence use row 1, whose role
  was never requested in incoming. Changing act to false
  leaves the witnesses alone. The decisions become
  dispute and ignore. Changing all three source positions
  to −1/2 keeps three distinct rows under the conditional
  calculation. It could never establish an authored body.
- With act false, four choices in each store omit position
  2. That leaves 16 of 64 settings with no request at C.
  With act true only 00 does so. A second model walked
  the tables in request order, compared both result pairs
  and recovered the same passing concatenation. It counted
  111 missing entries at use 11 and 17 tables with extras.
  The 128 successes gave 1,852 uses and 960 pointer hits.
- In a private export of `4f078825` on Node 24.0.0 and
  24.14.0 the revised program resolved. All 256 claims
  and four changes passed the reader and input check,
  then stopped at the source pointer boundary. The
  slice leaves the authorized path intact. Compare
  decisions by the rows and questions behind each use.
  Its batches and the recipient's pair order can differ.
- Fable 5.2 reviewed `f484aab0` including `3a597899` against
  `4f078825` in a fresh context as sole reviewer. Fable
  agreed with both the roadmap and the 4.15 build without
  conditions. A separate encoder matched Split, all the
  digests in §§28–29, the grid counts and every contributor
  in true 35. Fable also traced the source uses in
  discovery §18. The review was on paper.
- Astra confirmed that the runner exposes the witnesses
  of each site through the judgment of its decision row.
  The brief clarifies which inverse links to keep, which
  work to charge again on reuse and how to test differing
  matching orders. Use a signed example such as discovery
  §18 when testing these links through Replay. Split uses
  symbolic Refs and conditional rows.

## 4.15 · Which pointer counted for each target? · landed

[PR #354](https://github.com/bombadil-labs/rhizomatic/pull/354)
landed as `8b02fe7e` on `db03f7d9`. Its tree `75005900`
matches reviewed head `37768058`. Thirteen private
TypeScript files changed. [Hosted TypeScript](https://github.com/bombadil-labs/rhizomatic/actions/runs/50369699916)
passed. The [brief](4-15-source-pointers.md) is historical.

- One read of C's pointers explains two suppressions.
  In [true 35](../../vectors/alg2/basis.md#28-which-pointer-counted-for-each-target)
  C → A uses union row 2 from two components. C → B
  uses row 0 from one. Both empty responses in true 00
  are needed. Of 256 claims, 128 passed, 111 lacked an
  incoming answer at C and 17 had four extra entries.
- Opus 5.5 built `b79c9cef`. Of 35 faults, 34 failed
  their tests after strengthening the same-position case.
  Skipping a sparse binding check survived. Omitting the
  parameter already fails the earlier input check. With
  it present, skipping its predicate costs three lookups
  instead of eight. Astra pinned this difference, compared
  full Pointer bytes across the handoff and fixed counters
  that lost work when judgment or a later reservation
  stopped. All 35 faults then failed individual tests,
  some through errors, as did nine focused faults and
  two further variants with valid row positions.
- Astra's separate encoder and model agreed on 240 more
  claims across two to five components, 977 decisions,
  859 source union rows, 1,380 copies and 233 empty
  answers. Fable 5.2 reviewed both commits in a fresh
  context as sole reviewer and recommended merge. Fable
  and Opus share a model family. Astra and Fable each
  passed typecheck and all 4,753 tests on Node 24.0.0
  and 24.14.0. The 101 claims matched base stdout byte
  for byte. Peak heap remains unmeasured.
- Fable ran 15 probe groups and caught 19 of 20 further
  faults. The surviving fault used read 0's inverse for
  every source read. In a disposable copy Astra checked
  the existing two-source visit. Global use 8, local row
  0 maps to read 1, union row 1. The fault gives row 0.
  Carry this assertion and the full source question into
  the next build.

**Next.** Separate reading the two chapter 15 items
from retaining evidence and from establishing a prior
claim. The withdrawal can teach this before the producer
changes. Its coverage proofs, proofs returned by indexes
and proofs in the caller's context serve different roles.
Later, test source pointers through a signed run such as
discovery §18. A calculation over Split's supplied rows
cannot establish their origin.

## 4.16 · Which evidence does the report name? · agreed

[Read the evaluation and Replay items](4-16-replay-reader.md)
under [15 §5](../../spec/alg2/15-replay.md#5-standalone-checks-and-bounds).
The four earlier sections of the [cases](../../vectors/alg2/replay.md)
already separate decoding from checking a prior report.
Use the signed handoff to ask how much of the evidence a
colleague can identify before resolving anything.

- Astra's separate Python codec reproduced the evaluation
  and Replay pairs of §§1–2 and the identities of members
  0, 51, 52 and 53 of the withdrawal file. The 21 request
  triples agree with the Basis. Requests 4 and 12 have
  the same key. In the authentication list their observer
  and Ref pairs occur at 14 and 13. Compare the 42 proof
  strings separately from the proofs in typed Bytes.
- [§5](../../vectors/alg2/replay.md#5-which-proof-names-the-archive-observation)
  edits the pins, proofs or premises while keeping the
  Basis fixed, then changes the Basis under the same
  evaluation. §6 exercises all seven indexes, crossing
  key schemas and two different Text orders in common
  runtimes. §7 gives 180 decodable evaluations among
  3,888. Two proof strings can differ in the final
  signature octet alone. A decoder must keep both.
- Keep the authority and request bounds close to 4.9.
  Make room for every component and narrowing in 4.5.
  The reader needs a complete typed record for context
  and a proof shape check without signature verification.
  It needs neither program access nor evidence retrieval.
  Carry the two-source inverse and question checks of
  4.15 into its tests.
- Fable 5.2 reviewed `3d43a58d` including `fde41b2f`
  against `8b02fe7e` as sole reviewer in a fresh context.
  Fable agreed on the roadmap, reproduced the shared
  figures with a separate codec and required one change
  to the brief. Adoption settles it. After a request for
  z, a request for aa can still name a present revision.
  Check that membership exactly. The complete key comes
  before the order check, as in 4.9. A fraction crossing
  there stops. An absent name fails before its key.
- Read the whole context pair before requiring a named
  record. Test the aggregate key allowance by lowering it.
  Keep the separate ceiling on authentications. For example,
  1,024 requests with 33 speaking issuers each can need
  67,584 distinct proofs with one observation and one
  receipt per issuer per request. That can fit the byte
  allowance and still stop locally. Revisit this cost
  when retaining evidence. For verification, keep the
  distinction between carrying Y and Y8 together and
  having two valid author proofs of one assertion.

## 4.16 · Read evaluation and Replay items · landed

[PR #355](https://github.com/bombadil-labs/rhizomatic/pull/355)
landed at `de139beb` on the agreed `ca9a503c`. The tree
`5597fe93` matches the reviewed `99aec15b`. All eight files
are private TypeScript source or tests. [CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/50381802209).

- Opus 5.5 built `c1aea4a8`. The recipient can read either
  item alone, follow requests to revisions and recover
  the exact proof fields. A present earlier name reaches
  its key before the order fault. The single backward
  search ends in a fault or a stop. Decoding establishes
  no signature, authority or prior run.
- Astra used a second valid signature from the coverage
  tests. Including both proofs of C changes the evaluation
  and Replay while the Basis stays fixed. Astra also
  checked both halves of the revision search, the fraction
  crossing itself and the complete projected question
  behind use 8 of the 4.15 control. All 37 named faults
  and six further faults failed by assertion. A separate
  encoder supplied 1,100 bounded items on both Node versions.
  All 200 successes rebuilt exactly. The other 900 failed
  before hashing.
- Fable 5.2 reached its usage limit before a verdict.
  Gemini 4 Neon (High) independently reviewed both commits
  in a fresh context as sole reviewer of the completed
  round. It recommended merge, checked the withdrawal
  file, earlier names and proof order, and caught all
  14 of its mutations. The temporary response type and
  charges for comparing a name before the key were as
  documented. Astra and Gemini each passed typecheck and
  all 4,837 tests on Node 24.0.0 and 24.14.0. All 101
  claims matched base stdout byte for byte.

**Next.** One producer can reuse the strict entries
behind 4.10. They already keep the signed observation
and receipt bodies, accepted proofs, response bytes and
supporting bodies. Retain those decisions in table order
and the original binding, including unused choices.
Keep the 4.16 limits. The present acquisition path charges
each delivered proof against a joint 4,096 candidates,
well below the reader’s 65,536 distinct proofs. That
earlier ceiling also counts bodies. A larger reader
allowance cannot expand what the producer accepts.
Separate offline verification and carriage can follow.

## 4.17 · What must the original reader keep? · agreed

[Retain the inputs of one authorized success](4-17-retain-replay.md)
under [15 §§1–3](../../spec/alg2/15-replay.md). The 4.10
permutation already connects each table entry to the run.
Keep those decisions and a local index of which accepted
proofs they contributed. Use 4.16 to check the two new items.
Leave verifying the original report and transporting its
members separate.

- Astra assembled [§§8–11](../../vectors/alg2/replay.md#8-which-proof-can-the-sender-leave-out)
  with a separate Python codec. The fixed alternate signature
  comes from the public receipt fixture used in 4.16. Both
  signatures verified for C. A deterministic signature by
  the test key K covers the new observation of J’s silence.
  Two names can share q and still require separate evidence.
  Six appearances can yield four distinct proofs. Which
  route supplied which copy is useful locally and absent
  from the portable equality test.
- The Relay model reproduced the earlier 1,600-root and
  800-Basis concatenations before varying revision and
  premise at Replay. The 400 successful questions now yield
  1,600 evaluations but only 95 Bases. The call stays idle
  in 160 successes and C still needs its revision.
- Astra followed the withdrawal file’s 21 pins through
  their signed bodies, matched each receipt to q and its
  response digest and located the 16 supporting body
  appearances. The archive receipt at file position 44 has
  proof 40. The mapper’s at 47 has proof 22. Two can use
  the same coverage. Its reader chooses the fork directly
  and drops One’s publication proof from the premises.
- In a private export on Node 24.0.0 and 24.14.0 the
  landed readers accepted all four items for every one
  of the 1,636 modeled successes of §§9–10. The Basis
  calculations passed. The 4.10 entry agreed with the
  two-name cases on all 64 outcomes and the 36-Basis
  concatenation. The actual invocation, evaluation and
  Replay proposed for Two at Withdraw also decoded.
  These checks use no new producer.
- Fable 5.2 reached its usage limit before a planning
  verdict. Gemini 4 Neon (High) served as the authorized
  fallback and sole independent design reviewer of
  `aeed63da` including `f65df1b9` against `de139beb`.
  It agreed without conditions to the roadmap and
  the 4.17 brief. Its independent model reproduced the
  §§8–11 figures, verified the 42 authentications at
  Withdraw and recovered all 54 members. It ran no
  witness. The review kept local proof links separate
  from the portable set. In §1 the 76-octet evaluation
  fits under a 97-octet limit while Replay needs 98.
  This isolates the last size check.

## 4.17 · Retain one authorized success · landed

[PR #356](https://github.com/bombadil-labs/rhizomatic/pull/356)
landed at `e0a8c372` on `20d8eb07`. Tree `5ad6cd46`
equals the reviewed head `71ae17a8`. The 15 files are
all private TypeScript source and tests.

- Opus 5.5 built `78cf9866`. One Replay decision and one
  execution share the Basis producer. A success retains the
  genuine root, Basis, evaluation and Replay with links to
  each request’s evidence and both directions between local
  proof occurrences and the portable set. A refusal starts
  no assembly. Retention grants no disclosure or verification.
- With the routes closed, the record alone recovered all
  54 distinct members of One at Withdraw. The two empty
  answers at n lead to different receipt proofs, 40 and 22.
  Two reused the coverage, changed the declaration of its
  premises and dropped One’s publication proof. No file
  writer was needed.
- All eight concatenations in Replay §§9–10 matched.
  The two names gave 36 successes and 28 refusals.
  Relay gave 1,600 successes, 160 with an idle call, and
  480 binding refusals. Advancing A, B and C together
  preserves the invocation and Basis. Advancing C alone
  fails at instructions[1]/slots[0] even with Filter idle.
- Astra’s second commit replaced expectations drawn partly
  from the route log with questions derived before the run
  from the fixtures. It isolated recovery from the record,
  tested differing proof and issuer positions, the idle
  revision fault and a private guard, and corrected diagnostics.
  Opus tightened two limit tests after the reader caught
  faults that should have stopped the writer first.
- On Node 24.0.0 and 24.14.0, typecheck and all 4,923 tests
  passed at four workers. The 101 claims matched the base
  byte for byte. [TypeScript](https://github.com/bombadil-labs/rhizomatic/actions/runs/50395647258)
  passed on the head. Astra checked the 34 named faults
  and ten more in disposable copies, green alone then red
  with restoration checked. Five named faults tripped the
  reader’s shape checks. Rejecting ff stood in for opening
  an opaque document.
- Fable 5.2 hit its usage limit before a verdict. Gemini
  4 Neon (High) independently reviewed both commits as
  sole fallback reviewer. It recommended merge with no
  required findings, repeated both gates and checked
  16 faults, shared Values across context and keys,
  authority boundaries and asymmetric proof recovery.

**Next.** Separate reconstructing the authorized question
from repeating its reads. Unused bindings require a check
even when the evidence table is empty. Conversely six
local proof appearances can yield four authentications.
A recipient must reproduce the portable set. The original
distribution across routes cannot be recovered from it.
The producer’s 4,096 delivered candidates already include
bodies, so a verifier must account for the work of reuse
explicitly. The reader alone allows 65,536 distinct proofs.

## 4.18 · Did the recipient authorize the same question? · landed

[Match the recipient’s question](4-18-replay-question.md)
starts 15 §4 with the expected digest, all four decoded
items, the recipient’s exact premises and an independent
4.7 binding. The resulting q are questions described in
the evaluation. Repetition must establish which ones were
actually asked. Even a report with no requests needs
permission for the idle sites.

- Astra derived [Replay §§12–13](../../vectors/alg2/replay.md#12-which-parent-did-the-recipient-authorize)
  with a separate Python codec before calling the witness.
  It reproduced the four §10 rows, the §2 request and the
  21-question concatenation at Withdraw. Crossing 96 Relay
  claims with 24 recipient choices gave 24 matches. In the
  extra-entry case the questions take 271 octets. Changing
  only the parent’s cutoff list brings that to 275.
- In a private export of `e0a8c372` on Node 24.0.0 and
  24.14.0 the existing readers accepted all 98 invocation,
  evaluation and Replay triples. For each of the 96 grid
  claims Astra ran Relay with C inheriting the chosen
  parent’s revision. Each group of four revision lists
  gave exactly one match, 24 in total. The request
  constructor agreed on all three q
  and the changed parent q. The changed root matched 4.7.
  This tested the components separately.
- Myk chose Opus for routine reviews starting here and
  reserved Fable for particularly challenging work. Keep
  design, implementation and independent PR review separate.
- Opus 5.5 independently reviewed `a0914d0e`, including
  `2b1c5ae8` and `8dd99a37`, against `e0a8c372`. It agreed
  to both the roadmap and the 4.18 proposal with no
  required findings. Its separate encoder reproduced
  both parent rows, the grid, both cutoff cases and the
  21 questions at Withdraw. It located the two questions
  at n in receipts 44 and 47. It ran no witness.
- Astra clarified the private check order, aggregate
  question allowance, internal schema failure and source
  of the recipient’s premises. A stand-alone match grants
  no right to execute later. Revisit how a verifier shares
  the binding walk within one authorized execution after
  this slice lands.

[PR #357](https://github.com/bombadil-labs/rhizomatic/pull/357)
landed as `790041c1` on `21a010e3`. Its tree `c7a85afb` equals
the reviewed head `7499ec87`. Twelve files changed in the
private TypeScript source and tests.

- Opus 5.5 built `c7dd986c`. One binding under the recipient’s
  choices recovers every listed question. Of 2,304 comparisons,
  1,536 first differed in context, 384 in the root and 360
  in revisions. The other 24 matched. A context mismatch
  precedes even checking the selection and batch flag.
- Astra reviewed the diff and added tests for exact names,
  request schemas, two private entry guards, digest offsets,
  module load order and the indexed proof edit. A separate
  Python encoder supplied 128 additional reports with 1,152
  requests across levels, clock encodings, batch choices and
  revision lengths. Both Node versions matched every q and
  column, stopped one octet short and rejected a changed
  revision before sizing any q. These cases used a fixed
  Basis to isolate the address check.
- Astra repeated the 33 named faults and tested five more.
  Each test passed alone, failed on its fault and the saved
  source was restored and compared. Removing all narrowings,
  ignoring argument denials and using the entire parent prefix
  stood in for three narrower faults. The extra encoder and
  fault runs were local checks outside the committed suite.
- A fresh Opus 5.5 reviewed both commits independently, in
  the same model family as the builder. It recommended merge
  without required findings and caught 21 faults. Astra and
  the reviewer each ran typecheck, 4,988 tests at four workers
  and all 101 claims against the base on Node 24.0.0 and
  24.14.0. The tests passed and claim stdout matched byte
  for byte. [TypeScript](https://github.com/bombadil-labs/rhizomatic/actions/runs/50406352912)
  passed on the reviewed head.

**Next.** An address change can preserve every q while
replacing the archive’s pin with the mapper’s. Check the
independent pins and the signed coverage first. Sharing
all proofs with every occurrence would multiply verification
and charge more deliveries than the sender needed. Keep
proofs by body and account for both appearances and distinct
proofs. Later repetition must establish which entries were
needed. Use a fresh authorization and share its binding
within that invocation only.

## 4.19 · Who vouched for each recorded answer? · landed

[Check signed coverage](4-19-replay-coverage.md) on the
recipient’s matched description. Compare the independently
chosen issuers and pins, authenticate each required body
and account for every proof. The archive can change its
reported inventory even when its answer digest stays put.
Conversely the archive can sign a different answer digest
without changing its reported inventory. A reader can
check both statements without seeing a single result row.

- Astra built [Replay §§14–16](../../vectors/alg2/replay.md#14-who-vouched-for-the-archive-answer)
  in private scratch with a separate Python codec and
  the public test keys. It reproduced the receipt and
  observation addresses of receipts §§5–6, verified
  the 42 withdrawal signatures and both alternative
  receipt proofs, and supplied all 26 new digests.
  The grids give 17 passes among 1,250 pin comparisons
  and three among 512 choices of proofs and bodies.
- After deriving the expectations Astra exercised 569
  cases with the 4.16 reader and 3.20 comparison from
  a private export of `790041c1` on Node 24.0.0 and
  24.14.0. One experiment offered all proofs for each Ref
  and compared the accepted set. Another supplied just
  the first at each lookup and checked the remaining
  proofs against the established bodies. Both agreed
  with the model on all 569, including 25 positives.
  At §15 masks 15 and 7 the second used 12 candidates
  and 2,702 comparison octets. These experiments assumed
  matching pins and checked the components separately.
  They did not implement the proposed entry or check
  the independent roster comparison.
- Opus 5.5 independently reviewed `fe236b3a` with
  `c5f93f2a` against `790041c1`. It agreed to the roadmap,
  split and #357 record. Its own codec reproduced the 16
  coverage bodies, both grids and the archive proof links.
  It used the published addresses for the two 160-octet
  invocations and ran no witness.
- Agreement on the brief required one clarification.
  Stop at the first roster mismatch with no further roster
  calls. Astra adopted it and added a one-call case with
  20 later entries. The brief also tests a bad observation
  proof sorted before a valid one. Astra checked that the
  edited proof fails and the original verifies. The reviewer
  required no further round on adoption.

- Opus 5.5 built `a4b08dd3` on the agreed `52baf320`.
  In [#358](https://github.com/bombadil-labs/rhizomatic/pull/358)
  Astra added `d76193b4`. Charging q before the roster
  check let a zero allowance hide a pin mismatch. A shadowed
  getter could send one signature check to a second meter.
  Both tests failed first. Charge after indexing proofs and
  keep the comparison’s private meter throughout.
- Astra followed all 42 proof links at Withdraw. Removing
  each body separately failed. Changing each of the 21 pins
  stopped before any lookup. Each of 81 modules loaded first
  in a fresh process and the two-name check passed. All 32
  planned faults and five more failed their named tests
  in disposable copies. Some stopped at a callback, limit
  or internal check before the final assertion.
- A fresh Opus 5.5 reviewer from the builder’s model family
  recommended merge at `d76193b4`. It ran eight adverse
  cases and caught ten faults, three with named tests alone.
  Delivering every proof at every lookup tripped an internal
  check in its bad-first-copy case. The reviewer ran all
  5,039 tests on Node 24.14.0, the 51 listed tests on
  24.0.0 and the 101 claims on both. Count accessors and
  the original question remain outside positional metering.
- Astra ran typecheck and all 5,039 tests on both versions.
  The 101 claims matched the base byte for byte on both.
  [TypeScript](https://github.com/bombadil-labs/rhizomatic/actions/runs/50417633348)
  passed on that head. The squash `d510728f` on `52baf320`
  has the reviewed tree `99eefaf3`. Only nine private
  TypeScript source and test files changed.

**Next.** A signed statement can commit to the wrong rows
or answer a question the program never asks. Repeat the
invocation and compare all four items in one check. Keep
the two-name case. Its proofs can support both positions,
yet the rows at one position cannot fill a gap at the other.
Use the actual run to decide which rows to ask for. Keep
the independent binding, the coverage check and the
repetition inside one fresh authorization. Leave transport
and the policy fork to their own steps.

## 4.20 · Can the recipient reproduce the report? · landed

[Verify a Replay](4-20-verify-replay.md) in one fresh
authorization. Ask for rows only as the program needs
them. Compare the invocation, evaluation, Basis and
Replay byte for byte. Keep the decision private and
separate from the outcome of a new run.

- Astra derived [Replay §§17–19](../../vectors/alg2/replay.md#17-which-answers-did-the-program-need)
  with a separate Python CBOR codec from chapters 02–06
  and 13–15, the published fixtures and the public RFC 8032
  test keys using Ed25519 in cryptography. It reproduced
  §9’s four items with four proofs and the original
  withdrawal report. The model predicts 20 passes in
  972 choices of report and available rows. A further
  edit changes the last bit of the demanded Ref.
- After deriving the figures Astra tried the earlier
  checks in a private export of `d510728f` on Node
  24.0.0 and 24.14.0. All 108 grid reports, both alias
  cases and 12 withdrawal variants passed 4.18 and 4.19.
  Four fresh §17 successes reproduced all four items.
  In §18 the hit at z and miss at aa pass the signed
  comparison. At revision 01 the hit implies a row absent
  at aa and the fresh read refuses at instructions[0].
  At 02 with new evidence for aa it reproduces the report.
  The invocation and Basis stay the same.
- In §9 sharing all proofs with the first lookup and
  repeating one at the second cost 15 candidates and
  3,527 octets in strict acquisition. Giving one receipt
  proof to each name kept the full set at 14 and 3,360.
  Use the least number of deliveries that covers every
  occurrence and includes every proof. The report cannot
  tell us which route originally supplied each proof.
- At Withdraw the two Pointers at position 19 need only
  one copy of member 50. One and two copies reproduced
  the same Replay in fresh runs, costing 99 candidates
  and 27,993 octets or 100 and 28,211. Withholding each
  of 21 responses and each of 15 distinct deliveries of
  supporting bodies in turn gave 36 incomplete runs.
  These experiments used the landed paths separately.
- Opus 5.5 independently reviewed `fbaf27b4` including
  `30c8f755` against `d510728f`. It agreed to the roadmap,
  scope and #358 record. Its own codec reproduced the
  §17 decisions, invocations and evaluations, §18’s signed
  evidence and the §19 edits. It confirmed the proof
  allocation and work figures. It ran no witness and
  did not rebuild the Basis items of §§17–18.
- Agreement on the brief required one clarification.
  A pass confirms the graph and designated candidates
  even at Answer. Astra made permission to inspect all
  four items and the evidence a separate prerequisite
  from permission to repeat at the original level. The
  reviewer required no further round on adoption.
- At the reviewer’s suggestion Astra paired the stale
  Basis of §15 with a corrected one in §17. A separate
  encoding from read.cbor reproduced §9’s Basis and
  §15’s Replay before removing J at z. Keep the lab,
  tool and signed pointer cases in this build to check
  the same verifier across calls and corrections.

- Opus 5.5 built `20ea7a53` on `9030cb54`. In
  [#359](https://github.com/bombadil-labs/rhizomatic/pull/359)
  Astra split the two alias responses across instructions.
  Checking each read alone had hidden a missing comparison
  across reads. At `67094bd5` Astra also fixed redirection
  of nested work through public getters, a mutable limit
  and the assembly count when Replay exceeds its allowance.
  All 35 mutations then failed their named tests, three
  through a getter or invariant. Astra ran 74 additional
  cases on each Node version and loaded each of 83 modules
  first in a separate process on 24.14.0.
- A fresh Opus 5.5 reviewer requested two test changes.
  Two further faults left the decision unchanged. A meter
  could lose the work before retention. An extra signed
  entry after a real demand could fail only at comparison.
  Astra reproduced both. At `5fa596ec` the probes check
  the original binding, execution and Basis counts, the
  strict flag at each pin and an idle read on either side
  of the sole actual entry. Both listings pass coverage.
  Only the demanded entry causes a row request. The extra
  stops the check before any assembly.
- A second fresh Opus 5.5 reviewer recommended merge on
  `5fa596ec`. Both reviewers share the builder’s model
  family. The second reviewer reproduced both failures
  and two strict-flag faults. Redirecting item comparisons
  through the public getter still passed the probe file.
  The code uses the private meter. Extend the shadow test
  to items, bases and request on the next Replay cases.
- The reviewer ran typecheck and all 5,115 tests on Node
  24.0.0 and 24.14.0. The 101 claims matched the base
  byte for byte on both. Astra repeated typecheck, the 76
  repetition tests, the claims and four focused mutations
  on the revision, with mutations on 24.14.0.
  [TypeScript](https://github.com/bombadil-labs/rhizomatic/actions/runs/50429842032)
  passed. The squash `5f53c96d` on `9030cb54` has the
  reviewed tree `0996ed89`. Sixteen private TypeScript
  source and test files changed (five modified, eleven new).

**Next.** Both exit examples replay offline. Resume Unit 3
with earlier relations in rules. Demand comes from the
program, even if a test cannot win. Check that an earlier
read used only there remains necessary and an idle sibling
does not. Start with the grant alone. Add the combination
with a source pointer separately so that losing either
witness is visible. Carry the four observation levels
through both steps. Export and the policy fork still follow.

## 3.48 · Which grant lets the withdrawal act? · agreed

After [4.20](4-20-verify-replay.md) the roadmap at
`7e101a47` returns to [Unit 3](../../ALG2.md#unit-3).
[Earlier rows in program rules](3-48-program-grants.md)
connects the supplied exists test to a parameter or an
earlier result. Keep correlate separate. It changes the
key domain and the shape of a witness.

- Astra built Permit and [Replay §§20–21](../../vectors/alg2/replay.md#20-which-grant-lets-the-withdrawal-act)
  with a separate Python CBOR codec and grant model.
  The codec reproduced the program and Basis of Basis
  §24 after correcting the cause order in the model.
  Equal empty dispute sets compare by suppressors
  before target. The new case takes six answers from
  the withdrawal file. Astra followed the observation
  and receipt Refs, checked the commitments against
  the standalone rows and checked all twelve author
  signatures with Ed25519 in cryptography.
- Only one withdrawal can act. Of 128 runs the model
  predicts 64 without a pair, 48 suppressions and 16
  ignored withdrawals. It gives two Answer items, three
  Candidates items and 128 distinct Basis items. In the
  64 cases without a pair the two body requests still
  belong to the report. An earlier read can be required
  even when no row ever enters its rule test.
- In a private export on Node 24.0.0 and 24.14.0 the
  existing readers accepted all six items for each run
  and the three additional levels. Both projections
  matched. With the earlier read supplied directly as
  a relation, the 3.37 path reproduced every group,
  hit and choice for all 64 pairs. The full judgment
  used 73 expression steps. The program checker still
  stops at exists. No program run is claimed yet.
- Opus 5.5 reviewed the roadmap and proposal at
  `f0bfb718` against `5f53c96d` in a fresh context.
  The reviewer and planned builder share a model family.
  Without running the witness, the reviewer reproduced
  the Permit digests, grid totals and 73 steps and checked
  the twelve signatures. Two changes settled the review
  by adoption. The #359 record now counts all sixteen
  files. [Replay §20](../../vectors/alg2/replay.md#which-rules-fail-before-any-read)
  now fixes the static refusals and their instruction sites.
- Astra reproduced the additional digests for dropping
  grant 2, changing inspect and omitting seen with D
  empty. The brief keeps the existing syntax stop for
  correlate. Four positive execution cases remain due
  as shared vectors before the Rust export. They cover
  an earlier correction port, two selected ports of one
  call, two calls with different grants and a restricted slot.

### 3.48 landed · [PR #360](https://github.com/bombadil-labs/rhizomatic/pull/360)

- Opus 5.5 built `c3e33711` on `43821375`. Every exists
  appearance has its own operand link after seeds and roles.
  It takes the actual relation of this instance. The site
  indexes it once and tests every member of each equal group.
  A grant on b listing J and a grant on a listing K cannot
  jointly authorize b under K.
- Astra found that the direct resolver could return a scalar,
  a list or a Set of scalars to a rule with constant keys
  and predicate. The program path already excluded these.
  `10c47735` checks the type at the helper too. All 128
  [Permit cases](../../vectors/alg2/replay.md#21-how-many-ways-can-the-same-answer-arise)
  now calculate from the transported Basis and verify offline.
  The archive body miss is entry 0 with proofs 1 and 9.
  The seven occurrences and ten links of discovery §19
  check both ways under both slot orders.
- The four private controls above also calculate and replay.
  Two children share 88 rule steps but keep separate indexes.
  At 87 the second stops. Full Permit spends 19 comparison
  components. Astra ran the 32 named faults and three more
  on the revision. Each named test passed alone and failed
  alone on the mutation. A Set-valued parameter was necessary
  to distinguish type equality from a relation declaration.
- A fresh Opus 5.5 reviewer from the builder’s model family
  recommended merge on `10c47735`. Astra repeated the two
  apparent survivors. Sharing a calculation index across
  children fails the later-instance test in grants-limits.
  Omitting the resolver guard fails the direct test in
  grants-forms. No revision was needed. The reviewer reported
  overlap between a mutation run and the end of one suite.
  Finish each heavy run before starting the next.
- Typecheck and all 5,184 tests passed on Node 24.0.0
  and 24.14.0. The 101 claim outputs matched the base
  byte for byte. [Hosted TypeScript](https://github.com/bombadil-labs/rhizomatic/actions/runs/50437985271)
  passed. The squash `b7340e57` has the reviewed tree
  `85bab9ac`. Fourteen private TypeScript files changed.

**Next.** A pointer and a grant may each pass a separate
test while no combination passes. Keep both positions and
every copy of the pointer. Test the same read with different
targets, and the same program with different grant arguments.
Keep explicit ordering, the remaining program forms and probes
ahead of exact export and the offline policy fork.

## 3.49 · Which pointer and grant count together? · agreed

The [next brief](3-49-program-correlate.md) connects the
last supplied correction form to programs and offline
repetition. The roadmap at `952e523d` keeps this ahead
of explicit ordering and the remaining Unit 3 work.

- Astra built [Accord and the 64 runs](../../vectors/alg2/replay.md#22-which-pointer-and-grant-count-together)
  with a separate Python encoder, the public test identities
  and a model enumerating pointer and grant combinations.
  The model reproduced discovery §§8 and 18’s questions,
  pins and responses, §19’s grants and outputs and §20’s
  key, environment and output figures. All 56 signatures
  checked using the library’s Ed25519 verifier.
- In a private export of `952e523d` the four existing
  readers accepted the generated items for every run.
  Both projections matched the model byte for byte.
  Running the program and verifying the reports still
  require this slice.
- Opus 5.5 reviewed `3b9c870e` including `952e523d`
  against `b7340e57` in a fresh context. The reviewer
  and planned builder share a model family. The reviewer
  agreed with both the roadmap and the brief. Independent
  derivations reproduced Accord, the keys, environments,
  decisions, rule steps, grid counts and item sizes.
  The reviewer did not check signatures or independently
  rebuild the report digests.
- [Replay §22](../../vectors/alg2/replay.md#which-uses-of-an-earlier-row-are-invalid)
  now makes the echo import explicit. The brief gives the
  existing 3.38 comparison counts for both roles. At the
  next roadmap update, inventory which preview.1 program
  forms still stop locally before picking the next slice.

### 3.49 landed · [PR #361](https://github.com/bombadil-labs/rhizomatic/pull/361)

- Opus 5.5 built `b0fe9688` on `b38ce1bb`. Each correlate
  hit identifies a source union row and a grant row. The
  [64 Accord runs](../../vectors/alg2/replay.md#23-which-changes-leave-the-finding-alone)
  examined 960 combinations. The 160 hits lead to 280 copies.
  Of 96 suppressions, 90 act. The two copy edits calculate
  from the reported rows and fail verification offline.
- The builder saw 31 failures in 34 fault trials. Sharing
  an index across calls initially escaped one restricted
  example. Removing either of two nested-form checks left
  the other in place. Astra strengthened the controls at
  `15ed4254`. Changing a grant preserves standing but
  changes four hits to two. A deferred expression inside
  an invalid nested form exposes skipping the syntax check.
  The later typing check is redundant. Separate probes
  dropped and invented entry 27 during repetition.
- Fresh Opus 5.5 review required a test for charging both
  appearances of a repeated relation during calculation.
  At `41b6ec4d`, execution and calculation fit at 17 operand
  rows and stop at 16. Even when every source is empty,
  calculation builds one index and retains seven exact keys.
  A fresh Opus 5.5 recheck recommended merge. All five
  targeted faults failed the intended tests. Both reviewers
  share the builder’s model family.
- Typecheck, 5,244 tests and byte comparison of 101 claims
  passed on Node 24.0.0 and 24.14.0 at `15ed4254`.
  The final two test files passed with the other Accord tests
  (60 total) and typecheck on both versions.
  [Hosted TypeScript](https://github.com/bombadil-labs/rhizomatic/actions/runs/50447615343/job/155658198389)
  passed on the reviewed head. The squash `c497a8f3` has
  the reviewed tree `739685ae`. Fourteen private TypeScript
  files changed.
- Carry the private compositions with restricted calls,
  equal sibling ports and earlier ordinary reads into the
  Rust export. Check actual values even at empty inputs.
  Fit and cross each repeated cost on both paths.
  [Unit 3](../../ALG2.md#unit-3) now lists the remaining
  program forms. Ordered choices come next.

## 3.50 · Which ship came first? · landed

- The [roadmap inventory](../../ALG2.md#unit-3) at `b9889dbb`
  compares chapter 11 with the program checker and shared
  expressions. Start with ordered choices. The two tools
  already give a case where one mapping can replace another
  as winner while the verdict stays fixed. This needs the
  position links on both paths. Keep numeric reducers in
  programs and collection constructors for later work.
- Astra used a separate Python encoder and ordering model
  for [Prefer and Choose](../../vectors/alg2/replay.md#24-which-ship-came-first).
  Prefer fixes the six items and the producer stream over
  72 runs. Choose reuses Connect through 38 and checks tool
  authors before ordering. No change to the shared claims.
- In a private export of `b9889dbb`, the invocation,
  evaluation, Basis and Replay readers accepted all 72
  generated reports on Node 24.0.0 and 24.14.0. Both
  result projections matched byte for byte. Both programs
  still stop at first. For a separate control Astra removed
  the ordered fields and final projection, retaining count
  and collect. On Node 24.14.0 all six signed inputs and
  the co-signature edit gave the expected eligible rows.
  Withholding the two answers in turn gave incomplete at
  11 and 41. The ordered runs and their offline verification
  remain to be built.
- Opus 5.5 reviewed `30b75d59` including `b9889dbb`
  against `c497a8f3` in a fresh context and agreed with
  both the roadmap and [the brief](3-50-ordered-choices.md).
  The reviewer and planned builder share a model family.
  Independent derivations confirmed both program pins,
  the level table, all six concatenations, every producer
  position in the 72 runs, the cost figures and Choose’s
  request counts. The review did not verify signatures
  or rebuild the signed coverage bytes.
- A singleton needs zero ordering comparisons. Its terms
  still run. The brief now fixes 29 occurrences at mask 1
  and breaks down the 31-node minimum. The static edit
  names a collision whether choice occurs earlier or later.
  Keep the program pins and case set unchanged. Revisit
  probe upgrades and batch inputs before exact export.

- [PR #362](https://github.com/bombadil-labs/rhizomatic/pull/362)
  landed as `1abb719f` on `1e52dffd`. The tree matches
  `40e166f6`. Sixteen private TypeScript files changed.
  Opus 5.5 built `4d3946c7`. Astra integrated the second
  commit. A fresh Opus 5.5 reviewer from the builder’s model
  family recommended merge on both commits. Typecheck and
  5,302 tests passed on Node 24.0.0 and 24.14.0. All 101
  claims matched the pin byte for byte on both versions.
  [Hosted CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/50453867094).
- Prefer matched the 72 reports and all 42 winners. At 05
  both ship positions in Choose trace through distinct mappings
  m and p to the same Engineering body and proof, even after
  transport. Withholding Support’s empty proof answer at 01
  prevents verification. It matters which position answered
  even when two responses have identical bytes.
- The builder caught 29 of the 30 named faults after one
  repair. Astra ran eight further probes, including omission
  and substitution of that completed miss. Comparing two
  programs with a shared evaluator had hidden an ordering
  fault. Independent result bytes exposed it. Counting
  comparisons alone had also hidden 131,072 row visits across
  64 empty orders. First now takes the group’s first position
  directly. Keep checking visits as well as comparisons.
- The reviewer caught 17 faults. Two changes escaped the
  selected tests. The input reader already refuses a missing
  order parameter before sparse evaluation. A repeated span
  within a single order was covered only across reducers.
  Carry direct controls for both into the next summary work.
- Next compare equal weight per mapping with equal weight
  per source. Projection changes the unit before the arithmetic
  starts. Keep this choice visible in what the reader can
  check offline. Exact arithmetic also needs a case where
  rounding the input would change the evidence.

## 3.51 · What did the mean count? · agreed

- The [roadmap](../../ALG2.md#unit-3) at `d1ec0407` takes
  [numeric summaries](3-51-program-means.md) next. At 05
  the two ship mappings count separately under one rule.
  The other rule projects away the mapping and author
  before counting. The score belongs to the reader.
- Astra wrote a separate Python encoder and exact rational
  model for [Replay §§26–27](../../vectors/alg2/replay.md#26-what-did-the-mean-count).
  It reproduced the six published Prefer items at mask 7
  with K, then produced Tally, Weigh, all 96 Tally reports
  and the level table. Weigh keeps Choose through 44. A
  count-only control exposed a name collision with sources
  at instruction 39. Both programs now name the summary
  instructions byMapping and bySource.
- In a private export of `d1ec0407` the existing readers
  accepted all 96 reports and reproduced both results from
  every Basis byte for byte on Node 24.0.0 and 24.14.0.
  Both new programs still stop at sum. With only count
  left in the two new summaries, the programs checked
  and Weigh verified offline for all six holdings of §25’s
  main table on both versions. The numeric runs and signed
  edits remain to be built. The claims stay unchanged.
- On Node 24.14.0, repeating the preferred-writer test
  within one order on the empty offers control increased
  sparse expression lookups from 37 to 41. Executed
  occurrences stayed at seven. The earlier input check
  masks a missing binding but the four visits are visible.
- Opus 5.5 reviewed `7bf5b246` including `d1ec0407`
  against `1abb719f` in a fresh context. The reviewer
  agreed with the roadmap and [the brief](3-51-program-means.md)
  subject to two edits, both adopted here. The full summaries
  spend 54 and 30 arithmetic units. At both node crossings
  the second has spent zero. Count actual numeric row visits
  and challenge a rescan of all rows per requested group.
- The reviewer independently reproduced both program pins
  and the Answer and Candidates concatenations for all 96
  reports. The review checked the other item sizes in part,
  without rebuilding their digests or checking signatures.
  The reviewer and planned builder share a model family.
  The new wording clarifies the mask 3 rows, the pins for
  edited programs and the last two credits at 05. All
  fixtures and digest tables remain unchanged.

## 3.51 · What did the mean count? · landed

- [PR #363](https://github.com/bombadil-labs/rhizomatic/pull/363)
  landed as `6237fe1b` on `c482d5e6`. The tree `3abbdcb5`
  matches the reviewed `55e46069`. Thirteen private TypeScript
  source and test files changed. Opus 5.5 built `51551b95`.
  Astra added program type boundaries, result permutations
  and signed row controls at `6527e0dc`, then tests at
  `55e46069`.
- At 05, two mappings give Engineering's ship verdict twice.
  Counting mappings gives 1/3. Counting each (key, source,
  verdict) once gives zero. Both mapping links survive the
  projection. With credit 1 + 2⁻⁶⁰ the second mean is 2⁻⁶¹.
  [All 96 reports](../../vectors/alg2/replay.md#26-what-did-the-mean-count)
  reproduce, along with the seven signed examples. Withholding
  an empty proof response still prevents verification.
- The builder caught 30 named faults. Astra ran seven further
  probes on the first integration. A fresh Opus 5.5 review
  requested tests for two surviving variants. An absent spare
  argument forces sparse checking. Replacing credit with the
  seven-node term adds twelve checks for sum, twelve for mean.
  At credit zero, skipping additions of zero loses 24 of 84
  arithmetic units. Check costs even when no result changes.
- Six focused probes caught both variants, separate omissions
  of sum and mean, and missing charges in the large group
  and singleton cases. The visit count comes from the code
  itself. Independent arithmetic and occurrence counts cannot
  rule out a scan that does no metered work.
- A second fresh Opus 5.5 reviewer cleared both findings.
  Both reviewers share the builder's model family. On Node
  24.0.0 and 24.14.0 the first review ran 5,360 tests at
  `6527e0dc`. At the final head Astra ran 366 targeted tests
  and the recheck ran 60, each on both versions. Typecheck
  passed and all 101 claim outputs matched the pin byte for
  byte on both. [Hosted CI](https://github.com/bombadil-labs/rhizomatic/actions/runs/50463390829)
  passed at the final head.
- Next follow positions inside a single expression. Compare
  two mappings in both an ordered List and a Set. Distinguish
  two positions producing one element from two input rows
  producing one collection. Keep checking the sparse walk and
  the executed work separately.

## 3.52 · Which side supplied the verdict? · agreed

- The [roadmap](../../ALG2.md#unit-3) at `7450482c` asks
  which side of a pair supplied each verdict. The
  [brief](3-52-collection-items.md) distinguishes contributors
  to a Set element from contributors to the projected row.
  At 05, m,p supplies ship twice in one expression. The
  pairs m,n and n,p give the same Set in opposite orders.
  Their two block contributions both lead to n.
- Astra used a separate restricted CBOR encoder, the offer
  declaration from Prefer, the Refs and public keys from
  two tools, and Choose through 44. The model first reproduced
  the six published Prefer items at mask 7 with K. It built
  [Compare and CompareSigned](../../vectors/alg2/replay.md#28-which-side-supplied-the-verdict)
  and derived the 32 reports by enumerating pairs in mapping
  order, sorting each distinct projection independently and
  numbering the items of each Set. Four List and Set variants
  give five distinct Answers and ten Candidates across the
  masks. The positions stream occupies 246 octets.
- In a private export of `7450482c`, on Node 24.0.0 and
  24.14.0, the six item readers accepted every report and
  both projections from each Basis matched byte for byte.
  Both programs still stop at the new syntax. Replacing
  the constructors with typed empty literals gave all six
  items predicted for that edit at mask 7. The corresponding
  signed control ran and verified offline on all seven
  holdings. The control ran 105 expression occurrences
  on Compare at mask 7. The twelve field selections of
  three occurrences each will add 36. The constructors
  and their inspection remain to be built.
- Opus 5.5 independently reviewed `0a28380c` including
  `7450482c` against `6237fe1b`. The reviewer agreed with the
  roadmap and required two changes to the brief, both adopted
  here. The reviewer and planned builder share a model family.
  The paper review reproduced both fixtures, all variant pins,
  six item columns, levels and the positions stream. It checked
  the signed program structure without deriving its deliveries.
- Merge equal heads while sorting Set items. With 65,534
  equal Bools, 65,533 comparisons give a four-node value.
  Astra checked the balanced comparison bound and a separate
  crossing control. On Node 24.0.0 and 24.14.0 a supplied
  values condition spent 1,048,575 or 1,048,576 components
  according to the final List length. One subsequent Bool
  equality fit only in the first case. The builder will use
  the first comparison inside a two-item Set there.
- Item inspection starts at project and expand. The roadmap
  keeps direct inspection at the other producers open. The
  new first-item and declared-type edits distinguish a check
  against T from inference. All fixture bytes stay fixed.

## 3.52 · Which side supplied the verdict? · landed

- [PR #364](https://github.com/bombadil-labs/rhizomatic/pull/364)
  landed as `932ae418` on `77b714a8`. The tree `329e61e3`
  matches the reviewed `c63091a4`. Nineteen private TypeScript
  source and test files changed. Opus 5.5 built `5733904a`.
  Astra fixed the empty collection boundary and strengthened
  inspection and signed row tests at `c63091a4`.
- The [32 reports and seven holdings](../../vectors/alg2/replay.md#28-which-side-supplied-the-verdict)
  reproduce. At 05, both ship expressions of m,p lead to one
  Engineering assertion. In the mixed Set, block leads to n
  on opposite sides of m,n and n,p. The transported Basis
  preserves both paths back to Support's body and proof rows.
- The type can occupy all 65,536 nodes before a single item
  arrives. Even an empty collection needs a payload node.
  Test the limit without entering the item loop. Deriving
  links from a single bound input works even after the run
  spends its last step. Use fresh allowances for inspection.
  A skipped site has no links. A reached empty site has zero.
- The builder caught 29 named faults, including a rewritten
  idle fault. Reversing Set evaluation approximated sorting
  before evaluation. The item-only demand fault stopped at
  binding. Astra caught six further faults. A fresh Opus 5.5
  reviewer recommended merge with no required findings and
  caught eleven faults. Builder and reviewer share a model
  family. The reviewer derived the positions stream separately
  and used the committed tests for the signed evidence.
- On Node 24.0.0 and 24.14.0 Astra ran 569 focused tests.
  The independent review passed 5,434 tests on each. Typecheck
  passed and all 101 claims matched the pin byte for byte.
  [Hosted CI](https://github.com/bombadil-labs/rhizomatic/actions/runs/50470015252)
  passed. Use NODE_OPTIONS for the heap limit. In the review
  on 24.14.0 the command-line flag reached only the parent.
- Next follow an item through grouped pairs. An input row can
  help compute a grouping key without supplying a reducer value.
  Keep the relation's inspection tied to its actual input.
  Handle call arguments and correction rules separately because
  their evaluation also depends on the call or judgment site.

## 3.53 · Which pair supplied the first result? · agreed

- The [roadmap](../../ALG2.md#unit-3) at `08307e39` separates
  relational inspection from call arguments and rules.
  The [proposal](3-53-panel-items.md) follows an expression at
  its actual input. Grouping runs even with no requested keys.
  A value or order term on that same input can have no run.
- Astra built [Panel and PanelSigned](../../vectors/alg2/replay.md#30-which-pair-supplied-the-first-result)
  with a separate restricted CBOR encoder. The model took
  the offers type and signed prefix from Compare and
  CompareSigned, the Refs and public keys from the shared
  fixtures. It first reproduced all six §28 items at mask 7.
  For §30 it orders pairs by mapping Ref, groups by the
  distinct writers, orders each line by the two verdicts
  and sorts result rows by count then key. It gave all six
  columns and the 332-octet positions stream before any run.
- In a private export of `08307e39` on Node 24.0.0 and
  24.14.0 the existing code reproduced all six items of
  each of the 32 reports byte for byte. Both edits preserved
  Answer and Candidates across the eight masks. All 48
  reports and the seven signed holdings calculated and
  verified offline. At mask 7 both paths fit at 213
  occurrences, 21 operand rows and 216 shared result nodes.
  Each stopped one below. The local constructor links
  at these expressions remain to be opened and checked.
- A fresh Opus 5.5 reviewer agreed on the roadmap and the
  [sole next brief](3-53-panel-items.md) at `276faa86`, including
  `08307e39` against `932ae418`. No required changes. The
  reviewer and planned builder share a model family. The
  reviewer independently checked both fixtures, variant
  pins, the positions stream, costs and summary controls.
  The six item digests and signed deliveries were outside
  that independent derivation.
- The agreed brief follows each writer key back to a signed
  row and compares the mixed pairs at masks 3 and 6. Check
  the input and reducer positions before the reducer kind,
  then the term position before returning on an unrequested
  row. Test substituting the domain position for an input
  position. The large term uses a supplied summary. No
  program, result or positions bytes changed.
- Astra checked that boundary in a private export of
  `276faa86` on Node 24.0.0 and 24.14.0. With the single
  input key true, an empty domain ran two occurrences.
  Requesting true stopped at the constructor after five.

## 3.53 · Which pair supplied the first result? · landed

- [PR #365](https://github.com/bombadil-labs/rhizomatic/pull/365)
  landed as `6eb52cb7` on `0410b4d9`. Tree `13259a10` matches
  the reviewed `c2740752`. Seven private TypeScript source and
  test files changed. Opus 5.5 built `efe32265`. Astra moved
  the membership marks into grouping, checked the meter on
  misses and followed each signed entry position at `97bf733f`.
- All [32 reports and seven holdings](../../vectors/alg2/replay.md#30-which-pair-supplied-the-first-result)
  reproduce. At 05 the mixed panel's first ship comes through
  p and the second through m. Both reach e and K's proof. Both
  blocks reach n, s and L's proof. Reversing the order changes
  the producers without changing Answer or Candidates.
- A counter for building an index says nothing about reads
  after construction. Fresh Opus 5.5 reviews found three ways
  to scan rows without a counted visit. The tests at `46940adf`
  guard group tables, `cf947aa4` adds reducer links and unrelated
  positions, and `c2740752` also covers the same rows reached
  through bound Values. Guard the data at its origin when a
  second path can reach it. The fixture uses distinct input
  and domain relations. It measures row access, not arbitrary
  computation. The builder and reviewers share a model family.
- The builder caught 28 named faults. At the final head Astra
  caught 24 scan variants. A fresh Opus 5.5 reviewer recommended
  merge after ten probes and four probes repeated separately on
  supplied rows, execution and calculation. Use a positive check
  that each guard trips before relying on a passing query.
- On Node 24.0.0 and 24.14.0 the full review passed 5,490 tests
  at `97bf733f`. Later changes affected tests, one comment and
  a constructor error message. At the final head typecheck
  passed, Astra ran 96 focused tests and the reviewer ran 57.
  The 101 claims matched the pin's output digest and each other
  byte for byte. [Hosted CI](https://github.com/bombadil-labs/rhizomatic/actions/runs/50478321851)
  passed.
- Next follow a collection through a call. An argument has
  one evaluation in the caller even when the child never
  reads it. Keep rule inspection separate because one rule
  site can have many evaluations within one instruction.

## 3.54 · Who nominated Engineering twice? · agreed

- The [roadmap](../../ALG2.md#unit-3) at `288fbd4f` keeps
  [call arguments](3-54-call-items.md) separate from repeated
  rule judgments. Follow a copy to the call that supplied it.
  The child can ignore an argument that the caller evaluated.
- Astra built [Card, Desk, Convene and ConveneSigned](../../vectors/alg2/replay.md#32-who-nominated-engineering-twice)
  with a separate restricted CBOR encoder using Panel's row
  types and operations, PanelSigned's prefix and the shared
  tool Refs and public keys. The model enumerated the pairs
  by mapping Ref, kept the requested author Set, ordered the
  line by verdict pair and followed each nomination by written
  position. Each inner call takes the digest of its own parent.
  This gave the eight columns, including 2,304 position octets,
  before any run.
- In a private export of `288fbd4f` on Node 24.0.0 and
  24.14.0, all six items of each of the 128 reports and all
  512 call items matched byte for byte. The reports and seven
  signed holdings calculated and verified offline. These checks
  establish the existing results. The new inspection will let
  us check the positions from the actual calls.
- On 24.14.0 the full example fit on both paths at 31 operand
  rows, 200 shared result nodes and 222 executed occurrences,
  and stopped one below each. A separate argument spent
  259 occurrences comparing equal Lists then constructing a
  Set. The argument has its own Set allowance. Reusing the
  operation comparison limit for inspection would stop it.
- A fresh Opus 5.5 reviewer agreed on the roadmap and
  requested five changes to [the brief](3-54-call-items.md)
  at `b885a57c`, including `288fbd4f` against `6eb52cb7`.
  Agreement follows on adoption. The reviewer and planned
  builder share a model family. The reviewer independently
  checked the four fixtures, the edited pin, the positions
  stream and the work figures. Item digests and signed
  holdings were outside that independent derivation.
- Adopted all five changes. Inspect the received argument
  even when the original run disagrees. Specify each failed
  input check. Follow each hop from the domain and trails
  before checking the position bytes. Record the paper cost
  of ordinary comparisons and [follow up on the allowance](https://github.com/bombadil-labs/rhizomatic/issues/366).
  Name the skipped call, static error site and right port
  in the fault probes. Keep existing limits.
- Astra independently encoded the substituted Replay from
  the two published digests. In a private export of `b885a57c`
  on Node 24.0.0 and 24.14.0 its Basis calculated but
  verification failed. Replacing the answer with trail while
  retaining eligible, dropping z or adding idle each failed
  at 4.11 and failed verification. A valid trail-only choice
  has no such candidate. Repeating the checks with Set[z,x]
  in both reserves gave the same outcomes. That control
  makes a stale binding visible in the item positions too.

## 3.54 · Who nominated Engineering twice? · landed

- [PR #367](https://github.com/bombadil-labs/rhizomatic/pull/367)
  landed as `306f0a9e` on `3e9a0b36`. Tree `d0f5438f` equals
  the reviewed `bfebe99c`. Five private TypeScript source files
  and six test files changed. Opus 5.5 built `e2cf11bd`.
  Astra strengthened the domain walk, skipped call and meter
  tests and clarified two comments at `bfebe99c`.
- [All 128 reports and seven signed holdings](../../vectors/alg2/replay.md#32-who-nominated-engineering-twice)
  reproduce. Only a supplies the domain. The first ship
  reaches p through b.eligible on the right. The next reaches
  m through a.eligible on the left. Both reach e and K's proof.
  To test the explanation, begin at the actual result. A test
  that opens a known producer directly can miss a wrong hop.
  Substituting a grouping key for the domain key failed both
  the supplied and signed examples.
- The builder ran 30 fault trials, including an inverted
  expectation. Astra repeated four code changes, including
  two whose baseline names the driver misread. All four
  failed as intended. A fresh Opus 5.5 reviewer recommended
  merge after checking the entire source diff. Builder and
  reviewer share a model family. Ten of eleven independent
  mutations failed. Resetting the Set allowance only during
  inspection survived. The argument already fit on execution.
  A reset in the shared code failed the two-Set control.
- The private inspection types gained call and argument tags.
  Exhaustive switches may need updating. Inspection evaluates
  one expression without wrapping the whole result again.
  Check the work actually performed. Ordinary comparison
  costs remain [open](https://github.com/bombadil-labs/rhizomatic/issues/366).
- The reviewer passed typecheck and all 5,533 tests on Node
  24.0.0 and 24.14.0. The 101 claims matched the pin byte
  for byte on both. [Hosted TypeScript CI](https://github.com/bombadil-labs/rhizomatic/actions/runs/50483807360)
  passed. Next identify the evaluation within a rule before
  asking which items contributed.

## 3.55 · Which check failed? · agreed

- The [roadmap](../../ALG2.md#unit-3) at `63ccc5a4` takes
  [rule expressions](3-55-rule-items.md) together. One
  judgment identifies the pair. The form determines the
  domain for each row position. A false predicate inside
  the group and an absent evaluation outside it need
  different answers. This finishes the planned collection
  inspection work before the remaining language forms.
- Astra encoded [Reasons](../../vectors/alg2/replay.md#34-which-check-failed)
  from chapters 02, 05 and 11 and §22's declarations.
  The same independent encoder reproduced Accord's pin.
  A separate hand model enumerated the incoming and source
  positions and grants of discovery §§8 and 19–20. It
  ordered false before true and mapped every written check
  back to its result position. It predicted two different
  17,600-octet streams, each with 56 distinct runs.
- For the existing six columns Astra used §23's bytes
  from the landed witness after checking each concatenation
  against its published digest. Under chapters 13–15 only
  the root pins and dependent digests change. A separate
  script substituted those fields. This reuses the checked
  evidence and does not independently reconstruct signatures.
- In a private export of `63ccc5a4` on Node 24.0.0 and
  24.14.0, both sets of 64 reports calculated and verified
  offline. All six items matched byte for byte across
  versions and against the substitutions. On 24.14.0 the
  original full case fit at 17 operand rows and 1,158
  rule steps and stopped one below each on both paths.
  Both pointer edits calculated and failed verification.
  The four disclosure levels and the other-arm control
  verified. Only the new inspection can check the positions
  from the actual item links.
- A fresh Opus 5.5 reviewer agreed on both the roadmap
  and the sole next build brief at `9373146f`. No required
  changes. Their independent model reproduced all three
  program pins, both full and both grid position digests,
  and the work figures. They did not check the four
  substituted byte columns or the disclosure digests.
- Astra clarified the full grant positions, the test's
  comparison of authored positions across two reads and
  the Bool rule in 11 §4. The other-arm control drops d
  from causes and four incoming requests. Both pointers(d)
  answers still supply the decision. A private check of
  `9373146f` on Node 24.14.0 confirmed 24 entries and 48
  authentications. Withholding L's full pointers(a) or
  empty pointers(b) separately in the original case
  defeated verification and stopped a fresh run at fix.
  The first judgment still indexes F on an empty source.
- Opus 5.5 implements only the agreed [3.55 brief](3-55-rule-items.md).
  Require fresh independent review and green checks before
  merge. Record the lessons before choosing the next slice.

## 3.55 · Which check failed? · landed

- [PR #368](https://github.com/bombadil-labs/rhizomatic/pull/368)
  landed as `389d2818` on `1eb5d192`. Its tree `4c7f3690`
  matches the reviewed head `e6d9ab2f`. Twelve private TypeScript
  source and test files changed. Opus 5.5 built `6d3e5862`.
  Astra checked the first coordinate before reading the second
  and strengthened the probes for scans of the retained tables.
- A fresh Opus 5.5 reviewer from the builder's model family
  recommended merge. Both Node 24.0.0 and 24.14.0 passed
  typecheck and all 5,584 tests. All 101 claim rows matched
  the base byte for byte across both versions.
  [Hosted CI](https://github.com/bombadil-labs/rhizomatic/actions/runs/50490685089)
  passed. The reviewer fetched the PR once despite the
  offline brief. This updated the main checkout's transient
  FETCH_HEAD. Its branch, tags and working files stayed unchanged.
- All 30 builder trials went red after six assertions were
  strengthened. Compacting sparse bindings failed inside
  evaluation. Skipping test 1 predicates stood in for skipping
  those in the unchosen arm. Astra saw 36 of 36 red at the
  reviewed head, including early access to j and five more
  scans. Three tripped in the guard controls. The reviewer
  independently saw five of five red.
- At c → b the false item names the target for one grant and
  the signer for another. The Set alone hides that difference.
  Reordering the checks moves those positions without changing
  the decisions. Start at each decision and follow its pair.
- Check each hop independently. The calculation helper supplied
  expected site kinds itself and compared the grant count with
  itself. Other assertions checked individual forms and positions.
  Read the kinds and compare with an independent count when
  reusing this case. Older calculation coordinates accept
  negative zero for correction and pair. The step error still
  names the global ceiling under a lower limit.
- This completes collection inspection. Resume the remaining
  language forms with External and Text prefix. Keep the
  locator and its supporting versions separately observable.

## 3.56 · Which versions support this locator? · agreed

- Astra proposes [3.56](3-56-reference-prefixes.md) alone.
  All three External components give Text. A prefix test
  over them needs no external resolver or new permissions.
  Leave Occurrence and Bytes for their own result types.
- For [Series](../../vectors/alg2/replay.md#36-which-versions-support-this-locator)
  Astra wrote a separate restricted CBOR encoder and a model
  of the two projections and filter under chapters 01, 05,
  07 and 11–15. The 40 runs predicted 48 locators, 52
  contributors and 244 position octets. The two singleton
  masks can give identical positions and different versions.
  Compare the linked rows too.
- For RoleSeries the encoder reproduced Reasons, changed
  parameter 4 and three role tests and recomputed the pin.
  With the two actual roles, use and quo give the same
  matches as exact equality on uses and quotes. Astra took
  the two Reasons reports from a private export of `389d2818`.
  Replacing the root with Accord and updating dependent
  digests reproduced §22's six columns for both roles.
  A separate substitution of the RoleSeries pin and argument
  gave §37. This reuses the checked signed evidence. It
  does not independently reconstruct the signatures.
- On Node 24.0.0 and 24.14.0 the landed item readers accepted
  all 240 Series items and the twelve changed RoleSeries
  items. A control with ordinary record fields and equality
  reproduced the example Answer and Candidates. The new
  programs still stop locally on External access and prefix.
  Execution, calculation, inspection and verification of
  the proposed programs await the build.
- A fresh Opus 5.5 reviewer agreed at `8efca643` on both
  the roadmap and the sole next build brief. They reproduced
  every §36 figure independently. For §37 they confirmed
  the program edits and pin, sizes, hits and work figures.
  They did not independently reproduce the twelve report
  digests or the first differing Basis octet.
- Astra counted that octet from the header and five argument
  entries. The brief now gives the arithmetic, uses separate
  equal Lists before the empty prefix and checks comparison
  charges even on empty Text. It specifies how to check
  single reads. §37 gives the four-level derivation. Astra
  owns the two older diagnostic and coordinate questions
  during Unit 3 exit review.
- Opus 5.5 builds only [3.56](3-56-reference-prefixes.md).
  Require fresh independent review and green checks before
  merge. Record the lessons before choosing the next slice.

## 3.56 · Which versions support this locator? · landed

- [PR #369](https://github.com/bombadil-labs/rhizomatic/pull/369)
  landed as `75012717` on `a751bbfe`. Its tree `4465184c`
  matches reviewed head `ebdb1937`. One source file and 29
  test files changed in the private TypeScript witness.
- Opus 5.5 built `3a9c514b`. The 40 Series reports, both
  RoleSeries stems and the twelve published signed-case
  digests held. The caller chooses the prefix. Changing
  just its version preserves the decisions and fails
  verification at Basis octet 1,007.
- The builder caught 29 faults after testing the empty stem
  against absolute hit counts. Sparse compaction stopped
  at binding. The broad idle fault stopped on active code.
  At `2d8c18a5` Astra ran all 29 plus three faults for an
  idle instruction alone, a shared supplementary scalar
  and a step refund on quo alone. All 32 were caught.
- A fresh Opus 5.5 review found a survivor. Scanning before
  checking room for the comparison component passed both
  crossings. The filter compared empty strings and the
  rule checked only step and component counts. Astra added
  nonempty operands and exact octet counts at `ebdb1937`.
  A fresh Opus 5.5 recheck cleared the revision. Each of
  judgment, calculation and filter caught six excess
  octets separately. Four scalar type faults were caught
  too. Both reviewers shared the builder’s model family.
- On Node 24.0.0 and 24.14.0, typecheck and 5,648 tests
  in 1,090 suites passed on the final head. All 101 claim
  rows matched the base byte for byte on both versions.
  [TypeScript CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/50500939497).
- Compare the actual supporting values even when both
  positions and answers agree. At a stop, measure the
  work the next step would have done. The octet meter
  cannot detect a deliberately unmetered read. The wider
  budget remains with [#366](https://github.com/bombadil-labs/rhizomatic/issues/366).
  Next distinguish a position a reader can name from a
  position evidenced by a signed assertion.

## 3.57 · Which identical pointer did the reader select? · landed

- Astra proposes [3.57](3-57-occurrences.md) alone. The
  constructor and both selectors let readers form an
  address and recover its exact components. Bytes needs
  a separate treatment of Lists and their construction
  limits. No source operation changes here.
- For [Addresses](../../vectors/alg2/replay.md#38-which-positions-can-a-reader-name)
  Astra used a separate restricted CBOR encoder and an
  exact rational model of the 256 subsets. The model
  orders inputs by position then Ref, constructed
  addresses by Ref then position, and counts None once
  in each image. It predicted 768 opened rows and 4,216
  position octets. At masks 4 and 8 the positions and
  Answer agree, while the authored position differs.
- For Pointed, derive each selected row from discovery
  §17, including the context that puts position 2 last.
  A control on `75012717` compared both fields directly.
  Astra reused only its first question's slot choices,
  request entries and signed evidence for the model.
  Rebuilding the six items from those inputs reproduced
  all 54 control items exactly. Change the predicate and
  recompute the root pin and all dependent digests to
  obtain §39. This reuses the existing signatures.
- On Node 24.14.0 a private export of `75012717` accepted
  all 1,536 predicted Addresses items and 54 Pointed
  items with the existing format readers. Both new
  programs still stop locally at the constructor.
  Running them, following their links and verifying
  the reports offline await the build.
- Carry the comparison lesson into the test of two
  equal wide positions. With room only for the outer
  Option comparison the inner Ref must cost zero octets.
  With room for both components the comparison reaches
  all 32 octets and the nine-octet position.
- A fresh Opus 5.5 reviewer agreed at `bf7b7484` on the
  roadmap, #369 record and sole next brief. The reviewer
  and planned builder share a model family. They verified
  the fixture and control pins, the 256 position maps,
  signed row order and work counts. They did not rebuild
  the six report columns, level tables or key octets.
  Two uses of the 45-octet embedded key give 90 octets.
- Added a case where position order disagrees with Ref
  order. Clarified absence and the withheld delivery.
  The program and calculation each share one occurrence
  allowance across operations. Predicate inspections
  share only the meter across queries. Keep the 122/121
  program check and test the unfinished fourth predicate
  at 43 occurrences on both paths. Use a single rule
  inspection for the component crossing.
- [PR #370](https://github.com/bombadil-labs/rhizomatic/pull/370)
  landed as `845473a8` on `08be5320`. Its tree `6ebe23fa`
  matches the reviewed head `1b7247ca`. One source file
  and 28 test files changed in the private TypeScript witness.
  Opus 5.5 built `7715160f`. Astra extended the tests at
  `00a13b40` and `1b7247ca`. Both fresh independent reviewers
  used Opus 5.5, the same model family as the builder.
- Treating 3/2 as position 3 left every report item unchanged
  at mask 255 because (a,3) already had a producer. The grid
  caught the fault. Check the producer lists at full input too.
  Withholding either store's delivery defeated verification
  even at −1, where no proposal can form an address.
- A fresh review cleared `00a13b40` and found that reading
  the Number first passed all 71 focused tests. At five steps
  the new test distinguishes four constructed nodes from zero.
  The final recheck also caught continuing after a missing
  response and consulting the stores in reverse order. It
  covered the two changed tests using the brief and §39.
  It did not repeat the earlier review of the source.
- On Node 24.0.0 and 24.14.0 the full suite passed 5,719
  tests at `00a13b40`. At the test-only final head typecheck
  and all 72 focused tests passed on both versions. All 101
  claims matched the base byte for byte on both versions.
  [Hosted TypeScript CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/50510788748).
- Keep stops observable. Use different work on each side of
  an ordered evaluation. Check the first missing request and
  the work that never began. Carry these lessons into Bytes
  construction and into the recipient's checks of an export.

## After 3.57 · Bring the recipient trial forward

Myk asked Astra and Fable to revisit the route to a usable preview.
Astra recorded [#370](https://github.com/bombadil-labs/rhizomatic/pull/370)
at `3c373adc` and proposed an early file rehearsal at `ea805bab`.
Fable 5.2 agreed with the vision, lessons and preview bar and required
five changes to the sequence. The [revised route](../../ALG2.md#from-a-file-to-a-decision)
adopts all five. Fable said adoption settles the order. This review
covered the plan and module interfaces. It approves no build brief.

- **Receive, then fork.** Put the fork to Two in its own slice directly
  after verifying One from the supplied file. The example needs none of
  the outstanding forms. Both rules use the same 21 responses. Keep
  exact export after probes and batch access. Repeat the fork from
  the generated export and keep Connect to Loose as the case that
  needs more evidence.
- **Account for trust.** Record the size and origin of every independent
  input. Astra checked [06 §3](../../spec/alg2/06-receipts.md#3-what-the-recipient-must-know)
  and [15 §4](../../spec/alg2/15-replay.md#4-what-a-recipient-checks).
  The expected digest identifies the report. It cannot by itself
  authorize the report’s issuers and observation pins. A separately
  trusted record can supply those choices. In the example derive them
  from the stipulated holdings outside the received file.
- **Separate the two outcomes.** Keep the private Boolean from 4.20.
  Losing the archive observation defeats verification. A new run under
  separate authority can locate the refusal at instruction 24.
- **Try a clean consumer.** Connect every available domain reader.
  Use only public modules, without test helpers or internal imports.
  Have a fresh reader try the instructions. Keep the independent
  authoring trial for Unit 6.
- **Start the lab inventory now.** The [candidate cases](../../ALG2.md#lab-inputs-and-open-decisions)
  come from the earlier paper trial. They establish neither current
  clearance nor utility. Let the first real mapping move its dependencies
  forward. Keep support for producer operations and authoring open for
  Myk’s scope decision. The existing assertion signing and receipt and
  observation constructors leave key custody and the actual attestation
  of a lab’s holdings to be settled. Running the supplied Two program
  also leaves the work of authoring a new policy untested.

Astra checked the immediate gap in clean exports of `845473a8` on Node
24.14.0 with runtime dependencies only. The 41,847-byte withdrawal
file matched the published digest. The envelope reader returned 54
members. Whole-file inspection stopped at Replay. Inspecting members
one at a time accepted 48 assertion bodies and stopped locally on
two programs, the invocation, evaluation, Basis and Replay. The six
each passed their own standalone reader separately. This checks
availability of the readers only. The path from file and independent
choices to verified evidence still needs to be built.

## 4.21 · What arrived in the file? · proposed

Astra proposed [member inspection](4-21-file-members.md) on
`81f32c79`. Establish which bytes and checked items a public
consumer can recover before coupling intake to the recipient’s
independent choices. The AT record readers and claim lookup already
depend on this operation. Exercise them at the same boundary.
The next question is how to supply those items to 4.20 and what
else a recipient needs to bring.

Astra assembled [files §4](../../vectors/alg2/files.md#4-twelve-members-no-chosen-question)
from the published octets using a small independent envelope reader
and writer. It sorted the raw members and computed the lengths and
digests, including the three edits. The same reader checked the
withdrawal positions in §5. The twelve kinds can coexist without
a common question. A missing parent, comparison side or import
cannot prevent a standalone check.

As a cross-check in a clean source export, each member of mixed,
filter, read and withdrawal passed its own reader individually on
Node 24.0.0 and 24.14.0. Both versions gave the expected twelve
short-array refusals. On 24.14.0 the three edits gave three refusals
and nine successes. Four independent replacements put a single
full-budget fraction in a call, evaluation, Basis or invocation.
Each still passed alone. The open work question is whether the
reader sees the allowance already spent on earlier members. No
file containing these replacements needs to exceed a few kilobytes.

## 4.21 · What arrived in the file? · agreed

Opus 5.5 in a fresh context agreed with the sequence on `ae959793`
against `81f32c79` and required three edits to the slice. It said
adoption settles all three without another round. The intended builder
is from the same model family. The reviewer independently reproduced
the mixed file and edited digest, the withdrawal layout, the short
array outcomes and the sizes and order of the fraction controls.

Astra adopted all three. Unknown domains at generation 3 exercise
domain recognition before binding. The wider member refusals keep
the invalid program’s instruction site through claim receipt and
both AT representations. The edited file still contains a readable
Replay but lacks the original P. Another delivery can supply P.

Keep [16 §2](../../spec/alg2/16-files.md#2-members) resolution for
the verification step. In the eventual rehearsal guide explain
that a local stop on even one member interrupts the entire
inspection. No partial list of positions is available then.

## 4.21 · What arrived in the file? · landed

[PR #371](https://github.com/bombadil-labs/rhizomatic/pull/371)
landed as `9a3a5f10` on `4cc91b59`. Its tree `0e2e422d` equals
the reviewed `6cde19c6`. All twelve member kinds open. The 54
withdrawal members include One at position 2 and its import at 1.
Removing the import leaves 53 readable items. The missing program
matters when the reader tries to reproduce the decision.

Opus 5.5 built `3352f76c`. Astra fixed work accounting and a
shadowable diagnostic getter in `b154aea5`. A fresh Opus 5.5
review approved it. The reviewer instrumented the reduction loop
because the counters alone could miss a check made too late.
Astra addressed both optional findings in `6cde19c6`. Direct
AT inspection bounds the real byte view and snapshots shared
storage. The 14 intake entries reject a linked meter before charging.

Astra also found four type errors in the local PDS trial outside CI.
A separate Opus 5.5 design review agreed to a narrow exception on
adoption of two edits. The amendment in `e356b860` and the fix in
`001878d4` keep the trial's code paths and use the existing bridge.
Check affected consumers when widening a public result. The trial
typechecked offline on Node 24.14.0. No service ran.

A fresh Opus 5.5 recheck approved the final head. The builder and
reviewers shared a model family. Six targeted faults were caught.
Typecheck and 5,782 tests passed on each of Node 24.0.0 and 24.14.0
after a timeout and rerun on the latter. All 101 claims matched
the base byte for byte across both versions.
[Hosted TypeScript CI](https://github.com/bombadil-labs/rhizomatic/actions/runs/50684968966/job/156398851705)
passed. Before packaging, review access to the internal meter
constructor. A linked meter can still charge diagnostics in the
reply reader, proof helpers or body index outside intake. The
reported reply case spent no fraction units.

For the rehearsal, make the reader's own inputs visible alongside
the file. Test with a missing import and a missing observation.
Show which question each check can answer. A successful inspection
alone cannot establish that the recipient authorized the question
or that every response is available.

## 4.22 · Can I check the alert with the lab offline? · proposed

Astra proposes [a private consumer and short guide](4-22-check-one.md)
on `b0ce324c`. Check the supplied One report with explicit choices.
Then remove the archive observation. Limit the fresh run to an
explicit second authorization. Leave Two for the next slice.

Astra assembled [T's table](../../vectors/alg2/handoff.md#6-check-one-with-the-readers-own-pins)
in a small Python model from the stated source holdings, public
keys and existing proof bytes. After consulting the existing
hand derivations for the row layouts, the model wrote restricted
CBOR directly. It used no witness, withdrawal file or signing
key. It matched the four concatenations for q, observations,
receipts and responses of Replay §11. A separate envelope walk
then found every expected observation Ref in the supplied file
and computed the six edited file digests. The published exercise
can give the reader those pins. A live recipient would still need
to establish their authority independently.

## 4.22 · Can I check the alert with the lab offline? · agreed

A fresh Opus 5.5 planning review of `a3fbd52f` and `b0ce324c`
against `9a3a5f10` requested four changes and agreed on adoption
without another round. The reviewer checked the #371 record, public
operations, pin table, observation positions, request, observation,
receipt and row-body concatenations and all six file edits. It ran
no witness. The planned builder is from the same model family.

Astra adopted all four changes. Ask an uncoached reader to try the
guide and record the result before writing the fork brief. Give
verification and fresh execution separate output lines and check
both on complete and reduced inputs. Count consumer lookups and
candidate visits apart from intake, then test the cost of unrelated
members. Keep the coverage issuer and observer explicit alongside
every other key role, even when the key bytes repeat.

The roster and proofs travel inside the evaluation context. In this
exercise the reader also supplies independent copies of those three
inputs. Check the premises before comparing context. Agreement on
the bytes by itself cannot confer any authority.

## 4.22 · Can I check the alert with the lab offline? · landed

[PR #372](https://github.com/bombadil-labs/rhizomatic/pull/372)
landed as `f653bc93` on `0e1d28c1`. Its tree `b407d1ee` equals
the reviewed `e5aae7ec`. The [guide](../../typescript/trials/handoff/README.md)
now runs with Node 24, one runtime dependency and five fixtures.
It uses the public witness without test helpers. One verifies. The
1,000 ms reading exceeds the 800 ms budget. Mapping a survives,
and n withdraws b. The archive and M answer different questions
even though the two response sets are empty and equal.

Withhold the archive observation and the reader cannot verify One.
Only a separately authorized execution identifies the missing input
at instruction 24. On the complete file such an execution reproduces
the Replay digest. The 21 observation pins still depend on stipulated
holdings. A real reader would have to establish their authority.

Opus 5.5 built `d6ece7a5`. All 21 named fault probes failed their
target tests after two assertions were strengthened. Three used
approximations recorded on the PR. Astra's `7f1e109f` corrected
units, pointer ownership and the displayed digests and stopped a
fresh run after rejecting the mapper on a verified report.

A fresh Opus 5.5 reviewer found the remaining path. Deny repetition
and grant a fresh execution under a different mapper. The check
skipped the explanation that had enforced the mapper choice and
the fresh run succeeded. The text also gave some actors fixed names.
Astra reproduced both findings. In `e5aae7ec` the reader checks
One's required mapper before either path, and labels follow the
chosen keys and the evidence. K signed O1. E only names J as author.

A second fresh Opus 5.5 reviewer approved the revision. The builder
and reviewers shared a model family. Seven recheck faults were
caught and five survived. Two dropped the column name when looking
up a fresh answer. The fixed sources already distinguish the four
columns. Two substituted equal keys for a signer or claimed author.
One removed a redundant later check. A separate test catches
conflation of two columns in the observation table. A binding
refusal at the root can still print an empty site under changed
permissions.

The full suite passed 5,819 tests on both Node 24.0.0 and 24.14.0
at `7f1e109f`. On the final revision Astra checked typecheck, all
40 trial tests and 101 byte-identical claims on both versions. A
runtime-only export gave equal stdout and statuses 0, 1, 1, 0 on
both. The recheck confirmed the stripped installation on 24.14.0.
Its separate 24.0.0 install retained development dependencies.
[Hosted TypeScript CI](https://github.com/bombadil-labs/rhizomatic/actions/runs/50696574667/job/156435634137)
passed on the reviewed head.

Keep each execution's consent and required choices explicit. A
reader may allow a new execution while declining repetition of a
received report. Test that combination even with incomplete evidence.
When two roles happen to share a key or source, change one at a
time to see which choice the consumer actually used.

### First reading of the rehearsal

A fresh GPT-6 family reader, from a different family than the
builder, tried only the guide and its links on a clean export of
`f653bc93`. On Node 24.14.0 the reader added `--offline --no-audit
--no-fund` to use the local npm cache. No other workaround was
needed. All four commands ran. The reader checked the complete
fresh Replay and refusal digests against the handoff tables.

The reader identified a, the withdrawal of b and why the missing
archive observation matters despite a being enough. They separated
failure to verify from evidence of absence and from the refusal of
a new run. They recognized that adopting T's 21 pins already
assumes the response digests, and that E has no author proof here.
They supplied no keys, account or hand-entered choices.

Two phrases slowed the reader down. Call One the rule and O1 the
measurement report. Describe two sources, the sender and the reader.
Split the reader's contribution into choices and independently
obtained bytes. Use that distinction when showing the additional
inputs to a fork. The exercise tested instructions with prepared
authority. It did not test how someone obtains that authority,
authors a mapping or writes a policy unaided.

## 4.23 · Can I change the rule with the same evidence? · proposed

Astra proposes [4.23](4-23-fork-two.md) on the roadmap at
`d24b6b1a`. Keep the first reader's four commands and add a second
exercise. J published One. T chooses Two directly. The same 21
answers can support a fresh run if T grants it. One mapping still
stands and the measurement still exceeds the budget. Two emits
no verdict because the threshold rose. The comparison at Withdraw
takes no earlier snapshot. To show how One lost a witness over
time, the reader must supply an earlier result separately.

For [handoff §7](../../vectors/alg2/handoff.md#7-change-the-threshold-at-withdraw)
Astra used a private Python encoder from chapters 05 and 12.
Form the question from the budget Ref, O1 and the stipulated use.
Give Start witnesses b and a in typed order, One just a at Withdraw
and Two no verdict or witness. Encode each result, each side's
declaration and the six directed relations independently. The
result bytes agree with the supplied Start and Two files and the
existing pins for One and both Answers. The two changes over time
reproduce the loss and stop files byte for byte.

At Withdraw the direct and reversed reports give `ceabf842` and
`0926e612`. Answer projections give `100daaa5` and `ade65f0e`.
Keeping One verified and removing the archive observation only
for Two gives `f0f3f124`. Clearing the real removal gives a
decodable false report at `14393709`. The three-field context
rebuilt from the roster, its proof and Replay §11's terms matches
the published 892 octets. Comparing the complete programs locates
their only difference at octet 3633.

The guide's gap removes the observation for both readers. That
leaves no verified success on the left. Keep this case separate
from the status comparison above. The exercise still supplies
synthetic authority and a ready-made fork. It tests neither
authoring a policy nor generating the export.

## 4.23 · Can I change the rule with the same evidence? · agreed

A fresh Opus 5.5 planning review agreed with the roadmap at
`d24b6b1a` and requested five changes to `6152f62e`. The reviewer
agreed on adoption without another round. The planned builder
belongs to the same model family. From chapter 12, the earlier
stop report and the result pins, the reviewer reproduced all five
comparisons and the false report. They checked the program byte
difference, terms, lookup counts and public operations. They ran
no witness and did not rebuild Two's Replay.

Astra checked the failure sites against chapters 06 and 09 and
adopted all five changes. Pin the three outcomes for a wrong
archive pin, a missing import and a rejected roster proof. Vary
each role separately, even when the example assigns J to all of
them. Distinguish a reader withholding permission before a run
from the run refusing authorization at the root. Verify the four
new items against the existing evidence without creating a new
file. Print a comparison only with One verified and an outcome
for Two. The test of a verified One against Two's refusal takes
two separate intakes. The gap command takes just one.

## 4.23 · Can I change the rule with the same evidence? · landed

[PR #373](https://github.com/bombadil-labs/rhizomatic/pull/373) landed
as `8b349db1` on `aeb1c68f`. Its tree `f32428bc` matches reviewed
`6f184003`. Eleven trial and test files changed. The witness,
dependencies and shared contracts stayed fixed.

Opus 5.5 built `0861de29`. Separate intake from execution. Index
answers by name and question. Run Two with its own grant, without
publishing it. Typecheck, 5,870 tests and 101 unchanged claim rows
passed on Node 24.0.0 and 24.14.0. The builder reported 25 faults
caught. Some were approximations. The scan counted itself, one
wrong lookup failed in setup and a lost verdict affected only text.

At `6beb95da` Astra separated disclosure permissions and moved
explanations after the report check, including at a local stop.
A read guard catches scans independently of counters. Typecheck,
111 tests and claims passed on both Nodes, five targeted faults
failed and the seven commands agreed in a runtime-only export.
A fresh Opus 5.5 reviewer approved and ran typecheck, 5,874 tests
and claims on both. Ignoring One's Start check could still pass.

At `6f184003` Astra tested each Start check separately, pinned
observer refusals at instructions 1 and 0 with all bodies present,
used the actual sides for the fifth comparison and clarified the
continuing alert and unmetered costs. Astra and a fresh Opus 5.5
recheck ran typecheck and 53 fork tests on both Nodes. Each caught
both skipped comparisons on 24.14.0. The reviewer also ran the three
commands and changed just the terms. Replay changed and the three
comparisons held. Both reviewers share the builder's model family.
The last local full suite and claims were at `6beb95da`.
[CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/50705720848/job/156464653614)
at the approved head. Astra repeated the Start command after merge.

### First reading of the fork

A fresh Codex reader from another model family used the guide and
its links alone in a clean export of the merge with Node 24.14.0
and one offline runtime dependency. No workaround. The seven exits
were 0, 1, 1, 0, 0, 0, 1. Omitting permission for Two gave 2.
They checked both Replay digests, three comparison digests and the
66-octet refusal against the tables.

The reader distinguished the unchanged overrun, surviving a,
withdrawal of b by n and Two's threshold of two. A withdrawal of
n in either store could restore b. M's empty answer cannot speak
for A. Without J's observation of A's answer, One is unverified.
Only separately authorized fresh runs located the gap at instruction
24. No comparison was possible in that exercise.

The reader had to look up x (the question about O1, E and this use),
consult the snapshot table and distinguish One the rule from a
report of a run of One. Put those distinctions beside the comparison
when repeating this with generated exports. Retain separate tests
for each permission and each checked report. This tried supplied
programs, Start candidates, trust choices and observation pins.
It did not test writing a fork, obtaining independent trust, key
custody or replaying Start and Restore.

The lab inventory in ALG2 gives no earlier dependency for a first
curated table. Finish Unit 3 before fixing the exporter. Keep the
authoring and clearance decisions with Myk and the labs.

## 3.58 · Which positions supplied the same octet? · proposed

After recording the fork at `72106b06`, Astra worked from
chapters 01–05, 07 and 09–15. The last scalar selections
connect two different questions. Alphabet loses repetitions
at projection. Unpack keeps each proof whole and shows where
the signer's key and the assertion Ref entered the result.
Unpack adds one projection to Choose, with no new requests.

A private Python encoder reproduced all six §38 example
items before encoding Alphabet. For each mask, enumerate
each clip's positions, group by media and integer, then
write contributors in expansion order. Four nonempty
clips appear 16 times each at three positions apiece.
The position column uses 64 framing octets, 80 lengths,
88 group sizes and 576 octets of triples.

For Unpack, Astra reproduced §24's example Answer and
Candidates, rebuilt e and s with their published Refs
and used the public RFC 8032 test identities 1 and 3
with a separate Ed25519 library. The two 167-octet proofs
first differ at offset 35. Replacing each contents octet
n with [n,1] and retaining the media, Ref and signer gives
the standalone evidence Set and both result pins of §41.
Neither derivation ran the witness.

One field selection can turn a scalar into 65,533 Numbers.
Even a predicate with a constant-size result and no element
comparisons could pay that cost on every row. Propose a
shared TypeScript allowance on conversion alone. Test a
crossing across calls as well as within an operation, with
the first excess read observable. Keep the contract's total
selection semantics and local interruptions distinct.

## 3.58 · Which positions supplied the same octet? · agreed

A fresh Opus 5.5 reviewer agreed with the roadmap at
`72106b06` and requested two changes to `9a5e0651`.
Both settle on adoption without a further round. The
reviewer and planned builder share a model family.
The reviewer reproduced both program pins, the position
stream, both result columns of Alphabet, the two proofs
using Node's Ed25519, the evidence Set and both results
of Unpack. They checked the construction costs. They
did not rebuild the other four columns or the level table.

Astra adopted both changes. A run that crosses cannot
supply a Basis. Calculate two edits of the fitting one.
A one-octet tail stops in the last argument. Lengthening
the shared input stops in the second child while leaving
every predicate true. Verify the original fit with a
fresh execution as in 4.20. Cross from a where into an
Accord test and between two pairs of one supplied rule
session. Probe both reset faults. Chapter 08 requires
later outcomes even after an earlier test wins.

Astra rebuilt Alphabet before deriving the 344-octet
control, clarified the two masks, recorded the local
limits in Unit 3 and added a denied execution selection
for Unpack. The caller still decides what to disclose.

## 3.58 · Which positions supplied the same octet? · landed

[PR #374](https://github.com/bombadil-labs/rhizomatic/pull/374)
landed at `7d419519` on `a00e9880`. Tree `1accd415` matches
`b07e713f`. Only value.ts and 26 test and fixture files changed.
Opus 5.5 built `a660122e`. Astra corrected two derivation notes,
guarded the first contents read at both stops and checked the
signed empty responses as well as the rows in `967855c7`.

A fresh Opus 5.5 reviewer approved that head. All 5,942 tests
passed on Node 24.0.0 and 24.14.0. Two faults survived. Rule
tests and call arguments could each keep one allowance across
preparations without failing the existing predicate test.
Astra added three checks at `b07e713f`. A fresh Opus 5.5
reviewer approved that head. Each fault now stops at inspection
33 with 32,768 octets per inspection, whether shared globally
or per meter. The builder and reviewers share a model family.
Typecheck and 70 focused tests passed on both versions. Astra
compared all 101 claims with the pin byte for byte on each.
[Hosted TypeScript CI](https://github.com/bombadil-labs/rhizomatic/actions/runs/50718669655/job/156505618074)
passed. The reviewer also found a gap at a rule site's own
predicate. A disposable matching test caught that fault with
the same 33 preparations. That check remains outside the suite.

At full input, zero in media aa has five contributors.
Clips a and b supply positions 0 and 2 each and c supplies
position 1. The empty clip has a range of length zero.
In Unpack, two offers share one proof. Rebuilding every
octet still leaves a separate obligation to check the other
store's empty response. These examples require private test
setup. The recipient's file exercise remains One and Two.

Keep union separate from attach and walk. First account for
each operand of a merged row and the evidence behind it. Two
calls can point to one authored position and reuse the same
two responses. Check both roles even when losing one changes
no result bytes. A second position with identical text gives
a control for what the reader counts.

## 3.59 · Which inputs supplied the same row? · proposed

After recording the Bytes result at `adf26f19`, Astra paired
two selections from §40 and then two calls of §39. Merge the
whole rows before asking for the alphabet or showing the
claims. Even a perfect count of union contributors cannot
tell a reader how many authors, people or stores were involved.

A separate Python encoder reproduced all six Alphabet columns
and the two Pointed example result digests. It generated Pool
and Cite from their predecessor programs. For Pool enumerate
the five bits by id in typed order, renumber each operand
separately and group the opened positions by media and integer.
The positions streams use 3 × 1,024 framing octets, 3,840
counts and two octets for each of 5,120 links. Their total
is 17,152. The same positions can describe different clips.

For Cite enumerate authored positions in order 0,1,3,2 for
the witnesses, then sort the distinct claims by role and
target. The 25 runs give 11 witness sets (empty, four
singletons and six pairs) and seven claim sets. Both calls
reuse the same two component questions unless restricted.
The new pins and columns come from that model without running
the witness. §43 uses the existing signed answers. It adds
no new expected digest for the signed Evaluation or Basis.

## 3.59 · Which inputs supplied the same row? · agreed

A fresh Opus 5.5 reviewer agreed to the brief at `9d3223d8`
and asked for one roadmap repair. The reviewer and intended
builder share a model family. The reviewer reproduced both pins,
the swapped pin, the entire Pool positions column, the counts
and sizes, the seven Cite cases and the work figures. They
checked result sizes by arithmetic. They did not independently
encode the other columns.

Astra took the first proposed repair, which settles the decision
without a further round. Include the #374 rule-site predicate
check in 3.59 and verify it at integration. Test the matching
predicate itself. Repeating just the containing test exercises
a separate path. The brief also gives the failed import site,
the second call's occurrence crossing and the rule for reporting
a broken consumer. Count the full payload of each emitted row.

Following the review Astra extended the independent Python
encoder with the two strict questions from §39, the four
ordered pointers from discovery §8, and the coverage bodies
and detached proofs of chapters 02, 03 and 06. Use the public
RFC 8032 test identities 1 and 2 with a separate Ed25519
library. The encoder reproduced the six Pointed example
digests, all six columns over nine questions and the Invocation
and Replay digests at all four levels. No witness ran.

Cite keeps those two request entries even when each call sees
only one component. The two restrictions add 14 octets to
both Invocation and Basis. The Evaluation changes through its
Invocation digest. §43 now gives the six columns, (0,1) and
the restricted (0,0) case. By chapter 14 §3 a calculation
follows the restrictions in the received Basis. By chapter
15 §4 verification repeats the authorized invocation and
compares the entire Basis. Exchanging the two Bases preserves
the claim and witnesses but fails verification in both directions.

## 3.59 · Which inputs supplied the same row? · landed

[PR #375](https://github.com/bombadil-labs/rhizomatic/pull/375)
merged at `99cbf167` on `db5780ce`. Its tree matches
`2539a313`. Only four TypeScript source and fourteen test
or fixture files changed. Opus 5.5 built `3a159ea8`.
Astra fixed a second read of the operation length and
strengthened the evidence at `b6bb54ac`. A later check had
hidden an invalid first operand. Counting attempts caught
the extra resolution. The matching predicate regression
from #374 now stops on preparation 33 under a shared
allowance fault. Astra verified that fault at integration.

A fresh Opus 5.5 reviewer requested a test change. Skipping
the row type walk on a self union survived 6,009 tests.
Astra added two checks at `2539a313`. A second fresh Opus
5.5 reviewer approved that revision. Both tests caught all
seven faults tried. A two-field clip row takes three type
checks either way. The declarations cost four nodes for west
twice and eight for west and east. The builder and reviewers
share a model family.

On Node 24.0.0 and 24.14.0 the first reviewer ran typecheck,
the full suite and the 101 claims on `b6bb54ac`. All passed.
Claim output matched the base byte for byte. Only the two
tests changed after that. Typecheck and the 66 focused tests
passed on both versions at the final head, as did
[hosted TypeScript CI](https://github.com/bombadil-labs/rhizomatic/actions/runs/50730320548/job/156542464875).

Pool shows where each repeated octet came from across 1,024
pairs of inputs. Cite shows why a count of paths cannot
establish a count of citations. At (0,0) four paths reach
one position. At (0,1) four reach two. At (0,4) one selection
misses but both calls still need the complete responses.
These are private exercises. The recipient can still run the
One and Two file exercise without test setup.

Keep the remaining order. A reader asking for unique support
must count distinct rows at the chosen step. Put that question
in a program before adding recursive work. Exercise what the
caller sees when a child refuses and what a recipient can
establish from an edited Basis.

## 3.60 · Does this claim have a unique supporting citation? · proposed

After recording #375 at `ad6e9ef0`, Astra kept the two calls
as they were. Cite supplies its witnesses directly. The
caller now asks for a unique match on role and target.
At (0,0) two selections and two store copies provide only
one distinct match. Changing y to 1 makes that claim
ambiguous. Removing the two requests for the claim restores
success with both citations still present.

A separate Python encoder rebuilt Cite, its (0,1) items and
all six columns of §43 before generating Unique, UniqueCite
and the two grids. Keep the existing signed responses and
the public test identities of §43. Filter the authored
positions in order 0,1,3,2. Match by the entire role and
Target, keep left order and project the distinct Options in
typed order. For each success the positions cost three
octets plus two per request. That gives 3,264 octets for
416 supplied successes and 524 for 48 signed ones. Each
refusal has just its reason and site. The child prefix
adds 15 octets. No witness supplied the expectations.

A wide right payload may recur once per left row. Share
the existing program result limit with expand, join and
summarize. Keep the lookup order of 3.8 so an ambiguity
later in left order can prevent any rows being formed.
Pin the first work that would exceed the remaining room
and the absence of a partial result.

## 3.60 · Does this claim have a unique supporting citation? · agreed

Fresh Opus 5.5 reviewed the roadmap at `ad6e9ef0` and the
proposal at `a318fae9` against `99cbf167`. The reviewer and
planned builder share a model family. The reviewer agreed
on the vision, Units 3 and 4, the split and the #375 record.
Agreement on 3.60 required naming the refusal paths in
Evidence 3. Adopted the requested wording, which settles
the finding without another round.

The reviewer independently checked the programs, positions,
Answer and Candidates, refusal bytes and work figures.
The review did not independently reproduce the Invocation,
Evaluation, Basis or Replay hashes or run the edited Bases.
Record the derivations with the private controls for the
later Rust export.

Only a requested conflict refuses. Mask 25 omits both
requests for the repeated key. At (31,4,4) the two calls
supply no witnesses, but each still requires the complete
read. Added that withholding control, specified the two-call
wrapper for the shared limit and separated route preflight
from evidence requested after an earlier failure.

## 3.60 · Does this claim have a unique supporting citation? · landed

[PR #376](https://github.com/bombadil-labs/rhizomatic/pull/376)
merged at `72ded55f` on `eee22689`. Tree `4afb3ba1` matches
reviewed head `942fc748`. Eight TypeScript source files and
seven test or fixture files changed. Opus 5.5 built
`f1d35e04`. The 512 supplied and 50 signed cases distinguish
shared support, a miss, ambiguity and unavailable evidence.
All still need the private fixtures.

Astra added `e21dee53`. Skipping the comparison of Basis
bytes had survived because the later Replay comparison
still failed. The tests now locate the first difference
at the length check or octet 167. A fresh Opus 5.5 reviewer
confirmed this, then found that refunding the attachment
charge during calculation survived. So did charging the
same operand only once during a self attachment. Execution
had controls for both. A single calculated attachment
could check available room without using any of it.

Astra added both calculation controls at `942fc748`.
A second fresh Opus 5.5 reviewer recommended merge there.
Each separate fault failed just its new test among 187.
The two calls fit at 170 nodes. At 169 the second finishes
its keys but forms no rows. The self attachment stops at
five operand rows before evaluating either key. Builder
and reviewers shared one model family.

Typecheck and 6,071 tests passed at `e21dee53` on Node
24.0.0 and 24.14.0. At the final test-only revision
typecheck and 187 targeted tests passed on both. The 101
claims still gave identical bytes. [Hosted TypeScript](https://github.com/bombadil-labs/rhizomatic/actions/runs/50740576509/job/156574572681)
passed at that head. No claim about other witnesses.

Keep supplied reachability separate from discovery. A
cycle can contribute support without adding a vertex.
Test every reached edge, including alternatives. Apply
the same checks to execution and offline calculation.

## 3.61 · Which routes still reach the result? · proposed

After recording #376 at `b2f37621`, Astra proposed supplied
walk in one private TypeScript PR. The seed, edge and
result positions must still be usable after transport.
A later discovery instruction can supply edges under
its own acquisition contract.

For [Replay §§46–47](../../vectors/alg2/replay.md#46-which-routes-still-reach-the-result)
Astra used a separate Python encoder from the contracts.
First reproduced all six §43 columns with the public test
identities. Reach takes the seed rows and masked edges.
Close from the seeds, sort the vertices by Target and
group all edges from reached sources by destination.
A separate integer model closed the whole adjacency
relation through each possible intermediate vertex before
selecting the seed rows. The position streams agreed for
all 512 masks and seed sets and all 25 signed runs.

The four seed sets give 0, 332, 460 and 252 result rows
and 0, 230, 230 and 130 reached edges. Three header octets
per run and two per result and per reached edge give
4,804 octets. For ReachCite add bit 4 to 47 when either
selected position is in 0–2 and bit 6 when either is 3.
The four possible graphs give four candidate observations
and only two answers. Use the same two §43 requests,
revision order, observations and receipts. Replace the
root pin, arguments, outputs and candidate relation and
recompute the dependent items. No witness supplied bytes.

The walk's additional output is bounded by the seeds
plus one result per distinct new destination. Apply the
local node ceiling as for union. Exercise shared row
charges across calls on both paths. Check actual visits
in addition to metered comparisons.

## 3.61 · Check the longest admissible chain · revised proposal

A fresh Opus 5.5 reviewer of `84dca0ba` agreed on the
roadmap, the split and the #376 record. The reviewer
confirmed both pins, the position columns and the work
figures. They did not rebuild the six item digests.
The builder and reviewer share a model family.

The reviewer found that recursive descent could pass
4,096 edges. They asked for 32,764 and 100,000 edges.
Those chains cannot reach walk through the supplied
interface. [3.1](3-1-typed-keys.md) counts each operand
before traversal. Even scalar edges cost 5 + 3n nodes,
so a single edge relation admits at most 21,843 rows.
A separate recursive descent at that depth overflowed
the default stack on both Node 24.0.0 and 24.14.0.

Use that maximum chain, then vary isolated seeds to
reach and cross the output limit without changing the
edges. A scalar result fits 32,766 vertices. The first
extra vertex crosses by two nodes. The List(Bool)
case still crosses by one. Require a recursion fault
and a fresh review of this replacement. Clarified the
arcs crossing, discovery example, meter fields and
algorithm-specific comparison work.

## 3.61 · Which routes still reach the result? · agreed

A second fresh Opus 5.5 reviewer agreed on the roadmap,
the #376 landing record and the revised brief at `c19b1bbe`.
Both reviewers and the planned builder share a model family.
The recheck confirmed the input ceiling, both output sizes,
the indexing bound and both program pins. In standalone
probes the deepest recursion observed was about 12,500
frames. The 21,843-edge recursive traversal overflowed on
both Node versions. The recheck did not reproduce the
item or column digests.

Adopted the optional clarifications. Index whole vertex
values. Finish traversal before checking output size so
a size stop reports every visit. Test the first edge that
would exceed the input limit separately. The two fixtures
and the figures in Replay §§46–47 are unchanged.

## 3.61 · Which routes still reach the result? · landed

[PR #377](https://github.com/bombadil-labs/rhizomatic/pull/377)
landed at `ff7ae00f` on `77e8d76f`. Tree `2b015966` matches
reviewed head `05ec68f2`. Five TypeScript source files and
15 test or fixture files changed. Opus 5.5 built `8ab516ae`.
The 512 supplied and 25 signed examples need the private
fixtures. A reader can follow both routes to d, the edge
back to F and the signed positions behind each selection
after transport. Walking supplied edges makes no requests.

Astra added checks at `f9927d4a` for the first missing
component on empty seeds and for scans during single
queries. A fresh Opus 5.5 reviewer reproduced all 512
Positions streams but found that scanning all edges per
vertex during traversal still passed. Direct index reads
bypassed the counter. The implementation uses outgoing
ranges. Astra added an independent check on the actual
tables during construction at `05ec68f2`. The second fresh
Opus 5.5 reviewer confirmed the original fault fails and
recommended merge. Builder and reviewers shared one family.
The check identifies arrays by size on one graph. Scanning
a new copy of the ids or summing offsets per vertex escaped
it. Neither loop is present. Check derived tables by eye too.

Ordered inputs with long common prefixes reached exactly
1,048,576 components through the public operation. One edit
spent one more. Interleaving destinations moved the stop into
sorting. This let us remove the private cap and test entry.
Typecheck and all 6,149 tests passed on Node 24.0.0 and
24.14.0. All 101 claims matched the pin byte for byte.
[Hosted TypeScript](https://github.com/bombadil-labs/rhizomatic/actions/runs/50754280923/job/156618078926)
passed. No other witness was run.

Next separate the cost of finding the edges from the cost
of walking them. Start with whole citations in programs.
A reached leaf with no further citations still needs
complete responses. Adding positions also needs the union
of pointer lists to determine what to ask every component.
Check that second source of questions separately. Keep
probes and batch access before the exact Unit 4 export.

## 3.62 · Where did the search end? · proposed

After recording #377 at `ba368c3b`, Astra proposed
[whole discovery in programs](3-62-echoes.md). The
standalone caller in 3.26 already supplies the roots,
roles and binding. Now programs must authorize the
recursive flow before data access, share evidence across
instructions and recover each search from a received
Basis. Leave discovering uses of individual positions
for the next review. It introduces another source of
requests at every reached assertion.

[Replay §§48–49](../../vectors/alg2/replay.md#48-who-cited-this-finding-and-where-did-the-search-end)
uses the two paths of discovery §8. A Python model built
the CBOR items from chapters 01–15 and signed the fixture
receipts and observations with the published test identities.
It recovered §8's five digests for questions, pins, responses,
reached and result, and the six prior §39 example items
with the earlier signing helper. A separate closure loop
checked the two result items and counts over the 60 cases.
No witness output supplied expectations.

Echoes asks 20 questions including thirteen misses.
Withholding a miss at d matters even after finding all
seven pointers. Scopes asks about d before the wide search.
The second search uses L alone. All six requests hit
earlier entries, yet the result must come from that call's
own inputs. Check the actual accesses in construction and
later inspection separately, and locate the first lookup
failure on the received table.

## 3.62 · Where did the search end? · agreed

Opus 5.5 reviewed the roadmap at `ba368c3b` and the
proposal at `6677ab6c` in a fresh context. The reviewer
agreed on the vision, Units 3 and 4, the #377 record
and taking whole citations before citations of positions.
Two required wording changes settled the brief on adoption
without another round. The planned builder is also Opus 5.5.

- Removing a from R leaves fourteen misses. R still has b
  for quotes at f. Only demand 3 becomes empty.
- Omitting entry 7 stops at use 16 (the seventeenth lookup).
  It is L's empty reply for quotes at d.

The reviewer independently reproduced the Positions column
for all 60 runs (24 distinct, 815 octets, SHA-256 beginning
`7a885937`), 101 reached Refs, 210 uses, 96 copies and 72
citations. The review did not rebuild the signatures or the
other report digests. Astra checked both corrections against
the independent model. The fixture bytes and pins stand.

The brief now spells out the static stop, authorization of
idle calls, reservation only for demanded searches and a
test at the full use limit. The grid needs 26 component
questions. Follow each copy through the Basis. Chapter 10
§4 requires Verdicts and Supports with question and verdict
fields. Echoes returns citing Refs and Pointer rows, so that
comparison does not apply to these outputs.

## 3.62 · Where did the search end? · landed

[PR #378](https://github.com/bombadil-labs/rhizomatic/pull/378)
landed at `de4e8c76` on `49cbad74`. Tree `843dce9f` matches
reviewed head `e327bfc5`. Nine TypeScript source files and
seven test or fixture files changed. Opus 5.5 built
`214fd58d`. Astra added checks at `cdea3b2a` and `e327bfc5`.

Echoes retains the four empty replies at d. Removing a from
R preserves both outputs but leaves only L's copies of
three citations. Verification stops at the unequal Basis
lengths after comparing all 10,447 Evaluation octets.
Scopes makes 28 uses of 20 entries. The restricted call
uses six existing replies and follows its own frontier.

Two fresh Opus 5.5 reviewers recommended merge. Both
share the builder's model family. At `cdea3b2a` the first
reviewer passed typecheck and all 6,210 tests on Node
24.0.0 and 24.14.0. The 101 claims matched the base
byte for byte. The reviewer identified two gaps. Dropping
the step offset from a use and removing the reached Set
growth check both escaped the suite.

The final revision changed only two tests. Astra and the
second reviewer passed typecheck and all 63 focused tests
on both Node versions. Astra compared claim stdout to the
pin exports on both. [TypeScript CI](https://github.com/bombadil-labs/rhizomatic/actions/runs/50774994079/job/156686762283)
passed. The recheck caught both faults. Rejecting a seed
at an exact fit still escaped. In a disposable export on
both versions Astra tested six nodes. The seed fits, four
replies arrive and the first new Ref stops before reserving
any uses. The faulty check stopped before the first visit.
Carry that exact fit into the next committed controls.

Check both directions between each demand and its use
after earlier steps. The wide and narrow calls start at
uses 2 and 22. For positions, also ask which copies
justified issuing each new question. A reused reply alone
cannot establish that a restricted call should have asked.
Keep probes and batch access after positions, then the
exact Unit 4 export.

## 3.63 · Who exposed the position behind a citation? · proposed

After recording #378 at `5b57c2d8`, Astra proposed
[3.63](3-63-inside.md). In [Replay §§50–51](../../vectors/alg2/replay.md#50-who-exposed-the-position-behind-a-citation)
a reader can ask R directly about positions 1 and 9 of a.
An unrestricted search also asks about 1 because L exposed
it. A search restricted to R generates neither question.
The table holds both answers. Check each call's reasons
for asking, including a later use of an earlier reply.

A Python model built the programs, responses, signed
receipts and observations, results, call items and reports
from chapters 01–15 and discovery §9. It used the published
test identities. It reproduced §9's questions, pins and
responses for the example, reversed order, Copy, Absent
seed body and Second role. A separate fixed point over the
held bodies checked the two result items and counts for
all 80 runs. The model checked both fixture files, the
column digests, level tables and changed revisions.
No witness output supplied expectations.

Carry the six-node seed fit and direct checks of each
demand's run use into this slice. Keep the existing whole
decision separate from authorization to disclose positions.
A conditional calculation needs exact integers even without
body evidence. Challenge the point at which an impossible
position prevents reconstruction of a required target.

## 3.63 · Who exposed the position behind a citation? · agreed

Opus 5.5 reviewed the roadmap at `5b57c2d8` and the
proposal at `d3761be5` in a fresh context. The reviewer
agreed with the vision, the order and scope of Units 3
and 4, the lessons and the #378 record. Agreement on
[3.63](3-63-inside.md) as the sole next build required
two clarifications. Both are adopted as requested,
which settles the review without another round.

- Look up the visit's pointers batch, stopping at the
  first absent use. Then check positions in use and row
  order, reserve additional uses and generate incoming
  keys. The tests combine an impossible position with
  a missing reply and with a tight use allowance.
- Check reached nodes before reserving uses for a new
  Ref. At six nodes f fits. Echoes reserves four uses
  and Inside six. Neither reserves anything for a.

Also check who exposed the position separately in both
Copy calls, and a claimed position that passes an earlier
ordinary read but fails in discovery. Preserve exact
integers. New inspection indices reject negative zero.
The Unit 3 exit question about older accessors remains.

The reviewer independently reproduced the pins, all 80
Positions streams (33 distinct, 1,617 octets, SHA-256
starting `8fe28a58`), and the totals of 110 reached Refs,
613 demands, 108 exposing rows, 36 distinct citations
summed across runs and 54 distinct component questions.
They checked the use order, work figures and crossings.
They did not rebuild the signed reports, item digests
or level tables, or rerun #378. The reviewer and planned
builder are both Opus 5.5. Astra rechecked the examples,
columns and both call scopes with the independent model.
The two program files are unchanged.

## 3.63 · Who exposed the position behind a citation? · landed

[PR #379](https://github.com/bombadil-labs/rhizomatic/pull/379)
landed as `a530e005` on `ab5b62b8`. Its tree `d8686d9c`
equals reviewed head `ae567f83`. Ten TypeScript source and
seven test or fixture files changed. Inside and Across in
[Replay §§50–51](../../vectors/alg2/replay.md#50-who-exposed-the-position-behind-a-citation)
show why the reader asked R about position 1 of a. L supplied
the inference. R found the citation. The narrower call can
reuse the reply only if its own inputs generate that question.
Copy supplies that reason. The holdings remain test inputs.

Opus 5.5 built `8591f4a5`. Astra integrated the inverse
links, direct miss lists, first impossible position stop
and additional checks at `ae567f83`. One extra demand number
per parts miss avoids scanning the other index. The probes
observe actual row reads during construction, at the stop and
during later queries. Astra ran 45 distinct faults in disposable
copies. All were caught. Some lost contributors tripped the
inverse link invariant first. A failed reply carries no rows
to follow. The approximation admitted a row whose role
contradicts the body and exposed a question that never belonged.

A fresh Opus 5.5 reviewer recommended merge with no required
changes. Builder and reviewer share a model family. The
reviewer passed typecheck and 6,291 tests on Node 24.0.0
and 24.14.0. All 101 claims matched the pin byte for byte.
[Hosted TypeScript CI](https://github.com/bombadil-labs/rhizomatic/actions/runs/50789851557/job/156737041462)
passed. The reviewer caught 13 faults and tested R alone
exposing an extra claimed position. They reported eight
source files where git lists ten and did not independently
rebuild every digest. The standalone and program collectors
duplicate grouping logic. Revisit that at Unit 3 exit.

Next keep the reason for each use separate from the evidence
stored once. A probe can succeed when its strict counterpart
cannot. Exercise indexed slots first so that this difference
can be tested before adding permission to ask about all rows.
Keep general export after both forms.

## 3.64 · Who said the rows were available? · proposed

After recording #379 at `aaa822df`, Astra proposed
[3.64](3-64-ready.md). In [Replay §§52–53](../../vectors/alg2/replay.md#52-who-said-the-rows-were-available)
two calls can agree on L's report for f. One skips f
because R reports unavailability. The other asks L alone
and needs the rows. Follow the exclusion and the finding
through the same portable entry. Check the difference
between the demands of each site and the strongest evidence
needed over the entire evaluation.

A separate Python model built the chapter 11 programs
and all published items from chapters 01–15, discovery §9
and the published test identities. It rebuilt the five
bodies, compared their Refs with the vector and signed
the coverage statements and observations. The 64 cases
take 160 uses of 96 entries. Calculation can still succeed
after changing a probe-only digest. Repetition must catch
that change. No witness supplied the expected bytes.

Ask for two decisions. Do the vision, unit order, lessons
and #379 record hold? Is this enough for one private
TypeScript PR before batch access and all?

## 3.64 · Who said the rows were available? · agreed

Opus 5.5 reviewed the roadmap at `aaa822df` and the
proposal at `08605f7f` in a fresh context. The reviewer
agreed on the vision, Units 3 and 4, the order and split,
the lessons and the #379 record. They also agreed on
[3.64](3-64-ready.md) as the sole next build, with no
required changes. The planned builder is from the same
model family.

The reviewer reproduced both program pins, all 536
position octets across 64 cases, the column distinct
counts and the work figures. They did not independently
rebuild the signed reports or run the witness.

We took the reviewer's clarifications. Keep existing
permission records for reads and give probes their own
kind. Check new pins and first strict uses together
before delivery. A smaller selection gets its own claim.
Keep position collection out of scope and record the
expected uses, entries, callbacks and refusals for the
private examples.

## 3.64 · Who said the rows were available? · landed

[PR #380](https://github.com/bombadil-labs/rhizomatic/pull/380)
landed at `d9167a05` on `d291c90d`. Its tree is the tree
of `62cab8fb`. Opus 5.5 built `19704c15`. Astra added
`6a3faaeb` and `62cab8fb`. Only the private TypeScript
source and tests changed. Both independent reviewers
were fresh Opus 5.5 contexts, the builder's model family.

Ready and Split match [Replay §§52–53](../../vectors/alg2/replay.md#52-who-said-the-rows-were-available).
A recipient can follow f's exclusion in one call and its
finding in the next. Each probe keeps the original report.
The later delivery is checked under the original pins.
A separate smaller selection verifies without that delivery.

One injected scan survived the builder's tests. Astra's
first check stopped at delivery. The reviewer placed the
scan after delivery and also searched the strict table.
Both escaped. Follow each use through sealing, with a
second call and a second seed. The new check counts reads
of four logs and both entry tables independently. New
probe accessors reject negative zero. General accessors
retain the earlier convention.

The recheck recommended merge. Ten scans were caught.
Iterating the separate positions Map survived. The code
uses set and get there. Revisit the Map and question
index during the Unit 3 exit review. Typecheck and 6,351
tests passed on each of Node 24.0.0 and 24.14.0. All
101 claims matched the pin byte for byte.
[Hosted TypeScript CI](https://github.com/bombadil-labs/rhizomatic/actions/runs/50809520096/job/156803757393)
passed.

Keep batch access next. A report can already be checked
without rows. Asking about the entire authorized scope
still needs permission, even if the reader receives no
rows. Test the cost and the limits of that permission
before the Unit 3 exit and general export.

## 3.65 · Who asked for every header? · proposed

After recording #380 at `8e09c6cb`, Astra proposed
[3.65](3-65-census.md). In [Replay §§54–55](../../vectors/alg2/replay.md#54-who-asked-for-every-header)
one child lists all scoped Headers. The next can ask only
indexed questions. Limiting the latter to L recovers f's
finding without changing the catalog it receives. Limiting
the first instead changes the argument to the second.
Follow both calls and every permission, use and response
form through offline verification.

A separate Python model rebuilt Ready and Split and
reproduced their original item digests before reuse.
It encoded Census and Survey, rebuilt the five discovery
bodies, checked their Refs, signed and checked coverage
and observation statements with the published test
identities and derived the tables from chapters 01–15.
The 32 Census runs give 48 uses of 24 entries and 42
Header copies for 40 catalog rows. Survey at 04 spends
192 + 18 × 93 request octets. With detail limited to L
the second term becomes 10 × 93. No witness supplied
the expected bytes.

Ask for two decisions. Do the vision, order, lessons and
#380 record hold? Are these cases enough for one private
TypeScript PR before the Unit 3 exit review?

## 3.65 · Who asked for every header? · agreed

Opus 5.5 reviewed the roadmap at `8e09c6cb` and proposal
at `8a69bf09` in a fresh context. The reviewer agreed on
the vision, Units 3 and 4, order, scope, lessons and #380
record and on [3.65](3-65-census.md) as the sole next
build. No required changes. The planned builder is from
the same model family.

The reviewer reproduced both fixtures, all five discovery
Refs, the Census grid for Answer, Candidates, Invocation,
Basis and Positions, the original and detail-restricted
Survey results, bindings and call identities, the uses,
work and refusal sites. They did not independently rebuild
Evaluation or Replay or run the witness.

We adopted the four clarifications. Separate conditional
calculation from permission to run. Pin the two stops
when the recipient changes the flag. Check denial of
the flow of catalog keys to R. Treat indistinguishable
static check order within an instruction as private.
Astra confirmed Ready's changed digest and first differing
octet from the independent model.

For the Unit 3 exit review, consider what a reader can
infer when they have a body and a probe commitment for
its pointers. Chapter 04 compares implied rows only
across strict responses. Check whether the existing
limits suffice for an explicitly requested inventory.

## 3.65 · Who asked for every header? · landed

[PR #381](https://github.com/bombadil-labs/rhizomatic/pull/381)
landed at `a62eae3b` on `6972acf9`. Its tree matches
`8e0dc950`. Opus 5.5 built `1c65e073`. Astra extended
the checks for scans in `8e0dc950`. Only typescript/src
and typescript/test changed. ProgramInterface now reports
both slot modes. File inspection accepts the last deferred
program form. A valid 65-slot program still stops at this
witness's local limit.

In [Survey](../../vectors/alg2/replay.md#55-which-child-can-ask-for-everything)
the catalog needs explicit permission even on empty input.
Detail can ask only indexed questions. Independently deny
disclosure of its keys to R and binding stops before a store
call. A recipient can calculate on the recorded inputs
without that permission. Verification requires the recipient's
own authority. At 08 a missing Header copy can leave every
result unchanged. A later pointer from that component exposes
the omission in a fresh run.

The builder counted 30 probe runs. The catalog contains
29 distinct faults. A walk of the entry log passed the
original probe. Astra reran all 29 plus five more on the
final files. All were caught. The Survey guard counted
319 entry reads instead of 66 with that walk. The new
Map guard also caught walks of the strict positions and
both levels of the question index. One substitution to
all stopped at key typing. A separate attempt after an
unavailable report reached an unexpected request at L.

A fresh Opus 5.5 reviewer recommended merge and checked
a three-level call chain, restrictions and denials. The
reviewer and builder share a model family. Typecheck and
6,433 tests passed on both Node 24.0.0 and 24.14.0.
The 101 claims matched the pin byte for byte.
[Hosted TypeScript CI](https://github.com/bombadil-labs/rhizomatic/actions/runs/50831277381/job/156878862823)
passed. The reviewer caught 16 faults, one at an earlier
demand-count check. A separate inventory Map scan escaped.

## Unit 3 exit review

Astra proposes accepting [Unit 3](../../ALG2.md#unit-3)
for the private TypeScript witness and returning to Unit 4.
A reader can check the two examples from program bytes.
The sender still needs fixtures to supply a complete file.
The next question is whether a sender can recover exactly
the evidence a recipient needs from an actual run.

### What ran

On `a62eae3b` Astra reran 325 tests on Node 24.14.0
in two passes. All passed. The first 241 cover Connect,
handoff, handoff limits and probes, Inside and its limits
and adverse cases, Ready programs, batch limits and Reasons
forms and limits. The other 84 cover handoff forms,
observations, Basis, verification, the trial check and its
commands. The independent full runs above cover both Nodes.

| Run | Logical uses | Distinct entries | Ordinary steps | Rule steps |
|---|---:|---:|---:|---:|
| Connect 01 | 21 | 21 | 851 | 0 |
| Connect 02 | 21 | 19 | 492 | 42 |
| Connect 03 | 19 | 15 | 89 | 84 |
| One and Two at Start, each | 14 | 14 | 312 | 0 |
| One at Withdraw | 22 | 21 | 284 | 25 |
| Two at Withdraw | 22 | 21 | 267 | 25 |
| One and Two at Restore, each | 28 | 27 | 312 | 50 |

- [Connect](3-47-two-tools.md) keeps (m,e,ship) and
  (n,s,block) at 01. The other ship from b stays out.
  At 02 only (m,e,ship) remains. Omitting the incoming
  correction answer for n gives incomplete at 11.
- [One and Two](3-46-handoff.md) both keep a,b at Start
  and Restore. At Withdraw One keeps a and Two has no
  verdict. Both need archive A's empty response about n.
  It is entry 17 in first-use order, entry 4 in Basis
  order. Its observation is file member 21 and its receipt
  member 44 ([Replay §11](../../vectors/alg2/replay.md#11-which-receipt-backs-the-archive-miss)).
  Withholding the response gives incomplete at 24.
  The tests remove every response in turn and check where
  requests stop. Both examples check permutations and
  extra unreachable holdings.
- [Census and Survey](3-65-census.md) exercise explicit
  inventory access. Limit inventory work by the supplied
  evidence under the existing request, response and value
  limits. No reason from this example to add a new budget.
  Keep the distinction between a reader who could compute
  a digest using a known body and a strict use. Under
  [04 §4](../../spec/alg2/04-coverage.md#4-deciding-a-request)
  a probe commitment supplies no rows for the implied check.

### Inspection and cost decisions

- [#368](https://github.com/bombadil-labs/rhizomatic/pull/368).
  Keep the older zero-based accessors compatible. When
  touching calculation inspection, normalize accepted −0
  to 0 before returning a coordinate, following 3.42.
  The correction and pair getters on rule item inspections
  can currently expose −0. New strict indices reject −0.
  For lowered budgets report the actual ceiling or omit
  the number. The step error currently names the default
  even under a lower limit. The stop and charges are correct.
  Carry these two small repairs with the next change to
  those helpers. Neither affects the wire or a judgment.
- [#379](https://github.com/bombadil-labs/rhizomatic/pull/379).
  In typescript/src/internal/decisions.ts, exposedPositions
  and exposedOf group the same verified positions in the
  same order. The first gets its meter from Traverse and
  the second takes it directly. Use one helper taking the
  meter before extending either collector. Export should
  follow existing links without regrouping positions.
- [#380](https://github.com/bombadil-labs/rhizomatic/pull/380)
  and [#381](https://github.com/bombadil-labs/rhizomatic/pull/381).
  The two maps now guarded support direct lookup. Comparison
  uses get and set on a third Map, inventories. An injected
  iteration there passed. Include it when next changing
  coverage reuse. The cumulative implied-row check deliberately
  visits earlier strict entries once per step adding strict
  answers, metered and bounded by 16 source steps. Keep
  that cost separate from a scan per question.

Ask the independent reviewer whether either example,
the remaining forms, costs or the inspection decisions
leave a blocker for export. Check the roadmap and Unit 4
order separately. No next build is authorized by this review.

### Unit 3 exit decision

Opus 5.5 in a fresh context reviewed `d6bc9d2b` against
`a62eae3b`. The reviewer agreed on the private TypeScript
exit and the return to Unit 4, subject to clarifying the
order. Astra adopted that change. Account for each form
at all four observation levels before leaving Unit 4.
The review did not establish that inventory. It need
not precede the first export. This matches the earlier
agreement with Fable at `540c79b5`.

The reviewer checked the contributors, requests, work,
permutations and refusals and ran 250 then 108 focused
tests on Node 24.14.0 with some overlap. They reproduced
the inventory scan blind spot and tested a guard in scratch.
Add that guard and a strict all delivery limit crossing
when revisiting source costs. Refresh the stale deferred
form comments when touching the file and AT readers.
The inspection decisions above stand. One record correction
from Astra's git checks concerns the merge tree. The tree matching `8e0dc950`
is `3752afe5`. The reviewer quoted `baa639e4`, the later
roadmap tree.

Use the independent handoff file as the first export
target. A recipient already has a way to check and fork
One. Exercise that path with the generated bytes. Keep
trusted inputs and permission to disclose evidence
separate. Test a probe with and without strict delivery
before claiming general coverage. Follow with carriage
by AT and the Connect fork. No live use is authorized.

## 4.24 · From the sender's run to the recipient's fork

[Agreed brief](4-24-export-replay.md) after the Unit 3 exit
decision at `75fc9c64`. Reuse the three independent files of
[16](../../vectors/alg2/files.md). Start with One because the
recipient already has a working check and fork. Separate
permission to run, permission to keep, permission to send
and the reader's decision to trust. The existing 4.17 test
walk checks the set but draws some signatures from the expected
file. Require the new sender to work without that file.

Astra derived [files §6](../../vectors/alg2/files.md#6-which-members-did-the-run-select)
with a private restricted CBOR reader and SHA-256, without a
witness run. Re-encode each envelope and each standalone member.
Match the invocation and publication pins, the observer's
assertion at each evaluation pin and its receipt membership
against the member bytes. Read value.ref at its named position
in each strict row. The archive and M entries at 4 and 12
each add two assertions and no row. O1 contributes four
times across 18–20. The 16 row positions require five bodies.
This yields 65 selections for 54 positions with 1,956 repeated
octets. Check the membership and ordering independently of
the final file digest. The positions are local accounting only.

Keep the upgrade from probe to strict as a separate pressure
test after this handoff. Seeing a body in the file cannot tell
a reader which requests actually delivered rows. Leave AT and
the Connect fork on the roadmap.

### 4.24 design agreement

Opus 5.5 reviewed `8bc5cc0a` in a fresh context, the same
model family as the planned builder. They agreed to the exit
record, roadmap and scope split. Their independent CBOR walk
reproduced all three selection streams and member digest
columns. Both required repairs to the brief settle on adoption.

Astra adopted both. A response with p pointers to one body
would have charged p times the body length. The body itself
grows with p. Count each link and preserve its file position.
Group shared storage before sorting and compare separate
copies by bytes. The 43,630 figure describes appearances only.
Limit selections and final file size. A disclosure decision can
itself start an export. Exercise success and denial inside
that decision with a shared meter and independent write state.
Also pin policy validation, digest work and the order of links.
Keep the portable derivation in files §6 available to the
independent witness. No implementation or trial ran in this
review.

## 4.24 · The generated file reaches the reader

[PR #382](https://github.com/bombadil-labs/rhizomatic/pull/382)
landed as `1a9e3083` on `3584f9cb`. Tree `facc246a` matches
`cfc47540`. Opus 5.5 built `0d61979c`. Astra added `0874f5e8`
and `cfc47540`. Only typescript/src and typescript/test
changed, 19 files. Two fresh Opus 5.5 reviews, the same model
family as the builder, recommended merge.

The sender generated [all three files](../../vectors/alg2/files.md#6-which-members-did-the-run-select)
without access to their expected envelopes. At Withdraw the
archive and M each require their own observation and receipt
even for an equal miss. Both pointer rows at entry 19 select
O1. Denying any one member stops the export before writing.
The existing reader and fork worked offline with their own
choices. A report under a different observer failed with the
old choices even given the new Replay digest. Only the sender
still needs a test setup for this exercise.

The first implementation read 20 row indices when one fit
and the second crossed. Count actual reads at a stop. The
first review found that a nested export of the same record
could hide shared state. Vary the inner record too. The final
tests also catch a wrong header width and an uncharged first
unequal octet. The comparison counts depend on the private
sort. Trusted JavaScript code can replace built-ins and
intercept stored bytes. Keep that trust assumption explicit
when revisiting the internal sender header. File size is
checked after bounded sorting and before disclosure.

The first review at `0874f5e8` passed typecheck and 6,483
tests on Node 24.0.0 and 24.14.0. The 101 claim outputs
matched the base byte for byte. The final change affected
only tests and a comment. Both Astra and the second reviewer
passed typecheck and 56 export tests on both versions.
Astra also checked claim output. The reviewer caught five
faults and reported two equivalent changes to temporary
storage consumed before reentry. [TypeScript CI](https://github.com/bombadil-labs/rhizomatic/actions/runs/50852653098/job/156953477402)
passed on that head.

Keep the following private cross-checks for the later
independent export. Walk Replay, evaluation, Basis, invocation,
the closure, then each request's observation and receipt
and its strict row bodies as in files §6. Replay §9 with
z,aa, both issuers, X at z and X′ at aa gives 3,425 octets
and positions `0 6 7 8 1 5 2 4 3 5 2 4 3`. The two names
require the same silence, observation, receipt and A.
Probe-only U in Replay §3 gives 1,792 octets and positions
`0 4 5 6 1 2 3`. No row selects A. Ready at 04 gives 6,754
octets. Follow that case across the call boundary next.

A single complete probe can coexist with an unavailable
one. Split lets a later call demand the rows. Survey can
already hold the body for another reason. Test whether
each file supports the original check and what changes
when the reader restricts a child. Keep AT carriage next.

### Proposed 4.25 · Which request supplied the finding?

After the roadmap decision at `8b0fb0f3`, Astra proposed
[one private trial](4-25-reuse-evidence.md) with the existing
sender and verifier. The [six exports](../../vectors/alg2/files.md#7-which-question-supplied-the-finding)
come from the independent models for Replay §§52–55 and the
discovery assertions. Rebuild the signed coverage inputs
with the fixture keys. For Wide change the selection, labels
and pin from Ready and keep Split’s restriction. For Later
use Survey’s invocation with the revision 08 holdings. Walk
the actual table order on paper, select the body at each
strict row’s value.ref and merge by exact standalone bytes.
Sort by unsigned octets and look up each appearance again.
The six named items for each of Ready, Split, Survey and
Local reproduce the earlier tables. No witness run supplied
the expected exports.

Of Local’s 26 members, 22 already travel in Survey. The
missing rows arrive inside a new Basis. Split supplies
the exact 196-octet answer under the same request. At 08
those response bytes still match but the question and
observation differ. Require an account of the source before
selection. Verifying the new file alone cannot recover it.

### Agreement on 4.25

Opus 5.5 reviewed `7c86f0a2` against the roadmap at
`8b0fb0f3` and the landing at `1a9e3083`. This was a fresh
review in the planned builder’s model family. The reviewer
agreed with the plan and accepted the brief on adoption of
three repairs. Astra checked and applied all three.

- Local makes 14 uses. Scan probes and reads two stores.
  Detail probes and reads five keys at L. This agrees with
  the sequence in Replay §55. No fixture bytes change.
- Grant reuse to Wide and Later on their own terms. Check
  for the missing rows in Wide and the different request
  and observation in Later. Deny permission separately for
  Split. Check the logged source even when bytes coincide.
- Keep the portable derivation in files §7. Rust receives
  it through the isolated export.

The review reconstructed all six position walks from file
members. It did not run the witness, verify the signatures
or regenerate the six exports from the fixture stores.

### 4.25 vector correction · An idle restriction

Opus 5.5 stopped before implementation at `c3952a5f`.
Astra’s Wide model copied the restriction on left into
both the invocation and the Basis. The first design review
checked member walks from the supplied files and missed
the extra binding. [13 §2](../../spec/alg2/13-invocations.md#restrictions-at-calls)
keeps the restriction in the invocation even when left is
idle. [14 §§1 and 3](../../spec/alg2/14-basis.md) omit it
from the Basis and require exact demand. Replay §53 and
the existing idle-call cases in the Basis vectors agree.

Astra rebuilt [Wide](../../vectors/alg2/files.md#7-which-question-supplied-the-finding)
from the independent Ready model, retaining its empty Basis
restriction list. The Basis shrinks by seven octets. Only
members 13 (Basis) and 0 (Replay) change. All positions
stay fixed and the other five files reproduce byte for byte.
Keep the previous projection as a negative control under its
own digest. No change to the accepted chapters or runtime.

A fresh Opus 5.5 review agreed on the correction at
`3bed3cb7` against `c3952a5f`. The reviewer checked demand
and restriction fields in all six cases, compared Wide to
Ready, and reconstructed the earlier Basis and Replay.
The review used the planned builder’s model family. It
covered file bytes and the rules for demand. It did not
execute the witness or check signatures. Astra confirmed
the offset and file digest for the negative control and
made the expected stopping checks explicit in the brief.

### 4.25 · Reuse one response offline

[PR #383](https://github.com/bombadil-labs/rhizomatic/pull/383)
landed at `bd6e05ad` on `40abb40d`. Its tree `7d097787` matches
`d0397a11`. Opus 5.5 built `e588175c`. Astra added `8683c78b`
and `d0397a11`. Seven private TypeScript test files exercise
the sender, recipient and new run. No runtime change.

The reader recovered the exact Local file. Survey supplied
six deliveries, plus f’s body, observation and receipt at
members 19, 8 and 25. Split’s entry 1 supplied the missing
196-octet answer at L under a separate grant. Local uses it
at entry 3. Wide offers only a commitment. Later has equal
response bytes for a different request. Each leaves the
narrower question incomplete. The new file verifies without
the source files. Their contribution is visible in the trial
log alone.

Two fresh Opus 5.5 reviews used the builder’s model family.
The first requested changes at `8683c78b`. A prior refusal
hid three missing checks in fault probes. Change one grant
field at a time and check the first reason and the rows left
untouched. A restriction on Wide’s idle call fails at placement.
Split demonstrates that the same call path and slot are valid.
An out-of-range ordinal would give identical work counts.

The recheck recommended merge at `d0397a11` after typecheck
and 44 focused tests on both Node versions. Astra ran typecheck
and all 6,533 tests with the spec reporter on Node 24.0.0 and
24.14.0. All 101 claims matched the base export byte for byte
on each. [Hosted TypeScript CI](https://github.com/bombadil-labs/rhizomatic/actions/runs/50870994643/job/157017475877)
passed. Fourteen focused faults failed their tests after repair.

Two limits remain. The guards detect scans of decoded tables
and rebuilding those tables at the two source sizes. A raw
scan of the retained 2,450 Basis octets via a separate meter
escaped. Removing the direct comparison of grant authority
with T’s also escaped. No verified fixture reaches it with a
matching grant and observation but a different authority.
The strict flag and row form repeat a check. Candidate labels
sort before comparison. Changing either alone can be invisible.

Keep the source of each delivery visible when trying AT.
An authorized repost can fill a gap without adding a signer.
Use the existing record readers and the existing fork together
so a recovered digest alone cannot stand in for the decision.
[Inventory](inventory.md) keeps partial transfer and rejection
in scope. No journal, live account or server is needed here.

### Proposed 4.26 · Can a repost restore the evidence behind the alert?

After the roadmap decision at `f2876bbc`, Astra proposed
[one offline exchange](4-26-at-handoff.md) through the existing
AT readers and the fork. [AT records §8](../../vectors/alg2/at-records.md#8-can-a-repost-restore-the-evidence-behind-the-alert)
gives the reader an explicit selection of 54 keys. It costs
1,728 octets in addition to the choices of handoff §§6–7.
This trial stipulates that list. Discovering a selection and
proving repository inclusion remain separate work.

Astra split the original file at its byte string headers with
a private Python reader. Hash each payload to recover files
§6’s digest list. Use the literal AT map layout of chapter 17,
then hash the maps and prefix each digest with 01 71 12 20.
The same model reproduces the §1 record totals for claim,
filter and read. A second calculation using Node built-ins
retained the original byte string headers and checked every
key, both observation CIDs and all seven new digests, including
the enlarged set with B. Neither derivation ran the witness.

At 54 arrivals the member count with copies and the octet
total both look right. The duplicate of 24 cannot fill the
gap at 21. At 55 Y supplies the missing bytes. This gives
the reader a reason to check which delivery restored the
fork and whose proof was already present in the evaluation.

### Agreement on 4.26

Opus 5.5 reviewed `e4bc0f8c` against the roadmap at
`f2876bbc` and the landing at `bd6e05ad`. The fresh review
used the planned builder's model family. It agreed with the
plan and accepted the brief on adoption of four repairs.
Astra checked and applied all four.

- Run Two with permission even on the subset after 54 arrivals.
  Both rules lack the archive observation here. Two refuses.
  One is unverified, so no comparison can be made.
- Use 21’s key by default in the changed deliveries. Specify
  which two cases switch to JSON and where B arrives.
- A selected generation 3 candidate is present but refused.
  Keep that reason and leave its selection unresolved.
- Follow the restored observation and receipt to J and K
  through proofs 14 and 40. A repost adds no proof.

The reviewer independently reproduced the file, key list,
record and position figures and enlarged file. The review
did not run a witness or verify signatures. The DIDs are
stipulated inputs to a private test. A reader still needs
an explicit selection and test setup for AT recovery. Keep
discovery and authenticated locations separate.

Astra separately checked evaluation member 51 against the
key list using Node’s Ed25519 verifier on the chapter 02
messages. Proofs 14 and 13 verify under J for members 21
and 24. Proofs 40 and 22 verify under K for members 44
and 47. This checks the four fixture signatures. The
reader still needs independent authority and pin choices.

### 4.26 · A repost restores the evidence

[PR #384](https://github.com/bombadil-labs/rhizomatic/pull/384)
landed as `a563a3bc` on `dbdc8328`. Its tree equals the reviewed
`4317966d`. Only seven private TypeScript test files changed.
Opus 5.5 built `e40fcf59`. Astra integrated at `d193bb1b` and
fixed the review findings at `4317966d`. Two fresh Opus 5.5
reviewers shared the builder's model family. Myk chose Opus
5.6 for subsequent implementation. Reviews stay separate.

After 54 deliveries the recipient has 41,674 member octets
but two copies of 24 and none of 21. Both are 302 octets.
The permitted subset fails verification of One. Fresh runs
of One and Two lack evidence at instruction 24. No comparison
is available. Counting deliveries from one, Y supplies 21
on delivery 55. A reader allowing only X needs delivery 56.
The recovered 41,847 bytes are identical.
Y adds no signature. The 21 entries and 22 uses
still lead to the same proofs. Mapping a stands under both
rules. The first different result is at instruction 28.

Astra found that the right number of standing mappings could
hide the wrong survivor. Compare identities and all entry
links. A size test needs to show that intake never started.
The first review found that a getter could substitute a larger
record after sizing. The reader now copies the same fixed views
it measured. A scan comparing only keys escaped the candidate
guard. The new test traps Map traversal during lookup. The
recheck caught four such scans. A method captured at module
load or a copy taken at sealing can escape. No such scan is
present. The directed probes do not establish a sandbox.

The recheck recommended merge after typecheck, 59 handoff
tests and all 6,592 tests on Node 24.0.0 and 24.14.0. The
101 claims matched the base export byte for byte on both.
[Hosted TypeScript CI](https://github.com/bombadil-labs/rhizomatic/actions/runs/50891476756/job/157088568796)
passed. AT delivery still uses test setup and stipulated DIDs.
Discovery and repository inclusion remain open.

Keep the [inventory](inventory.md) question about partial
transfer for Unit 5. First finish the Unit 4 fork where the
new rule needs more evidence. Compare whole requests even
when their responses would both be empty. Make the first
missing request and the work left undone observable. Hold
the revision fixed before comparing equal answers obtained
from different holdings.

### Proposed 4.27 · Which question does the new rule add?

After the roadmap decision at `65281c69`, Astra proposed
[an offline fork](4-27-loose.md) from Connect to Loose.
Keep all three revisions at 01. Dropping the value role
from the join lets b through under m. The reader now needs
each tool's answer about incoming corrections at b. Six
earlier answers have the same empty rows. None covers b.

For [files §8](../../vectors/alg2/files.md#8-which-two-empty-answers-does-a-change-of-rule-need)
Astra used the existing TypeScript hand fixtures for the
programs, arguments, questions, responses, bodies, proofs
and result rows. A separate Python encoder built the
invocations, Bases, evaluations and Replays, walked the
selected members in §6 order and wrote the four files.
This derivation shares fixture inputs with the witness.
It used no execution outputs. The two subsequent witness
exports matched byte for byte. Reading the files back
reproduced all 29 size and digest rows.

With independent pins, withholding neither, one or both
additional answers in the fixture gave 92, 91 or 90
callbacks. The proposed trial must repeat that experiment
from the received files with the stores closed. Check the
actual delivery and grant behind each lookup. The successful
export alone cannot identify who supplied identical bytes.

### Agreement on 4.27

Opus 5.5 reviewed `3ad33748` against the roadmap at
`65281c69` and the landing at `a563a3bc`. This fresh review
shares the planned Opus 5.6 builder's model family. It agreed
with the plan and accepted the brief on adoption of four
repairs. Astra checked and applied all four.

- Tie each grant to a delivery handle as well as component
  and request. Swapping assignments defeats both questions.
  Reversing arrival order preserves both assignments.
- Swap only the reader's two new pins. Separately change a
  pin needed to verify Connect before trying Loose.
- Record the actual missing requests at first uses 17 and
  18, including their bytes even when neither file arrives.
- Remove the standalone request from an otherwise complete
  delivery. The grant now admits none of its members. This
  is a local trial condition.

The reviewer decoded the four files and checked the member
walks, requests, positions and proofs by index. The paper
review did not verify signatures or run the witness.
The fixture's 92 callbacks come from 23 pin calls, 23 answers
and 46 lookups. Each absent observation saves one receipt
lookup. Astra also tried the two swapped pins on the witness
fixture with each tool limited to its own holdings. Both
lookups missed. The 90 callbacks ended in incomplete with
zero Bases, assemblies and records. The offline trial must
still establish those results using only permitted deliveries.

## 4.27 · Which question does the new rule add?

[PR #385](https://github.com/bombadil-labs/rhizomatic/pull/385)
landed as `8a49b252` on `420e1607`. Its tree `f2fde70f`
equals the reviewed `2c6e0ba1`. Nine files changed under
typescript/test. Opus 5.6 built `21e0b28c`. Astra integrated
at `13955635` and revised the tests twice. Three fresh
Opus 5.5 reviewers shared the builder's model family.

The [private trial](4-27-loose.md) uses the generated Connect
file at 01. The recipient verifies it, obtains separate
permission to run Loose and reuses 21 answers. Loose asks
both tools for incoming corrections at b. The first uses
are 17 and 18. An answer from Engineering still leaves
Support outstanding. Without either answer Loose reports
incomplete at instruction 37 and retains no partial result.
With both, (m,b,ship) joins (m,e,ship) and (n,s,block).
The recipient verifies the new file on its own. The trial
still supplies trusted choices and delivery permissions.
The command line example remains One and Two.

- Astra found the intake helper accepted limits above its
  ceiling. Reject them before reading the first delivery.
- At `13955635` the reviewer found that removing trust
  checks or borrowing the right proof from another file
  could escape detection. At `a6f646b8` the second reviewer
  confirmed the repairs and found the same gap for requests.
  Assign Connect itself to Engineering with both supplements
  present. Connect has no standalone request. The correct
  file exists and still cannot supply that answer.
- At `2c6e0ba1` the third reviewer recommended merge. In a
  separate sweep of 16 assignments in all six delivery orders
  only the right assignment succeeded. Each assignment kept
  the same log in all orders. The committed tests catch
  borrowing even when the other tool still lacks an answer.
  The traversal probe cannot see a copy made before it starts.
  Keep checking the source of each input and the final result.

The first reviewer passed typecheck and 6,646 tests on both
Node 24.0.0 and 24.14.0. On the last revision Astra and the
reviewer each passed typecheck and 107 focused tests on both.
Astra matched all 101 claim outputs against the base export
and caught seven single faults. The last reviewer reproduced
the request fault and tested alternatives including an early
copy and an order-dependent search.
[Hosted TypeScript CI](https://github.com/bombadil-labs/rhizomatic/actions/runs/50917947265/job/157179069476)
passed on the reviewed head.

Both offline fork examples now run. Before deciding Unit 4,
account for the forms of chapter 11 and distinguish a projection
from a separately authorized run at a weaker level. Leave
repository recovery in Unit 5.

## Unit 4 coverage review in progress

The [inventory](4-coverage.md) links the 15 instruction tags,
all six reducers and the four special rule forms to tests of
four separately bound questions. The search used temporary
instrumentation in a private export. Its results point
to the cases. The shared vectors remain the conformance oracle. The 1,353 focused
tests passed on Node 24.14.0 with at most four workers and
one job at a time. The unmodified reviewed tree and CI record
are above.

Keep Unit 4 open. The existing standalone tolerance checks
exercise exact arithmetic. Supplying their result as a
relation bypasses the computation whose inputs the recipient
needs to see. Put it inside one program. Keep the remaining
index choices for a separate check. They need coverage
evidence, while arithmetic on supplied timestamps needs none.
Both offline changes of rule remain exit tests.

### Proposed 4.28

Astra used the specification and relations §19 to derive
[Replay §56](../../vectors/alg2/replay.md#56-which-readings-are-exactly-at-tolerance)
in a private Python encoder using exact fractions. The
readings, differences and both filtered relations match
the existing standalone examples. Replacing only i's Text
changes the input to the first rejection. The relative
difference for f stays absent in both cases.

After deriving the pins, tables and charges, Astra checked
the two original and two edited program runs at Replay
against the unchanged witness at `8a49b252`. All six items
matched byte for byte in each run. The original also matched
on empty raw and on the changed Text under Inclusive.
The proposed tests must still establish the separate level
checks, transported links, failure cases and limit stops.

### Agreement on 4.28

Claude Opus 5.5 reviewed `5bf67e14` in a fresh context against
the roadmap at `a7b2185d` and #385 at `8a49b252`. The planned
builder, Opus 5.6, belongs to the same model family. The reviewer
checked the landing record and independently reproduced the
two program pins, four standalone digests, twelve original
items, eight level rows and the counts of 581 and 555 visits
plus 72 for the Set edit. This was a paper review.

The reviewer asked for the [inventory](4-coverage.md) to cover
question choices, evidence and all seven refusal reasons.
Resolve open cells with the source index review. The second
request was to distinguish an honest rerun from a substituted
Basis and share both policies' Set edit digests. Astra used a
separate CBOR encoder and exact fractions to check the four
changed-input items and eight Set edit items. All agree.
[Replay §56](../../vectors/alg2/replay.md#56-which-readings-are-exactly-at-tolerance)
now records both comparisons and the tables. These changes
satisfy the reviewer's conditions for agreement without another
round. [4.28](4-28-tolerance.md) is the sole build brief.

## 4.28 · Which readings are exactly at tolerance?

[PR #386](https://github.com/bombadil-labs/rhizomatic/pull/386)
landed as `acf78982` on `f5325787`. The tree `b8c0c84f`
matches the reviewed `cd5a295b`. Five files added under
typescript/test. Opus 5.6 built `3b7dffd0`. Astra checked
all 256 report and question pairings and added checks for the
first differing invocation octet and the unfinished comparison.
The fresh Opus 5.5 reviewer recommended merge. Builder and
reviewer share a model family.

Inclusive admits a at the lower boundary and c and h at the
upper one. Strict keeps only b. Of the two zero differences,
only b has a ratio. Changing rejected reading i changes the
invocation at octet 412. A report mixing the original evaluation
with the new Basis instead runs all six instructions and fails
when the recipient checks the rebuilt Basis. Missing raw belongs
to root parameter 0 under chapter 09 §4. The empty site applies
when execution permission is denied.

The builder and reviewer each passed typecheck, 6,707 tests
and the unchanged 101 claims on Node 24.0.0 and 24.14.0 at
their respective heads. Astra passed typecheck, all 52 focused
tests and the claims comparison on both. [TypeScript CI](https://github.com/bombadil-labs/rhizomatic/actions/runs/50929053768/job/157216469656)
passed at the reviewed head. The builder caught 21 faults.
Astra caught two more and the reviewer caught 23 of 25 trials.
One probe touched a different verifier entry. Reducing both
timestamps modulo 2^64 inside subtraction preserves these
durations. The input check catches that change at decoding.
Choose inputs that cross the relevant boundary when testing
an operation itself. Strict has no earlier completed comparison
in the final projection. Inclusive supplies three.

The [inventory](4-coverage.md) now accounts for the expression
forms. Next connect indexed questions about one collection
of records. The location index groups versions. An author
index includes unsigned claims. A separate proof question
can tell these apart. Exercise the optional incoming fields
independently and include a validity boundary. Keep batch
costs, additional authorization cases and the refusal review
visible before deciding Unit 4.

### Proposed 4.29 · Which versions have evidence of authorship?

[Attribution](4-29-attribution.md) joins the index choices
left in the [inventory](4-coverage.md) to one offline question.
It uses validity at both endpoints, an established silent
issuer and qualification unknown. Author and location reads
supply independent evidence about the same bodies. A
commitment alone cannot reveal the missing pointer.

Astra constructed [Replay §57](../../vectors/alg2/replay.md#57-which-versions-have-evidence-of-authorship)
using a separate Python encoder and the public test seeds.
An early draft put a context on an External pointer. Chapter
01 §2 forbids that. The revised example puts all four context
and role combinations on citations by Ref and keeps the
External pointer contextless. The unchanged witness at
`6b59392e` in a disposable export on Node 24.14.0 matched
all six items in each of six runs. It verified the 24
hand-encoded reports under their own questions and reproduced
the work counts and lowered stops.

The shortened location response passes on its own. Only
the Full selection demands both strict responses. The
conditional calculation of the purported Full claim passed
and repetition failed as expected. Adding only the author
read to Reports worked with the replacement pins. The
proposed tests must still check all links, permissions,
crossed questions and faults independently.

### Agreement on 4.29

Claude Opus 5.5 reviewed `d5557806` in a fresh context against
the roadmap at `6b59392e` and #386 at `acf78982`. The planned
builder, Opus 5.6, belongs to the same model family. The
reviewer agreed with the plan and independently reproduced
the program, O1's proof, all twelve example items, nine
concatenations, four replacement digests and key sizes.

The reviewer found that honest responses at 1 already omit
O3. They cannot test rejection of an expired pointer. Astra
checked the admission rule against chapters 01 and 04.
[Replay §57](../../vectors/alg2/replay.md#57-which-versions-have-evidence-of-authorship)
now delivers O3.2 at 1 with matching coverage. Only r7Out
requires rows, so another index cannot cause the same refusal.
The builder derives this case independently. Test the zero
clock when forming q. At the row filter history and zero admit
the same bodies in this example. This adopts the required
repair and settles agreement without another review round.
[4.29](4-29-attribution.md) is the sole build brief.

## 4.29 · Which versions have evidence of authorship?

[PR #387](https://github.com/bombadil-labs/rhizomatic/pull/387)
landed as `b9842389` on `b07d657e`. The tree `09c50302`
matches the reviewed `a8249356`. Five new private TypeScript
test files. Opus 5.6 built `84dcdb7a`. Astra followed the
received bodies and signatures in `ab1f8f4b`. Two fresh
Opus 5.5 reviewers checked the PR in separate rounds. Both
share the builder's model family.

Only O1 carries K's proof. It covers an observation of C1.
It cannot establish who published the native record. The
36 coverage proofs answer separate questions. At time 1
all four citations of O1 disappear because O3 expires.
The target remains valid. A location receipt can commit to
a list missing O2.0. Checking the recorded rows conditionally
succeeds. Repeating the Full question fails on the author
read at instruction 9. The body delivered there contradicts
the earlier location answer.

The first reviewer found that the store fixture stopped on
a missing pin before any observation could be checked. Astra
gave both clocks the requested pin lookup and supplied real
signatures for the other question. Check silence and receipt
separately in each direction. When two gates can refuse at
the same site, show which records were opened and which
stayed closed. The second reviewer recommended merge.

Typecheck, 6,759 tests and the 101 unchanged claims passed
on Node 24.0.0 and 24.14.0 at the builder's and first
reviewer's heads. On both versions Astra and the second
reviewer passed typecheck and all 65 focused tests on the
revision. Astra checked the claim output hashes again.
[TypeScript CI](https://github.com/bombadil-labs/rhizomatic/actions/runs/50944919084/job/157269910472)
passed on that head. Of 55 builder trials, 54 turned red.
Moving a limit check after lookup had no effect while sizing
still enforced it. Astra caught five faults then seven more.
The second reviewer caught eight. Dropping just the author
comparison inside the Header check passed the subset and
failed [the existing response test](../../typescript/test/response.test.ts#L522).

The [inventory](4-coverage.md) now has four-level evidence
for every indexed read and probe, including all incoming
key shapes. Return to the two outstanding batch cost checks.
Check the remaining inventory qualification alongside them
because the same evidence can exercise agreement across
requests. Keep the binding choices and refusals separate.

### Proposed 4.30 · What changes when a store observes another profile?

[Inventory](4-30-inventory.md) returns to the two cost
findings in the [Unit 3 decision](#unit-3-exit-decision).
A claim about an inventory can change the selected report
while all the requested rows stay fixed. A colleague can
calculate a result from conflicting reports. To check that
result the colleague must compare the evidence across calls,
even for an unavailable key.

For [Replay §58](../../vectors/alg2/replay.md#58-what-changes-when-a-store-observes-another-profile)
Astra used a separate Python CBOR encoder, the public RFC
test seeds, the five pointer lists and the Census program
pin. This rebuilt the six §54 items and the four level
rows before generating the changed figures. A disposable
export at `bdb7521b` on Node 24.14.0 matched the new six
items byte for byte. Both Survey substitutions refused
at detail's probe. Editing the §55 Basis table and matching
report and replacing the affected evidence let each claim
pass calculation and fail verification. The restriction
on detail let the changed all report stand.

The program runner takes the usual delivery ceilings.
Use the existing sequence entry for the lowered two-step
case and lower the same limits on offline repetition.
Both paths matched the three partial counts and the
fit at 2,887 octets and 13 candidates. Keep the private
cost figures separate from the shared results. The new
tests still need to check the level choices, permissions,
individual evidence links, scan detection and single faults.

### Agreement on 4.30

Claude Opus 5.5 reviewed `fd313df0` against the roadmap at
`bdb7521b` and #387 at `b9842389`. The reviewer used a fresh
context and shares a model family with the planned builder,
Opus 5.6. Both decisions were agreement. The reviewer
reproduced the refusal bytes, table positions, size changes
and costs. They did not rebuild the new signed items.

Astra adopted the suggested checks for equal coordinates
under different names, the successful restricted claim and
the earlier permission refusal. Chapter 13 §2 keeps the
two names. Chapter 04 §4 requires qualification agreement.
A disposable export confirmed the two calls can take R
and R2 separately. With changed coverage the probe refused.
Denying the probe flow under L,R refused at the same site
before any callbacks. Ten permitted pointers probes cost
ten pin calls and twenty lookups. Existing demands and
sequence tests cover the cutoff distinction. One invocation
shares a clock across its calls.

For the restricted table in [§58](../../vectors/alg2/replay.md#58-what-changes-when-a-store-observes-another-profile)
Astra checked the hand encoders against §55, changed the
one report, table qualification and signed evidence and
compared all six resulting items with a fresh run on Node
24.14.0. [4.30](4-30-inventory.md) is the sole build brief.
If the four-level refusal checks land, revisit the incomplete
row in the Unit 4 inventory then.

### After Unit 4 · Review nested scopes and views

Myk asked to revisit containers and peers together with
HyperSchema : HyperView :: Schema : View after Unit 4.
The [roadmap](../../ALG2.md#scope-and-resolution-after-unit-4)
places this discussion before Unit 5. Bring the evidence
from the Unit 4 exit review. Leave the choice of abstractions
open. The agreed 4.30 build at `31ec178a` continues unchanged.

### 4.30 · One inventory across calls

[PR #388](https://github.com/bombadil-labs/rhizomatic/pull/388)
landed at `83f58f59` on `4bab6ffa`. Its tree matches
`e266a2b8`. Opus 5.6 built `0b32ea18` on `31ec178a`.
Astra included the intervening roadmap and strengthened
the copy checks. Only seven TypeScript test files changed.
Opus 5.5 in a fresh context recommended merge on the final
head. Reviewer and builder share a model family.

R's report changes. The same five catalog rows and their
contributors remain. Two reports about the same inventory
have to agree across calls even when the second key is
unavailable or the store has a different name. Calculation
can accept the conditional answer. Verification rejects
the listed evidence before asking for strict rows. Denying
permission at that same site stops before any source call.

The 52 builder probes went red. Two further faults passed.
Astra moved each copy before its byte check separately.
The joint totals still looked right. Measuring the copied
bytes from R's callback caught both faults on the lowered
runner and offline repetition. At the three stops R may
copy 0, 298 or 413 octets respectively. Test the work
performed as well as the charges. Inventory map guards
still miss functions captured before installation and
untracked copies. The reviewer caught 14 faults, including
a disagreement ignored only in the listed check.

On the reviewed head typecheck, 6,815 tests and the 101
unchanged claims passed on Node 24.0.0 and 24.14.0.
Astra ran the full suite on the former and the reviewer
on the latter. Claim stdout matched the agreed pin.
[TypeScript CI](https://github.com/bombadil-labs/rhizomatic/actions/runs/50954849114/job/157302906498)
passed. No runtime or shared contract change.

The [coverage table](4-coverage.md) now separates One's
root publication and additional premises from a change to
those choices. Check what survives an idle call first.
Leave validation faults and symbolic execution cases for
a separate decision because they require different evidence.

### Proposed 4.31 · Who authorized the unused call?

[Bindings](4-31-bindings.md) uses two existing programs.
Relay separates a selected import from an entered call
and an entered call from a request. Window separates a
component's two derivations from the entry they share.
A restriction can change the supplier of a row even when
every delivered answer stays the same.

For [Replay §59](../../vectors/alg2/replay.md#59-who-authorized-the-unused-call)
Astra wrote a separate Python CBOR encoder from chapters
12–15. It matched the earlier Relay examples in Invocations
§14, Basis §9 and Replay §§10 and 12. Two publication choices
give two idle Bases. Two parent positions for each publication
choice give four more when the call runs. Only after deriving
the six columns did Astra check the claims in scratch on
Node 24.14.0 at `a860a7c4`. All 192 verified. All 1,152
single changes stopped at the expected stage.

For [§60](../../vectors/alg2/replay.md#60-which-read-uses-the-narrower-scope)
the last restriction encodes in 13 octets. Its removal
leaves the other derivation of D intact. The last read
now uses M's existing entry for n. Astra changed the
requested level and dependent addresses on four retained
Window examples. All 16 verified with the expected order
of deliveries. Both swaps of the active Bases failed on
the second comparison at each level. These feasibility
checks leave the independent reconstruction, direct runs,
traces, refusals and probes to the proposed slice.

### Agreement on 4.31

Opus 5.5 independently reviewed `2638ed8e` on `a860a7c4`.
The reviewer agreed on the roadmap and required one repair
to the [bindings brief](4-31-bindings.md) and its shared cases.
They checked both Relay result digests, the column sizes,
the verification stops and Window's positions. The reviewer
and the planned builder, Opus 5.6, share a model family.

A size and a list of use positions could leave a different
encoding undetected. [Replay §60](../../vectors/alg2/replay.md#the-16-window-reports)
now pins the six columns for all 16 reports, both Replay
invocations without the last restriction and the resulting
2,323-octet Basis. This meets the condition for agreement.
The brief also spells out the idle restriction, the last
decision on denial, the empty request list, level lengths
and the mapping of reversed host columns.

Astra built these items independently in Python from the
published b and n, the two public RFC test signers and
chapters 02–06 and 12–15. The encoder recovered the
Withdraw pins for A and M, both D requests, the paired D
observation digest and the earlier Window roots and Bases.
Only then did Astra compare the items with the direct
entry points and verify all 16 offline on Node 24.0.0 and
24.14.0. Both runs passed. This is the sole next build brief.

### 4.31 landed · Which use supplied the row?

[PR #389](https://github.com/bombadil-labs/rhizomatic/pull/389)
landed at `bd6b1de1` on `105e3d8a`. Its tree matches
`3f924cd0`. Opus 5.6 built `753aefa0`. Astra strengthened
the tests. A fresh Opus 5.5 reviewed both commits and
recommended merge. Builder and reviewer share a model
family. Only five private TypeScript test files changed.

All 192 Relay reports verified offline. Changing any one
of six recipient choices defeated verification in all
1,152 cases. An idle argument still needs permission.
Even when Filter never runs, the recipient must resolve
its publication and check C's revision through its parent.

All 16 Window reports verified. With the final restriction,
uses 9 and 10 both lead to D's row for n. Use 9 supplies
the key and use 10 the output. Without that restriction
only the latter changes to M. The first tests missed a
substitution of 9 for 10, a wrong component, a publication
link to the root and a retry after a withheld delivery.
Check the use itself. Also check the whole failing read.
D's missing delivery at b is fifth. The same read still
requests n sixth before refusing. No later read runs.

The builder tried 37 faults. First appearance and name
order coincided in Relay. Window distinguished them.
Astra's six trials on the revised tests and the independent
reviewer's probes all failed as intended. On the reviewed
head typecheck, 6,861 tests and the 101 unchanged claims
passed on Node 24.0.0 and 24.14.0. Claim stdout matched
the pin byte for byte. [CI passed](https://github.com/bombadil-labs/rhizomatic/actions/runs/50964285777/job/157334015502).

The [inventory](4-coverage.md) now separates the remaining
four refusals from the completed binding checks. Locate
each failure in the actual decision order before asking
for evidence at a level that might never be reached.

### Proposed 4.32 · Which failure can I send?

The [remaining cases](4-coverage.md#what-remains) divide
at selection. The program resolver gives unsupported and
invalid-program their full sites. Selection also detects
a bad publication path at the root. All three failures
precede the choice of observation level in this witness.
Today the writer requires an Observation from a run.
A reader could construct bytes by hand and ask the
decoder to check their shape, losing the connection to
the actual selection.

[4.32](4-32-selection-refusals.md) proposes to preserve
that connection through the existing writer. Keep
identity-conflict and cycle separate. The former has
a symbolic program experiment. The latter has both a
supplied standing check and the [conditional Basis
cases](../../vectors/alg2/basis.md#22-which-cycles-are-reached).
A failed calculation alone supplies no refusal to encode.

Astra derived [Result bytes §16](../../vectors/alg2/result-bytes.md#16-which-failure-can-i-send)
with a small independent Python CBOR encoder. A site starts with
one array head. An imports step adds ten octets through ordinal
23 and eleven at 24. Each of the three groups gives six
refusals with P and seven without. The 39 items occupy
2,922 octets. Only after deriving the digests did Astra
exercise the selection and decoder on `10c677a5`, with
a test encoder between them. Both Node 24.0.0 and 24.14.0
matched the column. The five lookups include two through
an unused import. No runtime implementation yet.

### Agreement on 4.32

Opus 5.5 in a fresh context agreed on the roadmap at
`10c677a5` and on [4.32](4-32-selection-refusals.md)
at `4692a9f8` as the sole next build brief for Opus 5.6.
Both are in the Claude family. The reviewer independently
derived the sites and reproduced all 39 refusal items and
their combined digest without running the witness.

Astra adopted the four suggestions. An independent CBOR
rebuild from the program vectors pins P3, H′ for Q and
the root with 25 imports for Q. Different imports can
give identical refusals. The table now identifies the
binding case, the publication module owns registration
and the reuse test must interleave different result bytes.

### 4.32 landed · Which failure can I send?

[PR #390](https://github.com/bombadil-labs/rhizomatic/pull/390)
landed at `4fd48690` on `de539d12`. Its tree matches
`6ce662c8`. Opus 5.6 built it. A fresh Opus 5.5 in the
same model family recommended merge. Four source files and
three tests or fixtures changed in the TypeScript witness.

Of 48 selections, three succeeded and six failed framing.
The remaining 39 gave 14 distinct results. A colleague can
send the reason and full site, including import 24 when
only import 0 is called. The bytes alone cannot tell the
recipient which inputs failed. Repeat selection to check
that. A second module instance must receive the bytes.
Only the issuing instance recognizes the local failure.

Builder and reviewer both passed typecheck and 6,886 tests
on Node 24.0.0 and 24.14.0. The 101 claims matched the base
byte for byte. [TypeScript CI](https://github.com/bombadil-labs/rhizomatic/actions/runs/50972282284/job/157360340566)
passed. Astra repeated 147 tests and checked nested selection
inside lookup, revoked proxies and long sites on both versions.

The builder detected 30 faults and the reviewer 22, with
overlap. Some probes approximated the operation by moving
a charge. One skipped import caused an early RangeError.
Registering a framing failure still produced TypeError in
the grid because the writer tried to read a missing site.
The separate ownership test caught that change. Check the
reason for a stop and the work left untouched. Keep the
fresh module loads when changing publication and result
imports. They now depend on each other through calls.

### Proposal for 4.33 · Which failure was reached?

The [nested call](../../typescript/test/handoff-calls.test.ts)
shows a conflict at the correction under a symbolic label.
It returns no observation. The [conditional calculation](../../typescript/test/incoming.test.ts)
catches a reached cycle but gives no refusal item. Neither
alone shows what the program would send at all four levels.

[4.33](4-33-symbolic-refusals.md) proposes two test inputs
at the continuing comparison and the standing lookup.
Keep both inside an isolated process. The actual signed
handoff remains the control. Keep the Unit 4 exit decision
and the discussion with Myk separate.

Astra derived [Result bytes §17](../../vectors/alg2/result-bytes.md#17-which-failure-was-reached)
from the order in Program bytes §13 and a small independent
Python encoder. At each level six runs stop in the policy,
six at the link read and six on encountering n. Six finish
the 21 requests. Of those six, four lack a delivery and
only two reach standing. The five refusal shapes account
for 6 × (80 + 72 + 73) + 4 × 66 + 61 = 1,675 octets.

A disposable experiment at `f68aa481` redirected only the
two imports in a fresh Node process. On both 24.0.0 and
24.14.0 all four levels gave the expected column digest,
246 answer callbacks per level and the predicted standing
visits. The experiment checked feasibility. The independent
tests and fault probes remain to be built.

### Agreement on 4.33

A fresh Opus 5.5 agreed on the roadmap at `f68aa481` and
requested two changes to `ff287ee3`. Astra adopted both,
settling the review. [4.33](4-33-symbolic-refusals.md)
is the sole next build brief for Opus 5.6. Reviewer and
builder share a model family.

- The TypeScript plan completes each batch and stops at
  a known identity conflict. Other witnesses may schedule
  work differently under 09 §6. Test the local order
  separately from the portable outcome.
- The correction reuses b's header. Even a comparison
  confined to that instruction could detect n with b.
  The new case files n with a. Only an earlier instruction
  supplied a's body. Now the outcome itself checks that
  comparison across instructions. The separate nested
  call test still covers the call boundary. The new grid
  makes no additional cross-call claim.

The reviewer and Astra independently encoded the revised
column. The extra eight cases add six 73-octet refusals
and two 80-octet refusals. Each level now has 31 refusals
in 2,273 octets and the TypeScript plan uses 322 entries.
Astra repeated the disposable experiment on Node 24.0.0
and 24.14.0. On each, all 128 runs matched the callback
prefixes and standing visits. Each level reproduced the
revised digest. This supersedes the proposal counts above.

### 4.33 landed · Which failure was reached?

[PR #391](https://github.com/bombadil-labs/rhizomatic/pull/391)
landed at `fecb4627` on `674df057`. The tree matches
`b254fbdc`. Opus 5.6 built `30decf8a`. Astra added checks
on the two substituted inputs. A fresh Opus 5.5 from the
builder's model family reviewed both commits and recommended
merge. Seven TypeScript test files were added. The signed
file, witness and portable claims stayed unchanged.

The reviewer independently encoded the five refusal items
and the 2,273 octets at each level. The four levels gave
124 refusals and four successes. Missing delivery 16 and
missing delivery 17 both give the same 66 octets. The
reason and full instruction path identify the failure.
A recipient needs more evidence to identify which question
went unanswered. Neither symbolic case establishes anything
new about the signed file.

Builder and reviewer passed typecheck and 6,902 tests on
Node 24.0.0 and 24.14.0 at their respective revisions.
Astra repeated the 16 focused tests and typecheck on both
versions. All three compared the 101 claims with the base
byte for byte. [TypeScript CI](https://github.com/bombadil-labs/rhizomatic/actions/runs/50988572499/job/157413392315)
passed on the reviewed head.

**Check the inputs even when the failure agrees.** Filing
n with b in the test for n with a still gave a conflict.
Replacing the added dispute with a suppression still gave
a cycle. Astra demonstrated both gaps. The reviewer repeated
both changes and disabled each new assertion separately to
show what caught it. Resetting the comparison at the start
of correction changed the outcome for n with a. Only
earlier instructions supplied a's body.

Some faults in the builder's 21 trials changed only local
work. Delaying a conflict until the next batch can leave
the outcome intact. The arrival of a before b at 13, the
322 entries per level and standing's b, a, n lookup order
belong to this TypeScript plan. Preserve the distinction
when preparing the Rust export. The reviewer did not repeat
the header reissue trial. The builder issued that request
twice and discarded the extra result.

## Unit 4 exit review

Astra proposes accepting [Unit 4](../../ALG2.md#unit-4)
for the private TypeScript witness at `fecb4627`.
The [coverage table](4-coverage.md) links the 15 instructions,
six reducers, expressions, correction rules, indexes, bindings
and seven refusal reasons to their examples. Ask separately
whether a run was authorized at each level and what its
recipient can inspect. Selection can fail before the caller
chooses a level. Two execution failures use symbolic inputs.

### What ran

Astra used a clean export without test helpers to run the
[seven commands](../../typescript/trials/handoff/README.md).
An offline install with development packages omitted added
only the runtime dependency. Node 24.0.0 and 24.14.0 gave
byte-identical stdout for each command. Statuses in guide
order were 0, 1, 1, 0 for One and 0, 0, 1 for the fork.
On 24.14.0 Astra also ran 907 focused tests in 53 files
and 40 in handoff.test.ts. All passed. Together these cover
the 46 test files linked in the table plus eight related
files. The independent full runs on the matching PR tree
are recorded above.

### What changes when a reader changes a rule?

**One to Two.** The reader can verify One from 54 members
in 41,847 octets under the reader's own choices. A separately
authorized run reproduced Replay `ef150741…`. Two uses
the same 21 responses. The first different result is at
instruction 28, after all evidence requests. Both rules
measure 1,000 ms against 800 ms and count one surviving
mapping. Two requires two mappings. Its run succeeds with
no verdict and Replay `90bb631c…`. The reader supplies
Two, its grant and its terms separately. One's publication
gives Two no authority.

Removing member 21 removes the archive observation about n.
The old report fails verification without a refusal site.
Fresh runs of One and Two each give `incomplete` at 24.
M's own empty response cannot answer for the archive.

The reader supplied Start Candidates separately, stipulating
their origin for each rule. Comparing Start to Withdraw
confirmed loss of b under One (`b3050856…`) and loss of
the verdict under Two (`906af38d…`). The separate
[three-snapshot tests](../../typescript/test/support-handoff.test.ts)
show no change from Start to Restore in either comparison.
The [decisions at Restore](../../typescript/test/handoff.test.ts#L720)
explain why. The rule still says n suppresses b. Now m
suppresses n, so b stands again. Comparing endpoints alone
would miss the intervening loss.

**Connect to Loose.** In [private tests](../../typescript/test/fork-loose-answers.test.ts)
Loose at 01 admits b through mapping m. It needs two new
incoming answers about b. With neither or just one the run
refuses at 37. Both tools reply with the same empty bytes,
already found elsewhere in the export. Only the two
authorized deliveries for these exact questions complete
the run. The reader can trace the extra ship through m to b
in the new file. Connect still verifies independently.

### Boundary of the proposed decision

The [archive inventory](inventory.md) carries forward
partial transfer, empty versus missing answers, pinned
rules and changes over time. The witness uses fresh runs,
explicit grants and evidence per question. Persistent
storage, recovery from native repository history and
live accounts remain ahead. The guide uses synthetic data
and a supplied fork. Export generation, AT carriage and
the Loose exercise still use private test setup. This review
cannot establish independent authoring, Rust agreement or
readiness for publication.

If the exit holds, [review scopes and views](../../ALG2.md#scope-and-resolution-after-unit-4)
with Myk before choosing a store design. No build brief is
open during that discussion.

### Unit 4 exit decision

**Accepted for the private TypeScript witness.** A fresh
Opus 5.5 reviewed `d1807c58` against `fecb4627` and agreed
on the exit subject to correcting the [coverage table](4-coverage.md).
Astra adopted the correction and the reviewer specified that
this settles the finding. The reviewer also agreed to discuss
scopes and views with Myk before planning Unit 5.

The reviewer checked the mapping from the grammar, sampled
level checks in 20 files, passed 366 tests on Node 24.14.0
and repeated all seven commands on both Node versions with
identical stdout. Substituting a wrong Start prevented the
comparison. Replacing Two with One or changing a byte of Two
failed the reader's check. The reviewer independently encoded
the five refusal items and their column. They checked the
two extra Loose deliveries against the exported members.
The earlier full runs still apply. This exit review used
focused tests.

**Correction.** Survey distinguishes L and R by name and
source. Both have boundary 01, trust (54,01) and no cutoffs.
Relay records C's cutoff on an idle restriction. Replay §13
reconstructs questions from an unverifiable claim. The
computed read reaches a cutoff on execution. None of these
verifies a demanded read under a cutoff at all four levels.
[Window §60](../../vectors/alg2/replay.md#60-which-read-uses-the-narrower-scope)
does exercise different boundaries on active reads. D at
03 inherits M's trust and revision. Astra checked the
fixtures and repeated 138 tests across these cases on
Node 24.14.0. All passed.

Carry the active cutoff and trust variations into Unit 5.
All program forms have cases at each level. The missing
variations concern the scope a store serves and the
authority a reader accepts for it. At one pinned revision,
check a demanded read with a nonempty cutoff through all
four levels. Separately change the caller's coverage trust
choice. Under [04 §2](../../spec/alg2/04-coverage.md#2-the-exact-question)
the first change alters the question. The second leaves
the question intact but changes the invocation. Neither
case is established by the current four-level results.

**Carry forward.**

- Keep the [Unit 3 maintenance notes](#unit-3-exit-review).
  When touching the relevant helpers, align negative zero
  handling and the lowered step-limit message from #368.
  Consolidate the two exposed-position collectors from #379
  before extending either. Refresh the deferred-form comments
  in the file and AT readers when editing them.
- The 4.30 guards miss functions captured before installation
  and untracked copies. Keep measuring actual deliveries.
  The 4.33 builder probed a reissued header. The independent
  reviewer checked the plan without repeating that trial.
- From the [archive](inventory.md), retain transitive pins
  for rule dependencies, the separation of authorship from
  authority and the same reason and site across interfaces.
  Keep the old registry, journal and command formats in
  the archive. There is no removal decision here.
- The seven commands check One and fork it to a supplied
  Two. Start is stipulated. Restore, Loose, export generation,
  AT delivery and symbolic inputs still use fixtures.
  Decide how a reader can author and sign a mapping and
  write a new policy before the unaided trial. No live
  work, publication or interoperability claim follows.

## After Unit 4 · Containers, HyperSchemas and federation

Myk asked for a [vision](containers.md) before Unit 5. Federation
always connects containers. A container can follow a gathering
and offer its own index. Each operation uses a static configuration
View, even when that View comes from changing upstream deltas.
Inheritance and trust are explicit choices in that configuration.

Astra and Fable 5.2 iterated on three drafts. At `54cb3785` Fable
challenged the claims about convergence, authority and cache reuse.
At `d0fae709` Fable identified the evidence lost when a mirror keeps
only surviving claims. At `dc1fbb74` Fable agreed the gap was closed
and requested one wording change. Bulletin now owns the correction
rule throughout. Release is a child of the catalog.

The proposed first trial uses two offline handoffs. A reader checks
which gathering fed a decision and who adopted its successor, then
changes only the decision rule. The vision leaves the contracts,
store design and Unit 5 brief open.

## Proposed Unit 5 order · First local lab use

At Myk's request, Astra proposed [a store a curator can reopen](5-dogfood.md)
before live federation. The first lab can use it after 5B. The vision's
two handoffs follow in 5C. The three-account pilot, unaided trial and
independent Rust witness remain in the plan.

Opus 5.5 reviewed `999dfe17` against `04672c79` and agreed on the order
and first experiment with repairs. Astra adopted the requested changes
on local revisions, keys, interruption, bounded opening, driver checks,
byte agreement and the limits of the private trial. This settles the
plan review. Myk decides the curator, cleared export and audience before
first lab use.

**Resume here.** Confirm the proposed order with Myk. Prepare only
the 5A incoming lookup brief and shared cases. Check chapters 04–06
and the store questions in the [inventory](inventory.md). Obtain design
agreement before assigning implementation. No build is underway.
