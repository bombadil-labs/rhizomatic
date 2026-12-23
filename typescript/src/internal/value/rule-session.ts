// Bound correction rule session across an exploration or run: spec/alg2/08-discovery.md §§3–4.

import { Budget } from "../budget.ts";
import { construct, open, type P, payloadNodes, typeNodes, type Value } from "./rep.ts";
import { typeEqual } from "./order.ts";
import { at } from "./inspect.ts";
import { POINTER_TY } from "./types.ts";
import { ENDPOINTS } from "./expression.ts";
import { buildUnion, type BuiltUnion } from "./strict-union.ts";
import { isIncomingResponse, pointersKeys, requireAddress } from "./discovery.ts";
import {
  type BoundRule, ENDPOINT_TYPES,
} from "./rule.ts";
import type { SourcePointers } from "./source.ts";
import {
  judgeResolved, newSession, type RuleJudgment,
} from "./judgment.ts";
import { BODY_RESPONSE_TY, PROOF_RESPONSE_TY } from "./endpoint.ts";

/** Borrow one Pointer through a checked Value. No mutable Ref or other payload escapes. */
export function incomingPointer(response: Value, row: number): Value {
  const s = open(response);
  if (!isIncomingResponse(s.type)) throw new TypeError("expected a Set of {key, value Pointer}");
  return construct(POINTER_TY, at(s.payload as readonly (readonly P[])[], row)[1]!);
}

/** The body or proof response type for the key {ref Ref}, with no rows. */
function endpointEmpty(index: "body" | "proof"): Value {
  return construct(index === "body" ? BODY_RESPONSE_TY : PROOF_RESPONSE_TY, Object.freeze([]));
}

export function endpointUnion(
  index: "body" | "proof", address: Uint8Array, responses: readonly Value[], width: number, budget: Budget = new Budget(),
): BuiltUnion {
  if (index !== "body" && index !== "proof") throw new TypeError("only a body or proof read supplies endpoint fields");
  return buildUnion(pointersKeys(address), endpointEmpty(index), responses, width, budget);
}

export function copyEndpointRef(ref: Uint8Array): Uint8Array {
  requireAddress(ref);
  return new Uint8Array(ref);
}

export function startSourceRule(rule: BoundRule, budget: Budget = new Budget()) {
  return endpointSession(rule, budget);
}

export function endpointSession(rule: BoundRule, budget: Budget) {
  const plan = rule.rulePlan;
  const shape = plan.shape;
  const session = newSession(plan);
  return {
    rule,
    pointers: plan.pointers,
    mask: shape.mask,
    matching: plan.matching,
    fallback: plan.fallback,
    pair(source: Uint8Array, target: Uint8Array, fields: readonly (Value | null)[]): Value {
      if (!Array.isArray(fields)) throw new TypeError("expected projected fields");
      const from = copyEndpointRef(source);
      const to = copyEndpointRef(target);
      const payload: P[] = [from];
      for (let e = 0; e < 4; e += 1) {
        if (e === 2) payload.push(to);
        if ((shape.mask & (1 << e)) === 0) continue;
        const x = Object.hasOwn(fields, e) ? fields[e] : null;
        if (x === null || x === undefined) throw new TypeError(`${ENDPOINTS[e]} needs its field Value`);
        const v = open(x);
        if (!typeEqual(ENDPOINT_TYPES[e]!, v.type)) throw new TypeError(`${ENDPOINTS[e]} needs a Value of its field type`);
        payload.push(v.payload);
      }
      const nodes = typeNodes(shape.ty) + payloadNodes(shape.ty, payload);
      budget.checkValueNodes(nodes, "resolved pair");
      return construct(shape.ty, payload);
    },
    judge(pair: Value, group: readonly Value[], source: SourcePointers | null): RuleJudgment {
      return judgeResolved(rule, pair, group, budget, source, session);
    },
  };
}
