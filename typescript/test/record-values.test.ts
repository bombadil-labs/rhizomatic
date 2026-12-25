// Proof tests for typed scalar JSON output/input round-trip, duplicate record role refusal, and optional record fields.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { encodeAssertion, GENERATION, PROFILE, signAssertion, type Pointer } from "../src/assertion.ts";
import { authorReference, E, encodeProgram, expandProgram, Op, parseValue, Red, rel, T, type ProgramSpec } from "../src/author.ts";
import { formatTyped } from "../src/cli/offline.ts";
import { encodeFile } from "../src/file.ts";
import { ed25519Signer } from "../src/internal/ed25519.ts";
import { encodeValue, makeValue, type ValueInput, type ValueType } from "../src/value.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const CLI = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const utf8 = (s: string) => new TextEncoder().encode(s);
const hex = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.length).toString("hex");

function withDir<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "rhiz-recval-"));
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

function initWorkspace(dir: string) {
  const keysPath = join(dir, "keys.json");
  const { json: keyOut } = cliJson(["keys", "--out", keysPath], dir);
  const pub = keyOut.publicKeys as { author: string; issuer: string; observer: string };
  const trust = { authority: "reader", choice: "01", accepted: [{ issuer: pub.issuer, observer: pub.observer }] };
  const cfgPath = writeJson(join(dir, "config.json"), {
    store: "./store.sqlite", keys: "./keys.json",
    containers: { res: { source: "res", boundary: "01" } },
    trust,
  });
  const verifyCfg = writeJson(join(dir, "verify.json"), { trust });
  return { pub, cfgPath, verifyCfg };
}

describe("Item 1: typed scalar JSON output and input round-trip", () => {
  test("every scalar kind prints in its stated form, distinct kinds never collide, and every printed value round-trips through parseValue", () => {
    const refB = new Uint8Array(32).fill(0x38);
    const keyB = new Uint8Array(32).fill(0x38);
    const ent38 = Uint8Array.of(0x38); // clean UTF-8 "8"
    const entRaw = Uint8Array.of(0xe0, 0x01); // invalid UTF-8
    const entCtrl = utf8("a\nb");
    const samples: readonly [string, ValueType, ValueInput, unknown][] = [
      ["bool true", T.bool, { kind: "bool", value: true }, true],
      ["bool false", T.bool, { kind: "bool", value: false }, false],
      ["text 38", T.text, { kind: "text", value: "38" }, "38"],
      ["text 4/5", T.text, { kind: "text", value: "4/5" }, "4/5"],
      ["number safe int", T.number, { kind: "number", numerator: 38n, denominator: 1n }, 38],
      ["number max safe", T.number, { kind: "number", numerator: BigInt(Number.MAX_SAFE_INTEGER), denominator: 1n }, Number.MAX_SAFE_INTEGER],
      ["number min safe", T.number, { kind: "number", numerator: BigInt(Number.MIN_SAFE_INTEGER), denominator: 1n }, Number.MIN_SAFE_INTEGER],
      ["number above max safe", T.number, { kind: "number", numerator: BigInt(Number.MAX_SAFE_INTEGER) + 1n, denominator: 1n },
        { kind: "number", numerator: "9007199254740992", denominator: "1" }],
      ["number below min safe", T.number, { kind: "number", numerator: BigInt(Number.MIN_SAFE_INTEGER) - 1n, denominator: 1n },
        { kind: "number", numerator: "-9007199254740992", denominator: "1" }],
      ["number fraction", T.number, { kind: "number", numerator: -4n, denominator: 5n }, { kind: "number", numerator: "-4", denominator: "5" }],
      ["time", T.time, { kind: "time", microseconds: 38n }, { kind: "time", microseconds: "38" }],
      ["entity 0x38 clean", T.entity, { kind: "entity", name: ent38 }, { kind: "entity", name: "38", text: "8" }],
      ["entity utf8 38", T.entity, { kind: "entity", name: utf8("38") }, { kind: "entity", name: "3338", text: "38" }],
      ["entity raw", T.entity, { kind: "entity", name: entRaw }, { kind: "entity", name: "e001" }],
      ["entity control", T.entity, { kind: "entity", name: entCtrl }, { kind: "entity", name: "610a62" }],
      ["ref", T.ref, { kind: "ref", address: refB }, { kind: "ref", address: "38".repeat(32) }],
      ["key", T.key, { kind: "key", key: keyB }, { kind: "key", key: "38".repeat(32) }],
      ["bytes", T.bytes, { kind: "bytes", media: "text/plain", contents: Uint8Array.of(0x38) }, { kind: "bytes", media: "text/plain", contents: "38" }],
      ["external", T.external, { kind: "external", scheme: "https", locator: "example.test/x", version: "1" },
        { kind: "external", scheme: "https", locator: "example.test/x", version: "1" }],
      ["occurrence", T.occurrence, { kind: "occurrence", address: refB, position: 38n },
        { kind: "occurrence", address: "38".repeat(32), position: "38" }],
    ];

    for (const [label, ty, input, expected] of samples) {
      const formatted = formatTyped(ty, input);
      assert.deepEqual(formatted, expected, `formatTyped mismatch for ${label}`);
      const original = makeValue(ty, input);
      assert.equal(original.ok, true, label);
      const parsed = parseValue(ty, formatted);
      assert.equal(parsed.ok, true, `parseValue failed for ${label}: ${parsed.ok ? "" : parsed.reason}`);
      assert.equal(Buffer.compare(encodeValue(original.value).bytes, encodeValue(parsed.value).bytes), 0, `round-trip bytes differ for ${label}`);
    }

    // Text "38" and entity 0x38 (and number 38, time 38, ref/key/entity of 32x 0x38, text of 32x "38") all print differently.
    const collisions: readonly [ValueType, ValueInput][] = [
      [T.text, { kind: "text", value: "38" }],
      [T.entity, { kind: "entity", name: Uint8Array.of(0x38) }],
      [T.entity, { kind: "entity", name: utf8("38") }],
      [T.number, { kind: "number", numerator: 38n, denominator: 1n }],
      [T.time, { kind: "time", microseconds: 38n }],
      [T.text, { kind: "text", value: "38".repeat(32) }],
      [T.ref, { kind: "ref", address: refB }],
      [T.key, { kind: "key", key: keyB }],
      [T.entity, { kind: "entity", name: refB }],
      [T.text, { kind: "text", value: "true" }],
      [T.bool, { kind: "bool", value: true }],
      [T.text, { kind: "text", value: "4/5" }],
      [T.number, { kind: "number", numerator: 4n, denominator: 5n }],
    ];
    const rendered = collisions.map(([ty, v]) => JSON.stringify(formatTyped(ty, v)));
    assert.equal(new Set(rendered).size, collisions.length, "distinct scalar kinds must never print identically");

    // Wrong kind tag on object inputs is refused.
    for (const [ty, bad, wantKind] of [
      [T.number, { kind: "time", microseconds: "1" }, "number"],
      [T.time, { kind: "number", numerator: "1", denominator: "1" }, "time"],
      [T.entity, { kind: "ref", address: "11".repeat(32) }, "entity"],
      [T.ref, { kind: "key", key: "11".repeat(32) }, "ref"],
      [T.key, { kind: "ref", address: "11".repeat(32) }, "key"],
      [T.bytes, { kind: "text", media: "a/b", contents: "00" }, "bytes"],
      [T.external, { kind: "text", scheme: "s", locator: "l", version: "1" }, "external"],
      [T.occurrence, { kind: "ref", address: "11".repeat(32), position: "0" }, "occurrence"],
    ] as const) {
      const r = parseValue(ty, bad);
      assert.equal(r.ok, false);
      assert.match(r.reason, new RegExp(`\\.kind: must be "${wantKind}"`));
    }

    // Extra keys on typed scalar objects are refused by parseTypedObj.
    for (const [ty, bad] of [
      [T.entity, { kind: "entity", name: "38", evil: 1 }],
      [T.ref, { kind: "ref", address: "11".repeat(32), evil: 1 }],
      [T.number, { kind: "number", numerator: "4", denominator: "5", evil: 1 }],
      [T.bytes, { kind: "bytes", media: "a/b", contents: "00", evil: 1 }],
    ] as const) {
      const r = parseValue(ty, bad);
      assert.equal(r.ok, false);
      assert.match(r.reason, /\.evil: unknown field "evil"/);
    }
  });

  test("CLI run -> --input round-trip preserves all 10 scalar kinds; run/compare/explain/list --dump print typed entity values", () => {
    withDir((dir) => {
      const { pub, cfgPath, verifyCfg } = initWorkspace(dir);
      const rowT = T.record({
        b: T.bool, by: T.bytes, eClean: T.entity, eRaw: T.entity, ex: T.external, k: T.key,
        nBig: T.number, nFrac: T.number, nInt: T.number, oc: T.occurrence, optN: T.option(T.entity),
        optS: T.option(T.entity), r: T.ref, t: T.time, tx: T.text,
      });
      const echoCbor = join(dir, "echo.cbor");
      cliJson(["author", "--spec", writeJson(join(dir, "echo.json"), {
        parameters: [{ name: "rows", kind: "relation", type: T.set(rowT) }],
        outputs: [{ name: "out", type: T.set(rowT), relation: rel("rows") }],
      }), "--out", echoCbor], dir);

      const initialRow = {
        b: true, by: { media: "text/plain", contents: "6f6b" },
        eClean: { kind: "entity", name: "38" }, eRaw: "e001",
        ex: { scheme: "https", locator: "example.test/r1", version: "1" }, k: pub.author,
        nBig: "9007199254740993", nFrac: "4/5", nInt: 38,
        oc: { address: "11".repeat(32), position: 7 }, optN: null, optS: { some: { kind: "entity", text: "item/alpha" } },
        r: "22".repeat(32), t: 1700000000000000, tx: "38",
      };
      const r1 = cliJson(["run", "--config", cfgPath, "--program", echoCbor, "--input", writeJson(join(dir, "in1.json"), {
        arguments: { rows: [initialRow] }, slots: {}, answers: ["out"],
      })], dir);
      const out1 = (r1.json.result as { answer: { out: Record<string, unknown>[] } }).answer.out[0]!;
      assert.equal(out1.tx, "38");
      assert.deepEqual(out1.eClean, { kind: "entity", name: "38", text: "8" });
      assert.deepEqual(out1.eRaw, { kind: "entity", name: "e001" });
      assert.equal(out1.nInt, 38);
      assert.deepEqual(out1.nFrac, { kind: "number", numerator: "4", denominator: "5" });
      assert.deepEqual(out1.nBig, { kind: "number", numerator: "9007199254740993", denominator: "1" });
      assert.deepEqual(out1.r, { kind: "ref", address: "22".repeat(32) });
      assert.deepEqual(out1.k, { kind: "key", key: pub.author });
      assert.deepEqual(out1.t, { kind: "time", microseconds: "1700000000000000" });
      assert.deepEqual(out1.by, { kind: "bytes", media: "text/plain", contents: "6f6b" });
      assert.deepEqual(out1.ex, { kind: "external", scheme: "https", locator: "example.test/r1", version: "1" });
      assert.deepEqual(out1.oc, { kind: "occurrence", address: "11".repeat(32), position: "7" });
      assert.equal(out1.optN, null);
      assert.deepEqual(out1.optS, { some: { kind: "entity", name: hex(utf8("item/alpha")), text: "item/alpha" } });

      // Feed printed output row straight back into --input arguments -> identical output!
      const r2 = cliJson(["run", "--config", cfgPath, "--program", echoCbor, "--input", writeJson(join(dir, "in2.json"), {
        arguments: { rows: [out1] }, slots: {}, answers: ["out"],
      })], dir);
      assert.deepEqual((r2.json.result as { answer: { out: unknown[] } }).answer.out, [out1]);

      // Verify run, compare, explain, and list --dump all print entity values with { kind: "entity", name, text? }.
      const i1 = cliJson(["import", "--config", cfgPath, "--container", "res", "--draft", writeJson(join(dir, "d1.json"), [
        { author: "author", pointers: [{ role: "cites", target: { kind: "entity", name: "38" }, context: null }, { role: "stance", target: { kind: "text", value: "38" }, context: null }] },
      ])], dir);
      cliJson(["import", "--config", cfgPath, "--container", "res", "--draft", writeJson(join(dir, "d2.json"), [
        { author: "author", pointers: [{ role: "cites", target: { kind: "entity", text: "item/beta" }, context: null }, { role: "stance", target: { kind: "text", value: "ok" }, context: null }] },
      ])], dir);

      const dump = cliJson(["list", "--config", cfgPath, "--container", "res", "--dump"], dir).json as unknown as {
        pointers: { role: string; target: unknown }[];
      }[];
      const citesTargets = dump.map((d) => d.pointers[0]!.target);
      assert.ok(citesTargets.some((t) => JSON.stringify(t) === JSON.stringify({ kind: "entity", name: "38", text: "8" })));

      const prog = join(dir, "cmp.cbor");
      cliJson(["author", "--spec", writeJson(join(dir, "cmp.json"), {
        records: [{ name: "f", from: "res", head: "cites", fields: { item: ["cites", "entity"], stance: ["stance", "text"] } }],
        instructions: [
          { name: "sup", ...Op.project(rel("f", "rows"), E.record({ question: E.field(E.row, "item"), verdict: E.field(E.row, "stance"), witness: E.field(E.row, "ref") })) },
          { name: "ver", ...Op.project(rel("sup", "rows"), E.record({ question: E.field(E.row, "question"), verdict: E.field(E.row, "verdict") })) },
        ],
        outputs: [
          { name: "verdicts", type: T.set(T.record({ question: T.entity, verdict: T.text })), relation: rel("ver", "rows") },
          { name: "support", type: T.set(T.record({ question: T.entity, verdict: T.text, witness: T.ref })), relation: rel("sup", "rows") },
        ],
      }), "--out", prog], dir);
      const inp = writeJson(join(dir, "in.json"), { arguments: {}, slots: { res: ["res"] }, answers: ["verdicts"], candidates: ["support"], batch: true });
      const e1 = join(dir, "e1.cbor"), e2 = join(dir, "e2.cbor");
      const run1 = cliJson(["run", "--config", cfgPath, "--program", prog, "--input", inp, "--rev", "res=1", "--export", e1], dir);
      assert.deepEqual((run1.json.result as { answer: { verdicts: unknown[] } }).answer.verdicts, [
        { question: { kind: "entity", name: "38", text: "8" }, verdict: "38" },
      ]);
      cliJson(["run", "--config", cfgPath, "--program", prog, "--input", inp, "--rev", "res=2", "--export", e2], dir);
      const cmp = cliJson(["compare", "--config", verifyCfg, "--before", e1, "--after", e2], dir);
      assert.deepEqual((cmp.json.changes as { addedVerdicts: unknown[] }).addedVerdicts, [
        { question: { kind: "entity", name: hex(utf8("item/beta")), text: "item/beta" }, verdict: "ok" },
      ]);
      const exp = cliJson(["explain", "--config", verifyCfg, "--file", e1, "--output", "support", "--row", "0"], dir);
      assert.deepEqual(exp.json.row, {
        question: { kind: "entity", name: "38", text: "8" },
        verdict: "38",
        witness: { kind: "ref", address: (i1.json.refs as string[])[0] },
      });

      // Documentation check: --help, author --reference, and ALG2.md state the breaking rule, output-type rule, and before/after table.
      const help = cli(["--help"], dir);
      assert.equal(help.status, 0);
      assert.match(help.stdout, /breaking for readers of answer JSON/);
      assert.match(help.stdout, /parses back as an argument in --input/);
      assert.match(authorReference().notes.values, /safe integers stay plain JSON/);
      assert.match(authorReference().notes.values, /only the output type tells them apart/);
      const alg2 = readFileSync(join(ROOT, "ALG2.md"), "utf8");
      assert.match(alg2, /### Answer JSON \(breaking for readers of bare strings\)/);
      assert.match(alg2, /only the output type tells them apart/);
      assert.match(alg2, /\| `ref` \|.*\| `entity` .*\| `number`/s);
    });
  });
});

describe("Item 2: refuse duplicate record field roles; keep single head-role field", () => {
  test("refuses every duplicate-role shape with records[i] path and both field names, and keeps one field reading head", () => {
    const refused: readonly [string, unknown, RegExp][] = [
      ["two required fields, same non-head role, same kind",
        { records: [{ name: "r", from: "res", head: "h", fields: { b: ["stance", "text"], a: ["stance", "text"] } }], outputs: [] },
        /^records\[0\]\.fields: role "stance" is used by both "a" and "b"/],
      ["two required fields, same non-head role, different kinds",
        { records: [{ name: "r", from: "res", head: "h", fields: { a: ["stance", "text"], b: ["stance", "entity"] } }], outputs: [] },
        /^records\[0\]\.fields: role "stance" is used by both "a" and "b"/],
      ["two fields sharing head role",
        { records: [{ name: "r", from: "res", head: "cites", fields: { item: ["cites", "entity"], label: ["cites", "text"] } }], outputs: [] },
        /^records\[0\]\.fields: role "cites" is used by both "item" and "label"/],
      ["required and optional field sharing a role",
        { records: [{ name: "r", from: "res", head: "h", fields: { a: ["tag", "text"], b: ["tag", "text", "optional"] } }], outputs: [] },
        /^records\[0\]\.fields: role "tag" is used by both "a" and "b"/],
      ["two optional fields sharing a role",
        { records: [{ name: "r", from: "res", head: "h", fields: { x: ["tag", "text", "optional"], y: ["tag", "entity", "optional"] } }], outputs: [] },
        /^records\[0\]\.fields: role "tag" is used by both "x" and "y"/],
      ["second record index reported in path",
        {
          records: [
            { name: "ok", from: "res", head: "h1", fields: { headVal: ["h1", "entity"] } },
            { name: "bad", from: "res", head: "h2", fields: { first: ["dup", "text"], second: ["dup", "number"] } },
          ],
          outputs: [],
        },
        /^records\[1\]\.fields: role "dup" is used by both "first" and "second"/],
    ];
    for (const [label, spec, pat] of refused) {
      const r = expandProgram(spec);
      assert.equal(r.ok, false, `expected refusal for ${label}`);
      assert.match(r.reason, pat, label);
    }

    // One field whose role equals head IS kept and encodes cleanly.
    const kept = encodeProgram({
      records: [{ name: "finding", from: "res", head: "cites", fields: { item: ["cites", "entity"], stance: ["stance", "text"] } }],
      outputs: [{ name: "out", type: T.set(T.record({ item: T.entity, ref: T.ref, stance: T.text })), relation: rel("finding", "rows") }],
    });
    assert.equal(kept.ok, true, kept.ok ? "" : kept.reason);

    // Reference documents which is kept (position 0 only) and which is refused.
    const ref = authorReference();
    assert.match(ref.records.semantics, /At most one field may use the `head` role, and it reads position 0 only/);
    assert.match(ref.records.semantics, /head-repeated/);
    assert.match(ref.records.semantics, /any two fields sharing a role.*are refused/);
    assert.match(ref.records.reservedNames, /head-repeated/);
    assert.match(ref.records.reservedNames, /<name>_head_rep/);

    // Reserved field name head-repeated is refused; a field named "head" works cleanly with missing: true.
    const badReserved = expandProgram({
      records: [{ name: "r", from: "res", head: "h", fields: { "head-repeated": ["x", "text"] } }],
      outputs: [],
    });
    assert.equal(badReserved.ok, false);
    assert.match(badReserved.reason, /field "head-repeated" is reserved/);
    const headNamed = encodeProgram({
      records: [{ name: "r", from: "res", head: "cites", missing: true, fields: { head: ["cites", "entity"] } }],
      outputs: [
        { name: "rows", type: T.set(T.record({ head: T.entity, ref: T.ref })), relation: rel("r", "rows") },
        { name: "miss", type: T.set(T.record({ field: T.text, ref: T.ref })), relation: rel("r_missing", "rows") },
      ],
    });
    assert.equal(headNamed.ok, true, headNamed.ok ? "" : headNamed.reason);
  });

  test("head-role field reads position 0 only, reports head-repeated in _missing, and handles optional form", () => {
    withDir((dir) => {
      const { cfgPath } = initWorkspace(dir);
      const imp = cliJson(["import", "--config", cfgPath, "--container", "res", "--draft", writeJson(join(dir, "d.json"), [
        // 0: pos 0 effect -> entity E1, pos 1 effect -> text "second-text" (wrong head kind + repeated head)
        { author: "author", pointers: [
          { role: "effect", target: { kind: "entity", text: "E1" }, context: null },
          { role: "effect", target: { kind: "text", value: "second-text" }, context: null },
        ] },
        // 1: pos 0 effect -> entity E2, pos 1 effect -> entity E2b (two entity pointers on head role)
        { author: "author", pointers: [
          { role: "effect", target: { kind: "entity", text: "E2" }, context: null },
          { role: "effect", target: { kind: "entity", text: "E2b" }, context: null },
        ] },
        // 2: pos 0 effect -> text "ok", pos 1 effect -> entity E3 (valid text head + repeated head)
        { author: "author", pointers: [
          { role: "effect", target: { kind: "text", value: "ok" }, context: null },
          { role: "effect", target: { kind: "entity", text: "E3" }, context: null },
        ] },
        // 3: pos 0 effect -> entity E4 only (wrong kind for text field, no repeated head)
        { author: "author", pointers: [
          { role: "effect", target: { kind: "entity", text: "E4" }, context: null },
        ] },
        // 4: pos 0 effect -> text "clean" only (valid text head, no repeated head)
        { author: "author", pointers: [
          { role: "effect", target: { kind: "text", value: "clean" }, context: null },
        ] },
      ])], dir);
      const refs = imp.json.refs as string[];
      const ent = (t: string) => ({ kind: "entity", name: hex(utf8(t)), text: t });
      const refObj = (address: string) => ({ kind: "ref", address });
      const runRec = (tag: string, fields: Record<string, unknown>, rowType: ValueType) => {
        const cbor = join(dir, `${tag}.cbor`);
        cliJson(["author", "--spec", writeJson(join(dir, `${tag}.json`), {
          records: [{ name: "r", from: "res", head: "effect", missing: true, fields }],
          outputs: [
            { name: "rows", type: T.set(rowType), relation: rel("r", "rows") },
            { name: "miss", type: T.set(T.record({ field: T.text, ref: T.ref })), relation: rel("r_missing", "rows") },
          ],
        }), "--out", cbor], dir);
        const ran = cliJson(["run", "--config", cfgPath, "--program", cbor, "--input", writeJson(join(dir, `${tag}-in.json`), {
          arguments: {}, slots: { res: ["res"] }, answers: ["rows", "miss"], batch: true,
        })], dir);
        const ans = ran.json.result as { answer: { rows: unknown[]; miss: { field: string; ref: { address: string } }[] } };
        return {
          rows: [...ans.answer.rows].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
          miss: ans.answer.miss.map((m) => [m.field, m.ref.address] as const).sort(),
        };
      };

      // Reproducer 1: required label: ["effect", "text"] must NOT read pos 1 "second-text".
      const r1 = runRec("lbl", { label: ["effect", "text"] }, T.record({ label: T.text, ref: T.ref }));
      assert.deepEqual(r1.rows, [
        { label: "ok", ref: refObj(refs[2]!) },
        { label: "clean", ref: refObj(refs[4]!) },
      ].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))));
      assert.deepEqual(r1.miss, [
        ["head-repeated", refs[0]!], ["head-repeated", refs[1]!], ["head-repeated", refs[2]!],
        ["label", refs[0]!], ["label", refs[1]!], ["label", refs[3]!],
      ].sort());

      // Reproducer 2: required target: ["effect", "entity"] must yield ONE row (E2, not E2b) for refs[1] and flag head-repeated.
      const r2 = runRec("tgt", { target: ["effect", "entity"] }, T.record({ ref: T.ref, target: T.entity }));
      assert.deepEqual(r2.rows, [
        { ref: refObj(refs[0]!), target: ent("E1") },
        { ref: refObj(refs[1]!), target: ent("E2") },
        { ref: refObj(refs[3]!), target: ent("E4") },
      ].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))));
      assert.deepEqual(r2.miss, [
        ["head-repeated", refs[0]!], ["head-repeated", refs[1]!], ["head-repeated", refs[2]!],
        ["target", refs[2]!], ["target", refs[4]!],
      ].sort());

      // Optional form: label: ["effect", "text", "optional"] gives null for refs[0], refs[1], refs[3] and flags real wrong kind + head-repeated.
      const r3 = runRec("opt", { label: ["effect", "text", "optional"] }, T.record({ label: T.option(T.text), ref: T.ref }));
      assert.deepEqual(r3.rows, [
        { label: null, ref: refObj(refs[0]!) },
        { label: null, ref: refObj(refs[1]!) },
        { label: { some: "ok" }, ref: refObj(refs[2]!) },
        { label: null, ref: refObj(refs[3]!) },
        { label: { some: "clean" }, ref: refObj(refs[4]!) },
      ].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))));
      assert.deepEqual(r3.miss, [
        ["head-repeated", refs[0]!], ["head-repeated", refs[1]!], ["head-repeated", refs[2]!],
        ["label", refs[0]!], ["label", refs[1]!], ["label", refs[3]!],
      ].sort());
      // Specifically: refs[3] (wrong kind at pos 0, no repeat) gets one _missing row ("label"); refs[4] (valid, no repeat) gets none.
      assert.deepEqual(r3.miss.filter(([, r]) => r === refs[3]), [["label", refs[3]!]]);
      assert.deepEqual(r3.miss.filter(([, r]) => r === refs[4]), []);
    });
  });
});

describe("Item 3: optional record fields", () => {
  test("present, absent, wrong kind with and without missing:true, repeated role, all-optional, and explain", () => {
    withDir((dir) => {
      const { cfgPath, verifyCfg } = initWorkspace(dir);
      const imp = cliJson(["import", "--config", cfgPath, "--container", "res", "--draft", writeJson(join(dir, "d.json"), [
        // 0: required + optional present
        { author: "author", pointers: [
          { role: "cites", target: { kind: "entity", text: "item/1" }, context: null },
          { role: "domain", target: { kind: "text", value: "ml" }, context: null },
        ] },
        // 1: required present, optional absent
        { author: "author", pointers: [
          { role: "cites", target: { kind: "entity", text: "item/2" }, context: null },
        ] },
        // 2: required present, optional wrong kind (number instead of text)
        { author: "author", pointers: [
          { role: "cites", target: { kind: "entity", text: "item/3" }, context: null },
          { role: "domain", target: { kind: "number", numerator: 7, denominator: 1 }, context: null },
        ] },
        // 3: required present, optional repeated twice (two rows!)
        { author: "author", pointers: [
          { role: "cites", target: { kind: "entity", text: "item/4" }, context: null },
          { role: "domain", target: { kind: "text", value: "bio" }, context: null },
          { role: "domain", target: { kind: "text", value: "chem" }, context: null },
        ] },
        // 4: required present, optional has one valid value AND one wrong-kind value
        { author: "author", pointers: [
          { role: "cites", target: { kind: "entity", text: "item/5" }, context: null },
          { role: "domain", target: { kind: "text", value: "phys" }, context: null },
          { role: "domain", target: { kind: "bool", value: true }, context: null },
        ] },
        // 5: required wrong kind (text instead of entity), optional absent
        { author: "author", pointers: [
          { role: "cites", target: { kind: "text", value: "bad-head" }, context: null },
        ] },
        // 6: will be withdrawn (wrong-kind optional must NOT appear in _missing once withdrawn)
        { author: "author", pointers: [
          { role: "cites", target: { kind: "entity", text: "item/gone" }, context: null },
          { role: "domain", target: { kind: "bool", value: false }, context: null },
        ] },
      ])], dir);
      const refs = imp.json.refs as string[];
      cliJson(["import", "--config", cfgPath, "--container", "res", "--draft", writeJson(join(dir, "w.json"), [
        { author: "author", pointers: [{ role: "negates", target: { kind: "ref", address: refs[6]! }, context: null }] },
      ])], dir);

      const rowT = T.record({ domain: T.option(T.text), item: T.entity, ref: T.ref });
      const makeSpec = (missing: boolean): ProgramSpec => ({
        records: [{
          name: "rec", from: "res", head: "cites", ...(missing ? { missing: true } : {}),
          fields: { domain: ["domain", "text", "optional"], item: ["cites", "entity"] },
        }],
        outputs: [
          { name: "items", type: T.set(rowT), relation: rel("rec", "rows") },
          ...(missing ? [{ name: "missing", type: T.set(T.record({ field: T.text, ref: T.ref })), relation: rel("rec_missing", "rows") }] : []),
        ],
      });

      const ent = (t: string) => ({ kind: "entity", name: hex(utf8(t)), text: t });
      const refObj = (address: string) => ({ kind: "ref", address });
      const wantRows = [
        { domain: { some: "ml" }, item: ent("item/1"), ref: refObj(refs[0]!) },
        { domain: null, item: ent("item/2"), ref: refObj(refs[1]!) },
        { domain: null, item: ent("item/3"), ref: refObj(refs[2]!) },
        { domain: { some: "bio" }, item: ent("item/4"), ref: refObj(refs[3]!) },
        { domain: { some: "chem" }, item: ent("item/4"), ref: refObj(refs[3]!) },
        { domain: { some: "phys" }, item: ent("item/5"), ref: refObj(refs[4]!) },
      ].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));

      // 1. Without missing: true
      const specNoMiss = makeSpec(false), cborNoMiss = join(dir, "nomiss.cbor");
      const specNoMissPath = writeJson(join(dir, "nomiss.json"), specNoMiss);
      const expNoMiss = cliJson(["author", "--spec", specNoMissPath, "--expand"], dir).json as unknown as ProgramSpec;
      const encA = encodeProgram(specNoMiss), encB = encodeProgram(expNoMiss);
      assert.ok(encA.ok && encB.ok && Buffer.compare(encA.bytes, encB.bytes) === 0);
      cliJson(["author", "--spec", specNoMissPath, "--out", cborNoMiss], dir);
      const ranNoMiss = cliJson(["run", "--config", cfgPath, "--program", cborNoMiss, "--input", writeJson(join(dir, "in1.json"), {
        arguments: {}, slots: { res: ["res"] }, answers: ["items"], batch: true,
      })], dir);
      const gotNoMiss = [...(ranNoMiss.json.result as { answer: { items: unknown[] } }).answer.items]
        .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
      assert.deepEqual(gotNoMiss, wantRows);

      // 2. With missing: true
      const specMiss = makeSpec(true), cborMiss = join(dir, "miss.cbor"), expCbor = join(dir, "export.cbor");
      cliJson(["author", "--spec", writeJson(join(dir, "miss.json"), specMiss), "--out", cborMiss], dir);
      const ranMiss = cliJson(["run", "--config", cfgPath, "--program", cborMiss, "--input", writeJson(join(dir, "in2.json"), {
        arguments: {}, slots: { res: ["res"] }, answers: ["items", "missing"], batch: true,
      }), "--export", expCbor], dir);
      const ansMiss = ranMiss.json.result as { answer: { items: unknown[]; missing: { field: string; ref: { kind: string; address: string } }[] } };
      assert.deepEqual([...ansMiss.answer.items].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))), wantRows);
      // Absent optional (refs[1]) is NOT in missing; wrong-kind optional (refs[2], refs[4]) and wrong-kind required (refs[5]) ARE in missing; withdrawn (refs[6]) is NOT.
      const wantMissing = [
        { field: "domain", ref: refObj(refs[2]!) },
        { field: "domain", ref: refObj(refs[4]!) },
        { field: "item", ref: refObj(refs[5]!) },
      ].sort((a, b) => a.field.localeCompare(b.field) || a.ref.address.localeCompare(b.ref.address));
      const gotMissing = [...ansMiss.answer.missing].sort((a, b) => a.field.localeCompare(b.field) || a.ref.address.localeCompare(b.ref.address));
      assert.deepEqual(gotMissing, wantMissing);

      // Explain works on an optional-field export row (including absent optional -> null).
      const explained = cliJson(["explain", "--config", verifyCfg, "--file", expCbor, "--output", "items", "--row", "0"], dir);
      assert.ok(Array.isArray(explained.json.refs) && (explained.json.refs as string[]).length >= 1);

      // 3. Single-field all-optional record with missing: true
      const soloCbor = join(dir, "solo.cbor");
      cliJson(["author", "--spec", writeJson(join(dir, "solo.json"), {
        records: [{ name: "s", from: "res", head: "cites", missing: true, fields: { domain: ["domain", "text", "optional"] } }],
        outputs: [
          { name: "rows", type: T.set(T.record({ domain: T.option(T.text), ref: T.ref })), relation: rel("s", "rows") },
          { name: "miss", type: T.set(T.record({ field: T.text, ref: T.ref })), relation: rel("s_missing", "rows") },
        ],
      }), "--out", soloCbor], dir);
      const ranSolo = cliJson(["run", "--config", cfgPath, "--program", soloCbor, "--input", writeJson(join(dir, "in3.json"), {
        arguments: {}, slots: { res: ["res"] }, answers: ["rows", "miss"], batch: true,
      })], dir);
      const ansSolo = ranSolo.json.result as { answer: { rows: unknown[]; miss: { field: string; ref: { address: string } }[] } };
      // Standing assertions 0..5 -> 7 rows (refs[3] yields 2 rows for bio/chem; refs[1], refs[2], refs[5] yield domain: null).
      assert.equal(ansSolo.answer.rows.length, 7);
      assert.deepEqual(
        ansSolo.answer.miss.map((m) => [m.field, m.ref.address]).sort(),
        [["domain", refs[2]!], ["domain", refs[4]!]].sort(),
      );

      // 4. Required non-head field with one right-kind pointer and one wrong-kind pointer emits a _missing row (same as optional).
      const mixImp = cliJson(["import", "--config", cfgPath, "--container", "res", "--draft", writeJson(join(dir, "mix.json"), [
        { author: "author", pointers: [
          { role: "mix", target: { kind: "entity", text: "item/mix" }, context: null },
          { role: "tag", target: { kind: "text", value: "good" }, context: null },
          { role: "tag", target: { kind: "number", numerator: 9, denominator: 1 }, context: null },
        ] },
      ])], dir);
      const mixRef = (mixImp.json.refs as string[])[0]!;
      const mixCbor = join(dir, "mix.cbor");
      cliJson(["author", "--spec", writeJson(join(dir, "mix.json"), {
        records: [{ name: "m", from: "res", head: "mix", missing: true, fields: { tag: ["tag", "text"] } }],
        outputs: [
          { name: "rows", type: T.set(T.record({ ref: T.ref, tag: T.text })), relation: rel("m", "rows") },
          { name: "miss", type: T.set(T.record({ field: T.text, ref: T.ref })), relation: rel("m_missing", "rows") },
        ],
      }), "--out", mixCbor], dir);
      const ranMix = cliJson(["run", "--config", cfgPath, "--program", mixCbor, "--input", writeJson(join(dir, "mix-in.json"), {
        arguments: {}, slots: { res: ["res"] }, answers: ["rows", "miss"], batch: true,
      })], dir);
      const ansMix = (ranMix.json.result as { answer: { rows: unknown[]; miss: unknown[] } }).answer;
      assert.deepEqual(ansMix.rows, [{ ref: refObj(mixRef), tag: "good" }]);
      assert.deepEqual(ansMix.miss, [{ field: "tag", ref: refObj(mixRef) }]);
    });
  });

  test("validation refusals and reserved-name collisions for optional fields, and byte-identical expansion without optional fields", () => {
    for (const [label, spec, pat] of [
      ["bad third element", { records: [{ name: "r", from: "res", head: "h", fields: { d: ["d", "text", "required"] } }], outputs: [] },
        /^records\[0\]\.fields\.d\[2\]: expected "optional", got "required"/],
      ["non-string third element", { records: [{ name: "r", from: "res", head: "h", fields: { d: ["d", "text", true] } }], outputs: [] },
        /^records\[0\]\.fields\.d\[2\]: expected "optional", got true/],
      ["too short", { records: [{ name: "r", from: "res", head: "h", fields: { d: ["d"] } }], outputs: [] },
        /^records\[0\]\.fields\.d: expected \[role, kind\] or \[role, kind, "optional"\], got length 1/],
      ["too long", { records: [{ name: "r", from: "res", head: "h", fields: { d: ["d", "text", "optional", "x"] } }], outputs: [] },
        /^records\[0\]\.fields\.d: expected \[role, kind\] or \[role, kind, "optional"\], got length 4/],
      ["optional field collides with _s field", { records: [{ name: "r", from: "res", head: "h", fields: { a: ["r1", "text", "optional"], a_s: ["r2", "text"] } }], outputs: [] },
        /^records\[0\]:.*r_f_a_s/],
      ["optional field collides with _a field", { records: [{ name: "r", from: "res", head: "h", fields: { a: ["r1", "text", "optional"], a_a: ["r2", "text"] } }], outputs: [] },
        /^records\[0\]:.*r_f_a_a/],
      ["optional field collides with _n field", { records: [{ name: "r", from: "res", head: "h", fields: { a: ["r1", "text", "optional"], a_n: ["r2", "text"] } }], outputs: [] },
        /^records\[0\]:.*r_f_a_n/],
    ] as const) {
      const r = expandProgram(spec);
      assert.equal(r.ok, false, `expected refusal for ${label}`);
      assert.match(r.reason, pat, label);
    }

    // Reference documents optional field syntax and reserved names.
    const ref = authorReference();
    assert.match(ref.records.entry.fields, /"optional"/);
    assert.match(ref.records.reservedNames, /<name>_f_<field>_s.*<name>_f_<field>_a.*<name>_f_<field>_n/);

    // Byte-identical expansion without optional fields or head-role fields; head-role field changes expansion pin.
    const noHeadSpec: ProgramSpec = {
      records: [{
        name: "finding", from: "res", head: "cites",
        fields: { stance: ["stance", "text"], reason: ["reason", "text"] },
      }],
      outputs: [{ name: "findings", type: T.set(T.record({ reason: T.text, ref: T.ref, stance: T.text })), relation: rel("finding", "rows") }],
    };
    const withHeadSpec: ProgramSpec = {
      records: [{
        name: "result", from: "lab", head: "experiment", header: ["author"],
        fields: { experiment: ["experiment", "entity"], metric: ["metric", "text"], value: ["value", "number"] },
      }],
      outputs: [{ name: "results", type: T.set(T.record({ author: T.key, experiment: T.entity, metric: T.text, ref: T.ref, value: T.number })), relation: rel("result", "rows") }],
    };
    const eNoHead = encodeProgram(noHeadSpec), eWithHead = encodeProgram(withHeadSpec);
    assert.ok(eNoHead.ok && eWithHead.ok);
    // Record without a head-role field stays byte-identical to origin/alg2.
    assert.equal(hex(eNoHead.pin), "f3afb12f7c372bbee3ead0941148782fdcff2949e0f8cce7bb32182b780f93c2");
    // Record with a head-role field now constrains that field to position 0, so its pin differs from pre-fix 06b7540f...
    assert.notEqual(hex(eWithHead.pin), "06b7540f0dcb36a1c8f70e1fbc25cd784858409cc856051eaf323c7bcbee232c");
    assert.equal(hex(eWithHead.pin), "965a0de4e80a1964a524d1c3bfff4b73512c559dcf4e05a10a8f0e502ffb7b83");
    const expPlain = expandProgram(withHeadSpec);
    assert.ok(expPlain.ok);
    assert.equal(expPlain.spec.instructions!.some((i) => i.name.endsWith("_s") || i.name.endsWith("_n")), false);
  });
});

describe('Item 4: record "signed": true', () => {
  test("filters bare and co-signed-only bodies, preserves withdrawals, updates distinct author counts, reports unsigned in _missing, and supports 0-field/1-opt", () => {
    withDir((dir) => {
      const { cfgPath, verifyCfg } = initWorkspace(dir);
      const mkKey = (byte: number) => {
        const seed = new Uint8Array(32).fill(byte);
        return { seed, key: ed25519Signer(seed).key };
      };
      const kA = mkKey(0x11), kB = mkKey(0x22), kC = mkKey(0x33), kD = mkKey(0x44), kE = mkKey(0x55), kF = mkKey(0x66);
      const mkBody = (author: Uint8Array, pointers: readonly Pointer[]) => {
        const enc = encodeAssertion({ generation: GENERATION, profile: PROFILE, author, authored: null, lower: null, upper: null, pointers });
        assert.equal(enc.ok, true);
        return enc;
      };
      const mkSig = (bodyBytes: Uint8Array, mode: "author" | "co-sign", seed: Uint8Array) => {
        const s = signAssertion(bodyBytes, mode, seed);
        assert.equal(s.ok, true);
        return s.proof;
      };
      const cites: Pointer = { role: "cites", target: { kind: "entity", name: utf8("topic/1") }, context: null };
      const textPtr = (role: string, value: string): Pointer => ({ role, target: { kind: "text", value }, context: null });
      const negPtr = (ref: Uint8Array): Pointer => ({ role: "negates", target: { kind: "ref", address: ref }, context: null });

      const signedA = mkBody(kA.key, [cites, textPtr("stance", "supports"), textPtr("note", "n1")]);
      const signedA2 = mkBody(kA.key, [cites, textPtr("stance", "replicates")]);
      const bareB = mkBody(kB.key, [cites, textPtr("stance", "bare"), textPtr("note", "bare-note")]);
      const cosignedOnlyC = mkBody(kC.key, [cites, textPtr("stance", "cosigned-only")]);
      const cosignedAndAuthorF = mkBody(kF.key, [cites, textPtr("stance", "both-proofs")]);
      const withdrawnSignedD = mkBody(kD.key, [cites, textPtr("stance", "withdrawn-signed")]);
      const negD = mkBody(kD.key, [negPtr(withdrawnSignedD.ref)]);
      const withdrawnBareE = mkBody(kE.key, [cites, textPtr("stance", "withdrawn-bare")]);
      const negE = mkBody(kE.key, [negPtr(withdrawnBareE.ref)]);
      const signedMissingFieldA = mkBody(kA.key, [cites, { role: "note", target: { kind: "number", numerator: 7n, denominator: 1n }, context: null }]);
      const bareMissingFieldB = mkBody(kB.key, [cites, textPtr("extra", "no-stance")]);

      const fileItems: Uint8Array[] = [
        signedA.bytes, mkSig(signedA.bytes, "author", kA.seed),
        signedA2.bytes, mkSig(signedA2.bytes, "author", kA.seed),
        bareB.bytes, // bare body, no proof
        cosignedOnlyC.bytes, mkSig(cosignedOnlyC.bytes, "co-sign", kA.seed), // proof by non-author only
        cosignedAndAuthorF.bytes, mkSig(cosignedAndAuthorF.bytes, "author", kF.seed), mkSig(cosignedAndAuthorF.bytes, "co-sign", kA.seed),
        withdrawnSignedD.bytes, mkSig(withdrawnSignedD.bytes, "author", kD.seed),
        negD.bytes, mkSig(negD.bytes, "author", kD.seed),
        withdrawnBareE.bytes, // bare body withdrawn by same-author signed withdrawal
        negE.bytes, mkSig(negE.bytes, "author", kE.seed),
        signedMissingFieldA.bytes, mkSig(signedMissingFieldA.bytes, "author", kA.seed),
        bareMissingFieldB.bytes, // bare body that also lacks required stance
      ];
      const packed = encodeFile(fileItems);
      const packPath = join(dir, "pack.cbor");
      writeFileSync(packPath, packed.bytes);
      cliJson(["import", "--config", cfgPath, "--container", "res", "--file", packPath], dir);

      const topicEnt = { kind: "entity", name: hex(utf8("topic/1")), text: "topic/1" };
      const refObj = (ref: Uint8Array) => ({ kind: "ref", address: hex(ref) });
      const keyObj = (key: Uint8Array) => ({ kind: "key", key: hex(key) });
      const rowT = T.record({ author: T.key, note: T.option(T.text), ref: T.ref, stance: T.text, topic: T.entity });
      const countT = T.record({ count: T.number, key: T.entity });
      const missT = T.record({ field: T.text, ref: T.ref });

      const runVariant = (tag: string, signed: boolean, missing: boolean, exportPath?: string) => {
        const spec: ProgramSpec = {
          records: [{
            name: "claim", from: "res", head: "cites", header: ["author"],
            ...(signed ? { signed: true } : {}), ...(missing ? { missing: true } : {}),
            fields: { note: ["note", "text", "optional"], stance: ["stance", "text"], topic: ["cites", "entity"] },
          }],
          instructions: [
            { name: "topics", ...Op.project(rel("claim", "rows"), E.record({ key: E.field(E.row, "topic") })) },
            { name: "pairs", ...Op.project(rel("claim", "rows"), E.record({ author: E.field(E.row, "author"), topic: E.field(E.row, "topic") })) },
            { name: "authors", ...Op.summarize(rel("topics", "rows"), rel("pairs", "rows"), E.field(E.row, "topic"), [["count", Red.count()]]) },
          ],
          outputs: [
            { name: "claims", type: T.set(rowT), relation: rel("claim", "rows") },
            { name: "authors", type: T.set(countT), relation: rel("authors", "rows") },
            ...(missing ? [{ name: "missing", type: T.set(missT), relation: rel("claim_missing", "rows") }] : []),
          ],
        };
        const specPath = writeJson(join(dir, `${tag}.json`), spec), cborPath = join(dir, `${tag}.cbor`);
        const expanded = cliJson(["author", "--spec", specPath, "--expand"], dir).json as unknown as ProgramSpec;
        const eSpec = encodeProgram(spec), eExp = encodeProgram(expanded);
        assert.equal(eSpec.ok, true, `${tag} spec encode failed: ${eSpec.ok ? "" : eSpec.reason}`);
        assert.equal(eExp.ok, true, `${tag} expanded encode failed: ${eExp.ok ? "" : eExp.reason}`);
        assert.equal(Buffer.compare(eSpec.bytes, eExp.bytes), 0, `${tag} expand round-trip mismatch`);
        cliJson(["author", "--spec", specPath, "--out", cborPath], dir);
        const args = ["run", "--config", cfgPath, "--program", cborPath, "--input", writeJson(join(dir, `${tag}-in.json`), {
          arguments: {}, slots: { res: ["res"] }, answers: missing ? ["claims", "authors", "missing"] : ["claims", "authors"], batch: true,
        })];
        if (exportPath !== undefined) args.push("--export", exportPath);
        const ran = cliJson(args, dir);
        const ans = (ran.json.result as { answer: { claims: unknown[]; authors: unknown[]; missing?: { field: string; ref: { address: string } }[] } }).answer;
        return {
          claims: [...ans.claims].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
          authors: ans.authors,
          missing: ans.missing?.map((m) => [m.field, m.ref.address] as const).sort(),
        };
      };

      const signedRows = [
        { author: keyObj(kA.key), note: { some: "n1" }, ref: refObj(signedA.ref), stance: "supports", topic: topicEnt },
        { author: keyObj(kA.key), note: null, ref: refObj(signedA2.ref), stance: "replicates", topic: topicEnt },
        { author: keyObj(kF.key), note: null, ref: refObj(cosignedAndAuthorF.ref), stance: "both-proofs", topic: topicEnt },
      ].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
      const allStandingRows = [
        ...signedRows,
        { author: keyObj(kB.key), note: { some: "bare-note" }, ref: refObj(bareB.ref), stance: "bare", topic: topicEnt },
        { author: keyObj(kC.key), note: null, ref: refObj(cosignedOnlyC.ref), stance: "cosigned-only", topic: topicEnt },
      ].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));

      // 1. signed: false, missing: false
      const r00 = runVariant("s0m0", false, false);
      assert.deepEqual(r00.claims, allStandingRows);
      assert.deepEqual(r00.authors, [{ count: 4, key: topicEnt }]);

      // 2. signed: false, missing: true
      const r01 = runVariant("s0m1", false, true);
      assert.deepEqual(r01.claims, allStandingRows);
      assert.deepEqual(r01.authors, [{ count: 4, key: topicEnt }]);
      assert.deepEqual(r01.missing, [
        ["note", hex(signedMissingFieldA.ref)],
        ["stance", hex(bareMissingFieldB.ref)],
        ["stance", hex(signedMissingFieldA.ref)],
      ].sort());

      // 3. signed: true, missing: false
      const r10 = runVariant("s1m0", true, false);
      assert.deepEqual(r10.claims, signedRows);
      assert.deepEqual(r10.authors, [{ count: 2, key: topicEnt }]);

      // 4. signed: true, missing: true (with export + explain check)
      const expCbor = join(dir, "signed-export.cbor");
      const r11 = runVariant("s1m1", true, true, expCbor);
      assert.deepEqual(r11.claims, signedRows);
      assert.deepEqual(r11.authors, [{ count: 2, key: topicEnt }]);
      assert.deepEqual(r11.missing, [
        ["note", hex(signedMissingFieldA.ref)],
        ["stance", hex(signedMissingFieldA.ref)],
        ["unsigned", hex(bareB.ref)],
        ["unsigned", hex(bareMissingFieldB.ref)],
        ["unsigned", hex(cosignedOnlyC.ref)],
      ].sort());
      const explained = cliJson(["explain", "--config", verifyCfg, "--file", expCbor, "--output", "claims", "--row", "0"], dir);
      assert.ok(Array.isArray(explained.json.refs) && (explained.json.refs as string[]).length >= 1);

      // 5. 0-field record with signed: true, missing: true still reports unsigned rows
      const zeroCbor = join(dir, "zero-signed.cbor");
      cliJson(["author", "--spec", writeJson(join(dir, "zero-signed.json"), {
        records: [{ name: "z", from: "res", head: "cites", signed: true, missing: true, fields: {} }],
        outputs: [
          { name: "rows", type: T.set(T.record({ ref: T.ref })), relation: rel("z", "rows") },
          { name: "miss", type: T.set(missT), relation: rel("z_missing", "rows") },
        ],
      }), "--out", zeroCbor], dir);
      const ranZero = cliJson(["run", "--config", cfgPath, "--program", zeroCbor, "--input", writeJson(join(dir, "zero-in.json"), {
        arguments: {}, slots: { res: ["res"] }, answers: ["rows", "miss"], batch: true,
      })], dir);
      const ansZero = (ranZero.json.result as { answer: { rows: { ref: { address: string } }[]; miss: { field: string; ref: { address: string } }[] } }).answer;
      assert.deepEqual(ansZero.rows.map((r) => r.ref.address).sort(), [
        hex(signedA.ref), hex(signedA2.ref), hex(cosignedAndAuthorF.ref), hex(signedMissingFieldA.ref),
      ].sort());
      assert.deepEqual(ansZero.miss.map((m) => [m.field, m.ref.address]).sort(), [
        ["unsigned", hex(bareB.ref)],
        ["unsigned", hex(bareMissingFieldB.ref)],
        ["unsigned", hex(cosignedOnlyC.ref)],
      ].sort());

      // 6. 1-field optional non-head record with signed: true, missing: true unions wrong-kind optional + unsigned
      const optCbor = join(dir, "opt-signed.cbor");
      cliJson(["author", "--spec", writeJson(join(dir, "opt-signed.json"), {
        records: [{ name: "o", from: "res", head: "cites", signed: true, missing: true, fields: { note: ["note", "text", "optional"] } }],
        outputs: [
          { name: "rows", type: T.set(T.record({ note: T.option(T.text), ref: T.ref })), relation: rel("o", "rows") },
          { name: "miss", type: T.set(missT), relation: rel("o_missing", "rows") },
        ],
      }), "--out", optCbor], dir);
      const ranOpt = cliJson(["run", "--config", cfgPath, "--program", optCbor, "--input", writeJson(join(dir, "opt-in.json"), {
        arguments: {}, slots: { res: ["res"] }, answers: ["rows", "miss"], batch: true,
      })], dir);
      const ansOpt = (ranOpt.json.result as { answer: { rows: { ref: { address: string } }[]; miss: { field: string; ref: { address: string } }[] } }).answer;
      assert.deepEqual(ansOpt.rows.map((r) => r.ref.address).sort(), [
        hex(signedA.ref), hex(signedA2.ref), hex(cosignedAndAuthorF.ref), hex(signedMissingFieldA.ref),
      ].sort());
      assert.deepEqual(ansOpt.miss.map((m) => [m.field, m.ref.address]).sort(), [
        ["note", hex(signedMissingFieldA.ref)],
        ["unsigned", hex(bareB.ref)],
        ["unsigned", hex(bareMissingFieldB.ref)],
        ["unsigned", hex(cosignedOnlyC.ref)],
      ].sort());

      // 7. Required-fields-only record with signed: true excludes bare and co-signed-only bodies that carry all required fields
      const reqCbor = join(dir, "req-signed.cbor");
      cliJson(["author", "--spec", writeJson(join(dir, "req-signed.json"), {
        records: [{ name: "req", from: "res", head: "cites", signed: true, fields: { stance: ["stance", "text"], topic: ["cites", "entity"] } }],
        outputs: [
          { name: "rows", type: T.set(T.record({ ref: T.ref, stance: T.text, topic: T.entity })), relation: rel("req", "rows") },
        ],
      }), "--out", reqCbor], dir);
      const ranReq = cliJson(["run", "--config", cfgPath, "--program", reqCbor, "--input", writeJson(join(dir, "req-in.json"), {
        arguments: {}, slots: { res: ["res"] }, answers: ["rows"], batch: true,
      })], dir);
      const ansReq = [...(ranReq.json.result as { answer: { rows: unknown[] } }).answer.rows]
        .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
      assert.deepEqual(ansReq, [
        { ref: refObj(signedA.ref), stance: "supports", topic: topicEnt },
        { ref: refObj(signedA2.ref), stance: "replicates", topic: topicEnt },
        { ref: refObj(cosignedAndAuthorF.ref), stance: "both-proofs", topic: topicEnt },
      ].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))));
    });
  });

  test("validation, reserved field unsigned, instruction collisions, byte-identical without flag, and reference/ALG2.md docs", () => {
    for (const [label, spec, pat] of [
      ["non-boolean signed string", { records: [{ name: "r", from: "res", head: "h", signed: "yes", fields: {} }], outputs: [] },
        /^records\[0\]\.signed: must be a boolean/],
      ["non-boolean signed number", { records: [{ name: "r", from: "res", head: "h", signed: 1, fields: {} }], outputs: [] },
        /^records\[0\]\.signed: must be a boolean/],
      ["reserved field unsigned without signed", { records: [{ name: "r", from: "res", head: "h", fields: { unsigned: ["u", "text"] } }], outputs: [] },
        /field "unsigned" is reserved/],
      ["reserved field unsigned with signed", { records: [{ name: "r", from: "res", head: "h", signed: true, fields: { unsigned: ["u", "text"] } }], outputs: [] },
        /field "unsigned" is reserved/],
      ["collides with r_proofs", {
        records: [{ name: "r", from: "res", head: "h", signed: true, fields: {} }],
        instructions: [{ name: "r_proofs", op: "values", type: T.record(), rows: [] }], outputs: [],
      }, /r_proofs/],
      ["collides with r_signed_m", {
        records: [{ name: "r", from: "res", head: "h", signed: true, fields: {} }],
        instructions: [{ name: "r_signed_m", op: "values", type: T.record(), rows: [] }], outputs: [],
      }, /r_signed_m/],
      ["collides with r_signed", {
        records: [{ name: "r", from: "res", head: "h", signed: true, fields: {} }],
        instructions: [{ name: "r_signed", op: "values", type: T.record(), rows: [] }], outputs: [],
      }, /r_signed/],
      ["collides with r_unsigned_a", {
        records: [{ name: "r", from: "res", head: "h", signed: true, missing: true, fields: {} }],
        instructions: [{ name: "r_unsigned_a", op: "values", type: T.record(), rows: [] }], outputs: [],
      }, /r_unsigned_a/],
      ["collides with r_unsigned", {
        records: [{ name: "r", from: "res", head: "h", signed: true, missing: true, fields: { a: ["a", "text"] } }],
        instructions: [{ name: "r_unsigned", op: "values", type: T.record(), rows: [] }], outputs: [],
      }, /r_unsigned/],
    ] as const) {
      const r = expandProgram(spec);
      assert.equal(r.ok, false, `expected refusal for ${label}`);
      assert.match(r.reason, pat, label);
    }

    // Without signed: true (omitted or signed: false), expansion and pin are byte-identical to origin/alg2.
    const baseSpec: ProgramSpec = {
      records: [{
        name: "result", from: "lab", head: "experiment", header: ["author"],
        fields: { experiment: ["experiment", "entity"], metric: ["metric", "text"], value: ["value", "number"] },
      }],
      outputs: [{ name: "results", type: T.set(T.record({ author: T.key, experiment: T.entity, metric: T.text, ref: T.ref, value: T.number })), relation: rel("result", "rows") }],
    };
    const falseSpec: ProgramSpec = { ...baseSpec, records: [{ ...baseSpec.records![0]!, signed: false }] };
    const trueSpec: ProgramSpec = { ...baseSpec, records: [{ ...baseSpec.records![0]!, signed: true }] };
    const eBase = encodeProgram(baseSpec), eFalse = encodeProgram(falseSpec), eTrue = encodeProgram(trueSpec);
    assert.ok(eBase.ok && eFalse.ok && eTrue.ok);
    assert.equal(Buffer.compare(eBase.bytes, eFalse.bytes), 0);
    assert.equal(hex(eBase.pin), "965a0de4e80a1964a524d1c3bfff4b73512c559dcf4e05a10a8f0e502ffb7b83");
    assert.notEqual(Buffer.compare(eBase.bytes, eTrue.bytes), 0);

    // Reference and ALG2.md documentation checks.
    const ref = authorReference();
    assert.ok("signed" in ref.records.entry);
    assert.match(ref.records.entry.fields, /unsigned/);
    assert.match(ref.records.semantics, /"signed": true/);
    assert.match(ref.records.semantics, /unsigned body gives no row whether or not it is withdrawn/);
    assert.match(ref.records.semantics, /another key's proof alone does not count/);
    assert.match(ref.records.reservedNames, /unsigned/);
    assert.match(ref.records.reservedNames, /<name>_proofs/);
    assert.match(ref.records.reservedNames, /<name>_signed/);
    assert.match(ref.records.reservedNames, /<name>_unsigned/);

    const alg2 = readFileSync(join(ROOT, "ALG2.md"), "utf8");
    assert.match(alg2, /a signature shows which key wrote an assertion\. It does not show that two keys belong to two independent parties\. One holder can have many keys\./);
    assert.match(alg2, /an unsigned withdrawal of a signed body has no effect/);
    assert.match(alg2, /"signed": true/);
    assert.match(alg2, /"unsigned"/);
  });
});
