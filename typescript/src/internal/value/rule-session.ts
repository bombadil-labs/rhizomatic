// Bound correction rule session across an exploration or run: spec/alg2/08-discovery.md §§3–4.

import type { StrictWork } from "../strict.ts";
import { ExecutionLimit, Unimplemented } from "../../restricted.ts";
import { MAX_NODES, RULE_LIMITS } from "../limits.ts";
import { construct, open, type P, payloadNodes, typeNodes, type Value } from "./rep.ts";
import type { ValueWork } from "./work.ts";
import type { RunBudget } from "./budget.ts";
import { typeEqual } from "./order.ts";
import { at } from "./inspect.ts";
import { POINTER_TY } from "./types.ts";
import { ENDPOINTS } from "./expression.ts";
import { buildUnion, type BuiltUnion } from "./strict-union.ts";
import { isIncomingResponse, pointersKeys, requireAddress } from "./discovery.ts";
import {
  type Bound, type BoundRule, ENDPOINT_TYPES, openBound, ruleBudget, type RuleWork,
} from "./rule.ts";
import type { SourcePointers } from "./source.ts";
import {
  judgeGroup, judgeResolved, newSession, refusePointers, type RuleJudgment,
} from "./judgment.ts";
import { BODY_RESPONSE_TY, EndpointWork, PROOF_RESPONSE_TY } from "./endpoint.ts";

/** Borrow one Pointer through a checked Value. No mutable Ref or other payload escapes. */
export function incomingPointer(response: Value, row: number, meter: ValueWork): Value {
  const s = open(response);
  if (!isIncomingResponse(meter, s.type)) throw new TypeError("expected a Set of {key, value Pointer}");
  return construct(POINTER_TY, at(s.payload as readonly (readonly P[])[], row)[1]!);
}

/** One instruction shares one private allowance across all groups, including later visits. */
export function startRule(rule: unknown, limits: unknown = RULE_LIMITS) {
  const bound = openBound(rule);
  if (bound.plan.shape.mask !== 0) {
    throw new Unimplemented(`a rule selecting ${bound.plan.shape.endpoints.join(", ")} needs endpoint evidence, which is not implemented`);
  }
  refusePointers(bound);
  const handle = rule as BoundRule;
  const budget = ruleBudget(limits);
  // One session per call: each site's relation index is built once and shared by every pair and visit.
  const session = newSession(bound.plan);
  return Object.freeze({
    rule: handle,
    matching: bound.plan.matching,
    fallback: bound.plan.fallback,
    judge(group: readonly Value[], meter: RuleWork): RuleJudgment {
      return judgeGroup(bound, handle, null, group, meter, budget, session);
    },
  });
}

/** The body or proof response type for the key {ref Ref}, with no rows. */
function endpointEmpty(index: "body" | "proof"): Value {
  return construct(index === "body" ? BODY_RESPONSE_TY : PROOF_RESPONSE_TY, Object.freeze([]));
}

export function endpointUnion(
  index: "body" | "proof", address: Uint8Array, responses: readonly Value[], width: number, meter: ValueWork, work: StrictWork,
): BuiltUnion {
  if (index !== "body" && index !== "proof") throw new TypeError("only a body or proof read supplies endpoint fields");
  return buildUnion(pointersKeys(address, meter), endpointEmpty(index), responses, width, meter, work);
}

export function copyEndpointRef(ref: Uint8Array): Uint8Array {
  requireAddress(ref);
  return new Uint8Array(ref);
}

export function startEndpointRule(rule: unknown, limits: unknown = RULE_LIMITS) {
  const bound = openBound(rule);
  refusePointers(bound);
  const session = endpointSession(bound, rule as BoundRule, ruleBudget(limits));
  return Object.freeze({
    rule: session.rule, mask: session.mask, matching: session.matching, fallback: session.fallback, pair: session.pair,
    judge(pair: Value, group: readonly Value[], meter: RuleWork): RuleJudgment {
      return session.judge(pair, group, null, meter);
    },
  });
}

export function startSourceRule(rule: unknown, limits: unknown = RULE_LIMITS) {
  const bound = openBound(rule);
  return endpointSession(bound, rule as BoundRule, ruleBudget(limits));
}

/** Throws TypeError unless the handle is a genuine BoundRule. Reads nothing else. */
export function requireBoundRule(rule: unknown): void {
  openBound(rule);
}

export function startSharedRules(limits: unknown = RULE_LIMITS) {
  const budget = ruleBudget(limits);
  return (rule: BoundRule) => endpointSession(openBound(rule), rule, budget);
}

export function endpointSession(bound: Bound, handle: BoundRule, budget: RunBudget) {
  const shape = bound.plan.shape;
  // One session per call: each site's relation index is built once and shared by every pair and visit.
  const session = newSession(bound.plan);
  return Object.freeze({
    rule: handle,
    /** Whether any test has a pointer or correlate site, hidden ones included: each pair then needs
     * pointers(n), even under an empty relation. */
    pointers: bound.plan.pointers,
    /** Endpoint weights: sourceHeader 1, sourceSigners 2, targetHeader 4, targetSigners 8. */
    mask: shape.mask,
    matching: bound.plan.matching,
    fallback: bound.plan.fallback,
    pair(source: Uint8Array, target: Uint8Array, fields: readonly (Value | null)[], meter: EndpointWork, limit: number = MAX_NODES): Value {
      if (!EndpointWork.is(meter)) throw new TypeError("the meter must be an EndpointWork");
      if (!Number.isSafeInteger(limit) || limit < 0 || limit > MAX_NODES) throw new TypeError("a private limit can only be lowered");
      // A direct caller can change either buffer, even from a field getter. A judgment retains
      // the pair as a checked Value, so it cannot share mutable Refs with the traversal either.
      if (!Array.isArray(fields)) throw new TypeError("expected projected fields");
      const from = copyEndpointRef(source);
      const to = copyEndpointRef(target);
      const vm = EndpointWork.valueMeter(meter);
      const payload: P[] = [from];
      for (let e = 0; e < 4; e += 1) {
        if (e === 2) payload.push(to);
        if ((shape.mask & (1 << e)) === 0) continue;
        const x = Object.hasOwn(fields, e) ? fields[e] : null;
        if (x === null || x === undefined) throw new TypeError(`${ENDPOINTS[e]} needs its field Value`);
        const v = open(x);
        if (!typeEqual(vm, ENDPOINT_TYPES[e]!, v.type)) throw new TypeError(`${ENDPOINTS[e]} needs a Value of its field type`);
        payload.push(v.payload);
        EndpointWork.use(meter);
      }
      Object.freeze(payload);
      const nodes = typeNodes(shape.ty) + payloadNodes(shape.ty, payload);
      if (nodes > limit) throw new ExecutionLimit(`a resolved pair exceeds ${limit} expanded nodes`);
      EndpointWork.assembled(meter, nodes, 0);
      return construct(shape.ty, payload);
    },
    judge(pair: Value, group: readonly Value[], source: SourcePointers | null, meter: RuleWork): RuleJudgment {
      return judgeResolved(bound, handle, pair, group, meter, budget, source, session);
    },
  });
}
