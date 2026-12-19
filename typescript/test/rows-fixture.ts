// Hand fixtures for slice 3.48 (docs/alg2/3-48-program-grants.md), evidence 3: discovery §19 as a
// pinned program. The bodies, holdings, stores and keyed routes are the hand fixtures of
// ./earlier-rows.test.ts (slice 3.37), copied here so that the program tests can share them: §8's
// two roles and two paths, §16's L, R and E and handoff §4's stipulated evidence. No witness code
// builds an expected value.

import assert from "node:assert/strict";
import type { Column, StrictAnswer } from "../src/acquire.ts";
import type { Lookup, RosterEntry } from "../src/coverage.ts";
import { encodeRequest, isRequest } from "../src/request.ts";
import {
  ar, author, bodyHex, bs, clean, COVERAGE, header, HEADER_T, hex, INCOMING_T, J, K, observation, OBSERVATION, pointer, POINTER_T,
  PROOF_T, proofRow, qHex, rec, receipt, REF_KEY_T, refKey, response, row, SEED_J, SEED_K, sha, signBy, tg, tx, unhex, wrap,
  type BodySpec,
} from "./hand.ts";

export { ar, bs, clean, hex, J, K, sha, tx, unhex, tg, bodyHex };

export const HEAD = "85" + tx("rhizomatic.value") + "02" + tx("preview.1");
export const setT = (t: string) => ar("0d", t);
export const SURVIVORS_T = setT(rec(["ref", "06"]));
export const CAUSES_T = setT(rec(["disputes", setT("06")], ["suppressors", setT("06")], ["target", "06"]));
export const DECISIONS_T = setT(rec(["disposition", "02"], ["effective", "00"], ["source", "06"], ["target", "06"]));
export const survivorsHex = (refs: string[]) => clean(HEAD + SURVIVORS_T + ar(...refs.map((r) => ar(bs(r)))));
export const causesHex = (rows: [string, string[], string[]][]) =>
  clean(HEAD + CAUSES_T + ar(...rows.map(([t, s, d]) => ar(ar(...d.map(bs)), ar(...s.map(bs)), bs(t)))));
export const decisionsHex = (rows: [string, string, string, boolean][]) =>
  clean(HEAD + DECISIONS_T + ar(...rows.map(([s, t, d, e]) => ar(tx(d), e ? "f5" : "f4", bs(s), bs(t)))));
// §8's two roles and two paths: five bodies by K with absent times.

export const SPEC: Record<string, BodySpec> = {};
SPEC.f = { pointers: [["finding", tg.text("result"), null]] };
export const f = sha(unhex(bodyHex(SPEC.f)));
SPEC.a = { pointers: [["uses", tg.ref(f), null], ["uses", tg.ref(f), null], ["quotes", tg.ref(f), "c"], ["uses", tg.occ(f, 0), null]] };
export const a = sha(unhex(bodyHex(SPEC.a)));
SPEC.b = { pointers: [["quotes", tg.ref(f), null]] };
export const b = sha(unhex(bodyHex(SPEC.b)));
SPEC.c = { pointers: [["uses", tg.ref(a), null], ["uses", tg.ref(b), null]] };
export const c = sha(unhex(bodyHex(SPEC.c)));
SPEC.d = { pointers: [["uses", tg.ref(c), null]] };
export const d = sha(unhex(bodyHex(SPEC.d)));
export const REF: Record<string, string> = { f, a, b, c, d };
/** The seven grants in typed order (f < b < d < a < c). */
export const G_ROWS: [string, string[], string][] = [[f, [K], d], [b, [J], f], [a, [J], f], [a, [J, K], f], [a, [K], f], [c, [J], b], [c, [K], a]];
export const BODY: Record<string, Uint8Array> = Object.fromEntries(Object.entries(SPEC).map(([k, v]) => [k, unhex(bodyHex(v))]));
export const nameOf = (h: string) => Object.entries(REF).find(([, v]) => v === h)?.[0] ?? h;
export const SIG = (key: "J" | "K", letter: string) => clean(signBy(key === "K" ? SEED_K : SEED_J, BODY[letter]!));

export const RT = INCOMING_T.rt;
export const roleKey = (role: string, t: string) => ar(tx(role), tg.ref(t));
export const NEG_EMPTY = response(RT, POINTER_T, []);
export const BODY_MISS = response(REF_KEY_T, HEADER_T, []);
export const PROOF_MISS = response(REF_KEY_T, PROOF_T, []);
export const PTR_MISS = response(REF_KEY_T, POINTER_T, []);

export interface Holdings {
  readonly source: string;
  readonly rev: string;
  readonly boundary: string;
  readonly holds: readonly string[];
  readonly signs: Readonly<Record<string, readonly ("J" | "K")[]>>;
}
/** §16: L has a,c and K on a and c; R has a,b,d, J and K on a, K on b and d; E has f,b,d. */
export const L0: Holdings = { source: "4c", rev: "01", boundary: "01", holds: ["a", "c"], signs: { a: ["K"], c: ["K"] } };
export const R0: Holdings = { source: "52", rev: "01", boundary: "01", holds: ["a", "b", "d"], signs: { a: ["J", "K"], b: ["K"], d: ["K"] } };
export const E0: Holdings = { source: "45", rev: "01", boundary: "01", holds: ["f", "b", "d"], signs: {} };

export const qOf = (h: Holdings, index: string, keyT: string, key: string) => clean(qHex(h.source, h.rev, h.boundary, null, index, keyT, key, []));
export const qIn = (h: Holdings, role: string, t: string) => qOf(h, "incoming", RT, roleKey(role, t));
export const qBody = (h: Holdings, r: string) => qOf(h, "body", REF_KEY_T, refKey(r));
export const qProof = (h: Holdings, r: string) => qOf(h, "proof", REF_KEY_T, refKey(r));
export const qPtr = (h: Holdings, r: string) => qOf(h, "pointers", REF_KEY_T, refKey(r));

/** 05 order of two Pointers of one body: context None first, then context Text, then position. */
export const pointerOrder = (x: { pos: number; ctx: string | null }, y: { pos: number; ctx: string | null }) =>
  (x.ctx === null) !== (y.ctx === null) ? (x.ctx === null ? -1 : 1)
    : (x.ctx ?? "") !== (y.ctx ?? "") ? ((x.ctx ?? "") < (y.ctx ?? "") ? -1 : 1) : x.pos - y.pos;

/** The incoming answer at (role, Ref(t)) by 04 §2: every pointer of a held body with that role and target, in Pointer order. */
export function incomingAt(h: Holdings, role: string, t: string) {
  const hits: { ref: string; pos: number; ctx: string | null; body: Uint8Array }[] = [];
  for (const k of h.holds) {
    SPEC[k]!.pointers.forEach(([r, tgt, ctx], pos) => {
      if (r === role && clean(tgt) === clean(tg.ref(t))) hits.push({ ref: REF[k]!, pos, ctx, body: BODY[k]! });
    });
  }
  hits.sort((x, y) => pointerOrder(x, y) || (x.ref < y.ref ? -1 : 1));
  const bodies: Uint8Array[] = [];
  for (const x of hits) if (!bodies.includes(x.body)) bodies.push(x.body);
  return { resp: response(RT, POINTER_T, hits.map((x) => row(roleKey(role, t), pointer(x.ctx, x.pos, x.ref, role, tg.ref(t))))), bodies };
}
export function bodyAt(h: Holdings, letter: string) {
  const r = REF[letter]!;
  return h.holds.includes(letter)
    ? { resp: response(REF_KEY_T, HEADER_T, [row(refKey(r), header(r, SPEC[letter]!))]), bodies: [BODY[letter]!] }
    : { resp: BODY_MISS, bodies: [] as Uint8Array[] };
}
export function proofAt(h: Holdings, letter: string) {
  const r = REF[letter]!;
  const keys = [...(h.signs[letter] ?? [])].sort();
  if (keys.length === 0) return { resp: PROOF_MISS, bodies: [] as Uint8Array[] };
  return { resp: response(REF_KEY_T, PROOF_T, keys.map((k) => row(refKey(r), proofRow(SIG(k, letter), r, k === "K" ? K : J)))), bodies: [BODY[letter]!] };
}
export function pointersAt(h: Holdings, letter: string) {
  const r = REF[letter]!;
  if (!h.holds.includes(letter)) return { resp: PTR_MISS, bodies: [] as Uint8Array[] };
  const rows = SPEC[letter]!.pointers.map(([role, tgt, ctx], pos) => ({ role, tgt, ctx, pos })).sort(pointerOrder)
    .map((x) => row(refKey(r), pointer(x.ctx, x.pos, r, x.role, x.tgt)));
  return { resp: response(REF_KEY_T, POINTER_T, rows), bodies: [BODY[letter]!] };
}
/** Handoff §4: K's receipt [q, qual, digest] and J's observation [q, K, token, [Z]]; the pin is the observation's Ref. */
export function stipulated(q: string, resp: string | null, token = "01", qual = "01") {
  const z = wrap(K, COVERAGE, receipt(q, qual, resp === null ? null : sha(resp)));
  const o = wrap(J, OBSERVATION, observation(q, K, token, [sha(z)]));
  return { z, o, pin: sha(o) };
}

// ---------------------------------------------------------------------------------------------
// Keyed routes

export const GUARD = 700;
export type Held = { readonly bodies: readonly Uint8Array[]; readonly proofs: readonly Uint8Array[] };
export interface Store {
  readonly pins: Map<string, () => unknown>;
  readonly held: Map<string, () => Held>;
  readonly answers: Map<string, () => unknown>;
}
export interface Call { readonly route: string; readonly kind: "pins" | "lookup" | "answer"; readonly arg: string }

export function offer(s: Store, q: string, ev: { o: Uint8Array; z: Uint8Array; pin: string }, resp: string | null, candidates: readonly Uint8Array[] = []) {
  s.pins.set(clean(q), () => [{ issuer: unhex(K), pin: { observer: unhex(J), observation: unhex(ev.pin) } }]);
  s.held.set(sha(ev.o), () => ({ bodies: [ev.o], proofs: [author(ev.o)] }));
  s.held.set(sha(ev.z), () => ({ bodies: [ev.z], proofs: [author(ev.z)] }));
  s.answers.set(clean(q), () => ({ response: resp === null ? null : unhex(resp), candidates: [...candidates] }));
}
export const offerFresh = (s: Store, q: string, resp: string, candidates: readonly Uint8Array[] = [], token = "01", qual = "01") =>
  offer(s, q, stipulated(q, resp, token, qual), resp, candidates);
/** A withheld response keeps its original commitment; its candidates stay. */
export const withhold = (s: Store, q: string, original: string, candidates: readonly Uint8Array[] = []) =>
  offer(s, q, stipulated(q, original), null, candidates);

export const LETTERS = ["f", "a", "b", "c", "d"];
export function storeOf(h: Holdings): Store {
  const s: Store = { pins: new Map(), held: new Map(), answers: new Map() };
  for (const t of LETTERS) {
    for (const role of ["quotes", "uses"]) {
      const x = incomingAt(h, role, REF[t]!);
      offerFresh(s, qIn(h, role, REF[t]!), x.resp, x.bodies);
    }
    const y = bodyAt(h, t);
    offerFresh(s, qBody(h, REF[t]!), y.resp, y.bodies);
    const z = proofAt(h, t);
    offerFresh(s, qProof(h, REF[t]!), z.resp, z.bodies);
    const p = pointersAt(h, t);
    offerFresh(s, qPtr(h, REF[t]!), p.resp, p.bodies);
  }
  return s;
}

export function plain(self: unknown, args: unknown[]): void {
  assert.equal(self, undefined, "called with a receiver");
  assert.equal(args.length, 1, "exactly one argument");
}

/** A column whose three functions accept only the inputs listed in its store; `armed.on` makes every call throw. */
export function column(name: string, h: Holdings, s: Store, log: Call[], armed: { on: boolean }): Column {
  const check = () => {
    if (armed.on) throw new Error("a callback ran during inspection");
    if (log.length >= GUARD) throw new Error("the callback guard stopped a traversal");
  };
  return {
    name, source: unhex(h.source), revision: unhex(h.rev), boundary: unhex(h.boundary), cutoffs: [],
    pins: function (this: unknown, ...args: unknown[]) {
      plain(this, args);
      check();
      const q = args[0];
      assert.ok(isRequest(q), "a checked Request");
      const k = hex(encodeRequest(q));
      log.push({ route: name, kind: "pins", arg: k });
      const fn = s.pins.get(k);
      if (fn === undefined) throw new Error(`unlisted q at ${name}'s pins`);
      return fn() as readonly RosterEntry[];
    },
    lookup: function (this: unknown, ...args: unknown[]) {
      plain(this, args);
      check();
      const ref = args[0];
      assert.ok(ref instanceof Uint8Array && ref.length === 32);
      const k = hex(ref);
      log.push({ route: name, kind: "lookup", arg: k });
      const fn = s.held.get(k);
      if (fn === undefined) throw new Error(`unlisted Ref at ${name}'s lookup`);
      const x = fn();
      return { bodies: x.bodies, proofs: x.proofs };
    } as Lookup,
    answer: function (this: unknown, ...args: unknown[]) {
      plain(this, args);
      check();
      const q = args[0];
      assert.ok(isRequest(q));
      const k = hex(encodeRequest(q));
      log.push({ route: name, kind: "answer", arg: k });
      const fn = s.answers.get(k);
      if (fn === undefined) throw new Error(`unlisted q at ${name}'s answers`);
      return fn() as StrictAnswer;
    },
  };
}

export type Vary = (s: Record<string, Store>) => void;
export const both = (...vs: Vary[]): Vary => (s) => { for (const v of vs) v(s); };
/** The §16 binding: columns in array order L, R, E; S = L,R; H = E,L; P = R,L. Each component's own store. */
export interface Lab {
  readonly log: Call[];
  readonly armed: { on: boolean };
  readonly columns: Column[];
  readonly S: number[];
  readonly H: number[];
  readonly P: number[];
}
export function lab(o: { vary?: Vary; S?: number[] } = {}): Lab {
  const log: Call[] = [];
  const armed = { on: false };
  const hold: Record<string, Holdings> = { L: L0, R: R0, E: E0 };
  const stores: Record<string, Store> = {};
  for (const n of ["L", "R", "E"]) stores[n] = storeOf(hold[n]!);
  o.vary?.(stores);
  const columns = ["L", "R", "E"].map((n) => column(n, hold[n]!, stores[n]!, log, armed));
  return { log, armed, columns, S: o.S ?? [0, 1], H: [2, 0], P: [1, 0] };
}

/** The 3.37 failure fixtures of discovery §19's missing-answer table. */
export const NOTE1 = unhex(bodyHex({ pointers: [["note", tg.text("one"), null]] }));
export const NOTE2 = unhex(bodyHex({ pointers: [["note", tg.text("two"), null]] }));
/** Only R's incoming quotes request at a supplies both notes as unused candidates beside its committed empty answer. */
export const notesAtA: Vary = (s) => offer(s.R!, qIn(R0, "quotes", a), stipulated(qIn(R0, "quotes", a), NEG_EMPTY), NEG_EMPTY, [NOTE1, NOTE2]);
export const withheldLQ: Vary = (s) => withhold(s.L!, qIn(L0, "quotes", f), incomingAt(L0, "quotes", f).resp, incomingAt(L0, "quotes", f).bodies);
export const withheldLP: Vary = (s) => withhold(s.L!, qProof(L0, a), proofAt(L0, "a").resp, proofAt(L0, "a").bodies);
export const qualLP: Vary = (s) => offerFresh(s.L!, qProof(L0, a), proofAt(L0, "a").resp, proofAt(L0, "a").bodies, "02", "02");
export const visitedAt = (log: Call[], letter: string) =>
  log.some((x) => [L0, R0].flatMap((h) => ["quotes", "uses"].map((role) => qIn(h, role, REF[letter]!))).includes(x.arg));
export const proofAsked = (log: Call[]) => LETTERS.some((v) => log.some((x) => x.arg === qProof(L0, REF[v]!) || x.arg === qProof(R0, REF[v]!)));
