// Hand-built Basis items for slice 4.9 (docs/alg2/4-9-basis-reader.md) under
// spec/alg2/14-basis.md §§1–2. Every item here is assembled by the hand encoder of ./hand.ts and
// ./invocation-fixture.ts from the fields that vectors/alg2/basis.md states, never by the witness.
// The tests compare these bytes with the published hex, lengths and digests, then with what the
// witness reads, and rebuild each accepted item from the witness's inspection with this encoder.

import assert from "node:assert/strict";
import {
  a as A_REF, A_SPEC as BODY_A, b as B_REF, header, ALL_KEY, ALL_KEY_T, ar, AUTHOR_KEY_T, authorKey, bs, clean, file, HEADER_T, hd, hex, INCOMING_T, incomingKey, int, J, K,
  LOCATION_KEY_T, locationKey, NULL, POINTER_T, PROOF_T, rec, REF_KEY_T, refKey, sha, tg, tx, unhex,
} from "./hand.ts";
import { cutoffs, K_PUB, P_PIN, R_ARG, R_T, restriction, valuePairHex, withdrawalMember, type Cutoff, type Restriction } from "./invocation-fixture.ts";
import {
  basisArgument, basisArguments, basisAt, basisComponent, basisComponents, basisField, basisFields, basisPin, basisPublication,
  basisPublications, basisRequest, basisRequests, basisRestriction, basisRestrictions, basisSlots, decodeBasis, type BasisItem,
} from "../src/basis.ts";

export { A_REF, B_REF, ar, bs, clean, file, hd, hex, int, J, K, K_PUB, NULL, P_PIN, R_ARG, R_T, rec, sha, tg, tx, unhex, withdrawalMember };

// ---------------------------------------------------------------------------------------------
// The encoder of 14 §§1–2. Integers are bigint so that 2^53 and 2^64 stay exact.

/** [name, source hex, boundary hex, cutoffs]: a root component projected for Basis, no trust. */
export type Component4 = readonly [name: string, source: string, boundary: string, cutoffs: readonly Cutoff[]];
/** [Key hex, spoke] */
export type Issuer = readonly [key: string, spoke: boolean];
/** One table entry. The key and response are complete hex items; qualification is a hex item too. */
export interface Entry {
  readonly name: string;
  readonly index: string;
  readonly key: string;
  readonly issuers: readonly Issuer[];
  readonly qualification: string;
  readonly response: string;
}
export interface BasisSpec {
  readonly pin: string;
  readonly publications: readonly (readonly [path: readonly (bigint | number)[], ref: string])[];
  readonly at: bigint | number | null;
  /** [parameter ordinal, embedded pair hex] */
  readonly args: readonly (readonly [bigint | number, string])[];
  readonly slots: readonly (readonly Component4[])[];
  readonly restrictions: readonly Restriction[];
  readonly requests: readonly Entry[];
  /** The two embedded record pairs, hex. */
  readonly outputs: string;
  readonly candidates: string;
}

export const BASIS = "rhizomatic.basis";
const path = (p: readonly (bigint | number)[]) => ar(...p.map((x) => int(BigInt(x))));
export const component4 = ([name, source, boundary, cs]: Component4) => ar(tx(name), bs(source), bs(boundary), cutoffs(cs));
export const issuersHex = (is: readonly Issuer[]) => ar(...is.map(([k, s]) => ar(bs(k), s ? "f5" : "f4")));
export const entryHex = (e: Entry) => ar(tx(e.name), tx(e.index), e.key, issuersHex(e.issuers), e.qualification, e.response);

/** The twelve items of a Basis in order, each in hex, for tests that replace one item. */
export function basisItems(s: BasisSpec): string[] {
  return [
    tx(BASIS), "02", tx("preview.1"),
    bs(s.pin),
    ar(...s.publications.map(([p, ref]) => ar(path(p), bs(ref)))),
    s.at === null ? NULL : int(BigInt(s.at)),
    ar(...s.args.map(([o, p]) => ar(int(BigInt(o)), p))),
    ar(...s.slots.map((cs) => ar(...cs.map(component4)))),
    ar(...s.restrictions.map(restriction)),
    ar(...s.requests.map(entryHex)),
    clean(s.outputs),
    clean(s.candidates),
  ];
}
export const basisHex = (s: BasisSpec): string => ar(...basisItems(s));

/** One embedded pair [type, payload]. */
export const pair = (type: string, payload: string) => ar(type, payload);
/** A standalone typed value's octets from an embedded pair: the 05 §1 prefix, then type and payload. */
export const standalone = (pairHex: string) => {
  const c = clean(pairHex);
  assert.equal(c.slice(0, 2), "82");
  return "85" + tx("rhizomatic.value") + "02" + tx("preview.1") + c.slice(2);
};
/** The response type Set({key: R, value: V}) by hand (04 §2, 05 §1). */
export const responseT = (keyT: string, valueT: string) => ar("0d", rec(["key", keyT], ["value", valueT]));
export const emptyResponse = (keyT: string, valueT: string) => pair(responseT(keyT, valueT), "80");

// ---------------------------------------------------------------------------------------------
// §1: P

/** {keep: Set({ok Bool})} with the true row only, and the empty candidate record. */
export const KEEP_TRUE = pair(rec(["keep", R_T]), ar(ar(ar("f5"))));
export const KEEP_BOTH = pair(rec(["keep", R_T]), ar(ar(ar("f4"), ar("f5"))));
export const EMPTY_RECORD = pair(rec(), "80");
export const P_SPEC: BasisSpec = {
  pin: P_PIN, publications: [], at: null, args: [[0, R_ARG]], slots: [], restrictions: [], requests: [],
  outputs: KEEP_TRUE, candidates: EMPTY_RECORD,
};
export const PK_SPEC: BasisSpec = { ...P_SPEC, publications: [[[], K_PUB]] };

/** The published blocks of §§1–2, copied for comparison with the hand encoder. */
export const P_PUBLISHED = `8c707268697a6f6d617469632e62617369730269707265766965772e315820f8
c0de9410e071966b4d0fb0fd937bc92b032d2be8bf9e081eecc229082050cd80
f681820082820d820e8182626f6b008281f481f580808082820e8182646b6565
70820d820e8182626f6b00818181f582820e8080`;
export const PK_PUBLISHED = `8c707268697a6f6d617469632e62617369730269707265766965772e315820f8
c0de9410e071966b4d0fb0fd937bc92b032d2be8bf9e081eecc229082050cd81
82805820fa632fb79094fad8c6436d994048c21dca35f08f304bba58a346f046
072e8681f681820082820d820e8182626f6b008281f481f580808082820e8182
646b656570820d820e8182626f6b00818181f582820e8080`;

// ---------------------------------------------------------------------------------------------
// §2: R, U and the three items S, T and V

export const R_PIN = "eb11bb99e8e663d7656dedd8ce996173d9b239b820cfc9fd2d694afc5b4a83b1";
export const U_PIN = "eded0cae1908ef1dd3cc936a989ef17034b39aaf8a7141fb4bc1ff185b39be81";
/** r: Set({ref Ref}) with the body key of q (receipts §1) as its sole row. */
export const R_ROWS_T = ar("0d", REF_KEY_T);
export const Q_ARG = pair(R_ROWS_T, ar(ar(bs(A_REF))));
export const L: Component4 = ["L", "53", "50", []];
export const BODY_KEY = pair(REF_KEY_T, refKey(A_REF));
export const JK: readonly Issuer[] = [[J, false], [K, true]];
export const BODY_T = responseT(REF_KEY_T, HEADER_T);
/** E of typed-bytes §3 as a pair, and its response digest. */
export const E_PAIR = pair(BODY_T, "80");
export const E_DIGEST = "aef49b8e9abead844a3a0d56130c2a92154724c3bfd865b05cb1bb20f3cb1948";
/** o = ∅ and o = {()} in the outputs record {o: Set({})}. */
export const O_T = ar("0d", rec());
export const O_EMPTY = pair(rec(["o", O_T]), ar("80"));
export const O_ONE = pair(rec(["o", O_T]), ar(ar("80")));
export const entry = (over: Partial<Entry> = {}): Entry => ({
  name: "L", index: "body", key: BODY_KEY, issuers: JK, qualification: "02", response: E_PAIR, ...over,
});
export const S_SPEC: BasisSpec = {
  pin: R_PIN, publications: [], at: null, args: [[0, Q_ARG]], slots: [[L]], restrictions: [], requests: [entry()],
  outputs: O_EMPTY, candidates: EMPTY_RECORD,
};
export const T_SPEC: BasisSpec = { ...S_SPEC, pin: U_PIN, requests: [entry({ response: NULL })], outputs: O_ONE };
export const V_SPEC: BasisSpec = { ...S_SPEC, pin: U_PIN, requests: [entry({ response: bs(E_DIGEST) })], outputs: O_ONE };
export const S_K_SPEC: BasisSpec = { ...S_SPEC, requests: [entry({ issuers: [[K, true]] })] };

export const S_PUBLISHED = `8c707268697a6f6d617469632e62617369730269707265766965772e315820eb
11bb99e8e663d7656dedd8ce996173d9b239b820cfc9fd2d694afc5b4a83b180
f681820082820d820e8182637265660681815820e37208280cc02adb1b4aa5bb
87ed817ea8e0b5ca18a2f5e8f42c897c36502655818184614c41534150808081
86614c64626f647982820e81826372656606815820e37208280cc02adb1b4aa5
bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655828258203d4017c3e84389
5a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660cf4825820d75a98
0182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511af50282
820d820e8282636b6579820e81826372656606826576616c7565820e87826661
7574686f72078268617574686f726564820b04826a67656e65726174696f6e01
82656c6f776572820b04826770726f66696c6502826372656606826575707065
72820b048082820e8182616f820d820e80818082820e8080`;
export const T_PUBLISHED = `8c707268697a6f6d617469632e62617369730269707265766965772e315820ed
ed0cae1908ef1dd3cc936a989ef17034b39aaf8a7141fb4bc1ff185b39be8180
f681820082820d820e8182637265660681815820e37208280cc02adb1b4aa5bb
87ed817ea8e0b5ca18a2f5e8f42c897c36502655818184614c41534150808081
86614c64626f647982820e81826372656606815820e37208280cc02adb1b4aa5
bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655828258203d4017c3e84389
5a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660cf4825820d75a98
0182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511af502f6
82820e8182616f820d820e8081818082820e8080`;
export const V_PUBLISHED = `8c707268697a6f6d617469632e62617369730269707265766965772e315820ed
ed0cae1908ef1dd3cc936a989ef17034b39aaf8a7141fb4bc1ff185b39be8180
f681820082820d820e8182637265660681815820e37208280cc02adb1b4aa5bb
87ed817ea8e0b5ca18a2f5e8f42c897c36502655818184614c41534150808081
86614c64626f647982820e81826372656606815820e37208280cc02adb1b4aa5
bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655828258203d4017c3e84389
5a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660cf4825820d75a98
0182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511af50258
20aef49b8e9abead844a3a0d56130c2a92154724c3bfd865b05cb1bb20f3cb19
4882820e8182616f820d820e8081818082820e8080`;

/** Published lengths and digests of §§1, 2, 5 and the 4.9 brief. */
export const PUBLISHED = {
  p: { octets: 116, digest: "f4da2457f342c000f00eae822415327214893bd2260e5f9654e5584ad18406ef" },
  pk: { octets: 152, digest: "455f0de7a8dfd30e833178810e365eff691a3cc275de6a76ed1cde1a40b3340a" },
  pAnswer: "036b51430082be1757b8602f586b59548664d6f29872bb53435387c9b017aa49",
  s: { octets: 376, digest: "6fe975fd5f198342307035fc62776d46d174c8376b0f204405b133621ae28844" },
  sK: { octets: 340, digest: "b7697eb15453406b3dcbda7b348794470e386273ed9d25497b45f9812348606d" },
  t: { octets: 276, digest: "ca3f1aae357928a1fc11ef52f433a0e0169f767e7e8abfcf0cb23b4ca84b1bea" },
  v: { octets: 309, digest: "bf40fc94beeb63bd28e67bac7820a3791ed85417639f25b4f923194301eff698" },
  f: { octets: 498, digest: "5856b757b49e0953893cfac0021c58ffac352eb14ae2a0c21dbffa91fc1f07d3" },
  directProgram: { octets: 77, pin: "de327d8f8290231eea2d7e6fa87205d2af580f420c783423cb66738e07715183" },
  direct: { octets: 118, digest: "b5c916388cc20e17839d9cb2d455d056c59d9d9d99d9e3bc08812b8167d4e05d" },
  directBare: { octets: 100, digest: "bd89dd6d00e25def6a1915589a64d4c017c659dc39c6b234ce628746334e441b" },
} as const;

// ---------------------------------------------------------------------------------------------
// §5: F and the direct export

/** H's row (typed-bytes §3) with only the attached key changed to the Ref of body B. */
export const F_PAIR = pair(BODY_T, ar(ar(refKey(B_REF), header(A_REF, BODY_A))));
export const F_SPEC: BasisSpec = { ...S_SPEC, requests: [entry({ response: F_PAIR })], outputs: O_ONE };
/** The direct export program of §5 in chapter 11 notation, by hand: P's parameter r, one output keep. */
export const DIRECT_PROGRAM = ar(tx("rhizomatic.program"), "02", tx("preview.1"),
  ar(ar(tx("r"), tx("relation"), R_T)), ar(), ar(), ar(), ar(ar(tx("keep"), R_T, ar(tx("r")))));
export const DIRECT_SPEC: BasisSpec = { ...P_SPEC, pin: PUBLISHED.directProgram.pin, outputs: KEEP_BOTH };

// ---------------------------------------------------------------------------------------------
// §7: Mixed and Wide

/** Literal strings inside a Target are the Text variant. */
const tt = (s: string) => tg.text(s);
/** [index, key type, key payload, row type] for positions 0–11 of the aa entries. */
export const MIXED_KEYS: readonly (readonly [index: string, keyT: string, key: string, rowT: string])[] = [
  ["all", ALL_KEY_T, ALL_KEY, HEADER_T],
  ["author", AUTHOR_KEY_T, authorKey(K), HEADER_T],
  ["body", REF_KEY_T, refKey(A_REF), HEADER_T],
  ["incoming", INCOMING_T.t, incomingKey({ target: tt("z") }), POINTER_T],
  ["incoming", INCOMING_T.t, incomingKey({ target: tt("aa") }), POINTER_T],
  ["incoming", INCOMING_T.rt, incomingKey({ role: "r", target: tt("z") }), POINTER_T],
  ["incoming", INCOMING_T.ct, incomingKey({ context: null, target: tt("z") }), POINTER_T],
  ["incoming", INCOMING_T.ct, incomingKey({ context: "c", target: tt("z") }), POINTER_T],
  ["incoming", INCOMING_T.crt, incomingKey({ context: null, role: "r", target: tt("z") }), POINTER_T],
  ["location", LOCATION_KEY_T, locationKey("l", "s"), POINTER_T],
  ["pointers", REF_KEY_T, refKey(A_REF), POINTER_T],
  ["proof", REF_KEY_T, refKey(A_REF), PROOF_T],
];
export const mixedEntry = (name: string, [index, keyT, key, rowT]: (typeof MIXED_KEYS)[number]): Entry =>
  entry({ name, index, key: pair(keyT, key), response: emptyResponse(keyT, rowT) });
export const MIXED_ENTRIES: readonly Entry[] = [...MIXED_KEYS.map((k) => mixedEntry("aa", k)), mixedEntry("z", MIXED_KEYS[2]!)];
export const Z_COMP: Component4 = ["z", "53", "50", []];
export const AA_COMP: Component4 = ["aa", "53", "50", []];
export const MIXED_SPEC: BasisSpec = { ...S_SPEC, slots: [[Z_COMP, AA_COMP]], requests: MIXED_ENTRIES };
export const MIXED = {
  octets: 2845, digest: "ddaf56133f9ee8138ca961d973139916b818c01444b9ea6f631d2c87ee8f1df9",
  digests: { octets: 416, digest: "6034484f832983f24713a4e96da4d96737b1f0f087c8c849c1e6ee3117524d01" },
} as const;

export const N53 = (1n << 53n) + 1n;
export const M64 = 1n << 64n;
export const WIDE_SPEC: BasisSpec = {
  ...MIXED_SPEC,
  publications: [[[], K_PUB], [[N53], K_PUB], [[N53, M64], K_PUB]],
  at: -M64 - 1n,
  args: [[N53, Q_ARG], [M64, pair("00", "f4")]],
  slots: [[Z_COMP, AA_COMP], [Z_COMP]],
  restrictions: [
    [[N53], 0, [[0], [M64, "C", "50", [[1, -M64 - 1n, false], [1, -M64 - 1n, true]]]]],
    [[N53, M64], 0, [[0]]],
  ],
};
export const WIDE = { octets: 3110, digest: "1e3c0a5eef8fd9201e38dd488fa2c3743ded21708fe2848610329f5f28ad2cd6" } as const;

// ---------------------------------------------------------------------------------------------
// §8: two entries

/** Z: the empty response at §7 position 3, and its standalone digest D. */
export const Z_PAIR = emptyResponse(INCOMING_T.t, POINTER_T);
export const D = "7e5349b80f754488ebb19392de999191b6b47de06bf561f6667465688e69aeff";
export const EIGHT = { accepted: 540, octets: 208_440, digest: "e1ef648afd26031cde8e2af3599d7704612d01b716620cc8f15cd89781dc9358" } as const;

// ---------------------------------------------------------------------------------------------
// §6: member 52 of the withdrawal file

export const MEMBER_52 = { octets: 7480, digest: "d66c6bf844da72f835527bc95cbf15ed9cebacb84142199be622d578108b20ca" } as const;
export const SIX = {
  entries: { octets: 6589, digest: "1250e216d3568741528c67c999257ba0ff011bc268f998f2998b9ed56599164a" },
  values: { octets: 5032, digest: "2b9588b4738e9fb6410f09c635c6eead1f0f59e445d742953c6cf5b07d15b610" },
  digests: { octets: 672, digest: "49c8ba40c44852e4fc9dfeece501f3b83b5e7296a29aeb110aa0812cf0ef1d6b" },
  shared: "a102b480c0a226f29e03a4350af35a8be3ff1ed988e098a9b9ea3b3f3082b768",
  remove4: { octets: 7279, digest: "24741c7646620f66047b9dcd74a14811bb81afa91e3ed2ef08780bef8844f78f" },
  digest4: { octets: 7428, digest: "e6c95d1b32913abc112f1d1fed43ce118dfca9f9bce2011ade9af4a810851772" },
  flip20: { octets: 7480, digest: "ad4799d131f45351246b320ebf3884e035bfcad8e198982f9321df8e9f957cc9" },
  ff20: { octets: 7313, digest: "4f67efee0144b812ac00553df2a8e76b0fe1af30dad053e9143fc60de88c5170" },
  candidates: "87e298d27c35abee9d30d74a4ddca229a5b75f19eedfbbaaac8459fc3cbaeffa",
  answer: "cbfc9fc92e67435f90911152e6fcb60461e849d7bc55b18aca59efcd5234de19",
} as const;

// ---------------------------------------------------------------------------------------------
// The result items a Basis projects to, by hand (12 §1)

const resultEnvelope = (items: number, form: string) => hd(4, items) + tx("rhizomatic.result") + "02" + tx("preview.1") + tx(form);
export const candidatesOf = (s: Pick<BasisSpec, "outputs" | "candidates">) => resultEnvelope(6, "candidates") + clean(s.outputs) + clean(s.candidates);
export const answerOf = (s: Pick<BasisSpec, "outputs">) => resultEnvelope(5, "answer") + clean(s.outputs);

// ---------------------------------------------------------------------------------------------
// Decoding helpers and an independent re-encoder from inspection

export const outcome = (h: string | Uint8Array, expected?: string): string => {
  const d = decodeBasis(typeof h === "string" ? unhex(h) : h, expected === undefined ? undefined : unhex(expected));
  return d.ok ? "decodes" : d.reason;
};
export const decoded = (h: string | Uint8Array, expected?: string): BasisItem => {
  const d = decodeBasis(typeof h === "string" ? unhex(h) : h, expected === undefined ? undefined : unhex(expected));
  assert.ok(d.ok, `decodes: ${d.ok ? "" : d.reason}`);
  return d.basis;
};

/** The response item of request i as received, rebuilt from inspection. */
export function responseHex(item: BasisItem, i: number): string {
  const r = basisRequest(item, i).response;
  return r.form === "unavailable" ? NULL : r.form === "commitment" ? bs(hex(r.commitment)) : valuePairHex(r.rows);
}

/** The spec of an item rebuilt from what the witness inspected, every Value re-encoded by hand. */
export function inspectedSpec(item: BasisItem): BasisSpec {
  const record = (which: "outputs" | "candidates") => {
    const n = basisFields(item, which);
    const fields = Array.from({ length: n }, (_, i) => basisField(item, which, i));
    // Each field's value pair, split into its type and payload items by the hand re-encoder.
    const parts = fields.map((f) => {
      const p = unhex(valuePairHex(f.value));
      const typeEnd = 1 + itemLength(p, 1);
      return { label: f.label, type: hex(p.subarray(1, typeEnd)), payload: hex(p.subarray(typeEnd)) };
    });
    return pair(ar("0e", ar(...parts.map((p) => ar(tx(p.label), p.type)))), ar(...parts.map((p) => p.payload)));
  };
  return {
    pin: hex(basisPin(item)),
    publications: Array.from({ length: basisPublications(item) }, (_, i) => {
      const p = basisPublication(item, i);
      return [p.importPath, hex(p.ref)] as const;
    }),
    at: basisAt(item),
    args: Array.from({ length: basisArguments(item) }, (_, i) => {
      const x = basisArgument(item, i);
      return [x.ordinal, valuePairHex(x.value)] as const;
    }),
    slots: Array.from({ length: basisSlots(item) }, (_, s) => Array.from({ length: basisComponents(item, s) }, (_, j) => {
      const c = basisComponent(item, s, j);
      return [c.name, hex(c.source), hex(c.boundary), c.cutoffs] as const;
    })),
    restrictions: Array.from({ length: basisRestrictions(item) }, (_, i) => {
      const r = basisRestriction(item, i);
      return [r.callPath, r.slot, r.retained.map((e) => ("name" in e ? [e.parent, e.name, hex(e.boundary), e.cutoffs] as const : [e.parent] as const))] as const;
    }),
    requests: Array.from({ length: basisRequests(item) }, (_, i) => {
      const q = basisRequest(item, i);
      return {
        name: q.name, index: q.index, key: valuePairHex(q.key), issuers: q.issuers.map((x) => [hex(x.key), x.spoke] as const),
        qualification: hd(0, q.qualification), response: responseHex(item, i),
      };
    }),
    outputs: record("outputs"),
    candidates: record("candidates"),
  };
}
export const rebuild = (item: BasisItem) => basisHex(inspectedSpec(item));

/** The octet length of one restricted CBOR item at `at`, by a minimal walker (test-only). */
export function itemLength(b: Uint8Array, at: number): number {
  let i = at;
  let outstanding = 1;
  while (outstanding > 0) {
    outstanding -= 1;
    const major = b[i]! >> 5;
    const info = b[i]! & 31;
    i += 1;
    let arg = info;
    if (info >= 24) {
      const w = 1 << (info - 24);
      arg = 0;
      for (let k = 0; k < w; k += 1) arg = arg * 256 + b[i + k]!;
      i += w;
    }
    if (major === 2 || major === 3) i += arg;
    else if (major === 4) outstanding += arg;
    else if (major === 6) outstanding += 1;
  }
  return i - at;
}
