// Hand fixtures for slice 4.2 (docs/alg2/4-2-result-bytes.md): a hand encoder of chapter 12 §1
// result items, a hand re-encoder of inspected typed values (05 §2) and Inspect's catalog column
// of programs §2. Every expected item is assembled here from chapter 12, the typed bytes of the
// earlier fixtures and the published rows; no witness code builds an expected value. The only
// witness calls are inspectValue (to read back what a recipient was given) and the fixtures'
// run plumbing.

import assert from "node:assert/strict";
import { inspectValue, type Value, type ValueInput, type ValueType } from "../src/value.ts";
import type { Target } from "../src/assertion.ts";
import { arrayItems, listed } from "./computed-fixture.ts";
import { ar, bs, clean, hd, hex, int, sha, tx, unhex } from "./hand.ts";
import { column, decl, I_T, opd, program, store, type Call } from "./policy-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import type { ProgramGraph } from "../src/program.ts";
import { declared } from "./threshold-fixture.ts";
import { arg, call, catQ, EMPTY_H, iface, imp, INSPECT, INSPECT_IFACE, src, X_HEADERS, X_POINTERS, XB, x, type Cat } from "./calls-fixture.ts";

export { ar, bs, clean, hd, hex, int, sha, tx, unhex };

// ---------------------------------------------------------------------------------------------
// Chapter 12 §1 by hand

/** The envelope of a result item up to and including the form. */
export const envelope = (items: number, form: string) => hd(4, items) + tx("rhizomatic.result") + "02" + tx("preview.1") + tx(form);
/** The chapter 01 Text order of labels: unsigned UTF-8 octets, a proper prefix first. */
export const utf8Order = (a: string, b: string) => Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));

/** One field: an exact label, a type item and a payload item, both hex. */
export type HandField = readonly [label: string, type: string, payload: string];
/** The type and payload items of a standalone typed value. */
export function split(standalone: string): [type: string, payload: string] {
  const b = unhex(standalone);
  const { items } = arrayItems(b, 0);
  assert.equal(items.length, 5);
  return [hex(b.subarray(items[3]![0], items[3]![1])), hex(b.subarray(items[4]![0], items[4]![1]))];
}
export const field = (label: string, standalone: string): HandField => [label, ...split(standalone)];
/** One record pair, fields sorted by Text order of their labels, each payload moving with its label. */
export const pair = (fields: readonly HandField[]) => {
  const s = fields.slice().sort((a, b) => utf8Order(a[0], b[0]));
  return ar(ar("0e", ar(...s.map(([l, t]) => ar(tx(l), t)))), ar(...s.map((f) => f[2])));
};
export const answerItem = (outputs: readonly HandField[]) => envelope(5, "answer") + pair(outputs);
export const candidatesItem = (outputs: readonly HandField[], candidates: readonly HandField[]) =>
  envelope(6, "candidates") + pair(outputs) + pair(candidates);
export const refusalItem = (reason: string, site: readonly (readonly [string, bigint | number])[]) =>
  envelope(6, "refusal") + tx(reason) + ar(...site.map(([s, o]) => ar(tx(s), int(o))));

/** Octets and SHA-256 of a hex item. */
export const measure = (h: string): [number, string] => [unhex(h).length, sha(h)];

// ---------------------------------------------------------------------------------------------
// Independent re-encoding of what a recipient inspects (05 §2)

const SCALAR: Record<string, number> = { bool: 0, number: 1, text: 2, bytes: 3, time: 4, entity: 5, ref: 6, key: 7, external: 8, occurrence: 9 };
export function typeHex(t: ValueType): string {
  switch (t.kind) {
    case "target": return "0a";
    case "option": return ar("0b", typeHex(t.of));
    case "list": return ar("0c", typeHex(t.of));
    case "set": return ar("0d", typeHex(t.of));
    case "record": return ar("0e", ar(...t.fields.map(([n, f]) => ar(tx(n), typeHex(f)))));
    case "tuple": return ar("0f", ar(...t.items.map(typeHex)));
    default: return hd(0, SCALAR[t.kind]!);
  }
}
function scalarParts(v: Target): string[] {
  switch (v.kind) {
    case "bool": return [v.value ? "f5" : "f4"];
    case "number": return [int(v.numerator), int(v.denominator)];
    case "text": return [tx(v.value)];
    case "bytes": return [tx(v.media), bs(hex(v.contents))];
    case "time": return [int(v.microseconds)];
    case "entity": return [bs(hex(v.name))];
    case "ref": return [bs(hex(v.address))];
    case "key": return [bs(hex(v.key))];
    case "external": return [tx(v.scheme), tx(v.locator), tx(v.version)];
    case "occurrence": return [bs(hex(v.address)), int(v.position)];
  }
}
export function payloadHex(t: ValueType, v: ValueInput): string {
  switch (t.kind) {
    case "target": {
      const s = v as Target;
      return ar(hd(0, SCALAR[s.kind]!), ...scalarParts(s));
    }
    case "option": {
      const o = v as { kind: "none" } | { kind: "some"; value: ValueInput };
      return o.kind === "none" ? ar() : ar(payloadHex(t.of, o.value));
    }
    case "list":
    case "set": return ar(...(v as readonly ValueInput[]).map((e) => payloadHex(t.of, e)));
    case "record": {
      const entries = v as readonly (readonly [string, ValueInput])[];
      assert.deepEqual(entries.map((e) => e[0]), t.fields.map((f) => f[0]));
      return ar(...entries.map(([, e], i) => payloadHex(t.fields[i]![1], e)));
    }
    case "tuple": return ar(...(v as readonly ValueInput[]).map((e, i) => payloadHex(t.items[i]!, e)));
    default: {
      const parts = scalarParts(v as Target);
      return parts.length === 1 ? parts[0]! : ar(...parts);
    }
  }
}
/** A received field rebuilt as a hand field from its inspected type and value. */
export const rebuilt = (label: string, value: Value): HandField => {
  const { type, value: v } = inspectValue(value);
  return [label, typeHex(type), payloadHex(type, v)];
};

// ---------------------------------------------------------------------------------------------
// Programs §2 Inspect's catalog column (as in ./observed.test.ts)

export const C1: Cat = { source: "43", revision: "01" };
/** Inspect's catalog column: body(x) as given, pointers(x) as given, each with fresh stipulated evidence. */
export function catalog(log: Call[], o: { body?: "supply" | "withhold" | "miss"; pointers?: "supply" | "withhold" } = {}, guard: () => void = () => {}) {
  const s = store();
  const bq = catQ(C1, "body", x);
  if (o.body === "miss") listed(s, bq, EMPTY_H, EMPTY_H, []);
  else listed(s, bq, X_HEADERS, o.body === "withhold" ? null : X_HEADERS, o.body === "withhold" ? [] : [XB]);
  if (o.pointers !== undefined) {
    listed(s, catQ(C1, "pointers", x), X_POINTERS, o.pointers === "withhold" ? null : X_POINTERS, o.pointers === "withhold" ? [] : [XB]);
  }
  const c = column("C", { source: C1.source, revision: C1.revision, boundary: "01" }, s, log);
  const wrap = <F extends (...a: never[]) => unknown>(f: F) => ((...a: never[]) => { guard(); return f(...a); }) as unknown as F;
  return declared({ ...c, pins: wrap(c.pins), lookup: wrap(c.lookup), answer: wrap(c.answer!) });
}

// ---------------------------------------------------------------------------------------------
// Exposer: one relation parameter per label, each exported directly, except that the first label
// passes through a call that takes every parameter. Selecting the first label demands every
// parameter (09 §5), so any other label qualifies as a candidate (10 §1).

/** Parameter i is p<i>; label i exports it (label 0 through the call). `shared` maps a label to the parameter of another. */
export function exposer(fields: readonly (readonly [label: string, type: string])[], shared: Readonly<Record<number, number>> = {}): ProgramGraph {
  const params = fields.map(([, t], i) => decl.param(`p${i}`, "relation", t));
  const child = clean(program({
    params: fields.map(([, t], i) => decl.param(`b${i}`, "relation", t)),
    outputs: [decl.out("first", fields[0]![1], opd("b0"))],
  }));
  const parent = clean(program({
    params,
    imports: [imp("sink", sha(child), iface(fields.map(([, t], i) => decl.param(`b${i}`, "relation", t)), [], [ar(tx("first"), fields[0]![1])]))],
    instructions: [decl.ins("c", call("sink", fields.map((_, i) => arg(`b${i}`, "relation", opd(`p${i}`))), [], ["first"]))],
    outputs: fields.map(([l, t], i) => decl.out(l, t, i === 0 ? opd("c", "first") : opd(`p${shared[i] ?? i}`))),
  }));
  return graphOf(parent, [child]);
}

// ---------------------------------------------------------------------------------------------
// Programs §10's parent of Inspect requesting both outputs, and the twinned parent of result
// bytes §8 whose identical second call exports its present port as again.

export const PIN_INSPECT = sha(INSPECT);
export const inspectParent = (o: { twin?: boolean } = {}) => clean(program({
  params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("evidence")],
  imports: [imp("inspect", PIN_INSPECT, INSPECT_IFACE)],
  instructions: [
    decl.ins("c", call("inspect", [arg("keys", "relation", opd("keys"))], [src("catalog", "evidence")], ["present", "marked"])),
    ...(o.twin === true ? [decl.ins("d", call("inspect", [arg("keys", "relation", opd("keys"))], [src("catalog", "evidence")], ["present", "marked"]))] : []),
  ],
  outputs: [
    decl.out("queue", I_T, opd("c", "present")), decl.out("flags", I_T, opd("c", "marked")),
    ...(o.twin === true ? [decl.out("again", I_T, opd("d", "present"))] : []),
  ],
}));
export const INSPECT_PARENT = inspectParent();
export const INSPECT_TWINNED = inspectParent({ twin: true });
