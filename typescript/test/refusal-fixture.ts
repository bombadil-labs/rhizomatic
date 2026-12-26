import { ar, clean, hex, int, K, sha, tx, unhex } from "./hand.ts";
import { choice, dropLast, generation3, H, P, PIN, publish, Q, S, T, W, withImports, type Choice } from "./publication-fixture.ts";

export { ar, clean, hex, int, K, sha, tx, unhex } from "./hand.ts";
export { BODY, choice, H, P, PIN, publish, Q, S, table, W, ZERO32, type Choice } from "./publication-fixture.ts";

/** Replace the one appearance of a hand item. */
function once(b: Uint8Array, from: string, to: string): Uint8Array {
  const parts = hex(b).split(clean(from));
  if (parts.length !== 2) throw new Error("the item appears once");
  return unhex(parts.join(clean(to)));
}

/** P at generation 3: the octet after the domain. */
export const P3 = once(P, tx("rhizomatic.program") + "02", tx("rhizomatic.program") + "03");
const OUTPUT = [tx("keep"), T, ar(tx("f"), tx("rows"))] as const;
/** P with null as a fourth item of its output declaration: no interface (program bytes §6). */
export const PNULL = once(P, ar(...OUTPUT), ar(...OUTPUT, "f6"));
/** P with the output operand ["missing","rows"]: the expected interface, an unknown name. */
export const PMISSING = once(P, ar(...OUTPUT), ar(OUTPUT[0], OUTPUT[1], ar(tx("missing"), tx("rows"))));
/** The parent of P with just the child pin replaced by the pin of X. */
export const parentOf = (x: Uint8Array) => once(H, PIN.P, sha(x));
/** H as p at 0, H again as copy1 through copy(j−1), and other at j. */
export const rootOf = (j: number, x: Uint8Array) => withImports([
  ["p", sha(H)], ...Array.from({ length: j - 1 }, (_, i) => [`copy${i + 1}`, sha(H)] as const), ["other", sha(parentOf(x))],
]);

/** K's simple publication of P3, and the same assertion at generation 3. */
export const KP3 = publish(K, P3);
export const KP3_G3 = generation3(KP3);
export const KP3_CUT = dropLast(KP3);

export type Step = readonly [section: string, ordinal: number];
export interface Refusal { readonly reason: string; readonly site: readonly Step[] }
/** The parts of an item before the reason: 38 octets. */
export const PREFIX = "86" + "71" + "7268697a6f6d617469632e726573756c74" + "02" + "69" + "707265766965772e31" + "67" + "7265667573616c";
export const REASON: Readonly<Record<string, string>> = {
  "unsupported": "6b" + "756e737570706f72746564",
  "invalid-program": "6f" + "696e76616c69642d70726f6772616d",
  "invalid-binding": "6f" + "696e76616c69642d62696e64696e67",
};
export const itemOf = (r: Refusal) => PREFIX + REASON[r.reason]! + ar(...r.site.map(([s, o]) => ar(tx(s), int(o))));

export const at = {
  I: (o: number): Step => ["imports", o], O: (o: number): Step => ["outputs", o], T: (o: number): Step => ["instructions", o],
};
const { I, O, T: C } = at;
const no = (reason: string, ...site: Step[]): Refusal => ({ reason, site });

/** §16's published octets and SHA-256. */
export const PINNED: readonly (readonly [what: string, refusal: Refusal, octets: number, digest: string])[] = [
  ["unsupported []", no("unsupported"), 51, "99d0efc5cb8e007c38d6f0cb33360fee270390cc5659fe0293d608c6b12a89f7"],
  ["invalid-program []", no("invalid-program"), 55, "16fe49a5658e04028db9fb458248a1d7e6ed0c429e02286c319fe2ebd817789c"],
  ["invalid-binding []", no("invalid-binding"), 55, "bf5a84e4a7d78a343af1c7cbe5c3fa7335c13374297d0c559dfd31070dc50251"],
  ["invalid-program I24/I0", no("invalid-program", I(24), I(0)), 76, "a7955a80a43baf1f8013ac699173cd58cbadceeb3ce9722e9306e57d1564ef93"],
  ["invalid-program I24/I0/O0", no("invalid-program", I(24), I(0), O(0)), 86, "8ce996d6012a4e49d73e9d39bfde0d291e8d2ef02a5ab074f19a8ea322a98456"],
  ["invalid-program I24/I0/T0", no("invalid-program", I(24), I(0), C(0)), 91, "3d0c97123a0212614abac101bcef87fb7bfaaddf4380cc649c17f48ffe699964"],
  ["unsupported I24/I0", no("unsupported", I(24), I(0)), 72, "82df08b48e589b92d734dc779d00f0bc0e108c11f3d9d31dd51afb00e85fe9a5"],
];
export const COLUMN = { items: 39, distinct: 14, octets: 2_922, digest: "b6b498d649ff533c204b90d8d3e9fb33e0b3601ec9ac40c1c27d8e417af1b258" } as const;

/** A row's child X, whether X is supplied, its selection and its outcome with P and without. */
interface Row {
  readonly what: string;
  readonly x: Uint8Array;
  readonly omitted?: true;
  readonly selects?: true;
  readonly present: (j: number) => Refusal | "ok" | "framing";
  readonly missing: (j: number) => Refusal | "framing";
}
const lost = () => no("invalid-program", I(0), I(0));
export const ROWS: readonly Row[] = [
  { what: "Q", x: Q, present: () => "ok", missing: lost },
  { what: "Q, select KP at [j,0]", x: Q, selects: true, present: () => no("invalid-binding"), missing: lost },
  { what: "Q, omit Q", x: Q, omitted: true, present: (j) => no("invalid-program", I(j), I(0)), missing: lost },
  { what: "a fourth output item", x: PNULL, present: (j) => no("invalid-program", I(j), I(0)), missing: lost },
  { what: "an unknown output operand", x: PMISSING, present: (j) => no("invalid-program", I(j), I(0), O(0)), missing: lost },
  { what: "W", x: W, present: (j) => no("invalid-program", I(j), I(0), C(0)), missing: lost },
  { what: "P3", x: P3, present: (j) => no("unsupported", I(j), I(0)), missing: (j) => no("unsupported", I(j), I(0)) },
  { what: "S", x: S, present: () => "framing", missing: () => "framing" },
];
export const KP = publish(K, P);

export interface Case {
  readonly name: string;
  readonly j: number;
  readonly root: Uint8Array;
  readonly items: readonly Uint8Array[];
  readonly choices: readonly Choice[];
  readonly lookups: readonly string[];
  readonly expected: Refusal | "ok" | "framing";
  /** Path steps and destination checks. */
  readonly walked: readonly [steps: number, checks: number];
}
export function gridCase(j: number, present: boolean, row: Row): Case {
  const root = rootOf(j, row.x);
  const parent = parentOf(row.x);
  const items = [root, H, ...(present ? [P] : []), parent, ...(row.omitted === true ? [] : [row.x])];
  return {
    name: `j = ${j}, P ${present ? "present" : "missing"}, ${row.what}`, j, root, items,
    choices: row.selects === true ? [choice([BigInt(j), 0n], KP, PIN.P)] : [],
    lookups: [sha(root), PIN.H, PIN.P, sha(parent), sha(row.x)],
    expected: present ? row.present(j) : row.missing(j),
    walked: present && row.selects === true ? [2, 1] : [0, 0],
  };
}
export const GRID: readonly Case[] = [1, 23, 24].flatMap((j) => [true, false].flatMap((p) => ROWS.map((row) => gridCase(j, p, row))));

/** A chain of n parents over a leaf: parent 0 pins the leaf, parent k pins parent k − 1. Outermost first. */
export function chain(n: number, leaf: Uint8Array): Uint8Array[] {
  const items = [leaf];
  for (let k = 0; k < n; k += 1) items.unshift(parentOf(items[0]!));
  return items;
}
