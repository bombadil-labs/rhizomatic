// Slice 3.31 (docs/alg2/3-31-follow.md): which answers let the reader follow a correction? One
// authorized correct with a bound 3.30 rule at every depth (spec/alg2/08-discovery.md §§3–7, 04 §4,
// 10 §2, 11 §4; discovery §§5, 7–8 and 10–13, coverage §§6–12, handoff §§1–4).
//
// Every request, body, typed response, receipt, observation, proof and expected Set below is built
// by the hand encoder and signer of ./hand.ts, or transcribed from the withdrawal file by hand. Each
// published §13 length and hash is checked against hand bytes before any witness call. Visit
// orders, demand numbers, links, misses, winners, witness lists, decisions rows, causes rows and
// every count of tests, sites, predicate runs, hits, executed occurrences, comparison components and
// arithmetic units are derived by hand in the comments beside each check, from the §12 and §13
// tables and chapter 08 §§3–6. Each callback is keyed: it accepts exactly the listed inputs, throws
// on anything else, records its route and exact argument, and stops any faulty traversal by a
// finite guard.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Column, StrictAnswer } from "../src/acquire.ts";
import type { Lookup, RosterEntry } from "../src/coverage.ts";
import {
  correct, correctByRule, correctionDemand, correctionDemandOf, correctionJudgment, correctionMisses, correctionOccurrences,
  correctionRow, correctionStanding, correctionVisit, inspectCorrection, isCorrection, type Correction, type CorrectionResult,
  type Fallback,
} from "../src/correct.ts";
import { demandAt, demandCount, DemandsWork } from "../src/demands.ts";
import { runFollow } from "../src/internal/decisions.ts";
import { LIMITS } from "../src/internal/totals.ts";
import { encodeRequest, isRequest } from "../src/request.ts";
import { inspectResponse, rowEvidence } from "../src/response.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { inspectStanding, standingDecision, standingTarget } from "../src/standing.ts";
import {
  incomingPointer, RuleWork, startRule,
  bindRule, checkOperation, checkRule, encodeValue, inspectJudgment, inspectRule, inspectValue, judgmentEntry, judgmentPair,
  judgmentRule, judgmentSite, makeValue, ruleParameter, RULE_LIMITS, runOperation, ValueWork,
  type BoundRule, type CheckedRule, type ParameterDeclaration, type RuleJudgment, type RuleLimits, type Value, type ValueInput,
  type ValueType,
} from "../src/value.ts";
import {
  ar, author, bodyHex, bs, clean, COVERAGE, hex, INCOMING_T, J, K, M, m, ma, mb, N, n, OBSERVATION, observation, pointer,
  POINTER_T, qHex, rec, receipt, response, row, sha, tg, tx, unhex, withdrawalEvidence, wrap, type BodySpec,
} from "./hand.ts";

// ---------------------------------------------------------------------------------------------
// Hand encodings (05 §§1–3)

const HEAD = "85" + tx("rhizomatic.value") + "02" + tx("preview.1");
const setT = (t: string) => ar("0d", t);
const SURVIVORS_T = setT(rec(["ref", "06"]));
const CAUSES_T = setT(rec(["disputes", setT("06")], ["suppressors", setT("06")], ["target", "06"]));
const DECISIONS_T = setT(rec(["disposition", "02"], ["effective", "00"], ["source", "06"], ["target", "06"]));
const survivorsHex = (refs: string[]) => clean(HEAD + SURVIVORS_T + ar(...refs.map((r) => ar(bs(r)))));
/** [target, suppressors, disputes] in row order. */
const causesHex = (rows: [string, string[], string[]][]) =>
  clean(HEAD + CAUSES_T + ar(...rows.map(([t, s, d]) => ar(ar(...d.map(bs)), ar(...s.map(bs)), bs(t)))));
/** [source, target, disposition, effective] in row order. */
const decisionsHex = (rows: [string, string, Fallback, boolean][]) =>
  clean(HEAD + DECISIONS_T + ar(...rows.map(([s, t, d, e]) => ar(tx(d), e ? "f5" : "f4", bs(s), bs(t)))));
const bytesOf = (v: Value) => hex(encodeValue(v).bytes);

/** The published lengths and digests of discovery §§8 and 13 that these cases reach. */
const PUBLISHED: Record<string, [number, string]> = {
  "Questions": [2_220, "ea2141d44dfd02de0d5ca93c5a1727f1022132e8f5d39f016e114fb54b14cde2"],
  "Pins": [640, "40d10d352b6ecf83da77b320838e411cfc2840557c88dad594a572df4c3a5f18"],
  "Responses": [3_526, "0913b521e5b1e86748a789a13268d39e7befb04a338749ff68ad658bec6ebf39"],
  "quotes Questions": [1_776, "ac3a3cf74725baa44c6bb010191f208be5172e356331d6854ce7844fd34c3fa4"],
  "quotes Pins": [512, "a13ef02520799191e703ecb90b213eb4d7d6a3142cda446a415e74be98c17745"],
  "quotes Responses": [2_947, "78907941ad4905489546ab83b692fc97e950c14c6693ff50671413cb31356a80"],
  "Survivors": [41, "9e33819608f6e29b2504c5bb86cc5da9daac19758760cab103b1aff04c7bec6b"],
  "uses Causes": [360, "755683abc5991a625ae878171b7d8009da36897bd823b9170b59cecdf03506e4"],
  "uses Decisions": [473, "f9002b8b08055f4f22216ac3f97945cdd8251a2a3c070a4c5642997d75528fc4"],
  "quotes Causes": [289, "06cb4fb103287805a4f74c23de995fc8d7a57168a42715312f649e511bda0509"],
  "quotes Decisions": [393, "2a697a2f52eded3a77f609d75fb85cc9070c22d7f67184dc903b9127b6f98fee"],
};
function published(name: string, h: string): string {
  const [octets, digest] = PUBLISHED[name]!;
  const x = clean(h);
  assert.equal(x.length / 2, octets, `${name}: published length`);
  assert.equal(sha(x), digest, `${name}: published digest`);
  return x;
}

const RT = INCOMING_T.rt;
const roleKey = (role: string, t: string) => ar(tx(role), tg.ref(t));
const neg = (t: string) => roleKey("negates", t);
const NEG_EMPTY = response(RT, POINTER_T, []);

/** Handoff §4: K's receipt [q, qual, digest] and J's observation [q, K, token, [Z]]; the pin is the observation's Ref. */
function stipulated(q: string, resp: string | null, token = "01", qual = "01") {
  const z = wrap(K, COVERAGE, receipt(q, qual, resp === null ? null : sha(resp)));
  const o = wrap(J, OBSERVATION, observation(q, K, token, [sha(z)]));
  return { z, o, pin: sha(o) };
}

// ---------------------------------------------------------------------------------------------
// Keyed routes

/** The finite callback guard: no small test here makes more than this many calls. */
const GUARD = 400;

type Held = { readonly bodies: readonly Uint8Array[]; readonly proofs: readonly Uint8Array[] } | null;
interface Store {
  readonly pins: Map<string, () => unknown>;
  readonly held: Map<string, () => Held>;
  readonly answers: Map<string, () => unknown>;
}
const store = (): Store => ({ pins: new Map(), held: new Map(), answers: new Map() });
interface Call { readonly route: string; readonly kind: "pins" | "lookup" | "answer"; readonly arg: string }

function plain(self: unknown, args: unknown[]): void {
  assert.equal(self, undefined, "called with a receiver");
  assert.equal(args.length, 1, "exactly one argument");
}

interface Coords {
  readonly source: Uint8Array;
  readonly revision: Uint8Array;
  readonly boundary: Uint8Array;
  readonly cutoffs: readonly (readonly [number, bigint, boolean])[];
}
const coords = (source: string, revision: string): Coords =>
  ({ source: unhex(source), revision: unhex(revision), boundary: unhex("01"), cutoffs: [] });

/** A column whose three functions accept only the inputs listed in its store; `armed.on` makes every call throw. */
function column(name: string, c: Coords, s: Store, log: Call[], armed: { on: boolean } = { on: false }, guard = GUARD): Column {
  const check = () => {
    if (armed.on) throw new Error("a callback ran during inspection");
    if (log.length >= guard) throw new Error("the callback guard stopped a traversal");
  };
  return {
    name, ...c,
    pins: function (this: unknown, ...args: unknown[]) {
      plain(this, args);
      check();
      const q = args[0];
      assert.ok(isRequest(q), "a checked Request");
      const k = hex(encodeRequest(q));
      log.push({ route: name, kind: "pins", arg: k });
      const f = s.pins.get(k);
      if (f === undefined) throw new Error(`unlisted q at ${name}'s pins`);
      return f() as readonly RosterEntry[];
    },
    lookup: function (this: unknown, ...args: unknown[]) {
      plain(this, args);
      check();
      const ref = args[0];
      assert.ok(ref instanceof Uint8Array && ref.length === 32 && ref.byteOffset === 0 && ref.buffer.byteLength === 32);
      const k = hex(ref);
      ref.fill(0);
      log.push({ route: name, kind: "lookup", arg: k });
      const f = s.held.get(k);
      if (f === undefined) throw new Error(`unlisted Ref at ${name}'s lookup`);
      const h = f();
      return h === null ? null : { bodies: h.bodies, proofs: h.proofs };
    } as Lookup,
    answer: function (this: unknown, ...args: unknown[]) {
      plain(this, args);
      check();
      const q = args[0];
      assert.ok(isRequest(q));
      const k = hex(encodeRequest(q));
      log.push({ route: name, kind: "answer", arg: k });
      const f = s.answers.get(k);
      if (f === undefined) throw new Error(`unlisted q at ${name}'s answers`);
      return f() as StrictAnswer;
    },
  };
}

const pinOf = (issuer: string, observer: string, obs: string | null): RosterEntry =>
  ({ issuer: unhex(issuer), pin: obs === null ? null : { observer: unhex(observer), observation: unhex(obs) } });

/** List q's evidence in a store: the pin, both bodies with their proofs and the strict answer. */
function offer(s: Store, q: string, ev: { o: Uint8Array; z: Uint8Array; pin: string }, resp: string | null, candidates: Uint8Array[] = [],
  proofs: { o?: Uint8Array[]; z?: Uint8Array[] } = {}) {
  s.pins.set(clean(q), () => [pinOf(K, J, ev.pin)]);
  s.held.set(sha(ev.o), () => ({ bodies: [ev.o], proofs: proofs.o ?? [author(ev.o)] }));
  s.held.set(sha(ev.z), () => ({ bodies: [ev.z], proofs: proofs.z ?? [author(ev.z)] }));
  s.answers.set(clean(q), () => ({ response: resp === null ? null : unhex(resp), candidates }));
}
const offerFresh = (s: Store, q: string, resp: string, candidates: Uint8Array[] = [], token = "01", qual = "01") =>
  offer(s, q, stipulated(q, resp, token, qual), resp, candidates);
/** The delivered octets of one offered demand: q, both evidence bodies, their proofs, the response and candidates. */
const delivered = (q: string, resp: string, candidates: readonly Uint8Array[] = []) => {
  const st = stipulated(q, resp);
  return unhex(q).length + st.o.length + author(st.o).length + st.z.length + author(st.z).length + unhex(resp).length +
    candidates.reduce((x, c) => x + c.length, 0);
};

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
const calls = (log: Call[], kind: Call["kind"]) => log.filter((c) => c.kind === kind);
const askedAt = (log: Call[], ...qs: string[]) => log.some((x) => qs.map(clean).includes(x.arg));

function ok(r: CorrectionResult): Correction {
  assert.ok(r.ok, `expected a correction, got ${r.ok ? "" : r.reason}`);
  assert.ok(isCorrection(r.run));
  return r.run;
}
const reason = (r: CorrectionResult) => (r.ok ? "passed" : r.reason);

// ---------------------------------------------------------------------------------------------
// Rules (11 §4 syntax as checked by 3.30)

type X = unknown[];
const make = (type: ValueType, input: unknown): Value => {
  const r = makeValue(type, input as ValueInput, new ValueWork());
  assert.ok(r.ok, "fixture value");
  return r.value;
};
const text: ValueType = { kind: "text" };
const lit = (v: Value): X => ["literal", v];
const ROW: X = ["row"];
const param = (name: string): X => ["param", name];
const field = (e: unknown, s: string): X => ["field", e, s];
const eq = (e: unknown, f: unknown): X => ["eq", e, f];
const and = (e: unknown, f: unknown): X => ["and", e, f];
const or = (e: unknown, f: unknown): X => ["or", e, f];
const ifThen = (c: unknown, x: unknown, y: unknown): X => ["if", c, x, y];
const add = (e: unknown, f: unknown): X => ["add", e, f];
const MATCH = (predicate: unknown): X => ["matching", predicate];
const TRUE = make({ kind: "bool" }, { kind: "bool", value: true });
const FALSE = make({ kind: "bool" }, { kind: "bool", value: false });
const txt = (s: string) => make(text, { kind: "text", value: s });
const num = (z: number) => make({ kind: "number" }, { kind: "number", numerator: BigInt(z), denominator: 1n });
const refV = (h: string) => make({ kind: "ref" }, { kind: "ref", address: unhex(h) });
const optText = (s: string | null) => make({ kind: "option", of: text }, s === null ? { kind: "none" } : { kind: "some", value: { kind: "text", value: s } });
const P = field(ROW, "p");
const U = eq(field(P, "role"), param("wanted"));
const C = eq(field(P, "context"), lit(optText("c")));
const Q = eq(field(P, "role"), lit(txt("quotes")));
const WANTED: ParameterDeclaration = ["wanted", "value", text];

function plan(rule: unknown, params: readonly ParameterDeclaration[] = []): CheckedRule {
  const r = checkRule(rule, params);
  assert.ok(r.ok, "the rule checks");
  return r.plan;
}
function bind(p: CheckedRule, wanted: string | null = null): BoundRule {
  const r = bindRule(p, wanted === null ? [] : [["wanted", txt(wanted)]]);
  assert.ok(r.ok, "the rule binds");
  return r.rule;
}
/** A rule with no parameters, bound at once. */
const rule0 = (tests: [unknown, Fallback][], fallback: Fallback) => bind(plan([tests, fallback]));

// ---------------------------------------------------------------------------------------------
// §8's two roles and two paths, D = {f}

/** One body spec per letter; a's position 0 optionally carries context Some("c"). */
function twoBodies(contextAt0: boolean) {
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
type Graph = ReturnType<typeof twoBodies>;
const ORIGINAL = twoBodies(false);
const VARIANT = twoBodies(true);
const { f, a, b, c, d } = ORIGINAL.refs as { f: string; a: string; b: string; c: string; d: string };
const nameIn = (G: Graph) => (h: string) => Object.entries(G.refs).find(([, v]) => v === h)?.[0] ?? h;
const twoName = nameIn(ORIGINAL);
const HOLDS: Record<"L" | "R", string[]> = { L: ["a", "c"], R: ["a", "b", "d"] };
const qLR = (comp: "L" | "R", role: string, t: string) => qHex(comp === "L" ? "4c" : "52", "01", "01", null, "incoming", RT, roleKey(role, t));

/**
 * The response of one component at (role, Ref(t)), by 04 §2: every pointer of a held body with that
 * role and that tagged target, in Pointer order (context None first, then context Text, then
 * position, then Ref), with each supporting body once in order of first use.
 */
function answerAt(G: Graph, comp: "L" | "R", role: string, t: string, omit: string[] = []) {
  const hits: { ref: string; pos: number; ctx: string | null; body: Uint8Array }[] = [];
  for (const k of HOLDS[comp]) {
    if (omit.includes(k)) continue;
    G.specs[k]!.pointers.forEach(([r, tgt, ctx], pos) => {
      if (r === role && clean(tgt) === clean(tg.ref(t))) hits.push({ ref: G.refs[k]!, pos, ctx, body: G.bytes[k]! });
    });
  }
  hits.sort((x, y) => (x.ctx === null) !== (y.ctx === null) ? (x.ctx === null ? -1 : 1)
    : (x.ctx ?? "") !== (y.ctx ?? "") ? ((x.ctx ?? "") < (y.ctx ?? "") ? -1 : 1) : x.pos - y.pos || (x.ref < y.ref ? -1 : 1));
  const bodies: Uint8Array[] = [];
  for (const h of hits) if (!bodies.includes(h.body)) bodies.push(h.body);
  return { resp: response(RT, POINTER_T, hits.map((h) => row(roleKey(role, t), pointer(h.ctx, h.pos, h.ref, role, tg.ref(t))))), bodies };
}
/** The twenty demands of §8 in its numbering: visit f,a,b,c,d; quotes then uses; L then R. */
const twenty = (G: Graph) => ["f", "a", "b", "c", "d"].flatMap((v) => ["quotes", "uses"].flatMap((role) =>
  (["L", "R"] as const).map((comp) => ({ comp, role, t: G.refs[v]!, ...answerAt(G, comp, role, G.refs[v]!) }))));
/** The sixteen demands under "quotes": the four at a removed. */
const sixteen = (G: Graph) => twenty(G).filter((x) => x.t !== G.refs.a);

type Stores = { L: Store; R: Store };
function twoPaths(G: Graph = ORIGINAL, order: "LR" | "RL" = "LR", vary: (s: Stores) => void = () => {}, armed = { on: false }) {
  const log: Call[] = [];
  const S = { L: store(), R: store() };
  for (const x of twenty(G)) offerFresh(S[x.comp], qLR(x.comp, x.role, x.t), x.resp, x.bodies);
  vary(S);
  const L = column("L", coords("4c", "01"), S.L, log, armed);
  const R = column("R", coords("52", "01"), S.R, log, armed);
  return { log, S, slot: order === "LR" ? [L, R] : [R, L] };
}
const ROLES2 = () => rolesOf("quotes", "uses");

/** §12's five ordered tests: test 4 shares one syntax array at both sites. Fallback dispute. */
const MU = MATCH(U);
const RULE13 = [
  [
    [MATCH(and(U, C)), "ignore"],
    [and(MATCH(U), MATCH(C)), "dispute"],
    [or(lit(TRUE), MATCH(Q)), "suppress"],
    [ifThen(lit(FALSE), MATCH(U), eq(field(ROW, "source"), lit(refV(a)))), "ignore"],
    [or(MU, MU), "suppress"],
  ],
  "dispute",
];
/** One plan, reused under both bindings. */
const PLAN13 = plan(RULE13, [WANTED]);
const USES = bind(PLAN13, "uses");
const QUOTES = bind(PLAN13, "quotes");

/** The authored position and role of a judgment's group entry, read back from its Pointer. */
function entryOf(j: RuleJudgment, i: number): { position: number; role: string; context: string | null } {
  const fields = new Map(inspectValue(judgmentEntry(j, i)).value as readonly (readonly [string, ValueInput])[]);
  const ctx = fields.get("context") as { kind: "none" } | { kind: "some"; value: { value: string } };
  return {
    position: Number((fields.get("position") as { numerator: bigint }).numerator),
    role: (fields.get("role") as { value: string }).value,
    context: ctx.kind === "none" ? null : ctx.value.value,
  };
}
/** Winner, selected disposition, test Bools and every site's witnesses of one judgment. */
function judged(j: RuleJudgment) {
  const fl = inspectJudgment(j);
  const per = inspectRule(judgmentRule(j).plan).sites;
  return {
    winner: fl.winner, disposition: fl.disposition, tests: fl.tests,
    sites: per.map((count, t) => Array.from({ length: count }, (_, s) => judgmentSite(j, t, s).witnesses)),
    positions: Array.from({ length: fl.entries }, (_, i) => entryOf(j, i).position),
  };
}

/**
 * Everything a reader recovers by direct access: visits, misses, the three relations and, per
 * decisions row, its pair, disposition, effect, source row, occurrences with their links and the
 * winner of its judgment.
 */
function trace(run: Correction, name: (h: string) => string) {
  const fl = inspectCorrection(run);
  const st = inspectStanding(fl.standing);
  return {
    visits: Array.from({ length: fl.visits }, (_, i) => name(hex(correctionVisit(run, i)))),
    misses: correctionMisses(run),
    survivors: bytesOf(st.survivors),
    causes: bytesOf(st.causes),
    decisions: bytesOf(st.decisions),
    rows: Array.from({ length: fl.pairs }, (_, k) => {
      const dd = standingDecision(fl.standing, k);
      const j = correctionJudgment(run, k);
      return [`${name(hex(dd.source))}>${name(hex(dd.target))}`, dd.disposition, dd.effective, dd.sourceRow,
        correctionOccurrences(run, k).map((o) => [o.position, o.links.map((l) => [l.demand, l.row])]),
        j === null ? "constant" : inspectJudgment(j).winner];
    }),
  };
}

/** The Pointer bytes of the actual row at a local position of a strict demand's own response. */
function rowPointer(e: ReturnType<typeof demandAt>, j: number): string {
  assert.ok(e.mode === "strict");
  const rows = inspectValue(inspectResponse(e.response).value).value as readonly (readonly (readonly [string, ValueInput])[])[];
  const value = rows[j]!.find(([k]) => k === "value")![1];
  const type = (inspectValue(inspectResponse(e.response).value).type as unknown as { of: { fields: [string, ValueType][] } }).of.fields[1]![1];
  return bytesOf(make(type, value));
}

/**
 * Both directions of every link, by direct access only. From every decisions row each occurrence
 * and link leads to a demand at its target whose row holds that source and authored position, and
 * back through correctionRow. The judgment's group entry at the same index is the very Pointer of
 * each of those rows, and its pair is the decisions row's pair. From every local row of every
 * demand the reverse link leads to a decisions row whose occurrence lists it. Counts every link.
 */
function checkLinks(run: Correction): number {
  const fl = inspectCorrection(run);
  let checked = 0;
  for (let k = 0; k < fl.pairs; k += 1) {
    const dd = standingDecision(fl.standing, k);
    const j = correctionJudgment(run, k);
    if (j !== null) {
      const pair = new Map(inspectValue(judgmentPair(j)).value as readonly (readonly [string, { address: Uint8Array }])[]);
      assert.deepEqual([hex(pair.get("source")!.address), hex(pair.get("target")!.address)], [hex(dd.source), hex(dd.target)]);
      assert.equal(inspectJudgment(j).disposition, dd.disposition, "the selected disposition is the decision");
      assert.equal(inspectJudgment(j).entries, correctionOccurrences(run, k).length);
    }
    correctionOccurrences(run, k).forEach((o, x) => {
      if (j !== null) assert.equal(entryOf(j, x).position, o.position, "the same group index identifies the same Pointer");
      let last = -1;
      for (const l of o.links) {
        assert.ok(l.demand > last, "links in demand order");
        last = l.demand;
        const e = demandAt(fl.demands, l.demand);
        assert.ok(e.mode === "strict");
        const ev = rowEvidence(e.response, l.row);
        assert.deepEqual([hex(ev.ref), ev.position], [hex(dd.source), o.position], "the row holds the source at the position");
        if (j !== null) assert.equal(bytesOf(judgmentEntry(j, x)), rowPointer(e, l.row), "the judged Pointer is the received one");
        const at = correctionDemandOf(run, l.demand);
        assert.equal(hex(correctionVisit(run, at.visit)), hex(dd.target), "the demand asks at the target");
        assert.equal(correctionDemand(run, at.visit, at.role, at.component).demand, l.demand);
        assert.deepEqual(correctionRow(run, l.demand, l.row), { decision: k, occurrence: x, position: o.position });
        checked += 1;
      }
    });
  }
  let rows = 0;
  for (let p = 0; p < demandCount(fl.demands); p += 1) {
    const at = correctionDemandOf(run, p);
    for (let jj = 0; jj < at.rows; jj += 1) {
      const back = correctionRow(run, p, jj);
      const o = correctionOccurrences(run, back.decision)[back.occurrence]!;
      assert.ok(o.links.some((l) => l.demand === p && l.row === jj), "the reverse link is listed");
      rows += 1;
    }
  }
  assert.equal(rows, fl.links);
  assert.equal(checked, fl.links);
  return checked;
}

/** The q of every demand in demand order. */
const questionsOf = (run: Correction) => {
  const dd = inspectCorrection(run).demands;
  return Array.from({ length: demandCount(dd) }, (_, p) => hex(encodeRequest(demandAt(dd, p).request)));
};
/** The run's response bytes in demand order. */
const responsesOf = (run: Correction) => {
  const dd = inspectCorrection(run).demands;
  return Array.from({ length: demandCount(dd) }, (_, p) => {
    const e = demandAt(dd, p);
    assert.ok(e.mode === "strict");
    return hex(inspectResponse(e.response).bytes);
  });
};

// ---------------------------------------------------------------------------------------------
// Evidence 1: §13 "The same loss with different evidence", derived by hand

// The occurrences of §11 in §8's numbering. Under "quotes" the visit at a is gone, so c → b and
// d → c move to (6,0) and (11,0): visit b holds demands 4–7 (L uses is 6), visit c 8–11 (R uses is 11).
const OCC = {
  af: [[0, [[2, 0], [3, 0]]], [1, [[2, 1], [3, 1]]], [2, [[0, 0], [1, 1]]]],
  bf: [[0, [[1, 0]]]],
  ca: [[0, [[6, 0]]]],
  cb: [[1, [[10, 0]]]],
  dc: [[0, [[15, 0]]]],
  cbQ: [[1, [[6, 0]]]],
  dcQ: [[0, [[11, 0]]]],
};
// Decisions under "uses" by 08 §6: Text disposition first (dispute < suppress), then effect, source, target.
// a → f disputes (0); c's two suppressions are ineffective, b (57…) before a (6f…) as targets (1, 2);
// then b → f (3) and d → c (4) by source. Causes rows by disputes, suppressors, target: b, d, a with
// none; c {d}; f with disputes {a} and suppressors {b}.
const USES13 = {
  survivors: survivorsHex([]),
  causes: causesHex([[b, [], []], [d, [], []], [a, [], []], [c, [d], []], [f, [b], [a]]]),
  decisions: decisionsHex([[a, f, "dispute", true], [c, b, "suppress", false], [c, a, "suppress", false], [b, f, "suppress", true], [d, c, "suppress", true]]),
};
// Under "quotes": a → f is ignored (0) and a is never reached; c → b ineffective (1); b → f (2), d → c (3).
// Causes rows: b, d with none; f {b} before c {d} since b precedes d.
const QUOTES13 = {
  survivors: survivorsHex([]),
  causes: causesHex([[b, [], []], [d, [], []], [f, [b], []], [c, [d], []]]),
  decisions: decisionsHex([[a, f, "ignore", false], [c, b, "suppress", false], [b, f, "suppress", true], [d, c, "suppress", true]]),
};
const missesOf = (rows: number[], count: number) => Array.from({ length: count }, (_, p) => p).filter((p) => !rows.includes(p));
// Under "uses" twenty demands with rows at 0,1,2,3,6,10,15; under "quotes" sixteen with rows at 0,1,2,3,6,11.
const USES_MISSES = missesOf([0, 1, 2, 3, 6, 10, 15], 20);
const QUOTES_MISSES = missesOf([0, 1, 2, 3, 6, 11], 16);

// The witnesses by §12. Under "uses" a uses entry passes U and fails C; the quotes entry with Some("c")
// fails U and passes C and Q. Test 3 takes its else arm: source = a.
const W = {
  usesAF: { winner: 1, disposition: "dispute", tests: [false, true, true, true, true], sites: [[[]], [[0, 1], [2]], [[2]], [[0, 1]], [[0, 1], [0, 1]]], positions: [0, 1, 2] },
  usesBF: { winner: 2, disposition: "suppress", tests: [false, false, true, false, false], sites: [[[]], [[], []], [[0]], [[]], [[], []]], positions: [0] },
  usesC: (pos: number) => ({ winner: 2, disposition: "suppress", tests: [false, false, true, false, true], sites: [[[]], [[0], []], [[]], [[0]], [[0], [0]]], positions: [pos] }),
  quotesAF: { winner: 0, disposition: "ignore", tests: [true, true, true, true, true], sites: [[[2]], [[2], [2]], [[2]], [[2]], [[2], [2]]], positions: [0, 1, 2] },
  quotesBF: { winner: 2, disposition: "suppress", tests: [false, false, true, false, true], sites: [[[]], [[0], []], [[0]], [[0]], [[0], [0]]], positions: [0] },
  quotesC: (pos: number) => ({ winner: 2, disposition: "suppress", tests: [false, false, true, false, false], sites: [[[]], [[], []], [[]], [[]], [[], []]], positions: [pos] }),
};

describe("§13 the same loss with different evidence: bytes by hand, before any witness call", () => {
  test("questions, pins and responses of both runs and the three relations of each", () => {
    assert.ok(f < b && b < d && d < a && a < c, "f, b, d, a, c in Ref order");
    const t = twenty(ORIGINAL);
    published("Questions", t.map((x) => qLR(x.comp, x.role, x.t)).join(""));
    published("Pins", t.map((x) => stipulated(qLR(x.comp, x.role, x.t), x.resp).pin).join(""));
    published("Responses", t.map((x) => x.resp).join(""));
    const s = sixteen(ORIGINAL);
    assert.equal(s.length, 16);
    published("quotes Questions", s.map((x) => qLR(x.comp, x.role, x.t)).join(""));
    published("quotes Pins", s.map((x) => stipulated(qLR(x.comp, x.role, x.t), x.resp).pin).join(""));
    published("quotes Responses", s.map((x) => x.resp).join(""));
    assert.deepEqual(s.map((x, p) => (x.resp === NEG_EMPTY ? -1 : p)).filter((p) => p >= 0), [0, 1, 2, 3, 6, 11]);
    published("Survivors", USES13.survivors);
    published("uses Causes", USES13.causes);
    published("uses Decisions", USES13.decisions);
    published("quotes Causes", QUOTES13.causes);
    published("quotes Decisions", QUOTES13.decisions);
    // Delivered octets: 25,178 for all twenty, 20,418 for the sixteen.
    assert.equal(t.reduce((x, y) => x + delivered(qLR(y.comp, y.role, y.t), y.resp, y.bodies), 0), 25_178);
    assert.equal(s.reduce((x, y) => x + delivered(qLR(y.comp, y.role, y.t), y.resp, y.bodies), 0), 20_418);
  });

  test("the plan: five tests and seven sites, read once, and one plan for both bindings", () => {
    assert.deepEqual(inspectRule(PLAN13).sites, [1, 2, 1, 1, 2]);
    assert.equal(USES.plan, PLAN13);
    assert.equal(QUOTES.plan, PLAN13);
    assert.deepEqual(inspectValue(ruleParameter(USES, 0)).value, { kind: "text", value: "uses" });
  });
});

describe("§13 the same loss with different evidence", () => {
  test("uses: visits f,a,b,c,d; twenty demands, ten rows, seven positions, five pairs; 347 steps; every judgment and link", () => {
    const armed = { on: false };
    const w = twoPaths(ORIGINAL, "LR", () => {}, armed);
    const meter = new DemandsWork();
    const run = ok(correctByRule(dOf(f), ROLES2(), USES, null, w.slot, meter));
    armed.on = true;
    // Source rows: causes b 0, d 1, a 2, c 3, f 4.
    assert.deepEqual(trace(run, twoName), {
      visits: ["f", "a", "b", "c", "d"], misses: USES_MISSES, ...USES13,
      rows: [["a>f", "dispute", true, 2, OCC.af, 1], ["c>b", "suppress", false, 3, OCC.cb, 2], ["c>a", "suppress", false, 3, OCC.ca, 2],
        ["b>f", "suppress", true, 0, OCC.bf, 2], ["d>c", "suppress", true, 1, OCC.dc, 2]],
    });
    assert.equal(USES_MISSES.length, 13);
    const J = (k: number) => judged(correctionJudgment(run, k)!);
    assert.deepEqual([J(0), J(1), J(2), J(3), J(4)], [W.usesAF, W.usesC(1), W.usesC(0), W.usesBF, W.usesC(0)]);
    // Under "uses" test 1's second form has witness 2: position 2, links (0,0) and (1,1).
    assert.deepEqual(correctionOccurrences(run, 0)[judgmentSite(correctionJudgment(run, 0)!, 1, 1).witnesses[0]!], { position: 2, links: [{ demand: 0, row: 0 }, { demand: 1, row: 1 }] });
    // c → b: witness index 0 leads to authored position 1.
    assert.equal(correctionOccurrences(run, 1)[judgmentSite(correctionJudgment(run, 1)!, 1, 0).witnesses[0]!]!.position, 1);
    // The causes row of f leads to decisions 0 and 3; suppressor b by row 3, dispute a by row 0.
    const st = inspectCorrection(run).standing;
    assert.deepEqual([standingTarget(st, 4).decisions, standingTarget(st, 4).suppressors, standingTarget(st, 4).disputes], [[0, 3], [3], [0]]);
    assert.equal(questionsOf(run).join(""), published("Questions", questionsOf(run).join("")));
    assert.equal(responsesOf(run).join(""), published("Responses", responsesOf(run).join("")));
    assert.deepEqual([meter.octets, meter.demands], [25_178, 20]);
    const cw = meter.correct;
    // Tests 5 × 5; sites 7 × 5; predicate runs 7 × 3 + 7 × 4 = 49; hits 10 + 1 + 4 × 3 = 23.
    // Steps: a → f 132 (3.30); b → f 50; each uses pair with one entry 12 + 13 + 7 + 11 + 12 = 55. 132 + 50 + 165 = 347.
    assert.deepEqual([cw.judgments, cw.blocked, cw.ruleCalls, cw.rules.entries, cw.rules.tests, cw.rules.sites, cw.rules.predicateRuns, cw.rules.hits, cw.rules.expressions.executed],
      [5, 0, 1, 7, 25, 35, 49, 23, 347]);
    assert.deepEqual([cw.traversal.visits, cw.traversal.received, cw.pairs, cw.followed, cw.occurrences, cw.links, cw.joined], [5, 10, 5, 5, 7, 10, 5]);
    assert.deepEqual([cw.standing.calls, cw.traversal.rowChecks], [1, 1]);
    // No checking work during a call: the plan was checked once.
    assert.equal(cw.rules.expressions.checked, 0);
    assert.equal(checkLinks(run), 10);
    assert.equal(inspectCorrection(run).rule, USES);
    assert.equal(inspectCorrection(run).fallback, "dispute");
    // Retained: 3.29's counts plus the rule and five judgments.
    assert.equal(cw.retained, 5 + 2 + 20 + 13 + 21 + 16 + 22 + 30 + 1 + 5);
  });

  test("quotes: visits f,b,c,d; sixteen demands, nine rows, six positions, four pairs; 282 steps; the ignored decision keeps its group", () => {
    const armed = { on: false };
    const w = twoPaths(ORIGINAL, "LR", () => {}, armed);
    const meter = new DemandsWork();
    const run = ok(correctByRule(dOf(f), ROLES2(), QUOTES, null, w.slot, meter));
    armed.on = true;
    assert.deepEqual(trace(run, twoName), {
      visits: ["f", "b", "c", "d"], misses: QUOTES_MISSES, ...QUOTES13,
      rows: [["a>f", "ignore", false, null, OCC.af, 0], ["c>b", "suppress", false, 3, OCC.cbQ, 2],
        ["b>f", "suppress", true, 0, OCC.bf, 2], ["d>c", "suppress", true, 1, OCC.dcQ, 2]],
    });
    assert.equal(QUOTES_MISSES.length, 10);
    const J = (k: number) => judged(correctionJudgment(run, k)!);
    assert.deepEqual([J(0), J(1), J(2), J(3)], [W.quotesAF, W.quotesC(1), W.quotesBF, W.quotesC(0)]);
    // All seven forms of a → f lead to position 2; the ignored decision keeps both uses occurrences and four contributions.
    assert.deepEqual(correctionOccurrences(run, 0).map((o) => o.links.length), [2, 2, 2]);
    // The causes row of f (2) leads to decisions 0 and 2, only 2 effective.
    const st = inspectCorrection(run).standing;
    assert.deepEqual([standingTarget(st, 2).decisions, standingTarget(st, 2).suppressors], [[0, 2], [2]]);
    assert.equal(questionsOf(run).join(""), published("quotes Questions", questionsOf(run).join("")));
    assert.equal(responsesOf(run).join(""), published("quotes Responses", responsesOf(run).join("")));
    assert.ok(!askedAt(w.log, qLR("L", "quotes", a), qLR("R", "quotes", a), qLR("L", "uses", a), qLR("R", "uses", a)), "c's citation of a adds no question");
    assert.deepEqual([meter.octets, meter.demands], [20_418, 16]);
    const cw = meter.correct;
    // Tests 20; sites 28; runs 21 + 7 × 3 = 42; hits 7 + 5 = 12. Steps 127 + 55 + 50 + 50 = 282.
    assert.deepEqual([cw.judgments, cw.rules.entries, cw.rules.tests, cw.rules.sites, cw.rules.predicateRuns, cw.rules.hits, cw.rules.expressions.executed],
      [4, 6, 20, 28, 42, 12, 282]);
    assert.deepEqual([cw.pairs, cw.followed, cw.occurrences, cw.links], [4, 3, 6, 9]);
    assert.equal(checkLinks(run), 9);
  });

  test("reversed slots: uses visits f,b,a,c,d and quotes f,b,c,d; every link at the same store, question and local row", () => {
    const routes = (run: Correction) => {
      const fl = inspectCorrection(run);
      return Array.from({ length: fl.pairs }, (_, k) => correctionOccurrences(run, k).map((o) => [o.position, o.links.map((l) => {
        const at = correctionDemandOf(run, l.demand);
        const e = demandAt(fl.demands, l.demand);
        assert.ok(e.mode === "strict");
        return `${fl.names[at.component]}/${hex(encodeRequest(e.request))}/${l.row}`;
      }).sort()]));
    };
    for (const [rule, visits] of [[USES, ["f", "b", "a", "c", "d"]], [QUOTES, ["f", "b", "c", "d"]]] as const) {
      const one = ok(correctByRule(dOf(f), ROLES2(), rule, null, twoPaths(ORIGINAL, "LR").slot));
      const two = ok(correctByRule(dOf(f), ROLES2(), rule, null, twoPaths(ORIGINAL, "RL").slot));
      const [x, y] = [trace(one, twoName), trace(two, twoName)];
      assert.deepEqual(y.visits, visits);
      assert.deepEqual([y.survivors, y.causes, y.decisions], [x.survivors, x.causes, x.decisions]);
      assert.deepEqual(routes(two), routes(one));
      assert.deepEqual(Array.from({ length: x.rows.length }, (_, k) => judged(correctionJudgment(two, k)!)),
        Array.from({ length: x.rows.length }, (_, k) => judged(correctionJudgment(one, k)!)), "the same judgments");
      checkLinks(two);
    }
  });

  test("a landed projection reads the decisions relation of a rule-driven run", () => {
    const decisions = inspectStanding(correctionStanding(ok(correctByRule(dOf(f), ROLES2(), USES, null, twoPaths().slot)))).decisions;
    const op = checkOperation(["project", ["R"], ["record", [["ref", ["field", ["row"], "source"]]]]], [["R", "relation", inspectValue(decisions).type]]);
    assert.ok(op.ok);
    const projected = runOperation(op.operation, [["R", decisions]]);
    assert.ok(projected.ok);
    assert.equal(bytesOf(projected.run.result), survivorsHex([b, d, a, c]));
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 2: every §13 loss and conflict, real and symbolic, in both slot orders

// Two unequal bodies by K without times, one note pointer each with no context.
const NOTE1 = unhex(bodyHex({ pointers: [["note", tg.text("one"), null]] }));
const NOTE2 = unhex(bodyHex({ pointers: [["note", tg.text("two"), null]] }));
/** File both notes at one symbolic address in the identity comparison only. */
const notesCollide = (ref: Uint8Array) => (hex(ref) === sha(NOTE2) ? unhex(sha(NOTE1)) : ref);
const sourceIs = (h: string) => eq(field(ROW, "source"), lit(refV(h)));

// The four rules of §13 with fallback ignore and wanted = "uses".
const RULES = {
  P: rule0([[sourceIs(a), "suppress"]], "ignore"),
  H: rule0([[sourceIs(a), "suppress"], [and(lit(FALSE), MATCH(Q)), "dispute"]], "ignore"),
  S: bind(plan([[[and(MATCH(U), MATCH(C)), "dispute"]], "ignore"], [WANTED]), "uses"),
  T: bind(plan([[[MATCH(and(U, C)), "dispute"]], "ignore"], [WANTED]), "uses"),
};
type RuleName = keyof typeof RULES;
const NAMES: RuleName[] = ["P", "H", "S", "T"];
const atA = [qLR("L", "quotes", a), qLR("R", "quotes", a), qLR("L", "uses", a), qLR("R", "uses", a)];
const atB = [qLR("L", "quotes", b), qLR("R", "quotes", b), qLR("L", "uses", b), qLR("R", "uses", b)];
const atC = [qLR("L", "quotes", c), qLR("R", "quotes", c), qLR("L", "uses", c), qLR("R", "uses", c)];
const atD = [qLR("L", "quotes", d), qLR("R", "quotes", d), qLR("L", "uses", d), qLR("R", "uses", d)];

/** R's quotes request about a supplies both notes as unused candidates beside its committed empty answer. */
const notesAtA = (s: Stores) => s.R.answers.set(clean(qLR("R", "quotes", a)), () => ({ response: unhex(NEG_EMPTY), candidates: [NOTE1, NOTE2] }));
const notesAtD = (s: Stores) => s.R.answers.set(clean(qLR("R", "quotes", d)), () => ({ response: unhex(NEG_EMPTY), candidates: [NOTE1, NOTE2] }));
const T20 = twenty(ORIGINAL);
const LQ = T20[0]!; // L quotes f: a at 2
const RQ = T20[1]!; // R quotes f: b at 0, a at 2
const RU = T20[3]!; // R uses f: a at 0 and 1
const LU = T20[2]!; // L uses f: a at 0 and 1
/** A withheld response keeps its original commitment; the witness stays a candidate. */
const withhold = (s: Store, x: typeof LQ, extra: Uint8Array[] = []) =>
  s.answers.set(clean(qLR(x.comp, x.role, x.t)), () => ({ response: null, candidates: [...x.bodies, ...extra] }));
const EDITS: Record<string, (s: Stores) => void> = {
  "none": () => {},
  "withhold L's quotes response": (s) => withhold(s.L, LQ),
  "withhold R's uses response": (s) => withhold(s.R, RU),
  "commit to an empty L quotes answer": (s) => offerFresh(s.L, qLR("L", "quotes", f), NEG_EMPTY),
  "also omit a from R's quotes answer, keeping b": (s) => {
    offerFresh(s.L, qLR("L", "quotes", f), NEG_EMPTY);
    const kept = answerAt(ORIGINAL, "R", "quotes", f, ["a"]);
    assert.equal(kept.resp, response(RT, POINTER_T, [row(roleKey("quotes", f), pointer(null, 0, b, "quotes", tg.ref(f)))]));
    offerFresh(s.R, qLR("R", "quotes", f), kept.resp, kept.bodies);
  },
  "instead change only L's qualification for quotes": (s) => offerFresh(s.L, qLR("L", "quotes", f), LQ.resp, LQ.bodies, "02", "02"),
};
// The table of §13: which rule visits a.
const VISITS_A: Record<string, Record<RuleName, boolean>> = {
  "none": { P: true, H: true, S: true, T: false },
  "withhold L's quotes response": { P: true, H: false, S: false, T: false },
  "withhold R's uses response": { P: true, H: false, S: false, T: false },
  "commit to an empty L quotes answer": { P: true, H: true, S: true, T: false },
  "also omit a from R's quotes answer, keeping b": { P: true, H: true, S: false, T: false },
  "instead change only L's qualification for quotes": { P: true, H: true, S: true, T: false },
};

/** A symbolic run under a lowered or default allowance: only its outcome, or "limit". */
function symbolic(rule: BoundRule, seeds: Value, slot: Column[], meter = new DemandsWork(), label: ((r: Uint8Array) => Uint8Array) | null = notesCollide) {
  const r = runFollow(seeds, ROLES2(), rule, null, slot, meter, label);
  if (label !== null) assert.deepEqual(Object.keys(r), ["outcome"], "a symbolic run returns only its outcome");
  return r.outcome;
}

describe("§13 a missing answer and a committed omission", () => {
  for (const order of ["LR", "RL"] as const) {
    test(`${order}: the table, symbolic and real, with the exact reach of each rule and no standing call on refusal`, () => {
      for (const [edit, vary] of Object.entries(EDITS)) {
        for (const name of NAMES) {
          const want = VISITS_A[edit]![name];
          const label = `${edit} / ${name}`;
          const sym = twoPaths(ORIGINAL, order, (s) => { notesAtA(s); vary(s); });
          const meter = new DemandsWork();
          const out = symbolic(RULES[name], dOf(f), sym.slot, meter);
          assert.equal(askedAt(sym.log, ...atA), want, `${label}: visits a`);
          assert.equal(out, want ? "identity-conflict" : edit === "none" ? "passed" : "incomplete", label);
          if (out !== "passed") assert.equal(meter.correct.standing.calls, 0, `${label}: no standing call`);
          // A pair-only rule judges despite a failed sibling; a matching rule blocks that visit.
          const failed = edit.startsWith("withhold");
          assert.equal(meter.correct.blocked, failed && name !== "P" ? 1 : 0, `${label}: blocked visits`);
          const real = twoPaths(ORIGINAL, order, (s) => { notesAtA(s); vary(s); });
          const rm = new DemandsWork();
          assert.equal(reason(correctByRule(dOf(f), ROLES2(), RULES[name], null, real.slot, rm)), edit === "none" ? "passed" : "incomplete", `${label}: real`);
          assert.equal(askedAt(real.log, ...atA), want, `${label}: real reach`);
          if (edit !== "none") assert.equal(rm.correct.standing.calls, 0);
        }
      }
    });

    test(`${order}: P makes two judgments at f and none at a; a wrong digest or a lost observation proof acts as the withheld answer`, () => {
      const meter = new DemandsWork();
      assert.equal(symbolic(RULES.P, dOf(f), twoPaths(ORIGINAL, order, notesAtA).slot, meter), "identity-conflict");
      assert.deepEqual([meter.correct.judgments, meter.correct.pairs, meter.correct.standing.calls, meter.correct.traversal.visits], [2, 2, 0, 2]);
      const q = qLR("L", "quotes", f);
      const wrong = (s: Stores) => offer(s.L, q, stipulated(q, NEG_EMPTY), LQ.resp, LQ.bodies);
      const unproved = (s: Stores) => offer(s.L, q, stipulated(q, LQ.resp), LQ.resp, LQ.bodies, { o: [] });
      for (const vary of [wrong, unproved]) {
        for (const name of NAMES) {
          const x = twoPaths(ORIGINAL, order, (s) => { notesAtA(s); vary(s); });
          assert.equal(symbolic(RULES[name], dOf(f), x.slot), name === "P" ? "identity-conflict" : "incomplete", name);
          assert.equal(askedAt(x.log, ...atA), name === "P", name);
        }
      }
    });

    test(`${order}: notes split between a failed request at f and a later one at a; P against H`, () => {
      const split = (s: Stores) => {
        withhold(s.L, LQ, [NOTE1]);
        s.R.answers.set(clean(qLR("R", "quotes", a)), () => ({ response: unhex(NEG_EMPTY), candidates: [NOTE2] }));
      };
      const p = twoPaths(ORIGINAL, order, split);
      assert.equal(symbolic(RULES.P, dOf(f), p.slot), "identity-conflict");
      const h = twoPaths(ORIGINAL, order, split);
      assert.equal(symbolic(RULES.H, dOf(f), h.slot), "incomplete");
      assert.ok(askedAt(p.log, ...atA) && !askedAt(h.log, ...atA));
    });

    test(`${order}: both quotes responses or both of L's responses withheld at f: P still reaches a, H cannot`, () => {
      const bothQuotes = (s: Stores) => { withhold(s.L, LQ); withhold(s.R, RQ); };
      const bothL = (s: Stores) => { withhold(s.L, LQ); withhold(s.L, LU); };
      for (const vary of [bothQuotes, bothL]) {
        const p = twoPaths(ORIGINAL, order, (s) => { notesAtA(s); vary(s); });
        const pm = new DemandsWork();
        assert.equal(symbolic(RULES.P, dOf(f), p.slot, pm), "identity-conflict");
        const h = twoPaths(ORIGINAL, order, (s) => { notesAtA(s); vary(s); });
        const hm = new DemandsWork();
        assert.equal(symbolic(RULES.H, dOf(f), h.slot, hm), "incomplete");
        assert.ok(askedAt(p.log, ...atA) && !askedAt(h.log, ...atA));
        assert.deepEqual([pm.correct.standing.calls, hm.correct.standing.calls, hm.correct.judgments, hm.correct.blocked], [0, 0, 0, 1]);
      }
    });

    test(`${order}: a as a seed lets every rule reach the conflict; notes on the failed request itself refuse with f alone`, () => {
      for (const name of NAMES) {
        const seeded = twoPaths(ORIGINAL, order, (s) => { notesAtA(s); withhold(s.L, LQ); });
        assert.equal(symbolic(RULES[name], dOf(f, a), seeded.slot), "identity-conflict", name);
        const there = twoPaths(ORIGINAL, order, (s) => withhold(s.L, LQ, [NOTE1, NOTE2]));
        assert.equal(symbolic(RULES[name], dOf(f), there.slot), "identity-conflict", name);
        assert.ok(!askedAt(there.log, ...atA), `${name}: the refusal comes at the end of f's visit`);
      }
    });
  }
});

describe("§13 one failed visit cannot close another path", () => {
  const noRQuotes = (t: string) => (s: Stores) => s.R.answers.set(clean(qLR("R", "quotes", t)), () => ({ response: null, candidates: [] }));
  for (const order of ["LR", "RL"] as const) {
    test(`${order}: R's withheld empty quotes answer at a blocks c → a; b's group reaches c and d; then b is blocked too; then c is seeded`, () => {
      const one = twoPaths(ORIGINAL, order, (s) => { notesAtD(s); noRQuotes(a)(s); });
      const m1 = new DemandsWork();
      assert.equal(symbolic(USES, dOf(f), one.slot, m1), "identity-conflict");
      assert.ok(askedAt(one.log, ...atC) && askedAt(one.log, ...atD));
      // a blocked: f judges a → f and b → f, b judges c → b, c judges d → c; d's visit refuses first.
      assert.deepEqual([m1.correct.blocked, m1.correct.judgments], [1, 4]);
      const two = twoPaths(ORIGINAL, order, (s) => { notesAtD(s); noRQuotes(a)(s); noRQuotes(b)(s); });
      const m2 = new DemandsWork();
      assert.equal(symbolic(USES, dOf(f), two.slot, m2), "incomplete");
      assert.ok(!askedAt(two.log, ...atC, ...atD));
      assert.deepEqual([m2.correct.blocked, m2.correct.judgments, m2.correct.standing.calls], [2, 2, 0]);
      const three = twoPaths(ORIGINAL, order, (s) => { notesAtD(s); noRQuotes(a)(s); noRQuotes(b)(s); });
      assert.equal(symbolic(USES, dOf(f, c), three.slot), "identity-conflict");
      // With real distinct Refs all three give incomplete.
      for (const [seeds, vary] of [[dOf(f), [noRQuotes(a)]], [dOf(f), [noRQuotes(a), noRQuotes(b)]], [dOf(f, c), [noRQuotes(a), noRQuotes(b)]]] as const) {
        const x = twoPaths(ORIGINAL, order, (s) => { notesAtD(s); for (const v of vary) v(s); });
        assert.equal(reason(correctByRule(seeds, ROLES2(), USES, null, x.slot)), "incomplete");
      }
    });
  }

  // Ignore if target = a and M(U), otherwise dispute. All disputes act, so by 08 §6 the dispute rows come
  // first by source b, d, a, c, then the ignored c → a. Causes: d and a empty (d before a), then
  // disputes {b,a} at f, {d} at c, {c} at b: c's causes row is 3.
  const DIFFERENT = rule0([[and(eq(field(ROW, "target"), lit(refV(a))), MATCH(eq(field(P, "role"), lit(txt("uses"))))), "ignore"]], "dispute");
  const DIFF = {
    causes: causesHex([[d, [], []], [a, [], []], [f, [], [b, a]], [c, [], [d]], [b, [], [c]]]),
    decisions: decisionsHex([[b, f, "dispute", true], [d, c, "dispute", true], [a, f, "dispute", true], [c, b, "dispute", true], [c, a, "ignore", false]]),
  };
  test("c gets different dispositions at a and b; both lead to c's causes row; reversed and with c seeded", () => {
    for (const [order, seeds, visits] of [["LR", [f], ["f", "a", "b", "c", "d"]], ["RL", [f], ["f", "b", "a", "c", "d"]],
      ["LR", [f, c], ["f", "c", "a", "b", "d"]], ["RL", [f, c], ["f", "c", "b", "a", "d"]]] as const) {
      const run = ok(correctByRule(dOf(...seeds), ROLES2(), DIFFERENT, null, twoPaths(ORIGINAL, order).slot));
      const t = trace(run, twoName);
      assert.deepEqual([t.visits, t.causes, t.decisions], [visits, DIFF.causes, DIFF.decisions], `${order} ${seeds.length}`);
      assert.equal(t.survivors, survivorsHex(seeds.length === 1 ? [f] : [f, c]));
      assert.deepEqual([t.rows[3]![3], t.rows[4]![3]], [3, 3], "both decisions by c lead to its causes row");
      assert.deepEqual([t.rows[3]![5], t.rows[4]![5]], [null, 0], "c → b by the fallback, c → a by test 0");
      checkLinks(run);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// §7 and §11 at Withdraw under a rule with a matching form

const ONLY_N = response(RT, POINTER_T, [row(neg(mb), pointer(null, 0, n, "negates", tg.ref(mb)))]);
const ONLY_D = response(RT, POINTER_T, [row(neg(n), pointer(null, 0, m, "negates", tg.ref(n)))]);
const HANDOFF: Record<string, string> = { a: ma, b: mb, n, m };
const handoffName = (h: string) => Object.entries(HANDOFF).find(([, v]) => v === h)?.[0] ?? h;
/** Coverage §6 questions on M (source 4d) or A (source 41) at a revision. */
const qW = (comp: "M" | "A", t: string, rev: string) => qHex(comp === "M" ? "4d" : "41", rev, "01", null, "incoming", RT, neg(t));
const FILE = withdrawalEvidence();
/** Question i of coverage §6 at Withdraw, with the file's bodies and proofs and stipulated pins. */
function offerFile(s: Store, q: string, resp: string | null, candidates: Uint8Array[], answer: string) {
  const st = stipulated(q, answer);
  const fo = FILE.observations.get(clean(q))!;
  const fz = FILE.receipts.get(sha(st.z))!;
  assert.ok(fo !== undefined && fz !== undefined, "the file holds the question's evidence");
  offer(s, q, { o: fo, z: fz, pin: st.pin }, resp, candidates, { o: [FILE.proofs.get(st.pin)!], z: [FILE.proofs.get(sha(st.z))!] });
}
// Coverage §6 at Withdraw: 12–14 on M (revision 02), 15–17 on A (revision 01), at a, b, n.
const Q12 = qW("M", ma, "02");
const Q13 = qW("M", mb, "02");
const Q14 = qW("M", n, "02");
const Q15 = qW("A", ma, "01");
const Q16 = qW("A", mb, "01");
const Q17 = qW("A", n, "01");
type Snapshot = "withdraw" | "restore" | "copy";
type HStores = { M: Store; A: Store };
/** Withdraw: the file, M at 02 holding n. Restore: A at 02 holding m. Copy: A at 03 holding n and m. */
function handoff(at: Snapshot, vary: (s: HStores) => void = () => {}) {
  const log: Call[] = [];
  const S = { M: store(), A: store() };
  const arev = at === "restore" ? "02" : at === "copy" ? "03" : "01";
  offerFile(S.M, Q13, ONLY_N, [N], ONLY_N);
  offerFile(S.M, Q12, NEG_EMPTY, [], NEG_EMPTY);
  offerFile(S.M, Q14, NEG_EMPTY, [], NEG_EMPTY);
  if (at === "withdraw") {
    for (const q of [Q16, Q15, Q17]) offerFile(S.A, q, NEG_EMPTY, [], NEG_EMPTY);
  } else {
    offerFresh(S.M, qW("M", m, "02"), NEG_EMPTY);
    if (at === "copy") offerFresh(S.A, qW("A", mb, arev), ONLY_N, [N]);
    else offerFresh(S.A, qW("A", mb, arev), NEG_EMPTY);
    offerFresh(S.A, qW("A", ma, arev), NEG_EMPTY);
    offerFresh(S.A, qW("A", n, arev), ONLY_D, [M]);
    offerFresh(S.A, qW("A", m, arev), NEG_EMPTY);
  }
  vary(S);
  const cols = { M: column("M", coords("4d", "02"), S.M, log), A: column("A", coords("41", arev), S.A, log) };
  return { log, S, MA: [cols.M, cols.A], AM: [cols.A, cols.M] };
}
const NEGATES = () => rolesOf("negates");
const DAB = () => dOf(ma, mb);
/** §7: suppress if a matching occurrence has context None, otherwise ignore. It needs the whole group. */
const NONE_RULE = rule0([[MATCH(eq(field(P, "context"), lit(optText(null)))), "suppress"]], "ignore");
const symNeg = (rule: BoundRule, seeds: Value, slot: Column[], meter = new DemandsWork(), label: ((r: Uint8Array) => Uint8Array) | null = notesCollide) =>
  runFollow(seeds, NEGATES(), rule, null, slot, meter, label).outcome;

// §7: S = A union B, D = {d7}; A returns n7 negating d7, B lacks a response for the same key.
const D7 = unhex(bodyHex({ pointers: [["finding", tg.text("d"), null]] }));
const d7 = sha(D7);
const N7 = unhex(bodyHex({ pointers: [["negates", tg.ref(d7), null]] }));
const n7 = sha(N7);
const qAB = (comp: "A" | "B", t: string) => qHex(comp === "A" ? "41" : "42", "01", "01", null, "incoming", RT, neg(t));
const AT_D7 = response(RT, POINTER_T, [row(neg(d7), pointer(null, 0, n7, "negates", tg.ref(d7)))]);
function section7(vary: (s: { A: Store; B: Store }) => void = () => {}) {
  const log: Call[] = [];
  const S = { A: store(), B: store() };
  offerFresh(S.A, qAB("A", d7), AT_D7, [N7]);
  offer(S.B, qAB("B", d7), stipulated(qAB("B", d7), NEG_EMPTY), null); // B's response is missing
  offerFresh(S.A, qAB("A", n7), NEG_EMPTY, [NOTE1, NOTE2]); // the conflict at n
  offerFresh(S.B, qAB("B", n7), NEG_EMPTY);
  vary(S);
  const A = column("A", coords("41", "01"), S.A, log);
  const B = column("B", coords("42", "01"), S.B, log);
  return { log, AB: [A, B], BA: [B, A] };
}

describe("§7 and §11 under a rule with a matching form", () => {
  for (const order of ["AB", "BA"] as const) {
    test(`${order}: §7's None rule needs the whole group: B's missing response leaves n unreached; B's empty response reaches the conflict`, () => {
      const lost = section7();
      const lm = new DemandsWork();
      assert.equal(symNeg(NONE_RULE, dOf(d7), lost[order], lm), "incomplete");
      assert.ok(!askedAt(lost.log, qAB("A", n7), qAB("B", n7)), "n is never reached");
      assert.deepEqual([lm.correct.blocked, lm.correct.judgments], [1, 0]);
      const restored = section7((s) => offerFresh(s.B, qAB("B", d7), NEG_EMPTY));
      assert.equal(symNeg(NONE_RULE, dOf(d7), restored[order]), "identity-conflict");
      // The constant 3.29 suppress follows the pair witnessed in A to the same conflict.
      assert.equal(symNeg(rule0([], "suppress"), dOf(d7), section7()[order]), "identity-conflict");
    });
  }

  for (const order of ["MA", "AM"] as const) {
    test(`${order}: Withdraw question 16's response lost: the None rule never reaches n; a constant suppress does`, () => {
      const conflictAtN = (s: HStores) => s.M.answers.set(clean(Q14), () => ({ response: unhex(NEG_EMPTY), candidates: [NOTE1, NOTE2] }));
      const drop16 = (s: HStores) => s.A.answers.set(clean(Q16), () => ({ response: null, candidates: [] }));
      const w = handoff("withdraw", (s) => { drop16(s); conflictAtN(s); });
      const meter = new DemandsWork();
      assert.equal(symNeg(NONE_RULE, DAB(), w[order], meter), "incomplete");
      assert.ok(!askedAt(w.log, Q14, Q17));
      assert.deepEqual([meter.correct.blocked, meter.correct.judgments, meter.correct.standing.calls], [1, 0, 0]);
      assert.equal(symNeg(rule0([], "suppress"), DAB(), handoff("withdraw", (s) => { drop16(s); conflictAtN(s); })[order]), "identity-conflict");
    });

    test(`${order}: Withdraw with only response 17 withheld: all six requests run; one blocked visit at n with no row; incomplete`, () => {
      const w = handoff("withdraw", (s) => s.A.answers.set(clean(Q17), () => ({ response: null, candidates: [] })));
      const meter = new DemandsWork();
      assert.equal(reason(correctByRule(DAB(), NEGATES(), NONE_RULE, null, w[order], meter)), "incomplete");
      // Visits b, a, n: questions 13,16 | 12,15 | 14,17 in slot order.
      const want = order === "MA" ? [Q13, Q16, Q12, Q15, Q14, Q17] : [Q16, Q13, Q15, Q12, Q17, Q14];
      assert.deepEqual(calls(w.log, "answer").map((x) => x.arg), want.map(clean));
      assert.deepEqual([meter.correct.blocked, meter.correct.judgments, meter.correct.traversal.visits, meter.correct.standing.calls], [1, 1, 3, 0]);
    });
  }
});

// ---------------------------------------------------------------------------------------------
// Evidence 3: dispositions, §5, a rebuilt graph, Copy and the three empty rules

describe("dispositions and witnesses across stores", () => {
  // §5: D = {d,e,f}; n negates Ref(d) with context draft, Ref(e) without, cites Ref(f), negates Text("f")
  // and Occurrence(f,0). k negates Ref(e). One component W, role negates.
  const target = (name: string) => unhex(bodyHex({ pointers: [["finding", tg.text(name), null]] }));
  const [d5, e5, f5] = ["d", "e", "f"].map((x) => sha(target(x))) as [string, string, string];
  const nSpec: BodySpec = { pointers: [["negates", tg.ref(d5), "draft"], ["negates", tg.ref(e5), null], ["cites", tg.ref(f5), null], ["negates", tg.text("f"), null], ["negates", tg.occ(f5, 0), null]] };
  const n2Spec: BodySpec = { pointers: [...nSpec.pointers, ["negates", tg.ref(e5), "draft"]] };
  const N5 = unhex(bodyHex(nSpec));
  const N52 = unhex(bodyHex(n2Spec));
  const K5 = unhex(bodyHex({ pointers: [["negates", tg.ref(e5), null]] }));
  const [n5, n52, k5] = [sha(N5), sha(N52), sha(K5)];
  const q5 = (t: string) => qHex("57", "01", "01", null, "incoming", RT, neg(t));
  /** One store: at d the source's draft pointer; at e k at 0 then the source at 1 (both None) and the replacement's 5. */
  function section5(withK: boolean, replaced: boolean) {
    const log: Call[] = [];
    const S = store();
    const src = replaced ? n52 : n5;
    const body = replaced ? N52 : N5;
    offerFresh(S, q5(d5), response(RT, POINTER_T, [row(neg(d5), pointer("draft", 0, src, "negates", tg.ref(d5)))]), [body]);
    const atE = [...(withK ? [row(neg(e5), pointer(null, 0, k5, "negates", tg.ref(e5)))] : []), row(neg(e5), pointer(null, 1, src, "negates", tg.ref(e5))),
      ...(replaced ? [row(neg(e5), pointer("draft", 5, src, "negates", tg.ref(e5)))] : [])];
    offerFresh(S, q5(e5), response(RT, POINTER_T, atE), withK ? [K5, body] : [body]);
    for (const t of [f5, n5, k5]) offerFresh(S, q5(t), NEG_EMPTY);
    return { log, slot: [column("W", coords("57", "01"), S, log)] };
  }
  const draft = MATCH(eq(field(P, "context"), lit(optText("draft"))));
  const name5 = (h: string) => ({ [d5]: "d", [e5]: "e", [f5]: "f", [n5]: "n", [n52]: "n'", [k5]: "k" })[h] ?? h;

  test("§5: ignore n → d by its draft witness, dispute n → e; the source test with k suppresses e; the replacement ignores both", () => {
    const D = () => dOf(d5, e5, f5);
    const seeds = [d5, e5, f5].sort();
    const plain = ok(correctByRule(D(), NEGATES(), rule0([[draft, "ignore"]], "dispute"), null, section5(true, false).slot));
    assert.equal(bytesOf(inspectStanding(correctionStanding(plain)).survivors), survivorsHex(seeds), "without the source test e stands");
    const withK = section5(true, false);
    const run = ok(correctByRule(D(), NEGATES(), rule0([[draft, "ignore"], [sourceIs(k5), "suppress"]], "dispute"), null, withK.slot));
    const st = inspectStanding(correctionStanding(run));
    assert.equal(bytesOf(st.survivors), survivorsHex([d5, f5].sort()));
    const t = trace(run, name5);
    assert.deepEqual(t.visits.slice(0, 3), seeds.map(name5));
    assert.deepEqual(new Set(t.visits.slice(3)), new Set(["k", "n"]));
    const byPair = Object.fromEntries(t.rows.map((r, k) => [r[0], k]));
    // n → d: position 0 with one draft witness at index 0. n → e: position 1, no witness. k → e: only the source test.
    assert.deepEqual(judged(correctionJudgment(run, byPair["n>d"]!)!), { winner: 0, disposition: "ignore", tests: [true, false], sites: [[[0]], []], positions: [0] });
    assert.deepEqual(judged(correctionJudgment(run, byPair["n>e"]!)!), { winner: null, disposition: "dispute", tests: [false, false], sites: [[[]], []], positions: [1] });
    assert.deepEqual(judged(correctionJudgment(run, byPair["k>e"]!)!), { winner: 1, disposition: "suppress", tests: [false, true], sites: [[[]], []], positions: [0] });
    // The causes of e: suppressor k, dispute n, both effective.
    const eRow = Array.from({ length: t.visits.length }, (_, r) => r)
      .find((r) => hex(standingTarget(correctionStanding(run), r).target) === e5)!;
    const ce = standingTarget(correctionStanding(run), eRow);
    assert.deepEqual([ce.suppressors.map((k) => t.rows[k]![0]), ce.disputes.map((k) => t.rows[k]![0])], [["k>e"], ["n>e"]]);
    checkLinks(run);
    // The replacement: at e positions 1 and 5, the draft witness at index 1 leads to position 5. Both pairs ignored, n' never asked.
    const rep = section5(false, true);
    const r2 = ok(correctByRule(D(), NEGATES(), rule0([[draft, "ignore"]], "dispute"), null, rep.slot));
    const t2 = trace(r2, name5);
    assert.deepEqual(t2.visits, seeds.map(name5));
    assert.deepEqual(t2.rows.map((r) => [r[0], r[1]]).sort(), [["n'>d", "ignore"], ["n'>e", "ignore"]]);
    const ke = t2.rows.findIndex((r) => r[0] === "n'>e");
    const je = correctionJudgment(r2, ke)!;
    assert.deepEqual(judgmentSite(je, 0, 0).witnesses, [1]);
    assert.equal(correctionOccurrences(r2, ke)[1]!.position, 5);
    assert.ok(!askedAt(rep.log, q5(n52)), "no request at the new source");
  });

  test("a's position 0 with context Some(\"c\"): position 1 matched by Number is group index 1 and local row 0 of both uses answers", () => {
    const V = VARIANT.refs as { f: string; a: string };
    const rule = rule0([[MATCH(eq(field(P, "position"), lit(num(1)))), "suppress"]], "dispute");
    const run = ok(correctByRule(dOf(V.f), ROLES2(), rule, null, twoPaths(VARIANT).slot));
    const t = trace(run, nameIn(VARIANT));
    const k = t.rows.findIndex((r) => r[0] === "a>f");
    const j = correctionJudgment(run, k)!;
    assert.deepEqual(judgmentSite(j, 0, 0).witnesses, [1]);
    assert.deepEqual(entryOf(j, 1), { position: 1, role: "uses", context: null });
    assert.deepEqual(entryOf(j, 0), { position: 0, role: "uses", context: "c" });
    assert.deepEqual(correctionOccurrences(run, k)[1], { position: 1, links: [{ demand: 2, row: 0 }, { demand: 3, row: 0 }] });
    for (const dm of [2, 3]) assert.deepEqual(correctionRow(run, dm, 0), { decision: k, occurrence: 1, position: 1 });
    checkLinks(run);
  });

  test("Copy: a hit with two contributions; Restore: the three empty rules equal their 3.29 calls", () => {
    const copy = ok(correctByRule(DAB(), NEGATES(), NONE_RULE, null, handoff("copy").MA));
    const t = trace(copy, handoffName);
    const k = t.rows.findIndex((r) => r[0] === "n>b");
    assert.deepEqual(judgmentSite(correctionJudgment(copy, k)!, 0, 0).witnesses, [0]);
    assert.deepEqual(correctionOccurrences(copy, k), [{ position: 0, links: [{ demand: 0, row: 0 }, { demand: 1, row: 0 }] }]);
    checkLinks(copy);
    for (const fb of ["suppress", "dispute", "ignore"] as const) {
      const cm = new DemandsWork();
      const constant = ok(correct(DAB(), NEGATES(), fb, null, handoff("restore").MA, cm));
      const rm = new DemandsWork();
      const ruled = ok(correctByRule(DAB(), NEGATES(), rule0([], fb), null, handoff("restore").MA, rm));
      const [x, y] = [trace(constant, handoffName), trace(ruled, handoffName)];
      assert.deepEqual({ ...y, rows: y.rows.map((r) => r.slice(0, 5)) }, { ...x, rows: x.rows.map((r) => r.slice(0, 5)) }, fb);
      assert.ok(x.rows.every((r) => r[5] === "constant") && y.rows.every((r) => r[5] === null), fb);
      for (let i = 0; i < y.rows.length; i += 1) {
        assert.deepEqual(inspectJudgment(correctionJudgment(ruled, i)!), { disposition: fb, winner: null, tests: [], entries: 1 });
        assert.equal(correctionJudgment(constant, i), null);
      }
      // The same traversal, demand and standing work; the rule adds only its own judgments.
      assert.deepEqual([rm.correct.traversal.toJSON(), rm.correct.standing.toJSON(), rm.octets, rm.demands],
        [cm.correct.traversal.toJSON(), cm.correct.standing.toJSON(), cm.octets, cm.demands], fb);
      assert.deepEqual([rm.correct.judgments, rm.correct.rules.tests, rm.correct.rules.predicateRuns, cm.correct.judgments], [y.rows.length, 0, 0, 0]);
      assert.equal(inspectCorrection(constant).rule, null);
    }
  });

  test("a losing test selects the fallback; a winning test equal to the fallback is still the winner", () => {
    const lone = bind(plan([[[MATCH(and(U, C)), "ignore"]], "dispute"], [WANTED]), "uses");
    const run = ok(correctByRule(dOf(f), ROLES2(), lone, null, twoPaths().slot));
    const k = trace(run, twoName).rows.findIndex((r) => r[0] === "a>f");
    assert.deepEqual(inspectJudgment(correctionJudgment(run, k)!), { disposition: "dispute", winner: null, tests: [false], entries: 3 });
    const won = ok(correctByRule(dOf(f), ROLES2(), USES, null, twoPaths().slot));
    assert.deepEqual(inspectJudgment(correctionJudgment(won, 0)!), { disposition: "dispute", winner: 1, tests: [false, true, true, true, true], entries: 3 });
    // An empty rule has no test and no site: distinct from a test that lost.
    const empty = ok(correctByRule(dOf(f), ROLES2(), rule0([], "dispute"), null, twoPaths().slot));
    assert.deepEqual(inspectJudgment(correctionJudgment(empty, 2)!).tests, []);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 4: checks before any call out, host shapes, ownership and inspection

describe("checks, host shapes and ownership", () => {
  const boom = new Error("touched");
  const untouchable = () => new Proxy([], { get: () => { throw boom; }, has: () => { throw boom; }, getOwnPropertyDescriptor: () => { throw boom; } });
  const isType = (fn: () => unknown, label: string) => assert.throws(fn, (e) => e instanceof TypeError && e !== boom, label);
  const good = (name: string) => column(name, coords("4c", "01"), store(), []);

  test("the rule handle is checked before the slot, even with empty D or roles: forged, proxied, callback, plan and judgment", () => {
    const j = correctionJudgment(ok(correctByRule(dOf(f), ROLES2(), USES, null, twoPaths().slot)), 0)!;
    const bad: [unknown, string][] = [
      [{}, "a plain object"], [null, "null"], [undefined, "undefined"], ["suppress", "a fallback"], [new Proxy(USES, {}), "a proxied rule"],
      [Object.create(USES), "an object inheriting from a rule"], [() => "suppress", "a callback posing as a rule"], [PLAN13, "an unbound plan"],
      [j, "a judgment"], [Object.freeze({ plan: PLAN13 }), "a look-alike"],
    ];
    for (const [x, label] of bad) {
      for (const [s, r] of [[dOf(), rolesOf()], [dOf(f), rolesOf("uses")], [dOf(f), rolesOf()]] as const) {
        isType(() => correctByRule(s, r, x as BoundRule, null, untouchable() as unknown as Column[]), label);
      }
    }
    const reads: string[] = [];
    const counted = new Proxy(good("L"), { get: (t, k, rr) => { reads.push(String(k)); return Reflect.get(t, k, rr); } });
    isType(() => correctByRule(dOf(), rolesOf(), {} as BoundRule, null, [counted]), "no column read");
    assert.deepEqual(reads, []);
  });

  test("handles, meter, schemas and clock fail before the slot; a bad last column fails even on empty operands; each column field read once", () => {
    const slot = untouchable() as unknown as Column[];
    isType(() => correctByRule({} as Value, rolesOf("uses"), USES, null, slot), "forged D");
    isType(() => correctByRule(dOf(), {} as Value, USES, null, slot), "forged roles");
    isType(() => correctByRule(dOf(), rolesOf(), USES, null, slot, {} as DemandsWork), "forged meter");
    isType(() => correctByRule(dOf(), rolesOf(), USES, null, slot, new Proxy(new DemandsWork(), {})), "proxied meter");
    isType(() => correctByRule(rolesOf("x"), rolesOf(), USES, null, slot), "D of another schema");
    isType(() => correctByRule(dOf(), dOf(), USES, null, slot), "roles of another schema");
    isType(() => correctByRule(dOf(), rolesOf(), USES, 1 as unknown as bigint, slot), "a Number clock");
    for (const [s, r] of [[dOf(), rolesOf()], [dOf(f), rolesOf()], [dOf(), rolesOf("uses")]] as const) {
      isType(() => correctByRule(s, r, USES, null, []), "zero columns");
      isType(() => correctByRule(s, r, USES, null, [good("L"), { ...good("R"), name: 7 } as unknown as Column]), "a bad last name");
      isType(() => correctByRule(s, r, USES, null, [good("L"), { ...good("R"), revision: "01" } as unknown as Column]), "a bad last revision");
    }
    // Private rule limits can only be lowered.
    for (const lim of [{ ...RULE_LIMITS, steps: RULE_LIMITS.steps + 1 }, { ...RULE_LIMITS, units: -1 }, null, { steps: 1 }]) {
      isType(() => runFollow(dOf(), rolesOf(), USES, null, slot, new DemandsWork(), null, LIMITS, lim), "a raised or malformed allowance");
    }
    const reads: string[] = [];
    const counted = new Proxy(good("L"), { get: (t, k, rr) => { reads.push(String(k)); return Reflect.get(t, k, rr); } });
    ok(correctByRule(dOf(), rolesOf("uses"), USES, null, [counted]));
    assert.deepEqual(reads, ["name", "source", "revision", "boundary", "cutoffs", "pins", "lookup", "answer"]);
  });

  test("zero roles, the empty Text role and empty D keep the bound rule with no decisions", () => {
    const z = twoPaths();
    const zm = new DemandsWork();
    const zero = ok(correctByRule(dOf(f), rolesOf(), USES, null, z.slot, zm));
    assert.deepEqual(trace(zero, twoName), { visits: [], misses: [], survivors: survivorsHex([f]), causes: causesHex([[f, [], []]]), decisions: decisionsHex([]), rows: [] });
    const empty = ok(correctByRule(dOf(), ROLES2(), USES, null, z.slot, zm));
    assert.deepEqual(trace(empty, twoName), { visits: [], misses: [], survivors: survivorsHex([]), causes: causesHex([]), decisions: decisionsHex([]), rows: [] });
    assert.deepEqual([z.log.length, zm.demands, zm.correct.judgments, zm.correct.ruleCalls], [0, 0, 0, 2]);
    for (const run of [zero, empty]) {
      assert.equal(inspectCorrection(run).rule, USES);
      assert.equal(inspectCorrection(run).fallback, "dispute");
      assert.throws(() => correctionJudgment(run, 0), RangeError);
    }
    const e = twoPaths(ORIGINAL, "LR", (s) => { for (const comp of ["L", "R"] as const) offerFresh(s[comp], qLR(comp, "", f), NEG_EMPTY); });
    const t = trace(ok(correctByRule(dOf(f), rolesOf(""), USES, null, e.slot)), twoName);
    assert.deepEqual([t.visits, t.misses, t.rows], [["f"], [0, 1], []]);
    assert.deepEqual(calls(e.log, "pins").map((x) => x.arg), [clean(qLR("L", "", f)), clean(qLR("R", "", f))]);
  });

  test("forged runs throw TypeError; bad inspection positions RangeError; a constant run gives null at every valid row", () => {
    const run = ok(correctByRule(dOf(f), ROLES2(), USES, null, twoPaths().slot));
    assert.throws(() => correctionJudgment({} as Correction, 0), TypeError);
    assert.throws(() => correctionJudgment(Object.create(run), 0), TypeError);
    for (const bad of [-1, 5, 0.5, "0", NaN, Infinity]) assert.throws(() => correctionJudgment(run, bad as number), RangeError);
    assert.ok(correctionJudgment(run, -0) !== null);
    const constant = ok(correct(dOf(f), ROLES2(), "suppress", null, twoPaths().slot));
    for (let k = 0; k < 5; k += 1) assert.equal(correctionJudgment(constant, k), null);
    for (const bad of [-1, 5, 0.5]) assert.throws(() => correctionJudgment(constant, bad), RangeError);
  });

  test("a borrowed Pointer keeps the response and both Refs private", () => {
    const run = ok(correctByRule(dOf(f), ROLES2(), USES, null, twoPaths().slot));
    const e = demandAt(inspectCorrection(run).demands, 0);
    assert.ok(e.mode === "strict");
    const response = inspectResponse(e.response).value;
    const before = clean(LQ.resp);
    assert.equal(bytesOf(response), before);
    const meter = new ValueWork();
    const pointer = incomingPointer(response, 0, meter);
    const fields = new Map(inspectValue(pointer).value as readonly (readonly [string, ValueInput])[]);
    for (const key of ["ref", "target"]) {
      const ref = fields.get(key) as { kind: string; address: Uint8Array };
      assert.equal(ref.kind, "ref");
      assert.equal(hex(ref.address), key === "ref" ? a : f);
      ref.address.fill(0);
    }
    assert.equal(bytesOf(response), before);
    assert.equal(bytesOf(pointer), rowPointer(e, 0));
    assert.equal(bytesOf(pointer), bytesOf(judgmentEntry(correctionJudgment(run, 0)!, 2)));
    assert.throws(() => incomingPointer(response, 1, meter), RangeError);
    assert.throws(() => incomingPointer(pointer, 0, meter), TypeError);
  });

  test("a shared rule allowance accepts only checked groups and stays spent between judgments", () => {
    const run = ok(correctByRule(dOf(f), ROLES2(), USES, null, twoPaths().slot));
    const j = correctionJudgment(run, 0)!;
    const p = judgmentEntry(j, 0);
    const q = judgmentEntry(j, 1);
    const meter = new RuleWork();
    const session = startRule(rule0([[lit(TRUE), "ignore"]], "dispute"), { ...RULE_LIMITS, steps: 1 });
    for (const group of [[p, p], [q, p], [p, judgmentEntry(correctionJudgment(run, 3)!, 0)],
      [new Proxy(p, {})], [judgmentPair(j)], []]) {
      assert.throws(() => session.judge(group, meter), TypeError);
    }
    const { type, value } = inspectValue(p);
    const fields = new Map(value as readonly (readonly [string, ValueInput])[]);
    fields.set("target", { kind: "text", value: "wrong variant" });
    assert.throws(() => session.judge([make(type, [...fields])], meter), TypeError);
    assert.equal(meter.expressions.executed, 0);
    assert.equal(inspectJudgment(session.judge([p, q], meter)).winner, 0);
    assert.throws(() => session.judge([p], new RuleWork()), ExecutionLimit);
  });

  test("altered earlier replies, future routes and inspection copies cannot change the run; armed callbacks stay silent", () => {
    const armed = { on: false };
    const w = twoPaths(ORIGINAL, "LR", () => {}, armed);
    const resp = unhex(LQ.resp);
    const cands: Uint8Array[] = [ORIGINAL.bytes.a!.slice()];
    let hits = 0;
    const slot = w.slot.slice();
    w.S.L.answers.set(clean(qLR("L", "quotes", f)), () => ({ response: resp, candidates: cands }));
    const original = w.S.L.pins.get(clean(qLR("L", "quotes", a)))!;
    w.S.L.pins.set(clean(qLR("L", "quotes", a)), () => {
      hits += 1;
      resp.fill(0);
      cands[0]!.fill(0);
      cands.push(NOTE1);
      slot.length = 0;
      (w.slot[0] as { source: Uint8Array }).source.fill(0);
      return original();
    });
    const run = ok(correctByRule(dOf(f), ROLES2(), USES, null, slot));
    assert.equal(hits, 1);
    armed.on = true;
    const before = trace(run, twoName);
    const judgments = Array.from({ length: 5 }, (_, k) => judged(correctionJudgment(run, k)!));
    assert.equal(before.decisions, USES13.decisions);
    checkLinks(run);
    // Modify every inspection copy.
    judged(correctionJudgment(run, 0)!).sites[1]![0]!.push(9);
    inspectJudgment(correctionJudgment(run, 0)!).tests.push(true);
    judgmentSite(correctionJudgment(run, 0)!, 1, 0).witnesses.length = 0;
    inspectCorrection(run).names.push("Z");
    correctionOccurrences(run, 0)[0]!.links.length = 0;
    assert.deepEqual(trace(run, twoName), before);
    assert.deepEqual(Array.from({ length: 5 }, (_, k) => judged(correctionJudgment(run, k)!)), judgments);
  });

  test("thrown errors propagate; nested and repeated calls on one meter keep their own state and allowances", () => {
    const failing = twoPaths(ORIGINAL, "LR", (s) => s.R.answers.set(clean(qLR("R", "uses", a)), () => { throw boom; }));
    assert.throws(() => correctByRule(dOf(f), ROLES2(), USES, null, failing.slot), (e) => e === boom);
    // Each call fits 347 steps exactly. A nested call on the same meter gets its own allowance.
    const meter = new DemandsWork();
    const tight = { ...RULE_LIMITS, steps: 347 };
    let inner: string | null = null;
    const outer = twoPaths(ORIGINAL, "LR", (s) => {
      const original = s.R.pins.get(clean(qLR("R", "uses", c)))!;
      s.R.pins.set(clean(qLR("R", "uses", c)), () => {
        inner = runFollow(dOf(f), ROLES2(), USES, null, twoPaths().slot, meter, null, LIMITS, tight).outcome;
        return original();
      });
    });
    assert.equal(runFollow(dOf(f), ROLES2(), USES, null, outer.slot, meter, null, LIMITS, tight).outcome, "passed");
    assert.equal(inner, "passed");
    assert.deepEqual([meter.correct.ruleCalls, meter.correct.judgments, meter.correct.rules.expressions.executed, meter.demands], [2, 10, 694, 40]);
    // A reused meter keeps its charges and the next call still fits.
    assert.equal(reason(correctByRule(dOf(f), ROLES2(), QUOTES, null, twoPaths().slot, meter)), "passed");
    assert.deepEqual([meter.correct.ruleCalls, meter.correct.rules.expressions.executed], [3, 976]);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 5: allowances at the limit and one short

const lowered = (rule: BoundRule, lim: Partial<RuleLimits>, limits: Partial<typeof LIMITS> = {}) => {
  const meter = new DemandsWork();
  try {
    return { r: runFollow(dOf(f), ROLES2(), rule, null, twoPaths().slot, meter, null, { ...LIMITS, ...limits }, { ...RULE_LIMITS, ...lim }).outcome, meter };
  } catch (e) {
    if (!(e instanceof ExecutionLimit)) throw e;
    return { r: "limit", meter };
  }
};
/** One matching predicate testing 1 + 1 = 2 suppresses, otherwise ignore: twelve arithmetic units per run. */
const ARITH = rule0([[MATCH(eq(add(lit(num(1)), lit(num(1))), lit(num(2)))), "suppress"]], "ignore");

describe("one allowance per call across every pair", () => {
  test("uses: 347 steps fit and 346 stop; 60 comparison components fit and 59 stop; each stop before standing", () => {
    // The largest single pair needs 132 steps and 25 components, far below each limit.
    assert.equal(lowered(USES, { steps: 347 }).r, "passed");
    // Components: a → f 5 + 7 + 3 + 4 + 6 = 25; b → f 1 + 2 + 1 + 2 + 2 = 8; each one-entry uses pair 2 + 2 + 1 + 2 + 2 = 9.
    assert.equal(lowered(USES, { components: 25 + 8 + 27 }).r, "passed");
    for (const lim of [{ steps: 346 }, { components: 59 }]) {
      const x = lowered(USES, lim);
      assert.equal(x.r, "limit", JSON.stringify(lim));
      assert.equal(x.meter.correct.standing.calls, 0);
      // The last pair, d → c, stops: four judgments completed.
      assert.equal(x.meter.correct.judgments, 4);
    }
  });

  test("quotes: 282 steps and 50 components fit; one short of each stops", () => {
    // Components: a → f 5 + 7 + 3 + 4 + 6 = 25; b → f 9; each uses pair under "quotes" 8.
    assert.equal(lowered(QUOTES, { steps: 282 }).r, "passed");
    assert.equal(lowered(QUOTES, { components: 25 + 9 + 16 }).r, "passed");
    for (const lim of [{ steps: 281 }, { components: 49 }]) {
      const x = lowered(QUOTES, lim);
      assert.deepEqual([x.r, x.meter.correct.standing.calls], ["limit", 0], JSON.stringify(lim));
    }
  });

  test("arithmetic: seven positions at 12 units fit 84 and 83 stop before standing", () => {
    const fit = lowered(ARITH, { units: 84 });
    assert.equal(fit.r, "passed");
    assert.deepEqual([fit.meter.correct.judgments, fit.meter.correct.rules.predicateRuns, fit.meter.correct.rules.hits], [5, 7, 7]);
    const x = lowered(ARITH, { units: 83 });
    assert.deepEqual([x.r, x.meter.correct.standing.calls], ["limit", 0]);
  });

  test("demand and delivered octet limits across visits", () => {
    assert.equal(lowered(USES, {}, { demands: 20 }).r, "passed");
    assert.equal(lowered(USES, {}, { demands: 19 }).r, "limit");
    assert.equal(lowered(USES, {}, { octets: 25_178 }).r, "passed");
    assert.equal(lowered(USES, {}, { octets: 25_177 }).r, "limit");
    assert.equal(lowered(QUOTES, {}, { demands: 16 }).r, "passed");
    assert.equal(lowered(QUOTES, {}, { demands: 15 }).r, "limit");
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 5: 3.29 item 6 under a matching literal true

describe("result size under a matching rule", () => {
  const SEED = sha(unhex(bodyHex({ pointers: [["finding", tg.text("result"), null]] })));
  const copies = (k: number, withContext: number): BodySpec =>
    ({ pointers: Array.from({ length: k }, (_, i) => ["x", tg.ref(SEED), i < withContext ? "c" : null] as const) });
  const answerFor = (spec: BodySpec, ref: string) => {
    const order = spec.pointers.map((p, i) => [p[2], i] as const)
      .sort((x, y) => ((x[0] === null) !== (y[0] === null) ? (x[0] === null ? -1 : 1) : x[1] - y[1]));
    return response(RT, POINTER_T, order.map(([ctx, i]) => row(roleKey("x", SEED), pointer(ctx, i, ref, "x", tg.ref(SEED)))));
  };
  function large(third: boolean) {
    const U1 = unhex(bodyHex(copies(5_460, 0)));
    const U2 = unhex(bodyHex(copies(5_461, 2)));
    const names = third ? ["X", "Y", "Z"] : ["X", "Y"];
    const src = (name: string) => Buffer.from(name).toString("hex");
    const slot = names.map((name) => {
      const S = store();
      const q = (t: string) => qHex(src(name), "01", "01", null, "incoming", RT, roleKey("x", t));
      if (name === "Y") offerFresh(S, q(SEED), answerFor(copies(5_461, 2), sha(U2)), [U2]);
      else offerFresh(S, q(SEED), answerFor(copies(5_460, 0), sha(U1)), [U1]);
      for (const t of [sha(U1), sha(U2)]) offerFresh(S, q(t), NEG_EMPTY);
      return column(name, coords(src(name), "01"), S, [], { on: false }, 100);
    });
    return { slot, u1: sha(U1), u2: sha(U2) };
  }
  const ALWAYS = rule0([[MATCH(lit(TRUE)), "suppress"]], "ignore");

  test("two decisions, 10,921 predicate runs and hits even under a third name; all 16,381 links", () => {
    for (const third of [false, true]) {
      const g = large(third);
      const meter = new DemandsWork();
      const run = ok(correctByRule(dOf(SEED), rolesOf("x"), ALWAYS, null, g.slot, meter));
      const fl = inspectCorrection(run);
      assert.deepEqual([fl.visits, demandCount(fl.demands), fl.pairs, fl.occurrences, fl.links], [3, third ? 9 : 6, 2, 10_921, third ? 16_381 : 10_921]);
      const cw = meter.correct;
      // One site: one run and one hit per position; one step per literal and one per test.
      assert.deepEqual([cw.judgments, cw.rules.entries, cw.rules.predicateRuns, cw.rules.hits, cw.rules.expressions.executed],
        [2, 10_921, 10_921, 10_921, 10_921 + 2]);
      const y = [g.u1, g.u2].sort()[0] === g.u2 ? 0 : 1;
      const j = correctionJudgment(run, y)!;
      assert.equal(inspectJudgment(j).entries, 5_461);
      // Both context-bearing positions lead to their Pointer and group index.
      assert.deepEqual([entryOf(j, 0).context, entryOf(j, 1).context, entryOf(j, 2).context], ["c", "c", null]);
      const w = judgmentSite(j, 0, 0).witnesses;
      assert.deepEqual([w.length, w[0], w[5_460]], [5_461, 0, 5_460]);
      assert.deepEqual(correctionRow(run, 1, 5_459), { decision: y, occurrence: 0, position: 0 });
      assert.deepEqual(correctionRow(run, 1, 5_460), { decision: y, occurrence: 1, position: 1 });
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 6: named small faults. Each test is small and runs alone on unchanged source first,
// then alone on a disposable mutant. The keyed callbacks bound every faulty traversal.

describe("named faults", () => {
  const uses = () => ok(correctByRule(dOf(f), ROLES2(), USES, null, twoPaths().slot));
  const quotes = () => ok(correctByRule(dOf(f), ROLES2(), QUOTES, null, twoPaths().slot));
  /** The rule's reach of a under one edit at f, by a real run. */
  const reachesA = (rule: BoundRule, vary: (s: Stores) => void) => {
    const x = twoPaths(ORIGINAL, "LR", vary);
    const meter = new DemandsWork();
    correctByRule(dOf(f), ROLES2(), rule, null, x.slot, meter);
    return { asked: askedAt(x.log, ...atA), meter };
  };

  test("fault: follow the fallback instead of the winner", () => {
    // Under "quotes" a → f is ignored by test 0 although the fallback disputes.
    const x = twoPaths();
    ok(correctByRule(dOf(f), ROLES2(), QUOTES, null, x.slot));
    assert.ok(!askedAt(x.log, ...atA));
  });

  test("fault: use a constant below the first visit", () => {
    assert.equal(trace(uses(), twoName).decisions, USES13.decisions);
  });

  test("fault: decide before all roles arrive", () => {
    assert.deepEqual(judged(correctionJudgment(uses(), 0)!), W.usesAF);
  });

  test("fault: count store copies as occurrences", () => {
    const meter = new DemandsWork();
    const run = ok(correctByRule(dOf(f), ROLES2(), USES, null, twoPaths().slot, meter));
    assert.deepEqual([inspectJudgment(correctionJudgment(run, 0)!).entries, meter.correct.rules.entries, meter.correct.rules.predicateRuns], [3, 7, 49]);
  });

  test("fault: lose one contribution", () => {
    assert.deepEqual(correctionOccurrences(uses(), 0).map((o) => [o.position, o.links.map((l) => [l.demand, l.row])]), OCC.af);
  });

  test("fault: put group entries in response order", () => {
    const j = judged(correctionJudgment(uses(), 0)!);
    assert.deepEqual([j.positions, j.sites[1]], [[0, 1, 2], [[0, 1], [2]]]);
  });

  test("fault: merge pairs by source", () => {
    const t = trace(uses(), twoName);
    assert.deepEqual(t.rows.map((r) => r[0]), ["a>f", "c>b", "c>a", "b>f", "d>c"]);
  });

  test("fault: skip a pair to a seed", () => {
    const rule = rule0([[and(eq(field(ROW, "target"), lit(refV(a))), MATCH(eq(field(P, "role"), lit(txt("uses"))))), "ignore"]], "dispute");
    const run = ok(correctByRule(dOf(f, c), ROLES2(), rule, null, twoPaths().slot));
    assert.deepEqual(trace(run, twoName).rows.map((r) => r[0]), ["b>f", "d>c", "a>f", "c>b", "c>a"]);
  });

  test("fault: require every sibling for a pair-only rule", () => {
    assert.equal(reachesA(RULES.P, (s) => withhold(s.L, LQ)).asked, true);
  });

  test("fault: overlook a hidden matching site", () => {
    const x = reachesA(RULES.H, (s) => withhold(s.L, LQ));
    assert.deepEqual([x.asked, x.meter.correct.blocked], [false, 1]);
  });

  test("fault: check just one role for failures", () => {
    assert.equal(reachesA(RULES.H, (s) => withhold(s.L, LU)).asked, false);
  });

  test("fault: check just one component for failures", () => {
    assert.equal(reachesA(RULES.H, (s) => withhold(s.R, RQ)).asked, false);
  });

  test("fault: block later visits after a failed one", () => {
    const x = twoPaths(ORIGINAL, "LR", (s) => s.R.answers.set(clean(qLR("R", "quotes", a)), () => ({ response: null, candidates: [] })));
    assert.equal(reason(correctByRule(dOf(f), ROLES2(), USES, null, x.slot)), "incomplete");
    assert.ok(askedAt(x.log, ...atC) && askedAt(x.log, ...atD));
  });

  test("fault: block on inventory disagreement", () => {
    assert.equal(reachesA(RULES.H, EDITS["instead change only L's qualification for quotes"]!).asked, true);
  });

  test("fault: repair an omitted row from its body", () => {
    assert.equal(reachesA(RULES.S, EDITS["also omit a from R's quotes answer, keeping b"]!).asked, false);
  });

  test("fault: lose a failed encounter", () => {
    const there = twoPaths(ORIGINAL, "LR", (s) => withhold(s.L, LQ, [NOTE1, NOTE2]));
    assert.equal(symbolic(RULES.H, dOf(f), there.slot), "identity-conflict");
  });

  test("fault: use encounter order as decisions order", () => {
    const run = uses();
    const pair = new Map(inspectValue(judgmentPair(correctionJudgment(run, 3)!)).value as readonly (readonly [string, { address: Uint8Array }])[]);
    assert.deepEqual([twoName(hex(pair.get("source")!.address)), twoName(hex(pair.get("target")!.address))], ["b", "f"]);
  });

  test("fault: discard an ignored judgment", () => {
    assert.deepEqual(judged(correctionJudgment(quotes(), 0)!), W.quotesAF);
  });

  test("fault: reset steps between pairs", () => {
    assert.equal(lowered(USES, { steps: 346 }).r, "limit");
  });

  test("fault: reset comparison components between pairs", () => {
    assert.equal(lowered(USES, { components: 59 }).r, "limit");
  });

  test("fault: reset arithmetic between pairs", () => {
    assert.equal(lowered(ARITH, { units: 83 }).r, "limit");
  });
});
