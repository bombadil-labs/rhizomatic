// Slice 4.20 (docs/alg2/4-20-verify-replay.md), evidence 5: every boundary with small private
// lowerings, mismatches against crossings in both orders, reused meters and reentry, mutated views,
// malformed host replies, propagated exception identity, forged and proxied meters, direct imports
// and each changed module loaded first in a fresh process.
//
// Derived on paper before running. §9's four-proof case at 4.19: six body lookups and six first
// proofs, 12 candidates, and 2 × (89 + 244 + 278 + 239 + 3 × 167) = 2,702 octets. The execution
// repeats the same coverage (the same 12 candidates and 2,702 octets: d body deliveries and
// max(d, k) proofs, here 6 and 6) plus twice H (251) with A (78): 14 candidates and 3,360 octets.
// One at Withdraw with one copy per distinct body per response: 42 bodies, 42 proofs and 15 row
// bodies, 99 candidates and 27,993 octets; member 50 twice at 19 adds one candidate of 218 octets,
// 100 and 28,211. N names sharing O and C, with X and X′ alternating: O has d = N, k = 1 and C has
// d = N, k = 2, so 2N body deliveries and N + max(N, 2) = 2N proofs, linear in N.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import { basisBytes } from "../src/basis.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { replayItemBytes } from "../src/replay.ts";
import { replayRecordEvaluation, replayRecordReplay, replayRecordRoot } from "../src/retain.ts";
import { rootBindingBytes } from "../src/root.ts";
import { VerifyWork, verifyReplay } from "../src/reproduce.ts";
import { verifyReplayFor } from "../src/internal/calls.ts";
import { listedEvidence, LISTED_LIMITS } from "../src/internal/listed.ts";
import { prepareSupply, verifyMeter } from "../src/internal/reproduce.ts";
import { PROGRAM_LIMITS, produceRootWith } from "../src/internal/program.ts";
import { ROOT_LIMITS } from "../src/internal/root.ts";
import { BASIS_LIMITS } from "../src/internal/basis.ts";
import { REPLAY_LIMITS } from "../src/internal/replay.ts";
import { QUESTION_LIMITS } from "../src/internal/question.ts";
import { DEFAULT_SEQUENCE_LIMITS } from "../src/internal/limits.ts";
import { LIMITS as JOINT } from "../src/internal/totals.ts";
import { A as A_BODY, hex, J, K, sha, unhex } from "./hand.ts";
import { C_BODY, evaluationHex, O_BODY, O_REF, X } from "./replay-fixture.ts";
import { H, nineInputs, nineRoot, nineSpec, rColumn, rInputs, SILENCE, SILENCE_REF, X2 } from "./retain-cases.ts";
import { retain, type RetainInputs } from "./retain-fixture.ts";
import { claimOf, itemsOf, type Claim } from "./question-fixture.ts";
import { pin } from "./listed-fixture.ts";
import { collection, heldOf, verifyClaim, type Held, type Verify } from "./reproduce-fixture.ts";
import { member, oneRecipient, WITHDRAW_PINS, FILE } from "./listed-fixture.ts";
import { labOf } from "./handoff-fixture.ts";
import { questionParts } from "./retain-fixture.ts";
import { entriesOf } from "./handoff-fixture.ts";
import { clean } from "./hand.ts";

const BOTH = [pin(J, K, SILENCE_REF), pin(K, J, O_REF)];
const BODIES = collection([SILENCE, O_BODY, C_BODY], (b) => sha(hex(b)));
const FOUR_BASIS = (() => hex(basisBytes(retain(nineInputs("z,aa", true, [X], [X2])).r.basis!)))();
const FOUR = (): Claim => claimOf(evaluationHex(nineSpec("z,aa", true, [X], [X2])), FOUR_BASIS, nineRoot("z,aa"));
const recipient = () => nineInputs("z,aa", true, [X], [X2]);
const HA = heldOf(H, [A_BODY]);
const four = (x: Partial<Verify> = {}) => verifyClaim(FOUR(), recipient(), { rosters: () => BOTH, bodies: BODIES, held: () => HA, ...x });
const crosses = (f: () => unknown) => assert.throws(f, ExecutionLimit);

// One at Withdraw, its holdings by evaluation position.
const LAB = labOf("withdraw");
const utf8Order = (a: string, b: string) => Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
const ORDERED = (() => {
  const seen = new Map<string, { name: string; q: string; number: number }>();
  for (const k of entriesOf("withdraw")) {
    const { component, q } = LAB.questions.get(k)!;
    seen.set(clean(q), { name: component, q: clean(q), number: k });
  }
  return [...seen.values()].map((x) => ({ ...x, ...questionParts(x.q) }))
    .sort((a, b) => utf8Order(a.name, b.name) || utf8Order(a.index, b.index) || Buffer.compare(unhex(a.key), unhex(b.key)));
})();
const withdrawHeld = (p: number): Held => {
  const x = LAB.questions.get(ORDERED[p]!.number)!;
  return heldOf(clean(x.resp), x.candidates);
};
const WITHDRAW_COVERAGE = collection([...LAB.evidence.values()].flatMap((e) => [e.o, e.z]), (b) => sha(hex(b)));
const COMPONENT = new Map([...LAB.questions.values()].map((x) => [clean(x.q), x.component] as const));
const withdraw = (x: Partial<Verify> = {}) => verifyClaim(
  { replay: member("replay"), evaluation: member("evaluation"), basis: member("basis"), invocation: member("invocation") }, oneRecipient("01"),
  { rosters: (_c, q) => (COMPONENT.has(q) ? [pin(K, J, WITHDRAW_PINS.get(q)!)] : null), bodies: WITHDRAW_COVERAGE, held: withdrawHeld, ...x },
);
const joint = (over: Partial<typeof JOINT>) => ({ sequence: { ...DEFAULT_SEQUENCE_LIMITS, joint: { ...JOINT, ...over } } });

describe("work: fit and cross each limit by one", () => {
  test("§9's four-proof case: 4.19 fits 12 candidates and 2,702 octets; the execution 14 candidates and 3,360 octets", () => {
    const v = four();
    assert.equal(v.r.ok, true);
    assert.deepEqual([v.meter.listed.demands.candidates, v.meter.listed.demands.octets], [12, 2702]);
    assert.deepEqual([v.meter.bodyDeliveries, v.meter.proofDeliveries], [6, 6]);
    const listed = (over: object) => ({ listed: { ...LISTED_LIMITS, ...over } });
    assert.equal(four({ limits: listed({ candidates: 12, octets: 2702 }) }).r.ok, true);
    crosses(() => four({ limits: listed({ candidates: 11 }) }));
    crosses(() => four({ limits: listed({ octets: 2701 }) }));
    assert.equal(four({ limits: joint({ candidates: 14, octets: 3360 }) }).r.ok, true);
    crosses(() => four({ limits: joint({ candidates: 13 }) }));
    crosses(() => four({ limits: joint({ octets: 3359 }) }));
  });

  test("nested meter getters cannot redirect execution or comparison work", () => {
    for (const [part, key] of [["retain", "produce"], ["items", "equalityOctets"], ["bases", "equalityOctets"]] as const) {
      const meter = new VerifyWork();
      Object.defineProperty(meter[part], key, { get() { throw new Error("read a shadowed " + key); } });
      const v = four({ meter });
      assert.equal(v.r.ok, true);
      assert.equal(meter.comparedOctets, 1286 + 858 + 98);
    }
  });

  test("the sequence allowance is fixed before a roster callback can change it", () => {
    const limits = joint({ candidates: 13 });
    crosses(() => four({ limits, rosters: () => {
      limits.sequence.joint.candidates = 14;
      return BOTH;
    } }));
  });

  test("One at Withdraw: 99 candidates and 27,993 octets; member 50 twice at 19 needs 100 and 28,211", () => {
    assert.equal(withdraw({ limits: joint({ candidates: 99, octets: 27993 }) }).r.ok, true);
    crosses(() => withdraw({ limits: joint({ candidates: 98 }) }));
    crosses(() => withdraw({ limits: joint({ octets: 27992 }) }));
    const twice = (p: number) => (p === 19 ? heldOf(hex(withdrawHeld(19).response!), [FILE[50]!, FILE[50]!]) : withdrawHeld(p));
    assert.equal(withdraw({ held: twice, limits: joint({ candidates: 100, octets: 28211 }) }).r.ok, true);
    crosses(() => withdraw({ held: twice, limits: joint({ candidates: 99 }) }));
    crosses(() => withdraw({ held: twice, limits: joint({ octets: 28210 }) }));
  });

  test("the question allowance, the root, the Basis and both retained items fit and cross by one", () => {
    // Two q of 89 octets.
    assert.equal(four({ limits: { question: { questions: 178 } } }).r.ok, true);
    crosses(() => four({ limits: { question: { questions: 177 } } }));
    assert.equal(four({ limits: { root: { ...ROOT_LIMITS, octets: 160 } } }).r.ok, true);
    crosses(() => four({ limits: { root: { ...ROOT_LIMITS, octets: 159 } } }));
    assert.equal(four({ limits: { basis: { ...BASIS_LIMITS, octets: 858 } } }).r.ok, true);
    crosses(() => four({ limits: { basis: { ...BASIS_LIMITS, octets: 857 } } }));
    // The evaluation (1,286 octets) and Replay (98) share the retained octet ceiling.
    assert.equal(four({ limits: { retained: { ...REPLAY_LIMITS, octets: 1286 } } }).r.ok, true);
    crosses(() => four({ limits: { retained: { ...REPLAY_LIMITS, octets: 1285 } } }));
    assert.equal(four({ limits: { retained: { ...REPLAY_LIMITS, authentications: 4 } } }).r.ok, true);
    crosses(() => four({ limits: { retained: { ...REPLAY_LIMITS, authentications: 3 } } }));
    // R's operand rows: the key Set r (one row) at the read, then the read's one row at the projection.
    assert.equal(four({ limits: { program: { ...PROGRAM_LIMITS, operandRows: 2 } } }).r.ok, true);
    crosses(() => four({ limits: { program: { ...PROGRAM_LIMITS, operandRows: 1 } } }));
    // A raised limit is refused.
    assert.throws(() => four({ limits: { question: { questions: QUESTION_LIMITS.questions + 1 } } }), TypeError);
    assert.throws(() => four({ limits: joint({ candidates: JOINT.candidates + 1 }) }), TypeError);
  });

  test("mismatches against crossings, both orders", () => {
    // A context mismatch precedes the question allowance; a match crosses it.
    const ctx = four({ limits: { question: { questions: 0 } }, context: valueOf(reviewed()) });
    assert.equal(ctx.r.ok, false);
    assert.deepEqual([ctx.meter.question.contexts, ctx.meter.question.questions], [1, 0]);
    crosses(() => four({ limits: { question: { questions: 0 } } }));
    // A roster mismatch at the first entry precedes the proof ceiling; agreement crosses it.
    const wrong = four({ rosters: () => [pin(K, J, O_REF)], limits: { listed: { ...LISTED_LIMITS, authentications: 0 } } });
    assert.equal(wrong.r.ok, false);
    crosses(() => four({ limits: { listed: { ...LISTED_LIMITS, authentications: 0 } } }));
    // A pin miss in the run precedes its first delivery; a match crosses the joint candidates.
    const root = nineRootWith("z,aa", A_REF_KEY_FLIP);
    const flipped = claimOf(evaluationHex({ ...nineSpec("z,aa", true, [X], [X2]), invocation: sha(root) }), FOUR_BASIS, root);
    const miss = verifyClaim(flipped, { ...recipient(), args: () => [["r", pairValue(A_REF_KEY_FLIP)]] }, {
      rosters: () => BOTH, bodies: BODIES, held: () => HA, limits: joint({ candidates: 0 }),
    });
    assert.equal(miss.r.ok, false);
    assert.deepEqual([miss.meter.misses, miss.meter.lookups], [1, 0]);
    crosses(() => four({ limits: joint({ candidates: 0 }) }));
    // Extras fail before assembly; a passing run crosses the retained ceiling.
    const noKey = nineRootWith("z,aa", EMPTY_ARG);
    const noKeyBasis = hex(basisBytes(retain({ ...recipient(), args: () => [["r", emptyArg()]] }).r.basis!));
    const extras = claimOf(evaluationHex({ ...nineSpec("z,aa", true, [X], [X2]), invocation: sha(noKey) }), noKeyBasis, noKey);
    const extra = verifyClaim(extras, { ...recipient(), args: () => [["r", emptyArg()]] }, {
      rosters: () => BOTH, bodies: BODIES, held: () => HA, limits: { retained: { ...REPLAY_LIMITS, octets: 0 } },
    });
    assert.equal(extra.r.ok, false);
    assert.deepEqual([extra.meter.assemblies, extra.meter.retain.assemblies], [0, 0]);
    crosses(() => four({ limits: { retained: { ...REPLAY_LIMITS, octets: 0 } } }));
  });
});

import { pairValue } from "./root-fixture.ts";
import { A_REF_KEY_FLIP, EMPTY_ARG, nineRootWith } from "./reproduce-cases.ts";
import { reviewed, valueOf } from "./question-fixture.ts";
const emptyArg = () => pairValue(EMPTY_ARG);

describe("growth: many positions sharing one body", () => {
  test("48 names share O and C with X and X′ alternating: 96 body deliveries and 96 proofs, one answer per name", () => {
    const n = 48;
    const names = Array.from({ length: n }, (_, i) => `n${String(i).padStart(2, "0")}`);
    const o: RetainInputs = rInputs((log) => names.flatMap((name, i) => rColumn(name, { cProofs: i % 2 === 0 ? [X] : [X2] })(log)),
      [["s", names.map((_, i) => i)]]);
    const p = retain(o);
    assert.ok(p.r.record !== null);
    const rec = p.r.record!;
    const claim: Claim = {
      replay: hex(replayItemBytes(replayRecordReplay(rec))), evaluation: hex(replayItemBytes(replayRecordEvaluation(rec))),
      basis: hex(basisBytes(p.r.basis!)), invocation: hex(rootBindingBytes(replayRecordRoot(rec))),
    };
    const v = verifyClaim(claim, o, { rosters: () => [pin(K, J, O_REF)], bodies: collection([O_BODY, C_BODY], (b) => sha(hex(b))), held: () => HA });
    assert.equal(v.r.ok, true);
    assert.deepEqual([v.meter.indexed, v.meter.matched, v.meter.answers, v.meter.lookups, v.meter.bodyDeliveries, v.meter.proofDeliveries],
      [n, n, n, 2 * n, 2 * n, 2 * n]);
    // At 4.19: one first proof per lookup; X′ is the one additional proof checked once.
    assert.deepEqual([v.meter.listed.lookups, v.meter.listed.additional], [2 * n, 1]);
    // The final comparisons examine each item once.
    assert.equal(v.meter.comparedOctets, unhex(claim.evaluation).length + unhex(claim.basis).length + 98);
  });
});

describe("host boundaries", () => {
  test("reused meters accumulate; allowances are fresh, even on reentry from a decision", () => {
    const meter = new VerifyWork();
    const limits = { listed: { ...LISTED_LIMITS, candidates: 12 }, ...joint({ candidates: 14 }) };
    let inner: ReturnType<typeof four> | null = null;
    const outer = verifyClaim(FOUR(), {
      ...recipient(),
      decide: () => {
        if (inner === null) inner = four({ meter, limits });
        return true;
      },
    }, { rosters: () => BOTH, bodies: BODIES, held: () => HA, meter, limits });
    assert.equal(outer.r.ok, true);
    assert.equal(inner!.r.ok, true);
    assert.deepEqual([meter.checks, meter.verified, meter.matched, meter.answers, meter.bodyDeliveries], [2, 2, 4, 4, 12]);
    assert.equal(four({ meter, limits }).r.ok, true);
    assert.equal(meter.checks, 3);
  });

  test("a response view with a real extent inside a larger buffer; a later callback rewriting an earlier reply changes nothing", () => {
    const h = unhex(H);
    const buffer = new Uint8Array(h.length + 16).fill(0xee);
    buffer.set(h, 8);
    const view = buffer.subarray(8, 8 + h.length);
    const a = new Uint8Array(A_BODY);
    let calls = 0;
    const v = four({
      held: () => {
        calls += 1;
        if (calls === 2) {
          view.fill(0);
          a.fill(0);
        }
        return { response: view, candidates: [a] };
      },
    });
    // The second reply is already zeroed, so it fails; the first was copied before the second call.
    assert.equal(v.r.ok, false);
    let n = 0;
    const fresh = () => {
      const b = new Uint8Array(buffer);
      b.set(h, 8);
      return b.subarray(8, 8 + h.length);
    };
    const replies: Uint8Array[] = [];
    const w = four({
      held: () => {
        n += 1;
        const r = fresh();
        replies.push(r);
        if (n === 2) replies[0]!.fill(0);
        return { response: r, candidates: [new Uint8Array(A_BODY)] };
      },
    });
    assert.equal(w.r.ok, true);
  });

  test("malformed host replies throw TypeError with no result", () => {
    assert.throws(() => four({ held: () => 42 as never }), TypeError);
    assert.throws(() => four({ held: () => ({ response: "x", candidates: [] }) as never }), TypeError);
    assert.throws(() => four({ held: () => ({ response: unhex(H), candidates: "x" }) as never }), TypeError);
    assert.throws(() => four({ rosters: () => "x" as never }), TypeError);
    assert.throws(() => four({ bodies: () => 42 as never }), TypeError);
  });

  test("host exceptions propagate by identity from the answer, roster, resolver and decision functions", () => {
    const thrown = { mark: "host" };
    const raise = () => {
      throw thrown;
    };
    for (const x of [{ held: raise }, { rosters: raise }, { bodies: raise }] as Partial<Verify>[]) {
      assert.throws(() => four(x), (e) => e === thrown);
    }
    assert.throws(() => verifyClaim(FOUR(), { ...recipient(), decide: raise as never }, { rosters: () => BOTH, bodies: BODIES, held: () => HA }),
      (e) => e === thrown);
  });

  test("preflight order: meter, limits, then the roster, resolver and answer functions, before 4.18's own checks", () => {
    const items = itemsOf(FOUR());
    const r = recipient();
    const call = (meter: unknown, roster: unknown, resolve: unknown, answer: unknown, limits?: unknown, expected: unknown = items.expected) => () =>
      verifyReplayFor(expected, items.replay, items.evaluation, items.basis, items.invocation, r.selection(), r.args(), r.answers, [], "replay", false, null,
        [], [], [], () => true, undefined, roster, resolve, answer, meter, limits);
    const f = () => null;
    assert.throws(call({}, 1, 1, 1), /VerifyWork/);
    assert.throws(call(new Proxy(new VerifyWork(), {}), f, f, f), /VerifyWork/);
    assert.throws(call(new VerifyWork(), 1, 1, 1, { question: { questions: -1 } }), /lowered/);
    assert.throws(call(new VerifyWork(), 1, 1, 1), /roster/);
    assert.throws(call(new VerifyWork(), f, 1, 1), /resolver/);
    assert.throws(call(new VerifyWork(), f, f, 1), /answer/);
    // Then 4.18: the expected digest.
    assert.throws(call(new VerifyWork(), f, f, f, undefined, new Uint8Array(31)), /32 octets/);
    // The public entry with a forged meter.
    assert.throws(() => verifyReplay(items.expected, items.replay, items.evaluation, items.basis, items.invocation, r.selection(), [], [], [], "replay",
      false, null, [], [], [], () => true, undefined as never, f as never, f as never, f as never, Object.create(VerifyWork.prototype)), TypeError);
  });

  test("direct imports: no private transition without the key", () => {
    const key = Symbol("calls");
    assert.throws(() => verifyMeter(key, new VerifyWork()), TypeError);
    assert.throws(() => listedEvidence(key, {}), TypeError);
    assert.throws(() => prepareSupply(key, {} as never, {} as never, {}, 0, () => null, {}), TypeError);
    assert.throws(() => produceRootWith({} as never, [], [], [], "answer", null, [], [], [], () => true, {} as never, {} as never, PROGRAM_LIMITS, key,
      false, DEFAULT_SEQUENCE_LIMITS, { objects: [] }), TypeError);
  });

  test("each changed module loads first in a fresh process and the entry still runs", () => {
    for (const first of ["internal/basis", "internal/replay", "internal/program", "internal/calls", "internal/listed", "internal/reproduce", "reproduce", "listed", "retain", "produce"]) {
      const probe = spawnSync(process.execPath, ["--input-type=module", "-e", `
        const load = name => import(new URL(name + ".ts", ${JSON.stringify(new URL("../src/", import.meta.url))}));
        await load(${JSON.stringify(first)});
        const { verifyReplay, VerifyWork } = await load("reproduce");
        const { loweredVerify } = await load("internal/reproduce");
        if (typeof verifyReplay !== "function") throw new Error("missing entry");
        const limits = loweredVerify(undefined);
        if (limits.listed.candidates !== 4096 || limits.question.questions !== 16777216) throw new Error("defaults");
        let threw = false;
        try { verifyReplay(new Uint8Array(32), {}, {}, {}, {}, {}, [], [], [], "replay", false, null, [], [], [], () => true, {}, () => null, () => null, () => null, new VerifyWork()); }
        catch (e) { threw = e instanceof TypeError; }
        if (!threw) throw new Error("a forged item is a TypeError");
      `], { timeout: 30_000, encoding: "utf8" });
      assert.equal(probe.status, 0, first + ": " + probe.stderr);
    }
  });
});
