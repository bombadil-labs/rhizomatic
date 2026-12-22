// Reads and matches the fields of checked rows before a calculation: spec/alg2/14-basis.md.

import {
  construct, KINDS, LIST, NONE, type Num, open, OPTION, type P, RECORD, SET, type Some, TARGET,
  type Tgt, TUPLE, type Ty, type Value,
} from "./rep.ts";
import { ValueWork } from "./work.ts";
import { compareText, scalarOrder, typeEqual } from "./order.ts";

// ---------------------------------------------------------------------------------------------
// Row matching before calculation (docs/alg2/4-11-basis-inputs.md)

/**
 * The field of a checked record by exact name, as an immutable checked Value sharing the record's
 * contents: no copy or validation. Records have at most a few fields here, compared by name in
 * order. Anything but a checked record, or an absent name, throws TypeError.
 */
export function recordField(record: Value, name: string, meter: ValueWork): Value {
  const r = open(record);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  if (typeof name !== "string") throw new TypeError("expected a field name");
  if (r.type.k !== RECORD) throw new TypeError("expected a checked record");
  const t = r.type as Extract<Ty, { k: typeof RECORD }>;
  for (let i = 0; i < t.names.length; i += 1) {
    if (compareText(meter, t.names[i]!, name) === 0) return construct(t.types[i]!, (r.payload as readonly P[])[i]!);
  }
  throw new TypeError("no such field");
}

/** Whether a checked record has a field of exactly this name. Anything but a record throws TypeError. */
export function hasField(record: Value, name: string, meter: ValueWork): boolean {
  const r = open(record);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  if (typeof name !== "string") throw new TypeError("expected a field name");
  if (r.type.k !== RECORD) throw new TypeError("expected a checked record");
  for (const n of (r.type as Extract<Ty, { k: typeof RECORD }>).names) if (compareText(meter, n, name) === 0) return true;
  return false;
}

/**
 * Canonical equality: exact type equality, then the payloads component by component. Numbers are
 * stored reduced with a positive denominator, so two are equal exactly when their numerators and
 * denominators are: no cross product, whatever their widths. Stops at the first difference.
 * Charges type checks, components, Text and byte octets and integer widths as comparisons do.
 */
export function sameCanonical(a: Value, b: Value, meter: ValueWork): boolean {
  const x = open(a);
  const y = open(b);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  if (!typeEqual(meter, x.type, y.type)) return false;
  return equalPayload(meter, x.type, x.payload, y.payload);
}

function equalPayload(m: ValueWork, ty: Ty, a: P, b: P): boolean {
  ValueWork.component(m);
  const k = ty.k;
  if (k < TARGET) return equalScalar(m, k, a, b);
  switch (k) {
    case TARGET: {
      const x = a as Tgt;
      const y = b as Tgt;
      return x.v === y.v && equalScalar(m, x.v, x.p, y.p);
    }
    case OPTION:
      if (a === NONE || b === NONE) return a === b;
      return equalPayload(m, (ty as { of: Ty }).of, (a as Some).some, (b as Some).some);
    case LIST:
    case SET: {
      const of = (ty as { of: Ty }).of;
      const x = a as readonly P[];
      const y = b as readonly P[];
      if (x.length !== y.length) return false;
      for (let i = 0; i < x.length; i += 1) if (!equalPayload(m, of, x[i]!, y[i]!)) return false;
      return true;
    }
    case RECORD:
    case TUPLE: {
      const types = (ty as { types: readonly Ty[] }).types;
      const x = a as readonly P[];
      const y = b as readonly P[];
      for (let i = 0; i < types.length; i += 1) if (!equalPayload(m, types[i]!, x[i]!, y[i]!)) return false;
      return true;
    }
    default:
      throw new Error("unreachable type code");
  }
}

function equalScalar(m: ValueWork, k: number, a: P, b: P): boolean {
  if (KINDS[k] === "number") {
    const x = a as Num;
    const y = b as Num;
    ValueWork.widths(m, Math.min(x.wn, y.wn) + Math.min(x.wd, y.wd));
    return x.n === y.n && x.d === y.d;
  }
  return scalarOrder(m, k, a, b) === 0;
}

/** A location key matches an External target at any version. Compare only the two key fields. */
export function matchesLocation(target: Value, scheme: Value, locator: Value, meter: ValueWork): boolean {
  const t = open(target);
  const s = open(scheme);
  const l = open(locator);
  if (!(meter instanceof ValueWork)) throw new TypeError("the meter must be a ValueWork");
  if (t.type.k !== TARGET || KINDS[s.type.k] !== "text" || KINDS[l.type.k] !== "text") {
    throw new TypeError("expected a Target and two Text values");
  }
  const tagged = t.payload as Tgt;
  if (KINDS[tagged.v] !== "external") return false;
  const [a, b] = tagged.p as readonly string[];
  return compareText(meter, a!, s.payload as string) === 0 && compareText(meter, b!, l.payload as string) === 0;
}

/** A fresh copy of the octets of a checked Ref, Key or Entity. Anything else throws TypeError. */
export function scalarOctets(v: Value): Uint8Array {
  const t = open(v);
  const kind = t.type.k < TARGET ? KINDS[t.type.k] : undefined;
  if (kind !== "ref" && kind !== "key" && kind !== "entity") throw new TypeError("expected a checked Ref, Key or Entity");
  return new Uint8Array(t.payload as Uint8Array);
}
