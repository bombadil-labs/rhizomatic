# 14 · The identity of an explanation

**Accepted · Generation 2, profile preview.1.** A rule kept one finding. Did it see
another finding and reject it? Did one of the sources return no rows? Was a second
authority consulted and found silent? Each difference matters even if the answer
fits in a single bit.

The Basis item encodes a successful [chapter 10 explanation](10-observations.md#2-what-the-basis-contains).
It carries the inputs needed to reconstruct every logical decision given the pinned programs.
It also carries the observed outputs, so a reader can extract them without running a rule.
The [cases](../../vectors/alg2/basis.md) show which changes survive this encoding.

## 1. One observation

Use the [chapter 02 byte vocabulary](02-assertion-bytes.md#1-byte-vocabulary). The exact array is

    ["rhizomatic.basis", 2, "preview.1", root, publications, at, arguments,
     slots, restrictions, requests, outputs, candidates]

A sequence is an array. Ordinals are nonnegative integers starting at zero.
Use SHA-256 of the entire encoded item as its Basis digest. Apply [chapter 12 §2](12-result-bytes.md#2-equality-and-commitments)
to comparisons and collisions. A refusal at this level uses just the chapter 12 refusal
item and digest. There is no partial Basis item.

**Program and results.** Take root, publications and at unchanged from the
[root invocation](13-invocations.md#1-the-root). Keep even a publication selection
on an unused import. Use exactly the two embedded pairs outputs and candidates of the
[Candidates result](12-result-bytes.md#1-result-content). Their field names recover
both selections under the pin. Restore the chapter 12 prefix to obtain Candidates.
Use its Answer projection as usual.

**Arguments.** In strictly increasing parameter order give one [ordinal, pair] per
demanded root parameter. Use its entire [typed pair](05-typed-bytes.md#1-one-value).
Apply the static rule of chapter 10 §2 even in unchosen expression arms and on empty
relations. A relation parameter is demanded when [chapter 09 §5](09-programs.md#5-what-runs)
marks it, including as the direct operand of a selected output.
Use [] when none are demanded. Child arguments follow from the calls.

**Slots.** Use all root slots in [chapter 13 §2](13-invocations.md#2-source-choices)
order, each a nonempty sequence. Project every component to [name, source, boundary,
cutoffs]. The authority here is the source authority. The choice of whom to trust
appears at Basis through the actual accepted issuers per demanded request. Its
configuration coordinate stays at Replay. Use chapter 13 restrictions unchanged
except that a restriction appears only when the call at its path is demanded.
Include every slot of such a call even if it makes no requests, using the implicit
pass-through rule for any slot without a restriction.

**Deliberate omissions.** The invocation digest would distinguish unused arguments,
undemanded call restrictions, trust coordinates, requested level and batch permission.
Keep all of these at Replay. Also leave out child invocation digests, revisions,
observation pins and evidence authenticating coverage declarations. A verified proof
row produced by an index is part of the response and stays in full.

## 2. The request table

For each distinct triple (component name, index, typed key) demanded in the entire
successful run, include exactly one entry

    [name, index, key, issuers, qualification, response]

Name is the component's Text name. Use the index Text and embedded key pair of
[chapter 06 §1](06-receipts.md#1-request-bytes) with all chosen constraints. Sort
strictly by name and then index, both in chapter 01 Text order, then by the unsigned
octets of the **complete encoded key pair** in lexicographic order, proper prefix
first. This last order can compare different schemas. It applies only to table
ordering. Never use it to order elements of a typed set.

Issuers is a sequence of [Key, spoke] with 32-octet Bstr keys in strictly increasing
unsigned octet order. Include each accepted issuer for this component request.
Boolean false records established silence. True means the issuer supplied the agreed
receipt. Require at least one true. Qualification is the common integer 0, 1 or 2
of [chapter 06 §2](06-receipts.md#2-two-ordinary-assertions). Use the one applicable
response form below.

| Uses of this triple | Response | Meaning for each nonsilent issuer |
|---|---|---|
| Only probes, unavailable | null | Unavailable |
| Only probes, complete | 32-octet Bstr | Complete with this digest |
| At least one strict use | Embedded pair for the full component response | Complete with the [chapter 05 digest](05-typed-bytes.md#3-commitments-to-rows) of that typed set |

Keep the entire typed set in the last case, even on a miss. Require the exact response
schema for the index and key type. Compute its digest with the standalone value prefix.
An omitted table entry says nothing about availability or absence. An empty request
table means no demands on components.

The component name fixes one binding throughout the evaluation. With the common
clock and profile, the triple fixes one q there. The accepted issuer observations
are pinned for repeated demands. All strict uses must have the same component
response. Never collapse distinct responses by digest alone. Different component
names have separate entries even for equal coordinates and rows. A probe sharing
an entry with a strict use obtains only the disposition and qualification, with
the commitment retained in its explanation. It never consumes strict rows.

## 3. Recovering the graph

The table stores each response once. Its key alone cannot identify a dependency. With
permission and the exact program closure, reconstruct the logical graph as follows.

1. Recover the selections from the labels. Use [chapter 09 demand and order](09-programs.md#5-what-runs)
   to recover instances, arguments, parameter uses, bindings and instructions. Keep
   the parent component ordinal on a restriction. For each unchanged slot the
   mapping and ordinals follow from the call and its parent binding.
   Before calculating, require every chapter 13 §2 binding rule decidable from
   the retained fields. One name must denote one projected component throughout.
   Require each strict row to carry its entry's key and match it under the index
   in [chapter 04 §2](04-coverage.md#2-the-exact-question). Require at most one
   distinct Header per Ref across the table. Any violation defeats this check.
2. Supply each logical component use from §2. Restore its full chapter 10 label
   including site, slot, operation and the question **without revision**. Recover
   the latter using the component's source, boundary and cutoffs, the common profile
   and clock, and the index and key. Preserve every generating use even on a table
   hit. A repeated recursive visit has exactly the uses required by
   [chapter 08](08-discovery.md), independent of traversal or caching.
3. Reconstruct the claimed calculation on those responses. Keep the full typed
   intermediate relations and [local links](10-observations.md#local-decisions-and-alternatives)
   logically available, including failed tests, empty groups, alternatives,
   contributors to each element and ineffective corrections. Restore union
   contributors before projection. Follow actual dataflow through calls. Never
   infer a link from equality of two independently produced rows.
4. Require every selection, argument, binding projection and request entry to
   correspond exactly to the reconstructed demands, including the response form.
   Require equality of both output pairs and success on these responses, meaning
   the calculation encounters neither `ambiguous` nor `cycle`. A missing or extra demand,
   an inconsistent calculation or different result defeats this check. Do not fill
   gaps from an ambient source, choose default values for omitted parameters or
   discard an inconvenient entry.

Leave permission, qualification agreement, implied rows and all other chapter 04
evidence and consistency checks to verification against a run.

This checks the calculation **conditional on the recorded inputs**. It can be done
without knowing the revision, verifying the bodies, establishing authority or
checking the truth of a coverage claim. It cannot establish any of them. To verify
a Basis against a run, independently establish the full inputs and repeat the
authorized evaluation, including all admission, coverage and consistency checks.
Require byte equality with its Basis projection. A missing prerequisite leaves that
claim unverified. Neither check grants execution permission or changes a run's outcome.

A recipient allowed to see just the outputs may receive the appropriate chapter 12
projection. A Basis can expose private inputs and rejected alternatives. Withholding
an entry cannot yield a Basis for the same run. Treat the observation as unavailable
at this level if the required contents cannot be disclosed.

## 4. Standalone checks and cost

1. Apply [chapter 02 limits](02-assertion-bytes.md#4-acceptance-and-cost). Require one
   complete restricted CBOR array consuming the input with the literal basis domain
   first. Otherwise give `invalid-encoding`.
2. Require integer 2 and Text "preview.1" next. Missing, mistyped or different values
   give `unsupported`.
3. Require the exact shapes, types, orders and uniqueness of §§1–2, including the
   chapter 12 result constraints, the chapter 13 standalone rules on the retained
   fields and the chapter 06 index and key rules. Check the response type on a pair.
   A violation gives `invalid-basis`. Defer resolution of names against bindings, correspondence to the
   program and demands, row contents beyond typed validity, agreement across
   requests and all evidence checks. A well-formed item alone establishes no run.
4. If supplied an expected digest, require equality or give `address-mismatch`.

For successful runs with unambiguous pins, equal chapter 10 graphs and outputs give
the same entries by projection. Conversely the pin fixes the instructions and
their positions. Induct in demand order through calls. Each needed external value
is a bound parameter or a component response. Within discovery and correction,
each new request and the final judgment follow from the reached rows and the fixed
rules. The table therefore determines all intermediate results and links, including
the outcomes that produce no output row. Equal items give equal Basis observations.

Charge encoded size, expanded types, comparisons and hashing. Charge reconstruction
for every logical use, instruction, call, reached row and link under chapters 07–10.
Small bytes can describe expensive calculations. A host may derive links on demand
and share immutable rows, but must preserve every logical dependency. No enumeration
of paths through a shared result or scan of unrelated source holdings is required.
