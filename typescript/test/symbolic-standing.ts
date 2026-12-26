// The import of standing by correct.ts, forwarded inside the child of ./symbolic.test.ts: the real
// algorithm on the original candidates, with only the group lookup wrapped. A graph with
// the extra pair must end in a cycle here, before the correction consumes the outcome.

import assert from "node:assert/strict";
import type { Budget } from "../src/internal/budget.ts";
import { standingIn as real } from "../src/internal/standing-handle.ts";
import type { GroupLookup } from "../src/internal/standing.ts";
type StandingResult = ReturnType<typeof real>;
import type { Value } from "../src/value.ts";
import { armed, hexOf, type StandingRecord } from "./symbolic-experiment.ts";
import { REF } from "./symbolic-fixture.ts";

export * from "../src/internal/standing-handle.ts";

export function standingIn(candidates: Value, lookup: GroupLookup, budget: Budget): StandingResult {
  const run = armed();
  const record: StandingRecord = { groups: [], extras: 0, outcome: null };
  run.standings.push(record);
  const result = real(candidates, (target) => {
    const original = lookup(target);
    const supplied = run.group(target, original);
    // A suppression would close the same cycle. Check the actual disposition at the boundary.
    if (run.extra && hexOf(target) === REF.n) {
      assert.deepEqual(supplied?.map((p) => [hexOf(p.source), p.disposition]), [[REF.b, "dispute"]], "standing receives a dispute at n");
    } else assert.equal(supplied, original);
    return supplied;
  }, budget);
  record.outcome = result.ok ? "success" : result.reason;
  if (run.extra) assert.equal(record.outcome, "cycle", "standing: b → n with n → b is an admitted cycle");
  return result;
}
