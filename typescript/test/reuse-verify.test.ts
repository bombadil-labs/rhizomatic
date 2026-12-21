// Slice 4.25 (docs/alg2/4-25-reuse-evidence.md), evidences 2 and 3: each generated export verified
// offline by the recipient of ./reuse-recipient.ts from that file alone and T's independent choices
// (./reuse-fixture.ts choiceOf), then traced from outputs to the members; then single removals,
// recipient controls, an extra f in Wide and files §7's negative control of an idle restriction.
//
// Sources of the expectations (derivations recorded for the later Rust export):
// - The answer callback asks once per first strict use, in execution order: files §7's Deliveries.
// - The member of each coverage body and row body: the §7 stream read with the hand model's table
//   (walkOf: four items, the programs, then per entry its observation, its receipt and, when strict,
//   one body per row).
// - Survey's four orders (files §7, replay §55): table 0–11; first probe 0 6 1 7 2 8 3 9 4 10 5 11
//   (scan's probe, then detail's in key then slot order); first strict delivery 0 6 1 7 2 8 4 10 5 11;
//   file order of the observations, from the stream.
// - Removals (files §7): f at Survey 19, L's observation of pointers(f) at 8, R's receipt of its
//   unavailability at 22, Ready at 3. Wide plus Survey's f body: verified, another file.
// - The negative control (files §7): Basis 1,639 octets at a9d800fc…, Replay 5ecdee69…, file 7,688
//   at 5de7e82a…; the evaluation compares equal (2,086 octets), the Basis differs in length.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisField, basisFields, basisRequest, basisRestriction, decodeBasis, projectBasis } from "../src/basis.ts";
import {
  calculateBasis, calculationField, calculationContributors, calculationProbeUse, calculationRead, calculationReads, calculationUse, calculationUseKind, calculationUses,
} from "../src/calculation.ts";
import { decodeEvidence } from "../src/evidence.ts";
import { encodeFile } from "../src/file.ts";
import { checkBasisInputs, inputsChild, InputsWork } from "../src/inputs.ts";
import { linkPosition } from "../src/produce.ts";
import { runCandidate, runInstanceInstruction, runResult, runShared, runStepInstance, runStepInstruction } from "../src/program.ts";
import { rowEvidence } from "../src/response.ts";
import { sharedEntry, sharedEntryFields, sharedUse, sharedUseCount } from "../src/shared.ts";
import { contributorsAt, strictValue } from "../src/strict.ts";
import { encodeValue, inspectValue, setElement } from "../src/value.ts";
import { selectionGraph } from "../src/publication.ts";
import { evaluationAuthentication, evaluationAuthentications, evaluationRequest, evaluationRequests, replayItemBytes } from "../src/replay.ts";
import { identityBytes as invocationBytes } from "../src/invocation.ts";
import { basisBytes } from "../src/basis.ts";
import { resultBytes } from "../src/result.ts";
import { fieldOf, Lookups, rowRefs } from "../trials/handoff/check.ts";
import { membersOf } from "./export-fixture.ts";
import { ar, bs, hex, J, K, sha, tx, unhex } from "./hand.ts";
import { W } from "./inside-fixture.ts";
import { CASES, choiceOf, exportWith, FILES, handTable, ITEMS, rowLetters, succeed, WIDE_EDITED, USE_SEQUENCES, type Case } from "./reuse-fixture.ts";
import { type Attempt, receive, type Received, ReuseWork, verifyReceived, type Verified } from "./reuse-recipient.ts";

/** The generated export of a case, from a closed run with every member granted. */
const exported = new Map<Case, Uint8Array>();
const exportOf = (x: Case): Uint8Array => {
  let b = exported.get(x);
  if (b === undefined) {
    const r = exportWith(succeed(x).record).r;
    if (!r.ok) throw new Error(`${x} unavailable`);
    b = r.bytes;
    exported.set(x, b);
  }
  return b;
};
const receiveOk = (x: string, bytes: Uint8Array, work = new ReuseWork()): Received => {
  const r = receive(x, bytes, work);
  assert.ok(r.ok, x);
  return r.received;
};
const verifyCase = (x: Case, bytes = exportOf(x), work = new ReuseWork()): Attempt => verifyReceived(receiveOk(x, bytes, work), choiceOf(x), work);

/** Per entry, by hand: [observation, receipt, row bodies] positions from the §7 stream and the model. */
function walkOf(x: Case): { obs: number; receipt: number; rows: number[] }[] {
  const programs = x === "ready" ? 1 : x === "wide" || x === "split" ? 2 : 3;
  let at = 4 + programs;
  const s = FILES[x].positions;
  return handTable(x).map((e) => {
    const n = e.strict ? rowLetters(x, e).length : 0;
    const w = { obs: s[at]!, receipt: s[at + 1]!, rows: s.slice(at + 2, at + 2 + n) as number[] };
    at += 2 + n;
    return w;
  });
}
const positionsOf = (r: Received, ref: Uint8Array | string) =>
  r.index.lookup(typeof ref === "string" ? unhex(ref) : ref, new Lookups()).flatMap((c) => c.at.map((l) => l.position));

describe("evidence 2: each export verifies offline from its own file and T's choices", () => {
  test("all six verify; the answer callback asks once per first strict use, in §7's delivery order", () => {
    for (const x of CASES) {
      const a = verifyCase(x);
      assert.equal(a.stage, "verified", `${x}: ${a.reason}`);
      assert.deepEqual(a.answers.map((y) => y.position), FILES[x].deliveries, x);
      assert.equal(a.meter!.answers, FILES[x].deliveries.length, x);
      assert.deepEqual(a.absent, [], x);
    }
  });

  test("the four items and both results: T's six digests, Answer and Candidates projected from the received Basis", () => {
    for (const x of CASES) {
      const v = verifyCase(x).verified!;
      const [answer, candidates, invocation, evaluation, basis, replay] = ITEMS[x];
      const sized = (b: Uint8Array) => [b.length, sha(b)];
      assert.deepEqual(sized(resultBytes(projectBasis(v.items.basis, "answer"))), answer, `${x} Answer`);
      assert.deepEqual(sized(resultBytes(projectBasis(v.items.basis, "candidates"))), candidates, `${x} Candidates`);
      assert.deepEqual(sized(invocationBytes(v.items.invocation)), invocation, `${x} Invocation`);
      assert.deepEqual(sized(replayItemBytes(v.items.evaluation)), evaluation, `${x} Evaluation`);
      assert.deepEqual(sized(basisBytes(v.items.basis)), basis, `${x} Basis`);
      assert.deepEqual(sized(replayItemBytes(v.items.replay)), replay, `${x} Replay`);
    }
  });

  test("every answer's rows and both coverage bodies of every entry, probe-only ones included, at their §7 members", () => {
    for (const x of CASES) {
      const a = verifyCase(x);
      const v = a.verified!;
      const walk = walkOf(x);
      for (const y of a.answers) assert.deepEqual(y.rows.map((r) => r.at.map((l) => l.position)), walk[y.position]!.rows.map((p) => [p]), `${x} entry ${y.position}`);
      for (let p = 0; p < evaluationRequests(v.items.evaluation); p += 1) {
        const [auth] = evaluationRequest(v.items.evaluation, p).authorities;
        assert.deepEqual([hex(auth!.issuer), hex(auth!.observer)], [K, J]);
        assert.deepEqual(positionsOf(v.received, auth!.observation), [walk[p]!.obs], `${x} observation ${p}`);
        const o = v.received.index.lookup(auth!.observation, new Lookups())[0]!;
        const d = decodeEvidence(o.bytes);
        assert.ok(d.ok && d.kind === "observation");
        assert.equal(d.observation.members.length, 1);
        const receipt = d.observation.members[0]!;
        assert.deepEqual(positionsOf(v.received, receipt), [walk[p]!.receipt], `${x} receipt ${p}`);
        // The proof inputs of both coverage bodies: J's proof of the observation, K's of the receipt.
        const proofs = Array.from({ length: evaluationAuthentications(v.items.evaluation) }, (_, i) => evaluationAuthentication(v.items.evaluation, i));
        assert.deepEqual(proofs.filter((q) => hex(q.ref) === hex(auth!.observation)).map((q) => hex(q.signer)), [J], `${x} ${p}`);
        assert.deepEqual(proofs.filter((q) => hex(q.ref) === hex(receipt)).map((q) => hex(q.signer)), [K], `${x} ${p}`);
      }
    }
  });

  test("completed misses stay visible: typed empty deliveries at R·a (Ready, Wide, Split) and L·g, L·j, R·a… (Survey)", () => {
    const empties: Record<Case, number[]> = { ready: [2], wide: [2], split: [2], survey: [1, 4, 8, 11], local: [1, 4], later: [1, 4, 9, 11] };
    for (const x of CASES) {
      const a = verifyCase(x);
      const got = a.answers.filter((y) => y.rows.length === 0).map((y) => y.position).sort((p, q) => p - q);
      assert.deepEqual(got, empties[x], x);
      for (const y of a.answers.filter((z) => z.rows.length === 0)) assert.ok(y.octets > 0, `${x} ${y.position}: the empty Set has typed bytes`);
      assert.deepEqual(handTable(x).flatMap((e, i) => (e.strict && rowLetters(x, e).length === 0 ? [i] : [])), empties[x], `${x} by hand`);
    }
  });

  test("Survey's four orders differ: table, first probe, first strict delivery and file order", () => {
    const a = verifyCase("survey");
    const v = a.verified!;
    const calc = calculated(v);
    const uses = Array.from({ length: calculationUses(calc) }, (_, u) => calculationUseKind(calc, u) === "probe" ? calculationProbeUse(calc, u).entry : calculationUse(calc, u).entry);
    assert.equal(uses.join(" "), "0 6 0 6 1 7 2 8 3 9 4 10 5 11 1 7 2 8 4 10 5 11");
    const firsts = (kind: "probe" | "read") => {
      const out: number[] = [];
      uses.forEach((e, u) => { if (calculationUseKind(calc, u) === kind && !out.includes(e)) out.push(e); });
      return out;
    };
    assert.deepEqual(firsts("probe"), [0, 6, 1, 7, 2, 8, 3, 9, 4, 10, 5, 11]);
    assert.deepEqual(firsts("read"), [0, 6, 1, 7, 2, 8, 4, 10, 5, 11]);
    assert.deepEqual(a.answers.map((y) => y.position), firsts("read"));
    const walk = walkOf("survey");
    assert.deepEqual(walk.map((w) => w.obs), [4, 6, 7, 8, 9, 10, 5, 11, 12, 13, 14, 15]);
    const fileOrder = walk.map((w, p) => [w.obs, p] as const).sort((x, y) => x[0] - y[0]).map(([, p]) => p);
    assert.deepEqual(fileOrder, [0, 6, 1, 2, 3, 4, 5, 7, 8, 9, 10, 11]);
  });
});

/** The Basis calculated from the transported items, on the closure T resolved. */
function calculated(v: Verified) {
  const i = checkBasisInputs(v.items.basis, selectionGraph(v.selection));
  assert.ok(i.ok);
  const c = calculateBasis(i.inputs);
  assert.ok(c.ok);
  return c.calculation;
}
/** From read r's union row: each contributor's use, entry, component row, body member, observation and receipt. */
function trace(v: Verified, r: number, row: number, calc = calculated(v)) {
  return calculationContributors(calc, r, row).map((c) => {
    const use = calculationUse(calc, c.use);
    const e = basisRequest(v.items.basis, use.entry);
    assert.equal(e.response.form, "rows");
    const ref = rowRefs((e.response as { readonly rows: Parameters<typeof rowRefs>[0] }).rows)[c.row]!;
    const auth = evaluationRequest(v.items.evaluation, use.entry).authorities[0]!;
    const d = decodeEvidence(v.received.index.lookup(auth.observation, new Lookups())[0]!.bytes);
    assert.ok(d.ok && d.kind === "observation");
    return {
      use: c.use, entry: use.entry, row: c.row, body: positionsOf(v.received, ref), observation: positionsOf(v.received, auth.observation),
      receipt: positionsOf(v.received, d.observation.members[0]!), ref: hex(ref),
    };
  });
}
const F = sha(W.body.f!);
const A = sha(W.body.a!);

describe("evidence 2: from outputs through actual contributors to the members", () => {
  test("each exported read on the sender and after transport reaches the same component rows and file positions", () => {
    for (const x of CASES) {
      const { r, record } = succeed(x);
      assert.ok(r.outcome.ok && r.links);
      const run = r.outcome.run;
      const shared = runShared(run);
      const file = exportWith(record).r;
      assert.ok(file.ok);
      const v = verifyCase(x, file.bytes).verified!;
      const calc = calculated(v);
      const walk = walkOf(x);
      assert.equal(sharedUseCount(shared), FILES[x].uses);
      assert.equal(calculationUses(calc), FILES[x].uses);
      const entries: number[] = [];
      for (let u = 0; u < FILES[x].uses; u++) {
        const use = sharedUse(shared, u);
        const got = calculationUseKind(calc, u) === "probe" ? calculationProbeUse(calc, u) : calculationUse(calc, u);
        entries.push(got.entry);
        assert.deepEqual([use.kind, linkPosition(r.links, use.entry)], [calculationUseKind(calc, u), got.entry]);
      }
      assert.equal(entries.join(" "), USE_SEQUENCES[x]);
      // Each child probes then reads. Survey exports scan's headers as a
      // candidate and detail's pointers as found. Split exports both reads.
      const survey = x === "survey" || x === "local" || x === "later";
      const labels = survey ? ["headers", "found"] : x === "split" ? ["wide", "local"] : [x === "wide" ? "wide" : "found"];
      assert.equal(calculationReads(calc), labels.length);
      for (const [i, label] of labels.entries()) {
        const step = 2 * i + 1;
        const instance = runStepInstance(run, step);
        const instruction = runStepInstruction(run, step);
        const fetch = runInstanceInstruction(run, instance, instruction);
        assert.ok(fetch.executed && fetch.read !== null);
        const read = calculationRead(calc, i);
        assert.deepEqual([read.instance, read.instruction], [instance, instruction]);
        const output = label === "headers" ? runCandidate(run, 2) : runResult(run, survey ? 0 : i);
        assert.equal(output.label, label);
        assert.equal(output.value, strictValue(fetch.read));
        const kind = label === "headers" ? "candidates" : "outputs";
        const field = Array.from({ length: basisFields(v.items.basis, kind) }, (_, k) => basisField(v.items.basis, kind, k).label).indexOf(label);
        assert.equal(calculationField(calc, kind, field), read.value);
        assert.deepEqual(encodeValue(output.value).bytes, encodeValue(read.value).bytes);
        for (let row = 0; row < read.rows; row++) {
          const reached: (string | number)[][] = contributorsAt(fetch.read, row).map((c) => {
            const entry = sharedEntry(shared, step, "read", c.demand);
            const e = sharedEntryFields(shared, entry);
            assert.ok(e.demand.mode === "strict");
            const body = rowEvidence(e.demand.response, c.row);
            const p = linkPosition(r.links!, entry);
            assert.deepEqual(positionsOf(v.received, body.ref), [walk[p]!.rows[c.row]]);
            return [p, c.row, hex(body.ref), walk[p]!.obs, walk[p]!.receipt];
          });
          assert.deepEqual(trace(v, i, row, calc).map((c) => [c.entry, c.row, c.ref, c.observation[0], c.receipt[0]]), reached, x);
        }
      }
    }
  });

  test("Wide: no contributor at f; entry 1 is L's commitment for pointers(f)", () => {
    const v = verifyCase("wide").verified!;
    const calc = calculated(v);
    assert.equal(calculationReads(calc), 1);
    const read = calculationRead(calc, 0);
    const refs = Array.from({ length: read.rows }, (_, i) => trace(v, 0, i).map((t) => t.ref)).flat();
    assert.ok(refs.every((r) => r === A));
    assert.equal(basisRequest(v.items.basis, 1).response.form, "commitment");
    assert.equal(evaluationRequest(v.items.evaluation, 1).strict, false);
    assert.deepEqual(positionsOf(v.received, F), []);
  });

  test("Split: the finding through left only, entry 1 row 0 at member 7; both probes there, one delivery after 0 and 2", () => {
    const a = verifyCase("split");
    const v = a.verified!;
    const calc = calculated(v);
    assert.equal(calculationReads(calc), 2);
    const left = calculationRead(calc, 1);
    assert.equal(left.rows, 3);
    const t = trace(v, 1, 2);
    assert.deepEqual(t.map((c) => [c.entry, c.row, c.body, c.observation, c.receipt, c.ref]), [[1, 0, [7], [4], [10], F]]);
    // f is in no row of both's read.
    const both = calculationRead(calc, 0);
    for (let i = 0; i < both.rows; i += 1) assert.ok(trace(v, 0, i).every((c) => c.ref !== F));
    const uses = Array.from({ length: calculationUses(calc) }, (_, u) => [calculationUseKind(calc, u),
      calculationUseKind(calc, u) === "probe" ? calculationProbeUse(calc, u).entry : calculationUse(calc, u).entry] as const);
    assert.deepEqual(uses.flatMap(([k, e], u) => (e === 1 ? [[u, k]] : [])), [[2, "probe"], [7, "probe"], [9, "read"]]);
    assert.deepEqual(a.answers.map((y) => y.position), [0, 2, 1]);
  });

  test("Survey: member 19 for L's header of f alone; no pointers delivery for f", () => {
    const a = verifyCase("survey");
    const v = a.verified!;
    assert.deepEqual(positionsOf(v.received, F), [19]);
    const fRows = a.answers.flatMap((y) => y.rows.filter((r) => r.ref === F).map(() => [y.position, y.index]));
    assert.deepEqual(fRows, [[0, "all"]]);
    assert.ok(!a.answers.some((y) => y.position === 3));
    // The finding is not an output: detail's union has no f row.
    const calc = calculated(v);
    const detail = calculationRead(calc, 1);
    for (let i = 0; i < detail.rows; i += 1) assert.ok(trace(v, 1, i).every((c) => c.ref !== F));
  });

  test("Local: member 14 in both roles, the header at all and the finding at pointers(f); a's citation and the new finding", () => {
    const a = verifyCase("local");
    const v = a.verified!;
    assert.deepEqual(positionsOf(v.received, F), [14]);
    assert.deepEqual(a.answers.flatMap((y) => y.rows.filter((r) => r.ref === F).map((r) => [y.position, y.index, r.at[0]!.position])), [[0, "all", 14], [3, "pointers", 14]]);
    const calc = calculated(v);
    const detail = calculationRead(calc, 1);
    assert.equal(detail.rows, 4);
    // At authored position 0, a's uses pointer names the Ref of the next row's finding.
    const pointer = (i: number) => fieldOf(inspectValue(setElement(detail.value, i)).value, "value");
    assert.deepEqual(fieldOf(pointer(1), "target"), fieldOf(pointer(2), "ref"));
    assert.deepEqual(fieldOf(pointer(1), "role"), { kind: "text", value: "uses" });
    const traced = Array.from({ length: 4 }, (_, i) => trace(v, 1, i).map((c) => [c.ref === F ? "f" : c.ref === A ? "a" : "h", c.entry, c.row, c.body[0]]));
    assert.deepEqual(traced, [[["a", 2, 0, 22]], [["a", 2, 1, 22]], [["f", 3, 0, 14]], [["h", 5, 0, 11]]]);
  });

  test("Later: six appearances of a at member 32, the header at L row 0 and R row 1, both stores' pointers of a", () => {
    const a = verifyCase("later");
    const v = a.verified!;
    assert.deepEqual(positionsOf(v.received, A), [32]);
    const appearances = a.answers.flatMap((y) => y.rows.flatMap((r, i) => (r.ref === A ? [[y.position, y.name, y.index, i, r.at[0]!.position]] : [])));
    assert.deepEqual(appearances, [[0, "L", "all", 0, 32], [6, "R", "all", 1, 32], [2, "L", "pointers", 0, 32], [2, "L", "pointers", 1, 32],
      [8, "R", "pointers", 0, 32], [8, "R", "pointers", 1, 32]]);
    assert.equal(FILES.later.positions.filter((p) => p === 32).length, 6);
    // detail's union keeps both stores as contributors of each of a's two rows.
    const calc = calculated(v);
    const detail = calculationRead(calc, 1);
    const aRows = Array.from({ length: detail.rows }, (_, i) => trace(v, 1, i)).filter((t) => t[0]!.ref === A);
    assert.equal(aRows.length, 2);
    for (const t of aRows) assert.deepEqual(t.map((c) => [c.entry, c.body[0]]), [[2, 32], [8, 32]]);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 3

const without = (bytes: Uint8Array, position: number) => encodeFile(membersOf(bytes).filter((_, i) => i !== position)).bytes;

describe("evidence 3: single removals, recipient controls and an extra body", () => {
  const survey = () => exportOf("survey");

  test("lose f, L's observation at pointers(f), R's receipt of unavailability or Ready: the prior claim is not established", () => {
    const members = membersOf(survey());
    const cases = [[19, F, "verification"], [8, null, "verification"], [22, null, "verification"], [3, null, "selection"]] as const;
    for (const [p, ref, stage] of cases) {
      const a = verifyCase("survey", without(survey(), p));
      assert.equal(a.stage, stage, `without ${p}`);
      if (stage === "selection") {
        assert.match(a.reason, /closure does not resolve/);
        assert.equal(a.meter, null, "nothing was checked: a required input did not resolve");
        continue;
      }
      // A failure to resolve: the file lacked exactly the removed member when the check asked for it.
      assert.deepEqual(a.absent, [ref ?? sha(members[p]!)], `without ${p}`);
      assert.equal(a.reason, "a required input is missing from the file");
    }
    // The negative control below fails verification with nothing absent.
  });

  test("T's own controls: another expected digest, batch withheld, the catalog flow to R denied; no answer is requested", () => {
    const other = new Uint8Array(choiceOf("survey").replay);
    other[0] = other[0]! ^ 1;
    const work = new ReuseWork();
    const changed = verifyReceived(receiveOk("survey", survey()), { ...choiceOf("survey"), replay: other }, work);
    assert.deepEqual([changed.stage, changed.decisions.length, changed.answers.length, changed.meter], ["items", 0, 0, null]);
    const batch = verifyReceived(receiveOk("survey", survey()), { ...choiceOf("survey"), batch: false }, new ReuseWork());
    assert.equal(batch.stage, "verification");
    assert.deepEqual([batch.decisions.length, batch.decisions[0]!.kind, (batch.decisions[0] as { batch?: boolean }).batch], [1, "execution", false]);
    assert.deepEqual([batch.meter!.questions, batch.meter!.listings, batch.meter!.executions, batch.meter!.answers], [1, 0, 0, 0]);
    const toR = (d: { kind: string; path?: readonly number[]; columns?: readonly number[] }) =>
      (d.kind === "probe" || d.kind === "key") && d.path!.length === 1 && d.path![0] === 1 && d.columns!.includes(1);
    const flow = verifyReceived(receiveOk("survey", survey()), choiceOf("survey"), new ReuseWork(), { decide: (d) => !toR(d as never) });
    assert.equal(flow.stage, "verification");
    assert.deepEqual(flow.decisions.filter((d) => toR(d as never)), [{ kind: "probe", path: [1], ordinal: 0, slot: 0, columns: [0, 1] }], "denied at detail's probe");
    assert.deepEqual([flow.meter!.listings, flow.meter!.executions, flow.meter!.answers, flow.meter!.pins], [0, 0, 0, 0]);
  });

  test("Wide plus Survey's valid f body: still verified, another file, and the probe supplies no delivery", () => {
    const f = membersOf(survey())[19]!;
    assert.equal(sha(f), F);
    const bigger = encodeFile([...membersOf(exportOf("wide")), f]).bytes;
    assert.notEqual(sha(bigger), FILES.wide.digest);
    const a = verifyCase("wide", bigger);
    assert.equal(a.stage, "verified");
    assert.deepEqual(a.answers.map((y) => y.position), [0, 2]);
    assert.ok(a.resolved.every((r) => r.ref !== F), "f is never asked for");
  });
});

describe("evidence 3: the idle restriction copied into Wide's Basis (files §7's negative control)", () => {
  const members = () => membersOf(exportOf("wide")).map((m) => new Uint8Array(m));
  const edited = () => {
    const ms = members();
    const b = hex(ms[13]!);
    assert.equal(b.slice(2 * WIDE_EDITED.offset, 2 * WIDE_EDITED.offset + 2), WIDE_EDITED.from);
    const basis = unhex(b.slice(0, 2 * WIDE_EDITED.offset) + WIDE_EDITED.to + b.slice(2 * WIDE_EDITED.offset + 2));
    const replay = unhex(ar(tx("rhizomatic.replay"), "02", tx("preview.1"), bs(sha(ms[12]!)), bs(sha(basis))));
    return { basis, replay, file: encodeFile([replay, ...ms.slice(1, 13), basis, ms[14]!]).bytes, ms };
  };

  test("invocation and Basis restrictions: Wide and Split carry the same invocation restriction; only Split's Basis keeps it", () => {
    const wide = verifyCase("wide").verified!;
    const split = verifyCase("split").verified!;
    const inv = (v: Verified) => hex(invocationBytes(v.items.invocation));
    const restriction = "8183810100818100";
    assert.ok(inv(wide).includes(restriction) && inv(split).includes(restriction));
    assert.equal(hex(basisBytes(wide.items.basis)).slice(2 * WIDE_EDITED.offset, 2 * WIDE_EDITED.offset + 2), "80");
    assert.ok(hex(basisBytes(split.items.basis)).includes(restriction));
  });

  test("the edited Basis: 1,639 octets at a9d800fc…, standalone accepted; Replay 5ecdee69…; the file 7,688 at 5de7e82a…", () => {
    const e = edited();
    assert.deepEqual([e.basis.length, sha(e.basis)], WIDE_EDITED.basis);
    assert.equal(decodeBasis(e.basis).ok, true);
    assert.equal(sha(e.replay), WIDE_EDITED.replay);
    assert.deepEqual([e.file.length, sha(e.file)], WIDE_EDITED.file);
  });

  test("calculation fails on the extra restriction: the 4.11 input check refuses before any use", () => {
    const wide = verifyCase("wide").verified!;
    const d = decodeBasis(edited().basis);
    assert.ok(d.ok);
    const graph = selectionGraph(wide.selection);
    const check = (basis: typeof d.basis, expected: number[]) => {
      const m = new InputsWork();
      const result = checkBasisInputs(basis, graph, m);
      assert.deepEqual([m.instances, m.restrictions, m.pathOrdinals, m.retained, m.negatives], expected);
      return result;
    };
    // Path [1] exists. The identical restriction is legal in Split, where
    // left runs. Wide instantiates the root and both, leaving left idle.
    const split = verifyCase("split").verified!;
    const restriction = basisRestriction(d.basis, 0);
    assert.deepEqual(restriction, { callPath: [1n], slot: 0n, retained: [{ parent: 0n }] });
    assert.deepEqual(restriction, basisRestriction(split.items.basis, 0));
    const active = check(split.items.basis, [3, 1, 1, 1, 0]);
    assert.ok(active.ok);
    assert.equal(inputsChild(active.inputs, 0, 1), 2);
    const idle = check(wide.items.basis, [2, 0, 0, 0, 0]);
    assert.ok(idle.ok);
    assert.equal(inputsChild(idle.inputs, 0, 1), -1);
    // Placement stops on that path before visiting its retained component.
    assert.equal(check(d.basis, [2, 1, 1, 0, 1]).ok, false);
  });

  test("with the rebuilt Replay expected: the evaluation compares equal, the comparison stops at the Basis", () => {
    const e = edited();
    const a = verifyReceived(receiveOk("edited", e.file), { ...choiceOf("wide"), replay: unhex(WIDE_EDITED.replay) }, new ReuseWork());
    assert.equal(a.stage, "verification");
    assert.equal(a.reason, "the prior Replay does not reproduce");
    assert.deepEqual(a.absent, []);
    const m = a.meter!;
    // The run itself succeeded and rebuilt all three items; comparison: evaluation (2,086 equal octets), then the Basis by length.
    assert.deepEqual([m.executions, m.assemblies, m.answers, m.comparisons, m.comparedOctets], [1, 3, 2, 2, 2_086]);
    const ok = verifyCase("wide").meter!;
    assert.deepEqual([ok.comparisons, ok.comparedOctets], [3, 2_086 + 1_632 + 98]);
  });
});
