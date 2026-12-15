// Structural checks of the evaluator and the index conversion beyond the shared vectors.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  evaluateCorrections,
  indexIncoming,
  type CorrectionResult,
  type IncomingEdge,
  type IncomingRelation,
} from "../src/corrections.ts";

/** A relation that records every ID it is asked for. */
function counted(relation: ReadonlyMap<string, readonly IncomingEdge[]>) {
  const lookups: string[] = [];
  const counter: IncomingRelation = {
    get(target) {
      lookups.push(target);
      return relation.get(target);
    },
  };
  return { counter, lookups };
}

function ok(result: CorrectionResult) {
  assert.equal(result.outcome, "ok");
  return result as Extract<CorrectionResult, { outcome: "ok" }>;
}

describe("evaluateCorrections", () => {
  test("judges a long chain without growing the call stack", () => {
    // c1 → d, c2 → c1, …: the outermost correction stands and standing alternates inward.
    const length = 100_000;
    const relation = new Map<string, IncomingEdge[]>([["d", [{ source: "c1", decision: "allow" }]]]);
    for (let i = 1; i < length; i += 1) {
      relation.set(`c${i}`, [{ source: `c${i + 1}`, decision: "allow" }]);
    }
    relation.set(`c${length}`, []);
    const result = ok(evaluateCorrections(["d"], relation));
    assert.deepEqual(result.survivors, ["d"]);
    assert.equal(result.causes.size, length + 1);
    assert.deepEqual(result.causes.get("c1"), { suppressors: ["c2"], disputes: [] });
    assert.deepEqual(result.causes.get("d"), { suppressors: [], disputes: [] });
  });

  test("keeps shared ancestors by ID and reads each one once", () => {
    // Layer k holds a_k and b_k. Both correct both nodes of layer k - 1, and layer 1 corrects d.
    // A tree of copied explanations would hold 2^40 paths.
    const layers = 40;
    const layer = (k: number) => (k === 0 ? ["d"] : [`a${k}`, `b${k}`]);
    const relation = new Map<string, IncomingEdge[]>();
    for (let k = 0; k <= layers; k += 1) {
      const above = k === layers ? [] : layer(k + 1);
      for (const id of layer(k)) {
        relation.set(id, above.map((source) => ({ source, decision: "allow" as const })));
      }
    }
    const { counter, lookups } = counted(relation);
    const result = ok(evaluateCorrections(["d"], counter));
    assert.equal(lookups.length, 2 * layers + 1);
    assert.equal(new Set(lookups).size, lookups.length);
    assert.equal(result.causes.size, 2 * layers + 1);
    // Even layers stand, so d stands and a1 is suppressed by both nodes of layer 2.
    assert.deepEqual(result.survivors, ["d"]);
    assert.deepEqual(result.causes.get("a1"), { suppressors: ["a2", "b2"], disputes: [] });
    assert.deepEqual(result.causes.get("d"), { suppressors: [], disputes: [] });
  });

  test("never looks up an unrelated ID", () => {
    const relation = new Map<string, IncomingEdge[]>([
      ["d", [{ source: "n", decision: "allow" }]],
      ["n", [{ source: "m", decision: "dispute" }]],
      ["m", []],
    ]);
    for (let i = 0; i < 1_000; i += 1) {
      relation.set(`u${i}`, [{ source: `v${i}`, decision: "allow" }]);
      relation.set(`v${i}`, [{ source: `u${i}` }]);
    }
    const { counter, lookups } = counted(relation);
    const result = ok(evaluateCorrections(["d"], counter));
    assert.deepEqual(lookups, ["d", "n", "m"]);
    assert.deepEqual(result.survivors, []);
    assert.deepEqual(result.causes.get("n"), { suppressors: [], disputes: ["m"] });
  });

  test("an absent decision differs from a dispute", () => {
    const disputed = new Map<string, IncomingEdge[]>([
      ["d", [{ source: "n", decision: "dispute" }]],
      ["n", []],
    ]);
    const undecided = new Map<string, IncomingEdge[]>([
      ["d", [{ source: "n" }]],
      ["n", []],
    ]);
    assert.deepEqual(ok(evaluateCorrections(["d"], disputed)).survivors, ["d"]);
    assert.deepEqual(evaluateCorrections(["d"], undecided), { outcome: "incomplete" });
  });

  test("an omitted set differs from a complete empty set", () => {
    assert.deepEqual(evaluateCorrections(["d"], new Map()), { outcome: "incomplete" });
    assert.deepEqual(ok(evaluateCorrections(["d"], new Map([["d", []]]))).survivors, ["d"]);
  });

  test("a caller changing one refusal cannot affect later calls", () => {
    const omitted = new Map<string, IncomingEdge[]>();
    const cycle = new Map<string, IncomingEdge[]>([["d", [{ source: "d", decision: "dispute" }]]]);
    for (const relation of [omitted, cycle]) {
      const first = evaluateCorrections(["d"], relation);
      const expected = { ...first };
      // JavaScript callers can add fields even when the TypeScript interface is readonly.
      Object.assign(first, { note: "local to this call" });
      assert.deepEqual(evaluateCorrections(["d"], relation), expected);
    }
  });

  test("refuses two decisions for one edge", () => {
    const relation = new Map<string, IncomingEdge[]>([
      ["d", [{ source: "n", decision: "allow" }, { source: "n", decision: "dispute" }]],
      ["n", []],
    ]);
    assert.throws(() => evaluateCorrections(["d"], relation), RangeError);
  });
});

describe("indexIncoming", () => {
  test("keeps only negating references from sources in S, at complete targets", () => {
    const relation = indexIncoming({
      evidence: ["n", "m"],
      complete: ["d", "e", "n"],
      pointers: [
        { source: "n", role: "negates", kind: "ref", target: "d" },
        { source: "n", role: "negates", kind: "ref", target: "d" },
        { source: "n", role: "attests", kind: "ref", target: "e" },
        { source: "n", role: "negates", kind: "text", target: "e" },
        { source: "x", role: "negates", kind: "ref", target: "e" },
        { source: "m", role: "negates", kind: "ref", target: "f" },
        { source: "m", role: "negates", kind: "ref", target: "n" },
      ],
      decisions: [
        { source: "n", target: "d", disposition: "allow" },
        { source: "m", target: "f", disposition: "allow" },
      ],
    });
    assert.deepEqual(
      relation,
      new Map([
        ["d", [{ source: "n", decision: "allow" }]],
        ["e", []],
        ["n", [{ source: "m", decision: undefined }]],
      ]),
    );
  });

  test("refuses conflicting decisions for one pair", () => {
    assert.throws(
      () =>
        indexIncoming({
          evidence: [],
          complete: [],
          pointers: [],
          decisions: [
            { source: "n", target: "d", disposition: "allow" },
            { source: "n", target: "d", disposition: "dispute" },
          ],
        }),
      RangeError,
    );
  });
});
