// Slice 4.24 (docs/alg2/4-24-export-replay.md), evidence 2: the generated Withdraw file goes to the
// recipient as the only file input. The two existing trial main functions (4.22 one.ts and 4.23
// fork.ts) run unchanged with injected local reads: the file is the generated one, and the reader's
// own inputs (T's observation table, the roster, its proof and the publication proof, Two and Start)
// are read separately from the vectors, as in handoff §§6–7. Nothing about trust is learned from the
// delivery.
//
// Sources of the expectations (derivations recorded for the later Rust export):
// - The four commands: status 0 when the prior Replay verifies, 1 when it does not; the same text
//   as for the committed file, whose every line ./trial-handoff-commands.test.ts and
//   ./trial-fork-commands.test.ts already derive from the vectors.
// - The reduced file without member 21 (handoff §6): 41,542 octets at 16f1de7e…; member 21 alone in
//   a second file restores verification. Adding m: 41,966 octets at fa769e82…, verified, still a
//   alone (handoff §6).
// - Intake of the file with m: 55 members inspected and indexed, 41,966 octets; the check's own
//   lookups stay at 64 digests and 21 questions (4.22's counts on the exact file).
// - The other observer V is RFC 8032 §7.1 test 3 (public key fc51cd8e…). V signs an observation of
//   each of the 21 receipts with token 01, exactly as J does in handoff §4. T′ = T with observer V,
//   the expected Replay derived by the hand encoder of ./retain-fixture.ts and T′'s own table of the
//   21 (name, q, observation Ref) rows from the fixture terms. The Basis keeps issuers only
//   (14 §2), so it stays at d66c6bf8…; the evaluation and Replay change.

import assert from "node:assert/strict";
import { createPrivateKey, createPublicKey, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { encodeFile, readFile } from "../src/file.ts";
import { replayItemBytes } from "../src/replay.ts";
import { replayRecordReplay } from "../src/retain.ts";
import { checkOne, type Context } from "../trials/handoff/check.ts";
import { type Choices, T } from "../trials/handoff/choices.ts";
import { type ForkFixture, main as forkMain } from "../trials/handoff/fork.ts";
import { type Fixture, main as oneMain } from "../trials/handoff/one.ts";
import { AT, exportAll, oneInputs, succeed, withdrawLab } from "./export-fixture.ts";
import { fresh } from "./computed-fixture.ts";
import { questionsOf } from "./handoff-fixture.ts";
import { bs, hex, K, M as M_BODY, OBSERVATION, observation, proofOf, sha, tx, ar, unhex, wrap } from "./hand.ts";
import { pinOf } from "./policy-fixture.ts";
import { withdrawalContext } from "./replay-fixture.ts";
import { evaluationHex, replayHex } from "./replay-fixture.ts";
import { expectedSpec } from "./retain-fixture.ts";

const VECTORS = new URL("../../vectors/alg2/", import.meta.url);
const vector = (path: string) => new Uint8Array(readFileSync(new URL(path, VECTORS)));
const PATHS: Record<string, string> = {
  file: "handoff/withdrawal.cbor", pins: "handoff/withdraw-pins.json", roster: "lab/roster-1.cbor", rosterProof: "lab/proof-1.cbor",
  publicationProof: "handoff/publication-proof.cbor", two: "handoff/two.cbor", start: "handoff/start.cbor",
};
const CONTEXT: Context = { pins: vector(PATHS.pins!), roster: vector(PATHS.roster!), rosterProof: vector(PATHS.rosterProof!), publicationProof: vector(PATHS.publicationProof!) };

/** The generated Withdraw file: a genuine success, routes closed, every member granted. */
const generate = () => {
  const x = exportAll(succeed("withdraw").record);
  assert.ok(x.r.ok);
  return x.r;
};
const GENERATED = generate();
const MEMBERS = (() => {
  const r = readFile(GENERATED.bytes);
  assert.ok(r.ok);
  return r.members;
})();

/** One command of a trial with the file input injected; the reader's inputs from the vectors. */
function runOne(file: Uint8Array, argv: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const status = oneMain(argv, { read: (f: Fixture) => (f === "file" ? file : vector(PATHS[f]!)), out: (l) => out.push(l), err: (l) => err.push(l) });
  return { status, out, err };
}
function runFork(file: Uint8Array, argv: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const read = (f: ForkFixture, limit: number) => {
    const b = f === "file" ? file : vector(PATHS[f]!);
    return b.subarray(0, Math.min(limit, b.length));
  };
  const status = forkMain(argv, { read, out: (l) => out.push(l), err: (l) => err.push(l) });
  return { status, out, err };
}

describe("evidence 2: the generated file through the two trial commands", () => {
  test("one.ts: verified, the reduced file not verified, a fresh run refusing at 24; the committed file's text", () => {
    const committed = vector(PATHS.file!);
    for (const [argv, status] of [[[], 0], [["--run-again"], 0], [["--without-archive-observation"], 1], [["--without-archive-observation", "--run-again"], 1]] as const) {
      const g = runOne(GENERATED.bytes, [...argv]);
      assert.equal(g.status, status, argv.join(" "));
      assert.deepEqual(g.err, []);
      assert.deepEqual(g.out, runOne(committed, [...argv]).out, argv.join(" "));
    }
    const fresh = runOne(GENERATED.bytes, ["--without-archive-observation", "--run-again"]).out.join("\n");
    assert.match(fresh, /incomplete/);
    assert.match(fresh, /instructions\[24\]/);
  });

  test("fork.ts: One verified, Two decided afresh, the first difference at 28; with Start; with the gap", () => {
    const committed = vector(PATHS.file!);
    for (const argv of [["--run-two"], ["--run-two", "--with-start"], ["--run-two", "--without-archive-observation"]]) {
      const g = runFork(GENERATED.bytes, argv);
      const c = runFork(committed, argv);
      assert.deepEqual([g.status, g.err], [c.status, []], argv.join(" "));
      assert.deepEqual(g.out, c.out, argv.join(" "));
    }
    const text = runFork(GENERATED.bytes, ["--run-two"]).out.join("\n");
    assert.equal(runFork(GENERATED.bytes, ["--run-two"]).status, 0);
    assert.match(text, /instruction 28/);
  });
});

describe("evidence 2: the recipient's own controls", () => {
  const without21 = encodeFile(MEMBERS.filter((_, i) => i !== AT.archiveObservation)).bytes;
  const only21 = encodeFile([MEMBERS[AT.archiveObservation]!]).bytes;

  test("without 21: 41,542 octets at 16f1de7e…, not verified; 21 supplied separately restores One in either order", () => {
    assert.deepEqual([without21.length, sha(without21)], [41_542, "16f1de7eba750a85f214a4ccfb139abe292c6cce58b7ec644dd4b1ca81f93c6e"]);
    assert.equal(checkOne([without21], CONTEXT, T).status, 1);
    for (const d of [[without21, only21], [only21, without21], [only21, without21, only21]]) assert.equal(checkOne(d, CONTEXT, T).status, 0);
  });

  test("m added to the intact file: verified, the extra intake charged, the check's work unchanged, a different set", () => {
    const withM = encodeFile([...MEMBERS, M_BODY]).bytes;
    assert.deepEqual([withM.length, sha(withM)], [41_966, "fa769e82356c495ba04cffd8a2503265b301fc9ad2478d45c29356dfa721076b"]);
    const exact = checkOne([GENERATED.bytes], CONTEXT, T);
    const more = checkOne([withM], CONTEXT, T);
    assert.deepEqual([exact.status, more.status], [0, 0]);
    assert.deepEqual([exact.work.fileOctets, exact.work.membersInspected, exact.work.indexEntries], [41_847, 54, 54]);
    assert.deepEqual([more.work.fileOctets, more.work.membersInspected, more.work.indexEntries], [41_966, 55, 55]);
    assert.deepEqual({ ...more.work.check }, { ...exact.work.check });
    assert.deepEqual({ ...exact.work.check }, { digests: 64, candidates: 64, questions: 21 });
    // The changed set: a different file digest, so not the exact export, though the Replay verifies.
    assert.notEqual(hex(more.intake!.deliveries[0]!.digest), hex(GENERATED.digest));
  });

  test("the expected Replay digest alone, or one observation pin alone, changed: neither verifies", () => {
    const other = new Uint8Array(T.replay);
    other[31] = other[31]! ^ 1;
    assert.equal(checkOne([GENERATED.bytes], CONTEXT, { ...T, replay: other }).status, 1);
    const rows = JSON.parse(Buffer.from(CONTEXT.pins).toString("utf8")) as [string, string, string][];
    const changed = rows.map((r, i) => (i === 4 ? [r[0], r[1], rows[12]![2]] : r));
    assert.equal(checkOne([GENERATED.bytes], { ...CONTEXT, pins: new Uint8Array(Buffer.from(JSON.stringify(changed))) }, T).status, 1);
    assert.equal(checkOne([GENERATED.bytes], { ...CONTEXT, pins: new Uint8Array(Buffer.from(JSON.stringify(rows))) }, T).status, 0);
  });
});

// ---------------------------------------------------------------------------------------------
// Another observer for all 21 requests

/** RFC 8032 §7.1 test 3. */
const SEED_V = "c5aa8df43f9f837bedb7442f31dcb7b166d38535076f094b85ce3a2e0b4458f7";
const V = "fc51cd8e6218a1a38da47ed00230f0580816ed13ba3303ac5deb911548908025";
const privateV = createPrivateKey({ key: Buffer.from(`302e020100300506032b657004220420${SEED_V}`, "hex"), format: "der", type: "pkcs8" });
const signV = (body: Uint8Array): Uint8Array => {
  const ref = sha(body);
  const message = unhex(ar(tx("rhizomatic.proof"), "02", tx("preview.1"), bs(V), bs(ref)));
  return unhex(proofOf(V, ref, hex(sign(null, message, privateV))));
};

describe("evidence 2: a consistent report under another observer", () => {
  test("V is the RFC 8032 test 3 key", () => {
    const pub = createPublicKey(privateV).export({ format: "der", type: "spki" });
    assert.equal(hex(new Uint8Array(pub.subarray(pub.length - 32))), V);
  });

  // Withdraw's stores with V's observation of each receipt in place of J's.
  const questions = questionsOf("withdraw");
  const lab = withdrawLab();
  const observed = new Map<number, { o: Uint8Array; po: Uint8Array; z: Uint8Array; pz: Uint8Array }>();
  for (const x of questions.values()) {
    if (x.number > 20) continue;
    const ev = fresh(x.q, x.resp);
    const o = wrap(V, OBSERVATION, observation(x.q, K, "01", [sha(ev.z)]));
    const v = { o, po: signV(o), z: ev.z, pz: ev.pz };
    observed.set(x.number, v);
    lab[x.component].pins.set(x.q, () => [pinOf(K, V, sha(o))]);
    lab[x.component].held.set(sha(o), () => ({ bodies: [o], proofs: [v.po] }));
  }
  // T′'s own table: (name, q, V's observation Ref) for the 21 questions of handoff §4, in Basis order.
  const order = [18, 19, 16, 15, 17, 20, 3, 8, 6, 10, 13, 12, 14, 5, 4, 9, 7, 11, 0, 2, 1];
  const rowsV = order.map((k) => [questions.get(k)!.component, questions.get(k)!.q, sha(observed.get(k)!.o)]);
  // T′'s expected Replay, by the hand encoder: One's evaluation with authority [K, V, Ref] and V's proofs.
  const spec = expectedSpec({
    invocation: "b8d1b6e7edc8b936e49c29302e7a00c622a76001afe8c3ad8f2d111ab266e05c",
    revisions: [["R", "01"], ["E", "01"], ["M", "02"], ["A", "01"]],
    context: withdrawalContext(hex(CONTEXT.publicationProof)),
    uses: order.map((k) => {
      const v = observed.get(k)!;
      return { name: questions.get(k)!.component, q: questions.get(k)!.q, authorities: [[K, V, sha(v.o)]], proofs: [hex(v.po), hex(v.pz)] };
    }),
  });
  const replayV = sha(replayHex(sha(evaluationHex(spec)), "d66c6bf844da72f835527bc95cbf15ed9cebacb84142199be622d578108b20ca"));
  const TV: Choices = { ...T, observer: unhex(V), replay: unhex(replayV) };
  const contextV: Context = { ...CONTEXT, pins: new Uint8Array(Buffer.from(JSON.stringify(rowsV))) };

  test("the sender's record has the hand-derived Replay; its export verifies under T′ and only T′", () => {
    const p = succeed(oneInputs(lab));
    assert.equal(sha(replayItemBytes(replayRecordReplay(p.record))), replayV);
    const x = exportAll(p.record);
    assert.ok(x.r.ok);
    const file = x.r.bytes;
    assert.equal(x.r.positions.length, 65);
    assert.notEqual(hex(file), hex(GENERATED.bytes));
    // Under T′'s own choices the report verifies.
    assert.equal(checkOne([file], contextV, TV).status, 0);
    // The original reader refuses the substitution: its observer, pins and Replay.
    const ended = (cx: Context, ch: Choices) => {
      const r = checkOne([file], cx, ch);
      return [r.status, r.ended?.stage];
    };
    assert.deepEqual(ended(CONTEXT, T), [1, "items"]);
    // Given only the new expected Replay digest, the old authority choices still fail.
    const NOT = [1, "verification"];
    assert.deepEqual(ended(CONTEXT, { ...T, replay: unhex(replayV) }), NOT);
    // The new observer alone, or the new pins alone, with the rest of T′: no verification either.
    assert.deepEqual(ended(CONTEXT, TV), NOT);
    assert.deepEqual(ended(contextV, { ...T, replay: unhex(replayV) }), NOT);
    // T′ refuses the original exact export: it lacks T′'s Replay.
    const r = checkOne([GENERATED.bytes], contextV, TV);
    assert.deepEqual([r.status, r.ended?.stage], [1, "items"]);
  });

  test("the fork also refuses the substitution under T's own choices", () => {
    const p = succeed(oneInputs(lab));
    const x = exportAll(p.record);
    assert.ok(x.r.ok);
    const r = runFork(x.r.bytes, ["--run-two"]);
    assert.equal(r.status, 1);
    assert.deepEqual(r.err, []);
    assert.match(r.out.join("\n"), /NOT VERIFIED/);
  });
});
