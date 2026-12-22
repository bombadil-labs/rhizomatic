// Binding an authorized root never enters it (spec/alg2/13-invocations.md §§1–3).
import assert from "node:assert/strict";
import { test } from "node:test";
import { selectionGraph } from "../src/publication.ts";
import { bindRootWith, PROGRAM_LIMITS } from "../src/internal/program.ts";
import { ProgramWork } from "../src/internal/program-work.ts";
import { arm, catalogStore, ctxColumn, directSelection, ECHO16, KEYS, SCAN, type Logged } from "./entered-fixture.ts";

function scan() {
  const log: Logged[] = [];
  const graph = selectionGraph(directSelection(SCAN, [ECHO16]));
  const column = ctxColumn("C", 1, catalogStore("C", 1), log, arm());
  const inputs = [graph, [["keys", KEYS()]], ["repeated"], [], "answer", null, [column], [["catalog", [0]]], [], () => true] as const;
  const hook = {
    batch: false, publications: [], emit: () => "bound",
    calls: { enter() { assert.fail("a caller intercepted the child's arguments"); } },
  };
  return { inputs, hook, log };
}

test("an extra calls field cannot turn binding into execution", () => {
  const { inputs, hook, log } = scan();
  const r = bindRootWith(...inputs, hook, new ProgramWork(), PROGRAM_LIMITS);
  assert.deepEqual(r, { ok: true, bound: "bound" });
  assert.deepEqual(log, []);
});
