// The conformance fixture adapter for spec/alg2/corrections.md, "Conformance input".
// The fixture shape is a test interface: this file reads trusted, committed vectors only.

import { readFileSync } from "node:fs";
import {
  evaluateCorrections,
  indexIncoming,
  type CorrectionResult,
  type Disposition,
} from "../src/corrections.ts";

export interface ExampleInput {
  readonly candidates: readonly string[];
  readonly evidence: readonly string[];
  readonly complete: readonly string[];
  readonly pointers: readonly (readonly [string, string, string, string])[];
  readonly decisions: readonly (readonly [string, string, Disposition])[];
}

export interface Example {
  readonly name: string;
  readonly input: ExampleInput;
  /** The expected output, re-encoded as compact JSON. */
  readonly expected: string;
}

export const CORRECTIONS_SUITE = new URL("../../vectors/alg2/corrections.json", import.meta.url);

const ID = /^[a-z][a-z0-9-]*$/;

/** Reads and validates a suite. An absent, empty or misshapen suite throws. */
export function loadSuite(path: URL | string): Example[] {
  const suite: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!Array.isArray(suite) || suite.length === 0) {
    throw new Error("the suite must be a nonempty array");
  }
  const names = new Set<string>();
  return suite.map((raw: unknown, at) => {
    const where = `example ${at}`;
    const example = record(raw, ["name", "input", "expected"], where);
    const name = id(example.name, `${where} name`);
    if (names.has(name)) throw new Error(`${where}: duplicate name ${name}`);
    names.add(name);
    const input = record(
      example.input,
      ["candidates", "evidence", "complete", "pointers", "decisions"],
      `${name} input`,
    );
    return {
      name,
      input: {
        candidates: ids(input.candidates, `${name} candidates`),
        evidence: ids(input.evidence, `${name} evidence`),
        complete: ids(input.complete, `${name} complete`),
        pointers: list(input.pointers, `${name} pointers`).map((item, i) => {
          const [source, role, kind, target] = tuple(item, 4, `${name} pointer ${i}`) as [
            string,
            string,
            string,
            string,
          ];
          return [source, role, kind, target] as const;
        }),
        decisions: list(input.decisions, `${name} decisions`).map((item, i) => {
          const [source, target, disposition] = tuple(item, 3, `${name} decision ${i}`) as [
            string,
            string,
            string,
          ];
          if (disposition !== "allow" && disposition !== "dispute") {
            throw new Error(`${name} decision ${i}: unknown disposition ${disposition}`);
          }
          return [source, target, disposition] as const;
        }),
      },
      expected: expectation(example.expected, name),
    };
  });
}

/** Runs one example through the index conversion and the evaluator. */
export function run(input: ExampleInput): CorrectionResult {
  const relation = indexIncoming({
    evidence: input.evidence,
    complete: input.complete,
    pointers: input.pointers.map(([source, role, kind, target]) => ({ source, role, kind, target })),
    decisions: input.decisions.map(([source, target, disposition]) => ({
      source,
      target,
      disposition,
    })),
  });
  return evaluateCorrections(input.candidates, relation);
}

/** The compact conformance output. Fixture IDs are ASCII, so the default sort is ASCII order. */
export function encode(result: CorrectionResult): string {
  if (result.outcome !== "ok") return JSON.stringify([result.outcome]);
  const causes = [...result.causes]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([target, { suppressors, disputes }]) => [
      target,
      [...suppressors].sort(),
      [...disputes].sort(),
    ]);
  return JSON.stringify(["ok", [...result.survivors].sort(), causes]);
}

/** Every mismatch of a suite, as "name: expected … got …". The list is empty when all pass. */
export function mismatches(examples: readonly Example[]): string[] {
  return examples.flatMap(({ name, input, expected }) => {
    const actual = encode(run(input));
    return actual === expected ? [] : [`${name}: expected ${expected} got ${actual}`];
  });
}

function record(value: unknown, keys: readonly string[], where: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${where}: expected an object`);
  }
  const actual = Object.keys(value).sort().join(",");
  if (actual !== [...keys].sort().join(",")) {
    throw new Error(`${where}: expected the keys ${keys.join(",")}, got ${actual}`);
  }
  return value as Record<string, unknown>;
}

function list(value: unknown, where: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(`${where}: expected an array`);
  return value;
}

function id(value: unknown, where: string): string {
  if (typeof value !== "string" || !ID.test(value)) {
    throw new Error(`${where}: expected a fixture string, got ${JSON.stringify(value)}`);
  }
  return value;
}

function ids(value: unknown, where: string): string[] {
  return list(value, where).map((item) => id(item, where));
}

function tuple(value: unknown, length: number, where: string): string[] {
  const items = ids(value, where);
  if (items.length !== length) throw new Error(`${where}: expected ${length} strings`);
  return items;
}

function expectation(value: unknown, name: string): string {
  const items = list(value, `${name} expected`);
  const [outcome] = items;
  const shape =
    outcome === "ok" ? items.length === 3 : (outcome === "incomplete" || outcome === "cycle") && items.length === 1;
  if (!shape) throw new Error(`${name} expected: unknown outcome ${JSON.stringify(value)}`);
  return JSON.stringify(value);
}
