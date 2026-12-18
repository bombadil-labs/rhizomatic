// Hand-built evaluation and Replay items for slice 4.16 (docs/alg2/4-16-replay-reader.md) under
// spec/alg2/15-replay.md §§1–3. Every item here is assembled by the hand encoders of ./hand.ts,
// ./invocation-fixture.ts and ./basis-fixture.ts from the fields that vectors/alg2/replay.md states,
// never by the witness. The bodies C and O and their author proofs are built and signed by hand
// (node:crypto Ed25519 over the RFC 8032 §7.1 test seeds). The tests compare these bytes with the
// published hex, lengths and digests, then with what the witness reads, and rebuild each accepted
// item from the witness's inspection with this encoder.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  evaluationAuthentication, evaluationAuthentications, evaluationContext, evaluationInvocation, evaluationRequest, evaluationRequests,
  evaluationRevision, evaluationRevisions, replayBasis, replayEvaluation, decodeReplayItem, replayItemKind, type ReplayItem, type ReplayKind,
} from "../src/replay.ts";
import {
  a as A_REF, A_SPEC as BODY_A, ar, author, bs, clean, COVERAGE, hd, header, hex, J, K, lab, OBSERVATION, observation, receipt, REF_KEY_T,
  refKey, sha, tx, unhex, VECTORS, wrap,
} from "./hand.ts";
import { BODY_T, EMPTY_RECORD, MIXED_ENTRIES, pair, standalone } from "./basis-fixture.ts";
import { valuePairHex, withdrawalMember } from "./invocation-fixture.ts";

export { ar, bs, clean, hd, hex, J, K, pair, sha, tx, unhex, withdrawalMember };

// ---------------------------------------------------------------------------------------------
// The encoder of 15 §§1 and 3

/** [issuer, observer, observation Ref], each a 32-octet hex string. */
export type Authority = readonly [issuer: string, observer: string, observation: string];
export interface Request {
  readonly name: string;
  readonly index: string;
  /** The complete key pair, hex. */
  readonly key: string;
  /** The strict item, hex: f5, f4 or anything else for a fault. */
  readonly strict: string;
  readonly authorities: readonly Authority[];
}
export interface EvaluationSpec {
  readonly invocation: string;
  /** [name, revision hex] */
  readonly revisions: readonly (readonly [string, string])[];
  /** The context embedded pair, hex. */
  readonly context: string;
  readonly requests: readonly Request[];
  /** Each authentication's contents, hex; each travels in its own Bstr. */
  readonly authentications: readonly string[];
}

export const EVALUATION = "rhizomatic.evaluation";
export const REPLAY = "rhizomatic.replay";
export const authorityHex = ([i, o, r]: Authority) => ar(bs(i), bs(o), bs(r));
export const requestHex = (q: Request) => ar(tx(q.name), tx(q.index), q.key, q.strict, hd(4, q.authorities.length) + q.authorities.map(authorityHex).join(""));
/** A list head and its entries, without spreading long lists into arguments. */
const list = (xs: readonly string[]) => hd(4, xs.length) + xs.map(clean).join("");
export const revisionsHex = (rs: EvaluationSpec["revisions"]) => list(rs.map(([n, r]) => ar(tx(n), bs(r))));
export const requestsHex = (qs: readonly Request[]) => list(qs.map(requestHex));
export const authenticationsHex = (ps: readonly string[]) => list(ps.map(bs));

/** The eight items of an evaluation in order, each in hex, for tests that replace one item. */
export function evaluationItems(s: EvaluationSpec): string[] {
  return [
    tx(EVALUATION), "02", tx("preview.1"), bs(s.invocation), revisionsHex(s.revisions), clean(s.context), requestsHex(s.requests),
    authenticationsHex(s.authentications),
  ];
}
export const evaluationHex = (s: EvaluationSpec): string => ar(...evaluationItems(s));
export const replayHex = (evaluation: string, basis: string): string => ar(tx(REPLAY), "02", tx("preview.1"), bs(evaluation), bs(basis));

// ---------------------------------------------------------------------------------------------
// §1: no sources

export const ONE = {
  invocation: "4ed94b9273d8640236a09d4a54f09d288f215a79c05bfd0678c1cb06110b9b2d",
  basis: "f4da2457f342c000f00eae822415327214893bd2260e5f9654e5584ad18406ef",
  evaluation: { octets: 76, digest: "e0e057363a69753d41b88e1248139837a115cabc816311659890d77f887cb1a3" },
  replay: { octets: 98, digest: "a3cc347dff4b9f86b0289bf2c67057d922b26f29a9cf3ceb4cb7cff4d2fa0adf" },
} as const;
export const ONE_SPEC: EvaluationSpec = { invocation: ONE.invocation, revisions: [], context: EMPTY_RECORD, requests: [], authentications: [] };
export const ONE_EVALUATION_PUBLISHED = `88757268697a6f6d617469632e6576616c756174696f6e026970726576696577
2e3158204ed94b9273d8640236a09d4a54f09d288f215a79c05bfd0678c1cb06
110b9b2d8082820e80808080`;
export const ONE_REPLAY_PUBLISHED = `85717268697a6f6d617469632e7265706c61790269707265766965772e315820
e0e057363a69753d41b88e1248139837a115cabc816311659890d77f887cb1a3
5820f4da2457f342c000f00eae822415327214893bd2260e5f9654e5584ad184
06ef`;

// ---------------------------------------------------------------------------------------------
// §2: one covered read

/** H of typed-bytes §3 as a pair: body A's Header under its body key. */
export const H_PAIR = pair(BODY_T, ar(ar(refKey(A_REF), header(A_REF, BODY_A))));
export const H_DIGEST = sha(standalone(H_PAIR));
export const BODY_KEY = pair(REF_KEY_T, refKey(A_REF));
/** q of receipts §1: L's source 53, revision 01, boundary 50, history, body of A. */
export const Q = lab("body", REF_KEY_T, refKey(A_REF));
/** Receipt C under K (complete H, qualification 2) and J's observation O of exactly C, token 07. */
export const C_BODY = wrap(K, COVERAGE, receipt(Q, "02", H_DIGEST));
export const C_REF = sha(C_BODY);
export const O_BODY = wrap(J, OBSERVATION, observation(Q, K, "07", [C_REF]));
export const O_REF = sha(O_BODY);
/** The author proofs of O by J (Y) and of C by K (X), signed here. */
export const Y = hex(author(O_BODY));
export const X = hex(author(C_BODY));
/** G = [K, J, Ref(O)], and H = [J, K, Ref(O)] of §§6–7. */
export const G: Authority = [K, J, O_REF];
export const HA: Authority = [J, K, O_REF];

export const TWO = {
  invocation: "b704e9dd7ee90b09a78e8460813e2442c2f8b5fcbe509834683e7b6104461919",
  basis: "062022e75b272295da0855fc2ad59269c2bddf32ca2b8b784f4fec6312af2701",
  evaluation: { octets: 577, digest: "4689d33c46dd09216639ba1b47db56c0cba036186843ecfdb6153c0252bd434a" },
  replay: { octets: 98, digest: "1454def9df24cffaf4cb08a9a831f691bb0cf09ad8fbb1827c515858c49e1934" },
  proofs: { Y: "68878bc8a358e451c5eed21db130d0bfdc451732aec5c0643b4a40635f50d23c", X: "dc09f647152ad38e34fbaeca896254fde77371dff70210d2c3e05b389fa6e544" },
} as const;
export const TWO_REQUEST: Request = { name: "L", index: "body", key: BODY_KEY, strict: "f5", authorities: [G] };
export const TWO_SPEC: EvaluationSpec = {
  invocation: TWO.invocation, revisions: [["L", "01"]], context: EMPTY_RECORD, requests: [TWO_REQUEST], authentications: [Y, X],
};
export const TWO_EVALUATION_PUBLISHED = `88757268697a6f6d617469632e6576616c756174696f6e026970726576696577
2e315820b704e9dd7ee90b09a78e8460813e2442c2f8b5fcbe509834683e7b61
044619198182614c410182820e80808185614c64626f647982820e8182637265
6606815820e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c89
7c36502655f581835820d75a980182b10ab7d54bfed3c964073a0ee172f3daa6
2325af021a68f707511a58203d4017c3e843895a92b70aa74d1b7ebc9c982ccf
2ec4968cc0cd55f12af4660c5820eeb43e02befda77e90fd2d32bf1568527dfd
f24704f5e6109c4efdf75f2c053d8258a786747268697a6f6d617469632e7369
676e61747572650269707265766965772e3158203d4017c3e843895a92b70aa7
4d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c5820eeb43e02befda77e90fd
2d32bf1568527dfdf24704f5e6109c4efdf75f2c053d5840daeb7bdca15bca1e
21cd738f3a13e6f80255f31716e325f3b058a4c0edef989f5c7e9fa1807dc9af
bb898a2a8e5158cfcd241760288bc4e3def93f502232600758a786747268697a
6f6d617469632e7369676e61747572650269707265766965772e315820d75a98
0182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a5820cf
2e0f4546a22b0768e015f4594be13f7c05e3084ead81c9d61b2e5ece8e6ff258
40df5a98807c544c3bdb1209d4484e5ea131b77f06e785e087bf171f737dfcc6
5014f1ce8f93e0e57bb93265ebe66aca7326dfbdaa9ea57dfd9d3474652e00e3
0a`;
export const TWO_REPLAY_PUBLISHED = `85717268697a6f6d617469632e7265706c61790269707265766965772e315820
4689d33c46dd09216639ba1b47db56c0cba036186843ecfdb6153c0252bd434a
5820062022e75b272295da0855fc2ad59269c2bddf32ca2b8b784f4fec6312af
2701`;

// ---------------------------------------------------------------------------------------------
// §5: the withdrawal file

/** The four identities of One at Withdraw (handoff §4) and their members. */
export const WITHDRAW = {
  replay: { member: 0, octets: 98, digest: "ef1507419a79f2a1f65789a48a2ad4a4ca28f69626aade2810e4162bb8b3d126" },
  evaluation: { member: 51, octets: 11856, digest: "983c7d2c339083616bbf5cca0985ceec2ca83e5697f81313bf1911ac7218e492" },
  basis: { member: 52, octets: 7480, digest: "d66c6bf844da72f835527bc95cbf15ed9cebacb84142199be622d578108b20ca" },
  invocation: { member: 53, octets: 461, digest: "b8d1b6e7edc8b936e49c29302e7a00c622a76001afe8c3ad8f2d111ab266e05c" },
} as const;
export const FIVE = {
  context: { octets: 1114, digest: "3851b075ab647e2224adb8a07c1f682ae897ca7936e9abeaa626b219e84bdfa7" },
  requests: { octets: 3553, digest: "d02c2563082e9db4476ec616f951a9d82b667a1980c222f2132d575aa20df0f3" },
  proofs: { octets: 7014, digest: "234c553355e58e3e4350e23b5c589b98666ce53c5e8ab5c33fb8cc45a4d61749" },
  pins: [
    { request: 4, observation: "af3f0549e28d73d1d8e59f0837a2f53e964de880fcafce18e3269b3f1be5ced5", authentication: 14 },
    { request: 12, observation: "accc5048fc480652ded3a200588e6dcb083f38e2765a03638575c46ec002f5a8", authentication: 13 },
  ],
  edits: {
    remove14: { octets: 11687, evaluation: "44f5a57f11b81b4f59b9b2839000fab066d4ffa66ba90609d77a63f5b9225c02", replay: "a13f95807fbab43f0414e784ed42daaef33d3867f7de0573cc5317f24ce72cbf" },
    pin12: { octets: 11856, evaluation: "1958dfc4052811c27850b46593e463ef9b326e71eea5cb36174a304d9754ae2b", replay: "a36b122478908e87a9155a95f9b34337564803a3a1b05e4b2d17252e57b1673a" },
    ff: { octets: 11689, evaluation: "001670ce63eb74b020ea50c768f6324146dd390ab852114d5787b4d8e40b1ac3", replay: "937e9788097f44e58a16f653a30bd915cab6b9525a2f58cd787c3932b0e8df58" },
    publication: { octets: 12025, evaluation: "d0bfe3333112c11bd4362e8f2cd24dd1522dfa6414af6f8d1b8ec86ff35650f2", replay: "78cca6d0981ce63acd1d94802058e618976060811e541fc47881e5472a41c256" },
  },
  flip: { offset: 66, replay: "e081c0c402d5ee446701c9861ea3a4fbfcdcfb036ab8bffdfc0e89d09a9c0b97", basis: "ad4799d131f45351246b320ebf3884e035bfcad8e198982f9321df8e9f957cc9" },
} as const;
export const handoffFile = (name: string) => new Uint8Array(readFileSync(new URL(`handoff/${name}`, VECTORS)));
export const labFile = (name: string) => new Uint8Array(readFileSync(new URL(`lab/${name}`, VECTORS)));
export const filesFile = (name: string) => new Uint8Array(readFileSync(new URL(`files/${name}`, VECTORS)));
/** The terms line of handoff §4, exactly, without a newline. */
export const TERMS = "terms declares these four fields. At Time(0) reader T directly accepted the experiment report use in g, J as its roster issuer and exactly the edition in roster under rosterProof. Reader T chose O1 as the report, E by Ref as its budget and J as mapper and program publisher under publicationProof. roster is the roster body. The two proofs are selected author proofs.";
/** The context record of handoff §4 by hand: four Bytes fields in name order. */
export const withdrawalContext = (publicationProof: string) => pair(
  ar("0e", ar(ar(tx("publicationProof"), "03"), ar(tx("roster"), "03"), ar(tx("rosterProof"), "03"), ar(tx("terms"), "03"))),
  ar(
    ar(tx("application/cbor"), bs(publicationProof)),
    ar(tx("application/cbor"), bs(hex(labFile("roster-1.cbor")))),
    ar(tx("application/cbor"), bs(hex(labFile("proof-1.cbor")))),
    ar(tx("text/plain"), bs(Buffer.from(TERMS, "ascii").toString("hex"))),
  ),
);

/**
 * The members of a file of the form ["rhizomatic.file", 2, "preview.1", [Bstr, ...]], cut by this
 * test walker: the specified prefix, the items array head, then each member's Bstr header.
 */
export function fileMembers(f: Uint8Array): { header: string; member: Uint8Array }[] {
  let at = 0;
  const head = (major: number): number => {
    assert.equal(f[at]! >> 5, major);
    const info = f[at]! & 31;
    at += 1;
    if (info < 24) return info;
    let x = 0;
    for (let i = 0; i < 1 << (info - 24); i += 1) x = x * 256 + f[at++]!;
    return x;
  };
  const lead = unhex("84" + tx("rhizomatic.file") + "02" + tx("preview.1"));
  assert.equal(hex(f.subarray(0, lead.length)), hex(lead));
  at = lead.length;
  const out: { header: string; member: Uint8Array }[] = [];
  for (let i = 0, n = head(4); i < n; i += 1) {
    const start = at;
    const len = head(2);
    out.push({ header: hex(f.subarray(start, at)), member: f.slice(at, at + len) });
    at += len;
  }
  assert.equal(at, f.length);
  return out;
}

// ---------------------------------------------------------------------------------------------
// §6: what orders the requests

export const SIX = {
  octets: 3727, digest: "5677bbca20e1ceaf06d3c0d833d6ba0a1ae97dbe2c516a33ad774cb581fe7e55",
  last: { octets: 3730, digest: "beade1dc07c12523df5a96049f573ae71a68cc39d6d89b4732c3d8f09365c01f" },
} as const;
export const SIX_NAMES = ["", "aa", "z", "\u{E000}", "\u{10000}"] as const;
export const SIX_REQUESTS: readonly Request[] = MIXED_ENTRIES.map((e, i) => ({
  name: e.name, index: e.index, key: e.key, strict: i % 2 === 0 ? "f5" : "f4", authorities: [HA, G],
}));
export const SIX_SPEC: EvaluationSpec = {
  ...TWO_SPEC, revisions: SIX_NAMES.map((n) => [n, "01"] as const), requests: SIX_REQUESTS,
};

// ---------------------------------------------------------------------------------------------
// §7: two proofs with the same signer and Ref

/** Y with its last octet 07 changed to 08; Y with generation 3 inside; Y without its last octet. */
export const Y8 = (() => {
  assert.equal(Y.slice(-2), "07");
  return Y.slice(0, -2) + "08";
})();
export const Y3 = (() => {
  // 86, the 21-octet domain Text, then the generation at offset 22.
  assert.equal(Y.slice(44, 46), "02");
  return Y.slice(0, 44) + "03" + Y.slice(46);
})();
export const SHORT = Y.slice(0, -2);
export const SEVEN = {
  all: { count: 3888, octets: 2127060, digest: "ba11595a06539810a21fef7fde0d84d753a7505e84afb7294d65ee5ed29feaae" },
  decoded: { count: 180, octets: 97998, digest: "d0e7f8489f6b3fc436f5e5ec2d1831a07590a8d68e9574aff03e264446633a81" },
} as const;
/** Each choice of §7 with whether the text says it passes. */
export const SEVEN_REVISIONS: readonly (readonly [EvaluationSpec["revisions"], boolean])[] = [
  [[["L", "01"]], true],
  [[["L", "01"], ["M", "01"]], true],
  [[["", "01"], ["L", "01"]], true],
  [[], false],
  [[["L", "01"], ["L", "01"]], false],
  [[["L", ""]], false],
];
export const SEVEN_CONTEXTS: readonly (readonly [string, boolean])[] = [
  [EMPTY_RECORD, true],
  [pair(ar("0e", ar(ar(tx("reviewed"), "00"))), ar("f5")), true],
  [pair(ar("0e", ar(ar(tx("reviewed"), "03"))), ar(ar(tx("application/cbor"), bs("ff")))), true],
  [pair(ar("0f", ar("00")), ar("f5")), false],
];
export const SEVEN_STRICT: readonly (readonly [string, boolean])[] = [["f4", true], ["f5", true], ["01", false]];
export const SEVEN_AUTHORITIES: readonly (readonly [readonly Authority[], boolean])[] = [
  [[G], true], [[HA, G], true], [[], false], [[G, HA], false], [[G, G], false], [[G, [K, K, O_REF]], false],
];
export const SEVEN_AUTHENTICATIONS: readonly (readonly [readonly string[], boolean])[] = [
  [[], true], [[Y], true], [[Y, X], true], [[Y, Y8, X], true], [[Y8], true],
  [[X, Y], false], [[Y, Y], false], [[Y3], false], [[SHORT], false],
];
/** Every §7 evaluation in enumeration order, the last choice fastest, with its expected outcome. */
export function* sevenGrid(): Generator<{ readonly hex: string; readonly passes: boolean; readonly choice: readonly number[] }> {
  for (const [ri, [revisions, r]] of SEVEN_REVISIONS.entries()) {
    for (const [ci, [context, c]] of SEVEN_CONTEXTS.entries()) {
      for (const [si, [strict, s]] of SEVEN_STRICT.entries()) {
        for (const [ai, [authorities, a]] of SEVEN_AUTHORITIES.entries()) {
          for (const [pi, [authentications, p]] of SEVEN_AUTHENTICATIONS.entries()) {
            const spec: EvaluationSpec = { ...TWO_SPEC, revisions, context, requests: [{ ...TWO_REQUEST, strict, authorities }], authentications };
            yield { hex: evaluationHex(spec), passes: r && c && s && a && p, choice: [ri, ci, si, ai, pi] };
          }
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Decoding helpers and an independent re-encoder from inspection

export const outcome = (domain: ReplayKind, h: string | Uint8Array, expected?: string): string => {
  const d = decodeReplayItem(domain, typeof h === "string" ? unhex(h) : h, expected === undefined ? undefined : unhex(expected));
  return d.ok ? "decodes" : d.reason;
};
export const decoded = (domain: ReplayKind, h: string | Uint8Array, expected?: string): ReplayItem => {
  const d = decodeReplayItem(domain, typeof h === "string" ? unhex(h) : h, expected === undefined ? undefined : unhex(expected));
  assert.ok(d.ok, `decodes: ${d.ok ? "" : d.reason}`);
  return d.item;
};

/** The spec of an evaluation rebuilt from what the witness inspected, every Value re-encoded by hand. */
export function inspectedSpec(item: ReplayItem): EvaluationSpec {
  return {
    invocation: hex(evaluationInvocation(item)),
    revisions: Array.from({ length: evaluationRevisions(item) }, (_, i) => {
      const r = evaluationRevision(item, i);
      return [r.name, hex(r.revision)] as const;
    }),
    context: valuePairHex(evaluationContext(item)),
    requests: Array.from({ length: evaluationRequests(item) }, (_, i) => {
      const q = evaluationRequest(item, i);
      return {
        name: q.name, index: q.index, key: valuePairHex(q.key), strict: q.strict ? "f5" : "f4",
        authorities: q.authorities.map((x) => [hex(x.issuer), hex(x.observer), hex(x.observation)] as const),
      };
    }),
    authentications: Array.from({ length: evaluationAuthentications(item) }, (_, i) => hex(evaluationAuthentication(item, i).proof)),
  };
}
/** Either kind rebuilt by hand from inspection. */
export const rebuild = (item: ReplayItem): string => (replayItemKind(item) === "replay"
  ? replayHex(hex(replayEvaluation(item)), hex(replayBasis(item)))
  : evaluationHex(inspectedSpec(item)));
