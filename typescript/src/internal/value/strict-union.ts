// Union of strict responses: spec/alg2/04-coverage.md §4.

import { MAX_REPORTS } from "../probe.ts";
import { StrictWork } from "../strict.ts";
import { LIMITS as DEMAND_LIMITS } from "../totals.ts";
import { ExecutionLimit } from "../../restricted.ts";
import {
  isChecked, open, type P, payloadNodes, RECORD, SET, type Ty, typeNodes, type Value,
} from "./rep.ts";
import { ValueWork } from "./work.ts";
import { resultLimit } from "./budget.ts";
import { element, typeEqual } from "./order.ts";
import { resultSet } from "./group.ts";
import { receivedRows } from "./union.ts";

/** The checked union and its links. Every array is fresh and owned by the caller. */
export interface BuiltUnion {
  readonly value: Value;
  /** ranges[i]..ranges[i + 1] is the half-open result range of key i; length k + 1. */
  readonly ranges: Uint32Array;
  /** starts[r]..starts[r + 1] are the contributor pairs of result row r; length u + 1. */
  readonly starts: Uint32Array;
  /** The demand position of each contributor pair, ascending within each group; length s. */
  readonly demands: Uint32Array;
  /** The row position within that demand's own response; length s. */
  readonly rows: Uint32Array;
  /** The number of rows of each response, at its demand position; length k × c. */
  readonly sizes: Uint32Array;
  /** Expanded type and payload nodes of the result. */
  readonly nodes: number;
}

export function buildUnion(
  keys: Value,
  empty: Value,
  responses: readonly Value[],
  components: number,
  meter: ValueWork,
  work: StrictWork,
): BuiltUnion {
  const ks = open(keys);
  const es = open(empty);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  StrictWork.check(work);
  if (ks.type.k !== SET) throw new TypeError("the keys must be a checked Set");
  if (es.type.k !== SET || (es.payload as readonly P[]).length !== 0) throw new TypeError("the result type must be an empty checked Set");
  const ty = es.type;
  const rowTy = (ty as { of: Ty }).of;
  if (rowTy.k !== RECORD) throw new TypeError("a union row is a record {key, value}");
  const row = rowTy as { readonly names: readonly string[]; readonly types: readonly Ty[] };
  if (row.names.length !== 2 || row.names[0] !== "key" || row.names[1] !== "value") {
    throw new TypeError("a union row is a record {key, value}");
  }
  if (!typeEqual(meter, row.types[0]!, (ks.type as { of: Ty }).of)) throw new TypeError("the key field must have the key type");
  if (typeof components !== "number" || !Number.isInteger(components) || components < 1) {
    throw new TypeError("a union has at least one component");
  }
  const items = ks.payload as readonly P[];
  const k = items.length;
  const c = components;
  if (c > MAX_REPORTS || k * c > MAX_REPORTS) throw new ExecutionLimit(`a strict read has more than ${MAX_REPORTS} demands`);

  // The responses: the length once, then each entry once.
  if (!Array.isArray(responses)) throw new TypeError("the responses must be an array");
  const count: unknown = responses.length;
  if (count !== k * c) throw new TypeError("one response per key and component");
  const sets: (readonly P[])[] = new Array(k * c);
  const sizes = new Uint32Array(k * c);
  let s = 0;
  for (let d = 0; d < k * c; d += 1) {
    if (!Object.hasOwn(responses, d)) throw new TypeError("a response is missing");
    const x: unknown = responses[d];
    if (typeof x !== "object" || x === null || !isChecked(x)) throw new TypeError("each response must be a checked Value");
    const r = open(x);
    if (r.type !== ty && !typeEqual(meter, r.type, ty)) throw new TypeError("a response has another type");
    const rows = r.payload as readonly P[];
    sets[d] = rows;
    sizes[d] = rows.length;
    s += rows.length;
    // Each real response row carries at least a 34-octet Ref; bound contributor arrays by that lower bound before allocation.
    if (s * 34 > DEMAND_LIMITS.octets) throw new ExecutionLimit("too many received rows for a strict read");
  }
  StrictWork.receive(work, s);

  const received = receivedRows(sizes, (d, r) => sets[d]![r]!, (a, b) => {
    StrictWork.comparison(work);
    return element(meter, rowTy, a, b);
  });
  let total = typeNodes(ty) + 1;
  resultLimit(total);
  const output: P[] = [];
  const heads: number[] = [];
  const ranges = new Uint32Array(k + 1);
  let last: P | undefined;
  for (let i = 0; i < k; i += 1) {
    const groups = received.merged(i * c, (i + 1) * c);
    if (groups.length > 0) {
      if (last !== undefined) {
        StrictWork.boundary(work);
        if (element(meter, rowTy, last, received.at(groups[0]!)) >= 0) {
          throw new TypeError("the rows of a later key must follow those of an earlier key");
        }
      }
      for (const g of groups) {
        const payload = received.at(g);
        total += payloadNodes(rowTy, payload);
        resultLimit(total);
        output.push(payload);
        heads.push(g);
      }
      last = output[output.length - 1];
    }
    ranges[i + 1] = output.length;
  }

  // Each range is sorted by key first. Equal endpoint keys therefore prove the
  // whole range belongs to this key, even for a direct call with no slot check.
  for (let i = 0; i < k; i += 1) {
    const start = ranges[i]!;
    const end = ranges[i + 1]!;
    if (start === end) continue;
    const matches = (at: number) => element(meter, row.types[0]!, items[i]!, (output[at] as readonly P[])[0]!) === 0;
    if (!matches(start) || (end > start + 1 && !matches(end - 1))) throw new TypeError("response rows belong to another key");
  }

  const links = received.links(heads);
  const { result } = resultSet(ty, output, total);
  StrictWork.result(work, output.length, total, s);
  return { value: result, ranges, ...links, sizes, nodes: total };
}
