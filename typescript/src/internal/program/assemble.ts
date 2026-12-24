// Program declarations as assertions, gathering and chapter 11 assembly: spec/alg2/22-program-assertions.md.

import { reducedWithWidths, width, type Pointer, type Target } from "../assertion.ts";
import { Budget, ExecutionLimit, freshBudget, type Limits } from "../budget.ts";
import { framedItems } from "../framing.ts";
import { isIndexName } from "../request.ts";
import { equal, Writer } from "../restricted.ts";
import { Cursor, decodeValuePairIn, readType, readTypeItem } from "../value/bytes.ts";
import { Build, Invalid } from "../value/construct.ts";
import { inspectValue, isValue } from "../value/inspect.ts";
import { compareText } from "../value/order.ts";
import { KINDS, open, TARGET, typeLevels, type Value, type ValueInput } from "../value/rep.ts";
import { checkProgramBytes, decodeTree, DOMAIN, GENERATION, isName, PROFILE } from "./check.ts";
import { DIRECTIONS, DISCOVER_MODES, DISPOSITIONS, encodeCallArguments, encodeCallSources, encodeExpression, encodeInterface, encodeProgramBytes, encodeReducers, encodeRule, encodeType, EXPR_TABLE, MATCH_MODES, OP_FIELDS, PARAM_KINDS, REDUCER_TABLE, SECTION_FIELDS, SLOT_MODES, type Expr, type JsonTarget, type ProgramSpec, type RelationOperand, type SectionFieldKind } from "./encode.ts";
import { programInterface, programPin, type ProgramInterface } from "./plan-fields.ts";
import type { Operation, Site } from "./state.ts";

export const DECL_ROLE = "rhizomatic.program.decl", CBOR_MEDIA = "application/cbor", PIN_MEDIA = "application/octet-stream";
const SECTIONS = ["param", "slot", "import", "instruction", "output"] as const;
const SPEC_MAP = [["parameters", "param"], ["slots", "slot"], ["imports", "import"], ["instructions", "instruction"], ["outputs", "output"]] as const;
const RULE_FORMS = new Set(["matching", "pointer", "exists", "correlate"]);
const ENUMS: Readonly<Record<string, readonly string[]>> = { paramKind: PARAM_KINDS, slotMode: SLOT_MODES, matchMode: MATCH_MODES, discoverMode: DISCOVER_MODES };
type CborPartKind = "type" | "expr" | "reducers" | "rule" | "callArgs" | "callSources" | "interface";
type DeclSection = (typeof SECTIONS)[number];

export interface DeclarationRow { readonly ref: Uint8Array; readonly author?: Uint8Array; readonly pointers: readonly Pointer[] }
export type AssembleResult = { readonly ok: true; readonly bytes: Uint8Array; readonly pin: Uint8Array; readonly interface: ProgramInterface } | { readonly ok: false; readonly reason: string; readonly refs?: readonly string[]; readonly site?: Site };
export interface DraftPointer { readonly role: string; readonly target: JsonTarget; readonly context: null }
export interface AssertionDraft { readonly author: string; readonly pointers: readonly DraftPointer[] }
export interface ProgramDraftsOptions { readonly program: string | Uint8Array; readonly author?: string }
export type ProgramDraftsResult = { readonly ok: true; readonly drafts: readonly AssertionDraft[]; readonly pin: Uint8Array; readonly interface: ProgramInterface } | { readonly ok: false; readonly reason: string; readonly site?: Site };

const hex = (b: Uint8Array): string => Buffer.from(b.buffer, b.byteOffset, b.length).toString("hex");
const has = (xs: readonly string[], v: unknown): v is string => typeof v === "string" && xs.includes(v);
class Fault { readonly reason: string; readonly refs: readonly string[]; constructor(reason: string, refs: readonly string[]) { this.reason = reason; this.refs = refs; } }
function fail(ref: string, reason: string): never { throw new Fault(reason, [ref]); }
export const progBytes = (p: unknown): Uint8Array | null => p instanceof Uint8Array ? (p.length > 0 ? new Uint8Array(p) : null) : typeof p === "string" && p.length > 0 && p.isWellFormed() ? new TextEncoder().encode(p) : null;

/** Validates one canonical CBOR part item against the chapter 05 / 11 tables before splicing. */
function checkCborPart(kind: CborPartKind, bytes: Uint8Array, budget: Budget): boolean {
  budget.checkItemOctets(bytes.length, kind);
  const items = framedItems(bytes);
  if (items === null) return false;
  budget.checkValueNodes(items, kind); budget.spendRunNodes(items, kind);
  if (kind === "type") return readTypeItem(bytes, budget) !== null;
  const { root, spans } = decodeTree(bytes), slice = (x: unknown): Uint8Array | null => { const s = Array.isArray(x) ? spans.get(x) : undefined; return s === undefined ? null : bytes.subarray(s[0], s[1]); };
  const okArr = (x: unknown, fn: (e: unknown, i: number) => boolean, min = 0): boolean => Array.isArray(x) && x.length >= min && (budget.step(x.length), x.every(fn));
  const okRel = (x: unknown): boolean => Array.isArray(x) && (x.length === 1 || x.length === 2) && isName(x[0]) && (x.length === 1 || isName(x[1]));
  const okType = (x: unknown, level: number): boolean => {
    budget.checkDepth(level, "type");
    if (typeof x === "number") { budget.step(1); return Number.isInteger(x) && x >= 0 && x <= TARGET; }
    const sl = slice(x); if (sl === null) return false;
    try { const c = new Cursor(sl); readType(new Build(budget), c, level); return c.at === sl.length; } catch (e) { if (e instanceof Invalid) return false; throw e; }
  };
  const okExpr = (x: unknown, level: number, inRule: boolean): boolean => {
    budget.checkDepth(level, "expr"); budget.step(1);
    if (!Array.isArray(x) || x.length === 0 || typeof x[0] !== "string") return false;
    const tag = x[0];
    if (tag === "literal") { const sl = x.length === 2 ? slice(x[1]) : null, dec = sl === null ? null : decodeValuePairIn(sl, undefined, budget); return dec !== null && dec.ok && (budget.checkDepth(level - 1 + typeLevels(open(dec.value).type), "literal"), true); }
    if (!Object.hasOwn(EXPR_TABLE, tag)) return false;
    const isRule = RULE_FORMS.has(tag), spec = EXPR_TABLE[tag]!;
    if ((isRule && !inRule) || x.length !== 1 + spec.length) return false;
    const sub = inRule && !isRule;
    return spec.every((k, i) => {
      const v = x[i + 1];
      if (k === "expr") return okExpr(v, level + 1, sub);
      if (k === "exprs" || k === "exprs1") return okArr(v, (e) => okExpr(e, level + 1, sub), k === "exprs1" ? 1 : 0);
      if (k === "type") return okType(v, level + 1);
      if (k === "name") return isName(v);
      if (k === "scalar") return typeof v === "number" && Number.isInteger(v) && v >= 0 && v < KINDS.length;
      if (k === "selector") return typeof v === "string" || (typeof v === "number" && Number.isSafeInteger(v) && v >= 0);
      if (k === "rel") return okRel(v);
      return k === "fields" && okArr(v, (p, j) => Array.isArray(p) && p.length === 2 && typeof p[0] === "string" && okExpr(p[1], level + 1, sub) && (j === 0 || compareText(((v as unknown[])[j - 1] as unknown[])[0] as string, p[0], budget) < 0));
    });
  };
  if (kind === "expr") return okExpr(root, 1, false);
  if (kind === "reducers") return okArr(root, (it) => Array.isArray(it) && it.length === 2 && typeof it[0] === "string" && Array.isArray(it[1]) && it[1].length > 0 && typeof it[1][0] === "string" && Object.hasOwn(REDUCER_TABLE, it[1][0]) && it[1].length === 1 + REDUCER_TABLE[it[1][0]]!.length && REDUCER_TABLE[it[1][0]]!.every((k, j) => k === "expr" ? okExpr(it[1][j + 1], 1, false) : okArr(it[1][j + 1], (o) => Array.isArray(o) && o.length === 2 && okExpr(o[0], 1, false) && has(DIRECTIONS, o[1]))));
  if (kind === "rule") return Array.isArray(root) && root.length === 2 && has(DISPOSITIONS, root[1]) && okArr(root[0], (t) => Array.isArray(t) && t.length === 2 && okExpr(t[0], 1, true) && has(DISPOSITIONS, t[1]));
  if (kind === "callArgs") return okArr(root, (e) => Array.isArray(e) && e.length === 3 && isName(e[0]) && (e[1] === "relation" ? okRel(e[2]) : e[1] === "value" && okExpr(e[2], 1, false)));
  if (kind === "callSources") return okArr(root, (e) => Array.isArray(e) && e.length === 2 && isName(e[0]) && isName(e[1]));
  return Array.isArray(root) && root.length === 3 && okArr(root[0], (p) => Array.isArray(p) && p.length === 3 && isName(p[0]) && has(PARAM_KINDS, p[1]) && okType(p[2], 1)) && okArr(root[1], (s) => Array.isArray(s) && s.length === 2 && isName(s[0]) && has(SLOT_MODES, s[1])) && okArr(root[2], (o) => Array.isArray(o) && o.length === 2 && isName(o[0]) && okType(o[1], 1), 1);
}

function rowsFromValue(v: Value): DeclarationRow[] | null {
  const { value } = inspectValue(v);
  if (!Array.isArray(value)) return null;
  const out: DeclarationRow[] = [];
  for (const row of value) {
    if (!Array.isArray(row)) return null;
    const f = new Map(row as readonly (readonly [string, ValueInput])[]), ref = f.get("ref") as { kind?: string; address?: Uint8Array } | undefined, ptrs = f.get("pointers");
    if (ref?.kind !== "ref" || !(ref.address instanceof Uint8Array) || !Array.isArray(ptrs)) return null;
    const pointers: Pointer[] = [];
    for (const p of ptrs) {
      const pf = Array.isArray(p) ? new Map(p as readonly (readonly [string, ValueInput])[]) : null;
      const ctx = pf?.get("context") as { kind?: string; value?: { kind?: string; value?: string } } | undefined, role = pf?.get("role") as { kind?: string; value?: string } | undefined, target = pf?.get("target") as Target | undefined;
      if (!ctx || (ctx.kind !== "none" && (ctx.kind !== "some" || ctx.value?.kind !== "text")) || role?.kind !== "text" || typeof target !== "object" || target === null) return null;
      pointers.push({ role: role.value!, target, context: ctx.kind === "some" ? ctx.value!.value! : null });
    }
    const auth = f.get("author") as { kind?: string; key?: Uint8Array } | undefined;
    out.push(auth?.kind === "key" && auth.key instanceof Uint8Array ? { ref: ref.address, author: auth.key, pointers } : { ref: ref.address, pointers });
  }
  return out;
}

export function assembleProgram(rows: Value | readonly DeclarationRow[], limits?: Limits): AssembleResult {
  const budget = freshBudget(limits), list = isValue(rows) ? rowsFromValue(rows) : Array.isArray(rows) ? rows : null;
  if (list === null) return { ok: false, reason: "declarations must be a relation Value or array of rows" };
  interface Parsed { readonly ref: string; readonly name: string; readonly num: bigint; readonly den: bigint; readonly wn: number; readonly wd: number; readonly entry: Uint8Array }
  const buckets: Record<DeclSection, Parsed[]> = { param: [], slot: [], import: [], instruction: [], output: [] };
  let progId: { readonly bytes: Uint8Array; readonly ref: string } | null = null;
  try {
    budget.step(list.length);
    for (const row of list) {
      if (typeof row !== "object" || row === null || !(row.ref instanceof Uint8Array) || row.ref.length !== 32 || !Array.isArray(row.pointers)) return { ok: false, reason: "invalid declaration row" };
      const refHex = hex(row.ref);
      try {
        budget.step(row.pointers.length);
        const byRole = new Map<string, Target[]>();
        for (const p of row.pointers) {
          if (typeof p !== "object" || p === null || typeof p.role !== "string" || !isName(p.role) || !p.role.isWellFormed() || typeof p.target !== "object" || p.target === null) fail(refHex, "invalid pointer");
          if (p.context !== null) fail(refHex, `pointer "${p.role}" must have no context`);
          const arr = byRole.get(p.role) ?? []; arr.push(p.target); byRole.set(p.role, arr);
        }
        const one = (role: string): Target => { const a = byRole.get(role); if (!a || a.length !== 1) fail(refHex, !a ? `missing required role "${role}"` : `repeated role "${role}"`); return a[0]!; };
        const reqText = (t: Target, role: string): string => t.kind === "text" && isName(t.value) && t.value.isWellFormed() ? t.value : fail(refHex, `role "${role}" must be nonempty text`);
        const reqEnum = <T extends string>(t: Target, vals: readonly T[], role: string): T => { const s = reqText(t, role); return has(vals, s) ? s as T : fail(refHex, `unknown ${role} ${JSON.stringify(s)}`); };
        const reqCbor = (t: Target, role: string, kind: CborPartKind): Uint8Array => {
          if (t.kind !== "bytes" || t.media !== CBOR_MEDIA || !(t.contents instanceof Uint8Array) || !checkCborPart(kind, t.contents, budget)) fail(refHex, `role "${role}" has invalid ${kind} CBOR`);
          return t.contents;
        };
        const declT = one(DECL_ROLE);
        if (declT.kind !== "entity" || !(declT.name instanceof Uint8Array) || declT.name.length === 0) fail(refHex, `role "${DECL_ROLE}" must be a nonempty entity`);
        if (progId === null) progId = { bytes: declT.name, ref: refHex };
        else if (!equal(progId.bytes, declT.name)) throw new Fault("declarations target different programs", [progId.ref, refHex]);
        const sec = reqEnum(one("section"), SECTIONS, "section"), ordT = one("order");
        if (ordT.kind !== "number" || typeof ordT.numerator !== "bigint" || typeof ordT.denominator !== "bigint" || ordT.denominator <= 0n) fail(refHex, 'role "order" must be a Number');
        const wn = width(ordT.numerator), wd = width(ordT.denominator);
        if (!reducedWithWidths(ordT.numerator, ordT.denominator, wn, wd, budget)) fail(refHex, 'role "order" must be a reduced rational');
        const name = reqText(one("name"), "name"), allowed = new Set<string>([DECL_ROLE, "section", "order", "name"]);
        let op: Operation | null = null, fields: readonly (readonly [string, SectionFieldKind])[];
        if (sec === "instruction") { allowed.add("op"); const rawOp = reqText(one("op"), "op"); if (!Object.hasOwn(OP_FIELDS, rawOp)) fail(refHex, `unknown op ${JSON.stringify(rawOp)}`); op = rawOp as Operation; fields = OP_FIELDS[op]; }
        else fields = SECTION_FIELDS[sec];
        for (const [k, fk] of fields) { allowed.add(k); if (fk === "rel") allowed.add(`${k}Label`); }
        for (const r of byRole.keys()) if (!allowed.has(r)) fail(refHex, `unknown role "${r}"`);
        const w = new Writer(budget.limits.itemOctets);
        if (op !== null) w.head(4, 2).text(name).head(4, 1 + fields.length).text(op); else w.head(4, 1 + fields.length).text(name);
        for (const [k, fk] of fields) {
          if (fk === "name") w.text(reqText(one(k), k));
          else if (fk in ENUMS) w.text(reqEnum(one(k), ENUMS[fk]!, k));
          else if (fk === "index") { const ix = reqText(one(k), k); if (!isIndexName(ix)) fail(refHex, `unknown index ${JSON.stringify(ix)}`); w.text(ix); }
          else if (fk === "pin") { const t = one(k); if (t.kind !== "bytes" || t.media !== PIN_MEDIA || !(t.contents instanceof Uint8Array) || t.contents.length !== 32) fail(refHex, `role "${k}" must be 32-octet ${PIN_MEDIA} bytes`); w.bstr(t.contents); }
          else if (fk === "rel") { const n = reqText(one(k), k), ls = byRole.get(`${k}Label`); if (ls && ls.length > 1) fail(refHex, `repeated role "${k}Label"`); if (ls) w.head(4, 2).text(n).text(reqText(ls[0]!, `${k}Label`)); else w.head(4, 1).text(n); }
          else if (fk === "exprs") { const ts = byRole.get(k) ?? []; w.head(4, ts.length); for (const t of ts) w.raw(reqCbor(t, k, "expr")); }
          else if (fk === "names") { const ts = byRole.get(k); if (!ts || ts.length === 0) fail(refHex, `missing required role "${k}"`); w.head(4, ts.length); for (const t of ts) w.text(reqText(t, k)); }
          else w.raw(reqCbor(one(k), k, fk as CborPartKind));
        }
        buckets[sec].push({ ref: refHex, name, num: ordT.numerator, den: ordT.denominator, wn, wd, entry: w.finish() });
      } catch (e) { if (e instanceof Fault) return { ok: false, reason: e.reason, refs: e.refs }; if (e instanceof ExecutionLimit) return { ok: false, reason: e.message, refs: [refHex] }; throw e; }
    }
    const cmpOrd = (a: Parsed, b: Parsed): number => { budget.spendArithmeticProduct(a.wn, b.wd); budget.spendArithmeticProduct(b.wn, a.wd); const l = a.num * b.den, r = b.num * a.den; return l < r ? -1 : l > r ? 1 : 0; };
    for (const sec of SECTIONS) {
      const b = buckets[sec]; b.sort((a, x) => cmpOrd(a, x) || (a.ref < x.ref ? -1 : a.ref > x.ref ? 1 : 0));
      for (let i = 1; i < b.length; i += 1) if (cmpOrd(b[i - 1]!, b[i]!) === 0) return { ok: false, reason: `conflicting ${sec} order`, refs: [b[i - 1]!.ref, b[i]!.ref] };
    }
    for (const group of [["param", "slot", "import", "instruction"], ["output"]] as const) {
      const seen = new Map<string, string>();
      for (const sec of group) for (const d of buckets[sec]) { const p = seen.get(d.name); if (p !== undefined) return { ok: false, reason: `duplicate ${sec === "output" ? "output" : "declaration"} name "${d.name}"`, refs: [p, d.ref] }; seen.set(d.name, d.ref); }
    }
    const w = new Writer(budget.limits.itemOctets); w.head(4, 8).text(DOMAIN).head(0, GENERATION).text(PROFILE);
    for (const sec of SECTIONS) { w.head(4, buckets[sec].length); for (const d of buckets[sec]) w.raw(d.entry); }
    const bytes = w.finish(), checked = checkProgramBytes(bytes, budget);
    return !checked.ok ? ("site" in checked ? { ok: false, reason: checked.reason, site: checked.site } : { ok: false, reason: checked.reason }) : { ok: true, bytes, pin: programPin(checked.plan), interface: programInterface(checked.plan) };
  } catch (e) { if (e instanceof ExecutionLimit) return { ok: false, reason: e.message }; throw e; }
}

const PART_ENC: Readonly<Record<CborPartKind, (v: unknown, b: Budget) => Uint8Array>> = { type: encodeType, expr: encodeExpression, reducers: encodeReducers, rule: encodeRule, callArgs: encodeCallArguments, callSources: encodeCallSources, interface: encodeInterface };
export function programDraftsIn(spec: unknown, options: ProgramDraftsOptions, budget: Budget = new Budget()): ProgramDraftsResult {
  if (typeof options !== "object" || options === null || Array.isArray(options)) return { ok: false, reason: "options must be an object" };
  const prog = progBytes(options.program), author = options.author ?? "author";
  if (prog === null || !isName(author) || !author.isWellFormed()) return { ok: false, reason: "program and author must be nonempty" };
  const enc = encodeProgramBytes(spec, budget);
  if (!enc.ok) return enc;
  const s = spec as ProgramSpec, progHex = hex(prog), drafts: AssertionDraft[] = [], ptr = (role: string, target: JsonTarget): DraftPointer => ({ role, target, context: null });
  for (const [prop, sec] of SPEC_MAP) for (const [i, item] of ((s[prop] ?? []) as readonly Record<string, unknown>[]).entries()) {
    const ps: DraftPointer[] = [ptr(DECL_ROLE, { kind: "entity", name: progHex }), ptr("section", { kind: "text", value: sec }), ptr("order", { kind: "number", numerator: i, denominator: 1 }), ptr("name", { kind: "text", value: item.name as string })];
    const fields = sec === "instruction" ? (ps.push(ptr("op", { kind: "text", value: item.op as string })), OP_FIELDS[item.op as Operation]) : SECTION_FIELDS[sec];
    for (const [k, fk] of fields) {
      const v = item[k];
      if (fk === "pin") ps.push(ptr(k, { kind: "bytes", media: PIN_MEDIA, contents: v as string }));
      else if (fk === "rel") { const [n, l] = v as RelationOperand; ps.push(ptr(k, { kind: "text", value: n })); if (l !== undefined) ps.push(ptr(`${k}Label`, { kind: "text", value: l })); }
      else if (fk === "exprs") for (const e of v as readonly Expr[]) ps.push(ptr(k, { kind: "bytes", media: CBOR_MEDIA, contents: hex(encodeExpression(e, budget)) }));
      else if (fk === "names") for (const n of v as readonly string[]) ps.push(ptr(k, { kind: "text", value: n }));
      else if (fk in PART_ENC) ps.push(ptr(k, { kind: "bytes", media: CBOR_MEDIA, contents: hex(PART_ENC[fk as CborPartKind](v, budget)) }));
      else ps.push(ptr(k, { kind: "text", value: v as string }));
    }
    drafts.push({ author, pointers: ps });
  }
  return { ok: true, drafts, pin: enc.pin, interface: enc.interface };
}
