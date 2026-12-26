import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Value } from "../src/value.ts";
import { ar, bs, clean, hex, J, K, rec, sha, tx } from "./hand.ts";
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

export const KEYS_LIST_T = ar("0c", "07");
export const LOG_ROW = rec(["line", KEYS_LIST_T]);
export const NOTES_T = ar("0d", LOG_ROW);
export const BOOL_T = "00";
export const KEY_SCALAR_T = "07";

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
