// Slice 4.12 (docs/alg2/4-12-calculation.md), evidence 2: the controls of vectors/alg2/basis.md
// §§1–5, the Relay, Header and incoming grids of §§13 and 15, the Pair successes of §10, extra
// entries, and the local stop for a demanded correction. Published items are rebuilt by the hand
// encoder and checked against their lengths and digests; each expected outcome is written down
// from the program text before the witness runs. Produced items come from the 4.10 producer; the
// calculation takes no table, and after production every route is armed to throw.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisBytes as basisBytesOf, basisRequests } from "../src/basis.ts";
import {
  calculateBasis, calculationArgument, calculationEntryUses, calculationField, calculationInputs, calculationInstruction, calculationQuestion,
  calculationRead, calculationReads, calculationUse, calculationUses, CalculationWork, type BasisCalculation,
} from "../src/calculation.ts";
import { inputsBasis, inputsInstance, inputsInstances } from "../src/inputs.ts";
import { linkEntry } from "../src/produce.ts";
import {
  runCall, runEntry, runInstance, runInstanceAt, runInstanceInstruction, runStepInstance, runStepInstruction, type ProgramRun,
} from "../src/program.ts";
import { selectionGraph } from "../src/publication.ts";
import { encodeValuePair, type Value } from "../src/value.ts";
import {
  A_REF, BODY_T, DIRECT_PROGRAM, DIRECT_SPEC, E_DIGEST, E_PAIR, EMPTY_RECORD, entry, inspectedSpec, J, K, KEEP_BOTH, L, O_EMPTY, O_ONE, P_SPEC,
  pair, PK_SPEC, PUBLISHED, R_ARG, R_T, responseT, S_K_SPEC, S_SPEC, withdrawalMember, type BasisSpec, type Component4,
} from "./basis-fixture.ts";
import { A_SPEC as BODY_A, PROOF_T as PROOF_ROW_T, ar, ctxP, header, hex, INCOMING_T, pointer, POINTER_T, refKey, sha, tg, tx, unhex } from "./hand.ts";
import { item, record, WINDOW_ITEMS, windowInputs } from "./inputs-fixture.ts";
import { graphOf, lazyValue } from "./restrictions-helpers.ts";
import { FILTER, K_FILTER_REF, RELAY, RELAY_LABELS } from "./root-fixture.ts";
import { checkItem, R_PROGRAM, runOf, type Inputs } from "./produce-fixture.ts";
import { P as P_BYTES, POLICY, ONE as ONE_BYTES } from "./publication-fixture.ts";
import { arm, catalogStore, cases, ctxColumn, directSelection, ECHO16, KEYS, LABELS, PAIR, SCAN, type PairCase } from "./entered-fixture.ts";
import { decl, H_T, I_T, opd, program, X, I_ } from "./policy-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { CAUSES_T, correctOp, DECISIONS_T, ROLES_T, ruleOf, RX, TEST0, TEST1 } from "./handoff-fixture.ts";
import { calculated, concatenation, fresh, inputsOf, produce, stage } from "./calculation-fixture.ts";

const enc = (v: Value) => hex(encodeValuePair(v).bytes);

/**
 * The calculation against the 4.10 run that produced its item: the same demanded instances by
 * path, the same value at every executed instruction, the same arguments at every call, and for
 * each table position the run entry's uses in order (step instance path, instruction, demand
 * position i × width + j) against the calculation's uses of that position.
 */
function againstRun(c: BasisCalculation, run: ProgramRun, links: Parameters<typeof linkEntry>[0]): void {
  const inputs = calculationInputs(c);
  for (let x = 0; x < inputsInstances(inputs); x += 1) {
    const mine = inputsInstance(inputs, x);
    const id = runInstanceAt(run, mine.path);
    for (const k of mine.marked) {
      const f = calculationInstruction(c, x, k);
      assert.ok(f.executed);
      if (f.operation === "call") {
        const theirs = runCall(run, id, k);
        assert.ok(theirs.executed);
        assert.deepEqual(f.arguments.map(enc), theirs.arguments.map(enc), `arguments at ${mine.path}/${k}`);
        assert.deepEqual(f.ports.map(enc), theirs.ports.map((p) => enc(p.value)), `ports at ${mine.path}/${k}`);
        continue;
      }
      if (f.operation === "correct") assert.fail("these produced items demand no correction");
      const theirs = runInstanceInstruction(run, id, k);
      assert.ok(theirs.executed);
      assert.equal(enc(f.value), enc(theirs.value), `value at ${mine.path}/${k}`);
    }
  }
  for (let p = 0; p < basisRequests(inputsBasis(inputs)); p += 1) {
    const e = linkEntry(links, p);
    const theirs = runEntry(run, e).uses.map(([t, d]) => {
      const path = runInstance(run, runStepInstance(run, t)).path;
      return `${path.join("/")}|${runStepInstruction(run, t)}|${d}`;
    });
    const mine = calculationEntryUses(c, p).map((u) => {
      const f = calculationUse(c, u);
      const r = calculationRead(c, f.read);
      return `${inputsInstance(inputs, r.instance).path.join("/")}|${r.instruction}|${f.key * r.width + f.member}`;
    });
    assert.deepEqual(mine, theirs, `uses of table position ${p}`);
  }
}

/** Produce, check the item against its published length and digest, arm every route, then calculate. */
function producedAndCalculated(o: Inputs, octets: number | null = null, digest: string | null = null, p = produce(o)) {
  const b = fresh(hex(basisBytesOf(checkItem(p.r, octets, digest))));
  const calls = p.log.length;
  const graph = selectionGraph(o.selection());
  const c = calculated(b, graph);
  assert.equal(p.log.length, calls, "no route after production");
  againstRun(c, runOf(p.r), p.r.links!);
  return { b, c, run: runOf(p.r), graph };
}

// ---------------------------------------------------------------------------------------------
// §§1–5 by hand

const P_GRAPH = lazyValue(() => graphOf(hex(P_BYTES), []));
const R_GRAPH = lazyValue(() => graphOf(R_PROGRAM, []));
const DIRECT_GRAPH = lazyValue(() => graphOf(DIRECT_PROGRAM, []));
const HIT = pair(BODY_T, ar(ar(refKey(A_REF), header(A_REF, BODY_A))));
const HIT_SPEC: BasisSpec = { ...S_SPEC, requests: [entry({ issuers: [[K, true]], response: HIT })], outputs: O_ONE };

describe("§§1–5: published controls", () => {
  test("both P items pass; at instruction 0 the false row is rejected and the true row kept, and only it reaches the output", () => {
    for (const [s, digest] of [[P_SPEC, PUBLISHED.p.digest], [PK_SPEC, PUBLISHED.pk.digest]] as const) {
      const h = item(s);
      assert.equal(sha(h), digest);
      const c = calculated(h, P_GRAPH());
      const f = calculationInstruction(c, 0, 0);
      assert.ok(f.executed && f.operation === "where");
      const links = f.run.links();
      assert.ok(links.kind === "where");
      // Both input rows linked from parameter 0, in Boolean order false then true.
      const r = calculationArgument(c, 0, 0);
      assert.ok(r.present);
      assert.equal(f.run.input, r.value);
      assert.deepEqual([links.decisions, links.kept], [[false, true], [1]]);
      assert.deepEqual([enc(f.run.inputRow(0)), enc(f.run.inputRow(1))], [pair(R_T.slice(4), ar("f4")), pair(R_T.slice(4), ar("f5"))]);
      assert.equal(calculationField(c, "outputs", 0), f.value);
    }
    // Removing the rejected row keeps the Answer: the item changes and still calculates.
    const one = item({ ...P_SPEC, args: [[0, pair(R_T, ar(ar("f5")))]] });
    assert.notEqual(sha(one), PUBLISHED.p.digest);
    assert.equal(stage(one, P_GRAPH()), "pass");
  });
  test("the direct export: both rows survive from parameter 0; without r it fails before calculation", () => {
    assert.equal(sha(item(DIRECT_SPEC)), PUBLISHED.direct.digest);
    const c = calculated(item(DIRECT_SPEC), DIRECT_GRAPH());
    const r = calculationArgument(c, 0, 0);
    assert.ok(r.present);
    assert.equal(calculationField(c, "outputs", 0), r.value);
    assert.equal(enc(r.value), KEEP_BOTH.slice(0, 0) + pair(R_T, ar(ar("f4"), ar("f5"))));
    assert.equal(stage(item({ ...DIRECT_SPEC, args: [] }), DIRECT_GRAPH()), "inputs");
  });
  test("S and K alone pass with one use and a completed miss; the covered hit and its generation-3 Header pass", () => {
    for (const s of [S_SPEC, S_K_SPEC]) {
      const c = calculated(item(s), R_GRAPH());
      assert.deepEqual([calculationReads(c), calculationUses(c), calculationUse(c, 0)], [1, 1, { read: 0, key: 0, member: 0, component: 0, entry: 0, rows: 0 }]);
      const q = calculationQuestion(c, 0);
      // L at 53, boundary 50, history; qualification 2 ("unknown", §2); every accepted issuer kept.
      assert.equal(q.issuers.length, s === S_SPEC ? 2 : 1);
      assert.deepEqual([q.name, hex(q.source), hex(q.boundary), q.at, q.profile, q.index, q.qualification], ["L", "53", "50", null, "preview.1", "body", 2]);
    }
    const hit = item(HIT_SPEC);
    assert.deepEqual([unhex(hit).length, sha(hit)], [462, "062022e75b272295da0855fc2ad59269c2bddf32ca2b8b784f4fec6312af2701"]);
    const c = calculated(hit, R_GRAPH());
    assert.deepEqual([calculationUse(c, 0).rows, calculationRead(c, 0).rows], [1, 1]);
    const gen3 = item({ ...HIT_SPEC, requests: [entry({ issuers: [[K, true]], response: pair(BODY_T, ar(ar(refKey(A_REF), header(A_REF, BODY_A, { generation: ar("03", "01") })))) })] });
    assert.deepEqual([unhex(gen3).length, sha(gen3)], [462, "47baf2189a6a75f418a01bacc6aaedb0de77558187cceaa32cf8079aacebab83"]);
    assert.equal(stage(gen3, R_GRAPH()), "pass");
  });
  test("§4: without its entry S lacks a demand's response; one empty record from zero rows fails; V's commitment and a slotless name fail earlier", () => {
    const meter = new CalculationWork();
    assert.equal(stage(item({ ...S_SPEC, requests: [] }), R_GRAPH(), meter), "fail");
    assert.deepEqual([meter.lookups, meter.misses, meter.unions, meter.fields], [1, 1, 0, 0]);
    const m2 = new CalculationWork();
    assert.equal(stage(item({ ...S_SPEC, outputs: O_ONE }), R_GRAPH(), m2), "fail");
    assert.deepEqual([m2.lookups, m2.misses, m2.visits, m2.fields], [1, 0, 1, 1]);
    assert.equal(stage(item({ ...S_SPEC, requests: [entry({ response: "5820" + E_DIGEST })] }), R_GRAPH()), "inputs");
    assert.equal(stage(item({ ...S_SPEC, requests: [entry(), entry({ name: "M" })] }), R_GRAPH()), "inputs");
    // F: its row answers another key; the row check refuses it before any calculation.
    assert.equal(stage(item({ ...S_SPEC, requests: [entry({ response: pair(BODY_T, ar(ar(refKey("00".repeat(32)), header(A_REF, BODY_A)))) })], outputs: O_ONE }), R_GRAPH()), "inputs");
  });
  test("an extra entry, even for the bound name L at a key no read asks, fails after the last instruction", () => {
    const other = entry({ key: pair(ar("0e", ar(ar(tx("ref"), "06"))), refKey("ff".repeat(32))), response: pair(BODY_T, "80") });
    const meter = new CalculationWork();
    // The extra key sorts after A's key in encoded order.
    assert.equal(stage(item({ ...S_SPEC, requests: [entry(), other] }), R_GRAPH(), meter), "fail");
    assert.deepEqual([meter.lookups, meter.misses, meter.visits, meter.fields], [1, 0, 2, 0]);
    // The same entry under another index of L: not one demand of R.
    const meter2 = new CalculationWork();
    assert.equal(stage(item({ ...S_SPEC, requests: [entry(), entry({ index: "proof", response: pair(responseT(ar("0e", ar(ar(tx("ref"), "06"))), PROOF_ROW_T), "80") })] }), R_GRAPH(), meter2), "fail");
    assert.deepEqual([meter2.visits, meter2.fields], [2, 0]);
  });
});

// ---------------------------------------------------------------------------------------------
// §13 Relay: the 140 items that passed the prerequisites all calculate

const RELAY_GRAPH = lazyValue(() => graphOf(RELAY, [FILTER]));
const A_C: Component4 = ["A", "53", "01", []];
const B_C: Component4 = ["B", "53", "02", []];
const toC = (parent: number) => [parent, "C", "03", [[1, -1n, false]]] as const;
const RESTRICTION_CHOICES: readonly unknown[][] = [[], [[[1], 0, [toC(0)]]], [[[1], 0, [toC(1)]]], [[[1], 0, [[0], [1]]]]];
const BOTH_ROWS = ar(ar("f4"), ar("f5"));
const TRUE_ROW = ar(ar("f5"));
function assignments(): number[][] {
  const out: number[][] = [];
  for (let x = 0; x < 81; x += 1) {
    const d = [Math.floor(x / 27) % 3, Math.floor(x / 9) % 3, Math.floor(x / 3) % 3, x % 3];
    if (d.includes(1)) out.push(d);
  }
  return out;
}
const relayRecord = (d: readonly number[], digit: number) => record(
  RELAY_LABELS.map((label, k) => [label, d[k]!] as const)
    .filter(([, x]) => x === digit)
    .map(([label]) => [label, R_T, label === "zulu" || label === "alpha" ? BOTH_ROWS : TRUE_ROW] as const)
    .sort(([a], [b]) => (a < b ? -1 : 1)),
);
function relayClaim(d: readonly number[], args: number, restriction: number, path: number): string {
  const argChoices = [[], [[0, "8200f4"]], [[1, R_ARG]], [[0, "8200f4"], [1, R_ARG]]] as const;
  return item({
    pin: sha(RELAY), publications: [[[path], K_FILTER_REF]], at: 0, args: argChoices[args]!, slots: [[A_C, B_C]],
    restrictions: RESTRICTION_CHOICES[restriction] as never, requests: [],
    outputs: relayRecord(d, 1), candidates: relayRecord(d, 2),
  });
}
/** By hand (4.11, inputs-grids §13): only r alone at path [0]; an idle call takes no restriction, an active one any but the whole list. */
function relayPasses(d: readonly number[], args: number, restriction: number, path: number): boolean {
  const active = d[2] === 1 || d[3] === 1;
  if ((d[2] === 2 || d[3] === 2) && !active) return false;
  if (args !== 2 || path !== 0) return false;
  return active ? restriction !== 3 : restriction === 0;
}

describe("§13 Relay: every item that passed the prerequisites calculates", () => {
  test("the 140 items pass; Filter keeps the true row of r through the call and zulu and alpha keep r itself", () => {
    const graph = RELAY_GRAPH();
    const passing: string[] = [];
    let entered = 0;
    for (const d of assignments()) for (let a = 0; a < 4; a += 1) for (let r = 0; r < 4; r += 1) for (let p = 0; p < 2; p += 1) {
      if (!relayPasses(d, a, r, p)) continue;
      const h = relayClaim(d, a, r, p);
      passing.push(h);
      const c = calculated(h, graph);
      const active = d[2] === 1 || d[3] === 1;
      assert.equal(inputsInstances(calculationInputs(c)), active ? 2 : 1);
      assert.equal(calculationReads(c), 0);
      if (!active) continue;
      entered += 1;
      const call = calculationInstruction(c, 0, 1);
      assert.ok(call.executed && call.operation === "call");
            // The argument is Relay's own filter at 0, which keeps the true row; Filter keeps it again.
      assert.deepEqual([call.child, call.arguments.map(enc), call.ports.map(enc)], [1, [pair(R_T, TRUE_ROW)], [pair(R_T, TRUE_ROW)]]);
      const f = calculationInstruction(c, 0, 0);
      assert.ok(f.executed && f.operation === "where");
      assert.equal(call.arguments[0], f.value);
    }
    assert.deepEqual([passing.length, entered], [140, 135]);
    assert.deepEqual(concatenation(passing), [30_834, "db0d00a7a29b652cb83e83e7533117308d597d0410a514571a5457cc8e8e62a4"]);
  });
});

// ---------------------------------------------------------------------------------------------
// §15: the seven Header items and the generation-3 control pass; the 48 incoming items fail at R's first read

const RESPONSES = [
  E_PAIR,
  pair(BODY_T, ar(ar(refKey(A_REF), header(A_REF, BODY_A)))),
  pair(BODY_T, ar(ar(refKey(A_REF), header(A_REF, BODY_A, { author: J })))),
];
const M_C: Component4 = ["M", L[1], L[2], L[3]];
const headerClaim = (l: number, m: number) => item({
  ...S_SPEC, slots: [[L, M_C]],
  requests: [entry({ response: RESPONSES[l]! }), entry({ name: "M", response: RESPONSES[m]! })],
  outputs: l === 0 && m === 0 ? O_EMPTY : O_ONE,
});
const CONTEXTS = [undefined, null, "", "c"] as const;
const ROLES = [undefined, "r", "R"] as const;
const VERSIONS = ["0", "1"] as const;
const ext = (v: string) => tg.ext("s", "l", v);
function incomingClaim(kc: number, kr: number, kv: number, pc: number, pr: number, pv: number): string {
  const ctx = CONTEXTS[kc];
  const role = ROLES[kr];
  const keyT = ctx === undefined ? (role === undefined ? INCOMING_T.t : INCOMING_T.rt) : role === undefined ? INCOMING_T.ct : INCOMING_T.crt;
  const parts: string[] = [];
  if (ctx !== undefined) parts.push(ctxP(ctx));
  if (role !== undefined) parts.push(tx(role));
  parts.push(ext(VERSIONS[kv]!));
  const keyPayload = ar(...parts);
  const p = pointer([null, "", "c"][pc]!, ar("00", "01"), "00".repeat(32), ["r", "R"][pr]!, ext(VERSIONS[pv]!));
  return item({
    ...S_SPEC,
    requests: [entry({ index: "incoming", key: pair(keyT, keyPayload), response: pair(responseT(keyT, POINTER_T), ar(ar(keyPayload, p))) })],
  });
}
const incomingPasses = (kc: number, kr: number, kv: number, pc: number, pr: number, pv: number) =>
  (kc === 0 || kc - 1 === pc) && (kr === 0 || kr - 1 === pr) && kv === pv;

describe("§15 under the calculation", () => {
  test("the seven Header items that passed the row check calculate: both names answer A's key", () => {
    let n = 0;
    for (let l = 0; l < 3; l += 1) for (let m = 0; m < 3; m += 1) {
      if ((l === 1 && m === 2) || (l === 2 && m === 1)) {
        assert.equal(stage(headerClaim(l, m), R_GRAPH()), "inputs");
        continue;
      }
      const c = calculated(headerClaim(l, m), R_GRAPH());
      // One read of key A over (L, M): two uses, L's entry then M's, each its own response.
      assert.deepEqual([0, 1].map((u) => [calculationUse(c, u).entry, calculationUse(c, u).rows]), [[0, l === 0 ? 0 : 1], [1, m === 0 ? 0 : 1]]);
      n += 1;
    }
    assert.equal(n, 7);
  });
  test("the 48 incoming items that passed the row check fail at R's first read: no body entry answers it", () => {
    let n = 0;
    for (let kc = 0; kc < 4; kc += 1) for (let kr = 0; kr < 3; kr += 1) for (let kv = 0; kv < 2; kv += 1) {
      for (let pc = 0; pc < 3; pc += 1) for (let pr = 0; pr < 2; pr += 1) for (let pv = 0; pv < 2; pv += 1) {
        if (!incomingPasses(kc, kr, kv, pc, pr, pv)) continue;
        const meter = new CalculationWork();
        assert.equal(stage(incomingClaim(kc, kr, kv, pc, pr, pv), R_GRAPH(), meter), "fail");
        assert.deepEqual([meter.instructions, meter.lookups, meter.misses, meter.probes, meter.unions], [1, 1, 1, 0, 0]);
        n += 1;
      }
    }
    assert.equal(n, 48);
  });
});

// ---------------------------------------------------------------------------------------------
// §10 Pair: all 68 successes

const pairInputs = (k: PairCase): Inputs => {
  const a = arm();
  return {
    selection: () => directSelection(PAIR, [SCAN, ECHO16]), args: () => [["keys", KEYS()]], answers: k.sel.map((i) => LABELS[i]!),
    level: k.level as "basis" | "replay",
    table: (log) => [ctxColumn("C", k.c, catalogStore("C", k.c), log as never, a), ctxColumn("D", k.d, catalogStore("D", k.d), log as never, a)],
    assignments: [["a", [0]], ["b", [k.bind === "CD" ? 1 : 0]]],
  };
};

describe("§10 Pair: did both calls need an answer?", () => {
  test("all 68 successes calculate as they ran: 14 distinct items, 76 entries serving 88 uses; each entered Echo's second argument is Scan's projection", () => {
    let n = 0;
    let entries = 0;
    let uses = 0;
    let echoes = 0;
    const items: string[] = [];
    for (const k of cases()) {
      if (k.level !== "basis" && k.level !== "replay") continue;
      const o = pairInputs(k);
      const p = produce(o);
      if (!p.r.outcome.ok) continue;
      const { b, c } = producedAndCalculated(o, null, null, p);
      items.push(hex(basisBytesOf(b)));
      n += 1;
      entries += basisRequests(b);
      uses += calculationUses(c);
      const inputs = calculationInputs(c);
      for (let x = 0; x < inputsInstances(inputs); x += 1) {
        const inst = inputsInstance(inputs, x);
        if (inst.path.length !== 1) continue;
        // Scan at [0] or [1]: its call of Echo at 2 passes keys and seen's rows, and Echo returns first.
        const echo = calculationInstruction(c, x, 2);
        if (!echo.executed) continue;
        assert.ok(echo.operation === "call");
        const seen = calculationInstruction(c, x, 1);
        assert.ok(seen.executed && seen.operation === "project");
        assert.equal(echo.arguments[1], seen.value);
        const keys = calculationArgument(c, x, 0);
        assert.ok(keys.present);
        assert.deepEqual([echo.arguments[0], echo.ports[0]], [keys.value, keys.value]);
        echoes += 1;
      }
    }
    assert.deepEqual([n, entries, uses, new Set(items).size], [68, 76, 88, 14]);
    assert.ok(echoes > 0);
  });
  test("qualification and issuer silence change no use: the same rows calculate the same way", () => {
    for (const k of cases().filter((x) => x.level === "replay").slice(0, 12)) {
      const p = produce(pairInputs(k));
      if (!p.r.outcome.ok) continue;
      const spec = inspectedSpec(p.r.basis!);
      const graph = selectionGraph(pairInputs(k).selection());
      const base = calculated(item(spec), graph);
      for (const [issuers, qualification] of [[[[K, true]], "00"], [[[K, true]], "02"], [[[J, false], [K, true]], "01"], [[[J, true], [K, true]], "01"]] as const) {
        const varied = item({ ...spec, requests: spec.requests.map((q) => ({ ...q, issuers, qualification })) });
        const c = calculated(varied, graph);
        assert.equal(calculationUses(c), calculationUses(base));
        for (let u = 0; u < calculationUses(c); u += 1) assert.deepEqual(calculationUse(c, u), calculationUse(base, u));
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------
// A demanded correction stops locally; an idle one does not

const FIX_PARAMS = [decl.param("D", "relation", I_T), decl.param("roles", "relation", ROLES_T), decl.param("act", "value", "00")];
const FIX_SLOTS = [decl.slot("sources"), decl.slot("headers"), decl.slot("proofs")];
const FIX_RULE = ruleOf([[TEST0, "ignore"], [RX.bin("and", RX.param("act"), TEST1), "suppress"]], "dispute");
const FIX_OUTPUTS = [
  decl.out("survivors", I_T, opd("fixed", "survivors")), decl.out("causes", CAUSES_T, opd("fixed", "causes")),
  decl.out("decisions", DECISIONS_T, opd("fixed", "decisions")), decl.out("direct", I_T, opd("D")),
];
const FIX = program({
  params: FIX_PARAMS, slots: FIX_SLOTS,
  instructions: [decl.ins("fixed", correctOp(opd("D"), "sources", opd("roles"), "headers", "proofs", FIX_RULE))],
  outputs: FIX_OUTPUTS,
});
const FIX_IFACE = iface(FIX_PARAMS, FIX_SLOTS, [port("survivors", I_T), port("causes", CAUSES_T), port("decisions", DECISIONS_T), port("direct", I_T)]);
/** A parent that first reads sources at D, then calls FIX for its survivors. */
const FIX_PARENT = program({
  params: FIX_PARAMS, slots: FIX_SLOTS, imports: [imp("fix", sha(FIX), FIX_IFACE)],
  instructions: [
    decl.ins("h", I_.read("sources", "body", opd("D"))),
    decl.ins("c", call("fix", [arg("D", "relation", opd("D")), arg("roles", "relation", opd("roles")), arg("act", "value", X.param("act"))],
      [src("sources", "sources"), src("headers", "headers"), src("proofs", "proofs")], ["survivors"])),
  ],
  outputs: [decl.out("seen", H_T, opd("h", "rows")), decl.out("out", I_T, opd("c", "survivors"))],
});
const C3: Component4[][] = [[["A", "53", "01", []]], [["B", "53", "02", []]], [["C", "54", "03", []]]];
const fixArgs = [[0, pair(I_T, "80")], [1, pair(ROLES_T, ar(ar(tx("negates"))))], [2, "8200f4"]] as const;
const fixClaim = (pin: string, outputs: string, args: readonly (readonly [number, string])[] = fixArgs) => item({
  pin, publications: [], at: null, args, slots: C3, restrictions: [], requests: [], outputs, candidates: EMPTY_RECORD,
});

describe("a demanded correction with endpoint fields now runs (4.14); these were local stops under 4.12", () => {
  test("at the root: no seeds, so no visit and no endpoint question; the description stays usable", () => {
    const graph = graphOf(FIX, []);
    const inputs = inputsOf(fixClaim(sha(FIX), record([["survivors", I_T, "80"]])), graph);
    const meter = new CalculationWork();
    const r = calculateBasis(inputs, meter);
    assert.ok(r.ok);
    assert.deepEqual([meter.calculations, meter.stops, meter.negatives, meter.described, meter.corrections, meter.lookups, meter.fieldUses],
      [1, 0, 0, 1, 1, 0, 0]);
    assert.ok(calculateBasis(inputs, meter).ok);
  });
  test("an idle correction does not stop a passing calculation of the direct export beside it", () => {
    const graph = graphOf(FIX, []);
    const c = calculated(fixClaim(sha(FIX), record([["direct", I_T, "80"]]), [[0, pair(I_T, "80")]]), graph);
    assert.equal(calculationInstruction(c, 0, 0).executed, false);
  });
  test("in a child, after an earlier read of the parent: the child's correction runs on empty seeds", () => {
    const graph = graphOf(FIX_PARENT, [FIX]);
    const inputs = inputsOf(fixClaim(sha(FIX_PARENT), record([["out", I_T, "80"]])), graph);
    const meter = new CalculationWork();
    assert.ok(calculateBasis(inputs, meter).ok);
    assert.deepEqual([meter.stops, meter.lookups, meter.corrections, meter.calls], [0, 0, 1, 1]);
  });
  test("member 52 under One passes; its omission of entry 4 fails at the correction's last use", () => {
    const graph = graphOf(hex(ONE_BYTES), [hex(POLICY)]);
    const spec = inspectedSpec(fresh(hex(withdrawalMember(52))));
    const whole = new CalculationWork();
    assert.ok(calculateBasis(inputsOf(item(spec), graph), whole).ok);
    assert.deepEqual([whole.stops, whole.lookups, whole.misses], [0, 22, 0]);
    const short = new CalculationWork();
    assert.equal(calculateBasis(inputsOf(item({ ...spec, requests: spec.requests.filter((_, k) => k !== 4) }), graph), short).ok, false);
    assert.deepEqual([short.stops, short.lookups, short.misses], [0, 22, 1]);
  });
});

// ---------------------------------------------------------------------------------------------
// §9 Window: the three produced items calculate as they ran

describe("§9 Window: the produced items after transport", () => {
  test("both, limited alone and original alone: every value, argument, port and use as in the run that produced it", () => {
    for (const key of ["both", "limited", "original"] as const) {
      const w = WINDOW_ITEMS[key];
      const { c } = producedAndCalculated(windowInputs(w.answers), w.octets, w.digest);
      assert.equal(calculationReads(c), key === "original" ? 1 : 5);
    }
  });
});
