// Slice 3.38 (docs/alg2/3-38-correlate.md): which pointer and grant work together? A correction rule
// tests a source pointer and a supplied grant on one combination through
// ["correlate", A, E, F, predicate] (spec/alg2/08-discovery.md §§3–7, 11 §§2–4, 01 §§1–2, 04 §§2 and
// 4, 05 §2, 07 §1, 10 §2; discovery §20 with §§6, 8 and 16–19; program bytes, "binder scope";
// pressure test 11).
//
// Every request, body, header, proof, typed response, union, receipt, observation and expected Set
// below is built by the hand encoder and signer of ./hand.ts. Each published §20 length and digest,
// and the §§18–19 values reused, is reproduced from hand bytes before any witness call. Visit orders,
// source reads and demands, keys, groups, combinations, hits, decisions rows, causes rows, links and
// every count of the evidence table (steps, comparison components, predicate runs, hits, lookups,
// F evaluations, delivered octets and candidates) are derived by hand in the comments beside each
// check, from the §§8, 16, 18, 19 and 20 tables and chapter 08 §§3–6. Each route is keyed: it
// accepts exactly the listed inputs, throws on anything else, records its route and argument, and
// stops a faulty traversal by a finite guard.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Column, StrictAnswer } from "../src/acquire.ts";
import { inspectCoverage, type Lookup, type RosterEntry } from "../src/coverage.ts";
import {
  correctByRule, correctEndpoints, correctionJudgment, correctionOccurrences, correctionSource, correctionSourceContributors,
  correctionSourceMisses, correctionSourceRead, correctionSourceReadOf, correctionSourceRow, correctionSources, correctionSourceUses,
  correctionVisit, inspectCorrection, isCorrection, type Correction, type CorrectionResult,
} from "../src/correct.ts";
import { demandAt, demandCount, DemandsWork, type Demands } from "../src/demands.ts";
import { runEndpoints, type EndpointLimits } from "../src/internal/decisions.ts";
import { LIMITS } from "../src/internal/totals.ts";
import { encodeRequest, isRequest } from "../src/request.ts";
import { inspectResponse, rowEvidence } from "../src/response.ts";
import { ExecutionLimit, Unimplemented } from "../src/restricted.ts";
import { inspectStanding, standingDecision } from "../src/standing.ts";
import {
  bindRule, checkExpression, checkOperation, checkRule, encodeValue, inspectJudgment, inspectRule, inspectSource, inspectValue,
  judgeRule, judgeWithSource, judgmentCorrelate, judgmentCorrelatePointer, judgmentCorrelateRow, judgmentEntry, judgmentExists,
  judgmentPair, judgmentSite, judgmentSiteKind, judgmentSource, makeValue, prepareSource, ruleCorrelate, ruleExists, ruleNeeds,
  rulePair, ruleSite, RULE_LIMITS, RuleWork, sourcePointer, startEndpointRule, startRule, startSourceRule, ValueWork,
  type BoundRule, type CheckedRule, type ParameterDeclaration, type RuleJudgment, type RuleLimits, type SourcePointers, type Value,
  type ValueInput, type ValueType,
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

/** Run the §16 binding on the 3.36 route under a rule and D, on a fresh or given meter. */
function run20(x: Lab, rule: BoundRule, D: Value = dOf(f), meter = new DemandsWork(), roles = ROLES2()) {
  return correctEndpoints(D, roles, rule, x.at, x.columns, x.S, x.H, x.P, meter);
}


// ---------------------------------------------------------------------------------------------
// Rules (11 §4 syntax)

const SH = "sourceHeader", SS = "sourceSigners", TH = "targetHeader";
type Ty = ValueType;
const key: Ty = { kind: "key" };
const refTy: Ty = { kind: "ref" };
const textTy: Ty = { kind: "text" };
const option = (of: Ty): Ty => ({ kind: "option", of });
const recordT = (...fields: [string, Ty][]): Ty => ({ kind: "record", fields });
function make(type: Ty, input: unknown): Value {
  const r = makeValue(type, input as ValueInput, new ValueWork());
  assert.ok(r.ok, "fixture value");
  return r.value;
}
const TRUE = make({ kind: "bool" }, { kind: "bool", value: true });
const FALSE = make({ kind: "bool" }, { kind: "bool", value: false });
const lit = (v: Value) => ["literal", v];
const rowS = ["row"];
const field = (e: unknown, s: string | number) => ["field", e, s];
const eq = (x: unknown, y: unknown) => ["eq", x, y];
const self = (e: unknown) => eq(e, e);
const sel = (name: string) => field(rowS, name);
const pairSel = (name: string) => field(field(rowS, "pair"), name);
const gSel = (name: string) => field(field(rowS, "g"), name);
const pSel = (name: string) => field(field(rowS, "p"), name);
const M = (p: unknown) => ["matching", p];
const Pt = (p: unknown) => ["pointer", p];
const local = (name: string) => ["local", name];
const caseOf = (o: unknown, absent: unknown, name: string, present: unknown) => ["case", o, absent, name, present];
const not = (e: unknown) => ["not", e];
const member = (x: unknown, s: unknown) => ["member", x, s];
const and = (x: unknown, y: unknown) => ["and", x, y];
const or = (x: unknown, y: unknown) => ["or", x, y];
const param = (name: string) => ["param", name];
const some = (e: unknown) => ["some", e];
const COR = (E: unknown, F: unknown, predicate: unknown, A: unknown = ["grants"]) => ["correlate", A, E, F, predicate];
const EX = (E: unknown, F: unknown, predicate: unknown, A: unknown = ["grants"]) => ["exists", A, E, F, predicate];
function plan(rule: unknown, params: readonly ParameterDeclaration[] = DECLS, meter?: RuleWork): CheckedRule {
  const r = checkRule(rule, params, meter);
  assert.ok(r.ok, "expected the rule to check");
  return r.plan;
}
const invalid = (rule: unknown, params: readonly ParameterDeclaration[] = DECLS, message?: string) =>
  assert.deepEqual(checkRule(rule, params), { ok: false, reason: "invalid-program" }, message);
const deferred = (rule: unknown, params: readonly ParameterDeclaration[] = DECLS, message?: string) =>
  assert.throws(() => checkRule(rule, params), Unimplemented, message);
function bindTo(p: CheckedRule, bindings: [string, Value][] = []): BoundRule {
  const r = bindRule(p, bindings);
  assert.ok(r.ok, "the rule binds");
  return r.rule;
}
const keyValue = (h: string) => make(key, { kind: "key", key: unhex(h) });
const textValue = (s: string) => make(textTy, { kind: "text", value: s });
const num = (n: bigint, dd = 1n) => make({ kind: "number" }, { kind: "number", numerator: n, denominator: dd });
const refIn = (h: string) => ({ kind: "ref", address: unhex(h) });
const keysIn = (ks: string[]) => ks.map((k) => ({ kind: "key", key: unhex(k) }));
const KEYS_T = T_SET(key);

/** G of §19: ref Ref, sourceSigners Set(Key), target Ref. Typed order: ref f < b < d < a < c, then signers (J < K), then target. */
const G_ROW: Ty = recordT(["ref", refTy], [SS, KEYS_T], ["target", refTy]);
const G_TY: Ty = T_SET(G_ROW);
const G_ROWS: [string, string[], string][] = [[f, [K], d], [b, [J], f], [a, [J], f], [a, [J, K], f], [a, [K], f], [c, [J], b], [c, [K], a]];
const grants = (rows: [string, string[], string][]) => make(G_TY, rows.map(([r, ks, t]) => [["ref", refIn(r)], [SS, keysIn(ks)], ["target", refIn(t)]]));
const G = grants(G_ROWS);
/** Declarations in name order: K 0, grants 1, role 2. */
const DECLS: ParameterDeclaration[] = [["K", "value", key], ["grants", "relation", G_TY], ["role", "value", textTy]];

/** §20: E = extract(6, p.target), F = some(row.target) and the four-part predicate on {g, p, pair}. */
const E20 = ["extract", 6, pSel("target")];
const F20 = some(sel("target"));
const PRED20 = and(eq(gSel("ref"), pairSel("source")),
  and(eq(gSel("target"), pairSel("target")), and(eq(pSel("role"), param("role")), member(param("K"), gSel(SS)))));
const CORR20 = COR(E20, F20, PRED20);
const RULE20 = [[[CORR20, "suppress"]], "dispute"];
const PLAN20 = plan(RULE20);
const bind20 = (role = "uses", g = G, k = K, p = PLAN20) => bindTo(p, [["K", keyValue(k)], ["grants", g], ["role", textValue(role)]]);
const RULE_USES = bind20("uses");
const RULE_QUOTES = bind20("quotes");

// ---------------------------------------------------------------------------------------------
// Hand derivations of §20

const PAIRS = [["a", "f"], ["b", "f"], ["c", "a"], ["c", "b"], ["d", "c"]] as const;
/** Each source read's union in typed row order as authored positions: context None first, then position (§18). */
const UNION: Record<string, number[]> = { a: [0, 1, 3, 2], b: [0], c: [0, 1], d: [0] };
const refLetter = (h: string): string | null => Object.keys(REF).find((k) => REF[k] === h) ?? null;
/** The letter of a Ref target in a body, or null for any other target. */
const refTargetOf = (tgt: string): string | null => Object.keys(REF).find((k) => clean(tg.ref(REF[k]!)) === clean(tgt)) ?? null;

/** The published §20 table: by pair and source row, the authored position, key (null for None), group and hits per binding. */
const TABLE20: { pair: string; read: number; i: number; pos: number; key: string | null; group: number[]; uses: number[]; quotes: number[] }[] = [
  { pair: "a>f", read: 0, i: 0, pos: 0, key: "f", group: [1, 2, 3, 4], uses: [3, 4], quotes: [] },
  { pair: "a>f", read: 0, i: 1, pos: 1, key: "f", group: [1, 2, 3, 4], uses: [3, 4], quotes: [] },
  { pair: "a>f", read: 0, i: 2, pos: 3, key: null, group: [], uses: [], quotes: [] },
  { pair: "a>f", read: 0, i: 3, pos: 2, key: "f", group: [1, 2, 3, 4], uses: [], quotes: [3, 4] },
  { pair: "b>f", read: 1, i: 0, pos: 0, key: "f", group: [1, 2, 3, 4], uses: [], quotes: [] },
  { pair: "c>a", read: 2, i: 0, pos: 0, key: "a", group: [6], uses: [6], quotes: [] },
  { pair: "c>a", read: 2, i: 1, pos: 1, key: "b", group: [5], uses: [], quotes: [] },
  { pair: "c>b", read: 2, i: 0, pos: 0, key: "a", group: [6], uses: [], quotes: [] },
  { pair: "c>b", read: 2, i: 1, pos: 1, key: "b", group: [5], uses: [], quotes: [] },
  { pair: "d>c", read: 3, i: 0, pos: 0, key: "c", group: [], uses: [], quotes: [] },
];

/**
 * An independent model of one correlate site under the §20 rule, in plain JavaScript over the hand
 * bodies and grants: for each pair and source row the key (the Ref target, or None), the group of G
 * positions whose target equals it, and the hits of the four-part predicate with its short circuit.
 * Steps: E 4 per source row, F 3 per grant once, the leaf 1 per judgment and per predicate run 8, 16,
 * 22 or 27 by the first false conjunct; components 1, 2, 3 or 4 by the same rule (each eq and the
 * member over a set of one or two Keys costs one).
 */
function model(role: string, rows: readonly [string, string[], string][] = G_ROWS, union: Record<string, number[]> = UNION,
  pairs: readonly (readonly [string, string])[] = PAIRS) {
  const out: { pair: string; i: number; pos: number; key: string | null; group: number[]; hits: number[] }[] = [];
  let runs = 0, hits = 0, predicateSteps = 0, predicateComponents = 0, sources = 0;
  for (const [s, t] of pairs) {
    union[s]!.forEach((pos, i) => {
      const [prole, tgt] = SPEC[s]!.pointers[pos]!;
      const k = refTargetOf(tgt);
      const group = k === null ? [] : rows.flatMap(([, , gt], j) => (gt === REF[k] ? [j] : []));
      const found: number[] = [];
      for (const j of group) {
        const [gr, gs, gt] = rows[j]!;
        runs += 1;
        let cost = 8, comps = 1, hit = false;
        if (gr === REF[s]) {
          cost = 16; comps = 2;
          if (gt === REF[t]) {
            cost = 22; comps = 3;
            if (prole === role) {
              cost = 27; comps = 4;
              hit = gs.includes(K);
            }
          }
        }
        predicateSteps += cost;
        predicateComponents += comps;
        if (hit) { found.push(j); hits += 1; }
      }
      sources += 1;
      out.push({ pair: `${s}>${t}`, i, pos, key: k, group, hits: found });
    });
  }
  const steps = pairs.length + 4 * sources + 3 * rows.length + predicateSteps;
  return { rows: out, runs, hits, steps, predicateComponents, sources };
}

/** The stable top-down merge sort of 3.6 on F keys, counting comparisons, then grouping and binary lookups. */
function keyWork(fKeys: readonly (string | null)[], requests: readonly (string | null)[]) {
  // None before Some; Some by Ref octets. Some–Some costs two components, a comparison with None one.
  const cmp = (x: string | null, y: string | null) => (x === y ? 0 : x === null ? -1 : y === null ? 1 : x < y ? -1 : 1);
  const width = (x: string | null, y: string | null) => (x === null || y === null ? 1 : 2);
  let comparisons = 0, components = 0;
  const count = (x: string | null, y: string | null) => { comparisons += 1; components += width(x, y); return cmp(x, y); };
  const items = fKeys.map((_, j) => j);
  const sort = (lo: number, hi: number): void => {
    if (hi - lo < 2) return;
    const mid = lo + ((hi - lo) >> 1);
    sort(lo, mid);
    sort(mid, hi);
    const merged: number[] = [];
    let i = lo, j = mid;
    while (i < mid && j < hi) merged.push(count(fKeys[items[i]!]!, fKeys[items[j]!]!) <= 0 ? items[i++]! : items[j++]!);
    while (i < mid) merged.push(items[i++]!);
    while (j < hi) merged.push(items[j++]!);
    for (let k = lo; k < hi; k += 1) items[k] = merged[k - lo]!;
  };
  sort(0, items.length);
  const groupKeys: (string | null)[] = [];
  for (let s = 0; s < items.length; s += 1) {
    const k = fKeys[items[s]!]!;
    if (groupKeys.length > 0 && count(groupKeys[groupKeys.length - 1]!, k) === 0) continue;
    groupKeys.push(k);
  }
  const build = { comparisons, components };
  for (const needle of requests) {
    let lo = 0, hi = groupKeys.length;
    while (lo < hi) {
      const mid = lo + ((hi - lo) >> 1);
      const c = count(needle, groupKeys[mid]!);
      if (c === 0) break;
      if (c < 0) hi = mid;
      else lo = mid + 1;
    }
  }
  return { build, comparisons, components, groups: groupKeys.length };
}

const PAIR_T = rec(["source", "06"], ["target", "06"]);
const G_ROW_T = rec(["ref", "06"], [SS, setT("07")], ["target", "06"]);
const gRowHex = ([r, ks, t]: [string, string[], string]) => ar(bs(r), ar(...ks.map(bs)), bs(t));
const G_HEX = clean(HEAD + setT(G_ROW_T) + ar(...G_ROWS.map(gRowHex)));
const OPT_REF_T = ar("0b", "06");
const optRefHex = (letter: string | null) => clean(HEAD + OPT_REF_T + (letter === null ? "80" : ar(bs(REF[letter]!))));
/** The Pointer payload at an authored position of a body. */
const pointerHex = (letter: string, pos: number) => {
  const [prole, tgt, ctx] = SPEC[letter]!.pointers[pos]!;
  return pointer(ctx, pos, REF[letter]!, prole, tgt);
};
const pairHex = (s: string, t: string) => ar(bs(REF[s]!), bs(REF[t]!));
const E_INPUT_T = rec(["p", POINTER_T], ["pair", PAIR_T]);
const PRED_INPUT_T = rec(["g", G_ROW_T], ["p", POINTER_T], ["pair", PAIR_T]);
const SEVEN_F = G_ROWS.map(([, , t]) => optRefHex(refLetter(t))).join("");
const TEN_E = TABLE20.map((x) => optRefHex(x.key)).join("");
const TEN_E_INPUTS = TABLE20.map((x) => {
  const [s, t] = x.pair.split(">") as [string, string];
  return clean(HEAD + E_INPUT_T + ar(pointerHex(s, x.pos), pairHex(s, t)));
}).join("");
const TWENTY_PREDICATE = TABLE20.flatMap((x) => {
  const [s, t] = x.pair.split(">") as [string, string];
  return x.group.map((j) => clean(HEAD + PRED_INPUT_T + ar(gRowHex(G_ROWS[j]!), pointerHex(s, x.pos), pairHex(s, t))));
}).join("");

/** §19's outputs under "uses": test 0's two suppressions, three disputes. Causes rows d,a,f,c,b. */
const OUT_USES = {
  survivors: survivorsHex([f]),
  causes: causesHex([[d, [], []], [a, [c], []], [f, [], [b]], [c, [], [d]], [b, [], [c]]]),
  decisions: decisionsHex([[b, f, "dispute", true], [d, c, "dispute", true], [c, b, "dispute", true], [a, f, "suppress", false], [c, a, "suppress", true]]),
};
/** "quotes": only a → f suppresses; c disputes a and b, so a stands and its suppression of f acts. Causes by disputes, then
 * suppressors, then target: d {}; f {b},{a}; c {d}; b {c}; a {c} (b < a). Decisions disputes first by source b < d < c. */
const OUT_QUOTES = {
  survivors: survivorsHex([]),
  causes: causesHex([[d, [], []], [f, [a], [b]], [c, [], [d]], [b, [], [c]], [a, [], [c]]]),
  decisions: decisionsHex([[b, f, "dispute", true], [d, c, "dispute", true], [c, b, "dispute", true], [c, a, "dispute", true], [a, f, "suppress", true]]),
};
/** §11 under dispute: all five act. */
const OUT_DISPUTE = {
  survivors: survivorsHex([f]),
  causes: causesHex([[d, [], []], [f, [], [b, a]], [c, [], [d]], [b, [], [c]], [a, [], [c]]]),
  decisions: decisionsHex([[b, f, "dispute", true], [d, c, "dispute", true], [a, f, "dispute", true], [c, b, "dispute", true], [c, a, "dispute", true]]),
};
/** Decisions rows by pair under each binding. */
const ROW_OF: Record<string, Record<string, number>> = {
  uses: { "a>f": 3, "b>f": 0, "c>a": 4, "c>b": 2, "d>c": 1 },
  quotes: { "a>f": 4, "b>f": 0, "c>a": 3, "c>b": 2, "d>c": 1 },
};

const SOURCE8 = ["a", "b", "c", "d"].flatMap((letter) => [L0, R0].map((h) => ({ q: qPtr(h, REF[letter]!), ...pointersAt(h, letter), letter })));
const INCOMING20 = LETTERS.flatMap((v) => ["quotes", "uses"].flatMap((role) => [L0, R0].map((h) => ({ q: qIn(h, role, REF[v]!), ...incomingAt(h, role, REF[v]!), v }))));
const UNION_HEX = ["a", "b", "c", "d"].map((letter) => clean(response(REF_KEY_T, POINTER_T, pointersRows(letter))));

const PUBLISHED: Record<string, [number, string]> = {
  "Seven F keys": [469, "a2781b1e471b10d4fb484594f875d3e0e6b88670e7d4970d4d8a20d972438f3c"],
  "Ten E keys": [636, "6578b0d5cb8edbc58a52596aadc6b4b685fc60a14656bc7c78adb86d2316a7f3"],
  "Ten E inputs": [2_607, "2ee66c3bc66c2ed1e72c8167047666931002f21a40af34d6d3c5b82e3dbbc170"],
  "Twenty predicate inputs": [8_220, "813a09c1595bb3b93561a63928f483c98973631f98f5d698e3c9fbc5a0bf6a0e"],
  "Quotes survivors": [41, "9e33819608f6e29b2504c5bb86cc5da9daac19758760cab103b1aff04c7bec6b"],
  "Quotes causes": [428, "68fb34810c64f828a79d44e22204d526e8d21d65cbf30d93879eb76097cc9c49"],
  "Quotes decisions": [470, "f94c9d9e93e27d5dab4cbf16759283527fdcbc8e8bc2d4729f1fcc37dc788272"],
  // §19's G and outputs, §11's dispute outputs, §8's questions and §18's source bytes, reused unchanged.
  "G": [830, "29a11b31c1457e3ecdcc09f54567955cc1f54505db0292c2d099bd65090b337a"],
  "Survivors": [76, "7db8d023bc5a5265aca3c875f54e2fd42e105363c0e55aa0fc17533c2990cb1a"],
  "Causes": [394, "b337eadc9769f94f557929ee7500de2320ad8792f4e56f2d645cf0e257062583"],
  "Decisions": [471, "d6891ad7d0ed66af74a90741cf767e01761a1a8ef31385f1f5ac69bb6724a131"],
  "dispute causes": [428, "0a780e860d775a5d9150d34d7943d1c451c92bd5aac114059375f401becfcba1"],
  "dispute decisions": [469, "7e8877a43a92c4cf34f7c5bee3464b1ba997c7656841cfb6c95453eee376859b"],
  "Questions": [2_220, "ea2141d44dfd02de0d5ca93c5a1727f1022132e8f5d39f016e114fb54b14cde2"],
  "Source questions": [744, "5f66fe3fbaa2ed15cbeacc4ad64fbc1b2867c14936ae9bca825c094b5b15cf22"],
  "Source pins": [256, "99fb2f23ce682e80f4ea1ee6eb14f371b11614f0d9d44b07b5e98ba7ebe5f7c8"],
  "Source responses": [2_236, "49eb50c80ef9f663a212971439027514c7cc82ba751573406f8d3ad46473071f"],
  "Source unions": [1_351, "93fbf40ca926c2fcfbaa84b5972c34005d2c6ed5f50aac33d60a074cb5bfd993"],
};
function published(name: string, h: string): string {
  const [octets, digest] = PUBLISHED[name]!;
  const x = clean(h);
  assert.equal(x.length / 2, octets, `${name}: published length`);
  assert.equal(sha(x), digest, `${name}: published digest`);
  return x;
}

describe("§20 bytes, groups, hits and counts by hand, before any witness call", () => {
  test("the four concatenations, the quotes outputs, the reused §§8, 11, 18 and 19 bytes, delivered octets and candidates", () => {
    assert.ok(f < b && b < d && d < a && a < c, "f, b, d, a, c in Ref order");
    published("Seven F keys", SEVEN_F);
    published("Ten E keys", TEN_E);
    published("Ten E inputs", TEN_E_INPUTS);
    published("Twenty predicate inputs", TWENTY_PREDICATE);
    published("Quotes survivors", OUT_QUOTES.survivors);
    published("Quotes causes", OUT_QUOTES.causes);
    published("Quotes decisions", OUT_QUOTES.decisions);
    published("G", G_HEX);
    published("Survivors", OUT_USES.survivors);
    published("Causes", OUT_USES.causes);
    published("Decisions", OUT_USES.decisions);
    published("dispute causes", OUT_DISPUTE.causes);
    published("dispute decisions", OUT_DISPUTE.decisions);
    published("Questions", INCOMING20.map((x) => x.q).join(""));
    published("Source questions", SOURCE8.map((x) => x.q).join(""));
    published("Source pins", SOURCE8.map((x) => stipulated(x.q, x.resp).pin).join(""));
    published("Source responses", SOURCE8.map((x) => x.resp).join(""));
    published("Source unions", UNION_HEX.join(""));
    // Delivered octets: the twenty incoming demands and the eight source demands, no endpoint demand.
    const sum = (xs: { q: string; resp: string; bodies: Uint8Array[] }[]) => xs.reduce((s, x) => s + delivered(x.q, x.resp, x.bodies), 0);
    assert.equal(sum(INCOMING20) + sum(SOURCE8), 35_911);
    // Candidates: four per demand from two lookup replies, then the strict bodies.
    const strict = (xs: { bodies: Uint8Array[] }[]) => xs.reduce((s, x) => s + x.bodies.length, 0);
    assert.equal(28 * 4 + strict(INCOMING20) + strict(SOURCE8), 125);
  });

  test("the model reproduces the published table, 20 predicate runs, 450 and 430 steps, 139 and 135 components", () => {
    for (const role of ["uses", "quotes"] as const) {
      const m = model(role);
      assert.deepEqual(m.rows, TABLE20.map((x) => ({ pair: x.pair, i: x.i, pos: x.pos, key: x.key, group: x.group, hits: x[role] })));
      // F keys in G order: d,f,f,f,f,b,a; requests: the ten E keys.
      const kw = keyWork(G_ROWS.map(([, , t]) => t), TABLE20.map((x) => (x.key === null ? null : REF[x.key]!)));
      // Build 13 merge and 6 grouping comparisons of Some keys (38 components); lookups 3,3,3,3 for f, 3 for None,
      // 2 each for a, b, a, b and c: 25 comparisons, 4 × 6 + 3 + 5 × 4 = 47 components.
      assert.deepEqual([kw.build.comparisons, kw.build.components, kw.comparisons, kw.components, kw.groups], [19, 38, 44, 85, 4]);
      assert.ok(kw.build.comparisons <= 7 * 3 + 7 - 1, "n⌈log₂ n⌉ + n − 1");
      assert.deepEqual([m.runs, m.hits, m.sources], [20, role === "uses" ? 5 : 2, 10]);
      // Steps: 5 leaves + 40 E + 21 F + predicates 384 or 364.
      assert.equal(m.steps, role === "uses" ? 450 : 430);
      assert.equal(kw.components + m.predicateComponents, role === "uses" ? 139 : 135);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Inspection by direct access

const visitsOf = (run: Correction) => Array.from({ length: inspectCorrection(run).visits }, (_, i) => nameOf(hex(correctionVisit(run, i))));
const outputsOf = (run: Correction) => {
  const st = inspectStanding(inspectCorrection(run).standing);
  return { survivors: bytesOf(st.survivors), causes: bytesOf(st.causes), decisions: bytesOf(st.decisions) };
};
const pairName = (run: Correction, k: number) => {
  const dd = standingDecision(inspectCorrection(run).standing, k);
  return `${nameOf(hex(dd.source))}>${nameOf(hex(dd.target))}`;
};
const rowOf = (run: Correction, pair: string) => {
  for (let k = 0; k < inspectCorrection(run).pairs; k += 1) if (pairName(run, k) === pair) return k;
  throw new Error(`no decisions row for ${pair}`);
};
const positionOf = (p: Value): number => {
  const m = new Map(inspectValue(p).value as readonly (readonly [string, { numerator: bigint }])[]);
  return Number(m.get("position")!.numerator);
};
/** The letter inside an Option(Ref) key, or null for None. */
const keyName = (v: Value): string | null => {
  const x = inspectValue(v).value as { kind: string; value?: { address: Uint8Array } };
  return x.kind === "none" ? null : nameOf(hex(x.value!.address));
};
/** One correlate site of a judgment: every source row's key, group and hits, the combinations and the witnesses. */
function correlatedOf(j: RuleJudgment, t = 0, s = 0) {
  const x = judgmentCorrelate(j, t, s)!;
  return {
    rows: Array.from({ length: x.sources }, (_, i) => {
      const y = judgmentCorrelatePointer(j, t, s, i);
      return { key: keyName(y.key), group: y.group, hits: y.hits };
    }),
    combinations: x.combinations,
    witnesses: judgmentSite(j, t, s).witnesses,
  };
}
/** The expected site for one pair from the table under a binding. */
function expectedOf(pair: string, role: "uses" | "quotes", table = TABLE20) {
  const rows = table.filter((x) => x.pair === pair);
  return {
    rows: rows.map((x) => ({ key: x.key, group: x.group, hits: x[role] })),
    combinations: rows.flatMap((x) => x[role].map((j): [number, number] => [x.i, j])),
    witnesses: rows.filter((x) => x[role].length > 0).map((x) => x.i),
  };
}
/** Every source read: letter, union rows as authored positions, contributors and uses. */
function sourcesOf(run: Correction) {
  const s = correctionSources(run)!;
  return Array.from({ length: s.reads }, (_, i) => {
    const r = correctionSourceRead(run, i);
    return {
      read: nameOf(hex(r.ref)),
      positions: Array.from({ length: r.rows }, (_, u) => positionOf(sourcePointer(r.source, u))),
      contributors: Array.from({ length: r.rows }, (_, u) => correctionSourceContributors(run, i, u).map((x) => [x.demand, x.row])),
      uses: correctionSourceUses(run, i),
    };
  });
}
const strictAt = (dm: Demands, p: number) => {
  const x = demandAt(dm, p);
  assert.ok(x.mode === "strict");
  return x;
};
/**
 * Every combination of every decisions row, by direct access: the judgment's prepared input is its
 * source read's; each hit's source row leads to its (source demand, local row) contributors, each a
 * received row about the pair's source at the same authored position, and back. The grant is the
 * row of G at j. Returns the number of combination-to-store links.
 */
function checkHitLinks(run: Correction): number {
  const s = correctionSources(run)!;
  let links = 0;
  for (let k = 0; k < inspectCorrection(run).pairs; k += 1) {
    const j = correctionJudgment(run, k)!;
    const read = correctionSource(run, k)!;
    const r = correctionSourceRead(run, read);
    const x = judgmentCorrelate(j, 0, 0)!;
    assert.equal(x.source, r.source, "the judgment retains its read's prepared input");
    assert.equal(judgmentSource(j), r.source);
    assert.ok(correctionSourceUses(run, read).includes(k));
    const dd = standingDecision(inspectCorrection(run).standing, k);
    for (const [i, g] of x.combinations) {
      const position = positionOf(sourcePointer(r.source, i));
      assert.ok(judgmentCorrelatePointer(j, 0, 0, i).hits.includes(g));
      assert.equal(bytesOf(judgmentCorrelateRow(j, 0, 0, g).row), clean(HEAD + G_ROW_T + gRowHex(G_ROWS[g]!)));
      for (const y of correctionSourceContributors(run, read, i)) {
        const ev = rowEvidence(strictAt(s.demands, y.demand).response, y.row);
        assert.deepEqual([hex(ev.ref), ev.position], [hex(dd.source), position]);
        assert.deepEqual(correctionSourceRow(run, y.demand, y.row), { read, row: i }, "and back");
        links += 1;
      }
    }
  }
  return links;
}
const sourceDemands = (run: Correction): Demands => correctionSources(run)!.demands;
const all = (dm: Demands, fn: (p: number) => string) => Array.from({ length: demandCount(dm) }, (_, p) => fn(p));
const inc = (v: string) => INCOMING20.filter((y) => y.v === v).map((y) => y.q);
const src = (from: number, to: number) => SOURCE8.slice(from, to).map((y) => y.q);
/** One chronological trace: per batch every pins call, then every answer, then two evidence lookups per question. */
function callsFor(batches: string[][]): Call[] {
  const known = [...INCOMING20, ...SOURCE8];
  const evidence = new Map(known.map(({ q, resp }) => [q, stipulated(q, resp)]));
  const trace: Call[] = [];
  for (const batch of batches) {
    // Both lists alternate L and R.
    const routes = batch.map((q) => (known.findIndex((y) => y.q === q) % 2 === 0 ? "L" : "R"));
    for (const kind of ["pins", "answer"] as const) batch.forEach((q, i) => trace.push({ route: routes[i]!, kind, arg: q }));
    batch.forEach((q, i) => {
      const { pin, z } = evidence.get(q)!;
      for (const arg of [pin, sha(z)]) trace.push({ route: routes[i]!, kind: "lookup", arg });
    });
  }
  return trace;
}

// ---------------------------------------------------------------------------------------------
// Evidence 1: §20 on the 3.36 route, both bindings and both S orders

const READS20 = [
  { read: "a", positions: [0, 1, 3, 2], contributors: [0, 1, 2, 3].map((i) => [[0, i], [1, i]]) },
  { read: "b", positions: [0], contributors: [[[3, 0]]] },
  { read: "c", positions: [0, 1], contributors: [[[4, 0]], [[4, 1]]] },
  { read: "d", positions: [0], contributors: [[[7, 0]]] },
];
/** With S = R,L: reads b,a,c,d; R is component 0, so R's demands are 2i and L's 2i + 1. */
const READS20_REVERSED = [
  { read: "b", positions: [0], contributors: [[[0, 0]]] },
  { read: "a", positions: [0, 1, 3, 2], contributors: [0, 1, 2, 3].map((i) => [[2, i], [3, i]]) },
  { read: "c", positions: [0, 1], contributors: [[[5, 0]], [[5, 1]]] },
  { read: "d", positions: [0], contributors: [[[6, 0]]] },
];

describe("§20 which pointer and grant work together", () => {
  for (const role of ["uses", "quotes"] as const) {
    for (const S of [[0, 1], [1, 0]]) {
      const order = S.map((i) => "LR"[i]).join(",");
      test(`"${role}", S = ${order}: visits, reads, keys, groups, combinations, decisions, outputs, links and the count table`, () => {
        const x = lab({ S });
        const meter = new DemandsWork();
        const run = ok(run20(x, role === "uses" ? RULE_USES : RULE_QUOTES, dOf(f), meter));
        x.armed.on = true;
        const forward = S[0] === 0;
        assert.deepEqual(visitsOf(run), forward ? ["f", "a", "b", "c", "d"] : ["f", "b", "a", "c", "d"]);
        assert.deepEqual(outputsOf(run), role === "uses" ? OUT_USES : OUT_QUOTES);
        // Reads in first encounter order; the uses of c are c → a then c → b, or c → b first with S reversed.
        const rows = ROW_OF[role]!;
        const want = (forward ? READS20 : READS20_REVERSED).map((r) => ({
          ...r,
          uses: r.read === "c" ? (forward ? [rows["c>a"]!, rows["c>b"]!] : [rows["c>b"]!, rows["c>a"]!]) : [rows[`${r.read}>${r.read === "d" ? "c" : "f"}`]!],
        }));
        assert.deepEqual(sourcesOf(run), want);
        assert.deepEqual(correctionSourceMisses(run), forward ? [2, 5, 6] : [1, 4, 7]);
        for (const [pair, k] of Object.entries(rows)) {
          assert.equal(rowOf(run, pair), k, pair);
          const j = correctionJudgment(run, k)!;
          assert.equal(judgmentSiteKind(j, 0, 0), "correlate");
          assert.deepEqual(correlatedOf(j), expectedOf(pair, role), pair);
          const hit = expectedOf(pair, role).combinations.length > 0;
          assert.deepEqual([inspectJudgment(j).tests, inspectJudgment(j).disposition], [[hit], hit ? "suppress" : "dispute"]);
          const site = judgmentCorrelate(j, 0, 0)!;
          assert.deepEqual([site.relation, site.position, site.size, site.sources], ["grants", 1, 7, UNION[pair[0]!]!.length]);
          assert.equal(site.rows, G, "the caller's bound Value");
          // F keys by G position, row 0 included though never requested.
          assert.deepEqual(G_ROWS.map((_, p) => keyName(judgmentCorrelateRow(j, 0, 0, p).key)), ["d", "f", "f", "f", "f", "b", "a"]);
          assert.equal(judgmentExists(j, 0, 0), null);
        }
        // At a → f each hit leads to both stores: eight links under "uses", four under "quotes"; c → a's hit to L alone.
        assert.equal(checkHitLinks(run), role === "uses" ? 4 * 2 + 1 : 2 * 2);
        // Bytes in the original S order: the same for both bindings.
        if (forward) {
          const byPair = (p: string) => correctionJudgment(run, rowOf(run, p))!;
          const af = byPair("a>f");
          published("Seven F keys", G_ROWS.map((_, p) => bytesOf(judgmentCorrelateRow(af, 0, 0, p).key)).join(""));
          published("Ten E keys", TABLE20.map((y) => bytesOf(judgmentCorrelatePointer(byPair(y.pair), 0, 0, y.i).key)).join(""));
          const E_TY = recordT(["p", inspectValue(sourcePointer(judgmentSource(af)!, 0)).type], ["pair", recordT(["source", refTy], ["target", refTy])]);
          const envOf = (y: (typeof TABLE20)[number]) => {
            const jj = byPair(y.pair);
            return [["p", inspectValue(sourcePointer(judgmentSource(jj)!, y.i)).value], ["pair", inspectValue(judgmentPair(jj)).value]] as [string, unknown][];
          };
          published("Ten E inputs", TABLE20.map((y) => bytesOf(make(E_TY, envOf(y)))).join(""));
          const P_TY = recordT(["g", G_ROW], ...((E_TY as unknown as { fields: [string, Ty][] }).fields));
          published("Twenty predicate inputs", TABLE20.flatMap((y) => judgmentCorrelatePointer(byPair(y.pair), 0, 0, y.i).group.map((g) =>
            bytesOf(make(P_TY, [["g", inspectValue(judgmentCorrelateRow(byPair(y.pair), 0, 0, g).row).value], ...envOf(y)])))).join(""));
          published("Source questions", all(sourceDemands(run), (p) => hex(encodeRequest(strictAt(sourceDemands(run), p).request))).join(""));
          published("Source responses", all(sourceDemands(run), (p) => hex(inspectResponse(strictAt(sourceDemands(run), p).response).bytes)).join(""));
          published("Source unions", Array.from({ length: 4 }, (_, i) => bytesOf(correctionSourceRead(run, i).union)).join(""));
          published("Source pins", all(sourceDemands(run), (p) => hex(inspectCoverage(strictAt(sourceDemands(run), p).coverage).issuers[0]!.observation.ref)).join(""));
          published("Questions", all(inspectCorrection(run).demands, (p) => hex(encodeRequest(strictAt(inspectCorrection(run).demands, p).request))).join(""));
          // At each visit: the incoming batch, then one batch of the new source demands; no endpoint demand.
          assert.deepEqual(x.log, callsFor([inc("f"), src(0, 4), inc("a"), src(4, 6), inc("b"), inc("c"), src(6, 8), inc("d")]));
        }
        if (role === "quotes") {
          // Both paths from source row 3 at a → f to authored position 2: source demands 0 and 1 (or 2 and 3) at local row 3,
          // and the incoming quotes demands of f at local rows 0 and 1 (L lists only a; R lists b before a).
          const k = rowOf(run, "a>f");
          const read = correctionSource(run, k)!;
          assert.deepEqual(correctionSourceContributors(run, read, 3), forward ? [{ demand: 0, row: 3 }, { demand: 1, row: 3 }] : [{ demand: 2, row: 3 }, { demand: 3, row: 3 }]);
          assert.equal(positionOf(sourcePointer(correctionSourceRead(run, read).source, 3)), 2);
          const occ = correctionOccurrences(run, k).find((o) => o.position === 2)!;
          assert.deepEqual(occ.links.map((l) => [l.demand, l.row]), forward ? [[0, 0], [1, 1]] : [[0, 1], [1, 0]]);
          for (const l of occ.links) assert.equal(rowEvidence(strictAt(inspectCorrection(run).demands, l.demand).response, l.row).position, 2);
        }
        // The count table.
        const cw = meter.correct;
        assert.deepEqual([cw.traversal.questions, cw.endpoints.questions, cw.sources.questions, meter.demands], [20, 0, 8, 28]);
        assert.deepEqual([meter.lookups, meter.verifications, meter.candidates, meter.octets], [56, 56, 125, 35_911]);
        assert.deepEqual([cw.sourceReads, cw.sourceUses, cw.preparations.rows], [4, 5, 8]);
        const rw = cw.rules;
        assert.deepEqual([cw.judgments, rw.keys, rw.lookups, rw.visits, rw.indexes, rw.groups], [5, 7, 10, 5, 1, 4]);
        assert.deepEqual([rw.predicateRuns, rw.hits], [20, role === "uses" ? 5 : 2]);
        assert.equal(rw.expressions.executed, role === "uses" ? 450 : 430);
        assert.equal(rw.keyComparisons, 44);
        assert.equal(rw.positions, 7 + (role === "uses" ? 5 : 2), "seven indexed G positions and one per hit");
        assert.equal(rw.expressions.arithmeticUnits, 0);
        assert.deepEqual([cw.blockedPairs, cw.failedSourceReads, cw.reads, cw.blocked], [0, 0, 0, 0]);
        const p = pinsAsked(x.log);
        assert.equal(new Set(p).size, p.length, "no q is asked twice");
        assert.ok(!LETTERS.some((v) => askedAny(x.log, qBody(L0, REF[v]!), qProof(R0, REF[v]!), qBody(E0, REF[v]!), qProof(L0, REF[v]!))), "no header or proof");
      });
    }
  }
});

// ---------------------------------------------------------------------------------------------
// One grant, one pointer or one copy fewer

type Vary = (s: Record<string, Store>) => void;
const both = (...vs: Vary[]): Vary => (s) => { for (const v of vs) v(s); };
const withholdPtr = (who: "L" | "R", letter: string): Vary => (s) => {
  const h = who === "L" ? L0 : R0;
  const x = pointersAt(h, letter);
  withhold(s[who]!, qPtr(h, REF[letter]!), x.resp, x.bodies);
};
/** A fresh commitment to a smaller pointers answer: the omitted positions are gone, the body stays, a new token. */
const omitPtr = (who: "L" | "R", letter: string, keep: number[]): Vary => (s) => {
  const h = who === "L" ? L0 : R0;
  offerFresh(s[who]!, qPtr(h, REF[letter]!), response(REF_KEY_T, POINTER_T, pointersRows(letter, keep)), keep.length > 0 ? [BODY[letter]!] : [], "02");
};
const withheldLQ: Vary = (s) => withhold(s.L!, qIn(L0, "quotes", f), incomingAt(L0, "quotes", f).resp, incomingAt(L0, "quotes", f).bodies);
/** Two unequal bodies by K without times, one note pointer each; identified only by the symbolic comparison. */
const NOTE1 = unhex(bodyHex({ pointers: [["note", tg.text("one"), null]] }));
const NOTE2 = unhex(bodyHex({ pointers: [["note", tg.text("two"), null]] }));
const notesCollide = (ref: Uint8Array) => (hex(ref) === sha(NOTE2) ? unhex(sha(NOTE1)) : ref);
/** R's incoming quotes request about c supplies both notes as unused candidates beside its committed empty answer. */
const notesAtRQc: Vary = (s) => offer(s.R!, qIn(R0, "quotes", c), stipulated(qIn(R0, "quotes", c), NEG_EMPTY), NEG_EMPTY, [NOTE1, NOTE2]);
function symbolic(x: Lab, rule: BoundRule, D: Value = dOf(f), meter = new DemandsWork()) {
  const r = runEndpoints(D, ROLES2(), rule, x.at, x.columns, x.S, x.H, x.P, meter, notesCollide);
  assert.deepEqual(Object.keys(r), ["outcome"], "a symbolic run returns only its outcome");
  return r.outcome;
}
const visitedAt = (log: Call[], letter: string) => askedAny(log, ...[L0, R0].flatMap((h) => ["quotes", "uses"].map((role) => qIn(h, role, REF[letter]!))));
const noRetry = (log: Call[]) => {
  const p = pinsAsked(log);
  assert.equal(new Set(p).size, p.length, "no q is asked twice");
};
/** The pointers response type of 04 §2 and the Pointer type, for hand-prepared source inputs. */
const POINTER_TY: Ty = recordT(["context", option(textTy)], ["position", { kind: "number" }], ["ref", refTy], ["role", textTy], ["target", { kind: "target" }]);
const SOURCE_TY: Ty = T_SET(recordT(["key", recordT(["ref", refTy])], ["value", POINTER_TY]));
/** A prepared input for a letter from its body's pointers at the given authored positions. */
function sourceOf(letter: string, keep?: readonly number[]): SourcePointers {
  const r = REF[letter]!;
  const rows = SPEC[letter]!.pointers.flatMap(([prole, tgt, ctx], pos) => (keep !== undefined && !keep.includes(pos) ? [] : [[
    ["key", [["ref", refIn(r)]]],
    ["value", [["context", ctx === null ? { kind: "none" } : { kind: "some", value: { kind: "text", value: ctx } }],
      ["position", { kind: "number", numerator: BigInt(pos), denominator: 1n }], ["ref", refIn(r)], ["role", { kind: "text", value: prole }],
      ["target", targetInput(tgt)]]],
  ]]));
  return prepareSource(make(refTy, refIn(r)), make(SOURCE_TY, rows));
}
/** The Target input of a hand target: a Ref or an Occurrence of a letter. */
function targetInput(tgt: string): unknown {
  for (const k of Object.keys(REF)) {
    if (clean(tgt) === clean(tg.ref(REF[k]!))) return refIn(REF[k]!);
    if (clean(tgt) === clean(tg.occ(REF[k]!, 0))) return { kind: "occurrence", address: unhex(REF[k]!), position: 0n };
  }
  throw new Error("no such target");
}
/** The pair and incoming group of each §20 pair, from one run on first use, for standalone judgments. */
let acquiredRun: Correction | null = null;
const ACQUIRED = (): Correction => (acquiredRun ??= ok(run20(lab(), RULE_USES)));
function supplied(pair: string): { pair: Value; group: Value[] } {
  const j = correctionJudgment(ACQUIRED(), rowOf(ACQUIRED(), pair))!;
  return { pair: judgmentPair(j), group: Array.from({ length: inspectJudgment(j).entries }, (_, i) => judgmentEntry(j, i)) };
}

describe("§20 one grant, one pointer or one copy fewer", () => {
  for (const S of [[0, 1], [1, 0]]) {
    const order = S.map((i) => "LR"[i]).join(",");
    test(`S = ${order}: remove grant 3; the former grant 4 moves to 3; (0,3) and (1,3) at a → f; outputs fixed`, () => {
      const rows = G_ROWS.filter((_, i) => i !== 3);
      const run = ok(run20(lab({ S }), bind20("uses", grants(rows))));
      assert.deepEqual(outputsOf(run), OUT_USES);
      const m = model("uses", rows);
      for (const pair of ["a>f", "b>f", "c>a", "c>b", "d>c"]) {
        const want = m.rows.filter((x) => x.pair === pair);
        assert.deepEqual(correlatedOf(correctionJudgment(run, rowOf(run, pair))!).rows, want.map((x) => ({ key: x.key, group: x.group, hits: x.hits })), pair);
      }
      assert.deepEqual(judgmentCorrelate(correctionJudgment(run, rowOf(run, "a>f"))!, 0, 0)!.combinations, [[0, 3], [1, 3]]);
    });

    test(`S = ${order}: both stores omit position 0 at pointers(a), then only L; local judgments, then incomplete`, () => {
      // Both omit: the union is 1,3,2 and the hits (0,3), (0,4) at a → f, with c → a's one hit: 3 hits.
      // Only L omits: R's full answer keeps every row and all five hits. Each omission contradicts a body.
      for (const [vary, hits] of [[both(omitPtr("L", "a", [1, 2, 3]), omitPtr("R", "a", [1, 2, 3])), 3], [omitPtr("L", "a", [1, 2, 3]), 5]] as const) {
        const meter = new DemandsWork();
        const x = lab({ S, vary });
        assert.equal(reason(run20(x, RULE_USES, dOf(f), meter)), "incomplete");
        assert.deepEqual([meter.correct.judgments, meter.correct.rules.hits, meter.correct.blockedPairs], [5, hits, 0]);
        noRetry(x.log);
      }
      // The same local judgment on the prepared union 1,3,2 alone.
      const af = supplied("a>f");
      const j = judgeWithSource(RULE_USES, af.pair, af.group, sourceOf("a", [1, 2, 3]));
      assert.deepEqual(correlatedOf(j), {
        rows: [{ key: "f", group: [1, 2, 3, 4], hits: [3, 4] }, { key: null, group: [], hits: [] }, { key: "f", group: [1, 2, 3, 4], hits: [] }],
        combinations: [[0, 3], [0, 4]], witnesses: [0],
      });
    });

    test(`S = ${order}: with G empty all eight source questions are asked, all ten keys miss and all five disputes act`, () => {
      const meter = new DemandsWork();
      const run = ok(run20(lab({ S }), bind20("uses", grants([])), dOf(f), meter));
      assert.deepEqual(outputsOf(run), OUT_DISPUTE);
      assert.equal(meter.correct.sources.questions, 8);
      for (const pair of ["a>f", "b>f", "c>a", "c>b", "d>c"]) {
        const want = TABLE20.filter((y) => y.pair === pair).map((y) => ({ key: y.key, group: [], hits: [] }));
        assert.deepEqual(correlatedOf(correctionJudgment(run, rowOf(run, pair))!), { rows: want, combinations: [], witnesses: [] }, pair);
      }
      const rw = meter.correct.rules;
      // One empty index: no F, no comparison; ten lookups of no comparison; 5 leaves and 40 steps of E.
      assert.deepEqual([rw.indexes, rw.keys, rw.keyComparisons, rw.lookups, rw.predicateRuns, rw.expressions.executed], [1, 0, 0, 10, 0, 45]);
    });

    test(`S = ${order}: with only quotes incoming, "uses" still suppresses f through a → f's four hits; neither uses pointer is in the group`, () => {
      const meter = new DemandsWork();
      const x = lab({ S });
      const run = ok(run20(x, RULE_USES, dOf(f), meter, rolesOf("quotes")));
      // R's quotes answer at f lists b (position 0, no context) before a: with S = R,L b is met first.
      assert.deepEqual(visitsOf(run), S[0] === 0 ? ["f", "a", "b"] : ["f", "b", "a"]);
      // Decisions dispute first; causes rows b and a empty, then f with {b} and {a}.
      assert.deepEqual(outputsOf(run), {
        survivors: survivorsHex([]), causes: causesHex([[b, [], []], [a, [], []], [f, [a], [b]]]),
        decisions: decisionsHex([[b, f, "dispute", true], [a, f, "suppress", true]]),
      });
      const j = correctionJudgment(run, rowOf(run, "a>f"))!;
      assert.deepEqual(correlatedOf(j), expectedOf("a>f", "uses"));
      assert.deepEqual(Array.from({ length: inspectJudgment(j).entries }, (_, i) => positionOf(judgmentEntry(j, i))), [2]);
      assert.deepEqual([meter.correct.traversal.questions, meter.correct.sources.questions], [6, 4]);
    });
  }
});

// ---------------------------------------------------------------------------------------------
// Which failure hides the conflict?

const ruleMatchOf = () => bindTo(plan([[[CORR20, "suppress"], [M(lit(FALSE)), "ignore"]], "dispute"]),
  [["K", keyValue(K)], ["grants", G], ["role", textValue("uses")]]);
const qualLPc: Vary = (s) => offerFresh(s.L!, qPtr(L0, c), pointersAt(L0, "c").resp, pointersAt(L0, "c").bodies, "02", "02");
const HIDES: { name: string; vary: Vary; rule: () => BoundRule; seeds: string[]; visitC: boolean }[] = [
  // No matching site: R's answers still witness both pairs at f.
  { name: "withhold L's incoming quotes at f", vary: withheldLQ, rule: () => RULE_USES, seeds: [f], visitC: true },
  // The failed sibling blocks f's judgments; the pointers of a and b are still asked.
  { name: "same, add a last test matching(literal false) to ignore", vary: withheldLQ, rule: ruleMatchOf, seeds: [f], visitC: false },
  // Both pairs from c share the failed read.
  { name: "withhold R's empty pointers(c)", vary: withholdPtr("R", "c"), rule: () => RULE_USES, seeds: [f], visitC: false },
  { name: "same, also seed c", vary: withholdPtr("R", "c"), rule: () => RULE_USES, seeds: [f, c], visitC: true },
  // Both answers about c pass individually; they disagree only jointly.
  { name: "L changes qualification only at pointers(c) to 2", vary: qualLPc, rule: () => RULE_USES, seeds: [f], visitC: true },
];

describe("§20 which failure hides the conflict?", () => {
  for (const S of [[0, 1], [1, 0]]) {
    const order = S.map((i) => "LR"[i]).join(",");
    test(`S = ${order}: identity-conflict exactly when c is visited; incomplete with real addresses; the same requests`, () => {
      for (const row of HIDES) {
        const D = dOf(...row.seeds);
        const sym = lab({ S, vary: both(notesAtRQc, row.vary) });
        const sm = new DemandsWork();
        assert.equal(symbolic(sym, row.rule(), D, sm), row.visitC ? "identity-conflict" : "incomplete", `${row.name}: symbolic`);
        assert.equal(visitedAt(sym.log, "c"), row.visitC, `${row.name}: visit c`);
        noRetry(sym.log);
        const real = lab({ S, vary: both(notesAtRQc, row.vary) });
        const r = run20(real, row.rule(), D);
        assert.equal(reason(r), "incomplete", `${row.name}: real`);
        assert.deepEqual(Object.keys(r), ["ok", "reason"], "the reason alone");
        assert.equal(visitedAt(real.log, "c"), row.visitC);
        if (!row.visitC) assert.deepEqual(pinsAsked(real.log), pinsAsked(sym.log), `${row.name}: the same requests`);
        else assert.deepEqual(pinsAsked(sym.log), pinsAsked(real.log).slice(0, pinsAsked(sym.log).length));
        noRetry(real.log);
        if (row.rule === ruleMatchOf) {
          // Matching blocks both pairs at f, yet the four source demands about a and b are asked.
          assert.deepEqual([sm.correct.judgments, sm.correct.sources.questions, sm.correct.blockedPairs], [0, 4, 2]);
        }
        if (row.vary === HIDES[2]!.vary) assert.deepEqual([sm.correct.blockedPairs, sm.correct.failedSourceReads], [2, 1]);
      }
    });
  }

  test("seed a alone, ignore on the correlate form: full answers pass; an omission or empty answer at L reaches the conflict; a withheld R answer hides it", () => {
    const IGNORE = bindTo(plan([[[CORR20, "ignore"]], "suppress"]), [["K", keyValue(K)], ["grants", G], ["role", textValue("uses")]]);
    const D = dOf(a);
    // Full answers: c → a has (0,6) and is ignored; c is never visited.
    const full = lab({ vary: notesAtRQc });
    const run = ok(run20(full, IGNORE, D));
    assert.deepEqual([visitsOf(run), outputsOf(run).decisions], [["a"], decisionsHex([[c, a, "ignore", false]])]);
    assert.equal(symbolic(lab({ vary: notesAtRQc }), IGNORE, D), "passed");
    // L keeps only position 1 (uses b): grant 5 names b, so no hit; suppress; c is visited. Then L's committed empty answer.
    for (const keep of [[1], []]) {
      const x = lab({ vary: both(notesAtRQc, omitPtr("L", "c", keep)) });
      const m = new DemandsWork();
      assert.equal(symbolic(x, IGNORE, D, m), "identity-conflict", `keep ${keep}`);
      assert.ok(visitedAt(x.log, "c"));
      assert.deepEqual([m.correct.rules.hits, m.correct.rules.predicateRuns], [0, keep.length]);
      assert.equal(reason(run20(lab({ vary: both(notesAtRQc, omitPtr("L", "c", keep)) }), IGNORE, D)), "incomplete");
    }
    // Withhold R's empty answer, keeping L's: the pair is blocked and c is never visited.
    const w = lab({ vary: both(notesAtRQc, withholdPtr("R", "c")) });
    const wm = new DemandsWork();
    assert.equal(symbolic(w, IGNORE, D, wm), "incomplete");
    assert.deepEqual([wm.correct.blockedPairs, wm.correct.judgments, visitedAt(w.log, "c")], [1, 0, false]);
    assert.equal(reason(run20(lab({ vary: both(notesAtRQc, withholdPtr("R", "c")) }), IGNORE, D)), "incomplete");
  });
});

// ---------------------------------------------------------------------------------------------
// Standalone judgments against the acquired ones

describe("§20 standalone judgments", () => {
  test("each pair alone on its prepared read: the same sites; a fresh session each, so 35 F evaluations and 534 steps", () => {
    const m = new RuleWork();
    for (const pair of ["a>f", "b>f", "c>a", "c>b", "d>c"]) {
      const acquired = correctionJudgment(ACQUIRED(), rowOf(ACQUIRED(), pair))!;
      const x = supplied(pair);
      const alone = judgeWithSource(RULE_USES, x.pair, x.group, judgmentSource(acquired), m);
      assert.deepEqual(inspectJudgment(alone), inspectJudgment(acquired));
      assert.deepEqual(correlatedOf(alone), correlatedOf(acquired), pair);
      // A hand-prepared input of the same rows gives the same site.
      assert.deepEqual(correlatedOf(judgeWithSource(RULE_USES, x.pair, x.group, sourceOf(pair[0]!))), expectedOf(pair, "uses"));
    }
    // Steps: 450 plus four more indexes of 21: a → f 290, b → f 72, c → a and c → b 73 each, d → c 26.
    assert.deepEqual([m.indexes, m.keys, m.lookups, m.predicateRuns, m.hits, m.visits], [5, 35, 10, 20, 5, 5]);
    assert.equal(m.expressions.executed, 534);
  });

  test("the earlier routes keep their stops; a missing, extra or wrong source input is TypeError", () => {
    const af = supplied("a>f");
    assert.throws(() => judgeRule(RULE_USES, af.pair, af.group), Unimplemented);
    assert.throws(() => startRule(RULE_USES), Unimplemented);
    assert.throws(() => startEndpointRule(RULE_USES), Unimplemented);
    assert.throws(() => correctByRule(dOf(f), ROLES2(), RULE_USES, null, [lab().columns[0]!]), Unimplemented);
    startSourceRule(RULE_USES);
    assert.throws(() => judgeWithSource(RULE_USES, af.pair, af.group, null), TypeError);
    // An empty input for b is still an input about b, not a: wrong source.
    assert.throws(() => judgeWithSource(RULE_USES, af.pair, af.group, sourceOf("b", [])), TypeError);
    const rw = new RuleWork();
    assert.throws(() => judgeWithSource(RULE_USES, af.pair, af.group, {} as SourcePointers, rw), TypeError);
    assert.deepEqual([rw.visits, rw.keys, rw.expressions.executed], [0, 0, 0]);
  });

  test("zero judgments do no key work; an eligible judgment with zero pointers builds the index; a later nonempty use reuses it", () => {
    // Empty D: no pair, no visit, no F.
    const meter = new DemandsWork();
    ok(run20(lab(), RULE_USES, dOf(), meter));
    assert.deepEqual([meter.correct.rules.visits, meter.correct.rules.keys, meter.correct.rules.indexes], [0, 0, 0]);
    const session = startSourceRule(RULE_USES);
    const m = new RuleWork();
    const af = supplied("a>f");
    const empty = session.judge(af.pair, af.group, sourceOf("a", []), m);
    assert.deepEqual(correlatedOf(empty), { rows: [], combinations: [], witnesses: [] });
    assert.deepEqual([m.visits, m.keys, m.indexes, m.lookups, m.keyComparisons, m.expressions.executed], [1, 7, 1, 0, 19, 22]);
    // Its F keys are inspectable although no source row asked for one.
    assert.equal(keyName(judgmentCorrelateRow(empty, 0, 0, 0).key), "d");
    const full = session.judge(af.pair, af.group, sourceOf("a"), m);
    assert.deepEqual(correlatedOf(full), expectedOf("a>f", "uses"));
    // No F again: 4 lookups (f, f, None, f) of 3 comparisons each; 16 E steps, 252 predicate steps, one leaf.
    assert.deepEqual([m.visits, m.keys, m.indexes, m.lookups, m.keyComparisons], [2, 7, 1, 4, 19 + 4 * 3]);
    assert.equal(m.expressions.executed, 22 + 16 + 252 + 1);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 2: the delegated withdrawal of §6 and pressure test 11

describe("§6 a grant must fit one withdrawal", () => {
  const U = "75", V = "76";
  const T6: BodySpec = { pointers: [["finding", tg.text("t"), null]] };
  const t6 = sha(unhex(bodyHex(T6)));
  /** n by K: negates t at 0, scope u at 1 and the extra pointer to v at 2 when present, none with context. */
  const nSpec = (authored: bigint | null, extra: "scope" | "cites" | null): BodySpec => ({
    authored, pointers: [["negates", tg.ref(t6), null], ["scope", tg.entity(U), null], ...(extra === null ? [] : [[extra, tg.entity(V), null] as const])],
  });
  const timeTy: Ty = { kind: "time" };
  const G6_ROW: Ty = recordT(["delegate", key], ["end", timeTy], ["run", { kind: "entity" }], ["start", timeTy], ["target", refTy]);
  const G6_TY = T_SET(G6_ROW);
  const grant = (run: string, start: bigint, end: bigint) => [["delegate", { kind: "key", key: unhex(K) }], ["end", { kind: "time", microseconds: end }],
    ["run", { kind: "entity", name: unhex(run) }], ["start", { kind: "time", microseconds: start }], ["target", refIn(t6)]];
  // Typed order: delegate, then end 5 < 10: the u grant is j = 0, the v grant j = 1.
  const GU = [grant(U, 0n, 5n)];
  const GUV = [grant(U, 0n, 5n), grant(V, 5n, 10n)];
  // Key (Some(delegate), target, Target Entity(run)) against (optional author of n, t, p.target).
  const T0 = caseOf(sel(SH), lit(TRUE), "s", caseOf(sel(TH), lit(TRUE), "t", not(member(field(local("s"), "author"), sel(SS)))));
  const E6 = ["tuple", [caseOf(pairSel(SH), ["none", key], "h", some(field(local("h"), "author"))), pairSel("target"), pSel("target")]];
  const F6 = ["tuple", [some(sel("delegate")), sel("target"), ["inject", 5, sel("run")]]];
  const P6 = and(eq(pSel("role"), lit(textValue("scope"))),
    caseOf(pairSel(SH), lit(FALSE), "h", caseOf(field(local("h"), "authored"), lit(FALSE), "w", and(["le", gSel("start"), local("w")], ["lt", local("w"), gSel("end")]))));
  const DECLS6: ParameterDeclaration[] = [["G", "relation", G6_TY]];
  const plan6 = () => plan([[[T0, "ignore"], [COR(E6, F6, P6, ["G"]), "suppress"]], "dispute"], DECLS6);
  const rule6 = (rows: unknown[]) => bindTo(plan6(), [["G", make(G6_TY, rows)]]);
  const headerIn = (ref: string, authored: bigint | null) => [
    ["author", { kind: "key", key: unhex(K) }], ["authored", authored === null ? { kind: "none" } : { kind: "some", value: { kind: "time", microseconds: authored } }],
    ["generation", { kind: "number", numerator: 2n, denominator: 1n }], ["lower", { kind: "none" }], ["profile", { kind: "text", value: "preview.1" }],
    ["ref", refIn(ref)], ["upper", { kind: "none" }]];
  const headerT: Ty = recordT(["author", key], ["authored", option(timeTy)], ["generation", { kind: "number" }], ["lower", option(timeTy)],
    ["profile", textTy], ["ref", refTy], ["upper", option(timeTy)]);
  const PAIR6: Ty = recordT(["source", refTy], [SH, option(headerT)], [SS, KEYS_T], ["target", refTy], [TH, option(headerT)]);
  function standalone(rows: unknown[], authored: bigint | null, extra: "scope" | "cites" | null, signers: string[]) {
    const body = unhex(bodyHex(nSpec(authored, extra)));
    const n = sha(body);
    const pair = make(PAIR6, [["source", refIn(n)], [SH, { kind: "some", value: headerIn(n, authored) }], [SS, keysIn(signers)], ["target", refIn(t6)],
      [TH, { kind: "some", value: headerIn(t6, null) }]]);
    const ptr = (pos: number, prole: string, target: unknown) => [["context", { kind: "none" }], ["position", { kind: "number", numerator: BigInt(pos), denominator: 1n }],
      ["ref", refIn(n)], ["role", { kind: "text", value: prole }], ["target", target]];
    const group = [make(POINTER_TY, ptr(0, "negates", refIn(t6)))];
    const ptrs = [ptr(0, "negates", refIn(t6)), ptr(1, "scope", { kind: "entity", name: unhex(U) }),
      ...(extra === null ? [] : [ptr(2, extra, { kind: "entity", name: unhex(V) })])];
    const source = prepareSource(make(refTy, refIn(n)), make(SOURCE_TY, ptrs.map((p) => [["key", [["ref", refIn(n)]]], ["value", p]])));
    return judgeWithSource(rule6(rows), pair, group, source);
  }
  const CASES: { name: string; rows: unknown[]; authored: bigint | null; extra: "scope" | "cites" | null; signers: string[];
    disposition: string; tests: boolean[]; groups: number[][]; combinations: [number, number][] }[] = [
    // i = 0 is the negates pointer: its key has a Ref target and misses. i = 1 is scope u, i = 2 the extra pointer.
    { name: "u grant alone: time 7 misses [0,5)", rows: GU, authored: 7n, extra: null, signers: [K], disposition: "dispute", tests: [false, false], groups: [[], [0]], combinations: [] },
    { name: "both grants, only scope u: the v interval cannot be borrowed", rows: GUV, authored: 7n, extra: null, signers: [K], disposition: "dispute", tests: [false, false], groups: [[], [0]], combinations: [] },
    { name: "both grants and a scope pointer to v: suppress via v only", rows: GUV, authored: 7n, extra: "scope", signers: [K], disposition: "suppress", tests: [false, true], groups: [[], [0], [1]], combinations: [[2, 1]] },
    { name: "both grants, the v pointer cites: a role reject", rows: GUV, authored: 7n, extra: "cites", signers: [K], disposition: "dispute", tests: [false, false], groups: [[], [0], [1]], combinations: [] },
    { name: "u grant, authored 0", rows: GU, authored: 0n, extra: null, signers: [K], disposition: "suppress", tests: [false, true], groups: [[], [0]], combinations: [[1, 0]] },
    { name: "u grant, authored 5: half-open", rows: GU, authored: 5n, extra: null, signers: [K], disposition: "dispute", tests: [false, false], groups: [[], [0]], combinations: [] },
    { name: "u grant, authored absent", rows: GU, authored: null, extra: null, signers: [K], disposition: "dispute", tests: [false, false], groups: [[], [0]], combinations: [] },
    // An empty signer set gives ignore while the later site keeps its hit.
    { name: "u grant, time 4, no verified source signer", rows: GU, authored: 4n, extra: null, signers: [], disposition: "ignore", tests: [true, true], groups: [[], [0]], combinations: [[1, 0]] },
    // Pressure test 11: G restricted to u; the v pointer misses and the u pointer fails its interval.
    { name: "G restricted to u with a scope pointer to v", rows: GU, authored: 7n, extra: "scope", signers: [K], disposition: "dispute", tests: [false, false], groups: [[], [0], []], combinations: [] },
  ];

  test("supplied inputs: every row with complete inputs, its groups, hits and decision; a role reject, a time reject and a valid hit", () => {
    const p = plan6();
    assert.deepEqual(rulePair(p).endpoints, [SH, SS, TH]);
    assert.deepEqual(ruleCorrelate(p, 1, 0)!.key, { kind: "tuple", items: [option(key), refTy, { kind: "target" }] });
    for (const x of CASES) {
      const j = standalone(x.rows, x.authored, x.extra, x.signers);
      assert.deepEqual([inspectJudgment(j).disposition, inspectJudgment(j).tests], [x.disposition, x.tests], x.name);
      const site = judgmentCorrelate(j, 1, 0)!;
      assert.deepEqual(site.combinations, x.combinations, x.name);
      assert.deepEqual(Array.from({ length: site.sources }, (_, i) => judgmentCorrelatePointer(j, 1, 0, i).group), x.groups, x.name);
    }
  });

  // One column X: incoming negates at t and n, body(n), proof(n), body(t) and pointers(n). S = H = P = [X].
  const X6: Holdings = { source: "58", rev: "01", boundary: "01", holds: [], signs: {} };
  const xq = (index: string, keyT: string, k: string) => qOf(X6, index, keyT, k);
  function world(authored: bigint, extra: "scope" | null, signed: boolean, withholdPointers: boolean) {
    const spec = nSpec(authored, extra);
    const body = unhex(bodyHex(spec));
    const n = sha(body);
    const T = unhex(bodyHex(T6));
    const log: Call[] = [];
    const s: Store = { pins: new Map(), held: new Map(), answers: new Map() };
    offerFresh(s, xq("incoming", RT, roleKey("negates", t6)), response(RT, POINTER_T, [row(roleKey("negates", t6), pointer(null, 0, n, "negates", tg.ref(t6)))]), [body]);
    offerFresh(s, xq("incoming", RT, roleKey("negates", n)), NEG_EMPTY);
    offerFresh(s, xq("body", REF_KEY_T, refKey(n)), response(REF_KEY_T, HEADER_T, [row(refKey(n), header(n, spec))]), [body]);
    offerFresh(s, xq("body", REF_KEY_T, refKey(t6)), response(REF_KEY_T, HEADER_T, [row(refKey(t6), header(t6, T6))]), [T]);
    offerFresh(s, xq("proof", REF_KEY_T, refKey(n)), signed ? response(REF_KEY_T, PROOF_T, [row(refKey(n), proofRow(clean(signBy(SEED_K, body)), n, K))]) : PROOF_MISS,
      signed ? [body] : []);
    const ptrs = response(REF_KEY_T, POINTER_T, spec.pointers.map(([prole, tgt], pos) => row(refKey(n), pointer(null, pos, n, prole, tgt))));
    if (withholdPointers) withhold(s, xq("pointers", REF_KEY_T, refKey(n)), ptrs, [body]);
    else offerFresh(s, xq("pointers", REF_KEY_T, refKey(n)), ptrs, [body]);
    return { n, log, col: column("X", X6, s, log, { on: false }) };
  }
  const negates = rolesOf("negates");
  const acquire6 = (w: ReturnType<typeof world>, rows: unknown[]) => correctEndpoints(dOf(t6), negates, rule6(rows), null, [w.col], [0], [0], [0]);

  test("signed acquisition: the passing v case suppresses, the unverified author is ignored with its hit, missing pointers(n) is incomplete", () => {
    const v = world(7n, "scope", true, false);
    const run = ok(acquire6(v, GUV));
    assert.deepEqual(outputsOf(run), { survivors: survivorsHex([]), causes: causesHex([[v.n, [], []], [t6, [v.n], []]]), decisions: decisionsHex([[v.n, t6, "suppress", true]]) });
    assert.deepEqual(judgmentCorrelate(correctionJudgment(run, 0)!, 1, 0)!.combinations, [[2, 1]]);
    // One source read: its three rows lead to the one pointers demand.
    assert.deepEqual(correctionSourceContributors(run, 0, 2), [{ demand: 0, row: 2 }]);
    const u = world(4n, null, false, false);
    const ignored = ok(acquire6(u, GU));
    assert.deepEqual(outputsOf(ignored), { survivors: survivorsHex([t6]), causes: causesHex([[t6, [], []]]), decisions: decisionsHex([[u.n, t6, "ignore", false]]) });
    const j = correctionJudgment(ignored, 0)!;
    assert.deepEqual([inspectJudgment(j).tests, judgmentCorrelate(j, 1, 0)!.combinations], [[true, true], [[1, 0]]]);
    // n is never visited after an ignore.
    assert.ok(!u.log.some((x) => x.arg === xq("incoming", RT, roleKey("negates", u.n))));
    const m = world(4n, null, false, true);
    assert.equal(reason(acquire6(m, GU)), "incomplete");
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 3: checking, endpoint selection and all four kinds in one test

/** §19 test 0 as an exists form, over the same grants. */
const EX19 = EX(sel("source"), sel("ref"), and(eq(gSel("target"), pairSel("target")), member(param("K"), gSel(SS))));
const bindAll = (p: CheckedRule, role = "uses") => bindTo(p, [["K", keyValue(K)], ["grants", G], ["role", textValue(role)]]);

describe("checking the correlate form", () => {
  test("§20's rule: 35 occurrences, one correlate site, pointers without matching, the pair alone, its key type and declaration", () => {
    const m = new RuleWork();
    const p = plan(RULE20, DECLS, m);
    // correlate 1, E 4 (extract, field, field, row), F 3 (some, field, row), predicate 27: and, eq 7, and, eq 7, and, eq 5, member 5.
    assert.deepEqual([m.resolved, m.expressions.checked, m.tests, m.sites], [35, 35, 1, 1]);
    assert.equal(m.expressions.executed, 0, "nothing runs while checking");
    assert.deepEqual(inspectRule(p), { tests: 1, dispositions: ["suppress"], fallback: "dispute", sites: [1], matching: false, parameters: ["K", "grants", "role"] });
    assert.deepEqual(ruleNeeds(p), { matching: false, pointers: true }, "correlate needs pointers(n), never the group");
    assert.deepEqual(rulePair(p).endpoints, []);
    assert.equal(ruleSite(p, 0, 0), "correlate");
    assert.deepEqual(ruleCorrelate(p, 0, 0), { relation: "grants", position: 1, key: option(refTy) });
    assert.equal(ruleExists(p, 0, 0), null);
    assert.throws(() => ruleCorrelate(p, 1, 0), RangeError);
    assert.throws(() => ruleCorrelate(p, 0, 1), RangeError);
    assert.throws(() => ruleCorrelate({} as CheckedRule, 0, 0), TypeError);
    assert.throws(() => ruleCorrelate(new Proxy(p, {}), 0, 0), TypeError);
    // Even with an empty relation the rule asks pointers(n).
    assert.deepEqual(ruleNeeds(plan([[[COR(lit(TRUE), lit(TRUE), lit(TRUE)), "ignore"]], "dispute"])), { matching: false, pointers: true });
    // The four kinds are numbered together in tree order.
    const mixed = plan([[[or(M(lit(TRUE)), or(CORR20, or(Pt(lit(TRUE)), EX19))), "ignore"]], "dispute"]);
    assert.deepEqual([0, 1, 2, 3].map((s) => ruleSite(mixed, 0, s)), ["matching", "correlate", "pointer", "exists"]);
    assert.deepEqual([0, 1, 2, 3].map((s) => ruleCorrelate(mixed, 0, s) !== null), [false, true, false, false]);
    assert.deepEqual([0, 1, 2, 3].map((s) => ruleExists(mixed, 0, s) !== null), [false, false, false, true]);
    assert.deepEqual(ruleNeeds(mixed), { matching: true, pointers: true });
  });

  test("E selects only on row.pair, the predicate only on row.pair, F never; behind a short circuit too", () => {
    const S2: ParameterDeclaration[] = [["S2", "relation", T_SET(recordT(["signers", KEYS_T]))]];
    assert.deepEqual(rulePair(plan([[[COR(pairSel(SS), sel("signers"), lit(TRUE), ["S2"]), "ignore"]], "dispute"], S2)).endpoints, [SS]);
    assert.deepEqual(rulePair(plan([[[COR(E20, F20, self(pairSel(TH))), "ignore"]], "dispute"])).endpoints, [TH]);
    assert.deepEqual(rulePair(plan([[[and(lit(FALSE), COR(pairSel(SS), sel("signers"), lit(TRUE), ["S2"])), "ignore"]], "dispute"], S2)).endpoints, [SS]);
    assert.deepEqual(rulePair(plan([[[or(lit(TRUE), COR(E20, F20, self(pairSel(SH)))), "ignore"]], "dispute"])).endpoints, [SH]);
    // In E and in the predicate the row is a record holding the pair: field(row, sourceSigners) is no field and no selection.
    invalid([[[COR(sel(SS), sel("signers"), lit(TRUE), ["S2"]), "ignore"]], "dispute"], S2);
    invalid([[[COR(E20, F20, self(sel(SS))), "ignore"]], "dispute"]);
    // p.ref is the pointer's own Ref.
    assert.deepEqual(rulePair(plan([[[COR(E20, F20, self(pSel("ref"))), "ignore"]], "dispute"])).endpoints, []);
  });

  test("F on row.sourceSigners and on row.pair.sourceSigners in a G with its own pair field adds no endpoint", () => {
    const GP: ParameterDeclaration[] = [["GP", "relation", T_SET(recordT(["pair", recordT([SS, KEYS_T])], [SS, KEYS_T]))], ["ks", "value", KEYS_T]];
    for (const F of [sel(SS), field(sel("pair"), SS)]) {
      assert.deepEqual(rulePair(plan([[[COR(param("ks"), F, self(gSel(SS)), ["GP"]), "ignore"]], "dispute"], GP)).endpoints, []);
    }
    assert.deepEqual(rulePair(plan([[[COR(param("ks"), sel(SS), self(field(gSel("pair"), SS)), ["GP"]), "ignore"]], "dispute"], GP)).endpoints, []);
  });

  test("a later selection fixes an earlier whole-pair equality in either test order; without it the key types differ", () => {
    const GW: ParameterDeclaration[] = [["GW", "relation", T_SET(recordT(["w", recordT(["source", refTy], [SS, KEYS_T], ["target", refTy])]))]];
    const whole = COR(field(rowS, "pair"), sel("w"), lit(TRUE), ["GW"]);
    const later = self(sel(SS));
    assert.deepEqual(rulePair(plan([[[whole, "ignore"], [later, "ignore"]], "dispute"], GW)).endpoints, [SS]);
    assert.deepEqual(rulePair(plan([[[later, "ignore"], [whole, "ignore"]], "dispute"], GW)).endpoints, [SS]);
    invalid([[[whole, "ignore"]], "dispute"], GW);
  });

  test("all four kinds in one test on §18, hidden behind true, with one syntax array twice: one read and one use per pair", () => {
    const U = eq(pSel("role"), lit(textValue("uses")));
    const C = eq(pSel("context"), lit(make(option(textTy), { kind: "some", value: { kind: "text", value: "c" } })));
    // E varies with the target: the two uses of c's one read find grant 6 at c → a and grant 5 at c → b.
    const TWICE = COR(some(pairSel("target")), F20, eq(gSel("ref"), pairSel("source")));
    const rule = bindAll(plan([[[or(lit(TRUE), and(M(U), and(Pt(C), and(EX19, and(TWICE, TWICE))))), "dispute"]], "dispute"]));
    for (const S of [[0, 1], [1, 0]]) {
      const meter = new DemandsWork();
      const run = ok(run20(lab({ S }), rule, dOf(f), meter));
      assert.deepEqual(outputsOf(run), OUT_DISPUTE);
      const want: Record<string, number[][]> = {
        "a>f": [[0, 1], [3], [3, 4], [0, 1, 2, 3], [0, 1, 2, 3]], "b>f": [[], [], [], [0], [0]],
        "c>a": [[0], [], [6], [0, 1], [0, 1]], "c>b": [[0], [], [], [0, 1], [0, 1]], "d>c": [[0], [], [], [], []],
      };
      const combos: Record<string, [number, number][]> = {
        "a>f": [[0, 2], [0, 3], [0, 4], [1, 2], [1, 3], [1, 4], [2, 2], [2, 3], [2, 4], [3, 2], [3, 3], [3, 4]],
        "b>f": [[0, 1]], "c>a": [[0, 6], [1, 6]], "c>b": [[0, 5], [1, 5]], "d>c": [],
      };
      for (let k = 0; k < 5; k += 1) {
        const j = correctionJudgment(run, k)!;
        const pair = pairName(run, k);
        assert.deepEqual([0, 1, 2, 3, 4].map((s) => judgmentSiteKind(j, 0, s)), ["matching", "pointer", "exists", "correlate", "correlate"]);
        assert.deepEqual([0, 1, 2, 3, 4].map((s) => judgmentSite(j, 0, s).witnesses), want[pair], pair);
        for (const s of [3, 4]) assert.deepEqual(judgmentCorrelate(j, 0, s)!.combinations, combos[pair], pair);
        assert.deepEqual([judgmentCorrelate(j, 0, 0), judgmentCorrelate(j, 0, 1), judgmentCorrelate(j, 0, 2), judgmentExists(j, 0, 3)], [null, null, null, null]);
        assert.throws(() => judgmentCorrelatePointer(j, 0, 2, 0), TypeError);
        assert.throws(() => judgmentCorrelateRow(j, 0, 0, 0), TypeError);
      }
      // Four reads behind five uses; three indexes (exists and two correlate sites) of seven rows each, once.
      assert.deepEqual([meter.correct.sourceReads, meter.correct.sourceUses, meter.correct.sources.questions], [4, 5, 8]);
      assert.deepEqual([meter.correct.rules.indexes, meter.correct.rules.keys, meter.correct.rules.visits], [3, 21, 15]);
    }
  });

  test("missing, wrong-kind and wrong-type operands, malformed arrays, unequal keys and non-Bool predicates are invalid; a two-name operand defers early", () => {
    const decls: ParameterDeclaration[] = [...DECLS, ["V", "value", G_TY]];
    for (const A of [["nope"], ["K"], ["V"], [], [5], "grants", ["grants", "rows", "x"], ["", "rows"], ["grants", ""], [["grants"]]]) {
      invalid([[[COR(E20, F20, lit(TRUE), A), "ignore"]], "dispute"], decls, JSON.stringify(A));
    }
    // Two valid nonempty names stay deferred, before any later fault and even after an earlier type fault.
    deferred([[[COR(E20, F20, lit(num(1n)), ["grants", "rows"]), "ignore"]], "dispute"]);
    deferred([[[eq(lit(TRUE), lit(num(1n))), "ignore"], [COR(E20, F20, lit(TRUE), ["prior", "rows"]), "ignore"]], "dispute"]);
    invalid([[[["correlate", ["grants"], E20, F20], "ignore"]], "dispute"]);
    invalid([[[["correlate", ["grants"], E20, F20, lit(TRUE), lit(TRUE)], "ignore"]], "dispute"]);
    const hole = ["correlate", ["grants"], E20, F20, lit(TRUE)];
    delete hole[3];
    invalid([[[hole, "ignore"]], "dispute"], DECLS, "a hole");
    invalid([[[COR(E20, sel("target"), lit(TRUE)), "ignore"]], "dispute"], DECLS, "Option(Ref) against Ref");
    invalid([[[COR(E20, F20, gSel("ref")), "ignore"]], "dispute"], DECLS, "a Ref predicate");
    invalid([[[COR(sel("source"), sel("ref"), lit(TRUE)), "ignore"]], "dispute"], DECLS, "E sees {p, pair}, not the pair");
    invalid([[[COR(E20, field(rowS, "g"), lit(TRUE)), "ignore"]], "dispute"], DECLS, "F sees the grant itself");
    invalid([[[COR(E20, F20, eq(sel("ref"), pairSel("source"))), "ignore"]], "dispute"], DECLS, "the predicate sees {g, p, pair}");
    invalid([[[COR(param("grants"), F20, lit(TRUE)), "ignore"]], "dispute"]);
    // correlate is no expression outside a rule.
    assert.deepEqual(checkExpression(CORR20, recordT(["source", refTy], ["target", refTy]), DECLS), { ok: false, reason: "invalid-program" });
    assert.deepEqual(checkOperation(["where", ["grants"], CORR20], DECLS), { ok: false, reason: "invalid-program" });
  });

  test("no correction form inside any argument of correlate, nor correlate inside any argument of another form", () => {
    const forms = [M(lit(TRUE)), Pt(lit(TRUE)), EX19, CORR20];
    for (const form of forms) {
      invalid([[[COR(form, lit(TRUE), lit(TRUE)), "ignore"]], "dispute"]);
      invalid([[[COR(lit(TRUE), form, lit(TRUE)), "ignore"]], "dispute"]);
      invalid([[[COR(E20, F20, form), "ignore"]], "dispute"]);
      invalid([[[COR(E20, F20, ["if", lit(TRUE), lit(TRUE), form]), "ignore"]], "dispute"], DECLS, "even in an unused arm");
    }
    invalid([[[M(CORR20), "ignore"]], "dispute"]);
    invalid([[[Pt(CORR20), "ignore"]], "dispute"]);
    invalid([[[EX(CORR20, lit(TRUE), lit(TRUE)), "ignore"]], "dispute"]);
    invalid([[[EX(lit(TRUE), CORR20, lit(TRUE)), "ignore"]], "dispute"]);
    invalid([[[EX(sel("source"), sel("ref"), CORR20), "ignore"]], "dispute"]);
  });

  test("an outer binder is reserved and unreadable in each argument; disjoint arguments may reuse a name", () => {
    const someA = lit(make(option(refTy), { kind: "some", value: refIn(a) }));
    const outer = (inner: unknown) => caseOf(someA, lit(FALSE), "x", inner);
    const rebind = (absent: unknown, body: unknown) => caseOf(someA, absent, "x", body);
    invalid([[[outer(COR(some(local("x")), F20, lit(TRUE))), "ignore"]], "dispute"], DECLS, "capture in E");
    invalid([[[outer(COR(E20, some(local("x")), lit(TRUE))), "ignore"]], "dispute"], DECLS, "capture in F");
    invalid([[[outer(COR(E20, F20, eq(local("x"), gSel("ref")))), "ignore"]], "dispute"], DECLS, "capture in the predicate");
    invalid([[[outer(COR(rebind(E20, some(local("x"))), F20, lit(TRUE))), "ignore"]], "dispute"], DECLS, "shadow in E");
    invalid([[[outer(COR(E20, rebind(F20, some(local("x"))), lit(TRUE))), "ignore"]], "dispute"], DECLS, "shadow in F");
    invalid([[[outer(COR(E20, F20, rebind(lit(FALSE), lit(TRUE)))), "ignore"]], "dispute"], DECLS, "shadow in the predicate");
    invalid([[[COR(caseOf(someA, E20, "grants", some(local("grants"))), F20, lit(TRUE)), "ignore"]], "dispute"], DECLS, "a parameter name");
    // y in all three arguments, and x read outside the form in the Some arm, which executes. Every key is Some(a),
    // so each of a's four source rows meets the whole relation; three grants have ref a.
    const y = (absent: unknown) => caseOf(someA, absent, "y", some(local("y")));
    const yp = caseOf(someA, lit(FALSE), "y", eq(local("y"), gSel("ref")));
    const p = plan([[[outer(and(eq(local("x"), sel("source")), COR(y(E20), y(F20), yp))), "ignore"]], "dispute"]);
    const af = supplied("a>f");
    const j = judgeWithSource(bindAll(p), af.pair, af.group, sourceOf("a"));
    assert.deepEqual(inspectJudgment(j).tests, [true]);
    assert.deepEqual(judgmentCorrelatePointer(j, 0, 0, 2), { key: judgmentCorrelatePointer(j, 0, 0, 2).key, group: [0, 1, 2, 3, 4, 5, 6], hits: [2, 3, 4] });
    assert.equal(judgmentCorrelate(j, 0, 0)!.combinations.length, 12);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 4: reads, handles, positions, copies, host errors and meters

describe("misuse and inspection", () => {
  test("each field of correlate and its operand is read once per appearance; later mutation changes nothing", () => {
    const reads = new Map<string, number>();
    const watch = <T extends object>(name: string, o: T): T => new Proxy(o, {
      get(t, k, r) {
        const key = `${name}.${String(k)}`;
        reads.set(key, (reads.get(key) ?? 0) + 1);
        return Reflect.get(t, k, r);
      },
    });
    const A = watch("A", ["grants"]);
    const co = watch("co", ["correlate", A, E20, F20, PRED20]);
    const p = plan([[[co, "suppress"]], "dispute"]);
    for (const k of ["co.0", "co.1", "co.2", "co.3", "co.4", "co.length", "A.0", "A.length"]) assert.equal(reads.get(k), 1, k);
    const af = supplied("a>f");
    const before = correlatedOf(judgeWithSource(bindAll(p), af.pair, af.group, sourceOf("a")));
    (co as unknown[])[2] = some(pairSel("source"));
    (A as unknown[])[0] = "K";
    assert.deepEqual(correlatedOf(judgeWithSource(bindAll(p), af.pair, af.group, sourceOf("a"))), before);
  });

  test("cycles through correlate and host errors in its syntax", () => {
    const loop: unknown[] = ["correlate", ["grants"], null, F20, lit(TRUE)];
    loop[2] = loop;
    invalid([[[loop, "ignore"]], "dispute"]);
    const inner: unknown[] = ["not", null];
    const outer = COR(E20, F20, inner);
    inner[1] = outer;
    invalid([[[outer, "ignore"]], "dispute"]);
    const boom = new Error("host");
    const thrown = ["correlate", ["grants"], E20, F20, lit(TRUE)];
    Object.defineProperty(thrown, 4, { get() { throw boom; }, enumerable: true });
    assert.throws(() => checkRule([[[thrown, "ignore"]], "dispute"], DECLS), (e) => e === boom);
    const op = ["grants"];
    Object.defineProperty(op, 0, { get() { throw boom; }, enumerable: true });
    assert.throws(() => checkRule([[[COR(E20, F20, lit(TRUE), op), "ignore"]], "dispute"], DECLS), (e) => e === boom);
  });

  test("a later test finds both grants on the last source row after an earlier site misses", () => {
    const p = plan([[[Pt(lit(FALSE)), "ignore"], [CORR20, "suppress"]], "dispute"]);
    const af = supplied("a>f");
    const j = judgeWithSource(bindAll(p, "quotes"), af.pair, af.group, sourceOf("a"));
    assert.equal(inspectJudgment(j).winner, 1);
    assert.deepEqual(judgmentSite(j, 0, 0).witnesses, []);
    assert.deepEqual(judgmentSite(j, 1, 0).witnesses, [3]);
    assert.deepEqual(judgmentCorrelate(j, 1, 0)!.combinations, [[3, 3], [3, 4]]);
  });

  test("forged handles, bad positions, wrong kinds and fresh inspection copies", () => {
    const af = supplied("a>f");
    const j = judgeWithSource(RULE_USES, af.pair, af.group, sourceOf("a"));
    for (const fn of [() => judgmentCorrelate({} as RuleJudgment, 0, 0), () => judgmentCorrelate(new Proxy(j, {}), 0, 0),
      () => judgmentCorrelatePointer({} as RuleJudgment, 0, 0, 0), () => judgmentCorrelateRow({} as RuleJudgment, 0, 0, 0)]) {
      assert.throws(fn, TypeError);
    }
    for (const [t, s] of [[1, 0], [0, 1], [-1, 0], [0.5, 0]]) assert.throws(() => judgmentCorrelate(j, t!, s!), RangeError, `${t},${s}`);
    for (const i of [4, -1, 1.5, NaN]) assert.throws(() => judgmentCorrelatePointer(j, 0, 0, i), RangeError, String(i));
    for (const p of [7, -1, 1.5, NaN]) assert.throws(() => judgmentCorrelateRow(j, 0, 0, p), RangeError, String(p));
    const x = judgmentCorrelate(j, 0, 0)!;
    x.combinations.push([9, 9]);
    x.combinations[0]![1] = 99;
    const y = judgmentCorrelatePointer(j, 0, 0, 0);
    y.group.push(99);
    y.hits.length = 0;
    assert.deepEqual(correlatedOf(j), expectedOf("a>f", "uses"));
    assert.notEqual(judgmentCorrelatePointer(j, 0, 0, 0).key, judgmentCorrelatePointer(j, 0, 0, 0).key, "a fresh key Value each time");
    assert.equal(bytesOf(judgmentCorrelatePointer(j, 0, 0, 2).key), optRefHex(null), "the None key of a miss");
    assert.equal(judgmentSource(j), x.source);
    assert.equal(inspectSource(x.source).count, 4);
  });

  test("changed bindings on one plan; repeated and nested calls accumulate on one meter with fresh allowances", () => {
    const af = supplied("a>f"), bf = supplied("b>f");
    // Bound to J: at a → f grants 2 and 3 for both uses pointers; at b → f grant 1.
    const withJ = bind20("uses", G, J);
    assert.deepEqual(judgmentCorrelate(judgeWithSource(withJ, af.pair, af.group, sourceOf("a")), 0, 0)!.combinations, [[0, 2], [0, 3], [1, 2], [1, 3]]);
    assert.deepEqual(judgmentCorrelate(judgeWithSource(withJ, bf.pair, bf.group, sourceOf("b")), 0, 0)!.combinations, []);
    assert.deepEqual(judgmentCorrelate(judgeWithSource(bind20("quotes", G, J), bf.pair, bf.group, sourceOf("b")), 0, 0)!.combinations, [[0, 1]]);
    // a → f alone takes 290 steps: twice on one meter under an allowance of 290 each; 289 stops.
    const m = new RuleWork();
    const lim: RuleLimits = { ...RULE_LIMITS, steps: 290 };
    judgeWithSource(RULE_USES, af.pair, af.group, sourceOf("a"), m, lim);
    judgeWithSource(RULE_USES, af.pair, af.group, sourceOf("a"), m, lim);
    assert.deepEqual([m.expressions.executed, m.indexes, m.keys, m.lookups], [580, 2, 14, 8]);
    assert.throws(() => judgeWithSource(RULE_USES, af.pair, af.group, sourceOf("a"), m, { ...RULE_LIMITS, steps: 289 }), ExecutionLimit);
    // A judgment nested inside the group read of another, on one meter.
    const n = new RuleWork();
    let inner: RuleJudgment | null = null;
    const group = new Proxy([...af.group], {
      get(t, k, r) {
        if (k === "0" && inner === null) inner = judgeWithSource(RULE_USES, bf.pair, bf.group, sourceOf("b"), n);
        return Reflect.get(t, k, r);
      },
    });
    const outer = judgeWithSource(RULE_USES, af.pair, group, sourceOf("a"), n);
    assert.deepEqual([judgmentCorrelate(outer, 0, 0)!.combinations.length, judgmentCorrelate(inner!, 0, 0)!.sources], [4, 1]);
    assert.equal(n.expressions.executed, 290 + 72);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 5: work and limits

describe("work and limits", () => {
  const at20 = (role: "uses" | "quotes", rule: Partial<RuleLimits>) => {
    const x = lab();
    const limits: EndpointLimits = { joint: LIMITS, rule: { ...RULE_LIMITS, ...rule }, pairNodes: 65_536 };
    return runEndpoints(dOf(f), ROLES2(), role === "uses" ? RULE_USES : RULE_QUOTES, null, x.columns, x.S, x.H, x.P, new DemandsWork(), null, limits);
  };

  test("the table's ceilings: 450 and 430 steps fit and one less stops; 139 and 135 components fit and one less stops; no arithmetic", () => {
    for (const [role, steps, components] of [["uses", 450, 139], ["quotes", 430, 135]] as const) {
      assert.equal(at20(role, { steps }).outcome, "passed");
      assert.throws(() => at20(role, { steps: steps - 1 }), ExecutionLimit, `${role} steps`);
      assert.equal(at20(role, { components }).outcome, "passed");
      assert.throws(() => at20(role, { components: components - 1 }), ExecutionLimit, `${role} components`);
      assert.equal(at20(role, { units: 0 }).outcome, "passed");
    }
  });

  test("keys and combinations share one allowance of steps, components and arithmetic: exact boundaries and one less", () => {
    // N = {k Number} with k = 1, 2. E = 1 + 1 on each of c's two source rows, F = k + 0, predicate (1 + 1) = g.k:
    // each sum 12 units. Steps: E 3 × 2, F 4 × 2, two predicate runs of 7 and the leaf: 29. Units: two E, two F,
    // two predicates: 72. Components: one merge and one grouping comparison, two lookups of one comparison, two eq: 6.
    const NT = T_SET(recordT(["k", { kind: "number" }]));
    const rel = make(NT, [[["k", { kind: "number", numerator: 1n, denominator: 1n }]], [["k", { kind: "number", numerator: 2n, denominator: 1n }]]]);
    const one = lit(num(1n));
    const p = plan([[[COR(["add", one, one], ["add", sel("k"), lit(num(0n))], eq(["add", one, one], gSel("k")), ["N"]), "ignore"]], "dispute"],
      [["N", "relation", NT]]);
    const rule = bindTo(p, [["N", rel]]);
    const ca = supplied("c>a");
    const run = (limits: Partial<RuleLimits>) => {
      const m = new RuleWork();
      const j = judgeWithSource(rule, ca.pair, ca.group, sourceOf("c"), m, { ...RULE_LIMITS, ...limits });
      return { m, j };
    };
    const { m, j } = run({ steps: 29, units: 72, components: 6 });
    assert.deepEqual(judgmentCorrelate(j, 0, 0)!.combinations, [[0, 1], [1, 1]]);
    assert.deepEqual([m.expressions.executed, m.expressions.arithmeticUnits, m.keyComparisons, m.predicateRuns, m.hits], [29, 72, 4, 2, 2]);
    for (const l of [{ steps: 28 }, { units: 71 }, { components: 5 }]) assert.throws(() => run(l), ExecutionLimit, JSON.stringify(l));
    // 47 units cover the first E (12) and both F (24); the first predicate's sum would reach 48 and stops.
    const r = new RuleWork();
    assert.throws(() => judgeWithSource(rule, ca.pair, ca.group, sourceOf("c"), r, { ...RULE_LIMITS, units: 47 }), ExecutionLimit);
    assert.deepEqual([r.keys, r.predicateRuns], [2, 1]);
  });

  test("128 levels through E and the predicate fit and 129 stop", () => {
    const nots = (k: number, x: unknown): unknown => (k === 0 ? x : not(nots(k - 1, x)));
    // correlate at level 1, each argument root at 2: 126 nots put the literal at 128.
    for (const [E, F] of [[nots(126, lit(TRUE)), lit(TRUE)], [lit(TRUE), nots(126, lit(TRUE))]]) plan([[[COR(E, F, lit(TRUE)), "ignore"]], "dispute"]);
    for (const [E, F] of [[nots(127, lit(TRUE)), lit(TRUE)], [lit(TRUE), nots(127, lit(TRUE))]]) {
      assert.throws(() => checkRule([[[COR(E, F, lit(TRUE)), "ignore"]], "dispute"], DECLS), ExecutionLimit);
    }
    plan([[[COR(E20, F20, nots(126, lit(TRUE))), "ignore"]], "dispute"]);
    assert.throws(() => checkRule([[[COR(E20, F20, nots(127, lit(TRUE))), "ignore"]], "dispute"], DECLS), ExecutionLimit);
  });

  /** n rows {k} with k = 0..n − 1, a source of q pointers at x, and a constant empty-record key on both sides. */
  function product(n: number, q: number, predicate: Value) {
    const NT = T_SET(recordT(["k", { kind: "number" }]));
    const rel = make(NT, Array.from({ length: n }, (_, i) => [["k", { kind: "number", numerator: BigInt(i), denominator: 1n }]]));
    const rule = bindTo(plan([[[COR(["record", []], ["record", []], lit(predicate), ["N"]), "ignore"]], "dispute"], [["N", "relation", NT]]), [["N", rel]]);
    const x = sha("78"), y = sha("79");
    const ptr = (pos: number) => [["context", { kind: "none" }], ["position", { kind: "number", numerator: BigInt(pos), denominator: 1n }], ["ref", refIn(x)],
      ["role", { kind: "text", value: "uses" }], ["target", refIn(y)]];
    const source = prepareSource(make(refTy, refIn(x)), make(SOURCE_TY, Array.from({ length: q }, (_, i) => [["key", [["ref", refIn(x)]]], ["value", ptr(i)]])));
    const pair = make(recordT(["source", refTy], ["target", refTy]), [["source", refIn(x)], ["target", refIn(y)]]);
    return { rule, source, pair, group: [make(POINTER_TY, ptr(0))] };
  }

  test("a modest constant-key product: 16 pointers by 32 grants, all hits and then none; a lowered step limit stops inside it", () => {
    for (const [value, hits] of [[TRUE, 512], [FALSE, 0]] as const) {
      const w = product(32, 16, value);
      const m = new RuleWork();
      const j = judgeWithSource(w.rule, w.pair, w.group, w.source, m);
      assert.equal(judgmentCorrelate(j, 0, 0)!.combinations.length, hits);
      // Steps: 16 E, 32 F, 512 predicates, one leaf = 561. Comparisons: 32 equal keys merge left runs whole, 16 per level
      // over 5 levels = 80, then 31 grouping and 16 lookups of one comparison: 127, each one component.
      assert.deepEqual([m.predicateRuns, m.hits, m.lookups, m.keys, m.expressions.executed, m.keyComparisons], [512, hits, 16, 32, 561, 127]);
      assert.equal(m.positions, 32 + hits);
      assert.equal(judgmentCorrelatePointer(j, 0, 0, 15).group.length, 32);
      assert.deepEqual(judgmentSite(j, 0, 0).witnesses, hits > 0 ? Array.from({ length: 16 }, (_, i) => i) : []);
    }
    // 300 steps: row i ends after 65 + 33i steps; row 8 starts at 297 and its fourth predicate run stops.
    const w = product(32, 16, TRUE);
    const m = new RuleWork();
    assert.throws(() => judgeWithSource(w.rule, w.pair, w.group, w.source, m, { ...RULE_LIMITS, steps: 300 }), ExecutionLimit);
    assert.deepEqual([m.predicateRuns, m.hits, m.lookups], [8 * 32 + 4, 8 * 32 + 3, 9]);
    // 127 components fit; 126 stop at the last lookup.
    judgeWithSource(w.rule, w.pair, w.group, w.source, new RuleWork(), { ...RULE_LIMITS, components: 127 });
    assert.throws(() => judgeWithSource(w.rule, w.pair, w.group, w.source, new RuleWork(), { ...RULE_LIMITS, components: 126 }), ExecutionLimit);
  });
});
