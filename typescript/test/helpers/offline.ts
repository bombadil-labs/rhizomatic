// Offline verification of a claim: no store is consulted.

import assert from "node:assert/strict";
import { type Claim, type Recipient } from "../question-fixture.ts";
import { verifyClaim, type Verified } from "../reproduce-fixture.ts";

/** Verifies a claim with no roster, body or answer: asking for one throws. */
export function verifyAlone(claim: Claim, r: Recipient): Verified {
  const v = verifyClaim(claim, r, {
    rosters: () => { throw new Error("a roster was asked for"); },
    bodies: () => { throw new Error("a body was asked for"); },
    held: () => { throw new Error("an answer was asked for"); },
  });
  assert.deepEqual(v.log, [], "no store callback ran");
  return v;
}
