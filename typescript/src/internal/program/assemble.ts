// Program declarations as assertions and chapter 11 assembly: spec/alg2/22-program-assertions.md.

import { reducedWithWidths, width, type Pointer, type Target } from "../assertion.ts";
import { Budget, ExecutionLimit, freshBudget, type Limits } from "../budget.ts";
import { framedItems } from "../framing.ts";
import { isIndexName } from "../request.ts";
import { equal, Writer } from "../restricted.ts";
import { inspectValue, isValue } from "../value/inspect.ts";
import type { Value, ValueInput } from "../value/rep.ts";
import { checkProgramBytes, decodeTree, DOMAIN, GENERATION, isName, PROFILE } from "./check.ts";
import { DISCOVER_MODES, encodeCallArguments, encodeCallSources, encodeExpression, encodeInterface, encodeProgramBytes, encodeReducers, encodeRule, encodeType, MATCH_MODES, OP_FIELDS, PARAM_KINDS, SECTION_FIELDS, SLOT_MODES, type Expr, type JsonTarget, type ProgramSpec, type RelationOperand, type SectionFieldKind } from "./encode.ts";
import { programInterface, programPin, type ProgramInterface } from "./plan-fields.ts";
import type { Operation, Site } from "./state.ts";
import { refusalWhy, withWhy } from "../why.ts";

export const DECL_ROLE = "rhizomatic.program.decl", CBOR_MEDIA = "application/cbor", PIN_MEDIA = "application/octet-stream";
const SECTIONS = ["param", "slot", "import", "instruction", "output"] as const;
const SPEC_MAP = [["parameters", "param"], ["slots", "slot"], ["imports", "import"], ["instructions", "instruction"], ["outputs", "output"]] as const;
const SITE_SECTION: Readonly<Record<string, DeclSection>> = Object.fromEntries(SPEC_MAP);
const ENUMS: Readonly<Record<string, readonly string[]>> = { paramKind: PARAM_KINDS, slotMode: SLOT_MODES, matchMode: MATCH_MODES, discoverMode: DISCOVER_MODES };
type CborPartKind = "type" | "expr" | "reducers" | "rule" | "callArgs" | "callSources" | "interface";
type DeclSection = (typeof SECTIONS)[number];

export type AssembleRefusal = "invalid-declaration" | "conflicting-order" | "duplicate-name" | "mixed-program" | "invalid-encoding" | "unsupported" | "invalid-program";
export interface DeclarationRow { readonly ref: Uint8Array; readonly author?: Uint8Array; readonly pointers: readonly Pointer[] }
export type AssembleResult = { readonly ok: true; readonly bytes: Uint8Array; readonly pin: Uint8Array; readonly interface: ProgramInterface } | { readonly ok: false; readonly reason: AssembleRefusal; readonly message?: string; readonly refs?: readonly string[]; readonly site?: Site };
export interface DraftPointer { readonly role: string; readonly target: JsonTarget; readonly context: null }
export interface AssertionDraft { readonly author: string; readonly pointers: readonly DraftPointer[] }
export interface ProgramDraftsOptions { readonly program: string | Uint8Array; readonly author?: string }
export type ProgramDraftsResult = { readonly ok: true; readonly drafts: readonly AssertionDraft[]; readonly pin: Uint8Array; readonly interface: ProgramInterface } | { readonly ok: false; readonly reason: string; readonly site?: Site };

const hex = (b: Uint8Array): string => Buffer.from(b.buffer, b.byteOffset, b.length).toString("hex");
const has = (xs: readonly string[], v: unknown): v is string => typeof v === "string" && xs.includes(v);
class Fault { readonly reason: AssembleRefusal; readonly message: string; readonly refs: readonly string[]; constructor(reason: AssembleRefusal, message: string, refs: readonly string[]) { this.reason = reason; this.message = message; this.refs = refs; } }
function fail(ref: string, message: string): never { throw new Fault("invalid-declaration", message, [ref]); }
export const progBytes = (p: unknown): Uint8Array | null => p instanceof Uint8Array ? (p.length > 0 ? new Uint8Array(p) : null) : typeof p === "string" && p.length > 0 && p.isWellFormed() ? new TextEncoder().encode(p) : null;

/** Checks item octets, one canonical restricted CBOR item with no trailing octets, node budget and array nesting depth. */
function checkPartFraming(kind: CborPartKind, bytes: Uint8Array, budget: Budget): boolean {
  budget.checkItemOctets(bytes.length, kind);
  const items = framedItems(bytes);
  if (items === null) return false;
  budget.checkValueNodes(items, kind); budget.spendRunNodes(items, kind);
  const checkDepth = (x: unknown, d: number): void => { budget.checkDepth(d, kind); if (Array.isArray(x)) for (const e of x) checkDepth(e, d + 1); };
  checkDepth(decodeTree(bytes).root, 1);
  return true;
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
  if (list === null) return { ok: false, reason: "invalid-declaration", message: "declarations must be a relation Value or array of rows" };
  interface Parsed { readonly ref: string; readonly name: string; readonly num: bigint; readonly den: bigint; readonly wn: number; readonly wd: number; readonly entry: Uint8Array }
  const buckets: Record<DeclSection, Parsed[]> = { param: [], slot: [], import: [], instruction: [], output: [] };
  let progId: { readonly bytes: Uint8Array; readonly ref: string } | null = null;
  try {
    budget.step(list.length);
    for (const row of list) {
      if (typeof row !== "object" || row === null || !(row.ref instanceof Uint8Array) || row.ref.length !== 32 || !Array.isArray(row.pointers)) return { ok: false, reason: "invalid-declaration", message: "invalid declaration row" };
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
          if (t.kind !== "bytes" || t.media !== CBOR_MEDIA || !(t.contents instanceof Uint8Array) || !checkPartFraming(kind, t.contents, budget)) fail(refHex, `role "${role}" has invalid ${kind} CBOR`);
          return t.contents;
        };
        const declT = one(DECL_ROLE);
        if (declT.kind !== "entity" || !(declT.name instanceof Uint8Array) || declT.name.length === 0) fail(refHex, `role "${DECL_ROLE}" must be a nonempty entity`);
        if (progId === null) progId = { bytes: declT.name, ref: refHex };
        else if (!equal(progId.bytes, declT.name)) throw new Fault("mixed-program", "declarations target different programs", [progId.ref, refHex]);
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
      } catch (e) { if (e instanceof Fault) return { ok: false, reason: e.reason, message: e.message, refs: e.refs }; if (e instanceof ExecutionLimit) return { ok: false, reason: "invalid-declaration", message: e.message, refs: [refHex] }; throw e; }
    }
    const cmpOrd = (a: Parsed, b: Parsed): number => { budget.spendArithmeticProduct(a.wn, b.wd); budget.spendArithmeticProduct(b.wn, a.wd); const l = a.num * b.den, r = b.num * a.den; return l < r ? -1 : l > r ? 1 : 0; };
    for (const sec of SECTIONS) {
      const b = buckets[sec]; b.sort((a, x) => cmpOrd(a, x) || (a.ref < x.ref ? -1 : a.ref > x.ref ? 1 : 0));
      for (let i = 1; i < b.length; i += 1) if (cmpOrd(b[i - 1]!, b[i]!) === 0) return { ok: false, reason: "conflicting-order", message: `conflicting ${sec} order`, refs: [b[i - 1]!.ref, b[i]!.ref] };
    }
    for (const group of [["param", "slot", "import", "instruction"], ["output"]] as const) {
      const seen = new Map<string, string>();
      for (const sec of group) for (const d of buckets[sec]) { const p = seen.get(d.name); if (p !== undefined) return { ok: false, reason: "duplicate-name", message: `duplicate ${sec === "output" ? "output" : "declaration"} name "${d.name}"`, refs: [p, d.ref] }; seen.set(d.name, d.ref); }
    }
    const w = new Writer(budget.limits.itemOctets); w.head(4, 8).text(DOMAIN).head(0, GENERATION).text(PROFILE);
    for (const sec of SECTIONS) { w.head(4, buckets[sec].length); for (const d of buckets[sec]) w.raw(d.entry); }
    const bytes = w.finish(), checked = checkProgramBytes(bytes, budget);
    if (!checked.ok) {
      if (!("site" in checked)) return withWhy({ ok: false, reason: checked.reason }, refusalWhy(checked));
      const top = checked.site[0], sec = top ? SITE_SECTION[top[0]] : undefined, mapped = sec ? buckets[sec][top![1]]?.ref : undefined;
      return withWhy(mapped === undefined ? { ok: false, reason: checked.reason, site: checked.site } : { ok: false, reason: checked.reason, site: checked.site, refs: [mapped] }, refusalWhy(checked));
    }
    return { ok: true, bytes, pin: programPin(checked.plan), interface: programInterface(checked.plan) };
  } catch (e) { if (e instanceof ExecutionLimit) return { ok: false, reason: "invalid-declaration", message: e.message }; throw e; }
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
