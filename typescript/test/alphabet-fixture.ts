// Hand fixtures for slice 3.58 (docs/alg2/3-58-bytes.md), evidence 1: Alphabet of
// vectors/alg2/replay.md §40, its 32 masked runs and an independent hand model of every row, link
// and position. Every program item is assembled here by the hand encoders of ./hand.ts and
// ./policy-fixture.ts from the notation that §40 prints. The model orders clips by media (UTF-8
// octets), then contents (octet sequences, shorter prefix first), then id, with Buffer.compare, and
// never calls witness code.
//
// Derivations recorded for the Rust export (private controls of this slice):
//
// - clips is Set({data Bytes, id Text}). Bytes compares media first ("aa" < "z"), then contents
//   (empty < 00ff00 < ff00ff), then the record compares id. The §40 table is therefore already in
//   typed order: e, a, b, c, d.
// - opened = expand clips on row.data.octets: one row {left, position, value} per octet of each
//   clip, in clip order then position. At 31 the clips have 0, 3, 3, 3, 3 octets, so opened has 12
//   rows: a at 0–2, b at 3–5, c at 6–8, d at 9–11. e opens to an empty range at opened position 0.
// - used projects {media, value}. Grouping at 31: (aa,0) ← 0,2,3,5,7; (aa,255) ← 1,4,6,8;
//   (z,0) ← 9,11; (z,255) ← 10. Text "aa" < "z", then 0 < 255.
// - Positions stream at 31: 05 | 00 03 03 03 03 | 04 | 05 (00 01 00)(02 01 02)(03 02 00)(05 02 02)
//   (07 03 01) | 04 (01 01 01)(04 02 01)(06 03 00)(08 03 02) | 02 (09 04 00)(0b 04 02) | 01 (0a 04 01).
//   §40 prints 47 octets (two counts, five lengths, four group sizes and twelve triples).
// - Across the 32 masks: each of bits 1–4 is set in 16 masks and contributes 3 opened rows, so
//   192 opened rows; bit 0 is set in 16 masks and gives the 16 empty selections. aa has alphabet
//   rows exactly when one of bits 1–3 is set: 32 − 4 = 28 masks (all but 0, 1, 16 and 17; the empty
//   clip e alone gives none). z has rows in the 16 masks with bit 4. Every nonempty sequence holds
//   both 0 and 255, so each gives two rows: 28 × 2 + 16 × 2 = 88 alphabet rows.
// - Masks 2, 4 and 8 keep a, b and c alone. a and b differ only in id; c reverses which value
//   repeats. Each answer is {(aa,0),(aa,255)}: the same Answer. Candidates differ.
// - Masks 30 and 31 differ only in e, whose empty selection adds no opened row: the same results
//   through Candidates. Only the Basis and later items differ.
// - Work at 31 (evidence 4). expand runs field(field(row, data), octets): 3 occurrences per clip,
//   15; project runs record, field media, field data, field left, row, field value, row: 7 per
//   opened row, 84; 99 in all over 5 + 12 = 17 operand rows. opened is 7 type nodes + 1 + 12 × 6 = 80
//   result nodes (left record, data, id, position, value and the row record); used 4 + 1 + 4 × 3 = 17.
//   The Lists charge n + 3 each: 3 + 4 × 6 = 27 constructed nodes; the 12 records 6 each, 72.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ar, bs, clean, hex, int, sha, tx, unhex } from "./hand.ts";
import { decl, opd, program, X, I_ } from "./policy-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { emptyContext, handRoot, retain, valueOf, evaluationOf, expectedSpec, type RetainInputs, type Retained } from "./retain-fixture.ts";
import { verifyClaim, type Verified } from "./reproduce-fixture.ts";
import type { Claim, Recipient } from "./question-fixture.ts";
import type { Value } from "../src/value.ts";
import { claimOfItems, column, handReplay, itemsOf, sized, type Items6 } from "./addresses-fixture.ts";

export { ar, bs, clean, hex, int, sha, tx, unhex, valueOf, emptyContext, claimOfItems, column, handReplay, itemsOf, sized, type Items6 };

// ---------------------------------------------------------------------------------------------
// Alphabet (§40)

export const BYTES_T = "03";
export const TEXT_T = "02";
export const NUMBER_T = "01";
export const CLIP_R = ar("0e", ar(ar(tx("data"), BYTES_T), ar(tx("id"), TEXT_T)));
export const CLIPS_T = ar("0d", CLIP_R);
export const ALPHA_T = ar("0d", ar("0e", ar(ar(tx("media"), TEXT_T), ar(tx("value"), NUMBER_T))));
export const SITES_T = ar("0d", ar("0e", ar(ar(tx("left"), CLIP_R), ar(tx("position"), NUMBER_T), ar(tx("value"), NUMBER_T))));
export const row = X.row;
export const f1 = (n: string) => X.field(row, n);
export const f2 = (a: string, b: string) => X.field(X.field(row, a), b);
export const expand = (a: string, e: string) => ar(tx("expand"), a, e);

export interface AlphabetOptions {
  readonly opened?: string;
  readonly used?: string;
  readonly after?: readonly string[];
  readonly params?: readonly string[];
  readonly outputs?: readonly string[];
}
export const OCTETS_E = X.field(f1("data"), "octets");
export const USED_E = X.record(["media", X.field(X.field(f1("left"), "data"), "media")], ["value", f1("value")]);
export const PARAMS = [decl.param("clips", "relation", CLIPS_T)];
export const OPENED = (o: AlphabetOptions = {}) => decl.ins("opened", o.opened ?? expand(opd("clips"), OCTETS_E));
export const USED = (o: AlphabetOptions = {}) => decl.ins("used", I_.project(opd("opened", "rows"), o.used ?? USED_E));
export const OUTPUTS = [decl.out("alphabet", ALPHA_T, opd("used", "rows")), decl.out("sites", SITES_T, opd("opened", "rows"))];
export function alphabet(o: AlphabetOptions = {}): string {
  return clean(program({
    params: o.params ?? PARAMS, imports: [],
    instructions: [OPENED(o), USED(o), ...(o.after ?? [])], outputs: o.outputs ?? OUTPUTS,
  }));
}
export const ALPHABET = alphabet();
export const ALPHABET_PIN = [341, "a8f09fda78878ddc5f8ca2623bb16ace93d4f1ffbbef415e942bc9a07b3b35e2"] as const;
export const ALPHABET_FILE = readFileSync(new URL("../../vectors/alg2/alphabet.cbor", import.meta.url)).toString("hex");

// ---------------------------------------------------------------------------------------------
// Clips and masks

export interface Clip { readonly media: string; readonly contents: string; readonly id: string }
/** §40's table in bit order. */
export const CLIPS: readonly Clip[] = [
  { media: "aa", contents: "", id: "e" },
  { media: "aa", contents: "00ff00", id: "a" },
  { media: "aa", contents: "00ff00", id: "b" },
  { media: "aa", contents: "ff00ff", id: "c" },
  { media: "z", contents: "00ff00", id: "d" },
];
export const clipsAt = (mask: number): Clip[] => CLIPS.filter((_, i) => (mask & (1 << i)) !== 0);
export const MASKS: readonly number[] = Array.from({ length: 32 }, (_, i) => i);

/** The hand model's own orders. */
export const textOrder = (a: string, b: string) => Buffer.compare(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
export const octetOrder = (a: string, b: string) => Buffer.compare(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
export const clipOrder = (a: Clip, b: Clip) => textOrder(a.media, b.media) || octetOrder(a.contents, b.contents) || textOrder(a.id, b.id);
export const octetsOf = (c: Clip): number[] => [...Buffer.from(c.contents, "hex")];

export const bytesP = (media: string, contents: string) => ar(tx(media), bs(contents));
export const numP = (n: number | bigint) => ar(int(n), "01");
export const clipP = (c: Clip) => ar(bytesP(c.media, c.contents), tx(c.id));
/** One supplied clips relation, its rows in typed order. */
export function clipsHex(rows: readonly Clip[]): string {
  const sorted = [...rows].sort(clipOrder);
  assert.deepEqual(sorted, rows, "the table order is the typed order");
  return ar(CLIPS_T, ar(...rows.map(clipP)));
}

// ---------------------------------------------------------------------------------------------
// The hand model of one run

export interface OpenedRow { readonly clip: number; readonly position: number; readonly value: number }
export interface AlphaRow { readonly media: string; readonly value: number; readonly contributors: number[] }
export interface AlphabetModel {
  readonly clips: Clip[];
  /** opened.rows in result order. */
  readonly opened: OpenedRow[];
  /** Each clip's range of opened positions. */
  readonly ranges: [number, number][];
  /** used.rows in result order with their ascending opened contributors. */
  readonly alphabet: AlphaRow[];
  /** §40's position octets of this run. */
  readonly positions: number[];
}
export function alphabetModel(mask: number, clips: Clip[] = clipsAt(mask)): AlphabetModel {
  const opened: OpenedRow[] = [];
  const ranges: [number, number][] = [];
  clips.forEach((c, i) => {
    const start = opened.length;
    octetsOf(c).forEach((value, position) => opened.push({ clip: i, position, value }));
    ranges.push([start, opened.length]);
  });
  const alphabet: AlphaRow[] = [];
  opened.forEach((o, k) => {
    const media = clips[o.clip]!.media;
    const prior = alphabet.find((a) => a.media === media && a.value === o.value);
    if (prior !== undefined) prior.contributors.push(k);
    else alphabet.push({ media, value: o.value, contributors: [k] });
  });
  alphabet.sort((x, y) => textOrder(x.media, y.media) || x.value - y.value);
  const positions = [clips.length, ...ranges.map(([s, e]) => e - s), alphabet.length];
  for (const a of alphabet) {
    positions.push(a.contributors.length);
    for (const k of a.contributors) positions.push(k, opened[k]!.clip, opened[k]!.position);
  }
  return { clips, opened, ranges, alphabet, positions };
}

/** The hand payload of an opened row and an alphabet row. */
export const openedRowP = (m: AlphabetModel, k: number) => {
  const o = m.opened[k]!;
  return ar(clipP(m.clips[o.clip]!), numP(o.position), numP(o.value));
};
export const alphaRowP = (a: { media: string; value: number }) => ar(tx(a.media), numP(a.value));
/** The hand pairs of the two outputs. */
export const alphabetOutHex = (m: AlphabetModel) => ar(ALPHA_T, ar(...m.alphabet.map(alphaRowP)));
export const sitesOutHex = (m: AlphabetModel) => ar(SITES_T, ar(...m.opened.map((_, k) => openedRowP(m, k))));
/** The selected List of one clip, as an embedded List(Number) pair. */
export const listHex = (c: Clip) => ar(ar("0c", NUMBER_T), ar(...octetsOf(c).map(numP)));

// ---------------------------------------------------------------------------------------------
// Running, retaining and verifying

export interface AlphabetRun {
  readonly mask?: number;
  readonly clips?: readonly Clip[];
  readonly program?: string;
  readonly withoutClips?: boolean;
  readonly answers?: readonly string[];
  readonly candidates?: readonly string[];
  readonly level?: "answer" | "candidates" | "basis" | "replay";
}
export const argsOf = (o: AlphabetRun = {}): [string, Value][] =>
  o.withoutClips ? [] : [["clips", valueOf(clipsHex([...(o.clips ?? clipsAt(o.mask ?? 31))]))]];
/** A table that fails the test if any route is touched: Alphabet has no slots. */
export function alphabetInputs(o: AlphabetRun = {}): RetainInputs {
  const program = o.program ?? ALPHABET;
  return {
    selection: () => selectionOf(program, []),
    args: () => argsOf(o),
    answers: o.answers ?? ["alphabet"],
    candidates: o.candidates ?? ["sites"],
    table: () => [],
    assignments: [],
  };
}
export const alphabetRun = (o: AlphabetRun = {}): Retained => retain(alphabetInputs(o));

/** The root invocation by the hand root encoder: one argument, alphabet (output 0), sites (1), no slots. */
export const handInvocation = (o: AlphabetRun = {}) => handRoot({
  program: o.program ?? ALPHABET, args: argsOf(o).map(([, v]) => v), outputs: [0], candidates: [1], at: null, columns: [], slots: [],
});
/** The evaluation by hand: no revisions, the empty context, no requests and no authentications. */
export const handEvaluation = (invocation: string) => evaluationOf(expectedSpec({ invocation: sha(invocation), revisions: [], uses: [] }));

/** Offline verification: no roster, no body and no answer may be asked for. */
export function verifyAlphabet(claim: Claim, o: AlphabetRun = {}, recipient?: Recipient): Verified {
  const r: Recipient = recipient ?? { ...alphabetInputs(o), ...(o.level === undefined ? {} : { level: o.level }) };
  const v = verifyClaim(claim, r, {
    rosters: () => { throw new Error("a roster was asked for"); },
    bodies: () => { throw new Error("a body was asked for"); },
    held: () => { throw new Error("an answer was asked for"); },
  });
  assert.deepEqual(v.log, [], "no store callback ran");
  return v;
}
