// Hand bytes of survivors, causes and decisions, and the inputs of a correction.

import assert from "node:assert/strict";
import { inspectCorrection, isCorrection, type Correction, type CorrectionResult } from "../../src/correct.ts";
import { inspectStanding } from "../../src/standing.ts";
import { makeValue, ValueWork, type Value, type ValueInput, type ValueType } from "../../src/value.ts";
import { ar, bodyHex, bs, clean, hex, INCOMING_T, POINTER_T, rec, response, sha, tg, tx, unhex, type BodySpec } from "../hand.ts";
import { T_SET } from "./types.ts";
import { bytesOf } from "./values.ts";

export const ROLES_T: ValueType = T_SET({ kind: "record", fields: [["role", { kind: "text" }]] });

/** A checked Set({role Text}), built on its own meter. */
export function rolesOf(...roles: string[]): Value {
  const r = makeValue(ROLES_T, roles.map((x): ValueInput => [["role", { kind: "text", value: x }]]), new ValueWork());
  assert.ok(r.ok, "fixture roles");
  return r.value;
}

export function ok(r: CorrectionResult): Correction {
  assert.ok(r.ok, `expected a correction, got ${r.ok ? "" : r.reason}`);
  assert.ok(isCorrection(r.run));
  return r.run;
}
export const SEEDS_T: ValueType = T_SET({ kind: "record", fields: [["ref", { kind: "ref" }]] });

export function dOf(...refs: string[]): Value {
  const r = makeValue(SEEDS_T, refs.map((h): ValueInput => [["ref", { kind: "ref", address: unhex(h) }]]), new ValueWork());
  assert.ok(r.ok, "fixture D");
  return r.value;
}
// Outputs by hand (05 §§1–3). Each Set's rows are in octet order of their encodings, which is the
// typed order for these fixed layouts; the record fields are in name order.
export const HEAD = "85" + tx("rhizomatic.value") + "02" + tx("preview.1");
// The handoff (coverage §10 "One withdrawal, two copies"). Keys by Ref sort b, a, n.
export const RT = INCOMING_T.rt;
export const setT = (t: string) => ar("0d", t);
export const CAUSES_T = setT(rec(["disputes", setT("06")], ["suppressors", setT("06")], ["target", "06"]));
/** [target, suppressors, disputes] in row order, each set already in Ref order. */
export const causesHex = (rows: [string, string[], string[]][]) =>
  clean(HEAD + CAUSES_T + ar(...rows.map(([t, s, d]) => ar(ar(...d.map(bs)), ar(...s.map(bs)), bs(t)))));

/** One body spec per letter; a's position 0 optionally carries context Some("c"). */
export function twoBodies(contextAt0: boolean) {
  const S: Record<string, BodySpec> = {};
  S.f = { pointers: [["finding", tg.text("result"), null]] };
  const f = sha(unhex(bodyHex(S.f)));
  S.a = { pointers: [["uses", tg.ref(f), contextAt0 ? "c" : null], ["uses", tg.ref(f), null], ["quotes", tg.ref(f), "c"], ["uses", tg.occ(f, 0), null]] };
  const a = sha(unhex(bodyHex(S.a)));
  S.b = { pointers: [["quotes", tg.ref(f), null]] };
  const b = sha(unhex(bodyHex(S.b)));
  S.c = { pointers: [["uses", tg.ref(a), null], ["uses", tg.ref(b), null]] };
  const c = sha(unhex(bodyHex(S.c)));
  S.d = { pointers: [["uses", tg.ref(c), null]] };
  const d = sha(unhex(bodyHex(S.d)));
  const refs: Record<string, string> = { f, a, b, c, d };
  const bytes = Object.fromEntries(Object.entries(S).map(([k, v]) => [k, unhex(bodyHex(v))])) as Record<string, Uint8Array>;
  return { specs: S, refs, bytes };
}
export const NEG_EMPTY = response(RT, POINTER_T, []);
export const outputsOf = (run: Correction) => {
  const st = inspectStanding(inspectCorrection(run).standing);
  return { survivors: bytesOf(st.survivors), causes: bytesOf(st.causes), decisions: bytesOf(st.decisions) };
};
export const DECISIONS_T = setT(rec(["disposition", "02"], ["effective", "00"], ["source", "06"], ["target", "06"]));
/** [source, target, disposition, effective] in row order. */
export const decisionsHex = (rows: [string, string, string, boolean][]) =>
  clean(HEAD + DECISIONS_T + ar(...rows.map(([s, t, d, e]) => ar(tx(d), e ? "f5" : "f4", bs(s), bs(t)))));
/** Two unequal bodies by K without times, one note pointer each; identified only by the symbolic comparison. */
export const NOTE1 = unhex(bodyHex({ pointers: [["note", tg.text("one"), null]] }));
export const NOTE2 = unhex(bodyHex({ pointers: [["note", tg.text("two"), null]] }));
export const SURVIVORS_T = setT(rec(["ref", "06"]));
export const survivorsHex = (refs: string[]) => clean(HEAD + SURVIVORS_T + ar(...refs.map((r) => ar(bs(r)))));
export const roleKey = (role: string, t: string) => ar(tx(role), tg.ref(t));
/** File both notes at one symbolic address in the identity comparison only. */
export const notesCollide = (ref: Uint8Array) => (hex(ref) === sha(NOTE2) ? unhex(sha(NOTE1)) : ref);
export const reason = (r: CorrectionResult) => (r.ok ? "passed" : r.reason);
export const ROLES2 = () => rolesOf("quotes", "uses");

/** A checked Set({ref Ref}), built on its own meter. */
export function seedsOf(...refs: string[]): Value {
  const r = makeValue(SEEDS_T, refs.map((h): ValueInput => [["ref", { kind: "ref", address: unhex(h) }]]), new ValueWork());
  assert.ok(r.ok, "fixture seeds");
  return r.value;
}

/** Checks hand bytes against a table of published lengths and digests. */
export const publishedIn = (table: Readonly<Record<string, readonly [number, string]>>) => (name: string, h: string): string => {
  const [octets, digest] = table[name]!;
  const x = clean(h);
  assert.equal(x.length / 2, octets, `${name}: published length`);
  assert.equal(sha(x), digest, `${name}: published digest`);
  return x;
};
