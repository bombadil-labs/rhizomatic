// Hand fixtures of discovery §18 for slice 3.45 (docs/alg2/3-45-shared-evidence.md), transcribed
// from the hand fixture of test/acquire-pointers.test.ts (slice 3.36) without change: §8's two
// roles and paths, the §16 holdings L, R and E, their keyed stores with pointers answers, and the
// §16 and §18 rules. Everything is assembled by the hand encoder and signer of ./hand.ts; no witness
// code builds an expected value.

import assert from "node:assert/strict";
import type { Column, StrictAnswer } from "../src/acquire.ts";
import type { Lookup, RosterEntry } from "../src/coverage.ts";
import { correctEndpoints, isCorrection, type Correction, type CorrectionResult } from "../src/correct.ts";
import { DemandsWork } from "../src/demands.ts";
import { encodeRequest, isRequest } from "../src/request.ts";
import {
  bindRule, checkRule, encodeValue, makeValue, ValueWork,
  type BoundRule, type CheckedRule, type ParameterDeclaration, type Value, type ValueInput, type ValueType,
} from "../src/value.ts";
import {
  ar, author, bodyHex, bs, clean, COVERAGE, header, HEADER_T, hex, INCOMING_T, J, K, observation, OBSERVATION, pointer,
  POINTER_T, PROOF_T, proofRow, qHex, rec, receipt, REF_KEY_T, refKey, response, row, SEED_J, SEED_K, sha, signBy, tg, tx, unhex,
  wrap, type BodySpec,
} from "./hand.ts";

// ---------------------------------------------------------------------------------------------
// Hand encodings (05 §§1–3)

const HEAD = "85" + tx("rhizomatic.value") + "02" + tx("preview.1");
const setT = (t: string) => ar("0d", t);
const SURVIVORS_T = setT(rec(["ref", "06"]));
const CAUSES_T = setT(rec(["disputes", setT("06")], ["suppressors", setT("06")], ["target", "06"]));
const DECISIONS_T = setT(rec(["disposition", "02"], ["effective", "00"], ["source", "06"], ["target", "06"]));
const survivorsHex = (refs: string[]) => clean(HEAD + SURVIVORS_T + ar(...refs.map((r) => ar(bs(r)))));
/** [target, suppressors, disputes] in row order, each set already in Ref order. */
const causesHex = (rows: [string, string[], string[]][]) =>
  clean(HEAD + CAUSES_T + ar(...rows.map(([t, s, d]) => ar(ar(...d.map(bs)), ar(...s.map(bs)), bs(t)))));
/** [source, target, disposition, effective] in row order. */
const decisionsHex = (rows: [string, string, string, boolean][]) =>
  clean(HEAD + DECISIONS_T + ar(...rows.map(([s, t, d, e]) => ar(tx(d), e ? "f5" : "f4", bs(s), bs(t)))));
const bytesOf = (v: Value) => hex(encodeValue(v).bytes);

// ---------------------------------------------------------------------------------------------
// §8's two roles and two paths: five bodies by K with absent times.

const SPEC: Record<string, BodySpec> = {};
SPEC.f = { pointers: [["finding", tg.text("result"), null]] };
const f = sha(unhex(bodyHex(SPEC.f)));
SPEC.a = { pointers: [["uses", tg.ref(f), null], ["uses", tg.ref(f), null], ["quotes", tg.ref(f), "c"], ["uses", tg.occ(f, 0), null]] };
const a = sha(unhex(bodyHex(SPEC.a)));
SPEC.b = { pointers: [["quotes", tg.ref(f), null]] };
const b = sha(unhex(bodyHex(SPEC.b)));
SPEC.c = { pointers: [["uses", tg.ref(a), null], ["uses", tg.ref(b), null]] };
const c = sha(unhex(bodyHex(SPEC.c)));
SPEC.d = { pointers: [["uses", tg.ref(c), null]] };
const d = sha(unhex(bodyHex(SPEC.d)));
const REF: Record<string, string> = { f, a, b, c, d };
const BODY: Record<string, Uint8Array> = Object.fromEntries(Object.entries(SPEC).map(([k, v]) => [k, unhex(bodyHex(v))]));
const nameOf = (h: string) => Object.entries(REF).find(([, v]) => v === h)?.[0] ?? h;
/** Deterministic chapter 03 signatures by K and J on each body. */
const SIG = (key: "J" | "K", letter: string) => clean(signBy(key === "K" ? SEED_K : SEED_J, BODY[letter]!));

const RT = INCOMING_T.rt;
const roleKey = (role: string, t: string) => ar(tx(role), tg.ref(t));
const NEG_EMPTY = response(RT, POINTER_T, []);
const BODY_MISS = response(REF_KEY_T, HEADER_T, []);
const PROOF_MISS = response(REF_KEY_T, PROOF_T, []);
const PTR_MISS = response(REF_KEY_T, POINTER_T, []);

/** One component: its ASCII source, revision, boundary, the bodies it holds and the proofs it holds by letter. */
interface Holdings {
  readonly source: string;
  readonly rev: string;
  readonly boundary: string;
  readonly cutoffs?: readonly (readonly [number, bigint, boolean])[];
  readonly holds: readonly string[];
  readonly signs: Readonly<Record<string, readonly ("J" | "K")[]>>;
}
/** §16: L has a,c and K on a and c; R has a,b,d, J and K on a, K on b and d; E has f,b,d. */
const L0: Holdings = { source: "4c", rev: "01", boundary: "01", holds: ["a", "c"], signs: { a: ["K"], c: ["K"] } };
const R0: Holdings = { source: "52", rev: "01", boundary: "01", holds: ["a", "b", "d"], signs: { a: ["J", "K"], b: ["K"], d: ["K"] } };
const E0: Holdings = { source: "45", rev: "01", boundary: "01", holds: ["f", "b", "d"], signs: {} };

const at0 = null;
const qOf = (h: Holdings, index: string, keyT: string, key: string, at: bigint | null = at0) =>
  clean(qHex(h.source, h.rev, h.boundary, at, index, keyT, key, h.cutoffs ?? []));
const qIn = (h: Holdings, role: string, t: string, at: bigint | null = at0) => qOf(h, "incoming", RT, roleKey(role, t), at);
const qBody = (h: Holdings, r: string, at: bigint | null = at0) => qOf(h, "body", REF_KEY_T, refKey(r), at);
const qProof = (h: Holdings, r: string, at: bigint | null = at0) => qOf(h, "proof", REF_KEY_T, refKey(r), at);
const qPtr = (h: Holdings, r: string, at: bigint | null = at0) => qOf(h, "pointers", REF_KEY_T, refKey(r), at);

/** 05 order of two Pointers of one body: context None first, then context Text, then position. */
const pointerOrder = (x: { pos: number; ctx: string | null }, y: { pos: number; ctx: string | null }) =>
  (x.ctx === null) !== (y.ctx === null) ? (x.ctx === null ? -1 : 1)
    : (x.ctx ?? "") !== (y.ctx ?? "") ? ((x.ctx ?? "") < (y.ctx ?? "") ? -1 : 1) : x.pos - y.pos;

/** The incoming answer at (role, Ref(t)) by 04 §2: every pointer of a held body with that role and target, in Pointer order. */
function incomingAt(h: Holdings, role: string, t: string) {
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
/** The body answer at r: one Header row with the body as candidate, or the empty answer. */
function bodyAt(h: Holdings, letter: string) {
  const r = REF[letter]!;
  return h.holds.includes(letter)
    ? { resp: response(REF_KEY_T, HEADER_T, [row(refKey(r), header(r, SPEC[letter]!))]), bodies: [BODY[letter]!] }
    : { resp: BODY_MISS, bodies: [] as Uint8Array[] };
}
/** The proof answer at r: J's proof before K's (03 §1 key order inside the Bytes), the body once. */
function proofAt(h: Holdings, letter: string) {
  const r = REF[letter]!;
  const keys = [...(h.signs[letter] ?? [])].sort();
  if (keys.length === 0) return { resp: PROOF_MISS, bodies: [] as Uint8Array[] };
  return { resp: response(REF_KEY_T, PROOF_T, keys.map((k) => row(refKey(r), proofRow(SIG(k, letter), r, k === "K" ? K : J)))), bodies: [BODY[letter]!] };
}
/**
 * §18: the pointers answer at n holds every position of n's body in 05 Pointer order, each row with
 * the attached key {ref n}, and the body once; an explicit empty answer when the component lacks n.
 * `only` keeps the listed authored positions, for the omission cases.
 */
function pointersRows(letter: string, only?: readonly number[]) {
  const r = REF[letter]!;
  return SPEC[letter]!.pointers.map(([role, tgt, ctx], pos) => ({ role, tgt, ctx, pos }))
    .filter((x) => only === undefined || only.includes(x.pos)).sort(pointerOrder)
    .map((x) => row(refKey(r), pointer(x.ctx, x.pos, r, x.role, x.tgt)));
}
function pointersAt(h: Holdings, letter: string) {
  return h.holds.includes(letter)
    ? { resp: response(REF_KEY_T, POINTER_T, pointersRows(letter)), bodies: [BODY[letter]!] }
    : { resp: PTR_MISS, bodies: [] as Uint8Array[] };
}

/** Handoff §4: K's receipt [q, qual, digest] and J's observation [q, K, token, [Z]]; the pin is the observation's Ref. */
function stipulated(q: string, resp: string | null, token = "01", qual = "01") {
  const z = wrap(K, COVERAGE, receipt(q, qual, resp === null ? null : sha(resp)));
  const o = wrap(J, OBSERVATION, observation(q, K, token, [sha(z)]));
  return { z, o, pin: sha(o) };
}
/** The delivered octets of one demand: q, both evidence bodies, their proofs, the response and candidates. */
function delivered(q: string, resp: string, candidates: readonly Uint8Array[], token = "01") {
  const st = stipulated(q, resp, token);
  return unhex(q).length + st.o.length + author(st.o).length + st.z.length + author(st.z).length + unhex(resp).length +
    candidates.reduce((x, y) => x + y.length, 0);
}

// ---------------------------------------------------------------------------------------------
// Keyed routes

const GUARD = 700;
type Held = { readonly bodies: readonly Uint8Array[]; readonly proofs: readonly Uint8Array[] };
interface Store {
  readonly pins: Map<string, () => unknown>;
  readonly held: Map<string, () => Held>;
  readonly answers: Map<string, () => unknown>;
}
interface Call { readonly route: string; readonly kind: "pins" | "lookup" | "answer"; readonly arg: string }

/** List q's evidence in a store: the pin, both evidence bodies with their proofs and the strict answer. */
function offer(s: Store, q: string, ev: { o: Uint8Array; z: Uint8Array; pin: string }, resp: string | null, candidates: readonly Uint8Array[] = [],
  proofs: { o?: Uint8Array[]; z?: Uint8Array[] } = {}) {
  s.pins.set(clean(q), () => [{ issuer: unhex(K), pin: { observer: unhex(J), observation: unhex(ev.pin) } }]);
  s.held.set(sha(ev.o), () => ({ bodies: [ev.o], proofs: proofs.o ?? [author(ev.o)] }));
  s.held.set(sha(ev.z), () => ({ bodies: [ev.z], proofs: proofs.z ?? [author(ev.z)] }));
  s.answers.set(clean(q), () => ({ response: resp === null ? null : unhex(resp), candidates: [...candidates] }));
}
const offerFresh = (s: Store, q: string, resp: string, candidates: readonly Uint8Array[] = [], token = "01", qual = "01") =>
  offer(s, q, stipulated(q, resp, token, qual), resp, candidates);
/** A withheld response keeps its original commitment; its candidates stay. */
const withhold = (s: Store, q: string, original: string, candidates: readonly Uint8Array[] = []) =>
  offer(s, q, stipulated(q, original), null, candidates);

const LETTERS = ["f", "a", "b", "c", "d"];
/** Every q a component could be asked: incoming at both roles and the empty role; body, proof and pointers at every letter. */
function storeOf(h: Holdings, at: bigint | null = at0, token = "01"): Store {
  const s: Store = { pins: new Map(), held: new Map(), answers: new Map() };
  for (const t of LETTERS) {
    for (const role of ["quotes", "uses", ""]) {
      const x = incomingAt(h, role, REF[t]!);
      offerFresh(s, qIn(h, role, REF[t]!, at), x.resp, x.bodies, token);
    }
    const y = bodyAt(h, t);
    offerFresh(s, qBody(h, REF[t]!, at), y.resp, y.bodies, token);
    const z = proofAt(h, t);
    offerFresh(s, qProof(h, REF[t]!, at), z.resp, z.bodies, token);
    const p = pointersAt(h, t);
    offerFresh(s, qPtr(h, REF[t]!, at), p.resp, p.bodies, token);
  }
  return s;
}

function plain(self: unknown, args: unknown[]): void {
  assert.equal(self, undefined, "called with a receiver");
  assert.equal(args.length, 1, "exactly one argument");
}

/** A column whose three functions accept only the inputs listed in its store; `armed.on` makes every call throw. */
function column(name: string, h: Holdings, s: Store, log: Call[], armed: { on: boolean }, guard = GUARD): Column {
  const check = () => {
    if (armed.on) throw new Error("a callback ran during inspection");
    if (log.length >= guard) throw new Error("the callback guard stopped a traversal");
  };
  return {
    name, source: unhex(h.source), revision: unhex(h.rev), boundary: unhex(h.boundary), cutoffs: (h.cutoffs ?? []).map((x) => [...x] as [number, bigint, boolean]),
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

/** The §16 binding: columns in array order L, R, E; S = L,R; H = E,L; P = R,L. Each component's own store. */
interface Lab {
  readonly log: Call[];
  readonly armed: { on: boolean };
  readonly stores: Record<string, Store>;
  readonly hold: Record<string, Holdings>;
  readonly columns: Column[];
  readonly S: number[];
  readonly H: number[];
  readonly P: number[];
  readonly at: bigint | null;
}
function lab(o: {
  hold?: Partial<Record<string, Holdings>>;
  vary?: (s: Record<string, Store>, hold: Record<string, Holdings>) => void;
  S?: number[]; H?: number[]; P?: number[];
  extra?: [string, Holdings][];
  at?: bigint | null;
} = {}): Lab {
  const log: Call[] = [];
  const armed = { on: false };
  const hold: Record<string, Holdings> = { L: L0, R: R0, E: E0, ...(o.hold ?? {}) } as Record<string, Holdings>;
  for (const [n, h] of o.extra ?? []) hold[n] = h;
  const names = ["L", "R", "E", ...(o.extra ?? []).map(([n]) => n)];
  const stores: Record<string, Store> = {};
  for (const n of names) stores[n] = storeOf(hold[n]!, o.at ?? at0);
  o.vary?.(stores, hold);
  const columns = names.map((n) => column(n, hold[n]!, stores[n]!, log, armed));
  return { log, armed, stores, hold, columns, S: o.S ?? [0, 1], H: o.H ?? [2, 0], P: o.P ?? [1, 0], at: o.at ?? null };
}

const T_SET = (of: ValueType): ValueType => ({ kind: "set", of });
const SEEDS_T: ValueType = T_SET({ kind: "record", fields: [["ref", { kind: "ref" }]] });
const ROLES_T: ValueType = T_SET({ kind: "record", fields: [["role", { kind: "text" }]] });
function dOf(...refs: string[]): Value {
  const r = makeValue(SEEDS_T, refs.map((h): ValueInput => [["ref", { kind: "ref", address: unhex(h) }]]), new ValueWork());
  assert.ok(r.ok, "fixture D");
  return r.value;
}
function rolesOf(...roles: string[]): Value {
  const r = makeValue(ROLES_T, roles.map((x): ValueInput => [["role", { kind: "text", value: x }]]), new ValueWork());
  assert.ok(r.ok, "fixture roles");
  return r.value;
}
const ROLES2 = () => rolesOf("quotes", "uses");
function ok(r: CorrectionResult): Correction {
  assert.ok(r.ok, `expected a correction, got ${r.ok ? "" : r.reason}`);
  assert.ok(isCorrection(r.run));
  return r.run;
}
const reason = (r: CorrectionResult) => (r.ok ? "passed" : r.reason);
const pinsAsked = (log: Call[]) => log.filter((x) => x.kind === "pins").map((x) => x.arg);
const answersAsked = (log: Call[]) => log.filter((x) => x.kind === "answer").map((x) => x.arg);
const askedAny = (log: Call[], ...qs: string[]) => log.some((x) => qs.map(clean).includes(x.arg));

/** Run the §18 binding under a rule and D, on a fresh or given meter. */
function run18(x: Lab, rule: BoundRule, D: Value = dOf(f), meter = new DemandsWork(), roles = ROLES2()) {
  return correctEndpoints(D, roles, rule, x.at, x.columns, x.S, x.H, x.P, meter);
}

// ---------------------------------------------------------------------------------------------
// Rules (11 §4 syntax as checked by 3.30, 3.32 and 3.35)

const SH = "sourceHeader", SS = "sourceSigners", TH = "targetHeader", TS = "targetSigners";
type Ty = ValueType;
const key: Ty = { kind: "key" };
const option = (of: Ty): Ty => ({ kind: "option", of });
const recordT = (...fields: [string, Ty][]): Ty => ({ kind: "record", fields });
const headerTy = recordT(["author", key], ["authored", option({ kind: "time" })], ["generation", { kind: "number" }],
  ["lower", option({ kind: "time" })], ["profile", { kind: "text" }], ["ref", { kind: "ref" }], ["upper", option({ kind: "time" })]);
function pairTy(mask: number): Ty {
  const fields: [string, Ty][] = [["source", { kind: "ref" }]];
  if (mask & 1) fields.push([SH, option(headerTy)]);
  if (mask & 2) fields.push([SS, T_SET(key)]);
  fields.push(["target", { kind: "ref" }]);
  if (mask & 4) fields.push([TH, option(headerTy)]);
  if (mask & 8) fields.push([TS, T_SET(key)]);
  return recordT(...fields);
}
function make(type: Ty, input: unknown): Value {
  const r = makeValue(type, input as ValueInput, new ValueWork());
  assert.ok(r.ok, "fixture value");
  return r.value;
}
const TRUE = make({ kind: "bool" }, { kind: "bool", value: true });
const FALSE = make({ kind: "bool" }, { kind: "bool", value: false });
const lit = (v: Value) => ["literal", v];
const rowS = ["row"];
const field = (e: unknown, s: string) => ["field", e, s];
const eq = (x: unknown, y: unknown) => ["eq", x, y];
const self = (e: unknown) => eq(e, e);
const sel = (name: string) => field(rowS, name);
const pairSel = (name: string) => field(field(rowS, "pair"), name);
const M = (p: unknown) => ["matching", p];
const Pt = (p: unknown) => ["pointer", p];
const local = (name: string) => ["local", name];
const caseOf = (o: unknown, absent: unknown, name: string, present: unknown) => ["case", o, absent, name, present];
const not = (e: unknown) => ["not", e];
const member = (x: unknown, s: unknown) => ["member", x, s];
const and = (x: unknown, y: unknown) => ["and", x, y];
const or = (x: unknown, y: unknown) => ["or", x, y];
const param = (name: string) => ["param", name];
function plan(rule: unknown, params: readonly ParameterDeclaration[] = []): CheckedRule {
  const r = checkRule(rule, params);
  assert.ok(r.ok, "expected the rule to check");
  return r.plan;
}
function bindTo(p: CheckedRule, bindings: [string, Value][] = []): BoundRule {
  const r = bindRule(p, bindings);
  assert.ok(r.ok, "the rule binds");
  return r.rule;
}
const keyValue = (h: string) => make(key, { kind: "key", key: unhex(h) });
const textValue = (s: string) => make({ kind: "text" }, { kind: "text", value: s });
const refT = (h: string) => ({ kind: "ref", address: unhex(h) }) as const;
// §14: verified self-retraction (§16 tests 1 and 2) and the W rule with §16 tests 0 and 3.
const T0 = caseOf(sel(SH), lit(TRUE), "s", caseOf(sel(TH), lit(TRUE), "t", not(member(field(local("s"), "author"), sel(SS)))));
const T1 = caseOf(sel(SH), lit(FALSE), "s", caseOf(sel(TH), lit(FALSE), "t", eq(field(local("s"), "author"), field(local("t"), "author"))));
const QQ = eq(field(field(rowS, "p"), "role"), lit(textValue("quotes")));
const TEST3_16 = or(lit(TRUE), M(and(QQ, member(lit(keyValue(J)), pairSel(TS)))));
// §17: O, C on the predicate's Pointer p; §18's X compares extract(6, p.target) with Some(pair.target).
const Pp = field(rowS, "p");
const O = eq(field(Pp, "target"), lit(make({ kind: "target" }, { kind: "occurrence", address: unhex(f), position: 0n })));
const C = eq(field(Pp, "context"), lit(make(option({ kind: "text" }), { kind: "some", value: { kind: "text", value: "c" } })));
const U = eq(field(Pp, "role"), lit(textValue("uses")));
const X = eq(["extract", 6, field(Pp, "target")], ["some", pairSel("target")]);
const REF_A = make({ kind: "ref" }, refT(a));
/** §18 test 0: ignore if source = a and not (P(O) and M(C)). Test 5: dispute if true or P(X). */
const TEST0 = and(eq(sel("source"), lit(REF_A)), not(and(Pt(O), M(C))));
const TEST5 = or(lit(TRUE), Pt(X));
const RULE18 = [[[TEST0, "ignore"], [eq(rowS, param("expected")), "ignore"], [T0, "ignore"], [T1, "suppress"], [TEST3_16, "dispute"], [TEST5, "dispute"]], "dispute"];
const PLAN18 = plan(RULE18, [["expected", "value", pairTy(15)]]);
/** §16's four tests without the §18 additions: a rule needing no source read. */
const RULE16 = [[[eq(rowS, param("expected")), "ignore"], [T0, "ignore"], [T1, "suppress"], [TEST3_16, "dispute"]], "dispute"];
const PLAN16 = plan(RULE16, [["expected", "value", pairTy(15)]]);

const headerInput = (letter: string) => [
  ["author", { kind: "key", key: unhex(K) }], ["authored", { kind: "none" }], ["generation", { kind: "number", numerator: 2n, denominator: 1n }],
  ["lower", { kind: "none" }], ["profile", { kind: "text", value: "preview.1" }], ["ref", refT(REF[letter]!)], ["upper", { kind: "none" }],
];
const keysInput = (ks: string[]) => ks.map((k) => ({ kind: "key", key: unhex(k) }));
function pairValue(mask: number, s: string, t: string, e: { sh?: string | null; ss?: string[]; th?: string | null; ts?: string[] }): Value {
  const fields: [string, unknown][] = [["source", refT(REF[s]!)]];
  if (mask & 1) fields.push([SH, e.sh === null ? { kind: "none" } : { kind: "some", value: headerInput(e.sh!) }]);
  if (mask & 2) fields.push([SS, keysInput(e.ss!)]);
  fields.push(["target", refT(REF[t]!)]);
  if (mask & 4) fields.push([TH, e.th === null ? { kind: "none" } : { kind: "some", value: headerInput(e.th!) }]);
  if (mask & 8) fields.push([TS, keysInput(e.ts!)]);
  return make(pairTy(mask), fields);
}
/** W and W0 of §14 on a → f. */
const W = pairValue(15, "a", "f", { sh: "a", ss: [J, K], th: "f", ts: [J] });
const W0 = pairValue(15, "a", "f", { sh: "a", ss: [J, K], th: "f", ts: [] });
const RULE_W = bindTo(PLAN18, [["expected", W]]);
const RULE_W0 = bindTo(PLAN18, [["expected", W0]]);
const RULE16_W = bindTo(PLAN16, [["expected", W]]);
/** Only suppress if P(X), fallback ignore: no matching, no endpoint field. */
const ONLY_PX = bindTo(plan([[[Pt(X), "suppress"]], "ignore"]));

// ---------------------------------------------------------------------------------------------
// Hand derivations of §18

/** The eight source demands: read i at 2i (L) and 2i + 1 (R), reads a, b, c, d in first encounter order under W. */
const SOURCE8 = ["a", "b", "c", "d"].flatMap((letter) => [L0, R0].map((h) => ({ q: qPtr(h, REF[letter]!), ...pointersAt(h, letter), letter })));
/** §16's twenty incoming and twenty endpoint demands, unchanged. */
const READS16: [string, string][] = [
  ["body", "a"], ["proof", "a"], ["body", "f"], ["proof", "f"], ["body", "b"], ["proof", "b"], ["body", "c"], ["proof", "c"], ["body", "d"], ["proof", "d"],
];
const ENDPOINT20 = READS16.flatMap(([index, letter]) => (index === "body" ? [E0, L0] : [R0, L0]).map((h) => {
  const ans = index === "body" ? bodyAt(h, letter) : proofAt(h, letter);
  return { q: index === "body" ? qBody(h, REF[letter]!) : qProof(h, REF[letter]!), ...ans };
}));
const INCOMING20 = LETTERS.flatMap((v) => ["quotes", "uses"].flatMap((role) => [L0, R0].map((h) => ({ q: qIn(h, role, REF[v]!), ...incomingAt(h, role, REF[v]!), v }))));
const INCOMING16 = INCOMING20.filter((x) => x.v !== "a");
/** The four unions as standalone keyed Sets: a from both stores, b from R, c from L, d from R; typed row order. */
const UNION_HEX = ["a", "b", "c", "d"].map((letter) => clean(response(REF_KEY_T, POINTER_T, pointersRows(letter))));
/** Authored positions in union row order (05 order: context None first, then by position). */
const UNION_POSITIONS = [[0, 1, 3, 2], [0], [0, 1], [0]];

export {
  a, b, c, d, f, REF, BODY, SPEC, nameOf, L0, R0, E0, qIn, qBody, qProof, qPtr, incomingAt, bodyAt, proofAt, pointersAt, pointersRows,
  stipulated, offer, offerFresh, withhold, storeOf, column, lab, dOf, rolesOf, ROLES2, ok, reason, run18, plan, bindTo, make,
  RULE_W, RULE_W0, RULE16_W, ONLY_PX, PLAN16, PLAN18, W, W0, T0, T1, TEST3_16, NEG_EMPTY, PTR_MISS, BODY_MISS, PROOF_MISS,
  SOURCE8, ENDPOINT20, INCOMING20, INCOMING16, UNION_HEX, UNION_POSITIONS, bytesOf, survivorsHex, causesHex, decisionsHex, eq, lit, rowS, sel, not,
  and, or, Pt, M, X, O, C, U, TRUE, FALSE, hex, unhex, sha, clean,
  type Holdings, type Store, type Call, type Lab,
};
