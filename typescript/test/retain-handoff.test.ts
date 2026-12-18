// Slice 4.17 (docs/alg2/4-17-retain-replay.md), evidence 3: One at Withdraw byte for byte against
// the committed withdrawal file, replay §11 and the unchanged spans of §5, the 54 members of
// 16 §4 recovered from the success alone, the other five lab runs, Two at Withdraw as published,
// the three tool runs of Basis §12 and W of signed discovery §18. Every expected evaluation is
// derived before the run: the published member or digest where one exists, and otherwise by the
// hand encoder from the fixture's own stores: the roster each store lists for each asked q and the
// author proofs it holds for each pinned body. Every route is closed before inspection.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisBytes } from "../src/basis.ts";
import { inspectCoverage } from "../src/coverage.ts";
import { encodeRequest } from "../src/request.ts";
import { inspectResponse, rowEvidence } from "../src/response.ts";
import { rootBindingBytes, rootBindingSelection } from "../src/root.ts";
import { evaluationRevision, evaluationRevisions, replayItemBytes } from "../src/replay.ts";
import { replayRecordEntry, replayRecordEvaluation, replayRecordProof, replayRecordReplay, replayRecordRoot, type ReplayRecord } from "../src/retain.ts";
import { graphProgram, graphPrograms, programBytes } from "../src/program.ts";
import { publicationBytes, selectionGraph, selectionLinks, selectionPublication } from "../src/publication.ts";
import { ar, bs, clean, hex, sha, tx, unhex } from "./hand.ts";
import { choiceOf, selectionOf } from "./root-fixture.ts";
import { JONE, PIN, POLICY, ONE as ONE_BYTES, TWO as TWO_BYTES } from "./publication-fixture.ts";
import { ONE_PUB } from "./invocation-fixture.ts";
import { bindOf, labOf, tableOf as labTableOf, type Lab, type Snapshot } from "./handoff-fixture.ts";
import { BUDGET, G, REPORT } from "./threshold-fixture.ts";
import { value } from "./restrictions-helpers.ts";
import { CASE, CONNECT, bindOf as connectBind, coords, keyOfUse, at as askAt, I as incomingOf, usesOf } from "./connect-fixture.ts";
import { argsOf as looseArgs, labFor, LOOSE, looseUses, tableOf as looseTable } from "./loose-fixture.ts";
import type { Call } from "./policy-fixture.ts";
import { evaluationHex, fileMembers, FIVE, handoffFile, labFile, replayHex, WITHDRAW, withdrawalContext } from "./replay-fixture.ts";
import { checkRecord, expectedSpec, handRoot, retain, valueOf, type ColumnLike, type RetainInputs, type Use } from "./retain-fixture.ts";
import { againstRunner, produce } from "./produce-fixture.ts";

const site = (r: { ok: boolean; reason?: string; site?: unknown }) => (r.ok ? "ok" : `${r.reason} ${JSON.stringify(r.site)}`);

// ---------------------------------------------------------------------------------------------
// The expected uses of a run, from the fixture's own stores

type StoreLike = { readonly pins: Map<string, () => unknown>; readonly held: Map<string, () => unknown> };
type Roster = readonly { readonly issuer: Uint8Array; readonly pin: { readonly observer: Uint8Array; readonly observation: Uint8Array } }[];
type Held = { readonly bodies: readonly Uint8Array[]; readonly proofs: readonly Uint8Array[] };

/**
 * Each q asked of a store's pins in the run's callbacks, with the roster that store lists for it and
 * the author proofs it holds for each pinned observation and each receipt the observation names. The
 * callbacks only say which q a component was asked; the evidence comes from the fixture.
 */
function storeUses(log: readonly unknown[], stores: Readonly<Record<string, StoreLike>>): Use[] {
  const out: Use[] = [];
  for (const c of log as readonly Call[]) {
    if (c.kind !== "pins") continue;
    const s = stores[c.route]!;
    const roster = s.pins.get(c.arg)!() as Roster;
    const proofs: string[] = [];
    for (const r of roster) {
      const ref = hex(r.pin.observation);
      const o = s.held.get(ref)!() as Held;
      proofs.push(...o.proofs.map(hex));
      const body = hex(o.bodies[0]!);
      for (const [k, f] of s.held) {
        if (k === ref || !body.includes(k)) continue;
        proofs.push(...(f() as Held).proofs.map(hex));
      }
    }
    out.push({ name: c.route, q: c.arg, authorities: roster.map((r) => [hex(r.issuer), hex(r.pin.observer), hex(r.pin.observation)] as const), proofs });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// One and Two at each snapshot

const ONE = hex(ONE_BYTES);
const TWO = hex(TWO_BYTES);
const PUBLICATION_PROOF = hex(handoffFile("publication-proof.cbor"));
const ONE_CONTEXT = withdrawalContext(PUBLICATION_PROOF);
/** §11's terms line for Two, exactly, without a newline. */
const TWO_TERMS = "terms declares these three fields. At Time(0) reader T directly accepted the experiment report use in g, J as its roster issuer and exactly the edition in roster under rosterProof. Reader T chose O1 as the report, E by Ref as its budget and J as mapper. Reader T chose Two directly. roster is the roster body. rosterProof is the selected author proof.";
const TWO_CONTEXT = ar(
  ar("0e", ar(ar(tx("roster"), "03"), ar(tx("rosterProof"), "03"), ar(tx("terms"), "03"))),
  ar(
    ar(tx("application/cbor"), bs(hex(labFile("roster-1.cbor")))),
    ar(tx("application/cbor"), bs(hex(labFile("proof-1.cbor")))),
    ar(tx("text/plain"), bs(Buffer.from(TWO_TERMS, "ascii").toString("hex"))),
  ),
);
const ROOTS = {
  One: [461, "b8d1b6e7edc8b936e49c29302e7a00c622a76001afe8c3ad8f2d111ab266e05c"],
  Two: [425, "a927d1408be81a67b471b1b711671af83ca7e650c11cc38e6a5f7f2324aa033a"],
} as const;
const BASES: Record<"One" | "Two", Record<Snapshot, readonly [number, string]>> = {
  One: {
    start: [5806, "34844949d673415efa71b63d7ad77590c7ff104eb8c71eef649551537022f90c"],
    withdraw: [7480, "d66c6bf844da72f835527bc95cbf15ed9cebacb84142199be622d578108b20ca"],
    restore: [9244, "984b17c7c0fa4928c5b3bc9d1d2a8741ad4658e305517722471b528f1ec1ed81"],
  },
  Two: {
    start: [5770, "529981f643925590e8a03bc55662a201e5cd975475986db834c39b65b780e51d"],
    withdraw: [7196, "913e5a628fbcdca77b8ee34fa509cbffb367e445e5a57fa0e795997460de2c57"],
    restore: [9208, "8a28b96b6f3f8c2a96b9bf64042813e585c876c6877c15c42704ff8e429fdce9"],
  },
};
const REV: Record<Snapshot, { M: string; A: string }> = { start: { M: "01", A: "01" }, withdraw: { M: "02", A: "01" }, restore: { M: "02", A: "02" } };
const TWO_ELEVEN = {
  context: [892, "c89d8ad734e22d28d9f72262039255c2c80105f1f4447c089dfa931f90db2c79"],
  evaluation: [11634, "f212393f2f84af433d99f03d9054f7a29a8ab73f501d7cde3380db7066248f23"],
  replay: [98, "90bb631c77c279bf3780650447bc5c0dc96d631a795dd1ec20f7ccc2c501501d"],
} as const;

const labInputs = (name: "One" | "Two", lab: Lab): RetainInputs => ({
  selection: () => (name === "Two" ? selectionOf(TWO, [hex(POLICY)]) : selectionOf(ONE, [hex(POLICY)], [choiceOf([], JONE, PIN.ONE, ONE_PUB)])),
  args: () => [["report", value(REPORT)], ["budget", value(BUDGET)], ["g", value(G[1])]],
  answers: ["verdicts"], candidates: ["support"],
  table: (log) => labTableOf(lab, log as Call[]),
  assignments: bindOf(),
  context: () => valueOf(name === "One" ? ONE_CONTEXT : TWO_CONTEXT),
});
const stores = (lab: Lab) => ({ R: lab.R, E: lab.E, M: lab.M, A: lab.A });
/** The expected evaluation of a lab run, from its own callbacks and the lab's stores. */
const labSpec = (name: "One" | "Two", s: Snapshot, lab: Lab, log: readonly unknown[]) => expectedSpec({
  invocation: ROOTS[name][1],
  revisions: [["R", "01"], ["E", "01"], ["M", REV[s].M], ["A", REV[s].A]],
  context: name === "One" ? ONE_CONTEXT : TWO_CONTEXT,
  uses: storeUses(log, stores(lab)),
});

const member = (k: keyof typeof WITHDRAW) => hex(fileMembers(handoffFile("withdrawal.cbor"))[WITHDRAW[k].member]!.member);

describe("One at Withdraw: the committed file byte for byte", () => {
  test("members 0, 51, 52 and 53 reproduced; the hand derivation from the stores agrees with member 51", () => {
    for (const k of ["replay", "evaluation", "basis", "invocation"] as const) assert.deepEqual([unhex(member(k)).length, sha(member(k))], [WITHDRAW[k].octets, WITHDRAW[k].digest]);
    const lab = labOf("withdraw");
    const p = retain(labInputs("One", lab));
    // Derived from the stores before any inspection of the record.
    assert.equal(evaluationHex(labSpec("One", "withdraw", lab, p.log)), member("evaluation"));
    const rec = checkRecord(p, { evaluation: member("evaluation"), basis: BASES.One.withdraw, invocation: member("invocation") });
    assert.equal(hex(replayItemBytes(replayRecordReplay(rec))), member("replay"));
    assert.equal(hex(basisBytes(p.r.basis!)), member("basis"));
    // Four names though M sits in two slots; 21 entries, one authority each, 42 appearances, 42 distinct proofs.
    assert.deepEqual([p.meter.columns, p.meter.names, p.meter.entries, p.meter.authorities, p.meter.appearances, p.meter.proofs], [5, 4, 21, 21, 42, 42]);
    const ev = replayRecordEvaluation(rec);
    assert.deepEqual(Array.from({ length: evaluationRevisions(ev) }, (_, i) => evaluationRevision(ev, i)),
      [["A", "01"], ["E", "01"], ["M", "02"], ["R", "01"]].map(([name, r]) => ({ name, revision: unhex(r!) })));
  });

  test("the unchanged spans of §5: context, requests and the 42 proof contents", () => {
    const rec = retain(labInputs("One", labOf("withdraw"))).r.record!;
    const e = hex(replayItemBytes(replayRecordEvaluation(rec)));
    const ctx = clean(ONE_CONTEXT);
    assert.ok(e.includes(ctx));
    assert.deepEqual([ctx.length / 2, sha(ctx)], [FIVE.context.octets, FIVE.context.digest]);
    // The requests span starts right after the context and ends before the authentication list head 98 2a.
    const start = e.indexOf(ctx) + ctx.length;
    const end = e.lastIndexOf("982a");
    const requests = e.slice(start, end);
    assert.deepEqual([requests.length / 2, sha(requests)], [FIVE.requests.octets, FIVE.requests.digest]);
    const proofs = e.slice(end + 4).match(/.{338}/g)!.map((x) => { assert.equal(x.slice(0, 4), "58a7"); return x.slice(4); });
    assert.deepEqual([proofs.length, proofs.join("").length / 2, sha(proofs.join(""))], [42, FIVE.proofs.octets, FIVE.proofs.digest]);
  });
});

describe("§11: which receipt backs the archive miss?", () => {
  const files = () => fileMembers(handoffFile("withdrawal.cbor")).map((m) => hex(m.member));
  const ELEVEN = {
    q: [2103, "4b947c7d84b3b1dd7615b5117062402cd91ae9df0c4c01fdc225b36799f0fca2"],
    observations: [6072, "e374a0b0d87ec5ac628c60e615ca810b55a072bdfb595eeabe34fa1601b1dd5e"],
    receipts: [5253, "a7b178baf7f374f21f87d4f792d4531ded2b866b896c16e1f7f8b1fea63ab0d8"],
    responses: [5032, "2b9588b4738e9fb6410f09c635c6eead1f0f59e445d742953c6cf5b07d15b610"],
    rows: [2737, "5795550c2b80c3fae297befd9345ab08bcb08ee4126d51da58ba0369c3fd388a"],
    positions: [4, 28, 27, 3, 3, 28, 27, 28, 27, 28, 27, 3, 50, 50, 50, 50],
  } as const;

  test("requests 4 (A) and 12 (M): observation bodies 21 and 24, proofs 14 and 13; receipts 44 and 47, proofs 40 and 22", () => {
    const rec = retain(labInputs("One", labOf("withdraw"))).r.record!;
    const f = files();
    const row = (p: number) => {
      const { demand } = replayRecordEntry(rec, p);
      const iss = inspectCoverage(demand.coverage).issuers;
      assert.equal(iss.length, 1);
      const o = iss[0]!.observation;
      const z = iss[0]!.receipt!;
      // Each observation lists one member; each receipt names the same complete empty response at its own q.
      assert.deepEqual([o.proofs.length, z.proofs.length], [1, 1]);
      return [f.indexOf(hex(o.bytes)), replayRecordProof(rec, p, 0, "observation", 0), f.indexOf(hex(z.bytes)), replayRecordProof(rec, p, 0, "receipt", 0)];
    };
    assert.deepEqual(row(4), [21, 14, 44, 40]);
    assert.deepEqual(row(12), [24, 13, 47, 22]);
    // Both pins as §5 states them.
    for (const pin of FIVE.pins) {
      const { demand } = replayRecordEntry(rec, pin.request);
      assert.equal(hex(inspectCoverage(demand.coverage).issuers[0]!.observation.ref), pin.observation);
    }
    // The two misses: equal standalone responses, different questions and evidence.
    const resp = (p: number) => {
      const d = replayRecordEntry(rec, p).demand;
      assert.ok(d.mode === "strict");
      return hex(inspectResponse(d.response).bytes);
    };
    assert.equal(resp(4), resp(12));
    assert.notEqual(hex(encodeRequest(replayRecordEntry(rec, 4).demand.request)), hex(encodeRequest(replayRecordEntry(rec, 12).demand.request)));
  });

  test("the 21 entries in table order: five concatenations and the 16 row bodies at their file positions", () => {
    const rec = retain(labInputs("One", labOf("withdraw"))).r.record!;
    const f = files();
    const cat = { q: "", observations: "", receipts: "", responses: "", rows: "" };
    const positions: number[] = [];
    for (let p = 0; p < 21; p += 1) {
      const { demand } = replayRecordEntry(rec, p);
      assert.equal(demand.mode, "strict");
      if (demand.mode !== "strict") continue;
      cat.q += hex(encodeRequest(demand.request));
      for (const i of inspectCoverage(demand.coverage).issuers) {
        cat.observations += hex(i.observation.bytes);
        if (i.receipt !== null) cat.receipts += hex(i.receipt.bytes);
      }
      const r = inspectResponse(demand.response);
      cat.responses += hex(r.bytes);
      for (let k = 0; k < r.rows; k += 1) {
        const body = hex(rowEvidence(demand.response, k).body);
        cat.rows += body;
        positions.push(f.indexOf(body));
      }
    }
    for (const k of ["q", "observations", "receipts", "responses", "rows"] as const) assert.deepEqual([cat[k].length / 2, sha(cat[k])], ELEVEN[k], k);
    assert.deepEqual(positions, ELEVEN.positions);
    assert.equal(new Set(positions).size, 5);
  });

  test("the 54 members of 16 §4, recovered from the success alone by a test walk, equal the file's members as a set", () => {
    const p = retain(labInputs("One", labOf("withdraw")));
    const rec = p.r.record!;
    const walked = exportWalk(rec, p);
    const f = files();
    assert.equal(f.length, 54);
    assert.equal(walked.size, 54);
    assert.deepEqual([...walked].sort(), [...new Set(f)].sort());
    // 4 identity items, 2 programs, 1 publication, 5 evidence bodies and 42 coverage bodies.
  });

  test("withhold the sole receipt proof behind request 4 at acquisition: incomplete at instructions[24]; withholding a copy afterwards changes nothing", () => {
    const lab = labOf("withdraw");
    const ev = lab.evidence.get(17)!;
    lab.A.held.set(sha(ev.z), () => ({ bodies: [ev.z], proofs: [] }));
    const p = retain(labInputs("One", lab));
    assert.equal(site(p.r.outcome as never), `incomplete [["instructions",24]]`);
    assert.deepEqual([p.r.basis, p.r.links, p.r.record, p.meter.assemblies], [null, null, null, 0]);
    // After a complete run the reader keeps its own bytes whatever later happens to a delivered copy.
    const ok = labOf("withdraw");
    const q = retain(labInputs("One", ok));
    const before = hex(replayItemBytes(replayRecordEvaluation(q.r.record!)));
    const ev2 = ok.evidence.get(17)!;
    ok.A.held.set(sha(ev2.z), () => ({ bodies: [ev2.z], proofs: [] }));
    // A changed copy from inspection does not reach the record either.
    const copy = inspectCoverage(replayRecordEntry(q.r.record!, 4).demand.coverage).issuers[0]!.receipt!.proofs[0]!;
    copy.fill(0);
    assert.equal(hex(replayItemBytes(replayRecordEvaluation(q.r.record!))), before);
    assert.notEqual(hex(inspectCoverage(replayRecordEntry(q.r.record!, 4).demand.coverage).issuers[0]!.receipt!.proofs[0]!), hex(copy));
    assert.equal(before, member("evaluation"));
  });
});

/** The exact export of 16 §4 walked from the record alone: identity items, programs, publications, coverage bodies, row bodies. */
function exportWalk(rec: ReplayRecord, p: { r: { basis: unknown } }): Set<string> {
  const out = new Set<string>();
  const root = replayRecordRoot(rec);
  out.add(hex(replayItemBytes(replayRecordReplay(rec))));
  out.add(hex(replayItemBytes(replayRecordEvaluation(rec))));
  out.add(hex(basisBytes(p.r.basis as never)));
  out.add(hex(rootBindingBytes(root)));
  const sel = rootBindingSelection(root);
  const g = selectionGraph(sel);
  for (let i = 0; i < graphPrograms(g); i += 1) out.add(hex(programBytes(graphProgram(g, i))));
  for (let i = 0; i < selectionLinks(sel); i += 1) out.add(hex(publicationBytes(selectionPublication(sel, i))));
  for (let k = 0; ; k += 1) {
    let entry;
    try {
      entry = replayRecordEntry(rec, k);
    } catch (error) {
      assert.ok(error instanceof RangeError);
      break;
    }
    const { demand } = entry;
    for (const i of inspectCoverage(demand.coverage).issuers) {
      out.add(hex(i.observation.bytes));
      if (i.receipt !== null) out.add(hex(i.receipt.bytes));
    }
    if (demand.mode !== "strict") continue;
    const r = inspectResponse(demand.response);
    for (let j = 0; j < r.rows; j += 1) out.add(hex(rowEvidence(demand.response, j).body));
  }
  return out;
}

describe("the other five lab runs and Two at Withdraw as published", () => {
  test("Two's context and items by hand: 892 octets; the published evaluation and Replay", () => {
    assert.deepEqual([unhex(TWO_CONTEXT).length, sha(TWO_CONTEXT)], TWO_ELEVEN.context);
    const lab = labOf("withdraw");
    const p = retain(labInputs("Two", lab));
    const spec = labSpec("Two", "withdraw", lab, p.log);
    const h = evaluationHex(spec);
    assert.deepEqual([unhex(h).length, sha(h)], TWO_ELEVEN.evaluation);
    // One's revisions, requests and authentications exactly.
    const one = retain(labInputs("One", labOf("withdraw")));
    const oneSpec = labSpec("One", "withdraw", labOf("withdraw"), one.log);
    assert.deepEqual([spec.revisions, spec.requests, spec.authentications], [oneSpec.revisions, oneSpec.requests, oneSpec.authentications]);
    const rec = checkRecord(p, { evaluation: h, basis: BASES.Two.withdraw });
    assert.deepEqual([rootBindingBytes(replayRecordRoot(rec)).length, sha(hex(rootBindingBytes(replayRecordRoot(rec))))], ROOTS.Two);
    assert.equal(sha(hex(replayItemBytes(replayRecordReplay(rec)))), TWO_ELEVEN.replay[1]);
    assert.equal(hex(replayItemBytes(replayRecordReplay(rec))), replayHex(TWO_ELEVEN.evaluation[1], BASES.Two.withdraw[1]));
  });

  test("One and Two at Start, Withdraw and Restore: each evaluation by hand from the stores; the same run as 4.10", () => {
    for (const name of ["One", "Two"] as const) {
      for (const s of ["start", "withdraw", "restore"] as const) {
        const lab = labOf(s);
        const o = labInputs(name, lab);
        const p = retain(o);
        const rec = checkRecord(p, { evaluation: evaluationHex(labSpec(name, s, lab, p.log)), basis: BASES[name][s] });
        assert.deepEqual([rootBindingBytes(replayRecordRoot(rec)).length, sha(hex(rootBindingBytes(replayRecordRoot(rec))))], ROOTS[name], `${name} ${s}`);
        // The same decisions, callbacks, program work, entries and Basis as 4.10 under the same inputs.
        const q = produce({ ...o, level: "replay", table: (log) => labTableOf(labOf(s), log as Call[]) });
        assert.deepEqual(p.log, q.log);
        assert.deepEqual(p.seen, q.seen);
        assert.equal(JSON.stringify(p.meter.produce.root.program), JSON.stringify(q.meter.root.program));
        assert.equal(hex(basisBytes(p.r.basis!)), hex(basisBytes(q.r.basis!)));
        for (let pos = 0; pos < linkCount(p.r.links!); pos += 1) assert.equal(linkEntry(p.r.links!, pos), linkEntry(q.r.links!, pos));
        againstRunner({ ...o, level: "replay" }, { r: p.r as never, log: p.log, seen: p.seen, meter: p.meter.produce });
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------
// The tool runs of Basis §12

const TWELVE = {
  connect01: [6827, "3101311e6c12da2a21e8784b9e1a9765c12ac9dcd77eebe3fba20caea847950e"],
  connect05: [8505, "830dfa76a8f8cd0052c60ec53919ba5a8a73e05f5ba7f44686118ec8a9ed7df1"],
  loose01: [7319, "74f323b845e8a939c6f3d8e9caf06ebaa07b3dc0f55d216f56b5358c7cc71438"],
} as const;
/** The tool roots of invocations §7; Connect on 05 keeps Connect's identity. */
const TOOL_ROOTS = {
  connect01: "6bec089ca5870fda40e7b446922bcd7c60d2b507405c2b23703fd1e1a047545a",
  connect05: "6bec089ca5870fda40e7b446922bcd7c60d2b507405c2b23703fd1e1a047545a",
  loose01: "52ae1ec7459891bce7c0ff5eb039fbe6dbfc57116ad2fbe901ff68fc7b9f684f",
} as const;
function tool(which: "connect01" | "connect05" | "loose01", withhold: ReadonlySet<string> = new Set()) {
  const c = which === "connect05" ? CASE["05"] : CASE["01"];
  const lab = labFor(c, which === "loose01" ? looseUses(c) : usesOf(c), withhold);
  const o: RetainInputs = {
    selection: () => selectionOf(which === "loose01" ? LOOSE : CONNECT, []), args: looseArgs, answers: ["answer"], candidates: ["contributors"],
    table: (log) => looseTable(lab, log as Call[]), assignments: connectBind(),
  };
  return { o, lab, c };
}

describe("the three tool runs of Basis §12, authorized directly with empty context", () => {
  test("Connect at 01 and 05 and Loose at 01: each evaluation by hand from the stores; published roots and Bases", () => {
    for (const which of ["connect01", "connect05", "loose01"] as const) {
      const { o, lab, c } = tool(which);
      const p = retain(o);
      const spec = expectedSpec({
        invocation: TOOL_ROOTS[which], revisions: (["C", "E", "S"] as const).map((k) => [k, coords(c, k).revision] as const),
        uses: storeUses(p.log, { C: lab.C, E: lab.E, S: lab.S }),
      });
      const rec = checkRecord(p, { evaluation: evaluationHex(spec), basis: TWELVE[which] });
      assert.equal(sha(hex(rootBindingBytes(replayRecordRoot(rec)))), TOOL_ROOTS[which]);
    }
  });
  test("withhold either I(b) in Loose: incomplete at instructions[37]; nothing assembled", () => {
    const c = CASE["01"];
    for (const comp of ["E", "S"] as const) {
      const { o } = tool("loose01", new Set([keyOfUse(c, { site: 37, ask: askAt(comp, incomingOf("b")) })]));
      const p = retain(o);
      assert.equal(site(p.r.outcome as never), `incomplete [["instructions",37]]`);
      assert.deepEqual([p.r.record, p.meter.assemblies, p.meter.produce.bases], [null, 0, 0]);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// W of signed discovery §18: one source read behind two targets

import { bs as bsH, J as JK, tg } from "./hand.ts";
import { decl, opd, program } from "./policy-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { CAUSES_T, correctOp, DECISIONS_T, ROLES_T, RX, ruleOf, SEEDS_T } from "./handoff-fixture.ts";
import { a as A_W, dOf, f as F_W, lab as pointersLab, ROLES2, W } from "./shared-pointers-fixture.ts";
import { PX } from "./pointers-fixture.ts";
import { HEADER_T, rec } from "./hand.ts";
import { runCorrection, runShared } from "../src/program.ts";
import { correctionSources, inspectCorrection } from "../src/correct.ts";
import { sharedUses, sharedEntries } from "../src/shared.ts";
import { linkCount, linkEntry } from "../src/produce.ts";

// The §18 rule as program bytes, by hand from discovery §§14, 16 and 18 (as in ./pointers-handoff.test.ts).
const SH = "sourceHeader", SS = "sourceSigners", TH = "targetHeader", TS = "targetSigners";
const selW = (n: string) => RX.field(RX.row, n);
const T0_16 = RX.kase(selW(SH), RX.bool(true), "s", RX.kase(selW(TH), RX.bool(true), "t", RX.not(RX.bin("member", RX.field(RX.local("s"), "author"), selW(SS)))));
const T1_16 = RX.kase(selW(SH), RX.bool(false), "s", RX.kase(selW(TH), RX.bool(false), "t", PX.eq(RX.field(RX.local("s"), "author"), RX.field(RX.local("t"), "author"))));
const QQ = PX.eq(PX.pf("role"), PX.text("quotes"));
const TEST3 = PX.or(RX.bool(true), PX.matching(PX.and(QQ, RX.bin("member", PX.lit("07", bsH(JK)), PX.pairf(TS)))));
const OW = PX.eq(PX.pf("target"), PX.lit("0a", tg.occ(F_W, 0)));
const CxW = PX.eq(PX.pf("context"), PX.lit(ar("0b", "02"), ar(tx("c"))));
const XW = PX.eq(PX.extract(6, PX.pf("target")), PX.some(PX.pairf("target")));
const TEST0 = PX.and(PX.eq(selW("source"), PX.lit("06", bsH(A_W))), RX.not(PX.and(PX.pointer(OW), PX.matching(CxW))));
const TEST5 = PX.or(RX.bool(true), PX.pointer(XW));
const RULE18 = ruleOf([[TEST0, "ignore"], [PX.eq(RX.row, RX.param("expected")), "ignore"], [T0_16, "ignore"], [T1_16, "suppress"], [TEST3, "dispute"],
  [TEST5, "dispute"]], "dispute");
const PAIR15_T = rec(["source", "06"], [SH, ar("0b", HEADER_T)], [SS, ar("0d", "07")], ["target", "06"], [TH, ar("0b", HEADER_T)], [TS, ar("0d", "07")]);
const P18 = program({
  params: [decl.param("D", "relation", SEEDS_T), decl.param("expected", "value", PAIR15_T), decl.param("roles", "relation", ROLES_T)],
  slots: [decl.slot("u"), decl.slot("h"), decl.slot("p")],
  instructions: [decl.ins("fix", correctOp(opd("D"), "u", opd("roles"), "h", "p", RULE18))],
  outputs: [decl.out("survivors", SEEDS_T, opd("fix", "survivors")), decl.out("causes", CAUSES_T, opd("fix", "causes")),
    decl.out("decisions", DECISIONS_T, opd("fix", "decisions"))],
});

describe("W of signed discovery §18: a source read shared across targets", () => {
  test("by hand from the stores; the same decisions, callbacks, work, links and Basis as 4.10; read 2 behind c → a and c → b", () => {
    const run = () => {
      const L = pointersLab();
      const o: RetainInputs = {
        selection: () => selectionOf(P18, []), args: () => [["D", dOf(F_W)], ["expected", W], ["roles", ROLES2()]],
        answers: ["survivors"], candidates: ["causes", "decisions"], table: () => L.columns.map((c) => declared(c)),
        assignments: [["u", [0, 1]], ["h", [2, 0]], ["p", [1, 0]]],
      };
      return { L, o };
    };
    const { L, o } = run();
    const p = retain(o);
    L.armed.on = true;
    const columns = L.columns.map((c) => declared(c)) as unknown as ColumnLike[];
    const root = handRoot({ program: P18, args: [dOf(F_W), W, ROLES2()], outputs: [0], candidates: [1, 2], at: null, columns, slots: [[0, 1], [2, 0], [1, 0]] });
    const spec = expectedSpec({
      invocation: sha(root), revisions: columns.map((c, i) => [c.name, hex(L.columns[i]!.revision)] as const),
      uses: storeUses(L.log, L.stores),
    });
    const rec = checkRecord(p, { evaluation: evaluationHex(spec), invocation: root });
    // Against 4.10 on a fresh lab: the same callbacks, decisions, program work and Basis.
    const again = run();
    const q = produce({ ...again.o, level: "replay" });
    assert.deepEqual(L.log, again.L.log);
    assert.deepEqual(p.seen, q.seen);
    assert.equal(JSON.stringify(p.meter.produce.root.program), JSON.stringify(q.meter.root.program));
    assert.equal(hex(basisBytes(p.r.basis!)), hex(basisBytes(q.r.basis!)));
    // Every use of every entry reaches the same table position through the links of both producers.
    const shared = runShared(p.r.outcome.ok ? p.r.outcome.run : (assert.fail() as never));
    const sharedQ = runShared(q.r.outcome.ok ? q.r.outcome.run : (assert.fail() as never));
    assert.equal(sharedEntries(shared), sharedEntries(sharedQ));
    for (let pos = 0; pos < sharedEntries(shared); pos += 1) {
      assert.deepEqual(sharedUses(shared, linkEntry(p.r.links!, pos)), sharedUses(sharedQ, linkEntry(q.r.links!, pos)));
      assert.equal(replayRecordEntry(rec, pos).entry, linkEntry(p.r.links!, pos));
    }
    // Five pairs over four source reads: c → a and c → b share read 2, kept once in the table and the evaluation.
    const r = runCorrection(p.r.outcome.ok ? p.r.outcome.run : (assert.fail() as never), 0, 0);
    assert.ok(r.executed);
    assert.deepEqual([inspectCorrection(r.correction).pairs, correctionSources(r.correction)!.reads], [5, 4]);
    assert.deepEqual([p.meter.entries, p.meter.authorities, p.meter.appearances / 2], [sharedEntries(shared), sharedEntries(shared), sharedEntries(shared)]);
  });
});
