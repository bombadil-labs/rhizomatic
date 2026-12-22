// Strict reads over keyed columns.

import assert from "node:assert/strict";
import type { Column, StrictAnswer } from "../../src/acquire.ts";
import type { Lookup, RosterEntry } from "../../src/coverage.ts";
import { compareDemands, Demands, DemandsWork, type Demand } from "../../src/demands.ts";
import { decodeRequest, encodeRequest, isRequest, RequestWork, type Request } from "../../src/request.ts";
import { contributorsAt, inspectStrict, strictMisses, strictRange, StrictRead } from "../../src/strict.ts";
import { inspectValue, makeValue, ValueWork, type Value, type ValueInput, type ValueType } from "../../src/value.ts";
import { ar, author, hex, ma, mb, n, pointer, POINTER_T, response, row, sha, tg, tx, unhex } from "../hand.ts";
import { plain, type Call, type Coords, type Store } from "./columns.ts";
import { refT } from "./rules.ts";
import { RT } from "./standing.ts";
import { T_SET } from "./types.ts";
import { bytesOf } from "./values.ts";

/** A column whose three functions accept only the inputs listed in its store. */
export function column(name: string, c: Coords, s: Store, log: Call[]): Column {
  return {
    name, ...c,
    pins: function (this: unknown, ...args: unknown[]) {
      plain(this, args);
      const q = args[0];
      assert.ok(isRequest(q), "a checked Request");
      const k = hex(encodeRequest(q));
      log.push({ route: name, kind: "pins", arg: k });
      const f = s.pins.get(k);
      if (f === undefined) throw new Error(`unlisted q at ${name}'s pins`);
      return f() as readonly RosterEntry[];
    },
    lookup: function (this: unknown, ...args: unknown[]) {
      plain(this, args);
      const ref = args[0];
      assert.ok(ref instanceof Uint8Array && ref.length === 32 && ref.byteOffset === 0 && ref.buffer.byteLength === 32);
      const k = hex(ref);
      ref.fill(0); // a fresh copy: changing it changes nothing
      log.push({ route: name, kind: "lookup", arg: k });
      const f = s.held.get(k);
      if (f === undefined) throw new Error(`unlisted Ref at ${name}'s lookup`);
      const h = f();
      return h === null ? null : { bodies: h.bodies, proofs: h.proofs };
    } as Lookup,
    answer: function (this: unknown, ...args: unknown[]) {
      plain(this, args);
      const q = args[0];
      assert.ok(isRequest(q));
      const k = hex(encodeRequest(q));
      log.push({ route: name, kind: "answer", arg: k });
      const f = s.answers.get(k);
      if (f === undefined) throw new Error(`unlisted q at ${name}'s answers`);
      return f() as StrictAnswer;
    },
  };
}
export const recT = (...fields: [string, ValueType][]): ValueType => ({ kind: "record", fields });
export const TEXT: ValueType = { kind: "text" };
export const TARGET: ValueType = { kind: "target" };
export const OPT_TEXT: ValueType = { kind: "option", of: TEXT };
export const SCHEMA = {
  ref: recT(["ref", { kind: "ref" }]),
  author: recT(["author", { kind: "key" }]),
  all: recT(),
  location: recT(["locator", TEXT], ["scheme", TEXT]),
  t: recT(["target", TARGET]),
  rt: recT(["role", TEXT], ["target", TARGET]),
  ct: recT(["context", OPT_TEXT], ["target", TARGET]),
  crt: recT(["context", OPT_TEXT], ["role", TEXT], ["target", TARGET]),
};

/** Everything a reader can see about a run, by direct access. */
export function summary(run: StrictRead) {
  const f = inspectStrict(run);
  const k = inspectValue(f.keys).value as readonly unknown[];
  return {
    bytes: bytesOf(f.value),
    ranges: k.map((_, i) => { const r = strictRange(run, i); return [r.start, r.end]; }),
    groups: Array.from({ length: f.rows }, (_, r) => contributorsAt(run, r).map((x) => [x.demand, x.row])),
    misses: strictMisses(run),
  };
}

/** A recording lookup over a fixed snapshot. Armed, it throws on any call. */
export function holdings(bodies: Uint8Array[], proofs: Uint8Array[] = bodies.map(author)) {
  const held = new Map<string, { bodies: Uint8Array[]; proofs: Uint8Array[] }>();
  const at = (r: string) => {
    let h = held.get(r);
    if (h === undefined) held.set(r, (h = { bodies: [], proofs: [] }));
    return h;
  };
  for (const body of bodies) at(sha(body)).bodies.push(body);
  for (const p of proofs) at(hex(p.subarray(69, 101))).proofs.push(p);
  const state = { armed: false, calls: 0 };
  const lookup: Lookup = (ref) => {
    if (state.armed) throw new Error("a lookup after the comparison");
    state.calls += 1;
    const h = held.get(hex(ref));
    return h === undefined ? null : { bodies: [...h.bodies], proofs: [...h.proofs] };
  };
  return { lookup, state };
}
export const SIX: Record<number, { readonly c: "M" | "A"; readonly t: string }> = {
  12: { c: "M", t: ma }, 13: { c: "M", t: mb }, 14: { c: "M", t: n },
  15: { c: "A", t: ma }, 16: { c: "A", t: mb }, 17: { c: "A", t: n },
};

/** A checked key Set, each built separately on its own meter: equal keys are never shared handles. */
export function keys(schema: ValueType, input: readonly ValueInput[], meter = new ValueWork()): Value {
  const r = makeValue(T_SET(schema), input, meter);
  assert.ok(r.ok, "fixture keys");
  return r.value;
}

export function passed(demands: Demand[], meter?: DemandsWork): Demands {
  const r = compareDemands(demands, meter);
  assert.ok(r.ok, `expected a passed comparison, got ${r.ok ? "" : r.reason}`);
  return r.demands;
}
export const neg = (t: string) => ar(tx("negates"), tg.ref(t));
export const request = (h: string): Request => {
  const r = decodeRequest(unhex(h), new RequestWork());
  assert.ok(r.ok, "fixture request");
  return r.request;
};
export const refused = (demands: Demand[]) => {
  const r = compareDemands(demands);
  return r.ok ? "passed" : r.reason;
};
/** N: the row at b from n's pointer 0. D: the row at n from m's pointer 0. */
export const ROW_N = row(neg(mb), pointer(null, 0, n, "negates", tg.ref(mb)));
export const ONLY_N = response(RT, POINTER_T, [ROW_N]);
export const negK = (h: string): ValueInput => [["role", { kind: "text", value: "negates" }], ["target", refT(h)]];
export const refK = (h: string): ValueInput => [["ref", refT(h)]];
