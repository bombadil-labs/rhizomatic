import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  relationSignature,
  relationSignatureCanonicalHex,
} from "../packages/algebra/src/delta/alias.js";
import {
  aliasClosure,
  evalTerm,
  resultCanonicalHex,
  type AliasedSpec,
} from "../packages/algebra/src/resolve/eval.js";
import { parseClaims } from "../packages/algebra/src/delta/json-profile.js";
import { SchemaRegistry } from "../packages/algebra/src/schema/schema.js";
import { DeltaSet, makeDelta } from "../packages/algebra/src/delta/set.js";
import { termHash, termToJson } from "../packages/algebra/src/syntax/term-io.js";
import { parsePred, parseTerm } from "../packages/algebra/src/syntax/term-json.js";
import { strMatch } from "../packages/algebra/src/syntax/pred.js";
import { VOCAB_PREFIX } from "../packages/algebra/src/delta/vocab.js";

const here = dirname(fileURLToPath(import.meta.url));
const doc = JSON.parse(
  readFileSync(resolve(here, "../../../vectors/l1-eval/eval-aliased.json"), "utf8"),
) as {
  fixture: { deltas: Array<{ name: string; id: string; claims: unknown }> };
  schemas: Array<{ name: string; alg: number; body: unknown }>;
  cases: Array<{
    name: string;
    term: unknown;
    termHash: string;
    expectedClosure?: string[];
    expected: { ids?: string[]; id?: string; props?: Record<string, string[]> };
    expectedCanonicalHex: string;
  }>;
  signatures: Array<{ name: string; delta: string; signature: string[][]; canonicalHex: string }>;
};

const set = DeltaSet.from(doc.fixture.deltas.map((d) => makeDelta(parseClaims(d.claims))));
const registry = SchemaRegistry.build(
  doc.schemas.map((s) => ({ name: s.name, alg: s.alg, body: parseTerm(s.body) })),
);

// Pull the (single) aliased node out of a case's term JSON, wherever it sits.
function findAliased(v: unknown): AliasedSpec | undefined {
  if (typeof v !== "object" || v === null) return undefined;
  if (Array.isArray(v)) {
    for (const x of v) {
      const found = findAliased(x);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  const o = v as Record<string, unknown>;
  if (typeof o["aliased"] === "object" && o["aliased"] !== null) {
    const a = o["aliased"] as Record<string, unknown>;
    return {
      name: a["name"] as string,
      ...(a["via"] === undefined ? {} : { via: a["via"] as string }),
      ...(a["trust"] === undefined ? {} : { trust: parsePred(a["trust"]) }),
    };
  }
  for (const x of Object.values(o)) {
    const found = findAliased(x);
    if (found !== undefined) return found;
  }
  return undefined;
}

describe("l1-eval aliased vectors (the alias closure, SPEC-9)", () => {
  it("fixture ids are pinned", () => {
    for (const d of doc.fixture.deltas) {
      expect(makeDelta(parseClaims(d.claims)).id).toBe(d.id);
    }
  });

  for (const c of doc.cases) {
    it(c.name, () => {
      const term = parseTerm(c.term);
      expect(termHash(term)).toBe(c.termHash);
      const result = evalTerm(term, set, 1_000_000_000_000_000, undefined, registry);
      expect(resultCanonicalHex(result)).toBe(c.expectedCanonicalHex);
      if (c.expected.ids !== undefined && result.sort === "dset") {
        expect(result.set.ids()).toEqual(c.expected.ids);
      }
      if (c.expectedClosure !== undefined) {
        const spec = findAliased(c.term);
        expect(spec).toBeDefined();
        expect(aliasClosure(set, spec!)).toEqual(c.expectedClosure);
      }
    });
  }

  for (const s of doc.signatures) {
    it(`signature: ${s.name}`, () => {
      const fixture = doc.fixture.deltas.find((d) => d.name === s.delta)!;
      const d = makeDelta(parseClaims(fixture.claims));
      expect(relationSignature(d).map((p) => [...p])).toEqual(s.signature);
      expect(relationSignatureCanonicalHex(d)).toBe(s.canonicalHex);
    });
  }

  it("the closure never enters the term hash (one term, any data)", () => {
    const c = doc.cases[0]!;
    const term = parseTerm(c.term);
    // Same authored term hashes identically whether evaluated against the fixture or nothing.
    expect(termHash(term)).toBe(c.termHash);
    const empty = evalTerm(term, DeltaSet.from([]), 1_000_000_000_000_000, undefined, registry);
    expect(empty.sort).toBe("dset");
  });

  it("parse∘serialize is identity on aliased (SPEC-2 §7)", () => {
    for (const c of [...doc.cases, ...doc.schemas.map((s) => ({ term: s.body }))]) {
      const term = parseTerm(c.term);
      expect(termHash(parseTerm(termToJson(term)))).toBe(termHash(term));
    }
  });

  it("rejects holes inside an aliased trust predicate at parse time", () => {
    expect(() =>
      parseTerm({
        op: "select",
        pred: {
          hasPointer: {
            context: {
              aliased: {
                name: "employer",
                trust: {
                  match: { field: "author", cmp: "eq", const: { hole: "who" } },
                },
              },
            },
          },
        },
        in: "input",
      }),
    ).toThrow(/holes are not allowed/);
  });

  it("rejects nested aliased inside an aliased trust predicate at parse time", () => {
    expect(() =>
      parseTerm({
        op: "select",
        pred: {
          hasPointer: {
            context: {
              aliased: {
                name: "employer",
                trust: { hasPointer: { context: { aliased: { name: "job" } } } },
              },
            },
          },
        },
        in: "input",
      }),
    ).toThrow(/nested aliased/);
  });

  it("an unexpanded aliased StrMatch fails loudly if it ever reaches matching", () => {
    expect(() => strMatch({ kind: "aliased", name: "employer" }, "employer")).toThrow(/expanded/);
  });

  it("aliased with an empty input degrades to exact(name)", () => {
    expect(aliasClosure(DeltaSet.from([]), { name: "anything" })).toEqual(["anything"]);
  });

  it("the vocabulary rides the configurable prefix", () => {
    // The fixture's mapping roles must be spelled with VOCAB_PREFIX, so a prefix change
    // stays a one-line edit plus a vector regen.
    const m1 = doc.fixture.deltas.find((d) => d.name === "m1-employer")!;
    expect(JSON.stringify(m1.claims)).toContain(`${VOCAB_PREFIX}.alias.fragment`);
  });
});

// Issue #258, ERRATA-5 R10: a reading has no source, so an aliased match in its order has no
// closure. Evaluation refuses when the byPred compares two entries. It answers when it never
// compares: one entry, or a decisive order before the byPred. Rust gives the same answers.
describe("aliased in a reading order is refused, never a crash", () => {
  const fact = (author: string, at: number, role: string, value: string) =>
    makeDelta(
      parseClaims({
        timestamp: at,
        validFrom: 1,
        author,
        pointers: [
          { role: "of", target: { id: "e:1", context: "title" } },
          { role, target: value },
        ],
      }),
    );
  const two = [fact("a", 2, "value", "A"), fact("b", 3, "v", "B")];
  const read = (order: unknown) =>
    parseTerm({
      op: "resolve",
      schema: { props: { title: { pick: { order } } }, default: { pick: { order: "lexById" } } },
      in: {
        op: "group",
        key: "byTargetContext",
        in: { op: "select", pred: { hasPointer: { targetEntity: { var: "root" } } }, in: "input" },
      },
    });
  const byPred = (at: "role" | "context", match: unknown) => ({
    byPred: { pred: { hasPointer: { [at]: match } }, then: "lexById" },
  });
  const answer = (order: unknown, deltas = two) => {
    const r = evalTerm(read(order), DeltaSet.from(deltas), 1_000_000, "e:1");
    return r.sort === "view" ? r.view : r.sort;
  };
  it("two entries: the role position refuses", () => {
    expect(() => answer(byPred("role", { aliased: { name: "value" } }))).toThrow(
      'aliased("value") must be expanded before matching (SPEC-9)',
    );
  });
  it("two entries: the context position refuses", () => {
    expect(() => answer(byPred("context", { aliased: { name: "title" } }))).toThrow(
      'aliased("title") must be expanded before matching (SPEC-9)',
    );
  });
  it("one entry: the order never compares, so the read answers", () => {
    expect(answer(byPred("role", { aliased: { name: "value" } }), [two[0]!])).toEqual({
      title: "A",
    });
  });
  it("a decisive order before the byPred: the read answers", () => {
    const order = { chain: [{ byTimestamp: "desc" }, byPred("role", { aliased: { name: "v" } })] };
    expect(answer(order)).toEqual({ title: "B" });
  });
  it("the exact control answers", () => {
    expect(answer(byPred("role", { exact: "value" }))).toEqual({ title: "A" });
  });
});
