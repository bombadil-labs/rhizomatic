// Slice 3.27 (docs/alg2/3-27-parts.md): who cited this inference? One authorized whole-and-parts
// discovery (spec/alg2/08-discovery.md §§1–2, 5 and 7; discovery §§1, 7–9; coverage §§6–12).
//
// Every request, body, typed response, receipt, observation, proof and expected Set below is
// assembled by the hand encoder and signer of ./hand.ts. Each published length, Ref and hash of
// discovery §9 is checked against hand bytes before the witness sees anything. The demand
// schedule of each case is written out by hand from the §9 tables and 3.27 §§2–4 (visits, exposed
// positions, then pointers in slot order, then each target in increasing position order with
// roles in Text order and components in slot order). The response at each scheduled question is
// derived by hand from chapter 04 §2: pointers(t) lists every authored pointer of t if the store
// holds t; incoming {role, target} lists every pointer of a held body with exactly that role and
// tagged target; rows in Pointer order (context None first, then Text, position, Ref). Counts,
// links, misses and delivered octets are derived from those hand tables, in the comments beside
// each check. Each callback is keyed: it accepts exactly the listed inputs, throws on anything
// else, records its route and exact argument, and stops any faulty traversal by a finite guard.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { acquire, type Column, type StrictAnswer } from "../src/acquire.ts";
import { inspectCoverage, type Lookup, type RosterEntry } from "../src/coverage.ts";
import { demandAt, demandCount, DemandsWork } from "../src/demands.ts";
import {
  discover, discoveryValue, discoverParts, inspectParts, isPartsDiscovery, partsContributors, partsDemand, partsIncomingDemand, partsMisses,
  partsPointersDemand, partsTarget, partsValue, partsVisit, type PartsDiscovery, type PartsDiscoveryResult,
} from "../src/discover.ts";
import { encodeRequest, isRequest } from "../src/request.ts";
import { inspectResponse, rowEvidence } from "../src/response.ts";
import { strictValue } from "../src/strict.ts";
import {
  checkExpression, checkOperation, encodeValue, ExpressionWork, incomingTargetKeys, inspectValue, makeValue, pointersKeys,
  runExpression, runOperation, setSize, type Value, ValueWork, type ValueInput, type ValueType,
} from "../src/value.ts";
import { runDiscoverParts } from "../src/internal/decisions.ts";
import { LIMITS } from "../src/internal/totals.ts";
import { ExecutionLimit, FRACTION_BUDGET } from "../src/restricted.ts";
import {
  ar, author, bodyHex, bs, clean, COVERAGE, hex, INCOMING_T, J, K, OBSERVATION, observation, pointer, POINTER_T, qHex, rec,
  receipt, REF_KEY_T, refKey, response, row, sha, tg, tx, unhex, wrap, type BodySpec,
} from "./hand.ts";

// ---------------------------------------------------------------------------------------------
// Hand encodings (05 §§1–3)

const HEAD = "85" + tx("rhizomatic.value") + "02" + tx("preview.1");
/** A standalone Set(Pointer) with its rows already in Pointer order. */
const pointerSet = (rows: readonly string[]) => HEAD + ar("0d", POINTER_T) + ar(...rows);
/** A standalone Set({ref Ref}) with its Refs already in value order. */
const refSet = (refs: readonly string[]) => HEAD + ar("0d", rec(["ref", "06"])) + ar(...refs.map((r) => ar(bs(r))));
const RT = INCOMING_T.rt;
const EMPTY_RESULT = pointerSet([]);

/** Handoff §4: K's receipt [q, qual, digest] and J's observation [q, K, token, [Z]]; the pin is the observation's Ref. */
function stipulated(q: string, resp: string | null, token = "01", qual = "01") {
  const z = wrap(K, COVERAGE, receipt(q, qual, resp === null ? null : sha(resp)));
  const o = wrap(J, OBSERVATION, observation(q, K, token, [sha(z)]));
  return { z, o, pin: sha(o) };
}

// ---------------------------------------------------------------------------------------------
// Keyed routes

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

interface Coords { readonly source: Uint8Array; readonly revision: Uint8Array; readonly boundary: Uint8Array; readonly cutoffs: readonly [] }
const coords = (source: string, revision: string): Coords => ({ source: unhex(source), revision: unhex(revision), boundary: unhex("01"), cutoffs: [] });

/** The finite callback guard of the small cases. */
const GUARD = 400;

/** A column whose three functions accept only the inputs listed in its store. */
function column(name: string, c: Coords, s: Store, log: Call[], guardAt = GUARD): Column {
  const guard = () => { if (log.length >= guardAt) throw new Error("the callback guard stopped a traversal"); };
  return {
    name, ...c,
    pins: function (this: unknown, ...args: unknown[]) {
      plain(this, args);
      guard();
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
      guard();
      const ref = args[0];
      assert.ok(ref instanceof Uint8Array && ref.length === 32);
      const k = hex(ref);
      log.push({ route: name, kind: "lookup", arg: k });
      const f = s.held.get(k);
      if (f === undefined) throw new Error(`unlisted Ref at ${name}'s lookup`);
      const h = f();
      return h === null ? null : { bodies: h.bodies, proofs: h.proofs };
    } as Lookup,
    answer: function (this: unknown, ...args: unknown[]) {
      plain(this, args);
      guard();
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
/** Offer q with fresh stipulated evidence for resp. */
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
function seedsOf(...refs: string[]): Value {
  const r = makeValue(SEEDS_T, refs.map((h): ValueInput => [["ref", { kind: "ref", address: unhex(h) }]]), new ValueWork());
  assert.ok(r.ok, "fixture seeds");
  return r.value;
}
function rolesOf(...roles: string[]): Value {
  const r = makeValue(ROLES_T, roles.map((x): ValueInput => [["role", { kind: "text", value: x }]]), new ValueWork());
  assert.ok(r.ok, "fixture roles");
  return r.value;
}
const bytesOf = (v: Value) => hex(encodeValue(v).bytes);
const calls = (log: Call[], kind: Call["kind"]) => log.filter((c) => c.kind === kind);

function ok(r: PartsDiscoveryResult): PartsDiscovery {
  assert.ok(r.ok, `expected a discovery, got ${r.ok ? "" : r.reason}`);
  assert.ok(isPartsDiscovery(r.run));
  return r.run;
}
const reason = (r: PartsDiscoveryResult) => (r.ok ? "passed" : r.reason);
const outcome = (r: ReturnType<typeof runDiscoverParts>) => r.outcome;

/** Everything a reader recovers from a run, by direct access. */
function summary(run: PartsDiscovery) {
  const f = inspectParts(run);
  return {
    bytes: bytesOf(f.value),
    reached: bytesOf(f.reached),
    visits: Array.from({ length: f.visits }, (_, i) => hex(partsVisit(run, i).ref)),
    groups: Array.from({ length: f.rows }, (_, r) => partsContributors(run, r).map((x) => [x.demand, x.row])),
    misses: partsMisses(run),
  };
}
/** Each visit's targets: null for the whole Ref or the position, with its pointers contributors. */
const targetsOf = (run: PartsDiscovery) => Array.from({ length: inspectParts(run).visits }, (_, i) =>
  Array.from({ length: partsVisit(run, i).targets }, (_, x) => {
    const t = partsTarget(run, i, x);
    return [t.position, t.contributors.map((y) => [y.demand, y.row])];
  }));
/** The q of every demand in demand order. */
const questionsOf = (run: PartsDiscovery) => {
  const d = inspectParts(run).demands;
  return Array.from({ length: demandCount(d) }, (_, p) => hex(encodeRequest(demandAt(d, p).request)));
};

// ---------------------------------------------------------------------------------------------
// Bodies and the hand model of chapter 04 §2

interface Body { readonly spec: BodySpec; readonly bytes: Uint8Array; readonly ref: string }
const body = (spec: BodySpec): Body => {
  const bytes = unhex(bodyHex(spec));
  return { spec, bytes, ref: sha(bytes) };
};

/** One row in Pointer order: context None first, then context Text, then position, then Ref. */
interface Hit { readonly key: string; readonly ctx: string | null; readonly pos: number; readonly b: Body; readonly role: string; readonly target: string }
const pointerOrder = (x: Hit, y: Hit) => {
  if ((x.ctx === null) !== (y.ctx === null)) return x.ctx === null ? -1 : 1;
  if (x.ctx !== null && x.ctx !== y.ctx) return x.ctx! < y.ctx! ? -1 : 1;
  return x.pos - y.pos || (x.b.ref < y.b.ref ? -1 : x.b.ref > y.b.ref ? 1 : 0);
};
/** The standalone response and the distinct supporting bodies of a list of hits under one key type. */
function answerOf(keyT: string, hits: Hit[]) {
  hits.sort(pointerOrder);
  const resp = response(keyT, POINTER_T, hits.map((h) => row(h.key, pointer(h.ctx, h.pos, h.b.ref, h.role, h.target))));
  const bodies: Uint8Array[] = [];
  for (const h of hits) if (!bodies.includes(h.b.bytes)) bodies.push(h.b.bytes);
  return { resp, bodies, rows: hits.length };
}
/** pointers(t) in a store: every authored pointer of t if the store holds t. */
function pointersAnswer(held: readonly Body[], t: string) {
  const hits: Hit[] = [];
  for (const b of held) {
    if (b.ref !== t) continue;
    b.spec.pointers.forEach(([role, target, ctx], pos) => hits.push({ key: refKey(t), ctx, pos, b, role, target }));
  }
  return answerOf(REF_KEY_T, hits);
}
/** incoming {role, target} in a store: every pointer of a held body with exactly that role and tagged target. */
function incomingAnswer(held: readonly Body[], role: string, target: string) {
  const hits: Hit[] = [];
  for (const b of held) {
    b.spec.pointers.forEach(([r, tgt, ctx], pos) => {
      if (r === role && clean(tgt) === clean(target)) hits.push({ key: ar(tx(role), target), ctx, pos, b, role: r, target: tgt });
    });
  }
  return answerOf(RT, hits);
}

/** A component: its name, ASCII source, revision and the bodies it holds. */
interface Comp { readonly name: string; readonly src: string; readonly rev: string; readonly held: readonly Body[] }
const qPointers = (c: Comp, t: string) => qHex(c.src, c.rev, "01", null, "pointers", REF_KEY_T, refKey(t));
const qIncoming = (c: Comp, role: string, target: string) => qHex(c.src, c.rev, "01", null, "incoming", RT, ar(tx(role), target));

/** One scheduled demand: its component, q and hand-derived answer. */
interface Planned { readonly comp: Comp; readonly q: string; readonly resp: string; readonly bodies: Uint8Array[]; readonly rows: number }
/**
 * The demand schedule of 3.27 by hand: at each visit (a Ref and its exposed positions, given by the
 * case) pointers on every component, then incoming at Ref(t) and at Occurrence(t, i) for each
 * listed i, roles in the given (Text) order, components in slot order.
 */
function schedule(comps: readonly Comp[], roles: readonly string[], visits: readonly (readonly [string, readonly number[]])[]): Planned[] {
  const out: Planned[] = [];
  for (const [t, exposed] of visits) {
    for (const c of comps) {
      const a = pointersAnswer(c.held, t);
      out.push({ comp: c, q: qPointers(c, t), resp: a.resp, bodies: a.bodies, rows: a.rows });
    }
    for (const target of [tg.ref(t), ...exposed.map((i) => tg.occ(t, i))]) {
      for (const role of roles) {
        for (const c of comps) {
          const a = incomingAnswer(c.held, role, target);
          out.push({ comp: c, q: qIncoming(c, role, target), resp: a.resp, bodies: a.bodies, rows: a.rows });
        }
      }
    }
  }
  return out;
}

/** Stores offering every planned demand with fresh stipulated evidence, then a variation. */
function stores(comps: readonly Comp[], plan: readonly Planned[], vary: (s: Record<string, Store>) => void = () => {}, guardAt = GUARD) {
  const log: Call[] = [];
  const S: Record<string, Store> = Object.fromEntries(comps.map((c) => [c.name, store()]));
  for (const p of plan) offerFresh(S[p.comp.name]!, p.q, p.resp, p.bodies);
  vary(S);
  const cols = comps.map((c) => column(c.name, coords(c.src, c.rev), S[c.name]!, log, guardAt));
  return { log, S, slot: cols, reversed: cols.slice().reverse() };
}

// ---------------------------------------------------------------------------------------------
// §9: which store exposed the position and which found its citation?

const f9 = body({ pointers: [["finding", tg.text("result"), null]] });
const a9 = body({ pointers: [["uses", tg.ref(f9.ref), "c"], ["inference", tg.text("narrow"), null]] });
const g9 = body({ pointers: [["uses", tg.occ(a9.ref, 1), null]] });
const h9 = body({ pointers: [["uses", tg.ref(g9.ref), null]] });
const j9 = body({ pointers: [["uses", tg.occ(a9.ref, 9), null]] });

const L9: Comp = { name: "L", src: "4c", rev: "01", held: [f9, a9, h9] };
const R9: Comp = { name: "R", src: "52", rev: "01", held: [g9, j9] };
// By hand from the §9 tables: visit f exposes 0, a exposes 0 and 1, g exposes 0, h exposes 0.
const VISITS9 = [[f9.ref, [0]], [a9.ref, [0, 1]], [g9.ref, [0]], [h9.ref, [0]]] as const;
const PLAN9 = schedule([L9, R9], ["uses"], VISITS9);
const PLAN9R = schedule([R9, L9], ["uses"], VISITS9);
const nine = (vary?: (s: Record<string, Store>) => void) => stores([L9, R9], PLAN9, vary);

const P9 = {
  g: pointer(null, 0, g9.ref, "uses", tg.occ(a9.ref, 1)),
  h: pointer(null, 0, h9.ref, "uses", tg.ref(g9.ref)),
  a: pointer("c", 0, a9.ref, "uses", tg.ref(f9.ref)),
};
const TABLE9: [string, string, number, string][] = [
  ["f", hex(f9.bytes), 90, "21062aaee092a24b81ec054a41d2819704810201e0ed72af0cd34f602555cbe5"],
  ["a", hex(a9.bytes), 136, "12de615a2367389cc09556008c2857587b32307c30263e449696b654c7455dde"],
  ["g", hex(g9.bytes), 115, "04172bbba60cfa9893d696a62cd08f8b2d9893a5d430665657ac4014d7d169cd"],
  ["h", hex(h9.bytes), 114, "9655220119a147398c0ee4310b344d0d8135674286308239df7d97c42f524201"],
  ["j", hex(j9.bytes), 115, "7bd01ab3a1a82591a072d9fed5410c23eef7bd312280d5928fd62c5eb4283ffa"],
  ["Questions", PLAN9.map((p) => p.q).join(""), 2734, "c31c5f934aa414a3ab527d5bca7e305fc0e4fb66dff42685391d4b834626ed71"],
  ["Pins", PLAN9.map((p) => stipulated(p.q, p.resp).pin).join(""), 832, "9f942c08dbcb08bccc82dd55ed3da7eaaca344a2697d44b1f2922fd1afb473e8"],
  ["Responses", PLAN9.map((p) => p.resp).join(""), 3794, "ca073c3a5f8b251c52512e42dfeb899cc151d84223da7ff3938c886f0651ea3e"],
  // Reached in value order by Ref octets: g (04…), a (12…), f (21…), h (96…).
  ["Reached", refSet([g9.ref, a9.ref, f9.ref, h9.ref]), 181, "6d786bae1fa5d14ebf56dfd56120bb453e4b12c17e6b7531c3f97d877e13cff5"],
  // Context None first: g and h at 0 by Ref, then a at 0 with Some("c").
  ["Result", pointerSet([P9.g, P9.h, P9.a]), 323, "a5ce00a495c48a23bf6e61296140ec65d2126af8bdde34017dcec30a6c24ba80"],
  ["q6", PLAN9[6]!.q, 93, "ad7c9026876c5fac2c32b95c7def610b31034ae4f83f0c64778b1585ffa509d3"],
  ["response6", PLAN9[6]!.resp, 316, "dc960254ff87afd0b528133a40f67081862974e3c4a8960de431868b27d3a500"],
  ["q13", PLAN9[13]!.q, 111, "f26a7ee740ab197a8190102de2916cdea2dcdb34eab1b3b12392b4d06c7df4d2"],
  ["response13", PLAN9[13]!.resp, 239, "050c9ce43ad03b1690dd9e6aaac3f17e4f59d97601936456cfa5f952fd65e99c"],
  ["Reversed Questions", PLAN9R.map((p) => p.q).join(""), 2734, "d45dc4b8c06336305774381bdb9919ba1bd7b29167bcdc825ab2b8c2a933ea87"],
  ["Reversed Pins", PLAN9R.map((p) => stipulated(p.q, p.resp).pin).join(""), 832, "25218c5ac805886ce46191c0506cbd26e79101dc8f88c1acd8dc0f87e8215a8a"],
  ["Reversed Responses", PLAN9R.map((p) => p.resp).join(""), 3794, "4df6024de7f42e9a595086f2be778b10e307260b12c7e8ebd40dbad664253bb4"],
];
const published9 = (name: string) => clean(TABLE9.find((x) => x[0] === name)![1]);
// The nonempty demands by hand: 0 f@0 (L), 2 a at f (L), 6 a's two pointers (L), 13 g (R), 15 g@0 (R), 16 h (L), 20 h@0 (L).
const NONEMPTY9 = [0, 2, 6, 13, 15, 16, 20];
const MISSES9 = Array.from({ length: 26 }, (_, p) => p).filter((p) => !NONEMPTY9.includes(p));
// The result in Pointer order g, h, a: g from (13,0), h from (16,0), a from (2,0).
const GROUPS9 = [[[13, 0]], [[16, 0]], [[2, 0]]];
// Targets of each visit: the whole Ref, then each exposed position with its pointers contributors.
const TARGETS9 = [
  [[null, []], [0, [[0, 0]]]],
  [[null, []], [0, [[6, 1]]], [1, [[6, 0]]]],
  [[null, []], [0, [[15, 0]]]],
  [[null, []], [0, [[20, 0]]]],
];

// Copy: both revisions 02 and R also holds a.
const L9c: Comp = { ...L9, rev: "02" };
const R9c: Comp = { ...R9, rev: "02", held: [g9, j9, a9] };
const PLAN9C = schedule([L9c, R9c], ["uses"], VISITS9);
// Absent seed body: both revisions 03, L without f; f exposes nothing.
const L9a: Comp = { ...L9, rev: "03", held: [a9, h9] };
const R9a: Comp = { ...R9, rev: "03" };
const VISITS9A = [[f9.ref, []], [a9.ref, [0, 1]], [g9.ref, [0]], [h9.ref, [0]]] as const;
const PLAN9A = schedule([L9a, R9a], ["uses"], VISITS9A);
// Second role: inference before uses in Text order, original bindings.
const PLAN9S = schedule([L9, R9], ["inference", "uses"], VISITS9);
const VARIANTS9: [string, Planned[], number, string, string, number, string][] = [
  ["Copy", PLAN9C, 26, "d77896138904646fd86871a8c8183430bc8ece4857d9c75aa0bb0998abd5861a",
    "a846d45ff3c8f692a94643b33e6ad4a051d0a932056354e4cce4b4c576de9bc2", 832, "263545a0343d03682d5f0d22361321fa9bc6a26edd7048d448e322751772c2b4"],
  ["Absent seed body", PLAN9A, 24, "b3a1c37486028e007330b11bd712d49490f452d4a417a558f5b2709785067e7d",
    "3d84a1989202698c59c3935a983f85ea5c94cdab1d95df5d0e122c8cc099e526", 768, "ff036ad3c55323355e39be5c8551615ce7011aab39cfde7fac40dd4e91841f3f"],
  ["Second role", PLAN9S, 44, "70680c9fe5ca9d35e39112c72b84c5a0b9702c857ff0d91c0ac52d82483dc636",
    "a3176323cf24c667d29f6b2c732fd7f469a22fb6130b06180904ba17fd11d1d6", 1_408, "b3ce188d4acb4c2dd4ea73ec94f4ea04b76068531c31f0d0f11c029e43e7c5fd"],
];

describe("discovery §9 lengths, Refs and hashes, by hand", () => {
  test("every item of the §9 tables, before any witness call", () => {
    for (const [name, h, octets, digest] of TABLE9) assert.deepEqual([unhex(h).length, sha(h)], [octets, digest], name);
    assert.ok(g9.ref < a9.ref && a9.ref < f9.ref && f9.ref < h9.ref, "the Ref order of the reached Set");
    assert.equal(PLAN9.length, 26);
    assert.deepEqual(PLAN9.map((p, i) => (p.rows > 0 ? i : -1)).filter((i) => i >= 0), NONEMPTY9);
    // Demand 6: position 1 (context None) before position 0 (context Some "c"). Demand 7 misses.
    assert.deepEqual([PLAN9[6]!.rows, PLAN9[7]!.rows, PLAN9[13]!.comp.name], [2, 0, "R"]);
    // Reversed: adjacent demand numbers exchanged throughout.
    for (let p = 0; p < 26; p += 1) assert.equal(PLAN9R[p]!.q, PLAN9[p ^ 1]!.q);
    // No discovery question mentions position 9; the exact lookup there in R finds j.
    assert.ok(!PLAN9.some((p) => p.q.includes(clean(tg.occ(a9.ref, 9)))));
    assert.equal(incomingAnswer(R9.held, "uses", tg.occ(a9.ref, 9)).rows, 1);
  });

  test("Copy, the absent seed body and the second role, by hand", () => {
    for (const [name, plan, demands, qd, rd, pins, pd] of VARIANTS9) {
      assert.equal(plan.length, demands, name);
      assert.equal(sha(plan.map((p) => p.q).join("")), qd, name);
      assert.equal(sha(plan.map((p) => p.resp).join("")), rd, name);
      const pinBytes = plan.map((p) => stipulated(p.q, p.resp).pin).join("");
      assert.deepEqual([unhex(pinBytes).length, sha(pinBytes)], [pins, pd], name);
    }
    // Copy: the two new hits are 3 and 7.
    assert.deepEqual(PLAN9C.map((p, i) => (p.rows > 0 ? i : -1)).filter((i) => i >= 0), [0, 2, 3, 6, 7, 13, 15, 16, 20]);
    // Absent seed body: visits start at 0, 4, 12 and 18; pointers hits at 4, 13 and 18; the citations at 2, 11 and 14.
    assert.deepEqual(PLAN9A.map((p, i) => (p.rows > 0 ? i : -1)).filter((i) => i >= 0), [2, 4, 11, 13, 14, 18]);
    // Second role: pointers at 0, 10, 25, 34; every inference question misses; the citations at 4, 23 and 28.
    assert.deepEqual(PLAN9S.map((p, i) => (p.rows > 0 ? i : -1)).filter((i) => i >= 0), [0, 4, 10, 23, 25, 28, 34]);
  });
});

describe("discovery §9 who exposed the position and who found its citation", () => {
  test("two batches per visit, every request and miss, 26 demands, 52 lookups, 111 candidates, 30,314 octets, five positions, three hits, 28 nodes", () => {
    // Derived by hand before the call.
    const octets = PLAN9.reduce((x, p) => x + delivered(p.q, p.resp, p.bodies), 0);
    assert.equal(octets, 30_314);
    // Each demand: two lookup replies of one body and one proof; plus one supporting body at each nonempty demand.
    assert.equal(26 * 2 * 2 + NONEMPTY9.length, 111);
    assert.equal(9 + 6 * 3 + 1, 28);
    const w = nine();
    const meter = new DemandsWork();
    const run = ok(discoverParts(seedsOf(f9.ref), rolesOf("uses"), null, w.slot, meter));
    assert.deepEqual(summary(run), {
      bytes: published9("Result"), reached: published9("Reached"), visits: [f9.ref, a9.ref, g9.ref, h9.ref], groups: GROUPS9, misses: MISSES9,
    });
    assert.deepEqual(targetsOf(run), TARGETS9);
    assert.equal(questionsOf(run).join(""), published9("Questions"));
    assert.equal(calls(w.log, "lookup").map((c) => c.arg).filter((_, i) => i % 2 === 0).join(""), published9("Pins"));
    const ds = inspectParts(run).demands;
    assert.equal(Array.from({ length: 26 }, (_, p) => {
      const e = demandAt(ds, p);
      assert.ok(e.mode === "strict");
      return hex(inspectResponse(e.response).bytes);
    }).join(""), published9("Responses"));
    assert.deepEqual([meter.demands, meter.lookups, meter.verifications, meter.candidates, meter.octets], [26, 52, 52, 111, 30_314]);
    assert.deepEqual([meter.discover.positions, meter.discover.received, meter.discover.nodes, meter.discover.rows, meter.discover.contributors],
      [5, 3, 28, 3, 3]);
    assert.deepEqual([meter.discover.pointerRows, meter.discover.positionLinks, meter.discover.visits, meter.discover.rowChecks,
      meter.discover.rowCheckEntries, meter.discover.reserved], [5, 5, 4, 1, 26, 26]);
    // 4 visits, 2 names, 26 sizes, 19 misses, 4 bounds and 6 incoming link entries.
    // Add two visit tables of 5, 9 targets, 10 bounds, 10 position link entries and 26 reverse links.
    assert.deepEqual([meter.discover.seeds, meter.discover.marks, meter.discover.retained], [1, 3, 126]);
    // The calls, batch by batch: pins of the batch, then its answers, then two lookups per demand.
    const routes = (lo: number, hi: number) => PLAN9.slice(lo, hi).map((p) => p.comp.name);
    const batch = (lo: number, hi: number) => [
      ...routes(lo, hi).map((r) => [r, "pins"]), ...routes(lo, hi).map((r) => [r, "answer"]),
      ...routes(lo, hi).flatMap((r) => [[r, "lookup"], [r, "lookup"]]),
    ];
    assert.deepEqual(w.log.map((c) => [c.route, c.kind]),
      [[0, 2], [2, 6], [6, 8], [8, 14], [14, 16], [16, 20], [20, 22], [22, 26]].flatMap(([lo, hi]) => batch(lo!, hi!)));
    assert.deepEqual(calls(w.log, "answer").map((c) => c.arg), PLAN9.map((p) => clean(p.q)));
    // Direct access to every demand: pointers by visit and component, incoming by visit, target, role and component.
    const vis = [[0, 1], [1, 2], [2, 1], [3, 1]] as const;
    for (const [i, p] of vis) {
      const first = partsVisit(run, i).first;
      assert.deepEqual([partsVisit(run, i).demands, partsVisit(run, i).targets], [2 + 2 * (1 + p), 1 + p]);
      for (let k = 0; k < 2; k += 1) {
        assert.deepEqual(partsPointersDemand(run, i, k), { demand: first + k, rows: PLAN9[first + k]!.rows });
        assert.deepEqual(partsDemand(run, first + k), { visit: i, index: "pointers", component: k, target: null, role: null, rows: PLAN9[first + k]!.rows });
        for (let x = 0; x <= p; x += 1) {
          const d = first + 2 + 2 * x + k;
          assert.deepEqual(partsIncomingDemand(run, i, x, 0, k), { demand: d, rows: PLAN9[d]!.rows });
          assert.deepEqual(partsDemand(run, d), { visit: i, index: "incoming", component: k, target: x, role: 0, rows: PLAN9[d]!.rows });
        }
      }
    }
  });

  test("both directions of the trace from g to a at position 1", () => {
    const w = nine();
    const run = ok(discoverParts(seedsOf(f9.ref), rolesOf("uses"), null, w.slot));
    const ds = inspectParts(run).demands;
    const before = w.log.length;
    // From the result: g at row 0 came from (13,0).
    const [g] = partsContributors(run, 0);
    assert.deepEqual(g, { demand: 13, row: 0 });
    const asked = partsDemand(run, 13);
    assert.deepEqual(asked, { visit: 1, index: "incoming", component: 1, target: 2, role: 0, rows: 1 });
    assert.equal(inspectParts(run).names[asked.component], "R");
    const e13 = demandAt(ds, 13);
    assert.ok(e13.mode === "strict");
    assert.equal(hex(encodeRequest(e13.request)), published9("q13"));
    assert.equal(hex(inspectResponse(e13.response).bytes), published9("response13"));
    const ev13 = rowEvidence(e13.response, 0);
    assert.deepEqual([hex(ev13.ref), hex(ev13.body), ev13.position], [g9.ref, hex(g9.bytes), 0]);
    // The asked target is position 1 of a, exposed by L's row 0 at demand 6.
    const target = partsTarget(run, asked.visit, asked.target!);
    assert.deepEqual([hex(target.ref), target.position, target.contributors], [a9.ref, 1, [{ demand: 6, row: 0 }]]);
    const e6 = demandAt(ds, 6);
    assert.ok(e6.mode === "strict");
    assert.equal(hex(encodeRequest(e6.request)), published9("q6"));
    assert.equal(hex(inspectResponse(e6.response).bytes), published9("response6"));
    assert.equal(partsDemand(run, 6).component, 0);
    const ev6 = rowEvidence(e6.response, 0);
    assert.deepEqual([hex(ev6.ref), hex(ev6.body), ev6.position], [a9.ref, hex(a9.bytes), 1]);
    // The pins of both demands: the observation Refs of their evidence.
    for (const d of [6, 13]) {
      const e = demandAt(ds, d);
      assert.ok(e.mode === "strict");
      const issuers = inspectCoverage(e.coverage).issuers;
      assert.deepEqual(issuers.map((x) => hex(x.observation.ref)), [stipulated(PLAN9[d]!.q, PLAN9[d]!.resp).pin]);
    }
    // The other direction: a's position 1 leads to its pointers row and to the incoming demand asking about it.
    const back = partsTarget(run, 1, 2);
    assert.deepEqual(back.contributors, [{ demand: 6, row: 0 }]);
    assert.deepEqual(partsIncomingDemand(run, 1, 2, 0, 1), { demand: 13, rows: 1 });
    assert.deepEqual(partsIncomingDemand(run, 1, 2, 0, 0), { demand: 12, rows: 0 });
    // Position 0 of a: (6,1), context Some("c") in the authored pointer.
    const e = rowEvidence(e6.response, 1);
    assert.deepEqual([e.position, partsTarget(run, 1, 1).contributors], [0, [{ demand: 6, row: 1 }]]);
    // No callback during inspection.
    assert.equal(w.log.length, before);
  });

  test("the reversed slot exchanges adjacent demand numbers in every link and keeps reached and result bytes", () => {
    const w = stores([L9, R9], PLAN9);
    const run = ok(discoverParts(seedsOf(f9.ref), rolesOf("uses"), null, w.reversed));
    assert.deepEqual(summary(run), {
      bytes: published9("Result"), reached: published9("Reached"), visits: [f9.ref, a9.ref, g9.ref, h9.ref],
      groups: GROUPS9.map((g) => g.map(([d, r]) => [d! ^ 1, r])), misses: MISSES9.map((p) => p ^ 1).sort((x, y) => x - y),
    });
    assert.deepEqual(targetsOf(run), TARGETS9.map((v) => v.map(([pos, cs]) => [pos, (cs as number[][]).map(([d, r]) => [d! ^ 1, r])])));
    assert.equal(questionsOf(run).join(""), published9("Reversed Questions"));
    assert.equal(calls(w.log, "lookup").map((c) => c.arg).filter((_, i) => i % 2 === 0).join(""), published9("Reversed Pins"));
    const ds = inspectParts(run).demands;
    assert.equal(Array.from({ length: 26 }, (_, p) => {
      const e = demandAt(ds, p);
      assert.ok(e.mode === "strict");
      return hex(inspectResponse(e.response).bytes);
    }).join(""), published9("Reversed Responses"));
    assert.deepEqual(inspectParts(run).names, ["R", "L"]);
  });

  test("Copy, the absent seed body and the second role", () => {
    // Copy: position 1 of a from (6,0) and (7,0), position 0 from (6,1) and (7,1); a from (2,0) and (3,0); 26 demands.
    const c = stores([L9c, R9c], PLAN9C);
    const copy = ok(discoverParts(seedsOf(f9.ref), rolesOf("uses"), null, c.slot));
    assert.deepEqual(summary(copy).groups, [[[13, 0]], [[16, 0]], [[2, 0], [3, 0]]]);
    assert.equal(summary(copy).bytes, published9("Result"));
    assert.deepEqual(targetsOf(copy)[1], [[null, []], [0, [[6, 1], [7, 1]]], [1, [[6, 0], [7, 0]]]]);
    assert.equal(sha(questionsOf(copy).join("")), VARIANTS9[0]![3]);
    assert.equal(inspectParts(copy).contributions, 4);
    // Each position asked just once per component.
    assert.equal(calls(c.log, "answer").filter((x) => x.arg === clean(qIncoming(R9c, "uses", tg.occ(a9.ref, 1)))).length, 1);
    // Absent seed body: f exposes nothing; Ref(f) still asked in both; (11,0), (14,0), (2,0).
    const ab = stores([L9a, R9a], PLAN9A);
    const absent = ok(discoverParts(seedsOf(f9.ref), rolesOf("uses"), null, ab.slot));
    assert.deepEqual(summary(absent).groups, [[[11, 0]], [[14, 0]], [[2, 0]]]);
    assert.equal(summary(absent).bytes, published9("Result"));
    assert.deepEqual(targetsOf(absent)[0], [[null, []]]);
    assert.equal(sha(questionsOf(absent).join("")), VARIANTS9[1]![3]);
    assert.ok(!ab.log.some((x) => x.arg === clean(qIncoming(L9a, "uses", tg.occ(f9.ref, 0)))));
    // Second role: both roles at all nine targets; a's inference position exposed once; (23,0), (28,0), (4,0).
    const sr = stores([L9, R9], PLAN9S);
    const meter = new DemandsWork();
    const second = ok(discoverParts(seedsOf(f9.ref), rolesOf("uses", "inference"), null, sr.slot, meter));
    assert.deepEqual(summary(second).groups, [[[23, 0]], [[28, 0]], [[4, 0]]]);
    assert.equal(summary(second).bytes, published9("Result"));
    assert.equal(sha(questionsOf(second).join("")), VARIANTS9[2]![3]);
    assert.deepEqual([meter.demands, meter.discover.positions, inspectParts(second).targets], [44, 5, 9]);
    assert.deepEqual(partsDemand(second, 23), { visit: 1, index: "incoming", component: 1, target: 2, role: 1, rows: 1 });
    // At a, pointers occupy 10 and 11. Each target then takes two roles on two stores.
    for (const target of [0, 1, 2]) for (const role of [0, 1]) for (const component of [0, 1]) {
      const demand = 12 + 4 * target + 2 * role + component;
      const rows = demand === 23 ? 1 : 0;
      assert.deepEqual(partsIncomingDemand(second, 1, target, role, component), { demand, rows });
      assert.deepEqual(partsDemand(second, demand), { visit: 1, index: "incoming", component, target, role, rows });
    }
  });

  test("the result in a landed relation operation; size caches equal rebuilt values", () => {
    const ours = partsValue(ok(discoverParts(seedsOf(f9.ref), rolesOf("uses"), null, nine().slot)));
    const type = inspectValue(ours).type;
    const op = checkOperation(["project", ["R"], ["record", [["ref", ["field", ["row"], "ref"]]]]], [["R", "relation", type]]);
    assert.ok(op.ok);
    const projected = runOperation(op.operation, [["R", ours]]);
    assert.ok(projected.ok);
    // The citing Refs g, a, h in value order: the reached Set less the seed f.
    assert.equal(bytesOf(projected.run.result), clean(refSet([g9.ref, a9.ref, h9.ref])));
    const rebuilt = makeValue(type, inspectValue(ours).value);
    assert.ok(rebuilt.ok);
    assert.equal(bytesOf(rebuilt.value), bytesOf(ours));
    const wrapped = (v: Value) => {
      const meter = new ExpressionWork();
      const e = checkExpression(["record", [["r", ["literal", v]]]], undefined, [], meter);
      assert.ok(e.ok);
      const before = meter.constructedNodes;
      assert.ok(runExpression(e.expression, undefined, [], meter).ok);
      return meter.constructedNodes - before;
    };
    assert.equal(wrapped(ours), wrapped(rebuilt.value));
    assert.equal(wrapped(ours), 1 + 1 + 28);
    const rowWrap = (v: Value) => {
      const o = checkOperation(["project", ["R"], ["record", [["x", ["row"]]]]], [["R", "relation", type]]);
      assert.ok(o.ok);
      const r = runOperation(o.operation, [["R", v]]);
      assert.ok(r.ok);
      return r.run.resultNodes;
    };
    assert.equal(rowWrap(ours), rowWrap(rebuilt.value));
  });
});

// ---------------------------------------------------------------------------------------------
// §9 Can the reader still reach a conflict at g? Symbolic notes, real controls, both slot and note orders.

const NOTE1 = unhex(bodyHex({ pointers: [["note", tg.text("one"), null]] }));
const NOTE2 = unhex(bodyHex({ pointers: [["note", tg.text("two"), null]] }));
/** File both notes at one symbolic address in the identity comparison only. */
const notesCollide = (ref: Uint8Array) => (hex(ref) === sha(NOTE2) ? unhex(sha(NOTE1)) : ref);
const EMPTY_POINTERS = response(REF_KEY_T, POINTER_T, []);
const A9_ROW0 = row(refKey(a9.ref), pointer("c", 0, a9.ref, "uses", tg.ref(f9.ref)));
const A9_ROW1 = row(refKey(a9.ref), pointer(null, 1, a9.ref, "inference", tg.text("narrow")));

type Vary = (s: Record<string, Store>) => void;
/** The two unused notes at L's incoming request for uses of Ref(g), beside h, in a delivery order. */
const notesAtG = (L: Comp, order: "12" | "21"): Vary => (s) => {
  const a = incomingAnswer(L.held, "uses", tg.ref(g9.ref));
  s.L!.answers.set(clean(qIncoming(L, "uses", tg.ref(g9.ref))), () => ({ response: unhex(a.resp), candidates: [...a.bodies, ...(order === "12" ? [NOTE1, NOTE2] : [NOTE2, NOTE1])] }));
};
const both = (...vs: Vary[]): Vary => (s) => { for (const v of vs) v(s); };
/** The positions of a asked about in either component, in call order, once each. */
const askedAtA = (log: Call[], comps: readonly Comp[]) => [0, 1, 9].filter((i) =>
  log.some((x) => x.kind === "answer" && comps.some((c) => x.arg === clean(qIncoming(c, "uses", tg.occ(a9.ref, i))))));
const withhold = (comp: string, q: string, candidates: Uint8Array[]): Vary => (s) =>
  s[comp]!.answers.set(clean(q), () => ({ response: null, candidates }));

/** One row of the conflict table. */
interface Row { readonly name: string; readonly copy: boolean; readonly vary: (L: Comp, R: Comp) => Vary; readonly asked: number[]; readonly real: string; readonly sym: string }
const CONFLICT_TABLE: Row[] = [
  { name: "none", copy: false, vary: () => () => {}, asked: [0, 1], real: "passed", sym: "identity-conflict" },
  { name: "withhold L's pointers(a), deliver a", copy: false, vary: (L) => withhold("L", qPointers(L, a9.ref), [a9.bytes]), asked: [], real: "incomplete", sym: "incomplete" },
  { name: "commit to and deliver an empty pointers(a) in L", copy: false, vary: (L) => (s) => offerFresh(s.L!, qPointers(L, a9.ref), EMPTY_POINTERS),
    asked: [], real: "incomplete", sym: "incomplete" },
  { name: "commit to and deliver just position 0", copy: false,
    vary: (L) => (s) => offerFresh(s.L!, qPointers(L, a9.ref), response(REF_KEY_T, POINTER_T, [A9_ROW0]), [a9.bytes]), asked: [0], real: "incomplete", sym: "incomplete" },
  { name: "commit to and deliver just position 1", copy: false,
    vary: (L) => (s) => offerFresh(s.L!, qPointers(L, a9.ref), response(REF_KEY_T, POINTER_T, [A9_ROW1]), [a9.bytes]), asked: [1], real: "incomplete", sym: "identity-conflict" },
  { name: "withhold R's incoming at Occurrence(a,1), deliver g", copy: false,
    vary: (_L, R) => withhold("R", qIncoming(R, "uses", tg.occ(a9.ref, 1)), [g9.bytes]), asked: [0, 1], real: "incomplete", sym: "incomplete" },
  { name: "withhold both pointers responses at g", copy: false,
    vary: (L, R) => both(withhold("L", qPointers(L, g9.ref), []), withhold("R", qPointers(R, g9.ref), [g9.bytes])), asked: [0, 1], real: "incomplete", sym: "identity-conflict" },
  { name: "Copy, withhold L's pointers(a)", copy: true, vary: (L) => withhold("L", qPointers(L, a9.ref), [a9.bytes]), asked: [0, 1], real: "incomplete", sym: "identity-conflict" },
  { name: "Copy, commit to and deliver a miss for L's pointers(a)", copy: true, vary: (L) => (s) => offerFresh(s.L!, qPointers(L, a9.ref), EMPTY_POINTERS),
    asked: [0, 1], real: "incomplete", sym: "identity-conflict" },
];

describe("discovery §9 can the reader still reach a conflict at g?", () => {
  for (const row9 of CONFLICT_TABLE) {
    test(`${row9.name}: asks at ${JSON.stringify(row9.asked)}; real ${row9.real}; symbolic ${row9.sym}; both slot and note orders`, () => {
      const [L, R] = row9.copy ? [L9c, R9c] : [L9, R9];
      const plan = row9.copy ? PLAN9C : PLAN9;
      for (const order of ["LR", "RL"] as const) {
        const real = stores([L, R], plan, row9.vary(L, R));
        assert.equal(reason(discoverParts(seedsOf(f9.ref), rolesOf("uses"), null, order === "LR" ? real.slot : real.reversed)), row9.real, order);
        assert.deepEqual(askedAtA(real.log, [L, R]), row9.asked, order);
        for (const notes of ["12", "21"] as const) {
          const sym = stores([L, R], plan, both(row9.vary(L, R), notesAtG(L, notes)));
          const r = runDiscoverParts(seedsOf(f9.ref), rolesOf("uses"), null, order === "LR" ? sym.slot : sym.reversed, new DemandsWork(), notesCollide);
          assert.equal(outcome(r), row9.sym, `${order} ${notes}`);
          assert.deepEqual(Object.keys(r), ["outcome"]);
          assert.deepEqual(askedAtA(sym.log, [L, R]), row9.asked, `${order} ${notes}`);
          // Real addresses with the notes: the original refusal, or success when nothing failed.
          const ctrl = stores([L, R], plan, both(row9.vary(L, R), notesAtG(L, notes)));
          assert.equal(reason(discoverParts(seedsOf(f9.ref), rolesOf("uses"), null, order === "LR" ? ctrl.slot : ctrl.reversed)), row9.real);
        }
      }
    });
  }

  test("with both pointers responses at g missing, Ref(g) is still asked and h followed; withholding just L's pointers(h) refuses", () => {
    const w = stores([L9, R9], PLAN9, both(withhold("L", qPointers(L9, g9.ref), []), withhold("R", qPointers(R9, g9.ref), [g9.bytes])));
    assert.equal(reason(discoverParts(seedsOf(f9.ref), rolesOf("uses"), null, w.slot)), "incomplete");
    assert.ok(calls(w.log, "answer").some((x) => x.arg === clean(qIncoming(L9, "uses", tg.ref(g9.ref)))));
    assert.ok(calls(w.log, "answer").some((x) => x.arg === clean(qPointers(L9, h9.ref))), "h is visited");
    assert.ok(!calls(w.log, "answer").some((x) => x.arg === clean(qIncoming(L9, "uses", tg.occ(g9.ref, 0)))), "no position of g is exposed");
    const hOnly = stores([L9, R9], PLAN9, withhold("L", qPointers(L9, h9.ref), [h9.bytes]));
    assert.equal(reason(discoverParts(seedsOf(f9.ref), rolesOf("uses"), null, hOnly.slot)), "incomplete");
    assert.equal(calls(hOnly.log, "answer").length, 26 - 2, "h's whole target is still asked; its position is not");
  });

  test("L's pointers(a) fails by a wrong digest or a missing observation proof; its candidate a never reaches g; in Copy R's pointers(a) still does", () => {
    const full = (L: Comp) => pointersAnswer(L.held, a9.ref).resp;
    const wrong = (L: Comp): Vary => (s) => offer(s.L!, qPointers(L, a9.ref), stipulated(qPointers(L, a9.ref), EMPTY_POINTERS), full(L), [a9.bytes]);
    const unproved = (L: Comp): Vary => (s) => offer(s.L!, qPointers(L, a9.ref), stipulated(qPointers(L, a9.ref), full(L)), full(L), [a9.bytes], { o: [] });
    for (const fault of [wrong, unproved]) {
      const w = stores([L9, R9], PLAN9, fault(L9));
      assert.equal(reason(discoverParts(seedsOf(f9.ref), rolesOf("uses"), null, w.slot)), "incomplete");
      assert.deepEqual(askedAtA(w.log, [L9, R9]), []);
      assert.ok(!w.log.some((x) => x.arg === clean(qPointers(L9, g9.ref))), "g is never reached");
      const c = stores([L9c, R9c], PLAN9C, fault(L9c));
      assert.equal(reason(discoverParts(seedsOf(f9.ref), rolesOf("uses"), null, c.slot)), "incomplete");
      assert.deepEqual(askedAtA(c.log, [L9c, R9c]), [0, 1]);
      assert.ok(c.log.some((x) => x.arg === clean(qPointers(L9c, g9.ref))), "g is reached through R");
    }
  });

  test("one note among the candidates of a failed pointers request, the other only in the whole incoming answer at the same visit", () => {
    for (const order of ["LR", "RL"] as const) {
      const split = stores([L9, R9], PLAN9, both(withhold("L", qPointers(L9, a9.ref), [a9.bytes, NOTE1]), (s) => {
        s.L!.answers.set(clean(qIncoming(L9, "uses", tg.ref(a9.ref))), () => ({ response: unhex(response(RT, POINTER_T, [])), candidates: [NOTE2] }));
      }));
      const r = runDiscoverParts(seedsOf(f9.ref), rolesOf("uses"), null, order === "LR" ? split.slot : split.reversed, new DemandsWork(), notesCollide);
      assert.equal(outcome(r), "identity-conflict", order);
    }
  });

  test("only L's qualification on pointers(f) changes: every request passes, together incomplete; a conflict at g still wins", () => {
    const changed: Vary = (s) => {
      const a = pointersAnswer(L9.held, f9.ref);
      offerFresh(s.L!, qPointers(L9, f9.ref), a.resp, a.bodies, "02", "02");
    };
    for (const order of ["LR", "RL"] as const) {
      const w = stores([L9, R9], PLAN9, changed);
      assert.equal(reason(discoverParts(seedsOf(f9.ref), rolesOf("uses"), null, order === "LR" ? w.slot : w.reversed)), "incomplete");
      assert.equal(calls(w.log, "answer").length, 26, "exploration finished");
      const sym = stores([L9, R9], PLAN9, both(changed, notesAtG(L9, "12")));
      assert.equal(outcome(runDiscoverParts(seedsOf(f9.ref), rolesOf("uses"), null, order === "LR" ? sym.slot : sym.reversed, new DemandsWork(), notesCollide)),
        "identity-conflict");
    }
  });

  test("just f in one store: pointers(f) at qualification 2, both incoming misses at 1, refuse; 1 throughout succeeds", () => {
    const W: Comp = { name: "W", src: "57", rev: "01", held: [f9] };
    const plan = schedule([W], ["uses"], [[f9.ref, [0]]]);
    assert.deepEqual(plan.map((p) => p.rows), [1, 0, 0]);
    const two = stores([W], plan, (s) => offerFresh(s.W!, plan[0]!.q, plan[0]!.resp, plan[0]!.bodies, "02", "02"));
    assert.equal(reason(discoverParts(seedsOf(f9.ref), rolesOf("uses"), null, two.slot)), "incomplete");
    assert.equal(calls(two.log, "answer").length, 3);
    const one = stores([W], plan);
    const run = ok(discoverParts(seedsOf(f9.ref), rolesOf("uses"), null, one.slot));
    assert.deepEqual(summary(run), { bytes: clean(EMPTY_RESULT), reached: bytesOf(seedsOf(f9.ref)), visits: [f9.ref], groups: [], misses: [1, 2] });
  });
});

// ---------------------------------------------------------------------------------------------
// §1 and §7 mixed cases, whole controls and variants

const f1 = body({ pointers: [["finding", tg.text("result"), null]] });
const a1 = body({ pointers: [["uses", tg.ref(f1.ref), null], ["inference", tg.text("narrow"), null]] });
const g1 = body({ pointers: [["uses", tg.occ(a1.ref, 1), null]] });
const h1 = body({ pointers: [["uses", tg.ref(g1.ref), null]] });
const j1 = body({ pointers: [["uses", tg.occ(a1.ref, 9), null]] });
const W1: Comp = { name: "W", src: "57", rev: "01", held: [f1, a1, g1, h1, j1] };
// By hand: visits f, a, g, h; f exposes 0, a 0 and 1, g 0, h 0. Demands 3, 4, 3, 3.
const VISITS1 = [[f1.ref, [0]], [a1.ref, [0, 1]], [g1.ref, [0]], [h1.ref, [0]]] as const;
const PLAN1 = schedule([W1], ["uses"], VISITS1);
const sortedRefs = (...refs: string[]) => refs.slice().sort();
/** The three rows of §1 in Pointer order: context None, position 0, so by Ref. */
const RESULT1 = pointerSet(sortedRefs(a1.ref, g1.ref, h1.ref).map((r) =>
  r === a1.ref ? pointer(null, 0, a1.ref, "uses", tg.ref(f1.ref)) : r === g1.ref ? pointer(null, 0, g1.ref, "uses", tg.occ(a1.ref, 1))
    : pointer(null, 0, h1.ref, "uses", tg.ref(g1.ref))));
const WHOLE1 = pointerSet([pointer(null, 0, a1.ref, "uses", tg.ref(f1.ref))]);

describe("discovery §1 and §7 in whole-and-parts mode, with whole controls", () => {
  test("§1: (a,0), (g,0), (h,0); reached f,a,g,h; four pointers requests expose five positions; nine incoming, three hits; position 9 never asked", () => {
    assert.equal(PLAN1.length, 13);
    assert.deepEqual(PLAN1.map((p) => p.rows), [1, 1, 0, 2, 0, 0, 1, 1, 1, 0, 1, 0, 0]);
    const w = stores([W1], PLAN1);
    const meter = new DemandsWork();
    const run = ok(discoverParts(seedsOf(f1.ref), rolesOf("uses"), null, w.slot, meter));
    const s = summary(run);
    assert.deepEqual([s.bytes, s.reached, s.visits], [clean(RESULT1), bytesOf(seedsOf(f1.ref, a1.ref, g1.ref, h1.ref)), [f1.ref, a1.ref, g1.ref, h1.ref]]);
    assert.deepEqual([meter.discover.positions, meter.discover.received, meter.demands], [5, 3, 13]);
    assert.deepEqual(calls(w.log, "answer").map((x) => x.arg), PLAN1.map((p) => clean(p.q)));
    assert.ok(!w.log.some((x) => x.arg.includes(clean(tg.occ(a1.ref, 9)))));
    // The separate exact incoming lookup at Occurrence(a,9) finds j.
    const S = store();
    const q9 = qIncoming(W1, "uses", tg.occ(a1.ref, 9));
    const a9x = incomingAnswer(W1.held, "uses", tg.occ(a1.ref, 9));
    offerFresh(S, q9, a9x.resp, a9x.bodies);
    const keys = makeValue({ kind: "set", of: { kind: "record", fields: [["role", { kind: "text" }], ["target", { kind: "target" }]] } },
      [[["role", { kind: "text", value: "uses" }], ["target", { kind: "occurrence", address: unhex(a1.ref), position: 9n }]]]);
    assert.ok(keys.ok);
    const read = acquire("strict", "incoming", keys.value, "indexed", null, [column("W", coords("57", "01"), S, [])]);
    assert.ok(read.ok);
    // The strict read keeps the attached key: the response of the hand table itself, j at 0.
    assert.equal(bytesOf(strictValue(read.read)), clean(a9x.resp));
    assert.equal(a9x.rows, 1);
    // Whole mode on the same stores: just (a,0) from incoming at Ref(f) and Ref(a).
    const whole = stores([W1], PLAN1);
    const wr = discover(seedsOf(f1.ref), rolesOf("uses"), null, whole.slot);
    assert.ok(wr.ok);
    assert.equal(bytesOf(discoveryValue(wr.run)), clean(WHOLE1));
    assert.deepEqual(calls(whole.log, "answer").map((x) => x.arg), [PLAN1[1]!.q, PLAN1[4]!.q].map(clean));
  });

  test("§1: withhold pointers(a), incoming at Occurrence(a,1) or only pointers(h): mixed refuses; whole succeeds in each", () => {
    for (const q of [PLAN1[3]!.q, PLAN1[7]!.q, PLAN1[10]!.q]) {
      const mixed = stores([W1], PLAN1, withhold("W", q, []));
      assert.equal(reason(discoverParts(seedsOf(f1.ref), rolesOf("uses"), null, mixed.slot)), "incomplete");
      const whole = stores([W1], PLAN1, withhold("W", q, []));
      const r = discover(seedsOf(f1.ref), rolesOf("uses"), null, whole.slot);
      assert.ok(r.ok);
      assert.equal(bytesOf(discoveryValue(r.run)), clean(WHOLE1));
    }
  });

  test("§1: without f's body a complete pointers(f) miss keeps the whole target; the same three rows with eight incoming requests", () => {
    const W: Comp = { ...W1, rev: "02", held: [a1, g1, h1, j1] };
    const plan = schedule([W], ["uses"], [[f1.ref, []], [a1.ref, [0, 1]], [g1.ref, [0]], [h1.ref, [0]]]);
    const w = stores([W], plan);
    const run = ok(discoverParts(seedsOf(f1.ref), rolesOf("uses"), null, w.slot));
    assert.equal(summary(run).bytes, clean(RESULT1));
    assert.equal(calls(w.log, "answer").filter((x) => x.arg.includes(clean(tx("incoming")))).length, 8);
    assert.deepEqual(targetsOf(run)[0], [[null, []]]);
  });

  test("§1: empty roles or seeds ask nothing; the single empty Text role asks pointers(f) and two incoming keys, both miss", () => {
    for (const [s, r] of [[seedsOf(f1.ref), rolesOf()], [seedsOf(), rolesOf("uses")], [seedsOf(), rolesOf()]] as const) {
      const w = stores([W1], PLAN1);
      const meter = new DemandsWork();
      const run = ok(discoverParts(s, r, null, w.slot, meter));
      assert.deepEqual([summary(run).bytes, w.log.length, meter.demands, meter.discover.visits, inspectParts(run).visits], [clean(EMPTY_RESULT), 0, 0, 0, 0]);
      assert.equal(summary(run).reached, bytesOf(s));
    }
    const plan = schedule([W1], [""], [[f1.ref, [0]]]);
    assert.deepEqual(plan.map((p) => p.rows), [1, 0, 0]);
    const w = stores([W1], plan);
    const run = ok(discoverParts(seedsOf(f1.ref), rolesOf(""), null, w.slot));
    assert.deepEqual(summary(run), { bytes: clean(EMPTY_RESULT), reached: bytesOf(seedsOf(f1.ref)), visits: [f1.ref], groups: [], misses: [1, 2] });
    assert.deepEqual(calls(w.log, "answer").map((x) => x.arg), plan.map((p) => clean(p.q)));
  });

  test("§7: B fails pointers(a); A still exposes 0 and 1 and finds g; a conflict at g wins; without it incomplete; A's pointers(a) missing too hides it", () => {
    const A: Comp = { name: "A", src: "41", rev: "01", held: [f1, a1, g1, h1, j1] };
    const B: Comp = { name: "B", src: "42", rev: "01", held: [] };
    const plan = schedule([A, B], ["uses"], VISITS1);
    const noB = withhold("B", qPointers(B, a1.ref), []);
    const conflict: Vary = (s) => {
      const x = incomingAnswer(A.held, "uses", tg.ref(g1.ref));
      s.A!.answers.set(clean(qIncoming(A, "uses", tg.ref(g1.ref))), () => ({ response: unhex(x.resp), candidates: [...x.bodies, NOTE1, NOTE2] }));
    };
    for (const order of ["AB", "BA"] as const) {
      const pick = (w: ReturnType<typeof stores>) => (order === "AB" ? w.slot : w.reversed);
      const sym = stores([A, B], plan, both(noB, conflict));
      assert.equal(outcome(runDiscoverParts(seedsOf(f1.ref), rolesOf("uses"), null, pick(sym), new DemandsWork(), notesCollide)), "identity-conflict");
      assert.deepEqual(askedAtAOf(sym.log, [A, B], a1.ref), [0, 1]);
      const plainRun = stores([A, B], plan, noB);
      assert.equal(reason(discoverParts(seedsOf(f1.ref), rolesOf("uses"), null, pick(plainRun))), "incomplete");
      const hidden = stores([A, B], plan, both(noB, withhold("A", qPointers(A, a1.ref), [a1.bytes]), conflict));
      assert.equal(outcome(runDiscoverParts(seedsOf(f1.ref), rolesOf("uses"), null, pick(hidden), new DemandsWork(), notesCollide)), "incomplete");
      assert.deepEqual(askedAtAOf(hidden.log, [A, B], a1.ref), []);
      // Whole control: a conflict at g is never reached in whole mode; B's pointers are never asked.
      const whole = stores([A, B], plan, both(noB, conflict));
      const wr = discover(seedsOf(f1.ref), rolesOf("uses"), null, pick(whole));
      assert.ok(wr.ok);
      assert.ok(!whole.log.some((x) => x.arg.includes(clean(tx("pointers")))));
    }
  });

  test("h cites Occurrence(g,0) instead: positions used at consecutive visits", () => {
    const h2 = body({ pointers: [["uses", tg.occ(g1.ref, 0), null]] });
    const W: Comp = { ...W1, held: [f1, a1, g1, h2, j1] };
    const plan = schedule([W], ["uses"], [[f1.ref, [0]], [a1.ref, [0, 1]], [g1.ref, [0]], [h2.ref, [0]]]);
    // Visits start at 0, 3, 7 and 10; h2 is found at visit g's position 0, demand 7 + 1 + 1 = 9; nothing cites Ref(g).
    assert.deepEqual(plan.map((p, i) => (p.rows > 0 ? i : -1)).filter((i) => i >= 0), [0, 1, 3, 6, 7, 9, 10]);
    const run = ok(discoverParts(seedsOf(f1.ref), rolesOf("uses"), null, stores([W], plan).slot));
    const rows = sortedRefs(a1.ref, g1.ref, h2.ref).map((r) => r === a1.ref ? pointer(null, 0, a1.ref, "uses", tg.ref(f1.ref))
      : r === g1.ref ? pointer(null, 0, g1.ref, "uses", tg.occ(a1.ref, 1)) : pointer(null, 0, h2.ref, "uses", tg.occ(g1.ref, 0)));
    assert.equal(summary(run).bytes, clean(pointerSet(rows)));
    assert.deepEqual(partsDemand(run, 9), { visit: 2, index: "incoming", component: 0, target: 1, role: 0, rows: 1 });
    assert.deepEqual(summary(run).visits, [f1.ref, a1.ref, g1.ref, h2.ref]);
  });

  test("g quotes Occurrence(a,1): both roles asked at a's position 1; the hit under quotes is followed", () => {
    const g3 = body({ pointers: [["quotes", tg.occ(a1.ref, 1), null]] });
    const h3 = body({ pointers: [["uses", tg.ref(g3.ref), null]] });
    const W: Comp = { ...W1, held: [f1, a1, g3, h3, j1] };
    const plan = schedule([W], ["quotes", "uses"], [[f1.ref, [0]], [a1.ref, [0, 1]], [g3.ref, [0]], [h3.ref, [0]]]);
    // Visit f: 0..4; visit a from 5: pointers 5, whole 6 (quotes) 7 (uses), position 0 at 8, 9, position 1 at 10 (quotes), 11 (uses).
    assert.deepEqual([plan[10]!.rows, plan[11]!.rows], [1, 0]);
    const w = stores([W], plan);
    const run = ok(discoverParts(seedsOf(f1.ref), rolesOf("uses", "quotes"), null, w.slot));
    assert.deepEqual(summary(run).visits, [f1.ref, a1.ref, g3.ref, h3.ref]);
    assert.deepEqual(calls(w.log, "answer").map((x) => x.arg), plan.map((p) => clean(p.q)));
    const gRow = summary(run).groups.findIndex((g) => g[0]![0] === 10);
    assert.deepEqual(partsContributors(run, gRow), [{ demand: 10, row: 0 }]);
    assert.deepEqual(partsDemand(run, 10), { visit: 1, index: "incoming", component: 0, target: 2, role: 0, rows: 1 });
  });

  test("seed just a with a pointer to an unseeded f and no incoming hits: only a is reached; the result is empty", () => {
    const W: Comp = { ...W1, held: [a1] };
    const plan = schedule([W], ["uses"], [[a1.ref, [0, 1]]]);
    const w = stores([W], plan);
    const run = ok(discoverParts(seedsOf(a1.ref), rolesOf("uses"), null, w.slot));
    assert.deepEqual(summary(run), { bytes: clean(EMPTY_RESULT), reached: bytesOf(seedsOf(a1.ref)), visits: [a1.ref], groups: [], misses: [1, 2, 3] });
    assert.ok(!w.log.some((x) => x.arg.includes(clean(bs(f1.ref)))), "nothing asks about f");
  });

  test("two names at identical coordinates: each asks its own route; both contribute to each position and row", () => {
    const X: Comp = { name: "X", src: "57", rev: "01", held: [f1, a1] };
    const Y: Comp = { ...X, name: "Y" };
    const plan = schedule([X, Y], ["uses"], [[f1.ref, [0]], [a1.ref, [0, 1]]]);
    const w = stores([X, Y], plan);
    const run = ok(discoverParts(seedsOf(f1.ref), rolesOf("uses"), null, w.slot));
    assert.deepEqual(calls(w.log, "answer").map((x) => x.route), plan.map((p) => p.comp.name));
    assert.deepEqual(summary(run).groups, [[[2, 0], [3, 0]]]);
    assert.deepEqual(targetsOf(run), [[[null, []], [0, [[0, 0], [1, 0]]]], [[null, []], [0, [[6, 0], [7, 0]]], [1, [[6, 1], [7, 1]]]]]);
  });
});

function askedAtAOf(log: Call[], comps: readonly Comp[], a: string) {
  return [0, 1].filter((i) => log.some((x) => x.kind === "answer" && comps.some((c) => x.arg === clean(qIncoming(c, "uses", tg.occ(a, i))))));
}

// ---------------------------------------------------------------------------------------------
// Checks before any call out, host shapes, ownership and errors

describe("whole-and-parts checks, host shapes and ownership", () => {
  const boom = new Error("touched");
  const untouchable = () => new Proxy([], { get: () => { throw boom; }, has: () => { throw boom; }, getOwnPropertyDescriptor: () => { throw boom; } });
  const isType = (f: () => unknown, label: string) => assert.throws(f, (e) => e instanceof TypeError && e !== boom, label);

  test("handles, meter, schemas and the clock fail before the slot is touched", () => {
    const slot = untouchable() as unknown as Column[];
    isType(() => discoverParts({} as Value, rolesOf("uses"), null, slot), "forged seeds");
    isType(() => discoverParts(seedsOf(), {} as Value, null, slot), "forged roles");
    isType(() => discoverParts(seedsOf(), rolesOf(), null, slot, {} as DemandsWork), "forged meter");
    isType(() => discoverParts(rolesOf("x"), rolesOf(), null, slot), "seeds of another schema");
    isType(() => discoverParts(seedsOf(), seedsOf(), null, slot), "roles of another schema");
    isType(() => discoverParts(seedsOf(), rolesOf(), 1 as unknown as bigint, slot), "a Number clock");
    isType(() => discoverParts(seedsOf(), rolesOf(), null, {} as Column[]), "a slot that is no array");
  });

  test("every column is checked even for empty operands: zero columns, an invalid final column, duplicate names, no answer function", () => {
    const good = (name: string) => column(name, coords("4c", "01"), store(), []);
    for (const [s, r] of [[seedsOf(), rolesOf()], [seedsOf(f9.ref), rolesOf()], [seedsOf(), rolesOf("uses")]] as const) {
      isType(() => discoverParts(s, r, null, []), "zero columns");
      isType(() => discoverParts(s, r, null, [good("L"), { ...good("R"), name: 7 } as unknown as Column]), "a bad last name");
      isType(() => discoverParts(s, r, null, [good("L"), { ...good("R"), revision: "01" } as unknown as Column]), "a bad last revision");
      isType(() => discoverParts(s, r, null, [good("L"), good("L")]), "duplicate names");
      const { answer: _drop, ...noAnswer } = good("R");
      isType(() => discoverParts(s, r, null, [good("L"), noAnswer as Column]), "no answer function");
    }
    // Each column field is read once, in order, even with nothing to ask.
    const reads: string[] = [];
    const counted = new Proxy(good("L"), { get: (t, k, rcv) => { reads.push(String(k)); return Reflect.get(t, k, rcv); } });
    ok(discoverParts(seedsOf(), rolesOf("uses"), null, [counted]));
    assert.deepEqual(reads, ["name", "source", "revision", "boundary", "cutoffs", "pins", "lookup", "answer"]);
  });

  test("direct helpers keep checked Value invariants: the key types, a bad position, a bad address", () => {
    const m = new ValueWork();
    const keys = incomingTargetKeys(rolesOf("b", "a"), unhex(a9.ref), 1, m);
    assert.equal(bytesOf(keys), clean(HEAD + ar("0d", rec(["role", "02"], ["target", "0a"])) + ar(ar(tx("a"), tg.occ(a9.ref, 1)), ar(tx("b"), tg.occ(a9.ref, 1)))));
    const rebuilt = makeValue(inspectValue(keys).type, inspectValue(keys).value);
    assert.ok(rebuilt.ok);
    assert.equal(bytesOf(rebuilt.value), bytesOf(keys));
    assert.equal(bytesOf(pointersKeys(unhex(a9.ref), m)), clean(refSet([a9.ref])));
    assert.equal(setSize(pointersKeys(unhex(a9.ref), m)), 1);
    for (const bad of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1, "1", NaN]) {
      assert.throws(() => incomingTargetKeys(rolesOf("a"), unhex(a9.ref), bad as number, m), TypeError);
    }
    assert.throws(() => incomingTargetKeys(seedsOf(), unhex(a9.ref), 0, m), TypeError);
    assert.throws(() => pointersKeys(new Uint8Array(31), m), TypeError);
    assert.throws(() => pointersKeys(unhex(a9.ref), {} as ValueWork), TypeError);
  });

  test("pointers keys reject lookalike and proxied meters before copying the address", () => {
    for (const meter of [Object.create(ValueWork.prototype), new Proxy(new ValueWork(), {})]) {
      assert.throws(() => pointersKeys(unhex(f9.ref), meter), TypeError);
    }
  });

  test("altered earlier replies, future routes and inspection copies cannot change the run", () => {
    const w = nine();
    const resp = unhex(PLAN9[6]!.resp);
    const cands: Uint8Array[] = [a9.bytes.slice()];
    let calls6 = 0;
    const slot = w.slot.slice();
    w.S.L!.answers.set(clean(PLAN9[6]!.q), () => ({ response: resp, candidates: cands }));
    // The first pin call of the incoming batch at a, after every pointers reply at a is owned.
    const original = w.S.L!.pins.get(clean(PLAN9[8]!.q))!;
    w.S.L!.pins.set(clean(PLAN9[8]!.q), () => {
      calls6 += 1;
      resp.fill(0);
      cands[0]!.fill(0);
      cands.push(NOTE1);
      slot.length = 0;
      (w.slot[1] as { source: Uint8Array }).source.fill(0);
      return original();
    });
    const run = ok(discoverParts(seedsOf(f9.ref), rolesOf("uses"), null, slot));
    assert.equal(calls6, 1);
    assert.equal(summary(run).bytes, published9("Result"));
    assert.deepEqual(targetsOf(run), TARGETS9);
    const fields = inspectParts(run);
    fields.names.push("Z");
    partsVisit(run, 0).ref.fill(0);
    partsTarget(run, 1, 2).ref.fill(0);
    partsTarget(run, 1, 2).contributors.length = 0;
    partsMisses(run).push(99);
    partsContributors(run, 0).length = 0;
    assert.deepEqual(inspectParts(run).names, ["L", "R"]);
    assert.deepEqual(summary(run), {
      bytes: published9("Result"), reached: published9("Reached"), visits: [f9.ref, a9.ref, g9.ref, h9.ref], groups: GROUPS9, misses: MISSES9,
    });
    assert.deepEqual(targetsOf(run), TARGETS9);
    assert.throws(() => { (partsVisit(run, 0) as { first: number }).first = 3; }, TypeError);
  });

  test("nested and repeated calls on one meter keep their own queue and limits; thrown errors propagate unchanged", () => {
    const meter = new DemandsWork();
    let inner: PartsDiscoveryResult | null = null;
    const innerStores = nine();
    const outer = nine((s) => {
      const original = s.L!.pins.get(clean(PLAN9[0]!.q))!;
      s.L!.pins.set(clean(PLAN9[0]!.q), () => {
        inner = discoverParts(seedsOf(f9.ref), rolesOf("uses"), null, innerStores.slot, meter);
        return original();
      });
    });
    const run = ok(discoverParts(seedsOf(f9.ref), rolesOf("uses"), null, outer.slot, meter));
    assert.equal(summary(run).bytes, published9("Result"));
    assert.equal(summary(ok(inner!)).bytes, published9("Result"));
    assert.deepEqual([meter.discover.calls, meter.discover.visits, meter.demands], [2, 8, 52]);
    // Each call fits 26 demands on its own under a lowered private limit, nested or not.
    const lowered = new DemandsWork();
    const nest = nine((s) => {
      const original = s.L!.pins.get(clean(PLAN9[0]!.q))!;
      s.L!.pins.set(clean(PLAN9[0]!.q), () => {
        assert.equal(outcome(runDiscoverParts(seedsOf(f9.ref), rolesOf("uses"), null, nine().slot, lowered, null, { ...LIMITS, demands: 26 })), "passed");
        return original();
      });
    });
    assert.equal(outcome(runDiscoverParts(seedsOf(f9.ref), rolesOf("uses"), null, nest.slot, lowered, null, { ...LIMITS, demands: 26 })), "passed");
    assert.equal(lowered.demands, 52);
    // A repeated call on the spent meter keeps its charges and makes the same answer.
    assert.equal(summary(ok(discoverParts(seedsOf(f9.ref), rolesOf("uses"), null, nine().slot, meter))).bytes, published9("Result"));
    assert.equal(meter.discover.calls, 3);
    // A thrown host error propagates unchanged, from either batch.
    for (const p of [7, 13]) {
      const failing = nine((s) => s[PLAN9[p]!.comp.name]!.answers.set(clean(PLAN9[p]!.q), () => { throw boom; }));
      assert.throws(() => discoverParts(seedsOf(f9.ref), rolesOf("uses"), null, failing.slot), (e) => e === boom);
    }
  });

  test("forged handles throw TypeError; bad inspection positions RangeError", () => {
    const run = ok(discoverParts(seedsOf(f9.ref), rolesOf("uses"), null, nine().slot));
    for (const g of [inspectParts, partsValue, partsMisses] as ((x: unknown) => unknown)[]) {
      assert.throws(() => g({}), TypeError);
      assert.throws(() => g(Object.create(run)), TypeError);
    }
    const whole = discover(seedsOf(f9.ref), rolesOf(), null, nine().slot);
    assert.ok(whole.ok);
    assert.throws(() => inspectParts(whole.run as unknown as PartsDiscovery), TypeError);
    assert.ok(!isPartsDiscovery({}) && !isPartsDiscovery(whole.run));
    for (const bad of [-1, 4, 0.5, "0", NaN]) assert.throws(() => partsVisit(run, bad as number), RangeError);
    assert.throws(() => partsTarget(run, 0, 2), RangeError);
    assert.throws(() => partsTarget(run, 1, 3), RangeError);
    assert.throws(() => partsPointersDemand(run, 0, 2), RangeError);
    assert.throws(() => partsIncomingDemand(run, 0, 2, 0, 0), RangeError);
    assert.throws(() => partsIncomingDemand(run, 0, 0, 1, 0), RangeError);
    assert.throws(() => partsIncomingDemand(run, 0, 0, 0, 2), RangeError);
    assert.throws(() => partsDemand(run, 26), RangeError);
    assert.throws(() => partsContributors(run, 3), RangeError);
  });
});

// ---------------------------------------------------------------------------------------------
// Ceilings at the limit and one step over

/** A column with plain counting functions: a missing pin for every q and a null answer. */
function blind(name: string, counts: { pins: number; answers: number; lookups: number }): Column {
  return {
    name, ...coords("4c", "01"),
    pins: () => { counts.pins += 1; return [pinOf(K, J, null)]; },
    lookup: (() => { counts.lookups += 1; return null; }) as Lookup,
    answer: () => { counts.answers += 1; return { response: null, candidates: [] }; },
  };
}
const manyRefs = (k: number) => Array.from({ length: k }, (_, i) => sha(Buffer.from(`seed ${i}`).toString("hex")));
const limited = (go: () => ReturnType<typeof runDiscoverParts>) => {
  try {
    return outcome(go());
  } catch (e) {
    if (e instanceof ExecutionLimit) return "limit";
    throw e;
  }
};
const BIG_GUARD = 5_000;

describe("whole-and-parts ceilings", () => {
  test("512 seeds, one column, one role: 1,024 initial demands fit; one seed, 1,024 roles: 1,025 stop before any column entry", () => {
    const counts = { pins: 0, answers: 0, lookups: 0 };
    const meter = new DemandsWork();
    assert.equal(reason(discoverParts(seedsOf(...manyRefs(512)), rolesOf("uses"), null, [blind("X", counts)], meter)), "incomplete");
    // Each seed: one failed pointers request, so no position; one incoming at the whole Ref.
    assert.deepEqual([counts.pins, counts.answers, counts.lookups, meter.demands, meter.discover.visits, meter.discover.positions],
      [1_024, 1_024, 0, 1_024, 512, 0]);
    const trap = new Proxy({}, { get: () => { throw new Error("a column entry was read"); } }) as Column;
    const roles = rolesOf(...Array.from({ length: 1_024 }, (_, i) => String(i).padStart(4, "0")));
    assert.throws(() => discoverParts(seedsOf(f9.ref), roles, null, [trap]), ExecutionLimit);
    assert.throws(() => discoverParts(seedsOf(...manyRefs(513)), rolesOf("uses"), null, [trap]), ExecutionLimit);
    // Zero roles reserve nothing: 1,025 seeds are reached and nothing is asked.
    const z = { pins: 0, answers: 0, lookups: 0 };
    const run = ok(discoverParts(seedsOf(...manyRefs(1_025)), rolesOf(), null, [blind("X", z)]));
    assert.deepEqual([inspectParts(run).visits, z.pins + z.answers + z.lookups], [0, 0]);
  });

  /** One seed of k identical (x, Bool true) pointers with absent context, held by W; its pointers response by default all its rows. */
  function wide(k: number, deliver: (seed: Body, all: Planned) => string = (_seed, all) => all.resp) {
    const seed = body({ pointers: Array.from({ length: k }, () => ["x", tg.bool(true), null] as const) });
    const W: Comp = { name: "W", src: "57", rev: "01", held: [seed] };
    const ptr = schedule([W], [], [[seed.ref, []]])[0]!;
    const log: Call[] = [];
    const S = store();
    offerFresh(S, ptr.q, deliver(seed, ptr), [seed.bytes]);
    return { seed, W, S, log, ptr, slot: [column("W", coords("57", "01"), S, log, BIG_GUARD)] };
  }

  test("1,022 positions fit 1,024 demands: the whole target first, then 0 to 1,021 in numeric order; 1,023 stop before any incoming call", () => {
    const x = wide(1_022);
    // Missing pins and null answers for every incoming q.
    const targets = [tg.ref(x.seed.ref), ...Array.from({ length: 1_022 }, (_, i) => tg.occ(x.seed.ref, i))];
    for (const t of targets) {
      const q = clean(qIncoming(x.W, "uses", t));
      x.S.pins.set(q, () => [pinOf(K, J, null)]);
      x.S.answers.set(q, () => ({ response: null, candidates: [] }));
    }
    const meter = new DemandsWork();
    assert.equal(reason(discoverParts(seedsOf(x.seed.ref), rolesOf("uses"), null, x.slot, meter)), "incomplete");
    assert.deepEqual([meter.demands, meter.discover.positions, meter.discover.pointerRows], [1_024, 1_022, 1_022]);
    const asked = calls(x.log, "pins").map((c) => c.arg);
    assert.deepEqual(asked, [clean(x.ptr.q), ...targets.map((t) => clean(qIncoming(x.W, "uses", t)))]);
    assert.ok(asked.indexOf(clean(qIncoming(x.W, "uses", tg.occ(x.seed.ref, 2)))) < asked.indexOf(clean(qIncoming(x.W, "uses", tg.occ(x.seed.ref, 10)))));
    // Merge sort of 1,022 distinct positions: at most n⌈log2 n⌉ comparisons.
    assert.ok(meter.discover.positionComparisons <= 1_022 * 10, `${meter.discover.positionComparisons}`);
    const y = wide(1_023);
    assert.throws(() => discoverParts(seedsOf(y.seed.ref), rolesOf("uses"), null, y.slot), ExecutionLimit);
    assert.deepEqual(y.log.map((c) => c.kind), ["pins", "answer", "lookup", "lookup"]);
  });

  test("only the last position of the 1,023-pointer body: ask at the Ref and position 1,022 only, then refuse for the omission", () => {
    // A committed response holding only position 1,022: it passes individually.
    const x = wide(1_023, (seed) => response(REF_KEY_T, POINTER_T, [row(refKey(seed.ref), pointer(null, 1_022, seed.ref, "x", tg.bool(true)))]));
    for (const t of [tg.ref(x.seed.ref), tg.occ(x.seed.ref, 1_022)]) {
      const q = qIncoming(x.W, "uses", t);
      offerFresh(x.S, q, incomingAnswer(x.W.held, "uses", t).resp);
    }
    const meter = new DemandsWork();
    assert.equal(reason(discoverParts(seedsOf(x.seed.ref), rolesOf("uses"), null, x.slot, meter)), "incomplete");
    // Every request passed individually; the one implied-row check over all three refused.
    assert.deepEqual([meter.discover.rowChecks, meter.discover.rowCheckEntries, meter.discover.refusals], [1, 3, 1]);
    assert.deepEqual(calls(x.log, "answer").map((c) => c.arg),
      [x.ptr.q, qIncoming(x.W, "uses", tg.ref(x.seed.ref)), qIncoming(x.W, "uses", tg.occ(x.seed.ref, 1_022))].map(clean));
  });

  const at9 = (limits: Partial<typeof LIMITS>, plan = PLAN9, comps: readonly Comp[] = [L9, R9]) => {
    const w = stores(comps, plan);
    return { r: limited(() => runDiscoverParts(seedsOf(f9.ref), rolesOf("uses"), null, w.slot, new DemandsWork(), null, { ...LIMITS, ...limits })), log: w.log };
  };

  test("§9 fits exactly and stops one short in demands, candidates and delivered octets; Copy fits 26 demands", () => {
    for (const [k, n] of [["demands", 26], ["candidates", 111], ["octets", 30_314]] as const) {
      assert.equal(at9({ [k]: n }).r, "passed", k);
      assert.equal(at9({ [k]: n - 1 }).r, "limit", k);
    }
    // Copy: position 1 of a and position 0 exposed by both L and R are charged once each.
    assert.equal(at9({ demands: 26 }, PLAN9C, [L9c, R9c]).r, "passed");
    assert.equal(at9({ demands: 25 }, PLAN9C, [L9c, R9c]).r, "limit");
  });

  test("a new Ref is reserved before its first visit; positions are reserved after its pointers batch and before any incoming call", () => {
    // By hand: f 4 at entry, + 2 for its position (6); a 4 at encounter (10), + 4 (14); g 4 (18), + 2 (20); h 4 (24), + 2 (26).
    const atH = (log: Call[]) => log.filter((c) => c.kind !== "lookup" && PLAN9.slice(20).some((p) => clean(p.q) === c.arg));
    const at23 = at9({ demands: 23 });
    assert.equal(at23.r, "limit");
    assert.deepEqual(atH(at23.log), [], "h is never asked: its reservation fails when g's answers encounter it");
    assert.equal(calls(at23.log, "answer").length, 20);
    const at25 = at9({ demands: 25 });
    assert.equal(at25.r, "limit");
    assert.deepEqual(atH(at25.log).map((c) => c.kind), ["pins", "pins", "answer", "answer"], "h's pointers batch only");
    const at19 = at9({ demands: 19 });
    assert.equal(at19.r, "limit");
    assert.equal(calls(at19.log, "answer").length, 16, "g's pointers batch, then its position reservation fails");
  });

  test("one fraction allowance split within a visit: position 0 at f's pointers, a wide unused candidate beside the last miss; 1,024 × 1,024 stops", () => {
    const X = (w: number) => 1n << BigInt(8 * (w - 1));
    const go = (wn: number, wd: number) => {
      const W: Comp = { name: "W", src: "57", rev: "01", held: [f9] };
      const plan = schedule([W], ["uses"], [[f9.ref, [0]]]);
      const wideBody = unhex(bodyHex({ pointers: [["x", tg.num(X(wn), X(wd) + 1n), null]] }));
      const w = stores([W], plan, (s) => s.W!.answers.set(clean(plan[2]!.q), () => ({ response: unhex(plan[2]!.resp), candidates: [wideBody] })));
      const meter = new DemandsWork();
      return { go: () => discoverParts(seedsOf(f9.ref), rolesOf("uses"), null, w.slot, meter), meter };
    };
    const fits = go(1_023, 1_025);
    ok(fits.go());
    assert.equal(1 + 1_023 * 1_025, FRACTION_BUDGET);
    assert.equal(fits.meter.work.fractions, FRACTION_BUDGET);
    assert.throws(() => go(1_024, 1_024).go(), ExecutionLimit);
  });
});

describe("whole-and-parts costs", () => {
  test("the counters of §9 and Copy, for the report", (t) => {
    for (const [name, go] of [
      ["§9", (m: DemandsWork) => discoverParts(seedsOf(f9.ref), rolesOf("uses"), null, nine().slot, m)],
      ["Copy", (m: DemandsWork) => discoverParts(seedsOf(f9.ref), rolesOf("uses"), null, stores([L9c, R9c], PLAN9C).slot, m)],
      ["second role", (m: DemandsWork) => discoverParts(seedsOf(f9.ref), rolesOf("uses", "inference"), null, stores([L9, R9], PLAN9S).slot, m)],
    ] as const) {
      const m = new DemandsWork();
      ok(go(m));
      t.diagnostic(`${name}: discover ${JSON.stringify(m.discover)} joint ${JSON.stringify({ demands: m.demands, rosters: m.rosters, candidates: m.candidates, octets: m.octets, lookups: m.lookups, verifications: m.verifications, hashes: m.hashes, addresses: m.addresses, repeats: m.repeats, inventories: m.inventories, responseDecodes: m.response.responseDecodes, decodes: m.response.decodes, fractions: m.work.fractions })}`);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Named small faults. Each test runs alone on unchanged source first, then alone on a disposable mutant.

describe("whole-and-parts named faults", () => {
  const go = (w: { slot: Column[] }, roles = rolesOf("uses"), meter = new DemandsWork()) => discoverParts(seedsOf(f9.ref), roles, null, w.slot, meter);
  const sym = (w: { slot: Column[] }) => outcome(runDiscoverParts(seedsOf(f9.ref), rolesOf("uses"), null, w.slot, new DemandsWork(), notesCollide));

  test("fault: skip a leaf's pointers request", () => {
    const w = nine();
    assert.equal(questionsOf(ok(go(w))).join(""), published9("Questions"));
    assert.ok(calls(w.log, "answer").some((x) => x.arg === clean(qPointers(L9, h9.ref))));
  });

  test("fault: use a local row as a position", () => {
    assert.deepEqual(targetsOf(ok(go(nine())))[1], TARGETS9[1]);
  });

  test("fault: fill positions from a witness body", () => {
    const w = nine((s) => offerFresh(s.L!, qPointers(L9, a9.ref), response(REF_KEY_T, POINTER_T, [A9_ROW1]), [a9.bytes]));
    assert.equal(reason(go(w)), "incomplete");
    assert.deepEqual(askedAtA(w.log, [L9, R9]), [1]);
  });

  test("fault: filter exposed positions by role", () => {
    assert.deepEqual(summary(ok(go(nine()))).groups, GROUPS9);
  });

  test("fault: ask only the exposing component", () => {
    const w = nine();
    assert.equal(summary(ok(go(w))).bytes, published9("Result"));
    assert.ok(calls(w.log, "answer").some((x) => x.arg === clean(qIncoming(R9, "uses", tg.occ(a9.ref, 1)))));
  });

  test("fault: ask twice for a copied position", () => {
    const run = ok(go(stores([L9c, R9c], PLAN9C)));
    assert.equal(sha(questionsOf(run).join("")), VARIANTS9[0]![3]);
  });

  test("fault: lose one position contributor", () => {
    assert.deepEqual(targetsOf(ok(go(stores([L9c, R9c], PLAN9C))))[1], [[null, []], [0, [[6, 1], [7, 1]]], [1, [[6, 0], [7, 0]]]]);
  });

  test("fault: skip whole targets on pointers failure", () => {
    const w = nine(both(withhold("L", qPointers(L9, g9.ref), []), withhold("R", qPointers(R9, g9.ref), [g9.bytes])));
    assert.equal(reason(go(w)), "incomplete");
    assert.ok(calls(w.log, "answer").some((x) => x.arg === clean(qPointers(L9, h9.ref))), "h is followed");
  });

  test("fault: drop the good component on another's failure", () => {
    const w = nine(withhold("R", qPointers(R9, a9.ref), []));
    assert.equal(reason(go(w)), "incomplete");
    assert.deepEqual(askedAtA(w.log, [L9, R9]), [0, 1]);
    assert.ok(calls(w.log, "answer").some((x) => x.arg === clean(qPointers(L9, g9.ref))), "g is reached");
  });

  test("fault: follow a failed position response", () => {
    // R commits to an empty answer at Occurrence(a,1) but delivers g's row and g: it fails individually.
    const q = qIncoming(R9, "uses", tg.occ(a9.ref, 1));
    const w = nine((s) => offer(s.R!, q, stipulated(q, response(RT, POINTER_T, [])), PLAN9[13]!.resp, [g9.bytes]));
    assert.equal(reason(go(w)), "incomplete");
    assert.ok(!w.log.some((x) => x.arg === clean(qPointers(L9, g9.ref))), "g is never reached");
  });

  test("fault: stop before exploring a partial response", () => {
    const w = nine(both((s) => offerFresh(s.L!, qPointers(L9, a9.ref), response(REF_KEY_T, POINTER_T, [A9_ROW1]), [a9.bytes]), notesAtG(L9, "12")));
    assert.equal(sym(w), "identity-conflict");
  });

  test("fault: follow outgoing targets", () => {
    const W: Comp = { ...W1, held: [a1] };
    const run = ok(discoverParts(seedsOf(a1.ref), rolesOf("uses"), null, stores([W], schedule([W], ["uses"], [[a1.ref, [0, 1]]])).slot));
    assert.deepEqual(summary(run).visits, [a1.ref]);
  });

  test("fault: emit pointers rows", () => {
    assert.equal(summary(ok(go(nine()))).bytes, published9("Result"));
  });

  test("fault: number contributors among incoming demands alone", () => {
    assert.deepEqual(summary(ok(go(nine()))).groups, GROUPS9);
  });

  test("fault: forget encounters across indexes", () => {
    const w = nine(both(withhold("L", qPointers(L9, a9.ref), [a9.bytes, NOTE1]), (s) => {
      s.L!.answers.set(clean(qIncoming(L9, "uses", tg.ref(a9.ref))), () => ({ response: unhex(response(RT, POINTER_T, [])), candidates: [NOTE2] }));
    }));
    assert.equal(sym(w), "identity-conflict");
  });

  test("fault: forget inventory across indexes", () => {
    const W: Comp = { name: "W", src: "57", rev: "01", held: [f9] };
    const plan = schedule([W], ["uses"], [[f9.ref, [0]]]);
    const w = stores([W], plan, (s) => offerFresh(s.W!, plan[0]!.q, plan[0]!.resp, plan[0]!.bodies, "02", "02"));
    assert.equal(reason(go(w)), "incomplete");
  });

  test("fault: check implied rows separately by index", () => {
    assert.equal(reason(go(nine((s) => offerFresh(s.L!, qPointers(L9, a9.ref), EMPTY_POINTERS)))), "incomplete");
  });

  test("fault: reset demand limits between batches", () => {
    const w = nine();
    assert.throws(() => runDiscoverParts(seedsOf(f9.ref), rolesOf("uses"), null, w.slot, new DemandsWork(), null, { ...LIMITS, demands: 25 }), ExecutionLimit);
    assert.equal(calls(w.log, "answer").length, 22);
  });

  test("fault: reset fraction limits between batches", () => {
    const X = (n: number) => 1n << BigInt(8 * (n - 1));
    const W: Comp = { name: "W", src: "57", rev: "01", held: [f9] };
    const plan = schedule([W], ["uses"], [[f9.ref, [0]]]);
    const wideBody = unhex(bodyHex({ pointers: [["x", tg.num(X(1_024), X(1_024) + 1n), null]] }));
    const w = stores([W], plan, (s) => s.W!.answers.set(clean(plan[2]!.q), () => ({ response: unhex(plan[2]!.resp), candidates: [wideBody] })));
    assert.throws(() => go(w), ExecutionLimit);
  });
});
