// Shared checks for flattened-slot probe and strict read assembly.

import { type DemandEntry, type Demands } from "./demands.ts";
import { demandAt, demandCount, isDemands } from "./demands-api.ts";
import { keySetResponseType, requestQuestion, sameScope, type IndexName, type Request } from "./request.ts";
import { isValue, setSize, type Value, type ValueType } from "../value.ts";
import { Budget } from "./budget.ts";
import { readTextNames, sameElement, type TextNames } from "./value/probe-report.ts";

export interface Slot {
  readonly names: TextNames;
  readonly keys: number;
  readonly components: number;
  /** The entry at each demand position i × c + j, in position order. */
  readonly entries: readonly DemandEntry[];
  readonly responseType: ValueType;
}

export function checkSlot(
  mode: "probe" | "strict",
  index: IndexName,
  keys: Value,
  names: readonly string[],
  demands: Demands,
  budget: Budget = new Budget(),
): Slot {
  if (!isValue(keys)) throw new TypeError("the keys must be a checked Value");
  if (!isDemands(demands)) throw new TypeError("expected Demands from compareDemands");

  // The index and the exact key schema, even for zero keys.
  const responseType = keySetResponseType(index, keys);
  if (responseType === null) throw new TypeError("the keys must be a Set of an exact key schema of the index");

  // The names: the ceiling before any entry, then each entry once, then distinctness.
  const slot = readTextNames(names, budget);
  const c = slot.length;

  // The product before any allocation by it, then the count.
  const k = setSize(keys);
  budget.checkKeyColumns(Math.max(c, k * c));
  if (demandCount(demands) !== k * c) throw new TypeError("the comparison must hold exactly one demand per key and component");

  // The positions: key i for component j at i × c + j.
  const entries: DemandEntry[] = new Array(k * c);
  const column: Request[] = new Array(c);
  for (let i = 0; i < k; i += 1) {
    for (let j = 0; j < c; j += 1) {
      const d = i * c + j;
      const entry = demandAt(demands, d);
      if (entry.mode !== mode) throw new TypeError(`a ${mode === "probe" ? "probe report" : "strict read"} needs a ${mode} demand at every position`);
      const q = entry.request;
      const question = requestQuestion(q);
      if (question.index !== index) throw new TypeError("a demand asks another index");
      if (!sameElement(keys, i, question.key)) throw new TypeError("a demand asks another key");
      if (i === 0) {
        column[j] = q;
      } else if (!sameScope(column[j]!, q)) {
        throw new TypeError("a component changes its scope across keys");
      }
      entries[d] = entry;
    }
  }
  return { names: slot, keys: k, components: c, entries, responseType };
}
