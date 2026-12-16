// One file of exact members, and one signed claim exchanged in files: spec/alg2/16-files.md
// §§1–3 and 5, with 01 §4 for conflicting bodies and 03 for proofs.
//
// encodeFile writes a set. readFile checks an envelope in the order of 16 §1. inspectMember
// checks one member under 16 §2, and inspectFile does so for every member of an accepted file.
// exportClaim writes one signed claim under 16 §3. receiveClaim reads a batch of deliveries and
// resolves one requested Ref. A semantic refusal is a returned reason. A misuse of the API, a
// host limit, an unimplemented member check or a provider failure throws and has no result.

import {
  acceptBody,
  ASSERTION_DOMAIN,
  bound,
  checkSize,
  ExecutionLimit,
  GENERATION,
  PROFILE,
  readHead,
  sha256,
  type AssertionBody,
  type DecodeRefusal,
} from "./assertion.ts";
import { checkProof, checkShape, proofFields, SIGNATURE_DOMAIN, type ProofShapeOk } from "./proof.ts";
import { compareBytes, equal, stableBytes, Work } from "./restricted.ts";

export { Work } from "./restricted.ts";

export const FILE_DOMAIN = "rhizomatic.file";

/** The domains of 16 §2 whose standalone checks belong to later chapters. */
export const UNIMPLEMENTED_DOMAINS: readonly string[] = [
  "rhizomatic.value",
  "rhizomatic.request",
  "rhizomatic.program",
  "rhizomatic.result",
  "rhizomatic.support",
  "rhizomatic.invocation",
  "rhizomatic.call",
  "rhizomatic.basis",
  "rhizomatic.evaluation",
  "rhizomatic.replay",
];

/** A member of a recognized domain whose check this witness does not implement. Not an outcome. */
export class Unimplemented extends Error {
  override name = "Unimplemented";
}

export type FileRefusal = "invalid-encoding" | "unsupported" | "invalid-file" | "address-mismatch";
export type MemberRefusal = "invalid-encoding" | "unsupported" | "invalid-body" | "invalid-proof";

export type ReadResult =
  | { readonly ok: true; readonly digest: Uint8Array; readonly members: readonly Uint8Array[] }
  | { readonly ok: false; readonly reason: FileRefusal };

/** The standalone outcome of one member. A proof gives its shape and stated Ref only. */
export type MemberOutcome =
  | { readonly kind: "body"; readonly ref: Uint8Array; readonly body: AssertionBody }
  | { readonly kind: "proof"; readonly ref: Uint8Array; readonly signer: Uint8Array }
  | { readonly kind: "refused"; readonly reason: MemberRefusal };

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
      readonly reason: Exclude<FileRefusal, "address-mismatch"> | MemberRefusal;
      /** The delivery, and the member within it when a member was refused. */
      readonly file: number;
      readonly member: number | null;
    }
  | { readonly ok: false; readonly reason: "identity-conflict"; readonly file: null; readonly member: null };

const ascii = (text: string): number[] => [...Buffer.from(text, "ascii")];
/** 02 §4: an encoding of 2^61 octets or more is out of the SHA-256 message domain. */
const MAX_OCTETS = 2 ** 61;
/** The fixed head of every file: four fields, the domain, generation 2 and the profile. */
const FILE_HEAD = Uint8Array.from([0x84, 0x6f, ...ascii(FILE_DOMAIN), GENERATION, 0x69, ...ascii(PROFILE)]);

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
  if (!Array.isArray(members)) throw new TypeError("the members must be an array");
  const stable = members.map((member: unknown) => {
    if (!(member instanceof Uint8Array)) throw new TypeError("each member must be a Uint8Array");
    if (member.length === 0) throw new TypeError("a member must not be empty");
    return stableBytes(member);
  });
  const bytes = writeSet(distinct(stable, work), work);
  work.hashed += bytes.length;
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
  let size = FILE_HEAD.length + headSize(sorted.length);
  for (const member of sorted) {
    size += headSize(member.length) + member.length;
    if (size >= MAX_OCTETS) throw new ExecutionLimit("the encoding reaches 2^61 octets");
  }
  const out = new Uint8Array(size);
  out.set(FILE_HEAD);
  let at = writeHead(out, FILE_HEAD.length, 4, sorted.length);
  for (const member of sorted) {
    at = writeHead(out, at, 2, member.length);
    out.set(member, at);
    at += member.length;
  }
  work.copied += size;
  return out;
}

function headSize(n: number): number {
  return n < 24 ? 1 : n < 0x100 ? 2 : n < 0x10000 ? 3 : n < 0x100000000 ? 5 : 9;
}

function writeHead(out: Uint8Array, at: number, major: number, n: number): number {
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  const top = major << 5;
  const size = headSize(n);
  if (size === 1) out[at] = top | n;
  else if (size === 2) (out[at] = top | 24), view.setUint8(at + 1, n);
  else if (size === 3) (out[at] = top | 25), view.setUint16(at + 1, n);
  else if (size === 5) (out[at] = top | 26), view.setUint32(at + 1, n);
  else (out[at] = top | 27), view.setBigUint64(at + 1, BigInt(n));
  return at + size;
}

/**
 * Checks an envelope in the order of 16 §1 and returns its digest and members in file order.
 * Members are opaque here: never sorted, deduplicated or inspected. No partial set on failure.
 * A pin must be exactly 32 octets.
 */
export function readFile(bytes: Uint8Array, expectedDigest?: Uint8Array, work: Work = new Work()): ReadResult {
  if (!(bytes instanceof Uint8Array)) throw new TypeError("the file must be a Uint8Array");
  if (expectedDigest !== undefined && (!(expectedDigest instanceof Uint8Array) || expectedDigest.length !== 32)) {
    throw new TypeError("an expected file digest must be 32 octets");
  }
  checkSize(bytes);
  bytes = stableBytes(bytes);
  if (expectedDigest !== undefined) expectedDigest = stableBytes(expectedDigest);
  return readStable(bytes, expectedDigest, work);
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
  work.hashed += bytes.length;
  const digest = sha256(bytes);
  if (expectedDigest !== undefined && !equal(digest, expectedDigest)) {
    return { ok: false, reason: "address-mismatch" };
  }
  const members = views.map((view) => {
    work.copied += view.length;
    return new Uint8Array(view);
  });
  return { ok: true, digest, members };
}

// ---------------------------------------------------------------------------------------------
// 16 §2: members

/**
 * Checks one member on its own: framing and a recognized domain, then the binding, then the
 * domain's standalone check with no expected address. A signing input, a nested file or an
 * unknown domain is `invalid-encoding`. A recognized domain this witness cannot check throws
 * Unimplemented after its binding passes. Never looks inside an ordinary Bytes target.
 */
export function inspectMember(bytes: Uint8Array, work: Work = new Work()): MemberOutcome {
  if (!(bytes instanceof Uint8Array)) throw new TypeError("the member must be a Uint8Array");
  checkSize(bytes);
  return inspectStable(stableBytes(bytes), work).outcome;
}

/** The outcome, and the proof's shape for an accepted proof. The bytes are stable. */
function inspectStable(bytes: Uint8Array, work: Work): { outcome: MemberOutcome; shape: ProofShapeOk | null } {
  const refused = (reason: MemberRefusal) => ({ outcome: { kind: "refused", reason } as const, shape: null });
  const head = readHead(bytes, work);
  if (!head.ok) return refused("invalid-encoding");
  const { domain, reader, count } = head;
  const known = domain === ASSERTION_DOMAIN || domain === SIGNATURE_DOMAIN || UNIMPLEMENTED_DOMAINS.includes(domain);
  if (!known) return refused("invalid-encoding");
  if (!bound(reader, count)) return refused("unsupported");
  if (domain === ASSERTION_DOMAIN) {
    const body = acceptBody(bytes, reader, count, work);
    return body.ok
      ? { outcome: { kind: "body", ref: body.ref, body: body.body }, shape: null }
      : refused("invalid-body");
  }
  if (domain === SIGNATURE_DOMAIN) {
    const shape = proofFields(reader, count);
    if (!shape.ok) return refused("invalid-proof");
    return { outcome: { kind: "proof", ref: shape.ref, signer: shape.signer }, shape };
  }
  throw new Unimplemented(`the standalone check of a ${domain} member is not implemented`);
}

/**
 * Reads an envelope, then inspects every member independently, in file order, past ordinary
 * member refusals. An Unimplemented member stops the inspection with no result.
 */
export function inspectFile(bytes: Uint8Array, expectedDigest?: Uint8Array, work: Work = new Work()): InspectResult {
  const file = readFile(bytes, expectedDigest, work);
  if (!file.ok) return file;
  const members = file.members.map((member, position) => ({
    position,
    bytes: member,
    outcome: inspectStable(member, work).outcome,
  }));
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
  if (!(bodyBytes instanceof Uint8Array)) throw new TypeError("the body must be a Uint8Array");
  if (!Array.isArray(proofs) || !proofs.every((proof: unknown) => proof instanceof Uint8Array)) {
    throw new TypeError("the proofs must be an array of Uint8Arrays");
  }
  checkSize(bodyBytes);
  const body = stableBytes(bodyBytes);
  const head = readHead(body, work);
  if (!head.ok || head.domain !== ASSERTION_DOMAIN) return { ok: false, reason: "invalid-encoding" };
  if (!bound(head.reader, head.count)) return { ok: false, reason: "unsupported" };
  const accepted = acceptBody(body, head.reader, head.count, work);
  if (!accepted.ok) return { ok: false, reason: "invalid-body" };

  const selection = distinct(proofs.map(stableBytes), work);
  let author = false;
  for (const proof of selection) {
    const check = checkProof(accepted.ref, accepted.body.author, proof, work);
    if (!check.ok) return { ok: false, reason: "unavailable" };
    author ||= check.supportsAuthor;
  }
  if (!author) return { ok: false, reason: "unavailable" };
  const bytes = writeSet(distinct([body, ...selection], work), work);
  work.hashed += bytes.length;
  work.retained += bytes.length;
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
 * Receives a batch of deliveries and resolves one Ref. Each file is read, then its members are
 * inspected in file order. The first refusal stops the batch with its location and no answer.
 * The accepted members form one exact union. Only proofs naming the requested Ref are checked,
 * each distinct proof once, against the body found there. The caller keeps the deliveries.
 */
export function receiveClaim(files: readonly Uint8Array[], ref: Uint8Array, work: Work = new Work()): ReceiveResult {
  if (!Array.isArray(files) || !files.every((file: unknown) => file instanceof Uint8Array)) {
    throw new TypeError("the files must be an array of Uint8Arrays");
  }
  if (!(ref instanceof Uint8Array) || ref.length !== 32) throw new TypeError("the requested Ref must be 32 octets");
  const wanted = new Uint8Array(ref);
  for (const file of files) checkSize(file);

  const bodies = new BodyIndex(work);
  const proofs = new Map<string, Map<string, { bytes: Uint8Array; shape: ProofShapeOk }>>();
  for (let i = 0; i < files.length; i += 1) {
    const file = readStable(stableBytes(files[i]!), undefined, work);
    if (!file.ok) {
      return { ok: false, reason: file.reason as Exclude<FileRefusal, "address-mismatch">, file: i, member: null };
    }
    for (let j = 0; j < file.members.length; j += 1) {
      const member = file.members[j]!;
      const { outcome, shape } = inspectStable(member, work);
      if (outcome.kind === "refused") return { ok: false, reason: outcome.reason, file: i, member: j };
      if (outcome.kind === "body") {
        bodies.add(outcome.ref, member, outcome.body);
      } else {
        const key = hex(outcome.ref);
        let named = proofs.get(key);
        if (named === undefined) proofs.set(key, (named = new Map()));
        // Keyed by the complete octets: exact equality, never a digest alone.
        work.copied += member.length;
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
    work.retained += bytes.length;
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
