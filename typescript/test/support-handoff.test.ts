// Slice 4.3 (docs/alg2/4-3-support.md), evidence 1: handoff §3. One and Two at Start, Withdraw and
// Restore from signed evidence; all 36 ordered pairs of the six Candidates successes; the loss and
// stop files and their reversals; the endpoints; One to Two at Withdraw; the refusal at 24; and the
// Answer projections. Every expected report is assembled first by the hand encoder from the
// published result items (checked against handoff §3's octets and digests and the committed files)
// and the hand model of the six relations. Every route and decision is armed to throw after each run.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { runProgramObserved, type Decision, type ObservedResult, type ProgramGraph } from "../src/program.ts";
import { encodeObservation, projectResult, resultBytes, type PortableResult } from "../src/result.ts";
import { compareSupport, decodeSupport } from "../src/support.ts";
import { POLICY } from "./calls-fixture.ts";
import { graphOf, lazyValue, value } from "./restrictions-helpers.ts";
import { BUDGET, G, REPORT, V12, X_PAYLOAD, X_T } from "./threshold-fixture.ts";
import { bindOf, file, labOf, ma, mb, SNAPSHOTS, tableOf, type Snapshot } from "./handoff-fixture.ts";
import { answerItem, candidatesItem, field, refusalItem } from "./result-fixture.ts";
import { bs, hex, measure, obs, outcome, reportHex, sha, sixSets, tripleRow, verdictRow, type HandSide } from "./support-fixture.ts";
import { check, sideInput } from "./support-check.ts";

const ONE = hex(file("one.cbor"));
const TWO = hex(file("two.cbor"));
type Name = "One" | "Two";
const PIN: Record<Name, string> = { One: sha(ONE), Two: sha(TWO) };
const GRAPHS: Record<Name, () => ProgramGraph> = {
  One: lazyValue(() => graphOf(ONE, [POLICY])),
  Two: lazyValue(() => graphOf(TWO, [POLICY])),
};
const argsOf = () => [["report", value(REPORT)], ["budget", value(BUDGET)], ["g", value(G[1])]] as [string, ReturnType<typeof value>][];

/** Routes and decisions that throw once armed. */
function arming() {
  let armed = false;
  return { guard: () => { if (armed) throw new Error("an armed route or decision was called"); }, arm: () => { armed = true; } };
}
const run = (name: Name, snap: Snapshot, o: { skip?: number[]; level?: "answer" | "candidates" } = {}): ObservedResult => {
  const { guard, arm } = arming();
  const lab = labOf(snap, o.skip === undefined ? {} : { skipEvidence: o.skip });
  const level = o.level ?? "candidates";
  const r = runProgramObserved(GRAPHS[name](), argsOf(), ["verdicts"], level, null, tableOf(lab, [], { guard }), bindOf(), [],
    (_: Decision) => { guard(); return true; }, level === "candidates" ? ["support"] : []);
  arm();
  return r;
};
const portable = (r: ObservedResult): PortableResult => {
  assert.ok(r.ok, `the run succeeds: ${r.ok ? "" : `${r.reason} ${JSON.stringify(r.site)}`}`);
  return encodeObservation(r.observation);
};

// Handoff §2's witnesses by run and snapshot, and §3's items by hand from §12's values.
const WITNESSES: Record<Name, Record<Snapshot, string[]>> = {
  One: { start: [mb, ma], withdraw: [ma], restore: [mb, ma] },
  Two: { start: [mb, ma], withdraw: [], restore: [mb, ma] },
};
const itemFor = (refs: string[]) => candidatesItem([field("verdicts", V12.verdicts(refs.length > 0))], [field("support", V12.support(refs))]);
const answerFor = (refs: string[]) => answerItem([field("verdicts", V12.verdicts(refs.length > 0))]);
const xq = { key: "x", hex: X_PAYLOAD };
const TRUE = { key: "1", hex: "f5" };
const rowsFor = (refs: string[]) => ({
  verdicts: refs.length > 0 ? [verdictRow(xq, TRUE)] : [],
  support: refs.map((r) => tripleRow(xq, TRUE, { key: r, hex: bs(r) })),
});
const side = (name: Name, refs: string[], form: "candidates" | "answer" = "candidates"): HandSide => ({
  expected: PIN[name], verdict: "verdicts", support: "support", unit: "mapping Ref", actual: PIN[name],
  observation: obs[form](sha(form === "candidates" ? itemFor(refs) : answerFor(refs))),
});
const expectChanges = (bn: Name, bs_: Snapshot, an: Name, as_: Snapshot) => {
  const b = rowsFor(WITNESSES[bn][bs_]);
  const a = rowsFor(WITNESSES[an][as_]);
  const sets = sixSets(b.verdicts, b.support, a.verdicts, a.support);
  const before = side(bn, WITNESSES[bn][bs_]);
  const after = side(an, WITNESSES[an][as_]);
  return { item: reportHex(before, after, outcome.changes(X_T, "00", "06", sets)), before, after, outcome: "changes" as const, types: [X_T, "00", "06"] as const, sets };
};

describe("handoff §3 by hand", () => {
  test("the result items, the loss and stop files, and what each report says", () => {
    assert.deepEqual(measure(itemFor([mb, ma])), [647, "2e5459b585e270c8dcfe1b135c28e59dd019c26571c96ac37f6f74660056bec3"]);
    assert.deepEqual(measure(itemFor([ma])), [506, "87e298d27c35abee9d30d74a4ddca229a5b75f19eedfbbaaac8459fc3cbaeffa"]);
    assert.deepEqual(measure(itemFor([])), [258, "b3c9a9d2522b2101d0d3226ab7b1f6e3f6930d48c68eb9d16cf997e0282d10a4"]);
    assert.deepEqual(measure(answerFor([ma])), [248, "cbfc9fc92e67435f90911152e6fcb60461e849d7bc55b18aca59efcd5234de19"]);
    assert.deepEqual(measure(answerFor([])), [141, "cc72f6f5791bdfa7d8727e0199a973a3b012fc335041ab306cb394949c79f9af"]);
    assert.deepEqual(measure(refusalItem("incomplete", [["instructions", 24]])), [66, "2f65145175d0e8b13501f3d846de07ddbb86d96b55d8da0c9b1749f0e05cb3a9"]);
    assert.deepEqual([PIN.One, PIN.Two], [
      "c60fb884bb5f2ec97133e89d4f7bf9b1b665a9c5c3ba3f491c05754b60e3cefa", "61af292106c2bd28f6a5911703acb7680fa35efbb6b389e7286beb4d2e42a5c8",
    ]);
    const loss = expectChanges("One", "start", "One", "withdraw");
    const stop = expectChanges("Two", "start", "Two", "withdraw");
    assert.deepEqual(loss.sets, ["80", "80", "80", `81${clean(rowsFor([mb]).support[0]!.hex)}`, "80", "80"], "One: only removedSupport (x,true,b)");
    assert.deepEqual(stop.sets, ["80", `81${clean(rowsFor([ma]).verdicts[0]!.hex)}`, "80", "80", "80", "80"], "Two: only removedVerdicts (x,true)");
    assert.deepEqual(measure(loss.item), [540, "b3050856d6900d55ddd0802bdd98586a1990c57e80e320351e58536e0a3ec91f"]);
    assert.deepEqual(measure(stop.item), [506, "906af38dbff87800ad24c466009a43ea1a72cf29bf4a26227bd540386c62b306"]);
    assert.equal(hex(file("loss.cbor")), loss.item);
    assert.equal(hex(file("stop.cbor")), stop.item);
    // Start to Restore: all six empty for both rules; One to Two at Withdraw: only removedVerdicts.
    for (const n of ["One", "Two"] as const) assert.deepEqual(expectChanges(n, "start", n, "restore").sets, ["80", "80", "80", "80", "80", "80"]);
    assert.deepEqual(expectChanges("One", "withdraw", "Two", "withdraw").sets, stop.sets);
  });
});

const clean = (s: string) => s.replace(/\s+/g, "");

describe("handoff §3: One and Two at all three snapshots", () => {
  const successes = lazyValue(() => {
    const out: { name: Name; snap: Snapshot; result: PortableResult }[] = [];
    for (const name of ["One", "Two"] as const) for (const snap of SNAPSHOTS) {
      const result = portable(run(name, snap));
      assert.equal(hex(resultBytes(result)), itemFor(WITNESSES[name][snap]), `${name} at ${snap}`);
      out.push({ name, snap, result });
    }
    return out;
  });
  test("all 36 ordered pairs of the six Candidates successes, computed, received and inspected", () => {
    const six = successes();
    let n = 0;
    for (const b of six) for (const a of six) {
      const e = expectChanges(b.name, b.snap, a.name, a.snap);
      check(compareSupport(sideInput(e.before, b.result), sideInput(e.after, a.result)), e);
      n += 1;
    }
    assert.equal(n, 36);
  });
  test("the loss and stop files are the computed reports; they decode with their digests; their reversals add back", () => {
    const at = (name: Name, snap: Snapshot) => successes().find((s) => s.name === name && s.snap === snap)!.result;
    for (const [name, f] of [["One", "loss.cbor"], ["Two", "stop.cbor"]] as const) {
      const e = expectChanges(name, "start", name, "withdraw");
      const r = compareSupport(sideInput(e.before, at(name, "start")), sideInput(e.after, at(name, "withdraw")));
      check(r, e);
      const d = decodeSupport(file(f), new Uint8Array(Buffer.from(sha(e.item), "hex")));
      assert.ok(d.ok);
      check(d.report, e);
      const back = expectChanges(name, "withdraw", name, "start");
      check(compareSupport(sideInput(back.before, at(name, "withdraw")), sideInput(back.after, at(name, "start"))), back);
      assert.deepEqual([back.sets[0], back.sets[2]], [e.sets[1], e.sets[3]], "the reversal adds what was removed");
    }
  });
  test("Start to Restore is empty for both rules; One to Two at Withdraw removes the verdict", () => {
    const at = (name: Name, snap: Snapshot) => successes().find((s) => s.name === name && s.snap === snap)!.result;
    for (const name of ["One", "Two"] as const) {
      const e = expectChanges(name, "start", name, "restore");
      check(compareSupport(sideInput(e.before, at(name, "start")), sideInput(e.after, at(name, "restore"))), e);
    }
    const e = expectChanges("One", "withdraw", "Two", "withdraw");
    check(compareSupport(sideInput(e.before, at("One", "withdraw")), sideInput(e.after, at("Two", "withdraw"))), e);
  });
  test("the Answer projections and Answer runs supply no support relation: insufficient-observation", () => {
    for (const name of ["One", "Two"] as const) {
      const start = successes().find((s) => s.name === name && s.snap === "start")!;
      const withdraw = successes().find((s) => s.name === name && s.snap === "withdraw")!;
      const b = side(name, WITNESSES[name].start);
      const a = side(name, WITNESSES[name].withdraw, "answer");
      const item = reportHex(b, a, outcome.insufficient());
      check(compareSupport(sideInput(b, start.result), sideInput(a, projectResult(withdraw.result))), { item, before: b, after: a, outcome: "insufficient-observation" });
      check(compareSupport(sideInput(b, start.result), sideInput(a, portable(run(name, "withdraw", { level: "answer" })))), { item, before: b, after: a, outcome: "insufficient-observation" });
    }
  });
  test("withhold 17 at Withdraw: both rules refuse at instructions[24]; the comparison is status", () => {
    for (const name of ["One", "Two"] as const) {
      const r = run(name, "withdraw", { skip: [17] });
      assert.ok(!r.ok);
      const refused = encodeObservation(r.observation);
      assert.equal(hex(resultBytes(refused)), refusalItem("incomplete", [["instructions", 24]]));
      const start = successes().find((s) => s.name === name && s.snap === "start")!;
      const b = side(name, WITNESSES[name].start);
      const a = { ...side(name, []), observation: obs.refusal("incomplete", [["instructions", 24]]) };
      check(compareSupport(sideInput(b, start.result), sideInput(a, refused)), { item: reportHex(b, a, outcome.status()), before: b, after: a, outcome: "status" });
    }
  });
});
