// Slice 3.36 (docs/alg2/3-36-acquire-pointers.md): which decisions depend on this source read? One
// authorized correctEndpoints whose rule has pointer sites asks one strict pointers(n) read in S per
// distinct source n during exploration (spec/alg2/08-discovery.md §§3–7, 04 §§1–4, 06, 10 §2, 11 §4,
// 14 §2; discovery §18 with §§8, 16 and 17).
//
// Every request, body, header, proof, typed response, union, receipt and observation below is
// assembled by the hand encoder and signer of ./hand.ts. Each published §18 length and digest, and
// the §16 and §17 values reused, is reproduced from hand bytes before any witness call. Visit orders,
// incoming, endpoint and source demand numbers, reads, uses, misses, contributors, decisions rows,
// test results, witness lists and every count of the evidence table are derived by hand in the
// comments beside each check, from the §§8, 16, 17 and 18 tables and chapter 08 §§3–6. Each route
// is keyed: it accepts exactly the listed inputs, throws on anything else, records its route and
// argument, and stops a faulty traversal by a finite guard.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { acquire, type Column, type StrictAnswer } from "../src/acquire.ts";
import { inspectCoverage, type Lookup, type RosterEntry } from "../src/coverage.ts";
import {
  correctByRule, correctEndpoints, correctionDemandOf, correctionEndpoints, correctionFields, correctionJudgment, correctionMisses,
  correctionOccurrences, correctionReadMisses, correctionSource, correctionSourceContributors, correctionSourceMisses,
  correctionSourceRead, correctionSourceReadOf, correctionSourceRow, correctionSources, correctionSourceUses, correctionVisit,
  inspectCorrection, isCorrection, type Correction, type CorrectionResult,
} from "../src/correct.ts";
import { demandAt, demandCount, DemandsWork, type Demands } from "../src/demands.ts";
import { runEndpoints, type EndpointLimits } from "../src/internal/decisions.ts";
import { LIMITS } from "../src/internal/totals.ts";
import { encodeRequest, isRequest } from "../src/request.ts";
import { inspectResponse, rowEvidence } from "../src/response.ts";
import { ExecutionLimit, FRACTION_BUDGET, Unimplemented } from "../src/restricted.ts";
import { inspectStanding, standingDecision } from "../src/standing.ts";
import {
  bindRule, checkRule, encodeValue, inspectJudgment, inspectSource, inspectValue, judgmentPair, judgmentSite, judgmentSiteKind, judgmentSource,
  makeValue, RULE_LIMITS, sourcePointer, startEndpointRule, startSourceRule, ValueWork,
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
  "Source questions": [744, "5f66fe3fbaa2ed15cbeacc4ad64fbc1b2867c14936ae9bca825c094b5b15cf22"],
  "Source pins": [256, "99fb2f23ce682e80f4ea1ee6eb14f371b11614f0d9d44b07b5e98ba7ebe5f7c8"],
  "Source responses": [2_236, "49eb50c80ef9f663a212971439027514c7cc82ba751573406f8d3ad46473071f"],
  "Source unions": [1_351, "93fbf40ca926c2fcfbaa84b5972c34005d2c6ed5f50aac33d60a074cb5bfd993"],
  // §17: the full keyed Set of a and the empty one.
  "0,1,3,2": [573, "aca5a7d1547df8aaf019e7edaa0ddcfea765d32ebfe6921961e7199fc6d23765"],
  "0,1,2": [456, "f910374af2b3d2dedb47843828fb1c8afb0a518b0ba660b412d2fb817e706243"],
  "empty": [104, "5e34da3baeba06bc890376e7304737b53fcf09e08dbe3ffb78d88f2f82636616"],
  // §16 endpoint and §8 incoming bytes, unchanged by the source reads.
  "Endpoint questions": [1_790, "e7e3a974f77dc4dce7466d56ab09442447e2d489fc7f5ef7c6135c6ce6ef1671"],
  "Endpoint responses": [4_477, "d029876daf3c42f64f2a2ceeba7ab949e229a5eccc317678468407f57e1bba53"],
  "Questions": [2_220, "ea2141d44dfd02de0d5ca93c5a1727f1022132e8f5d39f016e114fb54b14cde2"],
  "Responses": [3_526, "0913b521e5b1e86748a789a13268d39e7befb04a338749ff68ad658bec6ebf39"],
  "quotes Questions": [1_776, "ac3a3cf74725baa44c6bb010191f208be5172e356331d6854ce7844fd34c3fa4"],
  "quotes Responses": [2_947, "78907941ad4905489546ab83b692fc97e950c14c6693ff50671413cb31356a80"],
  "Causes with expected W0": [289, "06cb4fb103287805a4f74c23de995fc8d7a57168a42715312f649e511bda0509"],
  "Decisions with expected W0": [393, "2a697a2f52eded3a77f609d75fb85cc9070c22d7f67184dc903b9127b6f98fee"],
  "Causes under suppress": [360, "b64374a947c54c5cd90eec652f2d318fe74483189ef8a06ce938679a2bcf6e81"],
  "Decisions under suppress": [474, "af85b8d9056396da337ad5e03b8e58181cd10eef025ababb10c2e062a46faaae"],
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

describe("§18 bytes by hand, before any witness call", () => {
  test("the source questions, pins, responses and unions; the §17 Set of a; the §16 and §8 bytes; delivered octets and candidates", () => {
    assert.ok(f < b && b < d && d < a && a < c, "f, b, d, a, c in Ref order");
    published("Source questions", SOURCE8.map((x) => x.q).join(""));
    published("Source pins", SOURCE8.map((x) => stipulated(x.q, x.resp).pin).join(""));
    published("Source responses", SOURCE8.map((x) => x.resp).join(""));
    published("Source unions", UNION_HEX.join(""));
    // The union of a is §17's full Set in row order 0,1,3,2; the two omission and empty cases are §17's too.
    published("0,1,3,2", UNION_HEX[0]!);
    published("0,1,2", response(REF_KEY_T, POINTER_T, pointersRows("a", [0, 1, 2])));
    published("empty", PTR_MISS);
    // Each read's union is its nonempty answer; L and R give identical answers about a.
    assert.equal(SOURCE8[0]!.resp, SOURCE8[1]!.resp);
    assert.deepEqual([SOURCE8[3]!.resp, SOURCE8[4]!.resp, SOURCE8[7]!.resp].map(clean), [UNION_HEX[1], UNION_HEX[2], UNION_HEX[3]]);
    // Source misses 2 (L about b), 5 (R about c), 6 (L about d).
    assert.deepEqual(SOURCE8.map((x, i) => (x.resp === PTR_MISS ? i : -1)).filter((i) => i >= 0), [2, 5, 6]);
    published("Endpoint questions", ENDPOINT20.map((x) => x.q).join(""));
    published("Endpoint responses", ENDPOINT20.map((x) => x.resp).join(""));
    published("Questions", INCOMING20.map((x) => x.q).join(""));
    published("Responses", INCOMING20.map((x) => x.resp).join(""));
    published("quotes Questions", INCOMING16.map((x) => x.q).join(""));
    published("quotes Responses", INCOMING16.map((x) => x.resp).join(""));
    published("Causes with expected W0", OUT_W0.causes);
    published("Decisions with expected W0", OUT_W0.decisions);
    published("Causes under suppress", OUT_W.causes);
    published("Decisions under suppress", OUT_W.decisions);
    published("W", bytesOf(W));
    published("W0", bytesOf(W0));
    // Delivered octets: §16's 50,090 and 45,330 plus the eight source demands; 10,733 by the status record.
    const sum = (xs: { q: string; resp: string; bodies: Uint8Array[] }[]) => xs.reduce((s, x) => s + delivered(x.q, x.resp, x.bodies), 0);
    const src = sum(SOURCE8);
    assert.equal(src, 10_733);
    assert.deepEqual([sum(INCOMING20) + sum(ENDPOINT20) + src, sum(INCOMING16) + sum(ENDPOINT20) + src], [60_823, 56_063]);
    // Candidates: four per demand from two lookup replies, then the strict bodies: five nonempty source answers.
    const strict = (xs: { bodies: Uint8Array[] }[]) => xs.reduce((s, x) => s + x.bodies.length, 0);
    assert.equal(8 * 4 + strict(SOURCE8), 37);
    assert.deepEqual([48 * 4 + strict(INCOMING20) + strict(ENDPOINT20) + strict(SOURCE8), 44 * 4 + strict(INCOMING16) + strict(ENDPOINT20) + strict(SOURCE8)],
      [215, 198]);
  });
});

// ---------------------------------------------------------------------------------------------
// Inspection by direct access

const positionOf = (p: Value): number => {
  const m = new Map(inspectValue(p).value as readonly (readonly [string, { numerator: bigint }])[]);
  return Number(m.get("position")!.numerator);
};
/** Every source read: letter, demand range, union rows as authored positions, contributors and uses. */
function sourcesOf(run: Correction) {
  const s = correctionSources(run)!;
  return Array.from({ length: s.reads }, (_, i) => {
    const r = correctionSourceRead(run, i);
    return {
      read: nameOf(hex(r.ref)), first: r.first, count: r.count,
      positions: Array.from({ length: r.rows }, (_, u) => positionOf(sourcePointer(r.source, u))),
      contributors: Array.from({ length: r.rows }, (_, u) => correctionSourceContributors(run, i, u).map((x) => [x.demand, x.row])),
      uses: correctionSourceUses(run, i),
    };
  });
}
const visitsOf = (run: Correction) => Array.from({ length: inspectCorrection(run).visits }, (_, i) => nameOf(hex(correctionVisit(run, i))));
const outputsOf = (run: Correction) => {
  const st = inspectStanding(inspectCorrection(run).standing);
  return { survivors: bytesOf(st.survivors), causes: bytesOf(st.causes), decisions: bytesOf(st.decisions) };
};
const pairName = (run: Correction, k: number) => {
  const dd = standingDecision(inspectCorrection(run).standing, k);
  return `${nameOf(hex(dd.source))}>${nameOf(hex(dd.target))}`;
};
const sourceDemands = (run: Correction): Demands => correctionSources(run)!.demands;
const strictAt = (dm: Demands, p: number) => {
  const x = demandAt(dm, p);
  assert.ok(x.mode === "strict");
  return x;
};
const all = (dm: Demands, fn: (p: number) => string) => Array.from({ length: demandCount(dm) }, (_, p) => fn(p));
const sourceQuestions = (run: Correction) => all(sourceDemands(run), (p) => hex(encodeRequest(strictAt(sourceDemands(run), p).request)));
const sourceResponses = (run: Correction) => all(sourceDemands(run), (p) => hex(inspectResponse(strictAt(sourceDemands(run), p).response).bytes));
const endpointQuestions = (run: Correction) => all(correctionEndpoints(run)!.demands, (p) => hex(encodeRequest(strictAt(correctionEndpoints(run)!.demands, p).request)));
const endpointResponses = (run: Correction) => all(correctionEndpoints(run)!.demands, (p) => hex(inspectResponse(strictAt(correctionEndpoints(run)!.demands, p).response).bytes));
/** Per decisions row: the pair, its source read and the witness lists of P(O), M(C), M at test 4 and P(X). */
function judgedOf(run: Correction) {
  return Array.from({ length: inspectCorrection(run).pairs }, (_, k) => {
    const j = correctionJudgment(run, k)!;
    return {
      pair: pairName(run, k), read: correctionSource(run, k),
      PO: judgmentSite(j, 0, 0).witnesses, MC: judgmentSite(j, 0, 1).witnesses, M4: judgmentSite(j, 4, 0).witnesses, PX: judgmentSite(j, 5, 0).witnesses,
    };
  });
}

/**
 * Both directions of every source link, by direct access only: each union row's contributors lead
 * to a source demand of the same read whose local row holds that read's Ref and the union row's
 * authored position; each received row leads back to its union row. Every decisions row's source
 * read is listed among that read's uses and its judgment retains that read's prepared input.
 */
function checkSourceLinks(run: Correction): number {
  const s = correctionSources(run)!;
  let links = 0;
  for (let i = 0; i < s.reads; i += 1) {
    const r = correctionSourceRead(run, i);
    assert.equal(hex((inspectValue(inspectSource(r.source).ref).value as { address: Uint8Array }).address), hex(r.ref), "the prepared input's Ref");
    assert.equal(inspectSource(r.source).rows, r.union, "the prepared input keeps the union itself");
    assert.equal(inspectSource(r.source).count, r.rows);
    for (let u = 0; u < r.rows; u += 1) {
      for (const x of correctionSourceContributors(run, i, u)) {
        assert.ok(x.demand >= r.first && x.demand < r.first + r.count, "a contributor belongs to its read");
        const at = correctionSourceReadOf(run, x.demand);
        assert.deepEqual([at.read, at.component], [i, x.demand - r.first]);
        const ev = rowEvidence(strictAt(s.demands, x.demand).response, x.row);
        assert.equal(hex(ev.ref), hex(r.ref), "the row is evidence about the read's Ref");
        assert.equal(ev.position, positionOf(sourcePointer(r.source, u)), "the same authored position");
        assert.deepEqual(correctionSourceRow(run, x.demand, x.row), { read: i, row: u });
        links += 1;
      }
    }
    for (const k of correctionSourceUses(run, i)) {
      assert.equal(correctionSource(run, k), i, "a use is listed by its decisions row");
      assert.equal(judgmentSource(correctionJudgment(run, k)!), r.source, "the judgment retains the same prepared handle");
    }
  }
  let rows = 0;
  for (let p = 0; p < demandCount(s.demands); p += 1) {
    const at = correctionSourceReadOf(run, p);
    assert.equal(inspectResponse(strictAt(s.demands, p).response).rows, at.rows);
    for (let j = 0; j < at.rows; j += 1) {
      const back = correctionSourceRow(run, p, j);
      assert.ok(correctionSourceContributors(run, back.read, back.row).some((x) => x.demand === p && x.row === j));
      rows += 1;
    }
  }
  assert.equal(rows, links);
  return links;
}

// ---------------------------------------------------------------------------------------------
// Evidence 1: §18 one source read behind two judgments

const READS_W = [
  { read: "a", first: 0, count: 2, positions: [0, 1, 3, 2], contributors: [0, 1, 2, 3].map((i) => [[0, i], [1, i]]), uses: [4] },
  { read: "b", first: 2, count: 2, positions: [0], contributors: [[[3, 0]]], uses: [2] },
  { read: "c", first: 4, count: 2, positions: [0, 1], contributors: [[[4, 0]], [[4, 1]]], uses: [1, 0] },
  { read: "d", first: 6, count: 2, positions: [0], contributors: [[[7, 0]]], uses: [3] },
];
/** By decisions row: c→b, c→a, b→f, d→c, a→f with the §18 table. */
const JUDGED_W = [
  { pair: "c>b", read: 2, PO: [], MC: [], M4: [], PX: [1] },
  { pair: "c>a", read: 2, PO: [], MC: [], M4: [], PX: [0] },
  { pair: "b>f", read: 1, PO: [], MC: [], M4: [], PX: [0] },
  { pair: "d>c", read: 3, PO: [], MC: [], M4: [], PX: [0] },
  { pair: "a>f", read: 0, PO: [2], MC: [2], M4: [], PX: [0, 1, 3] },
];
const inc = (xs: typeof INCOMING20, v: string) => xs.filter((y) => y.v === v).map((y) => y.q);
const end = (from: number, to: number) => ENDPOINT20.slice(from, to).map((y) => y.q);
const src = (from: number, to: number) => SOURCE8.slice(from, to).map((y) => y.q);

// A single chronological trace distinguishes a mixed batch from two consecutive batches
// even when both give the same questions, pins and responses.
function callsFor(batches: string[][]): Call[] {
  const evidence = new Map([...INCOMING20, ...ENDPOINT20, ...SOURCE8].map(({ q, resp }) => [q, stipulated(q, resp)]));
  const trace: Call[] = [];
  for (const batch of batches) {
    // Incoming asks S for each role. The second batch asks H then P per new Ref,
    // followed by S for each newly witnessed source.
    const routes = batch.length === 4 ? "LR".repeat(2) : batch.length === 16 ? "ELRL".repeat(3) + "LRLR" : "ELRLLR";
    assert.equal(routes.length, batch.length);
    for (const kind of ["pins", "answer"] as const) {
      batch.forEach((q, i) => trace.push({ route: routes[i]!, kind, arg: q }));
    }
    batch.forEach((q, i) => {
      const { pin, z } = evidence.get(q)!;
      for (const arg of [pin, sha(z)]) trace.push({ route: routes[i]!, kind: "lookup", arg });
    });
  }
  return trace;
}

describe("§18 keep the read, change the target", () => {
  test("expected W: visits f,a,b,c,d; four source reads behind five uses; both index-2 hits to their stores; every count", () => {
    const x = lab();
    const meter = new DemandsWork();
    const run = ok(run18(x, RULE_W, dOf(f), meter));
    x.armed.on = true;
    assert.deepEqual(visitsOf(run), ["f", "a", "b", "c", "d"]);
    assert.deepEqual(outputsOf(run), OUT_W, "test 3 suppresses every pair: §11's outputs");
    assert.deepEqual(judgedOf(run), JUDGED_W);
    for (let k = 0; k < 5; k += 1) {
      const j = correctionJudgment(run, k)!;
      // True tests 3,4,5; test 3 wins with suppress. Test 0 is false even at a → f.
      assert.deepEqual([inspectJudgment(j).tests, inspectJudgment(j).winner, inspectJudgment(j).disposition],
        [[false, false, false, true, true, true], 3, "suppress"]);
      assert.deepEqual([judgmentSiteKind(j, 0, 0), judgmentSiteKind(j, 0, 1), judgmentSiteKind(j, 4, 0), judgmentSiteKind(j, 5, 0)],
        ["pointer", "matching", "matching", "pointer"]);
    }
    assert.deepEqual(sourcesOf(run), READS_W);
    assert.deepEqual(correctionSourceMisses(run), [2, 5, 6]);
    // The two index-2 hits at a → f (decisions row 4). P(O)'s indexes the union of read 0: position 3 from
    // source demands 0 and 1 at local row 2, components L and R.
    const s0 = correctionSourceRead(run, 0);
    assert.equal(positionOf(sourcePointer(s0.source, 2)), 3);
    assert.deepEqual(correctionSourceContributors(run, 0, 2), [{ demand: 0, row: 2 }, { demand: 1, row: 2 }]);
    assert.deepEqual([correctionSourceReadOf(run, 0), correctionSourceReadOf(run, 1)],
      [{ read: 0, component: 0, name: "L", rows: 4 }, { read: 0, component: 1, name: "R", rows: 4 }]);
    for (const dm of [0, 1]) assert.equal(rowEvidence(strictAt(sourceDemands(run), dm).response, 2).position, 3);
    // M(C)'s indexes the incoming group: position 2 from incoming quotes at (0,0) and (1,1), components L and R.
    const occ = correctionOccurrences(run, 4)[2]!;
    assert.deepEqual([occ.position, occ.links.map((l) => [l.demand, l.row])], [2, [[0, 0], [1, 1]]]);
    assert.deepEqual([correctionDemandOf(run, 0), correctionDemandOf(run, 1)],
      [{ visit: 0, role: 0, component: 0, rows: 1 }, { visit: 0, role: 0, component: 1, rows: 2 }]);
    for (const [dm, rw] of [[0, 0], [1, 1]] as const) assert.equal(rowEvidence(strictAt(inspectCorrection(run).demands, dm).response, rw).position, 2);
    // That occurrence is also at source row 3, at (0,3) and (1,3).
    assert.equal(positionOf(sourcePointer(s0.source, 3)), 2);
    assert.deepEqual(correctionSourceContributors(run, 0, 3), [{ demand: 0, row: 3 }, { demand: 1, row: 3 }]);
    // Read 2 keeps decisions 1 and 0 although both suppressions by c are ineffective.
    assert.deepEqual(correctionSourceUses(run, 2), [1, 0]);
    assert.equal(judgmentSource(correctionJudgment(run, 1)!), judgmentSource(correctionJudgment(run, 0)!), "one prepared input for both uses of c");
    assert.equal(checkSourceLinks(run), 12);
    // Bytes in source demand order and unions in source read order, for either binding.
    published("Source questions", sourceQuestions(run).join(""));
    published("Source responses", sourceResponses(run).join(""));
    published("Source unions", Array.from({ length: 4 }, (_, i) => bytesOf(correctionSourceRead(run, i).union)).join(""));
    // The raw observation Ref behind each source demand's coverage: its one issuer's observation.
    published("Source pins", all(sourceDemands(run), (p) => hex(inspectCoverage(strictAt(sourceDemands(run), p).coverage).issuers[0]!.observation.ref)).join(""));
    // §16's incoming and endpoint sequences are unchanged.
    published("Questions", all(inspectCorrection(run).demands, (p) => hex(encodeRequest(strictAt(inspectCorrection(run).demands, p).request))).join(""));
    published("Endpoint questions", endpointQuestions(run).join(""));
    published("Endpoint responses", endpointResponses(run).join(""));
    // At each visit: the incoming batch, then one batch of new endpoint demands followed by new source demands.
    // At f reads 0 and 1, at a read 2, at b none (reuse of 2), at c read 3, at d none.
    assert.deepEqual(x.log, callsFor([
      inc(INCOMING20, "f"), [...end(0, 12), ...src(0, 4)], inc(INCOMING20, "a"), [...end(12, 16), ...src(4, 6)],
      inc(INCOMING20, "b"), inc(INCOMING20, "c"), [...end(16, 20), ...src(6, 8)], inc(INCOMING20, "d"),
    ]));
    // The evidence table, expected W column.
    const cw = meter.correct;
    assert.deepEqual([cw.traversal.questions, cw.endpoints.questions, cw.sources.questions], [20, 20, 8]);
    assert.deepEqual([cw.sourceDemands, meter.demands], [8, 48]);
    assert.deepEqual([cw.sourceReads, cw.sourceUses, cw.sourceReuses, cw.failedSourceReads], [4, 5, 1, 0]);
    assert.deepEqual([cw.preparations.preparations, cw.preparations.rows, cw.sourceUnions.contributors], [4, 8, 12]);
    assert.deepEqual([meter.lookups, meter.verifications], [96, 102]);
    assert.deepEqual([meter.candidates, meter.octets], [215, 60_823]);
    assert.deepEqual([cw.judgments, cw.rules.predicateRuns, cw.rules.hits], [5, 34, 9]);
    assert.equal(cw.rules.expressions.executed, 406);
    // §16 plus 4×3 read entries, two sets of 5 bounds, 8×3 demand entries and one
    // final row bound, 3 misses, 12 reverse row links and 5 uses in each direction.
    assert.equal(cw.retained, 348 + 72);
    // The endpoint counts of §16 stay as they were.
    assert.deepEqual([cw.reads, cw.uses, cw.reuses, cw.failedReads, cw.blockedPairs, cw.blocked], [10, 20, 10, 0, 0, 0]);
    assert.deepEqual([cw.sources.pins, cw.sources.answers, cw.endpoints.pins, cw.traversal.pins], [8, 8, 20, 20]);
    assert.deepEqual([cw.sourceUnions.rows, cw.sourceUnions.received, cw.standing.calls, cw.traversal.rowChecks], [8, 12, 1, 1]);
  });

  test("expected W0: visits f,b,c,d; read 2 first at b serving only c → b; rows 0,2,1,3 in encounter; the same source bytes", () => {
    const x = lab();
    const meter = new DemandsWork();
    const run = ok(run18(x, RULE_W0, dOf(f), meter));
    x.armed.on = true;
    assert.deepEqual(visitsOf(run), ["f", "b", "c", "d"]);
    assert.deepEqual(outputsOf(run), OUT_W0);
    // a → f: test 1 wins with ignore; its source use and all its witnesses stay.
    const j0 = correctionJudgment(run, 0)!;
    assert.deepEqual([inspectJudgment(j0).tests, inspectJudgment(j0).winner, inspectJudgment(j0).disposition],
      [[false, true, false, true, true, true], 1, "ignore"]);
    assert.deepEqual(judgedOf(run), [
      { pair: "a>f", read: 0, PO: [2], MC: [2], M4: [], PX: [0, 1, 3] },
      { pair: "c>b", read: 2, PO: [], MC: [], M4: [], PX: [1] },
      { pair: "b>f", read: 1, PO: [], MC: [], M4: [], PX: [0] },
      { pair: "d>c", read: 3, PO: [], MC: [], M4: [], PX: [0] },
    ]);
    // Decisions rows in encounter order: a → f 0, b → f 2, c → b 1, d → c 3.
    assert.deepEqual(sourcesOf(run).map((r) => r.uses), [[0], [2], [1], [3]]);
    assert.deepEqual(sourcesOf(run).map((r) => [r.read, r.first, r.positions, r.contributors]), READS_W.map((r) => [r.read, r.first, r.positions, r.contributors]));
    assert.deepEqual(correctionSourceMisses(run), [2, 5, 6]);
    published("Source questions", sourceQuestions(run).join(""));
    published("Source responses", sourceResponses(run).join(""));
    published("Source unions", Array.from({ length: 4 }, (_, i) => bytesOf(correctionSourceRead(run, i).union)).join(""));
    published("quotes Questions", all(inspectCorrection(run).demands, (p) => hex(encodeRequest(strictAt(inspectCorrection(run).demands, p).request))).join(""));
    published("Causes with expected W0", outputsOf(run).causes);
    published("Decisions with expected W0", outputsOf(run).decisions);
    assert.ok(!askedAny(x.log, ...inc(INCOMING20, "a")), "no incoming question at a");
    assert.deepEqual(x.log, callsFor([
      inc(INCOMING16, "f"), [...end(0, 12), ...src(0, 4)], inc(INCOMING16, "b"), [...end(12, 16), ...src(4, 6)],
      inc(INCOMING16, "c"), [...end(16, 20), ...src(6, 8)], inc(INCOMING16, "d"),
    ]));
    const cw = meter.correct;
    assert.deepEqual([cw.traversal.questions, cw.endpoints.questions, cw.sources.questions, meter.demands], [16, 20, 8, 44]);
    assert.deepEqual([cw.sourceReads, cw.sourceUses, cw.sourceReuses], [4, 4, 0]);
    assert.deepEqual([cw.preparations.preparations, cw.preparations.rows, cw.sourceUnions.contributors], [4, 8, 12]);
    assert.deepEqual([meter.lookups, meter.verifications, meter.candidates, meter.octets], [88, 94, 198, 56_063]);
    assert.deepEqual([cw.judgments, cw.rules.predicateRuns, cw.rules.hits, cw.rules.expressions.executed], [4, 28, 8, 332]);
    assert.equal(checkSourceLinks(run), 12);
    assert.equal(cw.retained, 314 + 70); // §16 W0 plus the same links except one use in each direction.
  });

  test("reverse S alone: read b,a,c,d; the uses of c become decisions 0,1 with P(X) = [1] then [0]", () => {
    const x = lab({ S: [1, 0] });
    const run = ok(run18(x, RULE_W));
    assert.deepEqual(visitsOf(run), ["f", "b", "a", "c", "d"]);
    assert.deepEqual(outputsOf(run), OUT_W);
    const reads = sourcesOf(run);
    assert.deepEqual(reads.map((r) => r.read), ["b", "a", "c", "d"]);
    assert.deepEqual(reads[2]!.uses, [0, 1]);
    assert.deepEqual([judgedOf(run)[0]!.PX, judgedOf(run)[1]!.PX], [[1], [0]]);
    // Within each read the demands follow S: R then L. b at R is demand 0; a at R and L are 2 and 3.
    assert.deepEqual(reads.map((r) => r.contributors), [[[[0, 0]]], [0, 1, 2, 3].map((i) => [[2, i], [3, i]]), [[[5, 0]], [[5, 1]]], [[[6, 0]]]]);
    assert.deepEqual(correctionSourceMisses(run), [1, 4, 7]);
    assert.deepEqual([0, 1].map((p) => correctionSourceReadOf(run, p).name), ["R", "L"]);
    assert.deepEqual(sourceQuestions(run), [qPtr(R0, b), qPtr(L0, b), qPtr(R0, a), qPtr(L0, a), qPtr(R0, c), qPtr(L0, c), qPtr(R0, d), qPtr(L0, d)]);
    checkSourceLinks(run);
  });

  test("reverse H, then P, alone: the source reads, their demands, links and bytes stay fixed", () => {
    const base = ok(run18(lab(), RULE_W));
    for (const slots of [{ H: [0, 2] }, { P: [0, 1] }]) {
      const run = ok(run18(lab(slots), RULE_W));
      assert.deepEqual(outputsOf(run), OUT_W);
      assert.deepEqual(sourcesOf(run), READS_W);
      assert.deepEqual(judgedOf(run), JUDGED_W);
      assert.deepEqual(sourceQuestions(run), sourceQuestions(base));
      assert.deepEqual([correctionSourceReadOf(run, 0).name, correctionSourceReadOf(run, 1).name], ["L", "R"]);
      checkSourceLinks(run);
    }
  });

  test("with the original S and only the quotes role, read just a,b: M(C) becomes [0] at a → f; P(O) and P(X) stay", () => {
    const x = lab();
    const run = ok(run18(x, RULE_W, dOf(f), new DemandsWork(), rolesOf("quotes")));
    assert.deepEqual(sourcesOf(run).map((r) => r.read), ["a", "b"]);
    const af = judgedOf(run).find((y) => y.pair === "a>f")!;
    assert.deepEqual([af.PO, af.MC, af.PX], [[2], [0], [0, 1, 3]]);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 2: what survives a failed source request?

/** Two unequal bodies by K without times, one note pointer each; identified only by the symbolic comparison. */
const NOTE1 = unhex(bodyHex({ pointers: [["note", tg.text("one"), null]] }));
const NOTE2 = unhex(bodyHex({ pointers: [["note", tg.text("two"), null]] }));
const notesCollide = (ref: Uint8Array) => (hex(ref) === sha(NOTE2) ? unhex(sha(NOTE1)) : ref);
/** R's incoming quotes request about a letter supplies both notes as unused candidates beside its committed empty answer. */
const notesAtRQ = (letter: string) => (s: Record<string, Store>) =>
  offer(s.R!, qIn(R0, "quotes", REF[letter]!), stipulated(qIn(R0, "quotes", REF[letter]!), NEG_EMPTY), NEG_EMPTY, [NOTE1, NOTE2]);

/** A symbolic run: only its outcome. */
function symbolic(x: Lab, rule: BoundRule, D: Value = dOf(f), meter = new DemandsWork(), label: ((r: Uint8Array) => Uint8Array) | null = notesCollide) {
  const r = runEndpoints(D, ROLES2(), rule, x.at, x.columns, x.S, x.H, x.P, meter, label);
  if (label !== null) assert.deepEqual(Object.keys(r), ["outcome"], "a symbolic run returns only its outcome");
  return r.outcome;
}
/** Whether any incoming question about a letter was asked, in either component, either role. */
const visitedAt = (log: Call[], letter: string) => askedAny(log, ...[L0, R0].flatMap((h) => ["quotes", "uses"].map((role) => qIn(h, role, REF[letter]!))));
const visitedAll = (log: Call[]) => ["a", "b", "c", "d"].map((v) => visitedAt(log, v));
const noRetry = (log: Call[]) => {
  const p = pinsAsked(log);
  assert.equal(new Set(p).size, p.length, "no q is asked twice");
};

type Vary = (s: Record<string, Store>) => void;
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
const both = (...vs: Vary[]): Vary => (s) => { for (const v of vs) v(s); };

const LOSSES18: { name: string; vary: Vary; rule?: BoundRule; seeds?: string[]; visits: [boolean, boolean, boolean, boolean]; blocked: number; failed: number; blockedVisits: number }[] = [
  // a → f blocked; b → f suppresses; c → b at b asks pointers(c); d → c at c.
  { name: "withhold L's pointers(a)", vary: withholdPtr("L", "a"), visits: [false, true, true, true], blocked: 1, failed: 1, blockedVisits: 0 },
  // b → f blocked; c → a at a; c → b is never witnessed since b is never visited.
  { name: "withhold L's empty pointers(b)", vary: withholdPtr("L", "b"), visits: [true, false, true, true], blocked: 1, failed: 1, blockedVisits: 0 },
  { name: "withhold both above", vary: both(withholdPtr("L", "a"), withholdPtr("L", "b")), visits: [false, false, false, false], blocked: 2, failed: 2, blockedVisits: 0 },
  // The failed pointers(c), first asked at a, blocks c → a and, reused at b, c → b.
  { name: "withhold R's empty pointers(c)", vary: withholdPtr("R", "c"), visits: [true, true, false, false], blocked: 2, failed: 1, blockedVisits: 0 },
  // Seeded c reaches d through d's own pointers.
  { name: "same, also seed c", vary: withholdPtr("R", "c"), seeds: [f, c], visits: [true, true, true, true], blocked: 2, failed: 1, blockedVisits: 0 },
  { name: "withhold L's empty pointers(d)", vary: withholdPtr("L", "d"), visits: [true, true, true, false], blocked: 1, failed: 1, blockedVisits: 0 },
  // Matching blocks f: both pairs; the four source demands at f are still asked.
  { name: "withhold L's incoming quotes at f", vary: withheldLQ, visits: [false, false, false, false], blocked: 2, failed: 0, blockedVisits: 1 },
  { name: "same, use only suppress if P(X), fallback ignore", vary: withheldLQ, rule: ONLY_PX, visits: [true, true, true, true], blocked: 0, failed: 0, blockedVisits: 0 },
  // P(O) is [] at a → f: test 0 ignores it.
  { name: "both stores omit position 3 at pointers(a)", vary: both(omitPtr("L", "a", [0, 1, 2]), omitPtr("R", "a", [0, 1, 2])),
    visits: [false, true, true, true], blocked: 0, failed: 0, blockedVisits: 0 },
  { name: "only L omits position 3 at pointers(a)", vary: omitPtr("L", "a", [0, 1, 2]), visits: [true, true, true, true], blocked: 0, failed: 0, blockedVisits: 0 },
  { name: "L commits to empty pointers(c)", vary: omitPtr("L", "c", []), visits: [true, true, true, true], blocked: 0, failed: 0, blockedVisits: 0 },
  { name: "L gives qualification 2 only at pointers(a)", vary: (s) => offerFresh(s.L!, qPtr(L0, a), pointersAt(L0, "a").resp, pointersAt(L0, "a").bodies, "02", "02"),
    visits: [true, true, true, true], blocked: 0, failed: 0, blockedVisits: 0 },
];

describe("§18 what survives a failed source request", () => {
  for (const S of [[0, 1], [1, 0]]) {
    test(`S = ${S.map((i) => "LR"[i]).join(",")}: the table, symbolic and real, with visits, blocked pairs, failed reads and no retry`, () => {
      for (const row of LOSSES18) {
        const rule = row.rule ?? RULE_W;
        const D = dOf(...(row.seeds ?? [f]));
        const sym = lab({ S, vary: both(notesAtRQ("d"), row.vary) });
        const meter = new DemandsWork();
        const out = symbolic(sym, rule, D, meter);
        assert.deepEqual(visitedAll(sym.log), row.visits, `${row.name}: visits`);
        assert.equal(out, row.visits[3] ? "identity-conflict" : "incomplete", `${row.name}: symbolic`);
        const cw = meter.correct;
        assert.deepEqual([cw.blockedPairs, cw.failedSourceReads, cw.failedReads, cw.blocked, cw.standing.calls], [row.blocked, row.failed, 0, row.blockedVisits, 0],
          `${row.name}: counts`);
        noRetry(sym.log);
        const real = lab({ S, vary: both(notesAtRQ("d"), row.vary) });
        assert.equal(reason(run18(real, rule, D)), "incomplete", `${row.name}: real`);
        assert.deepEqual(pinsAsked(real.log), pinsAsked(sym.log), `${row.name}: the same requests`);
      }
    });
  }

  test("a failed pointers(c) blocks both pairs from c but not d → c; matching-blocked f still asks its four source demands", () => {
    const x = lab({ vary: withholdPtr("R", "c") });
    const meter = new DemandsWork();
    assert.equal(reason(run18(x, RULE_W, dOf(f, c), meter)), "incomplete");
    assert.ok(askedAny(x.log, qPtr(L0, d), qPtr(R0, d)) && visitedAt(x.log, "d"));
    // pointers(c) asked once, at its first visit, never again.
    assert.equal(x.log.filter((y) => y.kind === "pins" && y.arg === clean(qPtr(R0, c))).length, 1);
    const y = lab({ vary: withheldLQ });
    const m2 = new DemandsWork();
    assert.equal(reason(run18(y, RULE_W, dOf(f), m2)), "incomplete");
    assert.deepEqual([m2.correct.sources.questions, m2.correct.sourceUses, m2.correct.judgments], [4, 2, 0]);
    // Without L's quotes answer, R's lists b (position 0, no context) before a: b's read comes first.
    assert.deepEqual(pinsAsked(y.log).slice(16), [qPtr(L0, b), qPtr(R0, b), qPtr(L0, a), qPtr(R0, a)]);
  });

  test("an empty union at c still lets test 3 win twice with no P(X) hits", () => {
    // L's committed empty answer about c and R's own empty answer give the empty union. Each local judgment
    // runs before the implied-row check refuses: c's body at L's incoming answers implies both rows.
    const x = lab({ vary: omitPtr("L", "c", []) });
    const meter = new DemandsWork();
    assert.equal(reason(run18(x, RULE_W, dOf(f), meter)), "incomplete");
    // Five pairs judged, all suppress (test 3), and P(X) has only the hits of a, b and d: 3 + 1 + 1.
    assert.deepEqual([meter.correct.judgments, meter.correct.rules.hits, meter.correct.blockedPairs], [5, 2 + 3 + 1 + 1, 0]);
    assert.deepEqual([meter.correct.preparations.preparations, meter.correct.preparations.rows], [4, 6]);
    // Both pairs from c are followed (test 3 suppresses: only T1 holds among tests 0–3, and it precedes 4 and 5): c and d are visited.
    assert.deepEqual(visitedAll(x.log), [true, true, true, true]);
    assert.equal(meter.correct.traversal.rowChecks, 1, "the omission refuses at the one implied-row check");
  });

  test("move the conflict to R's incoming quotes at a: hidden when both copies are omitted, reached when only L omits", () => {
    for (const [i, want] of [[8, "incomplete"], [9, "identity-conflict"]] as const) {
      const x = lab({ vary: both(notesAtRQ("a"), LOSSES18[i]!.vary) });
      assert.equal(symbolic(x, RULE_W), want, LOSSES18[i]!.name);
    }
  });

  test("withhold L's incoming uses answer at a: pointers(c) first at b; R's empty one instead: at a though matching blocks; d either way", () => {
    const wL: Vary = (s) => withhold(s.L!, qIn(L0, "uses", a), incomingAt(L0, "uses", a).resp, incomingAt(L0, "uses", a).bodies);
    const wR: Vary = (s) => withhold(s.R!, qIn(R0, "uses", a), NEG_EMPTY);
    // The visit whose incoming batch most recently precedes the first question about c's pointers.
    const where = (log: Call[]) => {
      const p = pinsAsked(log);
      const at = p.findIndex((q) => q === clean(qPtr(L0, c)) || q === clean(qPtr(R0, c)));
      const first = (v: string) => p.findIndex((q) => [L0, R0].some((h) => ["quotes", "uses"].some((role) => q === clean(qIn(h, role, REF[v]!)))));
      return ([["a", first("a")], ["b", first("b")]] as [string, number][]).filter(([, i]) => i >= 0 && i < at).sort((x, y) => y[1] - x[1])[0]![0];
    };
    for (const S of [[0, 1], [1, 0]]) {
      for (const [vary, wantAt] of [[wL, "b"], [wR, S[0] === 0 ? "a" : "b"]] as const) {
        const x = lab({ S, vary });
        const meter = new DemandsWork();
        assert.equal(reason(run18(x, RULE_W, dOf(f), meter)), "incomplete");
        assert.ok(visitedAt(x.log, "d"), "d is reached");
        assert.equal(where(x.log), wantAt, `S ${S}`);
        noRetry(x.log);
        assert.equal(meter.correct.sourceReads, 4);
      }
    }
  });

  test("seed a and b alone under suppress if not P(true): ignore both pairs from c; an empty L answer reaches the conflict; a withheld R one hides it", () => {
    const NOT_ANY = bindTo(plan([[[not(Pt(lit(TRUE))), "suppress"]], "ignore"]));
    const D = dOf(a, b);
    const full = (sym: boolean) => {
      const x = lab({ vary: notesAtRQ("c") });
      return sym ? symbolic(x, NOT_ANY, D) : reason(run18(x, NOT_ANY, D));
    };
    assert.deepEqual([full(false), full(true)], ["passed", "passed"]);
    const run = ok(run18(lab({ vary: notesAtRQ("c") }), NOT_ANY, D));
    assert.deepEqual(judgedOfAny(run), [["c>b", "ignore", [0, 1]], ["c>a", "ignore", [0, 1]]]);
    // D is queued in Ref order, b before a: c → b (row 0) is met first, then c → a (row 1).
    assert.deepEqual(visitsOf(run), ["b", "a"]);
    assert.deepEqual(correctionSourceUses(run, 0), [0, 1]);
    // L commits to empty pointers(c): suppress twice, c visited, the conflict wins; real addresses refuse incomplete.
    const e = lab({ vary: both(notesAtRQ("c"), omitPtr("L", "c", [])) });
    assert.equal(symbolic(e, NOT_ANY, D), "identity-conflict");
    assert.equal(reason(run18(lab({ vary: both(notesAtRQ("c"), omitPtr("L", "c", [])) }), NOT_ANY, D)), "incomplete");
    // Withhold R's empty pointers(c): both pairs blocked, c never visited, the conflict stays hidden.
    const w = lab({ vary: both(notesAtRQ("c"), withholdPtr("R", "c")) });
    const meter = new DemandsWork();
    assert.equal(symbolic(w, NOT_ANY, D, meter), "incomplete");
    assert.deepEqual([meter.correct.blockedPairs, visitedAt(w.log, "c")], [2, false]);
  });

  test("split the notes between a failed proof request at a and a withheld pointers(a) response with candidates retained", () => {
    const split: Vary = (s) => {
      const p = proofAt(L0, "a");
      withhold(s.L!, qProof(L0, a), p.resp, [...p.bodies, NOTE1]);
      const x = pointersAt(L0, "a");
      withhold(s.L!, qPtr(L0, a), x.resp, [...x.bodies, NOTE2]);
    };
    const meter = new DemandsWork();
    assert.equal(symbolic(lab({ vary: split }), RULE_W, dOf(f), meter), "identity-conflict");
    // Both are in f's one further batch; the conflict refuses there, before any union or judgment.
    assert.deepEqual([meter.correct.endpoints.questions, meter.correct.sources.questions, meter.correct.judgments, meter.correct.failedSourceReads], [12, 4, 0, 0]);
    assert.equal(reason(run18(lab({ vary: split }), RULE_W)), "incomplete");
  });

  test("with matching blocked by L's lost quotes at f the conflict in L's pointers(a) reply still wins, withheld or not", () => {
    for (const withheld of [false, true]) {
      const notes: Vary = (s) => {
        const x = pointersAt(L0, "a");
        offer(s.L!, qPtr(L0, a), stipulated(qPtr(L0, a), x.resp), withheld ? null : x.resp, [...x.bodies, NOTE1, NOTE2]);
      };
      const meter = new DemandsWork();
      assert.equal(symbolic(lab({ vary: both(notes, withheldLQ) }), RULE_W, dOf(f), meter), "identity-conflict", `withheld ${withheld}`);
      assert.deepEqual([meter.correct.blocked, meter.correct.judgments, meter.correct.sources.questions], [0, 0, 4]);
    }
  });

  test("remove every valid incoming row for a: neither read at a occurs", () => {
    const x = lab({ vary: (s) => {
      for (const h of [L0, R0]) for (const role of ["quotes", "uses"]) {
        const y = incomingAt(h, role, f);
        withhold(s[h === L0 ? "L" : "R"]!, qIn(h, role, f), y.resp, y.bodies);
      }
    } });
    const meter = new DemandsWork();
    assert.equal(reason(run18(x, RULE_W, dOf(f), meter)), "incomplete");
    assert.ok(!askedAny(x.log, qPtr(L0, a), qPtr(R0, a), qBody(E0, a), qProof(R0, a)));
    assert.deepEqual([meter.correct.sources.questions, meter.correct.endpoints.questions, meter.correct.sourceUses], [0, 0, 0]);
  });

  test("a missing pin, a bad commitment and a lost observation proof on a source demand each fail its read", () => {
    const q = qPtr(L0, a);
    const x = pointersAt(L0, "a");
    const variants: [string, Vary][] = [
      ["missing pin", (s) => s.L!.pins.set(clean(q), () => [])],
      ["bad commitment", (s) => offer(s.L!, q, stipulated(q, PTR_MISS), x.resp, x.bodies)],
      ["lost observation proof", (s) => offer(s.L!, q, stipulated(q, x.resp), x.resp, x.bodies, { o: [] })],
    ];
    for (const [name, v] of variants) {
      const y = lab({ vary: both(notesAtRQ("d"), v) });
      const meter = new DemandsWork();
      assert.equal(symbolic(y, RULE_W, dOf(f), meter), "identity-conflict", name);
      assert.deepEqual(visitedAll(y.log), [false, true, true, true], name);
      assert.deepEqual([meter.correct.blockedPairs, meter.correct.failedSourceReads], [1, 1], name);
      assert.equal(reason(run18(lab({ vary: v }), RULE_W)), "incomplete", name);
    }
  });
});

/** Per decisions row: the pair, the disposition and the witness list of the rule's one site. */
function judgedOfAny(run: Correction) {
  return Array.from({ length: inspectCorrection(run).pairs }, (_, k) => {
    const j = correctionJudgment(run, k)!;
    return [pairName(run, k), inspectJudgment(j).disposition, judgmentSite(j, 0, 0).witnesses];
  });
}

// ---------------------------------------------------------------------------------------------
// Evidence 3: rule shapes, widths, names, clocks, operands, misuse and repeated calls

describe("rule shapes: a hidden site, a selection only inside pointer, no endpoint field, no source read", () => {
  test("a pointer site only behind a true disjunction still needs one source read per pair", () => {
    const rule = bindTo(plan([[[or(lit(TRUE), Pt(U)), "suppress"]], "ignore"]));
    const x = lab();
    const meter = new DemandsWork();
    const run = ok(run18(x, rule, dOf(f), meter));
    assert.deepEqual(visitsOf(run), ["f", "a", "b", "c", "d"]);
    assert.deepEqual(sourcesOf(run).map((r) => [r.read, r.uses]), [["a", [4]], ["b", [2]], ["c", [1, 0]], ["d", [3]]]);
    // U on every row: a's uses rows are at union rows 0, 1 and 2 (position 3 has role uses); b's one row quotes.
    assert.deepEqual(judgedOfAny(run), [["c>b", "suppress", [0, 1]], ["c>a", "suppress", [0, 1]], ["b>f", "suppress", []], ["d>c", "suppress", [0]], ["a>f", "suppress", [0, 1, 2]]]);
    assert.deepEqual([meter.correct.reads, meter.correct.endpoints.questions, meter.correct.sources.questions], [0, 0, 8]);
  });

  test("an endpoint selected only inside a pointer predicate: target signers read, one field per pair", () => {
    const rule = bindTo(plan([[[Pt(member(lit(keyValue(J)), pairSel(TS))), "ignore"]], "suppress"]));
    const x = lab();
    const run = ok(run18(x, rule));
    // Only c → a sees J among a's signers; it is ignored, so c is reached only through c → b.
    assert.deepEqual(visitsOf(run), ["f", "a", "b", "c", "d"]);
    // Decisions rows in 08 §6 order: ignore before suppress, then ineffective before effective, then source Ref order.
    assert.deepEqual(judgedOfAny(run),
      [["c>a", "ignore", [0, 1]], ["c>b", "suppress", []], ["b>f", "suppress", []], ["d>c", "suppress", []], ["a>f", "suppress", []]]);
    for (let k = 0; k < 5; k += 1) assert.deepEqual(correctionFields(run, k).map((u) => u.name), [TS]);
    assert.ok(!askedAny(x.log, qBody(E0, f), qBody(E0, a)), "no header read");
  });

  test("a rule with no endpoint fields asks only incoming and source demands", () => {
    const meter = new DemandsWork();
    const run = ok(run18(lab(), ONLY_PX, dOf(f), meter));
    assert.deepEqual([correctionEndpoints(run)!.reads, correctionSources(run)!.reads, correctionSources(run)!.uses], [0, 4, 5]);
    assert.deepEqual([meter.correct.endpoints.questions, meter.correct.sources.questions, meter.demands], [0, 8, 28]);
  });

  test("a rule needing no source read keeps 3.34's requests, judgments and charges exactly", () => {
    const x = lab();
    const meter = new DemandsWork();
    const run = ok(run18(x, RULE16_W, dOf(f), meter));
    assert.deepEqual(outputsOf(run), OUT_W);
    assert.deepEqual(correctionSources(run), { demands: correctionSources(run)!.demands, reads: 0, uses: 0 });
    assert.equal(demandCount(correctionSources(run)!.demands), 0);
    for (let k = 0; k < 5; k += 1) {
      assert.equal(correctionSource(run, k), null);
      assert.equal(judgmentSource(correctionJudgment(run, k)!), null);
    }
    assert.throws(() => correctionSourceRead(run, 0), RangeError);
    assert.deepEqual(correctionSourceMisses(run), []);
    assert.ok(!x.log.some((y) => y.arg.includes(hex(new TextEncoder().encode("pointers")))), "no pointers question");
    // §16's evidence table, expected W column.
    const cw = meter.correct;
    assert.deepEqual([meter.demands, meter.lookups, meter.verifications, meter.candidates, meter.octets], [40, 80, 86, 178, 50_090]);
    assert.deepEqual([cw.judgments, cw.rules.predicateRuns, cw.rules.expressions.executed], [5, 7, 192]);
    // §16 W keeps 135 incoming/decision positions and 213 endpoint positions.
    assert.equal(cw.retained, 348);
    assert.deepEqual([cw.sourceReads, cw.sourceUses, cw.sources.questions, cw.preparations.preparations, cw.sourceUnions.calls], [0, 0, 0, 0, 0]);
  });

  test("3.34's direct session still stops a pointer rule; the 3.36 session reads both flags from the plan", () => {
    assert.throws(() => startEndpointRule(RULE_W), Unimplemented);
    const s = startSourceRule(RULE_W);
    assert.deepEqual([s.pointers, s.matching, s.mask, s.fallback], [true, true, 15, "dispute"]);
    const p = startSourceRule(ONLY_PX);
    assert.deepEqual([p.pointers, p.matching, p.mask], [true, false, 0]);
    const n = startSourceRule(RULE16_W);
    assert.deepEqual([n.pointers, n.matching], [false, true]);
    assert.throws(() => startSourceRule({}), TypeError);
    assert.throws(() => startSourceRule(RULE_W, { ...RULE_LIMITS, steps: RULE_LIMITS.steps + 1 }), TypeError);
  });
});

describe("widths, names, clocks and operands", () => {
  test("unequal widths: S = L alone; each source read owns one demand; visits f,a,c", () => {
    const x = lab({ S: [0] });
    const run = ok(run18(x, RULE_W));
    assert.deepEqual(visitsOf(run), ["f", "a", "c"]);
    assert.deepEqual(sourcesOf(run).map((r) => [r.read, r.first, r.count, r.contributors]),
      [["a", 0, 1, [0, 1, 2, 3].map((i) => [[0, i]])], ["c", 1, 1, [[[1, 0]], [[1, 1]]]]]);
    assert.deepEqual(correctionEndpoints(run)!.reads, 6);
    checkSourceLinks(run);
  });

  test("two S names at equal coordinates keep separate source demands, each through its own route", () => {
    const L2: [string, Holdings] = ["L2", { ...L0 }];
    const own: Vary = (s) => {
      for (const t of LETTERS) {
        const z = pointersAt(L0, t);
        offerFresh(s.L2!, qPtr(L0, REF[t]!), z.resp, z.bodies, "02");
        for (const role of ["quotes", "uses"]) {
          const y = incomingAt(L0, role, REF[t]!);
          offerFresh(s.L2!, qIn(L0, role, REF[t]!), y.resp, y.bodies, "02");
        }
      }
    };
    const x = lab({ extra: [L2], S: [0, 1, 3], vary: own });
    const run = ok(run18(x, RULE_W));
    assert.deepEqual(outputsOf(run), OUT_W);
    const reads = sourcesOf(run);
    assert.deepEqual(reads.map((r) => [r.read, r.first, r.count]), [["a", 0, 3], ["b", 3, 3], ["c", 6, 3], ["d", 9, 3]]);
    assert.deepEqual(reads[0]!.contributors, [0, 1, 2, 3].map((i) => [[0, i], [1, i], [2, i]]));
    assert.deepEqual([0, 1, 2].map((p) => correctionSourceReadOf(run, p).name), ["L", "R", "L2"]);
    // L and L2 ask the same q bytes, each its own demand and route.
    assert.equal(sourceQuestions(run)[0], sourceQuestions(run)[2]);
    assert.equal(x.log.filter((y) => y.route === "L2" && y.kind === "answer" && y.arg.includes(hex(new TextEncoder().encode("pointers")))).length, 4);
    checkSourceLinks(run);
  });

  test("a cutoff on L and a common validity clock reach every source question", () => {
    const at = 5n;
    const Lc: Holdings = { ...L0, cutoffs: [[3, 0n, true]] };
    const x = lab({ hold: { L: Lc }, at });
    const run = ok(run18(x, RULE_W));
    assert.deepEqual(outputsOf(run), OUT_W);
    assert.deepEqual(sourceQuestions(run), ["a", "b", "c", "d"].flatMap((letter) => [qPtr(Lc, REF[letter]!, at), qPtr(R0, REF[letter]!, at)]));
    assert.ok(sourceQuestions(run).every((q, p) => q !== SOURCE8[p]!.q));
  });

  test("empty D, zero roles and the empty Text role: no pair, no source read", () => {
    const x = lab();
    const call = (D: Value, roles: Value) => ok(correctEndpoints(D, roles, RULE_W, null, x.columns, x.S, x.H, x.P));
    const empty = call(dOf(), ROLES2());
    const zero = call(dOf(f), rolesOf());
    assert.equal(x.log.length, 0);
    assert.deepEqual([correctionSources(empty)!.reads, correctionSources(zero)!.reads, bytesOf(inspectStanding(inspectCorrection(zero).standing).survivors)],
      [0, 0, survivorsHex([f])]);
    const blank = call(dOf(f), rolesOf(""));
    assert.deepEqual(pinsAsked(x.log), [qIn(L0, "", f), qIn(R0, "", f)]);
    assert.deepEqual([correctionMisses(blank), correctionSources(blank)!.reads, correctionReadMisses(blank)], [[0, 1], 0, []]);
  });
});

const boom = new Error("boom");
const untouchable = () => new Proxy([], { get: () => { throw boom; }, has: () => { throw boom; }, getOwnPropertyDescriptor: () => { throw boom; } });
const isType = (fn: () => unknown, what: string) => assert.throws(fn, (e) => e instanceof TypeError && e !== boom, what);

describe("misuse, inspection copies, host errors, changed replies and repeated calls", () => {
  test("the preflight of a pointer rule finishes before any callback", () => {
    const x = lab();
    const call = (o: { S?: unknown; columns?: unknown; rule?: unknown }) => correctEndpoints(dOf(f), ROLES2(), (o.rule ?? RULE_W) as BoundRule, null,
      (o.columns ?? x.columns) as Column[], (o.S ?? x.S) as number[], x.H, x.P);
    isType(() => call({ rule: {} }), "forged rule");
    isType(() => call({ rule: PLAN18 }), "a plan");
    for (const bad of [[], [0, 0], [3], [0.5]]) isType(() => call({ S: bad }), `S ${JSON.stringify(bad)}`);
    isType(() => call({ columns: [x.columns[0], x.columns[1], { ...x.columns[2]!, lookup: null }] }), "a malformed last column");
    assert.equal(x.log.length, 0);
  });

  test("inspection copies, bad positions, other entry points and armed routes", () => {
    const x = lab();
    const run = ok(run18(x, RULE_W));
    x.armed.on = true;
    const r = correctionSourceRead(run, 0);
    r.ref.fill(0);
    assert.equal(hex(correctionSourceRead(run, 0).ref), a);
    correctionSourceUses(run, 2).pop();
    correctionSourceMisses(run).push(9);
    correctionSourceContributors(run, 0, 0).pop();
    assert.deepEqual([correctionSourceUses(run, 2), correctionSourceMisses(run), correctionSourceContributors(run, 0, 0).length], [[1, 0], [2, 5, 6], 2]);
    for (const [fn, what] of [
      [() => correctionSourceRead(run, 4), "read"], [() => correctionSourceRead(run, -1), "negative"], [() => correctionSourceRead(run, 0.5), "fraction"],
      [() => correctionSourceReadOf(run, 8), "demand"], [() => correctionSourceContributors(run, 1, 1), "union row"],
      [() => correctionSourceRow(run, 2, 0), "a miss has no row"], [() => correctionSourceUses(run, 4), "read"], [() => correctionSource(run, 5), "decisions row"],
      [() => correctionSourceRead(run, "0" as unknown as number), "text"],
    ] as const) assert.throws(fn, RangeError, what);
    // A 3.31 run has no source state.
    const free = bindTo(plan([[[eq(sel("source"), sel("target")), "ignore"]], "suppress"]));
    const old = ok(correctByRule(dOf(f), ROLES2(), free, null, lab().columns.slice(0, 2)));
    assert.equal(correctionSources(old), null);
    assert.equal(correctionSource(old, 0), null);
    isType(() => correctionSourceRead(old, 0), "a 3.31 run");
    isType(() => correctionSourceRead({} as Correction, 0), "a forged run");
    isType(() => correctionSources(new Proxy(run, {})), "a proxied run");
  });

  test("host exceptions from a source route propagate unchanged; a changed earlier reply and a later route change nothing", () => {
    const x = lab({ vary: (s) => s.R!.pins.set(clean(qPtr(R0, c)), () => { throw boom; }) });
    assert.throws(() => run18(x, RULE_W), (e) => e === boom);
    let kept: { response: Uint8Array | null } | null = null;
    const y = lab();
    const answer = y.columns[0]!.answer!;
    y.columns[0] = { ...y.columns[0]!, answer: (q) => { const r = answer(q); kept = r as { response: Uint8Array | null }; return r; } };
    const pins = y.columns[1]!.pins;
    // Each pin call of R zeroes L's last reply and replaces every entry of the column array the caller passed.
    y.columns[1] = { ...y.columns[1]!, pins: (q) => {
      kept?.response?.fill(0);
      for (let i = 0; i < 3; i += 1) y.columns[i] = untouchable() as unknown as Column;
      return pins(q);
    } };
    const run = ok(correctEndpoints(dOf(f), ROLES2(), RULE_W, null, y.columns, y.S, y.H, y.P));
    assert.deepEqual(outputsOf(run), OUT_W);
    published("Source responses", sourceResponses(run).join(""));
    published("Source unions", Array.from({ length: 4 }, (_, i) => bytesOf(correctionSourceRead(run, i).union)).join(""));
  });

  test("nested and repeated calls on one cumulative meter keep independent state and allowances", () => {
    const meter = new DemandsWork();
    let inner: CorrectionResult | null = null;
    const x = lab();
    const pins = x.columns[1]!.pins;
    x.columns[1] = { ...x.columns[1]!, pins: (q) => {
      if (inner === null && hex(encodeRequest(q)) === clean(qPtr(R0, a))) inner = run18(lab(), RULE_W0, dOf(f), meter);
      return pins(q);
    } };
    const outer = ok(correctEndpoints(dOf(f), ROLES2(), RULE_W, null, x.columns, x.S, x.H, x.P, meter));
    assert.deepEqual(outputsOf(outer), OUT_W);
    assert.deepEqual(outputsOf(ok(inner!)), OUT_W0);
    // Cumulative: 4 + 4 source reads, 5 + 4 uses, 1 + 0 reuse, 5 + 4 judgments; each call its own 48 and 44 demands.
    const cw = meter.correct;
    assert.deepEqual([cw.sourceReads, cw.sourceUses, cw.sourceReuses, cw.judgments, meter.demands, cw.endpointCalls], [8, 9, 1, 9, 92, 2]);
    assert.deepEqual([cw.preparations.preparations, cw.sourceUnions.contributors], [8, 24]);
    // Two runs that each fit a lowered step allowance of 406 on one meter.
    const lim: EndpointLimits = { joint: LIMITS, rule: { ...RULE_LIMITS, steps: 406 }, pairNodes: 65_536 };
    const m2 = new DemandsWork();
    for (let i = 0; i < 2; i += 1) {
      const y = lab();
      assert.equal(runEndpoints(dOf(f), ROLES2(), RULE_W, null, y.columns, y.S, y.H, y.P, m2, null, lim).outcome, "passed");
    }
    assert.equal(m2.correct.rules.expressions.executed, 812);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 4: the evidence-table totals fit and one less stops

describe("limits", () => {
  const go = (lim: { joint?: Partial<typeof LIMITS>; rule?: unknown }, rule = RULE_W) => {
    const x = lab();
    const limits: EndpointLimits = { joint: { ...LIMITS, ...(lim.joint ?? {}) }, rule: lim.rule ?? RULE_LIMITS, pairNodes: 65_536 };
    try {
      return { out: runEndpoints(dOf(f), ROLES2(), rule, null, x.columns, x.S, x.H, x.P, new DemandsWork(), null, limits).outcome, x };
    } catch (e) {
      if (e instanceof ExecutionLimit) return { out: "limit", x };
      throw e;
    }
  };
  for (const [binding, rule, demands, candidates, octets, steps] of [
    ["W", RULE_W, 48, 215, 60_823, 406], ["W0", RULE_W0, 44, 198, 56_063, 332],
  ] as const) {
    test(`expected ${binding} fits each total and stops one short`, () => {
      for (const [joint, n] of [["demands", demands], ["candidates", candidates], ["octets", octets]] as const) {
        assert.equal(go({ joint: { [joint]: n } }, rule).out, "passed", `${joint} ${n}`);
        assert.equal(go({ joint: { [joint]: n - 1 } }, rule).out, "limit", `${joint} ${n - 1}`);
      }
      assert.equal(go({ rule: { ...RULE_LIMITS, steps } }, rule).out, "passed");
      assert.equal(go({ rule: { ...RULE_LIMITS, steps: steps - 1 } }, rule).out, "limit");
    });
  }

  test("at f, 19 demands stop before any endpoint or source pin; 20 allow the whole second batch before the queue needs more", () => {
    const nineteen = go({ joint: { demands: 19 } });
    assert.equal(nineteen.out, "limit");
    assert.deepEqual(pinsAsked(nineteen.x.log), inc(INCOMING20, "f"));
    const twenty = go({ joint: { demands: 20 } });
    assert.equal(twenty.out, "limit");
    assert.deepEqual(pinsAsked(twenty.x.log), [...inc(INCOMING20, "f"), ...end(0, 12), ...src(0, 4)]);
    assert.deepEqual(answersAsked(twenty.x.log), pinsAsked(twenty.x.log));
  });

  test("one fraction allowance across an incoming delivery and a pointers delivery: each fits alone, the two together stop", () => {
    // A reduced Number with 600 octets on each side costs 360,000 units. It occurs in
    // each delivery of c's body and once more in the pointers response. Positions cost one each.
    const x = 1n << BigInt(8 * 599);
    const tt = sha(unhex(bodyHex({ pointers: [["finding", tg.text("t"), null]] })));
    const wide = tg.num(x, x + 1n);
    const body = unhex(bodyHex({ pointers: [["uses", tg.ref(tt), null], ["x", wide, null]] }));
    const cc = sha(body);
    const V: Holdings = { source: "56", rev: "01", boundary: "01", holds: [], signs: {} };
    const s: Store = { pins: new Map(), held: new Map(), answers: new Map() };
    offerFresh(s, qIn(V, "uses", tt), response(RT, POINTER_T, [row(roleKey("uses", tt), pointer(null, 0, cc, "uses", tg.ref(tt)))]), [body]);
    offerFresh(s, qIn(V, "uses", cc), NEG_EMPTY);
    offerFresh(s, qPtr(V, cc), response(REF_KEY_T, POINTER_T, [
      row(refKey(cc), pointer(null, 0, cc, "uses", tg.ref(tt))),
      row(refKey(cc), pointer(null, 1, cc, "x", wide)),
    ]), [body]);
    const columns = [column("V", V, s, [], { on: false })];
    const incoming = new DemandsWork();
    const constant = bindTo(plan([[], "suppress"]));
    ok(correctEndpoints(dOf(tt), rolesOf("uses"), constant, null, columns, [0], [0], [0], incoming));
    assert.equal(incoming.work.fractions, 360_001);
    // Ask the exact same pointers question in isolation, with the same committed answer.
    const pointers = new DemandsWork();
    assert.ok(acquire("strict", "pointers", dOf(cc), "indexed", null, columns, pointers).ok);
    assert.equal(pointers.work.fractions, 720_002);
    assert.ok(incoming.work.fractions + pointers.work.fractions > FRACTION_BUDGET);
    const anyPointer = bindTo(plan([[[Pt(lit(TRUE)), "suppress"]], "suppress"]));
    assert.throws(() => correctEndpoints(dOf(tt), rolesOf("uses"), anyPointer, null, columns, [0], [0], [0]), ExecutionLimit);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 5: one small named case per probed fault (each also guards the behavior in the suite)

const counts = (vary: Vary, rule: BoundRule = RULE_W, D = dOf(f)) => {
  const x = lab({ vary });
  const meter = new DemandsWork();
  const out = reason(run18(x, rule, D, meter));
  return { out, x, cw: meter.correct, meter };
};
const runW = (rule: BoundRule = RULE_W, o: Parameters<typeof lab>[0] = {}) => {
  const x = lab(o);
  const meter = new DemandsWork();
  return { run: ok(run18(x, rule, dOf(f), meter)), x, cw: meter.correct };
};

describe("probes", () => {
  test("probe P01: pointers are asked about the pair's source n, not its target t", () => {
    const { run } = runW();
    assert.deepEqual(sourceQuestions(run).slice(0, 4), [qPtr(L0, a), qPtr(R0, a), qPtr(L0, b), qPtr(R0, b)]);
  });
  test("probe P02: pointers use S, not the proof slot: L then R at f", () => {
    const { run, x } = runW();
    assert.deepEqual([correctionSourceReadOf(run, 0).name, correctionSourceReadOf(run, 1).name], ["L", "R"]);
    assert.deepEqual(pinsAsked(x.log).slice(16, 20), src(0, 4));
  });
  test("probe P03: no pair needs pointers(f), so the seed is never asked", () => {
    const { x, cw } = runW();
    assert.ok(!askedAny(x.log, qPtr(L0, f), qPtr(R0, f)));
    assert.equal(cw.sources.questions, 8);
  });
  test("probe P04: a pointer site hidden behind true still needs its read", () => {
    const rule = bindTo(plan([[[or(lit(TRUE), Pt(U)), "suppress"]], "ignore"]));
    const { cw } = runW(rule);
    assert.deepEqual([cw.sourceReads, cw.judgments], [4, 5]);
  });
  test("probe P05: a visit blocked by matching still asks its source reads", () => {
    const { cw } = counts(withheldLQ);
    assert.deepEqual([cw.sources.questions, cw.blocked, cw.blockedPairs], [4, 1, 2]);
  });
  test("probe P06: all pins of the further batch precede its first answer", () => {
    const { x } = runW();
    const kinds = x.log.filter((y) => y.kind !== "lookup").map((y) => y.kind);
    // At f: 4 incoming pins, 4 answers, then 16 pins (12 endpoint, 4 source), then 16 answers.
    assert.deepEqual(kinds.slice(0, 40), [...Array(4).fill("pins"), ...Array(4).fill("answer"), ...Array(16).fill("pins"), ...Array(16).fill("answer")]);
  });
  test("probe P07: source rows are not filtered by the incoming roles", () => {
    const run = ok(run18(lab(), RULE_W, dOf(f), new DemandsWork(), rolesOf("quotes")));
    assert.deepEqual(correctionSourceRead(run, 0).rows, 4);
    assert.deepEqual(judgedOf(run).find((y) => y.pair === "a>f")!.PX, [0, 1, 3]);
  });
  test("probe P08: the source is the union of pointers answers, not the incoming group", () => {
    const { run } = runW();
    const af = judgedOf(run).find((y) => y.pair === "a>f");
    assert.deepEqual(af?.PO, [2], "position 3 targets Occurrence(f,0) and is absent from the group");
  });
  test("probe P09: source rows keep typed order 0,1,3,2, not authored order", () => {
    const { run } = runW();
    assert.deepEqual(sourcesOf(run)[0]!.positions, [0, 1, 3, 2]);
  });
  test("probe P10: both store copies of each row of a are kept", () => {
    const { run } = runW();
    assert.deepEqual(correctionSourceContributors(run, 0, 2), [{ demand: 0, row: 2 }, { demand: 1, row: 2 }]);
  });
  test("probe P11: a source link names a source demand", () => {
    const { run } = runW();
    assert.deepEqual(correctionSourceContributors(run, 1, 0), [{ demand: 3, row: 0 }]);
    assert.deepEqual(correctionSourceReadOf(run, 3), { read: 1, component: 1, name: "R", rows: 1 });
  });
  test("probe P12: each source read is prepared once and its input shared by both uses of c", () => {
    const { run, cw } = runW();
    assert.equal(cw.preparations.preparations, 4);
    assert.equal(judgmentSource(correctionJudgment(run, 0)!), correctionSourceRead(run, 2).source);
    assert.equal(judgmentSource(correctionJudgment(run, 1)!), correctionSourceRead(run, 2).source);
  });
  test("probe P13: a failed source read is never retried", () => {
    const { x, cw } = counts(withholdPtr("R", "c"));
    noRetry(x.log);
    assert.deepEqual([cw.sources.questions, cw.failedSourceReads, cw.blockedPairs], [6, 1, 2]);
  });
  test("probe P14: each pair has its own judgment on a shared source", () => {
    const { run } = runW();
    assert.deepEqual([judgedOf(run)[0]!.PX, judgedOf(run)[1]!.PX], [[1], [0]]);
  });
  test("probe P15: an ignored pair keeps its source use", () => {
    const run = ok(run18(lab(), RULE_W0));
    assert.deepEqual(correctionSourceUses(run, 0), [0]);
    assert.equal(correctionSource(run, 0), 0);
  });
  test("probe P16: both uses of c are kept", () => {
    const { run, cw } = runW();
    assert.deepEqual(correctionSourceUses(run, 2), [1, 0]);
    assert.deepEqual([cw.sourceUses, cw.sourceReuses], [5, 1]);
  });
  test("probe P17: a pointer-only rule is not blocked by a failed incoming request", () => {
    const { cw } = counts(withheldLQ, ONLY_PX);
    assert.deepEqual([cw.blocked, cw.blockedPairs, cw.judgments], [0, 0, 5]);
  });
  test("probe P18: a failed source read blocks its pair instead of reading as empty", () => {
    const { cw } = counts(withholdPtr("L", "a"));
    // a → f blocked; b → f, c → b and d → c judged; a is never visited, so c → a is never witnessed.
    assert.deepEqual([cw.blockedPairs, cw.judgments, cw.failedSourceReads], [1, 3, 1]);
  });
  test("probe P19: a committed omission does not block the pair", () => {
    const { out, cw, x } = counts(omitPtr("L", "a", [0, 1, 2]));
    assert.deepEqual([out, cw.blockedPairs, cw.judgments, visitedAt(x.log, "a")], ["incomplete", 0, 5, true]);
  });
  test("probe P20: accepted candidates at a failed source request enter the comparison", () => {
    const notes: Vary = (s) => {
      const x = pointersAt(L0, "a");
      offer(s.L!, qPtr(L0, a), stipulated(qPtr(L0, a), x.resp), null, [...x.bodies, NOTE1, NOTE2]);
    };
    assert.equal(symbolic(lab({ vary: notes }), RULE_W), "identity-conflict");
  });
  test("probe P21: the joint row check covers source demands", () => {
    assert.equal(counts(omitPtr("L", "c", [])).out, "incomplete");
  });
  test("probe P22: source reads share the one demand allowance", () => {
    const x = lab();
    const limits: EndpointLimits = { joint: { ...LIMITS, demands: 47 }, rule: RULE_LIMITS, pairNodes: 65_536 };
    assert.throws(() => runEndpoints(dOf(f), ROLES2(), RULE_W, null, x.columns, x.S, x.H, x.P, new DemandsWork(), null, limits), ExecutionLimit);
  });
  test("probe P23: one step allowance spans all pairs", () => {
    const x = lab();
    const limits: EndpointLimits = { joint: LIMITS, rule: { ...RULE_LIMITS, steps: 405 }, pairNodes: 65_536 };
    assert.throws(() => runEndpoints(dOf(f), ROLES2(), RULE_W, null, x.columns, x.S, x.H, x.P, new DemandsWork(), null, limits), ExecutionLimit);
  });
});
