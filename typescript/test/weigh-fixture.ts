// Hand fixtures for slice 3.51 (docs/alg2/3-51-program-means.md), evidence 2: Weigh of
// vectors/alg2/replay.md §27. Weigh keeps Choose (./choose-fixture.ts) through instruction 44, replaces
// preferred by credit, a Number value, and appends §26's three instructions (./tally-fixture.ts) as 45
// distinct, 46 byMapping and 47 bySource, with wanted.rows from 0 as requests and offers.rows from 44
// as offers, and §26's four outputs. The whole is assembled here by the hand encoders and compared with
// weigh.cbor. The stores, uses, entries and callbacks are Choose's: §27 says they are unchanged from §25
// on the same holdings, so the hand model of ./choose-fixture.ts gives them from the case data alone.
// The expected Answer and Candidates are §26's for {t} at the snapshot's §24 mask, from the hand model
// of ./tally-fixture.ts.
//
// Derivation of §27's table. maskOf (./choose-fixture.ts) gives the offers that reach 44: 01 → m, n
// (3), 02 → m (1), 03 → none (0), 05 → m, n, p (7), 09 → n (2), 09r3 → n (2: e has no author proof),
// and the co-signature edit 04 → n (2: neither proof authorizes e). With credit 1 the means per
// mapping are (u − b)/(u + b) and per source (min(u,1) − b)/(min(u,1) + b): 01 0 and 0, 02 1 and 1,
// 03 None and None, 05 1/3 and 0, and −1 and −1 for the three rows with only n.

import { readFileSync } from "node:fs";
import type { Value } from "../src/value.ts";
import { ar, clean, hex, sha } from "./hand.ts";
import { decl, opd } from "./policy-fixture.ts";
import { value } from "./restrictions-helpers.ts";
import { arrayItems, type RetainInputs } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { bindOf, CONNECT } from "./connect-fixture.ts";
import { argsOf as connectArgs, tableOf } from "./loose-fixture.ts";
import type { Call } from "./policy-fixture.ts";
import { labOf, maskOf, TAIL, type Snapshot } from "./choose-fixture.ts";
import { OFFERS_T, summarize, fld } from "./prefer-fixture.ts";
import { creditHex, CREDITS, DISTINCT, DISTINCT_T, MEAN_T, REDUCERS, type Q } from "./tally-fixture.ts";
import { I_ } from "./policy-fixture.ts";

export const WEIGH_BYTES = new Uint8Array(readFileSync(new URL("../../vectors/alg2/weigh.cbor", import.meta.url)));
export const WEIGH_FILE = hex(WEIGH_BYTES);
export const WEIGH_OCTETS = 7088;
export const WEIGH_PIN = "9b83245202d114a990d45fa9cbf4ecdf1e1c609d62c3d730d304cd1d825efd06";

// ---------------------------------------------------------------------------------------------
// Weigh: Connect's head through 38, credit appended, Choose's 39–44 and §26's three instructions.

/** §26's instructions on wanted.rows and offers.rows: 45 distinct, 46 byMapping, 47 bySource. */
export const WEIGH_TAIL = [
  decl.ins("distinct", I_.project(opd("offers", "rows"), arrayItems(DISTINCT)[2]!)),
  decl.ins("byMapping", summarize(opd("wanted", "rows"), opd("offers", "rows"), fld("key"), REDUCERS)),
  decl.ins("bySource", summarize(opd("wanted", "rows"), opd("distinct", "rows"), fld("key"), REDUCERS)),
];
export const WEIGH_OUTPUTS = [
  decl.out("mappings", MEAN_T, opd("byMapping", "rows")), decl.out("sources", MEAN_T, opd("bySource", "rows")),
  decl.out("eligible", OFFERS_T, opd("offers", "rows")), decl.out("evidence", DISTINCT_T, opd("distinct", "rows")),
];
export function weigh(): string {
  const items = arrayItems(CONNECT);
  const params = arrayItems(items[3]!);
  const instructions = arrayItems(items[6]!);
  return clean(ar(items[0]!, items[1]!, items[2]!, ar(...params, decl.param("credit", "value", "01")), items[4]!, items[5]!,
    ar(...instructions.slice(0, 39), ...TAIL.slice(0, 6), ...WEIGH_TAIL), ar(...WEIGH_OUTPUTS)));
}
export const WEIGH = weigh();

// ---------------------------------------------------------------------------------------------
// Runs

export const weighArgs = (credit: Q = CREDITS[0]!): [string, Value][] => [...connectArgs(), ["credit", value(creditHex(credit))]];
export const weighInputs = (s: Snapshot, credit: Q = CREDITS[0]!, withhold: ReadonlySet<string> = new Set()):
  RetainInputs & { lab: ReturnType<typeof labOf> } => {
  const lab = labOf(s, withhold);
  return {
    lab, selection: () => selectionOf(WEIGH, []), args: () => weighArgs(credit), answers: ["mappings", "sources"],
    candidates: ["eligible", "evidence"], table: (log) => tableOf(lab, log as Call[]), assignments: bindOf(),
  };
};
export { maskOf, sha };
