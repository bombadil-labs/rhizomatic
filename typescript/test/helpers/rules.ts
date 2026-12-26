// Decision rules: check, bind and the pair type of a rule.

import assert from "node:assert/strict";
import { CheckedRule } from "../../src/value.ts";
import { type BoundRule, checkRule } from "../../src/internal/value/rule.ts";
import { type Binding, type ParameterDeclaration } from "../../src/internal/value/plan.ts";
import { key, option, recordT, T_SET, type Ty } from "./types.ts";
import { make } from "./values.ts";
import { bindRule } from "./value-runners.ts";

// The §18 rule as program bytes, by hand from discovery §§14, 16 and 18 (as in ./pointers-handoff.test.ts).
export const SH = "sourceHeader";
export const SS = "sourceSigners";
export const TH = "targetHeader";
export const TS = "targetSigners";
export const headerTy = recordT(["author", key], ["authored", option({ kind: "time" })], ["generation", { kind: "number" }],
  ["lower", option({ kind: "time" })], ["profile", { kind: "text" }], ["ref", { kind: "ref" }], ["upper", option({ kind: "time" })]);

export function pairTy(mask: number): Ty {
  const fields: [string, Ty][] = [["source", { kind: "ref" }]];
  if (mask & 1) fields.push([SH, option(headerTy)]);
  if (mask & 2) fields.push([SS, T_SET(key)]);
  fields.push(["target", { kind: "ref" }]);
  if (mask & 4) fields.push([TH, option(headerTy)]);
  if (mask & 8) fields.push([TS, T_SET(key)]);
  return recordT(...fields);
}

export function rulePlan(rule: unknown, params: readonly ParameterDeclaration[] = []): CheckedRule {
  const r = checkRule(rule, params);
  assert.ok(r.ok, "expected the rule to check");
  return r.plan;
}

export function bindTo(p: CheckedRule, bindings: readonly Binding[] = []): BoundRule {
  const r = bindRule(p, bindings);
  assert.ok(r.ok, "expected the rule to bind");
  return r.rule;
}
export const invalidRule = (rule: unknown, params: readonly ParameterDeclaration[] = [], message?: string) =>
  assert.deepEqual(checkRule(rule, params), { ok: false, reason: "invalid-program" }, message);
export const textValue = (s: string) => make({ kind: "text" }, { kind: "text", value: s });
