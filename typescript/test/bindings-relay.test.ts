// Slice 4.31 (docs/alg2/4-31-bindings.md), evidence 1 and 2: Relay of vectors/alg2/replay.md §59 run
// through the interface of each level, verified offline, then under one changed recipient choice at
// a time. Every expected item comes from the hand model of ./bindings-fixture.ts (./bindings.test.ts
// checks it against §59 with no run).
//
// Derivation, for the Rust export, of where each single change stops (15 §4, 4.18):
//   context    compared before binding: no binding, no decision.
//   digits     outputs and candidates together gain or lose two ordinals: lengths differ, 0 octets.
//   level      the four Texts have 6, 10, 5 and 6 letters. Only Replay under a recipient who wants
//              Answer keeps the length; it stops at the first letter.
//   published  37 octets longer or shorter: 0 octets.
//   parent     one octet, 0 or 1. The components' revisions are absent from the root, so the root
//              differs only there, even when C's revision changes too.
//   b          the root matches. With parent 0 only B's revision differs. With parent 1 C's does too,
//              but B is first: count, A, 11, B, then its revision is comparison five.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { observationField, observationForm, observationLabels } from "../src/observation.ts";
import { runComponent, runDeclaredAt, runResults, type Decision } from "../src/program.ts";
import { rootBindingBytes } from "../src/root.ts";
import { arrayItems, checkRecord } from "./retain-fixture.ts";
import { ask, checkMatch, itemsOf } from "./question-fixture.ts";
import { evaluationHex } from "./replay-fixture.ts";
import type { Verified } from "./reproduce-fixture.ts";
import { refusalItem } from "./result-fixture.ts";
import { bound, go } from "./root-fixture.ts";
import { enc } from "./restrictions-helpers.ts";
import {
  basisOf, BOTH_ROWS, CHOICES, claimBy, CONTEXTS, firstDifference, hex, inherited, LEVELS, nextOn, POSITIONS, RELAY_AXES, RELAY_ROWS, relayDecisions, relayInputs, relayItems,
  relayName, retainedOf, rootOf, runAt, sha, traceEntries, TRUE_ROW, verifyRelay, type RelayRow,
} from "./bindings-fixture.ts";

const relay = (x: Partial<RelayRow> = {}): RelayRow => ({ digits: "1200", level: "replay", published: true, parent: 0, b: "11", context: "empty", ...x });
const payload = (standalone: string) => arrayItems(standalone)[4]!;
const rowsOf = (label: string) => (label === "zulu" || label === "alpha" ? BOTH_ROWS : TRUE_ROW);

/** All of 15 §4 with nothing asked: one binding, seven revision comparisons and three equal final items. */
function passes(v: Verified, what: string) {
  assert.equal(v.r.ok, true, what);
  const m = v.meter;
  assert.deepEqual([m.question.contexts, m.question.bindings, m.question.root.comparisons, m.question.root.matches, m.question.revisionComparisons], [1, 1, 1, 1, 7], what);
  assert.deepEqual([m.verified, m.listings, m.executions, m.assemblies, m.comparisons], [1, 1, 1, 3, 3], what);
  assert.deepEqual([m.indexed, m.pins, m.lookups, m.answers, v.log], [0, 0, 0, 0, []], what);
}
/** Failed at a stage of the question. Nothing was listed, asked or executed. */
function stops(v: Verified, at: { readonly bindings: number; readonly roots: number; readonly matches: number; readonly octets: number; readonly revisions: number }, what: string) {
  assert.equal(v.r.ok, false, what);
  const q = v.meter.question;
  assert.deepEqual([q.contexts, q.bindings, q.refusals, q.root.comparisons, q.root.matches, q.revisionComparisons], [1, at.bindings, 0, at.roots, at.matches, at.revisions], what);
  assert.equal(q.root.comparedOctets, at.octets, what);
  assert.deepEqual([v.meter.listings, v.meter.executions, v.meter.assemblies, v.meter.comparisons, v.log], [0, 0, 0, 0, []], what);
}

// ---------------------------------------------------------------------------------------------
// Evidence 1

describe("§59: every report through its own level", () => {
  for (const digits of RELAY_AXES.digits) {
    for (const level of LEVELS) {
      test(`${digits} at ${level}: 24 runs give the hand items their interface may give, under the hand decisions`, () => {
        for (const row of RELAY_ROWS.filter((r) => r.digits === digits && r.level === level)) {
          const what = relayName(row);
          const x = relayItems(row);
          const r = runAt(relayInputs(row));
          assert.equal(r.text, "ok", what);
          // The root decision states level, selection, designations and the publication's path and Ref or its absence.
          assert.deepEqual(r.seen, relayDecisions(row, level === "answer" || level === "candidates"), what);
          assert.deepEqual(r.log, [], what);
          const { answers, designated } = CHOICES[digits];
          assert.deepEqual(runResults(r.run!).map((y) => [y.label, payload(enc(y.value))]), answers.map((l) => [l, rowsOf(l)]), what);
          assert.deepEqual(observationLabels(r.observation, "answer").toSorted(), answers.toSorted(), what);
          if (level === "answer") {
            assert.equal(observationForm(r.observation), "answer", what);
            assert.throws(() => observationField(r.observation, "candidates", 0), TypeError, what);
            assert.equal(r.result, x.answer, what);
          } else {
            assert.deepEqual(observationLabels(r.observation, "candidates").toSorted(), designated.toSorted(), what);
            assert.equal(r.result, x.candidates, what);
          }
          // Each interface gives its own level's items and no stronger record.
          assert.deepEqual([r.trace !== null, r.basis !== null, r.retained !== null],
            { answer: [true, false, false], candidates: [true, false, false], basis: [false, true, false], replay: [false, true, true] }[level], what);
          if (r.trace !== null) assert.equal(traceEntries(r.trace), digits === "2121" ? 1 : 0, what);
          if (r.basis !== null) assert.equal(basisOf(r), x.basis, what);
          if (r.retained !== null) {
            checkRecord(r.retained, { evaluation: x.evaluation, basis: [x.basis.length / 2, sha(x.basis)], invocation: x.invocation });
            assert.deepEqual(retainedOf(r), x, what);
          }
          if (level !== "basis") assert.equal(rootOf(r), x.invocation, what);
          // The parent that supplied C, and the revision C has through it, whether or not Filter was entered.
          const c = runComponent(r.run!, runDeclaredAt(r.run!, [1]), 0, 0);
          assert.deepEqual([c.name, c.parent, c.narrowed, hex(c.revision)], ["C", row.parent, true, inherited(row)], what);
          assert.equal(hex(runComponent(r.run!, 0, 0, row.parent).revision), inherited(row), what);
        }
      });
    }
  }

  test("each of the 192 questions binds independently to its hand root and matches its claim", () => {
    for (const row of RELAY_ROWS) {
      const what = relayName(row);
      const x = relayItems(row);
      const o = relayInputs(row);
      const seen: Decision[] = [];
      const b = bound(go({
        selection: o.selection(), args: o.args() as never, answers: o.answers, candidates: o.candidates!, level: row.level, clock: 0n,
        table: o.table([]) as never, assignments: o.assignments as never, restrictions: o.restrictions as never, decide: (d) => (seen.push(d), true),
      }));
      assert.equal(hex(rootBindingBytes(b)), x.invocation, what);
      assert.deepEqual(seen, relayDecisions(row, false), what);
      const claim = claimBy(x);
      checkMatch(ask(itemsOf(claim), o), itemsOf(claim), claim, { columns: [0, 1, 2], requests: [] });
    }
  });

  test("each of the 192 full claims verifies offline: three final comparisons and no callback", () => {
    let verified = 0;
    for (const row of RELAY_ROWS) {
      const v = verifyRelay(claimBy(relayItems(row)), relayInputs(row));
      passes(v, relayName(row));
      assert.deepEqual(v.seen, relayDecisions(row, false), relayName(row));
      verified += 1;
    }
    assert.equal(verified, 192);
  });
});

// ---------------------------------------------------------------------------------------------
// Evidence 2

describe("§59: one recipient choice changed", () => {
  for (const axis of Object.keys(RELAY_AXES) as (keyof RelayRow)[]) {
    test(`${axis}: 192 claims fail at the stage of that choice, before listing`, () => {
      let failed = 0;
      for (const row of RELAY_ROWS) {
        const other = nextOn(row, axis);
        const what = `${relayName(row)} under ${relayName(other)}`;
        const x = relayItems(row);
        const v = verifyRelay(claimBy(x), relayInputs(other));
        if (axis === "context") {
          stops(v, { bindings: 0, roots: 0, matches: 0, octets: 0, revisions: 0 }, what);
          assert.deepEqual(v.seen, [], what);
        } else if (axis === "b") {
          stops(v, { bindings: 1, roots: 1, matches: 1, octets: x.invocation.length / 2, revisions: 5 }, what);
        } else {
          stops(v, { bindings: 1, roots: 1, matches: 0, octets: firstDifference(relayItems(other).invocation, x.invocation), revisions: 0 }, what);
        }
        if (axis !== "context") assert.deepEqual(v.seen, relayDecisions(other, false), what);
        failed += 1;
      }
      assert.equal(failed, 192);
    });
  }

  test("the parent at 1200 with K and Replay costs 175 octets; every other root axis but Replay to Answer differs in length", () => {
    const v = verifyRelay(claimBy(relayItems(relay())), relayInputs(relay({ parent: 1 })));
    assert.equal(v.meter.question.root.comparedOctets, 175);
    for (const axis of ["digits", "level", "published"] as const) {
      for (const row of RELAY_ROWS) {
        const v2 = firstDifference(relayItems(row).invocation, relayItems(nextOn(row, axis)).invocation);
        assert.equal(v2 > 0, axis === "level" && row.level === "replay", `${axis} ${relayName(row)}`);
      }
    }
  });

  test("the declaration alone, with the Boolean still true: refused before binding in both directions at every level", () => {
    for (const level of LEVELS) {
      for (const [mine, theirs] of [["reviewed", "changed"], ["changed", "reviewed"]] as const) {
        const claim = claimBy(relayItems(relay({ level, context: mine })));
        const v = verifyRelay(claim, relayInputs(relay({ level, context: theirs })));
        stops(v, { bindings: 0, roots: 0, matches: 0, octets: 0, revisions: 0 }, `${level} ${mine}`);
        passes(verifyRelay(claim, relayInputs(relay({ level, context: mine }))), `${level} ${mine}`);
      }
    }
  });
});

describe("§59: the idle call's component", () => {
  test("only C received at 12 while its parent A stays at 11: comparison seven, at every level", () => {
    for (const level of LEVELS) {
      const row = relay({ level, b: "12" });
      const good = relayItems(row);
      const bad = relayItems(row, "12");
      assert.deepEqual([bad.invocation, bad.basis], [good.invocation, good.basis]);
      const by = (c: string) => evaluationHex({ invocation: sha(good.invocation), revisions: [["A", "11"], ["B", "12"], ["C", c]], context: CONTEXTS.empty, requests: [], authentications: [] });
      assert.deepEqual([good.evaluation, bad.evaluation], [by("11"), by("12")]);
      stops(verifyRelay(claimBy(bad), relayInputs(row)), { bindings: 1, roots: 1, matches: 1, octets: good.invocation.length / 2, revisions: 7 }, level);
      passes(verifyRelay(claimBy(good), relayInputs(row)), level);
    }
  });

  test("an unbound D after A, B, C and then in the table D, C, B, A: the same claim, columns 0,1,2 and 3,2,1", () => {
    for (const level of LEVELS) {
      const row = relay({ level, b: "12" });
      const claim = claimBy(relayItems(row));
      for (const order of ["ABCD", "DCBA"] as const) {
        const o = relayInputs(row, { order });
        assert.deepEqual([o.table([]).length, o.assignments, o.restrictions],
          [4, [["s", order === "DCBA" ? [3, [2, 3]] : [0, [1, 0]]]], [[[1], 0, [[0, order === "DCBA" ? 1 : 2]]]]]);
        const a = ask(itemsOf(claim), o);
        checkMatch(a, itemsOf(claim), claim, { columns: POSITIONS[order], requests: [] });
        // D is at position 3 or 0: no revision and no decision names it.
        const d = order === "DCBA" ? 0 : 3;
        assert.ok(a.seen.every((y) => !("columns" in y) || !y.columns.includes(d)), `${level} ${order}`);
        assert.equal(a.meter.names, 3);
        const v = verifyRelay(claim, o);
        passes(v, `${level} ${order}`);
      }
    }
  });

  test("the idle argument denied: four runs refuse at instructions[1] with nothing kept, and the earlier claim cannot be verified", () => {
    const REFUSED = refusalItem("invalid-binding", [["instructions", 1]]);
    const denied = (d: Decision) => !(d.kind === "argument" && d.path.length === 0 && d.ordinal === 1);
    for (const level of LEVELS) {
      const row = relay({ level, b: "12" });
      const r = runAt(relayInputs(row, { decide: denied }));
      assert.deepEqual([r.text, r.nothing, r.run], ['invalid-binding [["instructions",1]]', true, null], level);
      assert.equal(observationForm(r.observation), "refusal", level);
      assert.equal(r.result, REFUSED, level);
      // The execution, root slot 0, then the denied argument. C's slot is never asked.
      assert.deepEqual(r.seen, relayDecisions(row, level === "answer" || level === "candidates").slice(0, 3), level);
      const claim = claimBy(relayItems(row));
      const v = verifyRelay(claim, relayInputs(row, { decide: denied }));
      assert.equal(v.r.ok, false, level);
      const q = v.meter.question;
      assert.deepEqual([q.bindings, q.refusals, q.root.comparisons, q.revisionComparisons], [1, 1, 0, 0], level);
      assert.deepEqual([v.meter.listings, v.meter.executions, v.meter.comparisons, v.log], [0, 0, 0, []], level);
      assert.deepEqual(v.seen, relayDecisions(row, false).slice(0, 3), level);
      passes(verifyRelay(claim, relayInputs(row)), `${level} control`);
    }
  });
});
