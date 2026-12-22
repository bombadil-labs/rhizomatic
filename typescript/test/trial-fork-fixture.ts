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
