// Tests for diagnostic refusal reasons (author, publish, run, verify, compare), compare diagnostics and explain paths.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { E, encodeProgram, importFrom, Op, rel, Rule, T, type ProgramSpec } from "../src/author.ts";
import { encodeFile, inspectFile, readFile } from "../src/file.ts";
import { checkProgram } from "../src/program.ts";
import { ar, rec, tx, unhex } from "./hand.ts";
import { decl, I_, opd, program } from "./policy-fixture.ts";

const CLI = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const PROGRAMS = fileURLToPath(new URL("../programs/", import.meta.url));

function cli(args: readonly string[], cwd: string) {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: "utf8", timeout: 60_000 });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}
function cliJson(args: readonly string[], cwd: string) {
  const r = cli(args, cwd);
  assert.equal(r.status, 0, `expected exit 0 for ${args.join(" ")}, got ${r.status}\nstderr: ${r.stderr}\nstdout: ${r.stdout}`);
  return { json: JSON.parse(r.stdout) as Record<string, unknown>, stderr: r.stderr };
}
function withDir<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "rhizomatic-reasons-"));
  try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
const writeJson = (p: string, data: unknown): string => { writeFileSync(p, `${JSON.stringify(data, null, 2)}\n`); return p; };

const UNIT_T = T.record();
const REF_REC = T.record({ ref: T.ref });
const ROLE_REC = T.record({ role: T.text });
const EMPTY_RULE = Rule.rule([], "ignore");

function authorFail(dir: string, name: string, spec: unknown): string {
  const sp = writeJson(join(dir, `${name}.json`), spec);
  const r = cli(["author", "--spec", sp, "--out", join(dir, `${name}.cbor`)], dir);
  assert.notEqual(r.status, 0, `expected refusal for ${name}`);
  return r.stderr;
}

function makeEnv(dir: string) {
  const keysPath = join(dir, "keys.json");
  const { json: pubOut } = cliJson(["keys", "--out", keysPath], dir);
  const pub = pubOut.publicKeys as { author: string; issuer: string; observer: string };
  const trust = { authority: "reader", choice: "01", accepted: [{ issuer: pub.issuer, observer: pub.observer }] };
  const cfg = writeJson(join(dir, "config.json"), {
    store: "./lab.sqlite", keys: "./keys.json",
    containers: { lab: { source: "lab", boundary: "01" }, dir: { source: "dir", boundary: "02" } },
    trust,
  });
  const verifyCfg = writeJson(join(dir, "verify.json"), { trust });
  return { keysPath, pub, trust, cfg, verifyCfg };
}

describe("Item 1: diagnostic refusal reasons across CLI commands", () => {
  test("1a (reachability & slot modes): correct accepts batch slot; run refuses batch slot without batch:true; call refuses indexed->batch", () => {
    withDir((dir) => {
      const { cfg } = makeEnv(dir);
      // Spec 09 §2 permits a batch slot in `correct`; it compiles cleanly.
      const batchCorrect: ProgramSpec = {
        slots: [{ name: "s", mode: "batch" }],
        instructions: [
          { name: "d", ...Op.values(REF_REC, []) },
          { name: "r", ...Op.values(ROLE_REC, []) },
          { name: "c", ...Op.correct(rel("d", "rows"), "s", rel("r", "rows"), "s", "s", EMPTY_RULE) },
        ],
        outputs: [{ name: "out", type: T.set(REF_REC), relation: rel("c", "survivors") }],
      };
      const progPath = join(dir, "batch-correct.cbor");
      const specPath = writeJson(join(dir, "batch-correct.json"), batchCorrect);
      cliJson(["author", "--spec", specPath, "--out", progPath], dir);

      // Running a batch-slot program without batch: true reports invalid-binding with slot name and batch hint.
      const draft = writeJson(join(dir, "d.json"), [{ author: "author", pointers: [{ role: "k", target: { kind: "text", value: "v" }, context: null }] }]);
      cliJson(["import", "--config", cfg, "--container", "lab", "--draft", draft], dir);
      const runIn = writeJson(join(dir, "in.json"), { arguments: {}, slots: { s: ["lab"] }, answers: ["out"], batch: false });
      const runRes = cli(["run", "--config", cfg, "--program", progPath, "--input", runIn], dir);
      assert.notEqual(runRes.status, 0);
      assert.match(runRes.stderr, /invalid-binding at slots\[0\]/);
      assert.match(runRes.stderr, /batch slot "s" requires batch permission/);

      // Mapping an indexed caller slot to a batch child slot refuses at the call instruction.
      const childBytes = readFileSync(progPath);
      const badCall: ProgramSpec = {
        slots: [{ name: "idx", mode: "indexed" }],
        imports: [importFrom("child", childBytes)],
        instructions: [{ name: "invoke", ...Op.call("child", [], [["s", "idx"]], ["out"]) }],
        outputs: [{ name: "out", type: T.set(REF_REC), relation: rel("invoke", "out") }],
      };
      const err = authorFail(dir, "idx-to-batch", badCall);
      assert.match(err, /invalid-program at instructions\[0\]/);
      assert.match(err, /call "invoke" maps indexed slot "idx" to batch slot "s" of import "child"/);
    });
  });

  test("1b: all index read/probe on indexed slot refuses with reason across author, publish and run", () => {
    withDir((dir) => {
      const { cfg } = makeEnv(dir);
      const badAll: ProgramSpec = {
        slots: [{ name: "s", mode: "indexed" }],
        instructions: [
          { name: "u", ...Op.values(UNIT_T, [E.record()]) },
          { name: "scan", ...Op.read("s", "all", rel("u", "rows")) },
        ],
        outputs: [{ name: "out", type: T.set(UNIT_T), relation: rel("u", "rows") }],
      };
      const err = authorFail(dir, "bad-all", badAll);
      assert.match(err, /invalid-program at instructions\[1\]/);
      assert.match(err, /read "scan" uses index "all" on indexed slot "s"; index "all" requires a batch slot/);

      const badProbe: ProgramSpec = {
        slots: [{ name: "s", mode: "indexed" }],
        instructions: [
          { name: "u", ...Op.values(UNIT_T, [E.record()]) },
          { name: "chk", ...Op.probe("s", "all", rel("u", "rows")) },
        ],
        outputs: [{ name: "out", type: T.set(UNIT_T), relation: rel("u", "rows") }],
      };
      const pErr = authorFail(dir, "bad-probe-all", badProbe);
      assert.match(pErr, /invalid-program at instructions\[1\]/);
      assert.match(pErr, /probe "chk" uses index "all" on indexed slot "s"; index "all" requires a batch slot/);

      // Raw CBOR passed to `run` and `describe` prints the same diagnostic sentence.
      const rawBytes = unhex(program({
        params: [decl.param("k", "relation", ar("0d", rec()))],
        slots: [decl.slot("s", "indexed")],
        instructions: [decl.ins("scan", I_.read("s", "all", opd("k")))],
        outputs: [decl.out("out", ar("0d", rec()), opd("k"))],
      }));
      const rawPath = join(dir, "bad-all-raw.cbor");
      writeFileSync(rawPath, rawBytes);
      const runIn = writeJson(join(dir, "raw-in.json"), { arguments: { k: [] }, slots: { s: ["lab"] } });
      const runErr = cli(["run", "--config", cfg, "--program", rawPath, "--input", runIn], dir);
      assert.notEqual(runErr.status, 0);
      assert.match(runErr.stderr, /invalid-program at instructions\[0\]: read "scan" uses index "all" on indexed slot "s"; index "all" requires a batch slot/);
      const descErr = cli(["describe", rawPath], dir);
      assert.notEqual(descErr.status, 0);
      assert.match(descErr.stderr, /invalid-program at instructions\[0\]: read "scan" uses index "all" on indexed slot "s"; index "all" requires a batch slot/);

      // Assembled declarations via `publish` also print the reason when checkProgram fails.
      const goodDrafts = join(dir, "good-drafts.json");
      const validSpec: ProgramSpec = {
        slots: [{ name: "s", mode: "batch" }],
        instructions: [
          { name: "u", ...Op.values(UNIT_T, [E.record()]) },
          { name: "scan", ...Op.read("s", "all", rel("u", "rows")) },
        ],
        outputs: [{ name: "out", type: T.set(UNIT_T), relation: rel("u", "rows") }],
      };
      cliJson(["author", "--spec", writeJson(join(dir, "valid.json"), validSpec), "--drafts", goodDrafts, "--program-id", "p1"], dir);
      const drafts = JSON.parse(readFileSync(goodDrafts, "utf8")) as { author: string; pointers: { role: string; target: { kind: string; value?: string } }[] }[];
      for (const d of drafts) for (const p of d.pointers) if (p.role === "mode") p.target.value = "indexed";
      cliJson(["import", "--config", cfg, "--container", "dir", "--draft", writeJson(join(dir, "bad-drafts.json"), drafts)], dir);
      const pubErr = cli(["publish", "--config", cfg, "--container", "dir", "--program-id", "p1"], dir);
      assert.notEqual(pubErr.status, 0);
      assert.match(pubErr.stderr, /publish refused \(invalid-program at instructions\[1\]\): read "scan" uses index "all" on indexed slot "s"; index "all" requires a batch slot/);
    });
  });

  test("1c: local binder name collision names the colliding local and declaration kind (slot, parameter, instruction, binder)", () => {
    withDir((dir) => {
      const mk = (localName: string, nested = false): ProgramSpec => ({
        parameters: [{ name: "p", kind: "value", type: T.text }],
        slots: [{ name: "s", mode: "indexed" }],
        instructions: [
          { name: "d", ...Op.values(REF_REC, []) },
          { name: "r", ...Op.values(ROLE_REC, []) },
          {
            name: "live",
            ...Op.correct(
              rel("d", "rows"), "s", rel("r", "rows"), "s", "s",
              Rule.rule([
                Rule.when(
                  nested
                    ? E.case(E.field(E.row, "sourceHeader"), E.literal(T.bool, false), "src",
                      E.case(E.field(E.row, "targetHeader"), E.literal(T.bool, false), "src", E.literal(T.bool, true)))
                    : E.case(E.field(E.row, "sourceHeader"), E.literal(T.bool, false), localName, E.literal(T.bool, true)),
                  "suppress",
                ),
              ], "ignore"),
            ),
          },
        ],
        outputs: [{ name: "out", type: T.set(REF_REC), relation: rel("live", "survivors") }],
      });

      const slotErr = authorFail(dir, "col-slot", mk("s"));
      assert.match(slotErr, /invalid-program at instructions\[2\]: local name "s" collides with slot "s" in scope/);

      const paramErr = authorFail(dir, "col-param", mk("p"));
      assert.match(paramErr, /invalid-program at instructions\[2\]: local name "p" collides with parameter "p" in scope/);

      const insErr = authorFail(dir, "col-ins", mk("d"));
      assert.match(insErr, /invalid-program at instructions\[2\]: local name "d" collides with instruction "d" in scope/);

      const bindErr = authorFail(dir, "col-bind", mk("src", true));
      assert.match(bindErr, /invalid-program at instructions\[2\]: local name "src" collides with enclosing local binder "src"/);
    });
  });

  test("1d: invalid-binding at root explains candidate-also-answer and independent candidate", () => {
    withDir((dir) => {
      const { cfg } = makeEnv(dir);
      const draft = writeJson(join(dir, "d.json"), [{ author: "author", pointers: [{ role: "k", target: { kind: "text", value: "v" }, context: null }] }]);
      cliJson(["import", "--config", cfg, "--container", "lab", "--draft", draft], dir);

      const twoOuts: ProgramSpec = {
        slots: [{ name: "s", mode: "indexed" }],
        instructions: [
          { name: "a", ...Op.values(T.record({ x: T.text }), [E.record({ x: E.literal(T.text, "one") })]) },
          { name: "b", ...Op.values(T.record({ x: T.text }), [E.record({ x: E.literal(T.text, "two") })]) },
        ],
        outputs: [
          { name: "ans", type: T.set(T.record({ x: T.text })), relation: rel("a", "rows") },
          { name: "cand", type: T.set(T.record({ x: T.text })), relation: rel("b", "rows") },
        ],
      };
      const progPath = join(dir, "two-outs.cbor");
      cliJson(["author", "--spec", writeJson(join(dir, "two-outs.json"), twoOuts), "--out", progPath], dir);

      const bothIn = writeJson(join(dir, "both.json"), { arguments: {}, slots: { s: ["lab"] }, answers: ["ans", "cand"], candidates: ["cand"] });
      const bothRes = cli(["run", "--config", cfg, "--program", progPath, "--input", bothIn], dir);
      assert.notEqual(bothRes.status, 0);
      assert.match(bothRes.stderr, /invalid-binding at root\): output "cand" cannot be both an answer and a candidate/);

      const indepIn = writeJson(join(dir, "indep.json"), { arguments: {}, slots: { s: ["lab"] }, answers: ["ans"], candidates: ["cand"] });
      const indepRes = cli(["run", "--config", cfg, "--program", progPath, "--input", indepIn], dir);
      assert.notEqual(indepRes.status, 0);
      assert.match(indepRes.stderr, /invalid-binding at root\): candidate output "cand" is not depended on by any selected answer \(ans\)/);
    });
  });

  test("1e: unknown instruction, relation, field, slot, import, and expression/output type mismatches; verify closure refusal", () => {
    withDir((dir) => {
      const { cfg, verifyCfg } = makeEnv(dir);
      const baseRow = T.record({ x: T.number });

      // Unknown instruction in relation operand
      const unkIns = authorFail(dir, "unk-ins", {
        instructions: [{ name: "f", ...Op.where(rel("ghost", "rows"), E.literal(T.bool, true)) }],
        outputs: [{ name: "out", type: T.set(baseRow), relation: rel("f", "rows") }],
      });
      assert.match(unkIns, /invalid-program at instructions\[0\]: unknown instruction "ghost"/);

      // Unknown relation parameter
      const unkRel = authorFail(dir, "unk-rel", {
        instructions: [{ name: "f", ...Op.where(rel("ghost"), E.literal(T.bool, true)) }],
        outputs: [{ name: "out", type: T.set(baseRow), relation: rel("f", "rows") }],
      });
      assert.match(unkRel, /invalid-program at instructions\[0\]: unknown relation parameter "ghost"/);

      // Unknown field on row record
      const unkField = authorFail(dir, "unk-field", {
        instructions: [
          { name: "v", ...Op.values(baseRow, [E.record({ x: E.literal(T.number, 1) })]) },
          { name: "p", ...Op.project(rel("v", "rows"), E.record({ y: E.field(E.row, "missing") })) },
        ],
        outputs: [{ name: "out", type: T.set(T.record({ y: T.number })), relation: rel("p", "rows") }],
      });
      assert.match(unkField, /invalid-program at instructions\[1\]: unknown field "missing" on record \{x\}/);

      // Unknown slot in read & correct
      const unkSlot = authorFail(dir, "unk-slot", {
        instructions: [
          { name: "u", ...Op.values(REF_REC, []) },
          { name: "r", ...Op.read("ghost", "body", rel("u", "rows")) },
        ],
        outputs: [{ name: "out", type: T.set(REF_REC), relation: rel("u", "rows") }],
      });
      assert.match(unkSlot, /invalid-program at instructions\[1\]: read "r" references unknown slot "ghost"/);

      const unkCorrSlot = authorFail(dir, "unk-corr-slot", {
        slots: [{ name: "s", mode: "indexed" }],
        instructions: [
          { name: "d", ...Op.values(REF_REC, []) },
          { name: "r", ...Op.values(ROLE_REC, []) },
          { name: "c", ...Op.correct(rel("d", "rows"), "s", rel("r", "rows"), "ghostH", "s", EMPTY_RULE) },
        ],
        outputs: [{ name: "out", type: T.set(REF_REC), relation: rel("c", "survivors") }],
      });
      assert.match(unkCorrSlot, /invalid-program at instructions\[2\]: correct "c" headers references unknown slot "ghostH"/);

      // Unknown import in call
      const unkImp = authorFail(dir, "unk-imp", {
        instructions: [{ name: "c", ...Op.call("ghostImp", [], [], ["out"]) }],
        outputs: [{ name: "out", type: T.set(baseRow), relation: rel("c", "out") }],
      });
      assert.match(unkImp, /invalid-program at instructions\[0\]: call "c" references unknown import "ghostImp"/);

      // Type mismatch: output relation vs declared output type
      const outMismatch = authorFail(dir, "out-mismatch", {
        instructions: [{ name: "v", ...Op.values(baseRow, [E.record({ x: E.literal(T.number, 1) })]) }],
        outputs: [{ name: "out", type: T.set(T.record({ x: T.text })), relation: rel("v", "rows") }],
      });
      assert.match(outMismatch, /invalid-program at outputs\[0\]: output "out" relation has type Set\(\{x: Number\}\), expected Set\(\{x: Text\}\)/);

      // Type mismatch: values row expression vs declared row type
      const valMismatch = authorFail(dir, "val-mismatch", {
        instructions: [{ name: "v", ...Op.values(baseRow, [E.record({ x: E.literal(T.text, "oops") })]) }],
        outputs: [{ name: "out", type: T.set(baseRow), relation: rel("v", "rows") }],
      });
      assert.match(valMismatch, /invalid-program at instructions\[0\]: values row has type \{x: Text\}, expected \{x: Number\}/);

      // Type mismatch: where predicate must be Bool
      const whereMismatch = authorFail(dir, "where-mismatch", {
        instructions: [
          { name: "v", ...Op.values(baseRow, []) },
          { name: "w", ...Op.where(rel("v", "rows"), E.field(E.row, "x")) },
        ],
        outputs: [{ name: "out", type: T.set(baseRow), relation: rel("w", "rows") }],
      });
      assert.match(whereMismatch, /invalid-program at instructions\[1\]: where predicate must be Bool, got Number/);

      // Unknown instruction operation tag in raw CBOR passed to describe
      const badOpBytes = unhex(program({
        params: [],
        slots: [],
        instructions: [decl.ins("bad", ar(tx("bogus")))],
        outputs: [decl.out("out", ar("0d", rec()), opd("bad", "rows"))],
      }));
      const badOpPath = join(dir, "bad-op.cbor");
      writeFileSync(badOpPath, badOpBytes);
      const badOpRes = cli(["describe", badOpPath], dir);
      assert.notEqual(badOpRes.status, 0);
      assert.match(badOpRes.stderr, /invalid-program at instructions\[0\]: unknown instruction operation "bogus" in "bad"/);

      // Verify / compare report diagnostic reason when an export lacks an imported program.
      const leafSpec: ProgramSpec = {
        instructions: [{ name: "v", ...Op.values(baseRow, [E.record({ x: E.literal(T.number, 7) })]) }],
        outputs: [{ name: "out", type: T.set(baseRow), relation: rel("v", "rows") }],
      };
      const leafEnc = encodeProgram(leafSpec);
      assert.equal(leafEnc.ok, true);
      const leafPath = join(dir, "leaf.cbor");
      writeFileSync(leafPath, leafEnc.bytes);
      const rootSpec: ProgramSpec = {
        imports: [importFrom("leaf", leafEnc.bytes)],
        instructions: [{ name: "c", ...Op.call("leaf", [], [], ["out"]) }],
        outputs: [{ name: "out", type: T.set(baseRow), relation: rel("c", "out") }],
      };
      const rootEnc = encodeProgram(rootSpec);
      assert.equal(rootEnc.ok, true);
      const rootPath = join(dir, "root.cbor");
      writeFileSync(rootPath, rootEnc.bytes);
      const expPath = join(dir, "root-exp.cbor");
      cliJson(["run", "--config", cfg, "--program", rootPath, "--input", writeJson(join(dir, "root-in.json"), {
        imports: ["./leaf.cbor"], arguments: {}, slots: {}, answers: ["out"],
      }), "--export", expPath], dir);
      const raw = readFile(readFileSync(expPath));
      assert.equal(raw.ok, true);
      const insp = inspectFile(readFileSync(expPath));
      assert.equal(insp.ok, true);
      const leafPos = insp.members.find((m) => m.outcome.kind === "program" && Buffer.compare(m.bytes, leafEnc.bytes) === 0)!.position;
      const missingImpPath = join(dir, "missing-imp.cbor");
      writeFileSync(missingImpPath, encodeFile(raw.members.filter((_, i) => i !== leafPos)).bytes);
      const verErr = cli(["verify", "--config", verifyCfg, "--file", missingImpPath], dir);
      assert.notEqual(verErr.status, 0);
      assert.match(verErr.stderr, /invalid-program at imports\[0\]: import "leaf" program pin is missing/);
      const cmpErr = cli(["compare", "--config", verifyCfg, "--before", missingImpPath, "--after", expPath], dir);
      assert.notEqual(cmpErr.status, 0);
      assert.match(cmpErr.stderr, /invalid-program at imports\[0\]: import "leaf" program pin is missing/);

      // Refusal objects keep exact own enumerable keys (diagnostic why stays out of band).
      const chk = checkProgram(badOpBytes);
      assert.equal(chk.ok, false);
      assert.deepEqual(Object.keys(chk).sort(), ["ok", "reason", "site"]);
    });
  });
});

describe("Item 2 & Item 3: compare diagnostics (shape + withdrawals) and explain import paths + instruction names", () => {
  test("compare prints required and actual shapes on incompatible-comparison", () => {
    withDir((dir) => {
      const { cfg, verifyCfg } = makeEnv(dir);
      const draft = writeJson(join(dir, "d.json"), [{ author: "author", pointers: [{ role: "note", target: { kind: "text", value: "hi" }, context: null }] }]);
      cliJson(["import", "--config", cfg, "--container", "lab", "--draft", draft], dir);
      const censusIn = writeJson(join(dir, "census-in.json"), { arguments: { ask: [{}] }, slots: { u: ["lab"] }, answers: ["catalog"], candidates: ["headers"], batch: true });
      const censusExp = join(dir, "census.cbor");
      cliJson(["run", "--config", cfg, "--program", join(PROGRAMS, "census.cbor"), "--input", censusIn, "--export", censusExp], dir);
      const incompat = cli(["compare", "--config", verifyCfg, "--before", censusExp, "--after", censusExp], dir);
      assert.notEqual(incompat.status, 0);
      assert.match(incompat.stderr, /incompatible-comparison/);
      assert.match(incompat.stderr, /Set\(\{question: Q, verdict: V\}\)/);
      assert.match(incompat.stderr, /Set\(\{question: Q, verdict: V, witness: W\}\)/);
      assert.match(incompat.stderr, /before --verdict "catalog" = Set\(\{ref: Ref\}\)/);
      assert.match(incompat.stderr, /--support "headers" = Set\(\{key: \{\}, value:/);
    });
  });

  test("compare reports withdrawing and withdrawn Refs for removed verdict/support rows, and omits withdrawals on rule-only change; explain reports import paths and instruction names", () => {
    withDir((dir) => {
      const { cfg, verifyCfg } = makeEnv(dir);
      const d1 = writeJson(join(dir, "d1.json"), [
        { author: "author", pointers: [{ role: "claim", target: { kind: "text", value: "alpha" }, context: null }] },
        { author: "author", pointers: [{ role: "claim", target: { kind: "text", value: "beta" }, context: null }] },
      ]);
      const imp1 = cliJson(["import", "--config", cfg, "--container", "lab", "--draft", d1], dir);
      const [refA, refB] = imp1.json.refs as [string, string];
      const d2 = writeJson(join(dir, "d2.json"), [
        { author: "author", pointers: [{ role: "negates", target: { kind: "ref", address: refB }, context: null }] },
      ]);
      const imp2 = cliJson(["import", "--config", cfg, "--container", "lab", "--draft", d2], dir);
      const withdrawRef = (imp2.json.refs as string[])[0]!;

      // Build a 2-level import program: root -> mid -> leaf (uses `correct` to drop withdrawn claims).
      const leafSpec: ProgramSpec = {
        slots: [{ name: "every", mode: "batch" }, { name: "s", mode: "indexed" }],
        instructions: [
          { name: "unit", ...Op.values(UNIT_T, [E.record()]) },
          { name: "scanAll", ...Op.read("every", "all", rel("unit", "rows")) },
          { name: "ids", ...Op.project(rel("scanAll", "rows"), E.record({ ref: E.field(E.field(E.row, "value"), "ref") })) },
          { name: "ptrs", ...Op.read("s", "pointers", rel("ids", "rows")) },
          { name: "claims", ...Op.where(rel("ptrs", "rows"), E.eq(E.field(E.field(E.row, "value"), "role"), E.literal(T.text, "claim"))) },
          { name: "seeds", ...Op.project(rel("claims", "rows"), E.record({ ref: E.field(E.field(E.row, "value"), "ref") })) },
          { name: "negRole", ...Op.values(ROLE_REC, [E.record({ role: E.literal(T.text, "negates") })]) },
          { name: "standing", ...Op.correct(rel("seeds", "rows"), "s", rel("negRole", "rows"), "s", "s", Rule.rule([], "suppress")) },
          { name: "joined", ...Op.join(rel("standing", "survivors"), rel("scanAll", "rows"), E.field(E.row, "ref"), E.field(E.field(E.row, "value"), "ref")) },
          { name: "outLeaf", ...Op.project(rel("joined", "rows"), E.record({ ref: E.field(E.field(E.row, "left"), "ref") })) },
        ],
        outputs: [{ name: "live", type: T.set(REF_REC), relation: rel("outLeaf", "rows") }],
      };
      const leafEnc = encodeProgram(leafSpec);
      assert.equal(leafEnc.ok, true);
      writeFileSync(join(dir, "leaf.cbor"), leafEnc.bytes);

      const midFull: ProgramSpec = {
        slots: [{ name: "every", mode: "batch" }, { name: "s", mode: "indexed" }],
        imports: [importFrom("leaf", leafEnc.bytes)],
        instructions: [
          { name: "runLeaf", ...Op.call("leaf", [], [["every", "every"], ["s", "s"]], ["live"]) },
          { name: "readClaims", ...Op.read("s", "pointers", rel("runLeaf", "live")) },
          { name: "withLeaf", ...Op.join(rel("readClaims", "rows"), rel("runLeaf", "live"), E.field(E.field(E.row, "value"), "ref"), E.field(E.row, "ref")) },
          {
            name: "proj",
            ...Op.project(rel("withLeaf", "rows"), E.record({
              ref: E.field(E.field(E.row, "right"), "ref"),
              target: E.field(E.field(E.field(E.row, "left"), "value"), "target"),
            })),
          },
        ],
        outputs: [{ name: "rows", type: T.set(T.record({ ref: T.ref, target: T.target })), relation: rel("proj", "rows") }],
      };
      const midEnc = encodeProgram(midFull);
      assert.equal(midEnc.ok, true);
      writeFileSync(join(dir, "mid.cbor"), midEnc.bytes);

      const makeRoot = (verdictVal: boolean): Uint8Array => {
        const spec: ProgramSpec = {
          slots: [{ name: "every", mode: "batch" }, { name: "s", mode: "indexed" }],
          imports: [importFrom("mid", midEnc.bytes)],
          instructions: [
            { name: "fromMid", ...Op.call("mid", [], [["every", "every"], ["s", "s"]], ["rows"]) },
            {
              name: "sup",
              ...Op.project(rel("fromMid", "rows"), E.record({
                question: E.field(E.row, "target"),
                verdict: E.literal(T.bool, verdictVal),
                witness: E.field(E.row, "ref"),
              })),
            },
            {
              name: "ver",
              ...Op.project(rel("sup", "rows"), E.record({
                question: E.field(E.row, "question"),
                verdict: E.field(E.row, "verdict"),
              })),
            },
          ],
          outputs: [
            { name: "verdicts", type: T.set(T.record({ question: T.target, verdict: T.bool })), relation: rel("ver", "rows") },
            { name: "support", type: T.set(T.record({ question: T.target, verdict: T.bool, witness: T.ref })), relation: rel("sup", "rows") },
          ],
        };
        const enc = encodeProgram(spec);
        assert.equal(enc.ok, true);
        return enc.bytes;
      };
      const rootTrue = join(dir, "root-true.cbor"), rootFalse = join(dir, "root-false.cbor");
      writeFileSync(rootTrue, makeRoot(true));
      writeFileSync(rootFalse, makeRoot(false));

      const runIn = writeJson(join(dir, "run-in.json"), {
        imports: ["./mid.cbor", "./leaf.cbor"],
        arguments: {}, slots: { every: ["lab"], s: ["lab"] },
        answers: ["verdicts"], candidates: ["support"], batch: true,
      });
      const exp1 = join(dir, "exp-r1.cbor"), exp2 = join(dir, "exp-r2.cbor"), exp2False = join(dir, "exp-r2-false.cbor");
      cliJson(["run", "--config", cfg, "--program", rootTrue, "--input", runIn, "--rev", "lab=1", "--export", exp1], dir);
      cliJson(["run", "--config", cfg, "--program", rootTrue, "--input", runIn, "--rev", "lab=2", "--export", exp2], dir);
      cliJson(["run", "--config", cfg, "--program", rootFalse, "--input", runIn, "--rev", "lab=2", "--export", exp2False], dir);

      // Compare rev 1 -> rev 2: removed verdict for beta is attributed to withdrawRef withdrawing refB.
      const cmp = cliJson(["compare", "--config", verifyCfg, "--before", exp1, "--after", exp2], dir);
      assert.deepEqual(cmp.json.withdrawals, [{ change: "removedVerdicts", withdrawn: refB, by: withdrawRef }]);
      assert.ok(cmp.stderr.includes(refB) && cmp.stderr.includes(withdrawRef));

      // Compare rev 2 (true) -> rev 2 (false): rule change with no new withdrawal has no withdrawals field.
      const cmpRule = cliJson(["compare", "--config", verifyCfg, "--before", exp2, "--after", exp2False], dir);
      assert.equal("withdrawals" in cmpRule.json, false);

      // Also test removedSupport withdrawal using a shared question ("all") so verdict stays while support witness drops.
      const sharedSpec: ProgramSpec = {
        slots: [{ name: "every", mode: "batch" }, { name: "s", mode: "indexed" }],
        imports: [importFrom("leaf", leafEnc.bytes)],
        instructions: [
          { name: "fromLeaf", ...Op.call("leaf", [], [["every", "every"], ["s", "s"]], ["live"]) },
          {
            name: "sup",
            ...Op.project(rel("fromLeaf", "live"), E.record({
              question: E.literal(T.text, "any"),
              verdict: E.literal(T.bool, true),
              witness: E.field(E.row, "ref"),
            })),
          },
          { name: "ver", ...Op.project(rel("sup", "rows"), E.record({ question: E.field(E.row, "question"), verdict: E.field(E.row, "verdict") })) },
        ],
        outputs: [
          { name: "verdicts", type: T.set(T.record({ question: T.text, verdict: T.bool })), relation: rel("ver", "rows") },
          { name: "support", type: T.set(T.record({ question: T.text, verdict: T.bool, witness: T.ref })), relation: rel("sup", "rows") },
        ],
      };
      const sharedEnc = encodeProgram(sharedSpec);
      assert.equal(sharedEnc.ok, true);
      const sharedPath = join(dir, "shared.cbor");
      writeFileSync(sharedPath, sharedEnc.bytes);
      const sharedIn = writeJson(join(dir, "shared-in.json"), {
        imports: ["./leaf.cbor"], arguments: {}, slots: { every: ["lab"], s: ["lab"] },
        answers: ["verdicts"], candidates: ["support"], batch: true,
      });
      const sh1 = join(dir, "sh1.cbor"), sh2 = join(dir, "sh2.cbor");
      cliJson(["run", "--config", cfg, "--program", sharedPath, "--input", sharedIn, "--rev", "lab=1", "--export", sh1], dir);
      cliJson(["run", "--config", cfg, "--program", sharedPath, "--input", sharedIn, "--rev", "lab=2", "--export", sh2], dir);
      const cmpSup = cliJson(["compare", "--config", verifyCfg, "--before", sh1, "--after", sh2], dir);
      assert.deepEqual(cmpSup.json.withdrawals, [{ change: "removedSupport", withdrawn: refB, by: withdrawRef }]);

      // Explain on 2-level import program reports import path ("root/mid", "root/mid/leaf") and instruction names.
      const exp = cliJson(["explain", "--config", verifyCfg, "--file", exp2, "--output", "support", "--row", "0"], dir);
      const reads = exp.json.reads as { program: string; instruction: number; instructionName: string; operation: string }[];
      assert.ok(reads.some((r) => r.program === "root/mid" && r.instructionName === "readClaims" && r.operation === "read"), JSON.stringify(reads));
      assert.ok(reads.some((r) => r.program === "root/mid/leaf" && r.instructionName === "ptrs" && r.operation === "read"), JSON.stringify(reads));
      assert.ok(reads.some((r) => r.program === "root/mid/leaf" && r.instructionName === "scanAll" && r.operation === "read"), JSON.stringify(reads));
      assert.deepEqual(exp.json.refs, [refA]);

      // Explain on shared program traces directly into root/leaf (ptrs + scanAll).
      const expLeaf = cliJson(["explain", "--config", verifyCfg, "--file", sh2, "--output", "support", "--row", "0"], dir);
      const leafReads = expLeaf.json.reads as { program: string; instruction: number; instructionName: string; operation: string }[];
      assert.ok(leafReads.some((r) => r.program === "root/leaf" && r.instructionName === "ptrs" && r.operation === "read"), JSON.stringify(leafReads));
      assert.ok(leafReads.some((r) => r.program === "root/leaf" && r.instructionName === "scanAll" && r.operation === "read"), JSON.stringify(leafReads));
    });
  });
});
