// Shared inputs for the 4.23 trial tests (docs/alg2/4-23-fork-two.md). Every constant is
// transcribed from the vectors and cited; none is captured from the trial's output.
//
// Derivations recorded for the later Rust export (each from the vectors alone, before any run):
// - Two's program (handoff §1): 4,311 octets at 61af2921…. One (one.cbor) has the same length. A
//   whole-program comparison finds one differing octet, zero-based 3633: 0x01 in One, 0x02 in Two
//   (`cmp -l one.cbor two.cbor` prints the one-based 3634 with octal 1 and 2). Handoff §2 reads it
//   as the numerator of the threshold at instruction 28.
// - Two's items at Withdraw: root 425 octets at a927d140… (invocations §6: no publication, so 36
//   octets shorter than One's 461), its child 311 at 7c6ce79a… and One's child 311 at e66a259b…
//   (the same instruction 1 and arguments, different parent digests); Basis 7,196 at 913e5a62…
//   (basis §11); the embedded context pair 892 at c89d8ad7…, evaluation 11,634 at f212393f… and
//   Replay 98 at 90bb631c… (replay §11, "What can Two reuse?"). The terms line occupies 351
//   octets at 4d400d81… (handoff §7).
// - Results (handoff §3): One at Withdraw, Answer 248 at cbfc9fc9… and Candidates (a only) 506 at
//   87e298d2…; Two at Withdraw, Answer (empty verdicts) 141 at cc72f6f5… and Candidates with both
//   labels present and empty 258 at b3c9a9d2…; Start Candidates (b, a in Ref order) 647 at
//   2e5459b5….
// - Comparisons (handoff §7): One → Two 506 at ceabf842… (only removedVerdicts = {(x, true)});
//   Two → One 506 at 0926e612… (only addedVerdicts); One → Two at Answer 338 at 100daaa5…
//   (insufficient-observation: support is not a field of an Answer); One at Start → One at Answer
//   338 at ade65f0e…; One → Two with the archive gap on the right 318 at f0f3f124… (status). The
//   false report: row 1 with removedVerdicts emptied, 399 octets at 14393709…. Its removed
//   relation held one [q, v] row of 108 octets (506 − 399 + 1, the one-octet empty array 80
//   replacing it); the four relations after it are each the empty array 80.
// - Handoff §3: One, loss 540 at b3050856… (only removedSupport = {(x, true, b)}); Two, stop 506 at
//   906af38d… (only removedVerdicts). The refusal at instructions[24]: 66 octets at 2f651451….
// - Work (handoff §4, Basis §11, replay §11): Two's routes answer the same 21 questions as One's:
//   21 pin and 21 answer questions, 42 coverage bodies (21 observations, 21 receipts) and 15
//   distinct (entry, row Ref) pairs: replay §11 lists 16 row bodies in entry order, and the two
//   pointer rows of entry 19 (R, pointers of O1) both name O1, member 50. Two program lookups:
//   Two itself and the policy. Of the 62 digest lookups: 4 offered items, the policy, 42 coverage
//   and 15 row pairs.
// - On the gap the run asks all 42 questions; it looks up the coverage bodies in execution order and
//   stops at the archive observation of entry 4, the last first-used entry: 41 lookups, the last
//   one missing; K's receipt f6b38162… (member 44), which only that observation names, is never
//   requested.

import { readFileSync } from "node:fs";
import { type Choices, T, TWO, type TwoChoices } from "../trials/handoff/choices.ts";
import type { Context, Options } from "../trials/handoff/check.ts";
import { forkCheck, type ForkReport } from "../trials/handoff/fork.ts";
import { CONTEXT, ROOT, WITHDRAWAL } from "./trial-handoff-fixture.ts";

export const handoff = (path: string): Uint8Array => new Uint8Array(readFileSync(new URL(`vectors/alg2/handoff/${path}`, ROOT)));
export const TWO_PROGRAM = handoff("two.cbor");
export const ONE_PROGRAM = handoff("one.cbor");
export const START = handoff("start.cbor");
export const GRANTED: TwoChoices = { ...TWO, grant: true };

/** Published sizes and digests (see the header for each source). */
export const FORK = {
  two: [4_311, "61af292106c2bd28f6a5911703acb7680fa35efbb6b389e7286beb4d2e42a5c8"],
  twoRoot: [425, "a927d1408be81a67b471b1b711671af83ca7e650c11cc38e6a5f7f2324aa033a"],
  oneChild: [311, "e66a259b6d5db081cb91a682de55f6903c75a8764f02d364ea7034c1759c4e00"],
  twoChild: [311, "7c6ce79a71fa8ba5a7d86b77d5f3e02bab6338083d0d049052fc74cc718d9b68"],
  twoBasis: [7_196, "913e5a628fbcdca77b8ee34fa509cbffb367e445e5a57fa0e795997460de2c57"],
  twoContext: [892, "c89d8ad734e22d28d9f72262039255c2c80105f1f4447c089dfa931f90db2c79"],
  twoEvaluation: [11_634, "f212393f2f84af433d99f03d9054f7a29a8ab73f501d7cde3380db7066248f23"],
  twoReplay: [98, "90bb631c77c279bf3780650447bc5c0dc96d631a795dd1ec20f7ccc2c501501d"],
  twoTerms: [351, "4d400d8119d4b9804e49fef309033df75bb2c9603981011ad5cd7bb90c50f08c"],
  oneAnswer: [248, "cbfc9fc92e67435f90911152e6fcb60461e849d7bc55b18aca59efcd5234de19"],
  oneCandidates: [506, "87e298d27c35abee9d30d74a4ddca229a5b75f19eedfbbaaac8459fc3cbaeffa"],
  twoAnswer: [141, "cc72f6f5791bdfa7d8727e0199a973a3b012fc335041ab306cb394949c79f9af"],
  twoCandidates: [258, "b3c9a9d2522b2101d0d3226ab7b1f6e3f6930d48c68eb9d16cf997e0282d10a4"],
  start: [647, "2e5459b585e270c8dcfe1b135c28e59dd019c26571c96ac37f6f74660056bec3"],
  oneToTwo: [506, "ceabf842b023fe0dcfccfbdfdbe07495d3ab107347562505bdb2df3e42b747a3"],
  twoToOne: [506, "0926e6126c54a9a2f99db7de9309fcafc1e84123049a93113e3599aeb2e44d5e"],
  answers: [338, "100daaa50a162d47d36790fa6f1ae1223917eeb29c756955d4877f8e65119024"],
  startAnswers: [338, "ade65f0e2ecacb75856d2236198007306ceda6aba699df81dc21e22d6587f6c7"],
  gap: [318, "f0f3f124ad16d8cd20134c70b1809f91e18dcac93d616d4ef3ed60a87a2da448"],
  falseReport: [399, "1439370970e79a4bd84713c73fb23c58017a2608304c9976c3b9ab2917cafaf3"],
  loss: [540, "b3050856d6900d55ddd0802bdd98586a1990c57e80e320351e58536e0a3ec91f"],
  stop: [506, "906af38dbff87800ad24c466009a43ea1a72cf29bf4a26227bd540386c62b306"],
  refusal: [66, "2f65145175d0e8b13501f3d846de07ddbb86d96b55d8da0c9b1749f0e05cb3a9"],
} as const;

/** K's receipt behind the archive observation (receipts §5's Z, file member 44). */
export const ARCHIVE_RECEIPT = "f6b38162";

/** One fork of these deliveries. */
export const fork = (
  deliveries: readonly Uint8Array[] = [WITHDRAWAL],
  x: { c?: Choices; t?: TwoChoices; context?: Context; two?: Uint8Array; start?: Uint8Array | null; o?: Options } = {},
): ForkReport => forkCheck(deliveries, x.context ?? CONTEXT, { two: x.two ?? TWO_PROGRAM, start: x.start ?? null }, x.c ?? T, x.t ?? GRANTED, x.o ?? {});
