// Slice 3.33 (docs/alg2/3-33-endpoint-rows.md): which rows gave the rule its inputs? Endpoint
// fields from strict body and proof reads (spec/alg2/08-discovery.md §4, 03 §4, 04 §4).
//
// Every body, proof, request, typed response, receipt and observation below is assembled by the
// hand encoder and signer of ./hand.ts. Each published length and digest of discovery §15 and the
// §14 values it reuses is reproduced from hand bytes before any witness call. Every range, miss,
// contribution, key position, element, node count, lookup bound and retained count is derived by
// hand from the §15 tables and the brief, in the comment beside its assertion. The reads come from
// genuine 3.25 sequences whose routes are keyed: each accepts exactly the listed inputs and throws
// on anything else, and an armed route throws on any call.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { inspectCoverage, type Lookup, type RosterEntry } from "../src/coverage.ts";
import { demandAt, DemandsWork } from "../src/demands.ts";
import type { Column, StrictAnswer } from "../src/acquire.ts";
import {
  assemblePair, elementRows, EndpointField, EndpointPair, EndpointWork, fieldElements, fieldValue, inspectField, inspectPair,
  isEndpointField, isEndpointPair, pairUse, prepareField, resolvedPair, rowField,
} from "../src/fields.ts";
import { encodeRequest, isRequest, type IndexName } from "../src/request.ts";
import { inspectResponse, rowEvidence } from "../src/response.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { acquireSequence, type SequenceResult, type SequenceStep, sequenceStep } from "../src/sequence.ts";
import {
  assembleStrict, contributorsAt, inspectStrict, type StrictRead, strictDemand, strictMisses, strictRange, strictValue,
} from "../src/strict.ts";
import {
  bindRule, checkRule, checkValues, compareValues, decodeValue, encodeValue, endpointPair, inspectJudgment, judgeRule, judgmentEntry,
  judgmentPair, judgmentSite, makeValue, projectEndpoints, rulePair, runValues, setSize, startRule, Value, ValueWork, type CheckedRule,
  type ParameterDeclaration, type ValueInput, type ValueType,
} from "../src/value.ts";
import { Unimplemented } from "../src/restricted.ts";
import {
  a, A, A_SPEC, ALL_KEY, ALL_KEY_T, ar, author, AUTHOR_KEY_T, authorKey, b, B, B_SPEC, bodyHex, bs, C, clean, COVERAGE, hex, header,
  HEADER_T, INCOMING_T, incomingKey, J, K, LOCATION_KEY_T, locationKey, observation, OBSERVATION, opt, optP, P, P2, POINTER_T,
  PROOF_T, proofRow, Q, qHex, receipt, rec, REF_KEY_T, refKey, response, row, SEED_J, SEED_K, sha, signBy, tg, tx, unhex, wrap,
  type BodySpec,
} from "./hand.ts";

// ---------------------------------------------------------------------------------------------
// Hand encodings (05 §§1–3)

const HEAD = "85" + tx("rhizomatic.value") + "02" + tx("preview.1");
const SET_K = ar("0d", "07");
const OPT_H = opt(HEADER_T);
const utf8hex = (s: string) => Buffer.from(s, "utf8").toString("hex");
/** X: a Ref of 32 octets, each 80 hex. By hand b (66c2…) < X (80…) < a (e372…). */
const X = "80".repeat(32);
const HB = header(b, B_SPEC);
const HA = header(a, A_SPEC);
const signersP = (...ks: string[]) => ar(...ks.map(bs));
const keysHex = (...refs: string[]) => HEAD + ar("0d", REF_KEY_T) + ar(...refs.map(refKey));
const optionHex = (h: string | null) => HEAD + OPT_H + optP(h);
const signersHex = (...ks: string[]) => HEAD + SET_K + signersP(...ks);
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
  return HEAD + rec(...types) + ar(...items);
}
const PR = (r: string, p: string, s: string) => row(refKey(r), proofRow(p, r, s));
const H_UNION = response(REF_KEY_T, HEADER_T, [row(refKey(b), HB), row(refKey(a), HA)]);
const P_UNION = response(REF_KEY_T, PROOF_T, [PR(b, Q, K), PR(a, C, J), PR(a, P, K), PR(a, P2, K)]);

const TABLE: [string, string, number, string][] = [
  ["Keys B, X, A", keysHex(b, X, a), 146, "9a437a5ed680458941e44a5a3f03f792c0cf2ab5df5bae7674dc73b6fe454ceb"],
  ["H union", H_UNION, 375, "8ab1b3e9b2c4c464fada2a0444bdf802a531c6832b968edbdc21b667ad8b54c5"],
  ["P union", P_UNION, 1_250, "115cf21b5fd919f4cbdea83f3d5491dcac55304191f55453c291de5a3b5fcf91"],
  ["Header option at B", optionHex(HB), 194, "f38ccf4cb6a05cff22497483141599f758df84bc8a50152d6b07268ba3a8ac58"],
  ["Header option at X", optionHex(null), 106, "f15e70b8325d80ad8b242f412885b730b00fdb318e89167d7b50d318f8a00a78"],
  ["Header option at A", optionHex(HA), 191, "5695c4e471fc60421a730a2ef596d4ded36c117811e427762fcb41fab1b97ced"],
  ["Signers at B", signersHex(K), 67, "4e180ff565e479ba36d677c85ff6657a07a4493fcf7db324399b318eaf2a3ea7"],
  ["Signers at X", signersHex(), 33, "2bd570ecc15c6368c27e62e31f4cf11faf259a4004136b53fd1a1074cae07888"],
  ["Signers at A", signersHex(J, K), 101, "7dc3dd99731783aa813f9650c7a7478163c98089859b053b14136c5012ba5b37"],
  ["A → B", pairHex(a, b, { sh: HA, ss: [J, K], th: HB, ts: [K] }), 614, "0be64ad760b38416df4345a15d998a561d2ccaeb463ead611740c7022cda1fb0"],
  ["B → X", pairHex(b, X, { sh: HB, ss: [K], th: null, ts: [] }), 461, "c5b1ebeefad59fd14687a7ddf260423250e4d33662e3c1a2a14132c2779cdd9d"],
  ["A → A", pairHex(a, a, { sh: HA, ss: [J, K], th: HA, ts: [J, K] }), 645, "c40bdf6ea61a4db05de58d69bb8c21e83cae0cc0496c4e34e625fe07b10e6573"],
  ["P union without P2", response(REF_KEY_T, PROOF_T, [PR(b, Q, K), PR(a, C, J), PR(a, P, K)]), 958,
    "44c373913e0ef29d66ac52744e3d88eb0918c3545c1f4f872a96eee10e1a21c0"],
  ["P union without C", response(REF_KEY_T, PROOF_T, [PR(b, Q, K), PR(a, P, K), PR(a, P2, K)]), 958,
    "a8b769faae1f101ce08abb496491accf54307c82fd742a1f8421f8351e0df0d9"],
  ["A → B without C", pairHex(a, b, { sh: HA, ss: [K], th: HB, ts: [K] }), 580, "53ddbb732752be5b9613d04fc45ba2aa29145db7dd0365f91654be8d976a09d5"],
];
const published = (name: string) => clean(TABLE.find((x) => x[0] === name)![1]);

// discovery §8 "Two roles and two paths": f and a claim K with absent times.
const F_SPEC: BodySpec = { pointers: [["finding", tg.text("result"), null]] };
const F8 = unhex(bodyHex(F_SPEC));
const f = sha(F8);
const AF_SPEC: BodySpec = { pointers: [["uses", tg.ref(f), null], ["uses", tg.ref(f), null], ["quotes", tg.ref(f), "c"], ["uses", tg.occ(f, 0), null]] };
const A8 = unhex(bodyHex(AF_SPEC));
const af = sha(A8);
const HF = header(f, F_SPEC);
const HAF = header(af, AF_SPEC);
// Deterministic chapter 03 signatures: K and J on a, J on f.
const SIG_KA = clean(signBy(SEED_K, A8));
const SIG_JA = clean(signBy(SEED_J, A8));
const SIG_JF = clean(signBy(SEED_J, F8));
const W_HEX = pairHex(af, f, { sh: HAF, ss: [J, K], th: HF, ts: [J] });
const W0_HEX = pairHex(af, f, { sh: HAF, ss: [J, K], th: HF, ts: [] });
const FIVE = (sh: string | null, ss: string[]) => pairHex(af, f, { sh, ss, th: HF });

describe("discovery §15 lengths and hashes, by hand", () => {
  test("all fifteen values of the table, the orders behind them and the §14 values reused", () => {
    for (const [name, h, octets, digest] of TABLE) assert.deepEqual([unhex(h).length, sha(h)], [octets, digest], name);
    assert.ok(b < X && X < a, "keys B, X, A in Ref order");
    assert.ok(clean(C) < clean(P) && clean(P) < clean(P2) && J < K, "C by J, then P and P2 by K");
    assert.deepEqual([F8.length, f, A8.length, af], [90, "21062aaee092a24b81ec054a41d2819704810201e0ed72af0cd34f602555cbe5",
      247, "6f42211d68b5711fbcf8baf97047eae2af0f1addc6fc2bca647b89c26cbe7a65"]);
    assert.ok(f < af && SIG_JA < SIG_KA, "f before a; J's proof on a before K's");
    for (const [h, octets, digest] of [
      [W_HEX, 611, "e1bcaf061d269961ad6a70c6110b9eb768d852164469684896c27a9191c4c1b8"],
      [W0_HEX, 577, "778ea3199ae5b6da91508307e05501b50a218a726cf1c443f1e68bc9cc94e3eb"],
      [FIVE(HAF, [J, K]), 558, "ffcf17bce42792fbeee4d1bdd646574a10ac3a6191bc1978bf33fb44830aaefc"],
      [FIVE(HAF, [J]), 524, "a8feead24dac8f12c335b41e11852d21ba38e55874c6a93c2884f71776bffcf6"],
      [FIVE(null, [J, K]), 473, "26db671f0bd5e4f2744e6277ad57657d5c5d6e634a5ba971527b6ce8b577e265"],
    ] as const) assert.deepEqual([unhex(h).length, sha(h)], [octets, digest]);
  });
});

// ---------------------------------------------------------------------------------------------
// Keyed components

/** One answer: the standalone response (null to withhold) and the candidate bodies. */
interface Ans { readonly resp: string | null; readonly cands: readonly Uint8Array[] }
const hit = (r: string, spec: BodySpec, body: Uint8Array): Ans => ({ resp: response(REF_KEY_T, HEADER_T, [row(refKey(r), header(r, spec))]), cands: [body] });
const BODY_MISS: Ans = { resp: response(REF_KEY_T, HEADER_T, []), cands: [] };
const PROOF_MISS: Ans = { resp: response(REF_KEY_T, PROOF_T, []), cands: [] };
/** Proof rows at r by [contents, signer], already in Bytes order, with the body as candidate. */
function proofs(r: string, body: Uint8Array, rows: readonly (readonly [string, string])[]): Ans {
  for (let i = 1; i < rows.length; i += 1) assert.ok(clean(rows[i - 1]![0]) < clean(rows[i]![0]), "fixture rows in order");
  return { resp: response(REF_KEY_T, PROOF_T, rows.map(([p, s]) => PR(r, p, s))), cands: [body] };
}
const PA = [P, K] as const;
const P2A = [P2, K] as const;
const CA = [C, J] as const;
const QB = [Q, K] as const;

interface Comp {
  readonly name: string;
  /** The source octets, hex. Defaults to the ASCII name. */
  readonly source?: string;
  readonly rev?: string;
  readonly body?: Readonly<Record<string, Ans>>;
  readonly proof?: Readonly<Record<string, Ans>>;
}
const routes = { armed: false, calls: 0 };
let tokens = 0x5100;

/** A column whose pins, lookup and answer accept exactly the listed q and evidence Refs. */
function column(c: Comp): Column {
  const source = c.source ?? utf8hex(c.name);
  const rev = c.rev ?? "01";
  const pins = new Map<string, RosterEntry[]>();
  const answers = new Map<string, StrictAnswer>();
  const held = new Map<string, { bodies: Uint8Array[]; proofs: Uint8Array[] }>();
  for (const [index, table] of [["body", c.body ?? {}], ["proof", c.proof ?? {}]] as const) {
    for (const [r, ans] of Object.entries(table)) {
      const q = clean(qHex(source, rev, "01", null, index, REF_KEY_T, refKey(r)));
      const z = wrap(K, COVERAGE, receipt(q, "01", ans.resp === null ? sha(index === "body" ? BODY_MISS.resp! : PROOF_MISS.resp!) : sha(ans.resp)));
      const o = wrap(J, OBSERVATION, observation(q, K, (++tokens).toString(16).padStart(4, "0"), [sha(z)]));
      pins.set(q, [{ issuer: unhex(K), pin: { observer: unhex(J), observation: unhex(sha(o)) } }]);
      held.set(sha(o), { bodies: [o], proofs: [author(o)] });
      held.set(sha(z), { bodies: [z], proofs: [author(z)] });
      answers.set(q, { response: ans.resp === null ? null : unhex(ans.resp), candidates: ans.cands });
    }
  }
  const guard = () => {
    if (routes.armed) throw new Error(`${c.name}: a route was called after acquisition`);
    routes.calls += 1;
  };
  const qOf = (q: unknown) => {
    assert.ok(isRequest(q));
    return hex(encodeRequest(q));
  };
  return {
    name: c.name, source: unhex(source), revision: unhex(rev), boundary: unhex("01"), cutoffs: [],
    pins: (q) => {
      guard();
      const x = pins.get(qOf(q));
      if (x === undefined) throw new Error(`${c.name}: unlisted q at pins`);
      return x;
    },
    lookup: ((ref: Uint8Array) => {
      guard();
      const x = held.get(hex(ref));
      if (x === undefined) throw new Error(`${c.name}: unlisted Ref at lookup`);
      return { bodies: [...x.bodies], proofs: [...x.proofs] };
    }) as Lookup,
    answer: (q) => {
      guard();
      const x = answers.get(qOf(q));
      if (x === undefined) throw new Error(`${c.name}: unlisted q at answer`);
      return x;
    },
  };
}

const T_SET = (of: ValueType): ValueType => ({ kind: "set", of });
const REF_KEY: ValueType = { kind: "record", fields: [["ref", { kind: "ref" }]] };
const refT = (h: string) => ({ kind: "ref", address: unhex(h) }) as const;
/** A checked Set({ref Ref}) built afresh. */
function refKeys(...refs: string[]): Value {
  const r = makeValue(T_SET(REF_KEY), refs.map((h): ValueInput => [["ref", refT(h)]]), new ValueWork());
  assert.ok(r.ok, "fixture keys");
  return r.value;
}
const strictStep = (index: IndexName, keys: Value, slot: number[], access: "indexed" | "batch" = "indexed"): SequenceStep =>
  ({ mode: "strict", access, index, keys, slot });

function seq(comps: readonly Comp[], steps: readonly SequenceStep[], meter = new DemandsWork()): SequenceResult {
  routes.armed = false;
  const r = acquireSequence(null, comps.map(column), steps, meter);
  routes.armed = true;
  return r;
}
function readOf(r: SequenceResult, step: number): StrictRead {
  assert.ok(r.ok, `expected a sequence, got ${r.ok ? "" : `${r.reason} at ${r.step}`}`);
  const s = sequenceStep(r.sequence, step);
  const x = assembleStrict(s.index, s.keys, s.names, s.demands);
  assert.ok(x.ok, "assembled strict read");
  return x.read;
}

// The §15 components. H: East, West. P: Zed, Alpha, Mirror.
const EAST: Comp = { name: "East", body: { [b]: BODY_MISS, [X]: BODY_MISS, [a]: hit(a, A_SPEC, A) } };
const WEST: Comp = { name: "West", body: { [b]: hit(b, B_SPEC, B), [X]: BODY_MISS, [a]: hit(a, A_SPEC, A) } };
const zed = (atA: Ans, rev = "01", name = "Zed"): Comp => ({ name, source: utf8hex("Zed"), rev, proof: { [b]: PROOF_MISS, [X]: PROOF_MISS, [a]: atA } });
const alpha = (atA: Ans, rev = "01", atX: Ans = PROOF_MISS): Comp =>
  ({ name: "Alpha", rev, proof: { [b]: proofs(b, B, [QB]), [X]: atX, [a]: atA } });
const mirror = (atA: Ans, rev = "01"): Comp => ({ name: "Mirror", rev, proof: { [b]: PROOF_MISS, [X]: PROOF_MISS, [a]: atA } });
const ORIGINAL = (): Comp[] => [EAST, WEST, zed(proofs(a, A, [PA, P2A])), alpha(proofs(a, A, [CA, PA])), mirror(proofs(a, A, [CA, P2A]))];
/** H then P as two strict steps of one sequence: H over columns 0, 1 and P over 2, 3, 4. */
function both(comps: readonly Comp[] = ORIGINAL(), o: { hSlot?: number[]; pSlot?: number[]; pKeys?: string[]; meter?: DemandsWork } = {}) {
  const r = seq(comps, [strictStep("body", refKeys(b, X, a), o.hSlot ?? [0, 1]), strictStep("proof", refKeys(...(o.pKeys ?? [b, X, a])), o.pSlot ?? [2, 3, 4])], o.meter);
  return { r, H: readOf(r, 0), P: readOf(r, 1) };
}
const bytesOf = (v: Value) => hex(encodeValue(v).bytes);

/** Everything a reader sees of a read: union bytes, ranges, groups and misses. */
function summary(run: StrictRead) {
  const s = inspectStrict(run);
  return {
    bytes: bytesOf(s.value),
    ranges: Array.from({ length: setSize(s.keys) }, (_, i) => { const r = strictRange(run, i); return [r.start, r.end]; }),
    groups: Array.from({ length: s.rows }, (_, r) => contributorsAt(run, r).map((x) => [x.demand, x.row])),
    misses: strictMisses(run),
  };
}

/** The proof contents at a contribution of a P read. */
function proofAt(run: StrictRead, d: number, r: number): string {
  const e = demandAt(inspectStrict(run).demands, d);
  assert.ok(e.mode === "strict");
  return hex(rowEvidence(e.response, r).proof!);
}
/** The body Ref and bytes behind a contribution. */
function bodyAt(run: StrictRead, d: number, r: number) {
  const e = demandAt(inspectStrict(run).demands, d);
  assert.ok(e.mode === "strict");
  const ev = rowEvidence(e.response, r);
  return { ref: hex(ev.ref), body: hex(ev.body) };
}

// ---------------------------------------------------------------------------------------------
// Rule syntax (11 §4) and plans

const SH = "sourceHeader", SS = "sourceSigners", TH = "targetHeader", TS = "targetSigners";
const NAMES = [SH, SS, TH, TS] as const;
const namesOf = (mask: number) => NAMES.filter((_, e) => (mask & (1 << e)) !== 0);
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
  const r = makeValue(type, input, new ValueWork());
  assert.ok(r.ok, "fixture value");
  return r.value;
}
const narrow = (s: string, t: string) => make(pairTy(0), [["source", refT(s)], ["target", refT(t)]]);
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
/** Each selected field compared to itself in its own test, outside or inside matching. */
const subsetRule = (mask: number, inside = false, whole = false) => [[
  ...(whole ? [[eq(rowS, param("expected")), "ignore"]] : []),
  ...namesOf(mask).map((name) => [inside ? M(self(pairSel(name))) : self(sel(name)), "ignore"]),
], "dispute"];
const FOUR = () => plan(subsetRule(15));

// §14 rules: the verified self-retraction T0, T1 and the W rule with tests 0 and 3.
const T0 = caseOf(sel(SH), lit(TRUE), "s", caseOf(sel(TH), lit(TRUE), "t", not(member(field(local("s"), "author"), sel(SS)))));
const T1 = caseOf(sel(SH), lit(FALSE), "s", caseOf(sel(TH), lit(FALSE), "t", eq(field(local("s"), "author"), field(local("t"), "author"))));
const SRR = [[[T0, "ignore"], [T1, "suppress"]], "dispute"];
const keyValue = (h: string) => make(key, { kind: "key", key: unhex(h) });
const textValue = (s: string) => make({ kind: "text" }, { kind: "text", value: s });
const QQ = eq(field(field(rowS, "p"), "role"), lit(textValue("quotes")));
const TEST3 = or(lit(TRUE), M(and(QQ, member(lit(keyValue(J)), pairSel(TS)))));
const RULE_W = [[[eq(rowS, param("expected")), "ignore"], [T0, "ignore"], [T1, "suppress"], [TEST3, "dispute"]], "dispute"];
const EXPECTED_W: ParameterDeclaration = ["expected", "value", pairTy(15)];

// §12: the group of a → f.
const pointerTy = recordT(["context", option({ kind: "text" })], ["position", { kind: "number" }], ["ref", { kind: "ref" }],
  ["role", { kind: "text" }], ["target", { kind: "target" }]);
const ptr = (position: number, role: string, context: string | null) => make(pointerTy, [
  ["context", context === null ? { kind: "none" } : { kind: "some", value: { kind: "text", value: context } }],
  ["position", { kind: "number", numerator: BigInt(position), denominator: 1n }],
  ["ref", refT(af)], ["role", { kind: "text", value: role }], ["target", refT(f)],
]);
const GROUP = [ptr(0, "uses", null), ptr(1, "uses", null), ptr(2, "quotes", "c")];

const pairBytes = (x: EndpointPair) => bytesOf(resolvedPair(x));
const usesOf = (x: EndpointPair) => inspectPair(x).uses.map((u) => [u.name, inspectField(u.field).index, u.key]);
/** Expanded nodes of one assembly, read as the change in a fresh meter. */
function assembled(p: CheckedRule, n: Value, h: EndpointField | null, pf: EndpointField | null) {
  const m = new EndpointWork();
  const x = assemblePair(p, n, h, pf, m);
  return { x, nodes: m.pairNodes, m };
}

// ---------------------------------------------------------------------------------------------
// Three keys in two slots

describe("discovery §15 three keys in two slots", () => {
  test("H and P as two strict steps: unions, ranges, misses and every (demand, local row) of the table", () => {
    // By hand. H width 2, keys B, X, A: East 0/2/4, West 1/3/5. West's B at (1,0); A at (4,0), (5,0).
    // P width 3: Zed 0/3/6, Alpha 1/4/7, Mirror 2/5/8. Q at (1,0); C at (7,0), (8,0);
    // P at (6,0), (7,1); P2 at (6,1), (8,1). Misses: H 0, 2, 3; P 0, 2, 3, 4, 5.
    const { H, P: Pr } = both();
    assert.deepEqual(summary(H), { bytes: published("H union"), ranges: [[0, 1], [1, 1], [1, 2]], groups: [[[1, 0]], [[4, 0], [5, 0]]], misses: [0, 2, 3] });
    assert.deepEqual(summary(Pr), {
      bytes: published("P union"), ranges: [[0, 1], [1, 1], [1, 4]],
      groups: [[[1, 0]], [[7, 0], [8, 0]], [[6, 0], [7, 1]], [[6, 1], [8, 1]]], misses: [0, 2, 3, 4, 5],
    });
    assert.deepEqual(inspectStrict(H).names, ["East", "West"]);
    assert.deepEqual(inspectStrict(Pr).names, ["Zed", "Alpha", "Mirror"]);
  });

  test("prepared fields: None and {} only at X; the published option and signer bytes at B, X and A", () => {
    const { H, P: Pr } = both();
    const h = prepareField(H);
    const p = prepareField(Pr);
    assert.deepEqual(inspectField(h), { index: "body", read: H, count: 3 });
    assert.deepEqual(inspectField(p), { index: "proof", read: Pr, count: 3 });
    assert.deepEqual([0, 1, 2].map((i) => bytesOf(fieldValue(h, i))), ["Header option at B", "Header option at X", "Header option at A"].map(published));
    assert.deepEqual([0, 1, 2].map((i) => bytesOf(fieldValue(p, i))), ["Signers at B", "Signers at X", "Signers at A"].map(published));
    // Elements: B 1 and 1, X 0 and 0, A 1 header and 2 signers.
    assert.deepEqual([0, 1, 2].map((i) => [fieldElements(h, i), fieldElements(p, i)]), [[1, 1], [0, 0], [1, 2]]);
  });

  test("every element to its union rows and every union row back to its key and element", () => {
    const { H, P: Pr } = both();
    const h = prepareField(H);
    const p = prepareField(Pr);
    // H: B's Header is row 0, A's row 1. P: B's K row 0; A's J row 1, A's K rows 2 and 3.
    assert.deepEqual([elementRows(h, 0, 0), elementRows(h, 2, 0)], [[0], [1]]);
    assert.deepEqual([elementRows(p, 0, 0), elementRows(p, 2, 0), elementRows(p, 2, 1)], [[0], [1], [2, 3]]);
    assert.deepEqual([0, 1].map((r) => rowField(h, r)), [{ key: 0, element: 0 }, { key: 2, element: 0 }]);
    assert.deepEqual([0, 1, 2, 3].map((r) => rowField(p, r)), [
      { key: 0, element: 0 }, { key: 2, element: 0 }, { key: 2, element: 1 }, { key: 2, element: 1 },
    ]);
  });

  test("both directions: each copy to its actual body and proof, each (demand, local row) back to its field", () => {
    const { H, P: Pr } = both();
    const h = prepareField(H);
    const p = prepareField(Pr);
    // Forward: K at A has two proofs, P with two copies and P2 with two copies, each in its component.
    const forward = elementRows(p, 2, 1).map((r) => contributorsAt(Pr, r).map((x) => [inspectStrict(Pr).names[x.demand % 3], proofAt(Pr, x.demand, x.row)]));
    assert.deepEqual(forward, [[["Zed", clean(P)], ["Alpha", clean(P)]], [["Zed", clean(P2)], ["Mirror", clean(P2)]]]);
    for (const r of [0, 1, 2, 3]) for (const x of contributorsAt(Pr, r)) assert.equal(bodyAt(Pr, x.demand, x.row).ref, r === 0 ? b : a);
    for (const x of contributorsAt(H, 1)) assert.deepEqual(bodyAt(H, x.demand, x.row), { ref: a, body: hex(A) });
    // Backward: every (demand, local row) of each read leads through its union row to one field element.
    const backward = (run: StrictRead, fld: EndpointField) => {
      const out: string[] = [];
      for (let r = 0; r < inspectStrict(run).rows; r += 1) {
        for (const x of contributorsAt(run, r)) { const e = rowField(fld, r); out.push(`${x.demand},${x.row}→${e.key}.${e.element}`); }
      }
      return out.sort();
    };
    assert.deepEqual(backward(H, h), ["1,0→0.0", "4,0→2.0", "5,0→2.0"]);
    assert.deepEqual(backward(Pr, p), ["1,0→0.0", "6,0→2.1", "6,1→2.1", "7,0→2.0", "7,1→2.1", "8,0→2.0", "8,1→2.1"]);
    // Each q, its commitment and receipt: P at A in Zed is demand 6.
    const e = demandAt(inspectStrict(Pr).demands, 6);
    assert.ok(e.mode === "strict");
    assert.equal(hex(encodeRequest(e.request)), clean(qHex(utf8hex("Zed"), "01", "01", null, "proof", REF_KEY_T, refKey(a))));
    assert.equal(hex(inspectCoverage(e.coverage).digest!), sha(response(REF_KEY_T, PROOF_T, [PR(a, P, K), PR(a, P2, K)])));
    assert.equal(hex(inspectResponse(e.response).digest), hex(inspectCoverage(e.coverage).digest!));
  });

  test("the three four-field pairs: bytes, 60, 50 and 58 nodes, and each use's read and key position", () => {
    const { H, P: Pr } = both();
    const h = prepareField(H);
    const p = prepareField(Pr);
    const four = FOUR();
    // Pair type 31 nodes; payload A → B 1+1+9+3+1+12+2, B → X 1+1+12+2+1+1+1, A → A 1+1+9+3+1+9+3.
    const cases: [string, string, string, number, number[]][] = [
      ["A → B", a, b, 60, [2, 2, 0, 0]], ["B → X", b, X, 50, [0, 0, 1, 1]], ["A → A", a, a, 58, [2, 2, 2, 2]],
    ];
    for (const [name, s, t, nodes, keys] of cases) {
      const r = assembled(four, narrow(s, t), h, p);
      assert.equal(pairBytes(r.x), published(name), name);
      assert.equal(r.nodes, nodes, name);
      assert.deepEqual(usesOf(r.x), [[SH, "body", keys[0]], [SS, "proof", keys[1]], [TH, "body", keys[2]], [TS, "proof", keys[3]]], name);
    }
  });

  test("A → A: two distinct uses of each projection; reversing to B → A swaps the key positions", () => {
    const { H, P: Pr } = both();
    const h = prepareField(H);
    const p = prepareField(Pr);
    const x = assemblePair(FOUR(), narrow(a, a), h, p);
    const u = inspectPair(x).uses;
    assert.equal(u.length, 4);
    assert.notEqual(u[0], u[2]);
    assert.equal(u[0]!.field, h);
    assert.equal(u[2]!.field, h);
    assert.equal(u[1]!.field, p);
    assert.equal(u[3]!.field, p);
    assert.deepEqual([u[0]!.key, u[2]!.key, u[1]!.key, u[3]!.key], [2, 2, 2, 2]);
    const y = assemblePair(FOUR(), narrow(b, a), h, p);
    assert.equal(pairBytes(y), clean(pairHex(b, a, { sh: HB, ss: [K], th: HA, ts: [J, K] })));
    assert.deepEqual(usesOf(y), [[SH, "body", 0], [SS, "proof", 0], [TH, "body", 2], [TS, "proof", 2]]);
    // K on the two sides of A → B leads to different proofs: Q at B, P and P2 at A.
    const z = assemblePair(FOUR(), narrow(a, b), h, p);
    const kProofs = (use: number, element: number) =>
      elementRows(p, pairUse(z, use).key, element).flatMap((r) => contributorsAt(Pr, r).map((c) => proofAt(Pr, c.demand, c.row)));
    assert.deepEqual(kProofs(3, 0), [clean(Q)]);
    assert.deepEqual(kProofs(1, 1), [clean(P), clean(P), clean(P2), clean(P2)]);
    // The self-pair leads to the same proofs through both uses.
    assert.deepEqual(elementRows(p, pairUse(x, 1).key, 1), elementRows(p, pairUse(x, 3).key, 1));
  });

  test("both slots reversed: demands move by floor(d/c)·c + c − 1 − (d mod c); rows, values and pairs stay", () => {
    const flip = (d: number, c: number) => Math.floor(d / c) * c + c - 1 - (d % c);
    const comps = ORIGINAL();
    const o = both(comps);
    const rv = both(comps, { hSlot: [1, 0], pSlot: [4, 3, 2] });
    for (const [x, y, c] of [[o.H, rv.H, 2], [o.P, rv.P, 3]] as const) {
      const sx = summary(x);
      const sy = summary(y);
      assert.equal(sy.bytes, sx.bytes);
      assert.deepEqual(sy.ranges, sx.ranges);
      assert.deepEqual(sy.groups.map((g) => g.map(([d, r]) => [flip(d!, c), r]).sort((p, q) => p[0]! - q[0]!)), sx.groups);
      assert.deepEqual(sy.misses.map((d) => flip(d, c)).sort((p, q) => p - q), sx.misses);
    }
    const four = FOUR();
    const [ho, po, hr, pr] = [prepareField(o.H), prepareField(o.P), prepareField(rv.H), prepareField(rv.P)];
    for (const [s, t] of [[a, b], [b, X], [a, a]]) {
      assert.equal(pairBytes(assemblePair(four, narrow(s!, t!), hr, pr)), pairBytes(assemblePair(four, narrow(s!, t!), ho, po)));
    }
    assert.deepEqual([0, 1, 2, 3].map((r) => rowField(pr, r)), [0, 1, 2, 3].map((r) => rowField(po, r)));
  });

  test("P asked only at B and A: the source signers use P[1] with coverage §10's six positions; P only at B leaves them unknown", () => {
    const comps = ORIGINAL();
    const { H, P: Pr } = both(comps, { pKeys: [b, a] });
    // Width 3, keys B, A: Zed 0/3, Alpha 1/4, Mirror 2/5. C (4,0),(5,0); P (3,0),(4,1); P2 (3,1),(5,1).
    assert.deepEqual(summary(Pr).groups, [[[1, 0]], [[4, 0], [5, 0]], [[3, 0], [4, 1]], [[3, 1], [5, 1]]]);
    const h = prepareField(H);
    const p = prepareField(Pr);
    const x = assemblePair(FOUR(), narrow(a, b), h, p);
    assert.equal(pairBytes(x), published("A → B"));
    assert.deepEqual(usesOf(x), [[SH, "body", 2], [SS, "proof", 1], [TH, "body", 0], [TS, "proof", 0]]);
    assert.deepEqual(elementRows(p, 1, 0).concat(elementRows(p, 1, 1)).flatMap((r) => contributorsAt(Pr, r).map((c) => `${c.demand},${c.row}`)),
      ["4,0", "5,0", "3,0", "4,1", "3,1", "5,1"]);
    const onlyB = prepareField(both(comps, { pKeys: [b] }).P);
    assert.throws(() => assemblePair(FOUR(), narrow(a, b), h, onlyB), TypeError);
    // The same read still answers a pair that needs only B.
    assert.equal(inspectPair(assemblePair(plan(subsetRule(10)), narrow(b, b), null, onlyB)).uses.length, 2);
  });
});

// ---------------------------------------------------------------------------------------------
// Lose a copy, a proof or a signer

describe("discovery §15 lose a copy, a proof or a signer", () => {
  test("1. Zed loses P at revision 02: the union stays; (6,0) supplied P and now supplies P2", () => {
    const before = both();
    const after = both([EAST, WEST, zed(proofs(a, A, [P2A]), "02"), alpha(proofs(a, A, [CA, PA])), mirror(proofs(a, A, [CA, P2A]))]);
    assert.equal(summary(after.P).bytes, summary(before.P).bytes);
    // Row 2 (P) now has (7,1) alone; row 3 (P2) has (6,0) and (8,1).
    assert.deepEqual(summary(after.P).groups, [[[1, 0]], [[7, 0], [8, 0]], [[7, 1]], [[6, 0], [8, 1]]]);
    assert.deepEqual([proofAt(before.P, 6, 0), proofAt(after.P, 6, 0)], [clean(P), clean(P2)]);
    const [pb, pa] = [prepareField(before.P), prepareField(after.P)];
    assert.deepEqual([0, 1, 2].map((i) => bytesOf(fieldValue(pa, i))), [0, 1, 2].map((i) => bytesOf(fieldValue(pb, i))));
    assert.deepEqual([rowField(pa, 2), rowField(pa, 3)], [{ key: 2, element: 1 }, { key: 2, element: 1 }]);
    assert.deepEqual(elementRows(pa, 2, 1).flatMap((r) => contributorsAt(after.P, r).map((c) => [c.demand, c.row])), [[7, 1], [6, 0], [8, 1]]);
  });

  test("2. Zed and Mirror lose P2: row 3 goes; K at A comes from row 2 alone; all three pairs are unchanged", () => {
    const after = both([EAST, WEST, zed(proofs(a, A, [PA]), "02"), alpha(proofs(a, A, [CA, PA])), mirror(proofs(a, A, [CA]), "02")]);
    assert.equal(summary(after.P).bytes, published("P union without P2"));
    const p = prepareField(after.P);
    assert.deepEqual([elementRows(p, 2, 0), elementRows(p, 2, 1)], [[1], [2]]);
    const h = prepareField(after.H);
    for (const [name, s, t] of [["A → B", a, b], ["B → X", b, X], ["A → A", a, a]] as const) {
      assert.equal(pairBytes(assemblePair(FOUR(), narrow(s, t), h, p)), published(name));
    }
  });

  test("3. Alpha and Mirror lose C: P and P2 move to rows 1 and 2; A has only K at element 0; A → B has 580 octets and 59 nodes", () => {
    const after = both([EAST, WEST, zed(proofs(a, A, [PA, P2A])), alpha(proofs(a, A, [PA]), "02"), mirror(proofs(a, A, [P2A]), "02")]);
    assert.deepEqual(summary(after.P), {
      bytes: published("P union without C"), ranges: [[0, 1], [1, 1], [1, 3]],
      groups: [[[1, 0]], [[6, 0], [7, 0]], [[6, 1], [8, 0]]], misses: [0, 2, 3, 4, 5],
    });
    const p = prepareField(after.P);
    assert.equal(bytesOf(fieldValue(p, 2)), clean(signersHex(K)));
    assert.deepEqual([fieldElements(p, 2), elementRows(p, 2, 0)], [1, [1, 2]]);
    const r = assembled(FOUR(), narrow(a, b), prepareField(after.H), p);
    assert.equal(pairBytes(r.x), published("A → B without C"));
    assert.equal(r.nodes, 59);
  });

  test("4. withholding Alpha's empty X response, or A's body from Zed's answer, refuses the P step", () => {
    const withheld = seq([EAST, WEST, zed(proofs(a, A, [PA, P2A])), alpha(proofs(a, A, [CA, PA]), "01", { resp: null, cands: [] }), mirror(proofs(a, A, [CA, P2A]))],
      [strictStep("body", refKeys(b, X, a), [0, 1]), strictStep("proof", refKeys(b, X, a), [2, 3, 4])]);
    assert.deepEqual(withheld, { ok: false, reason: "incomplete", step: 1 });
    const noBody: Ans = { ...proofs(a, A, [PA, P2A]), cands: [] };
    const r = seq([EAST, WEST, zed(noBody), alpha(proofs(a, A, [CA, PA])), mirror(proofs(a, A, [CA, P2A]))],
      [strictStep("body", refKeys(b, X, a), [0, 1]), strictStep("proof", refKeys(b, X, a), [2, 3, 4])]);
    assert.deepEqual(r, { ok: false, reason: "incomplete", step: 1 });
  });

  test("5. Mirror at Zed's coordinates: the original answers disagree by omission; the same answers keep both copies of both proofs", () => {
    const steps = () => [strictStep("body", refKeys(b, X, a), [0, 1]), strictStep("proof", refKeys(b, X, a), [2, 3, 4])];
    const disagree = seq([EAST, WEST, zed(proofs(a, A, [PA, P2A])), alpha(proofs(a, A, [CA, PA])), zed(proofs(a, A, [CA, P2A]), "01", "Mirror")], steps());
    assert.deepEqual(disagree, { ok: false, reason: "incomplete", step: 1 });
    const r = seq([EAST, WEST, zed(proofs(a, A, [PA, P2A])), alpha(proofs(a, A, [CA, PA])), zed(proofs(a, A, [PA, P2A]), "01", "Mirror")], steps());
    const Pr = readOf(r, 1);
    assert.deepEqual(summary(Pr).groups, [[[1, 0]], [[7, 0]], [[6, 0], [7, 1], [8, 0]], [[6, 1], [8, 1]]]);
    const p = prepareField(Pr);
    assert.equal(bytesOf(fieldValue(p, 2)), published("Signers at A"));
    assert.deepEqual(elementRows(p, 2, 1), [2, 3]);
  });
});

// ---------------------------------------------------------------------------------------------
// a → f with signed responses

const KEYS_FA = () => refKeys(f, af);
const ALL_H = (rev = "01"): Comp[] => [
  { name: "East", rev, body: { [f]: hit(f, F_SPEC, F8), [af]: hit(af, AF_SPEC, A8) } },
  { name: "West", rev, body: { [f]: hit(f, F_SPEC, F8), [af]: hit(af, AF_SPEC, A8) } },
];
const SKA = [SIG_KA, K] as const;
const SJA = [SIG_JA, J] as const;
const SJF = [SIG_JF, J] as const;
/** P at f and a: Zed –, K; Alpha J, J K; Mirror –, J. */
const P_AF = (alphaF: Ans = proofs(f, F8, [SJF]), alphaRev = "01"): Comp[] => [
  { name: "Zed", proof: { [f]: PROOF_MISS, [af]: proofs(af, A8, [SKA]) } },
  { name: "Alpha", rev: alphaRev, proof: { [f]: alphaF, [af]: proofs(af, A8, [SJA, SKA]) } },
  { name: "Mirror", proof: { [f]: PROOF_MISS, [af]: proofs(af, A8, [SJA]) } },
];
function readsAF(h: Comp[] = ALL_H(), p: Comp[] = P_AF(), pKeys = KEYS_FA()) {
  const r = seq([...h, ...p], [strictStep("body", KEYS_FA(), [0, 1]), strictStep("proof", pKeys, [2, 3, 4])]);
  const H = readOf(r, 0);
  const Pr = readOf(r, 1);
  return { H, P: Pr, h: prepareField(H), p: prepareField(Pr) };
}

describe("discovery §15 a field used only behind a true disjunction", () => {
  test("signed responses supply W: target J at row 0 (1,0); source J row 1 (4,0),(5,0) and K row 2 (3,0),(4,1)", () => {
    const { P: Pr, h, p } = readsAF();
    assert.deepEqual(summary(Pr).groups, [[[1, 0]], [[4, 0], [5, 0]], [[3, 0], [4, 1]]]);
    assert.deepEqual(summary(Pr).misses, [0, 2]);
    const x = assemblePair(plan(RULE_W, [EXPECTED_W]), narrow(af, f), h, p);
    assert.equal(pairBytes(x), clean(W_HEX));
    // The two J signatures are on different bodies.
    assert.deepEqual([proofAt(Pr, 1, 0), proofAt(Pr, 4, 0)], [SIG_JF, SIG_JA]);
    assert.deepEqual([bodyAt(Pr, 1, 0).ref, bodyAt(Pr, 4, 0).ref], [f, af]);
  });

  test("a fresh Alpha revision without f's signature supplies W0; withholding that response gives no W0", () => {
    const { P: Pr, h, p } = readsAF(ALL_H(), P_AF(PROOF_MISS, "02"));
    assert.deepEqual(summary(Pr).misses, [0, 1, 2]);
    assert.deepEqual(summary(Pr).groups, [[[4, 0], [5, 0]], [[3, 0], [4, 1]]]);
    const x = assemblePair(plan(RULE_W, [EXPECTED_W]), narrow(af, f), h, p);
    assert.equal(pairBytes(x), clean(W0_HEX));
    // The target signer use stays with no hits; its three demands are completed misses.
    assert.deepEqual(pairUse(x, 3), { name: TS, field: p, key: 0 });
    assert.equal(fieldElements(p, 0), 0);
    assert.deepEqual([0, 1, 2].map((j) => strictDemand(Pr, 0, j)), [{ demand: 0, rows: 0 }, { demand: 1, rows: 0 }, { demand: 2, rows: 0 }]);
    const r = seq([...ALL_H(), ...P_AF({ resp: null, cands: [] }, "02")], [strictStep("body", KEYS_FA(), [0, 1]), strictStep("proof", KEYS_FA(), [2, 3, 4])]);
    assert.deepEqual(r, { ok: false, reason: "incomplete", step: 1 });
  });

  test("all four judgments of §14 on W and W0 from the reads; the witness at group index 2; the target signer to Alpha's proof", () => {
    const w = readsAF();
    const w0 = readsAF(ALL_H(), P_AF(PROOF_MISS, "02"));
    const p = plan(RULE_W, [EXPECTED_W]);
    const W = resolvedPair(assemblePair(p, narrow(af, f), w.h, w.p));
    const W0 = resolvedPair(assemblePair(p, narrow(af, f), w0.h, w0.p));
    const cases: [Value, Value, boolean[], number | null, string, number[]][] = [
      [W, W, [true, false, true, true], 0, "ignore", [2]],
      [W0, W, [false, false, true, true], 2, "suppress", []],
      [W, W0, [false, false, true, true], 2, "suppress", [2]],
      [W0, W0, [true, false, true, true], 0, "ignore", []],
    ];
    for (const [pair, expected, tests, winner, disposition, witnesses] of cases) {
      const bound = bindRule(p, [["expected", expected]]);
      assert.ok(bound.ok);
      const j = judgeRule(bound.rule, pair, GROUP);
      assert.deepEqual(inspectJudgment(j), { disposition, winner, tests, entries: 3 });
      assert.deepEqual(judgmentSite(j, 3, 0).witnesses, witnesses);
      assert.equal(judgmentPair(j), pair);
      for (const i of witnesses) assert.equal(judgmentEntry(j, i), GROUP[i]);
    }
    // The target signer of W: use 3, P key 0 (f), element 0, union row 0, contribution (1,0) in Alpha.
    const x = assemblePair(p, narrow(af, f), w.h, w.p);
    const use = pairUse(x, 3);
    assert.deepEqual([use.name, use.key, elementRows(use.field, use.key, 0)], [TS, 0, [0]]);
    const [c] = contributorsAt(w.P, 0);
    assert.deepEqual([c!.demand, c!.row, inspectStrict(w.P).names[c!.demand % 3]], [1, 0, "Alpha"]);
    assert.equal(proofAt(w.P, 1, 0), SIG_JF);
  });

  test("the five-field rule with P only at a: 558 suppress, 524 ignore with J alone, 473 ignore with the source header absent", () => {
    const five = plan(SRR);
    assert.deepEqual(rulePair(five).endpoints, [SH, SS, TH]);
    const run = (h: Comp[], p: Comp[]) => {
      const r = seq([...h, ...p], [strictStep("body", KEYS_FA(), [0, 1]), strictStep("proof", refKeys(af), [2, 3, 4])]);
      const x = assemblePair(five, narrow(af, f), prepareField(readOf(r, 0)), prepareField(readOf(r, 1)));
      const bound = bindRule(five, []);
      assert.ok(bound.ok);
      return { x, j: inspectJudgment(judgeRule(bound.rule, resolvedPair(x), GROUP)) };
    };
    const pAt = (zedA: Ans, alphaA: Ans, mirrorA: Ans): Comp[] => [
      { name: "Zed", proof: { [af]: zedA } }, { name: "Alpha", proof: { [af]: alphaA } }, { name: "Mirror", proof: { [af]: mirrorA } },
    ];
    const full = () => pAt(proofs(af, A8, [SKA]), proofs(af, A8, [SJA, SKA]), proofs(af, A8, [SJA]));
    const a1 = run(ALL_H(), full());
    assert.equal(pairBytes(a1.x), clean(FIVE(HAF, [J, K])));
    assert.deepEqual(a1.j, { disposition: "suppress", winner: 1, tests: [false, true], entries: 3 });
    assert.deepEqual(usesOf(a1.x), [[SH, "body", 1], [SS, "proof", 0], [TH, "body", 0]]);
    const a2 = run(ALL_H(), pAt(PROOF_MISS, proofs(af, A8, [SJA]), proofs(af, A8, [SJA])));
    assert.equal(pairBytes(a2.x), clean(FIVE(HAF, [J])));
    assert.deepEqual(a2.j, { disposition: "ignore", winner: 0, tests: [true, true], entries: 3 });
    const noA: Comp[] = [
      { name: "East", rev: "02", body: { [f]: hit(f, F_SPEC, F8), [af]: BODY_MISS } },
      { name: "West", rev: "02", body: { [f]: hit(f, F_SPEC, F8), [af]: BODY_MISS } },
    ];
    const a3 = run(noA, full());
    assert.equal(pairBytes(a3.x), clean(FIVE(null, [J, K])));
    assert.deepEqual(a3.j, { disposition: "ignore", winner: 0, tests: [true, false], entries: 3 });
    // The header slot keeps the absent header at H[1]; the proofs at a still came with a's body.
    assert.deepEqual(pairUse(a3.x, 0).key, 1);
    assert.equal(fieldElements(pairUse(a3.x, 0).field, 1), 0);
  });

  test("all sixteen subsets in both locations reuse the reads; only selected uses; the 5,840-octet concatenation", () => {
    const { h, p } = readsAF();
    const NEEDS = (mask: number) => [(mask & 5) !== 0, (mask & 10) !== 0];
    let concat = "";
    for (let mask = 0; mask < 16; mask += 1) {
      const names = namesOf(mask);
      for (const inside of [false, true]) {
        const cp = plan(subsetRule(mask, inside, true), [["expected", "value", pairTy(mask)]]);
        const [needH, needP] = NEEDS(mask);
        for (const [variant, [hs, ps]] of ([[h, p], [needH ? h : null, needP ? p : null]] as const).entries()) {
          const m = new EndpointWork();
          const x = assemblePair(cp, narrow(af, f), hs, ps, m);
          assert.deepEqual(inspectPair(x).uses.map((u) => u.name), names);
          assert.equal(m.pairLookups, names.length);
          const pv = resolvedPair(x);
          const bound = bindRule(cp, [["expected", pv]]);
          assert.ok(bound.ok);
          const j = judgeRule(bound.rule, pv, GROUP);
          assert.deepEqual(inspectJudgment(j), { disposition: "ignore", winner: 0, tests: Array(names.length + 1).fill(true), entries: 3 });
          if (inside) for (let t = 1; t <= names.length; t += 1) assert.deepEqual(judgmentSite(j, t, 0).witnesses, [0, 1, 2]);
          if (!inside && variant === 0) concat += pairBytes(x);
        }
      }
    }
    assert.equal(concat.length / 2, 5_840);
    assert.equal(sha(concat), "977319a057e7035954ba315051e52f412fa599288b44c3832d9cbed771f9c7e1");
    // No fields with null slots.
    const none = assemblePair(plan([[], "dispute"]), narrow(af, f), null, null);
    assert.deepEqual(inspectPair(none).uses, []);
    assert.equal(pairBytes(none), bytesOf(narrow(af, f)));
  });
});

// ---------------------------------------------------------------------------------------------
// A shared component: a proof row implies the body

describe("discovery §15 a proof row and an empty body answer in one scope", () => {
  const shared = (bodySource?: string): Comp[] => [
    { name: "Both", body: { [a]: BODY_MISS }, proof: { [a]: proofs(a, A, [PA]) } },
    ...(bodySource === undefined ? [] : [{ name: "Other", source: bodySource, body: { [a]: BODY_MISS } } as Comp]),
  ];
  test("the fixed sequence refuses at step 1 in either order; a different source permits the miss", () => {
    const hStep = (col: number) => strictStep("body", refKeys(a), [col]);
    const pStep = strictStep("proof", refKeys(a), [0]);
    assert.deepEqual(seq(shared(), [hStep(0), pStep]), { ok: false, reason: "incomplete", step: 1 });
    assert.deepEqual(seq(shared(), [pStep, hStep(0)]), { ok: false, reason: "incomplete", step: 1 });
    const r = seq(shared(utf8hex("Other")), [hStep(1), pStep]);
    const x = assemblePair(FOUR(), narrow(a, a), prepareField(readOf(r, 0)), prepareField(readOf(r, 1)));
    assert.equal(pairBytes(x), clean(pairHex(a, a, { sh: null, ss: [K], th: null, ts: [K] })));
  });
});

// ---------------------------------------------------------------------------------------------
// Refusals, ownership and work

/** One strict read of any index from one column answering an empty response at one key. */
function emptyRead(index: IndexName, keyT: string, keyP: string, keyType: Ty, keyInput: ValueInput, valueT: string, access: "indexed" | "batch" = "indexed"): StrictRead {
  const q = clean(qHex(utf8hex("Solo"), "01", "01", null, index, keyT, keyP));
  const resp = response(keyT, valueT, []);
  const z = wrap(K, COVERAGE, receipt(q, "01", sha(resp)));
  const o = wrap(J, OBSERVATION, observation(q, K, (++tokens).toString(16).padStart(4, "0"), [sha(z)]));
  const held = new Map([[sha(o), o], [sha(z), z]]);
  const col: Column = {
    name: "Solo", source: unhex(utf8hex("Solo")), revision: unhex("01"), boundary: unhex("01"), cutoffs: [],
    pins: () => [{ issuer: unhex(K), pin: { observer: unhex(J), observation: unhex(sha(o)) } }],
    lookup: ((ref: Uint8Array) => { const x = held.get(hex(ref))!; return { bodies: [x], proofs: [author(x)] }; }) as Lookup,
    answer: () => ({ response: unhex(resp), candidates: [] }),
  };
  const keys = make(T_SET(keyType), [keyInput]);
  const r = acquireSequence(null, [col], [strictStep(index, keys, [0], access)]);
  return readOf(r, 0);
}

describe("3.33 refusals and ownership", () => {
  test("empty K and an all-miss K: no Values, misses only, and a Ref outside K throws even on an all-miss read", () => {
    const r = seq(ORIGINAL(), [strictStep("body", refKeys(), [0, 1]), strictStep("proof", refKeys(X), [2, 3, 4])]);
    const h = prepareField(readOf(r, 0));
    const p = prepareField(readOf(r, 1));
    assert.deepEqual([inspectField(h).count, inspectField(p).count], [0, 1]);
    assert.throws(() => fieldValue(h, 0), RangeError);
    assert.equal(bytesOf(fieldValue(p, 0)), published("Signers at X"));
    assert.deepEqual(strictMisses(readOf(r, 1)), [0, 1, 2]);
    assert.throws(() => assemblePair(plan(subsetRule(1)), narrow(a, b), h, p), TypeError, "empty K");
    assert.throws(() => assemblePair(plan(subsetRule(2)), narrow(a, b), h, p), TypeError, "A is not in the all-miss K");
    assert.equal(bytesOf(resolvedPair(assemblePair(plan(subsetRule(2)), narrow(X, a), null, p))), clean(pairHex(X, a, { ss: [] })));
  });

  test("pointers, incoming, location, author and all are refused even when empty", () => {
    const reads = [
      emptyRead("pointers", REF_KEY_T, refKey(a), REF_KEY, [["ref", refT(a)]], POINTER_T),
      emptyRead("incoming", INCOMING_T.t, incomingKey({ target: tg.ref(a) }), recordT(["target", { kind: "target" }]), [["target", refT(a)]], POINTER_T),
      emptyRead("location", LOCATION_KEY_T, locationKey("l", "s"), recordT(["locator", { kind: "text" }], ["scheme", { kind: "text" }]),
        [["locator", { kind: "text", value: "l" }], ["scheme", { kind: "text", value: "s" }]], POINTER_T),
      emptyRead("author", AUTHOR_KEY_T, authorKey(K), recordT(["author", key]), [["author", { kind: "key", key: unhex(K) }]], HEADER_T),
      emptyRead("all", ALL_KEY_T, ALL_KEY, recordT(), [], HEADER_T, "batch"),
    ];
    for (const read of reads) {
      assert.equal(inspectStrict(read).rows, 0);
      assert.throws(() => prepareField(read), TypeError, inspectStrict(read).index);
    }
  });

  test("missing and interchanged slots, a bare Ref, a widened pair, forged handles and meters throw TypeError", () => {
    const { H, P: Pr } = both();
    const h = prepareField(H);
    const p = prepareField(Pr);
    const four = FOUR();
    const n = narrow(a, b);
    assert.throws(() => assemblePair(four, n, null, p), TypeError);
    assert.throws(() => assemblePair(four, n, h, null), TypeError);
    assert.throws(() => assemblePair(four, n, p, h), TypeError);
    assert.throws(() => assemblePair(plan(subsetRule(2)), n, p, p), TypeError, "a supplied slot is checked even when unneeded");
    assert.throws(() => assemblePair(four, make({ kind: "ref" }, refT(a)), h, p), TypeError, "bare Ref");
    assert.throws(() => assemblePair(four, resolvedPair(assemblePair(four, n, h, p)), h, p), TypeError, "already widened");
    assert.throws(() => assemblePair(four, make(recordT(["source", { kind: "ref" }], ["target", { kind: "key" }]), [["source", refT(a)], ["target", { kind: "key", key: unhex(K) }]]), h, p), TypeError);
    const proxy = <T extends object>(x: T) => new Proxy(x, {});
    assert.throws(() => prepareField(proxy(H)), TypeError);
    assert.throws(() => prepareField(H, proxy(new EndpointWork()) as EndpointWork), TypeError);
    assert.throws(() => prepareField({} as StrictRead), TypeError);
    assert.throws(() => assemblePair(proxy(four), n, h, p), TypeError);
    assert.throws(() => assemblePair(four, proxy(n), h, p), TypeError);
    assert.throws(() => assemblePair(four, n, proxy(h), p), TypeError);
    assert.throws(() => assemblePair(four, n, h, p, {} as EndpointWork), TypeError);
    assert.throws(() => inspectField(Object.create(EndpointField.prototype)), TypeError);
    assert.throws(() => inspectPair(Object.create(EndpointPair.prototype)), TypeError);
    assert.ok(isEndpointField(h) && !isEndpointField(proxy(h)) && !isEndpointField(H));
    assert.ok(isEndpointPair(assemblePair(four, n, h, p)) && !isEndpointPair(h));
    // A rule that needs endpoints still stops at the 3.31 traversal.
    const bound = bindRule(four, []);
    assert.ok(bound.ok);
    assert.throws(() => startRule(bound.rule), Unimplemented);
  });

  test("invalid positions throw RangeError; inspection copies are fresh", () => {
    const { H, P: Pr } = both();
    const h = prepareField(H);
    const p = prepareField(Pr);
    for (const bad of [-1, 3, 1.5, NaN, "0" as unknown as number]) {
      assert.throws(() => fieldValue(p, bad), RangeError);
      assert.throws(() => fieldElements(p, bad), RangeError);
      assert.throws(() => elementRows(p, bad, 0), RangeError);
    }
    assert.throws(() => elementRows(p, 1, 0), RangeError, "X has no element");
    assert.throws(() => elementRows(h, 2, 1), RangeError, "a Header has element 0 only");
    assert.throws(() => elementRows(p, 2, 2), RangeError);
    assert.throws(() => rowField(p, 4), RangeError);
    assert.throws(() => rowField(h, -1), RangeError);
    const x = assemblePair(FOUR(), narrow(a, b), h, p);
    assert.throws(() => pairUse(x, 4), RangeError);
    // Changing returned copies changes nothing.
    const rows = elementRows(p, 2, 1);
    rows.push(9);
    rows[0] = 7;
    assert.deepEqual(elementRows(p, 2, 1), [2, 3]);
    const info = inspectPair(x);
    info.uses.pop();
    (info.uses as unknown[]).push("x");
    assert.equal(inspectPair(x).uses.length, 4);
    assert.ok(Object.isFrozen(pairUse(x, 0)) && Object.isFrozen(rowField(p, 0)) && Object.isFrozen(x) && Object.isFrozen(h));
    assert.throws(() => { (pairUse(x, 0) as { key: number }).key = 5; }, TypeError);
    assert.equal(pairUse(x, 0).key, 2);
  });

  test("routes armed after acquisition are never called; the demands meter is untouched by fields", () => {
    const dm = new DemandsWork();
    const { H, P: Pr } = both(ORIGINAL(), { meter: dm });
    assert.ok(routes.armed);
    const before = JSON.stringify(dm);
    const calls = routes.calls;
    const h = prepareField(H);
    const p = prepareField(Pr);
    for (const [s, t] of [[a, b], [b, X], [a, a]]) assemblePair(FOUR(), narrow(s!, t!), h, p);
    elementRows(p, 2, 1);
    rowField(h, 1);
    assert.equal(routes.calls, calls);
    assert.equal(JSON.stringify(dm), before);
  });

  test("constructed Values equal independent rebuilds, in bytes, order and size in a landed operation", () => {
    const { H, P: Pr } = both();
    const h = prepareField(H);
    const p = prepareField(Pr);
    const hdr = (r: string, author: string, times: [bigint, bigint, bigint] | null) => ({ kind: "some", value: [
      ["author", { kind: "key", key: unhex(author) }],
      ["authored", times === null ? { kind: "none" } : { kind: "some", value: { kind: "time", microseconds: times[0] } }],
      ["generation", { kind: "number", numerator: 2n, denominator: 1n }],
      ["lower", times === null ? { kind: "none" } : { kind: "some", value: { kind: "time", microseconds: times[1] } }],
      ["profile", { kind: "text", value: "preview.1" }], ["ref", refT(r)],
      ["upper", times === null ? { kind: "none" } : { kind: "some", value: { kind: "time", microseconds: times[2] } }],
    ] });
    const sigs = (...ks: string[]) => ks.map((k) => ({ kind: "key", key: unhex(k) }));
    const rebuilt = make(pairTy(15), [["source", refT(a)], [SH, hdr(a, K, null)], [SS, sigs(K, J)], ["target", refT(b)],
      [TH, hdr(b, K, [-1n, 0n, 10n])], [TS, sigs(K)]]);
    const built = resolvedPair(assemblePair(FOUR(), narrow(a, b), h, p));
    assert.deepEqual(compareValues(built, rebuilt), { ok: true, order: "equal" });
    assert.equal(bytesOf(built), bytesOf(rebuilt));
    const sizeIn = (v: Value) => {
      const ty = pairTy(15);
      const item = checkValues(["values", recordT(["x", ty]), [["record", [["x", ["param", "x"]]]]]], [["x", "value", ty]]);
      assert.ok(item.ok);
      const run = runValues(item.values, [["x", v]]);
      assert.ok(run.ok);
      return run.run.resultNodes;
    };
    // Set(R) with R = {x: pair}: 1 + 1 + 31 type nodes, then the Set, the record and the pair's 29.
    assert.equal(sizeIn(built), 33 + 2 + 29);
    assert.equal(sizeIn(built), sizeIn(rebuilt));
    const self = resolvedPair(assemblePair(FOUR(), narrow(a, a), h, p));
    const selfRebuilt = make(pairTy(15), [["source", refT(a)], [SH, hdr(a, K, null)], [SS, sigs(J, K)], ["target", refT(a)], [TH, hdr(a, K, null)], [TS, sigs(J, K)]]);
    assert.equal(sizeIn(self), sizeIn(selfRebuilt));
    assert.equal(sizeIn(self), 33 + 2 + 27);
    for (let i = 0; i < 3; i += 1) assert.deepEqual(compareValues(fieldValue(p, i), make(T_SET(key), sigs(...[[K], [], [J, K]][i]!))), { ok: true, order: "equal" });
  });

  test("direct projection reads each boundary once, keeping B at B and the empty range at X", () => {
    const union = decodeValue(unhex(H_UNION));
    assert.ok(union.ok);
    const bounds = [0, 1, 1, 2];
    let reads = 0;
    Object.defineProperty(bounds, 1, { get: () => ++reads === 1 ? 1 : 0 });
    const p = projectEndpoints("body", union.value, bounds, new EndpointWork());
    assert.deepEqual(p.values.map(bytesOf), [optionHex(HB), optionHex(null), optionHex(HA)]);
    assert.deepEqual([...p.elementKeys], [0, 2]);
    assert.equal(reads, 1);
  });

  test("direct projection bounds the key count before reading a boundary", () => {
    const empty = decodeValue(unhex(response(REF_KEY_T, PROOF_T, [])));
    assert.ok(empty.ok);
    const bounds = new Array<number>(1_025).fill(0);
    const m = new EndpointWork();
    assert.equal(projectEndpoints("proof", empty.value, bounds, m).values.length, 1_024);
    bounds.push(0);
    Object.defineProperty(bounds, 0, { get() { throw new Error("read past the key limit"); } });
    assert.throws(() => projectEndpoints("proof", empty.value, bounds, m), ExecutionLimit);
    const bad = new Proxy(bounds, { get: () => "2" });
    assert.throws(() => projectEndpoints("proof", empty.value, bad, m), TypeError);
  });

  test("direct assembly reads one projection once for both uses on a self-pair", () => {
    const signed = make(T_SET(key), [{ kind: "key", key: unhex(K) }]);
    const empty = make(T_SET(key), []);
    const values = [signed];
    let reads = 0;
    Object.defineProperty(values, 0, { get: () => ++reads === 1 ? signed : empty });
    const p = endpointPair(plan(subsetRule(10)), narrow(a, a), null,
      { keys: refKeys(a), values }, new EndpointWork());
    assert.equal(bytesOf(p.pair), pairHex(a, a, { ss: [K], ts: [K] }));
    assert.deepEqual(p.keys, [-1, 0, -1, 0]);
    assert.equal(reads, 1);
  });

  test("direct calls of the exported Value helpers keep type, order and uniqueness on unrelated inputs", () => {
    const m = new EndpointWork();
    const BYTES = (h: string) => ({ kind: "bytes", media: "text/plain", contents: unhex(h) });
    const proofRowsT = T_SET(recordT(["key", REF_KEY], ["value", recordT(["proof", { kind: "bytes" }], ["ref", { kind: "ref" }], ["signer", key])]));
    const prow = (r: string, p: string, s: string) => [["key", [["ref", refT(r)]]], ["value", [["proof", BYTES(p)], ["ref", refT(r)], ["signer", { kind: "key", key: unhex(s) }]]]];
    // Arbitrary Bytes: the signer decreases within one range, so no Set out of order is produced.
    const down = make(proofRowsT, [prow(a, "00", K), prow(a, "01", J)]);
    assert.throws(() => projectEndpoints("proof", down, [0, 2], m), TypeError);
    const up = make(proofRowsT, [prow(a, "00", J), prow(a, "01", J), prow(a, "02", K)]);
    const pr = projectEndpoints("proof", up, [0, 3], m);
    assert.equal(bytesOf(pr.values[0]!), clean(signersHex(J, K)));
    assert.deepEqual([...pr.elementRows], [0, 2, 3]);
    const bodyT = T_SET(recordT(["key", REF_KEY], ["value", headerTy]));
    const hrow = (r: string) => [["key", [["ref", refT(r)]]], ["value", hdrInput(r)]];
    const hdrInput = (r: string) => [["author", { kind: "key", key: unhex(K) }], ["authored", { kind: "none" }],
      ["generation", { kind: "number", numerator: 2n, denominator: 1n }], ["lower", { kind: "none" }], ["profile", { kind: "text", value: "preview.1" }],
      ["ref", refT(r)], ["upper", { kind: "none" }]];
    const twoBodies = make(bodyT, [hrow(b), hrow(a)]);
    assert.throws(() => projectEndpoints("body", twoBodies, [0, 2], m), TypeError, "two Headers in one range");
    assert.throws(() => projectEndpoints("body", twoBodies, [0, 1], m), TypeError, "the bounds must cover the union");
    assert.throws(() => projectEndpoints("body", twoBodies, [1, 0, 2], m), TypeError);
    assert.throws(() => projectEndpoints("proof", twoBodies, [0, 1, 2], m), TypeError);
    assert.throws(() => projectEndpoints("author", twoBodies, [0, 1, 2], m), TypeError);
    assert.throws(() => projectEndpoints("body", twoBodies, [0, 1, 2], new ValueWork() as unknown as EndpointWork), TypeError);
    const ok = projectEndpoints("body", twoBodies, [0, 1, 2], m);
    assert.equal(bytesOf(ok.values[1]!), clean(optionHex(HA)));
    // The pair helper checks each field's type and K's type.
    const four = FOUR();
    const n = narrow(a, a);
    const keysA = refKeys(a);
    assert.throws(() => endpointPair(four, n, { keys: keysA, values: [make(T_SET(key), [])] }, { keys: keysA, values: [make(T_SET(key), [])] }, m), TypeError);
    assert.throws(() => endpointPair(four, n, { keys: make(T_SET(recordT(["ref", key])), []), values: [] }, null, m), TypeError);
    assert.throws(() => endpointPair(four, n, { keys: keysA, values: [] }, null, m), TypeError);
  });

  test("one meter across repeated calls: preparation and assembly counted apart; earlier counts only grow by actual work", () => {
    const { H, P: Pr } = both();
    const m = new EndpointWork();
    const h = prepareField(H, m);
    // H: 3 keys, 2 rows, 2 elements, no comparison; nodes 12+12 (B) + 12+1 (X) + 12+9 (A) = 58;
    // retained (3 + 1) + 2 + 3 + 2 = 11.
    assert.deepEqual(m.toJSON().prepareKeys, 3);
    assert.deepEqual([m.prepareRows, m.prepareElements, m.prepareComparisons, m.prepareNodes, m.prepareRetained], [2, 2, 0, 58, 11]);
    const p = prepareField(Pr, m);
    // P: 3 more keys, 4 rows, 3 elements, 2 adjacent comparisons at A (C|P, P|P2);
    // nodes 2+2 (B) + 2+1 (X) + 2+3 (A) = 12; retained 4 + 3 + 4 + 4 = 15.
    assert.deepEqual([m.prepareCalls, m.prepareKeys, m.prepareRows, m.prepareElements, m.prepareComparisons, m.prepareNodes, m.prepareRetained],
      [2, 6, 6, 5, 2, 70, 26]);
    assert.deepEqual([m.pairCalls, m.pairLookups, m.pairComparisons, m.pairUses, m.pairNodes, m.pairRetained], [0, 0, 0, 0, 0, 0]);
    assemblePair(FOUR(), narrow(a, b), h, p, m);
    assemblePair(FOUR(), narrow(a, b), h, p, m);
    // Two assemblies: 8 lookups over K of 3 (a at 2: mid 1, mid 2 → 2 comparisons; b at 0: mid 1, mid 0 → 2);
    // 8 uses, 2 × 60 nodes, 16 retained. Preparation counts unchanged.
    assert.deepEqual([m.pairCalls, m.pairLookups, m.pairComparisons, m.pairUses, m.pairNodes, m.pairRetained], [2, 8, 16, 8, 120, 16]);
    assert.deepEqual([m.prepareCalls, m.prepareRows, m.prepareComparisons], [2, 6, 2]);
    // A refused assembly after the checks adds its lookups only as performed.
    assert.throws(() => assemblePair(plan(subsetRule(1)), narrow(af, b), h, p, m), TypeError, "a's Ref of §8 is not in K");
    assert.deepEqual([m.pairCalls, m.pairLookups, m.pairUses, m.pairNodes], [3, 9, 8, 120]);
    assert.throws(() => assemblePair(FOUR(), narrow(a, b), null, p, m), TypeError);
    assert.equal(m.pairCalls, 3, "a slot fault is found before any work");
  });
});

// ---------------------------------------------------------------------------------------------
// k = 32 ordered proof keys

describe("3.33 thirty-two proof keys", () => {
  test("prepare once, then A → A 128 times: three rows once, two signers, 256 uses, at most six comparisons per lookup", () => {
    // 31 synthetic Refs plus a, all complete misses except A with C, P and P2 in one component.
    const others = Array.from({ length: 31 }, (_, i) => sha(utf8hex(`key ${i}`)));
    const refs = [...others, a].sort();
    const at = refs.indexOf(a);
    assert.ok(at > 0 && at < 31, "misses on either side of A");
    const table: Record<string, Ans> = {};
    for (const r of refs) table[r] = r === a ? proofs(a, A, [CA, PA, P2A]) : PROOF_MISS;
    const r = seq([{ name: "Zed", proof: table }], [strictStep("proof", refKeys(...refs), [0])]);
    const read = readOf(r, 0);
    assert.equal(strictMisses(read).length, 31);
    const m = new EndpointWork();
    const p = prepareField(read, m);
    // 32 keys, 3 rows, elements J and K, comparisons C|P and P|P2; retained 33 + 2 + 3 + 3 = 41.
    assert.deepEqual([m.prepareKeys, m.prepareRows, m.prepareElements, m.prepareComparisons, m.prepareRetained], [32, 3, 2, 2, 41]);
    // Binary search over 32 sorted keys, derived separately: count probes until a hits.
    let lo = 0, hi = 32, probes = 0;
    for (;;) { const mid = (lo + hi) >>> 1; probes += 1; if (refs[mid] === a) break; if (refs[mid]! < a) lo = mid + 1; else hi = mid; }
    assert.ok(probes <= 6);
    const both = plan(subsetRule(10));
    for (let i = 0; i < 128; i += 1) {
      const before = m.pairComparisons;
      assemblePair(both, narrow(a, a), null, p, m);
      assert.equal(m.pairComparisons - before, 2 * probes);
    }
    // Pair type 7 nodes, payload 1 + 1 + 3 + 1 + 3 = 9: 16 per pair.
    assert.deepEqual([m.prepareRows, m.prepareComparisons, m.pairUses, m.pairLookups, m.pairNodes, m.pairRetained], [3, 2, 256, 256, 2_048, 512]);
    assert.equal(bytesOf(fieldValue(p, at)), published("Signers at A"));
    assert.deepEqual([fieldElements(p, at - 1), fieldElements(p, at + 1)], [0, 0]);
  });
});
