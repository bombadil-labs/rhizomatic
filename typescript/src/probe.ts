// Probe report relations: the result of one probe (spec/alg2/04-coverage.md §4) over already
// compared demands, under the local policy of docs/alg2/3-22-probe.md.
//
// assembleReports takes the fixed index, the original key relation K as a checked Value, the
// distinct component names of one already flattened slot in declaration order and one genuine
// passed 3.20 comparison for exactly this operation. Demand position i × c + j must be a probe at
// that index for exactly key i (in chapter 01 order) and component j. The result is a checked Set
// of records {component, disposition, key, qualification}, one per demand, in whole-row order.
//
// The caller's responsibilities. It has established authorization, binding, the observation pins,
// the common clock across columns and any batch permission, and it assigns each demand to its
// name: the positional association of names to demands is the caller's, as in 3.20. Nothing here
// infers a name, a trust choice or a pin from q. Each column must keep one scope (the canonical
// prefix of q through the effective time), but two columns at equal coordinates are
// indistinguishable here: a swap of reports between them, even for one key, can go undetected.
// This helper does no program checking, acquisition, decoding, hashing, verification or lookup.
//
// Misuse throws TypeError: forged handles or meter first, then the index and key schema, then the
// names, then the product limit, the count and the positions, in that order. More than 1,024
// names, or more than 1,024 demands in k × c, throws ExecutionLimit with no run. A bad result
// position throws RangeError. Host exceptions propagate unchanged.

import { demandAt, demandCount, DEMAND_LIMITS, DemandsWork, isDemands, type Demands } from "./demands.ts";
import { coverageReport } from "./internal/decisions.ts";
import { ProbeWork } from "./internal/probe.ts";
import { ResponseWork } from "./internal/response.ts";
import { ExecutionLimit } from "./restricted.ts";
import { hasKeySetType, requestQuestion, RequestWork, sameScope, type IndexName, type Request } from "./request.ts";
import { buildReports, isValue, readTextNames, sameElement, setSize, textNames, type TextNames, type Value } from "./value.ts";

export { ProbeWork } from "./internal/probe.ts";

/** The local ceiling on the names of one slot and on k × c, inclusive: the 3.20 demand ceiling. */
export const MAX_REPORTS = DEMAND_LIMITS.demands;

interface State {
  readonly index: IndexName;
  readonly keys: Value;
  readonly names: TextNames;
  readonly demands: Demands;
  readonly value: Value;
  /** The demand position of each result position. */
  readonly links: Uint32Array;
  readonly components: number;
}

/** Fresh copies of the retained inputs and the result. Handles are immutable. */
export interface ReportsFields {
  readonly index: IndexName;
  /** The original key relation K. */
  readonly keys: Value;
  /** The component names in slot order. */
  readonly names: string[];
  /** The passed 3.20 comparison: follow a demand position with demandAt. */
  readonly demands: Demands;
  /** The checked report Set, usable by relational operations as it is. */
  readonly value: Value;
  /** The number of reports. */
  readonly rows: number;
}

/** The positions behind one report: its input key, its component in slot order and its demand. */
export interface ReportLinks {
  readonly key: number;
  readonly component: number;
  readonly demand: number;
}

const sealed = Symbol("assembled reports");
let construct: (state: State) => ProbeReports;
let open: (reports: unknown) => State;

/** One assembled report relation with its inputs and positional links. */
export class ProbeReports {
  readonly #state: State;
  private constructor(token: typeof sealed, state: State) {
    if (token !== sealed) throw new TypeError("only assembleReports produces ProbeReports");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    construct = (state) => new ProbeReports(sealed, state);
    open = (reports) => {
      if (typeof reports !== "object" || reports === null || !(#state in reports)) {
        throw new TypeError("expected ProbeReports from assembleReports");
      }
      return (reports as ProbeReports).#state;
    };
  }
}

export function isProbeReports(x: unknown): x is ProbeReports {
  try {
    open(x);
    return true;
  } catch {
    return false;
  }
}

const CODES = { complete: 0, unavailable: 4 } as const;

/**
 * Assembles the reports of one probe (see the module comment). Each caller name is read once, in
 * sequence, after its length; the names are checked as Text, sorted once and proven distinct.
 * Then k × c is bounded and must equal the number of demands. Then each position in order: a
 * probe at the index, its key equal to key i in type and value, and in each column the scope of
 * the first key. Then the result: for each name in Text order, complete keys then unavailable
 * keys in key order.
 */
export function assembleReports(
  index: IndexName,
  keys: Value,
  names: readonly string[],
  demands: Demands,
  meter: DemandsWork = new DemandsWork(),
): ProbeReports {
  // Handles and meter: private brands only, before any caller field is read.
  if (!isValue(keys)) throw new TypeError("the keys must be a checked Value");
  if (!isDemands(demands)) throw new TypeError("expected Demands from compareDemands");
  const pw = DemandsWork.probeMeter(meter);
  const vw = ResponseWork.valueMeter(DemandsWork.responseMeter(meter));
  const rw = new RequestWork(vw);
  ProbeWork.call(pw);

  // The index and the exact key schema, even for zero keys.
  if (!hasKeySetType(index, keys, vw)) throw new TypeError("the keys must be a Set of an exact key schema of the index");

  // The names: the ceiling before any entry, then each entry once, then distinctness.
  const read = readTextNames(names, MAX_REPORTS, vw);
  const slot = read.names;
  const c = textNames(slot).length;
  ProbeWork.names(pw, c, read.compared);

  // The product before any allocation by it, then the count.
  const k = setSize(keys);
  if (k * c > MAX_REPORTS) throw new ExecutionLimit(`a probe reports more than ${MAX_REPORTS} demands`);
  if (demandCount(demands) !== k * c) throw new TypeError("the comparison must hold exactly one demand per key and component");

  // The positions: key i for component j at i × c + j.
  const codes = new Uint8Array(k * c);
  const column: Request[] = new Array(c);
  for (let i = 0; i < k; i += 1) {
    for (let j = 0; j < c; j += 1) {
      const d = i * c + j;
      ProbeWork.position(pw);
      const entry = demandAt(demands, d);
      if (entry.mode !== "probe") throw new TypeError("a probe report needs a probe demand at every position");
      const q = entry.request;
      const question = requestQuestion(q);
      if (question.index !== index) throw new TypeError("a demand asks another index");
      ProbeWork.keyCheck(pw);
      if (!sameElement(keys, i, question.key, vw)) throw new TypeError("a demand asks another key");
      if (i === 0) {
        column[j] = q;
      } else {
        ProbeWork.scopeCheck(pw);
        if (!sameScope(column[j]!, q, rw)) throw new TypeError("a component changes its scope across keys");
      }
      const report = coverageReport(entry.coverage);
      codes[d] = CODES[report.disposition] + report.qualification;
    }
  }

  const built = buildReports(keys, slot, codes, vw);
  ProbeWork.result(pw, k * c, built.nodes, k * c + c);
  return construct(Object.freeze({
    index, keys, names: slot, demands, value: built.value, links: built.demands, components: c,
  }));
}

/** The checked report Set. */
export function reportsValue(reports: ProbeReports): Value {
  return open(reports).value;
}

/** Fresh copies of the retained inputs and the result. No returned array changes the run. */
export function inspectReports(reports: ProbeReports): ReportsFields {
  const s = open(reports);
  return {
    index: s.index,
    keys: s.keys,
    names: [...textNames(s.names)],
    demands: s.demands,
    value: s.value,
    rows: s.links.length,
  };
}

/**
 * The positions behind the report at a zero-based result position, by direct access: the input
 * key position, the component position in slot order and the demand position i × c + j. Follow
 * the demand with demandAt on the retained comparison. A position that is not an integer within
 * the result throws RangeError.
 */
export function reportAt(reports: ProbeReports, position: number): ReportLinks {
  const s = open(reports);
  if (typeof position !== "number" || !Number.isInteger(position) || position < 0 || position >= s.links.length) {
    throw new RangeError("a report position must be an integer within the result");
  }
  const demand = s.links[position]!;
  return Object.freeze({ key: Math.floor(demand / s.components), component: demand % s.components, demand });
}
