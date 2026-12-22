import { readFileSync } from "node:fs";
import { ar, bs, clean, hex, J, K, sha, tx, unhex, REF_KEY_T, refKey } from "./hand.ts";
import { decl, opd, program } from "./policy-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { selectionOf } from "./root-fixture.ts";
import { retain, valueOf, type RetainInputs, type Retained } from "./retain-fixture.ts";
import { answerItem, candidatesItem } from "./result-fixture.ts";
import { type Call } from "./rows-fixture.ts";
import { basisHex } from "./basis-fixture.ts";
import { callHex, rootHex, valuePairHex } from "./invocation-fixture.ts";
import { transport, verifyClaim, type Verified } from "./reproduce-fixture.ts";
import type { Claim, Recipient } from "./question-fixture.ts";
import type { Restriction } from "../src/program.ts";
import { pointerCmp, pointerHex, pointersOf, W, type Hit, type Letter, type World } from "./inside-fixture.ts";
import { D_T, I_T, P_T, READY, READY_IFACE } from "./ready-fixture.ts";
import {
  ASK_T, askHex, basisEntries, bindingOf, CAT_T, CENSUS, CENSUS_OUTPUTS, CENSUS_PARAMS, censusModel, columnMeta, columnsOf, evaluationOf, H_T, headersPayload,
  holdAt, isUnavailable, pointersResp, qPtr, rec2, RPT_T, refOrder, reportsPayload, revOf, storesAt, tableOf, utf8Order, unavOf, catalogPayload,
  type Binding, type CensusModel, type CensusRun, type Comp, type TableEntry, type Unavailable,
} from "./census-fixture.ts";
import { comp } from "./helpers/claims.ts";

export { ASK_T, CAT_T, D_T, H_T, I_T, P_T, RPT_T };

export const CENSUS_IFACE = iface(CENSUS_PARAMS, [decl.slot("u", "batch")], CENSUS_OUTPUTS.length === 3
  ? [port("catalog", CAT_T), port("reports", RPT_T), port("headers", H_T)] : []);
export const SCAN = call("census", [arg("ask", "relation", opd("ask"))], [src("u", "u")], ["catalog", "reports", "headers"]);
export const DETAIL = call("ready", [arg("wanted", "relation", opd("scan", "catalog"))], [src("u", "u")], ["found", "reports", "eligible"]);
export const SURVEY_LABELS = ["found", "catalog", "availability", "headers", "reports", "eligible"] as const;
export const SURVEY_OUTPUTS = [
  decl.out("found", P_T, opd("detail", "found")), decl.out("catalog", CAT_T, opd("scan", "catalog")),
  decl.out("availability", RPT_T, opd("scan", "reports")), decl.out("headers", H_T, opd("scan", "headers")),
  decl.out("reports", D_T, opd("detail", "reports")), decl.out("eligible", I_T, opd("detail", "eligible")),
];
export const survey = (o: { slot?: string; census?: string; ready?: string; readyIface?: string; censusIface?: string; instructions?: readonly string[] } = {}) =>
  clean(program({
    params: CENSUS_PARAMS, slots: [decl.slot("u", o.slot ?? "batch")],
    imports: [imp("census", sha(o.census ?? CENSUS), o.censusIface ?? CENSUS_IFACE), imp("ready", sha(o.ready ?? READY), o.readyIface ?? READY_IFACE)],
    instructions: o.instructions ?? [decl.ins("scan", SCAN), decl.ins("detail", DETAIL)], outputs: SURVEY_OUTPUTS,
  }));
export const SURVEY = survey();
export const SURVEY_PIN = [1186, "2a0e8d400c3844c99354f4afddbe4c3ae76a1e154cd15c19c04ddc4c92a23322"] as const;
export const SURVEY_FILE = readFileSync(new URL("../../vectors/alg2/survey.cbor", import.meta.url)).toString("hex");
/** §55's restrictions: keep parent position 0 (L) at path [1] (detail) or [0] (scan), slot 0. */
export const DETAIL_L: Restriction = [[1], 0, [[0]]] as unknown as Restriction;
export const SCAN_L: Restriction = [[0], 0, [[0]]] as unknown as Restriction;

export interface DetailModel {
  readonly S: Comp[];
  readonly wanted: Letter[];
  readonly probes: { readonly comp: Comp; readonly key: Letter; readonly unavailable: boolean }[];
  readonly reports: { readonly comp: Comp; readonly key: Letter; readonly unavailable: boolean; readonly demand: number; readonly qualification?: string }[];
  readonly eligible: Letter[];
  readonly stricts: { readonly comp: Comp; readonly key: Letter; readonly rows: readonly Hit[] }[];
  readonly found: { readonly hit: Hit; readonly copies: readonly (readonly [number, number])[] }[];
}
export function detailModel(rev: string, unav: Unavailable, S: Comp[], wanted: readonly Letter[], w: World = W): DetailModel {
  const hold = holdAt(rev);
  const keys = refOrder(w).filter((t) => wanted.includes(t));
  const probes = keys.flatMap((key) => S.map((comp) => ({ comp, key, unavailable: isUnavailable(unav, comp, key) })));
  const reports: DetailModel["reports"] = [];
  for (const comp of [...S].sort(utf8Order)) {
    for (const u of [false, true]) probes.forEach((p, d) => { if (p.comp === comp && p.unavailable === u) reports.push({ comp, key: p.key, unavailable: u, demand: d }); });
  }
  const bad = new Set(reports.filter((r) => r.unavailable).map((r) => r.key));
  const eligible = keys.filter((k) => !bad.has(k));
  const stricts = eligible.flatMap((key) => S.map((comp) => ({ comp, key, rows: pointersOf(w, hold[comp], key) })));
  const found: { hit: Hit; copies: [number, number][] }[] = [];
  stricts.forEach((s, d) => s.rows.forEach((h, r) => {
    const prior = found.find((f) => f.hit.ref === h.ref && f.hit.position === h.position);
    if (prior !== undefined) prior.copies.push([d, r]);
    else found.push({ hit: h, copies: [[d, r]] });
  }));
  const keyCmp = (x: Letter, y: Letter) => Buffer.compare(unhex(w.ref[x]!), unhex(w.ref[y]!));
  found.sort((x, y) => keyCmp(x.hit.ref as Letter, y.hit.ref as Letter) || pointerCmp(w, x.hit, y.hit));
  return { S, wanted: keys, probes, reports, eligible, stricts, found };
}

export interface SurveyRun extends CensusRun {
  /** Detail's or scan's effective binding; the root binding (default L,R) unless restricted. */
  readonly detailOn?: Binding;
  readonly scanOn?: Binding;
}
export interface SurveyModel {
  readonly scan: CensusModel;
  readonly detail: DetailModel | null;
  readonly table: TableEntry[];
  readonly uses: number[];
}
const restrictedTo = (o: SurveyRun, path: number) =>
  (o.restrictions ?? []).some((r) => (r as unknown as [number[]])[0].length === 1 && (r as unknown as [number[]])[0][0] === path);
/** Which outputs need detail: found, reports or eligible among the selected and designated labels. */
export const detailRuns = (o: SurveyRun) =>
  [...(o.answers ?? ["found"]), ...(o.candidates ?? ["catalog", "availability", "headers", "reports", "eligible"])].some((l) => l === "found" || l === "reports" || l === "eligible");
export function surveyModel(o: SurveyRun = {}, w: World = W): SurveyModel {
  const rev = revOf(o);
  const unav = unavOf(o);
  const root = o.binding ?? "LR";
  const scanOn = o.scanOn ?? (restrictedTo(o, 0) ? "L" : root);
  const detailOn = o.detailOn ?? (restrictedTo(o, 1) ? "L" : root);
  const scan = censusModel({ ...o, binding: scanOn }, w);
  const detail = detailRuns(o) ? detailModel(rev, unav, bindingOf(detailOn), scan.catalog.map((c) => c.t), w) : null;
  const hold = holdAt(rev);
  const entries = new Map<string, TableEntry>();
  const add = (comp: Comp, index: "all" | "pointers", key: Letter | null, strict: boolean) => {
    const k = `${comp}|${index}|${key}`;
    const prior = entries.get(k);
    if (prior !== undefined) {
      if (strict && !prior.strict) entries.set(k, { ...prior, strict });
      return;
    }
    const q = index === "all" ? scan.table.find((e) => e.comp === comp)!.q : qPtr(hold[comp], key!, w);
    const resp = index === "all" ? scan.table.find((e) => e.comp === comp)!.resp : pointersResp(hold[comp], key!, w);
    entries.set(k, { comp, index, key, q, resp, unavailable: isUnavailable(unav, comp, index === "all" ? "all" : key!), strict });
  };
  const sequence: [Comp, "all" | "pointers", Letter | null, boolean][] = [
    ...scan.probes.map((p) => [p.comp, "all", null, false] as [Comp, "all", null, boolean]),
    ...scan.stricts.map((s) => [s.comp, "all", null, true] as [Comp, "all", null, boolean]),
    ...(detail === null ? [] : [
      ...detail.probes.map((p) => [p.comp, "pointers", p.key, false] as [Comp, "pointers", Letter, boolean]),
      ...detail.stricts.map((s) => [s.comp, "pointers", s.key, true] as [Comp, "pointers", Letter, boolean]),
    ]),
  ];
  for (const [c, i, k, s] of sequence) add(c, i, k, s);
  const keyBytes = (k: Letter | null) => (k === null ? Buffer.alloc(0) : unhex(w.ref[k]!));
  const table = [...entries.values()].sort((x, y) => utf8Order(x.comp, y.comp) || utf8Order(x.index, y.index) || Buffer.compare(keyBytes(x.key), keyBytes(y.key)));
  const uses = sequence.map(([c, i, k]) => table.findIndex((e) => e.comp === c && e.index === i && e.key === k));
  return { scan, detail, table, uses };
}

export function surveyInputs(o: SurveyRun = {}): RetainInputs {
  const stores = storesAt(revOf(o), unavOf(o), o.vary);
  const ask = askHex(o.singleton ?? true);
  return {
    selection: () => selectionOf(o.program ?? SURVEY, o.children ?? [CENSUS, READY]),
    args: () => [["ask", valueOf(ask)]] as const,
    answers: o.answers ?? ["found"],
    candidates: o.candidates ?? ["catalog", "availability", "headers", "reports", "eligible"],
    batch: o.batch ?? true,
    table: (log) => tableOf(stores, log as Call[], revOf(o)),
    assignments: [["u", columnsOf(o.binding ?? "LR")]],
    ...(o.restrictions === undefined ? {} : { restrictions: o.restrictions }),
    ...(o.decide === undefined ? {} : { decide: o.decide }),
  };
}
export const surveyRun = (o: SurveyRun = {}): Retained => retain(surveyInputs(o));
export function verifySurvey(claim: Claim, o: SurveyRun = {}, recipient?: Recipient): Verified {
  const stores = storesAt(revOf(o), unavOf(o), o.vary);
  const t = transport([stores.L, stores.R], ["L", "R"], claim.evaluation);
  const r = recipient ?? { ...surveyInputs(o), ...(o.level === undefined ? {} : { level: o.level }) };
  return verifyClaim(claim, r as Recipient, { rosters: t.rosters, bodies: t.bodies, held: t.held });
}

const QUALIFICATION = "none-observed";
export const foundPayload = (d: DetailModel, w: World = W) => ar(...d.found.map((f) => ar(refKey(w.ref[f.hit.ref]!), pointerHex(w, f.hit))));
export const detailReportsPayload = (d: DetailModel, w: World = W) =>
  ar(...d.reports.map((r) => ar(tx(r.comp), tx(r.unavailable ? "unavailable" : "complete"), ar(bs(w.ref[r.key]!)), tx(r.qualification ?? QUALIFICATION))));
export const eligiblePayload = (d: DetailModel, w: World = W) => ar(...d.eligible.map((k) => ar(bs(w.ref[k]!))));
export function surveyField(m: SurveyModel, label: string, w: World = W): readonly [string, string, string] {
  switch (label) {
    case "found": return ["found", P_T, foundPayload(m.detail!, w)];
    case "catalog": return ["catalog", CAT_T, catalogPayload(m.scan, w)];
    case "availability": return ["availability", RPT_T, reportsPayload(m.scan)];
    case "headers": return ["headers", H_T, headersPayload(m.scan, w)];
    case "reports": return ["reports", D_T, detailReportsPayload(m.detail!, w)];
    default: return ["eligible", I_T, eligiblePayload(m.detail!, w)];
  }
}
const answersOf = (o: SurveyRun) => o.answers ?? ["found"];
const candidatesOf = (o: SurveyRun) => o.candidates ?? ["catalog", "availability", "headers", "reports", "eligible"];
export const surveyAnswerHex = (m: SurveyModel, o: SurveyRun = {}) => clean(answerItem(answersOf(o).map((l) => surveyField(m, l))));
export const surveyCandidatesHex = (m: SurveyModel, o: SurveyRun = {}) =>
  clean(candidatesItem(answersOf(o).map((l) => surveyField(m, l)), candidatesOf(o).map((l) => surveyField(m, l))));
const ordinals = (labels: readonly string[]) => labels.map((l) => (SURVEY_LABELS as readonly string[]).indexOf(l)).sort((x, y) => x - y);
export function surveyInvocationHex(o: SurveyRun = {}, level: "answer" | "candidates" | "basis" | "replay" = o.level ?? "replay"): string {
  const meta = columnMeta(revOf(o));
  return clean(rootHex({
    pin: sha(o.program ?? SURVEY), publications: [], args: [valuePairHex(valueOf(askHex(o.singleton ?? true)))], outputs: ordinals(answersOf(o)),
    candidates: ordinals(candidatesOf(o)), level, at: null, batch: o.batch ?? true,
    slots: [columnsOf(o.binding ?? "LR").map((j) => comp(meta[j]!))], restrictions: (o.restrictions ?? []) as never,
  }));
}
export const surveyEvaluationOf = (invocation: string, m: SurveyModel, o: SurveyRun = {}) =>
  evaluationOf(invocation, revOf(o), bindingOf(o.binding ?? "LR"), m.table);
export function surveyBasisOf(m: SurveyModel, o: SurveyRun = {}, items?: readonly string[]): string {
  const meta = columnMeta(revOf(o));
  return clean(basisHex({
    pin: sha(o.program ?? SURVEY), publications: [], at: null, args: [[0, askHex(o.singleton ?? true)]],
    slots: [columnsOf(o.binding ?? "LR").map((j) => [meta[j]!.name, hex(meta[j]!.source), "01", []] as const)], restrictions: (o.restrictions ?? []) as never,
    requests: basisEntries(m.table, items),
    outputs: rec2(answersOf(o).map((l) => surveyField(m, l))), candidates: rec2(candidatesOf(o).map((l) => surveyField(m, l))),
  }));
}
/** Call at 0 passes ask; call at 1 passes scan's catalog. */
export function surveyCallHex(invocation: string, instruction: number, m: SurveyModel, o: SurveyRun = {}, w: World = W): string {
  const arg0 = valuePairHex(valueOf(askHex(o.singleton ?? true)));
  const arg1 = valuePairHex(valueOf(clean(ar(CAT_T, catalogPayload(m.scan, w)))));
  return clean(callHex(sha(invocation), instruction, [instruction === 0 ? arg0 : arg1]));
}
export { J, K, REF_KEY_T };
