// A native Term built by an older release can bypass the JSON parser. Every public walker refuses
// a kind outside the algebra; none returns undefined or copies the node through (issue #202).

import { describe, expect, it } from "vitest";
import { DeltaSet } from "../packages/algebra/src/delta/set.js";
import { anchorAnalysis } from "../packages/algebra/src/resolve/anchored.js";
import { evalTerm } from "../packages/algebra/src/resolve/eval.js";
import { SchemaRegistry } from "../packages/algebra/src/schema/schema.js";
import type { Term } from "../packages/algebra/src/syntax/model.js";
import { termCanonicalHex, termToJson } from "../packages/algebra/src/syntax/term-io.js";
import { lowerPrincipalTerm } from "../packages/peer/src/principal/term.js";
import { parseTerm } from "../packages/algebra/src/syntax/term-json.js";

const removed = { kind: "difference", of: { kind: "input" }, without: { kind: "input" } };
const grouped = { kind: "group", key: { kind: "byRole" }, of: removed } as unknown as Term;
const refusal = /unknown term kind "difference".*issue #202/;

describe("a native difference term is refused by every public walker", () => {
  it("evalTerm throws", () => {
    expect(() => evalTerm(removed as unknown as Term, new DeltaSet(), 1, "r")).toThrow(refusal);
  });
  it("termToJson throws", () => {
    expect(() => termToJson(removed as unknown as Term)).toThrow(refusal);
  });
  it("termCanonicalHex throws and emits no bytes", () => {
    expect(() => termCanonicalHex(grouped)).toThrow(refusal);
  });
  it("anchorAnalysis throws for a nested and for a top-level node", () => {
    expect(() => anchorAnalysis(grouped)).toThrow(refusal);
    expect(() => anchorAnalysis(removed as unknown as Term)).toThrow(refusal);
  });
  it("lowerPrincipalTerm throws instead of copying the node", () => {
    expect(() => lowerPrincipalTerm(grouped, new DeltaSet(), 1, () => [])).toThrow(refusal);
  });
  it("SchemaRegistry.build throws", () => {
    expect(() => SchemaRegistry.build([{ name: "Old", alg: 1, body: grouped }])).toThrow(refusal);
  });
});

describe("the unknown-kind guards let every known kind through", () => {
  it("anchorAnalysis of resolve(S, resolve(S, group(byRole, input))) is result-sort, as on main", () => {
    const S = { props: {}, default: { pick: { order: "lexById" } } };
    const term = parseTerm({
      op: "resolve",
      schema: S,
      in: { op: "resolve", schema: S, in: { op: "group", key: "byRole", in: "input" } },
    });
    expect(anchorAnalysis(term)).toEqual({ anchored: false, reason: "result-sort" });
  });
});
