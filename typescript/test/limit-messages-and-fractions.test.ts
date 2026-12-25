// Tests for limit refusal diagnostics, usage warnings, fraction reduction, and draft error messages.

import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { decodeAssertion, encodeAssertion, GENERATION, PROFILE, type Target } from "../src/assertion.ts";
import { authorReference, E, encodeProgram, importFrom, Op, parseTarget, parseValue, rel, T, type ProgramSpec } from "../src/author.ts";
import { runCli } from "../src/cli.ts";
import { encodeFile } from "../src/file.ts";
import { DEFAULT_LIMITS, type Limits } from "../src/limits.ts";
import { formatLimitsTable, LIMIT_COUNTS, type LimitKey } from "../src/internal/budget.ts";
import { Writer } from "../src/internal/restricted.ts";
import { inspectValue } from "../src/value.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const utf8 = (s: string) => new TextEncoder().encode(s);

function withDir<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "rhiz-limfrac-"));
  try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
const writeJson = (p: string, data: unknown): string => { writeFileSync(p, `${JSON.stringify(data, null, 2)}\n`); return p; };

function captureCli(argv: readonly string[], limits?: Limits): { readonly status: number; readonly stdout: string; readonly stderr: string } {
  let stdout = "", stderr = "";
  const origOut = process.stdout.write.bind(process.stdout), origErr = process.stderr.write.bind(process.stderr);
  process.stdout.write = ((chunk: string | Uint8Array) => { stdout += typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8"); return true; }) as typeof process.stdout.write;
  process.stderr.write = ((chunk: string | Uint8Array) => { stderr += typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8"); return true; }) as typeof process.stderr.write;
  try {
    const status = runCli(argv, limits);
    return { status, stdout, stderr };
  } finally {
    process.stdout.write = origOut;
    process.stderr.write = origErr;
  }
}

function cliOk(argv: readonly string[], limits?: Limits) {
  const r = captureCli(argv, limits);
  assert.equal(r.status, 0, `expected exit 0 for ${argv.join(" ")}, got ${r.status}\nstderr: ${r.stderr}\nstdout: ${r.stdout}`);
  return { json: JSON.parse(r.stdout) as Record<string, unknown>, stdout: r.stdout, stderr: r.stderr };
}

function initWorkspace(dir: string) {
  const keysPath = join(dir, "keys.json");
  const { json: keyOut } = cliOk(["keys", "--out", keysPath]);
  const pub = keyOut.publicKeys as { author: string; issuer: string; observer: string };
  const trust = { authority: "reader", choice: "01", accepted: [{ issuer: pub.issuer, observer: pub.observer }] };
  const cfgPath = writeJson(join(dir, "config.json"), {
    store: "./store.sqlite", keys: "./keys.json",
    containers: { data: { source: "data", boundary: "01" } },
    trust,
  });
  return { keysPath, pub, trust, cfgPath };
}

function checkLimitMsg(stderr: string, name: LimitKey, limit: number, minReached: number, placePattern?: RegExp) {
  assert.match(stderr, new RegExp(`interrupted \\(limit\\): limit ${name} exceeded`));
  assert.match(stderr, new RegExp(`limit ${limit};`));
  const m = stderr.match(/reached ([0-9]+)/);
  assert.notEqual(m, null, `expected reached count in: ${stderr}`);
  assert.ok(BigInt(m![1]!) >= BigInt(minReached) && BigInt(m![1]!) > BigInt(limit), `expected reached > ${limit} and >= ${minReached}, got ${m![1]} in: ${stderr}`);
  assert.ok(stderr.includes(LIMIT_COUNTS[name]), `expected phrase "${LIMIT_COUNTS[name]}" in: ${stderr}`);
  if (placePattern !== undefined) assert.match(stderr, placePattern);
}

/** Builds a raw canonical chapter 02 assertion CBOR body carrying an unreduced fraction (n, d). */
function rawUnreducedAssertion(author: Uint8Array, n: bigint, d: bigint): Uint8Array {
  const w = new Writer();
  w.head(4, 8).text("rhizomatic.assertion").head(0, GENERATION).text(PROFILE).bstr(author)
    .simple(0xf6).simple(0xf6).simple(0xf6)
    .head(4, 1).head(4, 3).text("ratio").head(4, 3).head(0, 1).integer(n).integer(d).simple(0xf6);
  return w.finish();
}

describe("Item 1: limit refusals, shared callee budget, usage line, and docs", () => {
  test("four different limits (keyColumns, runNodes, steps, arithmetic) report name, value, amount, phrase, and place", () => {
    withDir((dir) => {
      const { cfgPath } = initWorkspace(dir);
      const draftPath = writeJson(join(dir, "d.json"), [
        { author: "author", pointers: [{ role: "k", target: { kind: "text", value: "a" }, context: null }] },
        { author: "author", pointers: [{ role: "k", target: { kind: "text", value: "b" }, context: null }] },
        { author: "author", pointers: [{ role: "k", target: { kind: "text", value: "c" }, context: null }] },
      ]);
      cliOk(["import", "--config", cfgPath, "--container", "data", "--draft", draftPath]);

      const keyRow = T.record({ role: T.text, target: T.target });
      const refRow = T.record({ ref: T.ref });
      const readProgSpec: ProgramSpec = {
        parameters: [{ name: "ks", kind: "relation", type: T.set(keyRow) }],
        slots: [{ name: "s", mode: "indexed" }],
        instructions: [
          { name: "fetch", ...Op.read("s", "incoming", rel("ks")) },
          { name: "proj", ...Op.project(rel("fetch", "rows"), E.record({ ref: E.field(E.field(E.row, "value"), "ref") })) },
          { name: "filt", ...Op.where(rel("proj", "rows"), E.eq(E.literal(T.number, 1), E.literal(T.number, 1))) },
        ],
        outputs: [{ name: "out", type: T.set(refRow), relation: rel("filt", "rows") }],
      };
      const progPath = join(dir, "read.cbor");
      const enc = encodeProgram(readProgSpec);
      assert.ok(enc.ok);
      writeFileSync(progPath, enc.bytes);
      const inPath = writeJson(join(dir, "in.json"), {
        arguments: { ks: [
          { role: "k", target: { kind: "text", value: "a" } },
          { role: "k", target: { kind: "text", value: "b" } },
          { role: "k", target: { kind: "text", value: "c" } },
        ] },
        slots: { s: ["data"] }, answers: ["out"],
      });

      // 1. keyColumns (3 keys x 1 column > limit 2)
      const rKC = captureCli(["run", "--config", cfgPath, "--program", progPath, "--input", inPath], { keyColumns: 2 });
      assert.equal(rKC.status, 2);
      assert.equal(rKC.stdout, "");
      checkLimitMsg(rKC.stderr, "keyColumns", 2, 3, /at root instruction "fetch"/);

      // 2. runNodes (instruction charges 64 runNodes each; limit 160 stops inside run)
      const rRN = captureCli(["run", "--config", cfgPath, "--program", progPath, "--input", inPath], { runNodes: 160 });
      assert.equal(rRN.status, 2);
      assert.equal(rRN.stdout, "");
      checkLimitMsg(rRN.stderr, "runNodes", 160, 161, /at root instruction "(fetch|proj|filt)"/);

      // 3. steps (small step budget stops inside run)
      const rSt = captureCli(["run", "--config", cfgPath, "--program", progPath, "--input", inPath], { steps: 100 });
      assert.equal(rSt.status, 2);
      assert.equal(rSt.stdout, "");
      checkLimitMsg(rSt.stderr, "steps", 100, 101, /at root/);

      // 4. arithmetic (squaring a 26-octet integer inside a where instruction costs 26*26 = 676 > 100)
      const big = (1n << 200n).toString();
      const arithSpec: ProgramSpec = {
        parameters: [{ name: "xs", kind: "relation", type: T.set(T.record({ n: T.number })) }],
        instructions: [
          { name: "cmp", ...Op.where(rel("xs"), E.gt(E.mul(E.field(E.row, "n"), E.field(E.row, "n")), E.literal(T.number, 0))) },
        ],
        outputs: [{ name: "out", type: T.set(T.record({ n: T.number })), relation: rel("cmp", "rows") }],
      };
      const arithPath = join(dir, "arith.cbor");
      const encA = encodeProgram(arithSpec);
      assert.ok(encA.ok);
      writeFileSync(arithPath, encA.bytes);
      const arithIn = writeJson(join(dir, "arith-in.json"), {
        arguments: { xs: [{ n: big }] }, slots: {}, answers: ["out"],
      });
      const rAr = captureCli(["run", "--config", cfgPath, "--program", arithPath, "--input", arithIn], { arithmetic: 100 });
      assert.equal(rAr.status, 2);
      assert.equal(rAr.stdout, "");
      checkLimitMsg(rAr.stderr, "arithmetic", 100, 676, /at root instruction "cmp"/);
    });
  });

  test("calling program hits keyColumns and runNodes only through its callees and reports explain-style call path", () => {
    withDir((dir) => {
      const { cfgPath } = initWorkspace(dir);
      cliOk(["import", "--config", cfgPath, "--container", "data", "--draft", writeJson(join(dir, "d.json"), [
        { author: "author", pointers: [{ role: "k", target: { kind: "text", value: "a" }, context: null }] },
        { author: "author", pointers: [{ role: "k", target: { kind: "text", value: "b" }, context: null }] },
      ])]);

      const keyRow = T.record({ role: T.text, target: T.target });
      const refRow = T.record({ ref: T.ref });
      const childSpec: ProgramSpec = {
        parameters: [{ name: "ks", kind: "relation", type: T.set(keyRow) }],
        slots: [{ name: "s", mode: "indexed" }],
        instructions: [
          { name: "fetch", ...Op.read("s", "incoming", rel("ks")) },
          { name: "proj", ...Op.project(rel("fetch", "rows"), E.record({ ref: E.field(E.field(E.row, "value"), "ref") })) },
        ],
        outputs: [{ name: "out", type: T.set(refRow), relation: rel("proj", "rows") }],
      };
      const childEnc = encodeProgram(childSpec);
      assert.ok(childEnc.ok);
      const childPath = join(dir, "child.cbor");
      writeFileSync(childPath, childEnc.bytes);

      const parentSpec: ProgramSpec = {
        parameters: [{ name: "ks", kind: "relation", type: T.set(keyRow) }],
        slots: [{ name: "s", mode: "indexed" }],
        imports: [importFrom("helper", childEnc.bytes)],
        instructions: [
          { name: "first", ...Op.call("helper", [{ name: "ks", kind: "relation", argument: rel("ks") }], [["s", "s"]], ["out"]) },
          { name: "second", ...Op.call("helper", [{ name: "ks", kind: "relation", argument: rel("ks") }], [["s", "s"]], ["out"]) },
          { name: "both", ...Op.union(rel("first", "out"), rel("second", "out")) },
        ],
        outputs: [{ name: "out", type: T.set(refRow), relation: rel("both", "rows") }],
      };
      const parentEnc = encodeProgram(parentSpec);
      assert.ok(parentEnc.ok);
      const parentPath = join(dir, "parent.cbor");
      writeFileSync(parentPath, parentEnc.bytes);

      const keys = [{ role: "k", target: { kind: "text", value: "a" } }, { role: "k", target: { kind: "text", value: "b" } }];
      const childIn = writeJson(join(dir, "child-in.json"), { arguments: { ks: keys }, slots: { s: ["data"] }, answers: ["out"] });
      const parentIn = writeJson(join(dir, "parent-in.json"), {
        imports: ["./child.cbor"], arguments: { ks: keys }, slots: { s: ["data"] }, answers: ["out"],
      });

      // Child alone fits within keyColumns: 3 (uses 2), while parent calling child twice needs 4 and stops at root/second:helper instruction "fetch".
      cliOk(["run", "--config", cfgPath, "--program", childPath, "--input", childIn], { keyColumns: 3 });
      const overKC = captureCli(["run", "--config", cfgPath, "--program", parentPath, "--input", parentIn], { keyColumns: 3 });
      assert.equal(overKC.status, 2);
      checkLimitMsg(overKC.stderr, "keyColumns", 3, 4, /at root\/second:helper instruction "fetch"/);

      // Child alone fits within runNodes: 350, while parent calling child twice hits runNodes inside the second callee!
      cliOk(["run", "--config", cfgPath, "--program", childPath, "--input", childIn], { runNodes: 350 });
      const overRN = captureCli(["run", "--config", cfgPath, "--program", parentPath, "--input", parentIn], { runNodes: 350 });
      assert.equal(overRN.status, 2);
      checkLimitMsg(overRN.stderr, "runNodes", 350, 351, /at root\/second:helper instruction "(fetch|proj)"/);
    });
  });

  test("control and bidi characters in instruction and import names are escaped in limit refusal output", () => {
    withDir((dir) => {
      const { cfgPath } = initWorkspace(dir);
      const childEnc = encodeProgram({
        parameters: [{ name: "xs", kind: "relation", type: T.set(T.record({ n: T.number })) }],
        instructions: [{ name: "bad\u202e\nins", ...Op.where(rel("xs"), E.literal(T.bool, true)) }],
        outputs: [{ name: "out", type: T.set(T.record({ n: T.number })), relation: rel("bad\u202e\nins", "rows") }],
      });
      assert.ok(childEnc.ok);
      writeFileSync(join(dir, "bidi-child.cbor"), childEnc.bytes);
      const parentEnc = encodeProgram({
        parameters: [{ name: "xs", kind: "relation", type: T.set(T.record({ n: T.number })) }],
        imports: [importFrom("imp\u202e", childEnc.bytes)],
        instructions: [{ name: "call\n1", ...Op.call("imp\u202e", [{ name: "xs", kind: "relation", argument: rel("xs") }], [], ["out"]) }],
        outputs: [{ name: "out", type: T.set(T.record({ n: T.number })), relation: rel("call\n1", "out") }],
      });
      assert.ok(parentEnc.ok);
      const pPath = join(dir, "bidi-parent.cbor");
      writeFileSync(pPath, parentEnc.bytes);
      const inPath = writeJson(join(dir, "bidi-in.json"), {
        imports: ["./bidi-child.cbor"], arguments: { xs: [{ n: 1 }] }, slots: {}, answers: ["out"],
      });

      // Limit 128 passes selectPublications (~121) and parent's call instruction (64), then stops inside child's instruction!
      const res = captureCli(["run", "--config", cfgPath, "--program", pPath, "--input", inPath], { runNodes: 128 });
      assert.equal(res.status, 2);
      assert.ok(!res.stderr.includes("\u202e"), "raw bidi control char must not appear in stderr");
      assert.match(res.stderr, /at root\/call\\u000a1:imp\\u202e instruction "bad\\u202e\\u000ains"/);
    });
  });

  test("usage line appears strictly above half, does not appear at or below half, and stdout JSON is byte-identical", () => {
    withDir((dir) => {
      const { cfgPath } = initWorkspace(dir);
      cliOk(["import", "--config", cfgPath, "--container", "data", "--draft", writeJson(join(dir, "d.json"), [
        { author: "author", pointers: [{ role: "k", target: { kind: "text", value: "a" }, context: null }] },
        { author: "author", pointers: [{ role: "k", target: { kind: "text", value: "b" }, context: null }] },
      ])]);
      const keyRow = T.record({ role: T.text, target: T.target }), refRow = T.record({ ref: T.ref });
      const enc = encodeProgram({
        parameters: [{ name: "ks", kind: "relation", type: T.set(keyRow) }],
        slots: [{ name: "s", mode: "indexed" }],
        instructions: [
          { name: "fetch", ...Op.read("s", "incoming", rel("ks")) },
          { name: "proj", ...Op.project(rel("fetch", "rows"), E.record({ ref: E.field(E.field(E.row, "value"), "ref") })) },
        ],
        outputs: [{ name: "out", type: T.set(refRow), relation: rel("proj", "rows") }],
      });
      assert.ok(enc.ok);
      const progPath = join(dir, "p.cbor");
      writeFileSync(progPath, enc.bytes);
      const inPath = writeJson(join(dir, "in.json"), {
        arguments: { ks: [{ role: "k", target: { kind: "text", value: "a" } }, { role: "k", target: { kind: "text", value: "b" } }] },
        slots: { s: ["data"] }, answers: ["out"],
      });

      // Default limits: far below half -> no usage line.
      const base = cliOk(["run", "--config", cfgPath, "--program", progPath, "--input", inPath]);
      assert.doesNotMatch(base.stderr, /limit usage/);

      // keyColumns used = 2; limit = 4 is exactly half (2/4 = 50%) -> no usage line.
      const atHalf = cliOk(["run", "--config", cfgPath, "--program", progPath, "--input", inPath], { keyColumns: 4 });
      assert.doesNotMatch(atHalf.stderr, /limit usage/);
      assert.equal(atHalf.stdout, base.stdout);

      // keyColumns used = 2; limit = 3 is strictly above half (2/3 > 50%) -> one usage line naming keyColumns 2/3.
      const aboveHalf = cliOk(["run", "--config", cfgPath, "--program", progPath, "--input", inPath], { keyColumns: 3 });
      const usageLines = aboveHalf.stderr.split("\n").filter((l) => l.startsWith("limit usage"));
      assert.equal(usageLines.length, 1);
      assert.match(usageLines[0]!, /keyColumns 2\/3/);
      assert.equal(aboveHalf.stdout, base.stdout, "stdout JSON must be byte-identical with and without usage line");
    });
  });

  test("run --help and ALG2.md include the limits table from LIMIT_COUNTS and the shared-budget sentence", () => {
    const help = captureCli(["run", "--help"]);
    assert.equal(help.status, 0);
    assert.ok(help.stdout.includes(formatLimitsTable()), "run --help must include formatLimitsTable()");
    assert.match(help.stdout, /called programs share the budget of the run that calls them/i);

    const alg2 = readFileSync(join(ROOT, "ALG2.md"), "utf8");
    assert.match(alg2, /called programs share the budget of the run that calls them/i);
    for (const [k, def] of Object.entries(DEFAULT_LIMITS) as [LimitKey, number][]) {
      assert.ok(help.stdout.includes(k) && help.stdout.includes(String(def)) && help.stdout.includes(LIMIT_COUNTS[k]), `run --help missing ${k}`);
      assert.ok(alg2.includes(`\`${k}\``) && alg2.includes(`\`${def}\``) && alg2.includes(LIMIT_COUNTS[k]), `ALG2.md missing ${k}`);
    }
  });
});

describe("Item 2: fraction reduction on JSON input and named draft refusal messages", () => {
  test("18/1000 in object and string forms produces the same Ref and program bytes as 9/500; negative, zero, and denominator 0", () => {
    const author = new Uint8Array(32).fill(0x22);
    const refForTarget = (t: Target): string => {
      const enc = encodeAssertion({
        generation: GENERATION, profile: PROFILE, author, authored: null, lower: null, upper: null,
        pointers: [{ role: "ratio", target: t, context: null }],
      });
      assert.ok(enc.ok);
      return Buffer.from(enc.ref).toString("hex");
    };

    const pCanon = parseTarget({ kind: "number", numerator: 9, denominator: 500 });
    const pObjNum = parseTarget({ kind: "number", numerator: 18, denominator: 1000 });
    const pObjStr = parseTarget({ kind: "number", numerator: "18", denominator: "1000" });
    const pNegBoth = parseTarget({ kind: "number", numerator: -18, denominator: -1000 });
    const vStr = parseValue(T.number, "18/1000");
    const vStrNegBoth = parseValue(T.number, "-18/-1000");
    assert.ok(pCanon.ok && pObjNum.ok && pObjStr.ok && pNegBoth.ok && vStr.ok && vStrNegBoth.ok);
    const canonRef = refForTarget(pCanon.target);
    assert.equal(refForTarget(pObjNum.target), canonRef);
    assert.equal(refForTarget(pObjStr.target), canonRef);
    assert.equal(refForTarget(pNegBoth.target), canonRef);
    assert.equal(refForTarget(inspectValue(vStr.value).value as Target), canonRef);
    assert.equal(refForTarget(inspectValue(vStrNegBoth.value).value as Target), canonRef);

    // Negative numerators and negative denominators move sign to numerator (including coprime 1/-2 and -1/-2).
    const negCanon = parseTarget({ kind: "number", numerator: -9, denominator: 500 });
    const negNumObj = parseTarget({ kind: "number", numerator: -18, denominator: 1000 });
    const negDenObj = parseTarget({ kind: "number", numerator: 18, denominator: -1000 });
    const negNumStr = parseValue(T.number, "-18/1000");
    const negDenStr = parseValue(T.number, "18/-1000");
    const coprimeNegDen = parseTarget({ kind: "number", numerator: 1, denominator: -2 });
    const coprimeNegBoth = parseValue(T.number, "-1/-2");
    assert.ok(negCanon.ok && negNumObj.ok && negDenObj.ok && negNumStr.ok && negDenStr.ok && coprimeNegDen.ok && coprimeNegBoth.ok);
    const negRef = refForTarget(negCanon.target);
    assert.equal(refForTarget(negNumObj.target), negRef);
    assert.equal(refForTarget(negDenObj.target), negRef);
    assert.equal(refForTarget(inspectValue(negNumStr.value).value as Target), negRef);
    assert.equal(refForTarget(inspectValue(negDenStr.value).value as Target), negRef);
    assert.deepEqual(coprimeNegDen.target, { kind: "number", numerator: -1n, denominator: 2n });
    assert.deepEqual(inspectValue(coprimeNegBoth.value).value, { kind: "number", numerator: 1n, denominator: 2n });

    // Zero numerators reduce to 0/1 regardless of denominator sign or magnitude.
    const zeroCanon = parseTarget({ kind: "number", numerator: 0, denominator: 1 });
    assert.ok(zeroCanon.ok);
    const zeroRef = refForTarget(zeroCanon.target);
    for (const raw of [{ kind: "number", numerator: 0, denominator: 1000 }, { kind: "number", numerator: 0, denominator: -500 }]) {
      const r = parseTarget(raw);
      assert.ok(r.ok);
      assert.equal(refForTarget(r.target), zeroRef);
    }
    for (const raw of ["0/1000", "0/-500", "-0/1000"]) {
      const r = parseValue(T.number, raw);
      assert.ok(r.ok);
      assert.equal(refForTarget(inspectValue(r.value).value as Target), zeroRef);
    }

    // Denominator 0 refused with clear message in both object and string forms.
    for (const bad of [{ kind: "number", numerator: 18, denominator: 0 }, { kind: "number", numerator: 0, denominator: 0 }]) {
      const r = parseTarget(bad);
      assert.equal(r.ok, false);
      assert.match(r.reason, /denominator must not be 0/);
    }
    for (const bad of ["18/0", "0/0", "1/-0"]) {
      const r = parseValue(T.number, bad);
      assert.equal(r.ok, false);
      assert.match(r.reason, /denominator must not be 0/);
    }

    // Program descriptions reduce literals identically in object and string forms.
    const specFor = (lit: unknown): ProgramSpec => ({
      instructions: [{ name: "v", ...Op.values(T.record({ n: T.number }), [E.record({ n: ["literal", T.number, lit as never] })]) }],
      outputs: [{ name: "o", type: T.set(T.record({ n: T.number })), relation: rel("v", "rows") }],
    });
    const p1 = encodeProgram(specFor("9/500"));
    const p2 = encodeProgram(specFor("18/1000"));
    const p3 = encodeProgram(specFor({ kind: "number", numerator: 18, denominator: 1000 }));
    assert.ok(p1.ok && p2.ok && p3.ok);
    assert.equal(Buffer.compare(p1.bytes, p2.bytes), 0);
    assert.equal(Buffer.compare(p1.bytes, p3.bytes), 0);

    // End-to-end CLI: draft import reduces 18/1000 to same Ref as 9/500, --input accepts "18/1000", canonical --file rejects unreduced 18/1000.
    withDir((dir) => {
      const { cfgPath, pub } = initWorkspace(dir);
      const iUnred = cliOk(["import", "--config", cfgPath, "--container", "data", "--draft", writeJson(join(dir, "d1.json"), [
        { author: "author", pointers: [{ role: "ratio", target: { kind: "number", numerator: 18, denominator: 1000 }, context: null }] },
      ])]);
      const iCanon = cliOk(["import", "--config", cfgPath, "--container", "data", "--draft", writeJson(join(dir, "d2.json"), [
        { author: "author", pointers: [{ role: "ratio", target: { kind: "number", numerator: 9, denominator: 500 }, context: null }] },
      ])]);
      assert.deepEqual(iUnred.json.refs, iCanon.json.refs);
      assert.equal(iCanon.json.created, false);

      const qPath = join(dir, "q.cbor");
      const qEnc = encodeProgram({
        parameters: [{ name: "n", kind: "value", type: T.number }],
        instructions: [{ name: "v", ...Op.values(T.record({ x: T.number }), [E.record({ x: E.param("n") })]) }],
        outputs: [{ name: "out", type: T.set(T.record({ x: T.number })), relation: rel("v", "rows") }],
      });
      assert.ok(qEnc.ok);
      writeFileSync(qPath, qEnc.bytes);
      const rStr = cliOk(["run", "--config", cfgPath, "--program", qPath, "--input", writeJson(join(dir, "in-str.json"), {
        arguments: { n: "18/1000" }, slots: {}, answers: ["out"],
      })]);
      assert.deepEqual((rStr.json.result as { answer: { out: unknown[] } }).answer.out, [{ x: { kind: "number", numerator: "9", denominator: "500" } }]);

      // Canonical file with unreduced 18/1000 stays refused by both decodeAssertion and CLI import --file.
      const badBody = rawUnreducedAssertion(Uint8Array.from(Buffer.from(pub.author, "hex")), 18n, 1000n);
      assert.deepEqual(decodeAssertion(badBody), { ok: false, reason: "invalid-body" });
      const badFile = join(dir, "unreduced.cbor");
      writeFileSync(badFile, encodeFile([badBody]).bytes);
      const impFile = captureCli(["import", "--config", cfgPath, "--container", "data", "--file", badFile]);
      assert.notEqual(impFile.status, 0);
      assert.match(impFile.stderr, /member 0.*refused: invalid-body/);
    });
  });

  test("draft refusals name draft index, pointer index, and cause instead of bare invalid-body", () => {
    withDir((dir) => {
      const { cfgPath } = initWorkspace(dir);
      const okDraft = { author: "author", pointers: [{ role: "r", target: { kind: "text", value: "ok" }, context: null }] };
      const okPtr = { role: "r", target: { kind: "text", value: "ok" }, context: null };
      const cases: readonly [string, unknown[], RegExp][] = [
        ["empty pointers", [okDraft, { author: "author", pointers: [] }], /draft\[1\]\.pointers must be a nonempty array/],
        ["empty context", [okDraft, { author: "author", pointers: [okPtr, { role: "c", target: { kind: "entity", text: "e" }, context: "" }] }], /draft\[1\]\.pointers\[1\]\.context must be a nonempty string/],
        ["context on text target", [okDraft, { author: "author", pointers: [okPtr, { role: "c", target: { kind: "text", value: "v" }, context: "ctx" }] }], /draft\[1\]\.pointers\[1\]\.context is only allowed on entity, ref, or occurrence targets \(got text\)/],
        ["lone surrogate in role", [{ author: "author", pointers: [okPtr, { role: "\ud800", target: { kind: "text", value: "v" }, context: null }] }], /draft\[0\]\.pointers\[1\]\.role contains a lone surrogate/],
        ["lone surrogate in context", [{ author: "author", pointers: [okPtr, { role: "c", target: { kind: "entity", text: "e" }, context: "\udc00" }] }], /draft\[0\]\.pointers\[1\]\.context contains a lone surrogate/],
        ["wrong field for text kind", [okDraft, { author: "author", pointers: [okPtr, { role: "c", target: { kind: "text", name: "x" }, context: null }] }], /draft\[1\]\.pointers\[1\]\.target\.name: unknown field "name" for "text"/],
        ["wrong field for number kind", [okDraft, { author: "author", pointers: [okPtr, { role: "c", target: { kind: "number", value: 5 }, context: null }] }], /draft\[1\]\.pointers\[1\]\.target\.value: unknown field "value" for "number"/],
        ["empty role", [okDraft, { author: "author", pointers: [okPtr, { role: "", target: { kind: "text", value: "v" }, context: null }] }], /draft\[1\]\.pointers\[1\]\.role must be a nonempty string/],
        ["empty bytes media", [okDraft, { author: "author", pointers: [okPtr, { role: "c", target: { kind: "bytes", media: "", contents: "00" }, context: null }] }], /draft\[1\]\.pointers\[1\]\.target\.media: must be a nonempty string/],
        ["empty entity text", [okDraft, { author: "author", pointers: [okPtr, { role: "c", target: { kind: "entity", text: "" }, context: null }] }], /draft\[1\]\.pointers\[1\]\.target\.text: must be a nonempty string/],
        ["empty entity name", [okDraft, { author: "author", pointers: [okPtr, { role: "c", target: { kind: "entity", name: "" }, context: null }] }], /draft\[1\]\.pointers\[1\]\.target\.name: must be nonempty lowercase hex/],
      ];
      for (const [label, drafts, pat] of cases) {
        const res = captureCli(["import", "--config", cfgPath, "--container", "data", "--draft", writeJson(join(dir, `${label.replace(/\W+/g, "_")}.json`), drafts)]);
        assert.notEqual(res.status, 0, `${label}: expected refusal`);
        assert.match(res.stderr, pat, `${label}: unexpected stderr: ${res.stderr}`);
        assert.doesNotMatch(res.stderr, /invalid-body/, `${label}: must not fall through to bare invalid-body`);
      }

      // Contextual targets (entity, ref, occurrence) with nonempty context stay accepted.
      const z = "00".repeat(32);
      const validCtx = cliOk(["import", "--config", cfgPath, "--container", "data", "--draft", writeJson(join(dir, "valid-ctx.json"), [{
        author: "author",
        pointers: [
          { role: "e", target: { kind: "entity", text: "e1" }, context: "c1" },
          { role: "r", target: { kind: "ref", address: z }, context: "c2" },
          { role: "o", target: { kind: "occurrence", address: z, position: 0 }, context: "c3" },
        ],
      }])]);
      assert.equal(validCtx.json.rev, 1);
    });
  });

  test("ALG2.md, import --help, and authorReference document fraction reduction", () => {
    const alg2 = readFileSync(join(ROOT, "ALG2.md"), "utf8");
    const impHelp = captureCli(["import", "--help"]);
    assert.equal(impHelp.status, 0);
    const refNotes = authorReference().notes.values;
    for (const [label, text] of [["ALG2.md", alg2], ["import --help", impHelp.stdout], ["authorReference", refNotes]] as const) {
      assert.match(text, /reduced on the way in/i, `${label} must state fraction reduction`);
      assert.match(text, /18\/1000.*9\/500/, `${label} must include 18/1000 -> 9/500 example`);
    }
    assert.match(impHelp.stdout, /--file.*refused/i);
  });
});
