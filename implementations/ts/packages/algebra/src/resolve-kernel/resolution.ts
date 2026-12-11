// Resolution (SPEC-5, ERRATA-5): a Schema — per-property Policies + a default — resolves a
// HyperView into a View. resolve : Schema -> HView -> View is the only exit from the algebra
// into application space; all pluralism is schema choice (P5).

import { b64uEncode } from "../delta/b64u.js";
import {
  type CborValue,
  array,
  bool,
  bstr,
  compareUtf8,
  decode,
  encode,
  float,
  map,
  tstr,
} from "../delta/cbor.js";
import { bytesToHex } from "../delta/hash.js";
import type { HVEntry, HView } from "../algebra/hview.js";
import { comparePrimitives, evalPredOn, predHoldsAliased, type Pred } from "../syntax/pred.js";
import type { Primitive, Target } from "../delta/types.js";

import type { BytesView, MergeFn, Order, Policy, Schema, View } from "../syntax/model.js";
export type { BytesView, MergeFn, Order, Policy, Schema, View } from "../syntax/model.js";

function isBytesView(v: View): v is BytesView {
  return (
    typeof v === "object" &&
    v !== null &&
    !Array.isArray(v) &&
    (v as { value?: unknown }).value instanceof Uint8Array
  );
}

// --- reading orders (ERRATA-5 R11) -----------------------------------------------------------------

// The byPred predicates of one order: each byPred, then its `then`; a chain left to right.
function orderPredsInto(order: Order, out: Pred[]): void {
  if (order.kind === "byPred") {
    out.push(order.pred);
    orderPredsInto(order.then, out);
  } else if (order.kind === "chain") for (const each of order.orders) orderPredsInto(each, out);
}

function policyPredsInto(policy: Policy, out: Pred[]): void {
  if (policy.kind === "absentAs") policyPredsInto(policy.then, out);
  else if (policy.kind !== "merge") orderPredsInto(policy.order, out);
}

/**
 * The byPred predicates of a reading's orders, in one fixed order: the properties in ascending
 * name order (the canonical string order), then the default (SPEC-17 §5).
 */
export function readingOrderPreds(schema: Schema): Pred[] {
  const out: Pred[] = [];
  for (const name of [...schema.props.keys()].sort(compareUtf8))
    policyPredsInto(schema.props.get(name)!, out);
  policyPredsInto(schema.default, out);
  return out;
}

/** The refusal of a reading order that holds `aliased` (SPEC-5 §3, ERRATA-5 R11). */
const ALIASED_READING_ORDER = "aliased is not allowed in a reading order (ERRATA-5 R11)";

// A reading order has no alias closure. The refusal depends on the reading alone.
function refuseAliasedPreds(preds: readonly Pred[]): void {
  if (preds.some(predHoldsAliased)) throw new Error(ALIASED_READING_ORDER);
}

/** Throws when an order of this reading holds `aliased` (SPEC-5 §3, ERRATA-5 R11). */
export function refuseAliasedReading(schema: Schema): void {
  refuseAliasedPreds(readingOrderPreds(schema));
}

// --- ordering (R3: every chain ends in an implicit lexById tiebreak) ------------------------------

function cmpByOrder(order: Order, a: HVEntry, b: HVEntry): number {
  switch (order.kind) {
    case "byTimestamp": {
      const d = a.delta.claims.timestamp - b.delta.claims.timestamp;
      if (d !== 0) return order.dir === "desc" ? -d : d;
      return 0;
    }
    case "byValidFrom": {
      const d = a.delta.claims.validFrom - b.delta.claims.validFrom;
      if (d !== 0) return order.dir === "desc" ? -d : d;
      return 0;
    }
    case "byAuthorRank": {
      const rank = (author: string) => {
        const i = order.authors.indexOf(author);
        return i === -1 ? order.authors.length : i;
      };
      return rank(a.delta.claims.author) - rank(b.delta.claims.author);
    }
    case "byPred": {
      const am = evalPredOn(order.pred, a.delta) ? 0 : 1;
      const bm = evalPredOn(order.pred, b.delta) ? 0 : 1;
      if (am !== bm) return am - bm; // matches first
      return cmpByOrder(order.then, a, b);
    }
    case "chain": {
      for (const o of order.orders) {
        const c = cmpByOrder(o, a, b);
        if (c !== 0) return c;
      }
      return 0;
    }
    case "lexById":
      return a.delta.id < b.delta.id ? -1 : a.delta.id > b.delta.id ? 1 : 0;
  }
}

function sortEntries(order: Order, entries: readonly HVEntry[]): HVEntry[] {
  return [...entries].sort((a, b) => {
    const primary = cmpByOrder(order, a, b);
    if (primary !== 0) return primary;
    return a.delta.id < b.delta.id ? -1 : a.delta.id > b.delta.id ? 1 : 0;
  });
}

/** Choose a candidate by the same Policy ordering used by resolution. */
export function firstByOrder(order: Order, entries: readonly HVEntry[]): HVEntry | undefined {
  const preds: Pred[] = [];
  orderPredsInto(order, preds);
  refuseAliasedPreds(preds);
  return sortEntries(order, entries)[0];
}

// --- candidate value extraction (R1) ---------------------------------------------------------------

function renderTarget(t: Target, e: HVEntry, i: number): View {
  const expansion = e.expanded?.get(i);
  if (expansion !== undefined) {
    // An expansion resolves through ITS OWN reading — the child's resolution Schema named in the
    // expand term (issue #23). There is no parent-Schema fallback: a legacy body (no reading)
    // gathers fine but refuses to resolve, loudly.
    const reading = e.readings?.get(i);
    if (reading === undefined) {
      throw new Error(
        `expansion at pointer ${i} of delta ${e.delta.id} carries no reading — ` +
          `legacy expand bodies must name the child's resolution Schema (SPEC-5 §4, issue #23)`,
      );
    }
    return resolveView(reading, expansion);
  }
  switch (t.kind) {
    case "primitive":
      return t.value;
    case "entity":
      return t.entity.id;
    case "delta":
      return t.deltaRef.delta;
    case "bytes":
      return { mime: t.mime, value: t.value };
  }
}

function candidateValue(e: HVEntry, root: string): View {
  const nonFiling: Array<[string, View]> = [];
  e.delta.claims.pointers.forEach((p, i) => {
    const filing = p.target.kind === "entity" && p.target.entity.id === root;
    if (filing) return;
    nonFiling.push([p.role, renderTarget(p.target, e, i)]);
  });
  if (nonFiling.length === 0) return true; // the bare fact of the edge
  if (nonFiling.length === 1) return nonFiling[0]![1];
  const obj: Record<string, View> = {};
  for (const [role, v] of nonFiling) {
    const existing = obj[role];
    if (existing === undefined) obj[role] = v;
    else if (Array.isArray(existing)) obj[role] = [...existing, v];
    else obj[role] = [existing, v];
  }
  return obj;
}

// --- View canonical form (R4) ----------------------------------------------------------------------

export function viewToCbor(v: View): CborValue {
  if (typeof v === "string") return tstr(v);
  if (typeof v === "number") return float(v);
  if (typeof v === "boolean") return bool(v);
  if (Array.isArray(v)) return array(v.map(viewToCbor));
  // the bytes leaf's canonical CBOR IS the target's — defined once, reused (SPEC-5 §5)
  if (isBytesView(v)) {
    return map([
      ["mime", tstr(v.mime)],
      ["value", bstr(v.value)],
    ]);
  }
  const entries = Object.entries(v as { [key: string]: View }).map(
    ([k, x]): readonly [string, CborValue] => [k, viewToCbor(x)],
  );
  return map(entries);
}

/** Decode exactly the existing canonical View format, including nested bytes leaves. */
export function decodeView(bytes: Uint8Array): View {
  const read = (v: CborValue): View => {
    switch (v.t) {
      case "tstr":
      case "bool":
      case "float":
        return v.v;
      case "array":
        return v.v.map(read);
      case "bstr":
        throw new Error("View: bare bytes are not a value");
      case "map": {
        const entries = new Map(v.v);
        if (entries.size !== v.v.length) throw new Error("View: duplicate map key");
        const value = entries.get("value");
        if (value?.t === "bstr") {
          const mime = entries.get("mime");
          if (entries.size !== 2 || mime?.t !== "tstr" || mime.v.length === 0)
            throw new Error("View: malformed bytes leaf");
          return { mime: mime.v, value: value.v };
        }
        return Object.fromEntries(v.v.map(([key, item]) => [key, read(item)]));
      }
    }
  };
  const result = read(decode(bytes));
  const canonical = encode(viewToCbor(result));
  if (canonical.length !== bytes.length || canonical.some((v, i) => v !== bytes[i]))
    throw new Error("View: noncanonical encoding");
  return result;
}

export function viewCanonicalHex(v: View): string {
  return bytesToHex(encode(viewToCbor(v)));
}

// The SPEC-5 §5 JSON rendering: a bytes leaf renders as { mime, value: <base64url> }; everything
// else is already JSON-shaped. Inspection only — CBOR is normative (SPEC-1 §4.2).
export function viewToJson(v: View): unknown {
  if (v === null || typeof v !== "object") return v;
  if (isBytesView(v)) return { mime: v.mime, value: b64uEncode(v.value) };
  if (Array.isArray(v)) return v.map((x) => viewToJson(x as View));
  return Object.fromEntries(
    Object.entries(v as { [key: string]: View }).map(([k, x]) => [k, viewToJson(x)]),
  );
}

// --- resolution ------------------------------------------------------------------------------------

const ABSENT = Symbol("absent");
type Resolved = View | typeof ABSENT;

function isPrimitive(v: View): v is Primitive {
  return typeof v === "string" || typeof v === "number" || typeof v === "boolean";
}

function applyMerge(fn: MergeFn, entries: readonly HVEntry[], root: string): Resolved {
  // Fold in ascending delta-id order — float addition is order-dependent (R2).
  const sorted = sortEntries({ kind: "lexById" }, entries);
  if (fn === "count") return sorted.length === 0 ? ABSENT : sorted.length;
  const prims = sorted
    .map((e) => candidateValue(e, root))
    .filter((v): v is Primitive => isPrimitive(v));
  switch (fn) {
    case "max":
    case "min": {
      if (prims.length === 0) return ABSENT;
      return prims.reduce((acc, v) => {
        const c = comparePrimitives(v, acc);
        return (fn === "max" ? c > 0 : c < 0) ? v : acc;
      });
    }
    case "sum": {
      const nums = prims.filter((v): v is number => typeof v === "number");
      if (nums.length === 0) return ABSENT;
      // Finite claims can overflow. A View holds only finite numbers (SPEC-1 §2.1), so a sum
      // whose fold is not finite resolves to absent (SPEC-5 §3, ERRATA-5 R10, issue #257).
      const total = nums.reduce((a, b) => a + b, 0);
      return Number.isFinite(total) ? total : ABSENT;
    }
    case "and":
    case "or": {
      const bools = prims.filter((v): v is boolean => typeof v === "boolean");
      if (bools.length === 0) return ABSENT;
      return fn === "and" ? bools.every(Boolean) : bools.some(Boolean);
    }
    case "concatSorted": {
      if (prims.length === 0) return ABSENT;
      return [...prims].sort(comparePrimitives);
    }
  }
}

function applyPolicyValue(policy: Policy, entries: readonly HVEntry[], root: string): Resolved {
  switch (policy.kind) {
    case "pick": {
      if (entries.length === 0) return ABSENT;
      const sorted = sortEntries(policy.order, entries);
      return candidateValue(sorted[0]!, root);
    }
    case "all": {
      if (entries.length === 0) return ABSENT;
      const values = sortEntries(policy.order, entries).map((e) => candidateValue(e, root));
      if (policy.distinct !== true) return values;
      const seen = new Set<string>();
      const firstOccurrences: View[] = [];
      for (const v of values) {
        const key = viewCanonicalHex(v);
        if (!seen.has(key)) {
          seen.add(key);
          firstOccurrences.push(v);
        }
      }
      return firstOccurrences;
    }
    case "merge":
      return applyMerge(policy.fn, entries, root);
    case "conflicts": {
      const sorted = sortEntries(policy.order, entries);
      const seen = new Set<string>();
      const distinct: View[] = [];
      for (const e of sorted) {
        const v = candidateValue(e, root);
        const key = viewCanonicalHex(v);
        if (!seen.has(key)) {
          seen.add(key);
          distinct.push(v);
        }
      }
      return distinct.length >= 2 ? distinct : ABSENT;
    }
    case "absentAs": {
      const inner = applyPolicyValue(policy.then, entries, root);
      return inner === ABSENT ? policy.constant : inner;
    }
  }
}

/** Resolve one property's candidates without a reactor or ambient authority. */
export function applyPolicy(
  policy: Policy,
  entries: readonly HVEntry[],
  root: string,
): { kind: "present"; value: View } | { kind: "absent" } {
  const preds: Pred[] = [];
  policyPredsInto(policy, preds);
  refuseAliasedPreds(preds);
  const value = applyPolicyValue(policy, entries, root);
  return value === ABSENT ? { kind: "absent" } : { kind: "present", value };
}

// resolve(schema, HView) -> View. Deterministic; total; provenance-optional (SPEC-5 §2).
// The View covers every property named in the schema plus every HView property (R3).
export function resolveView(schema: Schema, hview: HView): View {
  refuseAliasedReading(schema);
  const keys = new Set<string>([...schema.props.keys(), ...hview.props.keys()]);
  const obj: Record<string, View> = {};
  for (const key of keys) {
    const entries = hview.props.get(key) ?? [];
    const policy = schema.props.get(key) ?? schema.default;
    const v = applyPolicyValue(policy, entries, hview.id);
    if (v !== ABSENT) obj[key] = v;
  }
  return obj;
}
