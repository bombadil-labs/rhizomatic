// The union of strict responses: spec/alg2/04-coverage.md §4 "Strict read".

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

// ---------------------------------------------------------------------------------------------
// Strict unions (spec/alg2/04-coverage.md §4 "Strict read", docs/alg2/3-23-strict.md)
//
// buildUnion forms the union of the responses of one strict read from checked Sets alone. It is
// callable on its own, so it checks every Value invariant it relies on and every limit itself:
// the result is a valid Set of its type whatever checked inputs a caller supplies.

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

/**
 * The union of k × c checked responses for a checked key Set of k keys and c components. The
 * response at position i × c + j belongs to key i and component j. `empty` is a checked empty Set
 * whose element type is a record {key, value} with exactly the key Set's element type for key;
 * every response must have exactly that type.
 *
 * Checks in order: the handles and meters, `empty` and its key type, c, then k × c against
 * MAX_REPORTS (ExecutionLimit) before reading `responses`, then its length once and each entry
 * once. For each key, a balanced merge of adjacent runs in slot order compares whole rows by
 * chapter 01 and links equal rows as it goes, so each group lists its contributors in ascending
 * demand position. The last row of the previous nonempty range must precede the first row of the
 * next one (one boundary comparison each; TypeError otherwise). Each distinct row is sized once,
 * a shared key per emitted appearance, and the result must stay within MAX_NODES before each row
 * is admitted (ExecutionLimit). Row payloads are used as they are: nothing is copied, decoded or
 * revalidated.
 */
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
    // Each real response row contains at least its 34-octet Ref. Direct callers can
    // repeat a checked Set without going through the joint input budget. Bound the
    // contributor arrays by the same necessary condition before allocating them.
    if (s * 34 > DEMAND_LIMITS.octets) throw new ExecutionLimit("too many received rows for a strict read");
  }
  StrictWork.receive(work, s);

  // One pair per received row, numbered in demand order then row order. A group is named by
  // its head pair, the lowest contributor; next links its pairs and tail[head] is its last.
  const pairDemand = new Uint32Array(s);
  const pairRow = new Uint32Array(s);
  const base = new Uint32Array(k * c + 1);
  for (let d = 0, p = 0; d < k * c; d += 1) {
    base[d] = p;
    for (let r = 0; r < sizes[d]!; r += 1, p += 1) {
      pairDemand[p] = d;
      pairRow[p] = r;
    }
    base[d + 1] = p;
  }
  const next = new Int32Array(s).fill(-1);
  const tail = new Int32Array(s);
  for (let p = 0; p < s; p += 1) tail[p] = p;
  const payloadOf = (g: number): P => sets[pairDemand[g]!]![pairRow[g]!]!;

  // Merge two adjacent runs: every contributor on the left has a lower slot than any on the right.
  const merge = (left: Int32Array, right: Int32Array): Int32Array => {
    if (left.length === 0) return right;
    if (right.length === 0) return left;
    const out = new Int32Array(left.length + right.length);
    let x = 0;
    let y = 0;
    let o = 0;
    while (x < left.length && y < right.length) {
      const a = left[x]!;
      const b = right[y]!;
      StrictWork.comparison(work);
      const cmp = element(meter, rowTy, payloadOf(a), payloadOf(b));
      if (cmp < 0) {
        out[o++] = a;
        x += 1;
      } else if (cmp > 0) {
        out[o++] = b;
        y += 1;
      } else {
        next[tail[a]!] = b;
        tail[a] = tail[b]!;
        out[o++] = a;
        x += 1;
        y += 1;
      }
    }
    while (x < left.length) out[o++] = left[x++]!;
    while (y < right.length) out[o++] = right[y++]!;
    return out.subarray(0, o);
  };

  let total = typeNodes(ty) + 1;
  resultLimit(total);
  const output: P[] = [];
  const heads: number[] = [];
  const ranges = new Uint32Array(k + 1);
  let last: P | undefined;
  for (let i = 0; i < k; i += 1) {
    let runs: Int32Array[] = [];
    for (let j = 0; j < c; j += 1) {
      const d = i * c + j;
      const run = new Int32Array(sizes[d]!);
      for (let t = 0; t < run.length; t += 1) run[t] = base[d]! + t;
      runs.push(run);
    }
    while (runs.length > 1) {
      const merged: Int32Array[] = [];
      for (let t = 0; t < runs.length; t += 2) merged.push(t + 1 < runs.length ? merge(runs[t]!, runs[t + 1]!) : runs[t]!);
      runs = merged;
    }
    const groups = runs[0]!;
    if (groups.length > 0) {
      if (last !== undefined) {
        StrictWork.boundary(work);
        if (element(meter, rowTy, last, payloadOf(groups[0]!)) >= 0) {
          throw new TypeError("the rows of a later key must follow those of an earlier key");
        }
      }
      for (const g of groups) {
        const payload = payloadOf(g);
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

  // The contributor pairs of each result row, following its links once.
  const u = output.length;
  const starts = new Uint32Array(u + 1);
  const demands = new Uint32Array(s);
  const rows = new Uint32Array(s);
  let w = 0;
  for (let r = 0; r < u; r += 1) {
    starts[r] = w;
    for (let p = heads[r]!; p !== -1; p = next[p]!) {
      demands[w] = pairDemand[p]!;
      rows[w] = pairRow[p]!;
      w += 1;
    }
  }
  starts[u] = w;
  if (w !== s) throw new Error("every received row belongs to exactly one group");
  const { result } = resultSet(ty, output, total);
  StrictWork.result(work, u, total, s);
  return { value: result, ranges, starts, demands, rows, sizes, nodes: total };
}
