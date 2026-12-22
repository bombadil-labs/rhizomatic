// The import of standing by correct.ts, forwarded inside the child of ./symbolic.test.ts: the real
// algorithm on the original candidates and meter, with only the group lookup wrapped. A graph with
// the extra pair must end in a cycle here, before the correction consumes the outcome.

import assert from "node:assert/strict";
import { standing as real, type GroupLookup, type StandingResult, type StandingWork } from "../src/standing.ts";
import type { Value } from "../src/value.ts";
import { armed, hexOf, type StandingRecord } from "./symbolic-experiment.ts";
import { REF } from "./symbolic-fixture.ts";

export * from "../src/standing.ts";

export function standing(candidates: Value, lookup: GroupLookup, meter?: StandingWork): StandingResult {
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
  }, meter);
  record.outcome = result.ok ? "success" : result.reason;
  if (run.extra) assert.equal(record.outcome, "cycle", "standing: b → n with n → b is an admitted cycle");
  return result;
}
