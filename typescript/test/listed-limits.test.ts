import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisBytes } from "../src/replay.ts";
import type { Limits } from "../src/limits.ts";
import { ExecutionLimit } from "../src/limits.ts";
import { listedBodies, listedAuthentications } from "../src/internal/listed.ts";
import { evaluationHex, C_BODY, O_BODY, O_REF, X, Y } from "./replay-fixture.ts";
import { nineInputs, nineRoot, nineSpec, rColumn, rInputs, SILENCE, SILENCE_REF, X2, Z as ZS } from "./retain-cases.ts";
import { retain } from "./retain-fixture.ts";
import { claimOf } from "./question-fixture.ts";
import { rootHex, type RootSpec } from "./invocation-fixture.ts";
import { R_PROGRAM } from "./produce-fixture.ts";
import { Q_ARG } from "./basis-fixture.ts";
import { check, clean, hex, holding, J, K, matchOf, member, oneRecipient, pin, sha, unhex, WITHDRAW_PINS, type Holdings } from "./listed-fixture.ts";
import { labOf } from "./handoff-fixture.ts";

const FOUR_BASIS = hex(basisBytes(retain(nineInputs("z,aa", true, [X], [X2])).r.basis!));
const sorted = (xs: readonly string[]) => [...xs].map(clean).sort((a, b) => Buffer.compare(unhex(a), unhex(b)));
const fifteen = (proofs: readonly string[]) => matchOf(claimOf(evaluationHex({ ...nineSpec("z,aa", true, [X], [X2]), authentications: sorted(proofs) }), FOUR_BASIS, nineRoot("z,aa")), nineInputs("z,aa", true, [X], [X2]));
const MASK15 = [Y, ZS, X2, X];
const MASK7 = [Y, ZS, X2];
const BOTH = () => [pin(J, K, SILENCE_REF), pin(K, J, O_REF)];
const ALL = holding([SILENCE, O_BODY, C_BODY]);

describe("§15 at masks 15 and 7: defaults pass and lowered limits stop", () => {
  test("defaults pass; lowered keyColumns, candidates, suppliedOctets, outputOctets and steps stop", () => {
    for (const proofs of [MASK15, MASK7] as const) {
      const d = fifteen(proofs);
      assert.ok(check(d, () => BOTH(), ALL).r.ok);
      for (const limits of [{ keyColumns: 1 }, { candidates: 11 }, { suppliedOctets: 1_000 }, { outputOctets: 100 }, { steps: 3 }] as Limits[]) {
        assert.throws(() => check(d, () => BOTH(), ALL, { limits }), ExecutionLimit, JSON.stringify(limits));
      }
    }
  });

  test("keyColumns stops before the first roster call", () => {
    const d = fifteen(MASK15);
    let rosters = 0;
    assert.throws(() => check(d, () => { rosters += 1; return BOTH(); }, ALL, { limits: { keyColumns: 1 } }), ExecutionLimit);
    assert.equal(rosters, 0);
  });

  test("an early failed observation does not prevent a later delivery crossing", () => {
    const d = fifteen(MASK15);
    const noSilence = holding([O_BODY, C_BODY]);
    assert.deepEqual(check(d, () => BOTH(), noSilence).r, { ok: false });
    assert.throws(() => check(d, () => BOTH(), noSilence, { limits: { candidates: 7 } }), ExecutionLimit);
  });

  test("no allowance carries across checks", () => {
    const d = fifteen(MASK15);
    for (let i = 0; i < 3; i += 1) assert.ok(check(d, () => BOTH(), ALL, { limits: { keyColumns: 2, candidates: 12 } }).r.ok);
  });
});

describe("the unedited withdrawal", () => {
  test("defaults pass; lowered keyColumns, candidates and suppliedOctets stop", () => {
    const lab = labOf("withdraw");
    const held: Holdings = holding([...lab.evidence.values()].flatMap((e) => [e.o, e.z]));
    const claim = { replay: member("replay"), evaluation: member("evaluation"), basis: member("basis"), invocation: member("invocation") };
    const d = matchOf(claim, oneRecipient("01"));
    const roster = (_c: number, q: string) => [pin(K, J, WITHDRAW_PINS.get(q)!)];
    assert.ok(check(d, roster, held).r.ok);
    for (const limits of [{ keyColumns: 20 }, { candidates: 83 }, { suppliedOctets: 10_000 }] as Limits[]) {
      assert.throws(() => check(d, roster, held, { limits }), ExecutionLimit, JSON.stringify(limits));
    }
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
