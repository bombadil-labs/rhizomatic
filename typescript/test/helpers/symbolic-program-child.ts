// Fresh-process worker for symbolic identity-conflict tests via position.ts -> symbolic-encounters.ts.

import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const at = (path: string) => new URL(path, import.meta.url).href;
const POSITION = at("../../src/internal/decisions/position.ts");
const IDENTITY = at("../../src/internal/identity.ts");
const FORWARD = at("../symbolic-encounters.ts");

let redirected = 0;
const hooks = registerHooks({
  resolve(specifier, context, next) {
    const resolved = next(specifier, context);
    if (context.parentURL === POSITION && resolved.url === IDENTITY) {
      redirected += 1;
      return { ...resolved, url: FORWARD, shortCircuit: true };
    }
    return resolved;
  },
});

import type { Call } from "./columns.ts";
import type { Vary } from "../rows-fixture.ts";
import type { Holdings } from "../inside-fixture.ts";
import type { ContextColumn } from "../../src/program.ts";

const { checkProgram } = await import("../../src/program.ts");
const { during, Experiment } = await import("../symbolic-experiment.ts");
const { runProgram, runProgramContext, runProgramSlots } = await import("./program-run.ts");
const { ar, bodyHex, clean, hex, pointer, POINTER_T, PROOF_T: PROOF_T_, rec, REF_KEY_T, refKey, response, row, sha, tg, tx, unhex } = await import("../hand.ts");
const { column, decl, H_T, I_, I_T, opd, program, qValue, standalone, store, X } = await import("../policy-fixture.ts");
const { arg, call, catQ, iface, imp, INSPECT, port, src, x, X_HEADERS, X_KEYS, X_POINTERS, XB } = await import("../calls-fixture.ts");
const { listed } = await import("../computed-fixture.ts");
const { answered, graphOf, refusal, value } = await import("../restrictions-helpers.ts");
const { BODY, incomingAt, L0, NEG_EMPTY, NOTE1, NOTE2, offer, offerFresh, qIn: echoQIn, R0, REF: EREF, stipulated, withhold } = await import("../rows-fixture.ts");
const { ECHOES_OUTPUTS, ECHOES_PARAMS, echoes, echoInputs, keysHex: echoKeysHex, Q_T, rolesHex: echoRolesHex, seedsHex: echoSeedsHex, V_T } = await import("../echoes-fixture.ts");
const { incomingResp, inside, insideInputs, keysHex: insideKeysHex, L9, pointersResp, qIn: insideQIn, qPtr, R9, REF: IREF, rolesHex: insideRolesHex, RT, seedsHex: insideSeedsHex, W } = await import("../inside-fixture.ts");
const { CAUSES_T, correctOp, DECISIONS_T, labOf, ma, mb, n, ROLES_T, ruleOf, RX, tableOf, TEST0, TEST1 } = await import("../handoff-fixture.ts");
hooks.deregister();

assert.equal(redirected, 1, "redirected position.ts -> identity.ts once");

type Cat = { readonly source: string; readonly revision: string };
const site = (...parts: (string | number)[]) => JSON.stringify(parts.reduce<[string, number][]>((acc, v, i) => (i % 2 === 0 ? [...acc, [v as string, parts[i + 1] as number]] : acc), []));
const ins = (...ks: number[]) => JSON.stringify(ks.map((k) => ["instructions", k]));
const symRun = <T>(label: (ref: Uint8Array) => Uint8Array, fn: () => T): T => during(new Experiment({ label }), fn);

const P_T = ar("0d", rec(["key", REF_KEY_T], ["value", POINTER_T]));
const PTR_CHILD = clean(program({
  params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("catalog")],
  instructions: [decl.ins("p", I_.read("catalog", "pointers", opd("keys")))],
  outputs: [decl.out("result", P_T, opd("p", "rows"))],
}));
const PTR_IFACE = iface([decl.param("keys", "relation", I_T)], [decl.slot("catalog")], [port("result", P_T)]);
const V_ = X.field(X.row, "value");

const caseName = process.argv[2];

if (caseName === "calls-conflict") {
  const sym = clean(program({
    params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("s")],
    imports: [imp("ptr", sha(PTR_CHILD), PTR_IFACE)],
    instructions: [
      decl.ins("body", I_.read("s", "body", opd("keys"))),
      decl.ins("skip", I_.where(opd("body", "rows"), X.literal("00", "f5"))),
      decl.ins("seen", I_.project(opd("body", "rows"), X.record(["ref", X.field(V_, "ref")]))),
      decl.ins("c", call("ptr", [arg("keys", "relation", opd("seen", "rows"))], [src("catalog", "s")], ["result"])),
    ],
    outputs: [decl.out("out", P_T, opd("c", "result"))],
  }));
  const B = unhex(bodyHex({ pointers: [["other", tg.bool(true), null]] }));
  const L: Cat = { source: "4c", revision: "01" };
  const MIRROR: Cat = { source: "4d", revision: "09" };
  const slot = (log: Call[]) => {
    const sl = store();
    const sm = store();
    listed(sl, catQ(L, "body", x), X_HEADERS, X_HEADERS, [XB]);
    listed(sm, catQ(MIRROR, "body", x), X_HEADERS, X_HEADERS, [XB]);
    listed(sl, catQ(L, "pointers", x), X_POINTERS, null, [B]);
    listed(sm, catQ(MIRROR, "pointers", x), X_POINTERS, X_POINTERS, [XB]);
    return { L: column("L", { ...L, boundary: "01" }, sl, log), MIRROR: column("Mirror", { ...MIRROR, boundary: "01" }, sm, log) };
  };
  const identify = (ref: Uint8Array) => (hex(ref) === sha(B) ? unhex(x) : ref);
  const g = graphOf(sym, [PTR_CHILD]);
  for (const order of [["L", "MIRROR"], ["MIRROR", "L"]] as const) {
    const log: Call[] = [];
    const cols = slot(log);
    const r = symRun(identify, () => runProgram(g, [["keys", X_KEYS()]], ["out"], null, order.map((k) => cols[k])));
    assert.equal(refusal(r), `identity-conflict ${ins(3, 0)}`, order.join());
    assert.equal(log.filter((c) => c.kind === "answer").length, 4);
  }
  const ok = symRun(identify, () => runProgram(g, [["keys", X_KEYS()]], ["out"], null, [slot([]).MIRROR]));
  assert.equal(ok.ok, true);
  process.stdout.write(`${JSON.stringify({ ok: true })}\n`);
} else if (caseName === "calls-restart") {
  const B = unhex(bodyHex({ pointers: [["other", tg.bool(true), null]] }));
  const L: Cat = { source: "4c", revision: "01" };
  const sl = store();
  listed(sl, catQ(L, "body", x), X_HEADERS, X_HEADERS, [XB]);
  listed(sl, catQ(L, "pointers", x), X_POINTERS, null, [B]);
  const parent = clean(program({
    params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("s")], imports: [imp("ptr", sha(PTR_CHILD), PTR_IFACE)],
    instructions: [
      decl.ins("body", I_.read("s", "body", opd("keys"))),
      decl.ins("seen", I_.project(opd("body", "rows"), X.record(["ref", X.field(X.field(X.row, "value"), "ref")]))),
      decl.ins("c", call("ptr", [arg("keys", "relation", opd("seen", "rows"))], [src("catalog", "s")], ["result"])),
    ],
    outputs: [decl.out("out", P_T, opd("c", "result"))],
  }));
  const identify = (ref: Uint8Array) => (hex(ref) === sha(B) ? unhex(x) : ref);
  const cols = [column("L", { ...L, boundary: "01" }, sl, [])];
  const r = symRun(identify, () => runProgram(graphOf(parent, [PTR_CHILD]), [["keys", X_KEYS()]], ["out"], null, cols));
  assert.equal(refusal(r), `identity-conflict ${ins(2, 0)}`);
  process.stdout.write(`${JSON.stringify({ ok: true })}\n`);
} else if (caseName === "computed-conflict") {
  const checked = (h: string) => {
    const r = checkProgram(unhex(h));
    assert.ok(r.ok);
    return r.plan;
  };
  const sym = (separate: boolean) => program({
    params: [decl.param("keys", "relation", I_T)],
    slots: [decl.slot("s")],
    instructions: [
      decl.ins("body", I_.read("s", "body", opd("keys"))),
      decl.ins("skip", I_.where(opd("body", "rows"), X.literal("00", "f5"))),
      decl.ins("seen", I_.project(opd("body", "rows"), X.record(["ref", X.field(V_, "ref")]))),
      ...(separate ? [decl.ins("proof", I_.read("s", "proof", opd("keys")))] : []),
      decl.ins("pointers", I_.read("s", "pointers", opd("seen", "rows"))),
    ],
    outputs: [
      decl.out("out", P_T, opd("pointers", "rows")),
      ...(separate ? [decl.out("signed", ar("0d", ar("0e", ar(ar(tx("key"), REF_KEY_T), ar(tx("value"), PROOF_T_)))), opd("proof", "rows"))] : []),
    ],
  });
  const Bbody = unhex(bodyHex({ pointers: [["other", tg.bool(true), null]] }));
  const L: Cat = { source: "4c", revision: "01" };
  const MIRROR: Cat = { source: "4d", revision: "09" };
  const slot = (log: Call[], separate: boolean) => {
    const sl = store();
    const sm = store();
    listed(sl, catQ(L, "body", x), X_HEADERS, X_HEADERS, [XB]);
    listed(sm, catQ(MIRROR, "body", x), X_HEADERS, X_HEADERS, [XB]);
    listed(sl, catQ(L, "pointers", x), X_POINTERS, null, [Bbody]);
    listed(sm, catQ(MIRROR, "pointers", x), X_POINTERS, X_POINTERS, [XB]);
    if (separate) {
      for (const [s, c] of [[sl, L], [sm, MIRROR]] as const) {
        s.pins.set(catQ(c, "proof", x), () => []);
        s.answers.set(catQ(c, "proof", x), () => ({ response: null, candidates: [] }));
      }
    }
    return { L: column("L", { ...L, boundary: "01" }, sl, log), MIRROR: column("Mirror", { ...MIRROR, boundary: "01" }, sm, log) };
  };
  const identify = (ref: Uint8Array) => (hex(ref) === sha(Bbody) ? unhex(x) : ref);
  const KX = () => value(qValue([x]));
  const plan = checked(sym(false));
  for (const order of [["L", "MIRROR"], ["MIRROR", "L"]] as const) {
    const log: Call[] = [];
    const cols = slot(log, false);
    const r = symRun(identify, () => runProgram(plan, [["keys", KX()]], ["out"], null, order.map((k) => cols[k])));
    assert.equal(refusal(r), `identity-conflict ${site("instructions", 3)}`, order.join());
    assert.equal(log.filter((c) => c.kind === "answer").length, 4);
    assert.equal(log.filter((c) => c.kind === "lookup").length, 8);
  }
  const ok = symRun(identify, () => runProgram(plan, [["keys", KX()]], ["out"], null, [slot([], false).MIRROR]));
  assert.equal(ok.ok, true);
  const log2: Call[] = [];
  const cols2 = slot(log2, true);
  const r2 = symRun(identify, () => runProgram(checked(sym(true)), [["keys", KX()]], ["out", "signed"], null, [cols2.L, cols2.MIRROR]));
  assert.equal(refusal(r2), `incomplete ${site("instructions", 3)}`);
  assert.ok(log2.every((c) => !c.arg.includes(clean(tx("pointers")))), "no pointers question");
  assert.equal(log2.filter((c) => c.kind === "answer").length, 4);
  process.stdout.write(`${JSON.stringify({ ok: true })}\n`);
} else if (caseName === "computed-restart") {
  const checked = (h: string) => {
    const r = checkProgram(unhex(h));
    assert.ok(r.ok);
    return r.plan;
  };
  const C1: Cat = { source: "43", revision: "01" };
  const Bbody = unhex(bodyHex({ pointers: [["other", tg.bool(true), null]] }));
  const s = store();
  listed(s, catQ(C1, "body", x), X_HEADERS, X_HEADERS, [XB]);
  listed(s, catQ(C1, "pointers", x), X_POINTERS, null, [Bbody]);
  const identify = (r: Uint8Array) => (hex(r) === sha(Bbody) ? unhex(x) : r);
  const r = symRun(identify, () => runProgram(checked(INSPECT), [["keys", value(qValue([x]))]], ["marked"], null, [column("C", { ...C1, boundary: "01" }, s, [])]));
  assert.equal(refusal(r), `identity-conflict ${site("instructions", 2)}`);
  process.stdout.write(`${JSON.stringify({ ok: true })}\n`);
} else if (caseName === "slots-conflict") {
  const sym = clean(program({
    params: [decl.param("keys", "relation", I_T)], slots: [decl.slot("s"), decl.slot("t")],
    imports: [imp("ptr", sha(PTR_CHILD), PTR_IFACE)],
    instructions: [
      decl.ins("body", I_.read("s", "body", opd("keys"))),
      decl.ins("seen", I_.project(opd("body", "rows"), X.record(["ref", X.field(V_, "ref")]))),
      decl.ins("c", call("ptr", [arg("keys", "relation", opd("seen", "rows"))], [src("catalog", "t")], ["result"])),
    ],
    outputs: [decl.out("out", P_T, opd("c", "result"))],
  }));
  const B = unhex(bodyHex({ pointers: [["other", tg.bool(true), null]] }));
  const L: Cat = { source: "4c", revision: "01" };
  const MIRROR: Cat = { source: "4d", revision: "09" };
  const cols = (log: Call[]) => {
    const sl = store();
    const sm = store();
    listed(sl, catQ(L, "body", x), X_HEADERS, X_HEADERS, [XB]);
    listed(sm, catQ(MIRROR, "body", x), X_HEADERS, X_HEADERS, [XB]);
    listed(sl, catQ(L, "pointers", x), X_POINTERS, null, [B]);
    listed(sm, catQ(MIRROR, "pointers", x), X_POINTERS, X_POINTERS, [XB]);
    return [column("L", { ...L, boundary: "01" }, sl, log), column("Mirror", { ...MIRROR, boundary: "01" }, sm, log)];
  };
  const identify = (ref: Uint8Array) => (hex(ref) === sha(B) ? unhex(x) : ref);
  const g = graphOf(sym, [PTR_CHILD]);
  const KX = () => value(qValue([x]));
  for (const [s, t] of [[[0, 1], [0, 1]], [[1, 0], [1, 0]], [[0, 1], [1, 0]]] as const) {
    for (const flip of [false, true]) {
      const log: Call[] = [];
      const c = cols(log);
      const tbl = flip ? [c[1]!, c[0]!] : c;
      const remap = (u: readonly number[]) => (flip ? u.map((i) => 1 - i) : [...u]);
      const bind: [string, number[]][] = [["s", remap(s)], ["t", remap(t)]];
      const r = symRun(identify, () => runProgramSlots(g, [["keys", KX()]], ["out"], null, tbl, bind));
      assert.equal(refusal(r), `identity-conflict ${ins(2, 0)}`);
      assert.equal(answered(log).length, 4);
      assert.equal(new Set(log.map((k) => JSON.stringify(k))).size, log.length);
    }
  }
  const ok = symRun(identify, () => runProgramSlots(g, [["keys", KX()]], ["out"], null, cols([]), [["s", [1]], ["t", [1]]]));
  assert.equal(ok.ok, true);
  process.stdout.write(`${JSON.stringify({ ok: true })}\n`);
} else if (caseName === "handoff-calls") {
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
  const PARENT = clean(program({
    params: [decl.param("d1", "relation", I_T), decl.param("d2", "relation", I_T), decl.param("roles", "relation", ROLES_T)],
    slots: [decl.slot("maps"), decl.slot("changes")],
    imports: [imp("fix", sha(FIX), FIX_IFACE)],
    instructions: [
      decl.ins("before", I_.read("maps", "body", opd("d1"))),
      decl.ins("first", call("fix", [arg("D", "relation", opd("d1")), arg("roles", "relation", opd("roles")), arg("act", "value", RX.bool(true))],
        [src("sources", "changes"), src("headers", "changes"), src("proofs", "changes")], ["survivors", "decisions"])),
      decl.ins("second", call("fix", [arg("D", "relation", opd("d2")), arg("roles", "relation", opd("roles")), arg("act", "value", RX.bool(false))],
        [src("sources", "changes"), src("headers", "changes"), src("proofs", "changes")], ["survivors", "causes"])),
      decl.ins("after", I_.read("maps", "body", opd("second", "survivors"))),
    ],
    outputs: [
      decl.out("before", H_T, opd("before", "rows")),
      decl.out("s1", I_T, opd("first", "survivors")),
      decl.out("d1", DECISIONS_T, opd("first", "decisions")),
      decl.out("s2", I_T, opd("second", "survivors")),
      decl.out("c2", CAUSES_T, opd("second", "causes")),
      decl.out("after", H_T, opd("after", "rows")),
    ],
  }));
  const g = graphOf(PARENT, [FIX]);
  const rolesV = value(standalone(ROLES_T, ar(ar(tx("negates")))));
  const args: [string, ReturnType<typeof value>][] = [["d1", value(qValue([mb, ma]))], ["d2", value(qValue([mb, ma]))], ["roles", rolesV]];
  const ALL = ["before", "s1", "d1", "s2", "c2", "after"];
  const BIND: [string, number[]][] = [["maps", [0]], ["changes", [0, 1]]];
  const label = (ref: Uint8Array) => (hex(ref) === n ? unhex(mb) : ref);
  const r = symRun(label, () => runProgramContext(g, args, ALL, null, tableOf(labOf("withdraw"), [], { order: ["M", "A"] }), BIND, [], () => true));
  assert.deepEqual(r, { ok: false, reason: "identity-conflict", site: [["instructions", 1], ["instructions", 0]] });
  const ok = symRun((ref) => ref, () => runProgramContext(g, args, ALL, null, tableOf(labOf("withdraw"), [], { order: ["M", "A"] }), BIND, [], () => true));
  assert.equal(ok.ok, true);
  process.stdout.write(`${JSON.stringify({ ok: true })}\n`);
} else if (caseName === "echoes") {
  const committedMissAtA: Vary = (s) => offerFresh(s.L!, echoQIn(L0, "uses", EREF.a!), NEG_EMPTY, []);
  const notesAtD: Vary = (s) => offer(s.R!, echoQIn(R0, "quotes", EREF.d!), stipulated(echoQIn(R0, "quotes", EREF.d!), NEG_EMPTY), NEG_EMPTY, [NOTE1, NOTE2]);
  const withheldAtA: Vary = (s) => withhold(s.L!, echoQIn(L0, "uses", EREF.a!), incomingAt(L0, "uses", EREF.a!).resp, [BODY.c!]);
  const withheldAtB: Vary = (s) => withhold(s.L!, echoQIn(L0, "uses", EREF.b!), incomingAt(L0, "uses", EREF.b!).resp, [BODY.c!]);
  const all = (...vs: Vary[]): Vary => (s) => { for (const v of vs) v(s); };
  const notesCollide = (ref: Uint8Array) => (hex(ref) === sha(hex(NOTE2)) ? unhex(sha(hex(NOTE1))) : ref);
  const WITH_TAIL = echoes({
    params: [...ECHOES_PARAMS, decl.param("keys", "relation", Q_T)],
    after: [decl.ins("tail", I_.read("u", "incoming", opd("keys")))],
    outputs: [...ECHOES_OUTPUTS, decl.out("tail", V_T, opd("tail", "rows"))],
  });
  const tailArgs = (seeds: string[] = ["f"]): [string, string][] =>
    [["seeds", echoSeedsHex(seeds as never)], ["roles", echoRolesHex(["quotes", "uses"])], ["keys", echoKeysHex([["note", "f"]])]];
  const tailListed: Vary = (s) => {
    offerFresh(s.L!, echoQIn(L0, "note", EREF.f!), NEG_EMPTY, []);
    offerFresh(s.R!, echoQIn(R0, "note", EREF.f!), NEG_EMPTY, []);
  };
  const go = (vary: Vary, binding: "LR" | "RL" = "LR", seeds: string[] = ["f"]) => {
    const o = echoInputs({ program: WITH_TAIL, args: tailArgs(seeds), vary: all(vary, tailListed), binding });
    const r = symRun(notesCollide, () => runProgramContext(graphOf(WITH_TAIL, []), o.args(), ["citing", "tail"], null, o.table([]) as ContextColumn[], o.assignments!, [], () => true));
    return r.ok ? { ok: true } : r;
  };
  for (const binding of ["LR", "RL"] as const) {
    assert.deepEqual(go(all(committedMissAtA, notesAtD), binding), { ok: false, reason: "identity-conflict", site: [["instructions", 0]] }, binding);
  }
  assert.deepEqual(go(committedMissAtA), { ok: false, reason: "incomplete", site: [["instructions", 0]] });
  assert.deepEqual(go(() => {}), { ok: true });
  assert.deepEqual(go(all(withheldAtA, notesAtD)), { ok: false, reason: "identity-conflict", site: [["instructions", 0]] });
  const hidden = all(withheldAtA, withheldAtB, notesAtD);
  assert.deepEqual(go(hidden), { ok: false, reason: "incomplete", site: [["instructions", 0]] });
  assert.deepEqual(go(hidden, "LR", ["f", "c"]), { ok: false, reason: "identity-conflict", site: [["instructions", 0]] });
  process.stdout.write(`${JSON.stringify({ ok: true })}\n`);
} else if (caseName === "inside") {
  const all = (...vs: Vary[]): Vary => (s) => { for (const v of vs) v(s); };
  const PTR_MISS = clean(response(REF_KEY_T, POINTER_T, []));
  const IN_MISS = clean(response(RT, POINTER_T, []));
  const notesAtG = (h: Holdings = L9): Vary => (s) => {
    const t = { t: "g" as const, at: null };
    const q = insideQIn(W, h, "uses", t);
    offer(s.L!, q, stipulated(q, incomingResp(W, h, "uses", t)), incomingResp(W, h, "uses", t), [W.body.h!, NOTE1, NOTE2]);
  };
  const notesCollide = (ref: Uint8Array) => (hex(ref) === sha(hex(NOTE2)) ? unhex(sha(hex(NOTE1))) : ref);
  const WITH_TAIL = inside({
    params: [...ECHOES_PARAMS, decl.param("keys", "relation", Q_T)],
    after: [decl.ins("tail", I_.read("u", "incoming", opd("keys")))],
    outputs: [...ECHOES_OUTPUTS, decl.out("tail", V_T, opd("tail", "rows"))],
  });
  const tailKeys = insideKeysHex(W, [["note", { t: "f", at: null }]]);
  const tailArgs = (): [string, string][] => [["seeds", insideSeedsHex(W, ["f"])], ["roles", insideRolesHex(["uses"])], ["keys", tailKeys]];
  const tailListed = (hold: Record<"L" | "R", Holdings>): Vary => (s) => {
    for (const c of ["L", "R"] as const) offerFresh(s[c]!, insideQIn(W, hold[c], "note", { t: "f", at: null }), IN_MISS, []);
  };
  const COPY_HOLD = { L: { ...L9, rev: "02" }, R: { ...R9, rev: "02", holds: ["a", "g", "j"] } } as const;
  const withholdPtrA = (h: Record<"L" | "R", Holdings>): Vary => (s) => withhold(s.L!, qPtr(W, h.L, "a"), pointersResp(W, h.L, "a"), [W.body.a!]);
  const onlyPosition = (pos: 0 | 1) => (h: Record<"L" | "R", Holdings>): Vary => (s) => {
    const keep = pos === 0 ? pointer("c", 0, IREF.a!, "uses", tg.ref(IREF.f!)) : pointer(null, 1, IREF.a!, "inference", tg.text("narrow"));
    const resp = clean(response(REF_KEY_T, POINTER_T, [row(refKey(IREF.a!), keep)]));
    offer(s.L!, qPtr(W, h.L, "a"), stipulated(qPtr(W, h.L, "a"), resp, "02"), resp, [W.body.a!]);
  };
  const committedMissPtrA = (h: Record<"L" | "R", Holdings>): Vary => (s) =>
    offer(s.L!, qPtr(W, h.L, "a"), stipulated(qPtr(W, h.L, "a"), PTR_MISS, "02"), PTR_MISS, [W.body.a!]);
  const qual2: Vary = (s) => offerFresh(s.L!, qPtr(W, L9, "f"), pointersResp(W, L9, "f"), [W.body.f!], "02", "02");
  const CASES: readonly { readonly name: string; readonly copy?: boolean; readonly vary: (h: Record<"L" | "R", Holdings>) => Vary; readonly expected: string }[] = [
    { name: "none", vary: () => () => {}, expected: "identity-conflict" },
    { name: "withhold L's pointers(a), a alongside", vary: withholdPtrA, expected: "incomplete" },
    { name: "commit to and deliver an empty pointers(a)", vary: committedMissPtrA, expected: "incomplete" },
    {
      name: "wrong role in the delivered inference", expected: "incomplete",
      vary: (h) => (s) => {
        const q = qPtr(W, h.L, "a");
        const wrong = pointer(null, 1, IREF.a!, "uses", tg.text("narrow"));
        const resp = clean(response(REF_KEY_T, POINTER_T, [row(refKey(IREF.a!), wrong)]));
        offer(s.L!, q, stipulated(q, resp, "02"), resp, [W.body.a!]);
      },
    },
    { name: "just position 0", vary: onlyPosition(0), expected: "incomplete" },
    { name: "just position 1", vary: onlyPosition(1), expected: "identity-conflict" },
    {
      name: "withhold R's incoming at Occurrence(a,1), g alongside", expected: "incomplete",
      vary: (h) => (s) => withhold(s.R!, insideQIn(W, h.R, "uses", { t: "a", at: 1n }), incomingResp(W, h.R, "uses", { t: "a", at: 1n }), [W.body.g!]),
    },
    {
      name: "withhold both pointers responses at g", expected: "identity-conflict",
      vary: (h) => (s) => {
        withhold(s.L!, qPtr(W, h.L, "g"), pointersResp(W, h.L, "g"), []);
        withhold(s.R!, qPtr(W, h.R, "g"), pointersResp(W, h.R, "g"), [W.body.g!]);
      },
    },
    { name: "Copy, withhold L's pointers(a)", copy: true, vary: withholdPtrA, expected: "identity-conflict" },
    { name: "Copy, a committed miss for L's pointers(a)", copy: true, vary: committedMissPtrA, expected: "identity-conflict" },
    { name: "qual", vary: () => qual2, expected: "identity-conflict" },
  ];
  const out: Record<string, string> = {};
  for (const c of CASES) {
    const h = (c.copy ? COPY_HOLD : { L: L9, R: R9 }) as Record<"L" | "R", Holdings>;
    for (const binding of (c.name === "qual" ? ["LR"] : ["LR", "RL"]) as ("LR" | "RL")[]) {
      const o = insideInputs({ program: WITH_TAIL, args: tailArgs(), hold: h, binding, vary: all(c.vary(h), notesAtG(h.L), tailListed(h)) });
      const r = symRun(notesCollide, () => runProgramContext(graphOf(WITH_TAIL, []), o.args(), ["citing", "tail"], null, o.table([]) as ContextColumn[], o.assignments!, [], () => true));
      const actual = r.ok ? "ok" : r.reason;
      assert.equal(actual, c.expected, `${c.name} ${binding}`);
      out[`${c.name}|${binding}`] = actual;
    }
  }
  process.stdout.write(`${JSON.stringify(out)}\n`);
} else {
  throw new Error(`unknown symbolic case: ${caseName}`);
}
