// Slice 4.19 (docs/alg2/4-19-replay-coverage.md), evidence 5: every work limit fitted and crossed by
// one with small private lowerings, the stops the brief names, fresh allowances per check and bounded
// growth for many names sharing a receipt.
//
// Derived by hand for §15 at masks 15 and 7 with all three bodies: 2 entries; 4 roster appearances
// (J and K at each name); 2 followed members (O lists C, the silence lists none, at each name);
// 6 lookups, each delivering one body and the first proof of its Ref, so 12 candidates; octets
// 2 × (89 q + 244 silence + 278 O + 239 C + 3 × 167 first proofs) = 2,702. Mask 15 records 4 proofs
// and checks X once more outside those totals; mask 7 records 3. At the unedited withdrawal: 42
// lookups, 84 candidates and 2,103 + 6,072 + 5,253 + 42 × 167 = 20,442 octets.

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
import { check, clean, hex, holding, J, K, LISTED_LIMITS, ListedWork, matchOf, member, oneRecipient, pin, sha, unhex, WITHDRAW_PINS, type Holdings } from "./listed-fixture.ts";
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
      assert.deepEqual([c.meter.demands.demands, c.meter.demands.rosters, c.meter.demands.members, c.meter.demands.candidates, c.meter.demands.octets],
        [2, 4, 2, 12, 2702]);
      assert.deepEqual([c.meter.lookups, c.meter.indexed, c.meter.additional], [6, authentications, authentications - 3]);
      for (const k of Object.keys(fit) as (keyof typeof fit)[]) {
        const m = new ListedWork();
        assert.throws(() => check(d, () => BOTH(), ALL, { limits: { ...fit, [k]: fit[k] - 1 }, meter: m }), ExecutionLimit, k);
        assert.deepEqual([m.passes, m.negatives], [0, 0], `${k}: no result`);
      }
    }
  });

  test("stops: entries before the first roster call; rosters as each arrives; the proof count before any lookup", () => {
    const d = fifteen(MASK15);
    const calls = (limits: object) => {
      const m = new ListedWork();
      let rosters = 0;
      let lookups = 0;
      assert.throws(() => check(d, () => { rosters += 1; return BOTH(); }, { get: (r) => { lookups += 1; return ALL.get(r); } }, { limits, meter: m }), ExecutionLimit);
      return [rosters, lookups, m.indexed];
    };
    assert.deepEqual(calls({ entries: 1 }), [0, 0, 0]);
    assert.deepEqual(calls({ rosters: 3 }), [2, 0, 0]);
    // A throwing resolver is never reached when the proof count crosses.
    const m = new ListedWork();
    assert.throws(() => check(d, () => BOTH(), { get: () => { throw new Error("a lookup"); } }, { limits: { authentications: 3 }, meter: m }), ExecutionLimit);
    assert.deepEqual([m.rosterCalls, m.indexed, m.lookups], [2, 0, 0]);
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
    assert.deepEqual([calls, mismatch.meter.indexed, mismatch.meter.demands.octets], [2, 0, 0]);
    // 89 octets per question, including the second copy. Only 178 reaches a body lookup.
    for (const [octets, charged, lookups] of [[0, 0, 0], [88, 0, 0], [89, 89, 0], [177, 89, 0], [178, 178, 1]] as const) {
      const m = new ListedWork();
      assert.throws(() => check(d, BOTH, ALL, { limits: { octets }, meter: m }), ExecutionLimit);
      assert.deepEqual([m.rosterCalls, m.indexed, m.demands.octets, m.lookups], [2, 4, charged, lookups]);
    }
  });

  test("a shadowed value getter cannot redirect the additional proof check to a different meter", () => {
    const meter = new ListedWork();
    const other = new ListedWork();
    Object.defineProperty(meter.demands, "value", { value: other.demands.value });
    assert.ok(check(fifteen(MASK15), BOTH, ALL, { meter }).r.ok);
    assert.deepEqual([meter.demands.verifications, other.demands.verifications], [7, 0]);
  });

  test("an early failed observation does not prevent a later delivery crossing", () => {
    const d = fifteen(MASK15);
    // Without the silence body the first lookup fails, yet aa's O and C and all of z still deliver.
    const noSilence = holding([O_BODY, C_BODY]);
    const ok = check(d, () => BOTH(), noSilence, { limits: { ...FIT, authentications: 4 } });
    assert.deepEqual(ok.r, { ok: false });
    // Delivered: a null for the silence (its first proof is not delivered with null), then O and C at aa: 4 candidates; the same at z.
    assert.deepEqual([ok.meter.lookups, ok.meter.absent, ok.meter.demands.candidates], [6, 2, 8]);
    const m = new ListedWork();
    assert.throws(() => check(d, () => BOTH(), noSilence, { limits: { candidates: 7 }, meter: m }), ExecutionLimit);
    assert.deepEqual([m.negatives, m.lookups], [0, 6]);
  });

  test("no allowance carries across checks on one meter", () => {
    const d = fifteen(MASK15);
    const m = new ListedWork();
    for (let i = 0; i < 3; i += 1) assert.ok(check(d, () => BOTH(), ALL, { limits: { ...FIT, authentications: 4 }, meter: m }).r.ok);
    assert.deepEqual([m.checks, m.passes, m.demands.candidates, m.demands.octets, m.additional], [3, 3, 36, 3 * 2702, 3]);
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

// ---------------------------------------------------------------------------------------------
// Bounded growth: many names sharing one receipt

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
  test("occurrences, links and lookups grow linearly in names; bodies and proofs stay at three and four", () => {
    const rows: number[][] = [];
    for (const n of [1, 2, 4, 8, 16]) {
      const c = check(names(n), () => BOTH(), ALL);
      assert.ok(c.r.ok, `${n} names`);
      assert.deepEqual([listedBodies(c.r.description), listedAuthentications(c.r.description)], [3, 4]);
      rows.push([n, c.meter.occurrences, c.meter.links, c.meter.lookups, c.meter.additional]);
    }
    // Three occurrences per name, one link per occurrence plus one per proof, three lookups per name, X checked once.
    assert.deepEqual(rows, [1, 2, 4, 8, 16].map((n) => [n, 3 * n, 3 * n + 4, 3 * n, 1]));
  });
});
