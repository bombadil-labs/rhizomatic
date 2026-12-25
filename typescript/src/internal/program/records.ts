// Authoring record-form expansion into ordinary alg 2 instructions: spec/alg2/07-relations.md, 08-discovery.md and 09-programs.md.

import { Budget, ExecutionLimit, markLimit } from "../budget.ts";
import { compareText } from "../value/order.ts";
import { KINDS, type ScalarKind } from "../value/rep.ts";
import { safeName, safeText, showAtom } from "../why.ts";
import { parseTargetJson, type Expr, type InstructionSpec, type JsonTarget, type JsonValue, type ProgramSpec, type RelationOperand, type RuleSpec } from "./encode.ts";

export const MAX_RECORDS = 256, MAX_RECORD_FIELDS = 64;
export const RECORD_HEADER_FIELDS = ["author", "authored", "generation", "lower", "profile", "upper"] as const;
export type RecordHeaderField = (typeof RECORD_HEADER_FIELDS)[number];
export type RecordFieldSpec = readonly [role: string, kind: ScalarKind] | readonly [role: string, kind: ScalarKind, "optional"];
export type RecordKeyTarget = JsonTarget | { readonly param: string } | { readonly from: string; readonly field: string };
export interface RecordKeySpec { readonly role: string; readonly target: RecordKeyTarget }
export interface RecordSpec {
  readonly name: string; readonly from: string; readonly head: string; readonly key?: RecordKeySpec;
  readonly fields: Readonly<Record<string, RecordFieldSpec>>; readonly header?: readonly RecordHeaderField[];
  readonly missing?: boolean; readonly signed?: boolean;
}
export type ExpandProgramResult = { readonly ok: true; readonly spec: ProgramSpec } | { readonly ok: false; readonly reason: string };

const HEADER_TYPES: Readonly<Record<RecordHeaderField, readonly [ScalarKind, boolean]>> = {
  author: ["key", false], authored: ["time", true], generation: ["number", false],
  lower: ["time", true], profile: ["text", false], upper: ["time", true],
};

class RecordError extends Error { constructor(message: string) { super(message); } }
function bad(path: string, detail: string): never { throw new RecordError(`${path}: ${detail}`); }
function obj(raw: unknown, path: string, allowed?: readonly string[]): Record<string, unknown> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) bad(path, "must be an object");
  const o = raw as Record<string, unknown>;
  if (allowed !== undefined) for (const k of Object.keys(o)) if (!allowed.includes(k)) bad(`${path}.${safeText(k)}`, `unknown field ${safeName(k)}`);
  return o;
}
function arr(raw: unknown, path: string, b: Budget, exact?: number): readonly unknown[] {
  if (!Array.isArray(raw)) bad(path, "must be an array");
  if (exact !== undefined && raw.length !== exact) bad(path, `expected length ${exact}, got ${raw.length}`);
  if (raw.length > b.limits.itemOctets)
    throw markLimit(new ExecutionLimit(`${path} exceeds ${b.limits.itemOctets} items`), "itemOctets", raw.length, b.limits.itemOctets, path);
  b.step(raw.length); return raw;
}
function text(raw: unknown, path: string, b: Budget): string {
  if (typeof raw !== "string" || raw.length === 0) bad(path, "must be a nonempty string");
  if (raw.length > b.limits.itemOctets)
    throw markLimit(new ExecutionLimit(`${path} exceeds ${b.limits.itemOctets} octets`), "itemOctets", raw.length, b.limits.itemOctets, path);
  if (!raw.isWellFormed()) bad(path, "contains a lone surrogate");
  return raw;
}

const row: Expr = ["row"], fld = (e: Expr, ...ns: string[]): Expr => ns.reduce((x, n) => ["field", x, n] as Expr, e);
const val = (...ns: string[]): Expr => fld(row, "value", ...ns), lit = (kind: ScalarKind, value: JsonValue): Expr => ["literal", { kind }, value];
// Chapter 08 §4: the target Ref commits to its claimed author; removing a target proof cannot undo withdrawal.
const sameAuthorRule = (src: string, tgt: string): RuleSpec => ({
  tests: [[["case", fld(row, "sourceHeader"), lit("bool", false), src, ["case", fld(row, "targetHeader"), lit("bool", false), tgt,
    ["and", ["member", fld(["local", src], "author"), fld(row, "sourceSigners")], ["eq", fld(["local", src], "author"), fld(["local", tgt], "author")]]]], "suppress"]],
  fallback: "ignore",
});

type ParsedKey =
  | { readonly role: string; readonly mode: "expr"; readonly target: Expr; readonly kind: ScalarKind | null }
  | { readonly role: string; readonly mode: "from"; readonly source: string; readonly field: string; readonly kind: ScalarKind; readonly optional: boolean };
interface ExpandCtx {
  readonly params: ReadonlyMap<string, { readonly kind: unknown; readonly type: unknown }>;
  readonly recIndex: ReadonlyMap<string, number>;
  readonly recDep: ReadonlyMap<string, string>;
  readonly recFields: ReadonlyMap<string, ReadonlyMap<string, readonly [ScalarKind, boolean]>>;
  readonly recCount: number;
  readonly index: number;
}

function parseKey(raw: unknown, rp: string, name: string, ctx: ExpandCtx, b: Budget): ParsedKey {
  const kp = `${rp}.key`, ko = obj(raw, kp, ["role", "target"]);
  const role = text(ko.role, `${kp}.role`, b), tp = `${kp}.target`, to = obj(ko.target, tp);
  if (Object.hasOwn(to, "kind")) {
    if (typeof to.kind !== "string" || !(KINDS as readonly string[]).includes(to.kind)) bad(`${tp}.kind`, `unknown scalar kind ${showAtom(to.kind)}`);
    const parsed = parseTargetJson(to, tp, b);
    if (!parsed.ok) throw new RecordError(parsed.reason);
    return { role, mode: "expr", target: ["literal", { kind: "target" }, to as JsonValue], kind: to.kind as ScalarKind };
  }
  if (Object.hasOwn(to, "param")) {
    obj(to, tp, ["param"]);
    const pn = text(to.param, `${tp}.param`, b), p = ctx.params.get(pn);
    if (p === undefined) bad(`${tp}.param`, `unknown parameter ${safeName(pn)}`);
    if (p.kind !== "value") bad(`${tp}.param`, `parameter ${safeName(pn)} must have kind "value", got ${showAtom(p.kind)}`);
    const pt = p.type;
    if (typeof pt !== "object" || pt === null || Array.isArray(pt) || Object.keys(pt).length !== 1 || typeof (pt as Record<string, unknown>).kind !== "string")
      bad(`${tp}.param`, `parameter ${safeName(pn)} must have a scalar or "target" type`);
    const pk = (pt as Record<string, unknown>).kind as string;
    if (pk !== "target" && !(KINDS as readonly string[]).includes(pk))
      bad(`${tp}.param`, `parameter ${safeName(pn)} must have a scalar or "target" type, got ${showAtom(pk)}`);
    return { role, mode: "expr", target: pk === "target" ? ["param", pn] : ["inject", pk as ScalarKind, ["param", pn]], kind: pk === "target" ? null : pk as ScalarKind };
  }
  if (Object.hasOwn(to, "from") || Object.hasOwn(to, "field")) {
    obj(to, tp, ["from", "field"]);
    const src = text(to.from, `${tp}.from`, b), field = text(to.field, `${tp}.field`, b);
    const seen = [name];
    let cur: string | undefined = src;
    while (cur !== undefined) {
      const hit = seen.indexOf(cur);
      if (hit >= 0) bad(`${tp}.from`, `cyclic key reference: ${[...seen.slice(hit), cur].map(safeName).join(" -> ")}`);
      if (seen.length > ctx.recCount) break;
      seen.push(cur); cur = ctx.recDep.get(cur);
    }
    const srcIdx = ctx.recIndex.get(src);
    if (srcIdx === undefined) bad(`${tp}.from`, `unknown record ${safeName(src)}`);
    if (srcIdx >= ctx.index) bad(`${tp}.from`, `record ${safeName(src)} is declared later at records[${srcIdx}]; declare it before ${rp}`);
    const ft = ctx.recFields.get(src)?.get(field);
    if (ft === undefined) bad(`${tp}.field`, `record ${safeName(src)} has no field ${safeName(field)}`);
    return { role, mode: "from", source: src, field, kind: ft[0], optional: ft[1] };
  }
  bad(tp, 'must be a typed target ({ kind, ... }), { param }, or { from, field }');
}

function expandOne(r: Record<string, unknown>, rp: string, ctx: ExpandCtx, b: Budget) {
  const name = text(r.name, `${rp}.name`, b), from = text(r.from, `${rp}.from`, b), head = text(r.head, `${rp}.head`, b);
  const key = r.key === undefined ? undefined : parseKey(r.key, rp, name, ctx, b);
  const fObj = obj(r.fields, `${rp}.fields`), fKeys = Object.keys(fObj);
  if (fKeys.length > MAX_RECORD_FIELDS) bad(`${rp}.fields`, `too many fields (${fKeys.length} > ${MAX_RECORD_FIELDS})`);
  const fields: [string, string, ScalarKind, boolean][] = [];
  for (const fk of fKeys) {
    const fp = `${rp}.fields.${safeText(fk)}`;
    text(fk, fp, b);
    if (fk === "ref" || fk === "head-repeated" || fk === "unsigned") bad(`${rp}.fields.${safeText(fk)}`, `field "${fk}" is reserved`);
    const spec = arr(fObj[fk], fp, b);
    if (spec.length !== 2 && spec.length !== 3) bad(fp, `expected [role, kind] or [role, kind, "optional"], got length ${spec.length}`);
    const role = text(spec[0], `${fp}[0]`, b), kind = spec[1];
    if (typeof kind !== "string" || !(KINDS as readonly string[]).includes(kind)) bad(`${fp}[1]`, `unknown scalar kind ${showAtom(kind)}`);
    if (spec.length === 3 && spec[2] !== "optional") bad(`${fp}[2]`, `expected "optional", got ${showAtom(spec[2])}`);
    fields.push([fk, role, kind as ScalarKind, spec.length === 3]);
  }
  fields.sort((a, x) => compareText(a[0], x[0], b));
  const byRole = new Map<string, string>();
  for (const [fk, role, kind] of fields) {
    const prev = byRole.get(role);
    if (prev !== undefined) bad(`${rp}.fields`, `role ${safeName(role)} is used by both ${safeName(prev)} and ${safeName(fk)}`);
    if (key !== undefined && key.kind !== null && role === key.role && kind !== key.kind)
      bad(`${rp}.fields.${safeText(fk)}`, `field ${safeName(fk)} uses key role ${safeName(role)} with kind ${safeName(kind)}, which differs from key target kind ${safeName(key.kind)}`);
    byRole.set(role, fk);
  }
  const header: RecordHeaderField[] = [];
  if (r.header !== undefined) {
    const seen = new Set<string>();
    for (const [j, h] of arr(r.header, `${rp}.header`, b).entries()) {
      if (typeof h !== "string" || !(RECORD_HEADER_FIELDS as readonly string[]).includes(h)) bad(`${rp}.header[${j}]`, `unknown header field ${showAtom(h)}`);
      if (seen.has(h)) bad(`${rp}.header[${j}]`, `duplicate header field ${safeName(h)}`);
      if (Object.hasOwn(fObj, h)) bad(`${rp}.header[${j}]`, `header field ${safeName(h)} collides with fields.${safeText(h)}`);
      seen.add(h); header.push(h as RecordHeaderField);
    }
  }
  if (r.missing !== undefined && typeof r.missing !== "boolean") bad(`${rp}.missing`, "must be a boolean");
  if (r.signed !== undefined && typeof r.signed !== "boolean") bad(`${rp}.signed`, "must be a boolean");
  const wantMissing = r.missing === true, wantSigned = r.signed === true;
  const ins: InstructionSpec[] = [], claimed: [string, string][] = [[name, `record ${safeName(name)}`]];
  const push = (spec: InstructionSpec, label = `instruction ${safeName(spec.name)}`) => { ins.push(spec); claimed.push([spec.name, label]); };
  let headerSrc: RelationOperand;
  if (key === undefined) {
    push({ name: `${name}_unit`, op: "values", type: { kind: "record", fields: [] }, rows: [["record", []]] });
    push({ name: `${name}_all`, op: "read", slot: from, index: "all", keys: [`${name}_unit`, "rows"] });
    push({ name: `${name}_ids`, op: "project", input: [`${name}_all`, "rows"], expr: ["record", [["ref", val("ref")]]] });
    push({ name: `${name}_ptrs`, op: "read", slot: from, index: "pointers", keys: [`${name}_ids`, "rows"] });
    push({ name: `${name}_heads`, op: "where", input: [`${name}_ptrs`, "rows"], expr: ["and", ["eq", val("position"), lit("number", 0)], ["eq", val("role"), lit("text", head)]] });
    push({ name: `${name}_cand`, op: "project", input: [`${name}_heads`, "rows"], expr: ["record", [["ref", val("ref")]]] });
    headerSrc = [`${name}_all`, "rows"];
  } else {
    if (key.mode === "expr") {
      push({ name: `${name}_keys`, op: "values", type: { kind: "record", fields: [["role", { kind: "text" }], ["target", { kind: "target" }]] },
        rows: [["record", [["role", lit("text", key.role)], ["target", key.target]]]] });
    } else if (key.optional) {
      push({ name: `${name}_keys_x`, op: "expand", input: [key.source, "rows"], expr: fld(row, key.field) });
      push({ name: `${name}_keys`, op: "project", input: [`${name}_keys_x`, "rows"],
        expr: ["record", [["role", lit("text", key.role)], ["target", ["inject", key.kind, fld(row, "value")]]]] });
    } else {
      push({ name: `${name}_keys`, op: "project", input: [key.source, "rows"],
        expr: ["record", [["role", lit("text", key.role)], ["target", ["inject", key.kind, fld(row, key.field)]]]] });
    }
    push({ name: `${name}_in`, op: "read", slot: from, index: "incoming", keys: [`${name}_keys`, "rows"] });
    if (key.role === head) {
      // Position 0 matches the head role rule; later pointers with the head role do not trigger a match.
      push({ name: `${name}_heads`, op: "where", input: [`${name}_in`, "rows"], expr: ["eq", val("position"), lit("number", 0)] });
    } else {
      push({ name: `${name}_ids`, op: "project", input: [`${name}_in`, "rows"], expr: ["record", [["ref", val("ref")]]] });
      push({ name: `${name}_ptrs`, op: "read", slot: from, index: "pointers", keys: [`${name}_ids`, "rows"] });
      push({ name: `${name}_heads`, op: "where", input: [`${name}_ptrs`, "rows"], expr: ["and", ["eq", val("position"), lit("number", 0)], ["eq", val("role"), lit("text", head)]] });
    }
    push({ name: `${name}_cand`, op: "project", input: [`${name}_heads`, "rows"], expr: ["record", [["ref", val("ref")]]] });
    headerSrc = [`${name}_bodies`, "rows"];
  }
  push({ name: `${name}_neg`, op: "values", type: { kind: "record", fields: [["role", { kind: "text" }]] }, rows: [["record", [["role", lit("text", "negates")]]]] });
  push({ name: `${name}_live`, op: "correct", seeds: [`${name}_cand`, "rows"], slot: from, roles: [`${name}_neg`, "rows"], headers: from, proofs: from, rule: sameAuthorRule(`${name}_src`, `${name}_tgt`) });
  claimed.push([`${name}_src`, `rule binder ${safeName(`${name}_src`)}`], [`${name}_tgt`, `rule binder ${safeName(`${name}_tgt`)}`]);
  let live: RelationOperand = [`${name}_live`, "survivors"];
  if (key !== undefined && (wantSigned || header.length > 0)) {
    push({ name: `${name}_bodies`, op: "read", slot: from, index: "body", keys: live });
  }
  if (wantSigned) {
    push({ name: `${name}_proofs`, op: "read", slot: from, index: "proof", keys: live });
    push({ name: `${name}_signed_m`, op: "match", left: headerSrc, right: [`${name}_proofs`, "rows"],
      leftKey: ["tuple", [val("ref"), val("author")]], rightKey: ["tuple", [val("ref"), val("signer")]], mode: "present" });
    push({ name: `${name}_signed`, op: "project", input: [`${name}_signed_m`, "rows"], expr: ["record", [["ref", val("ref")]]] });
    live = [`${name}_signed`, "rows"];
  }
  let cur: RelationOperand = live, refPath: string[] = ["ref"], fPaths: [string, string[]][] = [];
  if (fields.length > 0) {
    push({ name: `${name}_live_ptrs`, op: "read", slot: from, index: "pointers", keys: live });
    for (const [fk, role, kind, opt] of fields) {
      const fl = (n: string) => `field ${safeName(fk)} (${safeName(n)})`, pn = `${name}_f_${fk}_p`, xn = `${name}_f_${fk}_x`, fn = `${name}_f_${fk}`;
      const roleExpr: Expr = role === head
        ? ["and", ["eq", val("position"), lit("number", 0)], ["eq", val("role"), lit("text", role)]]
        : ["eq", val("role"), lit("text", role)];
      push({ name: pn, op: "where", input: [`${name}_live_ptrs`, "rows"], expr: roleExpr }, fl(pn));
      let extractIn = pn;
      if (key !== undefined && role === key.role && role !== head) {
        const kn = `${name}_f_${fk}_k`;
        push({ name: kn, op: "match", left: [pn, "rows"], right: [`${name}_keys`, "rows"],
          leftKey: val("target"), rightKey: fld(row, "target"), mode: "present" }, fl(kn));
        extractIn = kn;
      }
      push({ name: xn, op: "expand", input: [extractIn, "rows"], expr: ["extract", kind, val("target")] }, fl(xn));
      if (opt) {
        const sn = `${name}_f_${fk}_s`, an = `${name}_f_${fk}_a`, nn = `${name}_f_${fk}_n`;
        push({ name: sn, op: "project", input: [xn, "rows"],
          expr: ["record", [["ref", fld(row, "left", "value", "ref")], [fk, ["some", fld(row, "value")]]]] }, fl(sn));
        push({ name: an, op: "match", left: live, right: [sn, "rows"],
          leftKey: fld(row, "ref"), rightKey: fld(row, "ref"), mode: "absent" }, fl(an));
        push({ name: nn, op: "project", input: [an, "rows"], expr: ["record", [["ref", fld(row, "ref")], [fk, ["none", { kind }]]]] }, fl(nn));
        push({ name: fn, op: "union", left: [sn, "rows"], right: [nn, "rows"] }, fl(fn));
      } else {
        push({ name: fn, op: "project", input: [xn, "rows"], expr: ["record", [["ref", fld(row, "left", "value", "ref")], [fk, fld(row, "value")]]] }, fl(fn));
      }
    }
    const first = fields[0]![0];
    cur = [`${name}_f_${first}`, "rows"]; refPath = ["ref"]; fPaths = [[first, [first]]];
    for (let k = 1; k < fields.length; k += 1) {
      const fk = fields[k]![0], jn = `${name}_j${k}`;
      push({ name: jn, op: "join", left: cur, right: [`${name}_f_${fk}`, "rows"], leftKey: fld(row, ...refPath), rightKey: fld(row, "ref") });
      fPaths = [...fPaths.map(([fn, p]): [string, string[]] => [fn, ["left", ...p]]), [fk, ["right", fk]]];
      refPath = ["right", "ref"]; cur = [jn, "rows"];
    }
  }
  if (header.length > 0) {
    const hn = `${name}_hdr`;
    push({ name: hn, op: "join", left: cur, right: headerSrc, leftKey: fld(row, ...refPath), rightKey: val("ref") });
    fPaths = [...fPaths.map(([fn, p]): [string, string[]] => [fn, ["left", ...p]]), ...header.map((hf): [string, string[]] => [hf, ["right", "value", hf]])];
    refPath = ["right", "value", "ref"]; cur = [hn, "rows"];
  }
  const proj: [string, Expr][] = [["ref", fld(row, ...refPath)], ...fPaths.map(([fn, p]): [string, Expr] => [fn, fld(row, ...p)])];
  proj.sort((a, x) => compareText(a[0], x[0], b));
  ins.push({ name, op: "project", input: cur, expr: ["record", proj] });
  if (wantMissing) {
    const mRels: RelationOperand[] = [], missProj = (n: string, src: string, f: string, refE: Expr, lbl: string) =>
      (push({ name: n, op: "project", input: [src, "rows"], expr: ["record", [["field", lit("text", f)], ["ref", refE]]] }, lbl), mRels.push([n, "rows"]));
    const hasHead = fields.some(([, role]) => role === head);
    if (fields.length === 0 && !wantSigned) {
      push({ name: `${name}_missing`, op: "values", type: { kind: "record", fields: [["field", { kind: "text" }], ["ref", { kind: "ref" }]] }, rows: [] },
        `missing relation ${safeName(`${name}_missing`)}`);
    } else {
      const soloOpt = fields.length === 1 && fields[0]![3] && !hasHead && !wantSigned;
      for (const [fk, , kind, opt] of fields) {
        const ml = (n: string) => `missing field ${safeName(fk)} (${safeName(n)})`, wn = `${name}_m_${fk}_w`;
        push({ name: wn, op: "where", input: [`${name}_f_${fk}_p`, "rows"], expr: ["not", ["is", kind, val("target")]] }, ml(wn));
        const wp = soloOpt ? `${name}_missing` : opt ? `${name}_m_${fk}` : `${name}_m_${fk}_wp`;
        missProj(wp, wn, fk, val("ref"), soloOpt ? `missing relation ${safeName(wp)}` : ml(wp));
        if (!opt) {
          const an = `${name}_m_${fk}_a`, ap = `${name}_m_${fk}`;
          push({ name: an, op: "match", left: live, right: [`${name}_f_${fk}`, "rows"],
            leftKey: fld(row, "ref"), rightKey: fld(row, "ref"), mode: "absent" }, ml(an));
          missProj(ap, an, fk, fld(row, "ref"), ml(ap));
        }
      }
      if (hasHead) {
        const hp = `${name}_head_rep_p`, hn = `${name}_head_rep`;
        push({ name: hp, op: "where", input: [`${name}_live_ptrs`, "rows"],
          expr: ["and", ["gt", val("position"), lit("number", 0)], ["eq", val("role"), lit("text", head)]] }, `repeated head (${safeName(hp)})`);
        missProj(hn, hp, "head-repeated", val("ref"), `repeated head (${safeName(hn)})`);
      }
      if (wantSigned) {
        const ua = `${name}_unsigned_a`, un = fields.length === 0 ? `${name}_missing` : `${name}_unsigned`;
        push({ name: ua, op: "match", left: [`${name}_live`, "survivors"], right: live,
          leftKey: fld(row, "ref"), rightKey: fld(row, "ref"), mode: "absent" }, `unsigned (${safeName(ua)})`);
        missProj(un, ua, "unsigned", fld(row, "ref"), fields.length === 0 ? `missing relation ${safeName(un)}` : `unsigned (${safeName(un)})`);
      }
      if (mRels.length > 1) {
        let mCur = mRels[0]!;
        for (let k = 1; k < mRels.length; k += 1) {
          const last = k === mRels.length - 1, un = last ? `${name}_missing` : `${name}_mu${k}`;
          push({ name: un, op: "union", left: mCur, right: mRels[k]! }, last ? `missing relation ${safeName(un)}` : `instruction ${safeName(un)}`);
          mCur = [un, "rows"];
        }
      }
    }
  }
  const outFields = new Map<string, readonly [ScalarKind, boolean]>([
    ["ref", ["ref", false]],
    ...fields.map(([fk, , kind, opt]): [string, readonly [ScalarKind, boolean]] => [fk, [kind, opt]]),
    ...header.map((hf): [string, readonly [ScalarKind, boolean]] => [hf, HEADER_TYPES[hf]]),
  ]);
  return { name, from, keyed: key !== undefined, outFields, instructions: ins, claimed };
}

export function expandProgramSpec(raw: unknown, budget: Budget = new Budget()): ExpandProgramResult {
  try {
    const o = obj(raw, "program", ["parameters", "slots", "imports", "records", "instructions", "outputs"]);
    if (o.records === undefined) return { ok: true, spec: raw as ProgramSpec };
    const recs = arr(o.records, "records", budget);
    if (recs.length > MAX_RECORDS) bad("records", `too many records (${recs.length} > ${MAX_RECORDS})`);
    const slotsList = o.slots === undefined ? [] : [...arr(o.slots, "slots", budget)];
    const userIns = o.instructions === undefined ? [] : arr(o.instructions, "instructions", budget);
    const slotModes = new Map<string, string>(), owners = new Map<string, string>();
    const explicitSlots = new Set<string>(), autoSlotIdx = new Map<string, number>();
    const params = new Map<string, { readonly kind: unknown; readonly type: unknown }>();
    for (const [sec, list] of [["parameters", o.parameters], ["slots", slotsList], ["imports", o.imports], ["instructions", userIns]] as const) {
      if (!Array.isArray(list)) continue;
      for (let i = 0; i < list.length; i += 1) {
        const it = list[i] as Record<string, unknown> | null;
        if (typeof it === "object" && it !== null && !Array.isArray(it) && typeof it.name === "string") {
          if (!owners.has(it.name)) owners.set(it.name, `${sec}[${i}] ${safeName(it.name)}`);
          if (sec === "parameters" && !params.has(it.name)) params.set(it.name, { kind: it.kind, type: it.type });
          if (sec === "slots" && typeof it.mode === "string") { slotModes.set(it.name, it.mode); explicitSlots.add(it.name); }
        }
      }
    }
    const recIndex = new Map<string, number>(), recDep = new Map<string, string>();
    for (let i = 0; i < recs.length; i += 1) {
      const it = recs[i] as Record<string, unknown> | null;
      if (typeof it !== "object" || it === null || Array.isArray(it) || typeof it.name !== "string" || recIndex.has(it.name)) continue;
      recIndex.set(it.name, i);
      const k = it.key as Record<string, unknown> | null | undefined;
      const t = typeof k === "object" && k !== null && !Array.isArray(k) ? k.target as Record<string, unknown> | null | undefined : undefined;
      if (typeof t === "object" && t !== null && !Array.isArray(t) && typeof t.from === "string") recDep.set(it.name, t.from);
    }
    const recFields = new Map<string, ReadonlyMap<string, readonly [ScalarKind, boolean]>>();
    const expandedIns: InstructionSpec[] = [];
    for (let i = 0; i < recs.length; i += 1) {
      const rp = `records[${i}]`;
      const { name, from, keyed, outFields, instructions, claimed } = expandOne(
        obj(recs[i], rp, ["name", "from", "head", "key", "fields", "header", "missing", "signed"]), rp,
        { params, recIndex, recDep, recFields, recCount: recs.length, index: i }, budget,
      );
      const mode = slotModes.get(from);
      if (!keyed && mode === "indexed") {
        if (explicitSlots.has(from)) bad(`${rp}.from`, `slot ${safeName(from)} is declared "indexed"; records require mode "batch" (or omit it from slots)`);
        slotsList[autoSlotIdx.get(from)!] = { name: from, mode: "batch" }; slotModes.set(from, "batch");
      }
      if (mode === undefined) {
        if (owners.has(from)) bad(`${rp}.from`, `slot ${safeName(from)} collides with ${owners.get(from)}`);
        const wantMode = keyed ? "indexed" : "batch";
        autoSlotIdx.set(from, slotsList.length);
        slotsList.push({ name: from, mode: wantMode }); slotModes.set(from, wantMode); owners.set(from, `${rp}.from slot ${safeName(from)}`);
      }
      for (const [n, label] of claimed) {
        if (owners.has(n)) bad(rp, `name collision: ${label} collides with ${owners.get(n)}`);
        owners.set(n, `${rp} ${label}`);
      }
      recFields.set(name, outFields);
      expandedIns.push(...instructions);
    }
    const out: Record<string, unknown> = { ...(o.parameters !== undefined ? { parameters: o.parameters } : {}), ...(slotsList.length > 0 || o.slots !== undefined ? { slots: slotsList } : {}), ...(o.imports !== undefined ? { imports: o.imports } : {}), instructions: [...expandedIns, ...userIns], ...(o.outputs !== undefined ? { outputs: o.outputs } : {}) };
    return { ok: true, spec: out as unknown as ProgramSpec };
  } catch (e) { if (e instanceof RecordError) return { ok: false, reason: e.message }; throw e; }
}
