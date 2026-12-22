// Slice 4.33 (docs/alg2/4-33-symbolic-refusals.md): vectors/alg2/result-bytes.md §17. Which failure
// was reached? ./symbolic-fixture.ts holds the whole hand derivation. One at Withdraw runs from the
// committed evidence with two symbolic inputs: where the continuing comparison files a body, and
// one extra dispute in the graph given to standing. Both live in ./symbolic-child.ts, a bounded
// process that exits with its modified imports and prints counts alone.
//
// The three questions of the brief.
// Did the correction get far enough to check standing? Only with every answer present and each body
//   at its own address. A cycle at instruction 24 therefore implies a completed closure. An
//   incomplete at 24 gives no such assurance.
// Did two readers with the same failure at the same instruction miss the same evidence? No. A
//   missing 16 and a missing 17 give one 66-octet item, and either colliding pair another.
// What could either reader show someone with the signed file? Nothing about it from these runs. The
//   collision and the cycle are symbolic: no signed file here contains either.
//
// What the neighbouring controls establish, and what they do not.
// - ./standing.test.ts judges supplied decided graphs, disputed and mixed cycles included. It shows that the
//   real algorithm finds a cycle, without a program, a site or a result.
// - ./handoff-calls.test.ts files n at b's address through the runner's own symbolic entry, which
//   returns no handle even when it passes. It compares across a read and a correction inside a
//   call. §17's grid makes no further claim about calls.
// - Basis §22 in ./incoming.test.ts calculates 512 claimed graphs and declines 183. Declining is a
//   check of a claim on its own terms. No program ran, so there is no reason or site to encode.
// - ./retain-handoff.test.ts and ./reproduce-lab.test.ts still reproduce and verify the original
//   signed file. Nothing here changes it or says anything new about its contents.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { COLUMN, digestOf, GRID, itemOf, LEVELS, nameOf, PINNED, planOf, totalsOf, type Case, type Level } from "./symbolic-fixture.ts";

const CHILD = fileURLToPath(new URL("symbolic-child.ts", import.meta.url));
/** One bounded fresh process. It must end by itself, cleanly, with one line of counts. */
function child(...args: string[]): unknown {
  const r = spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", CHILD, ...args], {
    encoding: "utf8", timeout: 240_000, killSignal: "SIGKILL", maxBuffer: 1 << 20,
    env: { NODE_OPTIONS: "--max-old-space-size=1000", TMPDIR: process.env.TMPDIR },
  });
  assert.deepEqual([r.error, r.signal, r.status, r.stderr], [undefined, null, 0, ""], r.stderr);
  assert.match(r.stdout, /^[^\n]*\n$/, "one line");
  return JSON.parse(r.stdout);
}
const select = (...names: Parameters<typeof nameOf>[]): Case[] => names.map((n) => GRID.find((c) => c.name === nameOf(...n))!);
/** Run the named cases at each level, the original control after them, and compare the totals with the derivation. */
function check(cases: readonly Case[], levels: readonly Level[] = LEVELS): void {
  const totals = child("cases", levels.join(","), JSON.stringify(cases === GRID ? "grid" : cases.map((c) => c.name)));
  assert.deepEqual(totals, levels.map(() => totalsOf(cases)));
}

describe("result bytes §17 by hand", () => {
  test("the five items have their published octets and digests", () => {
    for (const [r, octets, digest] of PINNED) assert.deepEqual([itemOf(r).length, digestOf(itemOf(r))], [octets, digest], `${r.reason} ${r.site.length}`);
  });
  test("32 cases, one success, the 31-item column and 322 entries", () => {
    const refusals = GRID.flatMap((c) => (c.expected === "ok" ? [] : [itemOf(c.expected)]));
    const column = Buffer.concat(refusals);
    assert.deepEqual([GRID.length, new Set(GRID.map((c) => c.name)).size], [32, 32]);
    assert.deepEqual([refusals.length, column.length, digestOf(column)], [COLUMN.items, COLUMN.octets, COLUMN.digest]);
    assert.deepEqual([...new Set(GRID.map((c) => planOf(c).entries.length))].sort((x, y) => x - y), [2, 6, 12, 21]);
    assert.deepEqual(totalsOf(GRID), {
      runs: 32, successes: 1, refusals: 31, octets: 2_273, entries: 322, pins: 322, answers: 322, lookups: 644,
      comparisons: 32, conflicts: 18, standings: 2, groups: 6, extras: 1,
    });
  });
});

describe("result bytes §17: all 32 cases in a fresh process", () => {
  for (const level of LEVELS) test(`at ${level}: each outcome, item, decision and callback, then the original control`, () => check(GRID, [level]));
});

describe("result bytes §17: one question at a time, at all four levels", () => {
  test("n with a: the comparison remembers a body that only earlier instructions received", () => check(select(["n with a", null, false])));
  test("n with b: M's answer 13 conflicts with a body from another response", () => check(select(["n with b", null, false])));
  test("a conflict in 13 outranks a missing 16", () => check(select(["n with b", 16, false])));
  test("a missing 16 with ordinary addresses: one judgment, three visits and all 21 entries", () => check(select(["own", 16, false])));
  test("a conflict stops this plan before the endpoint batch", () => check(select(["n with b", 17, false])));
  test("the original run uses b's header twice and asks once", () => check(select(["own", null, false])));
  test("b → n closes a cycle with n → b", () => check(select(["own", null, true])));
  test("a missing proof of O1 keeps its call prefix and the diagnostic", () => check(select(["own", 1, false])));
  test("a with b conflicts at the link read", () => check(select(["a with b", null, false])));
});

describe("result bytes §17: refusals compared locally", () => {
  test("equal exactly when the reason and the whole site agree", () => {
    assert.deepEqual(child("equality"), { compared: 16, equal: 4 });
  });
});
