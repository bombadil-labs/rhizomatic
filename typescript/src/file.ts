// Member file packaging and inspection: spec/alg2/16-files.md §§1–3 and 5.

import { isSharedArrayBuffer } from "node:util/types";
import {
  acceptBody, ASSERTION_DOMAIN, bound, checkSize, GENERATION, PROFILE, readHead, sha256, type AssertionBody, type DecodeRefusal,
} from "./assertion.ts";
import { inspectOwned, type MemberOutcome, type MemberRefusal } from "./internal/member.ts";
import type { Site } from "./internal/program.ts";
import { checkProof, checkShape, type ProofShapeOk } from "./proof.ts";
import { compareBytes, equal, Writer } from "./restricted.ts";
import { Budget, freshBudget, type Limits } from "./internal/budget.ts";
import { hexOf, suppliedView } from "./internal/octets.ts";

export { ExecutionLimit, Unimplemented } from "./restricted.ts";
export { MEMBER_DOMAINS, type MemberOutcome, type MemberRefusal, type MemberRefused } from "./internal/member.ts";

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

export function encodeFile(
  members: readonly Uint8Array[],
  limits?: Limits,
): { readonly bytes: Uint8Array; readonly digest: Uint8Array } {
  const budget = freshBudget(limits);
  if (!Array.isArray(members)) throw new TypeError("the members must be an array");
  const stable = snapshotList(members, budget);
  if (stable.some((member) => member.length === 0)) throw new TypeError("a member must not be empty");
  const bytes = writeSet(distinct(stable), budget.limits.outputOctets);
  return { bytes, digest: sha256(bytes) };
}

/** Sorted by unsigned octets with exact duplicates removed. O(n log n) comparisons. */
function distinct(items: readonly Uint8Array[]): Uint8Array[] {
  const sorted = [...items].sort((a, b) => compareBytes(a, b));
  const out: Uint8Array[] = [];
  for (const item of sorted) {
    if (out.length === 0 || compareBytes(out[out.length - 1]!, item) !== 0) out.push(item);
  }
  return out;
}

/** The envelope of members already sorted and distinct, written into one buffer. */
function writeSet(sorted: readonly Uint8Array[], maxOctets?: number): Uint8Array {
  const writer = new Writer(maxOctets);
  writer.head(4, 4).text(FILE_DOMAIN).head(0, GENERATION).text(PROFILE).head(4, sorted.length);
  for (const member of sorted) writer.stableBstr(member);
  return writer.finish();
}

// Reading a later array entry can run caller code. Take ownership of each value as it arrives.
function snapshotList(items: readonly Uint8Array[], budget: Budget): Uint8Array[] {
  const copies: Uint8Array[] = [];
  const count = items.length;
  budget.step(count);
  for (let i = 0; i < count; i++) {
    const item = items[i];
    if (!(item instanceof Uint8Array)) throw new TypeError("each entry must be a Uint8Array");
    const view = plainView(item, "each entry");
    budget.checkItemOctets(view.length, "member");
    copies.push(new Uint8Array(view));
  }
  return copies;
}

function plainView(x: unknown, what: string): Uint8Array {
  const view = suppliedView(x, what);
  checkSize(view);
  return view;
}

function stable(view: Uint8Array): Uint8Array {
  if (!isSharedArrayBuffer(view.buffer)) return view;
  return new Uint8Array(view);
}

export function readFile(bytes: Uint8Array, expectedDigest?: Uint8Array, limits?: Limits): ReadResult {
  const budget = freshBudget(limits);
  return readFileIn(bytes, expectedDigest, budget);
}

function readFileIn(bytes: Uint8Array, expectedDigest: Uint8Array | undefined, budget: Budget): ReadResult {
  const view = plainView(bytes, "the file");
  let pin: Uint8Array | undefined;
  if (expectedDigest !== undefined) {
    const want = plainView(expectedDigest, "an expected file digest");
    if (want.length !== 32) throw new TypeError("an expected file digest must be 32 octets");
    pin = new Uint8Array(want);
  }
  budget.spendOutputOctets(view.length, "file");
  return readStable(stable(view), pin, budget);
}

function readStable(bytes: Uint8Array, expectedDigest: Uint8Array | undefined, budget: Budget): ReadResult {
  // Step 1: one framed array with the file domain first.
  const head = readHead(bytes);
  if (!head.ok || head.domain !== FILE_DOMAIN) return { ok: false, reason: "invalid-encoding" };
  // Step 2: the binding.
  const r = head.reader;
  if (!bound(r, head.count)) return { ok: false, reason: "unsupported" };
  // Step 3: four fields, then nonempty byte strings in strictly increasing order.
  if (head.count !== 4) return { ok: false, reason: "invalid-file" };
  const count = r.arrayHead();
  if (count === null) return { ok: false, reason: "invalid-file" };
  budget.step(count);
  const views: Uint8Array[] = [];
  for (let i = 0; i < count; i += 1) {
    const member = r.bstrView();
    if (member === null || member.length === 0) return { ok: false, reason: "invalid-file" };
    if (i > 0 && compareBytes(views[i - 1]!, member) >= 0) return { ok: false, reason: "invalid-file" };
    views.push(member);
  }
  // Step 4: the digest of the whole input, and the pin.
  const digest = sha256(bytes);
  if (expectedDigest !== undefined && !equal(digest, expectedDigest)) {
    return { ok: false, reason: "address-mismatch" };
  }
  const members = views.map((view) => new Uint8Array(view));
  return { ok: true, digest, members };
}

export function inspectMember(bytes: Uint8Array, limits?: Limits): MemberOutcome {
  const budget = freshBudget(limits);
  const view = plainView(bytes, "the member");
  return inspectOwned(stable(view), budget).outcome;
}

export function inspectFile(bytes: Uint8Array, expectedDigest?: Uint8Array, limits?: Limits): InspectResult {
  const budget = freshBudget(limits);
  const file = readFileIn(bytes, expectedDigest, budget);
  if (!file.ok) return file;
  const members: InspectedMember[] = [];
  for (let position = 0; position < file.members.length; position += 1) {
    const member = file.members[position]!;
    members.push({ position, bytes: member, outcome: inspectOwned(member, budget).outcome });
  }
  return { ok: true, digest: file.digest, members };
}

export function exportClaim(
  bodyBytes: Uint8Array,
  proofs: readonly Uint8Array[],
  limits?: Limits,
): ExportResult {
  const budget = freshBudget(limits);
  const view = plainView(bodyBytes, "the body");
  budget.checkItemOctets(view.length, "body");
  const body = new Uint8Array(view);
  const head = readHead(body);
  if (!head.ok || head.domain !== ASSERTION_DOMAIN) return { ok: false, reason: "invalid-encoding" };
  if (!bound(head.reader, head.count)) return { ok: false, reason: "unsupported" };
  const accepted = acceptBody(body, head.reader, head.count, budget);
  if (!accepted.ok) return { ok: false, reason: "invalid-body" };

  if (!Array.isArray(proofs)) throw new TypeError("the proofs must be an array");
  const selection = distinct(snapshotList(proofs, budget));
  let author = false;
  for (const proof of selection) {
    const check = checkProof(accepted.ref, accepted.body.author, proof);
    if (!check.ok) return { ok: false, reason: "unavailable" };
    author ||= check.supportsAuthor;
  }
  if (!author) return { ok: false, reason: "unavailable" };
  const bytes = writeSet(distinct([body, ...selection]), budget.limits.outputOctets);
  return { ok: true, bytes, digest: sha256(bytes) };
}

/** Bodies indexed by Ref (spec/alg2/01-values.md §4): unequal bodies at one Ref are all kept and only a lookup refuses; arrival order never chooses. */
export class BodyIndex {
  private readonly buckets = new Map<string, { bytes: Uint8Array; body: AssertionBody }[]>();

  add(ref: Uint8Array, bytes: Uint8Array, body: AssertionBody): void {
    const key = hexOf(ref);
    const bucket = this.buckets.get(key);
    if (bucket === undefined) {
      this.buckets.set(key, [{ bytes, body }]);
      return;
    }
    if (!bucket.some((held) => compareBytes(held.bytes, bytes) === 0)) bucket.push({ bytes, body });
  }

  lookup(
    ref: Uint8Array,
  ):
    | { readonly kind: "absent" }
    | { readonly kind: "conflict" }
    | { readonly kind: "found"; readonly bytes: Uint8Array; readonly body: AssertionBody } {
    const bucket = this.buckets.get(hexOf(ref));
    if (bucket === undefined) return { kind: "absent" };
    if (bucket.length > 1) return { kind: "conflict" };
    return { kind: "found", bytes: bucket[0]!.bytes, body: bucket[0]!.body };
  }
}

export function receiveClaim(files: readonly Uint8Array[], ref: Uint8Array, limits?: Limits): ReceiveResult {
  const budget = freshBudget(limits);
  const refView = plainView(ref, "the requested Ref");
  if (refView.length !== 32) throw new TypeError("the requested Ref must be 32 octets");
  const wanted = new Uint8Array(refView);
  if (!Array.isArray(files)) throw new TypeError("the files must be an array");

  const bodies = new BodyIndex();
  const proofs = new Map<string, Map<string, { bytes: Uint8Array; shape: ProofShapeOk }>>();
  budget.step(files.length);
  for (let i = 0; i < files.length; i += 1) {
    const file = readFileIn(files[i]!, undefined, budget);
    if (!file.ok) {
      return { ok: false, reason: file.reason as Exclude<FileRefusal, "address-mismatch">, file: i, member: null };
    }
    for (let j = 0; j < file.members.length; j += 1) {
      const member = file.members[j]!;
      const { outcome, shape } = inspectOwned(member, budget);
      if (outcome.kind === "refused") {
        return outcome.reason === "invalid-program"
          ? { ok: false, reason: outcome.reason, file: i, member: j, site: outcome.site }
          : { ok: false, reason: outcome.reason, file: i, member: j };
      }
      if (outcome.kind === "body") {
        bodies.add(outcome.ref, member, outcome.body);
      } else if (outcome.kind === "proof") {
        const key = hexOf(outcome.ref);
        let named = proofs.get(key);
        if (named === undefined) proofs.set(key, (named = new Map()));
        // Keyed by the complete octets: exact equality, never a digest alone.
        const identity = hexOf(member);
        if (!named.has(identity)) named.set(identity, { bytes: member, shape: shape! });
      }
    }
  }

  const found = bodies.lookup(wanted);
  if (found.kind === "conflict") return { ok: false, reason: "identity-conflict", file: null, member: null };
  const candidates = [...(proofs.get(hexOf(wanted))?.values() ?? [])].sort((a, b) =>
    compareBytes(a.bytes, b.bytes),
  );
  const keep = (bytes: Uint8Array): Uint8Array => new Uint8Array(bytes);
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
    const check = checkShape(wanted, found.body.author, shape, bytes);
    if (check.ok) {
      verified.push(keep(bytes));
      signers.set(hexOf(check.signer), check.signer);
    } else {
      failed.push(keep(bytes));
    }
  }
  const signerList = [...signers.values()].sort((a, b) => compareBytes(a, b)).map(keep);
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
