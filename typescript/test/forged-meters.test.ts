// A meter is consumer input: a run or a binding checks its private fields before it reads a binding.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  bindRule, checkOperation, checkRule, checkSummary, checkValues, ExpressionWork, RuleWork, runOperation, runSummary, runValues, ValueWork,
  type Binding,
} from "../src/value.ts";
import { makeProgramContext, ProgramType } from "../src/internal/value/plan.ts";
import { checkProgramRule } from "../src/internal/value/rule.ts";
import { record, ref, set } from "./helpers/types.ts";
import { TRUE } from "./helpers/values.ts";

const rows = set(record(["key", ref]));
const yes = ["literal", TRUE];

describe("a prototype-forged meter throws before any binding is read", () => {
  const expressions = Object.create(ExpressionWork.prototype) as ExpressionWork;
  const rules = Object.create(RuleWork.prototype) as RuleWork;
  const tooMany = [["x", TRUE], ["y", TRUE], ["z", TRUE]] as unknown as Binding[];
  const unread = new Proxy<Binding[]>([], { get() { throw new Error("a binding list was read"); } });
  const refuses = (run: (bindings: Binding[]) => unknown) => {
    for (const bindings of [tooMany, unread]) assert.throws(() => run(bindings), TypeError);
  };

  test("runOperation, runValues and runSummary", () => {
    const where = checkOperation(["where", ["a"], yes], [["a", "relation", rows]]);
    const values = checkValues(["values", record(["key", ref]), []], []);
    const summary = checkSummary(["summarize", ["a"], ["a"], ["field", ["row"], "key"], []], [["a", "relation", rows]]);
    assert.ok(where.ok && values.ok && summary.ok);
    refuses((bindings) => runOperation(where.operation, bindings, expressions));
    refuses((bindings) => runValues(values.values, bindings, expressions));
    refuses((bindings) => runSummary(summary.summary, bindings, expressions));
  });

  test("bindRule, for a standalone rule and for a program rule that it always refuses", () => {
    const own = checkRule([[[yes, "dispute"]], "ignore"], []);
    const g = ProgramType.fromType(rows, new ValueWork());
    const context = makeProgramContext([], () => null, () => null, new ExpressionWork());
    const program = checkProgramRule([[[["exists", ["g"], yes, yes, yes], "dispute"]], "ignore"], [], context, new RuleWork(), () => g);
    assert.ok(own.ok && program.ok);
    refuses((bindings) => bindRule(own.plan, bindings, rules));
    refuses((bindings) => bindRule(program.plan, bindings, rules));
    assert.deepEqual(bindRule(program.plan, []), { ok: false, reason: "invalid-binding" });
  });
});
