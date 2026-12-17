// Slice 3.37 (docs/alg2/3-37-earlier-rows.md): which earlier rows support this decision? A correction
// rule consults a supplied relation G through ["exists", A, E, F, predicate] (spec/alg2/08-discovery.md
// §§3–7, 11 §§2–4, 01 §1, 05 §2, 07 §1, 10 §2; discovery §19 with §§4, 8, 11 and 16–18; program bytes,
// "endpoint or earlier row" and "binder scope").
//
// Every request, body, typed response, receipt, observation, proof and expected Set below is built by
// the hand encoder and signer of ./hand.ts. Each published §19 length and digest is reproduced from
// hand bytes before any witness call. Visit orders, groups, hits, keys, decisions rows, causes rows,
// links and every count of occurrences, F evaluations, lookups, whole-key comparisons, predicate
// runs, hits, steps, components and arithmetic units are derived by hand in the comments beside each
// check, from the §§8, 11, 16 and 19 tables and chapter 08 §§3–6. Each route is keyed: it accepts
// exactly the listed inputs, throws on anything else, records its route and argument, and stops a
// faulty traversal by a finite guard.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Column, StrictAnswer } from "../src/acquire.ts";
import type { Lookup, RosterEntry } from "../src/coverage.ts";
import {
  correctByRule, correctEndpoints, correctionDemandOf, correctionJudgment, correctionOccurrences, correctionVisit, inspectCorrection,
  isCorrection, type Correction, type CorrectionResult,
} from "../src/correct.ts";
import { demandAt, DemandsWork } from "../src/demands.ts";
import { runEndpoints, runFollow, type EndpointLimits } from "../src/internal/decisions.ts";
import { LIMITS } from "../src/internal/totals.ts";
import { encodeRequest, isRequest } from "../src/request.ts";
import { rowEvidence } from "../src/response.ts";
import { ExecutionLimit, Unimplemented } from "../src/restricted.ts";
import { inspectStanding, standingDecision } from "../src/standing.ts";
import {
  bindRule, checkExpression, checkOperation, checkRule, encodeValue, inspectJudgment, inspectRule, inspectValue,
  judgeRule, judgeWithSource, judgmentEntry, judgmentExists, judgmentExistsRow, judgmentPair, judgmentSite, judgmentSiteKind, makeValue,
  ruleExists, ruleNeeds, rulePair, ruleSite, RULE_LIMITS, RuleWork, startEndpointRule, startRule, startSourceRule, ValueWork,
  type BoundRule, type CheckedRule, type ParameterDeclaration, type RuleJudgment, type RuleLimits, type Value, type ValueInput,
  type ValueType,
} from "../src/value.ts";
import {
  ar, author, bodyHex, bs, clean, COVERAGE, header, HEADER_T, hex, INCOMING_T, J, K, observation, OBSERVATION, pointer, POINTER_T,
  PROOF_T, proofRow, qHex, rec, receipt, REF_KEY_T, refKey, response, row, SEED_J, SEED_K, sha, signBy, tg, tx, unhex, wrap,
  type BodySpec,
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
const SIG = (key: "J" | "K", letter: string) => clean(signBy(key === "K" ? SEED_K : SEED_J, BODY[letter]!));

const RT = INCOMING_T.rt;
const roleKey = (role: string, t: string) => ar(tx(role), tg.ref(t));
const NEG_EMPTY = response(RT, POINTER_T, []);
const BODY_MISS = response(REF_KEY_T, HEADER_T, []);
const PROOF_MISS = response(REF_KEY_T, PROOF_T, []);
const PTR_MISS = response(REF_KEY_T, POINTER_T, []);

interface Holdings {
  readonly source: string;
  readonly rev: string;
  readonly boundary: string;
  readonly holds: readonly string[];
  readonly signs: Readonly<Record<string, readonly ("J" | "K")[]>>;
}
/** §16: L has a,c and K on a and c; R has a,b,d, J and K on a, K on b and d; E has f,b,d. */
const L0: Holdings = { source: "4c", rev: "01", boundary: "01", holds: ["a", "c"], signs: { a: ["K"], c: ["K"] } };
const R0: Holdings = { source: "52", rev: "01", boundary: "01", holds: ["a", "b", "d"], signs: { a: ["J", "K"], b: ["K"], d: ["K"] } };
const E0: Holdings = { source: "45", rev: "01", boundary: "01", holds: ["f", "b", "d"], signs: {} };

const qOf = (h: Holdings, index: string, keyT: string, key: string) => clean(qHex(h.source, h.rev, h.boundary, null, index, keyT, key, []));
const qIn = (h: Holdings, role: string, t: string) => qOf(h, "incoming", RT, roleKey(role, t));
const qBody = (h: Holdings, r: string) => qOf(h, "body", REF_KEY_T, refKey(r));
const qProof = (h: Holdings, r: string) => qOf(h, "proof", REF_KEY_T, refKey(r));
const qPtr = (h: Holdings, r: string) => qOf(h, "pointers", REF_KEY_T, refKey(r));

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
function bodyAt(h: Holdings, letter: string) {
  const r = REF[letter]!;
  return h.holds.includes(letter)
    ? { resp: response(REF_KEY_T, HEADER_T, [row(refKey(r), header(r, SPEC[letter]!))]), bodies: [BODY[letter]!] }
    : { resp: BODY_MISS, bodies: [] as Uint8Array[] };
}
function proofAt(h: Holdings, letter: string) {
  const r = REF[letter]!;
  const keys = [...(h.signs[letter] ?? [])].sort();
  if (keys.length === 0) return { resp: PROOF_MISS, bodies: [] as Uint8Array[] };
  return { resp: response(REF_KEY_T, PROOF_T, keys.map((k) => row(refKey(r), proofRow(SIG(k, letter), r, k === "K" ? K : J)))), bodies: [BODY[letter]!] };
}
function pointersAt(h: Holdings, letter: string) {
  const r = REF[letter]!;
  if (!h.holds.includes(letter)) return { resp: PTR_MISS, bodies: [] as Uint8Array[] };
  const rows = SPEC[letter]!.pointers.map(([role, tgt, ctx], pos) => ({ role, tgt, ctx, pos })).sort(pointerOrder)
    .map((x) => row(refKey(r), pointer(x.ctx, x.pos, r, x.role, x.tgt)));
  return { resp: response(REF_KEY_T, POINTER_T, rows), bodies: [BODY[letter]!] };
}

/** Handoff §4: K's receipt [q, qual, digest] and J's observation [q, K, token, [Z]]; the pin is the observation's Ref. */
function stipulated(q: string, resp: string | null, token = "01", qual = "01") {
  const z = wrap(K, COVERAGE, receipt(q, qual, resp === null ? null : sha(resp)));
  const o = wrap(J, OBSERVATION, observation(q, K, token, [sha(z)]));
  return { z, o, pin: sha(o) };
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

function offer(s: Store, q: string, ev: { o: Uint8Array; z: Uint8Array; pin: string }, resp: string | null, candidates: readonly Uint8Array[] = []) {
  s.pins.set(clean(q), () => [{ issuer: unhex(K), pin: { observer: unhex(J), observation: unhex(ev.pin) } }]);
  s.held.set(sha(ev.o), () => ({ bodies: [ev.o], proofs: [author(ev.o)] }));
  s.held.set(sha(ev.z), () => ({ bodies: [ev.z], proofs: [author(ev.z)] }));
  s.answers.set(clean(q), () => ({ response: resp === null ? null : unhex(resp), candidates: [...candidates] }));
}
const offerFresh = (s: Store, q: string, resp: string, candidates: readonly Uint8Array[] = [], token = "01", qual = "01") =>
  offer(s, q, stipulated(q, resp, token, qual), resp, candidates);
/** A withheld response keeps its original commitment; its candidates stay. */
const withhold = (s: Store, q: string, original: string, candidates: readonly Uint8Array[] = []) =>
  offer(s, q, stipulated(q, original), null, candidates);

const LETTERS = ["f", "a", "b", "c", "d"];
function storeOf(h: Holdings): Store {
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

function plain(self: unknown, args: unknown[]): void {
  assert.equal(self, undefined, "called with a receiver");
  assert.equal(args.length, 1, "exactly one argument");
}

/** A column whose three functions accept only the inputs listed in its store; `armed.on` makes every call throw. */
function column(name: string, h: Holdings, s: Store, log: Call[], armed: { on: boolean }): Column {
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

type Vary = (s: Record<string, Store>) => void;
const both = (...vs: Vary[]): Vary => (s) => { for (const v of vs) v(s); };
/** The §16 binding: columns in array order L, R, E; S = L,R; H = E,L; P = R,L. Each component's own store. */
interface Lab {
  readonly log: Call[];
  readonly armed: { on: boolean };
  readonly columns: Column[];
  readonly S: number[];
  readonly H: number[];
  readonly P: number[];
}
function lab(o: { vary?: Vary; S?: number[] } = {}): Lab {
  const log: Call[] = [];
  const armed = { on: false };
  const hold: Record<string, Holdings> = { L: L0, R: R0, E: E0 };
  const stores: Record<string, Store> = {};
  for (const n of ["L", "R", "E"]) stores[n] = storeOf(hold[n]!);
  o.vary?.(stores);
  const columns = ["L", "R", "E"].map((n) => column(n, hold[n]!, stores[n]!, log, armed));
  return { log, armed, columns, S: o.S ?? [0, 1], H: [2, 0], P: [1, 0] };
}

const T_SET = (of: ValueType): ValueType => ({ kind: "set", of });
const SEEDS_T: ValueType = T_SET({ kind: "record", fields: [["ref", { kind: "ref" }]] });
const ROLES_T: ValueType = T_SET({ kind: "record", fields: [["role", { kind: "text" }]] });
function make(type: ValueType, input: unknown): Value {
  const r = makeValue(type, input as ValueInput, new ValueWork());
  assert.ok(r.ok, "fixture value");
  return r.value;
}
const dOf = (...refs: string[]) => make(SEEDS_T, refs.map((h) => [["ref", { kind: "ref", address: unhex(h) }]]));
const ROLES2 = () => make(ROLES_T, ["quotes", "uses"].map((x) => [["role", { kind: "text", value: x }]]));
function ok(r: CorrectionResult): Correction {
  assert.ok(r.ok, `expected a correction, got ${r.ok ? "" : r.reason}`);
  assert.ok(isCorrection(r.run));
  return r.run;
}
const reason = (r: CorrectionResult) => (r.ok ? "passed" : r.reason);
const pinsAsked = (log: Call[]) => log.filter((x) => x.kind === "pins").map((x) => x.arg);
const askedAny = (log: Call[], ...qs: string[]) => log.some((x) => qs.map(clean).includes(x.arg));
const visitedAt = (log: Call[], letter: string) => askedAny(log, ...[L0, R0].flatMap((h) => ["quotes", "uses"].map((role) => qIn(h, role, REF[letter]!))));
const proofAsked = (log: Call[]) => LETTERS.some((v) => askedAny(log, qProof(L0, REF[v]!), qProof(R0, REF[v]!)));
const noRetry = (log: Call[]) => {
  const p = pinsAsked(log);
  assert.equal(new Set(p).size, p.length, "no q is asked twice");
};

/** The 3.36 route on the §16 binding. */
const viaEndpoints = (x: Lab, rule: BoundRule, D: Value = dOf(f), meter = new DemandsWork()) =>
  correctEndpoints(D, ROLES2(), rule, null, x.columns, x.S, x.H, x.P, meter);
/** The 3.31 route on slot S alone. */
const viaFollow = (x: Lab, rule: BoundRule, D: Value = dOf(f), meter = new DemandsWork()) =>
  correctByRule(D, ROLES2(), rule, null, x.S.map((i) => x.columns[i]!), meter);
const ROUTES = [["3.31", viaFollow], ["3.36", viaEndpoints]] as const;

// ---------------------------------------------------------------------------------------------
// Rules (11 §4 syntax)

const SS = "sourceSigners", SH = "sourceHeader", TH = "targetHeader";
const key: ValueType = { kind: "key" };
const refTy: ValueType = { kind: "ref" };
const recordT = (...fields: [string, ValueType][]): ValueType => ({ kind: "record", fields });
const TRUE = make({ kind: "bool" }, { kind: "bool", value: true });
const FALSE = make({ kind: "bool" }, { kind: "bool", value: false });
const lit = (v: Value) => ["literal", v];
const rowS = ["row"];
const field = (e: unknown, s: string | number) => ["field", e, s];
const eq = (x: unknown, y: unknown) => ["eq", x, y];
const sel = (name: string) => field(rowS, name);
const gSel = (name: string) => field(field(rowS, "g"), name);
const pairSel = (name: string) => field(field(rowS, "pair"), name);
const member = (x: unknown, s: unknown) => ["member", x, s];
const and = (x: unknown, y: unknown) => ["and", x, y];
const or = (x: unknown, y: unknown) => ["or", x, y];
const not = (e: unknown) => ["not", e];
const param = (name: string) => ["param", name];
const local = (name: string) => ["local", name];
const caseOf = (o: unknown, absent: unknown, name: string, present: unknown) => ["case", o, absent, name, present];
const M = (p: unknown) => ["matching", p];
const Pt = (p: unknown) => ["pointer", p];
const EX = (E: unknown, F: unknown, predicate: unknown, A: unknown = ["grants"]) => ["exists", A, E, F, predicate];

/** G of §19: ref Ref, sourceSigners Set(Key), target Ref. */
const G_ROW: ValueType = recordT(["ref", refTy], ["sourceSigners", T_SET(key)], ["target", refTy]);
const G_TY: ValueType = T_SET(G_ROW);
const refIn = (h: string) => ({ kind: "ref", address: unhex(h) });
const keysIn = (ks: string[]) => ks.map((k) => ({ kind: "key", key: unhex(k) }));
/** The seven grants in typed order: ref first (f < b < d < a < c), then signer sets, then target. */
const G_ROWS: [string, string[], string][] = [[f, [K], d], [b, [J], f], [a, [J], f], [a, [J, K], f], [a, [K], f], [c, [J], b], [c, [K], a]];
const grants = (rows: [string, string[], string][]) => make(G_TY, rows.map(([r, ks, t]) => [["ref", refIn(r)], [SS, keysIn(ks)], ["target", refIn(t)]]));
const G = grants(G_ROWS);
const keyValue = (h: string) => make(key, { kind: "key", key: unhex(h) });
const DECLS: ParameterDeclaration[] = [["K", "value", key], ["grants", "relation", G_TY]];

/** §19 test 0: suppress if some grant g with g.ref = pair.source has g.target = pair.target and K in g.sourceSigners. */
const TEST0 = EX(sel("source"), sel("ref"), and(eq(gSel("target"), pairSel("target")), member(param("K"), gSel(SS))));
/** §19 test 1: ignore if false and some grant g with g.target = pair.target has g.ref = pair.source. */
const EX1 = EX(sel("target"), sel("target"), eq(gSel("ref"), pairSel("source")));
const TEST1 = and(lit(FALSE), EX1);
const RULE19 = [[[TEST0, "suppress"], [TEST1, "ignore"]], "dispute"];

function plan(rule: unknown, params: readonly ParameterDeclaration[] = DECLS, meter?: RuleWork): CheckedRule {
  const r = checkRule(rule, params, meter);
  assert.ok(r.ok, "expected the rule to check");
  return r.plan;
}
const invalid = (rule: unknown, params: readonly ParameterDeclaration[] = DECLS, message?: string) =>
  assert.deepEqual(checkRule(rule, params), { ok: false, reason: "invalid-program" }, message);
const deferred = (rule: unknown, params: readonly ParameterDeclaration[] = DECLS, message?: string) =>
  assert.throws(() => checkRule(rule, params), Unimplemented, message);
function bindTo(p: CheckedRule, bindings: [string, Value][]): BoundRule {
  const r = bindRule(p, bindings);
  assert.ok(r.ok, "the rule binds");
  return r.rule;
}
const PLAN19 = plan(RULE19);
const bind19 = (k = K, g = G, p = PLAN19) => bindTo(p, [["K", keyValue(k)], ["grants", g]]);
const RULE_G = bind19();

// ---------------------------------------------------------------------------------------------
// Hand derivations of §19

const PAIRS = [["a", "f"], ["b", "f"], ["c", "a"], ["c", "b"], ["d", "c"]] as const;
/** The table: Group 0, Hits 0, Group 1, Hits 1 and the decisions row after standing. */
const TABLE: Record<string, { g0: number[]; h0: number[]; g1: number[]; h1: number[]; row: number }> = {
  "a>f": { g0: [2, 3, 4], h0: [3, 4], g1: [1, 2, 3, 4], h1: [2, 3, 4], row: 3 },
  "b>f": { g0: [1], h0: [], g1: [1, 2, 3, 4], h1: [1], row: 0 },
  "c>a": { g0: [5, 6], h0: [6], g1: [6], h1: [6], row: 4 },
  "c>b": { g0: [5, 6], h0: [], g1: [5], h1: [5], row: 2 },
  "d>c": { g0: [], h0: [], g1: [], h1: [], row: 1 },
};
const G_ROW_T = rec(["ref", "06"], ["sourceSigners", setT("07")], ["target", "06"]);
const gRowHex = ([r, ks, t]: [string, string[], string]) => ar(bs(r), ar(...ks.map(bs)), bs(t));
const G_HEX = clean(HEAD + setT(G_ROW_T) + ar(...G_ROWS.map(gRowHex)));
const refHex = (h: string) => clean(HEAD + "06" + bs(h));
const TEN_KEYS = PAIRS.flatMap(([s, t]) => [REF[s]!, REF[t]!]).map(refHex).join("");
const PRED_ROW = clean(HEAD + rec(["g", G_ROW_T], ["pair", rec(["source", "06"], ["target", "06"])]) + ar(gRowHex(G_ROWS[3]!), ar(bs(a), bs(f))));
/** Test 0 wins at a → f and c → a; the fallback disputes elsewhere. d stands, c stands, a falls, b and f stand. */
const OUT19 = {
  survivors: survivorsHex([f]),
  causes: causesHex([[d, [], []], [a, [c], []], [f, [], [b]], [c, [], [d]], [b, [], [c]]]),
  decisions: decisionsHex([[b, f, "dispute", true], [d, c, "dispute", true], [c, b, "dispute", true], [a, f, "suppress", false], [c, a, "suppress", true]]),
};
/** §11 under dispute: all five act; causes d,f,c,b,a; decisions b→f, d→c, a→f, c→b, c→a. */
const OUT_DISPUTE = {
  survivors: survivorsHex([f]),
  causes: causesHex([[d, [], []], [f, [], [b, a]], [c, [], [d]], [b, [], [c]], [a, [], [c]]]),
  decisions: decisionsHex([[b, f, "dispute", true], [d, c, "dispute", true], [a, f, "dispute", true], [c, b, "dispute", true], [c, a, "dispute", true]]),
};

const PUBLISHED: Record<string, [number, string]> = {
  "G": [830, "29a11b31c1457e3ecdcc09f54567955cc1f54505db0292c2d099bd65090b337a"],
  "Ten requested keys": [640, "19814dd8ea3f05d5952a5158054aacea18726c167b92b3de4738ce4c673112f9"],
  "Predicate row": [306, "4dda5a60958da3d8753ff61a81eb2f56628023783400e93ff6fe8ba099d70e53"],
  "Survivors": [76, "7db8d023bc5a5265aca3c875f54e2fd42e105363c0e55aa0fc17533c2990cb1a"],
  "Causes": [394, "b337eadc9769f94f557929ee7500de2320ad8792f4e56f2d645cf0e257062583"],
  "Decisions": [471, "d6891ad7d0ed66af74a90741cf767e01761a1a8ef31385f1f5ac69bb6724a131"],
  // §11 two roles under dispute, and §8's questions.
  "dispute causes": [428, "0a780e860d775a5d9150d34d7943d1c451c92bd5aac114059375f401becfcba1"],
  "dispute decisions": [469, "7e8877a43a92c4cf34f7c5bee3464b1ba997c7656841cfb6c95453eee376859b"],
  "Questions": [2_220, "ea2141d44dfd02de0d5ca93c5a1727f1022132e8f5d39f016e114fb54b14cde2"],
};
function published(name: string, h: string): string {
  const [octets, digest] = PUBLISHED[name]!;
  const x = clean(h);
  assert.equal(x.length / 2, octets, `${name}: published length`);
  assert.equal(sha(x), digest, `${name}: published digest`);
  return x;
}
const INCOMING20 = LETTERS.flatMap((v) => ["quotes", "uses"].flatMap((role) => [L0, R0].map((h) => qIn(h, role, REF[v]!))));

describe("§19 bytes by hand, before any witness call", () => {
  test("G, the ten requested keys, the predicate row, the three outputs, §11's dispute outputs and §8's questions", () => {
    assert.ok(f < b && b < d && d < a && a < c, "f, b, d, a, c in Ref order");
    published("G", G_HEX);
    published("Ten requested keys", TEN_KEYS);
    published("Predicate row", PRED_ROW);
    published("Survivors", OUT19.survivors);
    published("Causes", OUT19.causes);
    published("Decisions", OUT19.decisions);
    published("Survivors", OUT_DISPUTE.survivors);
    published("dispute causes", OUT_DISPUTE.causes);
    published("dispute decisions", OUT_DISPUTE.decisions);
    published("Questions", INCOMING20.join(""));
    // The witness's own typed G is the published Set.
    assert.equal(bytesOf(G), G_HEX);
  });
});

// ---------------------------------------------------------------------------------------------
// Checking: one more Bool form

describe("checking the exists form", () => {
  test("§19's rule: 32 occurrences, two exists sites, neither requirement, the pair alone, the key types and declarations", () => {
    const m = new RuleWork();
    const p = plan(RULE19, DECLS, m);
    // Test 0: exists 1 + E 2 + F 2 + predicate (and, eq, 3 + 3, member, param, 3) 13 = 18. Test 1: and, literal,
    // exists, E 2, F 2, predicate (eq, 3 + 3) 7 = 14. The relation operand is no occurrence.
    assert.deepEqual([m.resolved, m.expressions.checked, m.tests, m.sites], [32, 32, 2, 2]);
    assert.equal(m.expressions.executed, 0, "nothing runs while checking");
    assert.deepEqual(inspectRule(p), { tests: 2, dispositions: ["suppress", "ignore"], fallback: "dispute", sites: [1, 1], matching: false, parameters: ["K", "grants"] });
    assert.deepEqual(ruleNeeds(p), { matching: false, pointers: false }, "an exists site by itself requires neither");
    assert.deepEqual(rulePair(p).endpoints, []);
    assert.deepEqual([ruleSite(p, 0, 0), ruleSite(p, 1, 0)], ["exists", "exists"]);
    for (const t of [0, 1]) assert.deepEqual(ruleExists(p, t, 0), { relation: "grants", position: 1, key: refTy });
    assert.throws(() => ruleExists(p, 2, 0), RangeError);
    assert.throws(() => ruleExists(p, 0, 1), RangeError);
    assert.throws(() => ruleExists({} as CheckedRule, 0, 0), TypeError);
    // A matching or pointer site gives null.
    const mixed = plan([[[or(M(lit(TRUE)), or(Pt(lit(TRUE)), TEST0)), "ignore"]], "dispute"]);
    assert.deepEqual([0, 1, 2].map((s) => ruleSite(mixed, 0, s)), ["matching", "pointer", "exists"]);
    assert.deepEqual([ruleExists(mixed, 0, 0), ruleExists(mixed, 0, 1)], [null, null]);
    assert.deepEqual(ruleNeeds(mixed), { matching: true, pointers: true });
  });
});

// ---------------------------------------------------------------------------------------------
// Inspection helpers

const pairName = (run: Correction, k: number) => {
  const dd = standingDecision(inspectCorrection(run).standing, k);
  return `${nameOf(hex(dd.source))}>${nameOf(hex(dd.target))}`;
};
const outputsOf = (run: Correction) => {
  const st = inspectStanding(inspectCorrection(run).standing);
  return { survivors: bytesOf(st.survivors), causes: bytesOf(st.causes), decisions: bytesOf(st.decisions) };
};
const visitsOf = (run: Correction) => Array.from({ length: inspectCorrection(run).visits }, (_, i) => nameOf(hex(correctionVisit(run, i))));
const refOf = (v: Value) => nameOf(hex((inspectValue(v).value as { address: Uint8Array }).address));
/** Both exists sites of a judgment: group, hits, and the requested key by letter. */
function sitesOf(j: RuleJudgment) {
  const e0 = judgmentExists(j, 0, 0)!;
  const e1 = judgmentExists(j, 1, 0)!;
  return { g0: e0.group, h0: e0.hits, g1: e1.group, h1: e1.hits, k0: refOf(e0.key), k1: refOf(e1.key) };
}
/** By decisions row: the pair and its two exists sites. */
const judgedOf = (run: Correction) => Array.from({ length: inspectCorrection(run).pairs }, (_, k) => ({ pair: pairName(run, k), ...sitesOf(correctionJudgment(run, k)!) }));
const expectedJudged = () => Object.entries(TABLE).sort((x, y) => x[1].row - y[1].row).map(([pair, t]) => {
  const [s, tt] = pair.split(">");
  return { pair, g0: t.g0, h0: t.h0, g1: t.g1, h1: t.h1, k0: s!, k1: tt! };
});
/** Every link of every decisions row leads to a demand whose row is evidence of the pair's source at that position. */
function checkLinks(run: Correction): number {
  let links = 0;
  for (let k = 0; k < inspectCorrection(run).pairs; k += 1) {
    const dd = standingDecision(inspectCorrection(run).standing, k);
    for (const occ of correctionOccurrences(run, k)) {
      for (const l of occ.links) {
        const at = demandAt(inspectCorrection(run).demands, l.demand);
        assert.ok(at.mode === "strict");
        const ev = rowEvidence(at.response, l.row);
        assert.deepEqual([hex(ev.ref), ev.position], [hex(dd.source), occ.position]);
        assert.equal(hex(correctionVisit(run, correctionDemandOf(run, l.demand).visit)), hex(dd.target));
        links += 1;
      }
    }
  }
  return links;
}

// ---------------------------------------------------------------------------------------------
// Evidence 1: §19 on both correction routes, both S orders

describe("§19 which earlier rows support this decision", () => {
  for (const [route, via] of ROUTES) {
    for (const S of [[0, 1], [1, 0]]) {
      test(`${route}, S = ${S.map((i) => "LR"[i]).join(",")}: groups, hits, keys, F keys, links, outputs and counts`, () => {
        const x = lab({ S });
        const meter = new DemandsWork();
        const run = ok(via(x, RULE_G, dOf(f), meter));
        x.armed.on = true;
        // All five pairs are admitted. Reversing S visits b before a.
        assert.deepEqual(visitsOf(run), S[0] === 0 ? ["f", "a", "b", "c", "d"] : ["f", "b", "a", "c", "d"]);
        assert.deepEqual(outputsOf(run), OUT19);
        published("Survivors", outputsOf(run).survivors);
        published("Causes", outputsOf(run).causes);
        published("Decisions", outputsOf(run).decisions);
        assert.deepEqual(judgedOf(run), expectedJudged());
        // Ten requested keys in table order, test 0 then test 1 for each pair.
        const byPair = (s: string, t: string) => {
          for (let k = 0; k < 5; k += 1) if (pairName(run, k) === `${s}>${t}`) return correctionJudgment(run, k)!;
          throw new Error("no such pair");
        };
        published("Ten requested keys", PAIRS.flatMap(([s, t]) => [0, 1].map((tt) => bytesOf(judgmentExists(byPair(s, t), tt, 0)!.key))).join(""));
        // The predicate row of G[3] at a → f: {g G[3], pair (a, f)}.
        const af = byPair("a", "f");
        const predRow = make(recordT(["g", G_ROW], ["pair", recordT(["source", refTy], ["target", refTy])]),
          [["g", inspectValue(judgmentExistsRow(af, 0, 0, 3).row).value], ["pair", inspectValue(judgmentPair(af)).value]]);
        published("Predicate row", bytesOf(predRow));
        for (let k = 0; k < 5; k += 1) {
          const j = correctionJudgment(run, k)!;
          const want = TABLE[pairName(run, k)]!;
          // Test 0 wins exactly where it has a hit; test 1 is false behind literal false whatever its hits.
          assert.deepEqual(inspectJudgment(j).tests, [want.h0.length > 0, false]);
          assert.deepEqual(inspectJudgment(j).disposition, want.h0.length > 0 ? "suppress" : "dispute");
          assert.deepEqual([judgmentSiteKind(j, 0, 0), judgmentSiteKind(j, 1, 0)], ["exists", "exists"]);
          assert.deepEqual([judgmentSite(j, 0, 0), judgmentSite(j, 1, 0)],
            [{ matched: want.h0.length > 0, witnesses: want.h0 }, { matched: want.h1.length > 0, witnesses: want.h1 }]);
          for (const t of [0, 1]) {
            const e = judgmentExists(j, t, 0)!;
            assert.deepEqual([e.relation, e.position], ["grants", 1]);
            assert.equal(e.rows, G, "the caller's bound Value");
            // F keys by G position, row 0 included, even if never requested: refs, then targets.
            const fk = G_ROWS.map((_, p) => refOf(judgmentExistsRow(j, t, 0, p).key));
            assert.deepEqual(fk, t === 0 ? ["f", "b", "a", "a", "a", "c", "c"] : ["d", "f", "f", "f", "f", "b", "a"]);
            for (let p = 0; p < 7; p += 1) assert.equal(bytesOf(judgmentExistsRow(j, t, 0, p).row), clean(HEAD + G_ROW_T + gRowHex(G_ROWS[p]!)));
            // Grant 0 belongs to neither lookup at any pair.
            assert.ok(!e.group.includes(0));
          }
        }
        // The seven occurrences and ten links of §11; in L,R order exactly the §11 table.
        assert.deepEqual([inspectCorrection(run).occurrences, inspectCorrection(run).links, checkLinks(run)], [7, 10, 10]);
        if (S[0] === 0) {
          const links = (k: number) => correctionOccurrences(run, k).map((o) => [o.position, o.links.map((l) => [l.demand, l.row])]);
          assert.deepEqual([3, 0, 4, 2, 1].map(links), [
            [[0, [[2, 0], [3, 0]]], [1, [[2, 1], [3, 1]]], [2, [[0, 0], [1, 1]]]],
            [[0, [[1, 0]]]], [[0, [[6, 0]]]], [[1, [[10, 0]]]], [[0, [[15, 0]]]],
          ]);
        }
        // Contrast the two c judgments: one key c, one shared index group [5,6], hits [6] and [].
        const ca = byPair("c", "a"), cb = byPair("c", "b");
        assert.deepEqual([judgmentExists(ca, 0, 0)!.group, judgmentExists(cb, 0, 0)!.group], [[5, 6], [5, 6]]);
        assert.deepEqual([judgmentExists(ca, 0, 0)!.hits, judgmentExists(cb, 0, 0)!.hits], [[6], []]);
        // The two misses at d keep their requested keys d and c.
        const dc = byPair("d", "c");
        assert.deepEqual([refOf(judgmentExists(dc, 0, 0)!.key), refOf(judgmentExists(dc, 1, 0)!.key)], ["d", "c"]);
        // Counts: 14 F evaluations, ten lookups, 18 predicate runs, nine hits; steps 28 + 20 + 94 + 70 + 15 = 227.
        const rw = meter.correct.rules;
        assert.deepEqual([rw.visits, rw.keys, rw.indexes, rw.groups, rw.lookups, rw.predicateRuns, rw.hits], [10, 14, 2, 8, 10, 18, 9]);
        assert.equal(rw.expressions.executed, 227);
        // Whole-key comparisons: building index 0 takes 9 + 6, index 1 13 + 6; lookups 1,2,2,2,2 and 3,3,2,2,2.
        assert.equal(rw.keyComparisons, 15 + 19 + 9 + 12);
        // G positions retained: 7 per index and one per hit.
        assert.equal(rw.positions, 14 + 9);
        assert.equal(rw.expressions.arithmeticUnits, 0);
        assert.equal(meter.correct.judgments, 5);
        published("Questions", Array.from({ length: 20 }, (_, p) => {
          const at = demandAt(inspectCorrection(run).demands, p);
          assert.ok(at.mode === "strict");
          return hex(encodeRequest(at.request));
        }).sort((u, v) => INCOMING20.indexOf(u) - INCOMING20.indexOf(v)).join(""));
        noRetry(x.log);
        assert.ok(!proofAsked(x.log), "neither test asks for proofs");
      });
    }
  }
});

describe("§19 standalone judgments against the acquired ones", () => {
  test("each pair alone in a fresh session: the same tests, groups, hits and keys; 339 steps and 191 key comparisons in all", () => {
    const run = ok(viaFollow(lab(), RULE_G));
    const m = new RuleWork();
    for (let k = 0; k < 5; k += 1) {
      const acquired = correctionJudgment(run, k)!;
      const group = Array.from({ length: inspectJudgment(acquired).entries }, (_, i) => judgmentEntry(acquired, i));
      const alone = judgeRule(RULE_G, judgmentPair(acquired), group, m);
      assert.deepEqual(inspectJudgment(alone), inspectJudgment(acquired));
      assert.deepEqual(sitesOf(alone), sitesOf(acquired));
      for (const t of [0, 1]) assert.deepEqual(judgmentExists(alone, t, 0), judgmentExists(acquired, t, 0));
    }
    // Every fresh session evaluates F on all seven rows at both sites: 14 F evaluations of 2 steps each per
    // judgment. Steps a→f 28+4+39+28+3 = 102, b→f 28+4+13+28+3 = 76, c→a and c→b 28+4+21+7+3 = 63, d→c 35.
    assert.deepEqual([m.indexes, m.keys, m.lookups, m.predicateRuns, m.hits], [10, 70, 10, 18, 9]);
    assert.equal(m.expressions.executed, 339);
    // Five builds of 15 + 19, then the same 21 lookup comparisons.
    assert.equal(m.keyComparisons, 5 * 34 + 21);
  });

  test("judgeWithSource takes an exists rule with null and no input; a rule needing nothing more decides on its group alone", () => {
    const run = ok(viaFollow(lab(), RULE_G));
    const j = correctionJudgment(run, 3)!; // a → f
    const group = Array.from({ length: inspectJudgment(j).entries }, (_, i) => judgmentEntry(j, i));
    assert.deepEqual(sitesOf(judgeWithSource(RULE_G, judgmentPair(j), group, null)), sitesOf(j));
    assert.throws(() => judgeWithSource(RULE_G, judgmentPair(j), group, {} as never), TypeError);
  });
});

describe("§19 losing a witness or changing the decision", () => {
  const without = (...rows: number[]) => grants(G_ROWS.filter((_, i) => !rows.includes(i)));
  for (const [route, via] of ROUTES) {
    for (const S of [[0, 1], [1, 0]]) {
      const name = `${route}, S = ${S.map((i) => "LR"[i]).join(",")}`;
      test(`${name}: remove grant 3, then grant 4 too; bind K to J; empty G; all on the same plan`, () => {
        // Without row 3 the former row 4 is the only hit at a → f. All outputs stay fixed.
        const r3 = ok(via(lab({ S }), bind19(K, without(3))));
        const af3 = judgedOf(r3).find((x) => x.pair === "a>f")!;
        assert.deepEqual([af3.g0, af3.h0], [[2, 3], [3]]);
        assert.deepEqual(outputsOf(r3), OUT19);
        // Without both, a disputes f ineffectively: decisions change, causes and survivors do not.
        const r34 = ok(via(lab({ S }), bind19(K, without(3, 4))));
        const af34 = judgedOf(r34).find((x) => x.pair === "a>f")!;
        assert.deepEqual([af34.g0, af34.h0], [[2], []]);
        assert.deepEqual(outputsOf(r34), {
          ...OUT19,
          decisions: decisionsHex([[a, f, "dispute", false], [b, f, "dispute", true], [d, c, "dispute", true], [c, b, "dispute", true], [c, a, "suppress", true]]),
        });
        // K bound to J: a and b suppress f, c disputes a and suppresses b; only a's suppression of f acts.
        const rj = ok(via(lab({ S }), bind19(J)));
        assert.deepEqual(judgedOf(rj).map((x) => [x.pair, x.h0]), [["d>c", []], ["c>a", []], ["b>f", [1]], ["a>f", [2, 3]], ["c>b", [5]]]);
        assert.deepEqual(outputsOf(rj), {
          survivors: survivorsHex([]),
          causes: causesHex([[d, [], []], [f, [a], []], [b, [c], []], [c, [], [d]], [a, [], [c]]]),
          decisions: decisionsHex([[d, c, "dispute", true], [c, a, "dispute", true], [b, f, "suppress", false], [a, f, "suppress", true], [c, b, "suppress", true]]),
        });
        // Empty G: both requested keys at each pair have empty groups; all five disputes act as in §11.
        const empty = make(G_TY, []);
        const meter = new DemandsWork();
        const r0 = ok(via(lab({ S }), bind19(K, empty), dOf(f), meter));
        assert.deepEqual(outputsOf(r0), OUT_DISPUTE);
        for (let k = 0; k < 5; k += 1) {
          const s = sitesOf(correctionJudgment(r0, k)!);
          assert.deepEqual([s.g0, s.h0, s.g1, s.h1], [[], [], [], []]);
          assert.deepEqual(`${s.k0}>${s.k1}`, pairName(r0, k), "the requested keys stay");
        }
        // 35 steps: E 20 and 15 outside; no F, no predicate, no comparison in two empty indexes.
        const rw = meter.correct.rules;
        assert.deepEqual([rw.expressions.executed, rw.keys, rw.indexes, rw.keyComparisons, rw.predicateRuns], [35, 0, 2, 0, 0]);
      });

      test(`${name}: test 1 as its exists form alone wins at b → f, so b is never visited; seed b and c → b returns`, () => {
        const rule = bind19(K, G, plan([[[TEST0, "suppress"], [EX1, "ignore"]], "dispute"]));
        const x = lab({ S });
        const run = ok(via(x, rule));
        assert.deepEqual(visitsOf(run), ["f", "a", "c", "d"]);
        assert.ok(!visitedAt(x.log, "b"));
        // d → c: neither test wins.
        assert.deepEqual(judgedOf(run).map((y, k) => [y.pair, inspectJudgment(correctionJudgment(run, k)!).winner]),
          [["d>c", null], ["b>f", 1], ["a>f", 0], ["c>a", 0]]);
        assert.deepEqual(outputsOf(run), {
          survivors: survivorsHex([f]),
          causes: causesHex([[f, [], []], [d, [], []], [a, [c], []], [c, [], [d]]]),
          decisions: decisionsHex([[d, c, "dispute", true], [b, f, "ignore", false], [a, f, "suppress", false], [c, a, "suppress", true]]),
        });
        const seeded = ok(via(lab({ S }), rule, dOf(f, b)));
        assert.deepEqual(visitsOf(seeded), ["f", "b", "a", "c", "d"]);
        const cb = judgedOf(seeded).find((y) => y.pair === "c>b")!;
        assert.deepEqual([cb.g1, cb.h1], [[5], [5]]);
        assert.deepEqual(outputsOf(seeded), {
          survivors: survivorsHex([f, b]),
          causes: causesHex([[f, [], []], [b, [], []], [d, [], []], [a, [c], []], [c, [], [d]]]),
          decisions: decisionsHex([[d, c, "dispute", true], [b, f, "ignore", false], [c, b, "ignore", false], [a, f, "suppress", false], [c, a, "suppress", true]]),
        });
      });
    }
  }
});

// ---------------------------------------------------------------------------------------------
// Evidence 2: which missing answer matters?

/** §8's two note bodies by K without times; identified only by the symbolic comparison. */
const NOTE1 = unhex(bodyHex({ pointers: [["note", tg.text("one"), null]] }));
const NOTE2 = unhex(bodyHex({ pointers: [["note", tg.text("two"), null]] }));
const notesCollide = (ref: Uint8Array) => (hex(ref) === sha(NOTE2) ? unhex(sha(NOTE1)) : ref);
/** Only R's incoming quotes request at a supplies both notes as unused candidates beside its committed empty answer. */
const notesAtA: Vary = (s) => offer(s.R!, qIn(R0, "quotes", a), stipulated(qIn(R0, "quotes", a), NEG_EMPTY), NEG_EMPTY, [NOTE1, NOTE2]);
const withheldLQ: Vary = (s) => withhold(s.L!, qIn(L0, "quotes", f), incomingAt(L0, "quotes", f).resp, incomingAt(L0, "quotes", f).bodies);
const withheldLP: Vary = (s) => withhold(s.L!, qProof(L0, a), proofAt(L0, "a").resp, proofAt(L0, "a").bodies);
const qualLP: Vary = (s) => offerFresh(s.L!, qProof(L0, a), proofAt(L0, "a").resp, proofAt(L0, "a").bodies, "02", "02");

/** Test 0 with pair.sourceSigners in place of g.sourceSigners: every pair now needs proof(n) in P. */
const TEST0_PAIR = EX(sel("source"), sel("ref"), and(eq(gSel("target"), pairSel("target")), member(param("K"), pairSel(SS))));
// Built on use, so that a faulty checker fails the test that uses them rather than the whole file.
const rulePairOf = () => bind19(K, G, plan([[[TEST0_PAIR, "suppress"], [TEST1, "ignore"]], "dispute"]));
const ruleMatchOf = () => bind19(K, G, plan([[[TEST0, "suppress"], [TEST1, "ignore"], [M(lit(FALSE)), "ignore"]], "dispute"]));
const ruleGOf = () => RULE_G;

const MISSING: {
  name: string; vary: Vary; rule: () => BoundRule; visitA: boolean; real: string; sym: string; endpoint: boolean;
  /** Judgments: real, then symbolic in L,R and R,L; incoming and endpoint questions of the real run. */
  judged: [number, number, number]; incoming: number; endpoints: number;
}[] = [
  // No matching site: R's quotes and both uses answers still witness a → f and b → f; b is met first.
  { name: "withhold L's incoming quotes at f", vary: withheldLQ, rule: ruleGOf, visitA: true, real: "incomplete", sym: "identity-conflict",
    endpoint: false, judged: [5, 3, 3], incoming: 20, endpoints: 0 },
  // The failed sibling blocks the visit's judgments.
  { name: "same, add a last test matching(literal false) to ignore", vary: withheldLQ, rule: ruleMatchOf, visitA: false, real: "incomplete",
    sym: "incomplete", endpoint: false, judged: [0, 0, 0], incoming: 4, endpoints: 0 },
  // No proof question is asked.
  { name: "withhold L's proof at a", vary: withheldLP, rule: ruleGOf, visitA: true, real: "passed", sym: "identity-conflict", endpoint: true,
    judged: [5, 2, 3], incoming: 20, endpoints: 0 },
  // a → f is blocked; b → f, c → b and d → c are judged on their own proofs.
  { name: "same, replace g.sourceSigners by pair.sourceSigners", vary: withheldLP, rule: rulePairOf, visitA: false, real: "incomplete",
    sym: "incomplete", endpoint: true, judged: [3, 3, 3], incoming: 16, endpoints: 8 },
  // Both proof answers at a pass individually; they disagree only jointly.
  { name: "keep that replacement, L's qualification 2 for proof at a", vary: qualLP, rule: rulePairOf, visitA: true, real: "incomplete",
    sym: "identity-conflict", endpoint: true, judged: [5, 2, 3], incoming: 20, endpoints: 8 },
];

describe("§19 which missing answer matters?", () => {
  for (const S of [[0, 1], [1, 0]]) {
    const order = S.map((i) => "LR"[i]).join(",");
    test(`S = ${order}: the table with real and symbolic addresses on the 3.36 route; requests, judgments and reasons`, () => {
      for (const row of MISSING) {
        const real = lab({ S, vary: both(notesAtA, row.vary) });
        const meter = new DemandsWork();
        const r = viaEndpoints(real, row.rule(), dOf(f), meter);
        assert.equal(reason(r), row.real, `${row.name}: real`);
        if (!r.ok) assert.deepEqual(Object.keys(r), ["ok", "reason"], "the reason alone");
        else assert.deepEqual(outputsOf(r.run), OUT19);
        assert.equal(visitedAt(real.log, "a"), row.visitA, `${row.name}: visit a`);
        assert.equal(meter.correct.judgments, row.judged[0], `${row.name}: real judgments`);
        assert.deepEqual([meter.correct.traversal.questions, meter.correct.endpoints.questions], [row.incoming, row.endpoints], `${row.name}: questions`);
        assert.equal(proofAsked(real.log), row.endpoints > 0, `${row.name}: proofs asked`);
        noRetry(real.log);
        const sym = lab({ S, vary: both(notesAtA, row.vary) });
        const sm = new DemandsWork();
        const out = runEndpoints(dOf(f), ROLES2(), row.rule(), null, sym.columns, sym.S, sym.H, sym.P, sm, notesCollide);
        assert.deepEqual(out, { outcome: row.sym }, `${row.name}: symbolic, the outcome alone`);
        assert.equal(sm.correct.judgments, row.judged[S[0] === 0 ? 1 : 2], `${row.name}: symbolic judgments`);
        // A symbolic run asks exactly the real run's requests up to its refusal.
        const p = pinsAsked(sym.log);
        assert.deepEqual(p, pinsAsked(real.log).slice(0, p.length), `${row.name}: the same requests`);
        if (row.sym === row.real) assert.equal(p.length, pinsAsked(real.log).length);
      }
    });

    test(`S = ${order}: the rows without endpoints give the same answers on the 3.31 route`, () => {
      for (const row of MISSING.filter((y) => y.rule !== rulePairOf)) {
        const real = lab({ S, vary: both(notesAtA, row.vary) });
        const meter = new DemandsWork();
        assert.equal(reason(viaFollow(real, row.rule(), dOf(f), meter)), row.real, row.name);
        assert.equal(meter.correct.judgments, row.judged[0]);
        assert.equal(visitedAt(real.log, "a"), row.visitA);
        const sym = lab({ S, vary: both(notesAtA, row.vary) });
        const sm = new DemandsWork();
        assert.deepEqual(runFollow(dOf(f), ROLES2(), row.rule(), null, sym.S.map((i) => sym.columns[i]!), sm, notesCollide), { outcome: row.sym });
        assert.equal(sm.correct.judgments, row.judged[S[0] === 0 ? 1 : 2]);
      }
    });
  }
});

// ---------------------------------------------------------------------------------------------
// §4: which proof does the reader need? Both spellings of the signer test.

describe("§4 a supplied relation in place of a proof", () => {
  const D4 = unhex(bodyHex({ pointers: [["finding", tg.text("d"), null]] }));
  const d4 = sha(D4);
  const N4 = unhex(bodyHex({ pointers: [["negates", tg.ref(d4), null]] }));
  const n4 = sha(N4);
  const X: Holdings = { source: "58", rev: "01", boundary: "01", holds: [], signs: {} };
  const xq = (index: string, keyT: string, k: string) => qOf(X, index, keyT, k);
  function world() {
    const log: Call[] = [];
    const s: Store = { pins: new Map(), held: new Map(), answers: new Map() };
    offerFresh(s, xq("incoming", RT, roleKey("negates", d4)),
      response(RT, POINTER_T, [row(roleKey("negates", d4), pointer(null, 0, n4, "negates", tg.ref(d4)))]), [N4]);
    offerFresh(s, xq("incoming", RT, roleKey("negates", n4)), NEG_EMPTY);
    // The proof response at n is withheld: K's proof on n stays committed.
    const proof = response(REF_KEY_T, PROOF_T, [row(refKey(n4), proofRow(clean(signBy(SEED_K, N4)), n4, K))]);
    withhold(s, xq("proof", REF_KEY_T, refKey(n4)), proof, [N4]);
    return { log, col: column("X", X, s, log, { on: false }) };
  }
  const G4_TY: ValueType = T_SET(recordT(["ref", refTy], [SS, T_SET(key)]));
  const G4 = make(G4_TY, [[["ref", refIn(n4)], [SS, keysIn([K])]]]);
  const decls: ParameterDeclaration[] = [["G", "relation", G4_TY], ["K", "value", key]];
  const rule = (signers: unknown) => bindTo(plan([[[EX(sel("source"), sel("ref"), member(param("K"), signers), ["G"]), "suppress"]], "ignore"], decls),
    [["G", G4], ["K", keyValue(K)]]);
  const negates = make(ROLES_T, [[["role", { kind: "text", value: "negates" }]]]);

  test("g.sourceSigners: no proof request and d is suppressed; pair.sourceSigners: the same missing proof gives incomplete", () => {
    const w = world();
    const run = ok(correctEndpoints(dOf(d4), negates, rule(gSel(SS)), null, [w.col], [0], [0], [0]));
    // Causes: n with both sets empty before d suppressed by n.
    assert.deepEqual(outputsOf(run), { survivors: survivorsHex([]), causes: causesHex([[n4, [], []], [d4, [n4], []]]),
      decisions: decisionsHex([[n4, d4, "suppress", true]]) });
    assert.ok(!w.log.some((x) => x.arg === xq("proof", REF_KEY_T, refKey(n4))), "no proof request");
    assert.deepEqual(judgmentExists(correctionJudgment(run, 0)!, 0, 0)!.hits, [0]);
    const v = world();
    assert.equal(reason(correctEndpoints(dOf(d4), negates, rule(pairSel(SS)), null, [v.col], [0], [0], [0])), "incomplete");
    assert.ok(v.log.some((x) => x.kind === "pins" && x.arg === xq("proof", REF_KEY_T, refKey(n4))), "the proof is asked");
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 2 continued: endpoint selection in each argument, and all three kinds in one test

const KEYS_T = T_SET(key);
const NO_KEYS = make(KEYS_T, []);
const num = (n: bigint, dd = 1n) => make({ kind: "number" }, { kind: "number", numerator: n, denominator: dd });
const txt = (v: string) => make({ kind: "text" }, { kind: "text", value: v });
const self = (e: unknown) => eq(e, e);

describe("endpoint selection through exists", () => {
  const SK: ParameterDeclaration[] = [["S2", "relation", T_SET(recordT(["signers", KEYS_T]))]];
  test("E selects on the pair, the predicate only on row.pair, F never; behind a short circuit too", () => {
    assert.deepEqual(rulePair(plan([[[EX(sel(SS), sel("signers"), lit(TRUE), ["S2"]), "ignore"]], "dispute"], SK)).endpoints, [SS]);
    assert.deepEqual(rulePair(plan([[[TEST0_PAIR, "ignore"]], "dispute"])).endpoints, [SS]);
    assert.deepEqual(rulePair(plan([[[EX(sel("source"), sel("ref"), self(pairSel(TH))), "ignore"]], "dispute"])).endpoints, [TH]);
    // Only behind false, and only behind true: still required.
    assert.deepEqual(rulePair(plan([[[and(lit(FALSE), EX(sel(SS), sel("signers"), lit(TRUE), ["S2"])), "ignore"]], "dispute"], SK)).endpoints, [SS]);
    assert.deepEqual(rulePair(plan([[[or(lit(TRUE), EX(sel("source"), sel("ref"), self(pairSel(SH)))), "ignore"]], "dispute"])).endpoints, [SH]);
    // In the predicate the row is {g, pair}: field(row, sourceSigners) is no field and no selection.
    invalid([[[EX(sel("source"), sel("ref"), self(sel(SS))), "ignore"]], "dispute"]);
    // In E the row is the pair: field(row.pair, ...) is no field.
    invalid([[[EX(pairSel(SS), sel("signers"), lit(TRUE), ["S2"]), "ignore"]], "dispute"], SK);
  });

  test("F on row.sourceSigners and on row.pair.sourceSigners in a G with its own pair field adds no endpoint", () => {
    const GP: ParameterDeclaration[] = [["GP", "relation", T_SET(recordT(["pair", recordT([SS, KEYS_T])], [SS, KEYS_T]))], ["ks", "value", KEYS_T]];
    for (const F of [sel(SS), field(sel("pair"), SS)]) {
      const p = plan([[[EX(param("ks"), F, self(gSel(SS)), ["GP"]), "ignore"]], "dispute"], GP);
      assert.deepEqual(rulePair(p).endpoints, []);
    }
    // The predicate's g.pair is the grant's own field, not the pair.
    assert.deepEqual(rulePair(plan([[[EX(param("ks"), sel(SS), self(field(gSel("pair"), SS)), ["GP"]), "ignore"]], "dispute"], GP)).endpoints, []);
  });

  test("a later selection fixes an earlier whole-pair equality in either test order; without it the key types differ", () => {
    const GP: ParameterDeclaration[] = [["GW", "relation", T_SET(recordT(["p", recordT(["source", refTy], [SS, KEYS_T], ["target", refTy])]))]];
    const whole = EX(rowS, sel("p"), lit(TRUE), ["GW"]);
    const later = self(sel(SS));
    assert.deepEqual(rulePair(plan([[[whole, "ignore"], [later, "ignore"]], "dispute"], GP)).endpoints, [SS]);
    assert.deepEqual(rulePair(plan([[[later, "ignore"], [whole, "ignore"]], "dispute"], GP)).endpoints, [SS]);
    invalid([[[whole, "ignore"]], "dispute"], GP);
  });

  test("matching, pointer and exists in one test on §18, all hidden behind true: three distinct lists per pair", () => {
    const p = field(rowS, "p");
    const U = eq(field(p, "role"), lit(txt("uses")));
    const C = eq(field(p, "context"), lit(make({ kind: "option", of: { kind: "text" } }, { kind: "some", value: { kind: "text", value: "c" } })));
    const rule = bind19(K, G, plan([[[or(lit(TRUE), and(M(U), and(Pt(C), TEST0))), "dispute"]], "dispute"]));
    for (const S of [[0, 1], [1, 0]]) {
      const meter = new DemandsWork();
      const run = ok(viaEndpoints(lab({ S }), rule, dOf(f), meter));
      assert.deepEqual(outputsOf(run), OUT_DISPUTE);
      // M(U) indexes the incoming group, P(C) the union of pointers(n) (a's rows in order 0,1,3,2), exists G.
      const want: Record<string, number[][]> = {
        "a>f": [[0, 1], [3], [3, 4]], "b>f": [[], [], []], "c>a": [[0], [], [6]], "c>b": [[0], [], []], "d>c": [[0], [], []],
      };
      for (let k = 0; k < 5; k += 1) {
        const j = correctionJudgment(run, k)!;
        assert.deepEqual([0, 1, 2].map((s) => judgmentSiteKind(j, 0, s)), ["matching", "pointer", "exists"]);
        assert.deepEqual([0, 1, 2].map((s) => judgmentSite(j, 0, s).witnesses), want[pairName(run, k)]);
        assert.deepEqual([judgmentExists(j, 0, 0), judgmentExists(j, 0, 1)], [null, null]);
        assert.throws(() => judgmentExistsRow(j, 0, 0, 0), TypeError);
      }
      // Four source reads, 5 uses; one exists index of seven rows for the whole call.
      assert.deepEqual([meter.correct.sourceReads, meter.correct.sourceUses], [4, 5]);
      assert.deepEqual([meter.correct.rules.indexes, meter.correct.rules.keys, meter.correct.rules.lookups], [1, 7, 5]);
    }
  });

  test("the earlier routes keep their stops; exists alone enters every route", () => {
    const withPointer = bind19(K, G, plan([[[and(Pt(lit(TRUE)), TEST0), "ignore"]], "dispute"]));
    const run = ok(viaFollow(lab(), RULE_G));
    const j = correctionJudgment(run, 3)!;
    const group = Array.from({ length: inspectJudgment(j).entries }, (_, i) => judgmentEntry(j, i));
    assert.throws(() => judgeRule(withPointer, judgmentPair(j), group), Unimplemented);
    assert.throws(() => startRule(withPointer), Unimplemented);
    assert.throws(() => startEndpointRule(withPointer), Unimplemented);
    assert.throws(() => startRule(rulePairOf()), Unimplemented, "3.31 still has no route to P");
    for (const start of [startRule, startEndpointRule, startSourceRule]) start(RULE_G);
    assert.throws(() => viaFollow(lab(), rulePairOf()), Unimplemented);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 3: keys, names, syntax and binders

/** The incoming group and pair of each §19 pair, from a 3.31 run, for standalone judgments. */
const ACQUIRED = ok(viaFollow(lab(), RULE_G));
function supplied(pair: string): { pair: Value; group: Value[] } {
  for (let k = 0; k < 5; k += 1) {
    if (pairName(ACQUIRED, k) !== pair) continue;
    const j = correctionJudgment(ACQUIRED, k)!;
    return { pair: judgmentPair(j), group: Array.from({ length: inspectJudgment(j).entries }, (_, i) => judgmentEntry(j, i)) };
  }
  throw new Error("no such pair");
}
const AF = supplied("a>f");
const BF = supplied("b>f");

describe("typed keys", () => {
  test("a composite key with an Option and a Set: full typed equality picks the one equal group", () => {
    const KT = recordT(["o", { kind: "option", of: { kind: "number" } }], ["s", T_SET({ kind: "text" })]);
    const CK = T_SET(recordT(["k", KT], ["tag", { kind: "text" }]));
    const rowIn = (o: bigint | null, s: string[], tag: string) => [
      ["k", [["o", o === null ? { kind: "none" } : { kind: "some", value: { kind: "number", numerator: o, denominator: 1n } }],
        ["s", s.map((v) => ({ kind: "text", value: v }))]]], ["tag", { kind: "text", value: tag }]];
    // Typed order: None before Some, {} before {x} before {x,y}, then tag.
    const rel = make(CK, [rowIn(null, [], "a"), rowIn(null, ["x"], "b"), rowIn(1n, ["x"], "c"), rowIn(1n, ["x"], "d"), rowIn(1n, ["x", "y"], "e")]);
    const E = ["record", [["o", ["some", lit(num(1n))]], ["s", lit(make(T_SET({ kind: "text" }), [{ kind: "text", value: "x" }]))]]];
    const p = plan([[[EX(E, sel("k"), eq(gSel("tag"), lit(txt("d"))), ["CK"]), "ignore"]], "dispute"], [["CK", "relation", CK]]);
    assert.deepEqual(ruleExists(p, 0, 0)!.key, KT);
    const j = judgeRule(bindTo(p, [["CK", rel]]), AF.pair, AF.group);
    assert.deepEqual([judgmentExists(j, 0, 0)!.group, judgmentExists(j, 0, 0)!.hits], [[2, 3], [3]]);
    assert.deepEqual(inspectValue(judgmentExists(j, 0, 0)!.key).value, [["o", { kind: "some", value: { kind: "number", numerator: 1n, denominator: 1n } }], ["s", [{ kind: "text", value: "x" }]]]);
  });

  test("exact rational keys: 1 − 1/2 finds both rows at 1/2 and neither neighbour", () => {
    const RK = T_SET(recordT(["k", { kind: "number" }], ["tag", { kind: "text" }]));
    const rowIn = (n: bigint, dd: bigint, tag: string) => [["k", { kind: "number", numerator: n, denominator: dd }], ["tag", { kind: "text", value: tag }]];
    const rel = make(RK, [rowIn(1n, 3n, "a"), rowIn(1n, 2n, "b"), rowIn(1n, 2n, "c"), rowIn(2n, 3n, "d")]);
    const p = plan([[[EX(["sub", lit(num(1n)), lit(num(1n, 2n))], sel("k"), lit(TRUE), ["RK"]), "ignore"]], "dispute"], [["RK", "relation", RK]]);
    const m = new RuleWork();
    const j = judgeRule(bindTo(p, [["RK", rel]]), AF.pair, AF.group, m);
    assert.deepEqual([judgmentExists(j, 0, 0)!.group, judgmentExists(j, 0, 0)!.hits], [[1, 2], [1, 2]]);
    // One subtraction of four one-octet widths: 1 + 1 + 1 + 3 + 3 × 2 = 12 units.
    assert.equal(m.expressions.arithmeticUnits, 12);
  });

  test("positional grants keep the original tuple positions across a gap in the group", () => {
    // Chapter 01 §1 gives tuples positional fields. The first Ref orders these rows f, b, d.
    const tuple: ValueType = { kind: "tuple", items: [refTy, refTy, refTy] };
    const ty = T_SET(tuple);
    const rows = [[d, a, f], [f, a, b], [b, b, f]].map(row => row.map(refIn));
    const rel = make(ty, rows);
    const test = EX(sel("source"), field(rowS, 1), eq(field(sel("g"), 2), pairSel("target")), ["T"]);
    const p = plan([[[test, "suppress"]], "dispute"], [["T", "relation", ty]]);
    const j = judgeRule(bindTo(p, [["T", rel]]), AF.pair, AF.group);
    const site = judgmentExists(j, 0, 0)!;
    assert.deepEqual([site.group, site.hits], [[0, 2], [2]]);
    const hit = judgmentExistsRow(j, 0, 0, site.hits[0]!);
    assert.equal(bytesOf(hit.row), bytesOf(make(tuple, rows[0]!)));
    assert.equal(refOf(hit.key), "a");
    invalid([[[EX(sel("source"), sel("1"), lit(TRUE), ["T"]), "ignore"]], "dispute"], [["T", "relation", ty]]);
  });

  test("the empty record key: one group of every row, tested at every judgment", () => {
    const rule = bind19(K, G, plan([[[EX(["record", []], ["record", []], lit(TRUE)), "ignore"]], "dispute"]));
    const meter = new DemandsWork();
    const run = ok(viaFollow(lab(), rule, dOf(f), meter));
    // Every pair is ignored at f: a → f and b → f only, each with all seven grants.
    assert.deepEqual(judgedOfOne(run), [["b>f", [0, 1, 2, 3, 4, 5, 6]], ["a>f", [0, 1, 2, 3, 4, 5, 6]]]);
    // One build of seven equal keys: the stable merge takes each left run whole, 2 + 4 + 3 = 9, then six
    // grouping comparisons; one comparison per lookup in one group.
    assert.deepEqual([meter.correct.rules.predicateRuns, meter.correct.rules.groups], [14, 1]);
    assert.equal(meter.correct.rules.keyComparisons, 9 + 6 + 1 + 1);
  });

  test("two names bound to one Value stay two sites, two declarations and two indexes", () => {
    const decls: ParameterDeclaration[] = [["G1", "relation", G_TY], ["G2", "relation", G_TY], ["K", "value", key]];
    const site = (A: string) => EX(sel("source"), sel("ref"), member(param("K"), gSel(SS)), [A]);
    const p = plan([[[and(site("G1"), site("G2")), "ignore"]], "dispute"], decls);
    assert.deepEqual([ruleExists(p, 0, 0), ruleExists(p, 0, 1)], [{ relation: "G1", position: 0, key: refTy }, { relation: "G2", position: 1, key: refTy }]);
    const m = new RuleWork();
    const j = judgeRule(bindTo(p, [["G1", G], ["G2", G], ["K", keyValue(K)]]), AF.pair, AF.group, m);
    const [x, y] = [judgmentExists(j, 0, 0)!, judgmentExists(j, 0, 1)!];
    assert.deepEqual([x.relation, x.position, y.relation, y.position], ["G1", 0, "G2", 1]);
    assert.ok(x.rows === G && y.rows === G);
    assert.deepEqual([x.group, x.hits, y.group, y.hits], [[2, 3, 4], [3, 4], [2, 3, 4], [3, 4]]);
    assert.deepEqual([m.indexes, m.keys], [2, 14]);
  });

  test("one syntax array twice gives separate sites with separate indexes and separate results", () => {
    const m = new RuleWork();
    const p = plan([[[or(TEST0, TEST0), "suppress"], [TEST0, "ignore"]], "dispute"]);
    assert.deepEqual(inspectRule(p).sites, [2, 1]);
    const j = judgeRule(bind19(K, G, p), AF.pair, AF.group, m);
    assert.deepEqual([judgmentSite(j, 0, 0), judgmentSite(j, 0, 1), judgmentSite(j, 1, 0)].map((s) => s.witnesses), [[3, 4], [3, 4], [3, 4]]);
    assert.deepEqual([m.visits, m.indexes, m.keys, m.lookups, m.predicateRuns], [3, 3, 21, 3, 9]);
  });

  test("a key depending on a rebound value parameter: the same plan, fresh results for each binding", () => {
    const decls: ParameterDeclaration[] = [["grants", "relation", G_TY], ["x", "value", refTy]];
    // E reads the parameter; F compares each grant's ref with it.
    const pe = plan([[[EX(param("x"), sel("ref"), lit(TRUE)), "ignore"]], "dispute"], decls);
    const pf = plan([[[EX(lit(TRUE), eq(sel("ref"), param("x")), lit(TRUE)), "ignore"]], "dispute"], decls);
    for (const p of [pe, pf]) {
      const groups: number[][] = [a, c, d].map((x): number[] => judgmentExists(judgeRule(bindTo(p, [["grants", G], ["x", make(refTy, refIn(x))]]), AF.pair, AF.group), 0, 0)!.group);
      assert.deepEqual(groups, [[2, 3, 4], [5, 6], []]);
    }
    // The same through one session per binding.
    for (const x of [a, c]) {
      const s = startRule(bindTo(pf, [["grants", G], ["x", make(refTy, refIn(x))]]));
      assert.deepEqual(judgmentExists(s.judge(BF.group, new RuleWork()), 0, 0)!.group, x === a ? [2, 3, 4] : [5, 6]);
    }
  });
});

/** By decisions row: the pair and the hits of its one exists site. */
const judgedOfOne = (run: Correction) =>
  Array.from({ length: inspectCorrection(run).pairs }, (_, k) => [pairName(run, k), judgmentExists(correctionJudgment(run, k)!, 0, 0)!.hits]);

describe("checking operands, arguments and binders", () => {
  test("missing, wrong-kind and wrong-type operands, malformed arrays, unequal keys and non-Bool predicates are invalid", () => {
    const pred = lit(TRUE);
    const decls: ParameterDeclaration[] = [...DECLS, ["V", "value", G_TY]];
    for (const A of [["nope"], ["K"], ["V"], [], [5], "grants", ["grants", "rows", "x"], ["", "rows"], ["grants", ""], [["grants"]]]) {
      invalid([[[EX(sel("source"), sel("ref"), pred, A), "ignore"]], "dispute"], decls, JSON.stringify(A));
    }
    // Two valid nonempty names stay deferred, before any later fault.
    deferred([[[EX(sel("source"), sel("ref"), lit(num(1n)), ["grants", "rows"]), "ignore"]], "dispute"]);
    invalid([[[["exists", ["grants"], sel("source"), sel("ref")], "ignore"]], "dispute"]);
    invalid([[[["exists", ["grants"], sel("source"), sel("ref"), pred, pred], "ignore"]], "dispute"]);
    const hole = ["exists", ["grants"], sel("source"), sel("ref"), pred];
    delete hole[3];
    invalid([[[hole, "ignore"]], "dispute"], DECLS, "a hole");
    invalid([[[EX(sel("source"), sel(SS), pred), "ignore"]], "dispute"], DECLS, "Ref against Set(Key)");
    invalid([[[EX(sel("source"), sel("ref"), gSel("ref")), "ignore"]], "dispute"], DECLS, "a Ref predicate");
    invalid([[[EX(sel("nope"), sel("ref"), pred), "ignore"]], "dispute"]);
    invalid([[[EX(sel("source"), field(rowS, "g"), pred), "ignore"]], "dispute"], DECLS, "F sees the grant itself");
    // A relation is never an expression, and exists is no expression outside a rule.
    invalid([[[EX(param("grants"), sel("ref"), pred), "ignore"]], "dispute"]);
    assert.deepEqual(checkExpression(TEST0, recordT(["source", refTy], ["target", refTy]), DECLS), { ok: false, reason: "invalid-program" });
    assert.deepEqual(checkOperation(["where", ["grants"], TEST0], DECLS), { ok: false, reason: "invalid-program" });
    // An unused declaration and an empty relation still check and bind by their whole types.
    const extra: ParameterDeclaration[] = [...DECLS, ["unused", "relation", T_SET(recordT(["z", { kind: "bool" }]))]];
    const pu = plan(RULE19, extra);
    assert.deepEqual(bindRule(pu, [["K", keyValue(K)], ["grants", G]]), { ok: false, reason: "invalid-binding" });
    assert.ok(bindRule(pu, [["K", keyValue(K)], ["grants", G], ["unused", make(T_SET(recordT(["z", { kind: "bool" }])), [])]]).ok);
    assert.deepEqual(bindRule(PLAN19, [["K", keyValue(K)], ["grants", NO_KEYS]]), { ok: false, reason: "invalid-binding" });
  });

  test("no correction form inside E, F or the predicate; exists never inside matching or pointer; an earlier-instruction operand of correlate waits", () => {
    const forms = [M(lit(TRUE)), Pt(lit(TRUE)), TEST0, ["correlate", ["grants"], lit(TRUE), lit(TRUE), lit(TRUE)]];
    for (const form of forms) {
      invalid([[[EX(form, lit(TRUE), lit(TRUE)), "ignore"]], "dispute"]);
      invalid([[[EX(lit(TRUE), form, lit(TRUE)), "ignore"]], "dispute"]);
      invalid([[[EX(sel("source"), sel("ref"), form), "ignore"]], "dispute"]);
      invalid([[[EX(sel("source"), sel("ref"), ["if", lit(TRUE), lit(TRUE), form]), "ignore"]], "dispute"], DECLS, "even in an unused arm");
    }
    invalid([[[M(TEST0), "ignore"]], "dispute"]);
    invalid([[[Pt(TEST0), "ignore"]], "dispute"]);
    // docs/alg2/3-38-correlate.md implements correlate. Its earlier-instruction operand still defers
    // early, even after an earlier type fault and beside exists.
    const fault = eq(lit(TRUE), lit(num(1n)));
    deferred([[[fault, "ignore"], [and(TEST0, ["correlate", ["prior", "rows"], lit(TRUE), lit(TRUE), lit(TRUE)]), "ignore"]], "dispute"]);
  });

  test("an outer binder is reserved and unreadable in each argument; disjoint arguments may reuse a name", () => {
    const someA = lit(make({ kind: "option", of: refTy }, { kind: "some", value: refIn(a) }));
    const outer = (inner: unknown) => caseOf(someA, lit(FALSE), "x", inner);
    const rebind = (absent: unknown, body: unknown) => caseOf(someA, absent, "x", body);
    invalid([[[outer(EX(local("x"), sel("ref"), lit(TRUE))), "ignore"]], "dispute"], DECLS, "capture in E");
    invalid([[[outer(EX(sel("source"), local("x"), lit(TRUE))), "ignore"]], "dispute"], DECLS, "capture in F");
    invalid([[[outer(EX(sel("source"), sel("ref"), eq(local("x"), gSel("ref")))), "ignore"]], "dispute"], DECLS, "capture in the predicate");
    invalid([[[outer(EX(rebind(sel("source"), local("x")), sel("ref"), lit(TRUE))), "ignore"]], "dispute"], DECLS, "shadow in E");
    invalid([[[outer(EX(sel("source"), rebind(sel("ref"), local("x")), lit(TRUE))), "ignore"]], "dispute"], DECLS, "shadow in F");
    invalid([[[outer(EX(sel("source"), sel("ref"), rebind(lit(FALSE), lit(TRUE)))), "ignore"]], "dispute"], DECLS, "shadow in the predicate");
    invalid([[[EX(caseOf(someA, sel("source"), "grants", local("grants")), sel("ref"), lit(TRUE)), "ignore"]], "dispute"], DECLS, "a parameter name");
    // y in all three arguments, and x read outside the form in the Some arm, which executes.
    const y = (absent: unknown) => caseOf(someA, absent, "y", local("y"));
    const yp = caseOf(someA, lit(FALSE), "y", eq(local("y"), gSel("ref")));
    const p = plan([[[outer(and(eq(local("x"), sel("source")), EX(y(sel("source")), y(sel("ref")), yp))), "ignore"]], "dispute"]);
    // Every key is a, so the group is all seven grants and three have ref a.
    const j = judgeRule(bind19(K, G, p), AF.pair, AF.group);
    assert.deepEqual([inspectJudgment(j).tests, judgmentExists(j, 0, 0)!.group, judgmentExists(j, 0, 0)!.hits], [[true], [0, 1, 2, 3, 4, 5, 6], [2, 3, 4]]);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 4: reads, handles, positions, copies, host errors and meters

describe("misuse and inspection", () => {
  test("each field of exists and its operand is read once per appearance; later mutation changes nothing", () => {
    const reads = new Map<string, number>();
    const watch = <T extends object>(name: string, o: T): T => new Proxy(o, {
      get(t, k, r) {
        const key = `${name}.${String(k)}`;
        reads.set(key, (reads.get(key) ?? 0) + 1);
        return Reflect.get(t, k, r);
      },
    });
    const A = watch("A", ["grants"]);
    const ex = watch("ex", ["exists", A, sel("source"), sel("ref"), and(eq(gSel("target"), pairSel("target")), member(param("K"), gSel(SS)))]);
    const p = plan([[[ex, "suppress"], [TEST1, "ignore"]], "dispute"]);
    for (const k of ["ex.0", "ex.1", "ex.2", "ex.3", "ex.4", "ex.length", "A.0", "A.length"]) assert.equal(reads.get(k), 1, k);
    const before = sitesOf(judgeRule(bind19(K, G, p), AF.pair, AF.group));
    const raw = ex as unknown[];
    raw[2] = sel("target");
    (A as unknown[])[0] = "K";
    assert.deepEqual(sitesOf(judgeRule(bind19(K, G, p), AF.pair, AF.group)), before);
  });

  test("cycles through exists and host errors in its syntax", () => {
    const loop: unknown[] = ["exists", ["grants"], null, sel("ref"), lit(TRUE)];
    loop[2] = loop;
    invalid([[[loop, "ignore"]], "dispute"]);
    const inner: unknown[] = ["not", null];
    const outer = EX(sel("source"), sel("ref"), inner);
    inner[1] = outer;
    invalid([[[outer, "ignore"]], "dispute"]);
    const boom = new Error("host");
    const thrown = ["exists", ["grants"], sel("source"), sel("ref"), lit(TRUE)];
    Object.defineProperty(thrown, 4, { get() { throw boom; }, enumerable: true });
    assert.throws(() => checkRule([[[thrown, "ignore"]], "dispute"], DECLS), (e) => e === boom);
    const op = ["grants"];
    Object.defineProperty(op, 0, { get() { throw boom; }, enumerable: true });
    assert.throws(() => checkRule([[[EX(sel("source"), sel("ref"), lit(TRUE), op), "ignore"]], "dispute"], DECLS), (e) => e === boom);
  });

  test("forged handles and meters, bad positions, wrong kinds, and fresh inspection copies", () => {
    const j = judgeRule(RULE_G, AF.pair, AF.group);
    assert.throws(() => judgmentExists({} as RuleJudgment, 0, 0), TypeError);
    assert.throws(() => judgmentExists(new Proxy(j, {}), 0, 0), TypeError);
    assert.throws(() => judgmentExistsRow({} as RuleJudgment, 0, 0, 0), TypeError);
    assert.throws(() => ruleExists(new Proxy(PLAN19, {}), 0, 0), TypeError);
    assert.throws(() => judgeRule(RULE_G, AF.pair, AF.group, {} as RuleWork), TypeError);
    assert.throws(() => judgeRule(RULE_G, AF.pair, AF.group, new RuleWork(), { ...RULE_LIMITS, steps: RULE_LIMITS.steps + 1 }), TypeError);
    for (const [t, s] of [[2, 0], [0, 1], [-1, 0], [0.5, 0], [0, -0]]) {
      if (Object.is(s, -0)) assert.throws(() => judgmentExists(j, t!, s!), RangeError);
      else assert.throws(() => judgmentExists(j, t!, s!), RangeError, `${t},${s}`);
    }
    for (const p of [7, -1, 1.5, NaN]) assert.throws(() => judgmentExistsRow(j, 0, 0, p), RangeError, String(p));
    assert.throws(() => judgmentExistsRow(j, 1, 1, 0), RangeError);
    const e = judgmentExists(j, 0, 0)!;
    e.group.push(99);
    e.hits.length = 0;
    assert.deepEqual([judgmentExists(j, 0, 0)!.group, judgmentExists(j, 0, 0)!.hits], [[2, 3, 4], [3, 4]]);
    assert.notEqual(judgmentExists(j, 0, 0)!.key, judgmentExists(j, 0, 0)!.key, "a fresh key Value each time");
    assert.equal(bytesOf(judgmentExists(j, 0, 0)!.key), refHex(a));
  });

  test("an invalid last group entry executes nothing; repeated and nested calls accumulate on one meter with fresh allowances", () => {
    const m = new RuleWork();
    const bad = [...AF.group.slice(0, 2), BF.group[0]!];
    assert.throws(() => judgeRule(RULE_G, AF.pair, bad, m), TypeError);
    assert.deepEqual([m.expressions.executed, m.keys, m.visits, m.indexes], [0, 0, 0, 0]);
    // a → f alone takes 102 steps; twice on one meter under an allowance of 102 each.
    const lim: RuleLimits = { ...RULE_LIMITS, steps: 102 };
    judgeRule(RULE_G, AF.pair, AF.group, m, lim);
    judgeRule(RULE_G, AF.pair, AF.group, m, lim);
    assert.deepEqual([m.expressions.executed, m.indexes, m.keys], [204, 4, 28]);
    assert.throws(() => judgeRule(RULE_G, AF.pair, AF.group, m, { ...RULE_LIMITS, steps: 101 }), ExecutionLimit);
    // A judgment nested inside the group read of another, on one meter.
    const n = new RuleWork();
    let inner: RuleJudgment | null = null;
    const group = new Proxy([...AF.group], {
      get(t, k, r) {
        if (k === "0" && inner === null) inner = judgeRule(RULE_G, BF.pair, BF.group, n);
        return Reflect.get(t, k, r);
      },
    });
    const outer = judgeRule(RULE_G, AF.pair, group, n);
    assert.deepEqual([sitesOf(outer).h0, sitesOf(inner!).h1], [[3, 4], [1]]);
    assert.equal(n.expressions.executed, 102 + 76);
  });

  test("no key work on empty D or when the first visit is blocked with no later judgment", () => {
    for (const [, via] of ROUTES) {
      const meter = new DemandsWork();
      const run = ok(via(lab(), RULE_G, dOf(), meter));
      assert.equal(inspectCorrection(run).pairs, 0);
      const rw = meter.correct.rules;
      assert.deepEqual([rw.visits, rw.keys, rw.indexes, rw.lookups, rw.expressions.executed], [0, 0, 0, 0, 0]);
      const blocked = new DemandsWork();
      assert.equal(reason(via(lab({ vary: withheldLQ }), ruleMatchOf(), dOf(f), blocked)), "incomplete");
      const bw = blocked.correct.rules;
      assert.deepEqual([blocked.correct.judgments, bw.visits, bw.keys, bw.indexes, bw.expressions.executed], [0, 0, 0, 0, 0]);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 5: work and limits

describe("work and limits", () => {
  test("a stop inside the first requested key leaves every grant unvisited", () => {
    // E = field(row, source) needs two steps. With one step even the first F must wait.
    const session = startRule(RULE_G, { ...RULE_LIMITS, steps: 1 });
    const m = new RuleWork();
    assert.throws(() => session.judge(AF.group, m), ExecutionLimit);
    assert.deepEqual([m.expressions.executed, m.visits, m.keys, m.indexes, m.lookups], [1, 1, 0, 0, 0]);
  });

  test("§19: 227 steps fit and 226 stop on both routes; 79 comparison components fit and 78 stop", () => {
    const at = (rule: Partial<RuleLimits>, route: string) => {
      const x = lab();
      const lim = { ...RULE_LIMITS, ...rule };
      if (route === "3.31") return runFollow(dOf(f), ROLES2(), RULE_G, null, x.S.map((i) => x.columns[i]!), new DemandsWork(), null, LIMITS, lim);
      const limits: EndpointLimits = { joint: LIMITS, rule: lim, pairNodes: 65_536 };
      return runEndpoints(dOf(f), ROLES2(), RULE_G, null, x.columns, x.S, x.H, x.P, new DemandsWork(), null, limits);
    };
    for (const route of ["3.31", "3.36"]) {
      assert.equal(at({ steps: 227 }, route).outcome, "passed");
      assert.throws(() => at({ steps: 226 }, route), ExecutionLimit);
      // 55 whole-key Ref comparisons; test 0 eq then member (one comparison each in a set of one or two
      // keys): 2 on each true eq, 1 on a false one, 14 in all; test 1 one each, 10.
      assert.equal(at({ components: 79 }, route).outcome, "passed");
      assert.throws(() => at({ components: 78 }, route), ExecutionLimit);
      assert.equal(at({ units: 0 }, route).outcome, "passed", "no arithmetic");
    }
  });

  test("keys and pairs share one session's steps, components and arithmetic: exact boundaries and one less", () => {
    // N = {k Number} with k = 1, 2. E = 1 + 1, F = k + 0, predicate (1 + 1) = g.k: each sum 12 units.
    const NT = T_SET(recordT(["k", { kind: "number" }]));
    const rel = make(NT, [[["k", { kind: "number", numerator: 1n, denominator: 1n }]], [["k", { kind: "number", numerator: 2n, denominator: 1n }]]]);
    const one = lit(num(1n));
    const p = plan([[[EX(["add", one, one], ["add", sel("k"), lit(num(0n))], eq(["add", one, one], gSel("k")), ["N"]), "ignore"]], "dispute"],
      [["N", "relation", NT]]);
    const rule = bindTo(p, [["N", rel]]);
    // First pair: E 3 steps, F 2 × 4, one predicate run of 7, the leaf 1 = 19; 12 + 24 + 12 = 48 units; one merge and
    // one grouping comparison, one lookup and the predicate's eq = 4 components. Second pair: 3 + 7 + 1 = 11 steps,
    // 24 units, 2 components. Together 30 steps, 72 units, 6 components.
    const session = (limits: Partial<RuleLimits>) => {
      const s = startRule(rule, { ...RULE_LIMITS, ...limits });
      const m = new RuleWork();
      s.judge(AF.group, m);
      s.judge(BF.group, m);
      return m;
    };
    const m = session({ steps: 30, units: 72, components: 6 });
    // Key comparisons: one merge, one grouping and one lookup, then one lookup: 4.
    assert.deepEqual([m.expressions.executed, m.expressions.arithmeticUnits, m.keyComparisons, m.predicateRuns, m.hits], [30, 72, 4, 2, 2]);
    assert.throws(() => session({ steps: 29 }), ExecutionLimit);
    assert.throws(() => session({ units: 71 }), ExecutionLimit);
    assert.throws(() => session({ components: 5 }), ExecutionLimit);
    // Alone, the first pair: 19 steps, 48 units, 4 components; one less of each stops.
    const alone = (limits: Partial<RuleLimits>) => judgeRule(rule, AF.pair, AF.group, new RuleWork(), { ...RULE_LIMITS, ...limits });
    alone({ steps: 19, units: 48, components: 4 });
    for (const l of [{ steps: 18 }, { units: 47 }, { components: 3 }]) assert.throws(() => alone(l), ExecutionLimit, JSON.stringify(l));
  });

  test("128 levels through a key fit and 129 stop; the occurrence limit is shared across sites", () => {
    const nots = (k: number, x: unknown): unknown => (k === 0 ? x : not(nots(k - 1, x)));
    // exists at level 1, each argument root at 2: 126 nots put the literal at 128.
    for (const [E, F] of [[nots(126, lit(TRUE)), lit(TRUE)], [lit(TRUE), nots(126, lit(TRUE))]]) plan([[[EX(E, F, lit(TRUE)), "ignore"]], "dispute"]);
    for (const [E, F] of [[nots(127, lit(TRUE)), lit(TRUE)], [lit(TRUE), nots(127, lit(TRUE))]]) {
      assert.throws(() => checkRule([[[EX(E, F, lit(TRUE)), "ignore"]], "dispute"], DECLS), ExecutionLimit);
    }
    plan([[[EX(sel("source"), sel("ref"), nots(126, lit(TRUE))), "ignore"]], "dispute"]);
    assert.throws(() => checkRule([[[EX(sel("source"), sel("ref"), nots(127, lit(TRUE))), "ignore"]], "dispute"], DECLS), ExecutionLimit);
    // One shared tuple of N literals as E and F of two sites: 1 + (2N + 4) + (2N + 3 + 1 + x) = 4N + 9 + x.
    const N = 16_381;
    const T = ["tuple", Array.from({ length: N }, () => lit(TRUE))];
    const rule = (x: number) => [[[and(EX(T, T, lit(TRUE)), EX(T, T, nots(x, lit(TRUE)))), "ignore"]], "dispute"];
    const m = new RuleWork();
    plan(rule(3), DECLS, m);
    assert.equal(m.resolved, 65_536);
    assert.throws(() => checkRule(rule(4), DECLS), ExecutionLimit);
  });

  test("a modest relation with many distinct keys and repeated requests stays within the derived comparison bounds", () => {
    const n = 64;
    const refs = Array.from({ length: n }, (_, i) => sha(unhex(tx(`key ${i}`)))).sort();
    const RG = T_SET(recordT(["ref", refTy]));
    const rel = make(RG, refs.map((r) => [["ref", refIn(r)]]));
    const rule = bindTo(plan([[[EX(sel("source"), sel("ref"), lit(TRUE), ["RG"]), "ignore"]], "dispute"], [["RG", "relation", RG]]), [["RG", rel]]);
    const POINTER_TY: ValueType = recordT(["context", { kind: "option", of: { kind: "text" } }], ["position", { kind: "number" }], ["ref", refTy],
      ["role", { kind: "text" }], ["target", { kind: "target" }]);
    const groupFrom = (source: string) => [make(POINTER_TY, [["context", { kind: "none" }], ["position", { kind: "number", numerator: 0n, denominator: 1n }],
      ["ref", refIn(source)], ["role", { kind: "text", value: "uses" }], ["target", refIn(f)]])];
    // 40 requests: sixteen G keys twice each, then eight keys outside G.
    const sources = [...refs.slice(0, 64).filter((_, i) => i % 4 === 0), ...refs.filter((_, i) => i % 4 === 0), a, b, c, d, sha("00"), sha("ff"), sha("01"), sha("fe")];
    const s = startRule(rule);
    const m = new RuleWork();
    const hits: number[][] = sources.map((src) => judgmentExists(s.judge(groupFrom(src), m), 0, 0)!.hits);
    assert.deepEqual(hits.slice(0, 32), [...Array.from({ length: 16 }, (_, i) => [4 * i]), ...Array.from({ length: 16 }, (_, i) => [4 * i])]);
    assert.ok(hits.slice(32).every((h) => h.length === 0));
    assert.deepEqual([m.indexes, m.keys, m.groups, m.lookups, m.hits], [1, 64, 64, 40, 32]);
    // Sorted input: each merge takes its left run whole, 6 levels of 32; then 63 grouping comparisons. The bound
    // is 64 × 6 + 63 = 447. Each lookup among 64 groups takes at most ⌈log2 65⌉ = 7.
    const build = 6 * 32 + 63;
    assert.ok(build <= n * 6 + n - 1);
    const lookups = m.keyComparisons - build;
    assert.ok(lookups >= 40 && lookups <= 40 * 7, `lookup comparisons ${lookups}`);
    // An empty index needs no comparisons.
    const e = startRule(bindTo(plan([[[EX(sel("source"), sel("ref"), lit(TRUE), ["RG"]), "ignore"]], "dispute"], [["RG", "relation", RG]]), [["RG", make(RG, [])]]));
    const me = new RuleWork();
    for (const src of [a, b, a]) e.judge(groupFrom(src), me);
    assert.deepEqual([me.indexes, me.keyComparisons, me.lookups], [1, 0, 3]);
  });
});
