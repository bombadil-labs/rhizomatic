// Portable comparisons of declared support: the bytes of one directed comparison of two disclosed
// results (spec/alg2/10-observations.md §4, 12-result-bytes.md §§3–4) under the local policy of
// docs/alg2/4-3-support.md.
//
// compareSupport takes before and after, in that order. Each side supplies an expected program
// pin, a verdict label, a support label, a unit name, an actual root pin or null, and one
// observation: a PortableResult of ./result.ts or "missing", "withheld" or "interrupted". No
// digest alone can supply a success, and nothing is looked up, inferred, aligned by position or
// executed. Each property is read once per side, in that order, and each pin's 32 octets are
// copied when read; Text must be well-formed and is kept exactly, empty or conflicting. A
// malformed host input, a forged handle or meter throws TypeError; host exceptions escape. The
// outcome follows 12 §3 in order, even when faults coexist:
//
//   status                    either side lacks a success; no successful row is inspected;
//   insufficient-observation  either actual pin is null, or a requested label is not a field at
//                             its disclosed level (an Answer searches outputs, a Candidates success
//                             both records; a present empty relation is available);
//   incompatible-comparison   a side's two labels are equal, an actual pin differs from its own
//                             expectation, a unit is empty or the units differ, or the schemas fail
//                             (exactly Set{question Q, verdict V} and Set{question Q, verdict V,
//                             witness W}, Q and V equal within each side, Q, V and W across sides,
//                             empty relations included). Pins and labels may differ across sides;
//   changes                   the six relations of 10 §4.
//
// Only changes compares rows. Each side record keeps all six fields on every outcome, the exact
// success level and digest, or the refusal's reason and full site. The report is the canonical
// item of 12 §3, sized before its output is allocated, with Q, V and W written once and all six
// Set payloads, and SHA-256 over the whole item. Nothing encodes caller-supplied changes.
//
// decodeSupport checks one supplied item with an optional expected SHA-256 under 12 §4 and the
// 4.2 host and framing rules: invalid-encoding, unsupported, invalid-comparison, address-mismatch,
// in that order. The outcome form is checked against the two side records before any set payload:
// a nonsuccess requires status, two successes forbid it, and two successes with a null actual pin
// require insufficient-observation. Each of the six payloads is checked in strict typed order at
// every depth. No calculation is repeated on receipt: a structurally valid false report decodes.
//
// Inspection gives the outcome, fresh side records, the exact types and the six checked relations
// of a changes outcome, the length, fresh bytes and the digest. A report holds no input result,
// observation, route, authority or run, and no verification flag. Inspection never recomputes.
//
// Calculation: two ordered passes, each linear in the supplied rows. With A and B the verdict rows
// and S and T the support rows, splitting each side's support against its own verdicts costs at
// most |A| + |S| and |B| + |T| pair comparisons and merging the verdicts by the full pair at most
// |A| + |B|; walking the two retained witness groups of each continuing pair together costs at most
// one witness comparison per retained row. So with n = |A| + |B| + |S| + |T| the two passes
// use at most 2n row comparisons and O(n + 1) temporary positions: one retained count per verdict
// and the retained and unmatched rows of each side. No product, group rescan, sort or hashing of
// rows. The schemas are compared once per report, before any row.
//
// Private ceilings, inclusive, in either direction: 16,777,216 octets for the whole report and
// 1,024 steps per refusal site; on receipt each implied relation has 128 type levels and 65,536
// expanded type and payload nodes, the Set and its named row counting as in 3.1 although only Q, V
// and W travel. The numeric guards and one fraction budget cover the whole decoding; a reused Work
// keeps its landed behaviour; other allowances start fresh. Excess throws ExecutionLimit with no
// report. A host Text is bounded by its UTF-16 length before its UTF-8 length is measured, and
// that before anything is written. The level and node ceilings cannot be crossed when computing,
// because every computed relation is a subset of a field that already fit its result's own pair.
// Fractions can cross the budget when two results are combined. While sizing, count their stored
// width products per appearance across all six sets against one fresh reader's allowance. This
// predicts receipt without spending the sender's fraction budget. Removing rows can also create
// new neighbours. If the maximum widths could exceed the comparison guard, check adjacent elements
// in typed order before allocation. These extra checks cost at most one comparison per output row
// plus one per nested Set element and are counted on ValueWork separately from the two passes.
//
// Work: a SupportWork counts compared side pairs, decodings, result fields examined by label
// lookup, supplied rows (once per input position), pair and witness comparisons (including
// repeated visits during the merge), the rows of each output, site steps and the input and
// output octets. Its ValueWork counts the typed work
// of schema checks, comparisons and reading or writing the sets; that ValueWork's Work the octets
// framed, copied (pins, digests, the input snapshot, received byte strings) and hashed. Outside the
// counters: when computing, the six output row arrays and the temporaries above; the envelope and
// sides are written directly into the space reserved in the measured report. On receipt
// the outcome item is framed a second time by the set reader, and the snapshot and frozen side
// records are kept; inspection copies.

import { compareSupportWith, decodeSupportWith, SUPPORT_LIMITS, SupportWork, type DecodeSupport, type SupportReport, type SupportSideInput } from "./internal/support.ts";

export {
  isSupportReport, SUPPORT_CHANGES, supportBytes, supportChange, supportDigest, supportLength, supportOutcome, SupportReport, supportSide, supportTypes,
  SupportWork,
  type DecodeSupport, type SideObservation, type SideStatus, type SupportChange, type SupportDecodeRefusal, type SupportOutcome, type SupportSide,
  type SupportSideInput,
} from "./internal/support.ts";

/** One report from before to after (see the module comment). */
export function compareSupport(before: SupportSideInput, after: SupportSideInput, meter: SupportWork = new SupportWork()): SupportReport {
  return compareSupportWith(before, after, meter, SUPPORT_LIMITS);
}

/** Decodes one supplied item, with an optional expected 32-octet SHA-256 (see the module comment). */
export function decodeSupport(bytes: Uint8Array, expected?: Uint8Array, meter: SupportWork = new SupportWork()): DecodeSupport {
  return decodeSupportWith(bytes, expected, meter, SUPPORT_LIMITS);
}
