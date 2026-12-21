// Slice 4.25 (docs/alg2/4-25-reuse-evidence.md), evidence 1: the six exact Replay exports of files
// §7 generated from genuine successes after the routes closed, by a child process that cannot read
// any of the six committed files (./reuse-guard.ts). Every expectation is written in
// ./reuse-fixture.ts from the vectors and the hand models before any export runs.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";
import { inspectFile } from "../src/file.ts";
import { membersOf } from "./export-fixture.ts";
import { hex, sha, unhex } from "./hand.ts";
import { W } from "./inside-fixture.ts";
import { CASES, committed, exportWith, FILES, handTable, hopsOf, PIN, replayOf, rowLetters, succeed, USE_SEQUENCES, type Case } from "./reuse-fixture.ts";
import { readyModel, splitModel } from "./ready-fixture.ts";
import { DETAIL_L, surveyModel } from "./survey-fixture.ts";

const HERE = new URL(".", import.meta.url);
const ENV = { ...process.env, NODE_OPTIONS: "--max-old-space-size=1500" };
const child = (args: string[]) => spawnSync(process.execPath, args, { cwd: fileURLToPath(HERE), encoding: "utf8", timeout: 120_000, env: ENV });
const GUARD = fileURLToPath(new URL("reuse-guard.ts", HERE));
const GENERATE = fileURLToPath(new URL("reuse-generate.ts", HERE));

interface Generated {
  readonly file: string;
  readonly digest: string;
  readonly positions: number[];
  readonly asked: { replay: string; position: number; count: number; octets: number; digest: string }[];
  readonly meter: Record<string, number>;
}

describe("evidence 1: the expectations agree with the hand models before any export", () => {
  test("table entries, probe-only entries, strict entries and row bodies: files §7 against the models", () => {
    for (const x of CASES) {
      const t = handTable(x);
      assert.equal(t.length, FILES[x].entries, x);
      assert.deepEqual(t.flatMap((e, i) => (e.strict ? [] : [i])), FILES[x].probeOnly, x);
      assert.equal(t.filter((e) => e.strict).length, FILES[x].strictEntries, x);
      assert.equal(t.flatMap((e) => (e.strict ? rowLetters(x, e) : [])).join(""), FILES[x].rowBodies, x);
      // Appearances: four items, the programs, two coverage bodies per entry, one body per strict row.
      const programs = x === "ready" ? 1 : x === "wide" || x === "split" ? 2 : 3;
      assert.equal(hopsOf(x).length, 4 + programs + 2 * t.length + FILES[x].rowBodies.length, x);
      assert.equal(FILES[x].appearances, hopsOf(x).length, x);
      assert.equal(FILES[x].positions.length, FILES[x].appearances, x);
    }
  });

  test("uses: the models give replay §§52–55's sequences and files §7's counts; first strict deliveries", () => {
    const models: Record<Case, readonly number[]> = {
      ready: readyModel().uses, wide: splitModel({ selected: ["wide"], designated: ["wideReports", "wideKeys"] }).uses, split: splitModel().uses,
      survey: surveyModel().uses, local: surveyModel({ restrictions: [DETAIL_L] }).uses, later: surveyModel({ rev: "08" }).uses,
    };
    for (const x of CASES) {
      assert.equal(models[x].length, FILES[x].uses, x);
      if (USE_SEQUENCES[x] !== undefined) assert.equal(models[x].join(" "), USE_SEQUENCES[x], x);
    }
    assert.deepEqual(splitModel().deliveries, FILES.split.deliveries);
  });

  test("the same member at each repeated position of the §7 streams: a walk consistent with one file", () => {
    for (const x of CASES) {
      const byPosition = new Map<number, string>();
      FILES[x].positions.forEach((p, i) => {
        const h = hopsOf(x)[i]!;
        const prior = byPosition.get(p);
        assert.ok(prior === undefined || prior === h, `${x} position ${p}`);
        byPosition.set(p, h);
      });
      assert.equal(byPosition.size, FILES[x].members, x);
      assert.deepEqual([...byPosition.keys()].sort((a, b) => a - b), Array.from({ length: FILES[x].members }, (_, i) => i), x);
    }
  });
});

describe("evidence 1: the six files from closed runs, with the expected files unavailable", () => {
  test("the guard blocks each of the six files through fs, and only those (the program split.cbor still reads)", () => {
    for (const x of CASES) {
      const url = new URL(`../../vectors/alg2/${FILES[x].path}`, HERE).href;
      const r = child(["--import", GUARD, "--input-type=module", "-e", `import { readFileSync } from "node:fs"; readFileSync(new URL(${JSON.stringify(url)}));`]);
      assert.notEqual(r.status, 0, x);
      assert.match(r.stderr, /blocked: readFileSync/);
    }
    const program = new URL("../../vectors/alg2/split.cbor", HERE).href;
    assert.equal(child(["--import", GUARD, "--input-type=module", "-e", `import { readFileSync } from "node:fs"; readFileSync(new URL(${JSON.stringify(program)}));`]).status, 0);
  });

  const r = child(["--import", GUARD, GENERATE]);
  const generated = (): Record<Case, Generated> & { blocked: string[] } => {
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };

  test("no blocked read was attempted; each file equals the committed one byte for byte, at §7's octets and digest", () => {
    const g = generated();
    assert.deepEqual(g.blocked, []);
    for (const x of CASES) {
      const bytes = unhex(g[x].file);
      assert.deepEqual([bytes.length, sha(bytes), g[x].digest], [FILES[x].octets, FILES[x].digest, FILES[x].digest], x);
      assert.equal(g[x].file, hex(committed(x)), x);
    }
  });

  test("positions: §7's six streams", () => {
    const g = generated();
    for (const x of CASES) assert.deepEqual(g[x].positions, FILES[x].positions, x);
  });

  test("every hop: the member at each returned position has the hand-derived digest", () => {
    const g = generated();
    for (const x of CASES) {
      const members = membersOf(unhex(g[x].file));
      const expected = hopsOf(x);
      g[x].positions.forEach((p, i) => assert.equal(sha(members[p]!), expected[i], `${x} hop ${i}`));
    }
  });

  test("members, member octets, appearance octets and framing", () => {
    const g = generated();
    for (const x of CASES) {
      const members = membersOf(unhex(g[x].file));
      assert.equal(members.length, FILES[x].members, x);
      assert.equal(members.reduce((n, m) => n + m.length, 0), FILES[x].memberOctets, x);
      assert.equal(g[x].positions.reduce((n, p) => n + members[p]!.length, 0), FILES[x].appearanceOctets, x);
      // Framing by hand (16 §1): the 28-octet prefix, the array head, one Bstr head per member.
      const head = (n: number) => (n < 24 ? 1 : n < 256 ? 2 : n < 65_536 ? 3 : 5);
      assert.equal(FILES[x].octets - FILES[x].memberOctets, 28 + head(members.length) + members.reduce((n, m) => n + head(m.length), 0), x);
    }
  });

  test("the counters: one selection per appearance, one decision, hash and copy per member, the file hashed once", () => {
    const g = generated();
    for (const x of CASES) {
      const m = g[x].meter;
      const f = FILES[x];
      assert.deepEqual([m.selections, m.entries, m.issuers, m.rows], [f.appearances, f.entries, f.entries, f.rowBodies.length], x);
      assert.deepEqual([m.members, m.memberOctets, m.selectedOctets], [f.members, f.memberOctets, f.appearanceOctets], x);
      assert.deepEqual([m.decisions, m.copies, m.hashes, m.hashedOctets, m.writtenOctets], [f.members, f.members, f.members + 1, f.memberOctets + f.octets, f.octets], x);
      assert.deepEqual([m.exports, m.available, m.unavailable], [1, 1, 0], x);
    }
  });

  test("each policy transcript: one decision per member in file order, at its own Replay, length and digest", () => {
    const g = generated();
    for (const x of CASES) {
      const members = membersOf(unhex(g[x].file));
      assert.equal(g[x].asked.length, FILES[x].members, x);
      g[x].asked.forEach((m, p) => {
        assert.deepEqual(Object.keys(m), ["replay", "position", "count", "octets", "digest"]);
        assert.deepEqual([m.replay, m.position, m.count, m.octets, m.digest], [replayOf(x), p, FILES[x].members, members[p]!.length, sha(members[p]!)], `${x} ${p}`);
      });
    }
  });

  test("member intersections: Wide and Split share eleven; Survey and Local twenty-two, Local's four items aside", () => {
    const g = generated();
    const set = (x: Case) => new Set(membersOf(unhex(g[x].file)).map((m) => sha(m)));
    const common = (a: Case, b: Case) => [...set(a)].filter((d) => set(b).has(d));
    assert.equal(common("wide", "split").length, 11);
    assert.equal(common("survey", "local").length, 22);
    const local = membersOf(unhex(g.local.file));
    const named = new Set([0, 23, 24, 25]); // §7: the Replay, evaluation, Basis and root of Local
    assert.deepEqual(local.flatMap((m, i) => (set("survey").has(sha(m)) ? [] : [i])), [...named].sort((a, b) => a - b));
    // Programs travel unchanged: Survey, Census and Ready at the same pins in both.
    for (const pin of [PIN.survey, PIN.census, PIN.ready]) assert.ok(set("survey").has(pin) && set("local").has(pin));
  });

  test("inspect every member: each passes its standalone check under 16 §2 at the expected file digest", () => {
    const g = generated();
    for (const x of CASES) {
      const i = inspectFile(unhex(g[x].file), unhex(FILES[x].digest));
      assert.ok(i.ok, x);
      const programs = x === "ready" ? 1 : x === "wide" || x === "split" ? 2 : 3;
      const kinds = i.members.map((m) => m.outcome.kind);
      assert.ok(!kinds.includes("refused"), x);
      assert.deepEqual([kinds.filter((k) => k === "program").length, kinds.filter((k) => k === "body").length], [programs, FILES[x].members - 4 - programs], x);
      for (const k of ["replay", "evaluation", "basis", "invocation"]) assert.equal(kinds.filter((y) => y === k).length, 1, `${x} ${k}`);
    }
  });
});

describe("evidence 1: deny f by its own digest, then grant afresh", () => {
  const F = sha(W.body.f!);
  // files §7: f's member in each file that holds it, and the number of decisions through that member.
  const STOP: Partial<Record<Case, number>> = { split: 7, survey: 19, local: 14, later: 19 };

  test("Ready and Wide hold no f and still succeed; Split, Survey, Local and Later stop at f with no output or copies", () => {
    for (const x of CASES) {
      const { record } = succeed(x);
      const denied = exportWith(record, (m) => m.digest !== F);
      const stop = STOP[x];
      if (stop === undefined) {
        assert.ok(denied.r.ok, x);
        assert.equal(hex(denied.r.bytes), hex(committed(x)), x);
        continue;
      }
      assert.deepEqual(denied.r, { ok: false, reason: "unavailable" }, x);
      assert.equal(denied.asked.length, stop + 1, x);
      assert.deepEqual([denied.asked.at(-1)!.position, denied.asked.at(-1)!.digest], [stop, F], x);
      assert.deepEqual([denied.meter.decisions, denied.meter.copies, denied.meter.writtenOctets, denied.meter.unavailable], [stop + 1, 0, 0, 1], x);
      // A fresh grant: the same record exports the committed file.
      const fresh = exportWith(record);
      assert.ok(fresh.r.ok, x);
      assert.equal(hex(fresh.r.bytes), hex(committed(x)), x);
      assert.equal(createHash("sha256").update(fresh.r.bytes).digest("hex"), FILES[x].digest);
    }
  });
});
