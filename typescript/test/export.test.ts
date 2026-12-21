// Slice 4.24 (docs/alg2/4-24-export-replay.md), evidence 1: the three exact Replay exports of files §6
// generated from genuine successes after the routes closed, by a child process that cannot read
// withdrawal.cbor, filter.cbor or read.cbor at module load or later (./export-guard.ts). Every
// expectation is written in ./export-fixture.ts from the vectors before any export runs.
//
// The opening questions of the brief.
// Why does the file need two observations of the same absence? Entries 4 (archive A) and 12 (M) both
//   answer incoming negates at n with the same complete empty Set, but each store's coverage pins its
//   own signed observation of its own q, with its own receipt: members 21 and 44 for A, 24 and 47 for
//   M. Equal responses do not make equal evidence; dropping either leaves that store's empty answer
//   unestablished (below, "entries 4 and 12").
// Can the reader see both pointers of O1 if its body travels only once? Yes. Entry 19 (R, pointers of
//   O1) has two rows, one per pointer, both supported by O1. The sender selects O1 twice, the file
//   holds it once at 50, and the returned positions keep both uses. The recipient recovers the two
//   rows from the Basis's embedded response and checks each against the one body.
// What may leave if the lab withholds permission to share just the archive observation? Nothing:
//   the exact export is unavailable (16 §4). The policy is asked member by member in file order and
//   the first denial stops before any file exists (./export-policy.test.ts).

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";
import { inspectFile } from "../src/file.ts";
import { AT, committed, EXAMPLES, membersOf, exportAll, FILE, hops, oneInputs, POSITIONS, succeed, withdrawLab, WITHDRAW_STREAM, type Example } from "./export-fixture.ts";
import { hex, M as M_BODY, sha, unhex } from "./hand.ts";

const HERE = new URL(".", import.meta.url);
const ENV = { ...process.env, NODE_OPTIONS: "--max-old-space-size=1500" };
const child = (args: string[]) => spawnSync(process.execPath, args, { cwd: fileURLToPath(HERE), encoding: "utf8", timeout: 120_000, env: ENV });

interface Generated {
  readonly file: string;
  readonly digest: string;
  readonly positions: number[];
  readonly asked: { replay: string; position: number; count: number; octets: number; digest: string }[];
  readonly meter: Record<string, number>;
}

const GUARD = fileURLToPath(new URL("export-guard.ts", HERE));
const GENERATE = fileURLToPath(new URL("export-generate.ts", HERE));

describe("evidence 1: the three files from closed runs, with the expected files unavailable", () => {
  test("the guard blocks each of the three paths through fs, as a control", () => {
    for (const name of ["handoff/withdrawal.cbor", "files/filter.cbor", "files/read.cbor"]) {
      const url = new URL(`../../vectors/alg2/${name}`, HERE).href;
      const r = child(["--import", GUARD, "--input-type=module", "-e", `import { readFileSync } from "node:fs"; readFileSync(new URL(${JSON.stringify(url)}));`]);
      assert.notEqual(r.status, 0, name);
      assert.match(r.stderr, /blocked: readFileSync/);
    }
    // Without the guard the same read succeeds.
    const url = new URL("../../vectors/alg2/files/read.cbor", HERE).href;
    assert.equal(child(["--input-type=module", "-e", `import { readFileSync } from "node:fs"; readFileSync(new URL(${JSON.stringify(url)}));`]).status, 0);
  });

  const r = child(["--import", GUARD, GENERATE]);
  const generated = (): Record<Example, Generated> & { blocked: string[] } => {
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };

  test("no blocked read was even attempted; each file equals the committed one byte for byte", () => {
    const g = generated();
    assert.deepEqual(g.blocked, []);
    for (const x of EXAMPLES) {
      const bytes = unhex(g[x].file);
      assert.deepEqual([bytes.length, sha(bytes), g[x].digest], [FILE[x].octets, FILE[x].digest, FILE[x].digest], x);
      assert.equal(g[x].file, hex(committed(x)), x);
    }
  });

  test("positions: the files §6 streams; Withdraw's 65 octets hash to 8590ce02…", () => {
    const g = generated();
    for (const x of EXAMPLES) assert.deepEqual(g[x].positions, POSITIONS[x], x);
    assert.equal(createHash("sha256").update(Uint8Array.from(g.withdraw.positions)).digest("hex"), WITHDRAW_STREAM);
  });

  test("the bytes at every hop: the member at each returned position has the expected digest", () => {
    const g = generated();
    for (const x of EXAMPLES) {
      const members = membersOf(unhex(g[x].file));
      const expected = hops(x);
      assert.equal(expected.length, g[x].positions.length, x);
      g[x].positions.forEach((p, i) => assert.equal(sha(members[p]!), expected[i], `${x} hop ${i}`));
    }
  });

  test("each policy transcript: one decision per member in file order, the lengths and the digest column", () => {
    const g = generated();
    const replays: Record<Example, string> = {
      filter: "a3cc347dff4b9f86b0289bf2c67057d922b26f29a9cf3ceb4cb7cff4d2fa0adf",
      read: "1454def9df24cffaf4cb08a9a831f691bb0cf09ad8fbb1827c515858c49e1934",
      withdraw: "ef1507419a79f2a1f65789a48a2ad4a4ca28f69626aade2810e4162bb8b3d126",
    };
    // files §2: the member lengths of filter and read in file order.
    const lengths: Partial<Record<Example, number[]>> = { filter: [98, 110, 76, 116, 100], read: [98, 134, 278, 78, 239, 577, 462, 146] };
    for (const x of EXAMPLES) {
      const asked = g[x].asked;
      const members = membersOf(unhex(g[x].file));
      assert.equal(asked.length, FILE[x].members, x);
      asked.forEach((m, p) => {
        assert.deepEqual(Object.keys(m), ["replay", "position", "count", "octets", "digest"]);
        assert.deepEqual([m.replay, m.position, m.count, m.octets, m.digest], [replays[x], p, FILE[x].members, members[p]!.length, sha(members[p]!)]);
        assert.match(m.digest, /^[0-9a-f]{64}$/);
      });
      if (lengths[x] !== undefined) assert.deepEqual(asked.map((m) => m.octets), lengths[x]);
      assert.equal(asked.reduce((t, m) => t + m.octets, 0), FILE[x].memberOctets);
      assert.equal(sha(asked.map((m) => m.digest).join("")), FILE[x].digests, x);
    }
    // files §5: the imported program and One at 1 and 2.
    assert.deepEqual(g.withdraw.asked.slice(1, 3).map((m) => [m.octets, m.digest]), [
      [937, "97116c2bcbc7016808448dcfc632ed418e0fcf3a2c613a8acd96c4eac8dbab18"], [4_311, "c60fb884bb5f2ec97133e89d4f7bf9b1b665a9c5c3ba3f491c05754b60e3cefa"]]);
  });

  test("the counts: 65 selections, 21 entries, 21 issuers, 16 rows and 54 members at Withdraw", () => {
    const g = generated();
    const w = g.withdraw.meter;
    assert.deepEqual([w.selections, w.entries, w.issuers, w.rows, w.members, w.memberOctets, w.selectedOctets], [65, 21, 21, 16, 54, 41_674, 43_630]);
    // 64 stored items: only the two rows of entry 19 share storage (one response, one kept body O1).
    assert.deepEqual([w.lookups, w.stored, w.positions, w.decisions, w.copies, w.writtenOctets], [65, 64, 65, 54, 54, 41_847]);
    // 54 member hashes of 41,674 octets, then the file once.
    assert.deepEqual([w.hashes, w.hashedOctets], [55, 41_674 + 41_847]);
    assert.deepEqual([g.filter.meter.entries, g.filter.meter.selections, g.read.meter.entries, g.read.meter.rows], [0, 5, 1, 1]);
  });

  test("inspect all members: each passes its standalone check under 16 §2", () => {
    const g = generated();
    const kinds: Record<Example, string[]> = {
      filter: ["replay", "program", "evaluation", "basis", "invocation"],
      read: ["replay", "program", "body", "body", "body", "evaluation", "basis", "invocation"],
      withdraw: ["replay", "program", "program", ...Array<string>(48).fill("body"), "evaluation", "basis", "invocation"],
    };
    for (const x of EXAMPLES) {
      const i = inspectFile(unhex(g[x].file), unhex(FILE[x].digest));
      assert.ok(i.ok);
      assert.deepEqual(i.members.map((m) => m.outcome.kind), kinds[x], x);
    }
  });
});

describe("evidence 1: what the walk selects at Withdraw, in process", () => {
  const withdraw = () => exportAll(succeed("withdraw").record);

  test("the routes are closed before the export: a route call throws, and the export needs none", () => {
    const inputs = oneInputs(withdrawLab());
    const columns: { lookup: (ref: Uint8Array) => unknown }[] = [];
    const p = succeed({ ...inputs, table: (log) => {
      const t = inputs.table(log);
      columns.push(...(t as unknown as { lookup: (ref: Uint8Array) => unknown }[]));
      return t;
    } });
    assert.equal(columns.length, 4);
    for (const c of columns) {
      const lookup = c.lookup;
      assert.throws(() => lookup(new Uint8Array(32)), /a route was called after the run/);
    }
    const x = exportAll(p.record);
    assert.ok(x.r.ok);
    assert.equal(hex(x.r.bytes), hex(committed("withdraw")));
  });

  test("entries 4 and 12: equal empty answers, separate observations and receipts", () => {
    const { r } = withdraw();
    assert.ok(r.ok);
    // Entry p's hops start after 4 items, 2 programs and 1 publication, then two per earlier entry plus its rows (files §6).
    const rows = [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 2, 2, 1, 1, 1, 1, 2, 1];
    const start = (p: number) => 7 + rows.slice(0, p).reduce((t, n) => t + 2 + n, 0);
    assert.deepEqual(r.positions.slice(start(4), start(4) + 2), [AT.archiveObservation, AT.archiveReceipt]);
    assert.deepEqual(r.positions.slice(start(12), start(12) + 2), [24, 47]);
    const members = membersOf(r.bytes);
    assert.notEqual(hex(members[21]!), hex(members[24]!));
    assert.notEqual(hex(members[44]!), hex(members[47]!));
  });

  test("both uses of O1 at entry 19: two positions, one member, one stored item", () => {
    const { r, meter } = withdraw();
    assert.ok(r.ok);
    assert.deepEqual(r.positions.slice(58, 62), [18, 41, AT.O1, AT.O1]);
    assert.equal(r.positions.filter((p) => p === AT.O1).length, 4);
    assert.equal(meter.stored, meter.selections - 1);
    // The descriptive total counts each appearance; the file holds each member once.
    assert.equal(meter.selectedOctets - meter.memberOctets, 43_630 - 41_674);
  });

  test("delivery order: tables permuted, candidates reversed, an unrelated candidate and unrelated holdings", () => {
    const base = withdraw();
    assert.ok(base.r.ok);
    for (const order of [["A", "M", "E", "R"], ["E", "R", "A", "M"]] as const) {
      const lab = withdrawLab();
      // Reverse every delivered candidate list and add m, which no row needs, to every nonempty one.
      for (const c of ["R", "E", "M", "A"] as const) {
        for (const [q, answer] of [...lab[c].answers]) {
          lab[c].answers.set(q, () => {
            const a = answer() as { response: Uint8Array | null; candidates: readonly Uint8Array[] };
            return { response: a.response, candidates: a.candidates.length === 0 ? [] : [M_BODY, ...[...a.candidates].reverse()] };
          });
        }
      }
      const extra = withdrawLab({ extra: true });
      for (const lab2 of [lab, extra]) {
        const p = succeed(oneInputs(lab2, order));
        const x = exportAll(p.record);
        assert.ok(x.r.ok);
        assert.equal(hex(x.r.bytes), hex(base.r.bytes), order.join(""));
        assert.deepEqual(x.r.positions, base.r.positions);
        assert.ok(!membersOf(x.r.bytes).some((m) => hex(m) === hex(M_BODY)));
      }
    }
  });
});
