// Shared inputs for the 4.22 trial tests (docs/alg2/4-22-check-one.md). The fixture bytes are the
// committed vector files. Members are located by a small hand walker of the 16 §1 envelope, and
// edited files are written by a hand encoder (prefix, array head, sorted Bstr members), so no
// expected file comes from the witness. Every constant here is transcribed from the vectors and
// cited at its use.
//
// Derivations recorded for the later Rust export.
// - withdrawal.cbor holds 54 members in byte order (files §5): 0 Replay, 1 the imported policy,
//   2 One, 3–50 the 48 bodies, 51 the evaluation, 52 the Basis, 53 the root. Member 21 is J's
//   observation for archive A's "incoming negates at n" (handoff §6, replay §11 request 4); member
//   44 is K's receipt it lists; member 50 is O1; member 4 is E (replay §11's first row body, the
//   row of entry 6, E's pointers).
// - The 21 table entries are in Basis order (basis §6): names A < E < M < R, then index, then the
//   encoded key. In A: 0 body b, 1 body n, 2–4 incoming negates at b, a, n (b6 < d3 < ed), 5 proof
//   n. In E: 6 pointers E. In M: 7–9 body b, a, n; 10–12 incoming negates at b, a, n (a two-field
//   key sorts before the three-field keys with context); 13 incoming budget at E and 14
//   incoming measurement at O1 ("budget" < "measurement"); 15–17 proof b, a, n. In R: 18 body,
//   19 pointers and 20 proof of O1.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkOne, type Context, type Options, type Report } from "../trials/handoff/check.ts";
import { type Choices, T } from "../trials/handoff/choices.ts";
import { bs, hd, hex, sha, unhex } from "./hand.ts";

export { T };
export const ROOT = new URL("../../", import.meta.url);
export const vector = (path: string): Uint8Array => new Uint8Array(readFileSync(new URL(`vectors/alg2/${path}`, ROOT)));

export const WITHDRAWAL = vector("handoff/withdrawal.cbor");
export const CONTEXT: Context = Object.freeze({
  pins: vector("handoff/withdraw-pins.json"),
  roster: vector("lab/roster-1.cbor"),
  rosterProof: vector("lab/proof-1.cbor"),
  publicationProof: vector("handoff/publication-proof.cbor"),
});

/** files §1: the common 28-octet prefix of every file, ending before the items array. */
export const PREFIX = "846f7268697a6f6d617469632e66696c65026970726576696577 2e31".replace(/\s+/g, "");

/** The members of a file by a hand walk of its envelope: the array head, then each Bstr. */
export function membersOf(file: Uint8Array): Uint8Array[] {
  assert.equal(hex(file.subarray(0, 28)), PREFIX);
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
  assert.equal(at, file.length);
  return out;
}

/** A file of these members by hand (16 §1): equal copies collapse, members sorted by their bytes. */
export function fileOf(members: readonly Uint8Array[]): Uint8Array {
  const distinct = new Map(members.map((m) => [hex(m), m] as const));
  const sorted = [...distinct.values()].sort((a, b) => Buffer.compare(a, b));
  return unhex(PREFIX + hd(4, sorted.length) + sorted.map((m) => bs(hex(m))).join(""));
}

export const MEMBERS = membersOf(WITHDRAWAL);
export const without = (...positions: number[]): Uint8Array => fileOf(MEMBERS.filter((_, i) => !positions.includes(i)));
export const refAt = (i: number): string => sha(MEMBERS[i]!);

/** Published identities (handoff §§1, 4 and 6; files §5; replay §§5 and 11). */
export const PUBLISHED = {
  file: [41_847, "fe562eadc1a4b32e9bfafcfbf659a82b55a57e6f4c1823189f553760f156cd97"],
  replay: [98, "ef1507419a79f2a1f65789a48a2ad4a4ca28f69626aade2810e4162bb8b3d126"],
  evaluation: [11_856, "983c7d2c339083616bbf5cca0985ceec2ca83e5697f81313bf1911ac7218e492"],
  basis: [7_480, "d66c6bf844da72f835527bc95cbf15ed9cebacb84142199be622d578108b20ca"],
  invocation: [461, "b8d1b6e7edc8b936e49c29302e7a00c622a76001afe8c3ad8f2d111ab266e05c"],
  answer: [248, "cbfc9fc92e67435f90911152e6fcb60461e849d7bc55b18aca59efcd5234de19"],
  candidates: [506, "87e298d27c35abee9d30d74a4ddca229a5b75f19eedfbbaaac8459fc3cbaeffa"],
  refusal: [66, "2f65145175d0e8b13501f3d846de07ddbb86d96b55d8da0c9b1749f0e05cb3a9"],
  pins: [5_910, "1eb552c671b7756e32ebba9828958af2cc586a30dfa8819333d4deec676078ad"],
  publicationProof: [167, "7b5c32a66748e3739ffab70be1ba1d93a0998ce0f915b604e0aa6feb70413c6a"],
} as const;
export const REFS = {
  O1: "74bff5089cd6d08b85a44b033f031ecbc91aba072f0cb5ad15b854c1290d8827",
  E: "e8a4e771cf5e92e5e825b8f85b22a120097713320e198f559994fcda8403bb49",
  a: "d321507d0977592640756d1ce30c53a963910091d44aa014ad64e31d00d89c86",
  b: "b6e17c100e1af5b21bd4d78130d3f9e81b5ecd109ef6ef5720522fb1b5fac576",
  n: "edbdbe4e118c6f503a56dec796c7c5928df3d1d7fa90d86142e0f7aaf1cbcb7a",
  m: "0dcd1b9c3d5d9b908f57f7f9d2cb52a8da91c67804bf5304b317a3f6d14d4631",
  /** J's observation for A's incoming negates at n (entry 4) and for M's (entry 12): replay §5. */
  archiveObservation: "af3f0549e28d73d1d8e59f0837a2f53e964de880fcafce18e3269b3f1be5ced5",
  mapsObservation: "accc5048fc480652ded3a200588e6dcb083f38e2765a03638575c46ec002f5a8",
} as const;

/** handoff §6: the file positions of the 21 observation bodies, in Basis order. */
export const OBSERVATION_POSITIONS = [6, 7, 19, 20, 21, 12, 17, 8, 9, 10, 22, 23, 24, 25, 26, 13, 14, 15, 11, 18, 16];

/** One check of these deliveries under these choices. */
export const check = (deliveries: readonly Uint8Array[], c: Choices = T, o: Options = {}, context: Context = CONTEXT): Report =>
  checkOne(deliveries, context, c, o);
/** T's choices with some fields changed. */
export const varied = (changes: Partial<Choices>): Choices => ({ ...T, ...changes });
export const permitted = (changes: Partial<Choices["permissions"]>): Choices => ({ ...T, permissions: { ...T.permissions, ...changes } });
export const withFresh = (c: Choices = T): Choices => ({ ...c, permissions: { ...c.permissions, fresh: true } });

/** T's observation table rows, parsed by hand. */
export const PIN_ROWS = JSON.parse(Buffer.from(CONTEXT.pins).toString("utf8")) as [string, string, string][];
export const pinsOf = (rows: readonly (readonly [string, string, string])[]): Uint8Array =>
  new Uint8Array(Buffer.from(JSON.stringify(rows), "utf8"));
