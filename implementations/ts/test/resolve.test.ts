import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { evalTerm, resultCanonicalHex } from "../packages/algebra/src/resolve/eval.js";
import { parseClaims } from "../packages/algebra/src/delta/json-profile.js";
import { SchemaRegistry } from "../packages/algebra/src/schema/schema.js";
import { DeltaSet, makeDelta } from "../packages/algebra/src/delta/set.js";
import { parseSchema, parseTerm } from "../packages/algebra/src/syntax/term-json.js";

const here = dirname(fileURLToPath(import.meta.url));
const doc = JSON.parse(
  readFileSync(resolve(here, "../../../vectors/l1-eval/eval-resolve.json"), "utf8"),
) as {
  fixture: { deltas: Array<{ name: string; id: string; claims: unknown }> };
  readings: unknown[];
  schemas: Array<{ name: string; alg: number; body: unknown }>;
  cases: Array<{
    name: string;
    term: unknown;
    expectedView: unknown;
    expectedCanonicalHex: string;
  }>;
  rejects: Array<{
    name: string;
    reason: string;
    schemas?: Array<{ name: string; alg: number; body: unknown }>;
    term: unknown;
  }>;
};

const fixtureSet = DeltaSet.from(doc.fixture.deltas.map((d) => makeDelta(parseClaims(d.claims))));
const registry = SchemaRegistry.build(
  doc.schemas.map((s) => ({ name: s.name, alg: s.alg, body: parseTerm(s.body) })),
  doc.readings.map((r) => parseSchema(r)),
);

describe("l1-eval resolve vectors (SPEC-5)", () => {
  for (const c of doc.cases) {
    it(c.name, () => {
      const result = evalTerm(
        parseTerm(c.term),
        fixtureSet,
        1_000_000_000_000_000,
        undefined,
        registry,
      );
      if (result.sort !== "view") throw new Error("expected a View result");
      expect(result.view).toEqual(c.expectedView);
      expect(resultCanonicalHex(result)).toBe(c.expectedCanonicalHex);
    });
  }

  // The legacy fate (issue #23): expansions under a reading-less body refuse to resolve.
  it("holds 1 reject", () => {
    expect(doc.rejects).toHaveLength(3);
  });
  for (const r of doc.rejects) {
    it(`${r.name} — ${r.reason}`, () => {
      // A reject without its own registry reads the file's (vectors/README.md, "Rejects").
      const legacy =
        r.schemas === undefined
          ? registry
          : SchemaRegistry.build(
              r.schemas.map((s) => ({ name: s.name, alg: s.alg, body: parseTerm(s.body) })),
            );
      expect(() =>
        evalTerm(parseTerm(r.term), fixtureSet, 1_000_000_000_000_000, undefined, legacy),
      ).toThrow(/reading/);
    });
  }

  it("two policies over the same HyperView legitimately disagree (P5 pluralism)", () => {
    const latest = evalTerm(
      parseTerm({
        op: "resolve",
        schema: { default: { pick: { order: { byTimestamp: "desc" } } } },
        in: { op: "fix", schema: "MovieRaw", entity: "movie:matrix" },
      }),
      fixtureSet,
      1_000_000_000_000_000,
      undefined,
      registry,
    );
    const trustAlice = evalTerm(
      parseTerm({
        op: "resolve",
        schema: { default: { pick: { order: { byAuthorRank: ["did:key:zAlice"] } } } },
        in: { op: "fix", schema: "MovieRaw", entity: "movie:matrix" },
      }),
      fixtureSet,
      1_000_000_000_000_000,
      undefined,
      registry,
    );
    if (latest.sort !== "view" || trustAlice.sort !== "view") throw new Error("expected views");
    const l = latest.view as Record<string, unknown>;
    const t = trustAlice.view as Record<string, unknown>;
    expect(l["title"]).toBe("Matrix Reloaded");
    expect(t["title"]).toBe("The Matrix");
  });

  it("resolve demands an HView operand (R7)", () => {
    expect(() =>
      evalTerm(
        parseTerm({
          op: "resolve",
          schema: { default: { pick: { order: "lexById" } } },
          in: "input",
        }),
        fixtureSet,
        1_000_000_000_000_000,
      ),
    ).toThrow(/HView operand/);
  });

  it("an empty chain is a rejected term, not an identity (SPEC-5 §3)", () => {
    expect(() =>
      parseTerm({
        op: "resolve",
        schema: { default: { pick: { order: { chain: [] } } } },
        in: { op: "fix", schema: "MovieRaw", entity: "movie:matrix" },
      }),
    ).toThrow(/chain must name at least one order/);
  });

  it("determinism: same policy + hview => byte-identical view", () => {
    const term = parseTerm({
      op: "resolve",
      schema: { default: { all: { order: "lexById" } } },
      in: { op: "fix", schema: "MovieRaw", entity: "movie:matrix" },
    });
    const a = resultCanonicalHex(
      evalTerm(term, fixtureSet, 1_000_000_000_000_000, undefined, registry),
    );
    const b = resultCanonicalHex(
      evalTerm(term, fixtureSet, 1_000_000_000_000_000, undefined, registry),
    );
    expect(a).toBe(b);
  });
});
