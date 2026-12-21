// Slice 4.27 (docs/alg2/4-27-loose.md), "Bounds and work" and "One offline fork" 2, 4 and 5: the intake
// bounds, the work of one attempt, probes for scans that no counter would see, and the modules the
// recipient can reach at all.
//
// Work of a success, counted on paper before any run:
// - Three files of 35,824 + 2 × 1,187 = 38,198 octets, each indexed once: 53 + 6 + 6 = 65 members.
// - One request index of Connect's 21 rows; one grant index of 2 rows; one index of 42 proofs.
// - Basis entries of Connect read: 21 for the index, 21 while verifying, 21 for the reused answers.
// - 23 pins, each with one pin lookup, one request lookup and one match: 21 against Connect's authority,
//   2 on the exact q of a grant, each with one permission.
// - Digest lookups while Loose runs: 46 for coverage bodies, and one per distinct Ref in each reused
//   answer: body 1 + 1, proof 1 + 1, destination 2, pointers m, n, b, e, s 1 each, incoming at R 3 in E
//   and 1 in S: 15. In all 61, each with one candidate. Without the additional inputs, 57.
//
// Probes, installed when the run asks its first permission and removed in finally:
// - Map traversal: iteration of Maps keyed by digests, questions or trial delivery handles, keys alone included.
// - The decoded request, evaluation and authentication tables of Connect: each indexed read, each `in`
//   test, each own-key listing and each iterator, through a proxy placed when the decoder froze them.
// - A second decode of a table of Connect's size.
// Blind spots: an iterator or copy taken before the run and used in it, a scan of the octets or strings
// themselves, state inside a closure that is not one of these Maps or arrays, and an iteration method
// saved before the patch. Unmetered: hex and key strings, one JSON parse of the pins for the table and
// one for the ambiguity check, a copy of each file, the callback log, and the decode of each observation
// body a lookup returns (counted, not metered by octet).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { basisRequest } from "../src/basis.ts";
import { evaluationRequest } from "../src/replay.ts";
import {
  choices, claimOf, connectRun, deliver, EXTRA, extraFile, FILES, grantFor, GRANTS, LOOSE, pinRows, TOOLS, unassigned, unhex,
} from "./fork-loose-fixture.ts";
import { admit, type Delivery, forkOffline, ForkWork, LIMITS } from "./fork-loose-recipient.ts";
import { exportWith } from "./reuse-fixture.ts";

const CONNECT_FILE = (() => {
  const r = exportWith(connectRun().record).r;
  if (!r.ok) throw new Error("Connect unavailable");
  return r.bytes;
})();
const first = FILES.connect.deliveries;

describe("the intake bounds", () => {
  const tiny = (handle: string, octets = 3): Delivery => ({ handle, bytes: new Uint8Array(octets) });
  const small = { files: 3, octets: 4 };
  /** Refused before anything is indexed or inspected. */
  const refused = (d: readonly Delivery[], limits: typeof small, reason: RegExp) => {
    const work = new ForkWork();
    const a = admit(d, work, limits);
    assert.ok(!a.ok);
    assert.match(a.reason, reason);
    assert.deepEqual([work.files, work.octets, work.roleBuilds, work.base.deliveries, work.base.membersInspected], [0, 0, 0, 0, 0]);
  };

  test("three files of 65,536 octets at most; repeats count", () => {
    assert.deepEqual({ ...LIMITS }, { files: 3, octets: 65_536 });
    const same = new Uint8Array(3);
    const three = ["a", "b", "c"].map((handle) => ({ handle, bytes: same }));
    const work = new ForkWork();
    const a = admit(three, work, small);
    assert.ok(a.ok);
    assert.deepEqual([a.arrivals.size, work.files, work.octets], [3, 3, 9]);
    refused([...three, { handle: "d", bytes: same }], small, /more than 3 files/);
  });

  test("both bounds are inclusive and lower with the limits given", () => {
    for (const files of [1, 2]) {
      assert.ok(admit([tiny("a"), tiny("b")].slice(0, files), new ForkWork(), { files, octets: 4 }).ok);
      refused([tiny("a"), tiny("b"), tiny("c")].slice(0, files + 1), { files, octets: 4 }, new RegExp(`more than ${files} files`));
    }
    assert.ok(admit([tiny("a", 4)], new ForkWork(), small).ok);
    refused([tiny("a", 5)], small, /more than 4 octets/);
    // The last of three too long: the first two are not inspected either.
    refused([tiny("a"), tiny("b"), tiny("c", 5)], small, /more than 4 octets/);
    assert.equal(forkOffline(deliver(CONNECT_FILE), choices(), new ForkWork(), { files: 3, octets: CONNECT_FILE.length }).stage, "success");
    const low = forkOffline(deliver(CONNECT_FILE), choices(), new ForkWork(), { files: 3, octets: CONNECT_FILE.length - 1 });
    assert.deepEqual([low.stage, low.prior, low.run], ["intake", null, null]);
  });

  test("test overrides can lower the two ceilings only, before any delivery is read", () => {
    const unread = { get handle(): string { throw new Error("read delivery"); }, bytes: new Uint8Array(1) };
    for (const limits of [
      { ...LIMITS, files: LIMITS.files + 1 }, { ...LIMITS, octets: LIMITS.octets + 1 },
      { ...LIMITS, files: NaN }, { ...LIMITS, octets: NaN },
    ]) refused([unread], limits, /invalid intake limits/);
  });

  test("a changing getter is read once, for the bytes and for the handle", () => {
    const reads = { bytes: 0, handle: 0 };
    const d: Delivery = {
      get handle() { reads.handle += 1; return reads.handle === 1 ? "a" : "z"; },
      get bytes() { reads.bytes += 1; return new Uint8Array(reads.bytes === 1 ? 3 : 5); },
    };
    const work = new ForkWork();
    const a = admit([d], work, small);
    assert.ok(a.ok);
    assert.deepEqual([reads, [...a.arrivals.keys()], work.octets], [{ bytes: 1, handle: 1 }, ["a"], 3]);
  });

  test("a false own length neither hides octets nor invents them", () => {
    const lie = (octets: number, length: number) => ({ handle: "a", bytes: Object.defineProperty(new Uint8Array(octets), "length", { value: length }) });
    refused([lie(5, 1)], small, /more than 4 octets/);
    const work = new ForkWork();
    assert.ok(admit([lie(3, 1)], work, small).ok);
    assert.equal(work.octets, 3);
    assert.ok(admit([lie(3, 9)], work, small).ok);
    assert.equal(work.octets, 6);
  });

  test("a repeated handle, an absent prior file and bytes that are no file", () => {
    refused([tiny("a"), tiny("a")], small, /one handle for two deliveries/);
    const absent = forkOffline(deliver(CONNECT_FILE).slice(1), choices());
    assert.deepEqual([absent.stage, absent.prior], ["intake", null]);
    const work = new ForkWork();
    const f = forkOffline(deliver(CONNECT_FILE, [["from-E", new Uint8Array(3)], ["from-S", extraFile("S")]]), choices(), work);
    assert.deepEqual([f.stage, f.reason], ["refused", "incomplete"]);
    assert.equal(f.run!.log.find((l) => l.refused !== null)!.refused, "not a file");
  });

  test("Loose's program is apart from the three files and still bounded; it must resolve at the recipient's pin", () => {
    assert.equal(unhex(LOOSE).length, 5_704);
    for (const program of [new Uint8Array(LIMITS.octets + 1), unhex(LOOSE).subarray(1)]) {
      const work = new ForkWork();
      const f = forkOffline(deliver(CONNECT_FILE), { ...choices(), program }, work);
      assert.deepEqual([f.stage, f.run, work.callbacks.pins], ["selection", null, 0]);
    }
  });

  test("ambiguous choices stop before any route opens: two grants for one question, one observation for two", () => {
    const two = forkOffline(deliver(CONNECT_FILE), choices({ supplements: [...GRANTS(), grantFor("E", "from-S")] }));
    assert.deepEqual([two.stage, two.reason, two.run], ["choices", "two grants for one question", null]);
    const rows = pinRows("loose");
    const other = rows.find(([n, , o]) => n === "E" && o !== EXTRA.E.observation)![2];
    const pinned = forkOffline(deliver(CONNECT_FILE), choices({ pins: rows.map(([n, q, o]) => [n, q, o === EXTRA.E.observation ? other : o]) }));
    assert.deepEqual([pinned.stage, pinned.reason, pinned.run], ["choices", "one observation pinned for two questions of a component", null]);
  });
});

// ---------------------------------------------------------------------------------------------

describe("the work of one attempt", () => {
  /** An attempt with a hook at the run's first permission: every index is built and no callback has run. */
  function hooked(extras: Parameters<typeof deliver>[1], work: ForkWork, start: () => void, supplements = GRANTS()) {
    let begun = false;
    const base = choices({ supplements });
    const decide: typeof base.run.decide = (d) => {
      if (!begun) { begun = true; start(); }
      return base.run.decide(d);
    };
    return forkOffline(deliver(CONNECT_FILE, extras), { ...base, run: { ...base.run, decide } }, work);
  }

  test("a success: every counter at its paper value, the indexes built once and before the run", () => {
    const work = new ForkWork();
    let before = { digests: 0, candidates: 0, questions: 0 };
    let entries = 0;
    const f = hooked(undefined, work, () => {
      before = { ...work.base.lookups };
      entries = work.base.entryReads;
      assert.deepEqual([work.grantIndexes, work.proofIndexes, work.base.requestIndexes, work.roleBuilds], [1, 1, 1, 3]);
    });
    assert.equal(f.stage, "success");
    const { base, callbacks, supplied, ...own } = work;
    assert.deepEqual({ ...own }, {
      files: 3, octets: 38_198, roleBuilds: 3, grantIndexes: 1, grantRows: 2, proofIndexes: 1, proofRows: 42, requestLookups: 23, permissions: 2, matches: 23, evidenceReads: 46, missing: 0,
    });
    assert.deepEqual([{ ...callbacks }, { ...supplied }], [{ pins: 23, answer: 23, lookup: 46 }, { prior: 21, supplement: 2 }]);
    assert.deepEqual([base.deliveries, base.fileOctets, base.membersInspected, base.requestIndexes, base.requestRows, entries, base.entryReads], [3, 38_198, 65, 1, 21, 42, 63]);
    assert.deepEqual([base.lookups.digests - before.digests, base.lookups.candidates - before.candidates, base.lookups.questions - before.questions], [61, 61, 23]);
    for (const [h, members] of [["connect", 53], ["from-E", 6], ["from-S", 6]] as const) {
      const { build, members: held } = f.arrivals.get(h)!.received!;
      assert.deepEqual([held, build.indexEntries, build.buildComparisons], [members, members, 0], h);
    }
  });

  test("without the additional inputs: the same indexes, both grants consulted despite missing files, 57 digest lookups", () => {
    const work = new ForkWork();
    let before = 0;
    const f = hooked([], work, () => { before = work.base.lookups.digests; });
    assert.equal(f.stage, "refused");
    assert.deepEqual([work.files, work.roleBuilds, work.grantRows, work.permissions, work.matches, work.requestLookups], [1, 1, 2, 2, 21, 23]);
    assert.deepEqual([work.callbacks, work.supplied], [{ pins: 23, answer: 23, lookup: 44 }, { prior: 21, supplement: 0 }]);
    assert.equal(work.base.lookups.digests - before, 57);
  });

  /** Recognize digests and (component, question) keys. Identify deliveries by the value under any handle. */
  const INDEXED = /^(?:[CES]\0)?(?:[0-9a-f]{2}){32,}$/;
  const METHODS = [Symbol.iterator, "entries", "keys", "values", "forEach"] as const;
  /** Runs `body` with a switch that logs and forbids traversal of such Maps; restores in finally. */
  function guardedMaps<X>(body: (arm: () => void) => X): X {
    const saved = METHODS.map((k) => [k, Object.getOwnPropertyDescriptor(Map.prototype, k)!] as const);
    const entriesOf = Map.prototype.entries;
    try {
      return body(() => {
        for (const [k, d] of saved) {
          Object.defineProperty(Map.prototype, k, {
            ...d, value: function (this: Map<unknown, unknown>, ...a: unknown[]) {
              const [head, value] = entriesOf.call(this).next().value ?? [];
              const arrival = value !== null && typeof value === "object" && "roles" in value && "received" in value && value.handle === head;
              if (arrival || (typeof head === "string" && INDEXED.test(head))) throw new Error(`traversal of an index by ${String(k)}`);
              return Reflect.apply(d.value as (...x: unknown[]) => unknown, this, a);
            },
          });
        }
      });
    } finally {
      for (const [k, d] of saved) Object.defineProperty(Map.prototype, k, d);
    }
  }

  test("no index is traversed for a question, not even its keys alone", () => {
    const digest = "ab".repeat(32);
    guardedMaps((arm) => {
      arm();
      const handle = "from-E-again";
      for (const [key, value] of [[handle, { handle, roles: {}, received: null }], [digest, 0], [`E\0${digest}ff`, 0]] as const) {
        const m = new Map([[key, value]]);
        for (const scan of [() => [...m], () => m.keys(), () => m.values(), () => m.entries(), () => m.forEach(() => {})]) assert.throws(scan, /traversal of an index/);
        assert.deepEqual([m.get(key), m.has(key), m.size], [value, true, 1]);
      }
      assert.equal([...new Map([["other", 1]])].length, 1);
    });
    for (const extras of [undefined, []]) {
      let armed = false;
      const f = guardedMaps((arm) => hooked(extras, new ForkWork(), () => { armed = true; arm(); }));
      assert.deepEqual([armed, f.stage], [true, extras === undefined ? "success" : "refused"]);
    }
    for (const tool of TOOLS) for (const { extras, supplements } of unassigned(tool)) {
      let armed = false;
      const f = guardedMaps((arm) => hooked(extras, new ForkWork(), () => { armed = true; arm(); }, supplements));
      assert.deepEqual([armed, f.stage], [true, "refused"]);
    }
    for (const k of METHODS) assert.ok(!/Reflect\.apply/.test(String(Reflect.get(Map.prototype, k))), "restored");
  });

  /** Which decoded table of an item a frozen array is. */
  const tableKind = (v: unknown): "basis" | "evaluation" | "proofs" | null => {
    const x = Array.isArray(v) ? v[0] as object | undefined : undefined;
    if (typeof x !== "object" || x === null) return null;
    if ("signature" in x && "signer" in x && "ref" in x && "proof" in x) return "proofs";
    return !("index" in x && "key" in x && "name" in x) ? null : "issuers" in x ? "basis" : "authorities" in x ? "evaluation" : null;
  };

  test("Connect's decoded tables: one Basis entry per reused answer, one evaluation entry per reused question, no proof, no key listing", (t) => {
    const reads = { basis: [] as (number | string)[], evaluation: [] as (number | string)[], proofs: [] as (number | string)[] };
    const seen = new Set<string>();
    const freeze = Object.freeze;
    const guard = t.mock.method(Object, "freeze", (v: unknown) => {
      const kind = tableKind(v);
      if (kind === null) return freeze(v);
      seen.add(kind);
      const log = reads[kind];
      return new Proxy(freeze(v as unknown[]), {
        get(target, key, receiver) {
          if (typeof key === "string" && /^\d+$/.test(key)) log.push(Number(key));
          else if (key !== "length") log.push(`get ${String(key)}`);
          return Reflect.get(target, key, receiver);
        },
        has(target, key) { log.push(`has ${String(key)}`); return Reflect.has(target, key); },
        ownKeys(target) { log.push("own keys"); return Reflect.ownKeys(target); },
      });
    });
    try {
      const f = hooked(undefined, new ForkWork(), () => {
        guard.mock.restore();
        reads.basis.length = reads.evaluation.length = reads.proofs.length = 0;
      });
      assert.equal(f.stage, "success");
      assert.deepEqual([...seen].sort(), ["basis", "evaluation", "proofs"], "every table was watched");
      assert.deepEqual(reads, { basis: [...first], evaluation: [...first], proofs: [] });
      const { items } = f.prior!.verified!;
      basisRequest(items.basis, 3);
      evaluationRequest(items.evaluation, 5);
      assert.deepEqual([reads.basis.at(-1), reads.evaluation.at(-1)], [3, 5], "the proxies were live to the end");
    } finally {
      guard.mock.restore();
    }
  });

  test("no table of Connect's size is decoded again while Loose runs", (t) => {
    const built: [string, number][] = [];
    const freeze = Object.freeze;
    const guard = t.mock.method(Object, "freeze", (v: unknown) => {
      const kind = tableKind(v);
      if (kind !== null) built.push([kind, (v as unknown[]).length]);
      return freeze(v);
    });
    try {
      const f = hooked(undefined, new ForkWork(), () => {
        assert.ok(["basis 21", "evaluation 21", "proofs 42"].every((x) => built.some(([k, n]) => `${k} ${n}` === x)), "the first decode is seen");
        built.length = 0;
      });
      assert.equal(f.stage, "success");
      assert.deepEqual(built.filter(([k, n]) => n !== (k === "proofs" ? 46 : 23)), []);
    } finally {
      guard.mock.restore();
    }
  });
});

describe("what the recipient can reach", () => {
  /** The local modules imported at run time from a file, type-only imports left out: relative paths resolved, others as written. */
  function runtimeImports(url: URL): (URL | string)[] {
    const source = readFileSync(url, "utf8");
    // The witness writes import(...) in type positions alone; the private helpers do not write it at all.
    if (!url.pathname.includes("/src/")) assert.ok(!/\bimport\s*\(|\brequire\s*\(/.test(source), `${url.pathname}: static imports only`);
    return [...source.matchAll(/^(?:import|export)\s+(type\s+)?([^;]*?)\s*from\s+"([^"]+)";/gm)]
      .filter(([, type, names]) => type === undefined && !/^\{(?:\s*type\s+[^,}]+,?)+\s*\}$/.test(names!)).map(([, , , path]) => (path!.startsWith(".") ? new URL(path!, url) : path!));
  }
  test("no fixture, sender, exporter, vector or file access in its run-time import closure", () => {
    const start = new URL("./fork-loose-recipient.ts", import.meta.url);
    const seen = new Map<string, URL>([[start.href, start]]);
    const outside = new Set<string>();
    for (const url of seen.values()) for (const next of runtimeImports(url)) {
      if (typeof next === "string") outside.add(next);
      else seen.set(next.href, next);
    }
    const names = [...seen.values()].map((u) => u.pathname.replace(/^.*\/typescript\//, ""));
    assert.deepEqual(names.filter((n) => n.startsWith("test/")).sort(), ["test/fork-loose-recipient.ts", "test/reuse-recipient.ts"]);
    assert.ok(names.includes("src/retain.ts") && names.includes("src/reproduce.ts"));
    assert.ok(!names.includes("src/export.ts"));
    assert.deepEqual([...outside].sort(), ["@noble/ed25519", "node:buffer", "node:crypto", "node:util/types"], "hashing, signatures and byte checks alone");
  });
  test("no choice names Loose's file, its Replay or its results", () => {
    const { run, ...rest } = choices();
    assert.ok(!("replay" in run));
    const said = JSON.stringify([rest, run], (_, v: unknown) => (v instanceof Uint8Array ? Buffer.from(v).toString("hex") : typeof v === "bigint" ? String(v) : v));
    for (const [, digest] of FILES.loose.items.filter(([, d]) => d !== FILES.loose.items[2]![1])) assert.ok(!said.includes(digest));
    assert.ok(!said.includes(FILES.loose.digest) && said.includes(Buffer.from(claimOf("connect").replay).toString("hex")));
  });
});
