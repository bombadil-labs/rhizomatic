// Slice 3.34 (docs/alg2/3-34-acquire-endpoints.md): which endpoint reads can change the next
// question? One authorized correct with explicit S, H and P (spec/alg2/08-discovery.md §§1 and 3–7,
// 04 §§1–4, 06, 10 §2, 11 §4, 14 §2; discovery §16 with §§7–8 and 11–15).
//
// Every request, body, header, proof, typed response, receipt, observation, resolved pair and output
// Set below is assembled by the hand encoder and signer of ./hand.ts. Each published §16 length and
// digest, and the §11 and §13 relations reused, is reproduced from hand bytes before any witness
// call. Visit orders, incoming and endpoint demand numbers, reads, uses, misses, contributions,
// decisions rows, test results and every count of the evidence table are derived by hand in the
// comments beside each check, from the §§8, 11, 13, 14 and 16 tables and chapter 08 §§3–6. Each
// route is keyed: it accepts exactly the listed inputs, throws on anything else, records its route
// and argument, and stops a faulty traversal by a finite guard.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Column, StrictAnswer } from "../src/acquire.ts";
import type { Lookup, RosterEntry } from "../src/coverage.ts";
import {
  correctByRule, correctEndpoints, correctionDemand, correctionDemandOf, correctionElementRows, correctionEndpoints, correctionFields,
  correctionJudgment, correctionMisses, correctionOccurrences, correctionRead, correctionReadContributors, correctionReadMisses,
  correctionReadOf, correctionReadRow, correctionReadUses, correctionRow, correctionRowElement, correctionVisit, inspectCorrection,
  isCorrection, type Correction, type CorrectionResult,
} from "../src/correct.ts";
import { compareEndpoints, demandAt, demandCount, DemandsWork, type Demands } from "../src/demands.ts";
import { runEndpoints, runFollow, type EndpointLimits } from "../src/internal/decisions.ts";
import { LIMITS } from "../src/internal/totals.ts";
import { encodeRequest, isRequest } from "../src/request.ts";
import { inspectResponse, rowEvidence } from "../src/response.ts";
import { ExecutionLimit, FRACTION_BUDGET, Unimplemented } from "../src/restricted.ts";
import { inspectStanding, standingDecision } from "../src/standing.ts";
import {
  bindRule, checkRule, encodeValue, inspectJudgment, inspectValue, judgmentEntry, judgmentPair, judgmentSite, makeValue, RULE_LIMITS,
  endpointUnion, EndpointWork, startEndpointRule, ValueWork, type BoundRule, type CheckedRule, type ParameterDeclaration, type Value, type ValueInput, type ValueType,
} from "../src/value.ts";
import {
  ar, author, bodyHex, bs, clean, COVERAGE, header, HEADER_T, hex, INCOMING_T, J, K, observation, OBSERVATION, opt, optP, pointer,
  POINTER_T, PROOF_T, proofRow, qHex, rec, receipt, REF_KEY_T, refKey, response, row, SEED_J, SEED_K, sha, signBy, tg, tx, unhex,
  wrap, type BodySpec,
} from "./hand.ts";

// ---------------------------------------------------------------------------------------------
// Hand encodings (05 §§1–3)

const HEAD = "85" + tx("rhizomatic.value") + "02" + tx("preview.1");
const setT = (t: string) => ar("0d", t);
const SET_K = setT("07");
const OPT_H = opt(HEADER_T);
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
const signersP = (...ks: string[]) => ar(...ks.map(bs));
/** A standalone pair of the plan's fields: source, then each selected endpoint around target. */
function pairHex(s: string, t: string, e: { sh?: string | null; ss?: string[]; th?: string | null; ts?: string[] }): string {
  const types: [string, string][] = [["source", "06"]];
  const items = [bs(s)];
  if (e.sh !== undefined) { types.push(["sourceHeader", OPT_H]); items.push(optP(e.sh)); }
  if (e.ss !== undefined) { types.push(["sourceSigners", SET_K]); items.push(signersP(...e.ss)); }
  types.push(["target", "06"]);
  items.push(bs(t));
  if (e.th !== undefined) { types.push(["targetHeader", OPT_H]); items.push(optP(e.th)); }
  if (e.ts !== undefined) { types.push(["targetSigners", SET_K]); items.push(signersP(...e.ts)); }
  return clean(HEAD + rec(...types) + ar(...items));
}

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
const HDR: Record<string, string> = Object.fromEntries(Object.entries(SPEC).map(([k, v]) => [k, header(REF[k]!, v)]));
const nameOf = (h: string) => Object.entries(REF).find(([, v]) => v === h)?.[0] ?? h;
/** Deterministic chapter 03 signatures by K and J on each body. */
const SIG = (key: "J" | "K", letter: string) => clean(signBy(key === "K" ? SEED_K : SEED_J, BODY[letter]!));

const RT = INCOMING_T.rt;
const roleKey = (role: string, t: string) => ar(tx(role), tg.ref(t));
const NEG_EMPTY = response(RT, POINTER_T, []);
const BODY_MISS = response(REF_KEY_T, HEADER_T, []);
const PROOF_MISS = response(REF_KEY_T, PROOF_T, []);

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

/** The incoming answer at (role, Ref(t)) by 04 §2: every pointer of a held body with that role and target, in Pointer order. */
function incomingAt(h: Holdings, role: string, t: string) {
  const hits: { ref: string; pos: number; ctx: string | null; body: Uint8Array }[] = [];
  for (const k of h.holds) {
    SPEC[k]!.pointers.forEach(([r, tgt, ctx], pos) => {
      if (r === role && clean(tgt) === clean(tg.ref(t))) hits.push({ ref: REF[k]!, pos, ctx, body: BODY[k]! });
    });
  }
  hits.sort((x, y) => (x.ctx === null) !== (y.ctx === null) ? (x.ctx === null ? -1 : 1)
    : (x.ctx ?? "") !== (y.ctx ?? "") ? ((x.ctx ?? "") < (y.ctx ?? "") ? -1 : 1) : x.pos - y.pos || (x.ref < y.ref ? -1 : 1));
  const bodies: Uint8Array[] = [];
  for (const x of hits) if (!bodies.includes(x.body)) bodies.push(x.body);
  return { resp: response(RT, POINTER_T, hits.map((x) => row(roleKey(role, t), pointer(x.ctx, x.pos, x.ref, role, tg.ref(t))))), bodies };
}
/** The body answer at r: one Header row with the body as candidate, or the empty answer. */
function bodyAt(h: Holdings, letter: string) {
  const r = REF[letter]!;
  return h.holds.includes(letter)
    ? { resp: response(REF_KEY_T, HEADER_T, [row(refKey(r), HDR[letter]!)]), bodies: [BODY[letter]!] }
    : { resp: BODY_MISS, bodies: [] as Uint8Array[] };
}
/** The proof answer at r: J's proof before K's (03 §1 key order inside the Bytes), the body once. */
function proofAt(h: Holdings, letter: string) {
  const r = REF[letter]!;
  const keys = [...(h.signs[letter] ?? [])].sort();
  if (keys.length === 0) return { resp: PROOF_MISS, bodies: [] as Uint8Array[] };
  return { resp: response(REF_KEY_T, PROOF_T, keys.map((k) => row(refKey(r), proofRow(SIG(k, letter), r, k === "K" ? K : J)))), bodies: [BODY[letter]!] };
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

const GUARD = 600;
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
/** Every q a component could be asked: incoming at both roles and the empty role, body and proof at every letter. */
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

/** Run the §16 binding under a rule and D, on a fresh or given meter. */
function run16(x: Lab, rule: BoundRule, D: Value = dOf(f), meter = new DemandsWork(), roles = ROLES2()) {
  return correctEndpoints(D, roles, rule, x.at, x.columns, x.S, x.H, x.P, meter);
}

// ---------------------------------------------------------------------------------------------
// Rules (11 §4 syntax as checked by 3.30 and 3.32)

const SH = "sourceHeader", SS = "sourceSigners", TH = "targetHeader", TS = "targetSigners";
const FIELD_NAMES = [SH, SS, TH, TS] as const;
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
// §14: verified self-retraction (tests 1 and 2 below) and the W rule with tests 0 and 3.
const T0 = caseOf(sel(SH), lit(TRUE), "s", caseOf(sel(TH), lit(TRUE), "t", not(member(field(local("s"), "author"), sel(SS)))));
const T1 = caseOf(sel(SH), lit(FALSE), "s", caseOf(sel(TH), lit(FALSE), "t", eq(field(local("s"), "author"), field(local("t"), "author"))));
const QQ = eq(field(field(rowS, "p"), "role"), lit(textValue("quotes")));
const TEST3 = or(lit(TRUE), M(and(QQ, member(lit(keyValue(J)), pairSel(TS)))));
const RULE_W = [[[eq(rowS, param("expected")), "ignore"], [T0, "ignore"], [T1, "suppress"], [TEST3, "dispute"]], "dispute"];
const PLAN_W = plan(RULE_W, [["expected", "value", pairTy(15)]]);
const TWO_TESTS = bindTo(plan([[[T0, "ignore"], [T1, "suppress"]], "dispute"]));

/** A resolved pair Value from hand fields. */
const refT = (h: string) => ({ kind: "ref", address: unhex(h) }) as const;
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
const RULE_EXPECT_W = bindTo(PLAN_W, [["expected", W]]);
const RULE_EXPECT_W0 = bindTo(PLAN_W, [["expected", W0]]);

// ---------------------------------------------------------------------------------------------
// Hand derivations of §16

/** The §16 resolved pairs in encounter order, as standalone hex. */
const PAIR_HEX = {
  af: pairHex(a, f, { sh: HDR.a!, ss: [J, K], th: HDR.f!, ts: [] }),
  bf: pairHex(b, f, { sh: HDR.b!, ss: [K], th: HDR.f!, ts: [] }),
  ca: pairHex(c, a, { sh: HDR.c!, ss: [K], th: HDR.a!, ts: [J, K] }),
  cb: pairHex(c, b, { sh: HDR.c!, ss: [K], th: HDR.b!, ts: [K] }),
  dc: pairHex(d, c, { sh: HDR.d!, ss: [K], th: HDR.c!, ts: [K] }),
};
/** The ten reads in endpoint order, each [index, letter], two demands each in its slot order. */
const READS: [string, string][] = [
  ["body", "a"], ["proof", "a"], ["body", "f"], ["proof", "f"], ["body", "b"], ["proof", "b"], ["body", "c"], ["proof", "c"], ["body", "d"], ["proof", "d"],
];
/** The twenty endpoint demands: read i at 2i and 2i + 1, H in slot order E, L and P in slot order R, L. */
const ENDPOINT20 = READS.flatMap(([index, letter]) => (index === "body" ? [E0, L0] : [R0, L0]).map((h) => {
  const ans = index === "body" ? bodyAt(h, letter) : proofAt(h, letter);
  return { q: index === "body" ? qBody(h, REF[letter]!) : qProof(h, REF[letter]!), ...ans };
}));
/** The twenty incoming demands of §8: visit f,a,b,c,d; quotes then uses; L then R. */
const INCOMING20 = LETTERS.flatMap((v) => ["quotes", "uses"].flatMap((role) => [L0, R0].map((h) => ({ q: qIn(h, role, REF[v]!), ...incomingAt(h, role, REF[v]!), v }))));
const INCOMING16 = INCOMING20.filter((x) => x.v !== "a");

// §11 suppress over the two paths: decisions c→b, c→a, b→f, d→c, a→f; causes b, d, a, f {b,a}, c {d}.
const OUT_W = {
  survivors: survivorsHex([]),
  causes: causesHex([[b, [], []], [d, [], []], [a, [], []], [f, [b, a], []], [c, [d], []]]),
  decisions: decisionsHex([[c, b, "suppress", false], [c, a, "suppress", false], [b, f, "suppress", true], [d, c, "suppress", true], [a, f, "suppress", true]]),
};
// §13 quotes and §16 W0: a → f ignored (0), c → b ineffective (1), b → f (2), d → c (3); causes b, d, f {b}, c {d}.
const OUT_W0 = {
  survivors: survivorsHex([]),
  causes: causesHex([[b, [], []], [d, [], []], [f, [b], []], [c, [d], []]]),
  decisions: decisionsHex([[a, f, "ignore", false], [c, b, "suppress", false], [b, f, "suppress", true], [d, c, "suppress", true]]),
};

const PUBLISHED: Record<string, [number, string]> = {
  "Endpoint questions": [1_790, "e7e3a974f77dc4dce7466d56ab09442447e2d489fc7f5ef7c6135c6ce6ef1671"],
  "Endpoint pins": [640, "8d8841f6c212692c2fb05ef0f791d216911d77660bdb2829411c1857aa89893c"],
  "Endpoint responses": [4_477, "d029876daf3c42f64f2a2ceeba7ab949e229a5eccc317678468407f57e1bba53"],
  "Pairs with expected W": [2_885, "009455e55825c33637a9a74fa644974dcfb2c1ed865592255ec33681a7391b52"],
  "Pairs with expected W0": [2_274, "1daa07354e3413c409f1013348f3c9a960905ebfd70438d6c9e84f28a6d70772"],
  "Causes with expected W0": [289, "06cb4fb103287805a4f74c23de995fc8d7a57168a42715312f649e511bda0509"],
  "Decisions with expected W0": [393, "2a697a2f52eded3a77f609d75fb85cc9070c22d7f67184dc903b9127b6f98fee"],
  // §11 two roles under suppress, which the W run reproduces.
  "Survivors": [41, "9e33819608f6e29b2504c5bb86cc5da9daac19758760cab103b1aff04c7bec6b"],
  "Causes under suppress": [360, "b64374a947c54c5cd90eec652f2d318fe74483189ef8a06ce938679a2bcf6e81"],
  "Decisions under suppress": [474, "af85b8d9056396da337ad5e03b8e58181cd10eef025ababb10c2e062a46faaae"],
  // §8 incoming bytes in the twenty-demand order and §13 under quotes.
  "Questions": [2_220, "ea2141d44dfd02de0d5ca93c5a1727f1022132e8f5d39f016e114fb54b14cde2"],
  "Responses": [3_526, "0913b521e5b1e86748a789a13268d39e7befb04a338749ff68ad658bec6ebf39"],
  "quotes Questions": [1_776, "ac3a3cf74725baa44c6bb010191f208be5172e356331d6854ce7844fd34c3fa4"],
  "quotes Responses": [2_947, "78907941ad4905489546ab83b692fc97e950c14c6693ff50671413cb31356a80"],
  // §14
  "W": [611, "e1bcaf061d269961ad6a70c6110b9eb768d852164469684896c27a9191c4c1b8"],
  "W0": [577, "778ea3199ae5b6da91508307e05501b50a218a726cf1c443f1e68bc9cc94e3eb"],
};
function published(name: string, h: string): string {
  const [octets, digest] = PUBLISHED[name]!;
  const x = clean(h);
  assert.equal(x.length / 2, octets, `${name}: published length`);
  assert.equal(sha(x), digest, `${name}: published digest`);
  return x;
}

describe("§16 bytes by hand, before any witness call", () => {
  test("the endpoint questions, pins and responses, both pair concatenations and the outputs", () => {
    assert.deepEqual([unhex(bodyHex(SPEC.f!)).length, f], [90, "21062aaee092a24b81ec054a41d2819704810201e0ed72af0cd34f602555cbe5"]);
    assert.ok(f < b && b < d && d < a && a < c, "f, b, d, a, c in Ref order");
    assert.ok(J < K, "J's proof before K's inside each Proof Bytes");
    published("Endpoint questions", ENDPOINT20.map((x) => x.q).join(""));
    published("Endpoint pins", ENDPOINT20.map((x) => stipulated(x.q, x.resp).pin).join(""));
    published("Endpoint responses", ENDPOINT20.map((x) => x.resp).join(""));
    published("Pairs with expected W", [PAIR_HEX.af, PAIR_HEX.bf, PAIR_HEX.ca, PAIR_HEX.cb, PAIR_HEX.dc].join(""));
    published("Pairs with expected W0", [PAIR_HEX.af, PAIR_HEX.bf, PAIR_HEX.cb, PAIR_HEX.dc].join(""));
    published("Causes with expected W0", OUT_W0.causes);
    published("Decisions with expected W0", OUT_W0.decisions);
    published("Survivors", OUT_W.survivors);
    published("Causes under suppress", OUT_W.causes);
    published("Decisions under suppress", OUT_W.decisions);
    published("Questions", INCOMING20.map((x) => x.q).join(""));
    published("Responses", INCOMING20.map((x) => x.resp).join(""));
    published("quotes Questions", INCOMING16.map((x) => x.q).join(""));
    published("quotes Responses", INCOMING16.map((x) => x.resp).join(""));
    published("W", bytesOf(W));
    published("W0", bytesOf(W0));
    assert.equal(PAIR_HEX.af, bytesOf(W0), "the first pair is W0");
    // Endpoint misses by hand: E misses a, c; L misses f, b, d; R's proofs miss f and c; L's proofs miss f, b, d.
    assert.deepEqual(ENDPOINT20.map((x, i) => (x.resp === BODY_MISS || x.resp === PROOF_MISS ? i : -1)).filter((i) => i >= 0),
      [0, 5, 6, 7, 9, 11, 12, 14, 17, 19]);
    // Delivered octets: 25,178 incoming as in 3.31, 24,912 endpoint; 50,090 and, with sixteen incoming, 45,330.
    const inc = INCOMING20.reduce((s, x) => s + delivered(x.q, x.resp, x.bodies), 0);
    const end = ENDPOINT20.reduce((s, x) => s + delivered(x.q, x.resp, x.bodies), 0);
    const inc16 = INCOMING16.reduce((s, x) => s + delivered(x.q, x.resp, x.bodies), 0);
    assert.deepEqual([inc, end, inc + end, inc16 + end], [25_178, 24_912, 50_090, 45_330]);
    // Candidates: four per demand from two lookup replies, then the strict bodies: 8 incoming (5 under W0) and 10 endpoint.
    const strict = (xs: { bodies: Uint8Array[] }[]) => xs.reduce((s, x) => s + x.bodies.length, 0);
    assert.deepEqual([40 * 4 + strict(INCOMING20) + strict(ENDPOINT20), 36 * 4 + strict(INCOMING16) + strict(ENDPOINT20)], [178, 161]);
  });
});

// ---------------------------------------------------------------------------------------------
// Inspection by direct access

/** Every read: index, letter, demand range, union rows, elements and value bytes; its uses; and each union row's contributors. */
function readsOf(run: Correction) {
  const e = correctionEndpoints(run)!;
  return Array.from({ length: e.reads }, (_, i) => {
    const r = correctionRead(run, i);
    return {
      read: `${r.index} ${nameOf(hex(r.ref))}`, first: r.first, count: r.count, rows: r.rows, elements: r.elements,
      contributors: Array.from({ length: r.rows }, (_, u) => correctionReadContributors(run, i, u).map((x) => [x.demand, x.row])),
      uses: correctionReadUses(run, i).map((u) => [u.decision, u.name]),
    };
  });
}
/** By decisions row: the pair and the read of each selected field in name order. */
function fieldsOf(run: Correction) {
  const fl = inspectCorrection(run);
  return Array.from({ length: fl.pairs }, (_, k) => {
    const dd = standingDecision(fl.standing, k);
    return [`${nameOf(hex(dd.source))}>${nameOf(hex(dd.target))}`, ...correctionFields(run, k).map((u) => `${u.name}:${u.read}`)];
  });
}
const visitsOf = (run: Correction) => Array.from({ length: inspectCorrection(run).visits }, (_, i) => nameOf(hex(correctionVisit(run, i))));
const outputsOf = (run: Correction) => {
  const st = inspectStanding(inspectCorrection(run).standing);
  return { survivors: bytesOf(st.survivors), causes: bytesOf(st.causes), decisions: bytesOf(st.decisions) };
};
const endpointDemands = (run: Correction): Demands => correctionEndpoints(run)!.demands;
const endpointQuestions = (run: Correction) => {
  const dd = endpointDemands(run);
  return Array.from({ length: demandCount(dd) }, (_, p) => hex(encodeRequest(demandAt(dd, p).request)));
};
const endpointResponses = (run: Correction) => {
  const dd = endpointDemands(run);
  return Array.from({ length: demandCount(dd) }, (_, p) => {
    const x = demandAt(dd, p);
    assert.ok(x.mode === "strict");
    return hex(inspectResponse(x.response).bytes);
  });
};
/** The resolved pairs of the run's judgments in encounter order: decisions rows sorted back by pair. */
function pairsInEncounter(run: Correction, encounter: number[]): string[] {
  return encounter.map((k) => bytesOf(judgmentPair(correctionJudgment(run, k)!)));
}

/**
 * Both directions of every endpoint link, by direct access only: each union row's contributors lead
 * to an endpoint demand of the same read whose local row holds that read's Ref and, for proof, the
 * row's signer; each received row leads back to its union row; each element's rows lead to it.
 * Every decisions row's fields agree with the read's uses and the judgment's resolved pair.
 */
function checkEndpointLinks(run: Correction): number {
  const e = correctionEndpoints(run)!;
  let links = 0;
  for (let i = 0; i < e.reads; i += 1) {
    const r = correctionRead(run, i);
    for (let u = 0; u < r.rows; u += 1) {
      for (const x of correctionReadContributors(run, i, u)) {
        assert.ok(x.demand >= r.first && x.demand < r.first + r.count, "a contributor belongs to its read");
        const at = correctionReadOf(run, x.demand);
        assert.deepEqual([at.read, at.component], [i, x.demand - r.first]);
        const dm = demandAt(e.demands, x.demand);
        assert.ok(dm.mode === "strict");
        assert.equal(hex(rowEvidence(dm.response, x.row).ref), hex(r.ref), "the row is evidence about the read's Ref");
        assert.deepEqual(correctionReadRow(run, x.demand, x.row), { read: i, row: u, element: correctionRowElement(run, i, u) });
        links += 1;
      }
    }
    for (let g = 0; g < r.elements; g += 1) for (const u of correctionElementRows(run, i, g)) assert.equal(correctionRowElement(run, i, u), g);
    for (const use of correctionReadUses(run, i)) {
      assert.ok(correctionFields(run, use.decision).some((x) => x.name === use.name && x.read === i), "a use is listed by its decisions row");
    }
  }
  // Every received endpoint row has exactly one union row; sizes match the responses.
  let rows = 0;
  for (let p = 0; p < demandCount(e.demands); p += 1) {
    const at = correctionReadOf(run, p);
    const dm = demandAt(e.demands, p);
    assert.ok(dm.mode === "strict");
    assert.equal(inspectResponse(dm.response).rows, at.rows);
    for (let j = 0; j < at.rows; j += 1) {
      const back = correctionReadRow(run, p, j);
      assert.ok(correctionReadContributors(run, back.read, back.row).some((x) => x.demand === p && x.row === j));
      rows += 1;
    }
  }
  assert.equal(rows, links);
  // Each decisions row: its fields' values are the fields of its judgment's resolved pair.
  const fl = inspectCorrection(run);
  for (let k = 0; k < fl.pairs; k += 1) {
    const pair = new Map(inspectValue(judgmentPair(correctionJudgment(run, k)!)).value as readonly (readonly [string, ValueInput])[]);
    for (const u of correctionFields(run, k)) {
      const v = correctionRead(run, u.read).value;
      assert.deepEqual(pair.get(u.name), inspectValue(v).value, `${u.name} of row ${k}`);
      const dd = standingDecision(fl.standing, k);
      assert.equal(hex(correctionRead(run, u.read).ref), hex(u.name.startsWith("source") ? dd.source : dd.target));
    }
  }
  return links;
}

// ---------------------------------------------------------------------------------------------
// Evidence 1: §16 ten reads behind twenty field uses

const OCC_W = {
  af: [[0, [[2, 0], [3, 0]]], [1, [[2, 1], [3, 1]]], [2, [[0, 0], [1, 1]]]],
  bf: [[0, [[1, 0]]]], ca: [[0, [[6, 0]]]], cb: [[1, [[10, 0]]]], dc: [[0, [[15, 0]]]],
};
const occurrencesOf = (run: Correction, k: number) => correctionOccurrences(run, k).map((o) => [o.position, o.links.map((l) => [l.demand, l.row])]);
const READS_W = [
  { read: "body a", first: 0, count: 2, rows: 1, elements: 1, contributors: [[[1, 0]]], uses: [[4, SH], [1, TH]] },
  { read: "proof a", first: 2, count: 2, rows: 2, elements: 2, contributors: [[[2, 0]], [[2, 1], [3, 0]]], uses: [[4, SS], [1, TS]] },
  { read: "body f", first: 4, count: 2, rows: 1, elements: 1, contributors: [[[4, 0]]], uses: [[4, TH], [2, TH]] },
  { read: "proof f", first: 6, count: 2, rows: 0, elements: 0, contributors: [], uses: [[4, TS], [2, TS]] },
  { read: "body b", first: 8, count: 2, rows: 1, elements: 1, contributors: [[[8, 0]]], uses: [[2, SH], [0, TH]] },
  { read: "proof b", first: 10, count: 2, rows: 1, elements: 1, contributors: [[[10, 0]]], uses: [[2, SS], [0, TS]] },
  { read: "body c", first: 12, count: 2, rows: 1, elements: 1, contributors: [[[13, 0]]], uses: [[1, SH], [0, SH], [3, TH]] },
  { read: "proof c", first: 14, count: 2, rows: 1, elements: 1, contributors: [[[15, 0]]], uses: [[1, SS], [0, SS], [3, TS]] },
  { read: "body d", first: 16, count: 2, rows: 1, elements: 1, contributors: [[[16, 0]]], uses: [[3, SH]] },
  { read: "proof d", first: 18, count: 2, rows: 1, elements: 1, contributors: [[[18, 0]]], uses: [[3, SS]] },
];
const MISSES_E = [0, 5, 6, 7, 9, 11, 12, 14, 17, 19];
const INCOMING_MISSES_W = Array.from({ length: 20 }, (_, p) => p).filter((p) => ![0, 1, 2, 3, 6, 10, 15].includes(p));

describe("§16 ten reads behind twenty field uses", () => {
  test("expected W: visits f,a,b,c,d; 20 + 20 demands, ten reads, twenty uses, every link, judgment and count", () => {
    const x = lab();
    const meter = new DemandsWork();
    const run = ok(run16(x, RULE_EXPECT_W, dOf(f), meter));
    x.armed.on = true;
    assert.deepEqual(visitsOf(run), ["f", "a", "b", "c", "d"]);
    assert.deepEqual(outputsOf(run), OUT_W, "the three outputs are §11's under suppress");
    // Decisions rows 0..4: c→b, c→a, b→f, d→c, a→f with the reads of the §16 table.
    assert.deepEqual(fieldsOf(run), [
      ["c>b", `${SH}:6`, `${SS}:7`, `${TH}:4`, `${TS}:5`], ["c>a", `${SH}:6`, `${SS}:7`, `${TH}:0`, `${TS}:1`],
      ["b>f", `${SH}:4`, `${SS}:5`, `${TH}:2`, `${TS}:3`], ["d>c", `${SH}:8`, `${SS}:9`, `${TH}:6`, `${TS}:7`],
      ["a>f", `${SH}:0`, `${SS}:1`, `${TH}:2`, `${TS}:3`],
    ]);
    assert.deepEqual(readsOf(run), READS_W);
    assert.deepEqual(correctionReadMisses(run), MISSES_E);
    assert.deepEqual(correctionMisses(run), INCOMING_MISSES_W, "incoming numbering and misses as in §8");
    // The incoming occurrences and links of §11.
    assert.deepEqual([4, 2, 1, 0, 3].map((k) => occurrencesOf(run, k)), [OCC_W.af, OCC_W.bf, OCC_W.ca, OCC_W.cb, OCC_W.dc]);
    // Every pair: false,false,true,true, winner 2, suppress; test 3's matching form has no witnesses.
    for (let k = 0; k < 5; k += 1) {
      const j = correctionJudgment(run, k)!;
      assert.deepEqual(inspectJudgment(j).tests, [false, false, true, true]);
      assert.deepEqual([inspectJudgment(j).winner, inspectJudgment(j).disposition], [2, "suppress"]);
      assert.deepEqual(judgmentSite(j, 3, 0).witnesses, []);
    }
    // The resolved pairs in encounter order (rows 4, 2, 1, 0, 3) and the endpoint bytes in endpoint demand order.
    published("Pairs with expected W", pairsInEncounter(run, [4, 2, 1, 0, 3]).join(""));
    published("Endpoint questions", endpointQuestions(run).join(""));
    published("Endpoint responses", endpointResponses(run).join(""));
    // The header of f comes from (4,0); read 1 gives J from (2,0) and K from (2,1) and (3,0).
    assert.deepEqual(correctionReadRow(run, 4, 0), { read: 2, row: 0, element: 0 });
    assert.deepEqual([correctionElementRows(run, 1, 0), correctionElementRows(run, 1, 1)], [[0], [1]]);
    assert.equal(bytesOf(correctionRead(run, 1).value), clean(HEAD + SET_K + signersP(J, K)));
    // Misses 6 and 7 support the empty set in both uses of read 3.
    assert.equal(bytesOf(correctionRead(run, 3).value), clean(HEAD + SET_K + signersP()));
    assert.deepEqual([correctionReadOf(run, 6), correctionReadOf(run, 7)], [{ read: 3, component: 0, rows: 0 }, { read: 3, component: 1, rows: 0 }]);
    assert.equal(checkEndpointLinks(run), 11); // received endpoint rows: 1 at demand 1, 2 at 2, then 3, 4, 8, 10, 13, 15, 16, 18
    // Ask at f reads 0 through 5, at a 6 and 7, at b none, at c 8 and 9, at d none: the pin calls in order.
    const inc = (v: string) => INCOMING20.filter((y) => y.v === v).map((y) => y.q);
    const end = (from: number, to: number) => ENDPOINT20.slice(from, to).map((y) => y.q);
    assert.deepEqual(pinsAsked(x.log), [...inc("f"), ...end(0, 12), ...inc("a"), ...end(12, 16), ...inc("b"), ...inc("c"), ...end(16, 20), ...inc("d")]);
    assert.deepEqual(answersAsked(x.log), pinsAsked(x.log), "one answer per pin, in the same order");
    // The evidence table, expected W column.
    const cw = meter.correct;
    assert.deepEqual([cw.traversal.questions, cw.endpoints.questions, cw.endpointDemands, meter.demands], [20, 20, 20, 40]);
    assert.deepEqual([cw.reads, cw.uses, cw.reuses, cw.failedReads, cw.blockedPairs, cw.blocked], [10, 20, 10, 0, 0, 0]);
    assert.deepEqual([meter.lookups, meter.verifications], [80, 86]);
    assert.deepEqual([meter.candidates, meter.octets], [178, 50_090]);
    assert.deepEqual([cw.judgments, cw.rules.predicateRuns], [5, 7]);
    // Executed occurrences: tests 0–3 take 3 + 12 + 11 + 2 = 28 per pair; the predicate 6 on a uses entry, 11 on quotes.
    // a → f 28 + 23, b → f 28 + 11, three uses pairs 28 + 6 each: 51 + 39 + 3 × 34 = 192.
    assert.equal(cw.rules.expressions.executed, 192);
    assert.deepEqual([cw.projected, cw.unions.calls === 0, cw.standing.calls, cw.traversal.rowChecks], [10, true, 1, 1]);
    assert.equal(cw.fields.pairUses, 20);
  });

  test("expected W0: visits f,b,c,d; 16 + 20 demands, the same ten reads, sixteen uses", () => {
    const x = lab();
    const meter = new DemandsWork();
    const run = ok(run16(x, RULE_EXPECT_W0, dOf(f), meter));
    x.armed.on = true;
    assert.deepEqual(visitsOf(run), ["f", "b", "c", "d"]);
    const out = outputsOf(run);
    assert.deepEqual(out, OUT_W0);
    published("Causes with expected W0", out.causes);
    published("Decisions with expected W0", out.decisions);
    // a → f: test 0 wins with ignore; all four field uses kept.
    const j0 = correctionJudgment(run, 0)!;
    assert.deepEqual([inspectJudgment(j0).tests, inspectJudgment(j0).winner, inspectJudgment(j0).disposition], [[true, false, true, true], 0, "ignore"]);
    assert.deepEqual(fieldsOf(run), [
      ["a>f", `${SH}:0`, `${SS}:1`, `${TH}:2`, `${TS}:3`], ["c>b", `${SH}:6`, `${SS}:7`, `${TH}:4`, `${TS}:5`],
      ["b>f", `${SH}:4`, `${SS}:5`, `${TH}:2`, `${TS}:3`], ["d>c", `${SH}:8`, `${SS}:9`, `${TH}:6`, `${TS}:7`],
    ]);
    // Read 1 now supports just the ignored decision; read 7 two decisions.
    const uses = readsOf(run).map((r) => r.uses);
    assert.deepEqual(uses, [[[0, SH]], [[0, SS]], [[0, TH], [2, TH]], [[0, TS], [2, TS]], [[2, SH], [1, TH]], [[2, SS], [1, TS]],
      [[1, SH], [3, TH]], [[1, SS], [3, TS]], [[3, SH]], [[3, SS]]]);
    assert.deepEqual(readsOf(run).map((r) => [r.read, r.first, r.contributors]), READS_W.map((r) => [r.read, r.first, r.contributors]));
    published("Pairs with expected W0", pairsInEncounter(run, [0, 2, 1, 3]).join(""));
    published("Endpoint questions", endpointQuestions(run).join(""));
    published("Endpoint responses", endpointResponses(run).join(""));
    // No incoming question at a. At b add reads 6 and 7.
    assert.ok(!askedAny(x.log, ...INCOMING20.filter((y) => y.v === "a").map((y) => y.q)));
    const inc = (v: string) => INCOMING16.filter((y) => y.v === v).map((y) => y.q);
    const end = (from: number, to: number) => ENDPOINT20.slice(from, to).map((y) => y.q);
    assert.deepEqual(pinsAsked(x.log), [...inc("f"), ...end(0, 12), ...inc("b"), ...end(12, 16), ...inc("c"), ...end(16, 20), ...inc("d")]);
    const cw = meter.correct;
    assert.deepEqual([cw.traversal.questions, cw.endpoints.questions, meter.demands], [16, 20, 36]);
    assert.deepEqual([cw.reads, cw.uses, cw.reuses], [10, 16, 6]);
    assert.deepEqual([meter.lookups, meter.verifications, meter.candidates, meter.octets], [72, 78, 161, 45_330]);
    // 51 + 39 + 34 + 34 = 158.
    assert.deepEqual([cw.judgments, cw.rules.predicateRuns, cw.rules.expressions.executed], [4, 6, 158]);
    assert.equal(checkEndpointLinks(run), 11); // received endpoint rows: 1 at demand 1, 2 at 2, then 3, 4, 8, 10, 13, 15, 16, 18
  });
});

describe("§16 slot orders and the proof added on f", () => {
  test("reverse H, then P: each affected demand swaps with its neighbour, keeping its rows; the outputs stay fixed", () => {
    const base = ok(run16(lab(), RULE_EXPECT_W));
    const swap = (dm: number) => dm ^ 1;
    for (const [which, slots] of [["H", { H: [0, 2] }], ["P", { P: [0, 1] }]] as [string, { H?: number[]; P?: number[] }][]) {
      const run = ok(run16(lab(slots), RULE_EXPECT_W));
      assert.deepEqual(outputsOf(run), OUT_W, which);
      const isBody = which === "H";
      const want = READS_W.map((r) => ({ ...r, contributors: r.read.startsWith(isBody ? "body" : "proof")
        ? r.contributors.map((g) => g.map(([dm, rw]) => [swap(dm!), rw]).sort((p, q) => p[0]! - q[0]!)) : r.contributors }));
      assert.deepEqual(readsOf(run), want, which);
      assert.deepEqual(correctionReadMisses(run), MISSES_E.map((m) => (READS_W[m >> 1]!.read.startsWith(isBody ? "body" : "proof") ? swap(m) : m)).sort((p, q) => p - q));
      // The same component and local row behind each union row, by name.
      const named = (r: Correction) => readsOf(r).map((x, i) => x.contributors.map((g) => g.map(([dm, rw]) => {
        const e = correctionEndpoints(r)!;
        const slot = correctionRead(r, i).index === "body" ? e.H : e.P;
        return `${e.columns[slot[correctionReadOf(r, dm!).component]!]}/${rw}`;
      }).sort()));
      assert.deepEqual(named(run), named(base), which);
      checkEndpointLinks(run);
    }
  });

  test("reverse S alone: visit f,b,a,c,d and acquire the fields of b, then f, then a, then c, then d", () => {
    const x = lab({ S: [1, 0] });
    const run = ok(run16(x, RULE_EXPECT_W));
    assert.deepEqual(visitsOf(run), ["f", "b", "a", "c", "d"]);
    assert.deepEqual(outputsOf(run), OUT_W);
    assert.deepEqual(readsOf(run).map((r) => r.read), ["body b", "proof b", "body f", "proof f", "body a", "proof a", "body c", "proof c", "body d", "proof d"]);
    // The same decisions rows use the same named reads.
    const byName = (r: Correction) => fieldsOf(r).map(([pair, ...fs]) => [pair, ...fs.map((s) => {
      const [nm, i] = s.split(":");
      return `${nm}:${readsOf(r)[Number(i)]!.read}`;
    })]);
    assert.deepEqual(byName(run), byName(ok(run16(lab(), RULE_EXPECT_W))));
    checkEndpointLinks(run);
  });

  test("add f and J's proof on f to R under a new revision: a → f is W and ignored; both witnesses lead to J's proof at R", () => {
    const R1: Holdings = { ...R0, rev: "02", holds: ["a", "b", "d", "f"], signs: { ...R0.signs, f: ["J"] } };
    const x = lab({ hold: { R: R1 } });
    const run = ok(run16(x, RULE_EXPECT_W));
    assert.deepEqual(visitsOf(run), ["f", "b", "c", "d"]);
    assert.deepEqual(outputsOf(run), OUT_W0, "the outputs equal those with expected W0");
    assert.equal(bytesOf(judgmentPair(correctionJudgment(run, 0)!)), bytesOf(W));
    // a → f (row 0) has its test 3 witness at group index 2; b → f (row 2) at index 0. Both use read 3, proof of f.
    assert.deepEqual([judgmentSite(correctionJudgment(run, 0)!, 3, 0).witnesses, judgmentSite(correctionJudgment(run, 2)!, 3, 0).witnesses], [[2], [0]]);
    assert.deepEqual([inspectJudgment(correctionJudgment(run, 0)!).disposition, inspectJudgment(correctionJudgment(run, 2)!).disposition], ["ignore", "suppress"]);
    const ts = (k: number) => correctionFields(run, k).find((u) => u.name === TS)!.read;
    assert.deepEqual([ts(0), ts(2)], [3, 3]);
    // J's proof at R: read 3's one union row from R's demand 6, local row 0.
    assert.deepEqual(correctionReadContributors(run, 3, 0), [{ demand: 6, row: 0 }]);
    const dm = demandAt(endpointDemands(run), 6);
    assert.ok(dm.mode === "strict");
    assert.equal(hex(rowEvidence(dm.response, 0).proof!), SIG("J", "f"));
    assert.equal(correctionEndpoints(run)!.columns[correctionEndpoints(run)!.P[correctionReadOf(run, 6).component]!], "R");
    // Withholding R's proof response at f instead gives incomplete.
    const y = lab({ vary: (s) => withhold(s.R!, qProof(R0, f), PROOF_MISS) });
    assert.equal(reason(run16(y, RULE_EXPECT_W)), "incomplete");
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 2: where a missing answer stops exploration

/** Two unequal bodies by K without times, one note pointer each; identified only by the symbolic comparison. */
const NOTE1 = unhex(bodyHex({ pointers: [["note", tg.text("one"), null]] }));
const NOTE2 = unhex(bodyHex({ pointers: [["note", tg.text("two"), null]] }));
const notesCollide = (ref: Uint8Array) => (hex(ref) === sha(NOTE2) ? unhex(sha(NOTE1)) : ref);
/** R's quotes request about d supplies both notes as unused candidates beside its committed empty answer. */
const notesAtRD = (s: Record<string, Store>) => offer(s.R!, qIn(R0, "quotes", d), stipulated(qIn(R0, "quotes", d), NEG_EMPTY), NEG_EMPTY, [NOTE1, NOTE2]);
const notesAtRA = (s: Record<string, Store>) => offer(s.R!, qIn(R0, "quotes", a), stipulated(qIn(R0, "quotes", a), NEG_EMPTY), NEG_EMPTY, [NOTE1, NOTE2]);

/** A symbolic run: only its outcome. */
function symbolic(x: Lab, rule: BoundRule, D: Value = dOf(f), meter = new DemandsWork(), label: ((r: Uint8Array) => Uint8Array) | null = notesCollide) {
  const r = runEndpoints(D, ROLES2(), rule, x.at, x.columns, x.S, x.H, x.P, meter, label);
  if (label !== null) assert.deepEqual(Object.keys(r), ["outcome"], "a symbolic run returns only its outcome");
  return r.outcome;
}
const visitedAt = (log: Call[], letter: string) => askedAny(log, ...INCOMING20.filter((y) => y.v === letter).map((y) => y.q)) ||
  askedAny(log, ...LETTERS.flatMap(() => [qIn(R0, "quotes", REF[letter]!), qIn(L0, "uses", REF[letter]!)]));
const noRetry = (log: Call[]) => {
  const p = pinsAsked(log);
  assert.equal(new Set(p).size, p.length, "no q is asked twice");
};

type Vary = (s: Record<string, Store>) => void;
const LOSSES: { name: string; vary: Vary; rule?: BoundRule; seeds?: string[]; visits: [boolean, boolean, boolean, boolean]; blocked: number; failedReads: number; blockedVisits: number }[] = [
  { name: "withhold L's proof response at a, although R has K", vary: (s) => withhold(s.L!, qProof(L0, a), proofAt(L0, "a").resp, proofAt(L0, "a").bodies),
    visits: [false, true, true, true], blocked: 1, failedReads: 1, blockedVisits: 0 },
  { name: "withhold E's empty body response at a", vary: (s) => withhold(s.E!, qBody(E0, a), BODY_MISS),
    visits: [false, true, true, true], blocked: 1, failedReads: 1, blockedVisits: 0 },
  { name: "withhold L's proof response at c", vary: (s) => withhold(s.L!, qProof(L0, c), proofAt(L0, "c").resp, proofAt(L0, "c").bodies),
    visits: [true, true, false, false], blocked: 2, failedReads: 1, blockedVisits: 0 },
  { name: "same, add seed c", vary: (s) => withhold(s.L!, qProof(L0, c), proofAt(L0, "c").resp, proofAt(L0, "c").bodies), seeds: [f, c],
    visits: [true, true, true, false], blocked: 3, failedReads: 1, blockedVisits: 0 },
  { name: "withhold R's proof response at f", vary: (s) => withhold(s.R!, qProof(R0, f), PROOF_MISS),
    visits: [false, false, false, false], blocked: 2, failedReads: 1, blockedVisits: 0 },
  { name: "withhold L's proof response at f", vary: (s) => withhold(s.L!, qProof(L0, f), PROOF_MISS),
    visits: [false, false, false, false], blocked: 2, failedReads: 1, blockedVisits: 0 },
  { name: "withhold L's quotes response at f", vary: (s) => withhold(s.L!, qIn(L0, "quotes", f), incomingAt(L0, "quotes", f).resp, incomingAt(L0, "quotes", f).bodies),
    visits: [false, false, false, false], blocked: 2, failedReads: 0, blockedVisits: 1 },
  { name: "same, use the two tests of §14 alone", rule: TWO_TESTS,
    vary: (s) => withhold(s.L!, qIn(L0, "quotes", f), incomingAt(L0, "quotes", f).resp, incomingAt(L0, "quotes", f).bodies),
    visits: [true, true, true, true], blocked: 0, failedReads: 0, blockedVisits: 0 },
  { name: "L commits to a complete body miss at a", vary: (s) => offerFresh(s.L!, qBody(L0, a), BODY_MISS, [], "02"),
    visits: [false, true, true, true], blocked: 0, failedReads: 0, blockedVisits: 0 },
  { name: "L reports qualification 2 only for proof at a", vary: (s) => offerFresh(s.L!, qProof(L0, a), proofAt(L0, "a").resp, proofAt(L0, "a").bodies, "02", "02"),
    visits: [true, true, true, true], blocked: 0, failedReads: 0, blockedVisits: 0 },
];

describe("§16 where a missing answer stops exploration", () => {
  for (const S of [[0, 1], [1, 0]]) {
    test(`S = ${S.map((i) => "LR"[i]).join(",")}: the table, symbolic and real, with visits, blocked pairs, failed reads and no retry`, () => {
      for (const row of LOSSES) {
        const rule = row.rule ?? RULE_EXPECT_W;
        const D = dOf(...(row.seeds ?? [f]));
        const sym = lab({ S, vary: (s) => { notesAtRD(s); row.vary(s); } });
        const meter = new DemandsWork();
        const out = symbolic(sym, rule, D, meter);
        const seen = ["a", "b", "c", "d"].map((v) => visitedAt(sym.log, v));
        assert.deepEqual(seen, row.visits, `${row.name}: visits`);
        assert.equal(out, row.visits[3] ? "identity-conflict" : "incomplete", `${row.name}: symbolic`);
        const cw = meter.correct;
        assert.deepEqual([cw.blockedPairs, cw.failedReads, cw.blocked, cw.standing.calls], [row.blocked, row.failedReads, row.blockedVisits, 0], `${row.name}: counts`);
        noRetry(sym.log);
        const real = lab({ S, vary: (s) => { notesAtRD(s); row.vary(s); } });
        assert.equal(reason(run16(real, rule, D)), "incomplete", `${row.name}: real`);
        assert.deepEqual(pinsAsked(real.log), pinsAsked(sym.log), `${row.name}: the same requests`);
      }
    });
  }

  test("with the two tests alone there is no targetSigners: P is never asked at f", () => {
    const x = lab({ vary: (s) => withhold(s.L!, qIn(L0, "quotes", f), incomingAt(L0, "quotes", f).resp, incomingAt(L0, "quotes", f).bodies) });
    assert.equal(symbolic(x, TWO_TESTS), "incomplete");
    assert.ok(!askedAny(x.log, qProof(R0, f), qProof(L0, f)));
    assert.ok(askedAny(x.log, qBody(E0, f), qProof(R0, a)));
  });

  test("the conflict at R's quotes request about a: hidden behind the committed miss, reached by the qualification change", () => {
    for (const [i, want] of [[8, "incomplete"], [9, "identity-conflict"]] as const) {
      const x = lab({ vary: (s) => { notesAtRA(s); LOSSES[i]!.vary(s); } });
      assert.equal(symbolic(x, RULE_EXPECT_W), want, LOSSES[i]!.name);
    }
  });

  test("notes in L's proof reply at a: matching blocks f but all twelve endpoint demands remain; withholding every incoming answer with a hides it", () => {
    const notes = (s: Record<string, Store>, withheld: boolean) => {
      const q = qProof(L0, a);
      const x = proofAt(L0, "a");
      offer(s.L!, q, stipulated(q, x.resp), withheld ? null : x.resp, [...x.bodies, NOTE1, NOTE2]);
    };
    const wq = (s: Record<string, Store>) => withhold(s.L!, qIn(L0, "quotes", f), incomingAt(L0, "quotes", f).resp, incomingAt(L0, "quotes", f).bodies);
    for (const withheld of [false, true]) {
      const x = lab({ vary: (s) => { notes(s, withheld); wq(s); } });
      const meter = new DemandsWork();
      assert.equal(symbolic(x, RULE_EXPECT_W, dOf(f), meter), "identity-conflict", `proof withheld: ${withheld}`);
      // The conflict refuses as soon as the endpoint batch at f finishes, before any judgment there.
      assert.equal(meter.correct.endpoints.questions, 12);
      assert.deepEqual([meter.correct.blocked, meter.correct.judgments, meter.correct.traversal.visits], [0, 0, 1]);
    }
    // Every incoming response at f that supplies a, withheld with its candidates: no pair, no endpoint question.
    const all = lab({ vary: (s) => {
      notes(s, false);
      for (const h of [L0, R0]) for (const role of ["quotes", "uses"]) {
        const y = incomingAt(h, role, f);
        withhold(s[h === L0 ? "L" : "R"]!, qIn(h, role, f), y.resp, y.bodies);
      }
    } });
    const meter = new DemandsWork();
    assert.equal(symbolic(all, RULE_EXPECT_W, dOf(f), meter), "incomplete");
    assert.deepEqual([meter.correct.endpoints.questions, meter.correct.uses, meter.correct.traversal.received], [0, 0, 0]);
  });

  test("one note at a failed incoming request, the other at an endpoint of its surviving sibling", () => {
    for (const rule of [RULE_EXPECT_W, TWO_TESTS]) {
      const split = (s: Record<string, Store>) => {
        const y = incomingAt(R0, "quotes", f);
        withhold(s.R!, qIn(R0, "quotes", f), y.resp, [...y.bodies, NOTE1]);
        offer(s.E!, qBody(E0, a), stipulated(qBody(E0, a), BODY_MISS), BODY_MISS, [NOTE2]);
      };
      const x = lab({ vary: split });
      assert.equal(symbolic(x, rule), "identity-conflict");
      // b is witnessed only by R's quotes answer: only a → f asks, and body(a) at E carries NOTE2.
      assert.ok(askedAny(x.log, qBody(E0, a)) && !askedAny(x.log, qBody(E0, b)));
      assert.equal(reason(run16(lab({ vary: split }), rule)), "incomplete");
    }
  });

  test("the first endpoint loss again with a bad commitment, then with a missing observation proof", () => {
    const q = qProof(L0, a);
    const x = proofAt(L0, "a");
    const variants: Vary[] = [
      (s) => offer(s.L!, q, stipulated(q, PROOF_MISS), x.resp, x.bodies),
      (s) => offer(s.L!, q, stipulated(q, x.resp), x.resp, x.bodies, { o: [] }),
    ];
    for (const v of variants) {
      const y = lab({ vary: (s) => { notesAtRD(s); v(s); } });
      const meter = new DemandsWork();
      assert.equal(symbolic(y, RULE_EXPECT_W, dOf(f), meter), "identity-conflict");
      assert.deepEqual(["a", "b", "c", "d"].map((l) => visitedAt(y.log, l)), [false, true, true, true]);
      assert.deepEqual([meter.correct.blockedPairs, meter.correct.failedReads], [1, 1]);
      assert.equal(reason(run16(lab({ vary: v }), RULE_EXPECT_W)), "incomplete");
    }
  });

  test("a third P name at L's coordinates omits the proof row at c: incomplete, unless its rows agree or its boundary differs", () => {
    const L2 = (signs: Holdings["signs"], boundary = "01"): [string, Holdings] => ["L2", { ...L0, boundary, signs }];
    // Its own pins: a different observation token on every q it answers.
    const own = (s: Record<string, Store>, hold: Record<string, Holdings>) => {
      const h = hold.L2!;
      for (const t of LETTERS) {
        const z = proofAt(h, t);
        offerFresh(s.L2!, qProof(h, REF[t]!), z.resp, z.bodies, "02");
      }
    };
    const omit = lab({ extra: [L2({ a: ["K"] })], P: [1, 0, 3], vary: (s, h) => { own(s, h); notesAtRD(s); } });
    assert.equal(symbolic(omit, RULE_EXPECT_W), "identity-conflict", "L's K proof keeps d → c and the conflict at d is reached");
    assert.ok(visitedAt(omit.log, "d"));
    assert.equal(reason(run16(lab({ extra: [L2({ a: ["K"] })], P: [1, 0, 3], vary: own }), RULE_EXPECT_W)), "incomplete");
    // Equal answers: one union row K at c with both copies, L's and L2's.
    const same = ok(run16(lab({ extra: [L2({ a: ["K"], c: ["K"] })], P: [1, 0, 3], vary: own }), RULE_EXPECT_W));
    const pc = readsOf(same).findIndex((r) => r.read === "proof c");
    const named = (run: Correction, i: number) => correctionReadContributors(run, i, 0).map((x) => {
      const e = correctionEndpoints(run)!;
      return e.columns[e.P[correctionReadOf(run, x.demand).component]!];
    });
    assert.deepEqual(named(same, pc), ["L", "L2"]);
    assert.equal(bytesOf(correctionRead(same, pc).value), clean(HEAD + SET_K + signersP(K)));
    // A different boundary: a different scope, so the omission is permitted; K from L alone.
    const apart = ok(run16(lab({ extra: [L2({ a: ["K"] }, "02")], P: [1, 0, 3], vary: own }), RULE_EXPECT_W));
    assert.deepEqual(named(apart, readsOf(apart).findIndex((r) => r.read === "proof c")), ["L"]);
    assert.deepEqual(outputsOf(apart), OUT_W);
  });
});


// ---------------------------------------------------------------------------------------------
// Evidence 3: selections, widths, shared components, clocks and the endpoint-free rule

/** R with f and J's proof on f, and without b: only a cites f, and a → f is W. */
const R_ONLY_A: Holdings = { source: "52", rev: "02", boundary: "01", holds: ["a", "f"], signs: { a: ["J", "K"], f: ["J"] } };
const namesOf = (mask: number) => FIELD_NAMES.filter((_, e) => (mask & (1 << e)) !== 0);
/** §14: a whole-row equality against expected at the subset's type, then each selected field compared to itself. */
const subsetRule = (mask: number, inside: boolean) => [[
  [eq(rowS, param("expected")), "ignore"],
  ...namesOf(mask).map((name) => [inside ? M(self(pairSel(name))) : self(sel(name)), "ignore"]),
], "dispute"];
const W_FIELDS = { sh: "a", ss: [J, K], th: "f", ts: [J] };
const SIXTEEN = [5_840, "977319a057e7035954ba315051e52f412fa599288b44c3832d9cbed771f9c7e1"] as const;

describe("all sixteen selections on a → f, the two-test policy and slot shapes", () => {
  for (const inside of [false, true]) {
    test(`sixteen subsets ${inside ? "inside matching" : "directly"}: exactly the selected reads, every equality true, the §14 concatenation`, () => {
      const pairs: string[] = [];
      for (let mask = 0; mask < 16; mask += 1) {
        const rule = bindTo(plan(subsetRule(mask, inside), [["expected", "value", pairTy(mask)]]), [["expected", pairValue(mask, "a", "f", W_FIELDS)]]);
        const x = lab({ hold: { R: R_ONLY_A } });
        const meter = new DemandsWork();
        const run = ok(run16(x, rule, dOf(f), meter));
        // Only f is visited: a → f is the one pair and test 0 ignores it.
        assert.deepEqual(visitsOf(run), ["f"]);
        const j = correctionJudgment(run, 0)!;
        assert.deepEqual([inspectJudgment(j).tests, inspectJudgment(j).winner], [Array(1 + namesOf(mask).length).fill(true), 0], `mask ${mask}`);
        if (inside) for (let t = 1; t <= namesOf(mask).length; t += 1) assert.deepEqual(judgmentSite(j, t, 0).witnesses, [0, 1, 2]);
        pairs.push(bytesOf(judgmentPair(j)));
        // Exactly the selected reads, in name order, each in its slot order.
        const want = namesOf(mask).flatMap((name) => {
          const r = REF[name.startsWith("source") ? "a" : "f"]!;
          return name.endsWith("Header") ? [qBody(E0, r), qBody(L0, r)] : [qProof(R_ONLY_A, r), qProof(L0, r)];
        });
        assert.deepEqual(pinsAsked(x.log).slice(4), want, `mask ${mask}: endpoint questions`);
        assert.deepEqual(correctionFields(run, 0).map((u) => u.name), namesOf(mask));
        assert.deepEqual([meter.correct.reads, meter.correct.uses], [namesOf(mask).length, namesOf(mask).length]);
        if (mask > 0) checkEndpointLinks(run);
      }
      const all = pairs.join("");
      assert.deepEqual([all.length / 2, sha(all)], [...SIXTEEN]);
    });
  }

  test("the two-test policy: missing proofs at f cannot affect it, and it never asks for them", () => {
    const x = lab({ vary: (s) => { withhold(s.R!, qProof(R0, f), PROOF_MISS); withhold(s.L!, qProof(L0, f), PROOF_MISS); } });
    const run = ok(run16(x, TWO_TESTS));
    assert.deepEqual(outputsOf(run), OUT_W, "every pair suppresses: T0 false, T1 true on equal claimed authors");
    assert.ok(!askedAny(x.log, qProof(R0, f), qProof(L0, f)));
    // Three fields per pair: a → f asks body a, proof a, body f; b → f adds body b, proof b; and so on.
    assert.deepEqual(readsOf(run).map((r) => r.read), ["body a", "proof a", "body f", "body b", "proof b", "body c", "proof c", "body d", "proof d"]);
  });

  test("unequal widths: H = E, L and P = R alone; reads concatenate their demands", () => {
    const x = lab({ P: [1] });
    const run = ok(run16(x, RULE_EXPECT_W));
    // Body reads two demands, proof reads one: firsts 0, 2, 3, 5, 6, 8, 9, 11 for the first eight reads of §16.
    // d is never reached (below), so reads 8 and 9 never exist.
    assert.deepEqual(readsOf(run).map((r) => [r.read, r.first, r.count]), READS_W.slice(0, 8).map((r, i) => [r.read, Math.floor(i / 2) * 3 + (i % 2) * 2, 2 - (i % 2)]));
    assert.equal(demandCount(endpointDemands(run)), 12);
    // Without L in P, c has no signer: c → a and c → b ignore by test 1 (K not in {}), so a and b's citer c is never followed.
    assert.deepEqual(visitsOf(run), ["f", "a", "b"]);
    checkEndpointLinks(run);
  });

  test("one component in all three slots, and a shared Ref with different body and proof answers", () => {
    const U: Holdings = { source: "55", rev: "01", boundary: "01", holds: ["f", "a", "b", "c", "d"], signs: { f: ["K"], a: ["K"], b: ["K"], c: ["K"], d: ["K"] } };
    const x = lab({ hold: { L: U }, S: [0], H: [0], P: [0] });
    const run = ok(run16(x, RULE_EXPECT_W));
    // Every pair has K on both sides and both headers: test 2 suppresses each, as in §16. U's quotes answer at f
    // lists b (position 0, context None) before a (position 2, Some "c"), so b is encountered first.
    assert.deepEqual([visitsOf(run), outputsOf(run)], [["f", "b", "a", "c", "d"], OUT_W]);
    assert.deepEqual([demandCount(inspectCorrection(run).demands), demandCount(endpointDemands(run))], [10, 10]);
    // In §16, f's body read hits at E while its proof read misses at both: two reads of one Ref.
    const w = ok(run16(lab(), RULE_EXPECT_W));
    assert.deepEqual([correctionRead(w, 2).index, correctionRead(w, 3).index, hex(correctionRead(w, 2).ref) === hex(correctionRead(w, 3).ref)], ["body", "proof", true]);
    assert.deepEqual([correctionRead(w, 2).rows, correctionRead(w, 3).rows], [1, 0]);
    // L's two demands about f are separate: body at 5, proof at 7.
    assert.deepEqual([correctionReadOf(w, 5), correctionReadOf(w, 7)], [{ read: 2, component: 1, rows: 0 }, { read: 3, component: 1, rows: 0 }]);
  });

  test("a cutoff on L and a common validity clock reach every endpoint question; untimed bodies keep every answer", () => {
    const at = 5n;
    const Lc: Holdings = { ...L0, cutoffs: [[3, 0n, true]] };
    const x = lab({ hold: { L: Lc }, at });
    const run = ok(run16(x, RULE_EXPECT_W));
    assert.deepEqual(outputsOf(run), OUT_W);
    const want = READS.flatMap(([index, letter]) => (index === "body" ? [E0, Lc] : [R0, Lc]).map((h) => (index === "body" ? qBody : qProof)(h, REF[letter]!, at)));
    assert.deepEqual(endpointQuestions(run), want);
    assert.ok(endpointQuestions(run).every((q, p) => q !== ENDPOINT20[p]!.q), "every endpoint q carries the clock");
  });

  test("an endpoint-free rule against 3.31 on the §13 graph: the same outcomes, requests and judgments, also with a failed request", () => {
    const U = eq(field(field(rowS, "p"), "role"), param("wanted"));
    const C = eq(field(field(rowS, "p"), "context"), lit(make(option({ kind: "text" }), { kind: "some", value: { kind: "text", value: "c" } })));
    const Q = eq(field(field(rowS, "p"), "role"), lit(textValue("quotes")));
    const MU = M(U);
    const RULE13 = [[[M(and(U, C)), "ignore"], [and(M(U), M(C)), "dispute"], [or(lit(TRUE), M(Q)), "suppress"],
      [["if", lit(FALSE), M(U), eq(sel("source"), lit(make({ kind: "ref" }, refT(a))))], "ignore"], [or(MU, MU), "suppress"]], "dispute"];
    const rule = bindTo(plan(RULE13, [["wanted", "value", { kind: "text" }]]), [["wanted", textValue("uses")]]);
    const judged = (run: Correction) => Array.from({ length: inspectCorrection(run).pairs }, (_, k) => {
      const j = correctionJudgment(run, k)!;
      return [inspectJudgment(j), Array.from({ length: 5 }, (_, t) => t), bytesOf(judgmentPair(j))];
    });
    for (const vary of [() => {}, (s: Record<string, Store>) => withhold(s.L!, qIn(L0, "quotes", f), incomingAt(L0, "quotes", f).resp, incomingAt(L0, "quotes", f).bodies)]) {
      const x = lab({ vary });
      const y = lab({ vary });
      const m1 = new DemandsWork();
      const m2 = new DemandsWork();
      const one = correctByRule(dOf(f), ROLES2(), rule, null, [y.columns[0]!, y.columns[1]!], m1);
      const two = run16(x, rule, dOf(f), m2);
      assert.equal(reason(two), reason(one));
      assert.deepEqual(x.log.map((z) => z.arg), y.log.map((z) => z.arg), "the same calls in the same order");
      assert.equal(m2.correct.endpoints.questions, 0);
      if (one.ok && two.ok) {
        assert.deepEqual(judged(two.run), judged(one.run));
        assert.deepEqual(outputsOf(two.run), outputsOf(one.run));
        assert.deepEqual(correctionFields(two.run, 0), []);
      } else {
        // 3.31 skips the blocked visit's rows; this call groups them to ask for endpoints: R's quotes answer (b, a)
        // and both uses answers (a twice each), six rows.
        assert.deepEqual([m1.correct.blocked, m2.correct.blocked, m1.correct.traversal.received, m2.correct.traversal.received], [1, 1, 0, 6]);
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 4: operands, handles, slots, hostile inputs, inspection and limits

const boom = new Error("boom");
const untouchable = () => new Proxy([], { get: () => { throw boom; }, has: () => { throw boom; }, getOwnPropertyDescriptor: () => { throw boom; } });
const isType = (fn: () => unknown, what: string) => assert.throws(fn, (e) => e instanceof TypeError && e !== boom, what);
const call = (x: Lab, o: Partial<{ D: unknown; roles: unknown; rule: unknown; at: unknown; columns: unknown; S: unknown; H: unknown; P: unknown; meter: unknown }>) =>
  correctEndpoints((o.D ?? dOf(f)) as Value, (o.roles ?? ROLES2()) as Value, (o.rule ?? RULE_EXPECT_W) as BoundRule, ("at" in o ? o.at : null) as bigint | null,
    (o.columns ?? x.columns) as Column[], (o.S ?? x.S) as number[], (o.H ?? x.H) as number[], (o.P ?? x.P) as number[], (o.meter ?? new DemandsWork()) as DemandsWork);

describe("operands, handles and slots before any callback", () => {
  test("the rule handle first: forged, proxied, plan, fallback text and judgment, even with untouchable inputs", () => {
    const j = correctionJudgment(ok(run16(lab(), RULE_EXPECT_W)), 0)!;
    for (const [bad, what] of [[{}, "object"], [null, "null"], ["suppress", "text"], [new Proxy(RULE_EXPECT_W, {}), "proxy"], [PLAN_W, "plan"], [j, "judgment"]] as const) {
      isType(() => correctEndpoints(untouchable() as unknown as Value, untouchable() as unknown as Value, bad as unknown as BoundRule, null,
        untouchable() as unknown as Column[], untouchable() as unknown as number[], untouchable() as unknown as number[], untouchable() as unknown as number[]), what);
    }
    // 3.31 keeps its stop on a rule needing H or P, before the slot.
    assert.throws(() => correctByRule(dOf(f), ROLES2(), RULE_EXPECT_W, null, untouchable() as unknown as Column[]), Unimplemented);
  });

  test("then D, roles, meter, schemas and clock; then the column count and S, H, P in order, each length before its entries", () => {
    const x = lab();
    isType(() => call(x, { D: {} }), "D");
    isType(() => call(x, { roles: dOf(f) }), "roles schema");
    isType(() => call(x, { D: ROLES2() }), "D schema");
    isType(() => call(x, { meter: new Proxy(new DemandsWork(), {}) }), "meter");
    isType(() => call(x, { at: 5 }), "clock");
    isType(() => call(x, { columns: {} }), "columns");
    assert.throws(() => call(x, { columns: new Array(1_025) }), ExecutionLimit);
    // S is read before H and H before P: a bad S leaves untouchable H and P unread.
    for (const bad of [[], [0, 0], [3], [-1], [0.5], ["0"], [, 1], {}]) {
      isType(() => call(x, { S: bad, H: untouchable(), P: untouchable() }), `S ${JSON.stringify(bad)}`);
      isType(() => call(x, { H: bad, P: untouchable() }), `H ${JSON.stringify(bad)}`);
      isType(() => call(x, { P: bad }), `P ${JSON.stringify(bad)}`);
    }
    const inherited = [0];
    Object.setPrototypeOf(inherited, Object.assign(Object.create(Array.prototype), { 1: 1 }));
    inherited.length = 2;
    isType(() => call(x, { S: inherited }), "an inherited entry");
    assert.throws(() => call(x, { S: new Array(1_025), H: untouchable() }), ExecutionLimit);
    // A length is checked before any entry: a long proxy with throwing entries stops at the limit.
    const long = new Proxy(new Array(1_025), { get: (t, k) => (k === "length" ? 1_025 : (() => { throw boom; })()), getOwnPropertyDescriptor: () => { throw boom; } });
    assert.throws(() => call(x, { P: long }), ExecutionLimit);
    assert.equal(x.log.length, 0, "no callback ran");
  });

  test("the seed reservation before any column entry; every column after the slots; distinct names; a malformed last column", () => {
    const x = lab();
    const many = dOf(...Array.from({ length: 257 }, (_, i) => sha(i.toString(16).padStart(4, "0"))));
    // 257 seeds × 2 roles × 2 columns = 1,028 > 1,024 demands, before any column is read.
    assert.throws(() => call(x, { D: many, columns: [x.columns[0], x.columns[1], untouchable()] }), ExecutionLimit);
    isType(() => call(x, { columns: [x.columns[0], x.columns[1], { ...x.columns[2]!, name: "L" }] }), "duplicate names");
    isType(() => call(x, { columns: [x.columns[0], x.columns[1], { ...x.columns[2]!, pins: 1 }] }), "a malformed last column");
    // Even empty D, zero roles and an endpoint-free plan check every column.
    isType(() => call(x, { D: dOf(), roles: rolesOf(), rule: TWO_TESTS, columns: [x.columns[0], x.columns[1], { ...x.columns[2]!, lookup: null }] }), "empty operands");
    isType(() => call(x, { columns: [x.columns[0], x.columns[1], x.columns[2], { ...x.columns[2]!, name: "Z", answer: undefined }], S: [0, 1], H: [2, 3] }), "a referenced column without answer");
    assert.equal(x.log.length, 0);
    // An unreferenced column is never asked for its answer function.
    const y = lab();
    const spare = { ...y.columns[2]!, name: "Spare", get answer(): never { throw boom; } };
    ok(call(y, { columns: [...y.columns, spare] }));
  });

  test("each caller field, length and own entry read once per appearance", () => {
    const x = lab();
    const reads: string[] = [];
    const counted = (c: Column, n: string) => new Proxy(c, { get: (t, k, r) => { reads.push(`${n}.${String(k)}`); return Reflect.get(t, k, r); } });
    const slotReads: string[] = [];
    const slot = (xs: number[], n: string) => new Proxy(xs, { get: (t, k, r) => { if (typeof k === "string") slotReads.push(`${n}.${k}`); return Reflect.get(t, k, r); } });
    ok(call(x, { columns: x.columns.map((c, i) => counted(c, "LRE"[i]!)), S: slot([0, 1], "S"), H: slot([2, 0], "H"), P: slot([1, 0], "P") }));
    const per = (n: string) => reads.filter((r) => r.startsWith(`${n}.`)).map((r) => r.slice(2));
    for (const n of ["L", "R", "E"]) assert.deepEqual(per(n), ["name", "source", "revision", "boundary", "cutoffs", "pins", "lookup", "answer"], n);
    assert.deepEqual(slotReads.filter((r) => !r.endsWith(".constructor")), ["S.length", "S.0", "S.1", "H.length", "H.0", "H.1", "P.length", "P.0", "P.1"]);
  });
});

describe("empty operands, the empty role and inspection", () => {
  test("empty D, zero roles and the empty Text role", () => {
    const x = lab();
    const empty = ok(call(x, { D: dOf() }));
    assert.deepEqual([inspectCorrection(empty).visits, correctionEndpoints(empty)!.reads, x.log.length], [0, 0, 0]);
    const zero = ok(call(x, { roles: rolesOf() }));
    assert.deepEqual([inspectCorrection(zero).visits, bytesOf(inspectStanding(inspectCorrection(zero).standing).survivors)], [0, survivorsHex([f])]);
    assert.equal(x.log.length, 0, "zero roles: every seed stands, nothing is asked");
    const y = lab();
    const blank = ok(call(y, { roles: rolesOf("") }));
    // The empty Text still asks at f in both components and keeps both misses; no pair, no endpoint question.
    assert.deepEqual(pinsAsked(y.log), [qIn(L0, "", f), qIn(R0, "", f)]);
    assert.deepEqual([correctionMisses(blank), correctionEndpoints(blank)!.reads], [[0, 1], 0]);
  });

  test("inspection copies, bad positions, other entry points and armed routes", () => {
    const x = lab();
    const run = ok(run16(x, RULE_EXPECT_W));
    x.armed.on = true;
    const r = correctionRead(run, 0);
    r.ref.fill(0);
    assert.equal(hex(correctionRead(run, 0).ref), a);
    const e = correctionEndpoints(run)!;
    e.S.push(9);
    e.columns[0] = "X";
    assert.deepEqual([correctionEndpoints(run)!.S, correctionEndpoints(run)!.columns], [[0, 1], ["L", "R", "E"]]);
    correctionReadUses(run, 6).pop();
    assert.equal(correctionReadUses(run, 6).length, 3);
    for (const [fn, what] of [
      [() => correctionRead(run, 10), "read"], [() => correctionRead(run, -1), "negative"], [() => correctionRead(run, 0.5), "fraction"],
      [() => correctionReadOf(run, 20), "demand"], [() => correctionReadContributors(run, 0, 1), "union row"], [() => correctionReadRow(run, 0, 0), "a miss has no row"],
      [() => correctionElementRows(run, 3, 0), "no element"], [() => correctionRowElement(run, 3, 0), "no union row"],
      [() => correctionFields(run, 5), "decisions row"], [() => correctionReadUses(run, 10), "read"], [() => correctionRead(run, "0" as unknown as number), "text"],
    ] as const) assert.throws(fn, RangeError, what);
    // A 3.31 run has no endpoint state.
    const old = ok(correctByRule(dOf(f), ROLES2(), TWO_TESTS_FREE, null, lab().columns.slice(0, 2)));
    assert.equal(correctionEndpoints(old), null);
    assert.deepEqual(correctionFields(old, 0), []);
    isType(() => correctionRead(old, 0), "a 3.31 run");
    isType(() => correctionRead({} as Correction, 0), "a forged run");
  });

  test("host exceptions propagate unchanged; a changed earlier reply and a later route change nothing", () => {
    const x = lab({ vary: (s) => s.L!.pins.set(qProof(L0, a), () => { throw boom; }) });
    assert.throws(() => run16(x, RULE_EXPECT_W), (e) => e === boom);
    // The answer object handed back is changed after the call, and later calls see a replaced route table.
    let kept: { response: Uint8Array | null } | null = null;
    const y = lab();
    const answer = y.columns[2]!.answer!;
    y.columns[2] = { ...y.columns[2]!, answer: (q) => { const r = answer(q); kept = r as { response: Uint8Array | null }; return r; } };
    const pins = y.columns[0]!.pins;
    // Each pin call of L zeroes E's last reply and replaces every entry of the column array the caller passed.
    y.columns[0] = { ...y.columns[0]!, pins: (q) => {
      kept?.response?.fill(0);
      for (let i = 0; i < 3; i += 1) y.columns[i] = untouchable() as unknown as Column;
      return pins(q);
    } };
    const run = ok(correctEndpoints(dOf(f), ROLES2(), RULE_EXPECT_W, null, y.columns, y.S, y.H, y.P));
    assert.deepEqual(outputsOf(run), OUT_W);
    published("Endpoint responses", endpointResponses(run).join(""));
  });

  test("nested and repeated calls on one cumulative meter keep independent state and allowances", () => {
    const meter = new DemandsWork();
    let inner: CorrectionResult | null = null;
    const x = lab();
    const pins = x.columns[1]!.pins;
    x.columns[1] = { ...x.columns[1]!, pins: (q) => {
      if (inner === null) inner = run16(lab(), RULE_EXPECT_W0, dOf(f), meter);
      return pins(q);
    } };
    const outer = ok(correctEndpoints(dOf(f), ROLES2(), RULE_EXPECT_W, null, x.columns, x.S, x.H, x.P, meter));
    assert.deepEqual(outputsOf(outer), OUT_W);
    assert.deepEqual(outputsOf(ok(inner!)), OUT_W0);
    // Cumulative counts: 10 + 10 reads, 20 + 16 uses, 5 + 4 judgments; each call its own 40 and 36 demands within 1,024.
    assert.deepEqual([meter.correct.reads, meter.correct.uses, meter.correct.judgments, meter.demands, meter.correct.endpointCalls], [20, 36, 9, 76, 2]);
    // Two runs that each fit a lowered step allowance of 192 on one meter.
    const lim: EndpointLimits = { joint: LIMITS, rule: { ...RULE_LIMITS, steps: 192 }, pairNodes: 65_536 };
    const m2 = new DemandsWork();
    for (let i = 0; i < 2; i += 1) {
      const y = lab();
      assert.equal(runEndpoints(dOf(f), ROLES2(), RULE_EXPECT_W, null, y.columns, y.S, y.H, y.P, m2, null, lim).outcome, "passed");
    }
    assert.equal(m2.correct.rules.expressions.executed, 384);
  });
});

/** The endpoint-free 3.31 rule used for the old entry point above. */
const TWO_TESTS_FREE = bindTo(plan([[[eq(sel("source"), sel("target")), "ignore"]], "suppress"]));

describe("limits: the evidence-table totals fit and one less stops", () => {
  const go = (lim: { joint?: Partial<typeof LIMITS>; rule?: unknown; pairNodes?: number }, rule = RULE_EXPECT_W) => {
    const x = lab();
    const limits: EndpointLimits = { joint: { ...LIMITS, ...(lim.joint ?? {}) }, rule: lim.rule ?? RULE_LIMITS, pairNodes: lim.pairNodes ?? 65_536 };
    try {
      return { out: runEndpoints(dOf(f), ROLES2(), rule, null, x.columns, x.S, x.H, x.P, new DemandsWork(), null, limits).outcome, x };
    } catch (e) {
      if (e instanceof ExecutionLimit) return { out: "limit", x };
      throw e;
    }
  };
  test("demands 40, candidates 178, octets 50,090 and steps 192", () => {
    for (const [joint, n] of [["demands", 40], ["candidates", 178], ["octets", 50_090]] as const) {
      assert.equal(go({ joint: { [joint]: n } }).out, "passed", `${joint} ${n}`);
      assert.equal(go({ joint: { [joint]: n - 1 } }).out, "limit", `${joint} ${n - 1}`);
    }
    assert.equal(go({ rule: { ...RULE_LIMITS, steps: 192 } }).out, "passed");
    assert.equal(go({ rule: { ...RULE_LIMITS, steps: 191 } }).out, "limit");
  });

  test("at f, 15 demands stop before any endpoint pin; 16 allow all twelve before the queue needs more", () => {
    const fifteen = go({ joint: { demands: 15 } });
    assert.equal(fifteen.out, "limit");
    assert.deepEqual(pinsAsked(fifteen.x.log), INCOMING20.slice(0, 4).map((y) => y.q));
    const sixteen = go({ joint: { demands: 16 } });
    assert.equal(sixteen.out, "limit");
    assert.deepEqual(pinsAsked(sixteen.x.log), [...INCOMING20.slice(0, 4).map((y) => y.q), ...ENDPOINT20.slice(0, 12).map((y) => y.q)]);
  });

  test("each selected endpoint counts in the expanded pair even on reuse", () => {
    // 31 type nodes, record and two Refs, two present untimed headers (9 each)
    // and two Set containers cost 54 before signers. In encounter order the
    // signer counts are 2+0, 1+0, 1+2, 1+1, 1+1. The first excess at 56 is c → a.
    assert.equal(go({ pairNodes: 57 }).out, "passed");
    const x = lab();
    const meter = new DemandsWork();
    const limits = { joint: LIMITS, rule: RULE_LIMITS, pairNodes: 56 };
    assert.throws(() => runEndpoints(dOf(f), ROLES2(), RULE_EXPECT_W, null, x.columns, x.S, x.H, x.P, meter, null, limits), ExecutionLimit);
    assert.equal(meter.correct.judgments, 2);
  });

  test("a resolved pair above a lowered node limit stops before its judgment; the default fits", () => {
    const meter = new DemandsWork();
    const x = lab();
    assert.throws(() => runEndpoints(dOf(f), ROLES2(), RULE_EXPECT_W, null, x.columns, x.S, x.H, x.P, meter, null, { joint: LIMITS, rule: RULE_LIMITS, pairNodes: 0 }), ExecutionLimit);
    assert.equal(meter.correct.judgments, 0);
    assert.throws(() => runEndpoints(dOf(f), ROLES2(), RULE_EXPECT_W, null, x.columns, x.S, x.H, x.P, meter, null, { joint: LIMITS, rule: RULE_LIMITS, pairNodes: 65_537 }), TypeError);
  });

  test("one fraction allowance across S and H: each delivery of a wide body fits alone, the two together stop", () => {
    // X(w) = 256^(w−1) has w magnitude octets; the reduced Number X(800)/(X(800) + 1) costs 800 × 800 = 640,000 units.
    const X = (w: number) => 1n << BigInt(8 * (w - 1));
    const T_SPEC: BodySpec = { pointers: [["finding", tg.text("t"), null]] };
    const T = unhex(bodyHex(T_SPEC));
    const t = sha(T);
    const C_SPEC: BodySpec = { pointers: [["uses", tg.ref(t), null], ["x", tg.num(X(800), X(800) + 1n), null]] };
    const CB = unhex(bodyHex(C_SPEC));
    const cc = sha(CB);
    const E_SPEC: BodySpec = { pointers: [["uses", tg.ref(cc), null]] };
    const EB = unhex(bodyHex(E_SPEC));
    const ee = sha(EB);
    const V: Holdings = { source: "56", rev: "01", boundary: "01", holds: [], signs: {} };
    const s: Store = { pins: new Map(), held: new Map(), answers: new Map() };
    const inc = (target: string, citer: string | null, spec: BodySpec | null, body: Uint8Array | null) => offerFresh(s, qIn(V, "uses", target),
      citer === null ? NEG_EMPTY : response(RT, POINTER_T, [row(roleKey("uses", target), pointer(null, 0, citer, "uses", tg.ref(target)))]),
      body === null ? [] : [body]);
    inc(t, cc, C_SPEC, CB);
    inc(cc, ee, E_SPEC, EB);
    inc(ee, null, null, null);
    for (const [r, spec, body] of [[t, T_SPEC, T], [cc, C_SPEC, CB]] as const) {
      offerFresh(s, qBody(V, r), response(REF_KEY_T, HEADER_T, [row(refKey(r), header(r, spec))]), [body]);
    }
    const col = () => column("V", V, s, [], { on: false });
    const one = (name: string) => bindTo(plan([[[self(sel(name)), "ignore"]], "ignore"]));
    const runWith = (D: string, name: string) => {
      const meter = new DemandsWork();
      try {
        const r = correctEndpoints(dOf(D), rolesOf("uses"), one(name), null, [col()], [0], [0], [0], meter);
        return { out: reason(r), fractions: meter.work.fractions };
      } catch (e) {
        if (e instanceof ExecutionLimit) return { out: "limit", fractions: meter.work.fractions };
        throw e;
      }
    };
    // S alone: incoming at t delivers c; the target header reads only t.
    const sAlone = runWith(t, TH);
    // H alone: from seed c, incoming delivers e; the target header reads c's body.
    const hAlone = runWith(cc, TH);
    assert.deepEqual([sAlone.out, hAlone.out], ["passed", "passed"]);
    assert.ok(sAlone.fractions >= 640_000 && sAlone.fractions <= FRACTION_BUDGET && hAlone.fractions >= 640_000 && hAlone.fractions <= FRACTION_BUDGET);
    // Together: incoming at t delivers c in S and the source header reads c again in H.
    assert.equal(runWith(t, SH).out, "limit");
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 5: one small named case per probed fault (each also guards the behavior in the suite)

const withheldLQ = (s: Record<string, Store>) => withhold(s.L!, qIn(L0, "quotes", f), incomingAt(L0, "quotes", f).resp, incomingAt(L0, "quotes", f).bodies);
const realCounts = (vary: Vary, rule: BoundRule = RULE_EXPECT_W, D = dOf(f)) => {
  const x = lab({ vary });
  const meter = new DemandsWork();
  const out = reason(run16(x, rule, D, meter));
  return { out, x, cw: meter.correct, meter };
};

describe("probes", () => {
  test("probe A1: a visit blocked by matching still asks its twelve endpoint demands", () => {
    const { out, cw } = realCounts(withheldLQ);
    assert.deepEqual([out, cw.endpoints.questions, cw.blocked, cw.blockedPairs, cw.judgments], ["incomplete", 12, 1, 2, 0]);
  });
  test("probe A2: a field used only behind a true disjunction is still asked", () => {
    const x = lab();
    const run = ok(run16(x, RULE_EXPECT_W));
    assert.ok(askedAny(x.log, qProof(R0, f), qProof(L0, f)));
    assert.equal(correctionRead(run, 3).index, "proof");
  });
  test("probe A3: an ignored pair keeps its field uses", () => {
    const run = ok(run16(lab(), RULE_EXPECT_W0));
    assert.deepEqual(correctionReadUses(run, 1), [{ decision: 0, name: SS }]);
    assert.equal(correctionFields(run, 0).length, 4);
  });
  test("probe A4: a rule without matching judges witnessed pairs despite a failed sibling", () => {
    const { out, cw } = realCounts(withheldLQ, TWO_TESTS);
    assert.deepEqual([out, cw.blocked, cw.blockedPairs, cw.judgments], ["incomplete", 0, 0, 5]);
  });
  test("probe A5: a pair missing one endpoint response is not followed", () => {
    const { out, cw, x } = realCounts(LOSSES[0]!.vary);
    assert.deepEqual([out, cw.blockedPairs, visitedAt(x.log, "a")], ["incomplete", 1, false]);
  });
  test("probe B1: a failed read is never retried", () => {
    const { cw, x } = realCounts(LOSSES[2]!.vary);
    noRetry(x.log);
    // Reads 0–5 at f and 6–7 at a; b reuses the failed proof of c.
    assert.deepEqual([cw.endpoints.questions, cw.failedReads, cw.blockedPairs], [16, 1, 2]);
  });
  test("probe B2: reads persist across visits", () => {
    const meter = new DemandsWork();
    ok(run16(lab(), RULE_EXPECT_W, dOf(f), meter));
    assert.deepEqual([meter.correct.reads, meter.correct.reuses, meter.correct.endpoints.questions], [10, 10, 20]);
  });
  test("probe B3: one read serves the source and the target uses of its Ref", () => {
    const meter = new DemandsWork();
    const run = ok(run16(lab(), RULE_EXPECT_W, dOf(f), meter));
    assert.deepEqual(correctionReadUses(run, 7).map((u) => u.name), [SS, SS, TS]);
    assert.equal(meter.correct.reads, 10);
  });
  test("probe B4: the body and the proof of one Ref are separate reads", () => {
    const run = ok(run16(lab(), RULE_EXPECT_W));
    assert.deepEqual([2, 3].map((i) => [correctionRead(run, i).index, nameOf(hex(correctionRead(run, i).ref))]), [["body", "f"], ["proof", "f"]]);
  });
  test("probe B5: two names at equal coordinates keep separate component demands", () => {
    const L2: Holdings = { ...L0, signs: { a: ["K"], c: ["K"] } };
    const own = (s: Record<string, Store>) => {
      for (const t of LETTERS) { const z = proofAt(L2, t); offerFresh(s.L2!, qProof(L2, REF[t]!), z.resp, z.bodies, "02"); }
    };
    const x = lab({ extra: [["L2", L2]], P: [1, 0, 3], vary: own });
    const run = ok(run16(x, RULE_EXPECT_W));
    assert.equal(demandCount(endpointDemands(run)), 25);
    // Each proof read asks L2 through its own route: five answers, one per proof read.
    assert.equal(x.log.filter((c) => c.route === "L2" && c.kind === "answer").length, 5);
    assert.deepEqual(correctionReadContributors(run, 1, 1).map((x) => correctionReadOf(run, x.demand).component), [0, 1, 2]);
  });
  test("probe B6: P is routed by its own column positions", () => {
    published("Endpoint questions", endpointQuestions(ok(run16(lab(), RULE_EXPECT_W))).join(""));
  });
  test("probe C1: a committed body miss gives None, never the body seen in an incoming answer", () => {
    const { x, cw } = realCounts(LOSSES[8]!.vary);
    assert.deepEqual([visitedAt(x.log, "a"), cw.judgments], [false, 4]);
  });
  test("probe C2: a provable omission neither fails an input nor blocks a pair", () => {
    const { x, cw, out } = realCounts(LOSSES[8]!.vary);
    assert.deepEqual([out, cw.failedReads, cw.blockedPairs, ["b", "c", "d"].map((l) => visitedAt(x.log, l))], ["incomplete", 0, 0, [true, true, true]]);
  });
  test("probe C3: a qualification disagreement blocks nothing", () => {
    const { x, cw, out } = realCounts(LOSSES[9]!.vary);
    assert.deepEqual([out, cw.blocked, cw.blockedPairs, ["a", "b", "c", "d"].map((l) => visitedAt(x.log, l))], ["incomplete", 0, 0, [true, true, true, true]]);
  });
  test("probe C4: candidates of a failed endpoint request still enter the comparison", () => {
    const q = qProof(L0, a);
    const y = proofAt(L0, "a");
    const x = lab({ vary: (s) => { offer(s.L!, q, stipulated(q, y.resp), null, [...y.bodies, NOTE1, NOTE2]); withheldLQ(s); } });
    assert.equal(symbolic(x, RULE_EXPECT_W), "identity-conflict");
  });
  test("probe C5: implied rows are checked across S and H together", () => {
    // Only sourceHeader: L's incoming rows supported by a imply a Header at L's body question about a.
    const shOnly = bindTo(plan([[[caseOf(sel(SH), lit(TRUE), "s", lit(FALSE)), "ignore"]], "suppress"]));
    assert.equal(realCounts(LOSSES[8]!.vary, shOnly).out, "incomplete");
    assert.equal(realCounts(() => {}, shOnly).out, "passed");
  });
  test("probe D1: every use of a read is kept", () => {
    const run = ok(run16(lab(), RULE_EXPECT_W));
    assert.deepEqual(correctionReadUses(run, 6).map((u) => [u.decision, u.name]), [[1, SH], [0, SH], [3, TH]]);
  });
  test("probe D2: both copies of one proof are kept", () => {
    const run = ok(run16(lab(), RULE_EXPECT_W));
    assert.deepEqual(correctionReadContributors(run, 1, 1), [{ demand: 2, row: 1 }, { demand: 3, row: 0 }]);
  });
  test("probe D3: a use names its decisions row, not its encounter number", () => {
    const run = ok(run16(lab(), RULE_EXPECT_W));
    assert.deepEqual(correctionReadUses(run, 1).map((u) => [u.decision, u.name]), [[4, SS], [1, TS]]);
  });
  test("probe D4: one demand allowance across the incoming and endpoint batches", () => {
    const x = lab();
    assert.throws(() => runEndpoints(dOf(f), ROLES2(), RULE_EXPECT_W, null, x.columns, x.S, x.H, x.P, new DemandsWork(), null,
      { joint: { ...LIMITS, demands: 15 }, rule: RULE_LIMITS, pairNodes: 65_536 }), ExecutionLimit);
    assert.equal(pinsAsked(x.log).length, 4);
  });
  test("probe D5: one step allowance across visits", () => {
    const x = lab();
    assert.throws(() => runEndpoints(dOf(f), ROLES2(), RULE_EXPECT_W, null, x.columns, x.S, x.H, x.P, new DemandsWork(), null,
      { joint: LIMITS, rule: { ...RULE_LIMITS, steps: 191 }, pairNodes: 65_536 }), ExecutionLimit);
  });
});

describe("ownership of resolved endpoint pairs", () => {
  test("both Ref inputs require exactly 32 octets even with a shadowed length", () => {
    const session = startEndpointRule(TWO_TESTS_FREE);
    for (const size of [31, 33]) {
      const bad = Object.defineProperty(new Uint8Array(size), "length", { value: 32 });
      assert.throws(() => session.pair(bad, unhex(f), [], new EndpointWork()), TypeError);
      assert.throws(() => session.pair(unhex(a), bad, [], new EndpointWork()), TypeError);
    }
  });

  test("a resolved pair snapshots both Refs before reading the first selected field", () => {
    const session = startEndpointRule(RULE_EXPECT_W);
    const run = ok(run16(lab(), RULE_EXPECT_W));
    const fields = [0, 1, 2, 3].map((i) => correctionRead(run, i).value);
    const source = unhex(a);
    const target = unhex(f);
    const first = fields[0]!;
    Object.defineProperty(fields, 0, { get() {
      source.fill(0);
      target.fill(1);
      return first;
    } });
    assert.equal(bytesOf(session.pair(source, target, fields, new EndpointWork())), bytesOf(W0));
  });

  test("an inherited projection cannot fill a missing field", () => {
    const fields = [correctionRead(ok(run16(lab(), RULE_EXPECT_W)), 0).value];
    const inherited = Object.setPrototypeOf([], fields);
    const session = startEndpointRule(bindTo(plan([[[eq(sel(SH), sel(SH)), "ignore"]], "dispute"])));
    assert.throws(() => session.pair(unhex(a), unhex(f), inherited, new EndpointWork()), TypeError);
  });

  test("one-key union reads the response count once and checks it against the slot", () => {
    const run = ok(run16(lab(), RULE_EXPECT_W));
    const item = correctionRead(run, 0).union;
    let reads = 0;
    const values = new Proxy([item], { get(xs, k) {
      if (k === "length") reads++;
      return Reflect.get(xs, k);
    } });
    const m = new DemandsWork();
    const built = endpointUnion("body", unhex(a), values, 1, m.value, m.strict);
    assert.equal(reads, 1);
    assert.equal(bytesOf(built.value), bytesOf(item));
    assert.throws(() => endpointUnion("body", unhex(a), values, 2, m.value, m.strict), TypeError);
  });

  test("changing traversal Refs cannot rewrite a retained judgment", () => {
    const x = lab();
    const r = compareEndpoints(dOf(f), ROLES2(), RULE_EXPECT_W, null, x.columns, x.S, x.H, x.P, new DemandsWork());
    assert.ok(r.ok);
    const k = r.correction;
    const pair = judgmentPair(k.judgments![0]!);
    assert.equal(bytesOf(pair), bytesOf(W0));
    k.pairs[0]!.source.fill(0);
    k.visits[0]!.fill(1);
    assert.equal(bytesOf(pair), bytesOf(W0));
  });
});
