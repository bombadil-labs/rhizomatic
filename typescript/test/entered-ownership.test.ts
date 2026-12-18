// Direct imports of the helpers connecting 4.7 and 4.8 cannot confer the authority to
// issue a RootBinding or interpose a caller's callback between production and entry.
import assert from "node:assert/strict";
import { test } from "node:test";
import { selectionGraph } from "../src/publication.ts";
import { beginRoot, ROOT_LIMITS, RootWork } from "../src/internal/root.ts";
import { bindRootWith, PROGRAM_LIMITS, runRootWith } from "../src/internal/program.ts";
import { ProgramWork } from "../src/internal/program-work.ts";
import { arm, catalogStore, ctxColumn, directSelection, ECHO16, KEYS, SCAN, type Logged } from "./entered-fixture.ts";

test("a selection alone cannot yield the root emitter", () => {
  const selection = directSelection(SCAN, [ECHO16]);
  const meter = new RootWork();
  assert.throws(() => beginRoot(selection, false, meter, ROOT_LIMITS, Symbol("calls")), TypeError);
  assert.equal(meter.bindings, 0);
});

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

test("only the call recorder can continue execution through the root helper", () => {
  const { inputs, hook, log } = scan();
  assert.throws(() => runRootWith(...inputs, hook, new ProgramWork(), PROGRAM_LIMITS, Symbol("calls")), TypeError);
  assert.deepEqual(log, []);
});

test("an extra calls field cannot turn binding into execution", () => {
  const { inputs, hook, log } = scan();
  const r = bindRootWith(...inputs, hook, new ProgramWork(), PROGRAM_LIMITS);
  assert.deepEqual(r, { ok: true, bound: "bound" });
  assert.deepEqual(log, []);
});
