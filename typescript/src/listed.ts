// The signed coverage of the entries a prior report lists: spec/alg2/15-replay.md §4 with 06 §§1–4,
// finishing the independent comparison of issuer sets and pins, under the local policy of
// docs/alg2/4-19-replay-coverage.md. It is a local inspection before repetition. It authenticates
// what the listed coverage says and establishes no execution: it can pass for entries the program
// never demands. Rows, actual demands, strictness inferred from use, execution and verification of
// the prior claim are left for a later check, which must bind afresh.
//
// checkListedCoverage takes three inputs. 1. A genuine ReplayQuestion of ./question.ts (4.18): the
// matched evaluation, every recorded request's sealed q and its original recipient column. The
// caller independently authorizes this inspection of the listed questions and has local access to
// the corresponding fixed evidence; nothing here grants permission to query stores, disclose the
// questions or run a program. 2. A synchronous free function of (recipient column position, q)
// returning the independently accepted 3.18 roster (./coverage.ts RosterEntry entries) for that
// binding and question, or null for no established roster. The caller has established the trust
// coordinates' meanings and fixed the pins under 06 §3; stability of its choices for one binding,
// across calls included, is a caller premise. Only the column position and q are passed: an equal q
// never borrows another column's choice. 3. A synchronous free function of an independent copy of
// one Ref over one fixed authorized collection of observation and receipt bodies, returning an
// array of candidate body views or null for absence. No proof input, ambient search, network,
// component route, claimed Basis, response rows, context document, indexed proof or extra file, and
// no producer record as evidence.
//
// The check, in this private order (it prescribes no execution order for a program).
// 1. Host misuse throws TypeError: the meter, any private limits, the description, then the roster
//    and resolver functions, even for an empty table. The check is counted after this preflight.
// 2. In evaluation order each roster is asked for once and snapshotted at once, before any other
//    callback, by the 3.18 rules: its count is bounded (1,024) and charged to the aggregate (4,096)
//    before entries are read, each field is read once from its real view extent and copied, issuers
//    are sorted by unsigned Key and a duplicate issuer throws TypeError. The count, then every
//    (issuer, observer, observation Ref) in order is compared by exact octets with the recorded
//    authority triples. A null or empty roster, a missing pin or any discrepancy is a negative at
//    once, with no further roster call; otherwise every comparison completes before any proof is
//    indexed or any body is asked for.
// 3. The evaluation's authentication count is fitted (4,096 distinct recorded authentications), then
//    its proofs are indexed once by exact Ref, keeping the original positions and complete bytes in
//    wire order within each group. A group may hold several signers, its positions need not be
//    adjacent and no proof is presumed verified. Proofs beside the report never participate.
// 4. One 3.20 comparison (./demands.ts) of the entries as probes, strict ones included, each with
//    its matched q and owned roster, under the genuine 3.18 traversal with real addresses. On each
//    lookup only the first recorded proof for that Ref is selected (or none), by the address 3.18
//    gave, before the resolver gets a copy; a null reply passes null; an array, even empty, passes
//    its body candidates with the selected proof. 3.18 validates body, address, author, proof and the
//    exact question. A first proof that is invalid or a co-signature therefore fails the body, and no
//    later proof can make the exact set pass. This shortcut is private to checking a fixed report;
//    ordinary acquisition is unchanged.
// 5. The traversal is complete: each reached address is resolved once per position and again at the
//    next position; members are followed only from eligible authenticated observations, and every
//    member, issuer and entry is checked even after a semantic failure. Encountered identity and
//    inventory qualification are compared across positions. A failed comparison is a negative; then
//    an unavailable decision at a strict entry is a negative. A false entry accepts either
//    disposition. No result rows are required, even for true.
// 6. The established observation and receipt occurrences of the accepted bodies are grouped by exact
//    Ref (silence has an observation and no receipt; a pass has exactly one receipt per speaker,
//    since two distinct receipts of one issuer for one q differ in disposition, qualification or
//    digest). In authentication order each proof needs a reached body. A first proof rests on the
//    comparison that accepted it. Each additional proof is checked once under chapter 03 with the
//    established Ref and claimed author and must support the author: a co-signature never does, so
//    as in 3.18 a proof whose signer slot is not the claimed author is refused without reaching the
//    Ed25519 predicate. The body is not decoded or hashed again. The first unaccounted or invalid
//    proof is a negative. No receipt, even with another valid signature, replaces a missing
//    observation.
//
// The first proof suffices for the traversal because every proof of one body must authenticate the
// same author in a passing report. At two names one original route may have supplied X and the
// other X′; giving both proofs to both positions could exceed the producer's delivery allowance, and
// one proof per lookup plus one further check of the other proof suffices. This says nothing about
// the sender's deliveries.
//
// The result. A negative is { ok: false } alone: no site, reason, partial evidence or new refusal. A
// host exception or local stop (ExecutionLimit) propagates unchanged with no result. A success is
// { ok: true, description }, a sealed ListedCoverage with the original match (listedQuestion) and
// direct positional access both ways. From entry p (listedEntry): disposition, qualification, the
// complete digest or null and its issuer count; from issuer i (listedIssuer, evaluation order): its
// Key, observer, observation body and receipt body or null for silence; listedOccurrence asks for one
// role and throws RangeError for a receipt on silence. From body b (listedBody): its Ref, exact bytes,
// claimed author and the counts of its two lists; bodyAuthentication gives every authentication
// position of its Ref in wire order and bodyOccurrence every (entry, issuer, role) in entry then issuer
// order. From authentication a: authenticationBody and, through the body's shared list, every
// occurrence it supports. The evaluation itself exposes each proof. There are no route links, and the
// internal one-proof traversal is never presented as the proof set. Each inspection is constant work
// plus the octets it returns, with no scan, callback, decoding, hashing or verification; mutable
// outputs are fresh copies. A forged, proxied or wrong-kind handle or meter throws TypeError; a bad
// position throws RangeError. There is no verified flag, reusable permission, new wire form, file
// reader or change to an earlier entry point.
//
// Work and limits (inclusive, private, lowerable only by tests). The 3.20 limits and one comparison
// budget per check: entries 1,024 (fitted before the first roster call), roster entries 4,096 (as
// each roster arrives, before its entries; 1,024 each). After indexing proofs and before the
// first lookup, charge each q once in full, repeats included. Count every delivered candidate,
// including first proofs and rejected bodies. The comparison allows 65,536 followed members,
// 4,096 candidates and 16,777,216 octets, with the 3.18 per-position ceilings unchanged. The rosters
// are snapshotted once; the comparison uses those snapshots, so no second roster copy is taken.
// Separately 4,096 distinct recorded authentications before the index. Additional proof checks are
// charged on their own counter, independently of candidate delivery. The first crossing throws
// ExecutionLimit before the crossing work. Beyond the earlier work: linear storage and keyed access
// over N authorities, proof entries and body occurrences, at most O(N log(N + 1)), plus linear work in
// the supplied octets; no all-proofs search per Ref and no list of all proof and occurrence
// combinations.
//
// Counters (ListedWork). Its own: checks begun, passes and negatives; roster calls, rosters
// snapshotted, roster comparisons, triples compared and octets examined; authentications indexed and
// distinct Refs; resolver calls and null replies; additional proofs checked and those supporting the
// author; distinct bodies, occurrences and links sealed; inspections and positions examined.
// demands counts the 3.20 comparison exactly as a 3.20 meter would: entries, roster appearances, q
// and candidate octets, members, lookups, deliveries, hashes and every Ed25519 verification,
// additional proofs included. A count is charged when its step begins, so a stop leaves it counted; a
// reused meter accumulates through stops and reentry, and allowances and indexes are fresh per check.
// Outside the counters: the copies of each recorded authentication's proof and Ref, the index map,
// the per-position 3.18 caches and evidence, the body and issuer tables, two Int32Arrays per body,
// one per description and the fresh records inspection returns.

import { checkListedFor, ListedWork, type ListedResult, type Resolve, type Roster } from "./internal/listed.ts";
import type { ReplayQuestion } from "./question.ts";

export {
  authenticationBody, authenticationOccurrence, authenticationOccurrences, bodyAuthentication, bodyOccurrence, isListedCoverage, LISTED_LIMITS,
  ListedCoverage, listedAuthentications, listedBodies, listedBody, listedEntries, listedEntry, listedIssuer, listedOccurrence, listedQuestion,
  ListedWork, type ListedLimits, type ListedResult, type Resolve, type Roster,
} from "./internal/listed.ts";

/** Check the signed coverage of the entries one matched report lists (see the module comment). */
export function checkListedCoverage(description: ReplayQuestion, roster: Roster, resolve: Resolve, meter: ListedWork = new ListedWork()): ListedResult {
  return checkListedFor(description, roster, resolve, meter);
}
