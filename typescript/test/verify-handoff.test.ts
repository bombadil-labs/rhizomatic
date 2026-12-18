// Slice 4.4 (docs/alg2/4-4-verify-support.md), evidence 1: handoff §3 and result bytes §13 "Which
// mapping disappeared?". Someone sends a report saying One lost a. The recipient chooses the pins,
// labels, unit and direction from the exercise, independently of the report, and supplies result
// items separately. Every expected item and digest is assembled by hand from the published rows and
// the committed files; the witness runs One and Two at all three snapshots only to obtain the items
// it transports, with every route armed to throw after each run.
//
// The opening questions. A colleague can show the wrong mapping was named: the substituted report
// keeps both side records, so only the two results and a recomputation expose it, and without Start
// it stays unverified. A change of direction is rejected without Start: the side records already
// differ from the intended ones, so the check fails before any request. A refusal report still
// needs a success from the other side, because the status side record names that success's digest.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { runProgramObserved, type Decision, type ObservedResult, type ProgramGraph } from "../src/program.ts";
import { decodeResult, encodeObservation, projectResult, resultBytes, type PortableResult } from "../src/result.ts";
import { compareSupport, decodeSupport, supportBytes } from "../src/support.ts";
import { VerifyWork } from "../src/verify.ts";
import { POLICY } from "./calls-fixture.ts";
import { graphOf, lazyValue, value } from "./restrictions-helpers.ts";
import { BUDGET, G, REPORT as REPORT_ARG, V12, X_PAYLOAD, X_T } from "./threshold-fixture.ts";
import { bindOf, file, labOf, ma, mb, SNAPSHOTS, tableOf, type Snapshot } from "./handoff-fixture.ts";
import { answerItem, candidatesItem, field, refusalItem } from "./result-fixture.ts";
import { measure } from "./support-fixture.ts";
import {
  bs, expectation, hex, outcome, report, reportOf, sha, sixSets, success, table, tripleRow, unhex, verdictRow, verify, type Intent,
} from "./verify-fixture.ts";

const ONE = hex(file("one.cbor"));
const TWO = hex(file("two.cbor"));
type Name = "One" | "Two";
const PIN: Record<Name, string> = { One: sha(ONE), Two: sha(TWO) };
const GRAPHS: Record<Name, () => ProgramGraph> = {
  One: lazyValue(() => graphOf(ONE, [POLICY])),
  Two: lazyValue(() => graphOf(TWO, [POLICY])),
};
const argsOf = () => [["report", value(REPORT_ARG)], ["budget", value(BUDGET)], ["g", value(G[1])]] as [string, ReturnType<typeof value>][];

/** Routes and decisions that throw once armed. */
function arming() {
  let armed = false;
  return { guard: () => { if (armed) throw new Error("an armed route or decision was called"); }, arm: () => { armed = true; } };
}
const guards: (() => void)[] = [];
const run = (name: Name, snap: Snapshot): ObservedResult => {
  const { guard, arm } = arming();
  const r = runProgramObserved(GRAPHS[name](), argsOf(), ["verdicts"], "candidates", null, tableOf(labOf(snap), [], { guard }), bindOf(), [],
    (_: Decision) => { guard(); return true; }, ["support"]);
  arm();
  guards.push(guard);
  return r;
};

// Handoff §2's witnesses by run and snapshot; §3's items by hand from §12's values.
const WITNESSES: Record<Name, Record<Snapshot, string[]>> = {
  One: { start: [mb, ma], withdraw: [ma], restore: [mb, ma] },
  Two: { start: [mb, ma], withdraw: [], restore: [mb, ma] },
};
const itemFor = (refs: string[]) => candidatesItem([field("verdicts", V12.verdicts(refs.length > 0))], [field("support", V12.support(refs))]);
const xq = { key: "x", hex: X_PAYLOAD };
const TRUE = { key: "1", hex: "f5" };
const rowsFor = (refs: string[]) => ({
  verdicts: refs.length > 0 ? [verdictRow(xq, TRUE)] : [],
  support: refs.map((r) => tripleRow(xq, TRUE, { key: r, hex: bs(r) })),
});
const intent = (name: Name, refs: string[]): Intent => ({
  expected: PIN[name], verdict: "verdicts", support: "support", unit: "mapping Ref", actual: PIN[name], obs: success("candidates", itemFor(refs)),
});
const at = (name: Name, snap: Snapshot) => intent(name, WITNESSES[name][snap]);
const handReport = (bn: Name, bs_: Snapshot, an: Name, as_: Snapshot, sets?: string[]) => {
  const b = rowsFor(WITNESSES[bn][bs_]);
  const a = rowsFor(WITNESSES[an][as_]);
  return reportOf(at(bn, bs_), at(an, as_), outcome.changes(X_T, "00", "06", sets ?? sixSets(b.verdicts, b.support, a.verdicts, a.support)));
};
const START = itemFor([mb, ma]);
const ONE_AFTER = itemFor([ma]);
const TWO_AFTER = itemFor([]);
const ANSWER_X = answerItem([field("verdicts", V12.verdicts(true))]);
const LOSS = handReport("One", "start", "One", "withdraw");
const STOP = handReport("Two", "start", "Two", "withdraw");
// In loss replace just the last Ref, b, with a: removedSupport {(x,true,a)}.
const SUBSTITUTED = handReport("One", "start", "One", "withdraw", ["80", "80", "80", `81${rowsFor([ma]).support[0]!.hex}`, "80", "80"]);

describe("handoff §3 and result bytes §13 by hand", () => {
  test("Start, the two after items, the Answer with x, loss, stop and the substituted a", () => {
    assert.deepEqual(measure(START), [647, "2e5459b585e270c8dcfe1b135c28e59dd019c26571c96ac37f6f74660056bec3"]);
    assert.deepEqual(measure(ONE_AFTER), [506, "87e298d27c35abee9d30d74a4ddca229a5b75f19eedfbbaaac8459fc3cbaeffa"]);
    assert.deepEqual(measure(TWO_AFTER), [258, "b3c9a9d2522b2101d0d3226ab7b1f6e3f6930d48c68eb9d16cf997e0282d10a4"]);
    assert.deepEqual(measure(ANSWER_X), [248, "cbfc9fc92e67435f90911152e6fcb60461e849d7bc55b18aca59efcd5234de19"]);
    assert.deepEqual(measure(LOSS), [540, "b3050856d6900d55ddd0802bdd98586a1990c57e80e320351e58536e0a3ec91f"]);
    assert.deepEqual(measure(STOP), [506, "906af38dbff87800ad24c466009a43ea1a72cf29bf4a26227bd540386c62b306"]);
    assert.deepEqual(measure(SUBSTITUTED), [540, "b023f27d6d16021fef63b2e1c181f6ab2f5b917cc93e662ad911f2b32840949e"]);
    // The committed items: Start for either rule, Two at Withdraw, loss and stop.
    assert.equal(hex(file("start.cbor")), START);
    assert.equal(hex(file("two-withdraw.cbor")), TWO_AFTER);
    assert.equal(hex(file("loss.cbor")), LOSS);
    assert.equal(hex(file("stop.cbor")), STOP);
  });
});

describe("handoff §3: verify loss and stop against independently chosen sides", () => {
  // Committed items for Start and Two's after side; One's after item derived from the published rows.
  const committed = () => [hex(file("start.cbor")), ONE_AFTER, hex(file("two-withdraw.cbor"))];
  const loss = () => report(hex(file("loss.cbor")));
  const stop = () => report(hex(file("stop.cbor")));
  test("both verify with Start and the corresponding Withdraw item, each requested once in order", () => {
    for (const [r, name, after] of [[loss, "One", ONE_AFTER], [stop, "Two", TWO_AFTER]] as const) {
      const t = table(committed());
      const m = new VerifyWork();
      assert.equal(verify(r(), at(name, "start"), at(name, "withdraw"), t, m), "verified");
      assert.deepEqual(t.log, [sha(START), sha(after)]);
      assert.deepEqual([m.lookups, m.views, m.decodes, m.recomputations, m.comparedOctets], [2, 2, 2, 1, name === "One" ? 540 : 506]);
    }
  });
  test("each success omitted, repeated, projected or replaced by the other after item", () => {
    const proj = (h: string) => hex(resultBytes(projectResult(decodeOk(h))));
    for (const [r, name, after, other] of [[loss, "One", ONE_AFTER, TWO_AFTER], [stop, "Two", TWO_AFTER, ONE_AFTER]] as const) {
      const b = at(name, "start");
      const a = at(name, "withdraw");
      const cases: [string, string[], string][] = [
        ["Start omitted", [after], "unverified"],
        ["after omitted", [START], "unverified"],
        ["both omitted", [], "unverified"],
        ["Start repeated", [START, START, after], "verified"],
        ["after repeated", [START, after, after], "verified"],
        ["Start projected", [proj(START), after], "unverified"],
        ["after projected", [START, proj(after)], "unverified"],
        ["the Answer with x in Start's place", [ANSWER_X, after], "unverified"],
        ["after replaced by the other after item", [START, other], "unverified"],
        ["Restore's exact Candidates bytes in Start's place", [itemFor(WITNESSES[name].restore), after], "verified"],
      ];
      for (const [what, items, want] of cases) {
        const m = new VerifyWork();
        assert.equal(verify(r(), b, a, table(items), m), want, `${name}: ${what}`);
        if (want === "unverified") assert.equal(m.decodes, 0, `${name}: ${what} decodes nothing`);
      }
      // The projected or other items filed under the requested digests are still not those items.
      assert.equal(verify(r(), b, a, table([], { [sha(START)]: [proj(START)], [sha(after)]: [other, proj(after)] })), "unverified");
    }
  });
  test("keep loss and expect Two's comparison: fails without Start; the same Start digest does not make the pins interchangeable", () => {
    for (const items of [[], [START, ONE_AFTER, TWO_AFTER]]) {
      const t = table(items);
      assert.equal(verify(loss(), at("Two", "start"), at("Two", "withdraw"), t), "failed");
      assert.deepEqual(t.log, []);
    }
    // Only the pins differ from One's start side.
    assert.equal(verify(loss(), at("Two", "start"), at("One", "withdraw"), table([])), "failed");
  });
  test("the substituted a decodes; with both successes it fails, with only Start it stays unverified", () => {
    const d = decodeSupport(unhex(SUBSTITUTED), unhex(sha(SUBSTITUTED)));
    assert.ok(d.ok);
    const m = new VerifyWork();
    assert.equal(verify(d.report, at("One", "start"), at("One", "withdraw"), table([START, ONE_AFTER]), m), "failed");
    assert.deepEqual([m.decodes, m.recomputations], [2, 1]);
    // Lengths are equal: compared up to and including the first difference, the first octet of the last Ref.
    const x = unhex(LOSS);
    const y = unhex(SUBSTITUTED);
    let first = 0;
    while (x[first] === y[first]) first += 1;
    assert.equal(first, 540 - 2 - 32, "the Ref's 32 octets precede the two empty unmatched sets");
    assert.equal(m.comparedOctets, first + 1);
    assert.equal(verify(d.report, at("One", "start"), at("One", "withdraw"), table([START])), "unverified");
  });
  test("the reversed comparison against the original expectation, and a correct reverse against it, both fail", () => {
    const reverse = report(handReport("One", "withdraw", "One", "start"));
    assert.equal(verify(reverse, at("One", "withdraw"), at("One", "start"), table([START, ONE_AFTER])), "verified");
    const t = table([START, ONE_AFTER]);
    assert.equal(verify(reverse, at("One", "start"), at("One", "withdraw"), t), "failed");
    assert.deepEqual(t.log, [], "rejected without Start");
    assert.equal(verify(loss(), at("One", "withdraw"), at("One", "start"), table([START, ONE_AFTER])), "failed");
  });
  test("Start against Restore: one copy of the 647 octets verifies the same digest on both sides with six empty sets", () => {
    for (const name of ["One", "Two"] as const) {
      const r = report(handReport(name, "start", name, "restore"));
      const t = table([START]);
      const m = new VerifyWork();
      assert.equal(verify(r, at(name, "start"), at(name, "restore"), t, m), "verified");
      assert.deepEqual([t.log, m.decodes, m.views], [[sha(START)], 1, 1]);
      assert.equal(verify(r, at(name, "start"), at(name, "restore"), table([])), "unverified");
      // Claiming the lost b there fails.
      const claim = report(handReport(name, "start", name, "restore", ["80", "80", "80", `81${rowsFor([mb]).support[0]!.hex}`, "80", "80"]));
      assert.equal(verify(claim, at(name, "start"), at(name, "restore"), table([START])), "failed");
    }
  });
});

const decodeOk = (h: string): PortableResult => {
  const d = decodeResult(unhex(h));
  assert.ok(d.ok);
  return d.result;
};

describe("handoff §3: One and Two at all three snapshots, 36 ordered pairs after transport", () => {
  const items = lazyValue(() => {
    const out: { name: Name; snap: Snapshot; bytes: string }[] = [];
    for (const name of ["One", "Two"] as const) for (const snap of SNAPSHOTS) {
      const r = run(name, snap);
      assert.ok(r.ok, `${name} at ${snap}`);
      const bytes = hex(resultBytes(encodeObservation(r.observation)));
      assert.equal(bytes, itemFor(WITNESSES[name][snap]), `${name} at ${snap} is the hand item`);
      out.push({ name, snap, bytes });
    }
    return out;
  });
  test("each pair: transported results, a computed report decoded again, verified against the hand intents", () => {
    const six = items();
    const transported = six.map((s) => decodeOk(s.bytes));
    const all = six.map((s) => s.bytes);
    let n = 0;
    for (let i = 0; i < 6; i += 1) for (let j = 0; j < 6; j += 1) {
      const b = six[i]!;
      const a = six[j]!;
      const eb = expectation(at(b.name, b.snap));
      const ea = expectation(at(a.name, a.snap));
      const local = compareSupport({ ...eb, observation: transported[i]! }, { ...ea, observation: transported[j]! });
      const want = handReport(b.name, b.snap, a.name, a.snap);
      assert.equal(hex(supportBytes(local)), want);
      const sent = report(hex(supportBytes(local)));
      assert.equal(verify(sent, at(b.name, b.snap), at(a.name, a.snap), table(all)), "verified", `${b.name} ${b.snap} to ${a.name} ${a.snap}`);
      assert.equal(verify(local, at(b.name, b.snap), at(a.name, a.snap), table(all)), "verified");
      n += 1;
    }
    assert.equal(n, 36);
    // Every route and decision stays armed through the checks.
    for (const g of guards) assert.throws(g, /armed/);
  });
  test("One to Two at Withdraw: only the verdict, verified; the refusal at instructions[24] as a status", () => {
    assert.equal(verify(report(handReport("One", "withdraw", "Two", "withdraw")), at("One", "withdraw"), at("Two", "withdraw"), table([ONE_AFTER, TWO_AFTER])), "verified");
    const refused: Intent = { ...at("One", "withdraw"), obs: { reason: "incomplete", site: [["instructions", 24]] } };
    const status = report(reportOf(at("One", "start"), refused, outcome.status()));
    assert.deepEqual(measure(refusalItem("incomplete", [["instructions", 24]])), [66, "2f65145175d0e8b13501f3d846de07ddbb86d96b55d8da0c9b1749f0e05cb3a9"]);
    assert.equal(verify(status, at("One", "start"), refused, table([START])), "verified");
    assert.equal(verify(status, at("One", "start"), refused, table([])), "unverified");
  });
});
