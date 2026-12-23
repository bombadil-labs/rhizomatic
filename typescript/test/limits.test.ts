import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, test } from "node:test";
import { DEFAULT_LIMITS, ExecutionLimit, type Limits } from "../src/limits.ts";
import { checkProgram, resolveProgram } from "../src/program.ts";
import { runProgramContext } from "../src/internal/program.ts";
import { Writer } from "../src/internal/restricted.ts";
import { decodeValue, encodeValue, makeValue } from "../src/value.ts";
import { checkOperation } from "../src/internal/value/operation.ts";
import { runOperation } from "../src/internal/value/operation-run.ts";
import { ar, clean, tx, unhex } from "./hand.ts";
import { LIMIT_PROGRAM } from "./members-fixture.ts";
import { decl, I_, opd, program, X } from "./policy-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";

function encodeCbor(x: unknown): Uint8Array {
  const w = new Writer();
  const write = (v: unknown): void => {
    if (typeof v === "number") w.head(0, v);
    else if (typeof v === "string") w.text(v);
    else if (v instanceof Uint8Array) w.bstr(v);
    else if (Array.isArray(v)) {
      w.head(4, v.length);
      for (const e of v) write(e);
    } else {
      throw new Error("unexpected test CBOR item");
    }
  };
  write(x);
  return w.finish();
}

describe("DEFAULT_LIMITS and public boundary validation", () => {
  test("DEFAULT_LIMITS exposes every approved hazard with frozen defaults", () => {
    assert.ok(Object.isFrozen(DEFAULT_LIMITS));
    assert.deepEqual(Object.keys(DEFAULT_LIMITS).sort(), [
      "arithmetic", "callInstances", "candidates", "depth", "itemOctets", "keyColumns",
      "outputOctets", "runNodes", "steps", "suppliedOctets", "valueNodes",
    ]);
    for (const v of Object.values(DEFAULT_LIMITS)) {
      assert.equal(typeof v, "number");
      assert.ok(Number.isSafeInteger(v) && v > 0);
    }
  });

  test("consumer validation rejects malformed limits objects and values with TypeError", () => {
    const ok = makeValue({ kind: "bool" }, { kind: "bool", value: true });
    assert.ok(ok.ok);
    const bytes = encodeValue(ok.value).bytes;
    assert.ok(decodeValue(bytes).ok);
    assert.ok(decodeValue(bytes, undefined, {}).ok);
    assert.ok(decodeValue(bytes, undefined, { itemOctets: DEFAULT_LIMITS.itemOctets + 1 }).ok);
    for (const bad of [null, 1, "steps", [], true] as unknown[]) {
      assert.throws(() => decodeValue(bytes, undefined, bad as Limits), TypeError);
    }
    assert.throws(() => decodeValue(bytes, undefined, { unknownField: 10 } as Limits), TypeError);
    for (const badVal of [-1, 1.5, Number.NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1, "10", null] as unknown[]) {
      assert.throws(() => decodeValue(bytes, undefined, { steps: badVal as number }), TypeError);
    }
    assert.throws(() => decodeValue(bytes, undefined, { itemOctets: 0 }), ExecutionLimit);
  });
});

describe("ordinary lab-sized runs pass with default limits", () => {
  test("20,000-row table of Numbers filtered by comparison passes at defaults", () => {
    const rowTy = { kind: "record", fields: [["n", { kind: "number" }]] } as const;
    const relTy = { kind: "set", of: rowTy } as const;
    const rows = Array.from({ length: 20_000 }, (_, i) => [["n", { kind: "number", numerator: BigInt(i * 3 + 1), denominator: 3n }]]);
    const table = makeValue(relTy, rows);
    assert.ok(table.ok);
    const op = checkOperation(["where", ["r"], ["gt", ["field", ["row"], "n"], ["literal", (() => {
      const m = makeValue({ kind: "number" }, { kind: "number", numerator: 30_001n, denominator: 3n });
      assert.ok(m.ok);
      return m.value;
    })()]]], [["r", "relation", relTy]]);
    assert.ok(op.ok);
    const run = runOperation(op.operation, [["r", table.value]]);
    assert.ok(run.ok);
    assert.equal(run.run.resultSize, 9_999);
    assert.throws(() => runOperation(op.operation, [["r", table.value]], { steps: 1_000 }), ExecutionLimit);
  });

  test("20,000-row projection sharing an 80-octet Text passes at defaults (folded compared octets)", () => {
    const rowTy = { kind: "record", fields: [["id", { kind: "number" }], ["label", { kind: "text" }]] } as const;
    const relTy = { kind: "set", of: rowTy } as const;
    const shared = "a".repeat(80);
    const rows = Array.from({ length: 20_000 }, (_, i) => [
      ["id", { kind: "number", numerator: BigInt(i), denominator: 1n }],
      ["label", { kind: "text", value: shared }],
    ]);
    const table = makeValue(relTy, rows);
    assert.ok(table.ok);
    const op = checkOperation(["project", ["r"], ["record", [
      ["id", ["field", ["row"], "id"]],
      ["label", ["field", ["row"], "label"]],
    ]]], [["r", "relation", relTy]]);
    assert.ok(op.ok);
    const run = runOperation(op.operation, [["r", table.value]]);
    assert.ok(run.ok);
    assert.equal(run.run.resultSize, 20_000);
    assert.throws(() => runOperation(op.operation, [["r", table.value]], { valueNodes: 50_000 }), ExecutionLimit);
  });

  test("200-instruction program passes checkProgram and runProgramContext at defaults", () => {
    const N_T = ar("0d", ar("0e", ar(ar(tx("n"), "01"))));
    const instructions = Array.from({ length: 200 }, (_, i) =>
      decl.ins(`s${i}`, I_.where(i === 0 ? opd("r") : opd(`s${i - 1}`, "rows"), X.bin("gt", X.field(X.row, "n"), X.literal("01", ar("00", "01"))))));
    const P = clean(program({
      params: [decl.param("r", "relation", N_T)],
      instructions,
      outputs: [decl.out("out", N_T, opd("s199", "rows"))],
    }));
    const checked = checkProgram(unhex(P));
    assert.ok(checked.ok);
    const graph = graphOf(P, []);
    const input = makeValue({ kind: "set", of: { kind: "record", fields: [["n", { kind: "number" }]] } }, [
      [["n", { kind: "number", numerator: 0n, denominator: 1n }]],
      [["n", { kind: "number", numerator: 5n, denominator: 1n }]],
    ]);
    assert.ok(input.ok);
    const run = runProgramContext(graph, [["r", input.value]], ["out"], null, [], [], [], () => true);
    assert.ok(run.ok);
    assert.throws(() => checkProgram(unhex(P), { steps: 50 }), ExecutionLimit);
  });
});

describe("default-limit scaling and stops on wide parameters and deep call chains", () => {
  const SET_OK_T = [13, [14, [["ok", 0]]]];
  const SET_OK = { kind: "set", of: { kind: "record", fields: [["ok", { kind: "bool" }]] } } as const;

  test("wide value parameters × instructions stays linear at defaults and stops at default valueNodes", () => {
    const build = (P: number, I: number): Uint8Array => {
      const params: unknown[] = [["r", "relation", SET_OK_T]];
      for (let p = 0; p < P; p += 1) params.push([`p${p}`, "value", 0]);
      const ins: unknown[] = [];
      for (let i = 0; i < I; i += 1) {
        const src = i === 0 ? ["r"] : [`i${i - 1}`, "rows"];
        ins.push([`i${i}`, ["where", src, ["field", ["row"], "ok"]]]);
      }
      return encodeCbor(["rhizomatic.program", 2, "preview.1", params, [], [], ins, [["out", SET_OK_T, [`i${I - 1}`, "rows"]]]]);
    };

    // 4,000 value parameters × 4,000 chained where completes linearly without OOM.
    const wide = build(4_000, 4_000);
    const checked = checkProgram(wide);
    assert.ok(checked.ok);
    const emptyR = makeValue(SET_OK, []);
    const boolF = makeValue({ kind: "bool" }, { kind: "bool", value: false });
    assert.ok(emptyR.ok && boolF.ok);
    const args: [string, typeof emptyR.value][] = [["r", emptyR.value]];
    for (let p = 0; p < 4_000; p += 1) args.push([`p${p}`, boolF.value]);
    const ran = runProgramContext(checked.plan, args, ["out"], null, [], [], [], () => true);
    assert.ok(ran.ok);

    // Wide parameters × large instruction count stops cleanly at default valueNodes with ExecutionLimit.
    const huge = build(2_000, 90_000);
    assert.throws(() => checkProgram(huge), ExecutionLimit);
  });

  test("many chained calls to a 1,000-instruction child stop at default runNodes with ExecutionLimit", () => {
    const childIns: unknown[] = [];
    for (let i = 0; i < 1_000; i += 1) {
      const src = i === 0 ? ["r"] : [`w${i - 1}`, "rows"];
      childIns.push([`w${i}`, ["where", src, ["field", ["row"], "ok"]]]);
    }
    const childBytes = encodeCbor([
      "rhizomatic.program", 2, "preview.1", [["r", "relation", SET_OK_T]], [], [], childIns,
      [["out", SET_OK_T, ["w999", "rows"]]],
    ]);
    const childPin = new Uint8Array(createHash("sha256").update(childBytes).digest());

    const rootIns: unknown[] = [];
    for (let k = 0; k < 400; k += 1) {
      const src = k === 0 ? ["r"] : [`c${k - 1}`, "out"];
      rootIns.push([`c${k}`, ["call", "c", [["r", "relation", src]], [], ["out"]]]);
    }
    const iface = [[["r", "relation", SET_OK_T]], [], [["out", SET_OK_T]]];
    const rootBytes = encodeCbor([
      "rhizomatic.program", 2, "preview.1", [["r", "relation", SET_OK_T]], [], [["c", childPin, iface]], rootIns,
      [["out", SET_OK_T, ["c399", "out"]]],
    ]);
    const rootPin = new Uint8Array(createHash("sha256").update(rootBytes).digest());

    const resolved = resolveProgram(rootPin, (pin) => {
      if (Buffer.compare(pin, rootPin) === 0) return [rootBytes];
      if (Buffer.compare(pin, childPin) === 0) return [childBytes];
      return [];
    });
    assert.ok(resolved.ok);
    const emptyR = makeValue(SET_OK, []);
    assert.ok(emptyR.ok);
    assert.throws(
      () => runProgramContext(resolved.graph, [["r", emptyR.value]], ["out"], null, [], [], [], () => true),
      ExecutionLimit,
    );
  });

  test("LIMIT_PROGRAM is valid once depth is raised to 129 and stops at default depth 128", () => {
    assert.throws(() => checkProgram(LIMIT_PROGRAM), ExecutionLimit);
    assert.equal(checkProgram(LIMIT_PROGRAM, { depth: 129 }).ok, true);
  });
});
