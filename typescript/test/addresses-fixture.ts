// Hand fixtures for slice 3.57 (docs/alg2/3-57-occurrences.md): Addresses of vectors/alg2/replay.md
// §38, its 256 masked runs and an independent hand model of every row, link and position. Every
// program item is assembled here by the hand encoders of ./hand.ts and ./policy-fixture.ts from the
// notation that §38 prints. The model orders Refs by their own octets (Buffer.compare), exact Numbers
// by cross multiplication of BigInts, and never calls witness code.
//
// Derivations recorded for the Rust export (private controls of this slice):
//
// - The two Refs are a and f of discovery §8. f begins 21 and a begins 6f, so f < a as Refs and in
//   every Occurrence. asked is Set({position Number, ref Ref}), ordered by position, then ref, so the
//   §38 table is already in typed order: (−1,a) (0,f) (0,a) (1,a) (3/2,a) (3,a) (4,a) (U,a).
// - formed gives {address Option(Occurrence)}: None for −1 and 3/2 (a negative integer and a reduced
//   denominator 2), Some((r,n)) for the other six. None sorts first, then Occurrence by Ref, then
//   position: None, (f,0), (a,0), (a,1), (a,3), (a,4), (a,U). At full mask the None row has
//   producers asked 0 and 4 and the six Some rows asked 1, 2, 3, 5, 6, 7 in that order.
// - opened expands only the Some rows, one row each, {left, value} in formed order; parts projects to
//   {owner, position}, already in (owner, position) order and one-to-one with opened; owners
//   projects to {ref}: f first (parts 0), then a (parts 1–5 at full mask).
// - Position octets at mask 255: 02 00 04, then 02 owners: f with 1 contributor (00 00 01 01), a with
//   5 (01 01 02 02, 02 02 03 03, 03 03 04 05, 04 04 05 06, 05 05 06 07). §38 prints the same 30
//   octets. Across 256 masks: 192 runs have a None row (bit 0 or bit 4 set: 256 − 64), and each of
//   the two None bits is set in 128 runs, 256 contributions; the six Some bits are each set in 128
//   runs, 768 opened rows.
// - Masks 4 and 8 each keep one Some row in a: (a,0) and (a,1). Both answers are {ref a}; the
//   positions are 00 01 01 00 00 00 00 (no None, one owner with one contributor at asked 0), the
//   same octets. Only Candidates show (a,0) versus (a,1). Masks 0, 1, 16 and 17 keep no Some row.
// - Work (evidence 4). Per asked row formed runs record, occurrence, field, row, field, row: 6
//   occurrences; opened 2 per formed row (field, row); parts record + 2 × (field, field, row) = 7 per
//   opened row; owners record, field, row = 3 per parts row. Mask 255: 8 × 6 + 7 × 2 + 6 × 7 + 6 × 3 =
//   48 + 14 + 42 + 18 = 122. Operand rows 8 + 7 + 6 + 6 = 27. Result nodes: one type node per type
//   occurrence, one payload node per value occurrence. formed is Set({address Option(Occurrence)}):
//   4 type nodes, the Set 1, a None row 2 (record, None) and a Some row 3 (record, Some, Occurrence):
//   4 + 1 + 2 + 6 × 3 = 25. opened is Set({left {address Option(Occurrence)}, value Occurrence}): 6
//   type nodes, 5 payload nodes per expanded row (record, left record, Some, Occurrence, value):
//   6 + 1 + 30 = 37. parts is Set({owner Ref, position Number}): 4 + 1 + 6 × 3 = 23. owners is
//   Set({ref Ref}): 3 + 1 + 2 × 2 = 8. Only opened's 37 draw on the shared allowance of expand, join
//   and summarize; there are no join or summary nodes. Inside formed each row's record constructor
//   adds its 3 type nodes, itself and its field's payload: 8 constructed nodes after None, 10 after
//   Some (an earlier draft of this note left the record out and expected no shared nodes at all; the
//   witness run corrected both readings of the brief, not the brief).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ar, bs, clean, hex, int, sha, tx, unhex } from "./hand.ts";
import { decl, opd, program, X, I_ } from "./policy-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { emptyContext, handRoot, retain, valueOf, evaluationOf, expectedSpec, type RetainInputs, type Retained } from "./retain-fixture.ts";
import { verifyClaim, type Verified } from "./reproduce-fixture.ts";
import type { Claim, Recipient } from "./question-fixture.ts";
import { encodeObservation, projectResult, resultBytes } from "../src/result.ts";
import { basisBytes } from "../src/basis.ts";
import { replayItemBytes } from "../src/replay.ts";
import { replayRecordEvaluation, replayRecordReplay, replayRecordRoot } from "../src/retain.ts";
import { rootBindingBytes } from "../src/root.ts";
import type { Value } from "../src/value.ts";

export { ar, bs, clean, hex, int, sha, tx, unhex, valueOf, emptyContext };

// ---------------------------------------------------------------------------------------------
// The two Refs of discovery §8

export const F_REF = "21062aaee092a24b81ec054a41d2819704810201e0ed72af0cd34f602555cbe5";
export const A_REF = "6f42211d68b5711fbcf8baf97047eae2af0f1addc6fc2bca647b89c26cbe7a65";
export const U = (1n << 64n) + 1n;

// ---------------------------------------------------------------------------------------------
// Addresses (§38)

export const NUMBER_T = "01";
export const REF_T = "06";
export const OCC_T = "09";
export const ASKED_T = ar("0d", ar("0e", ar(ar(tx("position"), NUMBER_T), ar(tx("ref"), REF_T))));
export const REFS_T = ar("0d", ar("0e", ar(ar(tx("ref"), REF_T))));
export const PLACES_T = ar("0d", ar("0e", ar(ar(tx("owner"), REF_T), ar(tx("position"), NUMBER_T))));
export const row = X.row;
export const f1 = (n: string) => X.field(row, n);
export const f2 = (a: string, b: string) => X.field(X.field(row, a), b);
export const OCCURRENCE = (e: string, f: string) => X.bin("occurrence", e, f);
/** A Number literal n/d, reduced by the caller. */
export const numLit = (n: bigint | number, d: bigint | number = 1) => X.literal(NUMBER_T, ar(int(n), int(d)));
export const expand = (a: string, e: string) => ar(tx("expand"), a, e);

export interface AddressesOptions {
  readonly formed?: string;
  readonly opened?: string;
  readonly parts?: string;
  readonly owners?: string;
  readonly after?: readonly string[];
  readonly params?: readonly string[];
  readonly outputs?: readonly string[];
}
export const FORMED_E = (e = f1("ref"), f = f1("position")) => X.record(["address", OCCURRENCE(e, f)]);
export const PARTS_E = (owner = "ref", position = "position") => X.record(["owner", f2("value", owner)], ["position", f2("value", position)]);
export const PARAMS = [decl.param("asked", "relation", ASKED_T)];
export const FORMED = (o: AddressesOptions = {}) => decl.ins("formed", I_.project(opd("asked"), o.formed ?? FORMED_E()));
export const OPENED = (o: AddressesOptions = {}) => decl.ins("opened", o.opened ?? expand(opd("formed", "rows"), f1("address")));
export const PARTS = (o: AddressesOptions = {}) => decl.ins("parts", I_.project(opd("opened", "rows"), o.parts ?? PARTS_E()));
export const OWNERS = (o: AddressesOptions = {}) => decl.ins("owners", I_.project(opd("parts", "rows"), o.owners ?? X.record(["ref", f1("owner")])));
export const OUTPUTS = [decl.out("refs", REFS_T, opd("owners", "rows")), decl.out("places", PLACES_T, opd("parts", "rows"))];
export function addresses(o: AddressesOptions = {}): string {
  return clean(program({
    params: o.params ?? PARAMS, imports: [],
    instructions: [FORMED(o), OPENED(o), PARTS(o), OWNERS(o), ...(o.after ?? [])], outputs: o.outputs ?? OUTPUTS,
  }));
}
export const ADDRESSES = addresses();
export const ADDRESSES_PIN = [467, "75baceab6f8e757193a31df6b601547c01e3994356b9d35beb535e1d2edbef4b"] as const;
export const ADDRESSES_FILE = readFileSync(new URL("../../vectors/alg2/addresses.cbor", import.meta.url)).toString("hex");

// ---------------------------------------------------------------------------------------------
// Proposals and masks

/** An exact rational n/d, d positive and reduced. */
export interface Rat { readonly n: bigint; readonly d: bigint }
export const rat = (n: bigint | number, d: bigint | number = 1): Rat => ({ n: BigInt(n), d: BigInt(d) });
export type Proposal = readonly [position: Rat, ref: string];
/** §38's table in bit order. */
export const PROPOSALS: readonly Proposal[] = [
  [rat(-1), A_REF],
  [rat(0), F_REF],
  [rat(0), A_REF],
  [rat(1), A_REF],
  [rat(3, 2), A_REF],
  [rat(3), A_REF],
  [rat(4), A_REF],
  [rat(U), A_REF],
];
export const askedAt = (mask: number): Proposal[] => PROPOSALS.filter((_, i) => (mask & (1 << i)) !== 0);
export const MASKS: readonly number[] = Array.from({ length: 256 }, (_, i) => i);

// The hand model's own orders.
export const refOrder = (a: string, b: string) => Buffer.compare(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
export const ratOrder = (a: Rat, b: Rat) => {
  const x = a.n * b.d;
  const y = b.n * a.d;
  return x < y ? -1 : x > y ? 1 : 0;
};
const proposalOrder = (a: Proposal, b: Proposal) => ratOrder(a[0], b[0]) || refOrder(a[1], b[1]);
/** An Occurrence by hand: (ref, integer position). */
export type Occ = readonly [ref: string, position: bigint];
export const occOrder = (a: Occ, b: Occ) => refOrder(a[0], b[0]) || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0);
/** 01 §3: Some((r,n)) exactly for a nonnegative integer. */
export const formOcc = ([position, ref]: Proposal): Occ | null => (position.d === 1n && position.n >= 0n ? [ref, position.n] : null);

const numHex = (r: Rat) => ar(int(r.n), int(r.d));
/** One supplied asked relation, its rows in typed order. */
export function askedHex(rows: readonly Proposal[]): string {
  const sorted = [...rows].sort(proposalOrder);
  assert.deepEqual(sorted, rows, "the table order is the typed order");
  return ar(ASKED_T, ar(...rows.map(([p, r]) => ar(numHex(p), bs(r)))));
}
export const occHex = ([r, n]: Occ) => ar(bs(r), int(n));

// ---------------------------------------------------------------------------------------------
// The hand model of one run

export interface FormedRow { readonly address: Occ | null; readonly producers: number[] }
export interface AddressesModel {
  readonly asked: Proposal[];
  /** formed.rows in result order, each with its ascending asked producers. */
  readonly formed: FormedRow[];
  /** opened.rows in order: the formed position each came from. */
  readonly opened: number[];
  /** parts.rows: {owner, position}, the opened position behind each. */
  readonly parts: { readonly owner: string; readonly position: bigint; readonly opened: number }[];
  /** owners.rows: each Ref with its ascending parts contributors. */
  readonly owners: { readonly ref: string; readonly contributors: number[] }[];
  /** §38's position octets of this run. */
  readonly positions: number[];
}
export function addressesModel(mask: number, asked: Proposal[] = askedAt(mask)): AddressesModel {
  const formed: FormedRow[] = [];
  asked.forEach((p, i) => {
    const address = formOcc(p);
    const prior = formed.find((x) => (x.address === null ? address === null : address !== null && occOrder(x.address, address) === 0));
    if (prior !== undefined) prior.producers.push(i);
    else formed.push({ address, producers: [i] });
  });
  formed.sort((x, y) => (x.address === null ? (y.address === null ? 0 : -1) : y.address === null ? 1 : occOrder(x.address, y.address)));
  const opened = formed.flatMap((x, j) => (x.address === null ? [] : [j]));
  const parts = opened.map((j, k) => ({ owner: formed[j]!.address![0], position: formed[j]!.address![1], opened: k }));
  // One opened row per Some and distinct addresses: parts is one-to-one and already ordered.
  for (let i = 1; i < parts.length; i += 1) {
    assert.equal(refOrder(parts[i - 1]!.owner, parts[i]!.owner) || (parts[i - 1]!.position < parts[i]!.position ? -1 : 1), -1);
  }
  const owners: { ref: string; contributors: number[] }[] = [];
  parts.forEach((p, k) => {
    const prior = owners.find((o) => o.ref === p.owner);
    if (prior !== undefined) prior.contributors.push(k);
    else owners.push({ ref: p.owner, contributors: [k] });
  });
  owners.sort((x, y) => refOrder(x.ref, y.ref));
  const none = formed.find((x) => x.address === null);
  const positions = none === undefined ? [0] : [none.producers.length, ...none.producers];
  positions.push(owners.length);
  for (const o of owners) {
    positions.push(o.contributors.length);
    for (const k of o.contributors) {
      const op = parts[k]!.opened;
      const fj = opened[op]!;
      // One producer behind each Some here: the addresses of a run are distinct.
      positions.push(k, op, fj, formed[fj]!.producers[0]!);
      assert.equal(formed[fj]!.producers.length, 1);
    }
  }
  return { asked, formed, opened, parts, owners, positions };
}

/** The hand pairs of the two outputs. */
export const refsOutHex = (m: AddressesModel) => ar(REFS_T, ar(...m.owners.map((o) => ar(bs(o.ref)))));
export const placesOutHex = (m: AddressesModel) => ar(PLACES_T, ar(...m.parts.map((p) => ar(bs(p.owner), ar(int(p.position), "01")))));

// ---------------------------------------------------------------------------------------------
// Running, retaining and verifying

export interface AddressesRun {
  readonly mask?: number;
  readonly asked?: readonly Proposal[];
  readonly program?: string;
  readonly withoutAsked?: boolean;
  readonly answers?: readonly string[];
  readonly candidates?: readonly string[];
  readonly level?: "answer" | "candidates" | "basis" | "replay";
}
export const argsOf = (o: AddressesRun = {}): [string, Value][] =>
  o.withoutAsked ? [] : [["asked", valueOf(askedHex([...(o.asked ?? askedAt(o.mask ?? 255))]))]];
/** A table that fails the test if any route is touched: Addresses has no slots. */
export function addressesInputs(o: AddressesRun = {}): RetainInputs {
  const program = o.program ?? ADDRESSES;
  return {
    selection: () => selectionOf(program, []),
    args: () => argsOf(o),
    answers: o.answers ?? ["refs"],
    candidates: o.candidates ?? ["places"],
    table: () => [],
    assignments: [],
  };
}
export const addressesRun = (o: AddressesRun = {}): Retained => retain(addressesInputs(o));

/** The six items of one retained success, hex. */
export interface Items6 { answer: string; candidates: string; invocation: string; evaluation: string; basis: string; replay: string }
export function itemsOf(p: Retained): Items6 {
  const r = p.r;
  assert.ok(r.outcome.ok, `a success, not ${r.outcome.ok ? "" : `${r.outcome.reason} ${JSON.stringify(r.outcome.site)}`}`);
  const local = encodeObservation(r.outcome.observation);
  return {
    answer: hex(resultBytes(projectResult(local))), candidates: hex(resultBytes(local)),
    invocation: hex(rootBindingBytes(replayRecordRoot(r.record!))), evaluation: hex(replayItemBytes(replayRecordEvaluation(r.record!))),
    basis: hex(basisBytes(r.basis!)), replay: hex(replayItemBytes(replayRecordReplay(r.record!))),
  };
}
export const claimOfItems = (x: Items6): Claim => ({ replay: x.replay, evaluation: x.evaluation, basis: x.basis, invocation: x.invocation });

/** The root invocation by the hand root encoder: one argument, refs (output 0), places (1), no slots. */
export const handInvocation = (o: AddressesRun = {}) => handRoot({
  program: o.program ?? ADDRESSES, args: argsOf(o).map(([, v]) => v), outputs: [0], candidates: [1], at: null, columns: [], slots: [],
});
/** The evaluation by hand: no revisions, the empty context, no requests and no authentications. */
export const handEvaluation = (invocation: string) => evaluationOf(expectedSpec({ invocation: sha(invocation), revisions: [], uses: [] }));
export const handReplay = (evaluation: string, basis: string) =>
  ar(tx("rhizomatic.replay"), "02", tx("preview.1"), bs(sha(evaluation)), bs(sha(basis)));

/** Offline verification: no roster, no body and no answer may be asked for. */
export function verifyAddresses(claim: Claim, o: AddressesRun = {}, recipient?: Recipient): Verified {
  const r: Recipient = recipient ?? { ...addressesInputs(o), ...(o.level === undefined ? {} : { level: o.level }) };
  const v = verifyClaim(claim, r, {
    rosters: () => { throw new Error("a roster was asked for"); },
    bodies: () => { throw new Error("a body was asked for"); },
    held: () => { throw new Error("an answer was asked for"); },
  });
  assert.deepEqual(v.log, [], "no store callback ran");
  return v;
}

/** Concatenate without framing: [octets, distinct, SHA-256]. */
export function column(items: readonly string[]): readonly [number, number, string] {
  const all = items.map(clean).join("");
  return [unhex(all).length, new Set(items.map(clean)).size, sha(all)];
}
export const sized = (h: string) => [unhex(h).length, sha(h)] as const;
