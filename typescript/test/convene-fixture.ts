// Hand fixtures for slice 3.54 (docs/alg2/3-54-call-items.md): Card, Desk, Convene and the edit of
// vectors/alg2/replay.md §32, rebuilt from the notation §32 prints by the hand encoders of
// ./hand.ts, ./policy-fixture.ts, ./calls-fixture.ts and Panel's pieces (./panel-fixture.ts), with
// §24's offers and masks and an independent hand model of every argument, constructor, item link,
// reached arm and positions octet. The model reads only §32's tables, §24's offers and the keys of
// two tools §1, orders by chapter 01 by hand and never calls the witness. Answer and Candidates
// reuse 3.53's hand model of Panel with the single requested panel {x, y}.
//
// Derivation (§32, recorded for the later Rust export).
//
// Order (01 §1). Keys by octets: J (3d40…) < K (d75a…) < L (fc51…).
//
// Instances. Select board and designate eligible. Board reads a.panels and pairs; pairs reads
// cross, which reads a.eligible and b.eligible. So a (root instruction 0) and b (2) run and park
// (1) stays idle. Each Desk runs its only instruction emit, a call of Card. Execution numbers the
// instances in entry order: 0 root, 1 a's Desk [0], 2 its Card [0,0], 3 b's Desk [2], 4 its Card
// [2,0]. Five instances, four calls. The Basis carries root arguments 1–5 (offers, flip, x, y, z):
// idle is mentioned only by park, which no demanded instruction reaches.
//
// Value arguments. Desk's call argument positions are team 0, offers 1 (relation), flip 2, x 3,
// y 4, z 5; Card's are team 0, offers 1 (relation), trail 2, reserve 3. The written expression of
// argument j sits at [2, j, 2] within the call operation, the intervening relation argument
// counted. So trail is at [2,2,2].
//
// Team at the root. a passes Set[x,y,x] and b Set[y,x,y], each written in order. A Set links each
// written item to its element in the merged Set: with x < y (K, L) a gives elements [0,1,0] and b
// [1,0,1]; with x > y (L, K) a gives [1,0,1] and b [0,1,0]; with x = y every item gives element 0.
// The edit writes Set[y,x,y] at a too, so a's links equal b's.
//
// Copies. Desk's team argument is param team: zero constructor sites, a copy of Desk's parameter 0,
// which is root argument 0 of the call at the root. Card's panel row {key: team} copies Card's
// parameter 0, which Desk's emit argument 0 (param team) copied in turn. The trace from the board
// domain row therefore goes: board's domain operand a.panels → port panels of root instruction 0 →
// Desk's export panels from emit.panels → Card's export panels from panel.rows → Card's values
// expression 0, record field key = param team (Card parameter 0) → instance [0,0]'s parent [0] and
// its call instruction 0, argument 0 (param team, zero sites) → Desk parameter 0 → the root's call
// instruction 0, argument 0: Set[x,y,x], the only constructor.
//
// Trail. Desk's flip is flip at a and not(flip) at b. if(flip, List[y,x,y], List[x,y,x]) reaches the
// List at [2] when flip is true and the List at [3] otherwise. A List links item i to element i, so
// the producers in List order are items 0, 1, 2. Item i of List[y,x,y] reads param y, x or y of Desk,
// which Desk's call received as arguments 4, 3 and 4 from the root, whose arguments are param y and
// param x: root parameters 4 and 3. Likewise List[x,y,x] reads 3, 4, 3. That holds even when x = y.
//
// Reserve. Set[z,z] with z = J gives {J}; both items supply element 0. No result uses it.
//
// Positions. For a then b: the team links (3 octets), the reached arm (2 or 3), the trail producer
// items (00 01 02) and the reserve links (00 00). The original example at x = K, y = L, flip false
// gives 00 01 00 03 00 01 02 00 00 then 01 00 01 02 00 01 02 00 00.
//
// Answer. a.panels is {{key: {x,y}}}: one requested panel. Panel's hand model with panels [[x, y]]
// gives board and the Candidates field eligible = a.eligible = offers.
//
// The substituted reserve. The Basis for z = L carries z = L, so calculation binds z = L and gets
// {L} from items 0 and 1 of each reserve. The original run binds J and gets {J}. With Set[z,x] and
// x = K, J < K gives elements [0,1] on the run and K < L gives [1,0] on calculation.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Value } from "../src/value.ts";
import { ar, bs, clean, hex, J, K, sha, tx } from "./hand.ts";
import { decl, opd, program, standalone, X } from "./policy-fixture.ts";
import { arg, call, iface, imp, port } from "./calls-fixture.ts";
import { value } from "./restrictions-helpers.ts";
import { arrayItems, retain, type RetainInputs, type Retained } from "./retain-fixture.ts";
import { CONNECT } from "./connect-fixture.ts";
import { TAIL } from "./choose-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { verifyClaim, type Verified } from "./reproduce-fixture.ts";
import type { Claim, Recipient } from "./question-fixture.ts";
import { L, OFFERS_T, offersHex, maskOffers, type Offer } from "./prefer-fixture.ts";
import { GROUPING, KEYSET_T, LEFT_KEY, model as panelModel, PAIRS, PANEL_ROW, PANELS_T, REDUCERS, RIGHT_KEY, BOARD_T, type Model } from "./panel-fixture.ts";

export { ar, bs, clean, hex, sha, tx, J, K, L };

const vector = (name: string) => hex(new Uint8Array(readFileSync(new URL(`../../vectors/alg2/${name}`, import.meta.url))));
export const CARD_FILE = vector("card.cbor");
export const DESK_FILE = vector("desk.cbor");
export const CONVENE_FILE = vector("convene.cbor");
export const SIGNED_FILE = vector("convene-signed.cbor");
export const PUBLISHED = {
  card: [431, "2cf222e1c1835d51ebb1cd21c74c8e95b7f9c762badbed707a2e7c67cbab0657"],
  desk: [875, "97845c3a58944fa72e9b854c74010f74d827dbea36c41aae2a2f6886aeb40a1c"],
  convene: [1929, "0917c20eecfb9f621c45dfbffacad1033d55006c2d972af6a614a4354bb49e33"],
  signed: [8489, "54c4991d03c036f9a31a10c1b2edb7e912ec4f88dcc69fa9b513d915a3fb5fb6"],
  edit: [1929, "b162ac70b8881cbedf3e6187e522314fa96cc0dd2a122754ba56e1e83205c609"],
} as const;

// ---------------------------------------------------------------------------------------------
// Types (05 §2): Bool 00, Key 07, List 0c, Set 0d, record 0e.

const rec = (...fields: [string, string][]) => ar("0e", ar(...fields.map(([n, t]) => ar(tx(n), t))));
export const KEYS_LIST_T = ar("0c", "07");
export const LOG_ROW = rec(["line", KEYS_LIST_T]);
export const NOTES_T = ar("0d", LOG_ROW);
export const BOOL_T = "00";
export const KEY_SCALAR_T = "07";

// ---------------------------------------------------------------------------------------------
// Program syntax

const P = X.param;
export const keyList = (...names: string[]) => ar(tx("list"), KEY_SCALAR_T, ar(...names.map(P)));
export const keySet = (...names: string[]) => ar(tx("set"), KEY_SCALAR_T, ar(...names.map(P)));
export const keyLiteralSet = (...keys: string[]) => ar(tx("set"), KEY_SCALAR_T, ar(...keys.map((k) => X.literal("07", bs(k)))));
/** A literal Set(Key) of these Keys, in Key order. */
export const standaloneKeySetLiteral = (keys: readonly ("J" | "K" | "L")[]) => X.literal(KEYSET_T, ar(...keys.map((k) => bs(KEY_OF[k]))));
const values = (rowT: string, ...xs: string[]) => ar(tx("values"), rowT, ar(...xs));

export const CARD_PARAMS = [
  decl.param("team", "value", KEYSET_T), decl.param("offers", "relation", OFFERS_T), decl.param("trail", "value", KEYS_LIST_T),
  decl.param("reserve", "value", KEYSET_T),
];
export const CARD_PORTS = [port("panels", PANELS_T), port("notes", NOTES_T), port("eligible", OFFERS_T)];
export interface CardOptions { readonly panel?: string }
export const card = (o: CardOptions = {}) => clean(program({
  params: CARD_PARAMS,
  instructions: [
    decl.ins("panel", values(PANEL_ROW, o.panel ?? X.record(["key", P("team")]))),
    decl.ins("log", values(LOG_ROW, X.record(["line", P("trail")]))),
  ],
  outputs: [decl.out("panels", PANELS_T, opd("panel", "rows")), decl.out("notes", NOTES_T, opd("log", "rows")), decl.out("eligible", OFFERS_T, opd("offers"))],
}));
export const CARD = card();

export const DESK_PARAMS = [
  decl.param("team", "value", KEYSET_T), decl.param("offers", "relation", OFFERS_T), decl.param("flip", "value", BOOL_T),
  decl.param("x", "value", KEY_SCALAR_T), decl.param("y", "value", KEY_SCALAR_T), decl.param("z", "value", KEY_SCALAR_T),
];
export const DESK_PORTS = CARD_PORTS;
export const TRAIL = (falseArm = keyList("x", "y", "x")) => X.if(P("flip"), keyList("y", "x", "y"), falseArm);
export const RESERVE = keySet("z", "z");
export interface DeskOptions {
  readonly cardPin?: string;
  readonly trail?: string;
  readonly reserve?: string;
  readonly team?: string;
}
export const desk = (o: DeskOptions = {}) => clean(program({
  params: DESK_PARAMS,
  imports: [imp("card", o.cardPin ?? sha(CARD), iface(CARD_PARAMS, [], CARD_PORTS))],
  instructions: [decl.ins("emit", call("card", [
    arg("team", "value", o.team ?? P("team")), arg("offers", "relation", opd("offers")), arg("trail", "value", o.trail ?? TRAIL()),
    arg("reserve", "value", o.reserve ?? RESERVE),
  ], [], ["panels", "notes", "eligible"]))],
  outputs: [decl.out("panels", PANELS_T, opd("emit", "panels")), decl.out("notes", NOTES_T, opd("emit", "notes")), decl.out("eligible", OFFERS_T, opd("emit", "eligible"))],
}));
export const DESK = desk();

export const CONVENE_PARAMS = [
  decl.param("idle", "value", KEY_SCALAR_T), decl.param("offers", "relation", OFFERS_T), decl.param("flip", "value", BOOL_T),
  decl.param("x", "value", KEY_SCALAR_T), decl.param("y", "value", KEY_SCALAR_T), decl.param("z", "value", KEY_SCALAR_T),
];
export interface ConveneOptions {
  /** a's team expression; the edit writes Set[y,x,y]. */
  readonly aTeam?: string;
  readonly parkTeam?: string;
  readonly deskPin?: string;
  /** The relation operand of all three calls. */
  readonly offers?: string;
  /** Literal value arguments (§33) in place of parameter references. */
  readonly literal?: { readonly flip: string; readonly x: string; readonly y: string; readonly z: string; readonly idle: string };
}
/** The three calls and Panel's three instructions, on an offers operand. */
export function conveneInstructions(o: ConveneOptions = {}): string[] {
  const offers = o.offers ?? opd("offers");
  const lit = o.literal;
  const v = (name: "flip" | "x" | "y" | "z" | "idle") => (lit === undefined ? P(name) : lit[name]);
  const deskCall = (team: string, flip: string) => call("desk", [
    arg("team", "value", team), arg("offers", "relation", offers), arg("flip", "value", flip),
    arg("x", "value", v("x")), arg("y", "value", v("y")), arg("z", "value", v("z")),
  ], [], ["panels", "notes", "eligible"]);
  const set = (...names: ("x" | "y" | "idle")[]) => ar(tx("set"), KEY_SCALAR_T, ar(...names.map(v)));
  return [
    decl.ins("a", deskCall(o.aTeam ?? set("x", "y", "x"), v("flip"))),
    decl.ins("park", deskCall(o.parkTeam ?? set("idle"), v("flip"))),
    decl.ins("b", deskCall(set("y", "x", "y"), X.not(v("flip")))),
    decl.ins("cross", ar(tx("join"), opd("a", "eligible"), opd("b", "eligible"), LEFT_KEY, RIGHT_KEY)),
    decl.ins("pairs", PAIRS),
    decl.ins("board", ar(tx("summarize"), opd("a", "panels"), opd("pairs", "rows"), GROUPING, ar(...REDUCERS().map(([n, r]) => ar(tx(n), r))))),
  ];
}
export const CONVENE_OUTPUTS = [
  decl.out("board", BOARD_T, opd("board", "rows")), decl.out("eligible", OFFERS_T, opd("a", "eligible")),
  decl.out("other", PANELS_T, opd("b", "panels")), decl.out("trail", NOTES_T, opd("b", "notes")), decl.out("absent", PANELS_T, opd("park", "panels")),
];
export const deskImport = (pin = sha(DESK)) => imp("desk", pin, iface(DESK_PARAMS, [], DESK_PORTS));
export const convene = (o: ConveneOptions = {}) => clean(program({
  params: CONVENE_PARAMS,
  imports: [deskImport(o.deskPin)],
  instructions: conveneInstructions(o),
  outputs: CONVENE_OUTPUTS,
}));
export const CONVENE = convene();
export const EDITED = convene({ aTeam: keySet("y", "x", "y") });

// ---------------------------------------------------------------------------------------------
// Arguments

export type Nominee = "K" | "L";
export const KEY_OF: Record<"J" | "K" | "L", string> = { J, K, L };
export const keyValueHex = (k: "J" | "K" | "L") => standalone(KEY_SCALAR_T, bs(KEY_OF[k]));
export const boolHex = (b: boolean) => standalone(BOOL_T, b ? "f5" : "f4");
export interface Args {
  readonly mask: number;
  readonly x: Nominee;
  readonly y: Nominee;
  readonly flip: boolean;
  readonly idle: "J" | "K" | "L";
  readonly z: "J" | "K" | "L";
  readonly offers?: readonly Offer[];
}
export const EXAMPLE: Args = { mask: 7, x: "K", y: "L", flip: false, idle: "J", z: "J" };
export const argsOf = (a: Args): [string, Value][] => [
  ["idle", value(keyValueHex(a.idle))], ["offers", value(offersHex(a.offers ?? maskOffers(a.mask)))], ["flip", value(boolHex(a.flip))],
  ["x", value(keyValueHex(a.x))], ["y", value(keyValueHex(a.y))], ["z", value(keyValueHex(a.z))],
];

// ---------------------------------------------------------------------------------------------
// The hand model

const order = (k: "J" | "K" | "L") => ({ J: 0, K: 1, L: 2 })[k];
/** The elements of a Set of Keys written in this order, by hand. */
export function setLinks(written: readonly ("J" | "K" | "L")[]): { set: ("J" | "K" | "L")[]; elements: number[] } {
  const set = [...new Set(written)].sort((a, b) => order(a) - order(b));
  return { set, elements: written.map((k) => set.indexOf(k)) };
}
export const keySetHex = (keys: readonly ("J" | "K" | "L")[]) => standalone(KEYSET_T, ar(...keys.map((k) => bs(KEY_OF[k]))));
export const keyListHex = (keys: readonly ("J" | "K" | "L")[]) => standalone(KEYS_LIST_T, ar(...keys.map((k) => bs(KEY_OF[k]))));

export interface DeskModel {
  /** The root's team items in written order and their elements; the team Set. */
  readonly team: readonly ("J" | "K" | "L")[];
  readonly teamSet: readonly ("J" | "K" | "L")[];
  readonly teamElements: readonly number[];
  /** Desk's own flip and the reached arm (2 true, 3 false); the trail written in the reached arm,
   * the root parameter (3 x or 4 y) behind each item and the trail's Keys. */
  readonly flip: boolean;
  readonly arm: 2 | 3;
  readonly trailNames: readonly ("x" | "y")[];
  readonly trailRoot: readonly number[];
  readonly trail: readonly ("J" | "K" | "L")[];
  /** The reserve's Keys and the element of each item. */
  readonly reserve: readonly ("J" | "K" | "L")[];
  readonly reserveElements: readonly number[];
}
export interface ConveneModel {
  readonly args: Args;
  readonly a: DeskModel;
  readonly b: DeskModel;
  readonly panel: Model;
  readonly answer: string;
  readonly candidates: string;
  /** §32's nine-octet positions of a then b, hex. */
  readonly positions: string;
}
export function deskModel(a: Args, written: readonly ("x" | "y")[], flip: boolean, reserve: readonly ("z" | "x")[] = ["z", "z"]): DeskModel {
  const team = written.map((n) => a[n]);
  const t = setLinks(team);
  const trailNames: ("x" | "y")[] = flip ? ["y", "x", "y"] : ["x", "y", "x"];
  const r = setLinks(reserve.map((n) => a[n]));
  return {
    team, teamSet: t.set, teamElements: t.elements, flip, arm: flip ? 2 : 3, trailNames, trailRoot: trailNames.map((n) => (n === "x" ? 3 : 4)),
    trail: trailNames.map((n) => a[n]), reserve: r.set, reserveElements: r.elements,
  };
}
const byte = (n: number) => n.toString(16).padStart(2, "0");
export const deskPositions = (d: DeskModel) =>
  [...d.teamElements, d.arm, 0, 1, 2, ...d.reserveElements].map(byte).join("");
export function conveneModel(a: Args, o: { edited?: boolean; reserve?: readonly ("z" | "x")[] } = {}): ConveneModel {
  const da = deskModel(a, o.edited ? ["y", "x", "y"] : ["x", "y", "x"], a.flip, o.reserve);
  const db = deskModel(a, ["y", "x", "y"], !a.flip, o.reserve);
  const panelKeys = da.teamSet as ("K" | "L")[];
  const panel = panelModel(a.mask, { panels: [panelKeys] }, a.offers);
  return { args: a, a: da, b: db, panel, answer: panel.answer, candidates: panel.candidates, positions: deskPositions(da) + deskPositions(db) };
}

// ---------------------------------------------------------------------------------------------
// Runs

export interface ConveneInputs {
  readonly args?: Args;
  readonly program?: string;
  readonly desk?: string;
  readonly card?: string;
  readonly answers?: readonly string[];
  readonly candidates?: readonly string[];
}
export const programsOf = (o: ConveneInputs = {}) => [o.desk ?? DESK, o.card ?? CARD];
export const conveneInputs = (o: ConveneInputs = {}): RetainInputs => ({
  selection: () => selectionOf(o.program ?? CONVENE, programsOf(o)), args: () => argsOf(o.args ?? EXAMPLE), answers: o.answers ?? ["board"],
  candidates: o.candidates ?? ["eligible"], table: () => [],
});
export const conveneRun = (o: ConveneInputs = {}): Retained => retain(conveneInputs(o));
/** Verify offline with no stores at all: Convene, Desk and Card have no slots. */
export function verifyConvene(claim: Claim, o: ConveneInputs & { level?: "answer" | "candidates" | "basis" | "replay" } = {}): Verified {
  const never = () => assert.fail("a verification of Convene asks nothing");
  const r: Recipient = { ...conveneInputs(o), ...(o.level === undefined ? {} : { level: o.level }) };
  return verifyClaim(claim, r, { rosters: never, bodies: never, held: never });
}

// ---------------------------------------------------------------------------------------------
// §33: ConveneSigned. PanelSigned through 44 (its parameters and slots), Desk imported as in
// Convene, then Convene's six instructions at 45–50 on offers.rows, each value parameter reference
// replaced by a literal of its original example value (flip false, x K, y L, z J, idle J), the not
// kept at b, and Convene's exports.

export const LITERALS = {
  flip: X.literal(BOOL_T, "f4"), x: X.literal(KEY_SCALAR_T, bs(K)), y: X.literal(KEY_SCALAR_T, bs(L)), z: X.literal(KEY_SCALAR_T, bs(J)),
  idle: X.literal(KEY_SCALAR_T, bs(J)),
};
export function conveneSigned(o: { deskPin?: string } = {}): string {
  const items = arrayItems(CONNECT);
  const instructions = arrayItems(items[6]!);
  return clean(ar(items[0]!, items[1]!, items[2]!, items[3]!, items[4]!, ar(deskImport(o.deskPin)),
    ar(...instructions.slice(0, 39), ...TAIL.slice(0, 6), ...conveneInstructions({ offers: opd("offers", "rows"), literal: LITERALS })),
    ar(...CONVENE_OUTPUTS)));
}
export const CONVENE_SIGNED = conveneSigned();
