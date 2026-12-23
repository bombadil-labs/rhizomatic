import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { DEFAULT_LIMITS, ExecutionLimit, type Limits } from "../src/limits.ts";
import { checkProgram, runProgramContext } from "../src/program.ts";
import { checkOperation, decodeValue, encodeValue, makeValue, runOperation } from "../src/value.ts";
import { ar, clean, tx, unhex } from "./hand.ts";
import { decl, I_, opd, program, X } from "./policy-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";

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
