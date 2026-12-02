import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ParseError, parsePred, parseSchema, parseTerm } from "../src/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const doc = JSON.parse(
  readFileSync(resolve(here, "../../../vectors/l1-eval/eval-parse-errors.json"), "utf8"),
) as {
  cases: Array<{
    name: string;
    parse: "term" | "pred";
    input: unknown;
    error: { kind: string } & ({ path: string } | { paths: string[] });
  }>;
};

describe("SPEC-2 §8 structured parse diagnostics", () => {
  for (const c of doc.cases) {
    it(c.name, () => {
      const parse = c.parse === "term" ? parseTerm : parsePred;
      let caught: unknown;
      try {
        parse(c.input);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(ParseError);
      const error = caught as ParseError;
      expect(error.kind).toBe(c.error.kind);
      const paths = "path" in c.error ? [c.error.path] : c.error.paths;
      expect(paths).toContain(error.path);
      expect(error.message.length).toBeGreaterThan(0);
    });
  }
});

it("parseSchema reports a nested unknown key without matching its message", () => {
  let caught: unknown;
  try {
    parseSchema({ props: {}, default: { pick: { order: "lexById", extra: true } } });
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(ParseError);
  expect({ kind: (caught as ParseError).kind, path: (caught as ParseError).path }).toEqual({
    kind: "unknown-key",
    path: "/default/pick/extra",
  });
});

it("refuses a term that says difference, and names select with not and issue 202", () => {
  let caught: unknown;
  try {
    parseTerm({
      op: "union",
      left: "input",
      right: { op: "difference", of: "input", without: "input" },
    });
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(ParseError);
  const error = caught as ParseError;
  expect({ kind: error.kind, path: error.path }).toEqual({ kind: "unknown-op", path: "/right/op" });
  expect(error.message).toContain("`difference` was removed");
  expect(error.message).toContain("`select`");
  expect(error.message).toContain('{"not": q}');
  expect(error.message).toContain("issue #202");
});

it("refuses a group key const, and names byTargetContext, byRole and issue 202", () => {
  let caught: unknown;
  try {
    parseTerm({ op: "group", key: { const: "all" }, in: "input" });
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(ParseError);
  const error = caught as ParseError;
  expect({ kind: error.kind, path: error.path }).toEqual({
    kind: "unknown-key",
    path: "/key/const",
  });
  expect(error.message).toContain("group key `const` was removed");
  expect(error.message).toContain('"byTargetContext"');
  expect(error.message).toContain('"byRole"');
  expect(error.message).toContain("issue #202");
});

it("reads the op of a term once: an op that changes between reads cannot turn union into intersect", () => {
  let reads = 0;
  const raw = {
    get op() {
      reads += 1;
      return reads === 1 ? "union" : "intersect";
    },
    left: "input",
    right: { op: "select", pred: "false", in: "input" },
  };
  expect(parseTerm(raw).kind).toBe("union");
  expect(reads).toBe(1);
});
