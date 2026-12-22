import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisBytes } from "../src/basis.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { listedBodies, listedAuthentications } from "../src/listed.ts";
import { evaluationHex, C_BODY, O_BODY, O_REF, X, Y } from "./replay-fixture.ts";
import { nineInputs, nineRoot, nineSpec, rColumn, rInputs, SILENCE, SILENCE_REF, X2, Z as ZS } from "./retain-cases.ts";
import { retain } from "./retain-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import { rootHex, type RootSpec } from "./invocation-fixture.ts";
import { R_PROGRAM } from "./produce-fixture.ts";
import { Q_ARG } from "./basis-fixture.ts";
import { check, clean, hex, holding, J, K, LISTED_LIMITS, matchOf, member, oneRecipient, pin, sha, unhex, WITHDRAW_PINS, type Holdings } from "./listed-fixture.ts";
import { labOf } from "./handoff-fixture.ts";

const FOUR_BASIS = hex(basisBytes(retain(nineInputs("z,aa", true, [X], [X2])).r.basis!));
const sorted = (xs: readonly string[]) => [...xs].map(clean).sort((a, b) => Buffer.compare(unhex(a), unhex(b)));
const fifteen = (proofs: readonly string[]) => matchOf(claimOf(evaluationHex({ ...nineSpec("z,aa", true, [X], [X2]), authentications: sorted(proofs) }), FOUR_BASIS, nineRoot("z,aa")), nineInputs("z,aa", true, [X], [X2]));
const MASK15 = [Y, ZS, X2, X];
const MASK7 = [Y, ZS, X2];
const BOTH = () => [pin(J, K, SILENCE_REF), pin(K, J, O_REF)];
const ALL = holding([SILENCE, O_BODY, C_BODY]);
const FIT = { entries: 2, rosters: 4, members: 2, candidates: 12, octets: 2702 } as const;

describe("§15 at masks 15 and 7: every joint limit fits and crosses by one", () => {
  test("the exact fit passes; one less in any limit stops with ExecutionLimit and no result", () => {
    for (const [proofs, authentications] of [[MASK15, 4], [MASK7, 3]] as const) {
      const d = fifteen(proofs);
      const fit = { ...FIT, authentications };
      const c = check(d, () => BOTH(), ALL, { limits: fit });
      assert.ok(c.r.ok);
      for (const k of Object.keys(fit) as (keyof typeof fit)[]) {
        assert.throws(() => check(d, () => BOTH(), ALL, { limits: { ...fit, [k]: fit[k] - 1 } }), ExecutionLimit, k);
      }
    }
  });

  test("stops: entries before the first roster call; rosters as each arrives; the proof count before any lookup", () => {
    const d = fifteen(MASK15);
    const calls = (limits: object) => {
      let rosters = 0;
      let lookups = 0;
      assert.throws(() => check(d, () => { rosters += 1; return BOTH(); }, { get: (r) => { lookups += 1; return ALL.get(r); } }, { limits }), ExecutionLimit);
      return [rosters, lookups];
    };
    assert.deepEqual(calls({ entries: 1 }), [0, 0]);
    assert.deepEqual(calls({ rosters: 3 }), [2, 0]);
    // A throwing resolver is never reached when the proof count crosses.
    assert.throws(() => check(d, () => BOTH(), { get: () => { throw new Error("a lookup"); } }, { limits: { authentications: 3 } }), ExecutionLimit);
  });

  test("a pin mismatch with zero proof allowance is a plain negative; matching pins then cross", () => {
    const d = fifteen(MASK15);
    const wrong = check(d, () => [pin(K, J, O_REF)], ALL, { limits: { authentications: 0 } });
    assert.deepEqual(wrong.r, { ok: false });
    assert.throws(() => check(d, () => BOTH(), ALL, { limits: { authentications: 0 } }), ExecutionLimit);
  });

  test("charge both questions after matching the rosters and indexing proofs, before resolving bodies", () => {
    const d = fifteen(MASK15);
    let calls = 0;
    const mismatch = check(d, () => ++calls === 1 ? BOTH() : [], ALL, { limits: { octets: 0 } });
    assert.deepEqual(mismatch.r, { ok: false });
    assert.equal(calls, 2);
    // 89 octets per question, including the second copy.
    for (const octets of [0, 88, 89, 177, 178]) {
      assert.throws(() => check(d, BOTH, ALL, { limits: { octets } }), ExecutionLimit);
    }
  });

  test("an early failed observation does not prevent a later delivery crossing", () => {
    const d = fifteen(MASK15);
    // Without the silence body the first lookup fails, yet aa's O and C and all of z still deliver.
    const noSilence = holding([O_BODY, C_BODY]);
    const ok = check(d, () => BOTH(), noSilence, { limits: { ...FIT, authentications: 4 } });
    assert.deepEqual(ok.r, { ok: false });
    assert.throws(() => check(d, () => BOTH(), noSilence, { limits: { candidates: 7 } }), ExecutionLimit);
  });

  test("no allowance carries across checks", () => {
    const d = fifteen(MASK15);
    for (let i = 0; i < 3; i += 1) assert.ok(check(d, () => BOTH(), ALL, { limits: { ...FIT, authentications: 4 } }).r.ok);
  });
});

describe("the unedited withdrawal", () => {
  test("84 candidates and 20,442 octets fit; one less crosses", () => {
    const lab = labOf("withdraw");
    const held: Holdings = holding([...lab.evidence.values()].flatMap((e) => [e.o, e.z]));
    const claim = { replay: member("replay"), evaluation: member("evaluation"), basis: member("basis"), invocation: member("invocation") };
    const d = matchOf(claim, oneRecipient("01"));
    const roster = (_c: number, q: string) => [pin(K, J, WITHDRAW_PINS.get(q)!)];
    assert.ok(check(d, roster, held, { limits: { candidates: 84, octets: 20442, entries: 21, rosters: 21, members: 21, authentications: 42 } }).r.ok);
    for (const k of ["candidates", "octets", "entries", "rosters", "members", "authentications"] as const) {
      const fit = { candidates: 84, octets: 20442, entries: 21, rosters: 21, members: 21, authentications: 42 };
      assert.throws(() => check(d, roster, held, { limits: { ...fit, [k]: fit[k] - 1 } }), ExecutionLimit, k);
    }
  });

  test("defaults: LISTED_LIMITS are the 3.20 limits and 4,096 authentications", () => {
    assert.deepEqual({ ...LISTED_LIMITS }, { entries: 1024, rosters: 4096, members: 65536, candidates: 4096, octets: 16777216, authentications: 4096 });
  });
});

/** N names at L's coordinates in one slot; each lists J's silence and K's O with C; the proofs Y, Z, X′ and X. */
function names(n: number) {
  const ns = Array.from({ length: n }, (_, i) => `n${String(i).padStart(2, "0")}`);
  const comp = (name: string) => [name, "53", "50", [], ["54", "07"]] as const;
  const spec: RootSpec = {
    pin: sha(R_PROGRAM), publications: [], args: [Q_ARG], outputs: [0], candidates: [], level: "replay", at: null, batch: false,
    slots: [ns.map(comp)], restrictions: [],
  };
  const root = rootHex(spec);
  const base = nineSpec("z,aa", true, [X], [X2]);
  const evaluation = evaluationHex({
    ...base, invocation: sha(root), revisions: ns.map((x) => [x, "01"] as const), requests: ns.map((x) => ({ ...base.requests[0]!, name: x })),
  });
  // The Basis address is §9's: this isolates the check, as replay §15 does with a changed trust.
  const claim = claimOf(evaluation, FOUR_BASIS, root);
  const recipient = rInputs((log) => ns.flatMap((x) => rColumn(x, { j: true })(log)), [["s", ns.map((_, i) => i)]]);
  return matchOf(claim, recipient);
}

describe("many names sharing a receipt", () => {
  test("bodies and proofs stay at three and four across growing name counts", () => {
    for (const n of [1, 2, 4, 8, 16]) {
      const c = check(names(n), () => BOTH(), ALL);
      assert.ok(c.r.ok, `${n} names`);
      assert.deepEqual([listedBodies(c.r.description), listedAuthentications(c.r.description)], [3, 4]);
    }
  });
});
