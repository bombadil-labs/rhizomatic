// Inputs and independent expectations for slice 4.25 (docs/alg2/4-25-reuse-evidence.md).
//
// The sender's trusted inputs. The six successes of files §7 come from genuine runs through the
// public entry runReplay (./retain-fixture.ts closes every route and the decision function when the
// run ends), on the stipulated holdings of discovery §9 under replay §§52–55:
// - Ready: replay §52's original case (./ready-fixture.ts readyInputs).
// - Wide: Split of §53 selecting wide, designating wideReports and wideKeys, the restriction of left
//   kept (it stays idle, so the Basis carries [] at position 8; files §7).
// - Split: §53's main case.
// - Survey: §55's original selection (./survey-fixture.ts surveyInputs).
// - Local: §55 with detail restricted to L ([[1],0,[[0]]]).
// - Later: §55 at revision 08 on both stores, no restriction.
// Nothing here reads the six committed files at module load or later: ./reuse-generate.ts runs
// this module with those paths blocked (./reuse-guard.ts). The parent test alone reads them.
//
// The expectations, each written from the vectors before any export ran (derivations recorded for
// the later Rust export, which follows files §7 as written):
// - FILES: files §7's tables (appearances, members, member and file octets, file digest, table
//   entries, probe-only entries, strict entries, row bodies, uses, first strict deliveries,
//   appearance octets) and the literal position streams.
// - ITEMS: the six item digests of each case from replay §52 (Ready), §53 (Split), §55 (Survey and
//   Local, "Narrow one child at a time") and files §7 (Wide and Later).
// - The walk of each file by hand (hopsOf): the four items at their published digests; the programs
//   at their pins (Ready f7637cf7…, Split 0a1a2bff…, Survey 2a0e8d40…, Census 665138f7…) in visit
//   order (root, then Ready for Split, or Census then Ready for Survey); then for each entry of the
//   hand model's table (./ready-fixture.ts readyModel and splitModel, ./survey-fixture.ts
//   surveyModel, which order entries by component name, index Text and encoded key pair) the Ref of
//   J's observation and of K's receipt built by rows-fixture's stipulated from q and the response
//   (null where §52 reports R unavailable at f), then for a strict entry the body of each response
//   row: for all, the held letters in Ref order; for pointers(t), t once per pointer of t held there.
// - The recipient's observation pins (pinsAt): the same stipulated observation for every all and
//   pointers question of both stores at a revision. They are T's independent choice for these
//   holdings, never read from a delivery.

import { readFileSync } from "node:fs";
import { exportReplay, ExportWork, type DisclosurePolicy, type MemberDisclosure } from "../src/export.ts";
import type { ReplayRecord } from "../src/retain.ts";
import type { RootColumn } from "../src/root.ts";
import { encodeRequest, makeRequest } from "../src/request.ts";
import type { Restriction } from "../src/program.ts";
import type { Value } from "../src/value.ts";
import { hex, J, K, sha, unhex } from "./hand.ts";
import { pointersOf, W, type Letter } from "./inside-fixture.ts";
import { retain, valueOf, type Retained, type RetainInputs } from "./retain-fixture.ts";
import { stipulated } from "./rows-fixture.ts";
import { LEFT_ONLY, readyInputs, readyModel, splitInputs, splitModel, wantedHex } from "./ready-fixture.ts";
import { DETAIL_L, surveyInputs, surveyModel } from "./survey-fixture.ts";
import { allResp, askHex, columnMeta, heldInOrder, holdAt, LETTERS, pointersResp, qAll, qPtr, unavailableAt } from "./census-fixture.ts";

export type Case = "ready" | "wide" | "split" | "survey" | "local" | "later";
export const CASES: readonly Case[] = ["ready", "wide", "split", "survey", "local", "later"];

// ---------------------------------------------------------------------------------------------
// The six senders

const WIDE = { selected: ["wide"], designated: ["wideReports", "wideKeys"] } as const;
export function senderInputs(x: Case): RetainInputs {
  switch (x) {
    case "ready": return readyInputs();
    case "wide": return splitInputs(WIDE);
    case "split": return splitInputs();
    case "survey": return surveyInputs();
    case "local": return surveyInputs({ restrictions: [DETAIL_L] });
    default: return surveyInputs({ rev: "08" });
  }
}
/** One genuine success; its routes and decisions are closed when this returns. */
export function succeed(x: Case | RetainInputs): Retained & { readonly record: ReplayRecord } {
  const p = retain(typeof x === "string" ? senderInputs(x) : x);
  if (p.r.record === null) throw new Error("the run refused");
  return { ...p, record: p.r.record };
}
/** A policy that records every disclosure and grants only what `grant` allows (all by default). */
export function policyOf(grant: (m: MemberDisclosure) => boolean = () => true): { readonly policy: DisclosurePolicy; readonly asked: MemberDisclosure[] } {
  const asked: MemberDisclosure[] = [];
  return { asked, policy: (m) => { asked.push(m); return grant(m); } };
}
export function exportWith(record: ReplayRecord, grant?: (m: MemberDisclosure) => boolean) {
  const p = policyOf(grant);
  const meter = new ExportWork();
  const r = exportReplay(record, p.policy, meter);
  return { r, asked: p.asked, meter };
}

// ---------------------------------------------------------------------------------------------
// files §7 and replay §§52–55, as written

export interface FileRow {
  readonly path: string;
  readonly appearances: number; readonly members: number; readonly memberOctets: number; readonly octets: number; readonly digest: string;
  readonly entries: number; readonly probeOnly: readonly number[]; readonly strictEntries: number; readonly rowBodies: string;
  readonly positions: readonly number[];
  readonly uses: number; readonly deliveries: readonly number[]; readonly appearanceOctets: number;
}
const stream = (s: string) => s.trim().split(/\s+/).map(Number);
export const FILES: Record<Case, FileRow> = {
  ready: { path: "files/ready-04.cbor", appearances: 15, members: 14, memberOctets: 6_690, octets: 6_754,
    digest: "021f41a208cca620fa78554d81ff49c1abb42451ab064ae88ba752fca0643af6", entries: 4, probeOnly: [1, 3], strictEntries: 2, rowBodies: "aa",
    positions: stream("0 11 12 13 1 2 7 10 10 3 8 4 9 5 6"), uses: 6, deliveries: [0, 2], appearanceOctets: 6_826 },
  wide: { path: "files/split-wide.cbor", appearances: 16, members: 15, memberOctets: 7_614, octets: 7_681,
    digest: "1d0df79ee0f3bd9269215b779705f59800005a68f645cc999d98c9cfdf77c76c", entries: 4, probeOnly: [1, 3], strictEntries: 2, rowBodies: "aa",
    positions: stream("0 12 13 14 2 1 3 8 11 11 4 9 5 10 6 7"), uses: 6, deliveries: [0, 2], appearanceOctets: 7_750 },
  split: { path: "files/split.cbor", appearances: 17, members: 16, memberOctets: 8_525, octets: 8_594,
    digest: "c5377e9fef20e8398424c11fa8375102c3dc58066a2c705d8a0b6e1015f8400d", entries: 4, probeOnly: [3], strictEntries: 3, rowBodies: "aaf",
    positions: stream("0 13 14 15 2 1 3 9 12 12 4 10 7 5 11 6 8"), uses: 10, deliveries: [0, 2, 1], appearanceOctets: 8_661 },
  survey: { path: "files/survey-04.cbor", appearances: 41, members: 36, memberOctets: 20_282, octets: 20_399,
    digest: "d3856bd74bd0f3cdcc354cccf77c65d7fa73af7440f35915b076717e1c5bfe43", entries: 12, probeOnly: [3, 9], strictEntries: 10, rowBodies: "afhaahgjgj",
    positions: stream("0 33 34 35 2 1 3 4 20 32 19 16 6 23 7 24 32 32 8 25 9 26 10 27 16 5 21 17 18 11 28 17 12 29 13 22 14 30 18 15 31"),
    uses: 22, deliveries: [0, 6, 1, 7, 2, 8, 4, 10, 5, 11], appearanceOctets: 20_898 },
  local: { path: "files/survey-local.cbor", appearances: 30, members: 26, memberOctets: 13_908, octets: 14_000,
    digest: "11bbe5a75de202f0a0491f7fe75d8d718825dd1f97ddddee43fee50e27e776cb", entries: 7, probeOnly: [], strictEntries: 7, rowBodies: "afhaafhgj",
    positions: stream("0 23 24 25 2 1 3 4 15 22 14 11 6 17 7 18 22 22 8 19 14 9 20 10 21 11 5 16 12 13"),
    uses: 14, deliveries: [0, 6, 1, 2, 3, 4, 5], appearanceOctets: 14_384 },
  later: { path: "files/survey-08.cbor", appearances: 45, members: 36, memberOctets: 20_947, octets: 21_064,
    digest: "67cfdae19cd1d517e18a7e348820d228828315171fd858328eea644f3e0d4815", entries: 12, probeOnly: [], strictEntries: 12, rowBodies: "afhaafhgajgaaj",
    positions: stream("0 33 34 35 2 1 3 4 20 32 19 16 6 22 7 23 32 32 8 24 19 9 25 10 26 16 5 21 17 32 18 11 27 17 12 28 32 32 13 29 14 30 18 15 31"),
    uses: 24, deliveries: [0, 6, 1, 7, 2, 8, 3, 9, 4, 10, 5, 11], appearanceOctets: 22_061 },
};
/** The committed file of each case, read only by a parent test for the byte comparison. */
export const committed = (x: Case): Uint8Array => new Uint8Array(readFileSync(new URL(`../../vectors/alg2/${FILES[x].path}`, import.meta.url)));

/** Item digests and lengths: [Answer, Candidates, Invocation, Evaluation, Basis, Replay]. */
export const ITEMS: Record<Case, readonly (readonly [number, string])[]> = {
  ready: [[336, "7fe6678810dfcf8d7304219e53867fd238be8b8fbba57019fe1c6ccbcc78287e"], [720, "3cc816644b49003cf22417a9f7801d0eb512f42d524a3be1486de8d83f74460c"],
    [196, "a504f9c7f8174ba3dd1132ad79b9f0e56a56d045d59a51aff8f1d284c541332c"], [2_086, "8380930a8a53f08c1bccf06a60b7d8b32ee2305af96e368122b6288cbe55ac5b"],
    [1_629, "26a658641eea699fd06c0af5b57ef799afaee206949fb2876ab1dba34fdc3988"], [98, "e54498b31156fa251107e948c21cd5e7f0fb6eb3c166d8ca5a441aae84ac9ae3"]],
  wide: [[335, "2df229dd5d1ff609936193efd70946f3450c3ab69c20410c4579a3886239894b"], [723, "c3e5c1069b80be22c27e5a05e2cb3afe44247ea13cb82d79f01d03c859caa645"],
    [203, "045d36685cc16e84ce391fa09a00bf4cb8e29e5f7d2fc6a0a1eb758dec58cdec"], [2_086, "edc8e205daecf8662494647fcdcd561773ce648269bca296fec8b3bc1c72279a"],
    [1_632, "d146b8c586993faa4d808b1a4dc58fb8ca3ab65a424c42145a3d7bafca0f30da"], [98, "ed5b7dfc4dae817f66de2b8d1ce99f7fd12c7cb7a40ce8e25d1aa588085c979d"]],
  split: [[721, "7bb6fa18d5ddab369d820cd62a4bb1e1539234b55162a0f2d7b411bf2be59ba2"], [1_400, "52e8c8095016e472343e29d21c561bd26975baeb2a67991a42ecc8dbab2c364a"],
    [206, "0c83a3ccffbde04ba36671c6d713c09832d1dfc618ccaf956c29a92e3e7639bc"], [2_086, "0116d6cc3074bede23877ef1d7f8561164f50430e5407d27009dfa8a24be95c9"],
    [2_450, "efd731aaca3fdfccfd9da28fcc47a141ec534c377ed36f35862ea1ac595d7f70"], [98, "17d0e9f13f99845705f433b41ff6c57fedab4957b1455e20c755b1252dd79b30"]],
  survey: [[686, "a51ebfebf1face5154cd3bcdf80d023cc936b9ca84d29423494b8bffa85dae4d"], [2_400, "43a0791d48f22b1ad4a275bb978b1b50d0d4fe6e7cc2111bc7c6ce7c4753d2af"],
    [124, "f297c181b88901626f4f3876b5c51e8b96955cd20f5ed63d2e083e6dee623607"], [5_997, "9ff450768c841cbd1e1bb33ff8ac6c4fc60d939d1987827f60b52a8a1f4ee34d"],
    [5_337, "d2be05faec74853c805bb2ff7906c4e909fd178b3b78f564fae9c887fb4627b9"], [98, "b7d791929a24d05a146e217a33409b363c36d79a6e229526790517612f99e626"]],
  local: [[544, "de8e42eb0e50b1a0e426110d840abead85860cb88b125f704a9826485fefe9e9"], [1_985, "008e9f5acd9b8b9d03d85ea2bd47e234d69d105187fc5dda6abc7c0d795dd61d"],
    [131, "b14c29ea7a1d887f545731c73438b380458a6ba445f67b7919157f813594dbc6"], [3_496, "ea9679d5bec7e7092cc9c736c1d41245a5f2d10dd5ab472159535425c93a8c8e"],
    [4_049, "551845a870bff9592c42d4a7894d018205f8a8336802dff2d111ff31952e1c6a"], [98, "58334aeb407dae2c318e6eb13ab70a86dad55edd3342ec50626f27586439d086"]],
  later: [[778, "d57e827f9b0e9c57480286b745bf11ac0aede36670b9e096f6a033df4a044533"], [2_524, "a2aab875404525096589210c110b30640bf6db234f7a868a3e28ec0dc651df0e"],
    [124, "f297c181b88901626f4f3876b5c51e8b96955cd20f5ed63d2e083e6dee623607"], [5_997, "baba5043250896dc8f8264af5917bec05dbd8cd1f7e38ad7ef22fe81d505c63d"],
    [5_969, "7a13d30a6496b8240647dbb7f86f51a28cda2880e4b99d25da4d80b4290fe794"], [98, "2d3e0fbf4b928a5874543a734f2616eb7dabe4d2ccbe3f7c9c459cfb965dab3a"]],
};
export const replayOf = (x: Case): string => ITEMS[x][5]![1];

/** files §7, the negative control: Wide's Basis with the idle restriction copied in, and its Replay and file. */
export const WIDE_EDITED = {
  offset: 169, from: "80", to: "8183810100818100", basis: [1_639, "a9d800fc9370e678c135ec877e6cd634dbca8af5e77638dcc7a6e941d368f075"] as const,
  replay: "5ecdee6929dd397c5d65d186b02a7e5bd11e8ce071d923801a3e6bf58415a243", file: [7_688, "5de7e82a0d2ac06d1d79a3775a9a5ce4555db545b679621d122f6b88235fd669"] as const,
} as const;

/** files §7, "A new invocation": the supplement and its 08 counterpart. */
export const SUPPLEMENT = {
  q04: [93, "e202c6458029dac73f653266f5960eceab9dd90f1379398eac810a0229a69b5e"] as const,
  observation04: [282, "e047d6b1671b8bc707fc09204b9f258c6753382c852027bc4f4787831cbbb86d"] as const,
  response: [196, "aabde2d0e02601307075743667fda1b05faae6e330131abb8cba6ca0e7f702c0"] as const,
  pair: 168,
  q08: [93, "486ba3bddade8aa3f87def06234a3de34868792a0b14747260db34042037daa9"] as const,
  observation08: [282, "679a795dae2df276e6f20efb9d89e08b7391a758a12abbac595d9708e04a03e6"] as const,
} as const;

/** The program pins of replay §§52–55. */
export const PIN = {
  ready: "f7637cf777291e091094ca46cc72c2e5df08294ac762fbce6433f79eed49c0e2",
  split: "0a1a2bff452c48c6fa63fa939ad101ed734f9d7a36302e00c7b1e1dd871a378a",
  census: "665138f7647d731e9b2fe80fea1e44ca59379012f13f5449b54df3b341eb4023",
  survey: "2a0e8d400c3844c99354f4afddbe4c3ae76a1e154cd15c19c04ddc4c92a23322",
} as const;
/** Replay §§52, 53 and 55. At 08 all five keys get both probes and both deliveries. */
export const USE_SEQUENCES: Record<Case, string> = {
  ready: "0 2 1 3 0 2", wide: "0 2 1 3 0 2", split: "0 2 1 3 0 2 0 1 0 1",
  survey: "0 6 0 6 1 7 2 8 3 9 4 10 5 11 1 7 2 8 4 10 5 11", local: "0 6 0 6 1 2 3 4 5 1 2 3 4 5",
  later: "0 6 0 6 1 7 2 8 3 9 4 10 5 11 1 7 2 8 3 9 4 10 5 11",
};
/** replay §55: the two call items of Survey and of Local. */
export const CALLS = {
  survey: ["c2a81f0524f7ed632fdd3855ff9ee3534e252c4bb769f3fd57dfd37b43e964ac", "1e19588300200d92bdf5c26a5e29e0a705566aa8bdaac8e0050634b8b2a75119"],
  local: ["8ed3084f0fd90ebe81326719a7ef0bb90e9ff39a2f39b997c8f484b0ab16f3f1", "9ae82ef568d36831c68ce6e8e9422daca4c6f56b85e60feee88098c461b2ba22"],
} as const;

// ---------------------------------------------------------------------------------------------
// The walk by hand

export const revOfCase = (x: Case) => (x === "later" ? "08" : "04");
/** One hand table entry, common to the Ready and Survey models. */
export interface HandEntry {
  readonly comp: "L" | "R"; readonly index: "all" | "pointers"; readonly key: Letter | null;
  readonly q: string; readonly resp: string; readonly unavailable: boolean; readonly strict: boolean;
}
export function handTable(x: Case): HandEntry[] {
  const lift = (es: readonly { comp: "L" | "R"; key: Letter; q: string; resp: string; unavailable: boolean; strict: boolean }[]) =>
    es.map((e) => ({ ...e, index: "pointers" as const }));
  switch (x) {
    case "ready": return lift(readyModel().table);
    case "wide": return lift(splitModel(WIDE).table);
    case "split": return lift(splitModel().table);
    case "survey": return surveyModel().table;
    case "local": return surveyModel({ restrictions: [DETAIL_L] }).table;
    default: return surveyModel({ rev: "08" }).table;
  }
}
/** The supporting letter of each row of an entry's response, in typed row order. */
export function rowLetters(x: Case, e: HandEntry): Letter[] {
  const h = holdAt(revOfCase(x))[e.comp];
  return e.index === "all" ? heldInOrder(h) : pointersOf(W, h, e.key!).map(() => e.key!);
}
const evidence = (e: HandEntry) => stipulated(e.q, e.unavailable ? null : e.resp);
const PROGRAMS: Record<Case, readonly string[]> = {
  ready: [PIN.ready], wide: [PIN.split, PIN.ready], split: [PIN.split, PIN.ready],
  survey: [PIN.survey, PIN.census, PIN.ready], local: [PIN.survey, PIN.census, PIN.ready], later: [PIN.survey, PIN.census, PIN.ready],
};
/** The SHA-256 of the member at each appearance of files §6's walk, by hand. */
export function hopsOf(x: Case): string[] {
  const [, , invocation, evaluation, basis, replay] = ITEMS[x].map((i) => i[1]);
  const out = [replay!, evaluation!, basis!, invocation!, ...PROGRAMS[x]];
  for (const e of handTable(x)) {
    const ev = evidence(e);
    out.push(sha(ev.o), sha(ev.z));
    if (e.strict) out.push(...rowLetters(x, e).map((t) => sha(W.body[t]!)));
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// The recipient's own choices (T)

/** T's columns at a revision: the L and R names, sources, boundary 01 and trust coordinates of the holdings. */
export const columnsAt = (rev: string): RootColumn[] => columnMeta(rev).map((c) => ({
  name: c.name, source: c.source, revision: c.revision, boundary: c.boundary, cutoffs: [], generation: 2, profile: "preview.1", trust: c.trust,
}));
/** T's observation pins at a revision as [name, q hex, observation Ref hex] rows, from the stipulated holdings. */
export function pinsAt(rev: string): Uint8Array {
  const rows: [string, string, string][] = [];
  const unav = unavailableAt(rev);
  for (const [name, h] of Object.entries(holdAt(rev)) as ["L" | "R", ReturnType<typeof holdAt>["L"]][]) {
    const all = unav.some(([c, k]) => c === name && k === "all");
    rows.push([name, qAll(h), stipulated(qAll(h), all ? null : allResp(h)).pin]);
    for (const t of LETTERS) {
      const out = unav.some(([c, k]) => c === name && k === t);
      rows.push([name, qPtr(h, t), stipulated(qPtr(h, t), out ? null : pointersResp(h, t)).pin]);
    }
  }
  return new Uint8Array(Buffer.from(JSON.stringify(rows), "utf8"));
}
/** T's exact q for a component at a revision (key pair as the store sees it). */
export const qOf = (rev: string, comp: "L" | "R", t: Letter | "all") => (t === "all" ? qAll(holdAt(rev)[comp]) : qPtr(holdAt(rev)[comp], t));

/** The recipient's statement of each claim it will check: its own question and expected Replay digest. */
export interface ClaimChoice {
  readonly replay: Uint8Array;
  /** Root pin first, then the import pins T accepts. */
  readonly pins: readonly Uint8Array[];
  readonly args: readonly (readonly [string, Value])[];
  readonly answers: readonly string[];
  readonly candidates: readonly string[];
  readonly batch: boolean;
  readonly restrictions: readonly Restriction[];
  readonly columns: readonly RootColumn[];
  readonly assignments: readonly (readonly [string, readonly number[]])[];
  readonly pinTable: Uint8Array;
  /** T's coverage issuer and observer. */
  readonly issuer: Uint8Array;
  readonly observer: Uint8Array;
}
const SURVEY_CANDIDATES = ["catalog", "availability", "headers", "reports", "eligible"];
export function choiceOf(x: Exclude<Case, "local">): ClaimChoice;
export function choiceOf(x: Case): ClaimChoice;
export function choiceOf(x: Case): ClaimChoice {
  const rev = revOfCase(x);
  const common = { replay: unhex(replayOf(x)), columns: columnsAt(rev), assignments: [["u", [0, 1]]] as const, pinTable: pinsAt(rev), issuer: unhex(K), observer: unhex(J) };
  const wanted = (): [string, Value][] => [["wanted", valueOf(wantedHex(["a", "f"]))]];
  switch (x) {
    case "ready":
      return { ...common, pins: [unhex(PIN.ready)], args: wanted(), answers: ["found"], candidates: ["reports", "eligible"], batch: false, restrictions: [] };
    case "wide":
      return { ...common, pins: [unhex(PIN.split), unhex(PIN.ready)], args: wanted(), answers: ["wide"], candidates: ["wideKeys", "wideReports"], batch: false, restrictions: [LEFT_ONLY] };
    case "split":
      return { ...common, pins: [unhex(PIN.split), unhex(PIN.ready)], args: wanted(), answers: ["wide", "local"],
        candidates: ["wideReports", "localReports", "wideKeys", "localKeys"], batch: false, restrictions: [LEFT_ONLY] };
    default:
      return { ...common, pins: [unhex(PIN.survey), unhex(PIN.census), unhex(PIN.ready)], args: [["ask", valueOf(askHex(true))]], answers: ["found"],
        candidates: SURVEY_CANDIDATES, batch: true, restrictions: x === "local" ? [DETAIL_L] : [] };
  }
}
/** T's own encoding of a q, from its columns, an index and a letter. */
export function qBytes(rev: string, comp: "L" | "R", t: Letter | "all"): Uint8Array {
  return unhex(qOf(rev, comp, t));
}
export { encodeRequest, makeRequest, hex, sha, unhex };
