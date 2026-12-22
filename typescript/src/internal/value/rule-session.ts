// One bound rule across a whole exploration or run: spec/alg2/08-discovery.md §§3–4.

import { isUint8Array } from "node:util/types";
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
import { isIncomingResponse, pointersKeys } from "./discovery.ts";
import {
  type Bound, type BoundRule, ENDPOINT_TYPES, openBound, ruleBudget, type RuleWork,
} from "./rule.ts";
import type { SourcePointers } from "./source.ts";
import {
  judgeGroup, judgeResolved, newSession, refusePointers, type RuleJudgment,
} from "./judgment.ts";
import { BODY_RESPONSE_TY, EndpointWork, PROOF_RESPONSE_TY } from "./endpoint.ts";

// ---------------------------------------------------------------------------------------------

// One rule throughout exploration (docs/alg2/3-31-follow.md).

/** Borrow one Pointer through a checked Value. No mutable Ref or other payload escapes. */
export function incomingPointer(response: Value, row: number, meter: ValueWork): Value {
  const s = open(response);
  if (!isIncomingResponse(meter, s.type)) throw new TypeError("expected a Set of {key, value Pointer}");
  return construct(POINTER_TY, at(s.payload as readonly (readonly P[])[], row)[1]!);
}

/** One instruction shares one private allowance across all groups, including later visits. */
export function startRule(rule: unknown, limits: unknown = RULE_LIMITS) {
  const bound = openBound(rule);
  // 3.31 has no route to H or P. A rule that needs an endpoint stops before any slot is read and
  // before any judgment from the group alone (docs/alg2/3-32-endpoints.md).
  if (bound.plan.shape.mask !== 0) {
    throw new Unimplemented(`a rule selecting ${bound.plan.shape.endpoints.join(", ")} needs endpoint evidence, which is not implemented`);
  }
  // This path also lacks a pointers(n) read (docs/alg2/3-35-source-pointers.md).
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

// ---------------------------------------------------------------------------------------------
// Endpoint fields during correction discovery (docs/alg2/3-34-acquire-endpoints.md). The traversal
// in ./internal/decisions.ts reads each distinct (index, Ref) once in H or P, forms its one-key union
// and projection with the helpers above and judges each eligible pair on its exact resolved pair.

/** The body or proof response type for the key {ref Ref}, with no rows. */
function endpointEmpty(index: "body" | "proof"): Value {
  return construct(index === "body" ? BODY_RESPONSE_TY : PROOF_RESPONSE_TY, Object.freeze([]));
}

/**
 * The one-key union of the c individually valid component responses of one endpoint read, by
 * buildUnion over the single key {ref = Ref(address)}: the same merge, links, row order and node
 * limit as a strict read, without the implied-row test, which the instruction runs once over all
 * of its demands. Each response must be a checked Set of the index's response type for that key.
 */
export function endpointUnion(
  index: "body" | "proof", address: Uint8Array, responses: readonly Value[], width: number, meter: ValueWork, work: StrictWork,
): BuiltUnion {
  if (index !== "body" && index !== "proof") throw new TypeError("only a body or proof read supplies endpoint fields");
  return buildUnion(pointersKeys(address, meter), endpointEmpty(index), responses, width, meter, work);
}

export function copyEndpointRef(ref: Uint8Array): Uint8Array {
  if (!isUint8Array(ref) || Reflect.get(Uint8Array.prototype, "length", ref) !== 32) {
    throw new TypeError("a Ref address is 32 octets");
  }
  return new Uint8Array(ref);
}

/**
 * One correction instruction with routes to H and P (docs/alg2/3-34-acquire-endpoints.md): any
 * genuine bound rule, endpoints selected or not. One private allowance of steps, comparison
 * components and arithmetic units covers every judgment of the call, as in startRule. The plan's
 * mask and endpoint names are read once from the checked plan.
 */
export function startEndpointRule(rule: unknown, limits: unknown = RULE_LIMITS) {
  const bound = openBound(rule);
  // This direct session cannot take a prepared source input: a rule with a pointer or correlate site stops
  // before any slot or limit is read (docs/alg2/3-35-source-pointers.md). The traversal of 3.36
  // uses startSourceRule instead.
  refusePointers(bound);
  const session = endpointSession(bound, rule as BoundRule, ruleBudget(limits));
  return Object.freeze({
    rule: session.rule, mask: session.mask, matching: session.matching, fallback: session.fallback, pair: session.pair,
    /**
     * Judges one pair as judgeRule does, on the shared allowance: each present header names its
     * own endpoint, then the whole group is checked against the pair, then every test runs.
     */
    judge(pair: Value, group: readonly Value[], meter: RuleWork): RuleJudgment {
      return session.judge(pair, group, null, meter);
    },
  });
}

/**
 * One correction instruction that acquires source pointers during discovery
 * (docs/alg2/3-36-acquire-pointers.md) accepts any bound rule, including correlate sites.
 * The rule handle is checked first, then the limits. `pointers` and `matching` are the two
 * independent requirement flags of the checked plan, hidden sites included. One private allowance
 * of steps, comparison components and arithmetic units covers every judgment of the call. Supply
 * a prepared pointers(pair.source) input to `judge` exactly when `pointers` holds.
 */
export function startSourceRule(rule: unknown, limits: unknown = RULE_LIMITS) {
  const bound = openBound(rule);
  return endpointSession(bound, rule as BoundRule, ruleBudget(limits));
}

/** Throws TypeError unless the handle is a genuine BoundRule. Reads nothing else. */
export function requireBoundRule(rule: unknown): void {
  openBound(rule);
}

/**
 * One allowance of executed rule steps, comparison components and arithmetic units shared by every
 * correction of one run of supplied reads and corrections (docs/alg2/3-45-shared-evidence.md). Each
 * correction still starts its own rule session, relation indexes and grouping. Fresh for each run;
 * only tests lower the limits, which can never be raised.
 */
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
    /**
     * The resolved pair of exactly the plan's type from the source and target Ref payloads and
     * one projected field Value per selected endpoint, null for the others. The Values are borrowed
     * as they are; two uses of one read share its payload. Each must have its field type. A result
     * above `limit` expanded nodes, MAX_NODES at most, throws ExecutionLimit.
     */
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
    /**
     * Judges one pair as judgeWithSource does, on the shared allowance: the source input is checked
     * against the plan and the pair, each present header names its own endpoint, then the whole
     * group is checked against the pair, then every test runs.
     */
    judge(pair: Value, group: readonly Value[], source: SourcePointers | null, meter: RuleWork): RuleJudgment {
      return judgeResolved(bound, handle, pair, group, meter, budget, source, session);
    },
  });
}
