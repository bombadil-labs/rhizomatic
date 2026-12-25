// Authoring record-form expansion into ordinary alg 2 instructions: spec/alg2/07-relations.md, 08-discovery.md and 09-programs.md.

import { Budget, ExecutionLimit } from "../budget.ts";
import { compareText } from "../value/order.ts";
import { KINDS, type ScalarKind } from "../value/rep.ts";
import type { Expr, InstructionSpec, JsonValue, ProgramSpec, RelationOperand, RuleSpec } from "./encode.ts";

export const RECORD_HEADER_FIELDS = ["author", "authored", "generation", "lower", "profile", "upper"] as const;
export type RecordHeaderField = (typeof RECORD_HEADER_FIELDS)[number];
export interface RecordSpec { readonly name: string; readonly from: string; readonly head: string; readonly fields: Readonly<Record<string, readonly [role: string, kind: ScalarKind]>>; readonly header?: readonly RecordHeaderField[] }
export type ExpandProgramResult = { readonly ok: true; readonly spec: ProgramSpec } | { readonly ok: false; readonly reason: string };

class RecordError extends Error { constructor(path: string, detail: string) { super(`${path}: ${detail}`); } }
function bad(path: string, detail: string): never { throw new RecordError(path, detail); }
function obj(raw: unknown, path: string, allowed?: readonly string[]): Record<string, unknown> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) bad(path, "must be an object");
  const o = raw as Record<string, unknown>;
  if (allowed !== undefined) for (const k of Object.keys(o)) if (!allowed.includes(k)) bad(`${path}.${k}`, `unknown field "${k}"`);
  return o;
}
function arr(raw: unknown, path: string, b: Budget, exact?: number): readonly unknown[] {
  if (!Array.isArray(raw)) bad(path, "must be an array");
  if (exact !== undefined && raw.length !== exact) bad(path, `expected length ${exact}, got ${raw.length}`);
  if (raw.length > b.limits.itemOctets) throw new ExecutionLimit(`${path} exceeds ${b.limits.itemOctets} items`);
  b.step(raw.length);
  return raw;
}
function text(raw: unknown, path: string, b: Budget): string {
  if (typeof raw !== "string" || raw.length === 0) bad(path, "must be a nonempty string");
  if (raw.length > b.limits.itemOctets) throw new ExecutionLimit(`${path} exceeds ${b.limits.itemOctets} octets`);
  if (!raw.isWellFormed()) bad(path, "contains a lone surrogate");
  return raw;
}

const row: Expr = ["row"];
const fld = (e: Expr, ...ns: string[]): Expr => ns.reduce((x, n) => ["field", x, n] as Expr, e);
const val = (...ns: string[]): Expr => fld(row, "value", ...ns);
const lit = (kind: ScalarKind, value: JsonValue): Expr => ["literal", { kind }, value];
const sameAuthorRule = (src: string, tgt: string): RuleSpec => ({
  tests: [[["case", fld(row, "sourceHeader"), lit("bool", false), src, ["case", fld(row, "targetHeader"), lit("bool", false), tgt,
    ["and", ["member", fld(["local", src], "author"), fld(row, "sourceSigners")], ["and", ["member", fld(["local", tgt], "author"), fld(row, "targetSigners")], ["eq", fld(["local", src], "author"), fld(["local", tgt], "author")]]]]], "suppress"]],
  fallback: "ignore",
});

function expandOne(r: Record<string, unknown>, rp: string, b: Budget): { readonly name: string; readonly from: string; readonly instructions: InstructionSpec[] } {
  const name = text(r.name, `${rp}.name`, b), from = text(r.from, `${rp}.from`, b), head = text(r.head, `${rp}.head`, b);
  const fObj = obj(r.fields, `${rp}.fields`), fields: [string, string, ScalarKind][] = [];
  for (const [fk, fv] of Object.entries(fObj)) {
    text(fk, `${rp}.fields.${fk}`, b);
    if (fk === "ref") bad(`${rp}.fields.ref`, 'field "ref" is reserved and always included');
    const pair = arr(fv, `${rp}.fields.${fk}`, b, 2), role = text(pair[0], `${rp}.fields.${fk}[0]`, b), kind = pair[1];
    if (typeof kind !== "string" || !(KINDS as readonly string[]).includes(kind)) bad(`${rp}.fields.${fk}[1]`, `unknown scalar kind ${JSON.stringify(kind)}`);
    fields.push([fk, role, kind as ScalarKind]);
  }
  fields.sort((a, x) => compareText(a[0], x[0], b));
  const header: RecordHeaderField[] = [];
  if (r.header !== undefined) {
    const seen = new Set<string>();
    for (const [j, h] of arr(r.header, `${rp}.header`, b).entries()) {
      if (typeof h !== "string" || !(RECORD_HEADER_FIELDS as readonly string[]).includes(h)) bad(`${rp}.header[${j}]`, `unknown header field ${JSON.stringify(h)}`);
      if (seen.has(h)) bad(`${rp}.header[${j}]`, `duplicate header field "${h}"`);
      if (Object.hasOwn(fObj, h)) bad(`${rp}.header[${j}]`, `header field "${h}" collides with fields.${h}`);
      seen.add(h); header.push(h as RecordHeaderField);
    }
    header.sort((a, x) => compareText(a, x, b));
  }
  const ins: InstructionSpec[] = [
    { name: `${name}_unit`, op: "values", type: { kind: "record", fields: [] }, rows: [["record", []]] },
    { name: `${name}_all`, op: "read", slot: from, index: "all", keys: [`${name}_unit`, "rows"] },
    { name: `${name}_ids`, op: "project", input: [`${name}_all`, "rows"], expr: ["record", [["ref", val("ref")]]] },
    { name: `${name}_ptrs`, op: "read", slot: from, index: "pointers", keys: [`${name}_ids`, "rows"] },
    { name: `${name}_heads`, op: "where", input: [`${name}_ptrs`, "rows"], expr: ["and", ["eq", val("position"), lit("number", 0)], ["eq", val("role"), lit("text", head)]] },
    { name: `${name}_cand`, op: "project", input: [`${name}_heads`, "rows"], expr: ["record", [["ref", val("ref")]]] },
    { name: `${name}_neg`, op: "values", type: { kind: "record", fields: [["role", { kind: "text" }]] }, rows: [["record", [["role", lit("text", "negates")]]]] },
    { name: `${name}_live`, op: "correct", seeds: [`${name}_cand`, "rows"], slot: from, roles: [`${name}_neg`, "rows"], headers: from, proofs: from, rule: sameAuthorRule(`${name}_src`, `${name}_tgt`) },
  ];
  let cur: RelationOperand = [`${name}_live`, "survivors"], refPath: string[] = ["ref"], fPaths: [string, string[]][] = [];
  if (fields.length > 0) {
    ins.push({ name: `${name}_live_ptrs`, op: "read", slot: from, index: "pointers", keys: [`${name}_live`, "survivors"] });
    for (const [fk, role, kind] of fields) {
      ins.push(
        { name: `${name}_f_${fk}_p`, op: "where", input: [`${name}_live_ptrs`, "rows"], expr: ["eq", val("role"), lit("text", role)] },
        { name: `${name}_f_${fk}_x`, op: "expand", input: [`${name}_f_${fk}_p`, "rows"], expr: ["extract", kind, val("target")] },
        { name: `${name}_f_${fk}`, op: "project", input: [`${name}_f_${fk}_x`, "rows"], expr: ["record", [["ref", fld(row, "left", "value", "ref")], [fk, fld(row, "value")]]] },
      );
    }
    const first = fields[0]![0];
    cur = [`${name}_f_${first}`, "rows"]; refPath = ["ref"]; fPaths = [[first, [first]]];
    for (let k = 1; k < fields.length; k += 1) {
      const fk = fields[k]![0], jn = `${name}_j${k}`;
      ins.push({ name: jn, op: "join", left: cur, right: [`${name}_f_${fk}`, "rows"], leftKey: fld(row, ...refPath), rightKey: fld(row, "ref") });
      fPaths = [...fPaths.map(([fn, p]): [string, string[]] => [fn, ["left", ...p]]), [fk, ["right", fk]]];
      refPath = ["right", "ref"]; cur = [jn, "rows"];
    }
  }
  if (header.length > 0) {
    const hn = `${name}_hdr`;
    ins.push({ name: hn, op: "join", left: cur, right: [`${name}_all`, "rows"], leftKey: fld(row, ...refPath), rightKey: val("ref") });
    fPaths = [...fPaths.map(([fn, p]): [string, string[]] => [fn, ["left", ...p]]), ...header.map((hf): [string, string[]] => [hf, ["right", "value", hf]])];
    refPath = ["right", "value", "ref"]; cur = [hn, "rows"];
  }
  const proj: [string, Expr][] = [["ref", fld(row, ...refPath)], ...fPaths.map(([fn, p]): [string, Expr] => [fn, fld(row, ...p)])];
  proj.sort((a, x) => compareText(a[0], x[0], b));
  ins.push({ name, op: "project", input: cur, expr: ["record", proj] });
  return { name, from, instructions: ins };
}

export function expandProgramSpec(raw: unknown, budget: Budget = new Budget()): ExpandProgramResult {
  try {
    const o = obj(raw, "program", ["parameters", "slots", "imports", "records", "instructions", "outputs"]);
    if (o.records === undefined) return { ok: true, spec: raw as ProgramSpec };
    const recs = arr(o.records, "records", budget), slotsList = o.slots === undefined ? [] : [...arr(o.slots, "slots", budget)];
    const slotModes = new Map<string, string>();
    for (const s of slotsList) if (typeof s === "object" && s !== null && !Array.isArray(s) && typeof (s as Record<string, unknown>).name === "string" && typeof (s as Record<string, unknown>).mode === "string") slotModes.set((s as Record<string, string>).name!, (s as Record<string, string>).mode!);
    const seen = new Set<string>(), expandedIns: InstructionSpec[] = [];
    for (let i = 0; i < recs.length; i += 1) {
      const rp = `records[${i}]`, { name, from, instructions } = expandOne(obj(recs[i], rp, ["name", "from", "head", "fields", "header"]), rp, budget);
      if (seen.has(name)) bad(`${rp}.name`, `duplicate record name "${name}"`);
      seen.add(name);
      const mode = slotModes.get(from);
      if (mode === "indexed") bad(`${rp}.from`, `slot "${from}" is declared "indexed"; records require mode "batch" (or omit it from slots)`);
      if (mode === undefined) { slotsList.push({ name: from, mode: "batch" }); slotModes.set(from, "batch"); }
      expandedIns.push(...instructions);
    }
    const userIns = o.instructions === undefined ? [] : arr(o.instructions, "instructions", budget);
    const out: Record<string, unknown> = {};
    if (o.parameters !== undefined) out.parameters = o.parameters;
    if (slotsList.length > 0 || o.slots !== undefined) out.slots = slotsList;
    if (o.imports !== undefined) out.imports = o.imports;
    out.instructions = [...expandedIns, ...userIns];
    if (o.outputs !== undefined) out.outputs = o.outputs;
    return { ok: true, spec: out as unknown as ProgramSpec };
  } catch (e) { if (e instanceof RecordError) return { ok: false, reason: e.message }; throw e; }
}
