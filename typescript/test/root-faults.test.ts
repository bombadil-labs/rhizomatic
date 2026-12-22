// Slice 4.7 (docs/alg2/4-7-root.md), evidence 3: decoded claims crossed with independently chosen
// bindings, the earlier failures of invocation cases §5 that give no selection, Twin and the call
// parents of observation cases §§9–10 through the root entry, and binding faults with their first
// site, decision prefix and no success handle. Expected sites and decisions are derived by hand
// from the cases and the declared sites in the comments beside each check; expected roots come
// from the hand encoder of ./invocation-fixture.ts.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Decision, Restriction } from "../src/program.ts";
import { selectPublications } from "../src/publication.ts";
import { decodeInvocation } from "../src/invocation.ts";
import { bindRoot, compareRoot, isRootBinding, rootBindingBytes, RootWork } from "../src/root.ts";
import {
  A_PUBLISHED, A_SPEC, C_PUBLISHED, C_SPEC, D_PUBLISHED, E_PUBLISHED, E_SPEC, rootHex, rootItems, R_ARG, callHex, C_DIGEST, ar,
  type RootSpec,
} from "./invocation-fixture.ts";
import { BODY, dropLast, H, P, PIN, REF, ZERO32 } from "./publication-fixture.ts";
import { arg, call, ECHO, ECHO_IFACE, imp, INSPECT, INSPECT_IFACE, src, x } from "./calls-fixture.ts";
import { decl, I_, I_T, opd, program, qValue, X } from "./policy-fixture.ts";
import { TWIN, TWIN7, TWIN7_LABELS, TWIN_LABELS, TWIN_OPERAND, assignments, twinMarks, ONE_ROW } from "./observed-fixture.ts";
import { ONE as ONE_BYTES, POLICY, JONE } from "./publication-fixture.ts";
import { e as E_REF, o1 } from "./hand.ts";
import { gArg, refArg, ROSTER_1, ONE_PUB } from "./invocation-fixture.ts";
import {
  bound, choiceOf, claim, clean, col, E_PARENT, FILTER, go, hex, outcome, pairValue, recorder, selectionOf, sha, sites, unhex,
} from "./root-fixture.ts";
import { R } from "./helpers/inputs.ts";

// ---------------------------------------------------------------------------------------------
// §4: decodable claims that cannot verify against an authorized root

describe("invocations §4: wrong roots decode yet never equal an authorized root", () => {
  const A = () => bound(go({ selection: selectionOf(hex(P), []), args: [["r", R()]], answers: ["keep"] }));
  const C = () => bound(go({ selection: selectionOf(hex(H), [hex(P)], [choiceOf([0n], BODY.KP, PIN.P)]), args: [["r", R()]], answers: ["keep"] }));
  const eTable = () => [
    col({ name: "A", source: "53", revision: "11", choice: "07" }), col({ name: "B", source: "52", revision: "12", boundary: "02", choice: "08" }),
    col({ name: "C", source: "52", revision: "12", boundary: "03", cutoffs: [[1, -1n, false]], choice: "08" }),
  ];
  const E = (restrictions: Restriction[] = [[[0], 0, [[1, 2]]]]) => go({
    selection: selectionOf(E_PARENT, [FILTER]), args: [["r", R()]], answers: ["keep"], level: "replay", clock: 0n, table: eTable(),
    assignments: [["s", [0, 1]]], restrictions,
  });
  const meter = () => new RootWork();

  test("E with retained [[0],[1,\"A\",03,[]]]: decodes; the authorized E differs; no table can bind the repeated A", () => {
    const wrong: RootSpec = { ...E_SPEC, restrictions: [[[0], 0, [[0], [1, "A", "03", []]]]] };
    assert.equal(compareRoot(bound(E()), claim(rootHex(wrong))), false);
    // Narrowing B to the table's A would need A's source and trust; it fails at the child slot.
    assert.equal(outcome(E([[[0], 0, [[0], [1, 0]]]])), `invalid-binding [["instructions",0],["slots",0]]`);
  });

  test("A with no arguments: decodes; differs in length, so no octet is compared", () => {
    const items = rootItems(A_SPEC);
    items[5] = "80";
    const m = meter();
    assert.equal(compareRoot(A(), claim(ar(...items)), m), false);
    assert.deepEqual([m.comparisons, m.comparedOctets, m.matches], [1, 0, 0]);
    // A binding without r cannot exist: invalid-binding at parameters[0].
    assert.equal(outcome(go({ selection: selectionOf(hex(P), []), answers: ["keep"] })), `invalid-binding [["parameters",0]]`);
  });

  test("E with retained [[0],[1]]: decodes; the binding refuses the unchanged full list at its child slot", () => {
    const wrong: RootSpec = { ...E_SPEC, restrictions: [[[0], 0, [[0], [1]]]] };
    assert.equal(compareRoot(bound(E()), claim(rootHex(wrong))), false);
    assert.equal(outcome(E([[[0], 0, [[0], [1]]]])), `invalid-binding [["instructions",0],["slots",0]]`);
  });

  test("D with instruction 1 is a call item: comparing a root binding with it throws TypeError", () => {
    const d = decodeInvocation("call", unhex(callHex(C_DIGEST, 1, [R_ARG])));
    assert.ok(d.ok);
    assert.throws(() => compareRoot(C(), d.identity), TypeError);
    const d0 = decodeInvocation("call", unhex(D_PUBLISHED));
    assert.ok(d0.ok);
    assert.throws(() => compareRoot(C(), d0.identity), TypeError);
  });

  test("C with the publication path []: decodes; no selection admits K's P at the parent's root, so no binding exists", () => {
    const wrong: RootSpec = { ...C_SPEC, publications: [[[], REF.KP]] };
    assert.equal(compareRoot(C(), claim(rootHex(wrong))), false);
    const r = selectPublications(unhex(PIN.H), lookup([H, P]), [choiceOf([], BODY.KP, PIN.P)]);
    assert.deepEqual(r, { ok: false, reason: "invalid-binding", site: [] });
    assert.equal(compareRoot(C(), claim(C_PUBLISHED)), true);
    assert.equal(compareRoot(A(), claim(A_PUBLISHED)), true);
    assert.equal(compareRoot(bound(E()), claim(E_PUBLISHED)), true);
  });
});

function lookup(items: readonly Uint8Array[]) {
  return (pin: Uint8Array) => items.filter((b) => sha(b) === hex(pin));
}

// ---------------------------------------------------------------------------------------------
// §5: earlier failures stay at selection and give nothing to bind

describe("invocations §5: admission, resolution and path failures give no selection", () => {
  const Ht = dropLast(H);
  const kp = (path: bigint[], pin: string = PIN.P, ref: string = REF.KP, body: Uint8Array = BODY.KP) => [path, unhex(ref), unhex(pin), body] as const;
  test("each of the six rows refuses at selectPublications; bindRoot cannot take a refusal", () => {
    const rows = [
      selectPublications(unhex(PIN.H), lookup([H, P]), [kp([1n])]),
      selectPublications(unhex(PIN.H), lookup([H, P]), [kp([])]),
      selectPublications(unhex(sha(Ht)), lookup([Ht, P]), [kp([0n], PIN.P, ZERO32)]),
      selectPublications(unhex(sha(Ht)), lookup([Ht, P]), [kp([0n])]),
      selectPublications(unhex(sha(Ht)), lookup([Ht, P]), [kp([0n], PIN.P, sha(dropLast(BODY.KP)), dropLast(BODY.KP))]),
      selectPublications(unhex(PIN.H), lookup([H, P]), [kp([], PIN.P, ZERO32), kp([0n], PIN.Q)]),
    ];
    assert.deepEqual(rows.map((r) => (r.ok ? "ok" : r.reason)),
      ["invalid-binding", "invalid-binding", "address-mismatch", "invalid-encoding", "invalid-encoding", "address-mismatch"]);
    for (const r of rows) {
      const m = new RootWork();
      assert.throws(() => bindRoot(r as never, [["r", R()]], ["keep"], [], "answer", false, null, [], [], [], () => true, m), TypeError);
      assert.equal(m.bindings, 0);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Twin (observation §9) and the call parents (§10) through the root entry

describe("observation §§9–10 through the root entry: which outputs can be designated", () => {
  const TWIN_T = ar("0d", ar("0e", ar(ar("626f6b", "00"))));
  const twinRoot = (program: string, answers: readonly string[], candidates: readonly string[], labels: readonly string[], level: RootSpec["level"]): RootSpec => ({
    pin: sha(program), publications: [], args: [ar(TWIN_T, ar(ar("f5"))), ar(TWIN_T, ar(ar("f5")))],
    outputs: labels.flatMap((l, i) => (answers.includes(l) ? [i] : [])), candidates: labels.flatMap((l, i) => (candidates.includes(l) ? [i] : [])),
    level, at: null, batch: false, slots: [], restrictions: [],
  });
  test("Twin at all four levels: 177 valid assignments with the hand-derived ordinals, 488 refusals at the root", () => {
    void ONE_ROW;
    const sel = selectionOf(TWIN, []);
    const one = pairValue(ar(TWIN_T, ar(ar("f5"))));
    for (const level of ["answer", "candidates", "basis", "replay"] as const) {
      let valid = 0;
      let refused = 0;
      for (const a of assignments(TWIN_LABELS).filter((y) => y.answers.length > 0)) {
        const rec = recorder();
        const r = go({ selection: sel, args: [["r", one], ["t", one]], answers: a.answers, candidates: a.candidates, level, decide: rec.decide });
        const marks = twinMarks(a.answers);
        if (a.candidates.every((c) => marks.has(TWIN_OPERAND[c]!))) {
          valid += 1;
          assert.equal(hex(rootBindingBytes(bound(r))), clean(rootHex(twinRoot(TWIN, a.answers, a.candidates, TWIN_LABELS, level))));
        } else {
          refused += 1;
          assert.equal(outcome(r), "invalid-binding []");
        }
        assert.equal(rec.seen.length, 1, "Twin has no slot, read or call: only execution");
      }
      assert.deepEqual([valid, refused], [177, 488]);
    }
  });
  test("a direct parameter: Twin7 designates direct with input or keep as the answer", () => {
    const sel = selectionOf(TWIN7, []);
    const one = pairValue(ar(TWIN_T, ar(ar("f5"))));
    const r = (answers: string[], candidates: string[]) => go({ selection: sel, args: [["r", one], ["t", one]], answers, candidates });
    assert.equal(hex(rootBindingBytes(bound(r(["input"], ["direct"])))), clean(rootHex(twinRoot(TWIN7, ["input"], ["direct"], TWIN7_LABELS, "answer"))));
    assert.equal(hex(rootBindingBytes(bound(r(["keep"], ["direct"])))), clean(rootHex(twinRoot(TWIN7, ["keep"], ["direct"], TWIN7_LABELS, "answer"))));
    assert.equal(outcome(r(["other"], ["direct"])), "invalid-binding []");
  });

  // The parent of Inspect, with an identical second call when twinned (observation §10).
  const parent = (twin: boolean) => clean(program({
    params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("evidence")],
    imports: [imp("inspect", sha(INSPECT), INSPECT_IFACE)],
    instructions: [
      decl.ins("c", call("inspect", [arg("keys", "relation", opd("keys"))], [src("catalog", "evidence")], ["present", "marked"])),
      ...(twin ? [decl.ins("d", call("inspect", [arg("keys", "relation", opd("keys"))], [src("catalog", "evidence")], ["present", "marked"]))] : []),
    ],
    outputs: [
      decl.out("queue", I_T, opd("c", "present")), decl.out("flags", I_T, opd("c", "marked")),
      ...(twin ? [decl.out("twin", I_T, opd("d", "marked"))] : []),
    ],
  }));
  const KX = () => pairValue(ar(I_T, ar(ar("5820" + x))));
  const inspect = (twin: boolean, candidates: string[], decide?: (d: Decision) => boolean) => go({
    selection: selectionOf(parent(twin), [INSPECT]), args: [["keys", KX()]], answers: ["queue"], candidates, level: "candidates",
    table: [col({ name: "C", source: "43", revision: "01" })], assignments: [["evidence", [0]]], ...(decide === undefined ? {} : { decide }),
  });
  test("a selected child port: flags qualifies with queue; six decisions as in 4.1", () => {
    const rec = recorder();
    const b = bound(inspect(false, ["flags"], rec.decide));
    assert.deepEqual(sites(rec.seen), [["execution", [], null], ["slot", [], 0], ["argument", [], 0], ["slot", [0], 0], ["key", [0], 0], ["key", [0], 2]]);
    const id = decodeInvocation("root", rootBindingBytes(b));
    assert.ok(id.ok);
    assert.equal(compareRoot(b, id.identity), true);
  });
  test("an idle call of the same pin: designating twin refuses at the root after only the execution decision", () => {
    const rec = recorder();
    assert.equal(outcome(inspect(true, ["twin"], rec.decide)), "invalid-binding []");
    assert.deepEqual(sites(rec.seen), [["execution", [], null]]);
    // With flags designated the idle call's sites are still decided, and a denial there refuses.
    const ok = recorder();
    bound(inspect(true, ["flags"], ok.decide));
    assert.deepEqual(ok.seen.filter((d) => d.path[0] === 1).map((d) => [d.kind, "ordinal" in d ? d.ordinal : null]), [["slot", 0], ["key", 0], ["key", 2]]);
    assert.equal(outcome(inspect(true, ["flags"], (d) => !(d.kind === "key" && d.path[0] === 1 && d.ordinal === 2))),
      `invalid-binding [["instructions",1],["instructions",2]]`);
  });

  // Echo's parent with looked exporting 1.rows (observation §10).
  const ECHO_PARENT = clean(program({
    params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("catalog")],
    imports: [imp("echo", sha(ECHO), ECHO_IFACE)],
    instructions: [
      decl.ins("body", I_.read("catalog", "body", opd("keys"))),
      decl.ins("seen", I_.project(opd("body", "rows"), X.record(["ref", X.field(X.field(X.row, "value"), "ref")]))),
      decl.ins("c", call("echo", [arg("first", "relation", opd("keys")), arg("second", "relation", opd("seen", "rows"))], [], ["kept"])),
    ],
    outputs: [decl.out("original", I_T, opd("keys")), decl.out("repeated", I_T, opd("c", "kept")), decl.out("looked", I_T, opd("seen", "rows"))],
  }));
  const echo = (answers: string[], candidates: string[]) => go({
    selection: selectionOf(ECHO_PARENT, [ECHO]), args: [["keys", KX()]], answers, candidates,
    table: [col({ name: "C", source: "43", revision: "01" })], assignments: [["catalog", [0]]],
  });
  test("an unused argument producer: with repeated selected, looked and original qualify; with original alone they do not", () => {
    for (const c of [["looked"], ["original"], ["looked", "original"]]) assert.equal(outcome(echo(["repeated"], c)), "ok", c.join());
    for (const c of [["looked"], ["repeated"]]) assert.equal(outcome(echo(["original"], c)), "invalid-binding []", c.join());
    const spec: RootSpec = {
      pin: sha(ECHO_PARENT), publications: [], args: [ar(I_T, ar(ar("5820" + x)))], outputs: [1], candidates: [0, 2], level: "answer", at: null,
      batch: false, slots: [[["C", "43", "01", [], ["54", "01"]]]], restrictions: [],
    };
    assert.equal(hex(rootBindingBytes(bound(echo(["repeated"], ["looked", "original"])))), clean(rootHex(spec)));
  });
  void qValue;
});

// ---------------------------------------------------------------------------------------------
// Binding faults: first site, decision prefix, no handle

describe("binding faults and competing faults", () => {
  const ONE_SEL = () => selectionOf(hex(ONE_BYTES), [hex(POLICY)], [choiceOf([], JONE, PIN.ONE, ONE_PUB)]);
  const labTable = () => [
    col({ name: "R", source: "52", revision: "01" }), col({ name: "E", source: "45", revision: "01" }),
    col({ name: "M", source: "4d", revision: "02" }), col({ name: "A", source: "41", revision: "01" }),
  ];
  const labArgs = (): [string, ReturnType<typeof pairValue>][] => [
    ["report", pairValue(refArg(o1))], ["budget", pairValue(refArg(E_REF))], ["g", pairValue(gArg(ROSTER_1, "01"))],
  ];
  const lab = (o: { answers?: string[]; candidates?: string[]; args?: [string, ReturnType<typeof pairValue>][]; clock?: null | "missing";
    assignments?: [string, number[]][]; restrictions?: Restriction[]; deny?: (d: Decision) => boolean } = {}) => {
    const rec = recorder(o.deny);
    const r = go({
      selection: ONE_SEL(), args: o.args ?? labArgs(), answers: o.answers ?? ["verdicts"], candidates: o.candidates ?? ["support"], level: "replay",
      clock: o.clock === undefined ? null : o.clock, table: labTable(),
      assignments: o.assignments ?? [["lab", [0]], ["engineering", [1]], ["maps", [2]], ["changes", [2, 3]]], restrictions: o.restrictions ?? [],
      decide: rec.decide,
    });
    assert.ok(!r.ok || isRootBinding(r.binding));
    return { site: outcome(r), seen: sites(rec.seen), ok: r.ok, r };
  };
  const EXEC = [["execution", [], null]] as const;
  const noHandle = (x: { r: object }) => assert.ok(!("binding" in x.r));

  test("duplicate, overlapping and unknown labels at the root after the execution decision only", () => {
    for (const o of [{ answers: ["verdicts", "verdicts"] }, { candidates: ["support", "support"] }, { candidates: ["verdicts"] }, { answers: ["nope"] },
      { candidates: ["nope"] }, { answers: [] }]) {
      const x = lab(o);
      assert.deepEqual([x.site, x.seen], ["invalid-binding []", EXEC], JSON.stringify(o));
      noHandle(x);
    }
  });

  test("an unknown slot assignment, a missing clock and an unknown restriction path are root faults", () => {
    for (const o of [
      { assignments: [["lab", [0]], ["engineering", [1]], ["maps", [2]], ["changes", [2, 3]], ["nope", [0]]] as [string, number[]][] },
      { clock: "missing" as const }, { restrictions: [[[0], 0, [[0]]]] as Restriction[] }, { restrictions: [[[], 0, [[0]]]] as Restriction[] },
    ]) {
      const x = lab(o);
      assert.deepEqual([x.site, x.seen], ["invalid-binding []", EXEC], JSON.stringify(o));
    }
  });

  test("a bad parameter: g of the wrong type at parameters[2], after the execution decision only", () => {
    const args = labArgs();
    args[2] = ["g", pairValue(refArg(o1))];
    const x = lab({ args });
    assert.deepEqual([x.site, x.seen], [`invalid-binding [["parameters",2]]`, EXEC]);
  });

  test("an invalid restriction at the policy call: the child slot site, after the call's argument decision", () => {
    // The policy's slot s maps from lab = [R]; position 1 is out of range.
    const x = lab({ restrictions: [[[1], 0, [[1]]]] });
    assert.equal(x.site, `invalid-binding [["instructions",1],["slots",0]]`);
    assert.deepEqual(x.seen, [...EXEC, ["slot", [], 0], ["slot", [], 1], ["slot", [], 2], ["slot", [], 3], ["argument", [], 1]]);
    // An attempted time override is refused at the same slot, never applied.
    const y = lab({ restrictions: [[[1], 0, [[0, 1]], 5n] as unknown as Restriction] });
    assert.equal(y.site, `invalid-binding [["instructions",1],["slots",0]]`);
  });

  test("a denied correction at 24: invalid-binding at instructions[24] with fourteen decisions before it", () => {
    const x = lab({ deny: (d) => d.kind === "correction" });
    assert.equal(x.site, `invalid-binding [["instructions",24]]`);
    assert.equal(x.seen.length, 15);
    assert.deepEqual(x.seen[14], ["correction", [], 24]);
  });

  test("competing faults: execution denial first; then the root faults; then parameters; then slots in order", () => {
    const bad = labArgs();
    bad[0] = ["report", pairValue(gArg(ROSTER_1, "01"))];
    // A denied execution decision wins over a missing clock, an unknown label and a bad parameter.
    const x = lab({ deny: (d) => d.kind === "execution", clock: "missing", answers: ["nope"], args: bad });
    assert.deepEqual([x.site, x.seen], ["invalid-binding []", EXEC]);
    // A bad designation wins over a bad parameter, at Answer too.
    assert.equal(lab({ candidates: ["nope"], args: bad }).site, "invalid-binding []");
    // A bad parameter wins over a denied slot and a bad restriction.
    const y = lab({ args: bad, deny: (d) => d.kind === "slot", restrictions: [[[1], 0, [[1]]]] });
    assert.deepEqual([y.site, y.seen], [`invalid-binding [["parameters",0]]`, EXEC]);
    // A denied root slot 2 wins over a bad restriction at the call at 1.
    const z = lab({ deny: (d) => d.kind === "slot" && d.path.length === 0 && d.ordinal === 2, restrictions: [[[1], 0, [[1]]]] });
    assert.equal(z.site, `invalid-binding [["slots",2]]`);
    // A missing assignment for a root slot: that slot.
    assert.equal(lab({ assignments: [["lab", [0]], ["engineering", [1]], ["changes", [2, 3]]] }).site, `invalid-binding [["slots",2]]`);
  });

  test("no binding or root on any refusal; the meter counts the refusal and no root", () => {
    const m = new RootWork();
    const r = go({ selection: ONE_SEL(), args: labArgs(), answers: ["nope"], level: "replay", table: labTable(),
      assignments: [["lab", [0]], ["engineering", [1]], ["maps", [2]], ["changes", [2, 3]]], meter: m });
    assert.deepEqual(r, { ok: false, reason: "invalid-binding", site: [] });
    assert.deepEqual([m.bindings, m.refusals, m.roots, m.hashes, m.sizedOctets, m.writtenOctets], [1, 1, 0, 0, 0, 0]);
  });
});

void [A_PUBLISHED, ZERO32];
