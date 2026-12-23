// Signed reports at each handoff snapshot.

import assert from "node:assert/strict";
import { callsOf, chooseUses, entriesOf, keyOfUseOf, SNAPSHOT, type labOf, type Snapshot } from "../choose-fixture.ts";
import { answerOf, at, F } from "../connect-fixture.ts";
import { usedKeys } from "../loose-fixture.ts";
import { rowsOf } from "./claims.ts";

import { type ProgramRun } from "../../src/program.ts";
import { sharedEntries } from "../../src/internal/shared-api.ts";
import { type Call } from "./columns.ts";
import { sharedUseCount } from "./shared.ts";
import { runShared } from "./program-run.ts";

export const signed05 = (index: "body" | "proof") =>
  ([["E", "e"], ["S", "s"]] as const).map(([comp, y]) => {
    const rows = rowsOf(answerOf(SNAPSHOT["05"], at(comp, F(index, y))).resp);
    assert.equal(rows.length, 1);
    return rows[0]!;
  });
/** §27's seven holdings, §29's pairs: mask and the pairs (by mapping) that survive. */
export const SURVIVING_PAIRS: Record<Snapshot, readonly [number, string]> = {
  "01": [3, "m,n"],
  "02": [1, ""],
  "03": [0, ""],
  "05": [7, "m,n m,p n,p"],
  "09": [2, ""],
  "09r3": [2, ""],
  "04": [2, ""],
};

/** Every use in order, the entries and the callbacks of a run at s, from the holdings alone. */
export function checkDemands(r: ProgramRun, s: Snapshot, log: Call[], lab: ReturnType<typeof labOf>) {
  const uses = chooseUses(s);
  const shared = runShared(r);
  assert.deepEqual([sharedUseCount(shared), sharedEntries(shared)], [uses.length, entriesOf(s)]);
  assert.deepEqual(usedKeys(r), uses.map((u) => keyOfUseOf(s, u)));
  assert.deepEqual(log, callsOf(s, lab));
}
