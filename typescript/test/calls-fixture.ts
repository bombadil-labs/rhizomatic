// Hand fixtures for slice 3.41 (docs/alg2/3-41-calls.md): program items with imports and calls
// (11 §§1 and 3), the parents of program bytes §§2 and 9, the children of programs §§2–3 and §9's
// contradiction, a keyed lookup table of pins, and R at Withdraw. Everything here is assembled by
// the hand encoder and signer of ./hand.ts and ./policy-fixture.ts or sliced from committed vector
// files by CBOR heads alone; no witness code builds an expected value.

import { arrayItems } from "./computed-fixture.ts";
import {
  ar, bs, clean, file, hex, J, K, O1, o1, sha, tx, unhex, withdrawalEvidence, REF_KEY_T, PROOF_T, response, row, refKey, pointer, POINTER_T,
  bodyHex, tg, qHex, rec, type BodySpec,
} from "./hand.ts";
import {
  bodyQ, bodyResp, column, decl, G_T, H_T, hr, I_, I_T, LAB, M_PREDICATE, OK_FIELD, OK_T, opd, P_SPEC, pinOf, policy, pr, program,
  PROGRAM_P, PROGRAM_Q, proofQ, proofResp, store, V_T, W_T, X, type Call, type Coords, type ProgramSpec, type Store,
} from "./policy-fixture.ts";
import { O1_SPEC, O1_PROOF } from "./hand.ts";

export { ar, bs, clean, hex, sha, tx, unhex };

// ---------------------------------------------------------------------------------------------
// Syntax of 11 §§1 and 3 for imports and calls

export const port = (name: string, type: string) => ar(tx(name), type);
export const iface = (params: readonly string[], slots: readonly string[], ports: readonly string[]) =>
  ar(ar(...params), ar(...slots), ar(...ports));
/** [name, pin, interface] */
export const imp = (name: string, pin: string, i: string) => ar(tx(name), bs(pin), i);
export const arg = (name: string, kind: string, x: string) => ar(tx(name), tx(kind), x);
export const src = (child: string, caller: string) => ar(tx(child), tx(caller));
export const call = (importName: string, args: readonly string[], sources: readonly string[], selected: readonly string[]) =>
  ar(tx("call"), tx(importName), ar(...args), ar(...sources), ar(...selected.map(tx)));

// ---------------------------------------------------------------------------------------------
// Program bytes §2: the parents of P and Q

export const P_PARAMS = [decl.param("r", "relation", OK_T)];
export const P_IFACE = iface(P_PARAMS, [], [port("keep", OK_T)]);
export const parentOf = (pin: string, o: { argKind?: string; selected?: readonly string[]; iface?: string } = {}) => program({
  params: P_PARAMS,
  imports: [imp("p", pin, o.iface ?? P_IFACE)],
  instructions: [decl.ins("c", call("p", [arg("r", o.argKind ?? "relation", opd("r"))], [], o.selected ?? ["keep"]))],
  outputs: [decl.out("keep", OK_T, opd("c", "keep"))],
});
export const PIN_P = sha(PROGRAM_P);
export const PIN_Q = sha(PROGRAM_Q);
export const PARENT_P = parentOf(PIN_P);
export const PARENT_Q = parentOf(PIN_Q);

// ---------------------------------------------------------------------------------------------
// Program bytes §9: Gate, Twice and Outer, sliced from One by CBOR heads and assembled by hand

/** The hex of each entry of one section of a handoff program: 3 parameters, 4 slots, 5 imports, 6 instructions. */
export function section(name: string, index: number): string[] {
  const bytes = file(name);
  const root = arrayItems(bytes, 0);
  const [s] = root.items[index]!;
  return arrayItems(bytes, s).items.map(([a, b]) => hex(bytes.subarray(a, b)));
}
const ONE = { params: section("one.cbor", 3), slots: section("one.cbor", 4), imports: section("one.cbor", 5), ins: section("one.cbor", 6) };
export const ONE_PARTS = ONE;
export const POLICY = clean(policy());
export const FORK = clean(policy({ predicate: X.not(M_PREDICATE) }));
export const PIN_POLICY = sha(POLICY);
export const PIN_FORK = sha(FORK);
/** The policy's interface, as written in One's import. */
export const POLICY_IFACE = iface(
  [decl.param("q", "relation", I_T), decl.param("g", "value", G_T)], [decl.slot("s")], [port("verdicts", V_T), port("support", W_T)]);
const withPin = (importHex: string, from: string, to: string) => {
  if (!importHex.includes(from)) throw new Error("the import pins the policy");
  return importHex.replace(from, to);
};

export const gate = (policyPin = PIN_POLICY, outputs = [decl.out("before", V_T, opd("check", "verdicts"))]) => program({
  params: [ONE.params[0]!, ONE.params[2]!],
  slots: [ONE.slots[0]!],
  imports: [withPin(ONE.imports[0]!, PIN_POLICY, policyPin)],
  instructions: [ONE.ins[0]!, ONE.ins[1]!],
  outputs,
});
export const RECHECK = decl.ins("recheck", call("eligible",
  [arg("q", "relation", opd("obs", "rows")), arg("g", "value", X.param("next"))], [src("s", "lab")], ["verdicts", "support"]));
export const twice = (policyPin = PIN_POLICY) => program({
  params: [ONE.params[0]!, ONE.params[2]!, decl.param("next", "value", G_T)],
  slots: [ONE.slots[0]!],
  imports: [withPin(ONE.imports[0]!, PIN_POLICY, policyPin)],
  instructions: [ONE.ins[0]!, ONE.ins[1]!, RECHECK],
  outputs: [decl.out("before", V_T, opd("check", "verdicts")), decl.out("after", V_T, opd("recheck", "verdicts")), decl.out("support", W_T, opd("recheck", "support"))],
});
export const TWICE_PARAMS = [ONE.params[0]!, ONE.params[2]!, decl.param("next", "value", G_T)];
export const TWICE_IFACE = iface(TWICE_PARAMS, [ONE.slots[0]!], [port("before", V_T), port("after", V_T), port("support", W_T)]);
export const outer = (twicePin: string, selected: readonly string[] = ["before", "after"]) => program({
  params: TWICE_PARAMS,
  slots: [ONE.slots[0]!],
  imports: [imp("compare", twicePin, TWICE_IFACE)],
  instructions: [decl.ins("run", call("compare",
    [arg("report", "value", X.param("report")), arg("g", "value", X.param("g")), arg("next", "value", X.param("next"))],
    [src("lab", "lab")], selected))],
  outputs: [decl.out("decision", V_T, opd("run", "after"))],
});
export const GATE = clean(gate());
export const TWICE = clean(twice());
export const OUTER = clean(outer(sha(TWICE)));
export const GATE_FORK = clean(gate(PIN_FORK));
export const TWICE_FORK = clean(twice(PIN_FORK));
export const OUTER_FORK = clean(outer(sha(TWICE_FORK)));

// ---------------------------------------------------------------------------------------------
// A keyed table of pins: each lookup is logged and answers only what it lists

export interface Table {
  readonly entries: Map<string, readonly Uint8Array[]>;
  readonly log: string[];
  readonly lookup: (pin: Uint8Array) => readonly Uint8Array[];
}
/** Each item filed under its own SHA-256, plus any explicit [pin, items] pairs. */
export function table(items: readonly string[], extra: readonly (readonly [string, readonly string[]])[] = []): Table {
  const entries = new Map<string, Uint8Array[]>();
  const put = (pin: string, h: string) => {
    const list = entries.get(pin) ?? [];
    list.push(unhex(h));
    entries.set(pin, list);
  };
  for (const h of items) put(sha(h), h);
  for (const [pin, hs] of extra) for (const h of hs) put(pin, h);
  const log: string[] = [];
  return {
    entries,
    log,
    lookup: function (this: unknown, ...args: unknown[]) {
      if (this !== undefined || args.length !== 1) throw new Error("a lookup takes one pin and no receiver");
      const pin = hex(args[0] as Uint8Array);
      log.push(pin);
      return entries.get(pin) ?? [];
    },
  };
}

// ---------------------------------------------------------------------------------------------
// R at Withdraw, as in test/policy.test.ts

export const R_COORDS: Coords = { source: "52", revision: "01", boundary: "01" };
export const Q0 = clean(bodyQ("52", "01", o1));
export const Q1 = clean(proofQ("52", "01", o1));
// Read on first use, never at module load: a module that only imports this one reads no file.
let withdrawalFile: ReturnType<typeof withdrawalEvidence> | undefined;
const FILE = { get receipts() { return (withdrawalFile ??= withdrawalEvidence()).receipts; },
  get observations() { return (withdrawalFile ??= withdrawalEvidence()).observations; },
  get proofs() { return (withdrawalFile ??= withdrawalEvidence()).proofs; } };
export const receiptOf = (ob: Uint8Array) => FILE.receipts.get(hex(ob.subarray(ob.length - 33, ob.length - 1)))!;
export const H_O1 = clean(bodyResp([hr(o1, O1_SPEC)]));
export const P_O1 = clean(proofResp([pr(o1, O1_PROOF, K)]));
export const EMPTY_H = clean(bodyResp([]));
export const EMPTY_P = clean(proofResp([]));
export const PROOF_SET_T = ar("0d", rec(["key", REF_KEY_T], ["value", PROOF_T]));

export function withdrawStore(o: { withhold?: "body" | "proof" } = {}): Store {
  const s = store();
  for (const [q, resp] of [[Q0, H_O1], [Q1, P_O1]] as const) {
    const ob = FILE.observations.get(q)!;
    const z = receiptOf(ob);
    s.pins.set(q, () => [pinOf(K, J, sha(ob))]);
    s.held.set(sha(ob), () => ({ bodies: [ob], proofs: [FILE.proofs.get(sha(ob))!] }));
    s.held.set(sha(z), () => ({ bodies: [z], proofs: [FILE.proofs.get(sha(z))!] }));
    const withheld = (o.withhold === "body" && q === Q0) || (o.withhold === "proof" && q === Q1);
    s.answers.set(q, () => ({ response: withheld ? null : unhex(resp), candidates: [O1] }));
  }
  return s;
}
/** The callbacks of one strict use of q at R: pins, the answer, then J's observation and K's receipt. */
export function callsAt(q: string): Call[] {
  const ob = FILE.observations.get(q)!;
  return [
    { route: "R", kind: "pins", arg: q },
    { route: "R", kind: "answer", arg: q },
    { route: "R", kind: "lookup", arg: sha(ob) },
    { route: "R", kind: "lookup", arg: sha(receiptOf(ob)) },
  ];
}

// ---------------------------------------------------------------------------------------------
// §9's contradiction across a call: Body and Proof declare the policy's q and s alone

export const Q_PARAM = decl.param("q", "relation", I_T);
export const BODY_PROGRAM = clean(program({
  params: [Q_PARAM], slots: [decl.slot("s")],
  instructions: [decl.ins("h", I_.read("s", "body", opd("q")))],
  outputs: [decl.out("result", H_T, opd("h", "rows"))],
}));
export const PROOF_PROGRAM = clean(program({
  params: [Q_PARAM], slots: [decl.slot("s")],
  instructions: [decl.ins("p", I_.read("s", "proof", opd("q")))],
  outputs: [decl.out("result", PROOF_SET_T, opd("p", "rows"))],
}));
export const BODY_IFACE = iface([Q_PARAM], [decl.slot("s")], [port("result", H_T)]);
export const PROOF_IFACE = iface([Q_PARAM], [decl.slot("s")], [port("result", PROOF_SET_T)]);

// ---------------------------------------------------------------------------------------------
// Programs §2 Inspect and §3 Echo

const V_ = X.field(X.row, "value");
export const X_SPEC: BodySpec = { pointers: [["published", tg.bool(true), null]] };
export const XB = unhex(bodyHex(X_SPEC));
export const x = sha(XB);
export const MARKER = X.bin("and", X.bin("eq", X.field(V_, "role"), X.literal("02", tx("published"))), X.bin("eq", X.field(V_, "target"), X.literal("0a", tg.bool(true))));
export const INSPECT = clean(program({
  params: [decl.param("keys", "relation", I_T)],
  slots: [decl.slot("catalog")],
  instructions: [
    decl.ins("body", I_.read("catalog", "body", opd("keys"))),
    decl.ins("seen", I_.project(opd("body", "rows"), X.record(["ref", X.field(V_, "ref")]))),
    decl.ins("pointers", I_.read("catalog", "pointers", opd("seen", "rows"))),
    decl.ins("kept", I_.where(opd("pointers", "rows"), MARKER)),
    decl.ins("marks", I_.project(opd("kept", "rows"), X.record(["ref", X.field(V_, "ref")]))),
  ],
  outputs: [decl.out("present", I_T, opd("seen", "rows")), decl.out("marked", I_T, opd("marks", "rows"))],
}));
export const INSPECT_IFACE = iface([decl.param("keys", "relation", I_T)], [decl.slot("catalog")], [port("present", I_T), port("marked", I_T)]);
export const X_HEADERS = clean(bodyResp([hr(x, X_SPEC)]));
export const X_POINTERS = clean(response(REF_KEY_T, POINTER_T, [row(refKey(x), pointer(null, 0, x, "published", tg.bool(true)))]));
export interface Cat { readonly source: string; readonly revision: string }
export const catQ = (c: Cat, index: string, r: string) => clean(qHex(c.source, c.revision, "01", null, index, REF_KEY_T, refKey(r)));

export const ECHO = clean(program({
  params: [decl.param("first", "relation", I_T), decl.param("second", "relation", I_T)],
  outputs: [decl.out("kept", I_T, opd("first"))],
}));
export const ECHO_IFACE = iface([decl.param("first", "relation", I_T), decl.param("second", "relation", I_T)], [], [port("kept", I_T)]);

export { column, decl, H_T, I_, I_T, opd, OK_FIELD, OK_T, P_SPEC, program, PROGRAM_P, PROGRAM_Q, X, V_T, W_T, G_T, LAB, type Call, type ProgramSpec };
