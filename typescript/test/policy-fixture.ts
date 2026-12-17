// Hand fixtures for slice 3.39 (docs/alg2/3-39-policy.md): program items of chapter 11 §§1–3,
// the lab policy of chapter 21 §3, its typed arguments and results (05 §§1–3), and keyed routes
// for one indexed slot (3.24). Everything here is assembled by the hand encoder and signer of
// ./hand.ts or read from committed vector files; no witness code builds an expected value.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Column, StrictAnswer } from "../src/acquire.ts";
import type { Lookup, RosterEntry } from "../src/coverage.ts";
import { encodeRequest, isRequest } from "../src/request.ts";
import {
  ar, author, bs, clean, COVERAGE, HEADER_T, hex, J, K, NULL, OBSERVATION, observation, PROOF_T, proofRow, qHex, rec, receipt,
  REF_KEY_T, refKey, response, row, sha, tx, unhex, VECTORS, wrap, header, type BodySpec,
} from "./hand.ts";

// ---------------------------------------------------------------------------------------------
// Program syntax (11 §§1–3): one helper per array form, hex in and hex out.

export const t = tx;
export const X = {
  row: ar(tx("row")),
  field: (e: string, s: string | number) => ar(tx("field"), e, typeof s === "number" ? hdUint(s) : tx(s)),
  param: (n: string) => ar(tx("param"), tx(n)),
  local: (n: string) => ar(tx("local"), tx(n)),
  literal: (type: string, payload: string) => ar(tx("literal"), ar(type, payload)),
  record: (...fields: [string, string][]) => ar(tx("record"), ar(...fields.map(([n, e]) => ar(tx(n), e)))),
  tuple: (...items: string[]) => ar(tx("tuple"), ar(...items)),
  not: (e: string) => ar(tx("not"), e),
  bin: (tag: string, l: string, r: string) => ar(tx(tag), l, r),
  none: (type: string) => ar(tx("none"), type),
  some: (e: string) => ar(tx("some"), e),
  kase: (e: string, f: string, name: string, g: string) => ar(tx("case"), e, f, tx(name), g),
  if: (c: string, a: string, b: string) => ar(tx("if"), c, a, b),
};
function hdUint(n: number): string {
  return n < 24 ? n.toString(16).padStart(2, "0") : n < 256 ? "18" + n.toString(16).padStart(2, "0") : "19" + n.toString(16).padStart(4, "0");
}
/** A relation operand: [parameter] or [instruction, label]. */
export const opd = (...names: string[]) => ar(...names.map(tx));
export const I_ = {
  read: (slot: string, index: string, keys: string) => ar(tx("read"), tx(slot), tx(index), keys),
  where: (a: string, e: string) => ar(tx("where"), a, e),
  project: (a: string, e: string) => ar(tx("project"), a, e),
  match: (a: string, b: string, e: string, f: string, mode: string) => ar(tx("match"), a, b, e, f, tx(mode)),
};
export const decl = {
  param: (name: string, kind: string, type: string) => ar(tx(name), tx(kind), type),
  slot: (name: string, mode = "indexed") => ar(tx(name), tx(mode)),
  ins: (name: string, op: string) => ar(tx(name), op),
  out: (name: string, type: string, operand: string) => ar(tx(name), type, operand),
};
export interface ProgramSpec {
  readonly params?: readonly string[];
  readonly slots?: readonly string[];
  readonly imports?: readonly string[];
  readonly instructions?: readonly string[];
  readonly outputs: readonly string[];
}
export const program = (p: ProgramSpec) =>
  ar(tx("rhizomatic.program"), "02", tx("preview.1"), ar(...(p.params ?? [])), ar(...(p.slots ?? [])), ar(...(p.imports ?? [])),
    ar(...(p.instructions ?? [])), ar(...p.outputs));

// ---------------------------------------------------------------------------------------------
// §1 P and Q

export const OK_R = rec(["ok", "00"]);
export const OK_T = ar("0d", OK_R);
export const P_SPEC = (predicate: string): ProgramSpec => ({
  params: [decl.param("r", "relation", OK_T)],
  instructions: [decl.ins("f", I_.where(opd("r"), predicate))],
  outputs: [decl.out("keep", OK_T, opd("f", "rows"))],
});
export const OK_FIELD = X.field(X.row, "ok");
export const PROGRAM_P = program(P_SPEC(OK_FIELD));
export const PROGRAM_Q = program(P_SPEC(X.not(OK_FIELD)));

// ---------------------------------------------------------------------------------------------
// 21 §3 types, expressions and the policy

export const HEAD = "85" + tx("rhizomatic.value") + "02" + tx("preview.1");
export const standalone = (type: string, payload: string) => HEAD + type + payload;
export const U = rec(["account", "02"], ["lab", "05"], ["purpose", "02"], ["scope", "05"]);
export const R_T = rec(["edition", "05"], ["members", ar("0d", "07")], ["use", U]);
export const G_T = rec(["revision", "06"], ["roster", R_T]);
export const I_T = ar("0d", rec(["ref", "06"]));
export const Q_T = rec(["ref", "06"], ["use", U]);
export const V_T = ar("0d", rec(["question", Q_T], ["verdict", "00"]));
export const W_T = ar("0d", rec(["question", Q_T], ["verdict", "00"], ["witness", "06"]));
/** The entire type of h.rows: Set({key {ref Ref}, value Header}). */
export const H_T = ar("0d", rec(["key", REF_KEY_T], ["value", HEADER_T]));

const A = X.field(X.row, "value");
export const F = X.field(A, "ref");
export const KX = X.field(A, "author");
export const S = X.field(A, "signer");
const B = X.param("g");
const T = X.field(B, "roster");
const XQ = X.record(["ref", F], ["use", X.field(T, "use")]);
export const M_PREDICATE = X.bin("member", KX, X.field(T, "members"));

export interface PolicyOptions {
  readonly predicate?: string;
  /** Insert "again" after h and append asked, headers and copy (program bytes §7). */
  readonly extended?: boolean;
  /** Declare p before h. */
  readonly swapped?: boolean;
  /** Append an instruction after d and make d read its rows. */
  readonly forward?: boolean;
}
export function policy(o: PolicyOptions = {}): string {
  const h = decl.ins("h", I_.read("s", "body", opd("q")));
  const p = decl.ins("p", I_.read("s", "proof", opd("q")));
  const again = decl.ins("again", I_.read("s", "body", opd("q")));
  const reads = o.swapped ? [p, h] : o.extended ? [h, again, p] : [h, p];
  const d = decl.ins("d", I_.project(o.forward ? opd("z", "rows") : opd("w", "rows"),
    X.record(["question", X.field(X.row, "question")], ["verdict", X.field(X.row, "verdict")])));
  const instructions = [
    ...reads,
    decl.ins("v", I_.match(opd("h", "rows"), opd("p", "rows"), X.tuple(F, KX), X.tuple(F, S), "present")),
    decl.ins("m", I_.where(opd("v", "rows"), o.predicate ?? M_PREDICATE)),
    decl.ins("w", I_.project(opd("m", "rows"), X.record(["question", XQ], ["verdict", X.literal("00", "f5")], ["witness", X.field(B, "revision")]))),
    d,
    ...(o.forward ? [decl.ins("z", I_.project(opd("w", "rows"), X.row))] : []),
  ];
  const outputs = [decl.out("verdicts", V_T, opd("d", "rows")), decl.out("support", W_T, opd("w", "rows"))];
  if (o.extended) outputs.push(decl.out("asked", I_T, opd("q")), decl.out("headers", H_T, opd("h", "rows")), decl.out("copy", H_T, opd("again", "rows")));
  return program({
    params: [decl.param("q", "relation", I_T), decl.param("g", "value", G_T)],
    slots: [decl.slot("s")],
    instructions,
    outputs,
  });
}

export const LAB = (name: string) => new Uint8Array(readFileSync(new URL(`lab/${name}`, VECTORS)));

// ---------------------------------------------------------------------------------------------
// Arguments (lab authority §1)

export const DID = "did:web:lab.example.com";
export const useP = (scope = "75", account = DID) => ar(tx(account), bs("4c"), tx("report"), bs(scope));
export const rosterPayload = (edition: string, members: readonly string[], use = useP()) => ar(bs(edition), ar(...members.map(bs)), use);
export const rosterValue = (edition: string, members: readonly string[]) => standalone(R_T, rosterPayload(edition, members));
export const gValue = (revision: string, edition: string, members: readonly string[]) =>
  standalone(G_T, ar(bs(revision), rosterPayload(edition, members)));
export const qValue = (refs: readonly string[]) => standalone(I_T, ar(...refs.slice().sort().map((r) => ar(bs(r)))));
/** x = (ref, use) of chapter 21's V and W. */
export const question = (ref: string) => ar(bs(ref), useP());
export const verdicts = (refs: readonly string[]) => standalone(V_T, ar(...refs.slice().sort().map((r) => ar(question(r), "f5"))));
export const support = (refs: readonly string[], revision: string) =>
  standalone(W_T, ar(...refs.slice().sort().map((r) => ar(question(r), "f5", bs(revision)))));

// ---------------------------------------------------------------------------------------------
// Keyed routes, as in test/sequence.test.ts: each callback accepts exactly the listed inputs.

type Held = { readonly bodies: readonly Uint8Array[]; readonly proofs: readonly Uint8Array[] } | null;
export interface Store {
  readonly pins: Map<string, () => unknown>;
  readonly held: Map<string, () => Held>;
  readonly answers: Map<string, () => unknown>;
}
export const store = (): Store => ({ pins: new Map(), held: new Map(), answers: new Map() });
export interface Call { readonly route: string; readonly kind: "pins" | "lookup" | "answer"; readonly arg: string }

function plain(self: unknown, args: unknown[]): void {
  assert.equal(self, undefined, "called with a receiver");
  assert.equal(args.length, 1, "exactly one argument");
}

export interface Coords { readonly source: string; readonly revision: string; readonly boundary: string }

/** A column whose functions accept only what its store lists. `armed` makes every call throw. */
export function column(name: string, c: Coords, s: Store, log: Call[], armed = false): Column {
  const guard = () => {
    if (armed) throw new Error(`armed route ${name} was called`);
  };
  return {
    name,
    source: unhex(c.source),
    revision: unhex(c.revision),
    boundary: unhex(c.boundary),
    cutoffs: [],
    pins: function (this: unknown, ...args: unknown[]) {
      guard();
      plain(this, args);
      assert.ok(isRequest(args[0]));
      const k = hex(encodeRequest(args[0]));
      log.push({ route: name, kind: "pins", arg: k });
      const f = s.pins.get(k);
      if (f === undefined) throw new Error(`unlisted q at ${name}'s pins`);
      return f() as readonly RosterEntry[];
    },
    lookup: function (this: unknown, ...args: unknown[]) {
      guard();
      plain(this, args);
      const ref = args[0] as Uint8Array;
      const k = hex(ref);
      log.push({ route: name, kind: "lookup", arg: k });
      const f = s.held.get(k);
      if (f === undefined) throw new Error(`unlisted Ref at ${name}'s lookup`);
      const h = f();
      return h === null ? null : { bodies: h.bodies, proofs: h.proofs };
    } as Lookup,
    answer: function (this: unknown, ...args: unknown[]) {
      guard();
      plain(this, args);
      assert.ok(isRequest(args[0]));
      const k = hex(encodeRequest(args[0]));
      log.push({ route: name, kind: "answer", arg: k });
      const f = s.answers.get(k);
      if (f === undefined) throw new Error(`unlisted q at ${name}'s answers`);
      return f() as StrictAnswer;
    },
  };
}

export const pinOf = (issuer: string, observer: string, obs: string): RosterEntry =>
  ({ issuer: unhex(issuer), pin: { observer: unhex(observer), observation: unhex(obs) } });

/** Handoff §4 shape: K's receipt and J's observation of it, freshly signed; the pin is the observation's Ref. */
export function stipulated(q: string, resp: string | null) {
  const z = wrap(K, COVERAGE, receipt(q, "01", resp === null ? null : sha(resp)));
  const o = wrap(J, OBSERVATION, observation(q, K, "01", [sha(z)]));
  return { z, o, pin: sha(o) };
}

/**
 * List q in a store with fresh stipulated coverage of `committed` and the given strict answer.
 * `answered` is what the answer function returns as response: the committed one unless withheld.
 */
export function offer(s: Store, q: string, committed: string, candidates: readonly Uint8Array[], answered: string | null = committed) {
  const ev = stipulated(q, committed);
  s.pins.set(clean(q), () => [pinOf(K, J, ev.pin)]);
  s.held.set(sha(ev.o), () => ({ bodies: [ev.o], proofs: [author(ev.o)] }));
  s.held.set(sha(ev.z), () => ({ bodies: [ev.z], proofs: [author(ev.z)] }));
  s.answers.set(clean(q), () => ({ response: answered === null ? null : unhex(answered), candidates }));
}

// Row helpers for strict responses.
export const hr = (r: string, spec: BodySpec) => row(refKey(r), header(r, spec));
export const pr = (r: string, proof: string, signer: string) => row(refKey(r), proofRow(proof, r, signer));
/** Rows sorted by their encodings. Every caller passes rows of one fixed layout, where octet order is the typed order. */
export const sorted = (rows: readonly string[]) => rows.map(clean).sort();
export const bodyResp = (rows: readonly string[]) => response(REF_KEY_T, HEADER_T, sorted(rows));
export const proofResp = (rows: readonly string[]) => response(REF_KEY_T, PROOF_T, sorted(rows));
export const bodyQ = (source: string, rev: string, ref: string) => qHex(source, rev, "01", null, "body", REF_KEY_T, refKey(ref));
export const proofQ = (source: string, rev: string, ref: string) => qHex(source, rev, "01", null, "proof", REF_KEY_T, refKey(ref));

export { NULL };
