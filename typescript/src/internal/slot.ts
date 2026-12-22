// The checks shared by the two operations over one flattened slot (docs/alg2/3-22-probe.md and
// docs/alg2/3-23-strict.md): a probe report relation and a strict read. Only the mode of the
// demands and the meter that receives the counts differ.

import { demandAt, demandCount, DemandsWork, isDemands, type DemandEntry, type Demands } from "../demands.ts";
import { ExecutionLimit } from "../restricted.ts";
import { keySetResponseType, requestQuestion, RequestWork, sameScope, type IndexName, type Request } from "../request.ts";
import { isValue, setSize, type Value, type ValueType, ValueWork } from "../value.ts";
import { readTextNames, sameElement, type TextNames } from "./value/probe-report.ts";
import { MAX_REPORTS, ProbeWork } from "./probe.ts";
import { ResponseWork } from "./response.ts";
import { StrictWork } from "./strict.ts";

/** The counters of the shared checks, on the meter of one operation. */
interface Counts {
  readonly position: () => void;
  readonly keyCheck: () => void;
  readonly scopeCheck: () => void;
}

export interface Slot {
  readonly names: TextNames;
  readonly keys: number;
  readonly components: number;
  /** The entry at each demand position i × c + j, in position order. */
  readonly entries: readonly DemandEntry[];
  readonly value: ValueWork;
  readonly responseType: ValueType;
}

/**
 * The shared checks, in order. Handles: a checked key Value, a genuine Demands and the meter's
 * private brand, before any caller field is read. Then the index and the exact key Set schema
 * even for zero keys. Then the names (readTextNames). Then k × c against MAX_REPORTS before any
 * allocation by it (ExecutionLimit), and the demand count (TypeError). Then each position
 * i × c + j in order: the given mode, the index, exactly key i in type and value, and in each
 * column the scope of its first q through the effective time. Misuse throws TypeError.
 */
export function checkSlot(
  mode: "probe" | "strict",
  index: IndexName,
  keys: Value,
  names: readonly string[],
  demands: Demands,
  meter: DemandsWork,
): Slot {
  if (!isValue(keys)) throw new TypeError("the keys must be a checked Value");
  if (!isDemands(demands)) throw new TypeError("expected Demands from compareDemands");
  let work: ProbeWork | StrictWork;
  let counts: Counts;
  if (mode === "probe") {
    const pw = DemandsWork.probeMeter(meter);
    work = pw;
    counts = { position: () => ProbeWork.position(pw), keyCheck: () => ProbeWork.keyCheck(pw), scopeCheck: () => ProbeWork.scopeCheck(pw) };
  } else {
    const sw = DemandsWork.strictMeter(meter);
    work = sw;
    counts = { position: () => StrictWork.position(sw), keyCheck: () => StrictWork.keyCheck(sw), scopeCheck: () => StrictWork.scopeCheck(sw) };
  }
  const vw = ResponseWork.valueMeter(DemandsWork.responseMeter(meter));
  const rw = new RequestWork(vw);
  if (mode === "probe") ProbeWork.call(work as ProbeWork);
  else StrictWork.call(work as StrictWork);

  // The index and the exact key schema, even for zero keys.
  const responseType = keySetResponseType(index, keys, vw);
  if (responseType === null) throw new TypeError("the keys must be a Set of an exact key schema of the index");

  // The names: the ceiling before any entry, then each entry once, then distinctness.
  const slot = readTextNames(names, vw, work);
  const c = slot.length;

  // The product before any allocation by it, then the count.
  const k = setSize(keys);
  if (k * c > MAX_REPORTS) throw new ExecutionLimit(`a ${mode === "probe" ? "probe reports" : "strict read has"} more than ${MAX_REPORTS} demands`);
  if (demandCount(demands) !== k * c) throw new TypeError("the comparison must hold exactly one demand per key and component");

  // The positions: key i for component j at i × c + j.
  const entries: DemandEntry[] = new Array(k * c);
  const column: Request[] = new Array(c);
  for (let i = 0; i < k; i += 1) {
    for (let j = 0; j < c; j += 1) {
      const d = i * c + j;
      counts.position();
      const entry = demandAt(demands, d);
      if (entry.mode !== mode) throw new TypeError(`a ${mode === "probe" ? "probe report" : "strict read"} needs a ${mode} demand at every position`);
      const q = entry.request;
      const question = requestQuestion(q);
      if (question.index !== index) throw new TypeError("a demand asks another index");
      counts.keyCheck();
      if (!sameElement(keys, i, question.key, vw)) throw new TypeError("a demand asks another key");
      if (i === 0) {
        column[j] = q;
      } else {
        counts.scopeCheck();
        if (!sameScope(column[j]!, q, rw)) throw new TypeError("a component changes its scope across keys");
      }
      entries[d] = entry;
    }
  }
  return { names: slot, keys: k, components: c, entries, value: vw, responseType };
}
