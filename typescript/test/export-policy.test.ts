// Slice 4.24 (docs/alg2/4-24-export-replay.md), evidence 4: the disclosure decisions, misuse, reentry,
// the two ceilings and the work on shared storage. Expectations come from files §§5–6 and the counts
// derived in ./export-fixture.ts: Withdraw selects 65 appearances of 54 members, 41,674 member octets
// in a file of 41,847; filter 5 members and read 8.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";
import { EXPORT_LIMITS, exportReplay, ExportWork, type DisclosurePolicy, type MemberDisclosure } from "../src/export.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { RetainWork, ReplayRecord, replayRecordBasis } from "../src/retain.ts";
import { requireExportKey } from "../src/internal/export.ts";
import { recordBorrowed } from "../src/internal/retain.ts";
import { rootBorrowed } from "../src/internal/root.ts";
import { selectionBorrowed } from "../src/internal/publication.ts";
import { graphProgramBytes } from "../src/internal/program.ts";
import { basisBorrowed } from "../src/internal/basis.ts";
import { replayItemBorrowed } from "../src/internal/replay.ts";
import { coverageBodies, responseBodies } from "../src/internal/decisions.ts";
import { EXAMPLES, exportAll, FILE, oneInputs, POSITIONS, succeed, withdrawLab, type Example } from "./export-fixture.ts";
import { ar, author, bodyHex, bs, clean, hex, J, K, lab as labQ, pointer, POINTER_T, REF_KEY_T, refKey, response, row, sha, tg, tx, unhex } from "./hand.ts";
import { retain, valueOf } from "./retain-fixture.ts";
import { p1, rInputs } from "./retain-cases.ts";
import { R_PROGRAM } from "./produce-fixture.ts";
import { column, pinOf, store, stipulated, type Call } from "./policy-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { pairValue, selectionOf } from "./root-fixture.ts";
import { pair, R_ROWS_T } from "./basis-fixture.ts";

const RECORDS = Object.fromEntries(EXAMPLES.map((x) => [x, succeed(x).record])) as Record<Example, ReplayRecord>;
const EXACT = Object.fromEntries(EXAMPLES.map((x) => {
  const r = exportAll(RECORDS[x]).r;
  assert.ok(r.ok);
  return [x, hex(r.bytes)];
})) as Record<Example, string>;
const counts = (m: ExportWork) => m.toJSON();
const UNAVAILABLE = { ok: false, reason: "unavailable" };

describe("evidence 4: one decision per distinct member", () => {
  test("deny each member in turn on all three files: position + 1 decisions, no write or file hash, a clean retry", () => {
    for (const x of EXAMPLES) {
      for (let p = 0; p < FILE[x].members; p += 1) {
        const m = new ExportWork();
        const asked: number[] = [];
        const r = exportReplay(RECORDS[x], (d) => {
          asked.push(d.position);
          return d.position !== p;
        }, m);
        assert.deepEqual(r, UNAVAILABLE);
        assert.deepEqual(asked, [...Array(p + 1).keys()], `${x} at ${p}`);
        const c = counts(m);
        assert.deepEqual([c.decisions, c.hashes, c.copies, c.writtenOctets, c.available, c.unavailable], [p + 1, p + 1, 0, 0, 0, 1]);
        // The retry is clean: the exact file.
        const again = exportAll(RECORDS[x], m);
        assert.ok(again.r.ok);
        assert.equal(hex(again.r.bytes), EXACT[x]);
      }
    }
  });

  test("withholding just the archive observation at Withdraw (member 21) leaves nothing to send, even with 24 granted", () => {
    const m = new ExportWork();
    const r = exportReplay(RECORDS.withdraw, (d) => d.position !== 21, m);
    assert.deepEqual([r, m.decisions], [UNAVAILABLE, 22]);
  });

  test("only literal true grants: false, undefined, null, 1, \"true\", a truthy object and a promise each stop at the first member", () => {
    for (const answer of [false, undefined, null, 1, "true", {}, [], Promise.resolve(true), new Boolean(true)]) {
      const m = new ExportWork();
      const r = exportReplay(RECORDS.filter, () => answer, m);
      assert.deepEqual([r, m.decisions, m.copies], [UNAVAILABLE, 1, 0]);
    }
  });

  test("an exception propagates by identity, with the work so far observable", () => {
    const boom = new Error("policy failed");
    const m = new ExportWork();
    assert.throws(() => exportReplay(RECORDS.read, (d) => {
      if (d.position === 3) throw boom;
      return true;
    }, m), (e) => e === boom);
    assert.deepEqual([m.decisions, m.hashes, m.copies, m.available, m.unavailable], [4, 4, 0, 0, 0]);
  });

  test("no policy, or a null record from a real refusal: unavailable with no member visited", () => {
    for (const policy of [undefined, null]) {
      const m = new ExportWork();
      assert.deepEqual(exportReplay(RECORDS.read, policy, m), UNAVAILABLE);
      assert.deepEqual([m.exports, m.unavailable, m.selections, m.decisions], [1, 1, 0, 0]);
    }
    // A real refusal: withhold A's archive observation at Withdraw (handoff §5).
    const refused = retain(oneInputs(withdrawLab({ skipEvidence: [17] })));
    assert.equal(refused.r.record, null);
    const m = new ExportWork();
    let called = 0;
    assert.deepEqual(exportReplay(refused.r.record, () => (called++, true), m), UNAVAILABLE);
    assert.deepEqual([called, m.selections, m.decisions], [0, 0, 0]);
    // A non-function policy throws even with a null record.
    for (const policy of [true, 1, "grant", {}, Promise.resolve(true)]) {
      assert.throws(() => exportReplay(null, policy as never), TypeError);
    }
  });

  test("different recipients: each policy closes over its own; a grant for one gives nothing to another", () => {
    const granted = new Map<string, Set<string>>();
    const policyFor = (recipient: string): DisclosurePolicy => (d) => granted.get(recipient)?.has(`${d.replay}/${d.digest}`) === true;
    // The first recipient may receive everything; record that on the sender's side.
    const all = exportAll(RECORDS.read);
    granted.set("first", new Set(all.asked.map((d) => `${d.replay}/${d.digest}`)));
    const first = exportReplay(RECORDS.read, policyFor("first"));
    assert.ok(first.ok);
    const m = new ExportWork();
    assert.deepEqual([exportReplay(RECORDS.read, policyFor("second"), m), m.decisions], [UNAVAILABLE, 1]);
    // A grant naming another run's Replay does not cover this one.
    const otherRun = exportReplay(RECORDS.filter, policyFor("first"));
    assert.deepEqual(otherRun, UNAVAILABLE);
  });

  test("the metadata is frozen, five fields, lowercase hex; changing it or the returned arrays changes nothing later", () => {
    const kept: MemberDisclosure[] = [];
    const r = exportReplay(RECORDS.read, (d) => (kept.push(d), true));
    assert.ok(r.ok);
    for (const d of kept) {
      assert.ok(Object.isFrozen(d));
      assert.throws(() => { (d as { position: number }).position = 0; }, TypeError);
      assert.throws(() => { (d as { digest: string }).digest = "00"; }, TypeError);
      assert.match(d.replay, /^[0-9a-f]{64}$/);
    }
    r.bytes.fill(0);
    r.digest.fill(0);
    r.positions.fill(0);
    r.positions.push(9);
    const again = exportAll(RECORDS.read);
    assert.ok(again.r.ok);
    assert.equal(hex(again.r.bytes), EXACT.read);
    assert.deepEqual(again.r.positions, [0, 5, 6, 7, 1, 2, 4, 3]);
    assert.notEqual(again.asked[0], kept[0]);
    assert.deepEqual(again.asked, kept);
  });
});

describe("evidence 4: misuse", () => {
  test("meter, then limits, then record, then policy; forged and proxied handles and meters", () => {
    const rec = RECORDS.filter;
    const yes = () => true;
    for (const meter of [{}, new RetainWork(), new Proxy(new ExportWork(), {}), null]) {
      assert.throws(() => exportReplay({} as never, 5 as never, meter as never, { selections: -1, octets: 0 }), /the meter must be an ExportWork/);
    }
    for (const limits of [{}, { selections: 1 }, { selections: -1, octets: 0 }, { selections: 1.5, octets: 0 }, { selections: 0, octets: EXPORT_LIMITS.octets + 1 },
      { selections: EXPORT_LIMITS.selections + 1, octets: 0 }, null, 3]) {
      assert.throws(() => exportReplay({} as never, 5 as never, new ExportWork(), limits as never), /limit/);
    }
    for (const record of [{}, Object.create(ReplayRecord.prototype), new Proxy(rec, {}), replayRecordBasis(rec), undefined]) {
      assert.throws(() => exportReplay(record as never, 5 as never), /expected a ReplayRecord/);
    }
    for (const policy of [true, 0, "x", {}, []]) assert.throws(() => exportReplay(rec, policy as never), /a policy is a function/);
    // A proxy around a function is still a function the sender trusts.
    assert.ok(exportReplay(rec, new Proxy(yes, {})).ok);
  });

  test("lowered limits accept zero and the defaults", () => {
    assert.ok(exportReplay(RECORDS.filter, () => true, new ExportWork(), { ...EXPORT_LIMITS }).ok);
    assert.throws(() => exportReplay(RECORDS.filter, () => true, new ExportWork(), { selections: 0, octets: EXPORT_LIMITS.octets }), ExecutionLimit);
    assert.throws(() => exportReplay(RECORDS.filter, () => true, new ExportWork(), { selections: EXPORT_LIMITS.selections, octets: 0 }), ExecutionLimit);
  });

  test("direct imports: every borrowed accessor refuses another key before reading anything", () => {
    const rec = RECORDS.read;
    const fake = Symbol("export");
    assert.throws(() => requireExportKey(fake), TypeError);
    for (const f of [recordBorrowed, rootBorrowed, selectionBorrowed, graphProgramBytes, basisBorrowed, replayItemBorrowed, coverageBodies, responseBodies]) {
      assert.throws(() => (f as (k: unknown, x: unknown) => unknown)(fake, rec), /only the Replay sender reads retained storage/);
      assert.throws(() => (f as (k: unknown, x: unknown) => unknown)(undefined, rec), TypeError);
    }
  });

  test("fresh module loads: each changed source module loaded first, then a complete export", () => {
    const here = new URL(".", import.meta.url);
    for (const m of ["../src/export.ts", "../src/internal/export.ts", "../src/internal/retain.ts", "../src/internal/root.ts", "../src/internal/publication.ts",
      "../src/internal/program.ts", "../src/internal/basis.ts", "../src/internal/replay.ts", "../src/internal/decisions.ts"]) {
      const script = `await import(${JSON.stringify(new URL(m, here).href)});
        const f = await import(${JSON.stringify(new URL("./export-fixture.ts", here).href)});
        const x = f.exportAll(f.succeed("read").record);
        process.stdout.write(x.r.ok ? Buffer.from(x.r.digest).toString("hex") : "unavailable");`;
      const r = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
        cwd: fileURLToPath(here), encoding: "utf8", timeout: 120_000, env: { ...process.env, NODE_OPTIONS: "--max-old-space-size=1500" },
      });
      assert.equal(r.status, 0, `${m}: ${r.stderr}`);
      assert.equal(r.stdout, FILE.read.digest, m);
    }
  });
});

describe("evidence 4: reentry from the policy with the same record and meter", () => {
  const isolated = (policy: DisclosurePolicy) => {
    const m = new ExportWork();
    const r = exportReplay(RECORDS.withdraw, policy, m);
    return { r, c: counts(m) };
  };
  const sum = (a: Record<string, number>, b: Record<string, number>) => Object.fromEntries(Object.keys(a).map((k) => [k, a[k]! + b[k]!]));

  test("a different nested record cannot replace the outer member list", () => {
    const m = new ExportWork();
    const outer = exportReplay(RECORDS.withdraw, (d) => {
      if (d.position === 7) {
        const inner = exportReplay(RECORDS.filter, () => true, m);
        assert.ok(inner.ok);
        assert.equal(hex(inner.bytes), EXACT.filter);
      }
      return true;
    }, m);
    assert.ok(outer.ok);
    assert.equal(hex(outer.bytes), EXACT.withdraw);
    assert.deepEqual(outer.positions, POSITIONS.withdraw);
    assert.equal(m.decisions, 54 + 5);
  });

  for (const [label, inner] of [["to success", () => true], ["to a denial", (d: MemberDisclosure) => d.position < 30]] as const) {
    test(`re-enter ${label}: the outer success exact, both outputs and all counters equal to isolated calls`, () => {
      const outerAlone = isolated(() => true);
      const innerAlone = isolated(inner);
      const m = new ExportWork();
      let nested: ReturnType<typeof exportReplay> | null = null;
      const r = exportReplay(RECORDS.withdraw, (d) => {
        if (d.position === 7) nested = exportReplay(RECORDS.withdraw, inner, m);
        return true;
      }, m);
      assert.ok(r.ok && outerAlone.r.ok);
      assert.equal(hex(r.bytes), EXACT.withdraw);
      assert.deepEqual([hex(r.digest), r.positions], [hex(outerAlone.r.digest), outerAlone.r.positions]);
      assert.deepEqual(JSON.stringify(nested), JSON.stringify(innerAlone.r));
      assert.deepEqual(counts(m), sum(outerAlone.c, innerAlone.c));
      // No write state is shared: changing the nested result leaves the outer one exact.
      const n = nested as ReturnType<typeof exportReplay> | null;
      if (n !== null && n.ok) {
        assert.notEqual(n.bytes.buffer, r.bytes.buffer);
        n.bytes.fill(0);
        n.positions.fill(-1);
      }
      assert.equal(hex(r.bytes), EXACT.withdraw);
      assert.deepEqual(r.positions, POSITIONS.withdraw);
    });
  }
});

describe("evidence 4: byte accounting on the source-free filter", () => {
  test("charge through the first unequal octet in sorting and merging", () => {
    // Files §6 gives ranks 0,2,3,4,1. The three merge rounds compare (0,2) and
    // (3,4), then (0,3) and (2,3), then (0,1) and (2,1). Add four neighbours.
    // Only P and evaluation share a first octet (88 72 and 88 75). They meet twice.
    const m = new ExportWork();
    assert.ok(exportReplay(RECORDS.filter, () => true, m).ok);
    assert.deepEqual([m.comparisons, m.compared], [10, 12]);
  });

  // Replay §1 has a 76-octet evaluation. One field ["p", Text] adds four octets
  // to the empty record type, then its payload adds the Text head and ASCII bytes.
  // The member follows 29 framing octets, Replay (2 + 98) and P (2 + 110).
  for (const [length, header] of [[255, "58ff"], [256, "590100"], [65_535, "59ffff"], [65_536, "5a00010000"]] as const) {
    test(`a ${length}-octet evaluation uses the shortest file header`, () => {
      const pad = length - 76 - 4 - (length <= 256 ? 2 : 3);
      const context = () => valueOf(pair(ar("0e", ar(ar(tx("p"), "02"))), ar(tx("x".repeat(pad)))));
      const { record } = succeed({ ...p1(), context });
      const { r, asked } = exportAll(record);
      assert.ok(r.ok);
      assert.equal(asked[2]!.octets, length);
      assert.equal(hex(r.bytes.subarray(241, 241 + header.length / 2)), header);
      assert.equal(r.bytes.length, 539 - 78 + header.length / 2 + length);
    });
  }
});

describe("evidence 4: the two ceilings at Withdraw", () => {
  const at = (selections: number, octets: number, m = new ExportWork()) => {
    let decisions = 0;
    const run = () => exportReplay(RECORDS.withdraw, () => (decisions++, true), m, { selections, octets });
    return { run, m, decided: () => decisions };
  };
  test("fit at 65 selections and 41,847 octets", () => {
    const x = at(65, 41_847);
    const r = x.run();
    assert.ok(r.ok);
    assert.equal(hex(r.bytes), EXACT.withdraw);
  });
  test("one below the selections: 64 admitted, then ExecutionLimit; no policy call, no write", () => {
    const x = at(64, EXPORT_LIMITS.octets);
    assert.throws(x.run, ExecutionLimit);
    assert.deepEqual([x.m.selections, x.m.positions, x.decided(), x.m.decisions, x.m.copies, x.m.hashes], [64, 0, 0, 0, 0, 0]);
  });
  test("one below the octets: all 65 admitted, the file sized with framing, then ExecutionLimit; no policy call, no write", () => {
    const x = at(EXPORT_LIMITS.selections, 41_846);
    assert.throws(x.run, ExecutionLimit);
    assert.deepEqual([x.m.selections, x.m.members, x.m.positions, x.decided(), x.m.copies, x.m.hashes, x.m.writtenOctets], [65, 54, 65, 0, 0, 0, 0]);
    assert.equal(x.m.sizedOctets, 41_847);
  });
  test("each call has fresh allowances: a reused meter fits twice at 65 and accumulates its counts", () => {
    const m = new ExportWork();
    for (let i = 0; i < 2; i += 1) assert.ok(at(65, 41_847, m).run().ok);
    assert.deepEqual([m.selections, m.exports, m.available], [130, 2, 2]);
  });
  test("54 member hashes of 41,674 octets before the final file hash", () => {
    const m = new ExportWork();
    let before: [number, number] | null = null;
    const r = exportReplay(RECORDS.withdraw, (d) => {
      if (d.position === d.count - 1) before = [m.hashes, m.hashedOctets];
      return true;
    }, m);
    assert.ok(r.ok);
    assert.deepEqual(before, [54, 41_674]);
    assert.deepEqual([m.hashes, m.hashedOctets], [55, 41_674 + 41_847]);
  });
});

// ---------------------------------------------------------------------------------------------
// A small shared body with repeated rows

/** X with k pointers, each a Boolean under its own role; read by its pointers, k rows on one body. */
function pointersCase(k: number) {
  const roles = Array.from({ length: k }, (_, i) => `p${String(i).padStart(2, "0")}`);
  const X = unhex(bodyHex({ pointers: roles.map((r) => [r, tg.bool(true), null] as const) }));
  const x = sha(X);
  const q = clean(labQ("pointers", REF_KEY_T, refKey(x)));
  const rows = roles.map((r, i) => clean(row(refKey(x), pointer(null, i, x, r, tg.bool(true))))).sort();
  const resp = clean(response(REF_KEY_T, POINTER_T, rows));
  const ev = stipulated(q, resp);
  const program = R_PROGRAM.replace("64626f6479", "68706f696e74657273");
  const p = succeed({
    ...rInputs((log) => {
      const s = store();
      s.pins.set(q, () => [pinOf(K, J, ev.pin)]);
      s.held.set(sha(ev.o), () => ({ bodies: [ev.o], proofs: [author(ev.o)] }));
      s.held.set(sha(ev.z), () => ({ bodies: [ev.z], proofs: [author(ev.z)] }));
      s.answers.set(q, () => ({ response: unhex(resp), candidates: [X] }));
      return [declared(column("L", { source: "53", revision: "01", boundary: "50" }, s, log as Call[]))];
    }, [["s", [0]]]),
    selection: () => selectionOf(program, []),
    args: () => [["r", valueOfRef(x)]],
  });
  return { record: p.record, X };
}
/** r: Set({ref Ref}) with the one Ref, as basis-fixture's Q_ARG. */
const valueOfRef = (r: string) => pairValue(pair(R_ROWS_T, ar(ar(bs(r)))));

/** Copies made while f runs, counted outside the meter: constructions from existing bytes, and set/slice octets. */
function copiesDuring(f: () => void): { constructed: number; octets: number } {
  const seen = { constructed: 0, octets: 0 };
  const Original = globalThis.Uint8Array;
  const set = Original.prototype.set;
  const slice = Original.prototype.slice;
  globalThis.Uint8Array = new Proxy(Original, {
    construct(target, args, newTarget) {
      const a = args[0];
      if (ArrayBuffer.isView(a) || Array.isArray(a)) {
        seen.constructed++;
        seen.octets += (a as { length: number }).length;
      }
      return Reflect.construct(target, args, newTarget);
    },
  });
  Original.prototype.set = function (this: Uint8Array, source: ArrayLike<number>, offset?: number) {
    seen.octets += source.length;
    return set.call(this, source, offset);
  };
  Original.prototype.slice = function (this: Uint8Array, start?: number, end?: number) {
    const out = slice.call(this, start, end);
    seen.octets += out.length;
    return out;
  };
  try {
    f();
  } finally {
    globalThis.Uint8Array = Original;
    Original.prototype.set = set;
    Original.prototype.slice = slice;
  }
  return seen;
}

describe("evidence 4: a shared body with repeated rows", () => {
  test("the selection limit stops the walk before later row indices are read", () => {
    // Watch the retained rows as they are built, independent of ExportWork. Only the
    // local record keeps these getters. A full traversal must hit all twenty.
    const visits: number[] = [];
    const push = Array.prototype.push;
    let record: ReplayRecord;
    try {
      Array.prototype.push = function (this: unknown[], ...items: unknown[]) {
        for (const item of items) {
          if (item === null || typeof item !== "object" || !("body" in item) ||
              typeof item.body !== "number" || !("position" in item) ||
              typeof item.position !== "number" || !("proof" in item) || item.proof !== null) continue;
          const { body, position } = item;
          Object.defineProperty(item, "body", { get() { visits.push(position); return body; } });
        }
        return push.apply(this, items);
      };
      record = pointersCase(20).record;
    } finally {
      Array.prototype.push = push;
    }
    visits.length = 0;
    assert.ok(exportReplay(record, () => true).ok);
    assert.deepEqual(visits, [...Array(20).keys()]);
    visits.length = 0;
    // Seven earlier selections. Row zero fits and row one crosses.
    const work = new ExportWork();
    assert.throws(() => exportReplay(record, () => true, work, { ...EXPORT_LIMITS, selections: 8 }), ExecutionLimit);
    assert.deepEqual([work.selections, work.decisions], [8, 0]);
    assert.deepEqual(visits, [0, 1]);
  });

  test("1, 2 and 20 rows on one body: one stored item for all rows; copies and comparisons independent of the row count", () => {
    const results = [1, 2, 20].map((k) => {
      const { record, X } = pointersCase(k);
      const m = new ExportWork();
      let r!: ReturnType<typeof exportReplay>;
      const copies = copiesDuring(() => { r = exportReplay(record, () => true, m); });
      assert.ok(r.ok);
      // Items, the program, observation, receipt, then X once per row; X is the one shared storage.
      assert.equal(r.positions.length, 7 + k);
      assert.equal(new Set(r.positions.slice(7)).size, 1);
      assert.equal(hex(r.bytes).includes(hex(X)), true);
      return { k, m: counts(m), copies, size: r.bytes.length };
    });
    const [one, two, twenty] = results;
    for (const x of [two!, twenty!]) {
      assert.equal(x.m.selections - one!.m.selections, x.k - 1);
      assert.equal(x.m.rows, x.k);
      // Adding references to the same storage leaves one representative of it to sort.
      assert.equal(x.m.stored, one!.m.stored);
      assert.equal(x.m.lookups, x.m.selections);
    }
    // Outside the meter: the only copies are each 32-octet digest (one per hash) and the one write of
    // each member into the file. A copy of X per row would add k times its length.
    for (const x of results) {
      assert.equal(x.m.stored, 8);
      assert.equal(x.copies.constructed, x.m.hashes);
      // The 28-octet prefix, each member once and each digest.
      assert.equal(x.copies.octets, 28 + x.m.memberOctets + 32 * x.m.hashes);
    }
    // Comparisons examine the same prefixes whatever the row count: no comparison per row.
    assert.deepEqual([two!.m.comparisons, twenty!.m.comparisons], [one!.m.comparisons, one!.m.comparisons]);
  });
});
