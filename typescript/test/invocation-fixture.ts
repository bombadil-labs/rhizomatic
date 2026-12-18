// Hand-built invocation and call items for slice 4.5 (docs/alg2/4-5-invocation-items.md) under
// spec/alg2/13-invocations.md §§1–3. Every item here is assembled by the hand encoder of ./hand.ts
// from the fields that vectors/alg2/invocations.md states, never from the witness and never from
// the delivered handoff file. The tests compare these bytes with the published lengths and
// digests, then with what the witness reads.

import { readFileSync } from "node:fs";
import { ar, bs, clean, hd, hex, int, J, K, NULL, o1, e as eRef, rec, sha, tx, unhex, VECTORS } from "./hand.ts";
import { inspectValue, type Value, type ValueInput, type ValueType } from "../src/value.ts";
import type { Target } from "../src/assertion.ts";
import {
  callInstruction, callParent, identityArgument, identityArguments, identityKind, invocationAt, invocationBatch,
  invocationCandidates, invocationComponent, invocationComponents, invocationLevel, invocationOutputs, invocationPin,
  invocationPublication, invocationPublications, invocationRestriction, invocationRestrictions, invocationSlots,
  type InvocationIdentity,
} from "../src/invocation.ts";

export { ar, bs, clean, hd, hex, int, sha, tx, unhex };

// ---------------------------------------------------------------------------------------------
// The encoder of 13 §§1–3. Integers are bigint so that 2^53 and 2^64 stay exact.

export type Cutoff = readonly [op: bigint | number, time: bigint | number, includeUntimed: boolean];
/** [name, source hex, boundary hex, cutoffs, [authority hex, choice hex]] */
export type Component = readonly [name: string, source: string, boundary: string, cutoffs: readonly Cutoff[], trust: readonly [string, string]];
/** [i] or [i, name, boundary hex, cutoffs] */
export type Retained = readonly [bigint | number] | readonly [bigint | number, string, string, readonly Cutoff[]];
export type Restriction = readonly [path: readonly (bigint | number)[], slot: bigint | number, retained: readonly Retained[]];
export type Level = "answer" | "candidates" | "basis" | "replay";

export interface RootSpec {
  readonly pin: string;
  readonly publications: readonly (readonly [path: readonly (bigint | number)[], ref: string])[];
  /** Each argument is one complete embedded pair in hex. */
  readonly args: readonly string[];
  readonly outputs: readonly (bigint | number)[];
  readonly candidates: readonly (bigint | number)[];
  readonly level: Level;
  readonly at: bigint | number | null;
  readonly batch: boolean;
  readonly slots: readonly (readonly Component[])[];
  readonly restrictions: readonly Restriction[];
}

export const ROOT = "rhizomatic.invocation";
export const CALL = "rhizomatic.call";
export const PREFIX = (domain: string) => tx(domain) + "02" + tx("preview.1");

export const path = (p: readonly (bigint | number)[]) => ar(...p.map((x) => int(BigInt(x))));
export const cutoffs = (cs: readonly Cutoff[]) => ar(...cs.map(([op, t, inc]) => ar(int(BigInt(op)), int(BigInt(t)), inc ? "f5" : "f4")));
export const component = ([name, source, boundary, cs, [authority, choice]]: Component) =>
  ar(tx(name), bs(source), bs(boundary), cutoffs(cs), ar(bs(authority), bs(choice)));
export const retained = (r: Retained) =>
  r.length === 1 ? ar(int(BigInt(r[0]))) : ar(int(BigInt(r[0])), tx(r[1]), bs(r[2]), cutoffs(r[3]));
export const restriction = ([p, slot, rs]: Restriction) => ar(path(p), int(BigInt(slot)), ar(...rs.map(retained)));
export const ordinals = (xs: readonly (bigint | number)[]) => ar(...xs.map((x) => int(BigInt(x))));

/** The 13 items of a root in order, each in hex, for tests that replace one item. */
export function rootItems(s: RootSpec): string[] {
  return [
    tx(ROOT), "02", tx("preview.1"),
    bs(s.pin),
    ar(...s.publications.map(([p, ref]) => ar(path(p), bs(ref)))),
    ar(...s.args),
    ordinals(s.outputs),
    ordinals(s.candidates),
    tx(s.level),
    s.at === null ? NULL : int(BigInt(s.at)),
    s.batch ? "f5" : "f4",
    ar(...s.slots.map((cs) => ar(...cs.map(component)))),
    ar(...s.restrictions.map(restriction)),
  ];
}

export const rootHex = (s: RootSpec): string => ar(...rootItems(s));

/** The 6 items of a call in order, each in hex. */
export const callItems = (parent: string, instruction: bigint | number, args: readonly string[]) =>
  [tx(CALL), "02", tx("preview.1"), bs(parent), int(BigInt(instruction)), ar(...args)];

export const callHex = (parent: string, instruction: bigint | number, args: readonly string[]) => ar(...callItems(parent, instruction, args));

/** An embedded pair [type, payload]. */
export const pair = (type: string, payload: string) => ar(type, payload);

// ---------------------------------------------------------------------------------------------
// §1 and §2 of the invocation cases

/** P's pin and its parent's pin, from program-bytes.md, and K's publication Ref of P. */
export const P_PIN = "f8c0de9410e071966b4d0fb0fd937bc92b032d2be8bf9e081eecc229082050cd";
export const P_PARENT_PIN = "5432a29d711a223ad5b8909f4edbab9d2e93f10f686970f4b65f5cbe8ecf0ab4";
export const K_PUB = "fa632fb79094fad8c6436d994048c21dca35f08f304bba58a346f046072e8681";
/** r with both rows (ok = false) and (ok = true): Set({ok Bool}). */
export const R_T = ar("0d", rec(["ok", "00"]));
export const R_ARG = pair(R_T, ar(ar("f4"), ar("f5")));

const base1 = { pin: P_PIN, publications: [], args: [R_ARG], outputs: [0], candidates: [], level: "answer", at: null, batch: false, slots: [], restrictions: [] } as const satisfies RootSpec;
export const A_SPEC: RootSpec = base1;
export const B_SPEC: RootSpec = { ...base1, publications: [[[], K_PUB]] };
export const C_SPEC: RootSpec = { ...base1, pin: P_PARENT_PIN, publications: [[[0], K_PUB]] };

/** The hex blocks of §1 and §2, copied from the cases for comparison with the hand encoder. */
export const A_PUBLISHED = `8d757268697a6f6d617469632e696e766f636174696f6e026970726576696577
2e315820f8c0de9410e071966b4d0fb0fd937bc92b032d2be8bf9e081eecc229
082050cd808182820d820e8182626f6b008281f481f581008066616e73776572
f6f48080`;
export const B_PUBLISHED = `8d757268697a6f6d617469632e696e766f636174696f6e026970726576696577
2e315820f8c0de9410e071966b4d0fb0fd937bc92b032d2be8bf9e081eecc229
082050cd8182805820fa632fb79094fad8c6436d994048c21dca35f08f304bba
58a346f046072e86818182820d820e8182626f6b008281f481f581008066616e
73776572f6f48080`;
export const C_PUBLISHED = `8d757268697a6f6d617469632e696e766f636174696f6e026970726576696577
2e3158205432a29d711a223ad5b8909f4edbab9d2e93f10f686970f4b65f5cbe
8ecf0ab4818281005820fa632fb79094fad8c6436d994048c21dca35f08f304b
ba58a346f046072e86818182820d820e8182626f6b008281f481f58100806661
6e73776572f6f48080`;
export const D_PUBLISHED = `866f7268697a6f6d617469632e63616c6c0269707265766965772e3158206474
fec8cfdf2128a11e47333af9efc3136a3104c184b41fcb0792218a0ec8030081
82820d820e8182626f6b008281f481f5`;
export const E_PUBLISHED = `8d757268697a6f6d617469632e696e766f636174696f6e026970726576696577
2e3158208e4cd5030fdff7cc0813b81b70cf38c5e5287af0766d642069bb125f
76252003808182820d820e8182626f6b008281f481f5810080667265706c6179
00f4818285614141534101808241544107856142415241028082415441088183
8100008184016143410381830120f4`;

export const A_DIGEST = "06868cedd576e49d5467341c51ad4c03560bab9634512cc642c5b0d7cd94ce11";
export const B_DIGEST = "f21cfd326930e37c3556768739fbce6c5a5d6e9df120b5b9c9699af06ff7980e";
export const C_DIGEST = "6474fec8cfdf2128a11e47333af9efc3136a3104c184b41fcb0792218a0ec803";
export const D_DIGEST = "1ff0b00160c825c52f21daba291b051b30a6540805a3399884f9860d43d50752";
export const E_DIGEST = "a9ee09e61676ecd645ee96ad3c6a6737900152df7f6d27480f3f777e2efa8691";
export const E_CHILD_DIGEST = "1e4ba2460fabfa5469cbb88e2e4c85cd172759fa0579b6c1ad860b0caac666bf";

/** §2: the restricted parent's pin, its slot and the components A and B. */
export const E_PIN = "8e4cd5030fdff7cc0813b81b70cf38c5e5287af0766d642069bb125f76252003";
export const COMP_A: Component = ["A", "53", "01", [], ["54", "07"]];
export const COMP_B: Component = ["B", "52", "02", [], ["54", "08"]];
export const E_RESTRICTION: Restriction = [[0], 0, [[1, "C", "03", [[1, -1, false]]]]];
export const E_SPEC: RootSpec = {
  pin: E_PIN, publications: [], args: [R_ARG], outputs: [0], candidates: [], level: "replay", at: 0, batch: false,
  slots: [[COMP_A, COMP_B]], restrictions: [E_RESTRICTION],
};

// ---------------------------------------------------------------------------------------------
// §6 One and Two (handoff.md, lab-authority.md, at-references.md)

export const ONE_PIN = "c60fb884bb5f2ec97133e89d4f7bf9b1b665a9c5c3ba3f491c05754b60e3cefa";
export const TWO_PIN = "61af292106c2bd28f6a5911703acb7680fa35efbb6b389e7286beb4d2e42a5c8";
export const ONE_PUB = "ff3e561dabd266a26127ab77636188c5c91cafee07be9186030f165b1ab16b7b";
/** The edition Refs of roster 01 and 02 (lab-authority.md §1). */
export const ROSTER_1 = "63b230fe3afca759d655f9119245e0001ced22a1a809be9317b02b24bdb9269a";
export const ROSTER_2 = "d928c2ada6341284eb4d0b59cf3fa430447a31ed75b86bc0c35a802f1e08d181";
/** 21 §3: U, R, G and I, field sequences in the stated order. */
export const U_T = rec(["account", "02"], ["lab", "05"], ["purpose", "02"], ["scope", "05"]);
export const ROSTER_T = rec(["edition", "05"], ["members", ar("0d", "07")], ["use", U_T]);
export const G_T = rec(["revision", "06"], ["roster", ROSTER_T]);
export const I_T = ar("0d", rec(["ref", "06"]));
/** U's payload: account, lab, purpose, scope in name order. */
export const U_P = ar(tx("did:web:lab.example.com"), bs("4c"), tx("report"), bs("75"));
/** g for an edition: revision Ref, roster {edition, members {K}, use U}. */
export const gArg = (revision: string, edition: string) => pair(G_T, ar(bs(revision), ar(bs(edition), ar(bs(K)), U_P)));
export const REF_T = "06";
export const refArg = (h: string) => pair(REF_T, bs(h));
/** The four components R, E, M and A, each with its one ASCII source octet. */
const ascii = (c: string) => Buffer.from(c, "ascii").toString("hex");
export const lab = (name: string, choice = "01", authority = "54"): Component => [name, ascii(name), "01", [], [authority, choice]];

export const ONE_SPEC: RootSpec = {
  pin: ONE_PIN, publications: [[[], ONE_PUB]], args: [refArg(o1), refArg(eRef), gArg(ROSTER_1, "01")],
  outputs: [0], candidates: [1], level: "replay", at: null, batch: false,
  slots: [[lab("R")], [lab("E")], [lab("M")], [lab("M"), lab("A")]], restrictions: [],
};
/** The child at instruction 1: q of type I with the one O1 row, then the complete g. */
export const qO1 = pair(I_T, ar(ar(bs(o1))));
export const oneChild = (parent: string, g = gArg(ROSTER_1, "01")) => callHex(parent, 1, [qO1, g]);

export const SIX = {
  one: { octets: 461, digest: "b8d1b6e7edc8b936e49c29302e7a00c622a76001afe8c3ad8f2d111ab266e05c" },
  oneChild: { octets: 311, digest: "e66a259b6d5db081cb91a682de55f6903c75a8764f02d364ea7034c1759c4e00" },
  two: { octets: 425, digest: "a927d1408be81a67b471b1b711671af83ca7e650c11cc38e6a5f7f2324aa033a" },
  twoChild: { octets: 311, digest: "7c6ce79a71fa8ba5a7d86b77d5f3e02bab6338083d0d049052fc74cc718d9b68" },
  direct: { octets: 425, digest: "ad8797687e8e5fcd47a376c5a3bd2af7959784d585e848855a616e3c52075e12" },
  directChild: { octets: 311, digest: "67adacf89f326d3c01211758abc4758ea5cd65788dbbe0888ac7d25cbebe89e7" },
  edition2: { octets: 461, digest: "471b2dea003e206dcbb2b4c4e3ed2978b65e649dba3d9c811f1d1df17ad3c22e" },
  edition2Child: { octets: 311, digest: "91df76b3e80abb1d1266762d62f726fb80dbd8111d245ba7f0cb832e78ba4b30" },
  answerDesignating: { octets: 461, digest: "737d8a9b2124cc5e26d67fe43c03dd44cdf6c262560aade6d847387f2cbac3ec" },
  answerBare: { octets: 460, digest: "b9bb624a47db93625a1eb62283b406ae0129f82bb2457804dfb9962cc8b68947" },
  changesAM: { octets: 461, digest: "df5263d6434982cacdde99a21910f7fce29bd5d116655701081e99391abda6c8" },
} as const;

export const SIX_SPECS = {
  one: ONE_SPEC,
  two: { ...ONE_SPEC, pin: TWO_PIN, publications: [] },
  direct: { ...ONE_SPEC, publications: [] },
  edition2: { ...ONE_SPEC, args: [refArg(o1), refArg(eRef), gArg(ROSTER_2, "02")] },
  answerDesignating: { ...ONE_SPEC, level: "answer" },
  answerBare: { ...ONE_SPEC, level: "answer", candidates: [] },
  changesAM: { ...ONE_SPEC, slots: [[lab("R")], [lab("E")], [lab("M")], [lab("A"), lab("M")]] },
} as const satisfies Record<string, RootSpec>;

/** Member 53 of the withdrawal file, for comparison only: read by a minimal CBOR walker here. */
export function withdrawalMember(index: number): Uint8Array {
  const f = new Uint8Array(readFileSync(new URL("handoff/withdrawal.cbor", VECTORS)));
  return memberOf(f, index);
}

// A test-only walker: the offset after one well-formed item, enough to step through members.
function skip(b: Uint8Array, at: number): number {
  const major = b[at]! >> 5;
  const info = b[at]! & 0x1f;
  let p = at + 1;
  let arg = BigInt(info);
  if (info >= 24) {
    const w = 1 << (info - 24);
    arg = 0n;
    for (let i = 0; i < w; i += 1) arg = (arg << 8n) | BigInt(b[p++]!);
  }
  const n = Number(arg);
  if (major === 2 || major === 3) return p + n;
  if (major === 4) {
    for (let i = 0; i < n; i += 1) p = skip(b, p);
    return p;
  }
  if (major === 6) return skip(b, p);
  return p;
}

/** Walk a file envelope down to the array holding its members and return member `index`'s bytes. */
function memberOf(f: Uint8Array, index: number): Uint8Array {
  // The file is an array whose last item is the member array (16 §4); find the largest array
  // whose items are byte strings or arrays and count `index` items in.
  const outer = f[0]! & 0x1f;
  let p = 1;
  let members = -1;
  for (let i = 0; i < outer; i += 1) {
    if (i === outer - 1) members = p;
    p = skip(f, p);
  }
  let q = members;
  const info = f[q]! & 0x1f;
  let count = info;
  q += 1;
  if (info >= 24) {
    const w = 1 << (info - 24);
    count = 0;
    for (let i = 0; i < w; i += 1) count = count * 256 + f[q++]!;
  }
  if (index >= count) throw new Error("no such member");
  for (let i = 0; i < index; i += 1) q = skip(f, q);
  const end = skip(f, q);
  // A member is a byte string holding the item: strip its head.
  const head = f[q]!;
  if (head >> 5 !== 2) return f.slice(q, end);
  const hinfo = head & 0x1f;
  const start = q + 1 + (hinfo < 24 ? 0 : 1 << (hinfo - 24));
  return f.slice(start, end);
}

// ---------------------------------------------------------------------------------------------
// §7 Connect and Loose (two-tools.md, observations.md §8)

export const CONNECT_PIN = sha(new Uint8Array(readFileSync(new URL("connect.cbor", VECTORS))));
export const LOOSE_PIN = "7e58d33a9f03a14566dc882e57583590f1f7016f77c912c55b476af71b43511a";
const utf8 = (s: string) => Buffer.from(s, "utf8").toString("hex");
const tool = (letter: string, choice = "01"): Component => [letter, utf8(`tools/${letter}`), "01", [], ["54", choice]];
export const CONNECT_SPEC: RootSpec = {
  pin: CONNECT_PIN, publications: [],
  args: [pair("05", bs(utf8("R"))), pair("05", bs(utf8("release"))), pair("07", bs(J))],
  outputs: [0], candidates: [1], level: "replay", at: null, batch: false,
  slots: [[tool("C")], [tool("E"), tool("S")]], restrictions: [],
};
export const SEVEN_SPECS = {
  connect: CONNECT_SPEC,
  loose: { ...CONNECT_SPEC, pin: LOOSE_PIN },
  toolsSE: { ...CONNECT_SPEC, slots: [[tool("C")], [tool("S"), tool("E")]] },
  bothOutputs: { ...CONNECT_SPEC, outputs: [0, 1], candidates: [] },
  candidates: { ...CONNECT_SPEC, level: "candidates" },
  basis: { ...CONNECT_SPEC, level: "basis" },
  trustS: { ...CONNECT_SPEC, slots: [[tool("C")], [tool("E"), tool("S", "02")]] },
} as const satisfies Record<string, RootSpec>;
export const SEVEN = {
  connect: { octets: 194, digest: "6bec089ca5870fda40e7b446922bcd7c60d2b507405c2b23703fd1e1a047545a" },
  loose: { octets: 194, digest: "52ae1ec7459891bce7c0ff5eb039fbe6dbfc57116ad2fbe901ff68fc7b9f684f" },
  toolsSE: { octets: 194, digest: "1054a15fce7e18d67d35a5d2113b18b7faf6bba1a2dcc42117c662fa1fd95d6f" },
  bothOutputs: { octets: 194, digest: "92dec81550317f394e490cb2019301d15fd3590b4aae5e0b705835bbd562419f" },
  candidates: { octets: 198, digest: "1fee88550113347ee5aec0864ba37aad0f7af9ded397cea9c5284cbec0f79898" },
  basis: { octets: 193, digest: "90a76c77a0a41de8310056419d4585a99ca5665febb478f66245ca47af5915f3" },
  trustS: { octets: 194, digest: "77805b88811a5b69b989d9b6a88d097277e5eab6f849695b44ef9290929ccf9e" },
} as const;

// ---------------------------------------------------------------------------------------------
// §8 Window (program-bytes.md §§10–11)

export const WINDOW_PIN = "c390d557fd84853b3ba22ab81fa6b917f770c69f6cb19a60f1a07941f4694006";
/** b and n from the handoff, in Ref order. */
export const B_REF = "b6e17c100e1af5b21bd4d78130d3f9e81b5ecd109ef6ef5720522fb1b5fac576";
export const N_REF = "edbdbe4e118c6f503a56dec796c7c5928df3d1d7fa90d86142e0f7aaf1cbcb7a";
export const qBN = pair(I_T, ar(ar(bs(B_REF)), ar(bs(N_REF))));
export const winComp = (name: string): Component => [name, ascii(name), "01", [], ["54", "08"]];
export const WINDOW_RESTRICTIONS: readonly Restriction[] = [
  [[2], 2, [[1]]],
  [[2], 3, [[1, "D", "03", []]]],
  [[2, 1], 1, [[0, "D", "03", []]]],
];
export const WINDOW_SPEC: RootSpec = {
  pin: WINDOW_PIN, publications: [], args: [qBN], outputs: [0, 1], candidates: [], level: "replay", at: null, batch: false,
  slots: [[winComp("R")], [winComp("E")], [winComp("A"), winComp("M")]], restrictions: WINDOW_RESTRICTIONS,
};
export const EIGHT = {
  window: { octets: 255, digest: "2d239c16d44b3b844edd22fc5e6170cd7428f4e5b06d8e87fd850541b8ff7f14" },
  parent: { octets: 147, digest: "f17d0d5902630173dacc9a900c14c0205f7830dec95562c8bd903d86ef63ea10" },
  compare0: { octets: 147, digest: "5ac33570a0d84501f18944748c940b7b68562f194c218044a1a7bffce3bd04f4" },
  compare1: { octets: 147, digest: "4356eaecf25d5de569361855d58289fd830e5cba9b83895fcd8e01e0f74354f6" },
  original: { octets: 254, digest: "2902d3636af3dccd2195c840342cd425f78301305494b17cea47f3469b98b02b" },
  position1: { octets: 255, digest: "2290da8f85ab6a445224b18d62623b57bce797e6c62c3c56d7aae6abf907903f" },
} as const;
export const EIGHT_SPECS = {
  window: WINDOW_SPEC,
  original: { ...WINDOW_SPEC, outputs: [0] },
  position1: {
    ...WINDOW_SPEC,
    restrictions: [WINDOW_RESTRICTIONS[0]!, WINDOW_RESTRICTIONS[1]!, [[2, 1], 1, [[1, "D", "03", []]]]],
  },
} as const satisfies Record<string, RootSpec>;

// ---------------------------------------------------------------------------------------------
// §9 Sparse paths and large ordinals

export const T = 1n << 53n;
export const B64 = 1n << 64n;
export const ZERO_PIN = "00".repeat(32);
export const refOf = (j: number) => j.toString(16).padStart(2, "0").repeat(32);
export const SPARSE_PATHS: readonly (readonly bigint[])[] = [[], [0n], [0n, 1n], [0n, 1n, T], [0n, 1n, T + 1n], [0n, 2n], [1n], [B64 - 1n], [B64]];
export const SPARSE_CUTOFFS: readonly Cutoff[] = [
  [0, B64, true], [1, -B64 - 1n, false], [1, -1, true], [1, 0, false], [1, 0, true], [1, B64, false], [4, -2, true],
];
export const compZ: Component = ["Z", ascii("Z"), "01", [], ["54", "01"]];
export const compSA: Component = ["A", ascii("A"), "01", SPARSE_CUTOFFS, ["54", "01"]];
export const SPARSE_RESTRICTIONS: readonly Restriction[] = [
  [[0], T, [[0], [T, "", "02", []], [T + 1n, "\u00e9", "03", []]]],
  [[0], T + 1n, [[0]]],
  [[0, 0], 0, [[B64, "", "01", []]]],
  [[1], 0, [[0, "A", "01", []]]],
];
export const SPARSE_SPEC: RootSpec = {
  pin: ZERO_PIN, publications: SPARSE_PATHS.map((p, j) => [p, refOf(j)] as const), args: [],
  outputs: [0, T, T + 1n, B64 + 3n], candidates: [1, B64 - 1n, B64], level: "basis", at: -B64 - 1n, batch: true,
  slots: [[compZ, compSA], [compZ]], restrictions: SPARSE_RESTRICTIONS,
};
export const SPARSE_LARGE_SPEC: RootSpec = {
  ...SPARSE_SPEC,
  restrictions: [SPARSE_RESTRICTIONS[0]!, SPARSE_RESTRICTIONS[1]!, [[T], 0, [[B64, "", "01", []]]], [[T + 1n], 0, [[0, "A", "01", []]]]],
};
export const NUMBER_T = "01";
export const SPARSE_CALL_ARGS = [pair(NUMBER_T, ar(int(-1), int(3))), pair(ar("0e", "80"), "80")];
export const sparseCall = (parent: string, instruction: bigint = B64 + 3n) => callHex(parent, instruction, SPARSE_CALL_ARGS);
export const NINE = {
  root: { octets: 708, digest: "8d1b93c8bf74c4bf79c03c2e5403534ccfea8fff1242b35132158f5de982a59e" },
  call: { octets: 84, digest: "53e3cbd6c25146fb791e2b29ea729af5ea801c392661ee6b6e179b5740d0da78" },
  large: { octets: 723, digest: "1b65cef92378ab42edccab4b5112c47d770dd1d69b07eca02c3be4d3062e4d2f" },
} as const;

// ---------------------------------------------------------------------------------------------
// §10 Repeated names: 4,096 items

export const COMP_A_PRIME: Component = ["A", "53", "01", [], ["54", "09"]];
export const COMP_C: Component = ["C", "53", "01", [], ["54", "07"]];
export const TEN_COMPONENTS: readonly Component[] = [COMP_A, COMP_A_PRIME, COMP_B, COMP_C];
export const TEN_NAMES: readonly string[] = ["A", "", "\u00e9", "e\u0301"];
export const tenSpec = (c: readonly [number, number, number, number], m: number, n: number): RootSpec => ({
  ...E_SPEC,
  slots: [[TEN_COMPONENTS[c[0]]!, TEN_COMPONENTS[c[1]]!], [TEN_COMPONENTS[c[2]]!, TEN_COMPONENTS[c[3]]!]],
  restrictions: [[[0], 0, [[0, TEN_NAMES[m]!, "03", []], [1, TEN_NAMES[n]!, "04", []]]]],
});
export const TEN = { accepted: 816, refused: 3280, octets: 141_984, digest: "408d2a116a32ad8c45bc94c4b73977eccf351c01e8a8fd000143afe56f4b06b1" } as const;

// ---------------------------------------------------------------------------------------------
// An independent re-encoder: rebuild an item from what the witness inspected, with the hand
// encoder above and a hand encoding of each inspected argument (05 §§1–2). Reading back the
// retained bytes alone would miss a misread field.

const SCALAR_CODES = ["bool", "number", "text", "bytes", "time", "entity", "ref", "key", "external", "occurrence"];

function typeHex(t: ValueType): string {
  const k = SCALAR_CODES.indexOf(t.kind);
  if (k >= 0) return hd(0, k);
  switch (t.kind) {
    case "target": return hd(0, 10);
    case "option": return ar(hd(0, 11), typeHex(t.of));
    case "list": return ar(hd(0, 12), typeHex(t.of));
    case "set": return ar(hd(0, 13), typeHex(t.of));
    case "record": return ar(hd(0, 14), ar(...t.fields.map(([n, ft]) => ar(tx(n), typeHex(ft)))));
    case "tuple": return ar(hd(0, 15), ar(...t.items.map(typeHex)));
    default: throw new Error("unknown type");
  }
}

/** The components of one scalar, without the variant code. */
function components(x: Target): string[] {
  switch (x.kind) {
    case "bool": return [x.value ? "f5" : "f4"];
    case "number": return [int(x.numerator), int(x.denominator)];
    case "text": return [tx(x.value)];
    case "bytes": return [tx(x.media), bs(hex(x.contents))];
    case "time": return [int(x.microseconds)];
    case "entity": return [bs(hex(x.name))];
    case "ref": return [bs(hex(x.address))];
    case "key": return [bs(hex(x.key))];
    case "external": return [tx(x.scheme), tx(x.locator), tx(x.version)];
    case "occurrence": return [bs(hex(x.address)), int(x.position)];
  }
}

function payloadHex(t: ValueType, v: ValueInput): string {
  if (SCALAR_CODES.includes(t.kind)) {
    const cs = components(v as Target);
    return cs.length === 1 ? cs[0]! : ar(...cs);
  }
  switch (t.kind) {
    case "target": {
      const x = v as Target;
      return ar(hd(0, SCALAR_CODES.indexOf(x.kind)), ...components(x));
    }
    case "option": {
      const o = v as { kind: "none" } | { kind: "some"; value: ValueInput };
      return o.kind === "none" ? "80" : ar(payloadHex(t.of, o.value));
    }
    case "list":
    case "set":
      return ar(...(v as readonly ValueInput[]).map((e) => payloadHex(t.of, e)));
    case "record":
      return ar(...(v as readonly (readonly [string, ValueInput])[]).map(([, e], i) => payloadHex(t.fields[i]![1], e)));
    case "tuple":
      return ar(...(v as readonly ValueInput[]).map((e, i) => payloadHex(t.items[i]!, e)));
    default:
      throw new Error("unknown type");
  }
}

export const valuePairHex = (v: Value) => {
  const { type, value } = inspectValue(v);
  return ar(typeHex(type), payloadHex(type, value));
};

export function rebuild(id: InvocationIdentity): string {
  const args = Array.from({ length: identityArguments(id) }, (_, i) => valuePairHex(identityArgument(id, i)));
  if (identityKind(id) === "call") return callHex(hex(callParent(id)), callInstruction(id), args);
  const cut = (cs: readonly (readonly [bigint, bigint, boolean])[]): Cutoff[] => cs.map(([op, t, inc]) => [op, t, inc] as const);
  return rootHex({
    pin: hex(invocationPin(id)),
    publications: Array.from({ length: invocationPublications(id) }, (_, i) => {
      const p = invocationPublication(id, i);
      return [p.importPath, hex(p.ref)] as const;
    }),
    args,
    outputs: invocationOutputs(id),
    candidates: invocationCandidates(id),
    level: invocationLevel(id),
    at: invocationAt(id),
    batch: invocationBatch(id),
    slots: Array.from({ length: invocationSlots(id) }, (_, s) => Array.from({ length: invocationComponents(id, s) }, (_, j) => {
      const c = invocationComponent(id, s, j);
      return [c.name, hex(c.source), hex(c.boundary), cut(c.cutoffs), [hex(c.trust.authority), hex(c.trust.choice)]] as const;
    })),
    restrictions: Array.from({ length: invocationRestrictions(id) }, (_, i) => {
      const r = invocationRestriction(id, i);
      return [r.callPath, r.slot, r.retained.map((e): Retained => ("name" in e ? [e.parent, e.name, hex(e.boundary), cut(e.cutoffs)] : [e.parent]))] as const;
    }),
  });
}
