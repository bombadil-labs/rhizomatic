// Slice 4.28 (docs/alg2/4-28-tolerance.md), evidence 1 and 2: Tolerance of vectors/alg2/replay.md §56 and
// its Set edit. Every row, decision and retained item comes from the exact hand model of
// ./tolerance-fixture.ts, which reproduces every published pin below before any witness call.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { runCalls, traceEntries, traceRoot } from "../src/calls.ts";
import { runBasis } from "../src/produce.ts";
import { basisBytes } from "../src/basis.ts";
import { observationField, observationForm, observationLabels, type Observation } from "../src/observation.ts";
import { runCandidate, runObserved, runResults, type Decision, type ProgramRun } from "../src/program.ts";
import { encodeObservation, resultBytes } from "../src/result.ts";
import { replayRecordRoot } from "../src/retain.ts";
import { rootBindingBytes } from "../src/root.ts";
import { decodeValue, makeValue, type ValueType } from "../src/value.ts";
import { itemsOf } from "./prefer-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import { arrayItems, retain } from "./retain-fixture.ts";
import { enc, refusal } from "./restrictions-helpers.ts";
import { selectionOf } from "./root-fixture.ts";
import { decidedByBasis } from "./reach-paths.ts";
import type { Verified } from "./reproduce-fixture.ts";
import {
  argsOf, CHANGED, EDIT, EDIT_PIN, hex, inputsBy, itemsBy, iWith, LEVELS, model, POLICIES, PROGRAMS, RAW_T, relation, SUPPLIED, TOLERANCE,
  TOLERANCE_FILE, TOLERANCE_PIN, toleranceRun, unhex, verifyTolerance, sha, rawP, type HandItems, type Policy, type Question, type Which,
} from "./tolerance-fixture.ts";
import { checkLinks, executed, STEPS } from "./tolerance-paths.ts";

const POLICY = Object.keys(POLICIES) as Policy[];
const WHICH = Object.keys(PROGRAMS) as Which[];
const sized = (h: string) => [h.length / 2, sha(h)] as const;

/** §56's items at Replay: [octets, SHA-256]. */
const ITEMS: Record<Policy, Record<keyof HandItems, readonly [number, string]>> = {
  Inclusive: {
    answer: [86, "81790240e2e53b62420c6200582bc2e71e13d625577d82b0d2a26c55f1d5c726"],
    candidates: [331, "ded52ec4e8480890644bd3612ab7a68055c9dd807e1118346d249c378d7e1011"],
    invocation: [430, "450db940f6a054edde1d43191ffeba2372f3f39ffc5cb89786d1a3f4e1508a08"],
    evaluation: [76, "4a3dcf5807c10a33b3bb5c9c7cdf3435e11e83e6259e09aa8c9d524db9d3a31c"],
    basis: [708, "ccbe2d4a3cb4adcbfaf609925174ab428b18476db219f4fb0adefeba49764314"],
    replay: [98, "fae5a52c55a8d71e9532b0c29d6c862582be07a266efd0371c947f927dcc7031"],
  },
  Strict: {
    answer: [74, "4f4aaebb8c67021a29ddbdf3a5f79eec9fb20d224b49cbe2a35fd51b41d8b333"],
    candidates: [319, "db2683266c5236b20d647512ec1d03eeb305af10ce9a18a80a4ecd7dd1bca6e6"],
    invocation: [430, "35dbf57f962b58df3d47fab037732c70a9b61c9bad605412ba63fed8dc2d86cf"],
    evaluation: [76, "f02c2bf54bce811ce2fc78d7055f8d15010665ab71a49344abb3e5aa51286b9f"],
    basis: [696, "d979294b75f997c6bbdb013bec0a1862bcc7a36922a9a5d3ef631135dd7d003a"],
    replay: [98, "6ae2630728d777e9e5e5a9c60b6299ecfa9d1490dab34cfd756c0c8e6d45a01b"],
  },
};
type Retained4 = "invocation" | "evaluation" | "basis" | "replay";
const EDITED: Record<Policy, Record<Retained4, readonly [number, string]>> = {
  Inclusive: {
    invocation: [430, "358694fe2746b069d0af4ceef43f862dec0f58f49658f65fd5c46e1ba7cd5166"],
    evaluation: [76, "3b12ed48d42f3d484ad4a175865195292155385017504e9e1f1d3b9d18995f0e"],
    basis: [708, "a5ba650cb1e4c07f4cc2b1738c9a8e35d6a565595b9d090fba27a44b3c892988"],
    replay: [98, "827706382a98cab1fc9dfeccc8b92527435c837293a30120d789f7dc5baaa836"],
  },
  Strict: {
    invocation: [430, "00ffd58a332cb3522e2e6fb69b53b7b3a9169b21cfe4ecdaf6f5a04dba3b848c"],
    evaluation: [76, "93e4394ae7bae1a029a9cf73a23a9f36a9f2725824be989b227307765a3c11dd"],
    basis: [696, "5b1e186cb7ce97425f53d87d181d2989194e747e5c09c886e5daf89ecbb0040f"],
    replay: [98, "ffe7a6e7999b978c331a28e1cd78e79eb2be088d36befdcb5c919dcb9094019b"],
  },
};
const CHANGED_ITEMS: Record<Retained4, readonly [number, string]> = {
  invocation: [430, "bd936f1ecef316fc8b657d413779fdb1eb7ddb1a5b73e6667f43a2f2dcac0503"],
  evaluation: [76, "383323ea767d73c6d778cf49c260d7335e7495390099d8fa890a46c72a7652ff"],
  basis: [708, "42bffc66ba8007370192b0fc44ec272e92a4359baea632862fd14d85917cb5a4"],
  replay: [98, "fb756dab65dc58ce09072edf4061a90b7f02c820e43be42721552d1003e3e7b3"],
};
/** The mixed report's Replay digest: the original Evaluation over the Changed Basis. */
const MIXED = "8a8b55ec9ff9480bb2e34c1c7506162fe5a754b473014e25d4ac1a626f8445a7";
/** §56's level table: [Invocation octets, Invocation, Replay]. */
const LEVEL_TABLE: Record<Policy, Record<(typeof LEVELS)[number], readonly [number, string, string]>> = {
  Inclusive: {
    answer: [430, "b4fff6a9084c1eb22fe0e6a9ce24a6e8e0433f182c4d61452a990ed9113a4183", "40daace2c2dd836551aed178e163dc679b39aa3d739ce8287cb04a39f5168022"],
    candidates: [434, "5b735865922e7b497b558ff24ee8bc114c1dae18f85c44c935add6417f4cb82b", "dc3e7b748061f30c376cddea825edce8ba1805fa4f112c013a7d78581ed31bf6"],
    basis: [429, "3612579a13161ebcbd04a705e3b1326fbfb34e65841ba60ba3c24f145be532b0", "fd332171fce05be0fab0e786986632273a05a84d17f7947dbb867cec4b9d8745"],
    replay: [430, "450db940f6a054edde1d43191ffeba2372f3f39ffc5cb89786d1a3f4e1508a08", "fae5a52c55a8d71e9532b0c29d6c862582be07a266efd0371c947f927dcc7031"],
  },
  Strict: {
    answer: [430, "5f61966813b7d8ef9c1ccf1c320ea4fc4094639fd0495d2acb3772a5005b663d", "68b9c00149af7ab7a1f0f9075531dc4c78d84ccabd7a35c6a6f6d348445332a2"],
    candidates: [434, "d8053dee947e4e33a4423c0df5e2e9a9da4c95c60b31779cc5de9f65f03b410e", "6df7d2a9c0e2797b849652a9e12e071b6023c1217b4ac2af74c154c782439166"],
    basis: [429, "f55bb1fc2057054abea2a3f378030d68755cc1d4f73374f9796f1073576db334", "89cc9856a46fcbbecc1b2b6b4cf346cadd2345208880021c7be92595cae8b9d0"],
    replay: [430, "35dbf57f962b58df3d47fab037732c70a9b61c9bad605412ba63fed8dc2d86cf", "6ae2630728d777e9e5e5a9c60b6299ecfa9d1490dab34cfd756c0c8e6d45a01b"],
  },
};
const claimBy = (o: Question) => {
  const x = itemsBy(o);
  return claimOf(x.evaluation, x.basis, x.invocation);
};

// ---------------------------------------------------------------------------------------------
// Evidence 1

describe("§56 rebuilt by hand, before any run", () => {
  test("the notation encodes to exactly tolerance.cbor and to the Set edit's pin", () => {
    assert.deepEqual([sized(TOLERANCE), TOLERANCE], [[1216, TOLERANCE_PIN], TOLERANCE_FILE]);
    assert.deepEqual(sized(EDIT), [1322, EDIT_PIN]);
  });
  test("the model reproduces relations §19, §56's prose and every published item", () => {
    const m = model(SUPPLIED, "Inclusive");
    const s = model(SUPPLIED, "Strict");
    assert.deepEqual([m.readings, m.diff, m.kept, s.kept, model([], "Strict").diff].map((x) => sized(x.hex)), [
      [185, "5e5740013fe26a100a03cf5e82b9fd820503dd3f2ab3cdd50a523834dda6d1da"],
      [252, "4a49fd02c557d746bdc543329dc9e7800deac3d498feee56926b52b7f26e1240"],
      [132, "2c4e628b47b544f0cc60dc4578f60a021aa79a33ccbe7f3b19aff7db8df8ccb1"],
      [84, "9e2e982950ed7d3d6910a3d3c7b6866cb35c810e9739b665cecadcf6a02b46fa"],
      [70, "f630468a0c30f374f675bbd45af83ae455835cc8a385c19403589ae2f1bebab4"],
    ]);
    assert.deepEqual(m.diff.values.map((d) => d.id).join(""), "eabfcdhg");
    assert.deepEqual(m.diff.values.filter((d) => d.relative === null).map((d) => d.id), ["f", "g"]);
    assert.deepEqual(m.diff.values.filter((d) => d.delta.n === 0n).map((d) => [d.id, d.relative]), [["b", { n: 0n, d: 1n }], ["f", null]]);
    assert.deepEqual([m.diff.from, m.kept.from, s.kept.from], [[4, 0, 1, 5, 2, 3, 7, 6], [1, 2, 4, 6], [2]]);
    for (const policy of POLICY) {
      const x = itemsBy({ policy });
      for (const k of Object.keys(ITEMS[policy]) as (keyof HandItems)[]) assert.deepEqual(sized(x[k]), ITEMS[policy][k], `${policy} ${k}`);
      const e = itemsBy({ policy, which: "edit" });
      assert.deepEqual([e.answer, e.candidates], [x.answer, x.candidates]);
      for (const k of Object.keys(EDITED[policy]) as Retained4[]) assert.deepEqual(sized(e[k]), EDITED[policy][k], `edit ${policy} ${k}`);
      for (const level of LEVELS) {
        const l = itemsBy({ policy, level });
        assert.deepEqual([...sized(l.invocation), sha(l.replay)], LEVEL_TABLE[policy][level], `${policy} ${level}`);
        assert.equal(l.basis, x.basis);
      }
    }
    const c = itemsBy({ policy: "Inclusive", supplied: CHANGED });
    for (const k of Object.keys(CHANGED_ITEMS) as Retained4[]) assert.deepEqual(sized(c[k]), CHANGED_ITEMS[k], `Changed ${k}`);
  });
});

describe("§56's inputs", () => {
  test("every intermediate relation on both programs and policies; i is rejected at numeric", () => {
    for (const which of WHICH) {
      for (const policy of POLICY) {
        const p = toleranceRun({ which, policy });
        assert.ok(p.r.outcome.ok, refusal(p.r.outcome));
        const m = model(SUPPLIED, policy);
        const ops = executed(p.r.outcome.run).ops;
        assert.deepEqual(ops.map((x) => enc(x.result)), STEPS.map((k) => m[k].hex), `${which} ${policy}`);
        const l = ops[0]!.links();
        assert.ok(l.kind === "where");
        assert.deepEqual([l.decisions[8], l.kept.includes(8), arrayItems(enc(ops[0]!.inputRow(8)))[4]], [false, false, rawP(iWith("1"))]);
      }
    }
  });
  test("the typed empty relation runs every step to a typed empty result under both settings", () => {
    for (const policy of POLICY) {
      const o: Question = { policy, supplied: [] };
      const p = toleranceRun(o);
      assert.ok(p.r.outcome.ok);
      const m = model([], policy);
      checkLinks(executed(p.r.outcome.run), m);
      assert.equal(enc(runCandidate(p.r.outcome.run, 0).value), m.diff.hex);
      assert.deepEqual({ ...itemsOf(p) }, { ...itemsBy(o) });
      assert.ok(verifyTolerance(claimBy(o), o).r.ok);
    }
  });
  test("omitting raw is invalid-binding at the root's own parameter 0, and nothing runs", () => {
    for (const policy of POLICY) {
      const p = retain({ ...inputsBy({ policy }), args: () => argsOf({ policy }).slice(1) });
      // 09 §4: a missing root argument belongs to its parameter; there is no call prefix.
      assert.equal(refusal(p.r.outcome), 'invalid-binding [["parameters",0]]');
      assert.deepEqual([p.r.basis, p.r.record, p.meter.produce.root.program.executed], [null, null, 0]);
    }
  });
  test("another copy of c collapses when forming the Set; the same duplicate in encoded bytes is invalid", () => {
    const type: ValueType = {
      kind: "set", of: { kind: "record", fields: [["id", { kind: "text" }], ["sample", { kind: "tuple", items: [{ kind: "time" }, { kind: "time" }, { kind: "target" }] }]] },
    };
    const row = (r: (typeof SUPPLIED)[number]) => [["id", { kind: "text", value: r.id }], ["sample", [
      { kind: "time", microseconds: r.start }, { kind: "time", microseconds: r.end },
      typeof r.report === "string" ? { kind: "text", value: r.report } : { kind: "number", numerator: r.report.n, denominator: r.report.d },
    ]]];
    const c = SUPPLIED[2]!;
    const delivered = [...SUPPLIED].reverse().concat(c);
    const formed = makeValue(type, delivered.map(row));
    assert.ok(formed.ok);
    assert.equal(enc(formed.value), model(SUPPLIED, "Inclusive").raw.hex);
    assert.equal(model(delivered, "Inclusive").raw.hex, model(SUPPLIED, "Inclusive").raw.hex, "the model forms the same Set");
    const rows = SUPPLIED.map(rawP);
    assert.equal(decodeValue(unhex(relation(RAW_T, rows))).ok, true);
    assert.deepEqual(decodeValue(unhex(relation(RAW_T, [...rows.slice(0, 3), rows[2]!, ...rows.slice(3)]))), { ok: false, reason: "invalid-value" });
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 2: what each interface runs and discloses

const executionOf = (o: Question, level: string, calls: boolean) => ({
  kind: "execution", path: [], pin: sha(PROGRAMS[o.which ?? "original"]), selection: ["within"], level, candidates: ["differences"], batch: false, publications: [],
  ...(calls ? { recordCalls: true } : {}),
});
function checkObservation(run: ProgramRun, observation: Observation, o: Question, discloses: boolean, what: string) {
  const m = model(o.supplied ?? SUPPLIED, o.policy);
  const x = itemsBy(o);
  assert.deepEqual(runResults(run).map((r) => [r.label, enc(r.value)]), [["within", m.shown.hex]], what);
  assert.deepEqual(runObserved(run), { level: discloses ? "candidates" : "answer", answer: ["within"], candidates: ["differences"] }, what);
  assert.equal(observationForm(observation), discloses ? "candidates" : "answer", what);
  assert.deepEqual([observationLabels(observation, "answer"), enc(observationField(observation, "answer", 0).value)], [["within"], m.shown.hex], what);
  if (discloses) {
    assert.deepEqual([observationLabels(observation, "candidates"), enc(observationField(observation, "candidates", 0).value)], [["differences"], m.diff.hex], what);
  } else assert.throws(() => observationField(observation, "candidates", 0), TypeError, what);
  assert.equal(hex(resultBytes(encodeObservation(observation))), discloses ? x.candidates : x.answer, what);
}

describe("§56 through each interface", () => {
  for (const which of WHICH) {
    for (const policy of POLICY) {
      test(`${which}, ${policy}: Answer and Candidates run directly; only Candidates exposes differences`, () => {
        const o: Question = { which, policy };
        for (const level of ["answer", "candidates"] as const) {
          const seen: Decision[] = [];
          const r = runCalls(selectionOf(PROGRAMS[which], []), argsOf(o), ["within"], ["differences"], level, false, null, [], [], [], (d) => (seen.push(d), true));
          assert.ok(r.outcome.ok);
          assert.deepEqual(seen, [executionOf(o, level, true)]);
          checkObservation(r.outcome.run, r.outcome.observation, o, level === "candidates", level);
          assert.equal(hex(rootBindingBytes(traceRoot(r.diagnostic!))), itemsBy({ ...o, level }).invocation, `${level} binds its own question`);
          assert.equal(traceEntries(r.diagnostic!), 0, "no call is entered");
        }
      });
      test(`${which}, ${policy}: the Basis produced at Basis equals the one retained at Replay, with all six items by hand`, () => {
        const o: Question = { which, policy };
        const seen: Decision[] = [];
        const b = runBasis(selectionOf(PROGRAMS[which], []), argsOf(o), ["within"], ["differences"], "basis", false, null, [], [], [], (d) => (seen.push(d), true));
        assert.ok(b.outcome.ok);
        assert.deepEqual(seen, [executionOf(o, "basis", false)]);
        checkObservation(b.outcome.run, b.outcome.observation, o, true, "basis");
        const p = toleranceRun(o);
        assert.ok(p.r.outcome.ok);
        assert.deepEqual(p.seen, [executionOf(o, "replay", false)]);
        checkObservation(p.r.outcome.run, p.r.outcome.observation, o, true, "replay");
        assert.deepEqual({ ...itemsOf(p) }, { ...itemsBy(o) });
        assert.equal(hex(basisBytes(b.basis!)), hex(basisBytes(p.r.basis!)));
        assert.equal(hex(rootBindingBytes(replayRecordRoot(p.r.record!))), itemsBy(o).invocation);
      });
    }
  }
  test("execution denied: nothing runs, is observed or is retained at any level", () => {
    for (const which of WHICH) {
      for (const policy of POLICY) {
        const o: Question = { which, policy };
        const head = [selectionOf(PROGRAMS[which], []), argsOf(o), ["within"], ["differences"]] as const;
        for (const level of ["answer", "candidates"] as const) {
          const r = runCalls(...head, level, false, null, [], [], [], () => false);
          assert.equal(refusal(r.outcome), "invalid-binding []");
          assert.equal(r.diagnostic, null);
          assert.equal("run" in r.outcome, false);
        }
        const b = runBasis(...head, "basis", false, null, [], [], [], () => false);
        assert.deepEqual([refusal(b.outcome), b.basis, b.links], ["invalid-binding []", null, null]);
        const p = retain({ ...inputsBy(o), decide: () => false });
        assert.deepEqual([refusal(p.r.outcome), p.r.basis, p.r.record, p.seen.length], ["invalid-binding []", null, null, 1]);
        const w = p.meter.produce.root.program;
        assert.deepEqual([w.executed, w.expressions.executed, w.operandRows], [0, 0, 0]);
        const v = verifyTolerance(claimBy(o), o, () => false);
        assert.deepEqual([v.r.ok, v.meter.question.refusals, v.meter.executions], [false, 1, 0]);
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 2: offline verification

/** The received root differs from the bound question: one comparison after binding, and nothing executes. */
function failsBeforeExecution(v: Verified, what: string) {
  assert.equal(v.r.ok, false, what);
  const m = v.meter;
  assert.deepEqual([m.question.bindings, m.question.refusals, m.listings, m.executions, m.assemblies, m.comparisons], [1, 0, 0, 0, 0, 0], what);
  assert.deepEqual([m.question.root.comparisons, m.question.root.matches, m.question.revisionComparisons], [1, 0, 0], what);
  assert.equal(m.retain.produce.root.program.executed, 0, what);
  assert.deepEqual(v.log, [], what);
}
/** All of 15 §4: one execution, three assembled items and three equal comparisons, with nothing asked. */
function passes(v: Verified, what: string) {
  assert.equal(v.r.ok, true, what);
  const m = v.meter;
  assert.deepEqual([m.verified, m.listings, m.executions, m.assemblies, m.comparisons, v.log], [1, 1, 1, 3, 3, []], what);
  assert.equal(m.retain.produce.root.program.executed, 6, what);
}

describe("§56 verified offline", () => {
  test("sixteen reports over two programs, two policies and four levels: each passes under its own question alone", () => {
    const questions = WHICH.flatMap((which) => POLICY.flatMap((policy) => LEVELS.map((level) => ({ which, policy, level }))));
    for (const mine of questions) {
      const claim = claimBy(mine);
      for (const other of questions) {
        const what = `${JSON.stringify(mine)} under ${JSON.stringify(other)}`;
        const differs = Number(mine.which !== other.which) + Number(mine.policy !== other.policy) + Number(mine.level !== other.level);
        const v = verifyTolerance(claim, other);
        if (differs === 0) passes(v, what);
        else failsBeforeExecution(v, what);
        assert.equal(v.seen.length, 1, what);
      }
    }
  });

  test("Changed: same Answer and Candidates, an honest report under its own question, refused before execution under the original", () => {
    const original: Question = { policy: "Inclusive" };
    const own: Question = { policy: "Inclusive", supplied: CHANGED };
    const x = itemsOf(toleranceRun(original));
    const y = itemsOf(toleranceRun(own));
    assert.deepEqual([y.answer, y.candidates], [x.answer, x.candidates]);
    for (const k of Object.keys(CHANGED_ITEMS) as Retained4[]) assert.deepEqual(sized(y[k]), CHANGED_ITEMS[k], k);
    const claim = claimOf(y.evaluation, y.basis, y.invocation);
    passes(verifyTolerance(claim, own), "own question");
    const mismatch = verifyTolerance(claim, original);
    failsBeforeExecution(mismatch, "original question");
    // The last raw row ends in i's one-octet Text. Only that octet differs.
    const before = unhex(itemsBy(original).invocation);
    const after = unhex(itemsBy(own).invocation);
    const at = before.findIndex((b, j) => b !== after[j]);
    assert.deepEqual([before[at], after[at]], [0x31, 0x32]);
    assert.deepEqual(before.subarray(at + 1), after.subarray(at + 1));
    assert.equal(mismatch.meter.question.root.comparedOctets, at + 1);
    // A recipient who expects the original Replay stops at step 1, before binding, whichever question they bind.
    for (const o of [own, original]) {
      const v = verifyTolerance({ ...claim, expected: sha(x.replay) }, o);
      assert.equal(v.r.ok, false);
      assert.deepEqual([v.meter.question.digestComparisons, v.meter.question.bindings, v.meter.executions, v.seen], [1, 0, 0, []]);
    }
  });

  test("the original Evaluation over the Changed Basis runs in full, then fails at the Basis comparison", () => {
    const original: Question = { policy: "Inclusive" };
    const x = itemsOf(toleranceRun(original));
    const y = itemsOf(toleranceRun({ policy: "Inclusive", supplied: CHANGED }));
    const claim = claimOf(x.evaluation, y.basis, x.invocation);
    assert.equal(sha(claim.replay), MIXED);
    const v = verifyTolerance(claim, original);
    assert.equal(v.r.ok, false);
    assert.deepEqual([v.meter.question.bindings, v.meter.listings, v.meter.executions, v.meter.assemblies, v.meter.verified], [1, 1, 1, 3, 0]);
    assert.equal(v.meter.retain.produce.root.program.executed, 6);
    decidedByBasis(v.meter, x.evaluation, x.basis, y.basis);
  });
});
