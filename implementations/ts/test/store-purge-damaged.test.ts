// A purge of a damaged id (SPEC-18 proposal §4.13 reading 136). On the SQLite store the remedy for
// a row a read refuses is `purge([id])`, and that purge completes. Each SQLite rail is two-sided:
// the damaged target is gone, and a named live bystander still reads. On the memory store, a held
// id whose row is gone refuses the purge with StoreIntegrityError, and the store is unchanged. The
// SQLite damage is made by a second connection on a file in a new temporary directory; the memory
// damage by a test-only watch on `Map.prototype.get`, which records the store's map of rows while
// one read runs.

import Database from "better-sqlite3";
import { afterAll, describe, expect, it } from "vitest";
import { makeDelta } from "../packages/algebra/src/delta/set.js";
import type { Delta } from "../packages/algebra/src/delta/types.js";
import { admissionOf } from "../packages/store/src/storage/admission.js";
import { createMemoryStore } from "../packages/store/src/storage/memory-store.js";
import {
  openSqliteStore,
  type SqliteStore,
} from "../packages/store-sqlite/src/storage/sqlite-store.js";
import {
  type ErasurePosture,
  type IntegrityFault,
  type PeerStore,
  StoreIntegrityError,
} from "../packages/store/src/storage/store.js";
import { sqliteFixture } from "./support/sqlite-fixture.js";

const fixture = sqliteFixture("rhizomatic-purge-damaged");
const opened: SqliteStore[] = [];
afterAll(async () => {
  for (const store of opened) await store.close();
  await fixture.cleanup();
});

const AUTHOR = `ed25519:${"6e".repeat(32)}`;
let stamp = 0;
const fact = (entity: string): Delta =>
  makeDelta({
    timestamp: ++stamp,
    validFrom: 0,
    author: AUTHOR,
    pointers: [{ role: "about", target: { kind: "entity", entity: { id: entity } } }],
  });

let heads = 0;
async function add(peer: PeerStore, deltas: readonly Delta[]): Promise<void> {
  const now = await peer.read();
  const result = await peer.append(
    admissionOf(now, deltas, { at: 1, sender: "local", nextHead: `head-${++heads}` }),
  );
  if (result.status !== "committed") throw new Error(`append answered ${result.status}`);
}

/** The target is gone from every read, and the bystander reads as before. */
async function goneAndKept(peer: PeerStore, target: Delta, bystander: Delta) {
  const now = await peer.read();
  expect([
    await now.get([target.id]),
    await now.arrivals([target.id]),
    await now.targets(["e:target"]),
  ]).toEqual([[], [], []]);
  expect(await now.get([bystander.id])).toEqual([bystander]);
  expect((await now.arrivals([bystander.id])).map((r) => r.id)).toEqual([bystander.id]);
  expect(await now.targets(["e:bystander"])).toEqual([bystander.id]);
  expect(now.count).toBe(1);
}

describe("a purge of a damaged id on the SQLite store", () => {
  async function filled(posture: ErasurePosture) {
    const path = fixture.path();
    const store = await openSqliteStore(path);
    opened.push(store);
    const peer = await store.createPeer("peer:a", { erasure: posture });
    const target = fact("e:target");
    const bystander = fact("e:bystander");
    await add(peer, [target, bystander]);
    const damage = (sql: string, ...args: unknown[]): void => {
      const db = new Database(path);
      try {
        db.pragma("foreign_keys = OFF");
        db.prepare(sql).run(...args);
      } finally {
        db.close();
      }
    };
    return { store, peer, target, bystander, damage };
  }

  it.each([
    ["claims that do not hash to their id", "UPDATE delta SET claims = x'f6' WHERE id = ?"],
    ["a lost delta row", "DELETE FROM delta WHERE id = ?"],
    ["an arrival record that is not one", "UPDATE holding SET arrival = '{}' WHERE delta = ?"],
  ])(
    "%s: the purge answers removed, the target is gone, the bystander reads, and fsck finds nothing",
    async (_, sql) => {
      const { store, peer, target, bystander, damage } = await filled("unproven");
      damage(sql, target.id);
      const report = await peer.purge([target.id]);
      expect([report.claim, report.targets]).toEqual([
        "unproven",
        [{ id: target.id, outcome: "removed" }],
      ]);
      await goneAndKept(peer, target, bystander);
      expect((await store.openAdmin().fsck()).faults).toEqual([]);
    },
  );

  it.skipIf(process.platform !== "linux")(
    "a peer of posture proven: the purge of damaged claims answers proven, the target is gone, and the bystander reads",
    async () => {
      const { peer, target, bystander, damage } = await filled("proven");
      damage("UPDATE delta SET claims = x'f6' WHERE id = ?", target.id);
      const report = await peer.purge([target.id]);
      expect([report.claim, report.targets]).toEqual([
        "proven",
        [{ id: target.id, outcome: "removed" }],
      ]);
      await goneAndKept(peer, target, bystander);
    },
  );
});

describe("a purge of a damaged id on the memory store", () => {
  const faultOf = (call: Promise<unknown>) =>
    call.then(
      () => "answered",
      (error: unknown) =>
        error instanceof StoreIntegrityError
          ? (({ kind, peer, id }: IntegrityFault) => ({ kind, peer, id }))(error.fault)
          : `not a StoreIntegrityError: ${String(error)}`,
    );

  it("a held id whose row is gone: the purge throws claims-unreadable, removes nothing, and the target's holding, a named companion and the bystander stay", async () => {
    const store = createMemoryStore();
    const peer = await store.createPeer("peer:a", { erasure: "unproven" });
    const target = fact("e:target");
    const bystander = fact("e:bystander");
    let companion = fact("e:companion");
    while (companion.id > target.id) companion = fact("e:companion");
    await add(peer, [target, bystander, companion]);
    const snapshot = await peer.read();
    const real = Map.prototype.get;
    const rows: Map<unknown, unknown>[] = [];
    Map.prototype.get = function (this: Map<unknown, unknown>, key: unknown) {
      const value: unknown = real.call(this, key);
      if (key === target.id && typeof value === "object" && value !== null && "holders" in value)
        rows.push(this);
      return value;
    };
    let pending: Promise<unknown>;
    try {
      pending = snapshot.get([target.id]);
    } finally {
      Map.prototype.get = real;
    }
    await pending;
    expect(rows.length).toBe(1);
    rows[0]!.delete(target.id);
    const fault = { kind: "claims-unreadable", peer: "peer:a", id: target.id };
    const feed = await peer.changes(0);
    const faults = (await store.openAdmin().fsck()).faults;

    expect(await faultOf(peer.purge([target.id, companion.id]))).toEqual(fault);

    const now = await peer.read();
    expect([now.revision, now.count]).toEqual([snapshot.revision, 3]);
    expect(await peer.changes(0)).toEqual(feed);
    expect(await faultOf(now.arrivals([target.id]))).toEqual(fault);
    for (const kept of [companion, bystander]) {
      expect(await now.get([kept.id])).toEqual([kept]);
      expect((await now.arrivals([kept.id])).map((r) => r.id)).toEqual([kept.id]);
    }
    expect(await now.targets(["e:companion", "e:bystander"])).toEqual(
      [companion.id, bystander.id].sort(),
    );
    expect((await store.openAdmin().fsck()).faults).toEqual(faults);
  });

  it.each([
    ["sorted before", "good first"],
    ["sorted before", "damaged first"],
    ["sorted after", "good first"],
    ["sorted after", "damaged first"],
  ])(
    "a held id whose row counts 0 holders, with a good id %s it, %s: the purge throws count-mismatch (holders), removes nothing, and both peers read as before",
    async (side, first) => {
      const store = createMemoryStore();
      const a = await store.createPeer("peer:a", { erasure: "unproven" });
      const b = await store.createPeer("peer:b", { erasure: "unproven" });
      const target = fact("e:target");
      let good = fact("e:good");
      while (side === "sorted before" ? good.id > target.id : good.id < target.id)
        good = fact("e:good");
      const bystander = fact("e:bystander");
      const other = fact("e:other");
      await add(a, [target, good, bystander]);
      await add(b, [other]);
      const snapshot = await a.read();
      const real = Map.prototype.get;
      const rows: { holders: number }[] = [];
      Map.prototype.get = function (this: Map<unknown, unknown>, key: unknown) {
        const value: unknown = real.call(this, key);
        if (key === target.id && typeof value === "object" && value !== null && "holders" in value)
          rows.push(value as { holders: number });
        return value;
      };
      let pending: Promise<unknown>;
      try {
        pending = snapshot.get([target.id]);
      } finally {
        Map.prototype.get = real;
      }
      await pending;
      expect(rows.length).toBe(1);
      rows[0]!.holders = 0;
      const feed = await a.changes(0);
      const otherFeed = await b.changes(0);
      const faults = (await store.openAdmin().fsck()).faults;
      const named = first === "good first" ? [good.id, target.id] : [target.id, good.id];

      const answer = await a.purge(named).then(
        (report) => report,
        (error: unknown) => error,
      );

      expect(answer).toBeInstanceOf(StoreIntegrityError);
      const { kind, peer, id, key, detail } = (answer as StoreIntegrityError).fault;
      expect({ kind, peer, id, key, detail }).toEqual({
        kind: "count-mismatch",
        peer: "peer:a",
        id: target.id,
        key: "holders",
        detail: "memory store: the row counts 0 holders and this peer holds it",
      });
      const now = await a.read();
      expect([now.revision, now.count]).toEqual([snapshot.revision, 3]);
      expect(await a.changes(0)).toEqual(feed);
      expect(await b.changes(0)).toEqual(otherFeed);
      expect(await now.get([target.id])).toEqual([target]);
      expect(await now.targets(["e:target"])).toEqual([target.id]);
      for (const kept of [good, bystander]) expect(await now.get([kept.id])).toEqual([kept]);
      expect(await (await b.read()).get([other.id])).toEqual([other]);
      expect((await store.openAdmin().fsck()).faults).toEqual(faults);
      rows[0]!.holders = 1;
      const repaired = await a.purge([target.id]);
      expect([repaired.targets, repaired.retains]).toEqual([
        [{ id: target.id, outcome: "removed" }],
        [{ surface: "change-feed", holds: "id" }],
      ]);
    },
  );
});
