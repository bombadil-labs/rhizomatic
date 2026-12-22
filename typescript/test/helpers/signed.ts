// Signed reports at each handoff snapshot.

import assert from "node:assert/strict";
import { SNAPSHOT, type Snapshot } from "../choose-fixture.ts";
import { answerOf, at, F } from "../connect-fixture.ts";
import { rowsOf } from "./claims.ts";

export const signed05 = (index: "body" | "proof") =>
  ([["E", "e"], ["S", "s"]] as const).map(([comp, y]) => {
    const rows = rowsOf(answerOf(SNAPSHOT["05"], at(comp, F(index, y))).resp);
    assert.equal(rows.length, 1);
    return rows[0]!;
  });
/** §27's seven holdings, §29's pairs: mask and the pairs (by mapping) that survive. */
export const TABLE: Record<Snapshot, readonly [number, string]> = {
  "01": [3, "m,n"],
  "02": [1, ""],
  "03": [0, ""],
  "05": [7, "m,n m,p n,p"],
  "09": [2, ""],
  "09r3": [2, ""],
  "04": [2, ""],
};
