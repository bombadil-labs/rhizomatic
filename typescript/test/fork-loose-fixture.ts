// Inputs and independent expectations for slice 4.27 (docs/alg2/4-27-loose.md), Connect forked to Loose
// at revision 01.
//
// Nothing here reads connect-01.cbor, loose-01.cbor or the two incoming-b files at module load or
// later: ./fork-loose-generate.ts runs this module with those paths blocked. The parent test alone
// reads them, through committed().
//
// Derivations, written before any run (recorded for the isolated Rust export):
// - The questions of Connect at 01 (two tools §3): destination in C; body m,n; proof m,n; I(m),I(n);
//   pointers m,n; incoming at R in E,S; pointers b,e,s each in E,S; I(e),I(s) each in E,S: 21. Loose
//   (observations §8) asks I(b) in E then S before I(e) at 37: 23. Callbacks go in batches (one per
//   read, one per incoming key): every pin, every answer, then each observation and its receipt.
// - The evidence of each question (two tools §1): K's receipt with qualification 1, J's observation
//   of it with token 01, both signed with the public RFC 8032 test keys, over the typed response of a
//   hand model of the holdings C m,n; E e,b,t,r; S s (./connect-fixture.ts answerOf).
// - Table order (14 §2): component name, index Text, then the octets of the key pair. For Connect
//     C body m n 0 1, incoming m n destination 2 3 4, pointers m n 5 6, proof m n 7 8
//     E incoming R e s 9 10 11, pointers b e s 12 13 14; S the same at 15 to 20.
//   b's Ref sorts before e's and s's, so Loose puts I(b) at E 10 and S 17 and shifts what follows.
// - The walk of files §6: Replay, evaluation, Basis, invocation, program, then per entry its
//   observation, its receipt and the body behind each response row. Row bodies per entry: body and
//   proof one each, destination m and n (one pointer each), pointers m and n four each, incoming at R
//   in E b,r,e and in S s, pointers b and e two each in E, pointers s two in S. In all
//   2 + 2 + 2 + 8 + 4 + 4 + 2 = 24 rows of the six bodies n, m, e, b, r, s.
//   By body: m and n 7 rows each (body, destination, four pointers, proof) of 157 octets; b 3 of 107,
//   e 3 of 106, s 3 of 107 and r 1 of 107. 14 × 157 + 3 × 107 + 3 × 106 + 3 × 107 + 107 = 3,265
//   octets with copies; the six distinct bodies 2 × 157 + 106 + 3 × 107 = 741.
//   Appearances 5 + 42 + 24 = 71 and 5 + 46 + 24 = 75; members 5 + 42 + 6 = 53 and 5 + 46 + 6 = 57.
//   Appearance octets: 35,658 − 741 + 3,265 = 38,182 and 38,269 − 741 + 3,265 = 40,793.
// - File positions: members sort by their octets. The four items and the program have fixed places
//   (files §8: Replay 0, program 1, evaluation, Basis and invocation last); the assertions between
//   them are sorted here from the hand bytes. No position is read from a generated file.
// - Framing (16 §1): 28 octets, a two-octet array head (24 to 255 members), then a Bstr head per
//   member of one, two or three octets by its length. Every member here has at least 98 octets, so
//   two octets below 256 and three from there on.
// - A supplement (files §8): the standalone empty response, J's and K's proofs, J's observation, K's
//   receipt and the request: 114 + 167 + 167 + 308 + 269 + 119 = 1,144 octets of members, plus 28 + 1
//   + 2 × 4 + 3 × 2 = 43 of framing: 1,187.
// - The refusal (12 §1): ["rhizomatic.result", 2, "preview.1", "refusal", "incomplete",
//   [["instructions", 37]]], 66 octets.

import { readFileSync } from "node:fs";
import type { Decision } from "../src/program.ts";
import type { RootColumn } from "../src/root.ts";
import { bindOf, answerOf, at, BODIES, CASE, CONNECT, CURATOR_ARG, DEST_ARG, ENTITY_ARG, I, keyOfUse, NAME_OF, qOf, REFS, usesOf, coords, type Use } from "./connect-fixture.ts";
import { fresh, type Evidence } from "./computed-fixture.ts";
import { fileOf } from "./export-fixture.ts";
import { hex, J, K, sha, unhex } from "./hand.ts";
import { DECISIONS, distinct, labFor, LOOSE, looseUses, PIN_CONNECT, PIN_LOOSE, tableOf } from "./loose-fixture.ts";
import type { Call } from "./policy-fixture.ts";
import { value } from "./restrictions-helpers.ts";
import { refusalItem } from "./result-fixture.ts";
import { emptyContext, questionParts, retain, type RetainInputs } from "./retain-fixture.ts";
import type { ClaimChoice } from "./reuse-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import type { Delivery, ForkChoice, Logged, NewRun, SupplementGrant } from "./fork-loose-recipient.ts";

export type Which = "connect" | "loose";
export type Tool = "E" | "S";
export const TOOLS: readonly Tool[] = ["E", "S"];
export const C01 = CASE["01"];
export const usesFor = (w: Which): Use[] => (w === "loose" ? looseUses(C01) : usesOf(C01));

// ---------------------------------------------------------------------------------------------
// files §8 and the vectors it names, as written

export interface Published {
  readonly path: string; readonly octets: number; readonly digest: string; readonly members: number; readonly memberOctets: number;
  readonly appearances: number; readonly appearanceOctets: number; readonly keys: string; readonly positions: string; readonly pins: string;
  readonly deliveries: readonly number[];
  /** Answer, Candidates, Invocation, Evaluation, Basis, Replay. */
  readonly items: readonly (readonly [number, string])[];
  /** n, m, e, b, r, s. */
  readonly bodies: readonly number[];
}
const numbers = (s: string) => s.trim().split(/\s+/).map(Number);
export const FILES: Record<Which, Published> = {
  connect: {
    path: "files/connect-01.cbor", octets: 35_824, digest: "6af7773b68ee52f3d5297948b20f63110ebf36038242ac6db7727ee05359641c", members: 53, memberOctets: 35_658,
    appearances: 71, appearanceOctets: 38_182,
    keys: "364b76628d95e4051adc5e0093f8c72f8639eb2b07db912e6b2ac8b09cbae37c", positions: "a6a129f129bfc669804204a2db8d5e3b2124fb06869b47ff25f602a3405b1120",
    pins: "668b5efc0e584d674a366c35335aaa02f6301f140a94b6facc950f784116f872",
    deliveries: numbers("4 0 1 7 8 2 3 5 6 9 15 12 18 13 19 14 20 10 16 11 17"),
    items: [[131, "5d01987bafab59aa1edbcc3c52d9c39faaba4065b2bda2fec3af399a1934d4aa"], [422, "3bc135da3f374e6173c2d968c24be879b07108c5dd3615d244ec950412fef818"],
      [194, "6bec089ca5870fda40e7b446922bcd7c60d2b507405c2b23703fd1e1a047545a"], [10_642, "e0a6251c621b55fdc4158432b0564822789f8d419e590ae1c3360e93adc10d2c"],
      [6_827, "3101311e6c12da2a21e8784b9e1a9765c12ac9dcd77eebe3fba20caea847950e"], [98, "53135ee1f145174a3b4738f5c2eb38c51e0d26317975b114af860c6cd3f9795a"]],
    bodies: [23, 24, 46, 47, 48, 49],
  },
  loose: {
    path: "files/loose-01.cbor", octets: 38_447, digest: "1732e4a17b7a0c6e9c3fd6e5c7993c9880862edbc64234a74f8027768cb57857", members: 57, memberOctets: 38_269,
    appearances: 75, appearanceOctets: 40_793,
    keys: "486f7756884390b9fe88f3e0481c754f3305ef54d78e2349641a2deb8112daae", positions: "b66f0f2a1dcdec54dd189eb894204a8ccf0836ae93518f12896eb8b7dfcb4300",
    pins: "11845b4924b76de33952caf110241238c046b8f55d0c7af6d4516017ce4d43ef",
    deliveries: numbers("4 0 1 7 8 2 3 5 6 9 16 13 20 14 21 15 22 10 17 11 18 12 19"),
    items: [[131, "bd891b6d247bd1e531a12883fa7fb683bc27b4dfae2fdebee2d7aa31c1510ee9"], [512, "45bb166e600d672457a3981383c10b80a01d9114960590389e0378263828e043"],
      [194, "52ae1ec7459891bce7c0ff5eb039fbe6dbfc57116ad2fbe901ff68fc7b9f684f"], [11_682, "1f8410466ab2e54d11e804481918d7741c42c2257f8012fe40b73ec9488010fc"],
      [7_319, "74f323b845e8a939c6f3d8e9caf06ebaa07b3dc0f55d216f56b5358c7cc71438"], [98, "3a028ba925adf194b84ef6e9fe7527d28abd36082de8c6053302546a26500d1b"]],
    bodies: [25, 26, 50, 51, 52, 53],
  },
};
export const BODY_ORDER = ["n", "m", "e", "b", "r", "s"] as const;
/** The additional inputs: file, request, observation, receipt. The response is common. */
export const EXTRA: Record<Tool, { readonly path: string; readonly file: string; readonly q: string; readonly observation: string; readonly receipt: string }> = {
  E: { path: "files/incoming-b-e.cbor", file: "77641e10a07572d428e847f1ec06a3fa5b2d8fc6e0102ba29d13523f059b06d1", q: "d793e9c8dc93b77e80faec08bf4c8f537643159ccdefae08110cd703d974248f",
    observation: "8eca72572340f9e825e4dea6ac788fcbe2a34625780b8038ed72fa321d7f5456", receipt: "67a61e9a68e5df2ce13a96fe4035bbd68c8504f145200fd9c0b5c11b4d206d86" },
  S: { path: "files/incoming-b-s.cbor", file: "575a91b16bc8efc96b81d8607fe5f574eaff2a7847aacaaa4b104e3fe9cd2737", q: "3ad8037e839ecd45e1739bc7f00655dd8395a6b0ca1ae6568f764ea1fa4a2275",
    observation: "716ad6a1abc23e6905d5437f0cecdeb66b380be544917e0523e97a0ebf8f6d9f", receipt: "02548cfba8e3cc8618a9f7326c0dad027b4320d0f26d3939d60d5d667853a844" },
};
export const EMPTY_RESPONSE = [114, "a102b480c0a226f29e03a4350af35a8be3ff1ed988e098a9b9ea3b3f3082b768"] as const;
/** The refusal of result bytes §6: its hand bytes and published digest. */
export const REFUSAL = refusalItem("incomplete", [["instructions", 37]]);
export const REFUSAL_PUBLISHED = [66, "b40ed8e539204ba5f81b2f6bd4be7b72731ec3ea2ef6c73c4ff99a4e3e69de10"] as const;
/** Connect's and Loose's table positions of the six empty incoming answers they share. */
export const SHARED_EMPTY: Record<Which, readonly number[]> = { connect: [2, 3, 10, 11, 16, 17], loose: [2, 3, 11, 12, 18, 19] };

/** A committed file, read only by a parent test for the byte comparison. */
export const committed = (path: string): Uint8Array => new Uint8Array(readFileSync(new URL(`../../vectors/alg2/${path}`, import.meta.url)));

// ---------------------------------------------------------------------------------------------
// The hand table and walk

export interface HandEntry {
  readonly use: Use;
  readonly comp: "C" | "E" | "S";
  readonly q: string;
  readonly resp: string;
  readonly ev: Evidence;
  /** The letter of the body behind each response row, in typed row order. */
  readonly rows: readonly string[];
}
/** The letters behind the rows of an answer: four pointers per mapping, two per record, otherwise one row per body. */
function rowsOf(u: Use): string[] {
  const { candidates } = answerOf(C01, u.ask);
  if (u.ask.index === "pointers") return candidates.flatMap((y) => Array.from({ length: y === "m" || y === "n" ? 4 : 2 }, () => y));
  // Incoming at R in E: one context (build) and one position (0), so by Ref: b, r, e (two tools §2).
  if (u.site === 27 && u.ask.comp === "E") return ["b", "r", "e"];
  return [...candidates];
}
export const entryOf = (u: Use): HandEntry => {
  const q = qOf(C01, u.ask);
  const { resp } = answerOf(C01, u.ask);
  return { use: u, comp: u.ask.comp, q, resp, ev: fresh(q, resp), rows: rowsOf(u) };
};
const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
/** The request table by hand (14 §2). Keys compare as the hex of their pair octets. */
export function handTable(w: Which): HandEntry[] {
  return distinct(C01, usesFor(w)).map(entryOf).sort((a, b) => {
    const [x, y] = [questionParts(a.q), questionParts(b.q)];
    return order(a.comp, b.comp) || order(x.index, y.index) || order(x.key, y.key);
  });
}
/** The hand table position of a use. */
export const positionIn = (table: readonly HandEntry[], u: Use) => table.findIndex((e) => e.comp === u.ask.comp && e.q === qOf(C01, u.ask));
export const extraUse = (tool: Tool): Use => ({ site: 37, ask: at(tool, I("b")) });

export interface Hop { readonly digest: string; readonly octets: number; readonly reason: string }
/** Every selection of the walk with its reason, in order. */
export function hopsOf(w: Which): Hop[] {
  const [, , invocation, evaluation, basis, replay] = FILES[w].items;
  const item = (x: readonly [number, string], reason: string): Hop => ({ digest: x[1], octets: x[0], reason });
  const body = (b: Uint8Array, reason: string): Hop => ({ digest: sha(b), octets: b.length, reason });
  const program = unhex(w === "loose" ? LOOSE : CONNECT);
  return [
    item(replay!, "replay"), item(evaluation!, "evaluation"), item(basis!, "basis"), item(invocation!, "invocation"), body(program, "program"),
    ...handTable(w).flatMap((e, p) => [
      body(e.ev.o, `observation ${p}`), body(e.ev.z, `receipt ${p}`), ...e.rows.map((y, r) => body(BODIES[y]!, `row ${p}.${r} ${y}`)),
    ]),
  ];
}
/** The file position of each member digest: the assertions in octet order between the fixed places of the items. */
export function places(w: Which): Map<string, number> {
  const [, , invocation, evaluation, basis, replay] = FILES[w].items.map((x) => x[1]);
  const assertions = new Map<string, Uint8Array>();
  for (const e of handTable(w)) for (const b of [e.ev.o, e.ev.z, ...e.rows.map((y) => BODIES[y]!)]) assertions.set(sha(b), b);
  const sorted = [...assertions].sort((a, b) => Buffer.compare(a[1], b[1])).map(([d]) => d);
  return new Map([replay!, w === "loose" ? PIN_LOOSE : PIN_CONNECT, ...sorted, evaluation!, basis!, invocation!].map((d, i) => [d, i] as const));
}
/** Per entry: the positions of its observation, receipt and row bodies. */
export function walkOf(w: Which): { readonly observation: number; readonly receipt: number; readonly rows: readonly number[] }[] {
  const place = places(w);
  const position = (b: Uint8Array) => place.get(sha(b))!;
  return handTable(w).map((e) => ({ observation: position(e.ev.o), receipt: position(e.ev.z), rows: e.rows.map((y) => position(BODIES[y]!)) }));
}
/** The evaluation's authentications by hand: every coverage proof, in octet order. */
export const proofsOf = (w: Which): string[] => handTable(w).flatMap((e) => [hex(e.ev.po), hex(e.ev.pz)]).sort(order);

// ---------------------------------------------------------------------------------------------
// The sender (trusted) and the two small files

export const senderInputs = (w: Which): RetainInputs => ({
  selection: () => selectionOf(w === "loose" ? LOOSE : CONNECT, []), args: argsOf, answers: ["answer"], candidates: ["contributors"],
  table: (log) => tableOf(labFor(C01, usesFor(w)), log as Call[]), assignments: bindOf(),
});
/** Connect's genuine success; its routes are closed when this returns. */
export function connectRun() {
  const p = retain(senderInputs("connect"));
  if (p.r.record === null) throw new Error("Connect refused");
  return { ...p, record: p.r.record };
}
/** The six members of one additional input, in the order files §8 lists them. */
export function extraMembers(tool: Tool): Uint8Array[] {
  const e = entryOf(extraUse(tool));
  return [unhex(e.resp), e.ev.po, e.ev.pz, e.ev.o, e.ev.z, unhex(e.q)];
}
export const extraFile = (tool: Tool): Uint8Array => fileOf(extraMembers(tool));

// ---------------------------------------------------------------------------------------------
// The recipient's own choices

export const argsOf = () => [["entity", value(ENTITY_ARG)], ["dest", value(DEST_ARG)], ["curator", value(CURATOR_ARG)]] as ClaimChoice["args"] as [string, ReturnType<typeof value>][];
/** The recipient's binding: C, E and S at 01, trust (54, 01) (invocations §7). */
export const columns = (): RootColumn[] => (["C", "E", "S"] as const).map((name) => {
  const k = coords(C01, name);
  return {
    name, source: unhex(k.source), revision: unhex(k.revision), boundary: unhex(k.boundary), cutoffs: [], generation: 2, profile: "preview.1",
    trust: { authority: Uint8Array.of(0x54), choice: Uint8Array.of(1) },
  };
});
export type PinRow = [name: string, q: string, observation: string];
/** The observation pins of the stipulated holdings, by component and exact q, fixed apart from every file. */
export const pinRows = (w: Which): PinRow[] => distinct(C01, usesFor(w)).map(entryOf).map((e) => [e.comp, e.q, sha(e.ev.o)]);
export const pinTable = (rows: readonly PinRow[]): Uint8Array => new Uint8Array(Buffer.from(JSON.stringify(rows), "utf8"));
/** The recipient's statement of one claim: its program, inputs, bindings, authorities, pins and expected Replay digest. */
export const claimOf = (w: Which, rows: readonly PinRow[] = pinRows(w)): ClaimChoice => ({
  replay: unhex(FILES[w].items[5]![1]), pins: [unhex(w === "loose" ? PIN_LOOSE : PIN_CONNECT)], args: argsOf(), answers: ["answer"], candidates: ["contributors"],
  batch: false, restrictions: [], columns: columns(), assignments: [["catalog", [0]], ["tools", [1, 2]]], pinTable: pinTable(rows), issuer: unhex(K), observer: unhex(J),
});
/** The eleven permissions of a Replay request, in binding order. */
export const permissions = (w: Which): Decision[] => {
  const [execution, ...rest] = DECISIONS(w === "loose" ? PIN_LOOSE : PIN_CONNECT, ["answer"], "answer", ["contributors"]);
  return [{ ...execution, level: "replay", batch: false, publications: [] } as Decision, ...rest];
};
export const grantFor = (tool: Tool, handle: string, allow = true): SupplementGrant => ({ handle, component: tool, q: unhex(qOf(C01, extraUse(tool).ask)), allow });
/** The usual handles and grants: E's answer from "from-E", S's from "from-S". */
export const GRANTS = (): SupplementGrant[] => [grantFor("E", "from-E"), grantFor("S", "from-S")];

/** The right file is always present. None of these assignments permits its use for this tool.
 * A broken or ambiguous file takes the last delivery slot, so the other tool has no file then. */
export function* unassigned(tool: Tool) {
  const other = tool === "E" ? "S" : "E";
  const own = [`from-${tool}`, extraFile(tool)] as const;
  const rest = grantFor(other, `from-${other}`);
  const extras = [own, [rest.handle, extraFile(other)]] as const;
  yield { extras, supplements: [grantFor(tool, "connect"), rest], reason: "no supplied request", bothMissing: false };
  yield { extras, supplements: [grantFor(tool, "absent"), rest], reason: "no source", bothMissing: false };
  yield { extras, supplements: [rest], reason: "no source", bothMissing: false };
  yield { extras, supplements: [grantFor(tool, rest.handle), rest], reason: "wrong q", bothMissing: false };
  const ambiguous = fileOf([...extraMembers(other), extraMembers(tool)[5]!]);
  for (const [bytes, reason] of [[Uint8Array.of(0), "not a file"], [ambiguous, "several requests"]] as const) {
    yield { extras: [own, ["assigned", bytes]] as const, supplements: [grantFor(tool, "assigned"), rest], reason, bothMissing: true };
  }
}

export interface Changes {
  readonly claim?: Partial<ClaimChoice>;
  readonly run?: Partial<NewRun>;
  readonly pins?: readonly PinRow[];
  readonly supplements?: readonly SupplementGrant[];
  readonly grant?: ForkChoice["grant"];
  readonly decided?: Decision[];
}
/** The recipient's choices for the whole attempt, each part replaceable by a test. */
export function choices(x: Changes = {}): ForkChoice {
  const { replay: _replay, ...next } = claimOf("loose", x.pins ?? pinRows("loose"));
  const granted = permissions("loose").map((d) => JSON.stringify(d));
  return {
    prior: "connect", claim: { ...claimOf("connect"), ...x.claim }, program: unhex(LOOSE),
    grant: x.grant === undefined ? { program: unhex(PIN_LOOSE), reuse: unhex(FILES.connect.items[5]![1]) } : x.grant,
    run: { ...next, decide: (d) => { x.decided?.push(d); return granted.includes(JSON.stringify(d)); }, context: emptyContext(), ...x.run },
    supplements: x.supplements ?? GRANTS(),
  };
}
/** Fresh copies of the named deliveries, in the order given. */
export function deliver(connect: Uint8Array, extras: readonly (readonly [handle: string, bytes: Uint8Array])[] = [["from-E", extraFile("E")], ["from-S", extraFile("S")]]): Delivery[] {
  return [["connect", connect] as const, ...extras].map(([handle, bytes]) => ({ handle, bytes: new Uint8Array(bytes) }));
}

export { BODIES, hex, J, K, keyOfUse, LOOSE, NAME_OF, PIN_CONNECT, PIN_LOOSE, REFS, sha, unhex };

// ---------------------------------------------------------------------------------------------
// The expected callbacks of Loose's run

/** What one additional input can do in an attempt. */
export type Supply =
  /** Nothing: the reason logged. */
  | { readonly refused: string }
  /** Members by handle, allowing one omission or a foreign member inserted in file order. */
  | { readonly handle: string; readonly without: number | null; readonly inserted?: Uint8Array }
  /** A complete permitted delivery under a pin it does not hold. */
  | { readonly handle: string; readonly pin: string };
/**
 * Every callback by hand. The order is ./loose-fixture.ts callsFor over Loose's uses. A question of
 * Connect's is served from its entry in Connect's hand table: the response from the Basis (member
 * 51), row and coverage bodies at the hand walk's positions, proofs at their places among the 42
 * sorted ones. An additional input's members are 0 response, 1 J's proof, 2 K's proof, 3
 * observation, 4 receipt, 5 request, renumbered after a removal. A receipt is looked up only once
 * its observation is established: body and J's proof both present at the recipient's pin.
 */
export function expectedLog(supply: Record<Tool, Supply>): Logged[] {
  const table = handTable("connect");
  const walk = walkOf("connect");
  const proofs = proofsOf("connect");
  const uses = distinct(C01, looseUses(C01));
  const out: Logged[] = [];
  // Batches (two tools §3): one per read site, one per incoming key at a correction.
  const batches: Use[][] = [];
  for (const u of uses) {
    const last = batches.at(-1);
    const width = u.site !== 11 && u.site !== 37 ? Infinity : u.ask.comp === "C" ? 1 : 2;
    if (last !== undefined && last[0]!.site === u.site && last.length < width) last.push(u);
    else batches.push([u]);
  }
  const extra = (u: Use) => u.site === 37 && u.ask.target === I("b").target;
  const line = (kind: Logged["kind"], u: Use, arg: string, x: Partial<Logged>): Logged => {
    const q = qOf(C01, u.ask);
    const entry = extra(u) ? null : positionIn(table, u);
    const s = extra(u) ? supply[u.ask.comp as Tool] : null;
    return {
      kind, component: u.ask.comp, q, arg, source: s === null ? "connect" : "refused" in s ? null : s.handle, refused: s !== null && "refused" in s ? s.refused : null,
      entry, response: null, bodies: [], proofs: [], missing: [], ...x,
    };
  };
  for (const batch of batches) {
    for (const u of batch) out.push(line("pins", u, qOf(C01, u.ask), {}));
    for (const u of batch) {
      const s = supply[u.ask.comp as Tool];
      out.push(line("answer", u, qOf(C01, u.ask), !extra(u) ? { response: 51, bodies: walk[positionIn(table, u)]!.rows }
        : "refused" in s ? {} : "without" in s && s.without === 0 ? { missing: ["response"] } : { response: 0 }));
    }
    for (const u of batch) {
      const e = entryOf(u);
      const [o, z] = [sha(e.ev.o), sha(e.ev.z)];
      if (!extra(u)) {
        const p = walk[positionIn(table, u)]!;
        out.push(line("lookup", u, o, { bodies: [p.observation], proofs: [proofs.indexOf(hex(e.ev.po))] }), line("lookup", u, z, { bodies: [p.receipt], proofs: [proofs.indexOf(hex(e.ev.pz))] }));
        continue;
      }
      const s = supply[u.ask.comp as Tool];
      if ("refused" in s) out.push(line("lookup", u, o, {}));
      else if ("pin" in s) out.push(line("lookup", u, s.pin, { missing: ["body", "proof"] }));
      else {
        const gone = s.without;
        // A foreign proof or body shifts later members in file order (16 §1). It cannot serve this q.
        const members = [unhex(e.resp), e.ev.po, e.ev.pz, e.ev.o, e.ev.z, unhex(e.q)];
        const held = (m: number) => {
          if (gone === m) return [];
          const earlier = s.inserted !== undefined && Buffer.compare(s.inserted, members[m]!) < 0;
          return [m - Number(gone !== null && gone < m) + Number(earlier)];
        };
        const both = (body: number, proof: number): Partial<Logged> =>
          ({ bodies: held(body), proofs: held(proof), missing: [...(gone === body ? ["body" as const] : []), ...(gone === proof ? ["proof" as const] : [])] });
        out.push(line("lookup", u, o, both(3, 1)));
        if (gone !== 3 && gone !== 1) out.push(line("lookup", u, z, both(4, 2)));
      }
    }
  }
  return out;
}
