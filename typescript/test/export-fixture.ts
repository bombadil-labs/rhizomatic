// Inputs and independent expectations for slice 4.24 (docs/alg2/4-24-export-replay.md).
//
// The sender's trusted inputs. The three successes of files §6 come from genuine runs through the
// public entry runReplay (./retain-fixture.ts closes every route and the decision function when the
// run ends): the source-free filter of replay §1, the covered read of replay §2 and One at Withdraw
// (handoff §§1–4). Withdraw's stores are the stipulated holdings of handoff §§1–2 with every
// observation and receipt signed afresh by the hand signer from handoff §4's terms (labOf with
// stipulated: true): K's receipt with qualification 1 and J's observation with token 01, under the
// deterministic test keys. Nothing here reads withdrawal.cbor, filter.cbor or read.cbor, at module
// load or later: ./export-generate.ts runs this module with those three paths blocked.
//
// The expectations, each written from the vectors before any export runs (derivations recorded for
// the later Rust export):
// - Position streams (files §6): filter 0 2 3 4 1; read 0 5 6 7 1 2 4 3; Withdraw 0 51 52 53 2 1 5,
//   then for each of the 21 entries in Basis order its observation, its receipt and its row bodies
//   from the §6 table. 65 positions; SHA-256 of the 65 octets 8590ce02….
// - Hops. For each appearance in walk order, the SHA-256 of the standalone member it selects:
//   items and programs at their published digests (replay §§1–2, handoff §§1 and 4, files §§2, 4
//   and 5); Withdraw's observations from T's observation table (handoff §6, withdraw-pins.json, in
//   Basis order), its receipts by the hand encoder from q and the committed response (handoff §4),
//   its row bodies at the Refs of handoff §1 (E, a, b, n) and of O1 (at-references §1), per the §6
//   row column: 28 is b, 27 a, 3 n, 4 E, 50 O1.
// - Basis order of the 21 Withdraw entries, as question numbers of ./handoff-fixture.ts (basis §6,
//   names A < E < M < R, then index, then the encoded key): A body b, body n, incoming at b, a, n,
//   proof n; E pointers; M body b, a, n, incoming at b, a, n, budget at E, measurement at O1, proof
//   b, a, n; R body, pointers, proof of O1.
// - Files: filter 539 octets at 1e36d083…, 5 members of 500 octets; read 2,060 at 7feb6b8c…, 8 of
//   2,012; Withdraw 41,847 at fe562ead…, 54 of 41,674 (files §§2, 5 and 6). The hash of the
//   concatenated member digests: 2fd77025…, 154cb6b7…, 17d16635… (files §6).

import { readFileSync } from "node:fs";
import { decodeValue } from "../src/value.ts";
import { exportReplay, ExportWork, type DisclosurePolicy, type ExportLimits, type MemberDisclosure } from "../src/export.ts";
import type { ReplayRecord } from "../src/retain.ts";
import { bindOf, labOf, questionsOf, tableOf, type Component, type Lab } from "./handoff-fixture.ts";
import { ar, bs, hd, hex, K, sha, tx, unhex } from "./hand.ts";
import { ONE_PUB } from "./invocation-fixture.ts";
import { JONE, ONE, PIN, POLICY } from "./publication-fixture.ts";
import { R_PROGRAM } from "./produce-fixture.ts";
import { C_REF, O_REF, withdrawalContext } from "./replay-fixture.ts";
import { p1, two } from "./retain-cases.ts";
import { retain, valueOf, type Retained, type RetainInputs } from "./retain-fixture.ts";
import { choiceOf, selectionOf } from "./root-fixture.ts";
import { BUDGET, G, REPORT } from "./threshold-fixture.ts";
import type { Call } from "./policy-fixture.ts";

const VECTORS = new URL("../../vectors/alg2/", import.meta.url);
const vector = (path: string) => new Uint8Array(readFileSync(new URL(path, VECTORS)));

const value = (h: string) => {
  const d = decodeValue(unhex(h));
  if (!d.ok) throw new Error("a hand value decodes");
  return d.value;
};

// ---------------------------------------------------------------------------------------------
// The three successes

/** One at Withdraw (handoff §§1–2): One with its publication and the policy import, the four slots. */
export const oneInputs = (lab: Lab, order?: readonly Component[]): RetainInputs => ({
  selection: () => selectionOf(hex(ONE), [hex(POLICY)], [choiceOf([], JONE, PIN.ONE, ONE_PUB)]),
  args: () => [["report", value(REPORT)], ["budget", value(BUDGET)], ["g", value(G[1])]],
  answers: ["verdicts"], candidates: ["support"],
  table: (log) => tableOf(lab, log as Call[], order === undefined ? {} : { order }),
  assignments: bindOf(order),
  context: () => valueOf(withdrawalContext(hex(vector("handoff/publication-proof.cbor")))),
});
export const withdrawLab = (o: Parameters<typeof labOf>[1] = {}) => labOf("withdraw", { ...o, stipulated: true });

export type Example = "filter" | "read" | "withdraw";
export const EXAMPLES: readonly Example[] = ["filter", "read", "withdraw"];
export const inputsOf = (x: Example): RetainInputs => (x === "filter" ? p1() : x === "read" ? two() : oneInputs(withdrawLab()));
/** One genuine success; its routes are closed when this returns. */
export function succeed(x: Example | RetainInputs): Retained & { readonly record: ReplayRecord } {
  const p = retain(typeof x === "string" ? inputsOf(x) : x);
  if (p.r.record === null) throw new Error("the run refused");
  return { ...p, record: p.r.record };
}

/** A policy that records every disclosure and grants each. */
export function granting(): { readonly policy: DisclosurePolicy; readonly asked: MemberDisclosure[] } {
  const asked: MemberDisclosure[] = [];
  return { asked, policy: (m) => { asked.push(m); return true; } };
}
export const exportAll = (record: ReplayRecord, meter = new ExportWork(), limits?: ExportLimits) => {
  const g = granting();
  const r = limits === undefined ? exportReplay(record, g.policy, meter) : exportReplay(record, g.policy, meter, limits);
  return { r, asked: g.asked, meter };
};

// ---------------------------------------------------------------------------------------------
// Independent expectations (see the header)

export const FILE: Record<Example, { octets: number; digest: string; members: number; memberOctets: number; digests: string }> = {
  filter: { octets: 539, digest: "1e36d0836e0956e90d4aa102f06da5c9f466830852180a79b654381f476af9d3", members: 5, memberOctets: 500,
    digests: "2fd77025b5a8397a21bbcfe87a5f9f6096d7bf2ad6fb3f547af13244122a2a80" },
  read: { octets: 2_060, digest: "7feb6b8c81d703d1d90c29d88ce5d4a8b16225f992c3da187c3171548decf9fa", members: 8, memberOctets: 2_012,
    digests: "154cb6b76ba0d4b3ef3dca64a87a0bccea328185da2718797c9933700829e7a8" },
  withdraw: { octets: 41_847, digest: "fe562eadc1a4b32e9bfafcfbf659a82b55a57e6f4c1823189f553760f156cd97", members: 54, memberOctets: 41_674,
    digests: "17d1663542a1f4e584296f7fea4fb59f02ba02cba10530617c65aedf4f470719" },
};
/** The committed file of each example, read only by the parent test for the byte comparison. */
export const committed = (x: Example): Uint8Array => vector(x === "withdraw" ? "handoff/withdrawal.cbor" : `files/${x}.cbor`);

/** files §6's Withdraw table: observation, receipt and row-body positions of the 21 entries. */
const SIX: readonly (readonly [number, number, readonly number[]])[] = [
  [6, 29, []], [7, 30, []], [19, 42, []], [20, 43, []], [21, 44, []], [12, 35, []], [17, 40, [4]],
  [8, 31, [28]], [9, 32, [27]], [10, 33, [3]], [22, 45, [3]], [23, 46, []], [24, 47, []], [25, 48, [28, 27]], [26, 49, [28, 27]],
  [13, 36, [28]], [14, 37, [27]], [15, 38, [3]], [11, 34, [50]], [18, 41, [50, 50]], [16, 39, [50]],
];
export const POSITIONS: Record<Example, readonly number[]> = {
  filter: [0, 2, 3, 4, 1],
  read: [0, 5, 6, 7, 1, 2, 4, 3],
  withdraw: [0, 51, 52, 53, 2, 1, 5, ...SIX.flatMap(([o, z, rows]) => [o, z, ...rows])],
};
export const WITHDRAW_STREAM = "8590ce020cbe8d71171f353a774f6c1cbe1ba35c9f511ad4f9d2d0d85f2b8f3f";

/** Basis order of the Withdraw entries as question numbers (see the header). */
export const BASIS_ORDER = [18, 19, 16, 15, 17, 20, 3, 8, 6, 10, 13, 12, 14, 5, 4, 9, 7, 11, 0, 2, 1];
const REF = {
  E: "e8a4e771cf5e92e5e825b8f85b22a120097713320e198f559994fcda8403bb49",
  a: "d321507d0977592640756d1ce30c53a963910091d44aa014ad64e31d00d89c86",
  b: "b6e17c100e1af5b21bd4d78130d3f9e81b5ecd109ef6ef5720522fb1b5fac576",
  n: "edbdbe4e118c6f503a56dec796c7c5928df3d1d7fa90d86142e0f7aaf1cbcb7a",
  O1: "74bff5089cd6d08b85a44b033f031ecbc91aba072f0cb5ad15b854c1290d8827",
} as const;
const BY_POSITION: Record<number, string> = { 4: REF.E, 27: REF.a, 28: REF.b, 3: REF.n, 50: REF.O1 };

/** The SHA-256 of the member each appearance selects, in walk order. */
export function hops(x: Example): string[] {
  if (x === "filter") {
    return ["a3cc347dff4b9f86b0289bf2c67057d922b26f29a9cf3ceb4cb7cff4d2fa0adf", "e0e057363a69753d41b88e1248139837a115cabc816311659890d77f887cb1a3",
      "f4da2457f342c000f00eae822415327214893bd2260e5f9654e5584ad18406ef", "4ed94b9273d8640236a09d4a54f09d288f215a79c05bfd0678c1cb06110b9b2d",
      "f8c0de9410e071966b4d0fb0fd937bc92b032d2be8bf9e081eecc229082050cd"];
  }
  if (x === "read") {
    return ["1454def9df24cffaf4cb08a9a831f691bb0cf09ad8fbb1827c515858c49e1934", "4689d33c46dd09216639ba1b47db56c0cba036186843ecfdb6153c0252bd434a",
      "062022e75b272295da0855fc2ad59269c2bddf32ca2b8b784f4fec6312af2701", "b704e9dd7ee90b09a78e8460813e2442c2f8b5fcbe509834683e7b6104461919",
      sha(R_PROGRAM), O_REF, C_REF, "e37208280cc02adb1b4aa5bb87ed817ea8e0b5ca18a2f5e8f42c897c36502655"];
  }
  const pins = JSON.parse(Buffer.from(vector("handoff/withdraw-pins.json")).toString("utf8")) as [string, string, string][];
  const questions = questionsOf("withdraw");
  const out = [
    "ef1507419a79f2a1f65789a48a2ad4a4ca28f69626aade2810e4162bb8b3d126", "983c7d2c339083616bbf5cca0985ceec2ca83e5697f81313bf1911ac7218e492",
    "d66c6bf844da72f835527bc95cbf15ed9cebacb84142199be622d578108b20ca", "b8d1b6e7edc8b936e49c29302e7a00c622a76001afe8c3ad8f2d111ab266e05c",
    "c60fb884bb5f2ec97133e89d4f7bf9b1b665a9c5c3ba3f491c05754b60e3cefa", "97116c2bcbc7016808448dcfc632ed418e0fcf3a2c613a8acd96c4eac8dbab18",
    "ff3e561dabd266a26127ab77636188c5c91cafee07be9186030f165b1ab16b7b",
  ];
  BASIS_ORDER.forEach((k, i) => {
    const x = questions.get(k)!;
    const [name, q, observation] = pins[i]!;
    if (name !== x.component || q !== x.q) throw new Error(`T's table row ${i} is not question ${k}`);
    // Derive the receipt separately from the store builder (06 §2 and 02 §1).
    const commitment = ar(q, "01", bs(sha(x.resp)));
    const pointer = ar(tx("rhizomatic.coverage"), ar("03", tx("application/cbor"), bs(commitment)), "f6");
    const receipt = ar(tx("rhizomatic.assertion"), "02", tx("preview.1"), bs(K), "f6", "f6", "f6", ar(pointer));
    out.push(observation, sha(receipt), ...SIX[i]![2].map((p) => BY_POSITION[p]!));
  });
  return out;
}

/** Withdraw's members by name, as file positions (files §5, handoff §6). */
export const AT = { replay: 0, policy: 1, one: 2, n: 3, E: 4, publication: 5, a: 27, b: 28, archiveObservation: 21, archiveReceipt: 44, O1: 50, evaluation: 51, basis: 52, root: 53 } as const;

// ---------------------------------------------------------------------------------------------
// Hand file helpers (16 §1), independent of the witness

/** files §1's common 28-octet prefix, ending before the items array. */
export const PREFIX = "846f7268697a6f6d617469632e66696c65026970726576696577" + "2e31";
/** The members of a file by a hand walk of its envelope: the prefix, the array head, then each Bstr. */
export function membersOf(file: Uint8Array): Uint8Array[] {
  if (hex(file.subarray(0, 28)) !== PREFIX) throw new Error("not a preview.1 file");
  let at = 28;
  const arg = (): number => {
    const info = file[at]! & 0x1f;
    at += 1;
    if (info < 24) return info;
    let n = 0;
    for (let i = 0; i < 1 << (info - 24); i += 1) n = n * 256 + file[at++]!;
    return n;
  };
  const out: Uint8Array[] = [];
  for (let i = 0, count = arg(); i < count; i += 1) {
    const n = arg();
    out.push(file.subarray(at, at + n));
    at += n;
  }
  if (at !== file.length) throw new Error("trailing octets");
  return out;
}
/** A file of these members by hand: equal copies collapse, members sorted by their bytes (Buffer.compare). */
export function fileOf(members: readonly Uint8Array[]): Uint8Array {
  const distinct = [...new Map(members.map((m) => [hex(m), m] as const)).values()].sort((a, b) => Buffer.compare(a, b));
  return unhex(PREFIX + hd(4, distinct.length) + distinct.map((m) => bs(hex(m))).join(""));
}
/** The file positions of a walk by hand: the index of each appearance among the sorted distinct members. */
export function positionsOf(walk: readonly Uint8Array[]): number[] {
  const sorted = [...new Set(walk.map(hex))].sort((a, b) => Buffer.compare(Buffer.from(a, "hex"), Buffer.from(b, "hex")));
  return walk.map((m) => sorted.indexOf(hex(m)));
}
