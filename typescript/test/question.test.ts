// Slice 4.18 (docs/alg2/4-18-replay-question.md), evidence 1: vectors/alg2/replay.md §12. Every
// claim (root, evaluation, Replay) is built by the hand encoders before any check, and every one of
// the 2,304 decisions is predicted by hand from the five choices alone: a context mismatch first,
// then the parent, then the revision list. The witness must agree decision by decision and stop at
// the predicted step, which the counters show.
//
// Which revision does C inherit when Filter stays idle? Its chosen parent's: the root's changed list
// narrows the parent at position 0 or 1 to C whether or not the call runs, so binding checks C
// against that parent and the evaluation must list C at the parent's revision. A recipient who
// gives C the other revision fails binding at instructions[1]/slots[0].

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, test } from "node:test";
import { evaluationHex, replayHex, type EvaluationSpec } from "./replay-fixture.ts";
import { hex, sha, unhex } from "./hand.ts";
import { selectionOf, FILTER } from "./root-fixture.ts";
import { RELAY } from "./root-fixture.ts";
import {
  ask, checkMatch, claimOf, EMPTY, itemsOf, relayBasis, relayRecipient, relayRoot, reviewed, type Claim, type Recipient,
} from "./question-fixture.ts";

// ---------------------------------------------------------------------------------------------
// By hand

const TWELVE = {
  rows: {
    A: {
      invocation: [184, "60ea568ce34beb0e213ee2aeceb337e0434b9237c49e2e60a1840272802897f7"],
      evaluation: [91, "5971913f0e706c5ec5e4ee80a430099b34b6a72186c0394583e97148bf9cabf1"],
      replay: [98, "8be239b8fcfdb6b0202489ad10dd0be606786d16a2c397f162c1018ada4c0bd8"],
    },
    B: {
      invocation: [184, "9ad274b06e50f0ab3736946926b3c5d802cd24b6c8339197a7d0d77fe3255328"],
      evaluation: [91, "b89bb0ab4b3841c0c42271d4791516e45535d0c41ef6ddf9ab2b85e0d9569f2f"],
      replay: [98, "718fffd31249606ef1efe34340c1be0de0baddf31f2ef8914d67c5bbff3c5aa3"],
    },
  },
  decisions: "16182b11ad09a61924a60348d4d13611b8acd3431e3c9aa670666ef22c330fc6",
  all: {
    evaluation: [12384, "77b9469331c887e0ef9a63034a5defa281205beb19046485928caeb4769af06e"],
    replay: [9408, "c7e967edce35fa175a1779f3d919543adeb92bcae5294bc576921560900b9e2c"],
  },
  matched: {
    evaluation: [3096, "a836ceb670979f0c19c69e1bae39a825d33e135e44ceb91d2191b029799f53df"],
    replay: [2352, "892ceb7b9e3119de3a4c1608f8e3530fef6dedc329896dfa51a64fb8157328c3"],
  },
} as const;
const BASIS = [194, "9968e5ddc5148e2b1eda97bb42399c6cf26434eba2aee939915317848cc44a4e"] as const;
const CONTEXTS = [EMPTY, reviewed(), reviewed("checked external grant")] as const;
const REVS = ["11", "12"] as const;
/** Step 4 of §12: after A and B nothing, C 11, C 12, then both C 11 and D 11. */
const TAILS: readonly (readonly (readonly [string, string])[])[] = [[], [["C", "11"]], [["C", "12"]], [["C", "11"], ["D", "11"]]];

const RELAY_BASIS = relayBasis();

interface ClaimCase {
  readonly parent: 0 | 1;
  readonly a: string;
  readonly b: string;
  readonly tail: number;
  readonly context: number;
  readonly claim: Claim;
}
const specOf = (root: string, a: string, b: string, tail: readonly (readonly [string, string])[], context: string): EvaluationSpec => ({
  invocation: sha(root), revisions: [["A", a], ["B", b], ...tail], context, requests: [], authentications: [],
});
const ROOTS = [relayRoot({ parent: 0 }), relayRoot({ parent: 1 })] as const;
/** The 96 claims of §12 in enumeration order. */
const CLAIMS: readonly ClaimCase[] = (() => {
  const out: ClaimCase[] = [];
  for (const parent of [0, 1] as const) for (const a of REVS) for (const b of REVS) for (let tail = 0; tail < 4; tail += 1) for (let context = 0; context < 3; context += 1) {
    const evaluation = evaluationHex(specOf(ROOTS[parent], a, b, TAILS[tail]!, CONTEXTS[context]!));
    out.push({ parent, a, b, tail, context, claim: claimOf(evaluation, RELAY_BASIS, ROOTS[parent]) });
  }
  return out;
})();
interface Choice {
  readonly parent: 0 | 1;
  readonly a: string;
  readonly b: string;
  readonly context: number;
}
/** The 24 recipient choices of §12 in the same order, omitting step 4. */
const CHOICES: readonly Choice[] = (() => {
  const out: Choice[] = [];
  for (const parent of [0, 1] as const) for (const a of REVS) for (const b of REVS) for (let context = 0; context < 3; context += 1) out.push({ parent, a, b, context });
  return out;
})();
const recipientOf = (c: Choice, o: Partial<Parameters<typeof relayRecipient>[0]> = {}): Recipient =>
  relayRecipient({ parent: c.parent, a: c.a, b: c.b, context: CONTEXTS[c.context], ...o });

type Verdict = "context" | "invocation" | "revisions" | "match";
/** The hand prediction: context first, then the parent in the invocation, then the revision list. */
function predict(k: ClaimCase, c: Choice): Verdict {
  if (k.context !== c.context) return "context";
  if (k.parent !== c.parent) return "invocation";
  const cRevision = c.parent === 0 ? c.a : c.b;
  const tail = TAILS[k.tail]!;
  const same = k.a === c.a && k.b === c.b && tail.length === 1 && tail[0]![1] === cRevision;
  return same ? "match" : "revisions";
}
/** Which step stopped, from the counters alone. */
function stage(a: ReturnType<typeof ask>): Verdict {
  const m = a.meter;
  if (a.r.ok) return "match";
  if (m.bindings === 0) {
    assert.equal(m.contexts, 1);
    return "context";
  }
  assert.equal(m.refusals, 0);
  if (m.root.matches === 0) {
    assert.deepEqual([m.root.comparisons, m.names, m.built], [1, 0, 0]);
    return "invocation";
  }
  assert.equal(m.built, 0);
  return "revisions";
}

describe("§12: which parent did the recipient authorize?", () => {
  test("by hand: both rows of the first table and the decision stream predicted from the choices alone", () => {
    const rows = [["A", 0, "11"], ["B", 1, "12"]] as const;
    for (const [name, parent, c] of rows) {
      const root = ROOTS[parent];
      const ev = evaluationHex(specOf(root, "11", "12", [["C", c]], EMPTY));
      const rp = replayHex(sha(ev), BASIS[1]);
      const x = TWELVE.rows[name];
      assert.deepEqual([unhex(root).length, sha(root)], x.invocation);
      assert.deepEqual([unhex(ev).length, sha(ev)], x.evaluation);
      assert.deepEqual([unhex(rp).length, sha(rp)], x.replay);
    }
    const tally = { context: 0, invocation: 0, revisions: 0, match: 0 };
    const stream = createHash("sha256");
    const owners = new Set<number>();
    CLAIMS.forEach((k, i) => {
      for (const c of CHOICES) {
        const v = predict(k, c);
        tally[v] += 1;
        stream.update(Uint8Array.of(v === "match" ? 1 : 0));
        if (v === "match") {
          assert.ok(!owners.has(i), "each match belongs to a different claim");
          owners.add(i);
        }
      }
    });
    assert.deepEqual(tally, { context: 1536, invocation: 384, revisions: 360, match: 24 });
    assert.equal(stream.digest("hex"), TWELVE.decisions);
    // The two roots differ first at octet 174, the parent position.
    const [x, y] = [unhex(ROOTS[0]), unhex(ROOTS[1])];
    assert.equal(x.findIndex((b, i) => b !== y[i]), 174);
  });

  test("the concatenations of all 96 claims and of the 24 with a match", () => {
    const sums = (ks: readonly ClaimCase[], kind: "evaluation" | "replay") => {
      const all = ks.map((k) => k.claim[kind]).join("");
      return [all.length / 2, sha(all)];
    };
    const matchedClaims = CLAIMS.filter((k) => CHOICES.some((c) => predict(k, c) === "match"));
    assert.equal(matchedClaims.length, 24);
    assert.deepEqual(sums(CLAIMS, "evaluation"), TWELVE.all.evaluation);
    assert.deepEqual(sums(CLAIMS, "replay"), TWELVE.all.replay);
    assert.deepEqual(sums(matchedClaims, "evaluation"), TWELVE.matched.evaluation);
    assert.deepEqual(sums(matchedClaims, "replay"), TWELVE.matched.replay);
  });

  test("all 2,304 comparisons: each decision and the step that stopped it agree with the prediction; every match inspected", () => {
    const stream = createHash("sha256");
    const tally = { context: 0, invocation: 0, revisions: 0, match: 0 };
    for (const k of CLAIMS) {
      const items = itemsOf(k.claim);
      for (const c of CHOICES) {
        const want = predict(k, c);
        const a = ask(items, recipientOf(c));
        const got = stage(a);
        assert.equal(got, want, `claim ${JSON.stringify([k.parent, k.a, k.b, k.tail, k.context])} choice ${JSON.stringify(c)}`);
        tally[got] += 1;
        stream.update(Uint8Array.of(a.r.ok ? 1 : 0));
        if (got === "invocation") assert.equal(a.meter.root.comparedOctets, 175, "through the first difference at octet 174");
        if (a.r.ok) {
          // A, B, C in order at table positions 0, 1, 2; D stays out; no request.
          checkMatch(a, items, k.claim, { columns: [0, 1, 2], requests: [] });
          assert.deepEqual([a.meter.appearances, a.meter.names, a.meter.built], [3, 3, 0]);
        }
      }
    }
    assert.deepEqual(tally, { context: 1536, invocation: 384, revisions: 360, match: 24 });
    assert.equal(stream.digest("hex"), TWELVE.decisions);
  });

  test("D is a real but unbound column: in the table and the claim it loses the match; dropped from the table it changes nothing", () => {
    const k = CLAIMS.find((x) => x.parent === 1 && x.a === "11" && x.b === "12" && x.context === 0 && x.tail === 2)!;
    const withD = CLAIMS.find((x) => x.parent === 1 && x.a === "11" && x.b === "12" && x.context === 0 && x.tail === 3)!;
    const c: Choice = { parent: 1, a: "11", b: "12", context: 0 };
    for (const d of [true, false]) {
      assert.ok(ask(itemsOf(k.claim), recipientOf(c, { d })).r.ok);
      const a = ask(itemsOf(withD.claim), recipientOf(c, { d }));
      assert.deepEqual([a.r.ok, a.meter.names, a.meter.revisionComparisons], [false, 3, 1]);
    }
  });

  test("the table reversed with positions adjusted: the same decisions; each revision reaches its own original column", () => {
    for (const k of CLAIMS.filter((x) => x.context === 0 && x.tail === 1)) {
      const items = itemsOf(k.claim);
      for (const c of CHOICES.filter((x) => x.context === 0)) {
        const a = ask(items, recipientOf(c, { reversed: true }));
        assert.equal(stage(a), predict(k, c));
        if (a.r.ok) checkMatch(a, items, k.claim, { columns: [3, 2, 1], requests: [] });
      }
    }
  });

  test("only C's revision changed on each side: the claim loses at the revision list, the recipient at binding instructions[1]/slots[0]", () => {
    // Parent B with A 11 and B 12: the claim lists C 12.
    const good = CLAIMS.find((x) => x.parent === 1 && x.a === "11" && x.b === "12" && x.context === 0 && x.tail === 2)!;
    const claimSide = CLAIMS.find((x) => x.parent === 1 && x.a === "11" && x.b === "12" && x.context === 0 && x.tail === 1)!;
    const c: Choice = { parent: 1, a: "11", b: "12", context: 0 };
    assert.ok(ask(itemsOf(good.claim), recipientOf(c)).r.ok);
    const a = ask(itemsOf(claimSide.claim), recipientOf(c));
    assert.equal(stage(a), "revisions");
    // The third revision comparison is C's revision, after its name.
    assert.deepEqual([a.meter.revisionComparisons, a.meter.root.matches], [1 + 2 * 3, 1]);
    const b = ask(itemsOf(good.claim), recipientOf(c, { c: "11" }));
    assert.equal(b.r.ok, false);
    assert.deepEqual([b.meter.bindings, b.meter.refusals, b.meter.root.refusals, b.meter.root.roots], [1, 1, 1, 0]);
    assert.ok(!b.seen.some((d) => d.kind === "slot" && d.path.length > 0), "binding stopped before C's slot decision");
  });
});

describe("§12: address swaps and the recipient's own choices", () => {
  const rowA = CLAIMS.find((x) => x.parent === 0 && x.a === "11" && x.b === "12" && x.context === 0 && x.tail === 1)!;
  const rowB = CLAIMS.find((x) => x.parent === 1 && x.a === "11" && x.b === "12" && x.context === 0 && x.tail === 2)!;
  const choiceA: Choice = { parent: 0, a: "11", b: "12", context: 0 };
  const choiceB: Choice = { parent: 1, a: "11", b: "12", context: 0 };

  test("a self-consistent replacement fails at the fixed expected digest, before binding", () => {
    for (const [from, to, c] of [[rowA, rowB, choiceB], [rowB, rowA, choiceA]] as const) {
      assert.ok(ask(itemsOf(to.claim), recipientOf(c)).r.ok, "the replacement matches its own digest");
      const a = ask(itemsOf({ ...to.claim, expected: sha(from.claim.replay) }), recipientOf(c));
      assert.deepEqual([a.r.ok, a.meter.digestComparisons, a.meter.contexts, a.meter.bindings], [false, 1, 0, 0]);
      assert.ok(a.meter.digestOctets >= 1 && a.meter.digestOctets <= 32);
      assert.deepEqual(a.seen, []);
    }
  });

  test("Replay fixed with the other evaluation, or the evaluation fixed with the other invocation: the respective address fails", () => {
    const otherEvaluation = ask(itemsOf({ ...rowA.claim, evaluation: rowB.claim.evaluation }), recipientOf(choiceA));
    assert.deepEqual([otherEvaluation.r.ok, otherEvaluation.meter.digestComparisons, otherEvaluation.meter.bindings], [false, 2, 0]);
    // Both rows use identical Basis bytes, so the Basis link holds and the invocation link fails.
    assert.equal(rowA.claim.basis, rowB.claim.basis);
    const otherInvocation = ask(itemsOf({ ...rowA.claim, invocation: rowB.claim.invocation }), recipientOf(choiceA));
    assert.deepEqual([otherInvocation.r.ok, otherInvocation.meter.digestComparisons, otherInvocation.meter.bindings], [false, 4, 0]);
    assert.ok(otherInvocation.meter.digestOctets > 96 && otherInvocation.meter.digestOctets <= 128, "three whole links, then the fourth through its first difference");
  });

  test("Filter supplied directly, another trust coordinate, the unused z or a denied flow to Filter each lose the match", () => {
    const items = itemsOf(rowA.claim);
    assert.ok(ask(items, recipientOf(choiceA)).r.ok);
    const direct = ask(items, { ...recipientOf(choiceA), selection: () => selectionOf(RELAY, [FILTER]) });
    assert.deepEqual([direct.r.ok, direct.meter.root.roots, direct.meter.root.matches], [false, 1, 0]);
    const trust = ask(items, recipientOf(choiceA, { choice: "08" }));
    assert.deepEqual([trust.r.ok, trust.meter.root.roots, trust.meter.root.matches], [false, 1, 0]);
    // Accepting that coordinate still names a different invocation: the claim built for it differs.
    assert.notEqual(relayRoot({ parent: 0, choice: "08" }), relayRoot({ parent: 0 }));
    const z = ask(items, recipientOf(choiceA, { z: true }));
    assert.deepEqual([z.r.ok, z.meter.root.roots, z.meter.root.matches], [false, 1, 0]);
    const flow = ask(items, recipientOf(choiceA, { decide: (d) => d.kind !== "argument" }));
    assert.deepEqual([flow.r.ok, flow.meter.refusals, flow.meter.root.roots], [false, 1, 0]);
    assert.deepEqual(flow.seen.at(-1), { kind: "argument", path: [], ordinal: 1 }, "the idle flow to Filter at instruction 1 is decided and denied");
  });

  test("deny each decision of a matching binding in turn: every denial is a negative answer with no root", () => {
    const items = itemsOf(rowA.claim);
    const base = ask(items, recipientOf(choiceA));
    assert.ok(base.r.ok);
    assert.ok(base.seen.length >= 4);
    for (let i = 0; i < base.seen.length; i += 1) {
      let n = 0;
      const a = ask(items, recipientOf(choiceA, { decide: () => n++ !== i }));
      assert.deepEqual([a.r.ok, a.meter.refusals, a.meter.root.roots, a.seen.length], [false, 1, 0, i + 1], `denial ${i}`);
      assert.deepEqual(Object.keys(a.r), ["ok"], "a negative answer alone");
    }
  });

  test("A and B both at 11: the two parent choices give distinct invocations although C's revision agrees", () => {
    const k = CLAIMS.find((x) => x.parent === 0 && x.a === "11" && x.b === "11" && x.context === 0 && x.tail === 1)!;
    const a = ask(itemsOf(k.claim), recipientOf({ parent: 1, a: "11", b: "11", context: 0 }));
    assert.equal(stage(a), "invocation");
    assert.ok(ask(itemsOf(k.claim), recipientOf({ parent: 0, a: "11", b: "11", context: 0 })).r.ok);
  });
});
