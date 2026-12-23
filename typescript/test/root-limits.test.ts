import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Limits } from "../src/limits.ts";
import { ExecutionLimit } from "../src/limits.ts";
import { makeValue, type Value, type ValueType } from "../src/value.ts";
import { decodeInvocation } from "../src/program.ts";
import { runProgram } from "../src/internal/program.ts";
import { runResults as runResultsOf, type Decision } from "../src/program.ts";
import { selectionGraph as selectionGraphOf } from "../src/program.ts";
import { compareRoot, rootBindingBytes } from "../src/program.ts";
import { E_SPEC, R_ARG, rootHex, int, type RootSpec } from "./invocation-fixture.ts";
import { decl, I_, opd, program, X } from "./policy-fixture.ts";
import {
  ar, bound, choiceOf, claim, clean, col, E_PARENT, FILTER, FILTER_PIN, go, hex, K_FILTER, K_FILTER_REF, outcome, pairValue, R,
  selectionOf, sha, tx, type ColumnSpec,
} from "./root-fixture.ts";

const A: ColumnSpec = { name: "A", source: "53", revision: "11", boundary: "01", choice: "07" };
const B: ColumnSpec = { name: "B", source: "52", revision: "12", boundary: "02", choice: "08" };
const C: ColumnSpec = { name: "C", source: "52", revision: "12", boundary: "03", cutoffs: [[1, -1n, false]], choice: "08" };

const E_PUB_SPEC: RootSpec = { ...E_SPEC, publications: [[[0], K_FILTER_REF]] };
const ePub = (limits?: Limits, o: { decide?: (d: Decision) => boolean } = {}) => go({
  selection: selectionOf(E_PARENT, [FILTER], [choiceOf([0n], K_FILTER, FILTER_PIN, K_FILTER_REF)]), args: [["r", R()]], answers: ["keep"],
  level: "replay", clock: 0n, table: [col(A), col(B), col(C)], assignments: [["s", [0, 1]]], restrictions: [[[0], 0, [[1, 2]]]],
  ...(limits === undefined ? {} : { limits }), ...(o.decide === undefined ? {} : { decide: o.decide }),
});

describe("root binding limits", () => {
  test("the hand item is 180 octets and passes; lowered itemOctets, depth, valueNodes, runNodes and steps stop", () => {
    const h = clean(rootHex(E_PUB_SPEC));
    assert.equal(h.length / 2, 180);
    claim(h, sha(h));
    const fit = bound(ePub({ itemOctets: 180 }));
    assert.equal(hex(rootBindingBytes(fit)), h);
    for (const limits of [{ itemOctets: 179 }, { depth: 2 }, { valueNodes: 7 }, { runNodes: 7 }, { steps: 1 }] as Limits[]) {
      assert.throws(() => ePub(limits), ExecutionLimit, JSON.stringify(limits));
    }
  });

  test("repeated full pairs and shared types charge each appearance", () => {
    const typeOf = (k: number): ValueType => (k === 0 ? { kind: "bool" } : { kind: "record", fields: [["a", typeOf(k - 1)], ["b", typeOf(k - 1)]] });
    const typeHex = (k: number): string => (k === 0 ? "00" : ar("0e", ar(ar(tx("a"), typeHex(k - 1)), ar(tx("b"), typeHex(k - 1)))));
    const inputOf = (k: number): unknown => (k === 0 ? { kind: "bool", value: true } : [["a", inputOf(k - 1)], ["b", inputOf(k - 1)]]);
    const v = makeValue(typeOf(11), inputOf(11));
    assert.ok(v.ok);
    const T = ar("0d", ar("0e", ar(ar(tx("ok"), "00"))));
    const p = clean(program({
      params: [decl.param("x", "value", typeHex(11)), decl.param("y", "value", typeHex(11)), decl.param("w", "value", typeHex(11)), decl.param("r", "relation", T)],
      outputs: [decl.out("keep", T, opd("r"))],
    }));
    const run = (runNodes?: number) => go({
      selection: selectionOf(p, []), args: [["x", v.value], ["y", v.value], ["w", v.value], ["r", R()]], answers: ["keep"],
      ...(runNodes === undefined ? {} : { limits: { runNodes } }),
    });
    const fits = bound(run());
    assert.ok(decodeInvocation("root", rootBindingBytes(fits)).ok);
    assert.throws(() => run(2 * 8_190 + 7), ExecutionLimit);
  });

  test("a repeated long component: measured once, charged at each appearance", () => {
    const T = ar("0d", ar("0e", ar(ar(tx("ok"), "00"))));
    const p = clean(program({ params: [decl.param("r", "relation", T)], slots: [decl.slot("s"), decl.slot("t"), decl.slot("u")], outputs: [decl.out("keep", T, opd("r"))] }));
    const name = "\u00e9".repeat(50_000);
    const run = (itemOctets?: number) => go({
      selection: selectionOf(p, []), args: [["r", R()]], answers: ["keep"], table: [col({ name, source: "51" })], assignments: [["s", [0]], ["t", [0]], ["u", [0]]],
      ...(itemOctets === undefined ? {} : { limits: { itemOctets } }),
    });
    const spec: RootSpec = {
      pin: sha(p), publications: [], args: [R_ARG], outputs: [0], candidates: [], level: "answer", at: null, batch: false,
      slots: [0, 1, 2].map(() => [[name, "51", "01", [], ["54", "01"]]]), restrictions: [],
    };
    const n = clean(rootHex(spec)).length / 2;
    assert.equal(hex(rootBindingBytes(bound(run(n)))), clean(rootHex(spec)));
    assert.throws(() => run(n - 1), ExecutionLimit);
    assert.throws(() => run(40_000), ExecutionLimit);
  });
});

describe("fractions and the Number guard", () => {
  const big = 1n << 8184n;
  const heavyHex = ar("01", ar(int(big), int(big + 1n)));
  const T = ar("0d", ar("0e", ar(ar(tx("ok"), "00"))));
  const ONE_NUM = clean(program({ params: [decl.param("x", "value", "01"), decl.param("r", "relation", T)], outputs: [decl.out("keep", T, opd("r"))] }));
  const TWO_NUM = clean(program({
    params: [decl.param("x", "value", "01"), decl.param("y", "value", "01"), decl.param("r", "relation", T)], outputs: [decl.out("keep", T, opd("r"))],
  }));
  test("a heavy fraction once fits and a fresh reader accepts it; twice crosses under lowered arithmetic", () => {
    const heavy = pairValue(heavyHex);
    const light = pairValue(ar("01", ar("01", "01")));
    for (const [x, y] of [[heavy, heavy], [heavy, pairValue(heavyHex)], [light, heavy], [heavy, light]] as const) {
      assert.throws(() => go({ selection: selectionOf(TWO_NUM, []), args: [["x", x], ["y", y], ["r", R()]], answers: ["keep"], limits: { arithmetic: 1_048_576 } }), ExecutionLimit);
    }
    const b = bound(go({ selection: selectionOf(ONE_NUM, []), args: [["x", heavy], ["r", R()]], answers: ["keep"] }));
    const spec: RootSpec = { pin: sha(ONE_NUM), publications: [], args: [heavyHex, R_ARG], outputs: [0], candidates: [], level: "answer", at: null, batch: false, slots: [], restrictions: [] };
    assert.equal(hex(rootBindingBytes(b)), clean(rootHex(spec)));
    const d = decodeInvocation("root", rootBindingBytes(b));
    assert.ok(d.ok);
    assert.ok(compareRoot(b, d.identity));
  });

  test("the Number guard: newly adjacent Numbers in a filtered Set stop under lowered arithmetic", () => {
    const ROW = ar("0e", ar(ar(tx("n"), "01"), ar(tx("z"), "00")));
    const ST = ar("0d", ROW);
    const filter = clean(program({
      params: [decl.param("r", "relation", ST)], instructions: [decl.ins("f", I_.where(opd("r"), X.field(X.row, "z")))],
      outputs: [decl.out("kept", ST, opd("f", "rows")), decl.out("all", ST, opd("r"))],
    }));
    const filtered = (bigNumerator: bigint): Value => {
      const rows = makeValue({ kind: "set", of: { kind: "record", fields: [["n", { kind: "number" }], ["z", { kind: "bool" }]] } }, [
        [["n", { kind: "number", numerator: 1n, denominator: 1n << 8184n }], ["z", { kind: "bool", value: true }]],
        [["n", { kind: "number", numerator: 1n, denominator: 1n }], ["z", { kind: "bool", value: false }]],
        [["n", { kind: "number", numerator: bigNumerator, denominator: 1n }], ["z", { kind: "bool", value: true }]],
      ]);
      assert.ok(rows.ok);
      const sel = selectionOf(filter, []);
      const r = runProgram(selectionGraphOf(sel), [["r", rows.value]], ["kept"], null, []);
      assert.ok(r.ok);
      return r.run ? runResultsOf(r.run)[0]!.value : (undefined as never);
    };
    const bind = (v: Value, limits?: Limits) => go({ selection: selectionOf(filter, []), args: [["r", v]], answers: ["kept"], ...(limits === undefined ? {} : { limits }) });
    const near = bound(bind(filtered(1n << 8184n)));
    assert.ok(decodeInvocation("root", rootBindingBytes(near)).ok);
    assert.throws(() => bind(filtered(1n << 8192n), { arithmetic: 1_048_576 }), ExecutionLimit);
  });
});

describe("an oversized root behind the final decision", () => {
  test("deny the last binding decision: invalid-binding; allow it: ExecutionLimit", () => {
    const last = (d: Decision) => !(d.kind === "slot" && d.path.length === 1);
    for (const itemOctets of [179, 100, 60]) {
      assert.equal(outcome(ePub({ itemOctets }, { decide: last })), `invalid-binding [["instructions",0],["slots",0]]`);
      assert.throws(() => ePub({ itemOctets }), ExecutionLimit);
    }
  });
});
