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
  bs,
} from "./hand.ts";
import { column, decl, I_, I_T, opd, pinOf, program, qValue, store, X, type Call, type Coords } from "./policy-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { choiceOf, pairValue, selectionOf } from "./root-fixture.ts";
import { BODY, P as P_BYTES, PIN } from "./publication-fixture.ts";
import { R_ARG } from "./invocation-fixture.ts";
import {
  basisHex, E_PAIR, EMPTY_RECORD, entry, L, O_EMPTY, PUBLISHED, Q_ARG, R_PIN, S_K_SPEC, S_PUBLISHED, S_SPEC, U_PIN, DIRECT_PROGRAM,
  P_PUBLISHED, PK_PUBLISHED, inspectedSpec, type BasisSpec,
} from "./basis-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { CAUSES_T, correctOp, DECISIONS_T, ROLES_T, ruleOf, RX, TEST0, TEST1, labOf, tableOf as labTableOf } from "./handoff-fixture.ts";
import { value } from "./restrictions-helpers.ts";
import { againstRunner, checkItem, E_RESP, lColumn, produce, R_PROGRAM, rInputs, site, U_PROGRAM, type Inputs } from "./produce-fixture.ts";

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
  test("R and U by hand: the published pins; a program probe still stops locally with Unimplemented", () => {
    assert.deepEqual([unhex(R_PROGRAM).length, sha(R_PROGRAM)], [134, R_PIN]);
    assert.deepEqual([unhex(U_PROGRAM).length, sha(U_PROGRAM)], [135, U_PIN]);
    assert.throws(() => checkProgram(unhex(U_PROGRAM)), Unimplemented);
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

void site;
void bs;
void E_PAIR;
void EMPTY_RECORD;
void L;
void O_EMPTY;
void (null as unknown as BasisSpec);

// ---------------------------------------------------------------------------------------------
// Replay §2: one covered hit under K alone

import { A as A_BODY, A_SPEC, header, row as handRow } from "./hand.ts";
import { pinOf as pinOf2, store as store2, column as column2 } from "./policy-fixture.ts";
import { declared as declared2 } from "./threshold-fixture.ts";
import { QD as QD2 } from "./produce-fixture.ts";

describe("replay §2: the covered hit H under K alone, with J observing C", () => {
  test("462 octets with the published digest; the commitment of H; o = {()}", () => {
    const H = clean(response(REF_KEY_T, HEADER_T, [handRow(refKey(a), header(a, A_SPEC))]));
    const C = wrap(K, COVERAGE, receipt(QD2, "02", sha(H)));
    const O = wrap(J, OBSERVATION, observation(QD2, K, "07", [sha(C)]));
    const table = (log: unknown[]) => {
      const s = store2();
      s.pins.set(QD2, () => [pinOf2(K, J, sha(O))]);
      for (const body of [C, O]) s.held.set(sha(body), () => ({ bodies: [body], proofs: [author(body)] }));
      s.answers.set(QD2, () => ({ response: unhex(H), candidates: [typeof A_BODY === "string" ? unhex(A_BODY) : A_BODY] }));
      return [declared2(column2("L", { source: "53", revision: "01", boundary: "50" }, s, log as Call[]))];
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
import { argsOf as looseArgs2, labFor, LOOSE, looseUses, tableOf as looseTable } from "./loose-fixture.ts";

describe("reversed tool order", () => {
  test("Loose at 01 with tools (S, E): the same entry arrays, a different slot and Basis; the same Answer", () => {
    const run = (reversed: boolean) => produce({
      selection: () => selectionOf(LOOSE, []), args: looseArgs2, answers: ["answer"], candidates: ["contributors"], level: "replay",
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
