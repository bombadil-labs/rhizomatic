// Issue #249, ERRATA-8 P6: a member's timestamp rides as `dt = member.t - manifest.t`, and the
// reader rebuilds `manifest.t + dt` in f64. For a far manifest timestamp that sum is not the
// member's timestamp. SPEC-8 §3.1 now has the packer store such a member loose, so every pack
// that the packer writes unpacks, and a peer can reopen its own durable state.
import { describe, expect, it } from "vitest";
import { decode, type CborValue } from "../packages/algebra/src/delta/cbor.js";
import { bytesToHex } from "../packages/algebra/src/delta/hash.js";
import type { Delta } from "../packages/algebra/src/delta/types.js";
import { authorForSeed, signClaims } from "../packages/algebra/src/delta/sign.js";
import { DeltaSet, makeDelta } from "../packages/algebra/src/delta/set.js";
import { packSet, unpackSet } from "../packages/store/src/storage/pack.js";
import {
  admitSinglePeerTransfer,
  openSinglePeer,
  type DurablePeerStore,
  type PeerImageRead,
  type PeerImageWrite,
} from "../packages/peer/src/federation/single-peer.js";
import {
  OrdinaryJournalPeer,
  type DurableOrdinaryJournalStore,
  type OrdinaryJournalHead,
  type OrdinaryJournalRead,
} from "../packages/peer/src/federation/ordinary-journal-peer.js";

const MEMBER = "rhizomatic.txn.member";
const seedA = "11".repeat(32);
const seedB = "22".repeat(32);
const keyA = authorForSeed(seedA);
const keyB = authorForSeed(seedB);
const receiver = authorForSeed("33".repeat(32));
const senderP = authorForSeed("44".repeat(32));
const senderQ = authorForSeed("55".repeat(32));

const honest = (ts: number): Delta =>
  signClaims(
    {
      timestamp: ts,
      validFrom: ts,
      author: keyA,
      pointers: [{ role: "note", target: { kind: "primitive", value: "hello" } }],
    },
    seedA,
  );

const manifestOver = (memberIds: readonly string[], ts: number): Delta =>
  signClaims(
    {
      timestamp: ts,
      validFrom: ts,
      author: keyB,
      pointers: memberIds.map((id) => ({
        role: MEMBER,
        target: { kind: "delta" as const, deltaRef: { delta: id } },
      })),
    },
    seedB,
  );

// The ids that each pack section holds, read back through the string table.
function sections(bytes: Uint8Array): Record<"envelopes" | "members" | "loose", string[]> {
  const top = decode(bytes);
  if (top.t !== "map") throw new Error("pack is not a map");
  const field = (key: string): CborValue => top.v.find(([k]) => k === key)![1];
  const strings = field("strings");
  if (strings.t !== "array") throw new Error("strings is not an array");
  const ids = (key: string): string[] => {
    const records = field(key);
    if (records.t !== "array") throw new Error(`${key} is not an array`);
    return records.v.map((record) => {
      if (record.t !== "map") throw new Error("record is not a map");
      const i = record.v.find(([k]) => k === "i")![1];
      if (i.t !== "float") throw new Error("i is not a number");
      const s = strings.v[i.v]!;
      if (s.t !== "tstr") throw new Error("string entry is not text");
      return s.v;
    });
  };
  return { envelopes: ids("envelopes"), members: ids("members"), loose: ids("loose") };
}

function roundTrips(set: DeltaSet): void {
  const bytes = packSet(set);
  const back = unpackSet(bytes);
  expect(back.digest()).toBe(set.digest());
  for (const d of set) expect(back.get(d.id)?.sig).toEqual(d.sig);
  expect(bytesToHex(packSet(back))).toBe(bytesToHex(bytes));
}

describe("a far manifest timestamp (issue #249, SPEC-8 §3.1)", () => {
  it("the packer emits a pack that unpacks, with the member stored loose", () => {
    const m = honest(1765000000000);
    const manifest = manifestOver([m.id], 1e30);
    // The f64 sum that the reader would compute is not the member's timestamp.
    expect(1e30 + (1765000000000 - 1e30)).not.toBe(1765000000000);
    const set = DeltaSet.from([manifest, m]);
    roundTrips(set);
    expect(sections(packSet(set))).toEqual({
      envelopes: [manifest.id],
      members: [],
      loose: [m.id],
    });
  });

  it("the journal case (member 1, manifest 1e20) unpacks", () => {
    const m = honest(1);
    const manifest = manifestOver([m.id], 1e20);
    const set = DeltaSet.from([manifest, m]);
    roundTrips(set);
    expect(sections(packSet(set)).loose).toEqual([m.id]);
  });

  it("an overflowing dt stores the member loose", () => {
    const max = Number.MAX_VALUE;
    expect(max - -max).toBe(Infinity);
    const m = honest(max);
    const manifest = manifestOver([m.id], -max);
    const set = DeltaSet.from([manifest, m]);
    roundTrips(set);
    expect(sections(packSet(set)).loose).toEqual([m.id]);
  });

  it("a near member keeps the dt form", () => {
    const m = honest(1765000000001);
    const manifest = manifestOver([m.id], 1765000000500);
    const set = DeltaSet.from([manifest, m]);
    roundTrips(set);
    expect(sections(packSet(set))).toEqual({
      envelopes: [manifest.id],
      members: [m.id],
      loose: [],
    });
  });

  it("the rule compares numbers, so a -0 timestamp keeps the member form", () => {
    // SPEC-1 §4.1 normalizes -0 to +0, so -0 + 0 = +0 gives back the same canonical bytes.
    const m = makeDelta({
      timestamp: -0,
      validFrom: 0,
      author: "did:key:zZero",
      pointers: [{ role: "note", target: { kind: "primitive", value: "zero" } }],
    });
    const manifest = makeDelta({
      timestamp: -0,
      validFrom: 0,
      author: "did:key:zZero",
      pointers: [{ role: MEMBER, target: { kind: "delta", deltaRef: { delta: m.id } } }],
    });
    const set = DeltaSet.from([manifest, m]);
    roundTrips(set);
    expect(sections(packSet(set)).members).toEqual([m.id]);
  });

  it("only the first claiming manifest counts: a far first claimer stores the member loose", () => {
    const m = honest(1765000000000);
    // Pick the near manifest's timestamp so that the far manifest has the smaller id.
    const far = manifestOver([m.id], 1e30);
    let near = manifestOver([m.id], 1765000000500);
    for (let ts = 1765000000501; near.id < far.id; ts++) near = manifestOver([m.id], ts);
    expect(far.id < near.id).toBe(true);
    const set = DeltaSet.from([far, near, m]);
    roundTrips(set);
    expect(sections(packSet(set))).toEqual({
      envelopes: [far.id, near.id],
      members: [],
      loose: [m.id],
    });
  });
});

class ImageStore implements DurablePeerStore {
  image: Uint8Array | null = null;
  rows = new Map<string, Delta>();
  async readImage(): Promise<PeerImageRead> {
    if (this.image === null)
      return this.rows.size ? { status: "rows-without-image" } : { status: "empty" };
    return { status: "image", image: Uint8Array.from(this.image) };
  }
  async compareAndSet(
    _peer: string,
    expected: Uint8Array | null,
    next: Uint8Array,
    rows: readonly Delta[],
  ): Promise<PeerImageWrite> {
    const same =
      (expected === null && this.image === null) ||
      (expected !== null &&
        this.image !== null &&
        Buffer.from(expected).equals(Buffer.from(this.image)));
    if (!same) return { status: "conflict" };
    this.image = Uint8Array.from(next);
    for (const r of rows) this.rows.set(r.id, r);
    return { status: "durable" };
  }
}

class JournalStore implements DurableOrdinaryJournalStore {
  head: string | null = null;
  frames: Uint8Array[] = [];
  checkpointBytes?: Uint8Array;
  rows = new Map<string, Delta>();
  async readJournal(): Promise<OrdinaryJournalRead> {
    if (this.head === null)
      return this.rows.size ? { status: "rows-without-journal" } : { status: "empty" };
    return {
      status: "journal",
      head: this.head,
      frames: this.frames.map((f) => Uint8Array.from(f)),
      ...(this.checkpointBytes === undefined
        ? {}
        : { checkpoint: Uint8Array.from(this.checkpointBytes) }),
    };
  }
  async readAdmittedRows(_peer: string, ids: readonly string[]): Promise<readonly Delta[]> {
    return ids.flatMap((id) => {
      const row = this.rows.get(id);
      return row === undefined ? [] : [structuredClone(row)];
    });
  }
  async readAdmittedRowsDegraded(_peer: string, ids: readonly string[]) {
    return ids.map((id) => ({
      id,
      ...(this.rows.has(id) ? { row: structuredClone(this.rows.get(id)!) } : {}),
    }));
  }
  async readHead(): Promise<OrdinaryJournalHead> {
    return this.head === null ? { status: "missing" } : { status: "head", head: this.head };
  }
  async compareAndAppend(
    _peer: string,
    expected: string | null,
    next: string,
    frame: Uint8Array | null,
    rows: readonly Delta[],
  ): Promise<PeerImageWrite> {
    if (this.head !== expected || (expected === null && this.rows.size))
      return { status: "conflict" };
    this.head = next;
    if (frame !== null) this.frames.push(Uint8Array.from(frame));
    for (const row of rows) this.rows.set(row.id, structuredClone(row));
    return { status: "durable" };
  }
  async compareAndCheckpoint(
    _peer: string,
    expected: string,
    checkpoint: Uint8Array,
  ): Promise<PeerImageWrite> {
    if (this.head !== expected) return { status: "conflict" };
    this.checkpointBytes = Uint8Array.from(checkpoint);
    this.frames = [];
    return { status: "durable" };
  }
  // A restart: a fresh object that holds the same durable bytes.
  restarted(): JournalStore {
    const copy = new JournalStore();
    copy.head = this.head;
    copy.frames = this.frames.map((f) => Uint8Array.from(f));
    if (this.checkpointBytes !== undefined)
      copy.checkpointBytes = Uint8Array.from(this.checkpointBytes);
    copy.rows = new Map(this.rows);
    return copy;
  }
}

const transfer = (offered: Delta[], from: string, at: number) => ({
  offered,
  origin: { kind: "authenticated-peer" as const, peerId: from },
  arrivedAt: at,
  policyState: {},
  guards: [],
  isErasureCandidate: () => false,
  mode: "atomic" as const,
});

describe("a peer reopens its own durable state after a far manifest timestamp", () => {
  it("single-peer image: a stranger's manifest over another author's delta", async () => {
    const store = new ImageStore();
    expect((await openSinglePeer(store, receiver)).status).toBe("open");
    const m = honest(1765000000000);
    expect(
      (await admitSinglePeerTransfer(store, receiver, transfer([m], senderP, 10))).status,
    ).toBe("committed");
    const manifest = manifestOver([m.id], 1e30);
    expect(
      (await admitSinglePeerTransfer(store, receiver, transfer([manifest], senderQ, 11))).status,
    ).toBe("committed");
    const restarted = new ImageStore();
    restarted.image = store.image;
    restarted.rows = store.rows;
    const reopened = await openSinglePeer(restarted, receiver);
    expect(reopened.status).toBe("open");
    if (reopened.status !== "open") throw new Error("expected open");
    expect(reopened.state.base.admitted.has(m.id)).toBe(true);
    expect(reopened.state.base.admitted.has(manifest.id)).toBe(true);
  });

  it("ordinary journal: a member and its manifest in one transfer, then a checkpoint", async () => {
    const store = new JournalStore();
    const opened = await OrdinaryJournalPeer.open(store, receiver);
    if (opened.status !== "open") throw new Error("expected open");
    const m = honest(1);
    const manifest = manifestOver([m.id], 1e20);
    expect((await opened.peer.admit(transfer([m, manifest], senderP, 10))).status).toBe(
      "committed",
    );

    for (const allowDegraded of [false, true]) {
      const reopened = await OrdinaryJournalPeer.open(store.restarted(), receiver, {
        allowDegraded,
      });
      expect(reopened.status).toBe("open");
      if (reopened.status !== "open") throw new Error("expected open");
      expect(reopened.peer.availableDeltas().ids()).toEqual([m.id, manifest.id].sort());
    }

    // The checkpoint packs the whole admitted set; it too must reopen.
    const live = await OrdinaryJournalPeer.open(store, receiver);
    if (live.status !== "open") throw new Error("expected open");
    expect((await live.peer.checkpoint()).status).toBe("durable");
    expect(store.checkpointBytes).toBeDefined();
    const afterCheckpoint = await OrdinaryJournalPeer.open(store.restarted(), receiver);
    expect(afterCheckpoint.status).toBe("open");
    if (afterCheckpoint.status !== "open") throw new Error("expected open");
    expect(afterCheckpoint.peer.availableDeltas().ids()).toEqual([m.id, manifest.id].sort());
  });
});
