// The query-plan rail of the SQLite store (slice 4 plan §5 and §8 item 18), part 3: timing. Each
// read, one append and one purge run against a peer with 2,000 unrelated deltas and against a
// peer with 32,000, each in its own store. The time at the larger size may be at most four times
// the time at the smaller: an indexed statement grows by a logarithm, a scan of the peer by 16.
// A plan shows no foreign-key action, so the append and the purge are timed too: a cascade
// without its index reads the whole peer. The append and the purge also write the path of each
// changed id in the holdings digest, whose depth grows by a logarithm.
//
// Timed from outside with a monotonic clock, as the slice 3 rails are (§4.11 reading 36). Each
// size is measured as the fastest of three runs. The rail measures again when the ratio passes
// the bound, and fails only when three measurements in a row pass it: a scan passes it every
// time, and a stall on a busy host rarely does three times. The TypeScript witness has no
// shared timing lock across test files, so the repeat is what keeps a stall from failing it.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeDelta, makeNegationClaims } from "../packages/algebra/src/delta/set.js";
import type { Delta } from "../packages/algebra/src/delta/types.js";
import type {
  PeerStore,
  Snapshot,
  Store,
  VerifiedDelta,
} from "../packages/store/src/storage/store.js";
import { sqliteFixture } from "./support/sqlite-fixture.js";

const fixture = sqliteFixture("rhizomatic-sqlite-timing");
afterAll(() => fixture.cleanup());

const SMALL = 2_000;
const LARGE = 32_000;
const BOUND = 4;
const CALLS = 400;
const WRITES = 100;
const ATTEMPTS = 3;
const RUNS = 3;

const AUTHOR = `ed25519:${"0d".repeat(32)}`;
const fake = (n: number): string => `1e20${n.toString(16).padStart(64, "0")}`;

/**
 * A delta with four entity pointers and four `negates` pointers: four rows in `target` and four
 * in `reference`, so a statement that reads the peer's rows reads many.
 */
const linked = (entity: string, n: number): Delta =>
  makeDelta({
    timestamp: n,
    validFrom: 0,
    author: AUTHOR,
    pointers: [0, 1, 2, 3].flatMap((k) => [
      { role: "about", target: { kind: "entity", entity: { id: `${entity}/${k}` } } },
      { role: "negates", target: { kind: "delta", deltaRef: { delta: fake(4 * n + k) } } },
    ]),
  });

type Sized = {
  store: Store;
  peer: PeerStore;
  hot: Delta[];
  next: () => number;
  append: (deltas: readonly Delta[]) => Promise<void>;
  victims: Delta[];
};

async function sized(bulk: number): Promise<Sized> {
  const store = await fixture.open();
  const peer = await store.createPeer("peer:timed", { erasure: "unproven" });
  let sequence = 0;
  let head: string | null = null;
  const member = (delta: Delta): VerifiedDelta => ({
    delta,
    arrival: {
      id: delta.id,
      at: sequence + 1,
      sequence: ++sequence,
      transfer: sequence,
      sender: "t",
    },
  });
  const append = async (deltas: readonly Delta[]): Promise<void> => {
    const next = `head-${sequence + deltas.length}`;
    const result = await peer.append({
      expectedHead: head,
      nextHead: next,
      frame: null,
      added: deltas.map(member),
    });
    if (result.status !== "committed") throw new Error(result.status);
    head = next;
  };
  const facts = Array.from({ length: 4 }, (_, i) => linked("hot", 10_000_000 + i));
  const negation = makeDelta(makeNegationClaims(AUTHOR, 10_000_100, facts[0]!.id));
  const again = makeDelta(makeNegationClaims(AUTHOR, 10_000_101, negation.id));
  const hot = [...facts, negation, again];
  await append(hot);
  for (let start = 0; start < bulk; start += 4_000)
    await append(
      Array.from({ length: Math.min(4_000, bulk - start) }, (_, i) =>
        linked(`bulk:${start + i}`, start + i),
      ),
    );
  // The deltas the purge runs remove: each with rows in every per-peer table.
  const victims = Array.from({ length: ATTEMPTS * RUNS * WRITES }, (_, i) =>
    linked(`victim:${i}`, 20_000_000 + i),
  );
  await append(victims);
  let fresh = 30_000_000;
  return { store, peer, hot, next: () => fresh++, append, victims };
}

/** The fastest of `RUNS` runs of `body`, in ms. */
async function fastest(body: () => Promise<void>): Promise<number> {
  let best = Number.POSITIVE_INFINITY;
  for (let run = 0; run < RUNS; run++) {
    const start = performance.now();
    await body();
    best = Math.min(best, performance.now() - start);
  }
  return best;
}

describe("the query-plan rail, part 3: the time of each operation does not grow with the peer", () => {
  let small: Sized;
  let large: Sized;
  beforeAll(async () => {
    small = await sized(SMALL);
    large = await sized(LARGE);
  }, 600_000);

  const calls =
    (call: (s: Sized) => Promise<unknown>, times = CALLS) =>
    (s: Sized) =>
    async () => {
      for (let i = 0; i < times; i++) await call(s);
    };
  const at = async (s: Sized) => s.peer.read();
  const ops: Record<string, (s: Sized) => () => Promise<void>> = {
    read: calls(async (s) => (await at(s)).release()),
    get: calls(async (s) => (await at(s)).get(s.hot.map((d) => d.id))),
    arrivals: calls(async (s) => (await at(s)).arrivals(s.hot.map((d) => d.id))),
    targets: calls(async (s) => (await at(s)).targets(["hot/0"])),
    negators: calls(async (s) => (await at(s)).negators([s.hot[0]!.id])),
    scope: calls(async (s) =>
      (await at(s)).scope({ anchors: [{ kind: "entity", entity: "hot/0" }] }),
    ),
    "scope with every pushdown": calls(async (s) =>
      (await at(s)).scope({
        anchors: [{ kind: "entity", entity: "hot/0" }],
        pushdown: {
          arrivalAtMost: 3,
          timestampAtMost: 20_000_000,
          excludeIds: [s.hot[1]!.id],
        },
        exclude: [s.hot[2]!.id],
      }),
    ),
    changes: calls(async (s) => {
      const r = (await at(s)).revision;
      await s.peer.changes(r - 1, r);
    }),
    // The digest's root node, and the node of the hot facts' first two digits after `1e20`.
    digest: calls(async (s) => {
      const snapshot = await at(s);
      await snapshot.digest("");
      await snapshot.digest(s.hot[0]!.id.slice(0, 6));
    }),
    // An append and a purge write the digest's path in their transaction (§4.13 reading 139).
    append: calls(async (s) => s.append([linked(`new:${s.next()}`, s.next())]), WRITES),
    purge: calls(async (s) => {
      await s.peer.purge([s.victims.pop()!.id]);
    }, WRITES),
  };

  for (const [name, op] of Object.entries(ops))
    it(`${name}: at ${LARGE} deltas at most ${BOUND} times the time at ${SMALL}`, async () => {
      await withinBound(name, op(small), op(large));
    }, 600_000);
});

/** Times both bodies, and measures again while the ratio passes the bound, up to three times. */
async function withinBound(name: string, small: () => Promise<void>, large: () => Promise<void>) {
  const seen: string[] = [];
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const t = await fastest(small);
    const T = await fastest(large);
    seen.push(`${t.toFixed(2)} ms and ${T.toFixed(2)} ms, ratio ${(T / t).toFixed(2)}`);
    if (T / t <= BOUND) break;
  }
  console.log(`sqlite timing, ${name}: ${seen.join("; ")}`);
  const last = seen.at(-1)!;
  expect(Number(last.split("ratio ")[1]), last).toBeLessThanOrEqual(BOUND);
}

describe("the time of a feed read does not grow with the size of the records beside it", () => {
  // A table that keys whole rows (WITHOUT ROWID) compares a key with every cell a seek passes, and
  // a cell that overflows its page is read whole. A feed whose records sit beside records of
  // 12,000 ids then costs the size of those neighbours. The same feed beside records of one id
  // is the reference.
  const NEIGHBOUR = 12_000;
  const plain = (n: number): Delta =>
    makeDelta({
      timestamp: n,
      validFrom: 0,
      author: AUTHOR,
      pointers: [{ role: "about", target: { kind: "entity", entity: { id: `p:${n}` } } }],
    });

  async function feed(size: number) {
    const store = await fixture.open({ changeRetention: "unbounded" });
    const peer = await store.createPeer("peer:feed", { erasure: "unproven" });
    let sequence = 0;
    let head: string | null = null;
    const append = async (deltas: readonly Delta[]) => {
      const next = `head-${sequence + 1}`;
      const result = await peer.append({
        expectedHead: head,
        nextHead: next,
        frame: null,
        added: deltas.map((delta) => ({
          delta,
          arrival: { id: delta.id, at: 1, sequence: ++sequence, transfer: sequence, sender: "f" },
        })),
      });
      if (result.status !== "committed") throw new Error(result.status);
      head = next;
      return result.revision;
    };
    const neighbours = Array.from({ length: size }, (_, i) => plain(50_000_000 + i));
    await append([plain(1)]);
    await append(neighbours);
    await append([plain(2)]);
    await peer.purge(neighbours.map((d) => d.id));
    const target = await append([plain(3)]);
    await append(neighbours);
    await append([plain(4)]);
    return async () => {
      for (let i = 0; i < CALLS; i++) await peer.changes(target - 1, target);
    };
  }

  it(`changes beside records of ${NEIGHBOUR} ids: at most ${BOUND} times the time beside records of one`, async () => {
    await withinBound("changes beside large records", await feed(1), await feed(NEIGHBOUR));
  }, 600_000);
});

describe("the time of a read does not grow with the size of the arrival records beside it", () => {
  // An arrival record has no size bound. A table that keys whole rows (WITHOUT ROWID) reads every
  // cell a seek passes, and an arrival that overflows its page is read whole. A read of one small
  // holding beside holdings with senders of 1 MB then costs the size of those neighbours. The same
  // read beside senders of one character is the reference. `targets`, `negators` and `scope` read
  // `holding.seq` of each row they find, for the snapshot's bound (§4.13 reading 131).
  const NEIGHBOURS = 40;
  const SENDER = 1_000_000;

  async function beside(sender: string) {
    const store = await fixture.open();
    const peer = await store.createPeer("peer:senders", { erasure: "unproven" });
    const deltas = Array.from({ length: NEIGHBOURS + 1 }, (_, n) =>
      makeDelta({
        timestamp: n,
        validFrom: 0,
        author: AUTHOR,
        pointers: [{ role: "about", target: { kind: "entity", entity: { id: `s:${n}` } } }],
      }),
    );
    const [small] = deltas.splice(NEIGHBOURS / 2, 1);
    const strike = makeDelta(makeNegationClaims(AUTHOR, 99, small!.id));
    let sequence = 0;
    const entry = (delta: Delta, from: string): VerifiedDelta => ({
      delta,
      arrival: { id: delta.id, at: 1, sequence: ++sequence, transfer: sequence, sender: from },
    });
    const result = await peer.append({
      expectedHead: null,
      nextHead: "h",
      frame: null,
      added: [
        entry(small!, "s"),
        entry(strike, "s"),
        ...deltas.map((delta) => entry(delta, sender)),
      ],
    });
    if (result.status !== "committed") throw new Error(result.status);
    const entity = `s:${NEIGHBOURS / 2}`;
    const each = (read: (snapshot: Snapshot) => Promise<unknown>) => async (): Promise<void> => {
      for (let i = 0; i < CALLS; i++) await read(await peer.read());
    };
    return {
      get: each((s) => s.get([small!.id])),
      targets: each((s) => s.targets([entity])),
      negators: each((s) => s.negators([small!.id])),
      scope: each((s) => s.scope({ anchors: [{ kind: "entity", entity }] })),
    };
  }

  for (const op of ["get", "targets", "negators", "scope"] as const)
    it(`${op} beside senders of ${SENDER} characters: at most ${BOUND} times the time beside senders of one`, async () => {
      const [plain, large] = [await beside("s"), await beside("s".repeat(SENDER))];
      await withinBound(`${op} beside large senders`, plain[op], large[op]);
    }, 600_000);
});
