// Hand fixtures for slice 3.50 (docs/alg2/3-50-ordered-choices.md), evidence 2: Choose of
// vectors/alg2/replay.md §25. Choose keeps Connect (./connect-fixture.ts) through instruction 38 and
// appends preferred and instructions 39–46 as §25 describes; the tail is assembled here by the hand
// encoders from that notation and the whole compared with choose.cbor. The stores are Connect's
// (./loose-fixture.ts labFor): every question of a case, with K's receipt and J's observation over
// its committed answer. The hand model below derives, from the case data alone, which sources reach
// 40 and 41, which of them have a matching author proof at 42, the offers that reach board and the
// uses and entries of every run. It never consults the witness.
//
// Derivation. Connect's contributors (two tools §1) are m→e and n→s at 01, m→e at 02, none at 03,
// m→e, p→e, n→s at 05, n→s at 09 (x suppresses e) and m→e, n→s at 09 with E revision 03 (the
// correction no longer suppresses e). 39 projects their distinct sources in Ref order (e c9… < s
// f3…). 40 and 41 send each key to E then S, so each source adds four uses. 42 keeps a body whose
// (Ref, author) equals some proof's (Ref, signer): e by K and s by L, unless the case replaces or
// empties that proof. 43 joins each kept contributor to its signed source; 44 writes the author as
// writer. The offers are therefore §24's rows m, n, p for the signed contributors, a §24 mask.

import { readFileSync } from "node:fs";
import type { Value } from "../src/value.ts";
import { ar, clean, hex, sha, tx, unhex } from "./hand.ts";
import { decl, I_, opd, X } from "./policy-fixture.ts";
import { value } from "./restrictions-helpers.ts";
import { arrayItems, type RetainInputs } from "./retain-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import {
  at, AUTHOR, batchesOf, callsOf as connectCalls, CASE, CONNECT, F, I, keyOfUse, qOf, usesOf, type Case, type Component, type Use,
} from "./connect-fixture.ts";
import { argsOf as connectArgs, labFor, tableOf } from "./loose-fixture.ts";
import { bindOf } from "./connect-fixture.ts";
import type { Call } from "./policy-fixture.ts";
import { CHOICE, fld, OFFERS, OUTPUTS, preferredHex, REDUCERS, summarize, type Offer, type Pref } from "./prefer-fixture.ts";

export const CHOOSE_BYTES = new Uint8Array(readFileSync(new URL("../../vectors/alg2/choose.cbor", import.meta.url)));
export const CHOOSE_FILE = hex(CHOOSE_BYTES);
export const CHOOSE_OCTETS = 6977;
export const CHOOSE_PIN = "d271f20483e32ed372a765156684c14e3fc9f7a8995e8139c3ba8b39606ff757";

// ---------------------------------------------------------------------------------------------
// Choose: Connect's head through 38, preferred appended, 39–46 and the outputs of §24.

const f = (e: string, n: string) => X.field(e, n);
const row = X.row;
const value_ = (n: string) => f(f(row, "value"), n);
const left = (n: string) => f(f(row, "left"), n);
export const TAIL = [
  decl.ins("sources", I_.project(opd("kept", "rows"), X.record(["ref", f(row, "source")]))),
  decl.ins("bodies", I_.read("tools", "body", opd("sources", "rows"))),
  decl.ins("marks", I_.read("tools", "proof", opd("sources", "rows"))),
  decl.ins("signed", I_.match(opd("bodies", "rows"), opd("marks", "rows"), X.tuple(value_("ref"), value_("author")),
    X.tuple(value_("ref"), value_("signer")), "present")),
  decl.ins("paired", ar(tx("join"), opd("kept", "rows"), opd("signed", "rows"), f(row, "source"), value_("ref"))),
  decl.ins("offers", I_.project(opd("paired", "rows"), X.record(
    ["key", X.record(["destination", left("destination")], ["root", left("root")])],
    ["mapping", left("mapping")], ["source", left("source")], ["value", left("value")], ["writer", f(f(f(row, "right"), "value"), "author")],
  ))),
  decl.ins("board", summarize(opd("wanted", "rows"), opd("offers", "rows"), fld("key"), REDUCERS)),
  decl.ins("choice", CHOICE),
];
export function choose(): string {
  const items = arrayItems(CONNECT);
  const params = arrayItems(items[3]!);
  const instructions = arrayItems(items[6]!);
  const outputs = OUTPUTS.map((o, i) => (i === 2 ? decl.out("eligible", arrayItems(o)[1]!, opd("offers", "rows")) : o));
  return clean(ar(items[0]!, items[1]!, items[2]!, ar(...params, decl.param("preferred", "value", "07")), items[4]!, items[5]!,
    ar(...instructions.slice(0, 39), ...TAIL), ar(...outputs)));
}
export const CHOOSE = choose();
/** The name of Connect's instruction k, read from its bytes. */
export const connectName = (k: number) => arrayItems(arrayItems(arrayItems(CONNECT)[6]!)[k]!)[0]!;

// ---------------------------------------------------------------------------------------------
// The hand model

export type Snapshot = "01" | "02" | "03" | "05" | "09" | "09r3" | "04";
/** §25's rows, and the co-signature edit of 01 (E revision 04, e proved only by L's co-signature). */
export const SNAPSHOT: Record<Snapshot, Case> = {
  "01": CASE["01"], "02": CASE["02"], "03": CASE["03"], "05": CASE["05"], "09": CASE["09"], "09r3": CASE["09r3"],
  "04": { ...CASE["01"], eRev: "04", proofs: { e: ["L"] } },
};
/** Connect's contributors of each snapshot, (mapping, source) in output order (two tools §1 and §25). */
export const CONTRIBUTORS: Record<Snapshot, readonly (readonly [string, string])[]> = {
  "01": [["m", "e"], ["n", "s"]], "02": [["m", "e"]], "03": [], "05": [["m", "e"], ["p", "e"], ["n", "s"]], "09": [["n", "s"]],
  "09r3": [["m", "e"], ["n", "s"]], "04": [["m", "e"], ["n", "s"]],
};
const REF_ORDER = ["e", "s"] as const;
export const sourcesOf = (s: Snapshot) => REF_ORDER.filter((y) => CONTRIBUTORS[s].some(([, src]) => src === y));
/** A tool holding y has a proof by y's author: e lives in E, s in S. */
export const signed = (s: Snapshot, y: string) => {
  const c = SNAPSHOT[s];
  const held = y === "e" ? c.E.includes("e") : true;
  return held && (c.proofs[y] ?? [AUTHOR[y]!]).includes(AUTHOR[y]!);
};
export const offersOf = (s: Snapshot): Offer[] =>
  CONTRIBUTORS[s].filter(([, y]) => signed(s, y)).map(([m]) => OFFERS.find((o) => o.mapping === m)!);
export const maskOf = (s: Snapshot) => offersOf(s).reduce((b, o) => b | (1 << OFFERS.indexOf(o)), 0);

const T_ = (site: number, index: "body" | "proof", ys: readonly string[]): Use[] =>
  ys.flatMap((y) => (["E", "S"] as Component[]).map((comp) => ({ site, ask: at(comp, F(index, y)) })));
/** Connect's uses, then body and proof of each source at 40 and 41, key-major, E then S. */
export const chooseUses = (s: Snapshot): Use[] => [...usesOf(SNAPSHOT[s]), ...T_(40, "body", sourcesOf(s)), ...T_(41, "proof", sourcesOf(s))];
export const entriesOf = (s: Snapshot) => new Set(chooseUses(s).map((u) => keyOfUse(SNAPSHOT[s], u))).size;

// ---------------------------------------------------------------------------------------------
// Runs

export const keyOfUseOf = (s: Snapshot, u: Use) => keyOfUse(SNAPSHOT[s], u);
export const withheldKey = (s: Snapshot, comp: Component, ask: ReturnType<typeof F> | ReturnType<typeof I>) =>
  keyOfUse(SNAPSHOT[s], { site: 0, ask: at(comp, ask) });
export const labOf = (s: Snapshot, withhold: ReadonlySet<string> = new Set()) => labFor(SNAPSHOT[s], chooseUses(s), withhold);
export const chooseArgs = (pref: Pref): [string, Value][] => [...connectArgs(), ["preferred", value(preferredHex(pref))]];
export const chooseInputs = (s: Snapshot, pref: Pref = "K", withhold: ReadonlySet<string> = new Set()): RetainInputs & { lab: ReturnType<typeof labOf> } => {
  const lab = labOf(s, withhold);
  return {
    lab, selection: () => selectionOf(CHOOSE, []), args: () => chooseArgs(pref), answers: ["choice"], candidates: ["board", "eligible"],
    table: (log) => tableOf(lab, log as Call[]), assignments: bindOf(),
  };
};
/**
 * The callbacks of a full run, from the holdings alone: Connect's batches through 38 as
 * ./connect-fixture.ts derives them (one per read step, one per incoming key and one per endpoint
 * pair at a correction), then one batch for 40 and one for 41, new entries only.
 */
export function callsOf(s: Snapshot, lab: ReturnType<typeof labOf>): Call[] {
  const seen = new Set<string>();
  const out: Call[] = [];
  const batches = [...batchesOf(SNAPSHOT[s]), T_(40, "body", sourcesOf(s)), T_(41, "proof", sourcesOf(s))];
  for (const b of batches) {
    out.push(...connectCalls(lab, b.filter((u) => {
      const k = keyOfUse(SNAPSHOT[s], u);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })));
  }
  return out;
}
export { qOf, sha, unhex, I, F, at, CASE, AUTHOR };
