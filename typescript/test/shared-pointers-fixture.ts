// Hand fixtures of discovery §18 for slice 3.45 (docs/alg2/3-45-shared-evidence.md), transcribed
// from the hand fixture of test/acquire-pointers.test.ts (slice 3.36) without change: §8's two
// roles and paths, the §16 holdings L, R and E, their keyed stores with pointers answers, and the
// §16 and §18 rules. Everything is assembled by the hand encoder and signer of ./hand.ts; no witness
// code builds an expected value.

import assert from "node:assert/strict";
import type { Column, StrictAnswer } from "../src/acquire.ts";
import type { Lookup, RosterEntry } from "../src/coverage.ts";
import { correctEndpoints } from "../src/correct.ts";
import { DemandsWork } from "../src/demands.ts";
import { encodeRequest, isRequest } from "../src/request.ts";
import type { BoundRule, Value } from "../src/value.ts";
import {
  author, clean, header, HEADER_T, hex, J, K, pointer, POINTER_T, PROOF_T, proofRow, REF_KEY_T, refKey, response, row, sha, tg, unhex,
} from "./hand.ts";
import { plain, stipulated, type Call } from "./helpers/columns.ts";
import { at0, qOf } from "./helpers/endpoints.ts";
import { and, caseOf, eq, lit, local, matchingOf, member, not, or, param, pointerOf, row as rowS } from "./helpers/expressions.ts";
import { bindTo, pairTy, rulePlan, SH, SS, textValue, TH, TS } from "./helpers/rules.ts";
import { causesHex, decisionsHex, dOf, NEG_EMPTY, ok, reason, roleKey, ROLES2, rolesOf, RT, survivorsHex } from "./helpers/standing.ts";
import { option, refT } from "./helpers/types.ts";
import { bytesOf, FALSE, keyValue, make, TRUE } from "./helpers/values.ts";
import {
  a, b, BODY, BODY_MISS, c, d, f, GUARD, LETTERS, nameOf, pointerOrder, PROOF_MISS, PTR_MISS, REF, SIG, SPEC, type Store, type Vary,
} from "./rows-fixture.ts";

// ---------------------------------------------------------------------------------------------
// §8's two roles and two paths: five bodies by K with absent times.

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

const qIn = (h: Holdings, role: string, t: string, at: bigint | null = at0) => qOf(h, "incoming", RT, roleKey(role, t), at);
const qBody = (h: Holdings, r: string, at: bigint | null = at0) => qOf(h, "body", REF_KEY_T, refKey(r), at);
const qProof = (h: Holdings, r: string, at: bigint | null = at0) => qOf(h, "proof", REF_KEY_T, refKey(r), at);
const qPtr = (h: Holdings, r: string, at: bigint | null = at0) => qOf(h, "pointers", REF_KEY_T, refKey(r), at);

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

// ---------------------------------------------------------------------------------------------
// Keyed routes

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

/** Run the §18 binding under a rule and D, on a fresh or given meter. */
function run18(x: Lab, rule: BoundRule, D: Value = dOf(f), meter = new DemandsWork(), roles = ROLES2()) {
  return correctEndpoints(D, roles, rule, x.at, x.columns, x.S, x.H, x.P, meter);
}

const headerInput = (letter: string) => [
  ["author", { kind: "key", key: unhex(K) }], ["authored", { kind: "none" }], ["generation", { kind: "number", numerator: 2n, denominator: 1n }],
  ["lower", { kind: "none" }], ["profile", { kind: "text", value: "preview.1" }], ["ref", refT(REF[letter]!)], ["upper", { kind: "none" }],
];
const keysInput = (ks: string[]) => ks.map((k) => ({ kind: "key", key: unhex(k) }));
/** A resolved pair Value from hand fields. */
export function pairValue(mask: number, s: string, t: string, e: { sh?: string | null; ss?: string[]; th?: string | null; ts?: string[] }): Value {
  const fields: [string, unknown][] = [["source", refT(REF[s]!)]];
  if (mask & 1) fields.push([SH, e.sh === null ? { kind: "none" } : { kind: "some", value: headerInput(e.sh!) }]);
  if (mask & 2) fields.push([SS, keysInput(e.ss!)]);
  fields.push(["target", refT(REF[t]!)]);
  if (mask & 4) fields.push([TH, e.th === null ? { kind: "none" } : { kind: "some", value: headerInput(e.th!) }]);
  if (mask & 8) fields.push([TS, keysInput(e.ts!)]);
  return make(pairTy(mask), fields);
}

// ---------------------------------------------------------------------------------------------
// Rules (11 §4 syntax as checked by 3.30, 3.32 and 3.35)

const field = (e: unknown, s: string) => ["field", e, s];
const sel = (name: string) => field(rowS, name);
const pairSel = (name: string) => field(field(rowS, "pair"), name);
// §14: verified self-retraction (§16 tests 1 and 2) and the W rule with §16 tests 0 and 3.
const T0 = caseOf(sel(SH), lit(TRUE), "s", caseOf(sel(TH), lit(TRUE), "t", not(member(field(local("s"), "author"), sel(SS)))));
const T1 = caseOf(sel(SH), lit(FALSE), "s", caseOf(sel(TH), lit(FALSE), "t", eq(field(local("s"), "author"), field(local("t"), "author"))));
const QQ = eq(field(field(rowS, "p"), "role"), lit(textValue("quotes")));
const TEST3_16 = or(lit(TRUE), matchingOf(and(QQ, member(lit(keyValue(J)), pairSel(TS)))));
// §17: O, C on the predicate's Pointer p; §18's X compares extract(6, p.target) with Some(pair.target).
const Pp = field(rowS, "p");
const O = eq(field(Pp, "target"), lit(make({ kind: "target" }, { kind: "occurrence", address: unhex(f), position: 0n })));
const C = eq(field(Pp, "context"), lit(make(option({ kind: "text" }), { kind: "some", value: { kind: "text", value: "c" } })));
const U = eq(field(Pp, "role"), lit(textValue("uses")));
const X = eq(["extract", 6, field(Pp, "target")], ["some", pairSel("target")]);
const REF_A = make({ kind: "ref" }, refT(a));
/** §18 test 0: ignore if source = a and not (P(O) and M(C)). Test 5: dispute if true or P(X). */
const TEST0 = and(eq(sel("source"), lit(REF_A)), not(and(pointerOf(O), matchingOf(C))));
const TEST5 = or(lit(TRUE), pointerOf(X));
const RULE18 = [[[TEST0, "ignore"], [eq(rowS, param("expected")), "ignore"], [T0, "ignore"], [T1, "suppress"], [TEST3_16, "dispute"], [TEST5, "dispute"]], "dispute"];
const PLAN18 = rulePlan(RULE18, [["expected", "value", pairTy(15)]]);
/** §16's four tests without the §18 additions: a rule needing no source read. */
const RULE16 = [[[eq(rowS, param("expected")), "ignore"], [T0, "ignore"], [T1, "suppress"], [TEST3_16, "dispute"]], "dispute"];
const PLAN16 = rulePlan(RULE16, [["expected", "value", pairTy(15)]]);

/** W and W0 of §14 on a → f. */
const W = pairValue(15, "a", "f", { sh: "a", ss: [J, K], th: "f", ts: [J] });
const W0 = pairValue(15, "a", "f", { sh: "a", ss: [J, K], th: "f", ts: [] });
const RULE_W = bindTo(PLAN18, [["expected", W]]);
const RULE_W0 = bindTo(PLAN18, [["expected", W0]]);
const RULE16_W = bindTo(PLAN16, [["expected", W]]);
/** Only suppress if P(X), fallback ignore: no matching, no endpoint field. */
const ONLY_PX = bindTo(rulePlan([[[pointerOf(X), "suppress"]], "ignore"]));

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

/** Withholds one pointers answer. */
export const withholdPtr = (who: "L" | "R", letter: string): Vary => (s) => {
  const h = who === "L" ? L0 : R0;
  const x = pointersAt(h, letter);
  withhold(s[who]!, qPtr(h, REF[letter]!), x.resp, x.bodies);
};
/** A fresh commitment to a smaller pointers answer: the omitted positions are gone, the body stays, a new token. */
export const omitPtr = (who: "L" | "R", letter: string, keep: number[]): Vary => (s) => {
  const h = who === "L" ? L0 : R0;
  offerFresh(s[who]!, qPtr(h, REF[letter]!), response(REF_KEY_T, POINTER_T, pointersRows(letter, keep)), keep.length > 0 ? [BODY[letter]!] : [], "02");
};

export {
  a, b, c, d, f, REF, BODY, SPEC, nameOf, L0, R0, E0, qIn, qBody, qProof, qPtr, incomingAt, bodyAt, proofAt, pointersAt, pointersRows,
  stipulated, offer, offerFresh, withhold, storeOf, column, lab, dOf, rolesOf, ROLES2, ok, reason, run18, rulePlan, bindTo, make,
  RULE_W, RULE_W0, RULE16_W, ONLY_PX, PLAN16, PLAN18, W, W0, T0, T1, TEST3_16, NEG_EMPTY, PTR_MISS, BODY_MISS, PROOF_MISS,
  SOURCE8, ENDPOINT20, INCOMING20, INCOMING16, UNION_HEX, UNION_POSITIONS, bytesOf, survivorsHex, causesHex, decisionsHex, eq, lit, sel,
  and, X, O, C, U, hex, unhex, sha, clean,
  type Holdings, type Store, type Call, type Lab,
};
