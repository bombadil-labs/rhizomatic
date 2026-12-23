import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Limits } from "../src/limits.ts";
import type { Value } from "../src/value.ts";
import { runProgramContext, type RunProgramResult } from "../src/internal/program.ts";
import { runResults, type Decision, type ProgramGraph } from "../src/program.ts";
import { POLICY } from "./calls-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { D_PARAM, decl, H_T, I_, I_T, opd, program, qValue, standalone, X } from "./policy-fixture.ts";
import { graphOf, lazyValue, value } from "./restrictions-helpers.ts";
import { BUDGET, G, REPORT } from "./threshold-fixture.ts";
import {
  ar, batchesOf, bindOf, CAUSES_T, callsOf, clean, correctOp, DECISIONS_T, file, hex, labOf, ma, mb, ONE_RULE, ROLES_T, ruleOf, RX, sha,
  tableOf, TEST0, TEST1, tx, type Call, type Lab,
} from "./handoff-fixture.ts";
import { fits, stops } from "./helpers/programs.ts";

const ONE = lazyValue(() => graphOf(hex(file("one.cbor")), [POLICY]));
const argsOf = (): [string, Value][] => [["report", value(REPORT)], ["budget", value(BUDGET)], ["g", value(G[1])]];
const restore = (limits?: Limits, log: Call[] = [], lab: Lab = labOf("restore"), graph: ProgramGraph = ONE()) =>
  runProgramContext(graph, argsOf(), ["verdicts", "support"], null, tableOf(lab, log), bindOf(), [], () => true, limits);
/** The callbacks of the Restore batches before the named one, new entries only. */
const callsBefore = (lab: Lab, site: string): Call[] => {
  const seen = new Set<number>();
  const out: Call[] = [];
  for (const b of batchesOf(lab.snapshot)) {
    if (b.site === site) break;
    const fresh = b.qs.filter((k) => !seen.has(k));
    for (const k of fresh) seen.add(k);
    out.push(...callsOf(lab, fresh));
  }
  return out;
};

describe("Restore: defaults pass and lowered limits stop", () => {
  test("keyColumns 28 fits; 27 stops before m incoming", () => {
    fits(restore({ keyColumns: 28 }));
    const lab = labOf("restore");
    const log: Call[] = [];
    stops(() => restore({ keyColumns: 27 }, log, lab));
    assert.deepEqual(log, callsBefore(lab, "m incoming"));
  });
  test("lowered outputOctets, candidates, suppliedOctets and steps stop Restore", () => {
    fits(restore({ candidates: 126 }));
    stops(() => restore({ outputOctets: 2_000 }));
    stops(() => restore({ candidates: 125 }));
    stops(() => restore({ suppliedOctets: 30_000 }));
    stops(() => restore({ steps: 200 }));
  });
});

const ROLES_PARAM = decl.param("roles", "relation", ROLES_T);
const SLOTS = [decl.slot("changes"), decl.slot("maps")];
const BIND: [string, number[]][] = [["changes", [0, 1]], ["maps", [0]]];
const ROLES_V = clean(standalone(ROLES_T, ar(ar(tx("negates")))));
const K = (computed: boolean, rule = ruleOf([], "suppress")) => clean(program({
  params: [D_PARAM, ROLES_PARAM],
  slots: SLOTS,
  instructions: [
    decl.ins("r0", I_.read("maps", "body", opd("D"))),
    decl.ins("ids", I_.project(opd("r0", "rows"), X.record(["ref", RX.field(RX.field(RX.row, "value"), "ref")]))),
    decl.ins("x", correctOp(computed ? opd("ids", "rows") : opd("D"), "changes", opd("roles"), "changes", "changes", rule)),
    decl.ins("r2", I_.read("maps", "body", opd("D"))),
  ],
  outputs: [decl.out("s", I_T, opd("x", "survivors")), decl.out("again", H_T, opd("r2", "rows")), decl.out("first", H_T, opd("r0", "rows"))],
}));
const goK = (root: string, limits?: Limits, log: Call[] = []) => {
  const r = graphOf(root, []);
  return runProgramContext(r, [["D", value(qValue([mb, ma]))], ["roles", value(ROLES_V)]], ["first", "s", "again"], null,
    tableOf(labOf("withdraw"), log, { order: ["M", "A"] }), BIND, [], () => true, limits);
};

describe("known and computed reservations", () => {
  test("known seeds reserve in preflight: 7 stops before any callback, 9 stops in the correction when n is queued, 10 fits", () => {
    fits(goK(K(false), { keyColumns: 10 }));
    const log: Call[] = [];
    stops(() => goK(K(false), { keyColumns: 7 }, log));
    assert.deepEqual(log, []);
    const lab = labOf("withdraw");
    const log2: Call[] = [];
    stops(() => goK(K(false), { keyColumns: 9 }, log2));
    assert.deepEqual(log2, [...callsOf(lab, [8, 6]), ...callsOf(lab, [13, 16])]);
  });
  test("computed seeds reserve at the correction before its first pin: 5 lets r0 run and stops there", () => {
    fits(goK(K(true), { keyColumns: 10 }));
    const lab = labOf("withdraw");
    const log: Call[] = [];
    stops(() => goK(K(true), { keyColumns: 5 }, log));
    assert.deepEqual(log, callsOf(lab, [8, 6]));
  });
  test("a stop inside the correction precedes the later independent read", () => {
    fits(goK(K(false, ONE_RULE)));
    const log: Call[] = [];
    stops(() => goK(K(false, ONE_RULE), { steps: 30 }, log));
    assert.ok(log.length > 0);
  });
});

const ACT_RULE = ruleOf([[TEST0, "ignore"], [RX.bin("and", RX.param("act"), TEST1), "suppress"]], "dispute");
const FIX_PARAMS = [D_PARAM, ROLES_PARAM, decl.param("act", "value", "00")];
const FIX_SLOTS = [decl.slot("sources"), decl.slot("headers"), decl.slot("proofs")];
const FIX_PORTS = [["survivors", I_T], ["causes", CAUSES_T], ["decisions", DECISIONS_T]] as const;
const FIX = clean(program({
  params: FIX_PARAMS,
  slots: FIX_SLOTS,
  instructions: [decl.ins("fixed", correctOp(opd("D"), "sources", opd("roles"), "headers", "proofs", ACT_RULE))],
  outputs: FIX_PORTS.map(([l, t]) => decl.out(l, t, opd("fixed", l))),
}));
const TWO_CALLS = clean(program({
  params: [D_PARAM, ROLES_PARAM],
  slots: [decl.slot("changes")],
  imports: [imp("fix", sha(FIX), iface(FIX_PARAMS, FIX_SLOTS, FIX_PORTS.map(([l, t]) => port(l, t))))],
  instructions: [true, false].map((act, i) => decl.ins(`c${i}`, call("fix",
    [arg("D", "relation", opd("D")), arg("roles", "relation", opd("roles")), arg("act", "value", RX.bool(act))],
    [src("sources", "changes"), src("headers", "changes"), src("proofs", "changes")], ["survivors"]))),
  outputs: [decl.out("a", I_T, opd("c0", "survivors")), decl.out("b", I_T, opd("c1", "survivors"))],
}));

describe("one step allowance for the whole program", () => {
  const go = (limits?: Limits) =>
    runProgramContext(graphOf(TWO_CALLS, [FIX]), [["D", value(qValue([mb]))], ["roles", value(ROLES_V)]], ["a", "b"], null,
      tableOf(labOf("withdraw"), [], { order: ["M", "A"] }), [["changes", [0, 1]]], [], () => true, limits);
  test("two calls share the step budget", () => {
    fits(go());
    stops(() => go({ steps: 40 }));
  });
});

describe("a nested run from a correction callback", () => {
  test("each run keeps its own allowances", () => {
    const lab = labOf("restore");
    const q26 = lab.questions.get(26)!.q;
    const inner = lab.A.answers.get(q26)!;
    let nested: RunProgramResult | null = null;
    lab.A.answers.set(q26, () => {
      nested = runProgramContext(ONE(), argsOf(), ["verdicts"], null, tableOf(labOf("start"), []), bindOf(), [], (d: Decision) => (void d, true));
      return inner();
    });
    const outer = restore({ keyColumns: 28 }, [], lab);
    fits(outer);
    assert.ok(nested !== null && (nested as RunProgramResult).ok);
    assert.ok(outer.ok);
    assert.deepEqual(runResults(outer.run).map((x) => x.label), ["verdicts", "support"]);
  });
});
