// Runs every shared correction example and checks that the runner refuses bad suites.

import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import { CORRECTIONS_SUITE, encode, loadSuite, mismatches, run, type ExampleInput } from "./fixture.ts";

const examples = loadSuite(CORRECTIONS_SUITE);

describe("the shared correction vectors", () => {
  test("the suite is read", () => {
    assert.ok(examples.length > 0);
  });

  for (const { name, input, expected } of examples) {
    test(name, () => {
      assert.equal(encode(run(input)), expected);
    });

    test(`${name}, reversed`, () => {
      assert.equal(encode(run(mapLists(input, (items) => [...items].reverse()))), expected);
    });

    test(`${name}, every item repeated`, () => {
      assert.equal(encode(run(mapLists(input, (items) => [...items, ...items]))), expected);
    });
  }
});

describe("the runner", () => {
  const dir = mkdtempSync(join(tmpdir(), "alg2-corrections-"));
  after(() => rmSync(dir, { recursive: true, force: true }));
  const raw = readFileSync(CORRECTIONS_SUITE, "utf8");

  const write = (file: string, text: string): string => {
    const path = join(dir, file);
    writeFileSync(path, text);
    return path;
  };

  test("reports a wrong expectation in a copy, and only that one", () => {
    const suite = JSON.parse(raw) as { name: string; expected: unknown }[];
    const changed = suite.find((example) => example.name === "reinstatement");
    assert.ok(changed, "the probe example exists");
    // The correct answer revives d. The wrong answer claims d stays suppressed.
    changed.expected = ["ok", [], [["d", [], []], ["m", [], []], ["n", ["m"], []]]];
    const found = mismatches(loadSuite(write("wrong.json", JSON.stringify(suite))));
    assert.deepEqual(found, [
      'reinstatement: expected ["ok",[],[["d",[],[]],["m",[],[]],["n",["m"],[]]]] ' +
        'got ["ok",["d"],[["d",[],[]],["m",[],[]],["n",["m"],[]]]]',
    ]);
  });

  test("reports a missing empty cause tuple", () => {
    const suite = JSON.parse(raw) as { name: string; expected: unknown }[];
    const changed = suite.find((example) => example.name === "complete-empty");
    assert.ok(changed, "the probe example exists");
    changed.expected = ["ok", ["d"], []];
    const found = mismatches(loadSuite(write("no-causes.json", JSON.stringify(suite))));
    assert.deepEqual(found, ['complete-empty: expected ["ok",["d"],[]] got ["ok",["d"],[["d",[],[]]]]']);
  });

  test("refuses an absent suite", () => {
    assert.throws(() => loadSuite(join(dir, "absent.json")), { code: "ENOENT" });
  });

  test("refuses an empty suite", () => {
    assert.throws(() => loadSuite(write("empty.json", "[]")), /nonempty array/);
  });

  test("refuses a misread example", () => {
    const suite = JSON.parse(raw) as { input: Record<string, unknown> }[];
    const first = suite[0]!;
    first.input = { ...first.input, decision: first.input.decisions };
    delete first.input.decisions;
    assert.throws(() => loadSuite(write("misread.json", JSON.stringify(suite))), /expected the keys/);
  });

  test("refuses a string outside the fixture alphabet", () => {
    const suite = JSON.parse(raw) as { input: { candidates: string[] } }[];
    suite[0]!.input.candidates = ["D"];
    assert.throws(() => loadSuite(write("alphabet.json", JSON.stringify(suite))), /fixture string/);
  });

  test("refuses an unknown outcome", () => {
    const suite = JSON.parse(raw) as { expected: unknown }[];
    suite[0]!.expected = ["unknown"];
    assert.throws(() => loadSuite(write("outcome.json", JSON.stringify(suite))), /unknown outcome/);
  });
});

function mapLists(
  input: ExampleInput,
  change: <T>(items: readonly T[]) => readonly T[],
): ExampleInput {
  return {
    candidates: change(input.candidates),
    evidence: change(input.evidence),
    complete: change(input.complete),
    pointers: change(input.pointers),
    decisions: change(input.decisions),
  };
}
