// Slice 4.31 (docs/alg2/4-31-bindings.md), evidence 4: the sixteen Window reports of
// vectors/alg2/replay.md §60 through the interface of each level and offline, the other restriction
// choice, both Basis substitutions, D's withheld empty delivery and the bad parent position. The
// expected items come from the hand model of ./bindings-fixture.ts.
//
// Derivation, for the Rust export:
//   decisions  program bytes §11's twenty. Without the restriction at [2,1], check is maps unchanged:
//              its slot decision names M with no parents and its key flow goes to M. Binding decides
//              all of them for original alone too.
//   callbacks  A step pins every new entry, asks every answer, then looks up each observation and
//              receipt. Read 0 brings A b, M b, A n, M n. Read 2/0/2 brings D b, D n. The other
//              reads bring nothing, so each delivery is asked once.
//   revisions  A, D, E, M, R at the recipient's columns 2, 4, 1, 3, 0: 1 + 2 × 5 comparisons.
//   scope      the restriction is 13 octets of the root, so the other choice differs in length and
//              the comparison examines none. Nothing has been asked of a roster by then.
//   withheld   D's b is first asked for at 2/0/2 together with D's n, after read 0's four. Its receipt
//              commits to the empty H, so the delivery is demanded even though it adds no row.
//   parent 1   maps holds one component. Decisions 0…16 precede slot 1 at [2,1]; decision 17, for
//              that slot, is never asked, because position 1 names nothing to decide.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { observationField, observationForm, observationLabels } from "../src/observation.ts";
import { runResults, type Decision } from "../src/program.ts";
import { rootBindingBytes } from "../src/root.ts";
import { calculated } from "./calculation-fixture.ts";
import { ask, checkMatch, itemsOf } from "./question-fixture.ts";
import { decidedByBasis } from "./reach-paths.ts";
import { answersOf, type Verified } from "./reproduce-fixture.ts";
import { refusalItem } from "./result-fixture.ts";
import { checkRecord } from "./retain-fixture.ts";
import { D, five, M, QDB } from "./restrictions-fixture.ts";
import { enc, keyD, ORACLE, PIN_WINDOW, slotD, WINDOW_GRAPH } from "./restrictions-helpers.ts";
import { bound, go } from "./root-fixture.ts";
import { callsFor, HEADERS_BN, HEADERS_N } from "./slots-fixture.ts";
import {
  basisOf, claimBy, COLUMN, FIRST_USE, hex, LEVELS, retainedOf, REVISION_COLUMNS, rootOf, runAt, SCOPES, SELECTIONS, sha, traceEntries, verifyWindow, WINDOW_LABELS,
  WINDOW_REVISIONS, WINDOW_ROWS, WINDOW_TABLE, windowInputs, windowItems, windowName, withBasis, type Selection, type WindowRow,
} from "./bindings-fixture.ts";

const LAST = slotD([2, 1], 1, [M]);
/** Every decision of one row, by hand. */
function decisions(r: WindowRow, recordCalls: boolean): Decision[] {
  const [, ...rest] = ORACLE(WINDOW_LABELS[r.selection]);
  if (r.scope === "without") rest.splice(16, 3, LAST, keyD([2, 1], 0, 0, [D]), keyD([2, 1], 2, 1, [M]));
  return [{
    kind: "execution", path: [], pin: PIN_WINDOW, selection: [...WINDOW_LABELS[r.selection]], level: r.level, candidates: [], batch: false, publications: [],
    ...(recordCalls ? { recordCalls: true } : {}),
  } as Decision, ...rest];
}
const entriesAt = (s: Selection, ps: readonly number[]) => ps.map((p) => [WINDOW_TABLE[s][p]!.name, WINDOW_TABLE[s][p]!.q] as const);
/** Every callback of a run, by hand: read 0's four new entries, then D's two at 2/0/2. */
const callbacks = (s: Selection) => {
  const { evidence } = five();
  return [...callsFor(entriesAt(s, FIRST_USE[s].slice(0, 4)), evidence), ...callsFor(entriesAt(s, FIRST_USE[s].slice(4)), evidence)];
};
/** A question that matched and was listed: its counts through the listed check, and the rosters and bodies asked for. */
function listed(v: Verified, r: WindowRow, what: string) {
  const { evidence } = five();
  const table = WINDOW_TABLE[r.selection];
  const q = v.meter.question;
  assert.deepEqual([q.bindings, q.refusals, q.root.matches, q.revisionComparisons, v.meter.listings, v.meter.executions], [1, 0, 1, 11, 1, 1], what);
  assert.deepEqual(v.log.filter((x) => x[0] === "roster"), table.map((e) => ["roster", COLUMN[e.name], e.q]), what);
  assert.deepEqual(v.log.flatMap((x) => (x[0] === "resolve" ? [x[1]] : [])).toSorted(),
    table.flatMap((e) => [evidence.get(e.q)!.o, evidence.get(e.q)!.z].map((b) => sha(hex(b)))).toSorted(), what);
}
function passes(v: Verified, r: WindowRow, what = windowName(r)) {
  assert.equal(v.r.ok, true, what);
  listed(v, r, what);
  const n = WINDOW_TABLE[r.selection].length;
  assert.deepEqual([v.meter.verified, v.meter.assemblies, v.meter.comparisons], [1, 3, 3], what);
  assert.deepEqual([v.meter.indexed, v.meter.pins, v.meter.answers], [n, n, n], what);
  assert.deepEqual(answersOf(v.log), FIRST_USE[r.selection], what);
}

describe("§60: sixteen reports", () => {
  test("each level's own interface gives the hand items, decisions and callbacks", () => {
    for (const row of WINDOW_ROWS) {
      const what = windowName(row);
      const x = windowItems(row);
      const r = runAt(windowInputs(row));
      assert.equal(r.text, "ok", what);
      const direct = row.level === "answer" || row.level === "candidates";
      assert.deepEqual(r.seen, decisions(row, direct), what);
      assert.deepEqual(r.log, callbacks(row.selection), what);
      assert.deepEqual(runResults(r.run!).map((y) => [y.label, enc(y.value)]),
        [["original", HEADERS_BN], ...(row.selection === "both" ? [["limited", HEADERS_N]] : [])], what);
      if (row.level === "answer") {
        assert.equal(observationForm(r.observation), "answer", what);
        assert.throws(() => observationField(r.observation, "candidates", 0), TypeError, what);
      } else assert.deepEqual([observationForm(r.observation), observationLabels(r.observation, "candidates")], ["candidates", []], what);
      assert.equal(r.result, row.level === "answer" ? x.answer : x.candidates, what);
      assert.deepEqual([r.trace !== null, r.basis !== null, r.retained !== null], [direct, !direct, row.level === "replay"], what);
      // Window enters Parent, which enters Compare twice, or none of them.
      if (r.trace !== null) assert.equal(traceEntries(r.trace), row.selection === "both" ? 3 : 0, what);
      if (r.basis !== null) assert.equal(basisOf(r), x.basis, what);
      if (r.retained !== null) {
        checkRecord(r.retained, { evaluation: x.evaluation, basis: [x.basis.length / 2, sha(x.basis)], invocation: x.invocation });
        assert.deepEqual(retainedOf(r), x, what);
      }
      if (row.level !== "basis") assert.equal(rootOf(r), x.invocation, what);
    }
  });

  test("each question binds independently and matches: revisions A, D, E, M, R at columns 2, 4, 1, 3, 0 and every q by hand", () => {
    for (const row of WINDOW_ROWS) {
      const what = windowName(row);
      const x = windowItems(row);
      const o = windowInputs(row);
      const seen: Decision[] = [];
      const b = bound(go({
        selection: o.selection(), args: o.args() as never, answers: o.answers, level: row.level, table: o.table([]) as never, assignments: o.assignments as never,
        restrictions: o.restrictions as never, decide: (d) => (seen.push(d), true),
      }));
      assert.equal(hex(rootBindingBytes(b)), x.invocation, what);
      assert.deepEqual(seen, decisions(row, false), what);
      const claim = claimBy(x);
      const position = (name: string) => WINDOW_REVISIONS.findIndex(([n]) => n === name);
      checkMatch(ask(itemsOf(claim), o), itemsOf(claim), claim, {
        columns: REVISION_COLUMNS, requests: WINDOW_TABLE[row.selection].map((e) => ({ revision: position(e.name), q: e.q })),
      });
    }
  });

  test("each claim verifies offline: rosters in table order, each delivery once in first-use order", () => {
    for (const row of WINDOW_ROWS) {
      const v = verifyWindow(claimBy(windowItems(row)), row);
      passes(v, row);
      assert.deepEqual(v.seen, decisions(row, false), windowName(row));
    }
    // Only D's two answers drop out with original alone. The other four keep their order.
    const named = (s: Selection) => FIRST_USE[s].map((p) => WINDOW_TABLE[s][p]!).map((e) => e.name + e.key);
    assert.deepEqual([named("both"), named("original")], [["Ab", "Mb", "An", "Mn", "Db", "Dn"], ["Ab", "Mb", "An", "Mn"]]);
  });

  test("the other restriction choice fails at the root with no octet examined and nobody asked", () => {
    for (const row of WINDOW_ROWS) {
      const other: WindowRow = { ...row, scope: row.scope === "all" ? "without" : "all" };
      const what = `${windowName(row)} under ${windowName(other)}`;
      assert.equal(Math.abs(windowItems(row).invocation.length - windowItems(other).invocation.length), 26, what);
      const v = verifyWindow(claimBy(windowItems(row)), other);
      assert.equal(v.r.ok, false, what);
      const q = v.meter.question;
      assert.deepEqual([q.bindings, q.refusals, q.root.comparisons, q.root.matches, q.root.comparedOctets, q.revisionComparisons], [1, 0, 1, 0, 0, 0], what);
      assert.deepEqual([v.meter.listings, v.meter.executions, v.log], [0, 0, []], what);
    }
  });

  test("the two Bases swapped under both outputs: each calculates and each verification ends at comparison two", () => {
    const digests = new Set<string>();
    for (const level of LEVELS) {
      for (const scope of SCOPES) {
        const row: WindowRow = { selection: "both", scope, level };
        const x = windowItems(row);
        const swapped = windowItems({ ...row, scope: scope === "all" ? "without" : "all" }).basis;
        calculated(swapped, WINDOW_GRAPH());
        const claim = withBasis(x, swapped);
        digests.add(sha(claim.replay)).add(sha(x.replay));
        const v = verifyWindow(claim, row);
        assert.equal(v.r.ok, false, windowName(row));
        listed(v, row, windowName(row));
        // The whole run was repeated: every delivery, and all three items made again.
        assert.deepEqual([answersOf(v.log), v.meter.assemblies], [FIRST_USE.both, 3], windowName(row));
        decidedByBasis(v.meter, x.evaluation, x.basis, swapped);
        passes(verifyWindow(claimBy(x), row), row);
      }
    }
    assert.equal(digests.size, 16);
  });
});

describe("§60: two faults", () => {
  test("D's empty delivery withheld: both outputs refuse incomplete at 2/0/2 and cannot be verified; original alone needs nothing from D", () => {
    const REFUSED = refusalItem("incomplete", [["instructions", 2], ["instructions", 0], ["instructions", 2]]);
    for (const row of WINDOW_ROWS) {
      const what = windowName(row);
      const x = windowItems(row);
      const r = runAt(windowInputs(row, { f: five({ withhold: QDB }) }));
      const v = verifyWindow(claimBy(x), row, { f: five({ withhold: QDB }) });
      if (row.selection === "original") {
        assert.deepEqual([r.text, r.result], ["ok", row.level === "answer" ? x.answer : x.candidates], what);
        passes(v, row);
        continue;
      }
      assert.deepEqual([r.text, r.nothing, r.run], ['incomplete [["instructions",2],["instructions",0],["instructions",2]]', true, null], what);
      assert.equal(r.result, REFUSED, what);
      const first = r.log.findIndex((c) => c.kind === "answer" && c.arg === QDB);
      const all = callbacks("both");
      assert.equal(first, all.findIndex((c) => c.kind === "answer" && c.arg === QDB), what);
      assert.deepEqual(r.log.slice(0, first + 1), all.slice(0, first + 1), what);
      // The repetition stops there too: table position 2 is asked for once, fifth, and no item is made.
      assert.equal(v.r.ok, false, what);
      listed(v, row, what);
      assert.deepEqual([answersOf(v.log).indexOf(2), answersOf(v.log).slice(0, 5)], [4, [0, 4, 1, 5, 2]], what);
      assert.deepEqual([v.meter.assemblies, v.meter.comparisons], [0, 0], what);
      passes(verifyWindow(claimBy(x), row), row);
    }
  });

  test("parent position 1 at [2,1]: every selection and level refuses at that slot after seventeen decisions and before any callback", () => {
    const REFUSED = refusalItem("invalid-binding", [["instructions", 2], ["instructions", 1], ["slots", 1]]);
    for (const selection of SELECTIONS) {
      for (const level of LEVELS) {
        const row: WindowRow = { selection, scope: "all", level };
        const what = windowName(row);
        const r = runAt(windowInputs(row, { parent: 1 }));
        assert.deepEqual([r.text, r.nothing, r.run], ['invalid-binding [["instructions",2],["instructions",1],["slots",1]]', true, null], what);
        assert.equal(r.result, REFUSED, what);
        assert.deepEqual(r.log, [], what);
        const direct = level === "answer" || level === "candidates";
        assert.deepEqual(r.seen, decisions(row, direct).slice(0, 17), what);
        // Neither the good claim nor one that states the bad position verifies for this recipient.
        for (const parent of [0, 1]) {
          const v = verifyWindow(claimBy(windowItems(row, parent)), row, { parent: 1 });
          assert.equal(v.r.ok, false, what);
          const q = v.meter.question;
          assert.deepEqual([q.bindings, q.refusals, q.root.comparisons, v.meter.listings, v.meter.executions, v.log], [1, 1, 0, 0, 0, []], what);
          assert.deepEqual(v.seen, decisions(row, false).slice(0, 17), what);
        }
        passes(verifyWindow(claimBy(windowItems(row)), row), row);
      }
    }
  });
});
