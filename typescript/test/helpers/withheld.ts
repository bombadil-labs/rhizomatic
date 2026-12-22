// Pointer stores that withhold one answer or omit one row of it.

import { POINTER_T, REF_KEY_T, response } from "../hand.ts";
import { BODY, REF, type Vary } from "../rows-fixture.ts";
import { L0, offerFresh, pointersAt, pointersRows, qPtr, R0, withhold } from "../shared-pointers-fixture.ts";

export const withholdPtr = (who: "L" | "R", letter: string): Vary => (s) => {
  const h = who === "L" ? L0 : R0;
  const x = pointersAt(h, letter);
  withhold(s[who]!, qPtr(h, REF[letter]!), x.resp, x.bodies);
};
/** A fresh commitment to a smaller pointers answer: the omitted positions are gone, the body stays, a new token. */
export const omitPtr = (who: "L" | "R", letter: string, keep: number[]): Vary => (s) => {
  const h = who === "L" ? L0 : R0;
  offerFresh(s[who]!, qPtr(h, REF[letter]!), response(REF_KEY_T, POINTER_T, pointersRows(letter, keep)), keep.length > 0 ? [BODY[letter]!] : [], "02");
};
