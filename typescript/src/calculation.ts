// The conditional calculation of a Basis: spec/alg2/14-basis.md §3 steps 2–4, under the local
// policies of docs/alg2/4-12-calculation.md, docs/alg2/4-13-incoming.md,
// docs/alg2/4-14-endpoints.md and docs/alg2/4-15-source-pointers.md. A demanded correction is
// calculated whatever its rule needs among the pair's Refs, value parameters, matching incoming
// Pointers, the four endpoint fields, the source's pointers and the rows of each exists or
// correlate operand.
//
// Exists (docs/alg2/3-48-program-grants.md). Each exists operand of a demanded correction is a
// demanded relation parameter or an earlier result of the same instance; its actual Value is bound
// after the value parameters and charged as operand rows with D and roles, at each appearance. The
// rule session of the correction builds one index per site on its first visit and shares it by
// every later pair of that correction alone; every site runs at every pair, as in a run.
// calculationExists gives a pair's exists site: its operand position, checked link and Value, the
// typed key E (kept on a miss), the complete group and the hits as positions in the operand;
// calculationExistsRow any row of the operand with its typed key F, requested or not.
//
// Correlate (docs/alg2/3-49-program-correlate.md). Its operand is bound and charged as an exists
// operand is, in the same appearance order. A correlate site, like a pointer site, gives each pair
// its one pointers(n) read in S, even under an empty operand. The site evaluates E on every union
// row i of that read. The first eligible judgment builds the index once, after the first E or
// immediately for an empty source. F runs on every operand row. Later pairs in this correction
// share the index. With no eligible judgment there is no key work. Every i tests the entire group.
// calculationCorrelate gives the operand link and Value, the pair's source read, every hit (i, j)
// and the union rows with a hit; calculationCorrelatePointer row i's typed key E (kept on a miss),
// complete group and hits; calculationCorrelateRow any operand row with its key F. calculationSourceRow
// and calculationSourceContributor follow i to every copy and back.
//
// calculateBasis takes a sealed BasisInputs of ./inputs.ts (4.11) and an optional meter. There is
// no ambient or caller-supplied response, hook, lookup, decision, previous run, proof check or
// invocation. To start from bytes, decode with ./basis.ts (4.9), resolve the program closure
// independently and run 4.11 first; a negative there already defeats the calculation. Local and
// received items take the same path. The trusted recipient has permission to examine and calculate
// on this material. The answer is a sealed BasisCalculation or a single negative { ok: false }
// with no reason, site, partial data or diagnostic. Both leave the inputs usable. No execution
// grant, verified flag, run, observation, wire item, semantic refusal or evidence handle results.
// A pass says only what follows from these rows: a conditional row never becomes an authenticated
// one, and body validity, implied rows, signers, inventory agreement and authorization wait for
// verification against a run.
//
// Order. Misuse first, TypeError: a forged or proxied meter or description, then a limit that is
// not a lowering. Then the supplied entries are indexed once.
// Then the demanded instances run from the root, each marked instruction once in declaration
// order, each call in place: every argument once in the imported parameter order (ignored ones
// included), value arguments evaluated in the caller, relation arguments taken from their
// producers, then every selected port of the child, each linked to its own child output. The root
// binds only the arguments the Basis carries, at their original ordinals: a value parameter it
// leaves out stays unbound and is never read (4.11 guarantees it), with no placeholder; children
// are bound completely. Reads use the actual typed key Set at that point and the effective slot of
// their instance: each key in typed Set order, then each component in slot order, a lookup of the
// complete triple (component, index, exact encoded key pair, schema and every constraint
// included) for every logical use, repeats included. The first absent triple is a negative at
// once. An empty key Set gives a typed empty result and no use. The responses of one read merge
// by whole typed row (the strict union of ./value.ts buildUnion), keeping every contributor, each
// key's range and every completed miss; distinct Pointer rows stay distinct under typed equality.
// No implied-row, body, signer or inventory check. After the last demanded instruction any entry
// with no use is a negative. Then the actual outputs and then the candidates are compared with
// the claimed ones, each record in its Text order, by full canonical typed equality (Numbers by
// reduced numerator and denominator, empty relations included), stopping at the first mismatch.
// No claimed result is read as an operand, and no digest stands in for equality.
//
// A correction (docs/alg2/4-13-incoming.md) runs in place with the actual D and roles and the
// instance's S, H and P, its rule bound once in its own instance: sparsely at the root, where an
// absent parameter stays unbound because no node of the rule refers to it, completely in a child.
// D is reached. With roles, each reached Ref is visited once in queue order: for every role in
// typed order and every component of S in slot order, one charged lookup of the incoming key
// {role, target = Ref(t)}, context omitted, through the same index, uses and charges as a read; the
// first absent triple is a negative at once. Then the rows of the visit, in use then row order,
// form one pair per source in first encounter order, each keeping every distinct Pointer under full
// typed equality (positions and contexts as supplied, never collapsed by position) in chapter 01
// Pointer order with every contributor. Each pair is taken once in encounter order. Its selected
// endpoint fields come first, in field order sourceHeader, sourceSigners, targetHeader,
// targetSigners (docs/alg2/4-14-endpoints.md): body(n), proof(n), body(t), proof(t). Each
// (index, Ref) is read once per correction, on first use, through H for a body and P for a proof:
// its whole width is reserved, then each component in slot order is charged and looked up as a read
// is (the first absent triple a negative at once), the one-key strict union formed and projected
// once: None or the one Header for a body, the Set of distinct signer fields in key octet order for
// a proof (the empty Set on a complete miss), every Proof row kept. A later field, a later pair or
// a self-pair shares the read and its Value. No signature, proof decoding, body inference or
// Header check: an impossible Header or opaque proof contents are calculated as supplied. The
// resolved pair of the rule's exact type is assembled and sized. Then, for a rule with a pointer
// site anywhere (hidden, losing and ignored ones included; docs/alg2/4-15-source-pointers.md), the
// pair takes its one strict pointers(n) read in S: numbered on first need within the correction,
// apart from ordinary and endpoint reads, the whole |S| reserved, then each component charged and
// looked up in slot order with the {ref n} key (the first absent triple a negative at once, even
// when another component answered or an earlier test already won), the keyed responses merged into
// one typed union by whole row with every copy kept, in its row order, never indexed by position.
// A later pair with the same source, at the same or a later visit, reuses the read and charges
// nothing for it. The union is calculated as supplied: an empty answer alongside incoming rows of
// n, a position no body could carry or a role outside the request stays. The pair is then judged:
// every test runs, a matching site on every member of its own group and a pointer site on every
// row of the source union, p its Pointer; the first true test, otherwise the fallback, decides.
// Every hit is recomputed for each pair. A dispute or suppression queues
// its source on first reach. Then standing over the
// complete reached graph (./internal/standing.ts): an admitted cycle is a negative at that
// instruction; otherwise survivors, causes and decisions. No evidence, revision, store or grant is
// synthesized and no supplied row becomes verified: these groups are not 3.30 groups and the sparse
// binding is never a BoundRule.
//
// Inspection. Direct positional access; a bad position throws RangeError and a forged or proxied
// handle TypeError; values, run handles and the 4.11 description are sealed and shared, arrays
// fresh. calculationInputs gives the description (instances, slots, components, links of the
// checked declarations: see ./inputs.ts and programInstruction of ./program.ts).
// calculationArgument tells an absent root parameter from a bound one; calculationInstruction an
// idle site from an executed one, with its typed result and the landed OperationRun, ValuesRun or
// SummaryRun (decisions, rejected rows, pairs, groups, contributors and collected producers), its
// read, or a call's child, arguments and ports; calculationArgumentItems (docs/alg2/3-54-call-items.md)
// the List and Set item links of one value argument of a call, evaluated in its caller on the values
// bound from the received Basis (a root parameter the Basis omits stays a hole), null on an idle
// call after every check; calculationTestItems and calculationSiteItems (docs/alg2/3-55-rule-items.md)
// the List and Set item links of one evaluation inside a correction rule at pair p of correction c,
// on the received inputs (see judgmentTestItems and judgmentSiteItems of ./value.ts for the roots,
// coordinates, errors, work and storage); calculationResult links each returned port to its
// own output of the child. calculationField gives the actual value behind every observed field.
// From a read: its site, local slot, index, keys, union, ranges per key and the contributors of
// each union row as (use, response row). From a use: its read, generating key, slot position,
// component, table position and response size. From an entry: every use in execution order, and
// with calculationQuestion its question without revision. calculationUseKind tells an ordinary
// read's use from a correction's incoming or endpoint use; each of calculationUse,
// calculationIncomingUse and calculationEndpointUse refuses the other two kinds with TypeError. An
// incoming use gives its correction, instance, instruction, local slot, visit, role row, slot
// position, component, entry and response size; an endpoint use its correction, instance,
// instruction, endpoint read, index, local slot (H or P), slot position, component, entry and
// response size; a source use (calculationSourceUse) the same with its source read and slot S.
// All four kinds share one global numbering in execution order; each accessor refuses the others. Ordinary read ordinals count
// ordinary reads only. From a correction (calculationCorrection): its operand links, slots and
// components, actual D and roles, checked rule and the parameters actually bound, endpoint mask and
// read count, reached Refs, visits, pairs and the range of all its component uses (incoming and
// endpoint); calculationVertex gives each reached Ref in traversal order with its visit, the range
// of its incoming block alone (an unvisited Ref: the correction's first use and none), pairs, the pair that reached it, its causes row and standing; calculationPair
// each pair in encounter order with its record, members, test outcomes, winner or fallback,
// disposition, admission, effect, decisions row and the read behind each field;
// calculationPairField a field's read and shared Value, or that it is unselected; calculationMember a member's Pointer and every
// contributor (use, row); calculationHits the members satisfying one site; calculationIncomingRow a
// received row's pair and member; calculationCause a causes row (typed order) with the decisions
// row behind each element and every decision at its target; calculationDecision a decisions row's
// pair. calculationEndpointRead gives a read's index, Ref, slot, components, global use range,
// completed misses, response union, projected Value, elements and every (pair, field) it answers in
// encounter then field order; calculationEndpointElement the union rows of an element (Some at 0,
// a signer in Set order), ascending; calculationEndpointRow a union row's element and every
// (global use, local row) contributor. calculationEndpointContributor follows that address back
// to the correction, read, union row and element. For source pointers: calculationPair names the
// pair's source read or null (no source question); calculationSourceRead gives a read's Ref, slot,
// components, global use range, completed misses, keyed union and every pair using it in encounter
// order; calculationSourceRow a union row's Pointer and every (global use, local row) contributor;
// calculationSourceContributor follows each such address back to the correction, read and union
// row; calculationSite gives each site's kind and hits, a matching hit a member of the pair's group
// (in 4.13's typed Pointer order) and a pointer hit a union row of the pair's read. Inspection copies requested lists from stored
// positions, without sorting, projecting or searching the table.
//
// Probes (docs/alg2/3-64-ready.md). With a demanded probe the 4.11 check admits all three response
// forms (the pair, the digest or null) and still checks every supplied pair, even an unused one; with
// strict demands only a digest or null fails there as before. A demanded probe charges its keys, takes
// one of the 16 steps, its width and keys × width uses, charges each key pair per use and looks up
// each (component, key) in key then slot order; a missing entry stops. Its disposition comes from the
// form (a pair or a digest is complete, null unavailable) and its qualification from the entry; no
// row reaches it. Every strict use, in a read, correction or discovery, requires the pair: a digest or
// null stops the calculation at that use. After the run an entry never used, or a pair beside probe
// uses alone, is refused. calculationUseKind gives "probe"; calculationProbes, calculationProbe,
// calculationProbeReport (report → use) and calculationProbeUse (use → entry, its form and report)
// follow both directions by direct lookup. Counters: probeSteps, probeUses, probeReports, probeNodes
// and probeLinks; the names on `probe`.
//
// Discoveries (docs/alg2/3-62-echoes.md). A demanded discover charges K and roles, takes one of the 16
// steps and the width of S, checks the reached Set's room and reserves |K| × |roles| × |S| uses at the
// instruction; then, from the received rows alone, the queue of execution: at each reached Ref, in
// role then slot order, one charged lookup of {role, target = Ref(t)}; the first absent entry is a
// negative. Each row of each response, in use order, offers its citing Ref; a new one checks the
// Set's room and reserves |roles| × |S| uses before it is queued; a row citing an already reached Ref
// adds a contributor and no request. No body is indexed, no signature checked, no store called.
// calculationUseKind gives "discovery" for its uses; calculationDiscoveries, calculationDiscovery,
// calculationDiscoveryVisit, calculationDiscoveryUse (visit, role row, slot position, component,
// entry, response size), calculationDiscoveryContributors (use, local row) and
// calculationDiscoveryMisses follow it; calculationUse, calculationIncomingUse and the endpoint and
// source accessors refuse its uses with TypeError. Counters: discoveries, discoveryVisits,
// discoveryReserved, discoveryUses, discoveryRows, discoveryLinks, and the union and reached Set on
// `discover`. Outside them: per discovery the queue of Refs and one mark per Ref, the key Set of each
// visit, one borrowed response Value per use and the union's arrays.
//
// Whole-and-parts discoveries (docs/alg2/3-63-inside.md). The seeds reserve (1 + r) × |S| uses each
// for r positive roles (none without roles). At each reached Ref the whole pointers batch is looked
// up first, in S order, stopping at the first absent entry; then every claimed row's position is
// checked in (use, row) order: a negative or fractional Number defeats the calculation there, since
// it can form no Occurrence. Distinct exact positions (bigint, never rounded) are grouped with all
// their (use, row) links, one merge sort per visit; then p × r × |S| more uses are reserved together
// and only then the incoming keys built: Ref(t), then Occurrence(t, i) in increasing order, roles in
// typed order and S at each role. Several claimed rows may name one position, even in one response.
// Only incoming rows offer citing Refs. calculationDiscovery gives the mode and target count;
// calculationPartsVisit, calculationPartsTarget, calculationPartsPointers, calculationPartsIncoming,
// calculationPartsUse and calculationPartsExposed follow the visits, targets and uses by direct
// lookup; calculationDiscoveryUse refuses these uses with TypeError, a bad or −0 position throws
// RangeError. Counters: discoveryPointers, discoveryPointerRows, discoveryPositions,
// discoveryComparisons, with discoveryLinks for the retained ranges. Outside them: per visit the
// position map and its groups, per discovery one visit per demand and the per-row target array.
// calculationDiscoveryMisses optionally takes "pointers" or "incoming". Each parts miss retains
// one extra local demand number, so listing either index costs only the size of its own answer.
//
// Work and limits. CALCULATION_LIMITS, inclusive per calculation; tests may lower them. Program
// budgets shared by every call: 67,108,864 executed expression occurrences (each rule step spends
// one), 8,388,608 operand rows (read keys, relation arguments, D and roles, and every operand
// position, both roles even when shared, charged before the instruction) and 4,194,304 result nodes
// of expand, join, attach and summarize; the landed operation, arithmetic, Number comparison, collect and
// Set limits stay. A walk (docs/alg2/3-61-reach.md) is calculated from its received operands with
// the evaluator of execution: both operands charged first, even with no seeds, its own index
// allowance and 65,536-node output check, and its visits on the calculation's ExpressionWork. Each read when reached: one step against 16, then its width against 1,024 slot
// positions in total, then key count times width against 1,024 uses in total, each checked before
// the work it covers; empty reads count. Each correction when executed: one of the same 16 steps,
// then the widths of S, H and P in that order, then the reached Set's room (65,536 expanded nodes)
// and |D| × |roles| × |S| uses for all seeds together; each newly reached source then checks the
// Set's room and reserves |roles| × |S| uses before it joins the queue. One allowance each of
// 1,048,576 rule steps, comparison components and arithmetic units covers every pair and correction.
// Per correction: 65,536 distinct members per group (checked before insertion), 65,536 pairs
// (checked before insertion) and 65,536 expanded nodes per output (checked after the cycle check).
// Endpoint reads add no step and no slot width: each new read reserves its width against the same
// 1,024 uses before its first lookup and charges its 45-octet {ref Ref} key pair per component use;
// a field using an existing read spends neither. Source reads add no step and no slot width either:
// each fresh read reserves |S| against the same 1,024 uses before its first lookup and charges its
// 45-octet {ref Ref} key pair per component use; a reuse spends neither. Each one-key endpoint or
// source union is checked on its own against 65,536 expanded nodes before use. Each resolved pair
// is checked before judgment, counting a shared field at each appearance. The embedded key pair of every logical use is charged against 16,777,216
// octets in total before its lookup; each key is sized within what is left before its octets are written once. A
// crossing throws ExecutionLimit with no answer; an earlier missing triple decides before any
// later read's limits. CalculationWork counts each step (see its getters) and accumulates across
// calculations and failures; allowances are per calculation.
//
// Outside the counters, bounded by the item, the graph and the reached work. For source pointers: one
// Map entry and a 32-octet copy per source read, its key Set of one element, its responses array
// (one borrowed Value per component), the BuiltUnion arrays (counted in `strict`), the inverse
// positions (one per component row), global miss numbers, one Pointer wrapper per union row (the
// payloads borrowed, never copied per pair or site), one integer per pair for its read and one per
// (read, pair) link, and per judgment one temporary
// environment per source row and the hit lists, each hit an integer. Every hit comes from one
// predicate run charged to the shared rule allowance, so the retained hit lists of a calculation
// hold at most 1,048,576 integers in all (one per rule step). For a correlate site
// (docs/alg2/3-49-program-correlate.md): one index per site and correction (the borrowed operand
// rows, one F key and one group position per row, counted as keys and positions), and per judgment
// one E key, one group number and one start per source row and one position per hit, all charged
// work; each tested combination builds one three-field environment and drops it; the hits of all
// sites stay within the shared rule allowance. calculationCorrelate copies the hit list it returns.
// For endpoint fields:
// one Map entry and a 32-octet copy per endpoint read, its key Set of one element, its responses
// array (one borrowed Value per component), the BuiltUnion arrays (counted in `strict`), the
// inverse positions (one per component row) and global miss numbers, the
// projection's row order and element bounds (n + E + 1 integers and an n-element merge sort
// scratch), one signer array of borrowed Keys, four integers per pair for its fields, one integer
// per (pair, field) answer, and the payload array of each resolved pair (Headers and signer Sets
// borrowed, never copied per field). For a correction: one
// 32-octet copy per reached Ref and its fixed-width index key, one per pair source while grouping
// (its payload is borrowed), the key Set of each visit, one array of response Values per visit, two
// integers per received row while grouping plus one sort array per group and its scratch, one
// Pointer wrapper per member and one pair record per pair (payloads borrowed), the outcome and hit
// arrays of each judgment, the groups handed to standing and standing's own arrays, one decision
// row number per pair and a temporary cursor per visit for the reverse links, and per use and
// per received row a few integers of links. Otherwise: one encoded key pair
// per table entry and per read key; one group record per (component, index); one Value per bound
// argument, result and key element; the union arrays of each read (k + 1 ranges, one size per
// use, two positions per received row); four integers per use and one per entry for the use
// index; and inspection copies proportional to what is returned.

import { calculateWith, CALCULATION_LIMITS, CalculationWork, type CalculateBasis } from "./internal/calculation.ts";
import type { BasisInputs } from "./inputs.ts";

export {
  BasisCalculation, CalculationWork, CALCULATION_LIMITS, calculationArgument, calculationArgumentItems, calculationContributors, calculationEntryUses, calculationField,
  calculationInputs, calculationInstruction, calculationQuestion, calculationRange, calculationRead, calculationReads, calculationResult,
  calculationUse, calculationUses, isBasisCalculation,
  calculationCause, calculationCorrection, calculationCorrections, calculationDecision, calculationHits, calculationIncomingRow,
  calculationIncomingUse, calculationMember, calculationPair, calculationUseKind, calculationVertex,
  calculationEndpointContributor, calculationEndpointElement, calculationEndpointRead, calculationEndpointReads, calculationEndpointRow, calculationEndpointUse, calculationPairField,
  calculationExists, calculationExistsRow, type CalculationExistsFields,
  calculationCorrelate, calculationCorrelatePointer, calculationCorrelateRow, type CalculationCorrelateFields,
  calculationSite, calculationSiteItems, calculationTestItems, calculationSourceContributor, calculationSourceRead, calculationSourceReads, calculationSourceRow, calculationSourceUse,
  type CalculationEndpointReadFields, type CalculationEndpointUseFields, type EndpointField,
  type CalculationSourceReadFields, type CalculationSourceUseFields,
  type CalculateBasis, type CalculationInstructionFields, type CalculationLimits, type CalculationQuestionFields, type CalculationReadFields,
  type CalculationUseFields, type CalculationCauseFields, type CalculationCorrectionFields, type CalculationIncomingUseFields,
  type CalculationPairFields, type CalculationVertexFields,
  calculationDiscoveries, calculationDiscovery, calculationDiscoveryContributors, calculationDiscoveryMisses, calculationDiscoveryUse,
  calculationDiscoveryVisit, type CalculationDiscoveryFields, type CalculationDiscoveryUseFields,
  calculationPartsExposed, calculationPartsIncoming, calculationPartsPointers, calculationPartsTarget, calculationPartsUse, calculationPartsVisit,
  type CalculationPartsTargetFields, type CalculationPartsUseFields, type CalculationPartsVisitFields,
  calculationProbes, calculationProbe, calculationProbeReport, calculationProbeUse, type CalculationProbeFields, type CalculationProbeUseFields,
} from "./internal/calculation.ts";

/** Calculates one Basis from its checked inputs (see the module comment). */
export function calculateBasis(inputs: BasisInputs, meter: CalculationWork = new CalculationWork()): CalculateBasis {
  return calculateWith(inputs, meter, CALCULATION_LIMITS);
}
