// Slice 4.11 (docs/alg2/4-11-basis-inputs.md), evidence 2: the controls of vectors/alg2/basis.md
// §§1–5, the produced successes of §§9–12 and every change of §16. Published items are rebuilt by
// the hand encoder of ./basis-fixture.ts and checked against their lengths and digests first. Each
// produced item comes from the 4.10 producer on signed deliveries; after production every route is
// armed to fail, and the recovered declarations and bindings are compared with that very run.
//
// The opening questions of the brief.
// Why can a recipient spot an omitted limit before testing any rows, while an omitted archive
//   answer escapes this check? Gate's kept demands f, and f's predicate mentions limit in an arm,
//   so the static rule of 09 §5 and 14 §1 requires argument 2 from the program text alone
//   (./inputs-grids.test.ts). Whether One asks A's incoming negates at n depends on the rows the
//   correction reaches at 24; the table never says which keys were asked. Removing entry 4 leaves
//   every supplied entry well-formed and matched, so only the calculation finds the gap (below).
// How can changing one restriction make the same name D refer to two sources? In Window the check
//   slot at 2/1 is mapped from maps before its own narrowing. With maps restricted to (M) its
//   position 0 is M; without that restriction position 0 is A. The same narrowing then gives D
//   A's source while changes gives D M's, and one name cannot carry two sources
//   (./inputs-grids.test.ts, "remove just maps").
// Which changes to a proof row can a recipient reject without reading a signature? A changed row
//   Ref, or an attached key that differs from the entry's key: both break the row's own match.
//   Changed Bytes, a one-octet Proof or another signer still match their Ref (below, §16).

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisRequest, basisRequests, projectBasis } from "../src/basis.ts";
import {
  inputsArgument, inputsBasis, inputsComponent, inputsEntry, inputsField, inputsGraph, inputsInstance, inputsInstances, inputsMember,
  inputsPublication, inputsSlot, InputsWork, type BasisInputs,
} from "../src/inputs.ts";
import {
  programCounts, programOutput, runBinding, runInstance, runInstanceAt, runInstanceDeclared, runInstanceInstruction, runInstances, type ProgramGraph,
  type ProgramRun,
} from "../src/program.ts";
import { selectionGraph } from "../src/publication.ts";
import { resultBytes } from "../src/result.ts";
import {
  A_REF, BODY_T, DIRECT_PROGRAM, DIRECT_SPEC, E_DIGEST, EMPTY_RECORD, entry, F_SPEC, inspectedSpec, J, K, KEEP_TRUE, MEMBER_52, O_ONE,
  P_SPEC, pair, PK_SPEC, PUBLISHED, R_T, rebuild, S_K_SPEC, S_SPEC, withdrawalMember, Z_COMP, AA_COMP, type BasisSpec, type Component4,
} from "./basis-fixture.ts";
import { A_SPEC as BODY_A, ar, bs, clean, header, hex, o1, O1_PROOF, refKey, sha, tx, unhex } from "./hand.ts";
import { described, fresh, item, verdict } from "./inputs-fixture.ts";
import { graphOf, lazyValue, value } from "./restrictions-helpers.ts";
import { choiceOf, col, FILTER, FILTER_PIN, K_FILTER, K_FILTER_REF, pairValue, RELAY, RELAY_LABELS, selectionOf, E_PARENT } from "./root-fixture.ts";
import { R_ARG } from "./invocation-fixture.ts";
import { checkItem, produce, R_PROGRAM, runOf, type Inputs } from "./produce-fixture.ts";
import { P as P_BYTES, JONE, PIN, POLICY, ONE as ONE_BYTES, TWO as TWO_BYTES } from "./publication-fixture.ts";
import { ONE_PUB } from "./invocation-fixture.ts";
import { bindOf, labOf, SNAPSHOTS, tableOf as labTableOf, type Snapshot } from "./handoff-fixture.ts";
import { BUDGET, G, REPORT } from "./threshold-fixture.ts";
import { CASE, CONNECT, bindOf as connectBind, usesOf } from "./connect-fixture.ts";
import { argsOf as looseArgs, labFor, LOOSE, looseUses, tableOf as looseTable } from "./loose-fixture.ts";
import { arm, catalogStore, cases, ctxColumn, directSelection, ECHO16, KEYS, LABELS, PAIR, SCAN, type PairCase } from "./entered-fixture.ts";
import type { Call } from "./policy-fixture.ts";
import { decl, OK_T, opd, program } from "./policy-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";

// ---------------------------------------------------------------------------------------------
// Comparing a description with the run that produced the item

/** Whether instruction k of a run instance executed (a call or a correction answers by throwing RangeError). */
function executed(run: ProgramRun, x: number, k: number): boolean {
  try {
    return runInstanceInstruction(run, x, k).executed;
  } catch (e) {
    if (e instanceof RangeError) return true;
    throw e;
  }
}
/** Every demanded instance, its requested outputs, marks and effective slots against the producing run. */
function againstRun(i: BasisInputs, run: ProgramRun): void {
  assert.equal(inputsInstances(i), runInstances(run), "one demanded instance per entered instance");
  for (let x = 0; x < inputsInstances(i); x += 1) {
    const mine = inputsInstance(i, x);
    const id = runInstanceAt(run, mine.path);
    const theirs = runInstance(run, id);
    assert.deepEqual(mine.requested.map((o) => programOutput(theirs.plan, o).name), theirs.requested, `requested at ${mine.path}`);
    const n = programCounts(theirs.plan).instructions;
    for (let k = 0; k < n; k += 1) assert.equal(mine.marked.includes(k), executed(run, id, k), `instruction ${k} at ${mine.path}`);
    const declared = runInstanceDeclared(run, id);
    for (let j = 0; j < mine.slots; j += 1) {
      const b = runBinding(run, declared, j);
      const slot = inputsSlot(i, x, j);
      const names = Array.from({ length: slot.length }, (_, p) => inputsComponent(i, inputsMember(i, x, j, p).component).name);
      const parents = Array.from({ length: slot.length }, (_, p) => inputsMember(i, x, j, p).parent);
      assert.deepEqual(names, b.names, `slot ${j} at ${mine.path}`);
      assert.deepEqual(parents, b.parents ?? parents.map(() => -1));
      assert.equal(slot.caller, b.mapping === null ? -1 : b.mapping.caller);
      assert.equal(slot.restriction >= 0, b.restriction !== null);
    }
  }
}
/**
 * Produce, then check with every route armed: the description, its agreement with the run and its
 * arguments. The check takes no table, so no route is reachable; the log of the run proves it.
 */
function producedAndChecked(o: Inputs, graph: ProgramGraph, octets: number | null = null, digest: string | null = null) {
  const p = produce(o);
  const b = checkItem(p.r, octets, digest);
  const calls = p.log.length;
  const i = described(b, graph);
  assert.equal(p.log.length, calls, "no route after production");
  againstRun(i, runOf(p.r));
  const spec = inspectedSpec(b);
  assert.deepEqual(spec.args.map((_, k) => inputsArgument(i, k)), spec.args.map(([ord]) => Number(ord)));
  return { b, i, run: runOf(p.r) };
}

// ---------------------------------------------------------------------------------------------
// §§1–5 by hand

const P_GRAPH = lazyValue(() => graphOf(hex(P_BYTES), []));
const R_GRAPH = lazyValue(() => graphOf(R_PROGRAM, []));
const DIRECT_GRAPH = lazyValue(() => graphOf(DIRECT_PROGRAM, []));
const HIT = pair(BODY_T, ar(ar(refKey(A_REF), header(A_REF, BODY_A))));
const HIT_SPEC: BasisSpec = { ...S_SPEC, requests: [entry({ issuers: [[K, true]], response: HIT })], outputs: O_ONE };

describe("§§1–5: published controls by hand", () => {
  test("both P items pass and recover both input rows from parameter 0; the publication at [] lands on the root", () => {
    for (const [s, octets, digest] of [[P_SPEC, PUBLISHED.p.octets, PUBLISHED.p.digest], [PK_SPEC, PUBLISHED.pk.octets, PUBLISHED.pk.digest]] as const) {
      const h = item(s);
      assert.deepEqual([unhex(h).length, sha(h)], [octets, digest]);
      const i = described(h, P_GRAPH());
      assert.deepEqual([inputsArgument(i, 0), inputsField(i, "outputs", 0), inputsInstance(i, 0).parameters], [0, 0, [0]]);
      if (s === PK_SPEC) assert.equal(inputsPublication(i, 0), 0);
      assert.equal(sha(hex(Buffer.from(resultBytes(projectBasis(inputsBasis(i), "answer"))))), "036b51430082be1757b8602f586b59548664d6f29872bb53435387c9b017aa49");
      assert.equal(inputsGraph(i), P_GRAPH());
    }
  });
  test("S, K alone and the covered hit pass; the hit's Header of generation 3 passes too", () => {
    assert.deepEqual([sha(item(S_SPEC)), sha(item(S_K_SPEC))], [PUBLISHED.s.digest, "b7697eb15453406b3dcbda7b348794470e386273ed9d25497b45f9812348606d"]);
    for (const s of [S_SPEC, S_K_SPEC]) assert.equal(verdict(item(s), R_GRAPH()), "pass");
    const hit = item(HIT_SPEC);
    assert.deepEqual([unhex(hit).length, sha(hit)], [462, "062022e75b272295da0855fc2ad59269c2bddf32ca2b8b784f4fec6312af2701"]);
    const i = described(hit, R_GRAPH());
    assert.deepEqual([inputsEntry(i, 0), inputsComponent(i, 0).name], [0, "L"]);
    const gen3 = item({ ...HIT_SPEC, requests: [entry({ issuers: [[K, true]], response: pair(BODY_T, ar(ar(refKey(A_REF), header(A_REF, BODY_A, { generation: ar("03", "01") })))) })] });
    assert.deepEqual([unhex(gen3).length, sha(gen3)], [462, "47baf2189a6a75f418a01bacc6aaedb0de77558187cceaa32cf8079aacebab83"]);
    assert.equal(verdict(gen3, R_GRAPH()), "pass");
  });
  test("F fails: its one row does not answer the request; the direct export passes with r and fails without it", () => {
    assert.equal(sha(item(F_SPEC)), "5856b757b49e0953893cfac0021c58ffac352eb14ae2a0c21dbffa91fc1f07d3");
    const m = new InputsWork();
    assert.equal(verdict(item(F_SPEC), R_GRAPH(), m), "fail");
    assert.deepEqual([m.entries, m.rows, m.negatives], [1, 1, 1]);
    assert.equal(sha(item(DIRECT_SPEC)), PUBLISHED.direct.digest);
    const direct = described(item(DIRECT_SPEC), DIRECT_GRAPH());
    assert.deepEqual(inputsInstance(direct, 0).parameters, [0]);
    const none = item({ ...DIRECT_SPEC, args: [] });
    assert.deepEqual([unhex(none).length, sha(none)], [100, "bd89dd6d00e25def6a1915589a64d4c017c659dc39c6b234ce628746334e441b"]);
    assert.equal(verdict(none, DIRECT_GRAPH()), "fail");
  });
  test("§4: removing the entry, changing o or withholding proofs passes; V's commitment in S and a second name without a slot fail", () => {
    assert.equal(verdict(item({ ...S_SPEC, requests: [] }), R_GRAPH()), "pass");
    assert.equal(verdict(item({ ...S_SPEC, outputs: O_ONE }), R_GRAPH()), "pass");
    assert.equal(verdict(item({ ...S_SPEC, requests: [entry({ response: bs(E_DIGEST) })] }), R_GRAPH()), "fail");
    assert.equal(verdict(item({ ...S_SPEC, requests: [entry(), entry({ name: "M" })] }), R_GRAPH()), "fail");
    // The same item with no receipt proof anywhere: nothing here reads evidence.
    assert.equal(verdict(item(S_SPEC), R_GRAPH()), "pass");
  });
  test("§3: slot order z, aa with table order aa, z; a second root slot at equal coordinates is a separate name", () => {
    const twoNames = item({ ...S_SPEC, slots: [[Z_COMP, AA_COMP]], requests: [entry({ name: "aa" }), entry({ name: "z" })] });
    const i = described(twoNames, R_GRAPH());
    assert.deepEqual([0, 1].map((e) => inputsComponent(i, inputsEntry(i, e)).name), ["aa", "z"]);
    assert.deepEqual([0, 1].map((p) => inputsComponent(i, inputsMember(i, 0, 0, p).component).name), ["z", "aa"]);
  });
  test("§3: E restricted at [0] passes with both root components; a parent that exports r directly may not restrict its unused call", () => {
    const comps: Component4[] = [["A", "53", "01", []], ["B", "53", "02", []]];
    const base: BasisSpec = {
      ...P_SPEC, pin: sha(E_PARENT), args: [[0, R_ARG]], slots: [comps], restrictions: [[[0], 0, [[1]]]],
      outputs: KEEP_TRUE, candidates: EMPTY_RECORD,
    };
    const graph = graphOf(E_PARENT, [FILTER]);
    const i = described(item(base), graph);
    assert.deepEqual([inputsInstances(i), inputsSlot(i, 1, 0), inputsMember(i, 1, 0, 0)], [2, { length: 1, caller: 0, restriction: 0 }, { component: 1, parent: 1 }]);
    const DIRECT_PARENT = clean(program({
      params: [decl.param("r", "relation", OK_T)], slots: [decl.slot("s")],
      imports: [imp("p", sha(FILTER), iface([decl.param("r", "relation", OK_T)], [decl.slot("s")], [port("keep", OK_T)]))],
      instructions: [decl.ins("c", call("p", [arg("r", "relation", opd("r"))], [src("s", "s")], ["keep"]))],
      outputs: [decl.out("keep", OK_T, opd("r"))],
    }));
    const g2 = graphOf(DIRECT_PARENT, [FILTER]);
    const unused = { ...base, pin: sha(DIRECT_PARENT), outputs: pair(ar("0e", ar(ar(tx("keep"), R_T))), ar(ar(ar("f4"), ar("f5")))) };
    assert.equal(verdict(item(unused), g2), "fail");
    assert.equal(verdict(item({ ...unused, restrictions: [] }), g2), "pass");
  });
});

// ---------------------------------------------------------------------------------------------
// §§9–12: every produced success passes, against the run that produced it

const quiet = (spec: Parameters<typeof col>[0]) => {
  const never = () => {
    throw new Error(`a route of ${spec.name} was called`);
  };
  return { ...col(spec), pins: never, lookup: never, answer: never };
};
const RELAY_SEL = () => selectionOf(RELAY, [FILTER], [choiceOf([0n], K_FILTER, FILTER_PIN, K_FILTER_REF)]);
const relayInputs = (digits: readonly number[], level: "basis" | "replay", batch: boolean, z: boolean, position: 0 | 1): Inputs => ({
  selection: RELAY_SEL,
  args: () => [["z", pairValue(`8200${z ? "f5" : "f4"}`)], ["r", pairValue(R_ARG)]],
  answers: digits.flatMap((d, k) => (d === 1 ? [RELAY_LABELS[k]!] : [])),
  candidates: digits.flatMap((d, k) => (d === 2 ? [RELAY_LABELS[k]!] : [])),
  level, batch, clock: 0n,
  table: () => [
    quiet({ name: "A", source: "53", revision: "11", boundary: "01", choice: "07" }),
    quiet({ name: "B", source: "53", revision: "11", boundary: "02", choice: "07" }),
    quiet({ name: "C", source: "53", revision: "11", boundary: "03", cutoffs: [[1, -1n, false]], choice: "07" }),
  ],
  assignments: [["s", [0, [1, 0]]]], restrictions: [[[1], 0, [[position, 2]]]],
});
const pairInputs = (k: PairCase): Inputs => {
  const a = arm();
  return {
    selection: () => directSelection(PAIR, [SCAN, ECHO16]), args: () => [["keys", KEYS()]], answers: k.sel.map((i) => LABELS[i]!),
    level: k.level as "basis" | "replay",
    table: (log) => [ctxColumn("C", k.c, catalogStore("C", k.c), log as never, a), ctxColumn("D", k.d, catalogStore("D", k.d), log as never, a)],
    assignments: [["a", [0]], ["b", [k.bind === "CD" ? 1 : 0]]],
  };
};
const lab = (name: "One" | "Two", snap: Snapshot): Inputs => ({
  selection: () => (name === "Two" ? selectionOf(hex(TWO_BYTES), [hex(POLICY)]) : selectionOf(hex(ONE_BYTES), [hex(POLICY)], [choiceOf([], JONE, PIN.ONE, ONE_PUB)])),
  args: () => [["report", value(REPORT)], ["budget", value(BUDGET)], ["g", value(G[1])]],
  answers: ["verdicts"], candidates: ["support"], level: "replay",
  table: (log) => labTableOf(labOf(snap), log as Call[]),
  assignments: bindOf(),
});
const tool = (which: "connect01" | "connect05" | "loose01", withhold: ReadonlySet<string> = new Set()): Inputs => {
  const c = which === "connect05" ? CASE["05"] : CASE["01"];
  const root = which === "loose01" ? LOOSE : CONNECT;
  const uses = () => (which === "loose01" ? looseUses(c) : usesOf(c));
  return {
    selection: () => selectionOf(root, []), args: looseArgs, answers: ["answer"], candidates: ["contributors"], level: "replay",
    table: (log) => looseTable(labFor(c, uses(), withhold), log as Call[]), assignments: connectBind(),
  };
};

describe("§§9–12: every produced success passes and agrees with its run", () => {
  test("Relay: all 800 successes of the grid", () => {
    const graph = selectionGraph(RELAY_SEL());
    let n = 0;
    for (let x = 0; x < 81; x += 1) {
      const d = [Math.floor(x / 27) % 3, Math.floor(x / 9) % 3, Math.floor(x / 3) % 3, x % 3];
      if (!d.includes(1)) continue;
      for (const level of ["basis", "replay"] as const) for (const batch of [false, true]) for (const z of [false, true]) for (const position of [0, 1] as const) {
        const p = produce(relayInputs(d, level, batch, z, position));
        if (!p.r.outcome.ok) continue;
        const i = described(p.r.basis!, graph);
        againstRun(i, runOf(p.r));
        n += 1;
      }
    }
    assert.equal(n, 800);
  });
  test("Pair: all 68 successes at Basis and Replay", () => {
    let n = 0;
    for (const k of cases()) {
      if (k.level !== "basis" && k.level !== "replay") continue;
      const p = produce(pairInputs(k));
      if (!p.r.outcome.ok) continue;
      const graph = selectionGraph(directSelection(PAIR, [SCAN, ECHO16]));
      againstRun(described(p.r.basis!, graph), runOf(p.r));
      n += 1;
    }
    assert.equal(n, 68);
  });
  test("the six lab items and the three tool items; One at Withdraw is member 52", () => {
    const ELEVEN: Record<string, readonly [number, string]> = {
      "One start": [5806, "34844949d673415efa71b63d7ad77590c7ff104eb8c71eef649551537022f90c"],
      "One withdraw": [7480, "d66c6bf844da72f835527bc95cbf15ed9cebacb84142199be622d578108b20ca"],
      "One restore": [9244, "984b17c7c0fa4928c5b3bc9d1d2a8741ad4658e305517722471b528f1ec1ed81"],
      "Two start": [5770, "529981f643925590e8a03bc55662a201e5cd975475986db834c39b65b780e51d"],
      "Two withdraw": [7196, "913e5a628fbcdca77b8ee34fa509cbffb367e445e5a57fa0e795997460de2c57"],
      "Two restore": [9208, "8a28b96b6f3f8c2a96b9bf64042813e585c876c6877c15c42704ff8e429fdce9"],
    };
    for (const name of ["One", "Two"] as const) for (const snap of SNAPSHOTS) {
      const o = lab(name, snap);
      const { i } = producedAndChecked(o, selectionGraph(o.selection()), ...ELEVEN[`${name} ${snap}`]!);
      // The policy call at 1 is demanded; One's publication at [] lands on the root.
      assert.deepEqual(inputsInstance(i, 0).children.map(([k]) => k), [1]);
      if (name === "One") assert.equal(inputsPublication(i, 0), 0);
    }
    const TOOLS: Record<string, readonly [number, string]> = {
      connect01: [6827, "3101311e6c12da2a21e8784b9e1a9765c12ac9dcd77eebe3fba20caea847950e"],
      connect05: [8505, "830dfa76a8f8cd0052c60ec53919ba5a8a73e05f5ba7f44686118ec8a9ed7df1"],
      loose01: [7319, "74f323b845e8a939c6f3d8e9caf06ebaa07b3dc0f55d216f56b5358c7cc71438"],
    };
    for (const which of ["connect01", "connect05", "loose01"] as const) {
      const o = tool(which);
      producedAndChecked(o, selectionGraph(o.selection()), ...TOOLS[which]!);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// §16: which change needs the calculation?

const MEMBER = () => withdrawalMember(52);
const ONE_GRAPH = lazyValue(() => graphOf(hex(ONE_BYTES), [hex(POLICY)]));
const SIXTEEN = {
  ff20: [7313, "4f67efee0144b812ac00553df2a8e76b0fe1af30dad053e9143fc60de88c5170"],
  ref20: [7480, "46283a8d48ea67fe126e6d54f89a9bfac6f10679fefbe093ea7ae2f76bfee38b"],
  role10: [7480, "f229ce1af0b20b86a5f2aa791351fdea2d2b0b438d20631b94e2893d2eb9a9ca"],
  context10: [7481, "cb085c67905f9cf19938d34e92eb1dab95efca43ed6ce6d67a304cb58b9456e2"],
  signer20: [7480, "4912e2ff54d2374753bc88ff7c5b76996bc2674ed03423141974415c8f22a967"],
  remove4: [7279, "24741c7646620f66047b9dcd74a14811bb81afa91e3ed2ef08780bef8844f78f"],
  digest4: [7428, "e6c95d1b32913abc112f1d1fed43ce118dfca9f9bce2011ade9af4a810851772"],
  flip20: [7480, "ad4799d131f45351246b320ebf3884e035bfcad8e198982f9321df8e9f957cc9"],
} as const;
/** Replace exactly one occurrence, the last, of `from` inside `s`. */
function replaceLast(s: string, from: string, to: string): string {
  const at = s.lastIndexOf(from);
  assert.ok(at >= 0 && at % 2 === 0, "the field occurs");
  return s.slice(0, at) + to + s.slice(at + from.length);
}
function sixteen(): Record<keyof typeof SIXTEEN | "original", string> {
  const spec = inspectedSpec(fresh(hex(MEMBER())));
  const rq = spec.requests;
  const at = (i: number, response: string): BasisSpec => ({ ...spec, requests: rq.map((q, k) => (k === i ? { ...q, response } : q)) });
  const r20 = rq[20]!.response;
  const r10 = rq[10]!.response;
  assert.equal(rq[20]!.index, "proof");
  assert.deepEqual([rq[10]!.name, rq[10]!.index], ["M", "incoming"]);
  const flipped = O1_PROOF.slice(0, -2) + (parseInt(O1_PROOF.slice(-2), 16) ^ 1).toString(16).padStart(2, "0");
  return {
    original: item(spec),
    ff20: item(at(20, r20.replace(bs(O1_PROOF), bs("ff")))),
    flip20: item(at(20, r20.replace(bs(O1_PROOF), bs(flipped)))),
    ref20: item(at(20, replaceLast(r20, bs(o1) + bs(K), bs("00".repeat(32)) + bs(K)))),
    signer20: item(at(20, replaceLast(r20, bs(o1) + bs(K), bs(o1) + bs(J)))),
    role10: item(at(10, replaceLast(r10, tx("negates"), tx("Negates")))),
    // The Pointer's context is its first field, None (80) right after its five-field head.
    context10: item(at(10, replaceLast(r10, "8580", "8581" + tx("")))),
    remove4: item({ ...spec, requests: rq.filter((_, k) => k !== 4) }),
    digest4: item(at(4, bs("a102b480c0a226f29e03a4350af35a8be3ff1ed988e098a9b9ea3b3f3082b768"))),
  };
}

describe("§16 member 52 under One and its pinned import", () => {
  test("every edit by hand to its published length and digest; each decodes afresh with unchanged projections", () => {
    const e = sixteen();
    assert.deepEqual([unhex(e.original).length, sha(e.original)], [MEMBER_52.octets, MEMBER_52.digest]);
    const project = (h: string) => ["candidates", "answer"].map((l) => hex(Buffer.from(resultBytes(projectBasis(fresh(h), l as "answer")))));
    const original = project(e.original);
    for (const k of Object.keys(SIXTEEN) as (keyof typeof SIXTEEN)[]) {
      assert.deepEqual([unhex(e[k]).length, sha(e[k])], SIXTEEN[k], k);
      assert.deepEqual(project(e[k]), original, k);
    }
  });
  test("the prerequisites: the original, a removed entry 4, the proof bit, one octet ff, a context of Some(\"\") and another signer pass; the digest alone, a zero Ref and a changed role fail", () => {
    const e = sixteen();
    const want: Record<string, "pass" | "fail"> = {
      original: "pass", remove4: "pass", digest4: "fail", flip20: "pass", ff20: "pass", ref20: "fail", role10: "fail", context10: "pass", signer20: "pass",
    };
    for (const [k, v] of Object.entries(want)) assert.equal(verdict(e[k as keyof typeof e], ONE_GRAPH()), v, k);
    // The same root arguments, outputs, slots and the demanded policy call at 1 survive each passing change.
    const i = described(e.remove4, ONE_GRAPH());
    assert.deepEqual([inputsInstance(i, 0).children.map(([k]) => k), basisRequests(inputsBasis(i))], [[1], 20]);
  });
  test("Loose at 01: dropping either I(b) still passes; only following instruction 37 exposes the gap", () => {
    const p = produce(tool("loose01"));
    const b = checkItem(p.r, 7319, "74f323b845e8a939c6f3d8e9caf06ebaa07b3dc0f55d216f56b5358c7cc71438");
    const spec = inspectedSpec(b);
    const graph = graphOf(LOOSE, []);
    for (const drop of [10, 17]) {
      assert.deepEqual([basisRequest(b, drop).index, rebuild(b) === item(spec)], ["incoming", true]);
      assert.equal(verdict(item({ ...spec, requests: spec.requests.filter((_, k) => k !== drop) }), graph), "pass", `drop ${drop}`);
    }
  });
});

