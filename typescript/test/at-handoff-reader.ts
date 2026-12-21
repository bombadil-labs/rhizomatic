// The reader of slice 4.26 (docs/alg2/4-26-at-handoff.md, exchange steps 2–3): a private test helper
// for this exchange, not a general reader. It imports only public modules of ../src and Node
// built-ins: no sender, fixture, signing key, route, store or expected file. The caller hands it
// copies of the individual record deliveries and the reader's own choices.
//
// intake (step 2): the private bounds first, before any delivery is inspected: at most
// LIMITS.deliveries deliveries and LIMITS.octets supplied record and blob octets, copies counted. An
// excess is refused with no attempt. Then each delivery, in arrival order, through inspectDelivery
// (binary) or inspectJsonDelivery (JSON) on its raw bytes with a fresh Work. Every attempt keeps its
// arrival, its supplied location and its result: the first refusal and its stage, or the carrier
// facts (DID, collection, key, reported revision, record CID, carriage, blob CID, inclusion
// "unproven") kept apart from the member and its outcome. A carrier refusal supplies no candidate.
// A member refusal keeps its candidate for 16 §2 resolution, refused. Inspection never depends on
// permission to use a location. Each attempt with a candidate is inserted once into the KeyIndex by
// its exact verified record key; then the delivery list is closed.
//
// KeyIndex: one bucket per key. An equal copy (same length, then every octet compared) adds its
// location to the candidate already held; unequal bytes at one key are kept as another candidate,
// with no first or last winner. After indexing the reader seals the index to its own selection:
// sealed storage has only a point lookup by key, any other key throws, and a bucket's candidates
// throw if read for a key outside the selection or read a second time. This guard sees candidate
// reads only. A separate test traps Map traversal during lookup, including bare key scans.
// Neither guard can see previously captured iterators or copies. Both are independent of counters.
//
// recover (step 3): the reader's key list (at most LIMITS.keys), its permitted DIDs and its expected
// file digest, chosen apart from the arrivals. One bucket lookup per selected key. A key is
// selected when exactly one admitted candidate has a permitted location; its positions are those
// permitted arrivals, ascending. Otherwise it is missing (no candidate at a permitted location) or
// unresolved (unequal candidates, or a refused candidate, with its refusal). Only a complete
// selection is ordered and written with encodeFile, and its digest compared with the expected one.
// A separately authorized subset control writes just the available members and is never labelled
// complete.
//
// Work (ReaderWork): attempts, supplied octets, accepted, carrier and member refusals, and each
// delivery's own Work (meters); insertions, buckets, equal copies, unequal candidates, comparisons
// and compared octets; lookups, candidates visited, positions returned and locations excluded by
// permission; the ordering comparisons; and the encodeFile Work of the file. Outside the counters:
// the hex key strings of the Map, the location records, and one copy of the bounded deliveries.
// For equal lengths, comparedOctets charges the whole width even on an early mismatch.

import { boundedView, inspectDelivery, takeDelivery } from "../src/at.ts";
import { inspectJsonDelivery } from "../src/at-json.ts";
import { encodeFile, Work } from "../src/file.ts";
import { createHash } from "node:crypto";

export const LIMITS = Object.freeze({ deliveries: 64, octets: 262_144, keys: 64 });
export type ReaderLimits = { readonly deliveries: number; readonly octets: number; readonly keys: number };

export interface Delivery {
  readonly representation: "binary" | "json";
  readonly did: string;
  readonly collection: string;
  readonly key: string;
  readonly cid: string;
  readonly record: Uint8Array;
  readonly blob?: Uint8Array | undefined;
  readonly revision?: string | undefined;
}
export interface Location {
  readonly arrival: number;
  readonly did: string;
  readonly collection: string;
  readonly key: string;
  readonly revision: string | null;
  readonly cid: string;
  readonly carriage: "data" | "blob";
  readonly blobCid: string | null;
  readonly inclusion: "unproven";
  readonly representation: "binary" | "json";
}
export interface Attempt {
  readonly arrival: number;
  readonly representation: "binary" | "json";
  /** The location as supplied, before any check. */
  readonly supplied: { readonly did: string; readonly collection: string; readonly key: string; readonly cid: string };
  readonly octets: number;
  readonly ok: boolean;
  readonly stage: "carrier" | "member" | null;
  readonly reason: string | null;
  /** The member's outcome kind when accepted. */
  readonly kind: string | null;
  /** The verified carrier facts, when the carrier checks passed. */
  readonly carrier: Location | null;
}

export class ReaderWork {
  attempts = 0;
  octets = 0;
  accepted = 0;
  carrierRefused = 0;
  memberRefused = 0;
  readonly meters: Work[] = [];
  insertions = 0;
  buckets = 0;
  copies = 0;
  unequal = 0;
  comparisons = 0;
  comparedOctets = 0;
  lookups = 0;
  visits = 0;
  positions = 0;
  excluded = 0;
  orderings = 0;
  file: Work | null = null;
}

/** A visit to a bucket outside the reader's selection, or to the closed delivery list. */
export class GuardError extends Error {}

export interface Candidate {
  readonly bytes: Uint8Array;
  readonly refusal: string | null;
  readonly kind: string | null;
  readonly locations: Location[];
}

class Bucket {
  readonly #key: string;
  readonly #candidates: Candidate[] = [];
  readonly #index: KeyIndex;
  constructor(key: string, index: KeyIndex) {
    this.#key = key;
    this.#index = index;
  }
  get candidates(): Candidate[] {
    this.#index.visit(this.#key);
    return this.#candidates;
  }
}

const same = (a: Uint8Array, b: Uint8Array, work: ReaderWork): boolean => {
  work.comparisons += 1;
  if (a.length !== b.length) return false;
  work.comparedOctets += a.length;
  return Buffer.compare(a, b) === 0;
};

/** Candidates by exact record key (see the module comment). */
export class KeyIndex {
  #open: Map<string, Bucket> | null = new Map();
  #sealed: { readonly get: (key: string) => Bucket | undefined } | null = null;
  #allowed: Set<string> | null = null;
  readonly #visited = new Set<string>();
  readonly #work: ReaderWork;
  constructor(work: ReaderWork) {
    this.#work = work;
  }
  /** The index boundary: one candidate's bytes at one key, before sealing. */
  insert(key: string, bytes: Uint8Array, refusal: string | null, kind: string | null, location: Location): void {
    const open = this.#open;
    if (open === null) throw new GuardError("the index is sealed");
    this.#work.insertions += 1;
    let bucket = open.get(key);
    if (bucket === undefined) {
      bucket = new Bucket(key, this);
      open.set(key, bucket);
      this.#work.buckets += 1;
    }
    const held = bucket.candidates;
    for (const c of held) {
      if (same(c.bytes, bytes, this.#work)) {
        c.locations.push(location);
        this.#work.copies += 1;
        return;
      }
    }
    if (held.length > 0) this.#work.unequal += 1;
    held.push({ bytes, refusal, kind, locations: [location] });
  }
  /** Restricts every later visit to these keys. Storage keeps only a point lookup. */
  seal(keys: readonly string[]): void {
    const open = this.#open;
    if (open === null) throw new GuardError("sealed twice");
    const allowed = new Set(keys);
    this.#allowed = allowed;
    this.#open = null;
    this.#sealed = Object.freeze({
      get: (key: string): Bucket | undefined => {
        if (!allowed.has(key)) throw new GuardError(`a lookup of ${key.slice(0, 8)}…, outside the selection`);
        return open.get(key);
      },
    });
  }
  /** Called by a bucket on every read of its candidates: after sealing, once per selected key. */
  visit(key: string): void {
    if (this.#allowed === null) return;
    if (!this.#allowed.has(key)) throw new GuardError(`a visit to ${key.slice(0, 8)}…, outside the selection`);
    if (this.#visited.has(key)) throw new GuardError(`a second visit to ${key.slice(0, 8)}…`);
    this.#visited.add(key);
  }
  lookup(key: string): readonly Candidate[] {
    const sealed = this.#sealed;
    if (sealed === null) throw new GuardError("lookups only after sealing");
    const bucket = sealed.get(key);
    if (bucket === undefined) this.visit(key); // A missing key also consumes its one lookup.
    // Counted once the guard has let the visit through.
    const found = bucket === undefined ? [] : bucket.candidates;
    this.#work.lookups += 1;
    this.#work.visits += found.length;
    return found;
  }
  get sealed(): boolean {
    return this.#sealed !== null;
  }
}

export type Intake =
  | { readonly ok: true; readonly attempts: readonly Attempt[]; readonly index: KeyIndex; readonly deliveries: Deliveries }
  | { readonly ok: false; readonly reason: string };

/** The caller's delivery list, readable until closed. */
export class Deliveries {
  #list: readonly Delivery[] | null;
  constructor(list: readonly Delivery[]) {
    this.#list = list;
  }
  get list(): readonly Delivery[] {
    if (this.#list === null) throw new GuardError("the deliveries are closed");
    return this.#list;
  }
  close(): void {
    this.#list = null;
  }
  get closed(): boolean {
    return this.#list === null;
  }
}

const copies = (list: readonly Delivery[]): Delivery[] =>
  list.map((d) => ({ ...d, record: new Uint8Array(d.record), ...(d.blob === undefined ? {} : { blob: new Uint8Array(d.blob) }) }));
const suppliedOctets = (d: Delivery): number => d.record.length + (d.blob?.length ?? 0);

/** Step 2 (see the module comment). The delivery list is closed before this returns. */
export function intake(list: readonly Delivery[], work: ReaderWork, limits: ReaderLimits = LIMITS): Intake {
  const count = list.length;
  if (count > limits.deliveries) return { ok: false, reason: `more than ${limits.deliveries} deliveries` };
  // Read each delivery once. Keep fixed, plain views until the entire batch fits.
  // The caller may supply getters or shadow a typed array's length.
  const views: Delivery[] = [];
  let remaining = limits.octets;
  for (let i = 0; i < count; i += 1) {
    const d = list[i]!;
    const representation = d.representation;
    const input = takeDelivery(d);
    const record = boundedView(input.record, 0, remaining);
    const blob = input.blob === undefined ? undefined : boundedView(input.blob, 0, remaining);
    if (record === null || blob === null || record.length + (blob?.length ?? 0) > remaining) {
      return { ok: false, reason: `more than ${limits.octets} supplied octets` };
    }
    const view = { ...input, representation, record, blob };
    remaining -= suppliedOctets(view);
    views.push(view);
  }
  const deliveries = new Deliveries(copies(views));
  const index = new KeyIndex(work);
  const attempts: Attempt[] = [];
  deliveries.list.forEach((d, arrival) => {
    const meter = new Work();
    work.meters.push(meter);
    work.attempts += 1;
    work.octets += suppliedOctets(d);
    const input = { did: d.did, collection: d.collection, key: d.key, record: d.record, cid: d.cid, blob: d.blob, revision: d.revision };
    const r = d.representation === "json" ? inspectJsonDelivery(input, meter) : inspectDelivery(input, meter);
    const supplied = { did: d.did, collection: d.collection, key: d.key, cid: d.cid };
    const base = { arrival, representation: d.representation, supplied, octets: suppliedOctets(d) };
    if (!r.ok && r.stage === "carrier") {
      work.carrierRefused += 1;
      attempts.push({ ...base, ok: false, stage: "carrier", reason: r.reason, kind: null, carrier: null });
      return;
    }
    const facts = r.carrier;
    const location: Location = {
      arrival, did: facts.did, collection: facts.collection, key: facts.key, revision: facts.revision, cid: facts.cid,
      carriage: facts.carriage, blobCid: facts.blobCid, inclusion: facts.inclusion, representation: d.representation,
    };
    if (r.ok) {
      work.accepted += 1;
      attempts.push({ ...base, ok: true, stage: null, reason: null, kind: r.outcome.kind, carrier: location });
      index.insert(facts.key, r.member, null, r.outcome.kind, location);
    } else {
      work.memberRefused += 1;
      attempts.push({ ...base, ok: false, stage: "member", reason: r.reason, kind: null, carrier: location });
      index.insert(facts.key, r.candidate, r.reason, null, location);
    }
  });
  deliveries.close();
  return { ok: true, attempts, index, deliveries };
}

export interface Choice {
  /** The reader's keys, lowercase hex, in any order. */
  readonly keys: readonly string[];
  readonly permitted: readonly string[];
  /** SHA-256 of the exact file the reader expects. */
  readonly expected: Uint8Array;
  /** A separate authorization to write just the available members, never the complete selection. */
  readonly subset?: boolean;
}
export interface Selected {
  readonly key: string;
  readonly bytes: Uint8Array;
  readonly kind: string | null;
  /** Permitted arrivals of these exact bytes, ascending. */
  readonly arrivals: readonly number[];
  readonly dids: readonly string[];
}
export interface Unresolved {
  readonly key: string;
  readonly reason: "unequal-candidates" | "refused";
  readonly refusals: readonly (string | null)[];
  readonly candidates: number;
}
export interface Written {
  readonly bytes: Uint8Array;
  readonly digest: Uint8Array;
  /** The members' keys in file order, with their arrivals. */
  readonly order: readonly { readonly key: string; readonly arrivals: readonly number[] }[];
}
export interface Recovery {
  readonly ok: boolean;
  readonly reason: string;
  readonly selected: readonly Selected[];
  readonly missing: readonly string[];
  readonly unresolved: readonly Unresolved[];
  readonly complete: boolean;
  /** The complete selection's file and whether it equals the expected digest. */
  readonly file: (Written & { readonly exact: boolean }) | null;
  /** The separately authorized subset control: never complete. */
  readonly subset: Written | null;
}

function write(selected: readonly Selected[], work: ReaderWork): Written {
  const sorted = [...selected].sort((a, b) => {
    work.orderings += 1;
    return Buffer.compare(a.bytes, b.bytes);
  });
  const meter = new Work();
  work.file = meter;
  const f = encodeFile(sorted.map((s) => s.bytes), meter);
  return { bytes: f.bytes, digest: f.digest, order: sorted.map((s) => ({ key: s.key, arrivals: s.arrivals })) };
}

/** Step 3 (see the module comment). */
export function recover(index: KeyIndex, choice: Choice, work: ReaderWork, limits: ReaderLimits = LIMITS): Recovery {
  const none = { selected: [], missing: [], unresolved: [], complete: false, file: null, subset: null };
  if (choice.keys.length > limits.keys) return { ok: false, reason: `more than ${limits.keys} keys`, ...none };
  if (new Set(choice.keys).size !== choice.keys.length) return { ok: false, reason: "a key chosen twice", ...none };
  const permitted = new Set(choice.permitted);
  index.seal(choice.keys);
  const selected: Selected[] = [];
  const missing: string[] = [];
  const unresolved: Unresolved[] = [];
  for (const key of choice.keys) {
    const usable: Candidate[] = [];
    for (const c of index.lookup(key)) {
      const allowed = c.locations.filter((l) => permitted.has(l.did));
      work.excluded += c.locations.length - allowed.length;
      if (allowed.length > 0) usable.push({ ...c, locations: allowed });
    }
    if (usable.length === 0) missing.push(key);
    else if (usable.length > 1) unresolved.push({ key, reason: "unequal-candidates", refusals: usable.map((c) => c.refusal), candidates: usable.length });
    else if (usable[0]!.refusal !== null) unresolved.push({ key, reason: "refused", refusals: [usable[0]!.refusal], candidates: 1 });
    else {
      const c = usable[0]!;
      const arrivals = c.locations.map((l) => l.arrival).sort((a, b) => a - b);
      work.positions += arrivals.length;
      selected.push({ key, bytes: c.bytes, kind: c.kind, arrivals, dids: [...new Set(c.locations.map((l) => l.did))] });
    }
  }
  const complete = missing.length === 0 && unresolved.length === 0;
  let file: Recovery["file"] = null;
  if (complete) {
    const w = write(selected, work);
    file = { ...w, exact: Buffer.compare(w.digest, choice.expected) === 0 };
  }
  const subset = !complete && choice.subset === true ? write(selected, work) : null;
  const ok = complete && file !== null && file.exact;
  const reason = !complete ? "the selection is incomplete" : ok ? "" : "the recovered file is not the expected file";
  return { ok, reason, selected, missing, unresolved, complete, file, subset };
}

export const sha256Hex = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");
