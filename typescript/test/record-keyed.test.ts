// Tests for keyed records (fixed constant/param keys and chained earlier-record keys),
// equivalence with batch scan, absence coverage, usage reduction, and validation refusals.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { encodeAssertion, GENERATION, PROFILE, signAssertion, type Pointer } from "../src/assertion.ts";
import { authorReference, E, encodeProgram, expandProgram, Op, parseValue, rel, T, type ProgramSpec } from "../src/author.ts";
import { encodeFile, inspectFile, readFile } from "../src/file.ts";
import { ExecutionLimit } from "../src/limits.ts";
import { selectPublications } from "../src/program.ts";
import { basisRequest, basisRequests, runReplay } from "../src/replay.ts";
import { localSigner, localStore, storeColumn } from "../src/store.ts";
import { encodeValue, makeValue, setSize } from "../src/value.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const CLI = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const utf8 = (s: string) => new TextEncoder().encode(s);
const hex = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.length).toString("hex");

function withDir<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "rhiz-keyed-"));
  try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
function cli(args: readonly string[], cwd: string) {
  const r = spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", CLI, ...args], { cwd, encoding: "utf8", timeout: 60_000 });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}
function cliJson(args: readonly string[], cwd: string) {
  const r = cli(args, cwd);
  assert.equal(r.status, 0, `expected exit 0 for ${args.join(" ")}, got ${r.status}\nstderr: ${r.stderr}\nstdout: ${r.stdout}`);
  return { json: JSON.parse(r.stdout) as Record<string, unknown>, stderr: r.stderr };
}
const writeJson = (p: string, data: unknown): string => { writeFileSync(p, `${JSON.stringify(data, null, 2)}\n`); return p; };
const sortJson = <T>(rows: readonly T[]): T[] => [...rows].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));

function mkKey(byte: number) {
  const seed = new Uint8Array(32).fill(byte);
  const signer = localSigner(seed);
  return { seed, signer, key: signer.key, entry: { seed: hex(seed), public: hex(signer.key) } };
}
function mkBody(author: Uint8Array, pointers: readonly Pointer[]) {
  const enc = encodeAssertion({ generation: GENERATION, profile: PROFILE, author, authored: null, lower: null, upper: null, pointers });
  assert.equal(enc.ok, true);
  return enc;
}
function mkProof(bodyBytes: Uint8Array, seed: Uint8Array, flipOffset?: number): Uint8Array {
  const s = signAssertion(bodyBytes, "author", seed);
  assert.equal(s.ok, true);
  if (flipOffset === undefined) return s.proof;
  const bad = new Uint8Array(s.proof);
  bad[bad.length - 1 - flipOffset]! ^= 0x01;
  return bad;
}
const entPtr = (role: string, text: string): Pointer => ({ role, target: { kind: "entity", name: utf8(text) }, context: null });
const txtPtr = (role: string, value: string): Pointer => ({ role, target: { kind: "text", value }, context: null });
const numPtr = (role: string, n: bigint): Pointer => ({ role, target: { kind: "number", numerator: n, denominator: 1n }, context: null });
const refPtr = (role: string, address: Uint8Array): Pointer => ({ role, target: { kind: "ref", address }, context: null });

function makeWorkspace(dir: string) {
  const authorA = mkKey(0x11), authorB = mkKey(0x12), issuer = mkKey(0x22), observer = mkKey(0x33);
  writeFileSync(join(dir, "keys.json"), `${JSON.stringify({
    rehearsal: true, author: authorA.entry, other: authorB.entry, issuer: issuer.entry, observer: observer.entry,
  }, null, 2)}\n`, { mode: 0o600 });
  const trust = { authority: "reader", choice: "01", accepted: [{ issuer: hex(issuer.key), observer: hex(observer.key) }] };
  const containers = { c1: { source: "c1", boundary: "01" }, c2: { source: "c2", boundary: "02" } };
  const cfgPath = writeJson(join(dir, "config.json"), { store: "./store.sqlite", keys: "./keys.json", containers, trust });
  const verifyCfg = writeJson(join(dir, "verify.json"), { trust });
  return { authorA, authorB, issuer, observer, trust, containers, cfgPath, verifyCfg };
}
function importPack(dir: string, cfgPath: string, container: string, tag: string, items: readonly Uint8Array[]) {
  const p = join(dir, `${tag}.cbor`);
  writeFileSync(p, encodeFile(items).bytes);
  return cliJson(["import", "--config", cfgPath, "--container", container, "--file", p], dir);
}

describe("keyed record matches batch scan across standing, signing, withdrawal, multi-pointer, optional, multi-container, and join cases", () => {
  test("plain, other-target, withdrawn, outsider-withdrawn, unsigned, bad-proof, missing/head-repeated/unsigned, duplicate/non-head key role, optional absent, two containers, and maps-to join", () => {
    withDir((dir) => {
      const { authorA, authorB, cfgPath } = makeWorkspace(dir);
      const signed = (pointers: readonly Pointer[], who = authorA) => {
        const b = mkBody(who.key, pointers);
        return { b, items: [b.bytes, mkProof(b.bytes, who.seed)] as Uint8Array[] };
      };

      // Plain matching body (with optional note present) + right-head other-target body.
      const plain = signed([entPtr("result", "r/plain"), entPtr("operation", "op/1"), txtPtr("note", "ok"), numPtr("score", 10n)]);
      const otherTarget = signed([entPtr("result", "r/other"), entPtr("operation", "op/2"), txtPtr("note", "skip"), numPtr("score", 99n)]);

      // Author-withdrawn body (dropped by both) + outsider-withdrawn body (kept by both, optional note absent).
      const withdrawn = signed([entPtr("result", "r/withdrawn"), entPtr("operation", "op/1"), numPtr("score", 20n)]);
      const negOwn = signed([refPtr("negates", withdrawn.b.ref)], authorA);
      const outsiderNegTarget = signed([entPtr("result", "r/outsider-neg"), entPtr("operation", "op/1"), numPtr("score", 30n)]);
      const negOutsider = signed([refPtr("negates", outsiderNegTarget.b.ref)], authorB);

      // Unsigned body + body with stored proof that does not verify + repeated-head body + missing required score.
      const unsignedBody = mkBody(authorA.key, [entPtr("result", "r/unsigned"), entPtr("operation", "op/1"), numPtr("score", 40n)]);
      const badProofBody = mkBody(authorA.key, [entPtr("result", "r/badproof"), entPtr("operation", "op/1"), numPtr("score", 50n)]);
      const badProofBytes = mkProof(badProofBody.bytes, authorA.seed, 0);
      const headRep = signed([entPtr("result", "r/headrep"), entPtr("operation", "op/1"), entPtr("result", "r/headrep-2"), numPtr("score", 60n)]);
      const missingScore = signed([entPtr("result", "r/noscore"), entPtr("operation", "op/1")]);

      // Key role appears twice (same target & two different targets); key role at position 0 (not head).
      const dupDiff = signed([entPtr("result", "r/dup-diff"), entPtr("operation", "op/1"), entPtr("operation", "op/2"), numPtr("score", 70n)]);
      const dupSame = signed([entPtr("result", "r/dup-same"), entPtr("operation", "op/1"), entPtr("operation", "op/1"), numPtr("score", 71n)]);
      const wrongHead = signed([entPtr("operation", "op/1"), entPtr("result", "r/wronghead"), numPtr("score", 72n)]);

      // Body only in c2, same body in both c1 and c2, and cross-container withdrawal (body in c1, withdrawal in c2).
      const c2Only = signed([entPtr("result", "r/c2-only"), entPtr("operation", "op/1"), numPtr("score", 80n)]);
      const inBoth = signed([entPtr("result", "r/both"), entPtr("operation", "op/1"), numPtr("score", 81n)]);
      const crossTarget = signed([entPtr("result", "r/cross-wd"), entPtr("operation", "op/1"), numPtr("score", 82n)]);
      const crossNeg = signed([refPtr("negates", crossTarget.b.ref)], authorA);

      // Small mapping record kind (maps-to) joined after the keyed read.
      const map1 = signed([entPtr("maps-to", "r/plain"), entPtr("canonical", "canon/1")]);
      const map2 = signed([entPtr("maps-to", "r/c2-only"), entPtr("canonical", "canon/2")]);
      const mapOther = signed([entPtr("maps-to", "r/other"), entPtr("canonical", "canon/other")]);

      // key.role === head: pos 0 matches e/1 with repeated head vs pos 0 is e/2 with e/1 at pos 1.
      const headKeyMatch = signed([entPtr("cites", "e/1"), entPtr("cites", "e/2"), txtPtr("label", "pos0")]);
      const headKeyPos1Only = signed([entPtr("cites", "e/2"), entPtr("cites", "e/1"), txtPtr("label", "pos1-only")]);

      importPack(dir, cfgPath, "c1", "c1", [
        ...plain.items, ...otherTarget.items,
        ...withdrawn.items, ...negOwn.items, ...outsiderNegTarget.items, ...negOutsider.items,
        unsignedBody.bytes, badProofBody.bytes, badProofBytes,
        ...headRep.items, ...missingScore.items,
        ...dupDiff.items, ...dupSame.items, ...wrongHead.items,
        ...inBoth.items, ...crossTarget.items,
        ...map1.items, ...mapOther.items,
        ...headKeyMatch.items, ...headKeyPos1Only.items,
      ]);
      importPack(dir, cfgPath, "c2", "c2", [
        ...c2Only.items, ...inBoth.items, ...crossNeg.items, ...map2.items,
      ]);

      const rowT = T.record({ author: T.key, note: T.option(T.text), op: T.entity, ref: T.ref, result: T.entity, score: T.number });
      const mappedT = T.record({ canonical: T.entity, ref: T.ref, result: T.entity });
      const missT = T.record({ field: T.text, ref: T.ref });

      const buildSpec = (mode: "batch" | "param" | "const", wantSigned: boolean, wantMissing: boolean): ProgramSpec => {
        const keySpec = mode === "param"
          ? { role: "operation", target: { param: "op" } as const }
          : mode === "const"
            ? { role: "operation", target: { kind: "entity", text: "op/1" } as const }
            : undefined;
        const recName = mode === "batch" ? "results_all" : "results";
        const resRel = mode === "batch" ? rel("results_f", "rows") : rel("results", "rows");
        return {
          ...(mode !== "const" ? { parameters: [{ name: "op", kind: "value", type: T.entity }] } : {}),
          records: [
            {
              name: recName, from: "s", head: "result", header: ["author"],
              ...(keySpec ? { key: keySpec } : {}),
              ...(wantSigned ? { signed: true } : {}),
              ...(wantMissing ? { missing: true } : {}),
              fields: { note: ["note", "text", "optional"], op: ["operation", "entity"], result: ["result", "entity"], score: ["score", "number"] },
            },
            { name: "maps", from: "s", head: "maps-to", signed: true, fields: { canonical: ["canonical", "entity"], from: ["maps-to", "entity"] } },
          ],
          instructions: [
            ...(mode === "batch" ? [{ name: "results_f", ...Op.where(rel("results_all", "rows"), E.eq(E.field(E.row, "op"), E.param("op"))) }] : []),
            { name: "joined", ...Op.join(resRel, rel("maps", "rows"), E.field(E.row, "result"), E.field(E.row, "from")) },
            { name: "mapped", ...Op.project(rel("joined", "rows"), E.record({
              canonical: E.field(E.field(E.row, "right"), "canonical"),
              ref: E.field(E.field(E.row, "left"), "ref"),
              result: E.field(E.field(E.row, "left"), "result"),
            })) },
          ],
          outputs: [
            { name: "results", type: T.set(rowT), relation: resRel },
            { name: "mapped", type: T.set(mappedT), relation: rel("mapped", "rows") },
            ...(wantMissing ? [{ name: "missing", type: T.set(missT), relation: rel(`${recName}_missing`, "rows") }] : []),
          ],
        };
      };

      const runSpec = (tag: string, spec: ProgramSpec, withParam: boolean, wantMissing: boolean, batchFlag: boolean) => {
        const sp = writeJson(join(dir, `${tag}.json`), spec), cbor = join(dir, `${tag}.cbor`);
        const expanded = cliJson(["author", "--spec", sp, "--expand"], dir).json as unknown as ProgramSpec;
        const e1 = encodeProgram(spec), e2 = encodeProgram(expanded);
        assert.equal(e1.ok, true, `${tag}: ${e1.ok ? "" : e1.reason}`);
        assert.equal(e2.ok, true, `${tag} expanded: ${e2.ok ? "" : e2.reason}`);
        assert.equal(Buffer.compare(e1.bytes, e2.bytes), 0, `${tag}: expand round-trip mismatch`);
        cliJson(["author", "--spec", sp, "--out", cbor], dir);
        const inp = writeJson(join(dir, `${tag}-in.json`), {
          arguments: withParam ? { op: { kind: "entity", text: "op/1" } } : {},
          slots: { s: ["c1", "c2"] },
          answers: wantMissing ? ["results", "mapped", "missing"] : ["results", "mapped"],
          batch: batchFlag,
        });
        const r = cliJson(["run", "--config", cfgPath, "--program", cbor, "--input", inp], dir);
        const ans = (r.json.result as { answer: { results: unknown[]; mapped: unknown[]; missing?: { field: string; ref: { address: string } }[] } }).answer;
        return {
          expanded,
          results: sortJson(ans.results),
          mapped: sortJson(ans.mapped),
          missing: ans.missing ? sortJson(ans.missing) : undefined,
        };
      };

      for (const wantSigned of [false, true]) {
        for (const wantMissing of [false, true]) {
          const b = runSpec(`b-${wantSigned}-${wantMissing}`, buildSpec("batch", wantSigned, wantMissing), true, wantMissing, true);
          const kp = runSpec(`kp-${wantSigned}-${wantMissing}`, buildSpec("param", wantSigned, wantMissing), true, wantMissing, true);
          const kc = runSpec(`kc-${wantSigned}-${wantMissing}`, buildSpec("const", wantSigned, wantMissing), false, wantMissing, true);
          assert.deepEqual(kp.results, b.results, `param vs batch results (signed=${wantSigned}, missing=${wantMissing})`);
          assert.deepEqual(kc.results, b.results, `const vs batch results (signed=${wantSigned}, missing=${wantMissing})`);
          assert.deepEqual(kp.mapped, b.mapped, `param vs batch mapped (signed=${wantSigned})`);
          assert.deepEqual(kc.mapped, b.mapped, `const vs batch mapped (signed=${wantSigned})`);
          if (wantMissing) {
            assert.deepEqual(kp.missing, b.missing, `param vs batch missing (signed=${wantSigned})`);
            assert.deepEqual(kc.missing, b.missing, `const vs batch missing (signed=${wantSigned})`);
          }
          // Check expected row membership explicitly (catches any bug present in both forms).
          const refs = (kp.results as { ref: { address: string } }[]).map((r) => r.ref.address).sort();
          const signedExpected = [plain.b.ref, outsiderNegTarget.b.ref, headRep.b.ref, dupDiff.b.ref, dupSame.b.ref, c2Only.b.ref, inBoth.b.ref].map(hex).sort();
          const unsignedExpected = [...signedExpected, hex(unsignedBody.ref), hex(badProofBody.ref)].sort();
          assert.deepEqual(refs, wantSigned ? signedExpected : unsignedExpected);
          // Every row has op === op/1 (dupDiff must NOT leak op/2) and note is {some:"ok"} on plain, null on c2Only.
          const op1Hex = hex(utf8("op/1"));
          for (const row of kp.results as { op: { name: string }; ref: { address: string }; note: unknown }[]) {
            assert.equal(row.op.name, op1Hex);
            if (row.ref.address === hex(plain.b.ref)) assert.deepEqual(row.note, { some: "ok" });
            if (row.ref.address === hex(c2Only.b.ref)) assert.equal(row.note, null);
          }
          // Mapped join returns exactly plain -> canon/1 and c2Only -> canon/2.
          assert.deepEqual((kp.mapped as { canonical: { text: string } }[]).map((m) => m.canonical.text).sort(), ["canon/1", "canon/2"]);
          if (wantMissing) {
            const missPairs = kp.missing!.map((m) => [m.field, m.ref.address] as const).sort();
            const baseMiss: [string, string][] = [["head-repeated", hex(headRep.b.ref)], ["score", hex(missingScore.b.ref)]];
            if (wantSigned) baseMiss.push(["unsigned", hex(unsignedBody.ref)], ["unsigned", hex(badProofBody.ref)]);
            assert.deepEqual(missPairs, baseMiss.sort());
          }
          // author --expand shows incoming read for results (not all for results).
          assert.ok(kp.expanded.instructions!.some((i) => i.name === "results_in" && i.op === "read" && i.index === "incoming"));
          assert.equal(kp.expanded.instructions!.some((i) => i.name === "results_all"), false);
        }
      }

      // key.role === head: keyed vs batch both keep pos-0 match (reporting head-repeated) and drop pos-1-only match.
      const headKeySpec: ProgramSpec = {
        parameters: [{ name: "target", kind: "value", type: T.entity }],
        records: [{
          name: "cites", from: "s", head: "cites", signed: true, missing: true,
          key: { role: "cites", target: { param: "target" } },
          fields: { item: ["cites", "entity"], label: ["label", "text"] },
        }],
        outputs: [
          { name: "rows", type: T.set(T.record({ item: T.entity, label: T.text, ref: T.ref })), relation: rel("cites", "rows") },
          { name: "miss", type: T.set(missT), relation: rel("cites_missing", "rows") },
        ],
      };
      const headBatchSpec: ProgramSpec = {
        parameters: [{ name: "target", kind: "value", type: T.entity }],
        records: [{
          name: "cites_all", from: "s", head: "cites", signed: true, missing: true,
          fields: { item: ["cites", "entity"], label: ["label", "text"] },
        }],
        instructions: [{ name: "cites", ...Op.where(rel("cites_all", "rows"), E.eq(E.field(E.row, "item"), E.param("target"))) }],
        outputs: [
          { name: "rows", type: T.set(T.record({ item: T.entity, label: T.text, ref: T.ref })), relation: rel("cites", "rows") },
          { name: "miss", type: T.set(missT), relation: rel("cites_all_missing", "rows") },
        ],
      };
      // Keyed-only program auto-declares slot "s" as "indexed" and runs with batch: false!
      const hkExp = expandProgram(headKeySpec);
      assert.ok(hkExp.ok);
      assert.deepEqual(hkExp.spec.slots, [{ name: "s", mode: "indexed" }]);
      const hkCbor = join(dir, "hk.cbor"), hbCbor = join(dir, "hb.cbor");
      cliJson(["author", "--spec", writeJson(join(dir, "hk.json"), headKeySpec), "--out", hkCbor], dir);
      cliJson(["author", "--spec", writeJson(join(dir, "hb.json"), headBatchSpec), "--out", hbCbor], dir);
      const hkRun = cliJson(["run", "--config", cfgPath, "--program", hkCbor, "--input", writeJson(join(dir, "hk-in.json"), {
        arguments: { target: { kind: "entity", text: "e/1" } }, slots: { s: ["c1", "c2"] }, answers: ["rows", "miss"],
      })], dir);
      const hbRun = cliJson(["run", "--config", cfgPath, "--program", hbCbor, "--input", writeJson(join(dir, "hb-in.json"), {
        arguments: { target: { kind: "entity", text: "e/1" } }, slots: { s: ["c1", "c2"] }, answers: ["rows", "miss"], batch: true,
      })], dir);
      const hkAns = (hkRun.json.result as { answer: { rows: { ref: { address: string }; label: string }[]; miss: unknown[] } }).answer;
      const hbAns = (hbRun.json.result as { answer: { rows: unknown[]; miss: unknown[] } }).answer;
      assert.deepEqual(hkAns.rows, hbAns.rows);
      assert.deepEqual(hkAns.rows.map((r) => r.label), ["pos0"]);
      assert.deepEqual(hkAns.miss, [{ field: "head-repeated", ref: { kind: "ref", address: hex(headKeyMatch.b.ref) } }]);

      // Wrong-kind pointer on the key role alongside a matching-kind key pointer: keyed and batch both emit the row AND report the field in _missing.
      const mixedKeyBody = signed([entPtr("item", "i/9"), txtPtr("tag", "k/1"), entPtr("tag", "k/1")]);
      importPack(dir, cfgPath, "c1", "c1-wrongkind-key", mixedKeyBody.items);
      const wkKeyedSpec: ProgramSpec = {
        records: [{
          name: "tagged", from: "s", head: "item", signed: true, missing: true,
          key: { role: "tag", target: { kind: "entity", text: "k/1" } },
          fields: { item: ["item", "entity"], tag: ["tag", "entity"] },
        }],
        outputs: [
          { name: "rows", type: T.set(T.record({ item: T.entity, ref: T.ref, tag: T.entity })), relation: rel("tagged", "rows") },
          { name: "miss", type: T.set(missT), relation: rel("tagged_missing", "rows") },
        ],
      };
      const wkBatchSpec: ProgramSpec = {
        records: [{
          name: "tagged_all", from: "s", head: "item", signed: true, missing: true,
          fields: { item: ["item", "entity"], tag: ["tag", "entity"] },
        }],
        instructions: [{ name: "tagged", ...Op.where(rel("tagged_all", "rows"), E.eq(E.field(E.row, "tag"), E.literal(T.entity, { kind: "entity", text: "k/1" }))) }],
        outputs: [
          { name: "rows", type: T.set(T.record({ item: T.entity, ref: T.ref, tag: T.entity })), relation: rel("tagged", "rows") },
          { name: "miss", type: T.set(missT), relation: rel("tagged_all_missing", "rows") },
        ],
      };
      const wkKCbor = join(dir, "wkk.cbor"), wkBCbor = join(dir, "wkb.cbor");
      cliJson(["author", "--spec", writeJson(join(dir, "wkk.json"), wkKeyedSpec), "--out", wkKCbor], dir);
      cliJson(["author", "--spec", writeJson(join(dir, "wkb.json"), wkBatchSpec), "--out", wkBCbor], dir);
      const wkKRun = cliJson(["run", "--config", cfgPath, "--program", wkKCbor, "--input", writeJson(join(dir, "wkk-in.json"), {
        arguments: {}, slots: { s: ["c1", "c2"] }, answers: ["rows", "miss"],
      })], dir);
      const wkBRun = cliJson(["run", "--config", cfgPath, "--program", wkBCbor, "--input", writeJson(join(dir, "wkb-in.json"), {
        arguments: {}, slots: { s: ["c1", "c2"] }, answers: ["rows", "miss"], batch: true,
      })], dir);
      const wkKAns = (wkKRun.json.result as { answer: { rows: unknown[]; miss: unknown[] } }).answer;
      const wkBAns = (wkBRun.json.result as { answer: { rows: unknown[]; miss: unknown[] } }).answer;
      assert.deepEqual(wkKAns.rows, wkBAns.rows);
      assert.equal(wkKAns.rows.length, 1);
      assert.deepEqual(wkKAns.miss, wkBAns.miss);
      assert.deepEqual(wkKAns.miss, [{ field: "tag", ref: { kind: "ref", address: hex(mixedKeyBody.b.ref) } }]);
    });
  });
});

describe("chained keyed records, absence coverage, verify, compare, and explain", () => {
  test("3-hop chain (param -> field -> optional field + ref key), absence coverage proof, tamper refusal, update change, compare, explain", () => {
    withDir((dir) => {
      const { authorA, cfgPath, verifyCfg } = makeWorkspace(dir);
      const signed = (pointers: readonly Pointer[]) => {
        const b = mkBody(authorA.key, pointers);
        return { b, items: [b.bytes, mkProof(b.bytes, authorA.seed)] as Uint8Array[] };
      };

      // Operation op/1 has two results: r/1 (acted on -> open item i/1) and r/2 (unacted!).
      // Operation op/2 has r/other (acted on -> i/other) — must never enter op/1's chain.
      const res1 = signed([entPtr("result", "r/1"), entPtr("operation", "op/1")]);
      const res2 = signed([entPtr("result", "r/2"), entPtr("operation", "op/1")]);
      const resOther = signed([entPtr("result", "r/other"), entPtr("operation", "op/2")]);
      const act1 = signed([entPtr("action", "a/1"), entPtr("acted-on", "r/1"), entPtr("answers", "i/1")]);
      const act1NoItem = signed([entPtr("action", "a/1b"), entPtr("acted-on", "r/1")]); // optional answers absent
      const actOther = signed([entPtr("action", "a/other"), entPtr("acted-on", "r/other"), entPtr("answers", "i/other")]);
      const item1 = signed([entPtr("item", "i/1"), txtPtr("title", "open item one")]);
      const itemOther = signed([entPtr("item", "i/other"), txtPtr("title", "other item")]);
      // Ref-keyed annotation pointing directly at res1's assertion Ref!
      const noteOnRef = signed([txtPtr("review", "approved"), refPtr("about", res1.b.ref)]);

      importPack(dir, cfgPath, "c1", "c1-r1", [
        ...res1.items, ...resOther.items, ...act1.items, ...actOther.items, ...itemOther.items, ...noteOnRef.items,
      ]);
      importPack(dir, cfgPath, "c2", "c2-r1", [
        ...res2.items, ...act1NoItem.items, ...item1.items,
      ]);

      const unactedT = T.record({ question: T.entity, verdict: T.text });
      const supportT = T.record({ question: T.entity, verdict: T.text, witness: T.ref });
      const itemOutT = T.record({ item: T.entity, ref: T.ref, title: T.text });
      const reviewOutT = T.record({ ref: T.ref, review: T.text });

      const keyedChain: ProgramSpec = {
        parameters: [{ name: "op", kind: "value", type: T.entity }],
        slots: [{ name: "s", mode: "indexed" }],
        records: [
          { name: "results", from: "s", head: "result", signed: true, key: { role: "operation", target: { param: "op" } }, fields: { op: ["operation", "entity"], result: ["result", "entity"] } },
          { name: "actions", from: "s", head: "action", signed: true, key: { role: "acted-on", target: { from: "results", field: "result" } }, fields: { acted: ["acted-on", "entity"], answers: ["answers", "entity", "optional"] } },
          { name: "items", from: "s", head: "item", signed: true, key: { role: "item", target: { from: "actions", field: "answers" } }, fields: { item: ["item", "entity"], title: ["title", "text"] } },
          { name: "reviews", from: "s", head: "review", signed: true, key: { role: "about", target: { from: "results", field: "ref" } }, fields: { review: ["review", "text"] } },
        ],
        instructions: [
          { name: "unacted_raw", ...Op.match(rel("results", "rows"), rel("actions", "rows"), E.field(E.row, "result"), E.field(E.row, "acted"), "absent") },
          { name: "sup", ...Op.project(rel("unacted_raw", "rows"), E.record({ question: E.field(E.row, "result"), verdict: E.literal(T.text, "unacted"), witness: E.field(E.row, "ref") })) },
          { name: "ver", ...Op.project(rel("sup", "rows"), E.record({ question: E.field(E.row, "question"), verdict: E.field(E.row, "verdict") })) },
        ],
        outputs: [
          { name: "verdicts", type: T.set(unactedT), relation: rel("ver", "rows") },
          { name: "support", type: T.set(supportT), relation: rel("sup", "rows") },
          { name: "items", type: T.set(itemOutT), relation: rel("items", "rows") },
          { name: "reviews", type: T.set(reviewOutT), relation: rel("reviews", "rows") },
        ],
      };

      const batchChain: ProgramSpec = {
        parameters: [{ name: "op", kind: "value", type: T.entity }],
        records: [
          { name: "results_all", from: "s", head: "result", signed: true, fields: { op: ["operation", "entity"], result: ["result", "entity"] } },
          { name: "actions_all", from: "s", head: "action", signed: true, fields: { acted: ["acted-on", "entity"], answers: ["answers", "entity", "optional"] } },
          { name: "items_all", from: "s", head: "item", signed: true, fields: { item: ["item", "entity"], title: ["title", "text"] } },
          { name: "reviews_all", from: "s", head: "review", signed: true, fields: { about: ["about", "ref"], review: ["review", "text"] } },
        ],
        instructions: [
          { name: "results", ...Op.where(rel("results_all", "rows"), E.eq(E.field(E.row, "op"), E.param("op"))) },
          { name: "actions", ...Op.match(rel("actions_all", "rows"), rel("results", "rows"), E.field(E.row, "acted"), E.field(E.row, "result"), "present") },
          { name: "ans_x", ...Op.expand(rel("actions", "rows"), E.field(E.row, "answers")) },
          { name: "items", ...Op.match(rel("items_all", "rows"), rel("ans_x", "rows"), E.field(E.row, "item"), E.field(E.row, "value"), "present") },
          { name: "reviews_m", ...Op.match(rel("reviews_all", "rows"), rel("results", "rows"), E.field(E.row, "about"), E.field(E.row, "ref"), "present") },
          { name: "reviews", ...Op.project(rel("reviews_m", "rows"), E.record({ ref: E.field(E.row, "ref"), review: E.field(E.row, "review") })) },
          { name: "unacted_raw", ...Op.match(rel("results", "rows"), rel("actions", "rows"), E.field(E.row, "result"), E.field(E.row, "acted"), "absent") },
          { name: "sup", ...Op.project(rel("unacted_raw", "rows"), E.record({ question: E.field(E.row, "result"), verdict: E.literal(T.text, "unacted"), witness: E.field(E.row, "ref") })) },
          { name: "ver", ...Op.project(rel("sup", "rows"), E.record({ question: E.field(E.row, "question"), verdict: E.field(E.row, "verdict") })) },
        ],
        outputs: [
          { name: "verdicts", type: T.set(unactedT), relation: rel("ver", "rows") },
          { name: "support", type: T.set(supportT), relation: rel("sup", "rows") },
          { name: "items", type: T.set(itemOutT), relation: rel("items", "rows") },
          { name: "reviews", type: T.set(reviewOutT), relation: rel("reviews", "rows") },
        ],
      };

      const kCbor = join(dir, "kchain.cbor"), bCbor = join(dir, "bchain.cbor");
      const kExp = cliJson(["author", "--spec", writeJson(join(dir, "kchain.json"), keyedChain), "--expand"], dir).json as unknown as ProgramSpec;
      assert.equal(kExp.instructions!.some((i) => i.op === "read" && i.index === "all"), false);
      assert.ok(kExp.instructions!.some((i) => i.name === "items_keys_x" && i.op === "expand"));
      cliJson(["author", "--spec", join(dir, "kchain.json"), "--out", kCbor], dir);
      cliJson(["author", "--spec", writeJson(join(dir, "bchain.json"), batchChain), "--out", bCbor], dir);

      const exp1 = join(dir, "k-r1.cbor");
      const kIn = writeJson(join(dir, "k-in.json"), {
        arguments: { op: { kind: "entity", text: "op/1" } }, slots: { s: ["c1", "c2"] },
        answers: ["verdicts", "items", "reviews"], candidates: ["support"],
      });
      const bIn = writeJson(join(dir, "b-in.json"), {
        arguments: { op: { kind: "entity", text: "op/1" } }, slots: { s: ["c1", "c2"] },
        answers: ["verdicts", "items", "reviews"], candidates: ["support"], batch: true,
      });
      const kRun1 = cliJson(["run", "--config", cfgPath, "--program", kCbor, "--input", kIn, "--export", exp1], dir);
      const bRun1 = cliJson(["run", "--config", cfgPath, "--program", bCbor, "--input", bIn], dir);
      assert.deepEqual(kRun1.json.result, bRun1.json.result);
      const kAns1 = (kRun1.json.result as { answer: { verdicts: unknown[]; items: unknown[]; reviews: unknown[] } }).answer;
      assert.deepEqual(kAns1.verdicts, [{ question: { kind: "entity", name: hex(utf8("r/2")), text: "r/2" }, verdict: "unacted" }]);
      assert.deepEqual(kAns1.items, [{ item: { kind: "entity", name: hex(utf8("i/1")), text: "i/1" }, ref: { kind: "ref", address: hex(item1.b.ref) }, title: "open item one" }]);
      assert.deepEqual(kAns1.reviews, [{ ref: { kind: "ref", address: hex(noteOnRef.b.ref) }, review: "approved" }]);

      // Offline verify and explain succeed on the keyed export.
      const ver = cliJson(["verify", "--config", verifyCfg, "--file", exp1], dir);
      assert.equal(ver.json.verified, true);
      const expOut = cliJson(["explain", "--config", verifyCfg, "--file", exp1, "--output", "support", "--row", "0"], dir);
      const expReads = expOut.json.reads as { index?: string; operation?: string; instructionName?: string }[];
      assert.ok(expReads.some((r) => r.operation === "read"));

      // Inspect export basis requests: zero "all" requests, and explicit "incoming" miss receipts for (acted-on, r/2) in BOTH c1 and c2!
      const rawMembers = readFile(readFileSync(exp1));
      assert.equal(rawMembers.ok, true);
      const inspected = inspectFile(readFileSync(exp1));
      assert.equal(inspected.ok, true);
      const basisMember = inspected.members.find((m) => m.outcome.kind === "basis");
      assert.ok(basisMember && basisMember.outcome.kind === "basis");
      const basis = basisMember.outcome.basis;
      const reqByKey = new Map<string, Set<string>>();
      const r2KeyVal = makeValue(T.record({ role: T.text, target: T.target }), [
        ["role", { kind: "text", value: "acted-on" }],
        ["target", { kind: "entity", name: utf8("r/2") }],
      ]);
      assert.ok(r2KeyVal.ok);
      const r2KeyHex = hex(encodeValue(r2KeyVal.value).bytes);
      const r2EmptyMissSources: string[] = [];
      for (let i = 0; i < basisRequests(basis); i += 1) {
        const br = basisRequest(basis, i);
        assert.notEqual(br.index, "all", "keyed export must never request the all index");
        assert.equal(br.response.form, "rows");
        assert.ok(br.issuers.length > 0 && br.issuers.every((iss) => iss.spoke));
        if (br.index === "incoming") {
          const kHex = hex(encodeValue(br.key).bytes);
          const set = reqByKey.get(kHex) ?? new Set<string>();
          set.add(br.name); reqByKey.set(kHex, set);
          if (kHex === r2KeyHex && setSize(br.response.rows) === 0) r2EmptyMissSources.push(br.name);
        }
      }
      assert.deepEqual(r2EmptyMissSources.sort(), ["c1", "c2"], "export must carry complete empty-set incoming coverage for (acted-on, r/2) in both containers");
      // Both c1 and c2 must have covered incoming requests (for op/1, r/1, r/2, i/1, res1.ref, res2.ref).
      assert.ok(reqByKey.size >= 4);
      for (const sources of reqByKey.values()) {
        assert.deepEqual([...sources].sort(), ["c1", "c2"], "every incoming key must be covered in both containers");
      }

      // Dropping one coverage assertion (receipt/observation) from the export causes verify to refuse.
      const receiptIdx = inspected.members.findIndex((m) => m.outcome.kind === "body" && m.outcome.body.pointers[0]?.role.startsWith("rhizomatic."));
      assert.ok(receiptIdx >= 0, "expected at least one coverage assertion in export");
      const strippedPath = join(dir, "stripped.cbor");
      writeFileSync(strippedPath, encodeFile(rawMembers.members.filter((_, idx) => idx !== receiptIdx)).bytes);
      const badVer = cli(["verify", "--config", verifyCfg, "--file", strippedPath], dir);
      assert.notEqual(badVer.status, 0);

      // Adding a matching acted-on body for r/2 changes the match-absent answer, and compare reports the removed verdict!
      const act2 = signed([entPtr("action", "a/2"), entPtr("acted-on", "r/2")]);
      importPack(dir, cfgPath, "c2", "c2-r2", act2.items);
      const exp2 = join(dir, "k-r2.cbor");
      const kRun2 = cliJson(["run", "--config", cfgPath, "--program", kCbor, "--input", kIn, "--export", exp2], dir);
      assert.deepEqual((kRun2.json.result as { answer: { verdicts: unknown[] } }).answer.verdicts, []);
      const cmp = cliJson(["compare", "--config", verifyCfg, "--before", exp1, "--after", exp2, "--verdict", "verdicts", "--support", "support"], dir);
      assert.deepEqual((cmp.json.changes as { removedVerdicts: unknown[] }).removedVerdicts, [
        { question: { kind: "entity", name: hex(utf8("r/2")), text: "r/2" }, verdict: "unacted" },
      ]);

      // Empty fixed key (op/empty): results=[], actions=[], items=[], reviews=[], and match absent over param op reports op/empty!
      const emptyAbsSpec: ProgramSpec = {
        parameters: [{ name: "op", kind: "value", type: T.entity }],
        records: [{ name: "results", from: "s", head: "result", signed: true, key: { role: "operation", target: { param: "op" } }, fields: { op: ["operation", "entity"] } }],
        instructions: [
          { name: "asked", ...Op.values(T.record({ op: T.entity }), [E.record({ op: E.param("op") })]) },
          { name: "missing_op", ...Op.match(rel("asked", "rows"), rel("results", "rows"), E.field(E.row, "op"), E.field(E.row, "op"), "absent") },
        ],
        outputs: [{ name: "missing_op", type: T.set(T.record({ op: T.entity })), relation: rel("missing_op", "rows") }],
      };
      const empCbor = join(dir, "emp.cbor"), empExp = join(dir, "emp-exp.cbor");
      cliJson(["author", "--spec", writeJson(join(dir, "emp.json"), emptyAbsSpec), "--out", empCbor], dir);
      const empIn = writeJson(join(dir, "emp-in.json"), {
        arguments: { op: { kind: "entity", text: "op/empty" } }, slots: { s: ["c1", "c2"] }, answers: ["missing_op"],
      });
      const empRun1 = cliJson(["run", "--config", cfgPath, "--program", empCbor, "--input", empIn, "--export", empExp], dir);
      assert.deepEqual((empRun1.json.result as { answer: { missing_op: unknown[] } }).answer.missing_op, [
        { op: { kind: "entity", name: hex(utf8("op/empty")), text: "op/empty" } },
      ]);
      assert.equal(cliJson(["verify", "--config", verifyCfg, "--file", empExp], dir).json.verified, true);
      // Empty chain run on op/empty also succeeds cleanly with zero rows.
      const kRunEmpty = cliJson(["run", "--config", cfgPath, "--program", kCbor, "--input", writeJson(join(dir, "k-emp.json"), {
        arguments: { op: { kind: "entity", text: "op/empty" } }, slots: { s: ["c1", "c2"] }, answers: ["verdicts", "items", "reviews"], candidates: ["support"],
      })], dir);
      assert.deepEqual((kRunEmpty.json.result as { answer: { verdicts: unknown[]; items: unknown[]; reviews: unknown[] } }).answer, { verdicts: [], items: [], reviews: [] });
      // Adding a result for op/empty flips the fixed-key absence answer to [].
      importPack(dir, cfgPath, "c1", "c1-emp", signed([entPtr("result", "r/emp"), entPtr("operation", "op/empty")]).items);
      const empRun2 = cliJson(["run", "--config", cfgPath, "--program", empCbor, "--input", empIn], dir);
      assert.deepEqual((empRun2.json.result as { answer: { missing_op: unknown[] } }).answer.missing_op, []);
    });
  });
});

describe("Limit usage: keyed run stays well below batch scan on a store with 250 non-matching bodies", () => {
  test("keyed uses fewer keyColumns, candidates, runNodes, steps, suppliedOctets and outputOctets than scan", () => {
    withDir((dir) => {
      const { authorA, issuer, observer, containers, cfgPath } = makeWorkspace(dir);
      const items: Uint8Array[] = [];
      for (let i = 0; i < 250; i += 1) {
        const b = mkBody(authorA.key, [entPtr("result", `r/bg-${i}`), entPtr("operation", `op/bg-${i}`), numPtr("score", BigInt(i))]);
        items.push(b.bytes, mkProof(b.bytes, authorA.seed));
      }
      for (let i = 0; i < 2; i += 1) {
        const b = mkBody(authorA.key, [entPtr("result", `r/hit-${i}`), entPtr("operation", "op/target"), numPtr("score", BigInt(1000 + i))]);
        items.push(b.bytes, mkProof(b.bytes, authorA.seed));
      }
      importPack(dir, cfgPath, "c1", "bulk", items);

      const rowT = T.record({ op: T.entity, ref: T.ref, result: T.entity, score: T.number });
      const keyedSpec: ProgramSpec = {
        parameters: [{ name: "op", kind: "value", type: T.entity }],
        records: [{ name: "results", from: "s", head: "result", signed: true, key: { role: "operation", target: { param: "op" } },
          fields: { op: ["operation", "entity"], result: ["result", "entity"], score: ["score", "number"] } }],
        outputs: [{ name: "results", type: T.set(rowT), relation: rel("results", "rows") }],
      };
      const scanSpec: ProgramSpec = {
        parameters: [{ name: "op", kind: "value", type: T.entity }],
        records: [{ name: "results_all", from: "s", head: "result", signed: true,
          fields: { op: ["operation", "entity"], result: ["result", "entity"], score: ["score", "number"] } }],
        instructions: [{ name: "results", ...Op.where(rel("results_all", "rows"), E.eq(E.field(E.row, "op"), E.param("op"))) }],
        outputs: [{ name: "results", type: T.set(rowT), relation: rel("results", "rows") }],
      };
      const eKeyed = encodeProgram(keyedSpec), eScan = encodeProgram(scanSpec);
      assert.ok(eKeyed.ok && eScan.ok);
      const selK = selectPublications(eKeyed.pin, () => [eKeyed.bytes], []), selS = selectPublications(eScan.pin, () => [eScan.bytes], []);
      assert.ok(selK.ok && selS.ok);
      const opVal = parseValue(T.entity, { kind: "entity", text: "op/target" });
      assert.ok(opVal.ok);
      const emptyCtx = makeValue(T.record(), []);
      assert.ok(emptyCtx.ok);

      const store = localStore(join(dir, "store.sqlite"));
      try {
        const cid = { source: utf8(containers.c1.source), boundary: Uint8Array.from(Buffer.from(containers.c1.boundary, "hex")) };
        const rev = store.head(cid)!;
        const trust = { authority: utf8("reader"), choice: Uint8Array.of(1), accepted: [{ issuer: issuer.key, observer: observer.key }] };
        const col = storeColumn(store, { name: "c1", source: cid.source, revision: rev.revision, boundary: cid.boundary, trust }, { issuer: issuer.signer, observer: observer.signer });
        const runK = runReplay(selK.selection, [["op", opVal.value]], ["results"], [], "replay", false, null, [col], [["s", [0]]], [], () => true, emptyCtx.value);
        const runS = runReplay(selS.selection, [["op", opVal.value]], ["results"], [], "replay", true, null, [col], [["s", [0]]], [], () => true, emptyCtx.value);
        assert.ok(runK.outcome.ok && runS.outcome.ok);
        const byName = (r: object) => Object.fromEntries(ExecutionLimit.usage(r).map((u) => [u.name, u.used]));
        const uK = byName(runK), uS = byName(runS);
        for (const metric of ["keyColumns", "candidates", "runNodes", "steps", "suppliedOctets", "outputOctets"] as const) {
          assert.ok(uK[metric]! < uS[metric]!, `expected keyed ${metric} (${uK[metric]}) < scan (${uS[metric]})`);
        }
        // Keyed touches O(matches), not O(252): keyColumns and candidates are >10x smaller than scan.
        assert.ok(uK.keyColumns! * 10 < uS.keyColumns!, `keyed keyColumns=${uK.keyColumns}, scan=${uS.keyColumns}`);
        assert.ok(uK.candidates! * 10 < uS.candidates!, `keyed candidates=${uK.candidates}, scan=${uS.candidates}`);
      } finally { store.close(); }

      // Also exercise CLI usage reporting with a tight keyColumns limit: scan crosses >50% and prints usage line, keyed stays quiet!
      const tightCfg = writeJson(join(dir, "tight.json"), {
        store: "./store.sqlite", keys: "./keys.json", containers: { c1: { source: "c1", boundary: "01" } },
        trust: { authority: "reader", choice: "01", accepted: [{ issuer: hex(issuer.key), observer: hex(observer.key) }] },
        limits: { keyColumns: 1500 },
      });
      const kCbor = join(dir, "k.cbor"), sCbor = join(dir, "s.cbor");
      cliJson(["author", "--spec", writeJson(join(dir, "k.json"), keyedSpec), "--out", kCbor], dir);
      cliJson(["author", "--spec", writeJson(join(dir, "s.json"), scanSpec), "--out", sCbor], dir);
      const kRes = cliJson(["run", "--config", tightCfg, "--program", kCbor, "--input", writeJson(join(dir, "ki.json"), {
        arguments: { op: { kind: "entity", text: "op/target" } }, slots: { s: ["c1"] }, answers: ["results"],
      })], dir);
      const sRes = cliJson(["run", "--config", tightCfg, "--program", sCbor, "--input", writeJson(join(dir, "si.json"), {
        arguments: { op: { kind: "entity", text: "op/target" } }, slots: { s: ["c1"] }, answers: ["results"], batch: true,
      })], dir);
      assert.deepEqual(kRes.json.result, sRes.json.result);
      assert.match(sRes.stderr, /limit usage \(>50%\):.*keyColumns \d+\/1500/);
      assert.doesNotMatch(kRes.stderr, /limit usage \(>50%\):/);
    });
  });
});

describe("Validation refusals, slot mode rules, collisions, byte-identity, and docs", () => {
  test("refuses malformed keys, unknown role forms, bad params, later/missing from, cycles, missing fields, and name collisions using why helpers", () => {
    const cases: readonly [string, unknown, RegExp][] = [
      ["non-object key", { records: [{ name: "r", from: "s", head: "h", key: "bad", fields: {} }], outputs: [] }, /^records\[0\]\.key: must be an object/],
      ["null key", { records: [{ name: "r", from: "s", head: "h", key: null, fields: {} }], outputs: [] }, /^records\[0\]\.key: must be an object/],
      ["unknown key field", { records: [{ name: "r", from: "s", head: "h", key: { role: "k", target: { kind: "text", value: "x" }, extra: 1 }, fields: {} }], outputs: [] }, /records\[0\]\.key\.extra: unknown field "extra"/],
      ["empty role", { records: [{ name: "r", from: "s", head: "h", key: { role: "", target: { kind: "text", value: "x" } }, fields: {} }], outputs: [] }, /records\[0\]\.key\.role: must be a nonempty string/],
      ["object role form", { records: [{ name: "r", from: "s", head: "h", key: { role: { param: "r" }, target: { kind: "text", value: "x" } }, fields: {} }], outputs: [] }, /records\[0\]\.key\.role: must be a nonempty string/],
      ["lone surrogate role", { records: [{ name: "r", from: "s", head: "h", key: { role: "\ud800", target: { kind: "text", value: "x" } }, fields: {} }], outputs: [] }, /records\[0\]\.key\.role: contains a lone surrogate/],
      ["non-object target", { records: [{ name: "r", from: "s", head: "h", key: { role: "k", target: "x" }, fields: {} }], outputs: [] }, /records\[0\]\.key\.target: must be an object/],
      ["wrong target spelling input", { records: [{ name: "r", from: "s", head: "h", key: { role: "k", target: { input: "op" } }, fields: {} }], outputs: [] }, /must be a typed target/],
      ["unknown scalar kind", { records: [{ name: "r", from: "s", head: "h", key: { role: "k", target: { kind: "bogus\u202e" } }, fields: {} }], outputs: [] }, /unknown scalar kind "bogus\\u202e"/],
      ["bad constant target payload", { records: [{ name: "r", from: "s", head: "h", key: { role: "k", target: { kind: "ref", address: "zz" } }, fields: {} }], outputs: [] }, /records\[0\]\.key\.target\.address:/],
      ["escaped unknown field in constant target", { records: [{ name: "r", from: "s", head: "h", key: { role: "k", target: { kind: "text", value: 5, "\u001b[31mX": 1 } }, fields: {} }], outputs: [] }, /records\[0\]\.key\.target\.\\u001b\[31mX: unknown field "\\u001b\[31mX"/],
      ["field kind differs from constant key kind", { records: [{ name: "r", from: "s", head: "h", key: { role: "tag", target: { kind: "entity", text: "k/1" } }, fields: { tag: ["tag", "text"] } }], outputs: [] }, /records\[0\]\.fields\.tag: field "tag" uses key role "tag" with kind "text", which differs from key target kind "entity"/],
      ["optional field kind differs from scalar param key kind", { parameters: [{ name: "k", kind: "value", type: T.entity }], records: [{ name: "r", from: "s", head: "h", key: { role: "tag", target: { param: "k" } }, fields: { tag: ["tag", "text", "optional"] } }], outputs: [] }, /records\[0\]\.fields\.tag: field "tag" uses key role "tag" with kind "text", which differs from key target kind "entity"/],
      ["field kind differs from chained from-field key kind", { records: [
        { name: "a", from: "s", head: "h1", fields: { x: ["x", "entity"] } },
        { name: "b", from: "s", head: "h2", key: { role: "tag", target: { from: "a", field: "x" } }, fields: { tag: ["tag", "number"] } },
      ], outputs: [] }, /records\[1\]\.fields\.tag: field "tag" uses key role "tag" with kind "number", which differs from key target kind "entity"/],
      ["head field kind differs from head-role key kind", { records: [{ name: "r", from: "s", head: "h", key: { role: "h", target: { kind: "entity", text: "e/1" } }, fields: { h: ["h", "text"] } }], outputs: [] }, /records\[0\]\.fields\.h: field "h" uses key role "h" with kind "text", which differs from key target kind "entity"/],
      ["unknown param", { records: [{ name: "r", from: "s", head: "h", key: { role: "k", target: { param: "missing\u202e" } }, fields: {} }], outputs: [] }, /unknown parameter "missing\\u202e"/],
      ["relation param", { parameters: [{ name: "p", kind: "relation", type: T.set(T.record()) }], records: [{ name: "r", from: "s", head: "h", key: { role: "k", target: { param: "p" } }, fields: {} }], outputs: [] }, /must have kind "value"/],
      ["non-scalar param type", { parameters: [{ name: "p", kind: "value", type: T.set(T.entity) }], records: [{ name: "r", from: "s", head: "h", key: { role: "k", target: { param: "p" } }, fields: {} }], outputs: [] }, /must have a scalar or "target" type/],
      ["param with extra key", { parameters: [{ name: "p", kind: "value", type: T.entity }], records: [{ name: "r", from: "s", head: "h", key: { role: "k", target: { param: "p", from: "a" } }, fields: {} }], outputs: [] }, /unknown field "from"/],
      ["missing from record", { records: [{ name: "r", from: "s", head: "h", key: { role: "k", target: { from: "nope", field: "ref" } }, fields: {} }], outputs: [] }, /unknown record "nope"/],
      ["later from record", { records: [
        { name: "a", from: "s", head: "h", key: { role: "k", target: { from: "b", field: "ref" } }, fields: {} },
        { name: "b", from: "s", head: "h", fields: {} },
      ], outputs: [] }, /record "b" is declared later at records\[1\]/],
      ["self cycle", { records: [
        { name: "a", from: "s", head: "h", key: { role: "k", target: { from: "a", field: "ref" } }, fields: {} },
      ], outputs: [] }, /cyclic key reference: "a" -> "a"/],
      ["two-node cycle", { records: [
        { name: "a", from: "s", head: "h", key: { role: "k", target: { from: "b", field: "ref" } }, fields: {} },
        { name: "b", from: "s", head: "h", key: { role: "k", target: { from: "a", field: "ref" } }, fields: {} },
      ], outputs: [] }, /cyclic key reference: "a" -> "b" -> "a"/],
      ["three-node cycle", { records: [
        { name: "a", from: "s", head: "h", key: { role: "k", target: { from: "b", field: "ref" } }, fields: {} },
        { name: "b", from: "s", head: "h", key: { role: "k", target: { from: "c", field: "ref" } }, fields: {} },
        { name: "c", from: "s", head: "h", key: { role: "k", target: { from: "a", field: "ref" } }, fields: {} },
      ], outputs: [] }, /cyclic key reference: "a" -> "b" -> "c" -> "a"/],
      ["missing field on earlier record", { records: [
        { name: "a", from: "s", head: "h", fields: { x: ["x", "entity"] } },
        { name: "b", from: "s", head: "h", key: { role: "k", target: { from: "a", field: "nope" } }, fields: {} },
      ], outputs: [] }, /record "a" has no field "nope"/],
      ["collision with _keys", {
        records: [{ name: "r", from: "s", head: "h", key: { role: "k", target: { kind: "text", value: "x" } }, fields: {} }],
        instructions: [{ name: "r_keys", op: "values", type: T.record(), rows: [] }], outputs: [],
      }, /r_keys/],
      ["collision with _in", {
        records: [{ name: "r", from: "s", head: "h", key: { role: "k", target: { kind: "text", value: "x" } }, fields: {} }],
        instructions: [{ name: "r_in", op: "values", type: T.record(), rows: [] }], outputs: [],
      }, /r_in/],
      ["collision with _bodies", {
        records: [{ name: "r", from: "s", head: "h", signed: true, key: { role: "k", target: { kind: "text", value: "x" } }, fields: {} }],
        instructions: [{ name: "r_bodies", op: "values", type: T.record(), rows: [] }], outputs: [],
      }, /r_bodies/],
      ["collision with _f_op_k", {
        records: [{ name: "r", from: "s", head: "h", key: { role: "k", target: { kind: "text", value: "x" } }, fields: { op: ["k", "text"] } }],
        instructions: [{ name: "r_f_op_k", op: "values", type: T.record(), rows: [] }], outputs: [],
      }, /r_f_op_k/],
    ];
    for (const [label, spec, pat] of cases) {
      const r = expandProgram(spec);
      assert.equal(r.ok, false, `expected refusal for ${label}`);
      assert.match(r.reason, pat, label);
      assert.equal(r.reason.includes("\u001b"), false, `${label}: raw ESC must not appear in reason`);
    }

    // Also verify raw ESC in unknown field of a target literal is escaped in encodeProgram directly.
    const escLit = encodeProgram({
      instructions: [{ name: "v", op: "values", type: T.record({ t: T.target }), rows: [E.record({ t: ["literal", T.target, { kind: "text", value: "a", "\u001b[31mX": 1 } as never] })] }],
      outputs: [{ name: "out", type: T.set(T.record({ t: T.target })), relation: rel("v", "rows") }],
    });
    assert.equal(escLit.ok, false);
    assert.equal(escLit.reason.includes("\u001b"), false);
    assert.match(escLit.reason, /unknown field "\\u001b\[31mX"/);

    // Slot mode upgrade: keyed record first + unkeyed record second on omitted slot upgrades slot to "batch".
    const mixed = expandProgram({
      records: [
        { name: "a", from: "s", head: "h1", key: { role: "k", target: { kind: "text", value: "v" } }, fields: {} },
        { name: "b", from: "s", head: "h2", fields: {} },
      ],
      outputs: [{ name: "out", type: T.set(T.record({ ref: T.ref })), relation: rel("a", "rows") }],
    });
    assert.ok(mixed.ok);
    assert.deepEqual(mixed.spec.slots, [{ name: "s", mode: "batch" }]);

    // Target-typed parameter works directly (without inject) and allows a field sharing key.role (kind checked at run time).
    const tgtParam = encodeProgram({
      parameters: [{ name: "t", kind: "value", type: T.target }],
      records: [{ name: "r", from: "s", head: "h", key: { role: "k", target: { param: "t" } }, fields: { k: ["k", "text"] } }],
      outputs: [{ name: "out", type: T.set(T.record({ k: T.text, ref: T.ref })), relation: rel("r", "rows") }],
    });
    assert.equal(tgtParam.ok, true, tgtParam.ok ? "" : tgtParam.reason);

    // Unkeyed record pin stays byte-identical to origin/alg2.
    const unkeyed = encodeProgram({
      records: [{ name: "result", from: "lab", head: "experiment", header: ["author"],
        fields: { experiment: ["experiment", "entity"], metric: ["metric", "text"], value: ["value", "number"] } }],
      outputs: [{ name: "results", type: T.set(T.record({ author: T.key, experiment: T.entity, metric: T.text, ref: T.ref, value: T.number })), relation: rel("result", "rows") }],
    });
    assert.ok(unkeyed.ok);
    assert.equal(hex(unkeyed.pin), "965a0de4e80a1964a524d1c3bfff4b73512c559dcf4e05a10a8f0e502ffb7b83");

    // Docs and authorReference checks.
    const ref = authorReference();
    assert.ok("key" in ref.records.entry);
    assert.match(ref.records.semantics, /incoming/);
    assert.match(ref.records.semantics, /proves absence only for the queried/);
    assert.match(ref.records.reservedNames, /<name>_keys/);
    const alg2 = readFileSync(join(ROOT, "ALG2.md"), "utf8");
    assert.match(alg2, /"key": \{ "role": "<role>", "target": <target> \}/);
    assert.match(alg2, /proves absence only for the queried `\(role, target\)` keys/);
    assert.match(alg2, /spec\/alg2\/04-coverage\.md` §4/);
  });
});
