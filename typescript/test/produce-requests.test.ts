// Slice 4.10 (docs/alg2/4-10-produce-basis.md), evidence 3: the request table of produced items.
// P and P under K's publication (basis §1), S and K alone (§2), the direct export (§5), issuers
// supplied out of order, an established silence and a qualification changed one at a time, z and
// aa as request names, U+E000 and U+10000 as names, a correction inside a child and a program
// probe. Each expected item is the published one or the hand encoder's (./basis-fixture.ts); each
// store is signed by the hand signer of ./hand.ts.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisBytes, basisRequest, basisRequests } from "../src/basis.ts";
import { checkProgram } from "../src/program.ts";
import { Unimplemented } from "../src/restricted.ts";
import type { Value } from "../src/value.ts";
import {
  a, ar, author, clean, COVERAGE, HEADER_T, hex, J, K, lab, ma, mb, observation, OBSERVATION, receipt, REF_KEY_T, refKey, response, sha, tx, unhex, wrap,
  INCOMING_T, N, n, P, P2, pointer, POINTER_T, PROOF_T, rec, tg, A as A_BODY, A_SPEC, header, row as handRow,
} from "./hand.ts";
import { column, decl, I_, I_T, opd, pinOf, program, qValue, store, X, offer, pr, proofResp, type Call } from "./policy-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { choiceOf, pairValue, selectionOf } from "./root-fixture.ts";
import { BODY, P as P_BYTES, PIN } from "./publication-fixture.ts";
import { R_ARG } from "./invocation-fixture.ts";
import {
  basisHex, entry, emptyResponse, pair, responseT, standalone, PUBLISHED, Q_ARG, R_PIN, S_K_SPEC, S_PUBLISHED, S_SPEC, U_PIN, DIRECT_PROGRAM,
  P_PUBLISHED, PK_PUBLISHED, inspectedSpec,
} from "./basis-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { CAUSES_T, correctOp, DECISIONS_T, ROLES_T, ruleOf, RX, TEST0, TEST1, labOf, tableOf as labTableOf } from "./handoff-fixture.ts";
import { value } from "./restrictions-helpers.ts";
import { againstRunner, checkItem, E_RESP, lColumn, produce, R_PROGRAM, rInputs, QD, entriesOf, runOf, U_PROGRAM, type Inputs } from "./produce-fixture.ts";

// ---------------------------------------------------------------------------------------------
// §1 P

describe("§1 P at Basis: both input rows recovered, the direct item and the item under K's publication", () => {
  const p = (selection: () => ReturnType<typeof selectionOf>): Inputs => ({
    selection, args: () => [["r", pairValue(R_ARG)]], answers: ["keep"], level: "basis", table: () => [],
  });
  test("direct: 116 octets; under K's publication: 152 octets; both published blocks byte for byte", () => {
    const direct = produce(p(() => selectionOf(hex(P_BYTES), [])));
    checkItem(direct.r, PUBLISHED.p.octets, PUBLISHED.p.digest);
    assert.equal(hex(basisBytes(direct.r.basis!)), clean(P_PUBLISHED));
    const k = produce(p(() => selectionOf(hex(P_BYTES), [], [choiceOf([], BODY.KP, PIN.P)])));
    checkItem(k.r, PUBLISHED.pk.octets, PUBLISHED.pk.digest);
    assert.equal(hex(basisBytes(k.r.basis!)), clean(PK_PUBLISHED));
    againstRunner(p(() => selectionOf(hex(P_BYTES), [])), direct);
  });
  test("the direct export of §5: 118 octets with both rows and parameter 0", () => {
    assert.deepEqual([unhex(DIRECT_PROGRAM).length, sha(DIRECT_PROGRAM)], [PUBLISHED.directProgram.octets, PUBLISHED.directProgram.pin]);
    const d = produce({ selection: () => selectionOf(DIRECT_PROGRAM, []), args: () => [["r", pairValue(R_ARG)]], answers: ["keep"], table: () => [] });
    checkItem(d.r, PUBLISHED.direct.octets, PUBLISHED.direct.digest);
  });
});

// ---------------------------------------------------------------------------------------------
// §2 R: a strict read with J established silent beside K's complete receipt

describe("§2 S: one strict covered miss with an established silence", () => {
  test("R and U by hand: the published pins; a program probe checks (docs/alg2/3-64-ready.md supersedes the stop)", () => {
    assert.deepEqual([unhex(R_PROGRAM).length, sha(R_PROGRAM)], [134, R_PIN]);
    assert.deepEqual([unhex(U_PROGRAM).length, sha(U_PROGRAM)], [135, U_PIN]);
    assert.equal(checkProgram(unhex(U_PROGRAM)).ok, true);
  });
  test("S: 376 octets, the published block; the whole typed miss travels with J silent and K speaking at qualification 2", () => {
    const o = rInputs();
    const p = produce(o);
    const b = checkItem(p.r, PUBLISHED.s.octets, PUBLISHED.s.digest);
    assert.equal(hex(basisBytes(b)), clean(S_PUBLISHED));
    assert.equal(hex(basisBytes(b)), clean(basisHex(S_SPEC)));
    againstRunner(o, p);
    const q = basisRequest(b, 0);
    assert.deepEqual(q.issuers.map((x) => [hex(x.key), x.spoke]), [[J, false], [K, true]]);
    assert.ok(q.response.form === "rows");
    assert.equal(hex(q.response.commitment), sha(E_RESP), "the standalone prefix restores the agreed commitment");
  });
  test("issuers supplied out of order give the same item; dropping J's silence gives K alone in 340 octets", () => {
    checkItem(produce(rInputs({ jFirst: true })).r, PUBLISHED.s.octets, PUBLISHED.s.digest);
    const k = produce(rInputs({ j: "absent" }));
    checkItem(k.r, PUBLISHED.sK.octets, PUBLISHED.sK.digest);
    assert.equal(hex(basisBytes(k.r.basis!)), clean(basisHex(S_K_SPEC)));
  });
  test("replacing J's established silence with a matching receipt changes only the spoke bit", () => {
    const want = basisHex({ ...S_SPEC, requests: [entry({ issuers: [[J, true], [K, true]] })] });
    const silent = unhex(S_PUBLISHED);
    const speaking = unhex(want);
    assert.deepEqual([...speaking].flatMap((v, i) => v === silent[i] ? [] : [[silent[i], v]]), [[0xf4, 0xf5]]);
    const inputs = rInputs({ j: "speaking" });
    const p = produce(inputs);
    assert.equal(hex(basisBytes(checkItem(p.r, speaking.length, sha(want)))), want);
    againstRunner(inputs, p);
  });
  test("change only the qualification under fresh coverage: only the qualification octet of the entry changes", () => {
    const one = produce(rInputs({ qualification: "01" }));
    const want = basisHex({ ...S_SPEC, requests: [entry({ qualification: "01" })] });
    checkItem(one.r, unhex(want).length, sha(want));
    const s = unhex(clean(S_PUBLISHED));
    const x = basisBytes(one.r.basis!);
    assert.deepEqual([...x].flatMap((v, i) => (v === s[i] ? [] : [i])).length, 1);
  });
  test("z and aa as request names: one entry each, aa first in the table, z first in the slot", () => {
    const table = (log: unknown[]) => [...lColumn({ name: "z" })(log), ...lColumn({ name: "aa" })(log)];
    const TWO_READS = clean(program({
      params: [decl.param("r", "relation", ar("0d", ar("0e", ar(ar(tx("ref"), "06")))))],
      slots: [decl.slot("s")],
      instructions: [decl.ins("x", I_.read("s", "body", opd("r"))), decl.ins("y", I_.project(opd("x", "rows"), X.record()))],
      outputs: [decl.out("o", ar("0d", ar("0e", "80")), opd("y", "rows"))],
    }));
    const p = produce({ selection: () => selectionOf(TWO_READS, []), args: () => [["r", pairValue(Q_ARG)]], answers: ["o"], table, assignments: [["s", [0, 1]]] });
    const zc = ["z", "53", "50", []] as const;
    const aac = ["aa", "53", "50", []] as const;
    const want = basisHex({ ...S_SPEC, slots: [[zc, aac]], requests: [entry({ name: "aa" }), entry({ name: "z" })] });
    const b = checkItem(p.r, unhex(want).length, sha(want));
    assert.deepEqual([basisRequest(b, 0).name, basisRequest(b, 1).name], ["aa", "z"]);
  });
  test("U+E000 then U+10000 as names: the UTF-8 order puts U+E000 first even though UTF-16 would not", () => {
    const e000 = "\u{E000}";
    const tenk = "\u{10000}";
    for (const order of [[tenk, e000], [e000, tenk]]) {
      const table = (log: unknown[]) => order.flatMap((n) => lColumn({ name: n })(log));
      const p = produce({ selection: () => selectionOf(R_PROGRAM, []), args: () => [["r", pairValue(Q_ARG)]], answers: ["o"], table, assignments: [["s", [0, 1]]] });
      const comps = order.map((n) => [n, "53", "50", []] as const);
      const want = basisHex({ ...S_SPEC, slots: [comps], requests: [entry({ name: e000 }), entry({ name: tenk })] });
      const b = checkItem(p.r, unhex(want).length, sha(want));
      assert.deepEqual([basisRequest(b, 0).name, basisRequest(b, 1).name], [e000, tenk]);
      assert.ok(e000 > tenk, "UTF-16 code units order U+10000 (D800 DC00) first");
    }
  });
});

// ---------------------------------------------------------------------------------------------
// A correction inside a child

describe("a correction inside a child called twice: one table for the run, both derivations through the child", () => {
  test("Basis and Replay: the same run as the runner; every entry once; each item reads back and rebuilds", () => {
    const ACT_RULE = ruleOf([[TEST0, "ignore"], [RX.bin("and", RX.param("act"), TEST1), "suppress"]], "dispute");
    const FIX_PARAMS = [decl.param("D", "relation", I_T), decl.param("roles", "relation", ROLES_T), decl.param("act", "value", "00")];
    const FIX_SLOTS = [decl.slot("sources"), decl.slot("headers"), decl.slot("proofs")];
    const FIX_PORTS = [["survivors", I_T], ["causes", CAUSES_T], ["decisions", DECISIONS_T]] as const;
    const FIX = clean(program({
      params: FIX_PARAMS, slots: FIX_SLOTS,
      instructions: [decl.ins("fixed", correctOp(opd("D"), "sources", opd("roles"), "headers", "proofs", ACT_RULE))],
      outputs: FIX_PORTS.map(([l, t]) => decl.out(l, t, opd("fixed", l))),
    }));
    const FIX_IFACE = iface(FIX_PARAMS, FIX_SLOTS, FIX_PORTS.map(([l, t]) => port(l, t)));
    const fixCall = (name: string, d: string, act: boolean, selected: string[]) => decl.ins(name, call("fix",
      [arg("D", "relation", opd(d)), arg("roles", "relation", opd("roles")), arg("act", "value", RX.bool(act))],
      [src("sources", "changes"), src("headers", "changes"), src("proofs", "changes")], selected));
    const PARENT3 = clean(program({
      params: [decl.param("d1", "relation", I_T), decl.param("d2", "relation", I_T), decl.param("roles", "relation", ROLES_T)],
      slots: [decl.slot("maps"), decl.slot("changes")],
      imports: [imp("fix", sha(FIX), FIX_IFACE)],
      instructions: [fixCall("first", "d1", true, ["survivors", "decisions"]), fixCall("second", "d2", false, ["survivors", "causes"])],
      outputs: [decl.out("s1", I_T, opd("first", "survivors")), decl.out("s2", I_T, opd("second", "survivors")), decl.out("c2", CAUSES_T, opd("second", "causes"))],
    }));
    const ROLES = clean(ar(ROLES_T, ar(ar(tx("negates")))));
    const args = (): [string, Value][] => [["d1", value(qValue([mb, ma]))], ["d2", value(qValue([mb]))], ["roles", pairValue(ROLES)]];
    const items = new Set<string>();
    for (const level of ["basis", "replay"] as const) {
      const o: Inputs = {
        selection: () => selectionOf(PARENT3, [FIX]), args, answers: ["s1", "s2"], candidates: ["c2"], level,
        table: (log) => labTableOf(labOf("withdraw"), log as Call[], { order: ["M", "A"] }), assignments: [["maps", [0]], ["changes", [0, 1]]],
      };
      const p = produce(o);
      const b = checkItem(p.r, null, null);
      againstRunner(o, p);
      // All three arguments, both root slots; no restriction; the shared run's entries, each once.
      const spec = inspectedSpec(b);
      assert.deepEqual(spec.args.map(([i]) => Number(i)), [0, 1, 2]);
      assert.deepEqual(spec.slots.map((cs) => cs.map(([n]) => n)), [["M"], ["M", "A"]]);
      assert.ok(basisRequests(b) > 0);
      items.add(hex(basisBytes(b)));
    }
    // The level is a request only: Basis and Replay produce the same Basis.
    assert.equal(items.size, 1);
  });
});

// ---------------------------------------------------------------------------------------------
// Replay §2: one covered hit under K alone

describe("replay §2: the covered hit H under K alone, with J observing C", () => {
  test("462 octets with the published digest; the commitment of H; o = {()}", () => {
    const H = clean(response(REF_KEY_T, HEADER_T, [handRow(refKey(a), header(a, A_SPEC))]));
    const C = wrap(K, COVERAGE, receipt(QD, "02", sha(H)));
    const O = wrap(J, OBSERVATION, observation(QD, K, "07", [sha(C)]));
    const table = (log: unknown[]) => {
      const s = store();
      s.pins.set(QD, () => [pinOf(K, J, sha(O))]);
      for (const body of [C, O]) s.held.set(sha(body), () => ({ bodies: [body], proofs: [author(body)] }));
      s.answers.set(QD, () => ({ response: unhex(H), candidates: [A_BODY] }));
      return [declared(column("L", { source: "53", revision: "01", boundary: "50" }, s, log as Call[]))];
    };
    const o: Inputs = { selection: () => selectionOf(R_PROGRAM, []), args: () => [["r", pairValue(Q_ARG)]], answers: ["o"], level: "replay", table, assignments: [["s", [0]]] };
    const p = produce(o);
    const b = checkItem(p.r, 462, "062022e75b272295da0855fc2ad59269c2bddf32ca2b8b784f4fec6312af2701");
    againstRunner(o, p);
    const r = basisRequest(b, 0).response;
    assert.ok(r.form === "rows");
    assert.equal(hex(r.commitment), "0582d3b9e6092bc8e7bb1fc696af8e6170e3367b36306db54fc4722bafbd7c7d");
    assert.equal(hex(r.commitment), sha(H));
  });
});

// ---------------------------------------------------------------------------------------------
// Reversed tool order in Loose: the slot order changes, the request table does not

import { CASE, bindOf as connectBindOf } from "./connect-fixture.ts";
import { argsOf as looseArgs, labFor, LOOSE, looseUses, tableOf as looseTable } from "./loose-fixture.ts";

describe("reversed tool order", () => {
  test("Loose at 01 with tools (S, E): the same entry arrays, a different slot and Basis; the same Answer", () => {
    const run = (reversed: boolean) => produce({
      selection: () => selectionOf(LOOSE, []), args: looseArgs, answers: ["answer"], candidates: ["contributors"], level: "replay",
      table: (log) => looseTable(labFor(CASE["01"], looseUses(CASE["01"])), log as Call[]), assignments: connectBindOf(undefined, reversed),
    });
    const given = checkItem(run(false).r, 7319, "74f323b845e8a939c6f3d8e9caf06ebaa07b3dc0f55d216f56b5358c7cc71438");
    const reversed = checkItem(run(true).r, null, null);
    const g = inspectedSpec(given);
    const v = inspectedSpec(reversed);
    assert.deepEqual(v.requests, g.requests);
    assert.deepEqual(g.slots.map((cs) => cs.map(([n]) => n)), [["C"], ["E", "S"]]);
    assert.deepEqual(v.slots.map((cs) => cs.map(([n]) => n)), [["C"], ["S", "E"]]);
    assert.notEqual(hex(basisBytes(given)), hex(basisBytes(reversed)));
  });
});

// Basis §3 and §7. Exercise the writer with signed replies in the same cases
// where the standalone reader has to preserve every proof and order whole keys.
import { linkEntry } from "../src/produce.ts";

const atL = { source: "53", revision: "01", boundary: "50" };
const spoke = [[K, true]] as const;

test("one proof key carries both P and P2 signed by K, even with reversed delivery", () => {
  const rows = proofResp([pr(a, P, K), pr(a, P2, K)]);
  assert.equal(sha(rows), "214cdf183ba2c8b7b34946b913297c8c3871c509308cd7d81d56086d8ddecba2");
  const type = responseT(REF_KEY_T, PROOF_T);
  const body = program({
    params: [decl.param("r", "relation", I_T)], slots: [decl.slot("s")],
    instructions: [decl.ins("both", I_.read("s", "proof", opd("r")))],
    outputs: [decl.out("proofs", type, opd("both", "rows"))],
  });
  const data = ar(pr(a, P, K), pr(a, P2, K));
  const want = basisHex({
    ...S_SPEC, pin: sha(body),
    requests: [entry({ index: "proof", qualification: "01", issuers: spoke, response: pair(type, data) })],
    outputs: pair(rec(["proofs", type]), ar(data)),
  });
  const inputs: Inputs = {
    selection: () => selectionOf(body, []), args: () => [["r", pairValue(Q_ARG)]],
    answers: ["proofs"], assignments: [["s", [0]]],
    table: (log) => {
      const s = store();
      offer(s, lab("proof", REF_KEY_T, refKey(a)), rows, [unhex(P2), A_BODY, unhex(P)]);
      return [declared(column("L", atL, s, log as Call[]))];
    },
  };
  const p = produce(inputs);
  assert.equal(hex(basisBytes(checkItem(p.r, want.length / 2, sha(want)))), want);
  againstRunner(inputs, p);
});

test("two incoming schemas under long names, with z before aa in the table but aa before z in the request stream", () => {
  const t = INCOMING_T.t;
  const rt = INCOMING_T.rt;
  const typed = (text: string) => ar(tg.text(text));
  const constrained = ar(tx("r"), tg.text("z"));
  const narrow = pair(ar("0d", rt), ar(constrained));
  const broad = pair(ar("0d", t), ar(typed("aa"), typed("z")));
  const body = program({
    params: [decl.param("r", "relation", ar("0d", rt)), decl.param("t", "relation", ar("0d", t))],
    slots: [decl.slot("s")],
    instructions: [decl.ins("x", I_.read("s", "incoming", opd("r"))), decl.ins("y", I_.read("s", "incoming", opd("t")))],
    outputs: [decl.out("xout", responseT(rt, POINTER_T), opd("x", "rows")), decl.out("yout", responseT(t, POINTER_T), opd("y", "rows"))],
  });
  const outputs = pair(rec(["xout", responseT(rt, POINTER_T)], ["yout", responseT(t, POINTER_T)]), ar("80", "80"));
  // The shorter schema sorts first. Each name pair differs only after the prefix.
  for (const width of [0, 512, 16_400]) {
    const prefix = "p".repeat(width);
    const names = [prefix + "aa", prefix + "z"];
    const keys = [[t, typed("z")], [t, typed("aa")], [rt, constrained]] as const;
    const want = basisHex({
      ...S_SPEC, pin: sha(body), args: [[0, narrow], [1, broad]], outputs,
      slots: [[...names].reverse().map((name) => [name, "53", "50", []] as const)],
      requests: names.flatMap((name) => keys.map(([kt, key]) => entry({
        name, index: "incoming", key: pair(kt, key), issuers: spoke, qualification: "01", response: emptyResponse(kt, POINTER_T),
      }))),
    });
    const inputs: Inputs = {
      selection: () => selectionOf(body, []), args: () => [["r", pairValue(narrow)], ["t", pairValue(broad)]],
      answers: ["yout", "xout"], assignments: [["s", [1, 0]]],
      table: (log) => names.map((name) => {
        const s = store();
        for (const [kt, key] of keys) offer(s, lab("incoming", kt, key), standalone(emptyResponse(kt, POINTER_T)), []);
        return declared(column(name, atL, s, log as Call[]));
      }),
    };
    const p = produce(inputs);
    assert.equal(hex(basisBytes(checkItem(p.r, want.length / 2, sha(want)))), want);
    assert.deepEqual(keys.flatMap((_, i) => [linkEntry(p.r.links!, i), linkEntry(p.r.links!, i + 3)]), [5, 4, 3, 2, 1, 0]);
    assert.equal(p.meter.nameOctets, 2 * width + 3);
    assert.ok(p.meter.tripleOctets <= 3 * (p.meter.keyOctets + 3 * p.meter.nameOctets + 6 * 8));
    againstRunner(inputs, p);
  }
});

test("a correction that tests a source pointer includes the full pointers answer and its source use", () => {
  const predicate = RX.bin("eq", RX.field(RX.field(RX.row, "p"), "role"), RX.text("negates"));
  const rule = ruleOf([[RX.pointer(predicate), "suppress"]], "ignore");
  const body = program({
    params: [decl.param("d", "relation", I_T), decl.param("roles", "relation", ROLES_T)],
    slots: [decl.slot("s")],
    instructions: [decl.ins("c", correctOp(opd("d"), "s", opd("roles"), "s", "s", rule))],
    outputs: [decl.out("kept", I_T, opd("c", "survivors"))],
  });
  const d = pair(I_T, ar(refKey(mb)));
  const roles = pair(ROLES_T, ar(ar(tx("negates"))));
  const incoming = (target: string) => ar(tx("negates"), tg.ref(target));
  const hit = pointer(null, 0, n, "negates", tg.ref(mb));
  assert.ok(mb < n);
  // n negates b, so b disappears. The rule reads pointers(n) before exploring incoming(n).
  const queries = [
    ["incoming", INCOMING_T.rt, incoming(mb), ar(handRow(incoming(mb), hit)), [N]],
    ["incoming", INCOMING_T.rt, incoming(n), "80", []],
    ["pointers", REF_KEY_T, refKey(n), ar(handRow(refKey(n), hit)), [N]],
  ] as const;
  const want = basisHex({
    ...S_SPEC, pin: sha(body), args: [[0, d], [1, roles]], outputs: pair(rec(["kept", I_T]), ar("80")),
    requests: queries.map(([index, kt, key, rows]) => entry({
      index, key: pair(kt, key), issuers: spoke, qualification: "01", response: pair(responseT(kt, POINTER_T), rows),
    })),
  });
  const inputs: Inputs = {
    selection: () => selectionOf(body, []), args: () => [["d", pairValue(d)], ["roles", pairValue(roles)]],
    answers: ["kept"], assignments: [["s", [0]]],
    table: (log) => {
      const s = store();
      for (const [index, kt, key, rows, bodies] of queries) {
        offer(s, lab(index, kt, key), standalone(pair(responseT(kt, POINTER_T), rows)), bodies);
      }
      return [declared(column("L", atL, s, log as Call[]))];
    },
  };
  const p = produce(inputs);
  assert.equal(hex(basisBytes(checkItem(p.r, want.length / 2, sha(want)))), want);
  assert.equal(linkEntry(p.r.links!, 2), 1);
  assert.deepEqual(entriesOf(runOf(p.r))[1]!.uses, ["0 source 0"]);
  againstRunner(inputs, p);
});
