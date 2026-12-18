// Standalone invocation and call identities: the two checks of spec/alg2/13-invocations.md §4
// for items of §§1–3, under the local policy of docs/alg2/4-5-invocation-items.md.
//
// decodeInvocation takes the expected domain ("root" for ["rhizomatic.invocation", ...] or "call"
// for ["rhizomatic.call", ...]), one byte view and optionally the expected SHA-256 and a meter. It
// returns a sealed InvocationIdentity or exactly one refusal. This is the only way to obtain an
// identity: there is no constructor from host records, no verified flag, no run handle and no
// sender. An identity is a claim about a run. A correct digest establishes none of the program,
// publication admission, authorization, child entry, demand or argument provenance; verifying a
// claim means reconstructing the item from the authorized run and comparing bytes (13 §4), which
// this slice leaves for later.
//
// Inspection gives the kind, fresh copies of the exact bytes and the 32 digest octets, and every
// decoded field in its original order. A root has its pin, publications (import paths of exact
// bigint ordinals with their Refs), arguments, outputs, candidates, level, time (null or an exact
// bigint), batch permission, root slots of components [name, source, boundary, cutoffs, trust]
// and restrictions (call paths of instruction ordinals, the child slot and each retained entry
// [i] or [i, name, boundary, cutoffs]). A call has its parent digest, its instruction ordinal and
// its arguments. Import paths and call paths are separate fields under separate names. Each
// argument is a checked Value, shared; everything else is a fresh array, record or byte copy.
// Inspection decodes, hashes, looks up and calls nothing. A field of the other kind throws
// TypeError; a bad position throws RangeError.
//
// Checks (13 §4, in order). Host arguments first, TypeError for misuse: a forged meter, a domain
// other than the two, a non-Uint8Array or detached input or digest, a digest of any length but 32.
// The true extent of the input is bounded by the octet ceiling (ExecutionLimit) before the input
// and digest are copied once; the identity owns that snapshot even when the caller's views share
// or overlap storage, and frames, decodes, hashes and retains the same snapshot. Then: one
// complete restricted array with the expected literal domain first (invalid-encoding), the
// integer 2 and "preview.1" (unsupported), the exact shape and contents (invalid-invocation), and
// finally the supplied digest (address-mismatch). A pair or cutoff fault after framing is a shape
// fault. The whole item is hashed once, after every shape check, a mismatch included; nothing is
// hashed on a refusal before that. A refusal returns only its reason. Nothing received is
// repaired, sorted or normalized.
//
// Shape (13 §§1–3 and the brief's six local checks): exactly 13 items in a root and 6 in a call;
// 32-octet pin, Refs and parent; publications [path, Ref] with paths strictly increasing in
// lexicographic order of mathematical ordinals, a proper prefix first ([] allowed, gaps allowed,
// a Ref may repeat); each argument one embedded [type, payload] pair under 3.2, any type, an empty
// relation keeping its type; outputs nonempty and both selections strictly increasing and
// disjoint; level exactly "answer", "candidates", "basis" or "replay"; null or an integer time;
// a Boolean batch; root slots nonempty, components exact five-item arrays with Text names
// (empty Text allowed, U+FEFF and normalization preserved), nonempty source, boundary, trust
// authority and trust choice, cutoffs [op 0–4, integer time, Bool] strictly ordered by op, signed
// time, then false before true (the empty list and contradictory cutoffs allowed); no repeated
// name in one root slot, and a name repeated across slots only on a byte-identical component;
// restrictions [path, slot, retained] with nonempty call paths, strictly ordered by path then
// slot; retained nonempty with strictly increasing parent ordinals, each [i] or
// [i, name, boundary, cutoffs], the explicit narrowing names of one list distinct. Ordinals are
// nonnegative integers of any size, exact as bigint. Deferred to reconstruction: existence,
// declarations, effective slots, actual narrowing, omission of unchanged bindings, inheritance
// and every other name comparison involving a restriction. No program or holding is consulted.
//
// Work and limits: private ceilings per item, inclusive, in INVOCATION_LIMITS. Exceeding one throws
// ExecutionLimit with no identity. Framing finishes before the generation and profile; the
// structural ceilings apply only inside the shape check, which visits fields in item order and
// checks each sequence's count against its remaining allowance before reading an entry. The first
// fault or crossing met decides. An argument pair is read and checked completely (128 type levels
// and 65,536 nodes of its own) before its nodes join the aggregate, so a fault inside the crossing
// pair is invalid-invocation; the crossing stops before the pair is retained or the next is read.
// Each item has its own Work: one fraction budget across all its arguments, fresh for the next
// item even on the same meter; the Number comparison guard is the landed one. Strict order uses
// adjacent comparisons and disjointness uses one ordered pass. A compressed radix tree indexes
// each name by its exact UTF-8. Each input octet incurs at most one branch lookup or one comparison
// inside an edge. The first occurrence supplies the fields for every repeated component check.
// No all-pairs scan, digest shortcut, global cache or search beyond the input. Retained storage
// is the snapshot, the decoded fields (byte fields are views into it) and the checked Values.
//
// An InvocationWork meter shows items begun, input octets, copies, framing, hashes and hashed
// octets, argument pairs and their typed work including fraction units, publication entries,
// import and call path ordinals, selected and designated ordinals, slots, components,
// restrictions, retained entries, narrowings and cutoffs, ordering comparisons and integer
// octets, the disjointness pass, name checks and octets, component comparisons and octets
// compared. nameBranches + nameComparedOctets is bounded by nameOctets. The pair reader frames
// each argument once more within the snapshot (pairScans inside framedOctets).
//
// Temporary storage includes one tree for all root slots and a separate tree per retained list.
// Each tree has a root and at most two extra nodes per distinct name. Edges refer to byte spans.
// Reader.integer temporarily copies each bignum magnitude and builds a hex string. integerOctets
// includes the encoded integer, while copiedOctets excludes that scratch copy. Field arrays and
// inspection copies also consume space outside the counters.

import { decodeInvocationWith, INVOCATION_LIMITS, InvocationWork, type DecodeInvocation, type IdentityKind } from "./internal/invocation.ts";

export {
  callInstruction, callParent, identityArgument, identityArguments, identityBytes, identityDigest, identityKind, identityLength,
  invocationAt, invocationBatch, invocationCandidates, invocationComponent, invocationComponents, InvocationIdentity, invocationLevel,
  invocationOutputs, invocationPin, invocationPublication, invocationPublications, invocationRestriction, invocationRestrictions,
  invocationSlots, InvocationWork, isInvocationIdentity,
  type Cutoff, type DecodeInvocation, type IdentityKind, type InvocationLevel, type InvocationRefusal,
} from "./internal/invocation.ts";

/** Checks one supplied item of the expected domain, with an optional expected 32-octet SHA-256 (see the module comment). */
export function decodeInvocation(domain: IdentityKind, bytes: Uint8Array, expected?: Uint8Array, meter: InvocationWork = new InvocationWork()): DecodeInvocation {
  return decodeInvocationWith(domain, bytes, expected, meter, INVOCATION_LIMITS);
}
