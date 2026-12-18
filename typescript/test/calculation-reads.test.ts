// Slice 4.12 (docs/alg2/4-12-calculation.md), evidence 4: reads through the calculation. Programs
// and claims are written by the hand encoders of ./policy-fixture.ts, ./calls-fixture.ts,
// ./hand.ts and ./basis-fixture.ts. The table of each claim is sorted here by name and index and
// then by the lowercase hex of the complete encoded key pair, which orders exactly as unsigned
// octets with a proper prefix first (14 §2). Each expected outcome is derived beside the case.
//
// Reads: one slot s, seven reads over the six supported indexes, incoming with two key schemas.
//   0 rb read s body refs        1 rp read s pointers refs     2 rf read s proof refs
//   3 ra read s author authors   4 rl read s location locs
//   5 i1 read s incoming t1 ({target})     6 i2 read s incoming t2 ({context, target})
// Each output is its read's rows. A second root slot u (component M) is bound but never read.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  calculationEntryUses, calculationInstruction, calculationQuestion, calculationRead, calculationReads, calculationUse, calculationUses,
  CalculationWork,
} from "../src/calculation.ts";
import { setSize } from "../src/value.ts";
import { itemLength as lengthAt, pair, type Component4, type Entry } from "./basis-fixture.ts";
import {
  a as A_REF, A_SPEC as BODY_A, ar, AUTHOR_KEY_T, authorKey, ctxP, HEADER_T, header, INCOMING_T, K, LOCATION_KEY_T, locationKey, pointer,
  POINTER_T, PROOF_T, proofRow, rec, REF_KEY_T, refKey, sha, tg, tx,
} from "./hand.ts";
import { item, record } from "./inputs-fixture.ts";
import { graphOf, lazyValue } from "./restrictions-helpers.ts";
import { decl, I_, opd, program } from "./policy-fixture.ts";
import { arg, call, iface, imp, port } from "./calls-fixture.ts";
import { calculated, stage } from "./calculation-fixture.ts";

const set = (t: string) => ar("0d", t);
const respT = (keyT: string, valueT: string) => set(rec(["key", keyT], ["value", valueT]));
const READS: readonly (readonly [name: string, index: string, param: string, keyT: string, valueT: string])[] = [
  ["rb", "body", "refs", REF_KEY_T, HEADER_T], ["rp", "pointers", "refs", REF_KEY_T, POINTER_T], ["rf", "proof", "refs", REF_KEY_T, PROOF_T],
  ["ra", "author", "authors", AUTHOR_KEY_T, HEADER_T], ["rl", "location", "locs", LOCATION_KEY_T, POINTER_T],
  ["i1", "incoming", "t1", INCOMING_T.t, POINTER_T], ["i2", "incoming", "t2", INCOMING_T.ct, POINTER_T],
];
const PARAMS: Record<string, string> = { refs: REF_KEY_T, authors: AUTHOR_KEY_T, locs: LOCATION_KEY_T, t1: INCOMING_T.t, t2: INCOMING_T.ct };
const PARAM_ORDER = ["refs", "authors", "locs", "t1", "t2"];
const READ_PROGRAM = program({
  params: PARAM_ORDER.map((p) => decl.param(p, "relation", set(PARAMS[p]!))),
  slots: [decl.slot("s"), decl.slot("u")],
  instructions: READS.map(([name, index, param]) => decl.ins(name, I_.read("s", index, opd(param)))),
  outputs: READS.map(([name, , , keyT, valueT]) => decl.out(`o${name}`, respT(keyT, valueT), opd(name, "rows"))),
});
const GRAPH = lazyValue(() => graphOf(READ_PROGRAM, []));
const L_C: Component4 = ["L", "53", "01", []];
const M_C: Component4 = ["M", "53", "02", []];

/** One entry of K alone at qualification 1. */
const ent = (name: string, index: string, keyT: string, key: string, valueT: string, rows: readonly string[]): Entry => ({
  name, index, key: pair(keyT, key), issuers: [[K, true]], qualification: "01", response: pair(respT(keyT, valueT), ar(...rows.map((v) => ar(key, v)))),
});
const tableOrder = (es: readonly Entry[]) => es.slice().sort((x, y) => (x.name !== y.name ? (x.name < y.name ? -1 : 1) : x.index !== y.index ? (x.index < y.index ? -1 : 1) : x.key < y.key ? -1 : x.key > y.key ? 1 : 0));

// The keys and the rows each index returns for them, by hand (04 §2).
const A_HEADER = header(A_REF, BODY_A);
const A_POINTER = pointer(null, 0, A_REF, "x", tg.bool(true));
const LOC_POINTER = pointer(null, 1, A_REF, "at", tg.ext("s", "l", "0"));
const Z_TEXT = tg.text("z");
const AA_TEXT = tg.text("aa");
const toZ = pointer(null, 0, A_REF, "to", Z_TEXT);
interface Case {
  readonly entries: Entry[];
  readonly args: Record<string, readonly string[]>;
}
/** The base case: one key per parameter (t1 has two: "aa" then "z" in typed order), each answered by L. */
function base(): Case {
  const keys = {
    refs: [refKey(A_REF)], authors: [authorKey(K)], locs: [locationKey("l", "s")], t1: [ar(AA_TEXT), ar(Z_TEXT)], t2: [ar(ctxP(null), Z_TEXT)],
  };
  const entries: Entry[] = [
    ent("L", "body", REF_KEY_T, keys.refs[0]!, HEADER_T, [A_HEADER]),
    ent("L", "pointers", REF_KEY_T, keys.refs[0]!, POINTER_T, [A_POINTER]),
    ent("L", "proof", REF_KEY_T, keys.refs[0]!, PROOF_T, [proofRow("00", A_REF, K)]),
    ent("L", "author", AUTHOR_KEY_T, keys.authors[0]!, HEADER_T, [A_HEADER]),
    ent("L", "location", LOCATION_KEY_T, keys.locs[0]!, POINTER_T, [LOC_POINTER]),
    ent("L", "incoming", INCOMING_T.t, keys.t1[0]!, POINTER_T, []),
    ent("L", "incoming", INCOMING_T.t, keys.t1[1]!, POINTER_T, [toZ]),
    // context None: toZ has None, so it answers.
    ent("L", "incoming", INCOMING_T.ct, keys.t2[0]!, POINTER_T, [toZ]),
  ];
  return { entries, args: keys };
}
/** The payload rows of a response pair: its row items after the type and the array head. */
const rowsHex = (response: string, keyT: string, valueT: string) => {
  const head = respT(keyT, valueT);
  assert.ok(response.startsWith("82" + head));
  // One array head below 24 rows, then the row items.
  return response.slice(2 + head.length + 2);
};
function claimOf(c: Case, over: { entries?: Entry[]; slots?: Component4[][] } = {}): string {
  const fields = READS.map(([name, index, param, keyT, valueT]) => {
    const rows: string[] = [];
    for (const k of c.args[param]!) {
      const e = c.entries.find((x) => x.name === "L" && x.index === index && x.key === pair(keyT, k));
      if (e !== undefined) {
        const r = rowsHex(e.response, keyT, valueT);
        if (r.length > 0) rows.push(r);
      }
    }
    return [`o${name}`, respT(keyT, valueT), concatRows(rows)] as const;
  });
  return item({
    pin: sha(READ_PROGRAM), publications: [], at: null,
    args: PARAM_ORDER.map((p, i) => [i, pair(set(PARAMS[p]!), ar(...c.args[p]!))] as const),
    slots: over.slots ?? [[L_C], [M_C]], restrictions: [], requests: tableOrder(over.entries ?? c.entries),
    outputs: record(fields.slice().sort(([a], [b]) => (a < b ? -1 : 1))), candidates: record([]),
  });
}
/** The union payload of rows from distinct keys, each key's rows already ordered: one array. */
function concatRows(parts: readonly string[]): string {
  // Each part is a sequence of row items without its own array head; count them by re-reading heads.
  let count = 0;
  for (const p of parts) count += rowCount(p);
  return countHead(count) + parts.join("");
}
const countHead = (n: number) => (n < 24 ? (0x80 + n).toString(16) : `98${n.toString(16).padStart(2, "0")}`);
/** Each row is a two-element array [key, value]; a part's rows are counted by walking item lengths. */
function rowCount(p: string): number {
  const b = Buffer.from(p, "hex");
  let at = 0;
  let n = 0;
  while (at < b.length) {
    at += lengthAt(b, at);
    n += 1;
  }
  return n;
}

describe("reads on the six supported indexes", () => {
  test("every index answers its key; incoming keeps its two schemas apart; the typed key order is not the table order", () => {
    const c = calculated(claimOf(base()), GRAPH());
    assert.equal(calculationReads(c), 7);
    // Table: L's entries sorted by index then encoded key: author, body, incoming (three), location, pointers, proof.
    const t = tableOrder(base().entries);
    assert.deepEqual(t.map((e) => e.index), ["author", "body", "incoming", "incoming", "incoming", "location", "pointers", "proof"]);
    // The encoded pair of {target "z"} (one field, Text of one octet) precedes {target "aa"}, and both precede the two-field schema.
    const pos = (index: string, keyT: string, key: string) => t.findIndex((e) => e.index === index && e.key === pair(keyT, key));
    const zAt = pos("incoming", INCOMING_T.t, ar(Z_TEXT));
    const aaAt = pos("incoming", INCOMING_T.t, ar(AA_TEXT));
    const ctAt = pos("incoming", INCOMING_T.ct, ar(ctxP(null), Z_TEXT));
    assert.deepEqual([zAt, aaAt, ctAt], [2, 3, 4]);
    // Uses in execution order: one per key; i1 visits "aa" before "z" (typed order), table positions 3 then 2.
    const entries = Array.from({ length: calculationUses(c) }, (_, u) => calculationUse(c, u).entry);
    assert.deepEqual(entries, [1, 6, 7, 0, 5, aaAt, zAt, ctAt]);
    for (let r = 0; r < 7; r += 1) {
      const f = calculationRead(c, r);
      assert.deepEqual([f.instruction, f.slot, f.index, f.width], [r, 0, READS[r]![1], 1]);
    }
    const q = calculationQuestion(c, ctAt);
    assert.deepEqual([q.name, q.index, q.schema.kind], ["L", "incoming", "set"]);
  });
  test("None versus an omitted context, a Target variant, name only, index only and schema only: each missing triple fails at its read", () => {
    const b = base();
    const swap = (from: (e: Entry) => boolean, to: Partial<Entry>) => b.entries.map((e) => (from(e) ? { ...e, ...to } : e));
    const incomingZ = (e: Entry) => e.index === "incoming" && e.key === pair(INCOMING_T.t, ar(Z_TEXT));
    const body = (e: Entry) => e.index === "body";
    const t2 = (e: Entry) => e.index === "incoming" && e.key === pair(INCOMING_T.ct, ar(ctxP(null), Z_TEXT));
    const crt = ar(ctxP(null), tx("to"), Z_TEXT);
    for (const [label, entries, readsBefore] of [
      // The same rows under M, a bound name no read uses here: L's body triple is missing at read 0.
      ["name only", swap(body, { name: "M" }), 0],
      // {target "z"} as a Ref target with no rows: the Text triple is missing at read 5.
      ["a Ref target instead of Text", swap(incomingZ, { key: pair(INCOMING_T.t, ar(tg.ref("7a".repeat(32)))), response: pair(respT(INCOMING_T.t, POINTER_T), "80") }), 5],
      // The context-None key under the schema that also constrains role: the i2 triple is missing at read 6.
      ["schema only", swap(t2, { key: pair(INCOMING_T.crt, crt), response: pair(respT(INCOMING_T.crt, POINTER_T), ar(ar(crt, toZ))) }), 6],
      // Only the omitted-context key {target "z"} remains for i2: None is not omission.
      ["None versus omitted", b.entries.filter((e) => !t2(e)), 6],
    ] as const) {
      const meter = new CalculationWork();
      assert.equal(stage(claimOf(b, { entries: entries as Entry[] }), GRAPH(), meter), "fail", label);
      assert.deepEqual([meter.misses, meter.unions], [1, readsBefore], label);
    }
    // Index only: the body row under the proof index is a different triple.
    const R = program({
      params: [decl.param("refs", "relation", set(REF_KEY_T))], slots: [decl.slot("s")],
      instructions: [decl.ins("rb", I_.read("s", "body", opd("refs")))],
      outputs: [decl.out("o", respT(REF_KEY_T, HEADER_T), opd("rb", "rows"))],
    });
    const r = (index: string, valueT: string) => item({
      pin: sha(R), publications: [], at: null, args: [[0, pair(set(REF_KEY_T), ar(refKey(A_REF)))]], slots: [[L_C]], restrictions: [],
      requests: [ent("L", index, REF_KEY_T, refKey(A_REF), valueT, [])], outputs: record([["o", respT(REF_KEY_T, HEADER_T), "80"]]), candidates: record([]),
    });
    assert.equal(stage(r("body", HEADER_T), graphOf(R, [])), "pass");
    assert.equal(stage(r("pointers", POINTER_T), graphOf(R, [])), "fail");
    assert.equal(stage(r("proof", PROOF_T), graphOf(R, [])), "fail");
  });
});

// ---------------------------------------------------------------------------------------------
// Keys from a returned port, repeated uses, keys that differ only at their last scalar, long prefixes

const REFS_T = set(REF_KEY_T);
const ECHO = program({ params: [decl.param("k", "relation", REFS_T)], outputs: [decl.out("same", REFS_T, opd("k"))] });
const PORT_ROOT = program({
  params: [decl.param("refs", "relation", REFS_T)], slots: [decl.slot("s")],
  imports: [imp("echo", sha(ECHO), iface([decl.param("k", "relation", REFS_T)], [], [port("same", REFS_T)]))],
  instructions: [
    decl.ins("c", call("echo", [arg("k", "relation", opd("refs"))], [], ["same"])),
    decl.ins("r1", I_.read("s", "body", opd("c", "same"))),
    decl.ins("r2", I_.read("s", "body", opd("refs"))),
  ],
  outputs: [decl.out("first", respT(REF_KEY_T, HEADER_T), opd("r1", "rows")), decl.out("second", respT(REF_KEY_T, HEADER_T), opd("r2", "rows"))],
});
const PORT_GRAPH = lazyValue(() => graphOf(PORT_ROOT, [ECHO]));
/** Two keys that differ only at their last octet, each answered by an empty body response of L. */
const lastOctet = (x: number) => "ab".repeat(31) + x.toString(16).padStart(2, "0");
function portClaim(refs: readonly string[], answered: readonly string[]): string {
  const keys = refs.slice().sort();
  return item({
    pin: sha(PORT_ROOT), publications: [], at: null, args: [[0, pair(REFS_T, ar(...keys.map(refKey)))]], slots: [[L_C]], restrictions: [],
    requests: tableOrder(answered.map((r) => ent("L", "body", REF_KEY_T, refKey(r), HEADER_T, []))),
    outputs: record([["first", respT(REF_KEY_T, HEADER_T), "80"], ["second", respT(REF_KEY_T, HEADER_T), "80"]]), candidates: record([]),
  });
}

describe("computed keys, repeats and close keys", () => {
  test("keys from a returned port and from the parameter share each entry: two uses per entry, in execution order", () => {
    const refs = [lastOctet(1), lastOctet(2)];
    const meter = new CalculationWork();
    const c = calculated(portClaim(refs, refs), PORT_GRAPH(), meter);
    const r1 = calculationRead(c, 0);
    const call_ = calculationInstruction(c, 0, 0);
    assert.ok(call_.executed && call_.operation === "call");
    assert.equal(r1.keys, call_.ports[0]);
    assert.deepEqual([calculationEntryUses(c, 0), calculationEntryUses(c, 1)], [[0, 2], [1, 3]]);
    assert.deepEqual([meter.hits, meter.reuses, meter.lookups], [2, 2, 4]);
    // Each lookup compares to the last octet: the 34-octet pairs share 33 octets.
    assert.ok(meter.comparedOctets >= 4 * 34);
  });
  test("a key that differs only at its last octet is a different triple", () => {
    assert.equal(stage(portClaim([lastOctet(1), lastOctet(2)], [lastOctet(1), lastOctet(3)]), PORT_GRAPH()), "fail");
    assert.equal(stage(portClaim([lastOctet(1), lastOctet(2)], [lastOctet(1)]), PORT_GRAPH()), "fail");
  });
  test("long common prefixes: lookup work grows with the key length times the logarithm of the group, never with the table", () => {
    // incoming keys {target Text} of length n sharing all but the last character, k of them.
    const LONG = program({
      params: [decl.param("t", "relation", set(INCOMING_T.t))], slots: [decl.slot("s")],
      instructions: [decl.ins("i", I_.read("s", "incoming", opd("t")))],
      outputs: [decl.out("o", respT(INCOMING_T.t, POINTER_T), opd("i", "rows"))],
    });
    const graph = graphOf(LONG, []);
    const run = (n: number, k: number) => {
      const texts = Array.from({ length: k }, (_, i) => "p".repeat(n) + String.fromCharCode(0x41 + i));
      const keys = texts.map((x) => ar(tg.text(x)));
      const h = item({
        pin: sha(LONG), publications: [], at: null, args: [[0, pair(set(INCOMING_T.t), ar(...keys))]], slots: [[L_C]], restrictions: [],
        requests: tableOrder(keys.map((key) => ent("L", "incoming", INCOMING_T.t, key, POINTER_T, []))),
        outputs: record([["o", respT(INCOMING_T.t, POINTER_T), "80"]]), candidates: record([]),
      });
      const meter = new CalculationWork();
      calculated(h, graph, meter);
      return meter;
    };
    const small = run(1000, 4);
    const wide = run(1000, 16);
    const long = run(4000, 4);
    // Per lookup at most ceil(log2(k + 1)) probes, each through the first difference.
    assert.ok(small.probes <= 4 * 3 && wide.probes <= 16 * 5);
    // Each probe examines at most the whole key pair: the text plus a few dozen octets of heads and type.
    assert.ok(small.comparedOctets <= small.probes * 1032 && long.comparedOctets <= long.probes * 4032);
    assert.ok(long.comparedOctets > 3 * small.comparedOctets);
    assert.equal(wide.lookups, 16);
  });
  test("an empty key Set gives a typed empty result and no use", () => {
    const c = calculated(item({
      pin: sha(PORT_ROOT), publications: [], at: null, args: [[0, pair(REFS_T, "80")]], slots: [[L_C]], restrictions: [], requests: [],
      outputs: record([["first", respT(REF_KEY_T, HEADER_T), "80"], ["second", respT(REF_KEY_T, HEADER_T), "80"]]), candidates: record([]),
    }), PORT_GRAPH());
    assert.deepEqual([calculationReads(c), calculationUses(c), setSize(calculationRead(c, 0).value), calculationRead(c, 1).uses], [2, 0, 0, 0]);
  });
});
