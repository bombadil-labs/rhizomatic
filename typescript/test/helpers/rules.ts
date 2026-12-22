// Decision rules: check, bind and the pair type of a rule.

import assert from "node:assert/strict";
import type { Target } from "../../src/assertion.ts";
import {
  bindRule, BoundRule, CheckedRule, checkRule, RuleWork, type Binding, type ParameterDeclaration, type Value,
} from "../../src/value.ts";
import { K, unhex } from "../hand.ts";
import { REF } from "../rows-fixture.ts";
import { key, option, recordT, T_SET, type Ty } from "./types.ts";
import { make } from "./values.ts";

// The §18 rule as program bytes, by hand from discovery §§14, 16 and 18 (as in ./pointers-handoff.test.ts).
export const SH = "sourceHeader";
export const headerTy = recordT(["author", key], ["authored", option({ kind: "time" })], ["generation", { kind: "number" }],
  ["lower", option({ kind: "time" })], ["profile", { kind: "text" }], ["ref", { kind: "ref" }], ["upper", option({ kind: "time" })]);
// The §18 rule as program bytes, by hand from discovery §§14, 16 and 18 (as in ./pointers-handoff.test.ts).
export const SS = "sourceSigners";
// The §18 rule as program bytes, by hand from discovery §§14, 16 and 18 (as in ./pointers-handoff.test.ts).
export const TH = "targetHeader";
// The §18 rule as program bytes, by hand from discovery §§14, 16 and 18 (as in ./pointers-handoff.test.ts).
export const TS = "targetSigners";

export function pairTy(mask: number): Ty {
  const fields: [string, Ty][] = [["source", { kind: "ref" }]];
  if (mask & 1) fields.push([SH, option(headerTy)]);
  if (mask & 2) fields.push([SS, T_SET(key)]);
  fields.push(["target", { kind: "ref" }]);
  if (mask & 4) fields.push([TH, option(headerTy)]);
  if (mask & 8) fields.push([TS, T_SET(key)]);
  return recordT(...fields);
}
/** A resolved pair Value from hand fields. */
export const refT = (h: string) => ({ kind: "ref", address: unhex(h) }) as const;
export const headerInput = (letter: string) => [
  ["author", { kind: "key", key: unhex(K) }], ["authored", { kind: "none" }], ["generation", { kind: "number", numerator: 2n, denominator: 1n }],
  ["lower", { kind: "none" }], ["profile", { kind: "text", value: "preview.1" }], ["ref", refT(REF[letter]!)], ["upper", { kind: "none" }],
];
export const keysInput = (ks: string[]) => ks.map((k) => ({ kind: "key", key: unhex(k) }));

export function pairValue(mask: number, s: string, t: string, e: { sh?: string | null; ss?: string[]; th?: string | null; ts?: string[] }): Value {
  const fields: [string, unknown][] = [["source", refT(REF[s]!)]];
  if (mask & 1) fields.push([SH, e.sh === null ? { kind: "none" } : { kind: "some", value: headerInput(e.sh!) }]);
  if (mask & 2) fields.push([SS, keysInput(e.ss!)]);
  fields.push(["target", refT(REF[t]!)]);
  if (mask & 4) fields.push([TH, e.th === null ? { kind: "none" } : { kind: "some", value: headerInput(e.th!) }]);
  if (mask & 8) fields.push([TS, keysInput(e.ts!)]);
  return make(pairTy(mask), fields);
}

export function bindTo(p: CheckedRule, bindings: [string, Value][] = []): BoundRule {
  const r = bindRule(p, bindings);
  assert.ok(r.ok, "the rule binds");
  return r.rule;
}

export function plan(rule: unknown, params: readonly ParameterDeclaration[] = [], m?: RuleWork): CheckedRule {
  const r = checkRule(rule, params, m);
  assert.ok(r.ok, "expected the rule to check");
  return r.plan;
}

export function bind(p: CheckedRule, bindings: readonly Binding[] = [], m?: RuleWork): BoundRule {
  const r = bindRule(p, bindings, m);
  assert.ok(r.ok, "expected the rule to bind");
  return r.rule;
}
export const TextT = (value: string): Target => ({ kind: "text", value });
export const invalid = (rule: unknown, params: readonly ParameterDeclaration[] = [], message?: string) =>
  assert.deepEqual(checkRule(rule, params), { ok: false, reason: "invalid-program" }, message);
export const textValue = (s: string) => make({ kind: "text" }, { kind: "text", value: s });
