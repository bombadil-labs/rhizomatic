// One file of exact members, and one signed claim exchanged in files: spec/alg2/16-files.md
// §§1–3 and 5, with 01 §4 for conflicting bodies and 03 for proofs.
//
// encodeFile writes a set. readFile checks an envelope in the order of 16 §1. inspectMember
// checks one member under 16 §2, and inspectFile does so for every member of an accepted file.
// exportClaim writes one signed claim under 16 §3. receiveClaim reads a batch of deliveries and
// resolves one requested Ref. A semantic refusal is a returned reason. A misuse of the API, a
// host limit, a local stop on a deferred form or a provider failure throws and has no result.
//
// Members (docs/alg2/4-21-file-members.md). All twelve literal domains of 16 §2 are read by one
// dispatch, ./internal/member.ts: framing and a listed domain, the binding, then the existing
// standalone reader of that domain with nothing expected. Each accepted kind carries that reader's
// checked handle; a refused member carries its reason, and invalid-program also its site. A file
// inspection returns one outcome per member in file order, refused members included, each with its
// position and original octets. Nothing is resolved during inspection: a program is checked alone
// and the programs it imports, even when present, are not consulted. ExecutionLimit and
// Unimplemented from any member propagate and no inspection is reported from partial work.
//
// Host inputs. Byte inputs are read through the intrinsic Uint8Array accessors, so a subview is
// read within its own extent and an own property that shadows length, buffer or byteOffset has no
// effect. A detached input is a TypeError. The true extent is bounded before anything is copied.
// Shared storage is copied once into a private snapshot; otherwise a fresh plain view of the same
// octets is read, never retained. Each meter must be a genuine Work (TypeError otherwise).
//
// Work. Pass one Work to share it across calls: its fraction budget of 1,048,576 units then pays
// for every reduction check of every member of every file and delivery inspected with it,
// including checks inside invocation, call, Basis, evaluation and Replay members, whose readers
// keep their own fresh per-item allowances as well. A crossing stops at once and keeps earlier
// charges. The Work also shows the framing (the envelope, each member head, and each reader's own
// second framing pass), the copies, the hashes, the bodies decoded and the proofs verified by
// receiveClaim and exportClaim; inspection verifies nothing. memberMeters(work) gives the number of
// member attempts and the specialized meters of the ten later readers for that Work. Retained
// storage: the member copies a read returns and each checked handle, which owns its own snapshot
// of the member as its reader documents. Temporary storage outside the counters: the reader of
// one member at a time, never parser state or a copy of the file per member.

import { isSharedArrayBuffer, isUint8Array } from "node:util/types";
import {
  acceptBody,
  ASSERTION_DOMAIN,
  bound,
  GENERATION,
  PROFILE,
  readHead,
  sha256,
  type AssertionBody,
  type DecodeRefusal,
} from "./assertion.ts";
import { inspectOwned, type MemberOutcome, type MemberRefusal } from "./internal/member.ts";
import type { Site } from "./internal/program.ts";
import { checkProof, checkShape, type ProofShapeOk } from "./proof.ts";
import { compareBytes, equal, ExecutionLimit, MAX_OCTETS, Work, Writer } from "./restricted.ts";

export { ExecutionLimit, Unimplemented, Work } from "./restricted.ts";
export { MEMBER_DOMAINS, MemberMeters, memberMeters, type MemberOutcome, type MemberRefusal, type MemberRefused } from "./internal/member.ts";

export const FILE_DOMAIN = "rhizomatic.file";

export type FileRefusal = "invalid-encoding" | "unsupported" | "invalid-file" | "address-mismatch";

export type ReadResult =
  | { readonly ok: true; readonly digest: Uint8Array; readonly members: readonly Uint8Array[] }
  | { readonly ok: false; readonly reason: FileRefusal };

export interface InspectedMember {
  readonly position: number;
  /** The member's exact octets, refused or not. */
  readonly bytes: Uint8Array;
  readonly outcome: MemberOutcome;
}

export type InspectResult =
  | { readonly ok: true; readonly digest: Uint8Array; readonly members: readonly InspectedMember[] }
  | { readonly ok: false; readonly reason: FileRefusal };

export type ExportResult =
  | { readonly ok: true; readonly bytes: Uint8Array; readonly digest: Uint8Array }
  | { readonly ok: false; readonly reason: Exclude<DecodeRefusal, "address-mismatch"> | "unavailable" };

export type ReceiveResult =
  | {
      readonly ok: true;
      /** The exact body at the requested Ref, or null when no delivery supplied one. */
      readonly body: Uint8Array | null;
      /** Distinct proofs naming the Ref that verified against the body. */
      readonly verified: readonly Uint8Array[];
      /** Distinct signer keys of the verified proofs. */
      readonly signers: readonly Uint8Array[];
      /** The claimed author is a verified signer; null while no body is held. */
      readonly author: boolean | null;
      /** Distinct shaped proofs naming the Ref, held while no body is: not yet checked. */
      readonly pending: readonly Uint8Array[];
      /** Distinct shaped proofs naming the Ref that failed against the body. No support, no removal. */
      readonly failed: readonly Uint8Array[];
    }
  | {
      readonly ok: false;
      readonly reason: Exclude<FileRefusal, "address-mismatch"> | Exclude<MemberRefusal, "invalid-program">;
      /** The delivery, and the member within it when a member was refused. */
      readonly file: number;
      readonly member: number | null;
    }
  | {
      readonly ok: false;
      readonly reason: "invalid-program";
      readonly file: number;
      readonly member: number;
      /** The declaration of the refused program member where its standalone check failed. */
      readonly site: Site;
    }
  | { readonly ok: false; readonly reason: "identity-conflict"; readonly file: null; readonly member: null };

// ---------------------------------------------------------------------------------------------
// 16 §1: the envelope

/**
 * Writes a finite set of nonempty members: exact duplicates collapse, members sort by unsigned
 * octets, proper prefix first. The empty list is a valid set. A writer, not an export: it
 * reproduces whatever members it is given.
 */
export function encodeFile(
  members: readonly Uint8Array[],
  work: Work = new Work(),
): { readonly bytes: Uint8Array; readonly digest: Uint8Array } {
  checkWork(work);
  if (!Array.isArray(members)) throw new TypeError("the members must be an array");
  const stable = snapshotList(members, work);
  if (stable.some((member) => member.length === 0)) throw new TypeError("a member must not be empty");
  const bytes = writeSet(distinct(stable, work), work);
  Work.hash(work, bytes.length);
  return { bytes, digest: sha256(bytes) };
}

/** Sorted by unsigned octets with exact duplicates removed. O(n log n) comparisons. */
function distinct(items: readonly Uint8Array[], work: Work): Uint8Array[] {
  const sorted = [...items].sort((a, b) => compareBytes(a, b, work));
  const out: Uint8Array[] = [];
  for (const item of sorted) {
    if (out.length === 0 || compareBytes(out[out.length - 1]!, item, work) !== 0) out.push(item);
  }
  return out;
}

/** The envelope of members already sorted and distinct, written into one buffer. */
function writeSet(sorted: readonly Uint8Array[], work: Work): Uint8Array {
  const writer = new Writer();
  writer.head(4, 4).text(FILE_DOMAIN).head(0, GENERATION).text(PROFILE).head(4, sorted.length);
  for (const member of sorted) writer.stableBstr(member);
  const bytes = writer.finish();
  Work.copy(work, bytes.length);
  return bytes;
}

// Reading a later array entry can run caller code. Take ownership of each value as it arrives.
function snapshotList(items: readonly Uint8Array[], work: Work): Uint8Array[] {
  const copies: Uint8Array[] = [];
  const count = items.length;
  for (let i = 0; i < count; i++) {
    const item = items[i];
    if (!(item instanceof Uint8Array)) throw new TypeError("each entry must be a Uint8Array");
    const copy = new Uint8Array(plainView(item, "each entry"));
    copies.push(copy);
    Work.copy(work, copy.length);
  }
  return copies;
}

function checkWork(work: unknown): asserts work is Work {
  if (!Work.isWork(work)) throw new TypeError("the meter must be a Work");
}

/**
 * The true extent of a byte input, read through the intrinsic accessors, bounded before anything
 * is copied (02 §4), as a fresh plain view of exactly those octets. A detached input throws.
 */
function plainView(x: unknown, what: string): Uint8Array {
  if (!isUint8Array(x)) throw new TypeError(`${what} must be a Uint8Array`);
  const buffer: ArrayBufferLike = Reflect.get(Uint8Array.prototype, "buffer", x);
  if (!isSharedArrayBuffer(buffer) && Reflect.get(ArrayBuffer.prototype, "detached", buffer) === true) {
    throw new TypeError(`${what} is detached`);
  }
  const offset: number = Reflect.get(Uint8Array.prototype, "byteOffset", x);
  const length: number = Reflect.get(Uint8Array.prototype, "length", x);
  if (length >= MAX_OCTETS) throw new ExecutionLimit("the input reaches 2^61 octets");
  return new Uint8Array(buffer, offset, length);
}

/** Octets that cannot change during a check: a private copy of shared storage, charged once. */
function stable(view: Uint8Array, work: Work): Uint8Array {
  if (!isSharedArrayBuffer(view.buffer)) return view;
  Work.copy(work, view.length);
  return new Uint8Array(view);
}

/**
 * Checks an envelope in the order of 16 §1 and returns its digest and members in file order.
 * Members are opaque here: never sorted, deduplicated or inspected. No partial set on failure.
 * A pin must be exactly 32 octets.
 */
export function readFile(bytes: Uint8Array, expectedDigest?: Uint8Array, work: Work = new Work()): ReadResult {
  checkWork(work);
  const view = plainView(bytes, "the file");
  let pin: Uint8Array | undefined;
  if (expectedDigest !== undefined) {
    const want = plainView(expectedDigest, "an expected file digest");
    if (want.length !== 32) throw new TypeError("an expected file digest must be 32 octets");
    pin = new Uint8Array(want);
    Work.copy(work, 32);
  }
  return readStable(stable(view, work), pin, work);
}

function readStable(bytes: Uint8Array, expectedDigest: Uint8Array | undefined, work: Work): ReadResult {
  // Step 1: one framed array with the file domain first.
  const head = readHead(bytes, work);
  if (!head.ok || head.domain !== FILE_DOMAIN) return { ok: false, reason: "invalid-encoding" };
  // Step 2: the binding.
  const r = head.reader;
  if (!bound(r, head.count)) return { ok: false, reason: "unsupported" };
  // Step 3: four fields, then nonempty byte strings in strictly increasing order.
  if (head.count !== 4) return { ok: false, reason: "invalid-file" };
  const count = r.arrayHead();
  if (count === null) return { ok: false, reason: "invalid-file" };
  const views: Uint8Array[] = [];
  for (let i = 0; i < count; i += 1) {
    const member = r.bstrView();
    if (member === null || member.length === 0) return { ok: false, reason: "invalid-file" };
    if (i > 0 && compareBytes(views[i - 1]!, member, work) >= 0) return { ok: false, reason: "invalid-file" };
    views.push(member);
  }
  // Step 4: the digest of the whole input, and the pin.
  Work.hash(work, bytes.length);
  const digest = sha256(bytes);
  if (expectedDigest !== undefined && !equal(digest, expectedDigest)) {
    return { ok: false, reason: "address-mismatch" };
  }
  const members = views.map((view) => {
    Work.copy(work, view.length);
    return new Uint8Array(view);
  });
  return { ok: true, digest, members };
}

// ---------------------------------------------------------------------------------------------
// 16 §2: members

/**
 * Checks one member on its own: framing and a listed domain, then the binding, then that
 * domain's standalone check with nothing expected (see the module comment). A signing input, a
 * nested file or an unknown domain is `invalid-encoding`, at any generation. Never looks inside an
 * ordinary Bytes target. A local stop inside a program throws Unimplemented; a host limit throws
 * ExecutionLimit. Either has no outcome.
 */
export function inspectMember(bytes: Uint8Array, work: Work = new Work()): MemberOutcome {
  const view = plainView(bytes, "the member");
  checkWork(work);
  return inspectOwned(stable(view, work), work).outcome;
}

/**
 * Reads an envelope, expected digest included, then inspects every member independently, in file
 * order, past ordinary member refusals. ExecutionLimit or Unimplemented from any member stops the
 * inspection with no result.
 */
export function inspectFile(bytes: Uint8Array, expectedDigest?: Uint8Array, work: Work = new Work()): InspectResult {
  const file = readFile(bytes, expectedDigest, work);
  if (!file.ok) return file;
  const members: InspectedMember[] = [];
  for (let position = 0; position < file.members.length; position += 1) {
    const member = file.members[position]!;
    members.push({ position, bytes: member, outcome: inspectOwned(member, work).outcome });
  }
  return { ok: true, digest: file.digest, members };
}

// ---------------------------------------------------------------------------------------------
// 16 §3: one signed claim

/**
 * Exports the body with exactly the selected proofs. A body refusal comes first. Every distinct
 * selected proof must verify against this body, and one must support authorship; otherwise the
 * export is `unavailable` and no file is written. Signs nothing.
 */
export function exportClaim(
  bodyBytes: Uint8Array,
  proofs: readonly Uint8Array[],
  work: Work = new Work(),
): ExportResult {
  checkWork(work);
  const body = new Uint8Array(plainView(bodyBytes, "the body"));
  Work.copy(work, body.length);
  const head = readHead(body, work);
  if (!head.ok || head.domain !== ASSERTION_DOMAIN) return { ok: false, reason: "invalid-encoding" };
  if (!bound(head.reader, head.count)) return { ok: false, reason: "unsupported" };
  const accepted = acceptBody(body, head.reader, head.count, work);
  if (!accepted.ok) return { ok: false, reason: "invalid-body" };

  if (!Array.isArray(proofs)) throw new TypeError("the proofs must be an array");
  const selection = distinct(snapshotList(proofs, work), work);
  let author = false;
  for (const proof of selection) {
    const check = checkProof(accepted.ref, accepted.body.author, proof, work);
    if (!check.ok) return { ok: false, reason: "unavailable" };
    author ||= check.supportsAuthor;
  }
  if (!author) return { ok: false, reason: "unavailable" };
  const bytes = writeSet(distinct([body, ...selection], work), work);
  Work.hash(work, bytes.length);
  Work.retain(work, bytes.length);
  return { ok: true, bytes, digest: sha256(bytes) };
}

/**
 * Bodies by Ref, for 01 §4. Exact copies count once. Unequal bodies at one Ref are all kept,
 * and only a lookup of that Ref refuses. Arrival order never chooses.
 */
export class BodyIndex {
  private readonly buckets = new Map<string, { bytes: Uint8Array; body: AssertionBody }[]>();
  private readonly work: Work;
  constructor(work: Work = new Work()) {
    this.work = work;
  }

  add(ref: Uint8Array, bytes: Uint8Array, body: AssertionBody): void {
    const key = hex(ref);
    const bucket = this.buckets.get(key);
    if (bucket === undefined) {
      this.buckets.set(key, [{ bytes, body }]);
      return;
    }
    if (!bucket.some((held) => compareBytes(held.bytes, bytes, this.work) === 0)) bucket.push({ bytes, body });
  }

  lookup(
    ref: Uint8Array,
  ):
    | { readonly kind: "absent" }
    | { readonly kind: "conflict" }
    | { readonly kind: "found"; readonly bytes: Uint8Array; readonly body: AssertionBody } {
    const bucket = this.buckets.get(hex(ref));
    if (bucket === undefined) return { kind: "absent" };
    if (bucket.length > 1) return { kind: "conflict" };
    return { kind: "found", bytes: bucket[0]!.bytes, body: bucket[0]!.body };
  }
}

/**
 * Receives a batch of deliveries and resolves one Ref. Each file is read, then each of its
 * members is inspected in file order under 16 §2, all twelve domains. The first refusal stops the
 * batch with its location and no answer; an invalid-program refusal also gives its site. The
 * accepted members form one exact union. Only assertion bodies and detached proofs take part in
 * the lookup: a published program is a body, and a proof carried inside an evaluation or a Basis
 * supplies no detached proof. Only proofs naming the requested Ref are checked, each distinct
 * proof once, against the body found there. Nothing else is verified, signed, run or admitted.
 * The caller keeps the deliveries.
 */
export function receiveClaim(files: readonly Uint8Array[], ref: Uint8Array, work: Work = new Work()): ReceiveResult {
  checkWork(work);
  const refView = plainView(ref, "the requested Ref");
  if (refView.length !== 32) throw new TypeError("the requested Ref must be 32 octets");
  const wanted = new Uint8Array(refView);
  Work.copy(work, wanted.length);
  if (!Array.isArray(files)) throw new TypeError("the files must be an array");

  const bodies = new BodyIndex(work);
  const proofs = new Map<string, Map<string, { bytes: Uint8Array; shape: ProofShapeOk }>>();
  for (let i = 0; i < files.length; i += 1) {
    const file = readFile(files[i]!, undefined, work);
    if (!file.ok) {
      return { ok: false, reason: file.reason as Exclude<FileRefusal, "address-mismatch">, file: i, member: null };
    }
    for (let j = 0; j < file.members.length; j += 1) {
      const member = file.members[j]!;
      const { outcome, shape } = inspectOwned(member, work);
      if (outcome.kind === "refused") {
        return outcome.reason === "invalid-program"
          ? { ok: false, reason: outcome.reason, file: i, member: j, site: outcome.site }
          : { ok: false, reason: outcome.reason, file: i, member: j };
      }
      if (outcome.kind === "body") {
        bodies.add(outcome.ref, member, outcome.body);
      } else if (outcome.kind === "proof") {
        const key = hex(outcome.ref);
        let named = proofs.get(key);
        if (named === undefined) proofs.set(key, (named = new Map()));
        // Keyed by the complete octets: exact equality, never a digest alone.
        Work.copy(work, member.length);
        const identity = hex(member);
        if (!named.has(identity)) named.set(identity, { bytes: member, shape: shape! });
      }
    }
  }

  const found = bodies.lookup(wanted);
  if (found.kind === "conflict") return { ok: false, reason: "identity-conflict", file: null, member: null };
  const candidates = [...(proofs.get(hex(wanted))?.values() ?? [])].sort((a, b) =>
    compareBytes(a.bytes, b.bytes, work),
  );
  const keep = (bytes: Uint8Array): Uint8Array => {
    Work.copy(work, bytes.length);
    Work.retain(work, bytes.length);
    return new Uint8Array(bytes);
  };
  if (found.kind === "absent") {
    return {
      ok: true,
      body: null,
      verified: [],
      signers: [],
      author: null,
      pending: candidates.map(({ bytes }) => keep(bytes)),
      failed: [],
    };
  }
  const verified: Uint8Array[] = [];
  const failed: Uint8Array[] = [];
  const signers = new Map<string, Uint8Array>();
  for (const { bytes, shape } of candidates) {
    const check = checkShape(wanted, found.body.author, shape, bytes, work);
    if (check.ok) {
      verified.push(keep(bytes));
      signers.set(hex(check.signer), check.signer);
    } else {
      failed.push(keep(bytes));
    }
  }
  const signerList = [...signers.values()].sort((a, b) => compareBytes(a, b, work)).map(keep);
  return {
    ok: true,
    body: keep(found.bytes),
    verified,
    signers: signerList,
    author: signerList.some((key) => equal(key, found.body.author)),
    pending: [],
    failed,
  };
}

function hex(bytes: Uint8Array): string {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length).toString("hex");
}
