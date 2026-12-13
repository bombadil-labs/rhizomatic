import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  evalTerm,
  resultCanonicalHex,
  type EvalResult,
  type Term,
} from "../packages/algebra/src/resolve/eval.js";
import { parseClaims } from "../packages/algebra/src/delta/json-profile.js";
import { ParseError } from "../packages/algebra/src/delta/parse-error.js";
import { evalPred, type Pred } from "../packages/algebra/src/syntax/pred.js";
import {
  DeltaSet,
  fork,
  holdChecked,
  makeDelta,
  makeNegationClaims,
  merge,
} from "../packages/algebra/src/delta/set.js";
import { parsePred, parseTerm } from "../packages/algebra/src/syntax/term-json.js";
import type { Claims, Delta, Pointer } from "../packages/algebra/src/delta/types.js";

const here = dirname(fileURLToPath(import.meta.url));
const evalBasic = JSON.parse(
  readFileSync(resolve(here, "../../../vectors/l1-eval/eval-basic.json"), "utf8"),
) as {
  fixture: { deltas: Array<{ name: string; id: string; claims: unknown }> };
  cases: Array<{
    name: string;
    term: unknown;
    expected: { ids: string[]; negated?: string[] };
    expectedCanonicalHex: string;
  }>;
};

function asDSet(r: EvalResult) {
  if (r.sort !== "dset") throw new Error("expected a DSet result");
  return r;
}

const fixtureSet = DeltaSet.from(
  evalBasic.fixture.deltas.map((d) => makeDelta(parseClaims(d.claims))),
);

describe("l1-eval vectors (select/union/mask)", () => {
  it("fixture ids match the pinned ids", () => {
    for (const d of evalBasic.fixture.deltas) {
      expect(makeDelta(parseClaims(d.claims)).id).toBe(d.id);
    }
  });

  for (const c of evalBasic.cases) {
    it(c.name, () => {
      const result = asDSet(evalTerm(parseTerm(c.term), fixtureSet, 1_000_000_000_000_000));
      expect(result.set.ids()).toEqual(c.expected.ids);
      if (c.expected.negated !== undefined) {
        expect([...result.negated].sort()).toEqual(c.expected.negated);
      }
      expect(resultCanonicalHex(result)).toBe(c.expectedCanonicalHex);
    });
  }
});

// Set algebra over delta-sets: intersect (SPEC-2 §4.9, ERRATA-2 E17). `rejects` pins the §8
// fail-closed guards — parse-time (unknown op, removed op, wrong operand keys), eval-time (HView
// operand, E9, at the reject's `root`) and insert-time (a `forgedDelta` whose id does not match its
// claims, SPEC-2 §4.3), so the guard drives insert ∘ parse ∘ eval and asserts a throw either way.
const evalSetAlgebra = JSON.parse(
  readFileSync(resolve(here, "../../../vectors/l1-eval/eval-setalgebra.json"), "utf8"),
) as {
  fixture: { deltas: Array<{ name: string; id: string; claims: unknown }> };
  cases: Array<{
    name: string;
    term: unknown;
    expected: { ids: string[]; negated?: string[] };
    expectedCanonicalHex: string;
  }>;
  rejects: Array<{
    name: string;
    term: unknown;
    root?: string;
    forgedDelta?: { id: string; claims: unknown };
  }>;
};

const setAlgebraSet = DeltaSet.from(
  evalSetAlgebra.fixture.deltas.map((d) => makeDelta(parseClaims(d.claims))),
);

describe("l1-eval set algebra vectors (intersect)", () => {
  it("fixture ids match the pinned ids", () => {
    for (const d of evalSetAlgebra.fixture.deltas) {
      expect(makeDelta(parseClaims(d.claims)).id).toBe(d.id);
    }
  });

  for (const c of evalSetAlgebra.cases) {
    it(c.name, () => {
      const result = asDSet(evalTerm(parseTerm(c.term), setAlgebraSet, 1_000_000_000_000_000));
      expect(result.set.ids()).toEqual(c.expected.ids);
      if (c.expected.negated !== undefined) {
        expect([...result.negated].sort()).toEqual(c.expected.negated);
      }
      expect(resultCanonicalHex(result)).toBe(c.expectedCanonicalHex);
    });
  }

  // Where each reject must be refused: by the parser, by the set on insert, or by evaluation with
  // this witness's own message for the named rule. A crash or another rule's refusal must not
  // pass (issue #260). A reject that this table does not name fails.
  const SET_ALGEBRA_REFUSAL: Record<string, "parse" | "insert" | RegExp> = {
    "unknown-op-rejected": "parse",
    "intersect-wrong-operand-keys-rejected": "parse",
    "intersect-missing-operand-rejected": "parse",
    "removed-difference-rejected": "parse",
    "intersect-hview-operand-rejected": /^intersect requires a DSet operand/,
    "forged-id-rejected": "insert",
    "forged-held-id-rejected": "insert",
  };
  it("names an expectation for each reject, and a reject for each expectation", () => {
    expect(evalSetAlgebra.rejects.map((r) => r.name).sort()).toEqual(
      Object.keys(SET_ALGEBRA_REFUSAL).sort(),
    );
  });
  for (const r of evalSetAlgebra.rejects) {
    it(`rejects: ${r.name}`, () => {
      expect(Object.hasOwn(SET_ALGEBRA_REFUSAL, r.name), "an expectation for the reject").toBe(
        true,
      );
      const want = SET_ALGEBRA_REFUSAL[r.name]!;
      if (want === "insert") {
        // The set itself must refuse the forged delta on insert, not a later step (SPEC-2 §4.3).
        // The forged delta keeps its given id: the set, not this runner, must check it.
        const forged = r.forgedDelta!;
        const given = { id: forged.id, claims: parseClaims(forged.claims) };
        const refusal = /does not match its claims/;
        // After the fixture deltas: the set refuses it, and a held delta with that id stays.
        const after = DeltaSet.from(setAlgebraSet);
        const held = after.get(given.id);
        expect(() => after.add(given)).toThrow(refusal);
        expect(after.get(given.id)).toBe(held);
        expect(after.ids()).toEqual(setAlgebraSet.ids());
        // Before them: the set refuses it, and each true delta then enters.
        const before = new DeltaSet();
        expect(() => before.add(given)).toThrow(refusal);
        for (const d of setAlgebraSet) expect(before.add(d)).toBe(true);
        expect(before.ids()).toEqual(setAlgebraSet.ids());
        // Only a second valid copy of a held delta is a duplicate (issue #276).
        for (const d of setAlgebraSet) expect(before.add(structuredClone(d))).toBe(false);
        return;
      }
      expect(r.forgedDelta).toBeUndefined();
      if (want === "parse") {
        expect(() => parseTerm(r.term)).toThrow(ParseError);
        return;
      }
      const term = parseTerm(r.term);
      expect(() => evalTerm(term, setAlgebraSet, 1_000_000_000_000_000, r.root)).toThrow(want);
    });
  }
});

// --- relational-completeness vectors (SPEC-2 §6, NOTE-13, ERRATA-2 E21) -------------------------
// Positive cases pin the Theorem 1 constructions; rejects pin Theorem 2 — a product-shaped term
// MUST fail closed (§8), because the no-minting lemma leaves it no instruction to reach.
const evalRelational = JSON.parse(
  readFileSync(resolve(here, "../../../vectors/l1-eval/eval-relational.json"), "utf8"),
) as {
  fixture: { deltas: Array<{ name: string; id: string; claims: unknown }> };
  cases: Array<{
    name: string;
    term: unknown;
    expected: { ids: string[] };
    expectedCanonicalHex: string;
  }>;
  rejects: Array<{ name: string; term: unknown }>;
};

const relationalSet = DeltaSet.from(
  evalRelational.fixture.deltas.map((d) => makeDelta(parseClaims(d.claims))),
);

describe("l1-eval relational-completeness vectors", () => {
  it("fixture ids match the pinned ids", () => {
    for (const d of evalRelational.fixture.deltas) {
      expect(makeDelta(parseClaims(d.claims)).id).toBe(d.id);
    }
  });

  for (const c of evalRelational.cases) {
    it(c.name, () => {
      const result = asDSet(evalTerm(parseTerm(c.term), relationalSet, 1_000_000_000_000_000));
      expect(result.set.ids()).toEqual(c.expected.ids);
      expect(resultCanonicalHex(result)).toBe(c.expectedCanonicalHex);
    });
  }

  it("Codd's identity: ∩ evaluates byte-identically to R − (R − S)", () => {
    const a = evalRelational.cases.find((c) => c.name === "intersect-of-instances");
    const b = evalRelational.cases.find((c) => c.name === "intersect-via-double-minus");
    expect(a?.expectedCanonicalHex).toBeDefined();
    expect(a?.expectedCanonicalHex).toBe(b?.expectedCanonicalHex);
  });

  it("holds 3 rejects", () => {
    expect(evalRelational.rejects).toHaveLength(3);
  });
  for (const r of evalRelational.rejects) {
    it(`rejects: ${r.name}`, () => {
      expect(() => evalTerm(parseTerm(r.term), relationalSet, 1_000_000_000_000_000)).toThrow();
    });
  }
});

// --- property tests -----------------------------------------------------------------------------

const pointerArb: fc.Arbitrary<Pointer> = fc.record({
  role: fc.constantFrom("r1", "r2", "negates"),
  target: fc.oneof(
    fc.constantFrom("x", "y").map((value) => ({ kind: "primitive" as const, value })),
    fc
      .constantFrom("e1", "e2")
      .map((id) => ({ kind: "entity" as const, entity: { id, context: "c1" } })),
  ),
});

const claimsArb: fc.Arbitrary<Claims> = fc.record({
  timestamp: fc.integer({ min: 0, max: 1000 }),
  validFrom: fc.integer({ min: 0, max: 1000 }),
  author: fc.constantFrom("did:key:zA", "did:key:zB"),
  pointers: fc.array(pointerArb, { minLength: 1, maxLength: 2 }),
});

const setArb: fc.Arbitrary<DeltaSet> = fc
  .array(
    claimsArb.map((c) => makeDelta(c)),
    { maxLength: 15 },
  )
  .map((ds) => DeltaSet.from(ds));

const predPool: Pred[] = [
  parsePred({ match: { field: "author", cmp: "eq", const: "did:key:zA" } }),
  parsePred({ match: { field: "timestamp", cmp: "lte", const: 500 } }),
  parsePred({ hasPointer: { role: { exact: "r1" } } }),
  parsePred({ hasPointer: { targetEntity: "e1" } }),
  parsePred("true"),
  parsePred({ not: { match: { field: "author", cmp: "eq", const: "did:key:zA" } } }),
];
const predArb = fc.constantFrom(...predPool);

const selectTerm = (pred: Pred, of: Term = { kind: "input" }): Term => ({
  kind: "select",
  pred,
  of,
});

describe("evaluator laws (SPEC-2)", () => {
  it("select composes by conjunction: select(p, select(q, D)) = select(and(p,q), D)", () => {
    fc.assert(
      fc.property(setArb, predArb, predArb, (d, p, q) => {
        const nested = asDSet(evalTerm(selectTerm(p, selectTerm(q)), d, 1_000_000_000_000_000));
        const conj = asDSet(
          evalTerm(selectTerm({ kind: "and", left: p, right: q }), d, 1_000_000_000_000_000),
        );
        return nested.set.digest() === conj.set.digest();
      }),
    );
  });

  it("select is monotone: select(p, A) ⊆ select(p, A ∪ B)", () => {
    fc.assert(
      fc.property(setArb, setArb, predArb, (a, b, p) => {
        const small = asDSet(evalTerm(selectTerm(p), a, 1_000_000_000_000_000));
        const big = asDSet(evalTerm(selectTerm(p), merge(a, b), 1_000_000_000_000_000));
        return [...small.set].every((d) => big.set.has(d.id));
      }),
    );
  });

  it("mask(drop) yields a subset of its operand", () => {
    fc.assert(
      fc.property(setArb, (d) => {
        const masked = asDSet(
          evalTerm(
            { kind: "mask", policy: { kind: "drop" }, of: { kind: "input" } },
            d,
            1_000_000_000_000_000,
          ),
        );
        return [...masked.set].every((x) => d.has(x.id));
      }),
    );
  });

  it("union over selects equals select over disjunction", () => {
    fc.assert(
      fc.property(setArb, predArb, predArb, (d, p, q) => {
        const viaUnion = asDSet(
          evalTerm(
            { kind: "union", left: selectTerm(p), right: selectTerm(q) },
            d,
            1_000_000_000_000_000,
          ),
        );
        const viaOr = asDSet(
          evalTerm(selectTerm({ kind: "or", left: p, right: q }), d, 1_000_000_000_000_000),
        );
        return viaUnion.set.digest() === viaOr.set.digest();
      }),
    );
  });

  it("select agrees with direct fork over evalPred", () => {
    fc.assert(
      fc.property(setArb, predArb, (d, p) => {
        const viaTerm = asDSet(evalTerm(selectTerm(p), d, 1_000_000_000_000_000));
        const viaFork = fork(d, (x: Delta) => evalPred(p, x));
        return viaTerm.set.digest() === viaFork.digest();
      }),
    );
  });
});

// --- byte-honest strings (ERRATA D16: NFC demoted to authoring hygiene) ----------------------------

describe("byte-honest strings at the boundary (ERRATA D16)", () => {
  it("admits both spellings, as two distinct claims", () => {
    const composed = makeDelta({
      timestamp: 0,
      validFrom: 0,
      author: "a",
      pointers: [{ role: "caf\u00e9", target: { kind: "primitive", value: 1 } }],
    });
    const decomposed = makeDelta({
      timestamp: 0,
      validFrom: 0,
      author: "a",
      pointers: [{ role: "cafe\u0301", target: { kind: "primitive", value: 1 } }],
    });
    expect(composed.id).toMatch(/^1e20/);
    expect(decomposed.id).toMatch(/^1e20/);
    // canonical equivalence is a human judgment the substrate declines to make (the same
    // honesty as image/PNG vs image/png, D12): different bytes, different claims
    expect(decomposed.id).not.toBe(composed.id);
  });
});

// --- a long negation chain (SPEC-2 §4.3, issue #211) ---------------------------------------------

// Any author can write a chain: d0, a negation of d0, a negation of that negation, and so on. The
// walk must not grow the call stack with the chain. The old recursive walk threw a RangeError at
// about 2,700 negations.
describe("mask over a long negation chain (SPEC-2 §4.3, issue #211)", () => {
  const NEGATIONS = 50_001; // odd: d0 is negated
  const chain: Delta[] = [
    makeDelta({
      timestamp: 1,
      validFrom: 1,
      author: "alice",
      pointers: [{ role: "name", target: { kind: "entity", entity: { id: "e" } } }],
    }),
  ];
  for (let i = 1; i <= NEGATIONS; i++) {
    chain.push(makeDelta(makeNegationClaims("bob", 1, chain[i - 1]!.id)));
  }
  // A fixed-seed shuffle (xorshift32), so the arrival order is the same on every run.
  const shuffled = (deltas: readonly Delta[]): Delta[] => {
    const out = [...deltas];
    let s = 0x2545f491;
    for (let i = out.length - 1; i > 0; i--) {
      s ^= s << 13;
      s >>>= 0;
      s ^= s >>> 17;
      s ^= s << 5;
      s >>>= 0;
      const j = s % (i + 1);
      [out[i], out[j]] = [out[j]!, out[i]!];
    }
    return out;
  };
  const mask = (policy: Extract<Term, { kind: "mask" }>["policy"], set: DeltaSet) =>
    asDSet(evalTerm({ kind: "mask", policy, of: { kind: "input" } }, set, 2));
  // On an unbranched chain of n negations, d_i stands exactly when n - i is even.
  const standing = (n: number): string[] =>
    chain
      .slice(0, n + 1)
      .filter((_, i) => (n - i) % 2 === 0)
      .map((d) => d.id)
      .sort();

  const orders: Array<[string, (d: readonly Delta[]) => Delta[]]> = [
    ["in chain order", (d) => [...d]],
    ["in reverse order", (d) => [...d].reverse()],
    ["shuffled with a fixed seed", shuffled],
  ];
  for (const [name, order] of orders) {
    it(`drop gives the parity answer for odd and even chains, ${name}`, () => {
      for (const n of [NEGATIONS, NEGATIONS - 1]) {
        const out = mask({ kind: "drop" }, DeltaSet.from(order(chain.slice(0, n + 1))));
        expect(out.set.has(chain[0]!.id)).toBe(n % 2 === 0);
        expect(out.set.ids()).toEqual(standing(n));
      }
    }, 60_000);
  }

  it("trust(true) and annotate agree with drop on the chain", () => {
    const set = DeltaSet.from(chain);
    const kept = standing(NEGATIONS);
    const keptSet = new Set(kept);
    expect(mask({ kind: "trust", pred: { kind: "true" } }, set).set.ids()).toEqual(kept);
    const annotated = mask({ kind: "annotate" }, set);
    expect(annotated.set.size).toBe(chain.length);
    expect([...annotated.negated].sort()).toEqual(
      chain
        .map((d) => d.id)
        .filter((id) => !keptSet.has(id))
        .sort(),
    );
  }, 60_000);
});

// --- the in-progress rule of mask on a negation cycle (SPEC-2 §4.3, ERRATA-2 E26) -----------------

// A verified set cannot hold a cycle: each id hashes its claims. These deltas carry forged ids,
// held without the check, to pin what the walk answers when it meets a delta that is in progress.
// The answer depends on the delta where the walk starts: the first member in arrival order. The
// Rust witness pins the same answers for the same graphs (`eval.rs`, unit test
// `mask_on_a_negation_cycle_depends_on_the_start`).
describe("mask on a negation cycle: the answer depends on the start (E26 guard)", () => {
  const forged = (id: string, negated: string[]): Delta => ({
    id,
    claims: {
      timestamp: 1,
      validFrom: 1,
      author: "a",
      pointers: negated.map((delta) => ({
        role: "negates",
        target: { kind: "delta", deltaRef: { delta } },
      })),
    },
  });
  // Each entry: the graph as "x negates y" pairs, the start, and the members that stand.
  const cases: Array<[string, Array<[string, string]>, string, string[]]> = [
    [
      "two, from a",
      [
        ["a", "b"],
        ["b", "a"],
      ],
      "a",
      ["a"],
    ],
    [
      "two, from b",
      [
        ["a", "b"],
        ["b", "a"],
      ],
      "b",
      ["b"],
    ],
    [
      "three, from a",
      [
        ["b", "a"],
        ["c", "b"],
        ["a", "c"],
      ],
      "a",
      ["b"],
    ],
    [
      "three, from b",
      [
        ["b", "a"],
        ["c", "b"],
        ["a", "c"],
      ],
      "b",
      ["c"],
    ],
    [
      "three, from c",
      [
        ["b", "a"],
        ["c", "b"],
        ["a", "c"],
      ],
      "c",
      ["a"],
    ],
    // The walk meets b in progress below the start: c's answer comes from b's in-progress answer.
    [
      "three where b negates two, from a",
      [
        ["b", "a"],
        ["b", "c"],
        ["c", "b"],
      ],
      "a",
      ["b"],
    ],
  ];
  for (const [name, edges, start, standing] of cases) {
    it(`a cycle of ${name} keeps ${standing.join(", ")}`, () => {
      // One delta for each id of the graph, with a pointer for each delta that it negates.
      const ids = [...new Set(edges.flat())];
      const negates = (x: string): string[] => edges.filter(([by]) => by === x).map(([, y]) => y);
      const deltas = ids.map((x) => forged(x, negates(x)));
      const set = new DeltaSet();
      for (const d of deltas.filter((d) => d.id === start)) holdChecked(set, d);
      for (const d of deltas.filter((d) => d.id !== start)) holdChecked(set, d);
      const term: Term = { kind: "mask", policy: { kind: "drop" }, of: { kind: "input" } };
      expect(asDSet(evalTerm(term, set, 2)).set.ids()).toEqual(standing);
    });
  }
});
