// Shared checks for the 4.3 tests: build witness inputs from hand sides and check a computed or
// received report against its hand item, field by field, after receipt.

import assert from "node:assert/strict";
import { inspectValue } from "../src/value.ts";
import { decodeResult, type PortableResult } from "../src/result.ts";
import {
  compareSupport, decodeSupport, SUPPORT_CHANGES, supportBytes, supportChange, supportDigest, supportLength, supportOutcome, supportSide,
  supportTypes, SupportWork, type SupportReport, type SupportSideInput,
} from "../src/support.ts";
import { payloadHex, typeHex } from "./result-fixture.ts";
import { hex, obs, sha, unhex, type HandSide } from "./support-fixture.ts";

/** A received portable result from a hand item, checked against its digest. */
export const received = (h: string): PortableResult => {
  const d = decodeResult(unhex(h), unhex(sha(h)));
  assert.ok(d.ok, `a hand result decodes: ${d.ok ? "" : d.reason}`);
  return d.result;
};

/** A side input for the witness; the observation is a portable result or a status. */
export const sideInput = (s: Omit<HandSide, "observation">, observation: PortableResult | "missing" | "withheld" | "interrupted"): SupportSideInput => ({
  expectedPin: unhex(s.expected), verdictLabel: s.verdict, supportLabel: s.support, unit: s.unit,
  actualPin: s.actual === null ? null : unhex(s.actual), observation,
});

export interface Expect {
  readonly item: string;
  readonly before: HandSide;
  readonly after: HandSide;
  readonly outcome: "status" | "insufficient-observation" | "incompatible-comparison" | "changes";
  /** For changes: Q, V and W type hex and the six payload hex. */
  readonly types?: readonly [string, string, string];
  readonly sets?: readonly string[];
}

/** Inspect one side record against its hand side, rebuilding the observation item by hand. */
function sideMatches(report: SupportReport, which: "before" | "after", want: HandSide) {
  const s = supportSide(report, which);
  const o = s.observation;
  assert.deepEqual(
    [hex(s.expectedPin), s.verdictLabel, s.supportLabel, s.unit, s.actualPin === null ? null : hex(s.actualPin)],
    [want.expected, want.verdict, want.support, want.unit, want.actual], `${which} side fields`,
  );
  const again = o.form === "answer" || o.form === "candidates" ? obs[o.form](hex(o.digest))
    : o.form === "refusal" ? obs.refusal(o.reason, o.site) : obs[o.form]();
  assert.equal(again, want.observation, `${which} observation`);
}

/** Check a report's bytes, digest and inspection against the expectation, then decode and check again. */
export function check(report: SupportReport, e: Expect) {
  // The computed or received report itself first, then the same bytes decoded again with the expected digest.
  assert.equal(hex(supportBytes(report)), e.item, "the report's bytes");
  for (const r of [report, decoded(hex(supportBytes(report)), sha(e.item))]) {
    assert.deepEqual([hex(supportBytes(r)), supportLength(r), hex(supportDigest(r))], [e.item, unhex(e.item).length, sha(e.item)]);
    assert.equal(supportOutcome(r), e.outcome);
    sideMatches(r, "before", e.before);
    sideMatches(r, "after", e.after);
    if (e.outcome === "changes") {
      const t = supportTypes(r);
      assert.deepEqual([typeHex(t.question), typeHex(t.verdict), typeHex(t.witness)], e.types);
      SUPPORT_CHANGES.forEach((name, i) => {
        const { type, value } = inspectValue(supportChange(r, name));
        assert.equal(payloadHex(type, value), e.sets![i], name);
      });
    } else {
      assert.throws(() => supportTypes(r), TypeError);
      for (const name of SUPPORT_CHANGES) assert.throws(() => supportChange(r, name), TypeError);
    }
  }
}

export const decoded = (h: string, digest?: string, meter?: SupportWork): SupportReport => {
  const d = decodeSupport(unhex(h), digest === undefined ? undefined : unhex(digest), meter);
  assert.ok(d.ok, `a report decodes: ${d.ok ? "" : d.reason}`);
  return d.report;
};

export const compute = (before: SupportSideInput, after: SupportSideInput, meter?: SupportWork) => compareSupport(before, after, meter);
