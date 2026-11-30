// A child of the fsck rails (sqlite-store-fsck.test.ts). It appends to and purges from one peer
// of the SQLite store at a path, again and again, until the file `<path>.stop` exists. Each
// append adds two deltas built by `admissionOf`: a fact at a new entity, and a negation of the
// fact before it, so that each commit writes `target` and `reference` rows. Every second append
// is followed by a purge of the two oldest deltas the child added. A `conflict` reads again.
// The open and each call are asked again, for up to a minute, when the store refuses
// `store-unavailable` for a busy or locked engine (reading 105): another process held the write
// lock past `busyTimeoutMs`, which a loaded machine can make happen. Any other refusal ends the
// child at once.
// Arguments: the path and the peer id. It prints `started 1` after its first commit and
// `done {appends, purges}` at its end.

import { existsSync, writeSync } from "node:fs";
import { makeDelta } from "../../packages/algebra/src/delta/set.js";
import type { Delta } from "../../packages/algebra/src/delta/types.js";
import { admissionOf } from "../../packages/store/src/storage/admission.js";
import { openSqliteStore } from "../../packages/store-sqlite/src/storage/sqlite-store.js";
import { StoreError } from "../../packages/store/src/storage/store.js";

const [path, peerId] = process.argv.slice(2) as [string, string];
const print = (word: string, value: unknown): void => {
  writeSync(1, `${word} ${JSON.stringify(value)}\n`);
};

const AUTHOR = `ed25519:${"0f".repeat(32)}`;
const fact = (n: number): Delta =>
  makeDelta({
    timestamp: n,
    validFrom: 0,
    author: AUTHOR,
    pointers: [{ role: "about", target: { kind: "entity", entity: { id: `churn:${n}` } } }],
  });
const negation = (n: number, of: Delta): Delta =>
  makeDelta({
    timestamp: n,
    validFrom: 0,
    author: AUTHOR,
    pointers: [{ role: "negates", target: { kind: "delta", deltaRef: { delta: of.id } } }],
  });

/** The driver's whole refusal for a busy or locked engine, with the engine's code. */
const LOCK =
  /^the SQLite store cannot serve this call now \(SQLITE_(BUSY|LOCKED)(_[A-Z]+)?\); ask again$/;

/** The call, asked again while the engine is busy or locked. */
async function patient<T>(call: () => Promise<T>): Promise<T> {
  const deadline = Date.now() + 60_000;
  for (;;) {
    try {
      return await call();
    } catch (error) {
      const again =
        error instanceof StoreError &&
        error.code === "store-unavailable" &&
        LOCK.test(error.message);
      if (!again || Date.now() > deadline) throw error;
    }
  }
}

const store = await patient(() => openSqliteStore(path));
let appends = 0;
let purges = 0;
try {
  const peer = await patient(() => store.peer(peerId));
  const mine: string[] = [];
  let before = fact(0);
  for (let n = 1; !existsSync(`${path}.stop`); n++) {
    const now = await patient(() => peer.read());
    const made = fact(n);
    const deltas = [made, negation(n, before)];
    const result = await patient(() =>
      peer.append(
        admissionOf(now, deltas, { at: n, sender: "churn", nextHead: `churn-${process.pid}-${n}` }),
      ),
    );
    now.release();
    if (result.status !== "committed") continue;
    before = made;
    mine.push(...deltas.map((d) => d.id));
    if (++appends === 1) print("started", 1);
    if (appends % 2 === 0) {
      const purged = mine.splice(0, 2);
      await patient(() => peer.purge(purged));
      purges++;
    }
  }
} finally {
  await store.close();
}
print("done", { appends, purges });
