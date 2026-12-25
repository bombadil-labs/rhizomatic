// Tests for ./author, internal/program/encode.ts, CLI author command and ALG2.md "Write a program".

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { sha256 } from "../src/assertion.ts";
import { authorReference, E, encodeProgram, importFrom, Op, parseTarget, parseValue, Red, rel, Rule, T, type ProgramSpec } from "../src/author.ts";
import {
  encodeCallArguments, encodeCallSources, encodeExpression, encodeInterface, encodeOperation,
  encodeReducers, encodeRule, encodeType,
} from "../src/internal/program/encode.ts";
import { ExecutionLimit } from "../src/limits.ts";
import { checkProgram, programInstruction, programInterface, resolveProgram } from "../src/program.ts";
import type { ValueType } from "../src/value.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const PROGRAMS = fileURLToPath(new URL("../programs/", import.meta.url));
const CLI = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const readProg = (name: string) => new Uint8Array(readFileSync(join(PROGRAMS, `${name}.cbor`)));
const readSpec = (name: string) => JSON.parse(readFileSync(join(PROGRAMS, `${name}.json`), "utf8")) as ProgramSpec;

function withDir<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "rhizomatic-author-"));
  try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** Builds census using helpers (unsorted record fields to verify canonical sorting). */
function buildCensusWithHelpers(): ProgramSpec {
  const askT = T.set(T.record());
  const headerT = T.record({
    upper: T.option(T.time), ref: T.ref, profile: T.text, lower: T.option(T.time),
    generation: T.number, authored: T.option(T.time), author: T.key,
  });
  return {
    parameters: [{ name: "ask", kind: "relation", type: askT }],
    slots: [{ name: "u", mode: "batch" }],
    instructions: [
      { name: "check", ...Op.probe("u", "all", rel("ask")) },
      { name: "fetch", ...Op.read("u", "all", rel("ask")) },
      { name: "refs", ...Op.project(rel("fetch", "rows"), E.record({ ref: E.field(E.field(E.row, "value"), "ref") })) },
    ],
    outputs: [
      { name: "catalog", type: T.set(T.record({ ref: T.ref })), relation: rel("refs", "rows") },
      { name: "reports", type: T.set(T.record({ qualification: T.text, key: T.record(), disposition: T.text, component: T.text })), relation: rel("check", "rows") },
      { name: "headers", type: T.set(T.record({ value: headerT, key: T.record() })), relation: rel("fetch", "rows") },
    ],
  };
}

/** Builds policy using helpers (intentionally unsorted fields in records to exercise sorting). */
function buildPolicyWithHelpers(): ProgramSpec {
  const uT = T.record({ scope: T.entity, purpose: T.text, lab: T.entity, account: T.text });
  const rT = T.record({ use: uT, members: T.set(T.key), edition: T.entity });
  const gT = T.record({ roster: rT, revision: T.ref });
  const iT = T.set(T.record({ ref: T.ref }));
  const qT = T.record({ use: uT, ref: T.ref });
  const vT = T.set(T.record({ verdict: T.bool, question: qT }));
  const wT = T.set(T.record({ witness: T.ref, verdict: T.bool, question: qT }));
  const val = E.field(E.row, "value");
  const refF = E.field(val, "ref");
  const authorF = E.field(val, "author");
  const signerF = E.field(val, "signer");
  const g = E.param("g");
  const roster = E.field(g, "roster");
  const question = E.record({ use: E.field(roster, "use"), ref: refF });
  return {
    parameters: [{ name: "q", kind: "relation", type: iT }, { name: "g", kind: "value", type: gT }],
    slots: [{ name: "s", mode: "indexed" }],
    instructions: [
      { name: "h", ...Op.read("s", "body", rel("q")) },
      { name: "p", ...Op.read("s", "proof", rel("q")) },
      { name: "v", ...Op.match(rel("h", "rows"), rel("p", "rows"), E.tuple(refF, authorF), E.tuple(refF, signerF), "present") },
      { name: "m", ...Op.where(rel("v", "rows"), E.member(authorF, E.field(roster, "members"))) },
      { name: "w", ...Op.project(rel("m", "rows"), E.record({ witness: E.field(g, "revision"), verdict: E.literal(T.bool, true), question })) },
      { name: "d", ...Op.project(rel("w", "rows"), E.record({ verdict: E.field(E.row, "verdict"), question: E.field(E.row, "question") })) },
    ],
    outputs: [
      { name: "verdicts", type: vT, relation: rel("d", "rows") },
      { name: "support", type: wT, relation: rel("w", "rows") },
    ],
  };
}

describe("Proof 1: byte identity for all six shipped programs and helpers", () => {
  for (const name of ["census", "policy", "one", "two", "connect", "loose"] as const) {
    test(`${name}.json encodes byte-identically to ${name}.cbor and survives JSON round-trip`, () => {
      const want = readProg(name);
      const spec = readSpec(name);
      const res = encodeProgram(spec);
      assert.equal(res.ok, true, res.ok ? "" : `${name}: ${res.reason}`);
      assert.equal(Buffer.compare(res.bytes, want), 0, `${name}.json bytes differ from ${name}.cbor`);
      assert.equal(hex(res.pin), hex(sha256(want)));
      const checked = checkProgram(want);
      assert.equal(checked.ok, true);
      assert.deepEqual(res.interface, programInterface(checked.plan));
      const again = encodeProgram(JSON.parse(JSON.stringify(spec)));
      assert.equal(again.ok, true);
      assert.equal(Buffer.compare(again.bytes, want), 0);
    });
  }

  test("census and policy built with helpers produce exact shipped bytes and survive JSON round-trip", () => {
    for (const [name, spec] of [["census", buildCensusWithHelpers()], ["policy", buildPolicyWithHelpers()]] as const) {
      const want = readProg(name);
      const res = encodeProgram(spec);
      assert.equal(res.ok, true, res.ok ? "" : `${name}: ${res.reason}`);
      assert.equal(Buffer.compare(res.bytes, want), 0, `helper ${name} bytes differ from shipped ${name}.cbor`);
      assert.equal(hex(res.pin), hex(sha256(want)));
      const rt = encodeProgram(JSON.parse(JSON.stringify(spec)));
      assert.equal(rt.ok, true);
      assert.equal(Buffer.compare(rt.bytes, want), 0);
    }
  });

  test("importFrom extracts pin and interface from child bytes, honours limits and resolves a call graph", () => {
    const policyBytes = readProg("policy");
    const imp = importFrom("eligible", policyBytes);
    assert.equal(imp.pin, hex(sha256(policyBytes)));
    const oneSpec = readSpec("one");
    assert.deepEqual(imp, oneSpec.imports![0]);
    assert.throws(() => importFrom("eligible", policyBytes, { itemOctets: 10 }), ExecutionLimit);

    const parent: ProgramSpec = {
      parameters: oneSpec.imports![0]!.interface.parameters,
      slots: [{ name: "lab", mode: "indexed" }],
      imports: [imp],
      instructions: [{
        name: "c",
        ...Op.call("eligible", [
          { name: "q", kind: "relation", argument: rel("q") },
          { name: "g", kind: "value", argument: E.param("g") },
        ], [["s", "lab"]], ["verdicts"]),
      }],
      outputs: [{ name: "out", type: oneSpec.imports![0]!.interface.outputs[0]!.type, relation: rel("c", "verdicts") }],
    };
    const enc = encodeProgram(JSON.parse(JSON.stringify(parent)));
    assert.equal(enc.ok, true, enc.ok ? "" : enc.reason);
    const graph = resolveProgram(enc.pin, (pin) => {
      const h = hex(pin);
      return h === hex(enc.pin) ? [enc.bytes] : h === imp.pin ? [policyBytes] : [];
    });
    assert.equal(graph.ok, true, graph.ok ? "" : graph.reason);
    assert.throws(() => importFrom("bad", Uint8Array.of(0x80)), /refused/);
  });

  test("all 15 operations, 6 reducers, 4 rule forms, unified lossless JSON literals, pairs form, empty names and UTF-8 sorting", () => {
    const refT = T.set(T.record([["ref", T.ref]]));
    const roleT = T.set(T.record([["role", T.text]]));
    const edgeT = T.set(T.record({ from: T.ref, to: T.ref }));
    const seedT = T.set(T.record({ vertex: T.ref }));
    const pairT = T.set(T.record([["v", T.number], ["k", T.number]]));
    const kDomT = T.set(T.record({ key: T.number }));
    const locKeyT = T.set(T.record({ locator: T.text, scheme: T.text }));
    const authKeyT = T.set(T.record({ author: T.key }));
    const big = "9007199254740993";
    const refHex = "11".repeat(32);
    const keyHex = "22".repeat(32);
    const fullSpec: ProgramSpec = {
      parameters: [
        { name: "r1", kind: "relation", type: refT },
        { name: "r2", kind: "relation", type: refT },
        { name: "roles", kind: "relation", type: roleT },
        { name: "seeds", kind: "relation", type: seedT },
        { name: "edges", kind: "relation", type: edgeT },
        { name: "p", kind: "relation", type: pairT },
        { name: "kd", kind: "relation", type: kDomT },
        { name: "locs", kind: "relation", type: locKeyT },
        { name: "auths", kind: "relation", type: authKeyT },
      ],
      slots: [{ name: "s", mode: "indexed" }],
      instructions: [
        { name: "u", ...Op.union(rel("r1"), rel("r2")) },
        { name: "w", ...Op.walk(rel("seeds"), rel("edges")) },
        { name: "d", ...Op.discover("s", rel("u", "rows"), rel("roles"), "whole-and-parts") },
        { name: "dw", ...Op.discover("s", rel("u", "rows"), rel("roles"), "whole") },
        { name: "ma", ...Op.match(rel("r1"), rel("r2"), E.field(E.row, "ref"), E.field(E.row, "ref"), "absent") },
        { name: "rloc", ...Op.read("s", "location", rel("locs")) },
        { name: "rauth", ...Op.read("s", "author", rel("auths")) },
        { name: "j", ...Op.join(rel("r1"), rel("r2"), E.field(E.row, "ref"), E.field(E.row, "ref")) },
        { name: "a", ...Op.attach(rel("r1"), rel("r2"), E.field(E.row, "ref"), E.field(E.row, "ref")) },
        {
          name: "sum",
          ...Op.summarize(rel("kd"), rel("p"), E.field(E.row, "k"), [
            ["", Red.count()],
            ["col", Red.collect(E.field(E.row, "v"))],
            ["lst", Red.list(E.field(E.row, "v"), [[E.field(E.row, "v"), "asc"]])],
            ["fst", Red.first([[E.field(E.row, "v"), "desc"]])],
            ["tot", Red.sum(E.field(E.row, "v"))],
            ["avg", Red.mean(E.field(E.row, "v"))],
          ]),
        },
        {
          name: "lits",
          ...Op.values(T.record([
            // U+10000 > U+E000 in Unicode scalar / UTF-8 order, opposite to UTF-16 code-unit order.
            ["\u{10000}", T.bool], ["\ue000", T.bool], ["", T.text],
            ["b", T.bytes], ["e", T.entity], ["ex", T.external], ["k", T.key],
            ["n1", T.number], ["n2", T.number], ["n3", T.number],
            ["o", T.occurrence], ["optN", T.option(T.text)], ["optS", T.option(T.text)],
            ["r", T.ref], ["t", T.time], ["tg", T.target], ["tup", T.tuple(T.text, T.number)],
            ["ls", T.list(T.number)], ["st", T.set(T.number)], ["setLit", T.set(T.number)],
          ]), [E.record([
            ["\u{10000}", E.literal(T.bool, true)], ["\ue000", E.literal(T.bool, false)], ["", E.literal(T.text, "empty-key")],
            ["b", E.literal(T.bytes, { media: "application/octet-stream", contents: "" })],
            ["e", E.literal(T.entity, "deadbeef")],
            ["ex", E.literal(T.external, { scheme: "at", locator: "x", version: "1" })],
            ["k", E.literal(T.key, keyHex)],
            ["n1", E.literal(T.number, "4/5")],
            ["n2", E.literal(T.number, big)],
            ["n3", E.add(E.sub(E.mul(E.literal(T.number, 2), E.literal(T.number, 3)), E.literal(T.number, 1)), E.literal(T.number, 0))],
            ["o", E.literal(T.occurrence, { address: refHex, position: big })],
            ["optN", E.literal(T.option(T.text), null)],
            ["optS", E.literal(T.option(T.text), { some: "hi" })],
            ["r", E.literal(T.ref, refHex)],
            ["t", E.literal(T.time, "-1000")],
            ["tg", E.literal(T.target, { kind: "number", numerator: -3, denominator: 5 })],
            ["tup", E.literal(T.tuple(T.text, T.number), ["a", "7"])],
            ["ls", E.list(T.number, [E.literal(T.number, 1), E.literal(T.number, 2)])],
            ["st", E.set(T.number, [E.literal(T.number, 2), E.literal(T.number, 1)])],
            ["setLit", E.literal(T.set(T.number), [1, "4/5", big])],
          ])]),
        },
        {
          name: "proj",
          ...Op.project(rel("lits", "rows"), E.record({
            emptyField: E.field(E.row, ""),
            chk: E.and(
              E.is("number", E.field(E.row, "tg")),
              E.and(
                E.prefix(E.field(E.field(E.row, "tup"), 0), E.literal(T.text, "a")),
                E.if(E.literal(T.bool, true), E.lt(E.literal(T.number, 1), E.literal(T.number, 2)), E.ge(E.literal(T.number, 2), E.literal(T.number, 1))),
              ),
            ),
            div: E.div(E.literal(T.number, 1), E.literal(T.number, 2)),
            occ: E.occurrence(E.field(E.row, "r"), E.literal(T.number, 0)),
          })),
        },
        {
          name: "corr",
          ...Op.correct(rel("u", "rows"), "s", rel("roles"), "s", "s", Rule.rule([
            Rule.when(Rule.matching(E.eq(E.field(E.field(E.row, "p"), "role"), E.literal(T.text, "negates"))), "suppress"),
            Rule.when(Rule.pointer(E.le(E.field(E.field(E.row, "p"), "position"), E.literal(T.number, 1))), "dispute"),
            Rule.when(Rule.exists(rel("r1"), E.field(E.row, "source"), E.field(E.row, "ref"), E.literal(T.bool, true)), "ignore"),
            Rule.when(Rule.correlate(rel("r2"), E.field(E.field(E.row, "pair"), "target"), E.field(E.row, "ref"), E.literal(T.bool, true)), "suppress"),
          ], "ignore")),
        },
      ],
      outputs: [
        { name: "outU", type: refT, relation: rel("u", "rows") },
        { name: "outW", type: seedT, relation: rel("w", "rows") },
        { name: "outD", type: T.set(T.record({ context: T.option(T.text), position: T.number, ref: T.ref, role: T.text, target: T.target })), relation: rel("d", "rows") },
        { name: "outDW", type: T.set(T.record({ context: T.option(T.text), position: T.number, ref: T.ref, role: T.text, target: T.target })), relation: rel("dw", "rows") },
        { name: "outMA", type: refT, relation: rel("ma", "rows") },
        { name: "outLoc", type: T.set(T.record({ key: T.record({ locator: T.text, scheme: T.text }), value: T.record({ context: T.option(T.text), position: T.number, ref: T.ref, role: T.text, target: T.target }) })), relation: rel("rloc", "rows") },
        { name: "outAuth", type: T.set(T.record({ key: T.record({ author: T.key }), value: authorReference().indexes.author.row })), relation: rel("rauth", "rows") },
        { name: "outJ", type: T.set(T.record({ left: T.record({ ref: T.ref }), right: T.record({ ref: T.ref }) })), relation: rel("j", "rows") },
        { name: "outA", type: T.set(T.record({ left: T.record({ ref: T.ref }), right: T.option(T.record({ ref: T.ref })) })), relation: rel("a", "rows") },
        { name: "outS", type: T.set(T.record([["", T.number], ["avg", T.option(T.number)], ["col", T.set(T.number)], ["fst", T.option(T.record({ k: T.number, v: T.number }))], ["key", T.number], ["lst", T.list(T.number)], ["tot", T.option(T.number)]])), relation: rel("sum", "rows") },
        { name: "outP", type: T.set(T.record({ chk: T.bool, div: T.option(T.number), emptyField: T.text, occ: T.option(T.occurrence) })), relation: rel("proj", "rows") },
        { name: "outC", type: refT, relation: rel("corr", "survivors") },
      ],
    };
    const res = encodeProgram(JSON.parse(JSON.stringify(fullSpec)));
    assert.equal(res.ok, true, res.ok ? "" : `${res.reason} ${JSON.stringify(res.site)}`);
    const buf = Buffer.from(res.bytes);
    assert.ok(buf.indexOf(Buffer.from("\ue000", "utf8")) < buf.indexOf(Buffer.from("\u{10000}", "utf8")), "record fields must sort by Unicode scalar / UTF-8 order");
    const plan = checkProgram(res.bytes);
    assert.equal(plan.ok, true);
    const sumIns = programInstruction(plan.plan, 9);
    assert.deepEqual(sumIns.reducers, ["", "col", "lst", "fst", "tot", "avg"]);
    assert.deepEqual(sumIns.reducerTags, ["count", "collect", "list", "first", "sum", "mean"]);
    assert.deepEqual(sumIns.reducerDirections, [null, null, ["asc"], ["desc"], null, null]);
    assert.equal(programInstruction(plan.plan, 2).discover?.mode, "whole-and-parts");
    assert.equal(programInstruction(plan.plan, 3).discover?.mode, "whole");
    assert.equal(programInstruction(plan.plan, 4).mode, "absent");
    assert.equal(programInstruction(plan.plan, 5).index, "location");
    assert.equal(programInstruction(plan.plan, 6).index, "author");
  });

  test("internal part encoders and shared parseTarget/parseValue helpers work directly", () => {
    assert.deepEqual(encodeType(T.ref), Uint8Array.of(0x06));
    assert.deepEqual(encodeType(T.tuple()), encodeType(T.record()));
    assert.ok(encodeExpression(E.field(E.row, "ref")).length > 0);
    assert.ok(encodeReducers([["c", Red.count()], ["s", Red.sum(E.field(E.row, "x"))]]).length > 0);
    assert.ok(encodeRule(Rule.rule([Rule.when(E.literal(T.bool, true), "suppress")], "ignore")).length > 0);
    assert.ok(encodeCallArguments([{ name: "q", kind: "relation", argument: rel("q") }, { name: "x", kind: "value", argument: E.param("x") }]).length > 0);
    assert.ok(encodeCallSources([["s", "lab"]]).length > 0);
    const policy = checkProgram(readProg("policy"));
    assert.equal(policy.ok, true);
    assert.ok(encodeInterface(programInterface(policy.plan)).length > 0);
    assert.ok(encodeOperation(Op.read("s", "body", rel("q"))).length > 0);
    assert.equal(parseTarget({ kind: "number", numerator: 4, denominator: 5 }).ok, true);
    assert.equal(parseValue(T.number, "4/5").ok, true);
    assert.equal(parseValue(T.option(T.text), { some: "x" }).ok, true);
    assert.equal(parseValue(T.set(T.number), [1, 1]).ok, false);
  });
});

describe("Proof 2: refusals, set repeats, reviewer mutants and resource limits", () => {
  const baseOut = [{ name: "o", type: T.set(T.record({ ref: T.ref })), relation: rel("r") }];
  const baseParam = [{ name: "r", kind: "relation" as const, type: T.set(T.record({ ref: T.ref })) }];

  test("validation refusals cover all fault kinds, single value dialect, set repeats and lone surrogates", () => {
    const cases: readonly [string, unknown, RegExp][] = [
      ["non-object", null, /program: must be an object/],
      ["primitive", 42, /program: must be an object/],
      ["extra root field", { parameters: baseParam, outputs: baseOut, bogus: 1 }, /program\.bogus: unknown field/],
      ["missing outputs", { parameters: baseParam }, /program\.outputs: missing field/],
      ["unknown op", { parameters: baseParam, instructions: [{ name: "x", op: "nope" }], outputs: baseOut }, /instructions\[0\]\.op: unknown operation/],
      ["prototype op", { parameters: baseParam, instructions: [{ name: "x", op: "toString" }], outputs: baseOut }, /instructions\[0\]\.op: unknown operation/],
      ["missing op field", { parameters: baseParam, slots: [{ name: "s", mode: "indexed" }], instructions: [{ name: "x", op: "read", slot: "s", index: "body" }], outputs: baseOut }, /instructions\[0\]\.keys: missing field/],
      ["extra op field", { parameters: baseParam, instructions: [{ name: "x", op: "where", input: ["r"], expr: ["literal", T.bool, true], extra: 1 }], outputs: baseOut }, /instructions\[0\]\.extra: unknown field/],
      ["wrong type kind", { parameters: [{ name: "x", kind: "value", type: { kind: "int" } }], outputs: baseOut }, /parameters\[0\]\.type\.kind: unknown type kind/],
      ["numeric kind in extract", { parameters: baseParam, instructions: [{ name: "x", op: "where", input: ["r"], expr: ["extract", 1, ["row"]] }], outputs: baseOut }, /instructions\[0\]\.expr\[1\]: unknown scalar kind/],
      ["target in inject", { parameters: baseParam, instructions: [{ name: "x", op: "where", input: ["r"], expr: ["inject", "target", ["row"]] }], outputs: baseOut }, /instructions\[0\]\.expr\[1\]: unknown scalar kind/],
      ["prototype expr tag", { parameters: baseParam, instructions: [{ name: "x", op: "where", input: ["r"], expr: ["constructor"] }], outputs: baseOut }, /unknown expression tag/],
      ["unknown reducer", { parameters: baseParam, instructions: [{ name: "x", op: "summarize", keys: ["r"], input: ["r"], group: ["row"], reducers: [["a", ["median"]]] }], outputs: baseOut }, /unknown reducer/],
      ["non-hex pin", { parameters: baseParam, imports: [{ name: "i", pin: "ZZ".repeat(32), interface: { parameters: [], slots: [], outputs: [{ name: "o", type: T.set(T.record()) }] } }], outputs: baseOut }, /imports\[0\]\.pin: must be 32 octets/],
      ["uppercase hex literal", { parameters: baseParam, instructions: [{ name: "x", op: "where", input: ["r"], expr: ["eq", ["field", ["row"], "ref"], ["literal", T.ref, "AA".repeat(32)]] }], outputs: baseOut }, /instructions\[0\]\.expr\[2\]\[2\]: must be 32 octets/],
      ["short ref literal", { parameters: baseParam, instructions: [{ name: "x", op: "where", input: ["r"], expr: ["eq", ["field", ["row"], "ref"], ["literal", T.ref, "0102"]] }], outputs: baseOut }, /must be 32 octets/],
      ["unreduced rational string", { parameters: baseParam, instructions: [{ name: "x", op: "where", input: ["r"], expr: ["eq", ["literal", T.number, "2/4"], ["literal", T.number, 1]] }], outputs: baseOut }, /invalid literal value/],
      ["zero denominator string", { parameters: baseParam, instructions: [{ name: "x", op: "where", input: ["r"], expr: ["eq", ["literal", T.number, "1/0"], ["literal", T.number, 1]] }], outputs: baseOut }, /denominator must not be 0/],
      ["empty string number literal", { parameters: baseParam, instructions: [{ name: "x", op: "where", input: ["r"], expr: ["eq", ["literal", T.number, ""], ["literal", T.number, 1]] }], outputs: baseOut }, /instructions\[0\]\.expr\[1\]\[2\]: must be a safe integer/],
      ["empty string target numerator", { parameters: baseParam, instructions: [{ name: "x", op: "where", input: ["r"], expr: ["eq", ["literal", T.target, { kind: "number", numerator: "" }], ["literal", T.target, { kind: "number", numerator: 1 }]] }], outputs: baseOut }, /instructions\[0\]\.expr\[1\]\[2\]\.numerator: must be a safe integer/],
      ["wrong-kind tagged number in typed number literal", { parameters: baseParam, instructions: [{ name: "x", op: "where", input: ["r"], expr: ["eq", ["literal", T.number, { kind: "text", value: "4" } as never], ["literal", T.number, 1]] }], outputs: baseOut }, /instructions\[0\]\.expr\[1\]\[2\]\.kind: must be "number"/],
      ["bad number string does not mention numerator", { parameters: baseParam, instructions: [{ name: "x", op: "where", input: ["r"], expr: ["eq", ["literal", T.number, "nope"], ["literal", T.number, 1]] }], outputs: baseOut }, /^(?!.*numerator).*instructions\[0\]\.expr\[1\]\[2\]/],
      ["float number", { parameters: baseParam, instructions: [{ name: "x", op: "where", input: ["r"], expr: ["eq", ["literal", T.number, 1.5], ["literal", T.number, 1]] }], outputs: baseOut }, /safe integer/],
      ["zero denominator in target", { parameters: baseParam, instructions: [{ name: "x", op: "where", input: ["r"], expr: ["eq", ["literal", T.target, { kind: "number", numerator: 1, denominator: 0 }], ["literal", T.target, { kind: "number", numerator: 1 }]] }], outputs: baseOut }, /denominator must not be 0/],
      ["option extra key", { parameters: baseParam, instructions: [{ name: "x", op: "where", input: ["r"], expr: ["eq", ["literal", T.option(T.text), { some: "x", extra: 5 } as never], ["none", T.text]] }], outputs: baseOut }, /instructions\[0\]\.expr\[1\]\[2\]\.extra: unknown field/],
      ["option old kind:none with extra key", { parameters: baseParam, instructions: [{ name: "x", op: "where", input: ["r"], expr: ["eq", ["literal", T.option(T.text), { kind: "none", value: 5 } as never], ["none", T.text]] }], outputs: baseOut }, /instructions\[0\]\.expr\[1\]\[2\]\.kind: unknown field/],
      ["option empty object", { parameters: baseParam, instructions: [{ name: "x", op: "where", input: ["r"], expr: ["eq", ["literal", T.option(T.text), {} as never], ["none", T.text]] }], outputs: baseOut }, /option must be null or/],
      ["duplicate in set literal [1,1]", { parameters: baseParam, instructions: [{ name: "x", op: "where", input: ["r"], expr: ["member", ["literal", T.number, 1], ["literal", T.set(T.number), [1, 1]]] }], outputs: baseOut }, /instructions\[0\]\.expr\[2\]\[2\]\[1\]: duplicate element in set/],
      ["duplicate in set literal [1,\"1\"]", { parameters: baseParam, instructions: [{ name: "x", op: "where", input: ["r"], expr: ["member", ["literal", T.number, 1], ["literal", T.set(T.number), [1, "1"]]] }], outputs: baseOut }, /instructions\[0\]\.expr\[2\]\[2\]\[1\]: duplicate element in set/],
      ["duplicate in nested set literal", { parameters: baseParam, instructions: [{ name: "x", op: "where", input: ["r"], expr: ["member", ["literal", T.set(T.number), [1, 2]], ["literal", T.set(T.set(T.number)), [[1, 2], [2, 1]]]] }], outputs: baseOut }, /instructions\[0\]\.expr\[2\]\[2\]\[1\]: duplicate element in set/],
      ["rule missing fallback", { parameters: baseParam, slots: [{ name: "s", mode: "indexed" }], instructions: [{ name: "c", op: "correct", seeds: ["r"], slot: "s", roles: ["r"], headers: "s", proofs: "s", rule: { tests: [] } }], outputs: baseOut }, /instructions\[0\]\.rule\.fallback: unknown disposition/],
      ["duplicate record type field", { parameters: [{ name: "x", kind: "value", type: { kind: "record", fields: [["a", T.bool], ["a", T.text]] } }], outputs: baseOut }, /duplicate record field "a"/],
      ["duplicate record expr field", { parameters: baseParam, instructions: [{ name: "x", op: "project", input: ["r"], expr: ["record", [["a", ["literal", T.bool, true]], ["a", ["literal", T.bool, false]]]] }], outputs: baseOut }, /duplicate record field "a"/],
      ["empty tuple expr names empty record", { parameters: baseParam, instructions: [{ name: "x", op: "project", input: ["r"], expr: ["tuple", []] }], outputs: baseOut }, /tuple must be nonempty; use an empty record/],
      ["bad relation operand length", { parameters: baseParam, outputs: [{ name: "o", type: T.set(T.record({ ref: T.ref })), relation: ["r", "a", "b"] }] }, /relation operand must be/],
      ["lone high surrogate", { parameters: baseParam, instructions: [{ name: "x", op: "where", input: ["r"], expr: ["eq", ["literal", T.text, "\ud800"], ["literal", T.text, "a"]] }], outputs: baseOut }, /lone surrogate/],
      ["lone low surrogate alone", { parameters: baseParam, instructions: [{ name: "x", op: "where", input: ["r"], expr: ["eq", ["literal", T.text, "\udc00"], ["literal", T.text, "a"]] }], outputs: baseOut }, /lone surrogate/],
      ["lone low surrogate embedded", { parameters: baseParam, instructions: [{ name: "x", op: "where", input: ["r"], expr: ["eq", ["literal", T.text, "a\udc00b"], ["literal", T.text, "a"]] }], outputs: baseOut }, /lone surrogate/],
    ];
    for (const [label, spec, pattern] of cases) {
      const r = encodeProgram(spec);
      assert.equal(r.ok, false, `expected refusal for ${label}`);
      assert.match(r.reason, pattern, `unexpected reason for ${label}: ${r.reason}`);
    }
  });

  test("semantic faults come back with checkProgram's own reason and site", () => {
    const missingRef = encodeProgram({
      parameters: baseParam,
      instructions: [{ name: "x", ...Op.where(rel("ghost", "rows"), E.literal(T.bool, true)) }],
      outputs: [{ name: "o", type: T.set(T.record({ ref: T.ref })), relation: rel("x", "rows") }],
    });
    assert.deepEqual(missingRef, { ok: false, reason: "invalid-program", site: [["instructions", 0]] });

    const indexedAll = encodeProgram({
      parameters: [{ name: "ask", kind: "relation", type: T.set(T.record()) }],
      slots: [{ name: "u", mode: "indexed" }],
      instructions: [{ name: "f", ...Op.read("u", "all", rel("ask")) }],
      outputs: [{ name: "o", type: T.set(T.record()), relation: rel("ask") }],
    });
    assert.deepEqual(indexedAll, { ok: false, reason: "invalid-program", site: [["instructions", 0]] });

    const badOutput = encodeProgram({ parameters: baseParam, outputs: [{ name: "o", type: T.set(T.record({ ref: T.text })), relation: rel("r") }] });
    assert.deepEqual(badOutput, { ok: false, reason: "invalid-program", site: [["outputs", 0]] });

    const emptyOutputs = encodeProgram({ parameters: baseParam, outputs: [] });
    assert.deepEqual(emptyOutputs, { ok: false, reason: "invalid-program", site: [] });
  });

  test("deeply nested descriptions, deep literals, cyclic descriptions and huge descriptions stop on ExecutionLimit naming the path", () => {
    let deepExpr: unknown = ["literal", T.bool, true];
    for (let i = 0; i < 40; i += 1) deepExpr = ["not", deepExpr];
    const deepExprSpec = { parameters: baseParam, instructions: [{ name: "x", op: "where", input: ["r"], expr: deepExpr }], outputs: baseOut };
    assert.throws(() => encodeProgram(deepExprSpec, { depth: 16 }), (e: unknown) => e instanceof ExecutionLimit && e.message.includes("instructions[0]"));

    let deepType: unknown = T.bool, deepVal: unknown = true;
    for (let i = 0; i < 40; i += 1) { deepType = { kind: "option", of: deepType }; deepVal = { some: deepVal }; }
    assert.throws(() => encodeProgram({ parameters: [{ name: "x", kind: "value", type: deepType }], outputs: baseOut }, { depth: 16 }), (e: unknown) => e instanceof ExecutionLimit && e.message.includes("parameters[0]"));
    const deepLitSpec = { parameters: baseParam, instructions: [{ name: "x", op: "where", input: ["r"], expr: ["eq", ["literal", deepType, deepVal], ["none", T.bool]] }], outputs: baseOut };
    assert.throws(() => encodeProgram(deepLitSpec, { depth: 16 }), (e: unknown) => e instanceof ExecutionLimit && e.message.includes("instructions[0]"));

    const cyclic: Record<string, unknown> = { kind: "option" };
    cyclic.of = cyclic;
    assert.throws(() => encodeProgram({ parameters: [{ name: "x", kind: "value", type: cyclic }], outputs: baseOut }, { depth: 16 }), ExecutionLimit);

    const manyRows = Array.from({ length: 500 }, () => E.record({ ref: E.literal(T.ref, "00".repeat(32)) }));
    const bigSpec = { parameters: baseParam, instructions: [{ name: "v", ...Op.values(T.record({ ref: T.ref }), manyRows) }], outputs: baseOut };
    assert.throws(() => encodeProgram(bigSpec, { itemOctets: 4096 }), (e: unknown) => e instanceof ExecutionLimit && e.message.includes("instructions[0]"));
    assert.throws(() => encodeProgram(bigSpec, { steps: 100 }), (e: unknown) => e instanceof ExecutionLimit && e.message.includes("instructions[0]"));

    const hugeStrSpec = { parameters: baseParam, instructions: [{ name: "x", op: "where", input: ["r"], expr: ["eq", ["literal", T.text, "a".repeat(20_000)], ["literal", T.text, "a"]] }], outputs: baseOut };
    assert.throws(() => encodeProgram(hugeStrSpec, { itemOctets: 4096 }), (e: unknown) => e instanceof ExecutionLimit && e.message.includes("instructions[0]"));
  });
});

describe("Requirement 4, Reference & Proof 4: CLI author command, --reference and ALG2.md Write a program", () => {
  test("rhizomatic author --reference lists all 15 operations and 7 indexes, and a program built only from it encodes", () => {
    withDir((dir) => {
      const r = spawnSync(process.execPath, [CLI, "author", "--reference"], { cwd: dir, encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      const ref = JSON.parse(r.stdout) as {
        sections: string[];
        notes: { records: string; relations: string; indexRows: string; values: string };
        operations: Record<string, { fields: Record<string, string>; results: string[] | string }>;
        expressions: Record<string, string[]>;
        reducers: Record<string, string[]>;
        scalarKinds: string[];
        indexes: Record<string, { keys: ValueType[]; row: ValueType }>;
      };
      const expectedOps = ["values", "where", "project", "expand", "union", "match", "join", "attach", "summarize", "walk", "read", "probe", "discover", "correct", "call"];
      for (const op of expectedOps) assert.ok(op in ref.operations, `missing op ${op} in reference`);
      assert.deepEqual(ref.operations.read!.results, ["rows"]);
      assert.deepEqual(ref.operations.correct!.results, ["survivors", "causes", "decisions"]);
      for (const idx of ["body", "pointers", "incoming", "location", "author", "proof", "all"]) {
        assert.ok(idx in ref.indexes, `missing index ${idx} in reference`);
        assert.ok(ref.indexes[idx]!.keys.length > 0);
        assert.equal(ref.indexes[idx]!.row.kind, "record");
      }
      assert.match(ref.notes.records, /\[name, x\] pairs/);
      assert.match(ref.notes.records, /JSON objects/);

      // Build a complete program using ONLY information from the reference JSON.
      const authorIdx = ref.indexes.author!;
      const keyRec = authorIdx.keys[0]!;
      const readFieldNames = Object.keys(ref.operations.read!.fields);
      assert.deepEqual(readFieldNames, ["slot", "index", "keys"]);
      const readLabel = (ref.operations.read!.results as string[])[0]!;
      const builtSpec = {
        parameters: [{ name: "k", kind: "relation", type: { kind: "set", of: keyRec } }],
        slots: [{ name: "s", mode: "indexed" }],
        instructions: [{ name: "q", op: "read", [readFieldNames[0]!]: "s", [readFieldNames[1]!]: "author", [readFieldNames[2]!]: ["k"] }],
        outputs: [{
          name: "headers",
          type: { kind: "set", of: { kind: "record", fields: [["key", keyRec], ["value", authorIdx.row]] } },
          relation: ["q", readLabel],
        }],
      };
      const enc = encodeProgram(builtSpec);
      assert.equal(enc.ok, true, enc.ok ? "" : enc.reason);

      const badRef = spawnSync(process.execPath, [CLI, "author", "--reference", "--spec", "x.json"], { cwd: dir, encoding: "utf8" });
      assert.equal(badRef.status, 2);
    });
  });

  test("rhizomatic author writes exact bytes, refuses overwrite and prints pin + interface", () => {
    withDir((dir) => {
      const outFile = join(dir, "census.cbor");
      const r = spawnSync(process.execPath, [CLI, "author", "--spec", join(PROGRAMS, "census.json"), "--out", outFile], { cwd: dir, encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
      const json = JSON.parse(r.stdout) as { pin: string; octets: number; parameters: unknown[]; slots: unknown[]; outputs: unknown[] };
      const want = readProg("census");
      assert.equal(Buffer.compare(readFileSync(outFile), want), 0);
      assert.equal(json.pin, hex(sha256(want)));
      assert.equal(json.octets, want.length);
      assert.equal(json.parameters.length, 1);
      assert.equal(json.slots.length, 1);
      assert.equal(json.outputs.length, 3);

      const again = spawnSync(process.execPath, [CLI, "author", "--spec", join(PROGRAMS, "census.json"), "--out", outFile], { cwd: dir, encoding: "utf8" });
      assert.notEqual(again.status, 0);
      assert.match(again.stderr, /refusing to overwrite/);
      const sym = join(dir, "sym.cbor");
      symlinkSync(outFile, sym);
      const symRes = spawnSync(process.execPath, [CLI, "author", "--spec", join(PROGRAMS, "census.json"), "--out", sym], { cwd: dir, encoding: "utf8" });
      assert.notEqual(symRes.status, 0);
      assert.match(symRes.stderr, /refusing to overwrite/);

      const badSpec = join(dir, "bad.json");
      const badOut = join(dir, "bad.cbor");
      writeFileSync(badSpec, JSON.stringify({ parameters: [], instructions: [{ name: "x", op: "where", input: ["missing", "rows"], expr: ["literal", T.bool, true] }], outputs: [{ name: "o", type: T.set(T.record()), relation: ["x", "rows"] }] }));
      const badRes = spawnSync(process.execPath, [CLI, "author", "--spec", badSpec, "--out", badOut], { cwd: dir, encoding: "utf8" });
      assert.notEqual(badRes.status, 0);
      assert.match(badRes.stderr, /invalid-program at instructions\[0\]/);

      const help = spawnSync(process.execPath, [CLI, "--help"], { cwd: dir, encoding: "utf8" });
      assert.equal(help.status, 0);
      assert.match(help.stdout, /author\s+--spec <json> --out <cbor> \| --reference/);
    });
  });

  test("ALG2.md Write a program section mentions --reference and runs verbatim", () => {
    withDir((dir) => {
      const alg2 = readFileSync(join(ROOT, "ALG2.md"), "utf8");
      const m = alg2.match(/## Write a program\n[\s\S]*?(?=\n## )/);
      assert.notEqual(m, null, "ALG2.md must contain a ## Write a program section");
      assert.match(m![0], /author --reference/);
      const fence = m![0].match(/```sh\n([\s\S]*?)\n```/);
      assert.notEqual(fence, null, "Write a program must contain a ```sh code block");
      const script = fence![1]!.replace(/WORK=\$\(mktemp -d\)/, `WORK=${JSON.stringify(dir)}`);
      const run = spawnSync("bash", ["-euo", "pipefail", "-c", script], { cwd: ROOT, encoding: "utf8", timeout: 120_000 });
      assert.equal(run.status, 0, `Write a program failed:\nstderr:\n${run.stderr}\nstdout:\n${run.stdout}`);

      const want = readProg("census");
      const authored = JSON.parse(readFileSync(join(dir, "authored.json"), "utf8")) as { pin: string };
      const desc = JSON.parse(readFileSync(join(dir, "desc.json"), "utf8")) as { pin: string; slots: { name: string; mode: string }[] };
      const imp = JSON.parse(readFileSync(join(dir, "imp.json"), "utf8")) as { refs: string[] };
      const out = JSON.parse(readFileSync(join(dir, "out.json"), "utf8")) as {
        programPin: string;
        result: { answer: { catalog: { ref: string }[]; reports: { component: string; disposition: string }[] } };
      };
      assert.equal(Buffer.compare(readFileSync(join(dir, "census.cbor")), want), 0);
      assert.equal(authored.pin, hex(sha256(want)));
      assert.equal(desc.pin, authored.pin);
      assert.deepEqual(desc.slots, [{ name: "u", mode: "batch" }]);
      assert.equal(out.programPin, authored.pin);
      assert.deepEqual(out.result.answer.catalog, [{ ref: { kind: "ref", address: imp.refs[0] } }]);
      assert.equal(out.result.answer.reports[0]?.component, "lab");
      assert.equal(out.result.answer.reports[0]?.disposition, "complete");
    });
  });
});
