// The import of standing by correct.ts, forwarded inside the child of ./symbolic.test.ts: the real
// algorithm on the original candidates and meter, with only the group lookup wrapped. A graph with
// the extra pair must end in a cycle here, before the correction consumes the outcome.

import assert from "node:assert/strict";
import { standing as real, type GroupLookup, type StandingResult, type StandingWork } from "../src/standing.ts";
import type { Value } from "../src/value.ts";
import { armed, type StandingRecord } from "./symbolic-experiment.ts";

export * from "../src/standing.ts";

export function standing(candidates: Value, lookup: GroupLookup, meter?: StandingWork): StandingResult {
  const run = armed();
  const record: StandingRecord = { groups: [], extras: 0, outcome: null };
  run.standings.push(record);
  const result = real(candidates, (target) => run.group(target, lookup(target)), meter);
  record.outcome = result.ok ? "success" : result.reason;
  if (run.extra) assert.equal(record.outcome, "cycle", "standing: b → n with n → b is an admitted cycle");
  return result;
}
