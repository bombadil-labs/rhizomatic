// Slice 4.27 (docs/alg2/4-27-loose.md), evidence 3 and 4: what Loose reused and what it added, each
// element of its answer followed to signed bodies on execution and again after transport, and the
// faults of Connect that stop the attempt before Loose starts.
//
// One tracer serves both sides. On execution it follows the run's own links, contributors, shared
// entries and correction. After transport it follows the calculation of the Basis decoded from the
// new export, verified from that file alone under the recipient's own statement of Loose's claim.
//
// Derivations (recorded for the isolated Rust export):
// - 39 collects values from the contributors of 38 in order m,b / m,e / n,s (observations §8): block
//   from 2, ship from 0 and 1. Connect at 01 has m,e / n,s: block from 1, ship from 0.
// - 38 keeps the rows of 35 whose source survives 37. 35 and 34 are one to one here. 33 joins the
//   others (32: b, e, s by source Ref) with the dictionary (25: m, n). Connect compares the value
//   pointer's role with the mapping's field: (1,0), (2,1). Loose does not: (0,0), (1,0), (2,1).
// - 32 keeps, of the two pointers of each filed Ref, the one that is not the filing. In typed order the
//   pointer without a context comes first (None before Some), so it is response row 0 of pointers(y).
// - The authored positions (two tools §1): b subject 0, verdict 1; e subject 0, status 1; s verdict 0,
//   subject 1; m filingRole 0, context 1, valueRole 2, destination 3, so m asks for status.
// - 27 in E answers b, r, e and in S answers s: the filings are rows 0, 2 and 0.
// - 37 reaches b, e, s in Ref order (b only in Loose), each asked in E then S; all six are empty.
// - Table positions of these entries follow from the hand table (./fork-loose-fixture.ts).

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { type BasisItem, basisRequest, basisRequests, projectBasis } from "../src/basis.ts";
import {
  calculateBasis, calculationContributors, calculationCorrection, calculationIncomingUse, calculationInstruction, calculationUse, calculationVertex,
} from "../src/calculation.ts";
import { correctionDemand, correctionStanding, correctionVisit } from "../src/correct.ts";
import { inspectCoverage } from "../src/coverage.ts";
import { decodeEvidence } from "../src/evidence.ts";
import { encodeFile } from "../src/file.ts";
import { checkBasisInputs } from "../src/inputs.ts";
import { compareObservations } from "../src/observation.ts";
import { linkPosition } from "../src/produce.ts";
import { checkProgram, programInstruction, runCorrection, runInstanceInstruction, runShared, runStepInstruction, type ProgramRun } from "../src/program.ts";
import { verifyProof } from "../src/proof.ts";
import { selectionGraph } from "../src/publication.ts";
import { evaluationAuthentication, evaluationAuthentications, evaluationRequest, type ReplayItem } from "../src/replay.ts";
import { encodeRequest } from "../src/request.ts";
import { rowEvidence } from "../src/response.ts";
import { resultBytes } from "../src/result.ts";
import { type ReplayRecord, replayRecordBasis, replayRecordEntry, replayRecordEvaluation } from "../src/retain.ts";
import { sharedEntry, sharedEntryFields } from "../src/shared.ts";
import { inspectStanding } from "../src/standing.ts";
import { contributorsAt } from "../src/strict.ts";
import { encodeValue, encodeValuePair, inspectValue, type OperationRun, type SummaryRun, type Value, type ValueInput } from "../src/value.ts";
import { Lookups, rowRefs } from "../trials/handoff/check.ts";
import { bindOf, CASE, CONNECT, F, labOf, type Use } from "./connect-fixture.ts";
import { membersOf } from "./export-fixture.ts";
import {
  argsOf, BODIES, choices, claimOf, connectRun, deliver, EXTRA, EMPTY_RESPONSE, extraMembers, extraUse, FILES, handTable, hex, J, K, LOOSE, NAME_OF, pinRows, proofsOf,
  positionIn, REFS, sha, TOOLS, unhex, walkOf, type Which,
} from "./fork-loose-fixture.ts";
import { type Fork, forkOffline, ForkWork } from "./fork-loose-recipient.ts";
import { tableOf } from "./loose-fixture.ts";
import type { Call } from "./policy-fixture.ts";
import { followLinks, questionParts, retain } from "./retain-fixture.ts";
import { exportWith } from "./reuse-fixture.ts";
import { itemsOf, receive, type Received, ReuseWork, type Verified, verifyReceived } from "./reuse-recipient.ts";
import { selectionOf } from "./root-fixture.ts";

const BOTH: readonly Which[] = ["connect", "loose"];
const fileOf = (record: ReplayRecord): Uint8Array => {
  const r = exportWith(record).r;
  if (!r.ok) throw new Error("unavailable");
  return r.bytes;
};
const once = <X>(make: () => X) => { let x: X | undefined; return () => (x ??= make()); };

/** The whole trial: Connect run and exported, Loose from it and the two inputs, both files verified alone. */
const trial = once(() => {
  const sender = connectRun();
  const connect = fileOf(sender.record);
  const fork = forkOffline(deliver(connect), choices());
  assert.equal(fork.stage, "success", fork.reason);
  const loose = fileOf(fork.record!);
  const r = receive("loose", loose, new ReuseWork(), 65_536);
  assert.ok(r.ok);
  const own = verifyReceived(r.received, claimOf("loose"), new ReuseWork());
  assert.equal(own.stage, "verified", own.reason);
  const again = verifyReceived(fork.prior!.verified!.received, claimOf("connect"), new ReuseWork());
  assert.ok(sender.r.outcome.ok && fork.run!.result.outcome.ok);
  return {
    files: { connect, loose }, records: { connect: sender.record, loose: fork.record! }, again,
    runs: { connect: sender.r.outcome.run, loose: fork.run!.result.outcome.run }, links: { connect: sender.r.links!, loose: fork.run!.result.links! },
    verified: { connect: fork.prior!.verified!, loose: own.verified! },
  };
});

// ---------------------------------------------------------------------------------------------
// Two sides, one tracer

/** One supporting response row: its table entry, the row there, and the position of the key that asked. */
interface Hit { readonly entry: number; readonly row: number; readonly key: number }
interface Side {
  readonly program: Uint8Array;
  readonly basis: BasisItem;
  value(k: number): Value;
  operation(k: number): OperationRun;
  summary(k: number): SummaryRun;
  hits(k: number, row: number): Hit[];
  /** The Refs a correction reached in order, each with its incoming entries in component order. */
  reached(k: number): { readonly ref: string; readonly standing: boolean; readonly entries: number[] }[];
}

/** The reads and corrections in step order (two tools §2). */
const STEPS = [3, 5, 6, 11, 12, 27, 30, 37];
function executed(program: Uint8Array, run: ProgramRun, record: ReplayRecord, links: Parameters<typeof linkPosition>[0]): Side {
  const basis = replayRecordBasis(record);
  const shared = runShared(run);
  const op = (k: number) => {
    const x = runInstanceInstruction(run, 0, k);
    assert.ok(x.executed);
    return x;
  };
  /** The table position of one demand, its request compared with the Basis entry there. */
  const place = (k: number, kind: "read" | "incoming", demand: number) => {
    assert.equal(runStepInstruction(run, STEPS.indexOf(k)), k);
    const e = sharedEntry(shared, STEPS.indexOf(k), kind, demand);
    const f = sharedEntryFields(shared, e);
    const p = linkPosition(links, e);
    const b = basisRequest(basis, p);
    const { index, key } = questionParts(hex(encodeRequest(f.request)));
    assert.deepEqual([b.name, b.index, hex(encodeValuePair(b.key).bytes)], [f.name, index, key]);
    return p;
  };
  return {
    program, basis, value: (k) => op(k).value!, operation: (k) => op(k).operation!, summary: (k) => op(k).summary!,
    hits: (k, row) => {
      const slots = STEPS.indexOf(k) >= STEPS.indexOf(27) ? 2 : 1;
      return contributorsAt(op(k).read!, row).map((c) => ({ entry: place(k, "read", c.demand), row: c.row, key: Math.floor(c.demand / slots) }));
    },
    reached: (k) => {
      const c = runCorrection(run, 0, k);
      assert.ok(c.executed);
      const s = inspectStanding(correctionStanding(c.correction));
      const stands = new Set(refsIn(s.survivors));
      const slots = k === 37 ? 2 : 1;
      return Array.from({ length: s.targets }, (_, v) => {
        const ref = hex(correctionVisit(c.correction, v));
        return { ref, standing: stands.has(ref), entries: Array.from({ length: slots }, (_, m) => place(k, "incoming", correctionDemand(c.correction, v, 0, m).demand)) };
      });
    },
  };
}
function transported(v: Verified): Side {
  const i = checkBasisInputs(v.items.basis, selectionGraph(v.selection));
  assert.ok(i.ok);
  const r = calculateBasis(i.inputs);
  assert.ok(r.ok);
  const calc = r.calculation;
  const op = (k: number) => {
    const x = calculationInstruction(calc, 0, k);
    assert.ok(x.executed);
    return x;
  };
  const pin = v.received.index.lookup(v.choice.pins[0]!, new Lookups());
  return {
    program: pin[0]!.bytes, basis: v.items.basis, value: (k) => (op(k) as { value: Value }).value, operation: (k) => (op(k) as unknown as { run: OperationRun }).run, summary: (k) => (op(k) as unknown as { run: SummaryRun }).run,
    hits: (k, row) => {
      const x = op(k);
      assert.ok(x.operation === "read");
      return calculationContributors(calc, x.read, row).map((c) => {
        const u = calculationUse(calc, c.use);
        assert.equal(u.read, x.read);
        return { entry: u.entry, row: c.row, key: u.key };
      });
    },
    reached: (k) => {
      const x = op(k);
      assert.ok(x.operation === "correct");
      const { correction } = x;
      return Array.from({ length: calculationCorrection(calc, correction).reached }, (_, n) => {
        const y = calculationVertex(calc, correction, n);
        assert.ok(y.visited && y.seed);
        return { ref: hex(y.ref), standing: y.standing, entries: Array.from({ length: y.uses }, (_, u) => calculationIncomingUse(calc, y.first + u).entry) };
      });
    },
  };
}

/** A field of row r of a relation, by names in record order. */
const at = (v: Value, r: number, ...path: string[]): ValueInput => {
  let x = (inspectValue(v).value as ValueInput[])[r]!;
  for (const name of path) x = (x as unknown as [string, ValueInput][]).find(([n]) => n === name)![1];
  return x;
};
const text = (x: ValueInput) => (x as unknown as { value: string }).value;
const letter = (x: ValueInput) => NAME_OF[hex((x as unknown as { address: Uint8Array }).address)]!;
const integer = (x: ValueInput) => Number((x as unknown as { numerator: bigint }).numerator);
/** Every Ref held anywhere in a relation of single-Ref rows. */
const refsIn = (v: Value): string[] => (inspectValue(v).value as unknown[]).map((r) => {
  let x = r;
  while (Array.isArray(x)) x = (x[0] as [string, unknown])[1];
  return hex((x as { address: Uint8Array }).address);
});

/** The operand rows behind row `row` of instruction k by its own links; a read, correction, values or summary ends a path. */
function back(s: Side, k: number, row: number): [k: number, row: number][] {
  const checked = checkProgram(s.program);
  assert.ok(checked.ok);
  const f = programInstruction(checked.plan, k);
  if (["read", "correct", "values", "summarize"].includes(f.operation)) return [];
  const run = s.operation(k);
  const links = run.links();
  const step: [number, number][] = [];
  switch (links.kind) {
    case "where": step.push([0, links.kept[row]!]); break;
    case "project": for (const r of links.contributors[row]!) step.push([0, r]); break;
    case "match": {
      const left = links.kept[row]!;
      const g = links.groups[left];
      step.push([0, left]);
      if (g !== null && g !== undefined) for (const r of run.group(g)) step.push([1, r]);
      break;
    }
    case "join": step.push([0, links.pairs[row]![0]], [1, links.pairs[row]![1]]); break;
    case "expand": step.push([0, links.sources[row]![0]]); break;
    default: throw new Error(`unexpected ${links.kind}`);
  }
  return step.map(([i, r]) => {
    const o = f.operands[i]!;
    assert.ok(o.kind === "instruction");
    return [o.instruction, r];
  });
}
/** Every row of read `read` behind row `row` of instruction k, ascending. */
function behind(s: Side, k: number, row: number, read: number): number[] {
  const out = new Set<number>();
  const seen = new Set<string>();
  const todo: [number, number][] = [[k, row]];
  for (let x = todo.pop(); x !== undefined; x = todo.pop()) {
    if (seen.has(x.join())) continue;
    seen.add(x.join());
    if (x[0] === read) out.add(x[1]);
    else todo.push(...back(s, ...x));
  }
  return [...out].sort((a, b) => a - b);
}
const one = <X>(xs: readonly X[]): X => {
  assert.equal(xs.length, 1);
  return xs[0]!;
};

/** One contributor of an answer element, from 38 down to the responses and up to its own correction. */
function follow(s: Side, contributor: number) {
  const step = (k: number, row: number, to: number) => one(back(s, k, row).filter(([x]) => x === to))[1];
  const v38 = s.value(38);
  const mapping = letter(at(v38, contributor, "mapping"));
  const source = letter(at(v38, contributor, "source"));
  const r35 = step(38, contributor, 35);
  const survivor = step(38, contributor, 37);
  const target = s.reached(37).filter((x) => x.standing)[survivor]!;
  assert.equal(NAME_OF[target.ref], source, "the survivor is the contributor's own source");
  const r33 = step(34, step(35, r35, 34), 33);
  const pair = [step(33, r33, 32), step(33, r33, 25)] as const;
  const r31 = step(32, pair[0], 31);
  const value = step(31, r31, 30);
  const filing = step(28, step(31, r31, 28), 27);
  const [v30, v27, v25] = [s.value(30), s.value(27), s.value(25)];
  assert.deepEqual([letter(at(v30, value, "value", "ref")), letter(at(v27, filing, "value", "ref")), letter(at(v25, pair[1], "mapping"))], [source, source, mapping]);
  const hit = ({ entry, row }: Hit) => [entry, row] as const;
  // The mapping's own body and proof, through the key that asked for its pointers.
  const pointers = behind(s, 25, pair[1], 12).map((r) => one(s.hits(12, r)));
  const key = one([...new Set(pointers.map((h) => h.key))]);
  const seed = s.reached(11).filter((x) => x.standing).findIndex((x) => NAME_OF[x.ref] === mapping);
  assert.equal(key, seed);
  // Every mapping stands here, so the same position indexes the verified Refs of 10.
  const proof = one(behind(s, 10, seed, 6));
  return {
    mapping, source, pair,
    value: { at: integer(at(v30, value, "value", "position")), role: text(at(v30, value, "value", "role")), text: text(at(v30, value, "value", "target")), hit: hit(one(s.hits(30, value))) },
    filing: { at: integer(at(v27, filing, "value", "position")), role: text(at(v27, filing, "value", "role")), hit: hit(one(s.hits(27, filing))) },
    asks: text(at(v25, pair[1], "field")),
    corrections: target.entries,
    pointers: [...new Set(pointers.map((h) => h.entry))], pointerRows: pointers.map((h) => h.row).sort(),
    body: hit(one(s.hits(5, one(behind(s, 10, seed, 5))))), proof: hit(one(s.hits(6, proof))), proofRow: at(s.value(6), proof, "value"),
  };
}
type Followed = ReturnType<typeof follow>;
/** The hand expectation of one followed contributor, at table positions of its own table. */
function expected(w: Which, mapping: "m" | "n", source: "b" | "e" | "s", pair: readonly [number, number]): Omit<Followed, "proofRow"> {
  const t = handTable(w);
  const tool = source === "s" ? "S" : "E";
  const p = (u: Use) => positionIn(t, u);
  const [value, filing] = { b: [1, 0], e: [1, 0], s: [0, 1] }[source] as [number, number];
  return {
    mapping, source, pair,
    value: { at: value, role: source === "e" ? "status" : "verdict", text: source === "s" ? "block" : "ship", hit: [p({ site: 30, ask: { comp: tool, ...F("pointers", source) } }), 0] },
    filing: { at: filing, role: "subject", hit: [t.findIndex((x) => x.comp === tool && x.use.site === 27), source === "e" ? 2 : 0] },
    asks: mapping === "m" ? "status" : "verdict",
    corrections: TOOLS.map((c) => p({ site: 37, ask: { ...extraUse(c).ask, target: extraUse(c).ask.target!.replace(REFS.b!, REFS[source]!) } })),
    pointers: [p({ site: 12, ask: { comp: "C", ...F("pointers", mapping) } })], pointerRows: [0, 1, 2, 3],
    body: [p({ site: 5, ask: { comp: "C", ...F("body", mapping) } }), 0], proof: [p({ site: 6, ask: { comp: "C", ...F("proof", mapping) } }), 0],
  };
}
/** The file position of a digest in a received file. */
const located = (r: Received, ref: Uint8Array) => one(r.index.lookup(ref, new Lookups())).at[0]!.position;
/** What one entry rests on, from the evaluation and Basis of a received file. */
function support(v: Verified, entry: number) {
  const e = basisRequest(v.items.basis, entry);
  assert.ok(e.response.form === "rows");
  const a = one(evaluationRequest(v.items.evaluation, entry).authorities);
  const body = one(v.received.index.lookup(a.observation, new Lookups())).bytes;
  const d = decodeEvidence(body);
  assert.ok(d.ok && d.kind === "observation");
  const receipt = one(d.observation.members);
  return {
    issuer: hex(a.issuer), observer: hex(a.observer), observation: located(v.received, a.observation), receipt: located(v.received, receipt),
    rows: rowRefs(e.response.rows).map((r) => located(v.received, r)), proofs: [a.observation, receipt].map((r) => proofAt(v.items.evaluation, r)),
  };
}
function proofAt(evaluation: ReplayItem, ref: Uint8Array): number {
  const all = Array.from({ length: evaluationAuthentications(evaluation) }, (_, i) => evaluationAuthentication(evaluation, i));
  return one(all.flatMap((x, i) => (hex(x.ref) === hex(ref) ? [i] : [])));
}

// ---------------------------------------------------------------------------------------------

describe("evidence 3: what was reused and what was added", () => {
  test("all 21 reused entries byte for byte: component, binding, q, response, authority, coverage bodies and proofs", () => {
    const { verified, records } = trial();
    const [from, to] = [verified.connect, verified.loose];
    assert.equal(basisRequests(from.items.basis), 21);
    const added = TOOLS.map((t) => positionIn(handTable("loose"), extraUse(t)));
    const kept = handTable("loose").map((_, p) => p).filter((p) => !added.includes(p));
    assert.deepEqual([added, kept.length], [[10, 17], 21]);
    const whole = (v: Verified, record: ReplayRecord, p: number) => {
      const b = basisRequest(v.items.basis, p);
      const e = evaluationRequest(v.items.evaluation, p);
      assert.ok(b.response.form === "rows");
      const { demand } = replayRecordEntry(record, p);
      const cover = one(inspectCoverage(demand.coverage).issuers);
      const s = support(v, p);
      const members = membersOf(trial().files[v === from ? "connect" : "loose"]);
      const column = v.choice.columns.find((c) => c.name === b.name)!;
      return {
        name: b.name, index: b.index, key: hex(encodeValuePair(b.key).bytes), q: hex(encodeRequest(demand.request)), strict: e.strict, response: hex(encodeValue(b.response.rows).bytes),
        binding: [column.source, column.revision, column.boundary, column.trust.authority, column.trust.choice].map(hex),
        authority: e.authorities.map((a) => [a.issuer, a.observer, a.observation].map(hex)),
        observation: hex(members[s.observation]!), receipt: hex(members[s.receipt]!), rows: s.rows.map((r) => hex(members[r]!)),
        accepted: [cover.observation, cover.receipt!].map((x) => [hex(x.bytes), x.proofs.map(hex)]), proofs: s.proofs.map((a) => hex(evaluationAuthentication(v.items.evaluation, a).proof)),
      };
    };
    kept.forEach((p, i) => {
      const x = whole(from, records.connect, i);
      assert.deepEqual(whole(to, records.loose, p), x, `Loose ${p} is Connect ${i}`);
      const h = handTable("connect")[i]!;
      assert.deepEqual([x.name, x.q, x.response, x.observation, x.receipt, x.proofs], [h.comp, h.q, h.resp, hex(h.ev.o), hex(h.ev.z), [hex(h.ev.po), hex(h.ev.pz)]]);
      assert.deepEqual(x.accepted, [[x.observation, [x.proofs[0]]], [x.receipt, [x.proofs[1]]]]);
    });
  });

  test("the two added entries at 10 and 17: I(b) in E and S, both empty Sets, resting on observations 19 and 22, receipts 44 and 47, proofs 11, 35 and 9, 23", () => {
    const { verified: { loose }, records } = trial();
    for (const [tool, p, observation, receipt, proofs] of [["E", 10, 19, 44, [11, 35]], ["S", 17, 22, 47, [9, 23]]] as const) {
      const e = basisRequest(loose.items.basis, p);
      assert.ok(e.response.form === "rows");
      assert.deepEqual([e.name, e.index, (inspectValue(e.response.rows).value as unknown[]).length, sha(encodeValue(e.response.rows).bytes)], [tool, "incoming", 0, EMPTY_RESPONSE[1]]);
      assert.equal(sha(encodeRequest(replayRecordEntry(records.loose, p).demand.request)), EXTRA[tool].q);
      assert.deepEqual(support(loose, p), { issuer: K, observer: J, observation, receipt, rows: [], proofs });
      const [, po, pz, o, z] = extraMembers(tool).map(hex);
      const members = membersOf(trial().files.loose);
      assert.deepEqual([observation, receipt].map((m) => hex(members[m]!)), [o, z]);
      assert.deepEqual(proofs.map((a) => hex(evaluationAuthentication(loose.items.evaluation, a).proof)), [po, pz]);
    }
  });

  test("24 response rows and every file link on each side: on execution from the retained uses, after transport from the received file", () => {
    const { records, files, verified } = trial();
    for (const w of BOTH) {
      const walk = walkOf(w);
      const proofs = proofsOf(w);
      const hand = handTable(w).map((e, p) => ({ ...walk[p]!, proofs: [e.ev.po, e.ev.pz].map((x) => proofs.indexOf(hex(x))) }));
      const place = new Map(membersOf(files[w]).map((m, i) => [sha(m), i] as const));
      const occurrences = followLinks(records[w]);
      const local = hand.map((_, p) => {
        const { demand } = replayRecordEntry(records[w], p);
        assert.ok(demand.mode === "strict");
        const cover = one(inspectCoverage(demand.coverage).issuers);
        return {
          observation: place.get(hex(cover.observation.ref)), receipt: place.get(hex(cover.receipt!.ref)),
          rows: hand[p]!.rows.map((_, r) => place.get(hex(rowEvidence(demand.response, r).ref))),
          proofs: (["observation", "receipt"] as const).map((role) => occurrences.findIndex((x) => x.some((y) => y.request === p && y.role === role))),
        };
      });
      assert.deepEqual(local, hand, `${w} on execution`);
      const received = hand.map((_, p) => {
        const { issuer, observer, ...rest } = support(verified[w], p);
        assert.deepEqual([issuer, observer], [K, J]);
        return rest;
      });
      assert.deepEqual(received, hand, `${w} after transport`);
      assert.equal(hand.reduce((n, e) => n + e.rows.length, 0), 24);
      assert.equal(evaluationAuthentications(replayRecordEvaluation(records[w])), 2 * hand.length);
    }
  });
});

describe("evidence 3: block and each ship, from the answer to signed bodies, on execution and after transport", () => {
  const sides = once(() => {
    const t = trial();
    const program = { connect: unhex(CONNECT), loose: unhex(LOOSE) };
    return BOTH.flatMap((w) => [
      [w, "on execution", executed(program[w], t.runs[w], t.records[w], t.links[w])] as const,
      [w, "after transport", transported(t.verified[w])] as const,
    ]);
  });
  const plain = ({ proofRow: _p, ...x }: Followed) => x;

  test("33: rows b, e, s meet m, n; Connect pairs (1,0), (2,1) and Loose adds (0,0)", () => {
    for (const [w, when, s] of sides()) {
      const links = s.operation(33).links();
      assert.ok(links.kind === "join");
      assert.deepEqual(links.pairs, w === "loose" ? [[0, 0], [1, 0], [2, 1]] : [[1, 0], [2, 1]], `${w} ${when}`);
      const kept = [0, 1, 2].map((r) => letter(at(s.value(32), r, "right", "value", "ref")));
      assert.deepEqual([kept, [0, 1].map((r) => letter(at(s.value(25), r, "mapping")))], [["b", "e", "s"], ["m", "n"]], `${w} ${when}`);
    }
  });

  test("block comes from n with s; ship from m with e and, in Loose alone, first from m with b; every step at its hand position", () => {
    for (const [w, when, s] of sides()) {
      const sum = s.summary(39);
      const element = (e: number) => text((at(s.value(39), 0, "values") as unknown as ValueInput[])[e]!);
      assert.deepEqual([element(0), element(1), integer(at(s.value(39), 0, "count"))], ["block", "ship", w === "loose" ? 3 : 2]);
      const block = [...sum.producers(0, 0, 0)];
      const ship = [...sum.producers(0, 0, 1)];
      assert.deepEqual([block, ship], w === "loose" ? [[2], [0, 1]] : [[1], [0]], `${w} ${when}`);
      const ships = w === "loose" ? [expected(w, "m", "b", [0, 0]), expected(w, "m", "e", [1, 0])] : [expected(w, "m", "e", [1, 0])];
      assert.deepEqual([...ship, ...block].map((c) => plain(follow(s, c))), [...ships, expected(w, "n", "s", [2, 1])], `${w} ${when}`);
    }
  });

  test("b through m: subject at 0 and verdict at 1 while m asks for status; the signed coverage of each response; I(b) at 10 and 17", () => {
    const { verified: { loose } } = trial();
    for (const [w, when, s] of sides()) {
      if (w !== "loose") continue;
      const f = follow(s, 0);
      assert.deepEqual([f.source, f.filing.at, f.filing.role, f.value.at, f.value.role, f.value.text, f.mapping, f.asks], ["b", 0, "subject", 1, "verdict", "ship", "m", "status"], when);
      assert.deepEqual(f.corrections, [10, 17], when);
      const members = membersOf(trial().files.loose);
      for (const [entry, row, body] of [[...f.value.hit, 51], [...f.filing.hit, 51], [...f.body, 26], [...f.proof, 26], [f.corrections[0]!, null, null], [f.corrections[1]!, null, null]] as const) {
        const x = support(loose, entry!);
        if (row !== null) assert.equal(x.rows[row!], body);
        for (const [m, a, signer] of [[x.observation, x.proofs[0]!, J], [x.receipt, x.proofs[1]!, K]] as const) {
          const v = verifyProof(members[m]!, evaluationAuthentication(loose.items.evaluation, a).proof);
          assert.ok(v.ok);
          assert.equal(hex(v.signer), signer, `${when}: entry ${entry}`);
        }
      }
    }
  });

  test("m's own proof comes through C and is J's; no tool record has an author proof, asked, supplied or implied by K's receipt", () => {
    const { verified } = trial();
    for (const [w, when, s] of sides()) {
      for (const c of w === "loose" ? [0, 1, 2] : [0, 1]) {
        const { mapping, proofRow } = follow(s, c);
        const fields = Object.fromEntries(proofRow as unknown as [string, { kind: string }][]) as Record<string, { kind: string }>;
        const proof = Object.values(fields).map((x) => (x as unknown as { value?: unknown; bytes?: unknown; octets?: unknown })).flatMap((x) => Object.values(x)).filter((x): x is Uint8Array => x instanceof Uint8Array && x.length === 167);
        const v = verifyProof(BODIES[mapping]!, one(proof));
        assert.ok(v.ok);
        assert.equal(hex(v.signer), J, `${w} ${when}: ${mapping}`);
      }
    }
    for (const w of BOTH) {
      const { items } = verified[w];
      const proofs = Array.from({ length: basisRequests(items.basis) }, (_, p) => basisRequest(items.basis, p)).filter((e) => e.index === "proof");
      assert.deepEqual(proofs.map((e) => e.name), ["C", "C"], "only the catalog was asked for proofs");
      const signed = new Set(Array.from({ length: evaluationAuthentications(items.evaluation) }, (_, a) => hex(evaluationAuthentication(items.evaluation, a).ref)));
      for (const y of ["b", "e", "r", "s", "m", "n"]) assert.ok(!signed.has(REFS[y]!), `${w}: ${y} has no authentication entry`);
    }
  });

  test("the original Connect claim is verified again, unchanged", () => {
    const { again, verified, files } = trial();
    assert.deepEqual([again.stage, again.answers.length], ["verified", 21]);
    assert.equal(hex(again.verified!.replay), FILES.connect.items[5]![1]);
    assert.equal(hex(verified.connect.received.digest), sha(files.connect));
  });

  test("control, apart from the fork: Connect at 05 has Loose's Answer and count, but its second ship is e through p", () => {
    const c = CASE["05"];
    const p = retain({
      selection: () => selectionOf(CONNECT, []), args: argsOf, answers: ["answer"], candidates: ["contributors"], table: (log) => tableOf(labOf(c), log as Call[]), assignments: bindOf(),
    });
    assert.ok(p.r.outcome.ok && p.r.record !== null);
    const s = executed(unhex(CONNECT), p.r.outcome.run, p.r.record, p.r.links!);
    const [, , loose] = sides().find(([w, when]) => w === "loose" && when === "on execution")!;
    const names = (x: Side) => [...x.summary(39).producers(0, 0, 1), ...x.summary(39).producers(0, 0, 0)].map((r) => { const f = follow(x, r); return [f.mapping, f.source, f.value.role, f.asks]; });
    assert.deepEqual(names(s), [["m", "e", "status", "status"], ["p", "e", "status", "status"], ["n", "s", "verdict", "verdict"]]);
    assert.deepEqual(names(loose), [["m", "b", "verdict", "status"], ["m", "e", "status", "status"], ["n", "s", "verdict", "verdict"]]);
    assert.deepEqual(encodeValue(s.value(39)).bytes, encodeValue(loose.value(39)).bytes);
    const [a, b] = [p.r.basis!, replayRecordBasis(trial().records.loose)];
    assert.deepEqual(resultBytes(projectBasis(a, "answer")), resultBytes(projectBasis(b, "answer")));
    assert.notDeepEqual(resultBytes(projectBasis(a, "candidates")), resultBytes(projectBasis(b, "candidates")));
    const observed = forkOffline(deliver(trial().files.connect), choices()).run!.result.outcome;
    assert.ok(observed.ok);
    assert.equal(compareObservations(p.r.outcome.observation, observed.observation, "answer"), "equal");
    assert.equal(compareObservations(p.r.outcome.observation, observed.observation, "candidates"), "different");
  });
});

describe("evidence 4: Connect must verify before Loose starts", () => {
  /** Stopped at the check of Connect: no route, no callback, no permission consulted. */
  function stopped(f: Fork, work: ForkWork, stage: string, reason: RegExp) {
    assert.deepEqual([f.stage, f.prior!.stage, f.run, f.record], ["verification", stage, null, null]);
    assert.match(f.reason, reason);
    assert.deepEqual([work.callbacks, work.permissions, work.grantIndexes], [{ pins: 0, answer: 0, lookup: 0 }, 0, 0]);
  }
  const attempt = (connect: Uint8Array, x: Parameters<typeof choices>[0] = {}) => {
    const work = new ForkWork();
    return { fork: forkOffline(deliver(connect), choices(x), work), work };
  };

  test("b removed and the file reframed: its pointers and the reported answer are still there, but Connect does not verify", () => {
    const members = membersOf(trial().files.connect);
    assert.equal(sha(members[47]!), REFS.b);
    const cut = encodeFile(members.filter((_, i) => i !== 47)).bytes;
    const { fork, work } = attempt(cut);
    stopped(fork, work, "verification", /missing/);
    assert.deepEqual(fork.prior!.absent, [REFS.b]);
    const received = fork.arrivals.get("connect")!.received!;
    const items = itemsOf(received, unhex(FILES.connect.items[5]![1]), new Lookups());
    assert.ok(typeof items !== "string");
    const pointers = basisRequest(items.basis, positionIn(handTable("connect"), { site: 30, ask: { comp: "E", ...F("pointers", "b") } }));
    assert.ok(pointers.response.form === "rows");
    assert.deepEqual(rowRefs(pointers.response.rows).map(hex), [REFS.b, REFS.b], "both of b's pointers");
    assert.equal(sha(resultBytes(projectBasis(items.basis, "answer"))), FILES.connect.items[0]![1], "the reported answer");
    assert.equal(attempt(trial().files.connect).fork.stage, "success", "the uncut file");
  });

  test("a wrong expected Replay digest: Loose's own, or another member's", () => {
    for (const [digest, reason] of [[FILES.loose.items[5]![1], /lacks the replay/], [FILES.connect.items[3]![1], /is not a replay/]] as const) {
      const { fork, work } = attempt(trial().files.connect, { claim: { replay: unhex(digest) } });
      stopped(fork, work, "items", reason);
    }
  });

  test("only the recipient's pin for Connect entry 10, E at I(e), changed", () => {
    const e = handTable("connect")[10]!;
    assert.deepEqual([e.comp, e.use.site, e.use.ask.target], ["E", 37, extraUse("E").ask.target!.replace(REFS.b!, REFS.e!)]);
    const rows = pinRows("connect").map(([n, q, o]) => [n, q, n === "E" && q === e.q ? EXTRA.E.observation : o] as [string, string, string]);
    assert.equal(rows.filter((x, i) => x[2] !== pinRows("connect")[i]![2]).length, 1);
    const { fork, work } = attempt(trial().files.connect, { claim: { pinTable: claimOf("connect", rows).pinTable } });
    stopped(fork, work, "verification", /reproduce|missing/);
  });
});
