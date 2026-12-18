// Standalone evaluation and Replay items: the two checks of spec/alg2/15-replay.md §5 for items of
// §§1–3, under the local policy of docs/alg2/4-16-replay-reader.md.
//
// decodeReplayItem takes the expected domain ("evaluation" for ["rhizomatic.evaluation", ...] or
// "replay" for ["rhizomatic.replay", ...]), one byte view and optionally the expected SHA-256 and a
// meter. It returns a sealed ReplayItem of the requested kind or exactly one refusal. This is the
// only way to obtain an item: there is no constructor from host fields, no verified flag, no file
// intake and no producer. An item is a claim about a successful run. A well-formed item establishes
// none of it: the readers request nothing from a store, check no signature, search for no proof,
// execute and produce nothing, decide no authority, interpret no premise and grant nothing. Named
// objects stay unresolved; bindings, the actual demand set and every other item stay unchecked. The
// two readers are independent: a Replay item is never checked against an evaluation or a Basis.
//
// Inspection gives the kind, fresh copies of the exact bytes and the 32 digest octets, the length,
// and every field in received order. A Replay gives its evaluation and Basis digests. An evaluation
// gives its invocation digest; its revisions [name, revision]; its context record as a checked
// Value; its requests, each with its name, the position of its exact name in the revision list,
// its index, its key as a checked Value, its strict flag and every authority [issuer, observer,
// observation Ref]; and its authentications, each the complete 167 proof octets with its signer,
// Ref and signature octets. Checked Values are shared; everything else is a fresh array, record or
// byte copy. Inspection by position scans no other entry and decodes, hashes, looks up and calls
// nothing. A field of the other kind or a forged handle throws TypeError; a bad position throws
// RangeError. sameReplayItem compares two items of the same kind by length, then octets through the
// first difference inclusive; no digest shortcut; items of different kinds throw TypeError.
//
// Checks (15 §5, in order). Host arguments first, TypeError for misuse: a forged or proxied meter,
// a domain other than the two, a non-Uint8Array or detached input or digest, a digest of any
// length but 32. The input's true extent is bounded by the octet ceiling (ExecutionLimit) before the
// input and digest are copied once; the item owns that snapshot even when the caller's views share,
// overlap or shadow storage, and frames, reads, hashes and retains the same snapshot. Then: one
// complete restricted array with the expected literal domain first (invalid-encoding), the integer
// 2 and "preview.1" (unsupported), the exact shape (invalid-evaluation or invalid-replay), and
// finally the supplied digest (address-mismatch). A refusal returns only its reason, with no field,
// digest, site, nested refusal or partial item. Nothing received is repaired, sorted or normalized.
// The whole item is hashed once, after every shape check, a mismatch included; nothing before that.
//
// Shape. A Replay is exactly five fields, its last two 32-octet byte strings naming the evaluation
// then the Basis; equal digests and zero octets are accepted. An evaluation is exactly eight fields:
// a 32-octet invocation digest; revisions [Text name, nonempty Bstr], strictly increasing by name in
// Text order (unsigned UTF-8, a proper prefix first; empty Text, U+FEFF and normalization kept;
// equal revisions under different names and unrequested names allowed); the context, one complete
// canonical embedded pair, read whole before its type must be a named record (empty or any valid
// fields, Bytes verbatim, no relation, label or declaration rule); requests [name, index, key,
// strict, authorities], each name present in the revisions (decided as soon as it is read), one of
// the seven indexes, the key a canonical pair with one of the index's exact key schemas, strictly
// increasing by name, then index (Text order), then the complete encoded key pair (unsigned
// octets), strict a Boolean, authorities a nonempty list of [issuer Key, observer Key, observation
// Ref] (three 32-octet byte strings) strictly increasing by issuer octets, observers and pins free
// to repeat; and authentications, each a byte string of exactly 167 octets holding one complete
// chapter 03 proof shape (inner framing, signature domain, generation 2, profile, six fields, byte
// strings of 32, 32 and 64 octets; any fault inside, an unsupported inner profile included, is
// invalid-evaluation), strictly increasing by all 167 octets. No point, scalar, Ref or author test.
//
// Work and limits. Private ceilings per item, inclusive, in REPLAY_LIMITS: 16,777,216 octets for the
// whole item, 17,408 revisions, 1,024 requests, 1,024 authorities per request, 65,536 authority
// appearances, 65,536 authentications and 262,144 expanded nodes across request keys. Each embedded
// pair has 128 type levels and 65,536 expanded type plus payload nodes, and one fraction budget of
// 1,048,576 units covers the context and every key of one item, with the landed Number comparison
// guard. Crossing one throws ExecutionLimit with no item. Framing finishes before the generation and
// profile; within the shape check the arity comes first, then fields and entries in order, each
// sequence's count checked against its remaining allowances before an entry is read. A key is read
// whole, its schema checked and ordered against the previous triple before its nodes join the
// aggregate, so a malformed or repeated crossing key refuses and a valid crossing stops before its
// strict flag. The first fault or crossing met decides. Each item has fresh allowances, even on one
// meter. Membership uses a forward pass over the revisions for sorted names and one bounded search
// for a name before its predecessor; strict orders use adjacent comparisons. Nothing is sorted,
// rescanned per request, copied per use or allocated from an unchecked length; a proof's length is
// checked before its contents are opened.
//
// Counters (ReplayWork). Items begun, by kind; input octets; octets copied (the snapshot, the
// expected digest and byte strings inside checked Values); framing octets and items, the whole item,
// each embedded pair again and each proof's contents again (pairScans, proofScans and their octets
// inside framedOctets); hashes and hashed octets; the typed work of ValueWork including fraction
// units; sequence heads (including empty and over-limit lists) and 32-octet digest fields read;
// revisions, contexts, requests, keys and their aggregate nodes, authority appearances and
// authentications read; adjacent revision comparisons, request name steps against revisions,
// searches for an earlier name, adjacent triple, issuer and proof comparisons, each with the octets
// examined; proof shapes opened; and equalities with their octets. Temporary storage outside the
// counters: the snapshot and frozen field lists (byte fields are views into it), the decoded Text of
// each name and index, the expected types built for key schema checks, and inspection copies. The
// key schema check (keyResponseType) builds a response type per key; its typed work (type checks
// and the nodes it visits) is part of the ValueWork counts above. Inspection itself is outside the
// counters and costs a copy of what it returns.

import { decodeReplayWith, REPLAY_LIMITS, ReplayWork, sameReplayItemWith, type DecodeReplayItem, type ReplayItem, type ReplayKind } from "./internal/replay.ts";

export {
  evaluationAuthentication, evaluationAuthentications, evaluationContext, evaluationInvocation, evaluationRequest, evaluationRequests,
  evaluationRevision, evaluationRevisions, isReplayItem, replayBasis, replayEvaluation, ReplayItem, replayItemBytes, replayItemDigest,
  replayItemKind, replayItemLength, ReplayWork,
  type DecodeReplayItem, type ReplayKind, type ReplayRefusal,
} from "./internal/replay.ts";

/** Checks one supplied evaluation or Replay item, with an optional expected 32-octet SHA-256 (see the module comment). */
export function decodeReplayItem(domain: ReplayKind, bytes: Uint8Array, expected?: Uint8Array, meter: ReplayWork = new ReplayWork()): DecodeReplayItem {
  return decodeReplayWith(domain, bytes, expected, meter, REPLAY_LIMITS);
}

/** Whether two items of the same kind are byte-equal: lengths, then octets through the first difference. */
export function sameReplayItem(a: ReplayItem, b: ReplayItem, meter: ReplayWork = new ReplayWork()): boolean {
  return sameReplayItemWith(a, b, meter);
}
