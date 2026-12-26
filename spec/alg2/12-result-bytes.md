# 12 · Result identity and portable support comparisons

**Accepted · Generation 2, profile preview.1.** Two readers can reach
the same answer by different rules. They can also agree on the answer while one sees fewer
witnesses. This chapter fixes the bytes that must agree in each case and how to check a
report of a change against the two observations it names.

The [worked bytes](../../vectors/alg2/result-bytes.md) cover a published filter, a nested
refusal and a verdict that loses one witness. This chapter encodes [chapter 10](10-observations.md)
at Answer and Candidates and its declared support comparison. Higher levels project to these
levels. The identity of an invocation, its explanation, replay evidence and package format
are separate contracts.

## 1. Result content

Use the [chapter 02 byte vocabulary](02-assertion-bytes.md#1-byte-vocabulary) and length
limits. Each diagram specifies one complete CBOR item. Quoted words are literal Text.
The three forms are exhaustive.

    ["rhizomatic.result", 2, "preview.1", "answer", outputs]
    ["rhizomatic.result", 2, "preview.1", "candidates", outputs, candidates]
    ["rhizomatic.result", 2, "preview.1", "refusal", reason, site]

Each of outputs and candidates is one [embedded pair](05-typed-bytes.md#1-one-value)
[type, payload]. Its type is a named record. Field names are the exact nonempty root
output labels. Every field is a relation, with its entire Set(Record) type even on zero rows.
Outputs has at least one field. Candidates can be the empty record. The two label sets
are disjoint. Use the strict chapter 01 Text order of field names from chapter 05,
independently in each record. Chapter 09 declaration order still governs presentation.
Never serialize a caller's selection order or sort the rows by encoded bytes.

Use exactly one form at the level claimed. A successful Candidates observation always
includes the candidate record. An empty record means no labels designated. A designated
label with an empty relation is a field. A withheld field cannot be replaced by an empty
relation. To disclose only Answer, use the first form with the unchanged outputs pair.
Dropping a selected answer label requires a different selection.

A refusal has the same form at every level. Use the lowercase Text reason and the site
from [chapter 09 §4](09-programs.md#4-validation-binding-and-sites). A site is an array of
[section, ordinal] pairs. Section is one of "parameters", "slots", "imports", "instructions"
or "outputs". Ordinal is a nonnegative integer. The empty array denotes the outer root.
Use the whole path in order. Neither key diagnostics nor the program pin are part of this item.

| Reason | Site shape |
|---|---|
| "unsupported" | Zero or more imports steps |
| "invalid-program" | Root, or zero or more imports steps followed by one declaration step of any section |
| "invalid-binding" | Root, or zero or more instructions steps followed by a parameters, slots or instructions step |
| "identity-conflict", "incomplete", "ambiguous", "cycle" | One or more instructions steps |

These are structural requirements. Checking the actual declaration, selected labels,
types, demand and result requires the invocation. A malformed result item, a program
framing failure under chapter 11 §6, a failure of publication admission, an interruption
and a decision to withhold data supply no result item. In particular, "unsupported" in a well-formed refusal describes what the evaluating
profile observed about a supplied program. The outer profile still identifies this format.

## 2. Equality and commitments

The result digest is SHA-256 of the entire §1 item, with no auxiliary bytes. Its payload
is the 32 raw digest octets. A successful Answer uses the first form even if obtained by
projection from a stronger observation. A Candidates digest commits to both records.
Use the Answer digest for answer content identity. Retain the level with a digest.
The refusal digest identifies only its reason and site.

Field order, row order and component representations are fixed by the embedded types.
The three forms have different tags. At a fixed level two observations therefore have
equal result bytes exactly when chapter 10 says they agree. Compare the actual canonical
items where available. A digest cannot establish the absence of a collision. Unequal
items at one digest must never be combined or resolved by choosing one.

A program pin, publisher, revision or observer can change while an answer digest recurs.
A result digest alone provides no authority, proof of execution, cache permission or basis.
A reader reporting that a particular run produced these bytes must bind that claim to
the run separately.

## 3. One comparison in a specified direction

For a [chapter 10 §4 comparison](10-observations.md#4-comparing-declared-support) use

    ["rhizomatic.support", 2, "preview.1", before, after, outcome]

Before and after are each one side record, with this exact order.

    [expectedPin, verdictLabel, supportLabel, unit, actualPin, observation]

The first four fields are the proposed alignment. ExpectedPin is a 32-octet Bstr program
pin. The next three items are Text. Keep even conflicting choices so that an incompatible
comparison can be reported. ActualPin is the accompanying 32-octet Bstr root pin or null
if unavailable. Use only the evidence fixed for that side. A claimed pin must not be
inferred from the expected one. Program pins and result digests have distinct roles even
when their payloads have the same length.

| Observation | Meaning |
|---|---|
| ["answer", digest] | Supplied Answer success with this result digest |
| ["candidates", digest] | Supplied Candidates success with this result digest |
| ["refusal", reason, site] | The refusal of §1, given directly |
| ["missing"], ["withheld"], ["interrupted"] | The corresponding absence of a semantic outcome |

Use missing when no evaluation took place, including after a framing or admission failure,
or when no observation was supplied and no other status is known. Use interrupted when a
started evaluation halted without an outcome. Use withheld when the holder declined to
disclose an observation.

Each digest here is a Bstr of 32 octets. For a Basis or Replay success use its Candidates
projection. If only Answer is disclosed, the comparison has only that input. Never silently
downgrade a supplied Candidates observation because both labels happen to occur in outputs.
Use null for an absent actual pin independently on each side. The sides themselves record
the two statuses and any available pins, including on failure.

Apply the [chapter 10 comparison checks](10-observations.md#4-comparing-declared-support)
in order. The outcome has exactly one of these forms.

    ["status"]
    ["insufficient-observation"]
    ["incompatible-comparison"]
    ["changes", Q, V, W, addedVerdicts, removedVerdicts,
                       addedSupport, removedSupport, unmatchedBefore, unmatchedAfter]

- Use status if either observation is not a success. Do not inspect the successful side's
  rows to decide this. A refused run never supplies six empty relations.
- For two successes, an absent actual pin or an unavailable requested relation produces
  insufficient-observation. Search only in the supplied level. An empty but present relation
  is available. A missing label has priority over wrong schemas or unit names.
- Otherwise apply the pin, distinct label, schema and unit checks. Any violation produces
  incompatible-comparison. Only a valid comparison yields changes.

Q, V and W are [chapter 05 type items](05-typed-bytes.md#2-schema-and-payload) for question,
verdict and witness. Each of the six following items is a Set **payload** under the
indicated schema. Write the type items only once. For the first two use the set of
named records (question Q, verdict V). For the other four use the set of named records
(question Q, verdict V, witness W). Thus one row is [q,v] or [q,v,w] with typed payloads
in that order. Include empty arrays. Use strict chapter 01 order, including inside each
row. Compute exactly the six relations of chapter 10, without collapsing different
verdicts of a question or pairing witnesses across verdicts.

The comparison digest is SHA-256 of the entire comparison item. It binds direction, both
observations at the disclosed levels, the proposed alignment, unit names and outcome.
It does not identify the events that supplied those observations. Two identical reports
of repeated inputs can themselves be published as distinct acts. The person interpreting
a unit or aligning policies remains responsible for that choice.

## 4. Decode and check

For either standalone item check in this order.

1. Apply [chapter 02 limits](02-assertion-bytes.md#4-acceptance-and-cost). Require exactly
   one complete restricted CBOR item consuming the input and an array beginning with the
   expected literal domain. Otherwise give `invalid-encoding`.
2. Require the integer 2 and Text "preview.1" in the next two positions. Otherwise give
   `unsupported`. A decoder error never encodes itself as a semantic refusal.
3. Require the exact form, fields, types, orders and payloads above. Reject a violation
   as `invalid-result` or `invalid-comparison` in the corresponding domain. For comparison
   decoding require status iff at least one side lacks a success. With two successes and
   either actual pin null require insufficient-observation. For two successes with both
   pins present, permit any outcome except status at this step. Check the structure
   of changes against its stated Q, V and W. Defer the comparison calculation, including
   checks of empty or unequal unit names, label distinctness and availability, agreement of
   input schemas and pins, to verification. Never reorder, repair or supply missing rows.
4. If given an expected digest require exact agreement or give `address-mismatch`.
   Return the decoded item and digest only on success.

An encoder requires the same well-formed inputs and emits only the prescribed bytes.
Encoding a claim of changes requires the specified comparison. Decoding by itself checks
the representation. It does not validate the claimed calculation.

To **verify a comparison**, independently establish the two side records, including the
direction and alignment, from the intended inputs. Require exact agreement with the report.
Resolve each referenced success to its exact §1 item at the given level and digest, even in
a status report. For a choice between unequal matching items report an identity conflict.
If the required observation cannot be obtained, the report is unverified. A missing file
during verification cannot turn an originally successful comparison into a reported
insufficient observation or an empty delta. With both sides established recompute §3 and
require byte equality with the entire comparison. A different calculation or a substituted
side fails verification. These are checks of a report, outside the evaluator's refusal
channel. Comparing two accepted reports of answers establishes only what follows from those
inputs. Independent verification that the programs produced them requires replay.

Charge bytes, expanded types, ordering comparisons, every inspected input and the comparison
work of chapter 10. A compact digest does not bound the cost of checking its referent. No
comparison needs an ambient search, a cross product of support rows or an unrequested read.
