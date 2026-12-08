import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { evalTerm, resultCanonicalHex, type Term } from "../packages/algebra/src/resolve/eval.js";
import { parseClaims } from "../packages/algebra/src/delta/json-profile.js";
import { Reactor } from "../packages/peer/src/reactor/reactor.js";
import { SchemaRegistry } from "../packages/algebra/src/schema/schema.js";
import { DeltaSet, makeDelta, makeNegationClaims } from "../packages/algebra/src/delta/set.js";
import { parseSchema, parseTerm } from "../packages/algebra/src/syntax/term-json.js";
import type { Delta, Pointer } from "../packages/algebra/src/delta/types.js";

const here = dirname(fileURLToPath(import.meta.url));
const expandDoc = JSON.parse(
  readFileSync(resolve(here, "../../../vectors/l1-eval/eval-expand.json"), "utf8"),
) as {
  fixture: { deltas: Array<{ name: string; claims: unknown }> };
  readings: unknown[];
  schemas: Array<{ name: string; alg: number; body: unknown }>;
};

const baseDeltas = expandDoc.fixture.deltas.map((d) => makeDelta(parseClaims(d.claims)));
const registry = SchemaRegistry.build(
  expandDoc.schemas.map((s) => ({ name: s.name, alg: s.alg, body: parseTerm(s.body) })),
  expandDoc.readings.map((r) => parseSchema(r)),
);
const movieDeepBody = registry.get("MovieDeep")!.body;

// Extend the world with a negation chain over the cast edge: n1 negates c1, n2 negates n1.
const byName = new Map(expandDoc.fixture.deltas.map((d, i) => [d.name, baseDeltas[i]!]));
const c1 = byName.get("c1-cast")!;
const n1 = makeDelta(makeNegationClaims("did:key:zNeg", 900, c1.id));
const n2 = makeDelta(makeNegationClaims("did:key:zNeg", 950, n1.id));
const allDeltas: Delta[] = [...baseDeltas, n1, n2];

// A non-anchored term: a reflection over every delta — must dispatch broadly.
const bagTerm = parseTerm({
  op: "group",
  key: "byTargetContext",
  in: {
    op: "select",
    pred: { inView: { term: "input", field: "author", extract: { field: "author" } } },
    in: "input",
  },
});

// A non-anchored term whose answer at the root changes when a delta lands off the root: a claim
// counts only when its author is named by some grantee pointer, wherever that grant points.
const grantedTerm = parseTerm({
  op: "group",
  key: "byTargetContext",
  in: {
    op: "select",
    pred: {
      inView: {
        term: { op: "select", pred: { hasPointer: { role: { exact: "grantee" } } }, in: "input" },
        field: "author",
        extract: { role: "grantee" },
      },
    },
    in: "input",
  },
});
// The grant points at "grants", not at movie:matrix, and enables Alice's existing matrix claims.
const offRootGrant = makeDelta(
  parseClaims({
    timestamp: 960,
    validFrom: 960,
    author: "did:key:zGrantor",
    pointers: [
      { role: "subject", target: { id: "grants", context: "grant" } },
      { role: "grantee", target: "did:key:zAlice" },
    ],
  }),
);

function batchHex(term: Term, set: DeltaSet, root: string): string {
  return resultCanonicalHex(evalTerm(term, set, 1_000_000_000_000_000, root, registry));
}

describe("incremental equivalence (SPEC-4 §1 — the defining contract)", () => {
  it("materializations equal batch evaluation after EVERY ingest, any order, and an off-root grant refreshes a non-anchored view", () => {
    const deltas = [...allDeltas, offRootGrant];
    fc.assert(
      fc.property(fc.shuffledSubarray(deltas, { minLength: deltas.length }), (perm) => {
        const r = new Reactor();
        r.register(
          "deep",
          movieDeepBody,
          ["movie:matrix", "movie:brzrkr"],
          1_000_000_000_000_000,
          registry,
        );
        r.register("bag", grantedTerm, ["movie:matrix"], 1_000_000_000_000_000, registry);
        const grow = new DeltaSet();
        for (const d of perm) {
          if (r.ingest(d).status !== "accepted") return false;
          grow.add(d);
          for (const root of ["movie:matrix", "movie:brzrkr"]) {
            if (r.materializedHex("deep", root) !== batchHex(movieDeepBody, grow, root)) {
              return false;
            }
          }
          if (
            r.materializedHex("bag", "movie:matrix") !== batchHex(grantedTerm, grow, "movie:matrix")
          ) {
            return false;
          }
        }
        return true;
      }),
      { numRuns: 40 },
    );
  });

  it("the negation chain plays out incrementally: suppress, then reinstate", () => {
    const r = new Reactor();
    r.register("deep", movieDeepBody, ["movie:matrix"], 1_000_000_000_000_000, registry);
    for (const d of baseDeltas) r.ingest(d);
    const withCast = r.materializedHex("deep", "movie:matrix")!;

    r.ingest(n1); // suppresses c1: the cast property (and the keanu subtree) disappears
    const suppressed = r.materializedHex("deep", "movie:matrix")!;
    expect(suppressed).not.toBe(withCast);

    r.ingest(n2); // reinstates c1 via negation-of-negation
    expect(r.materializedHex("deep", "movie:matrix")).toBe(withCast);
  });

  it("dispatch skips irrelevant deltas for anchored terms", () => {
    const r = new Reactor();
    r.register("deep", movieDeepBody, ["movie:matrix"], 1_000_000_000_000_000, registry);
    for (const d of baseDeltas) r.ingest(d);
    const before = r.evalCountOf("deep");
    const stranger = makeDelta(
      parseClaims({
        timestamp: 9999,
        validFrom: 9999,
        author: "did:key:zStranger",
        pointers: [
          { role: "subject", target: { id: "movie:unrelated", context: "title" } },
          { role: "value", target: "Speed" },
        ],
      }),
    );
    r.ingest(stranger);
    expect(r.evalCountOf("deep")).toBe(before); // not even re-evaluated
    expect(r.changesFromLastIngest()).toEqual([]);
  });

  it("change events fire only on real content change", () => {
    const r = new Reactor();
    r.register("deep", movieDeepBody, ["movie:matrix"], 1_000_000_000_000_000, registry);
    const m1 = byName.get("m1-matrix-title")!;
    r.ingest(m1);
    expect(r.changesFromLastIngest()).toEqual([
      {
        materialization: "deep",
        root: "movie:matrix",
        changedProps: ["title"],
        responsibleDeltaIds: [m1.id],
        newHex: r.materializedHex("deep", "movie:matrix"),
      },
    ]);
  });

  it("refreshes an external lowering dependency and notifies an existing subscriber", () => {
    const r = new Reactor();
    const now = 1_000_000_000_000_000;
    const emptyBag = parseTerm({
      op: "group",
      key: "byTargetContext",
      in: { op: "select", pred: "false", in: "input" },
    });
    let include = false;
    r.register("external", bagTerm, ["movie:matrix"], now, undefined, () => ({
      term: include ? bagTerm : emptyBag,
    }));
    expect(r.ingest(byName.get("m1-matrix-title")!).status).toBe("accepted");
    const events: import("../packages/peer/src/reactor/reactor.js").MaterializationChange[] = [];
    r.subscribe("external", (change) => events.push(change));
    const before = r.materializedHex("external", "movie:matrix");
    const size = r.size;

    include = true; // an explicit dependency changed outside this reactor
    expect(r.advanceTime(now)).toEqual([]); // same time, no local boundary
    const changes = r.refreshAll(now);
    expect(changes).toEqual([
      {
        materialization: "external",
        root: "movie:matrix",
        changedProps: ["title"],
        responsibleDeltaIds: [],
        newHex: r.materializedHex("external", "movie:matrix"),
      },
    ]);
    expect(events).toEqual(changes);
    expect(r.materializedHex("external", "movie:matrix")).not.toBe(before);
    expect(r.size).toBe(size);

    expect(r.refreshAll(now)).toEqual([]); // no content change, no second frame
    expect(events).toHaveLength(1);
    include = false;
    expect(r.refreshAll(now)).toHaveLength(1);
    expect(r.materializedHex("external", "movie:matrix")).toBe(before);
    expect(events).toHaveLength(2);
  });

  it("expansion support: a delta about an expanded entity re-materializes the parent", () => {
    const r = new Reactor();
    r.register("deep", movieDeepBody, ["movie:matrix"], 1_000_000_000_000_000, registry);
    for (const d of baseDeltas) r.ingest(d);
    const before = r.materializedHex("deep", "movie:matrix");
    // a new claim about keanu (an EXPANDED entity, not the root)
    const award = makeDelta(
      parseClaims({
        timestamp: 1500,
        validFrom: 1500,
        author: "did:key:zCritic",
        pointers: [
          { role: "subject", target: { id: "actor:keanu", context: "award" } },
          { role: "value", target: "Best Stoic" },
        ],
      }),
    );
    r.ingest(award);
    const after = r.materializedHex("deep", "movie:matrix");
    expect(after).not.toBe(before);
    const grow = DeltaSet.from([...baseDeltas, award]);
    expect(after).toBe(batchHex(movieDeepBody, grow, "movie:matrix"));
  });
});

// The dispatch walk (SPEC-4 §4.3, issue #229). When a negation arrives, the reactor walks its
// negates chain down to learn whether the chain reaches a view's support. The walk over-matches
// past a depth of 64. These tests hold its cost and its answer.
describe("the dispatch walk of a negation (issue #229)", () => {
  const leafTerm = parseTerm({
    op: "group",
    key: "byTargetContext",
    in: {
      op: "select",
      pred: { hasPointer: { targetEntity: { var: "root" } } },
      in: { op: "mask", policy: "drop", in: "input" },
    },
  });
  const NOW = 1_000_000_000_000_000;
  const ROOT = "e:root";
  const OFF = "e:off";

  function fact(entity: string, t: number): Delta {
    return makeDelta(
      parseClaims({
        timestamp: t,
        validFrom: t,
        author: "did:key:zFact",
        pointers: [
          { role: "subject", target: { id: entity, context: "name" } },
          { role: "value", target: `v${t}` },
        ],
      }),
    );
  }

  function negationOf(targets: readonly string[], t: number): Delta {
    return makeDelta({
      timestamp: t,
      validFrom: t,
      author: "did:key:zNeg",
      pointers: targets.map(
        (id): Pointer => ({ role: "negates", target: { kind: "delta", deltaRef: { delta: id } } }),
      ),
    });
  }

  function freshHex(set: DeltaSet): string {
    return resultCanonicalHex(evalTerm(leafTerm, set, NOW, ROOT));
  }

  it("one ingest stays cheap on a ladder of shared negators that never reaches the support", () => {
    // Level 0 is a fact off the root. Each next level holds two negations, and each one negates
    // both deltas of the level below. A walk with no memo visits 3 * 2^26 - 2 deltas here.
    const DEPTH = 26;
    const r = new Reactor();
    const grow = new DeltaSet();
    const add = (d: Delta): void => {
      expect(r.ingest(d).status).toBe("accepted");
      grow.add(d);
    };
    add(fact(ROOT, 1));
    const base = fact(OFF, 2);
    add(base);
    let level = [base.id];
    let t = 100;
    for (let i = 0; i < DEPTH; i++) {
      const a = negationOf(level, ++t);
      const b = negationOf(level, ++t);
      add(a);
      add(b);
      level = [a.id, b.id];
    }
    r.register("leaf", leafTerm, [ROOT], NOW);
    const evals = r.evalCountOf("leaf");
    const top = negationOf(level, ++t);
    const started = performance.now();
    add(top);
    const elapsed = performance.now() - started;
    expect(r.evalCountOf("leaf")).toBe(evals); // the ladder never reaches the root
    expect(r.materializedHex("leaf", ROOT)).toBe(freshHex(grow));
    expect(elapsed).toBeLessThan(1000);
  });

  it("a plain chain longer than the depth cap keeps each view equal to a fresh evaluation", () => {
    for (const length of [60, 64, 65, 66, 70, 200]) {
      for (const entity of [ROOT, OFF]) {
        const base = fact(entity, 1);
        const chain: Delta[] = [];
        let prev = base.id;
        for (let i = 0; i < length; i++) {
          const n = negationOf([prev], 100 + i);
          chain.push(n);
          prev = n.id;
        }
        const mid = Math.floor(length / 2);
        const orders: Record<string, Delta[]> = {
          forward: [base, ...chain],
          reverse: [...chain].reverse().concat([base]),
          middleLast: [base, ...chain.slice(0, mid), ...chain.slice(mid + 1), chain[mid]!],
        };
        for (const [order, seq] of Object.entries(orders)) {
          const r = new Reactor();
          r.register("leaf", leafTerm, [ROOT], NOW);
          const grow = new DeltaSet();
          for (const d of seq) {
            expect(r.ingest(d).status).toBe("accepted");
            grow.add(d);
            expect(r.materializedHex("leaf", ROOT), `${length} ${entity} ${order}`).toBe(
              freshHex(grow),
            );
          }
        }
      }
    }
  });

  it("refreshes exactly when the walk with no memo would, on 2,000 random graphs", () => {
    // The walk as it stood before issue #229: no memo, an over-match past a depth of 64.
    const reference = (held: DeltaSet, id: string, depth: number): boolean => {
      if (depth > 64) return true;
      const target = held.get(id);
      if (target === undefined) return false;
      if (
        target.claims.pointers.some(
          (p) => p.target.kind === "entity" && p.target.entity.id === ROOT,
        )
      )
        return true;
      for (const p of target.claims.pointers) {
        if (p.role !== "negates" || p.target.kind !== "delta") continue;
        if (reference(held, p.target.deltaRef.delta, depth + 1)) return true;
      }
      return false;
    };
    // Does the chain reach the root at any depth? This is the answer with no cap.
    const reaches = (held: DeltaSet, id: string, seen: Set<string>): boolean => {
      if (seen.has(id)) return false;
      seen.add(id);
      const d = held.get(id);
      if (d === undefined) return false;
      return d.claims.pointers.some(
        (p) =>
          (p.target.kind === "entity" && p.target.entity.id === ROOT) ||
          (p.role === "negates" &&
            p.target.kind === "delta" &&
            reaches(held, p.target.deltaRef.delta, seen)),
      );
    };
    const expectRefresh = (held: DeltaSet, d: Delta): boolean =>
      d.claims.pointers.some((p) => p.target.kind === "entity" && p.target.entity.id === ROOT) ||
      d.claims.pointers.some(
        (p) =>
          p.role === "negates" &&
          p.target.kind === "delta" &&
          reference(held, p.target.deltaRef.delta, 0),
      );

    let seed = 0x2299;
    const next = (bound: number): number => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      seed >>>= 0;
      return seed % bound;
    };
    let refreshes = 0;
    let capped = 0;
    for (let g = 0; g < 2000; g++) {
      let t = 1;
      const facts = Array.from({ length: 1 + next(3) }, () =>
        fact(next(2) === 0 ? ROOT : OFF, t++),
      );
      const ghost = fact(ROOT, t++); // a target that the reactor never holds
      const nodes: Delta[] = [...facts];
      // Every tenth graph is a chain near the depth cap, with shortcuts that reach one delta at
      // two depths. The other graphs are small and wide.
      const long = g % 10 === 0;
      if (long) {
        const length = 58 + next(12);
        for (let i = 0; i < length; i++) {
          const targets = [nodes[nodes.length - 1]!.id];
          if (next(5) === 0) {
            const shortcut = nodes[Math.max(0, nodes.length - 2 - next(4))]!.id;
            if (!targets.includes(shortcut)) {
              if (next(2) === 0) targets.unshift(shortcut);
              else targets.push(shortcut);
            }
          }
          nodes.push(negationOf(targets, t++));
        }
      } else {
        const count = 1 + next(12);
        for (let i = 0; i < count; i++) {
          const targets: string[] = [];
          const width = 1 + next(3);
          for (let k = 0; k < width; k++) {
            const id = next(10) === 0 ? ghost.id : nodes[next(nodes.length)]!.id;
            if (!targets.includes(id)) targets.push(id);
          }
          nodes.push(negationOf(targets, t++));
        }
        for (let i = nodes.length - 1; i > 0; i--) {
          const j = next(i + 1);
          [nodes[i], nodes[j]] = [nodes[j]!, nodes[i]!];
        }
      }
      const r = new Reactor();
      r.register("leaf", leafTerm, [ROOT], NOW);
      const held = new DeltaSet();
      for (const d of nodes) {
        held.add(d);
        const expected = expectRefresh(held, d);
        if (expected && !reaches(held, d.id, new Set())) capped += 1; // an over-match at the cap
        const before = r.evalCountOf("leaf");
        expect(r.ingest(d).status).toBe("accepted");
        expect(r.evalCountOf("leaf") - before, `graph ${g}`).toBe(expected ? 1 : 0);
        if (expected) refreshes += 1;
      }
      expect(r.materializedHex("leaf", ROOT), `graph ${g}`).toBe(freshHex(held));
    }
    // The Rust test makes the same graphs and counts the same numbers. Some refreshes come only
    // from the cap, so the graphs reach it.
    expect([refreshes, capped]).toEqual([12289, 73]);
  });
});
