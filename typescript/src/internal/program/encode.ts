// Program description validation and chapter 11 CBOR encoding: spec/alg2/05-typed-bytes.md and 11-program-bytes.md.

import { markReduced, reducePair, type Target } from "../assertion.ts";
import { Budget, ExecutionLimit, limitDetail, markLimit } from "../budget.ts";
import { indexDefinitions, isIndexName, type IndexName } from "../request.ts";
import { Writer } from "../restricted.ts";
import { encodeValuePairIn } from "../value/bytes.ts";
import { makeValueIn } from "../value/construct.ts";
import { compareText } from "../value/order.ts";
import type { MatchMode, OrderDirection, ParameterKind } from "../value/plan.ts";
import { KINDS, LIST, OPTION, RECORD, SET, TARGET, TUPLE, type ScalarKind, type Value, type ValueInput, type ValueType } from "../value/rep.ts";
import { correctRuleSchemas, type RuleDisposition } from "../value/rule.ts";
import { checkProgramBytes, CORRECT_PORTS, DOMAIN, GENERATION, PROFILE } from "./check.ts";
import { programInterface, programPin, type ProgramInterface } from "./plan-fields.ts";
import { expandProgramSpec, MAX_RECORD_FIELDS, MAX_RECORDS, RECORD_HEADER_FIELDS, type RecordSpec } from "./records.ts";
import type { DiscoverMode, Operation, Site } from "./state.ts";
import { refusalWhy, safeName, safeText, withWhy } from "../why.ts";

export type RelationOperand = readonly [name: string] | readonly [name: string, label: string];
export type JsonInt = number | string;
export type JsonTarget =
  | { readonly kind: "bool"; readonly value: boolean } | { readonly kind: "text"; readonly value: string }
  | { readonly kind: "entity"; readonly name: string; readonly text?: string } | { readonly kind: "entity"; readonly text: string }
  | { readonly kind: "number"; readonly numerator: JsonInt; readonly denominator?: JsonInt } | { readonly kind: "time"; readonly microseconds: JsonInt }
  | { readonly kind: "bytes"; readonly media: string; readonly contents: string } | { readonly kind: "ref"; readonly address: string } | { readonly kind: "key"; readonly key: string }
  | { readonly kind: "external"; readonly scheme: string; readonly locator: string; readonly version: string } | { readonly kind: "occurrence"; readonly address: string; readonly position: JsonInt };
export type JsonValue = boolean | number | string | null | JsonTarget | { readonly some: JsonValue } | readonly JsonValue[] | { readonly [field: string]: JsonValue };
export type BinaryOp = "and" | "or" | "eq" | "ne" | "lt" | "le" | "gt" | "ge" | "member" | "prefix" | "occurrence" | "add" | "sub" | "mul" | "div";
export type Expr =
  | readonly ["literal", ValueType, JsonValue] | readonly ["param" | "local", string] | readonly ["row"]
  | readonly ["record", readonly (readonly [string, Expr])[]] | readonly ["tuple", readonly Expr[]]
  | readonly ["field", Expr, string | number] | readonly ["list" | "set", ValueType, readonly Expr[]]
  | readonly ["inject" | "is" | "extract", ScalarKind, Expr] | readonly ["none", ValueType]
  | readonly ["some" | "not" | "matching" | "pointer", Expr] | readonly ["case", Expr, Expr, string, Expr]
  | readonly ["if", Expr, Expr, Expr] | readonly [BinaryOp, Expr, Expr] | readonly ["exists" | "correlate", RelationOperand, Expr, Expr, Expr];
export type OrderSpec = readonly [expr: Expr, direction: OrderDirection];
export type Reducer = readonly ["count"] | readonly ["collect" | "sum" | "mean", Expr] | readonly ["list", Expr, readonly OrderSpec[]] | readonly ["first", readonly OrderSpec[]];
export type ReducerEntry = readonly [name: string, reducer: Reducer];
export interface RuleSpec { readonly tests: readonly (readonly [Expr, RuleDisposition])[]; readonly fallback: RuleDisposition }
export type CallArgSpec = { readonly name: string; readonly kind: "value"; readonly argument: Expr } | { readonly name: string; readonly kind: "relation"; readonly argument: RelationOperand };
export type OperationSpec =
  | { readonly op: "values"; readonly type: ValueType; readonly rows: readonly Expr[] }
  | { readonly op: "where" | "project" | "expand"; readonly input: RelationOperand; readonly expr: Expr }
  | { readonly op: "union"; readonly left: RelationOperand; readonly right: RelationOperand }
  | { readonly op: "match"; readonly left: RelationOperand; readonly right: RelationOperand; readonly leftKey: Expr; readonly rightKey: Expr; readonly mode: MatchMode }
  | { readonly op: "join" | "attach"; readonly left: RelationOperand; readonly right: RelationOperand; readonly leftKey: Expr; readonly rightKey: Expr }
  | { readonly op: "summarize"; readonly keys: RelationOperand; readonly input: RelationOperand; readonly group: Expr; readonly reducers: readonly ReducerEntry[] }
  | { readonly op: "walk"; readonly seeds: RelationOperand; readonly edges: RelationOperand }
  | { readonly op: "read" | "probe"; readonly slot: string; readonly index: IndexName; readonly keys: RelationOperand }
  | { readonly op: "discover"; readonly slot: string; readonly seeds: RelationOperand; readonly roles: RelationOperand; readonly mode: DiscoverMode }
  | { readonly op: "correct"; readonly seeds: RelationOperand; readonly slot: string; readonly roles: RelationOperand; readonly headers: string; readonly proofs: string; readonly rule: RuleSpec }
  | { readonly op: "call"; readonly import: string; readonly arguments: readonly CallArgSpec[]; readonly sources: readonly (readonly [string, string])[]; readonly selected: readonly string[] };
export interface ParameterSpec { readonly name: string; readonly kind: ParameterKind; readonly type: ValueType }
export interface SlotSpec { readonly name: string; readonly mode: "indexed" | "batch" }
export interface ImportSpec { readonly name: string; readonly pin: string; readonly interface: ProgramInterface }
export type InstructionSpec = { readonly name: string } & OperationSpec;
export interface OutputSpec { readonly name: string; readonly type: ValueType; readonly relation: RelationOperand }
export interface ProgramSpec { readonly parameters?: readonly ParameterSpec[]; readonly slots?: readonly SlotSpec[]; readonly imports?: readonly ImportSpec[]; readonly records?: readonly RecordSpec[]; readonly instructions?: readonly InstructionSpec[]; readonly outputs: readonly OutputSpec[] }
export type EncodeProgramResult = { readonly ok: true; readonly bytes: Uint8Array; readonly pin: Uint8Array; readonly interface: ProgramInterface } | { readonly ok: false; readonly reason: string; readonly site?: Site };

class SpecError extends Error { constructor(path: string, detail: string) { super(`${path}: ${detail}`); } }
function fail(path: string, detail: string): never { throw new SpecError(path, detail); }
const itemLim = (n: number, b: Budget, p: string, u = "octets"): never => {
  throw markLimit(new ExecutionLimit(`${p} exceeds ${b.limits.itemOctets} ${u}`), "itemOctets", n, b.limits.itemOctets, p);
};
function asObj(raw: unknown, path: string, allowed?: readonly string[], kind?: string): Record<string, unknown> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) fail(path, "must be an object");
  const o = raw as Record<string, unknown>;
  if (allowed !== undefined) for (const k of Object.keys(o)) if (!allowed.includes(k))
    fail(`${path}.${safeText(k)}`, kind ? `unknown field ${safeName(k)} for "${kind}" (allowed: ${allowed.join(", ")})` : `unknown field ${safeName(k)}`);
  return o;
}
function asArr(raw: unknown, path: string, b: Budget, exact?: number): readonly unknown[] {
  if (!Array.isArray(raw)) fail(path, "must be an array");
  if (exact !== undefined && raw.length !== exact) fail(path, `expected length ${exact}, got ${raw.length}`);
  if (raw.length > b.limits.itemOctets) itemLim(raw.length, b, path, "items");
  b.step(raw.length);
  return raw;
}
function checkText(raw: unknown, path: string, b: Budget, allowEmpty = false): string {
  if (typeof raw !== "string") fail(path, "must be a string");
  if (!allowEmpty && raw.length === 0) fail(path, "must be a nonempty string");
  if (raw.length > b.limits.itemOctets) itemLim(raw.length, b, path);
  for (let i = 0; i < raw.length;) { const cp = raw.codePointAt(i)!; if (cp >= 0xd800 && cp <= 0xdfff) fail(path, "contains a lone surrogate"); i += cp > 0xffff ? 2 : 1; }
  return raw;
}
function parseHex(raw: unknown, path: string, b: Budget, exact?: number, allowEmpty = false): Uint8Array {
  if (typeof raw !== "string") fail(path, "must be lowercase hex");
  if (raw.length > b.limits.itemOctets * 2) itemLim(Math.ceil(raw.length / 2), b, path);
  if ((!allowEmpty && raw.length === 0) || raw.length % 2 !== 0 || !/^[0-9a-f]*$/.test(raw)) {
    const exp = exact !== undefined ? `${exact} octets (${exact * 2} lowercase hex chars)` : allowEmpty ? "lowercase hex" : "nonempty lowercase hex";
    fail(path, `must be ${exp}`);
  }
  const bytes = new Uint8Array(Buffer.from(raw, "hex"));
  if (exact !== undefined && bytes.length !== exact) fail(path, `must be ${exact} octets, got ${bytes.length}`);
  return bytes;
}
function parseBigInt(raw: unknown, path: string, b: Budget): bigint {
  if (typeof raw === "number" && Number.isSafeInteger(raw)) return BigInt(raw);
  if (typeof raw === "string") {
    if (raw.length > b.limits.itemOctets * 3) itemLim(Math.ceil(raw.length / 3), b, path);
    if (/^-?[0-9]+$/.test(raw)) return BigInt(raw);
  }
  fail(path, "must be a safe integer or decimal integer string");
}
function numberTarget(n: bigint, d: bigint, path: string, b: Budget): Target {
  if (d === 0n) fail(path, "denominator must not be 0");
  const [numerator, denominator] = reducePair(n, d, b), t: Target = { kind: "number", numerator, denominator };
  return d !== 1n && d !== -1n && n !== 0n ? markReduced(t, b) : t;
}
function parseNumber(raw: unknown, path: string, b: Budget): Target {
  if (typeof raw === "number" && Number.isSafeInteger(raw)) return { kind: "number", numerator: BigInt(raw), denominator: 1n };
  if (typeof raw === "string") {
    if (raw.length > b.limits.itemOctets * 3) itemLim(Math.ceil(raw.length / 3), b, path);
    const m = /^(-?[0-9]+)(?:\/(-?[0-9]+))?$/.exec(raw);
    if (m !== null) return numberTarget(BigInt(m[1]!), m[2] === undefined ? 1n : BigInt(m[2]), path, b);
  }
  fail(path, 'must be a safe integer, decimal integer string, or rational string "n/d"');
}
function oneOf<T extends string>(raw: unknown, values: readonly T[], path: string, what: string): T {
  if (typeof raw !== "string" || !(values as readonly string[]).includes(raw)) fail(path, `unknown ${what} ${JSON.stringify(raw)}`);
  return raw as T;
}
function sortedPairs(raw: unknown, path: string, b: Budget): readonly (readonly [string, unknown, number])[] {
  const entries = asArr(raw, path, b).map((e, i) => { const p = asArr(e, `${path}[${i}]`, b, 2); return [checkText(p[0], `${path}[${i}][0]`, b, true), p[1], i] as const; });
  entries.sort((x, y) => compareText(x[0], y[0], b));
  for (let i = 1; i < entries.length; i += 1) if (compareText(entries[i - 1]![0], entries[i]![0], b) === 0) fail(path, `duplicate record field "${entries[i]![0]}"`);
  return entries;
}
function writeSeq(w: Writer, raw: unknown, path: string, b: Budget, each: (item: unknown, p: string) => void, optional = false): void {
  const list = optional && raw === undefined ? [] : asArr(raw, path, b);
  w.head(4, list.length);
  for (let i = 0; i < list.length; i += 1) each(list[i], `${path}[${i}]`);
}

const TARGET_FIELDS: Readonly<Record<ScalarKind, readonly string[]>> = {
  bool: ["kind", "value"], number: ["kind", "numerator", "denominator"], text: ["kind", "value"], bytes: ["kind", "media", "contents"],
  time: ["kind", "microseconds"], entity: ["kind", "name", "text"], ref: ["kind", "address"], key: ["kind", "key"],
  external: ["kind", "scheme", "locator", "version"], occurrence: ["kind", "address", "position"],
};
const utf8Enc = new TextEncoder();
function parseEntityTarget(o: Record<string, unknown>, path: string, b: Budget): Uint8Array {
  const hasName = Object.hasOwn(o, "name"), hasText = Object.hasOwn(o, "text");
  if (!hasName && !hasText) fail(path, 'entity target must provide "name" (hex) or "text" (UTF-8)');
  const fromName = hasName ? parseHex(o.name, `${path}.name`, b) : null;
  let fromText: Uint8Array | null = null;
  if (hasText) {
    fromText = utf8Enc.encode(checkText(o.text, `${path}.text`, b));
    if (fromText.length > b.limits.itemOctets) itemLim(fromText.length, b, `${path}.text`);
  }
  if (fromName !== null && fromText !== null && Buffer.compare(fromName, fromText) !== 0) {
    fail(path, 'entity "name" and "text" encode different bytes');
  }
  return fromName ?? fromText!;
}
function parseStructScalar(kind: "bytes" | "external" | "occurrence", o: Record<string, unknown>, path: string, b: Budget): Target {
  if (kind === "bytes") return { kind, media: checkText(o.media, `${path}.media`, b), contents: parseHex(o.contents, `${path}.contents`, b, undefined, true) };
  if (kind === "external") return { kind, scheme: checkText(o.scheme, `${path}.scheme`, b, true), locator: checkText(o.locator, `${path}.locator`, b, true), version: checkText(o.version, `${path}.version`, b, true) };
  const pos = parseBigInt(o.position, `${path}.position`, b);
  return pos < 0n ? fail(`${path}.position`, "must be nonnegative") : { kind, address: parseHex(o.address, `${path}.address`, b, 32), position: pos };
}
const isPlainObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
function parseScalarBody(kind: ScalarKind, o: Record<string, unknown>, path: string, b: Budget): Target {
  if (kind === "bytes" || kind === "external" || kind === "occurrence") return parseStructScalar(kind, o, path, b);
  if (kind === "number") {
    const num = parseBigInt(o.numerator, `${path}.numerator`, b);
    return numberTarget(num, o.denominator === undefined ? 1n : parseBigInt(o.denominator, `${path}.denominator`, b), `${path}.denominator`, b);
  }
  if (kind === "entity") return { kind, name: parseEntityTarget(o, path, b) };
  if (kind === "bool") return typeof o.value === "boolean" ? { kind, value: o.value } : fail(`${path}.value`, "must be boolean");
  if (kind === "text") return { kind, value: checkText(o.value, `${path}.value`, b, true) };
  if (kind === "time") return { kind, microseconds: parseBigInt(o.microseconds, `${path}.microseconds`, b) };
  if (kind === "ref") return { kind, address: parseHex(o.address, `${path}.address`, b, 32) };
  return { kind, key: parseHex(o.key, `${path}.key`, b, 32) };
}
function parseTypedObj(kind: ScalarKind, o: Record<string, unknown>, path: string, b: Budget): Target {
  if (o.kind !== kind) fail(`${path}.kind`, `must be "${kind}"`);
  asObj(o, path, TARGET_FIELDS[kind], kind);
  return parseScalarBody(kind, o, path, b);
}
function parseTarget(raw: unknown, path: string, b: Budget): Target {
  const o = asObj(raw, path);
  return parseTypedObj(oneOf(o.kind, KINDS, `${path}.kind`, "scalar kind"), o, path, b);
}
/** Parses a typed JSON value guided by an already depth-checked ValueType. */
function parseJsonValue(raw: unknown, ty: ValueType, path: string, b: Budget): ValueInput {
  b.step(1);
  switch (ty.kind) {
    case "target": return parseTarget(raw, path, b);
    case "option": {
      if (raw === null) return { kind: "none" };
      const o = asObj(raw, path, ["some"]);
      if (!Object.hasOwn(o, "some")) fail(path, 'option must be null or {"some": value}');
      return { kind: "some", value: parseJsonValue(o.some, ty.of, `${path}.some`, b) };
    }
    case "list": return asArr(raw, path, b).map((x, i) => parseJsonValue(x, ty.of, `${path}[${i}]`, b));
    case "set": {
      const seen = new Set<string>();
      return asArr(raw, path, b).map((x, i) => {
        const p = `${path}[${i}]`, v = parseJsonValue(x, ty.of, p, b), m = makeValueIn(ty.of, v, b);
        if (!m.ok) fail(p, "invalid literal value");
        const k = Buffer.from(encodeValuePairIn(m.value, b).bytes).toString("hex");
        if (seen.has(k)) fail(p, "duplicate element in set");
        seen.add(k); return v;
      });
    }
    case "tuple": return asArr(raw, path, b, ty.items.length).map((x, i) => parseJsonValue(x, ty.items[i]!, `${path}[${i}]`, b));
    case "record": { const o = asObj(raw, path, ty.fields.map(([n]) => n)); return ty.fields.map(([n, t]) => Object.hasOwn(o, n) ? [n, parseJsonValue(o[n], t, `${path}.${n}`, b)] as const : fail(`${path}.${n}`, `missing field "${n}"`)); }
    case "bool": return typeof raw === "boolean" ? { kind: "bool", value: raw } : fail(path, "must be boolean");
    case "number": return isPlainObj(raw) ? parseTypedObj("number", raw, path, b) : parseNumber(raw, path, b);
    case "text": return { kind: "text", value: checkText(raw, path, b, true) };
    case "time": return isPlainObj(raw) ? parseTypedObj("time", raw, path, b) : { kind: "time", microseconds: parseBigInt(raw, path, b) };
    case "entity": return isPlainObj(raw) ? parseTypedObj("entity", raw, path, b) : { kind: "entity", name: parseHex(raw, path, b) };
    case "ref": return isPlainObj(raw) ? parseTypedObj("ref", raw, path, b) : { kind: "ref", address: parseHex(raw, path, b, 32) };
    case "key": return isPlainObj(raw) ? parseTypedObj("key", raw, path, b) : { kind: "key", key: parseHex(raw, path, b, 32) };
    case "bytes": case "external": case "occurrence": {
      const o = asObj(raw, path);
      if (Object.hasOwn(o, "kind")) return parseTypedObj(ty.kind, o, path, b);
      return parseStructScalar(ty.kind, asObj(o, path, TARGET_FIELDS[ty.kind].slice(1)), path, b);
    }
  }
}

export function parseTargetJson(raw: unknown, path: string, b: Budget): { readonly ok: true; readonly target: Target } | { readonly ok: false; readonly reason: string } {
  try { return { ok: true, target: parseTarget(raw, path, b) }; } catch (e) { if (e instanceof SpecError) return { ok: false, reason: e.message }; throw e; }
}
export function parseValueJson(type: ValueType, raw: unknown, path: string, b: Budget): { readonly ok: true; readonly value: Value } | { readonly ok: false; readonly reason: string } {
  try { const ty = writeType(new Writer(b.limits.itemOctets), type, `${path}.type`, b, 1), m = makeValueIn(ty, parseJsonValue(raw, ty, path, b), b); return m.ok ? { ok: true, value: m.value } : { ok: false, reason: `${path}: invalid value` }; }
  catch (e) { if (e instanceof SpecError) return { ok: false, reason: e.message }; throw e; }
}

function writeType(w: Writer, raw: unknown, path: string, b: Budget, level: number): ValueType {
  b.checkDepth(level, path); b.step(1);
  const o = asObj(raw, path), kind = o.kind;
  if (typeof kind !== "string") fail(`${path}.kind`, "must be a type kind string");
  if (kind === "target") { asObj(o, path, ["kind"]); w.head(0, TARGET); return { kind: "target" }; }
  const sk = KINDS.indexOf(kind as ScalarKind);
  if (sk >= 0) { asObj(o, path, ["kind"]); w.head(0, sk); return { kind: KINDS[sk]! }; }
  if (kind === "option" || kind === "list" || kind === "set") { asObj(o, path, ["kind", "of"]); w.head(4, 2).head(0, kind === "option" ? OPTION : kind === "list" ? LIST : SET); return { kind, of: writeType(w, o.of, `${path}.of`, b, level + 1) }; }
  if (kind === "record") { asObj(o, path, ["kind", "fields"]); const es = sortedPairs(o.fields, `${path}.fields`, b); w.head(4, 2).head(0, RECORD).head(4, es.length); return { kind: "record", fields: es.map(([n, ft, i]) => { w.head(4, 2).text(n); return [n, writeType(w, ft, `${path}.fields[${i}][1]`, b, level + 1)] as const; }) }; }
  if (kind === "tuple") { asObj(o, path, ["kind", "items"]); const xs = asArr(o.items, `${path}.items`, b); if (xs.length === 0) { w.head(4, 2).head(0, RECORD).head(4, 0); return { kind: "record", fields: [] }; } w.head(4, 2).head(0, TUPLE).head(4, xs.length); return { kind: "tuple", items: xs.map((t, i) => writeType(w, t, `${path}.items[${i}]`, b, level + 1)) }; }
  fail(`${path}.kind`, `unknown type kind ${JSON.stringify(kind)}`);
}
function writeRel(w: Writer, raw: unknown, path: string, b: Budget): void {
  const arr = asArr(raw, path, b);
  if (arr.length !== 1 && arr.length !== 2) fail(path, "relation operand must be [name] or [name, label]");
  w.head(4, arr.length).text(checkText(arr[0], `${path}[0]`, b));
  if (arr.length === 2) w.text(checkText(arr[1], `${path}[1]`, b));
}

type FieldKind = "expr" | "exprs" | "exprs1" | "type" | "name" | "names" | "scalar" | "selector" | "fields" | "rel" | "index" | "matchMode" | "discoverMode" | "reducers" | "rule" | "callArgs" | "callSources";
const BIN: readonly FieldKind[] = ["expr", "expr"];
export const ENUMS = {
  paramKind: ["value", "relation"],
  slotMode: ["indexed", "batch"],
  matchMode: ["present", "absent"],
  discoverMode: ["whole", "whole-and-parts"],
  orderDirection: ["asc", "desc"],
  disposition: ["ignore", "dispute", "suppress"],
} as const;
const DIRECTIONS = ENUMS.orderDirection, DISPOSITIONS = ENUMS.disposition;
const PARAM_KINDS = ENUMS.paramKind, SLOT_MODES = ENUMS.slotMode;
const MATCH_MODES = ENUMS.matchMode, DISCOVER_MODES = ENUMS.discoverMode;
const EXPR_TABLE: Readonly<Record<string, readonly FieldKind[]>> = {
  row: [], param: ["name"], local: ["name"], not: ["expr"], some: ["expr"], none: ["type"],
  record: ["fields"], tuple: ["exprs1"], field: ["expr", "selector"], list: ["type", "exprs"], set: ["type", "exprs"],
  inject: ["scalar", "expr"], is: ["scalar", "expr"], extract: ["scalar", "expr"], case: ["expr", "expr", "name", "expr"], if: ["expr", "expr", "expr"],
  and: BIN, or: BIN, eq: BIN, ne: BIN, lt: BIN, le: BIN, gt: BIN, ge: BIN, member: BIN, prefix: BIN, occurrence: BIN, add: BIN, sub: BIN, mul: BIN, div: BIN,
  matching: ["expr"], pointer: ["expr"], exists: ["rel", "expr", "expr", "expr"], correlate: ["rel", "expr", "expr", "expr"],
};
const REDUCER_TABLE: Readonly<Record<string, readonly ("expr" | "order")[]>> = {
  count: [], collect: ["expr"], list: ["expr", "order"], first: ["order"], sum: ["expr"], mean: ["expr"],
};
const OP_FIELDS: Readonly<Record<Operation, readonly (readonly [string, FieldKind])[]>> = {
  values: [["type", "type"], ["rows", "exprs"]], where: [["input", "rel"], ["expr", "expr"]], project: [["input", "rel"], ["expr", "expr"]],
  expand: [["input", "rel"], ["expr", "expr"]], union: [["left", "rel"], ["right", "rel"]],
  match: [["left", "rel"], ["right", "rel"], ["leftKey", "expr"], ["rightKey", "expr"], ["mode", "matchMode"]],
  join: [["left", "rel"], ["right", "rel"], ["leftKey", "expr"], ["rightKey", "expr"]],
  attach: [["left", "rel"], ["right", "rel"], ["leftKey", "expr"], ["rightKey", "expr"]],
  summarize: [["keys", "rel"], ["input", "rel"], ["group", "expr"], ["reducers", "reducers"]], walk: [["seeds", "rel"], ["edges", "rel"]],
  read: [["slot", "name"], ["index", "index"], ["keys", "rel"]], probe: [["slot", "name"], ["index", "index"], ["keys", "rel"]],
  discover: [["slot", "name"], ["seeds", "rel"], ["roles", "rel"], ["mode", "discoverMode"]],
  correct: [["seeds", "rel"], ["slot", "name"], ["roles", "rel"], ["headers", "name"], ["proofs", "name"], ["rule", "rule"]],
  call: [["import", "name"], ["arguments", "callArgs"], ["sources", "callSources"], ["selected", "names"]],
};
const OP_ROW_SHAPES: Readonly<Record<Operation, string | Readonly<Record<string, ValueType>>>> = {
  values: "declared type (record or tuple)",
  where: "same row type as input",
  project: "result type of expr (record or tuple)",
  expand: "{ left: inputRow, value: elem } for Option/Set; { left: inputRow, position: number, value: elem } for List",
  union: "same row type as left and right",
  match: "same row type as left",
  join: "{ left: leftRow, right: rightRow }",
  attach: "{ left: leftRow, right: Option(rightRow) }",
  summarize: "{ key: groupKey, ...reducers } (count: number; collect: Set; list: List; first/sum/mean: Option)",
  walk: "{ vertex: V } (seeds: Set({ vertex: V }), edges: Set({ from: V, to: V }))",
  read: "{ key: indexKey, value: indexRow }",
  probe: "{ component: text, disposition: text, key: indexKey, qualification: text }",
  discover: "pointer row { context, position, ref, role, target } (seeds: Set({ ref }), roles: Set({ role }))",
  correct: CORRECT_PORTS,
  call: "declared output type of each selected label",
};
const OP_NON_INDEX_SLOT_MODE: Partial<Readonly<Record<Operation, string>>> = {
  discover: "indexed or batch",
  correct: "indexed or batch (for slot, headers, proofs)",
  call: "batch caller slot supplies batch or indexed child slot; indexed supplies indexed only",
};
export const authorReference = () => {
  const indexes = indexDefinitions();
  const batchIndexes = Object.entries(indexes).filter(([, d]) => d.slotMode === "batch").map(([n]) => n);
  const anyIndexes = Object.entries(indexes).filter(([, d]) => d.slotMode !== "batch").map(([n]) => n);
  const idxSlotMode = `batch for [${batchIndexes.join(", ")}]; indexed or batch for [${anyIndexes.join(", ")}]`;
  return {
    sections: ["parameters", "slots", "imports", "records", "instructions", "outputs"],
    enums: { ...ENUMS, recordHeaderField: [...RECORD_HEADER_FIELDS] },
    notes: {
      records: "Record types and record expressions use [name, x] pairs; record literal values use JSON objects.",
      relations: "Relation operands are [name] for a relation parameter or [name, label] for an earlier instruction result.",
      indexRows: "read returns Set({ key, value }) using the index key and row types below; probe returns Set({ component, disposition, key, qualification }).",
      values: [
        "In output, bool, text and safe integers stay plain JSON; every other scalar value (entity, ref, key, time, non-safe or rational number,",
        'bytes, external, occurrence) and every target prints as {"kind", ...} matching drafts (numbers use "numerator"/"denominator"; times use',
        '"microseconds"; entity "name" hex and "text" UTF-8 are two spellings of the same bytes, and output adds "text" when clean UTF-8). Options',
        'are null or {"some": value}. A record or an option in an answer is read by the output type; a record with fields named "kind" and "name"',
        "prints like a typed scalar, and only the output type tells them apart. Every printed value parses back on input (--input and literals also",
        "accept shorthand strings for number/time/ref/key/entity and bare objects for bytes/external/occurrence). Fractions are reduced on the way in",
        "(gcd, sign on the numerator), so what is stored and printed can differ in spelling from what was written (18/1000 is stored and printed as 9/500).",
        "Two spellings of the same number in a set literal are duplicates and are refused (1/2 and 2/4; 2 and 4/2).",
      ].join(" "),
    },
    operations: Object.fromEntries(Object.entries(OP_FIELDS).map(([op, fs]) => {
      const slotMode = op === "read" || op === "probe" ? idxSlotMode : OP_NON_INDEX_SLOT_MODE[op as Operation];
      return [op, { fields: Object.fromEntries(fs), results: op === "correct" ? Object.keys(CORRECT_PORTS) : op === "call" ? "selected output labels of import" : ["rows"], rowShape: OP_ROW_SHAPES[op as Operation], ...(slotMode === undefined ? {} : { slotMode }) }];
    })),
    correctRule: {
      ...correctRuleSchemas(),
      forms: {
        testRow: "pair (with whichever endpoint fields the rule reads)",
        matching: "predicate sees predicateRow { p: pointer, pair }",
        pointer: "predicate sees predicateRow { p: pointer, pair }",
        exists: "leftKey sees pair; rightKey sees relation row; predicate sees { left: pair, right: relationRow }",
        correlate: "leftKey sees predicateRow { p, pair }; rightKey sees relation row; predicate sees { left: predicateRow, right: relationRow }",
      },
    },
    slotModes: {
      batch: { requiredByIndexes: batchIndexes, alsoServesIndexes: anyIndexes, alsoServesOps: ["discover", "correct", "call(indexed|batch)"], runInputRequires: { batch: true } },
      indexed: { servesIndexes: anyIndexes, alsoServesOps: ["discover", "correct", "call(indexed)"] },
    },
    records: {
      entry: {
        name: "output relation name",
        from: 'source slot name (auto-declared "indexed" if all records on it are keyed, else "batch"; an explicit "indexed" slot is refused for unkeyed records)',
        head: "pointer role required at position 0",
        key: 'optional { role, target } for indexed lookup via `incoming`; target is a typed target ({ kind, ... }), { param: "<valueParam>" }, or { from: "<earlierRecord>", field: "<field>" }',
        fields: '{ [fieldName]: [role, scalarKind] | [role, scalarKind, "optional"] } (ref, head-repeated, unsigned reserved; unique roles)',
        header: 'optional array of extra header fields (e.g. ["author"])',
        missing: "optional boolean; emits <name>_missing { field, ref } for unsigned (with signed), absent required fields, wrong kinds, or repeated head",
        signed: "optional boolean; when true, keeps only assertions with a valid proof by their claimed author (co-signer proofs alone do not count)",
      },
      limits: { maxRecords: MAX_RECORDS, maxFieldsPerRecord: MAX_RECORD_FIELDS },
      semantics: [
        "By default a record lists every body in the slot whose position-0 pointer has role `head`, signed or not. With `key: { role, target }`, the record",
        "reads only bodies holding a pointer with that role to that target through the `incoming` index (at position 0 only when key.role equals head, at",
        "any position otherwise, still requiring `head` at position 0) and applies the same withdrawal, signed, field, optional and missing rules; when a",
        "field uses key.role (for key.role != head), it extracts only values matching the requested key target(s), and its scalar kind must match the key",
        "target's kind when statically known (a `target`-typed parameter checks kind only at run time, where a mismatched runtime target yields no extracted",
        "value for that field). A keyed record's coverage proves absence",
        "only for the queried (role, target) keys in the bound containers, not container-wide. The `author` header field is the claimed",
        'author. With "signed": true, the record keeps only assertions that carry a valid proof by their claimed author (another key\'s proof alone does not',
        'count); when "missing": true is also set, each standing assertion without such a proof emits { field: "unsigned", ref } in <name>_missing.',
        'A "negates" withdrawal counts when its own author signed it and equals the target\'s claimed author (removing a target proof cannot undo withdrawal);',
        'with "signed": true, an unsigned body gives no row whether or not it is withdrawn (and a withdrawn unsigned body is not standing, so it is not in',
        "<name>_missing). At most one field may use the `head` role, and it reads position 0 only (later pointers with the `head` role are ignored by that",
        'field and reported as field "head-repeated" in <name>_missing when "missing": true); any two fields sharing a role (including `head`) are refused.',
        "Rows have shape { ref, ...header, ...fields }. A required field [role, kind] omits assertions lacking it or with only wrong target kinds.",
        'An optional field [role, kind, "optional"] has type Option(kind) (null or {"some": v}); absent or wrong-kind assertions still yield a row with',
        'null. When "missing": true, any wrong-kind pointer on a required or optional field emits { field, ref } in <name>_missing. A non-head role',
        "occurring multiple times yields one row per value.",
      ].join(" "),
      reservedNames: [
        "Each record <name> reserves field names `ref`, `head-repeated` and `unsigned` and instructions <name>, <name>_unit, <name>_all, <name>_ids,",
        "<name>_ptrs, <name>_heads, <name>_cand, <name>_neg, <name>_live, <name>_live_ptrs, <name>_f_<field>, <name>_f_<field>_p, <name>_f_<field>_x,",
        "(keyed) <name>_keys, <name>_keys_x, <name>_in, <name>_bodies and <name>_f_<field>_k,",
        "(optional) <name>_f_<field>_s, <name>_f_<field>_a, <name>_f_<field>_n, <name>_j<k>, <name>_hdr, rule binders <name>_src and <name>_tgt,",
        "(when signed is true) <name>_proofs, <name>_signed_m and <name>_signed, and (when missing is true) <name>_missing, <name>_m_<field>,",
        "<name>_m_<field>_a, <name>_m_<field>_w, <name>_m_<field>_wp, <name>_head_rep_p, <name>_head_rep, <name>_unsigned_a, <name>_unsigned and",
        "<name>_mu<k>; none may collide with any parameter, slot, import, instruction, other record, or field (e.g. `a` and `a_p`).",
      ].join(" "),
      inspect: "Use `author --spec <json> --expand` to print the expanded program description.",
    },
    compare: {
      verdicts: 'Output in run --input "answers" (default --verdict when sole answer): Set({ question: Q, verdict: V }).',
      support: 'Output in run --input "candidates" (default --support when sole candidate): Set({ question: Q, verdict: V, witness: W }).',
      rules: 'Before and after exports must share identical Q, V and W types and distinct verdict/support labels. CLI fixes witness unit to "witness".',
    },
    runInput: {
      imports: 'Array of .cbor paths for --program runs; relative paths resolve from the directory of the --input JSON file, not CWD. Cannot be used with --pin (imports resolve from --from).',
      batch: 'Set "batch": true whenever the program declares any slot with mode "batch" (including slots declared by records).',
    },
    expressions: { literal: ["type", "value"], ...EXPR_TABLE }, reducers: REDUCER_TABLE, scalarKinds: [...KINDS], indexes,
  };
};

function writeVal(w: Writer, kind: FieldKind, v: unknown, p: string, b: Budget, level: number): void {
  switch (kind) {
    case "expr": writeExpr(w, v, p, b, level); break;
    case "exprs": writeSeq(w, v, p, b, (e, ep) => writeExpr(w, e, ep, b, level)); break;
    case "exprs1": { const xs = asArr(v, p, b); if (xs.length === 0) fail(p, "tuple must be nonempty; use an empty record"); w.head(4, xs.length); xs.forEach((e, i) => writeExpr(w, e, `${p}[${i}]`, b, level)); break; }
    case "type": writeType(w, v, p, b, level); break;
    case "name": w.text(checkText(v, p, b)); break;
    case "names": writeSeq(w, v, p, b, (s, sp) => w.text(checkText(s, sp, b))); break;
    case "scalar": w.head(0, KINDS.indexOf(oneOf(v, KINDS, p, "scalar kind"))); break;
    case "selector":
      if (typeof v === "number" && Number.isSafeInteger(v) && v >= 0) w.head(0, v);
      else if (typeof v === "string") w.text(checkText(v, p, b, true));
      else fail(p, "selector must be a field name or nonnegative integer");
      break;
    case "fields": { const es = sortedPairs(v, p, b); w.head(4, es.length); for (const [n, e, i] of es) { w.head(4, 2).text(n); writeExpr(w, e, `${p}[${i}][1]`, b, level); } break; }
    case "rel": writeRel(w, v, p, b); break;
    case "index": if (!isIndexName(v)) fail(p, `unknown index ${JSON.stringify(v)}`); w.text(v); break;
    case "matchMode": w.text(oneOf(v, MATCH_MODES, p, "match mode")); break;
    case "discoverMode": w.text(oneOf(v, DISCOVER_MODES, p, "discover mode")); break;
    case "reducers": writeReducers(w, v, p, b); break;
    case "rule": writeRule(w, v, p, b); break;
    case "callArgs": writeCallArgs(w, v, p, b); break;
    case "callSources": writeCallSources(w, v, p, b); break;
  }
}
function writeExpr(w: Writer, raw: unknown, path: string, b: Budget, level: number): void {
  b.checkDepth(level, path); b.step(1);
  const arr = asArr(raw, path, b);
  if (arr.length === 0 || typeof arr[0] !== "string") fail(path, "expression must start with a tag string");
  const tag = arr[0];
  if (tag === "literal") {
    if (arr.length !== 3) fail(path, 'literal requires ["literal", type, value]');
    const ty = writeType(new Writer(b.limits.itemOctets), arr[1], `${path}[1]`, b, level + 1);
    const made = makeValueIn(ty, parseJsonValue(arr[2], ty, `${path}[2]`, b), b);
    if (!made.ok) fail(`${path}[2]`, "invalid literal value");
    w.head(4, 2).text("literal").raw(encodeValuePairIn(made.value, b).bytes);
    return;
  }
  if (!Object.hasOwn(EXPR_TABLE, tag)) fail(path, `unknown expression tag ${JSON.stringify(tag)}`);
  const spec = EXPR_TABLE[tag]!;
  if (arr.length !== 1 + spec.length) fail(path, `${tag} expects ${spec.length} argument(s), got ${arr.length - 1}`);
  w.head(4, arr.length).text(tag);
  spec.forEach((kind, i) => writeVal(w, kind, arr[i + 1], `${path}[${i + 1}]`, b, level + 1));
}
function writeReducers(w: Writer, raw: unknown, path: string, b: Budget): void {
  writeSeq(w, raw, path, b, (item, p) => {
    const pair = asArr(item, p, b, 2), red = asArr(pair[1], `${p}[1]`, b);
    if (red.length === 0 || typeof red[0] !== "string" || !Object.hasOwn(REDUCER_TABLE, red[0])) fail(`${p}[1]`, `unknown reducer ${JSON.stringify(red[0])}`);
    const tag = red[0], spec = REDUCER_TABLE[tag]!;
    if (red.length !== 1 + spec.length) fail(`${p}[1]`, `${tag} expects ${spec.length} argument(s)`);
    w.head(4, 2).text(checkText(pair[0], `${p}[0]`, b, true)).head(4, red.length).text(tag);
    spec.forEach((k, j) => k === "expr" ? writeExpr(w, red[j + 1], `${p}[1][${j + 1}]`, b, 1)
      : writeSeq(w, red[j + 1], `${p}[1][${j + 1}]`, b, (it, ip) => { const op = asArr(it, ip, b, 2); w.head(4, 2); writeExpr(w, op[0], `${ip}[0]`, b, 1); w.text(oneOf(op[1], DIRECTIONS, `${ip}[1]`, "order direction")); }));
  });
}
function writeRule(w: Writer, raw: unknown, path: string, b: Budget): void {
  const o = asObj(raw, path, ["tests", "fallback"]);
  w.head(4, 2);
  writeSeq(w, o.tests, `${path}.tests`, b, (it, ip) => { const t = asArr(it, ip, b, 2); w.head(4, 2); writeExpr(w, t[0], `${ip}[0]`, b, 1); w.text(oneOf(t[1], DISPOSITIONS, `${ip}[1]`, "disposition")); });
  w.text(oneOf(o.fallback, DISPOSITIONS, `${path}.fallback`, "disposition"));
}
function writeParams(w: Writer, raw: unknown, path: string, b: Budget): void {
  writeSeq(w, raw, path, b, (it, ip) => { const o = asObj(it, ip, ["name", "kind", "type"]); w.head(4, 3).text(checkText(o.name, `${ip}.name`, b)).text(oneOf(o.kind, PARAM_KINDS, `${ip}.kind`, "parameter kind")); writeType(w, o.type, `${ip}.type`, b, 1); }, true);
}
function writeSlots(w: Writer, raw: unknown, path: string, b: Budget): void {
  writeSeq(w, raw, path, b, (it, ip) => { const o = asObj(it, ip, ["name", "mode"]); w.head(4, 2).text(checkText(o.name, `${ip}.name`, b)).text(oneOf(o.mode, SLOT_MODES, `${ip}.mode`, "slot mode")); }, true);
}
function writeInterface(w: Writer, raw: unknown, path: string, b: Budget): void {
  const o = asObj(raw, path, ["parameters", "slots", "outputs"]);
  w.head(4, 3); writeParams(w, o.parameters, `${path}.parameters`, b); writeSlots(w, o.slots, `${path}.slots`, b);
  writeSeq(w, o.outputs, `${path}.outputs`, b, (it, ip) => { const p = asObj(it, ip, ["name", "type"]); w.head(4, 2).text(checkText(p.name, `${ip}.name`, b)); writeType(w, p.type, `${ip}.type`, b, 1); });
}
function writeCallArgs(w: Writer, raw: unknown, path: string, b: Budget): void {
  writeSeq(w, raw, path, b, (it, ip) => { const o = asObj(it, ip, ["name", "kind", "argument"]), kind = oneOf(o.kind, PARAM_KINDS, `${ip}.kind`, "argument kind"); w.head(4, 3).text(checkText(o.name, `${ip}.name`, b)).text(kind); if (kind === "relation") writeRel(w, o.argument, `${ip}.argument`, b); else writeExpr(w, o.argument, `${ip}.argument`, b, 1); });
}
function writeCallSources(w: Writer, raw: unknown, path: string, b: Budget): void {
  writeSeq(w, raw, path, b, (it, ip) => { const p = asArr(it, ip, b, 2); w.head(4, 2).text(checkText(p[0], `${ip}[0]`, b)).text(checkText(p[1], `${ip}[1]`, b)); });
}
function writeOp(w: Writer, raw: unknown, path: string, b: Budget, withName: boolean): void {
  const o = asObj(raw, path);
  if (typeof o.op !== "string" || !Object.hasOwn(OP_FIELDS, o.op)) fail(`${path}.op`, `unknown operation ${JSON.stringify(o.op)}`);
  const op = o.op as Operation, fields = OP_FIELDS[op];
  asObj(o, path, withName ? ["name", "op", ...fields.map(([k]) => k)] : ["op", ...fields.map(([k]) => k)]);
  w.head(4, 1 + fields.length).text(op);
  for (const [key, kind] of fields) { if (!Object.hasOwn(o, key)) fail(`${path}.${key}`, `missing field "${key}"`); writeVal(w, kind, o[key], `${path}.${key}`, b, 1); }
}

const emit = (fn: (w: Writer, b: Budget) => void, budget?: Budget): Uint8Array => { const b = budget ?? new Budget(), w = new Writer(b.limits.itemOctets); fn(w, b); return w.finish(); };
export const encodeType = (type: unknown, budget?: Budget, path = "type"): Uint8Array => emit((w, b) => writeType(w, type, path, b, 1), budget);
export const encodeExpression = (expr: unknown, budget?: Budget, path = "expr"): Uint8Array => emit((w, b) => writeExpr(w, expr, path, b, 1), budget);
export const encodeReducers = (reducers: unknown, budget?: Budget, path = "reducers"): Uint8Array => emit((w, b) => writeReducers(w, reducers, path, b), budget);
export const encodeRule = (rule: unknown, budget?: Budget, path = "rule"): Uint8Array => emit((w, b) => writeRule(w, rule, path, b), budget);
export const encodeCallArguments = (args: unknown, budget?: Budget, path = "arguments"): Uint8Array => emit((w, b) => writeCallArgs(w, args, path, b), budget);
export const encodeCallSources = (sources: unknown, budget?: Budget, path = "sources"): Uint8Array => emit((w, b) => writeCallSources(w, sources, path, b), budget);
export const encodeInterface = (iface: unknown, budget?: Budget, path = "interface"): Uint8Array => emit((w, b) => writeInterface(w, iface, path, b), budget);
export type SectionFieldKind = FieldKind | "paramKind" | "slotMode" | "pin" | "interface";
export const SECTION_FIELDS: Readonly<Record<"param" | "slot" | "import" | "output", readonly (readonly [string, SectionFieldKind])[]>> = {
  param: [["kind", "paramKind"], ["type", "type"]], slot: [["mode", "slotMode"]], import: [["pin", "pin"], ["interface", "interface"]], output: [["type", "type"], ["relation", "rel"]],
};
export { DISCOVER_MODES, MATCH_MODES, OP_FIELDS, PARAM_KINDS, SLOT_MODES };
export const encodeOperation = (op: unknown, budget?: Budget, path = "operation"): Uint8Array => emit((w, b) => writeOp(w, op, path, b, false), budget);

export function encodeExpandedBytes(expanded: unknown, budget: Budget = new Budget()): EncodeProgramResult {
  let bytes: Uint8Array;
  try {
    bytes = emit((w, b) => {
      const o = asObj(expanded, "program", ["parameters", "slots", "imports", "instructions", "outputs"]);
      if (!Object.hasOwn(o, "outputs")) fail("program.outputs", 'missing field "outputs"');
      w.head(4, 8).text(DOMAIN).head(0, GENERATION).text(PROFILE);
      writeParams(w, o.parameters, "parameters", b);
      writeSlots(w, o.slots, "slots", b);
      writeSeq(w, o.imports, "imports", b, (it, ip) => { const im = asObj(it, ip, ["name", "pin", "interface"]); w.head(4, 3).text(checkText(im.name, `${ip}.name`, b)).bstr(parseHex(im.pin, `${ip}.pin`, b, 32)); writeInterface(w, im.interface, `${ip}.interface`, b); }, true);
      writeSeq(w, o.instructions, "instructions", b, (it, ip) => {
        try { const inst = asObj(it, ip); w.head(4, 2).text(checkText(inst.name, `${ip}.name`, b)); writeOp(w, inst, ip, b, true); }
        catch (e) {
          if (e instanceof ExecutionLimit && !e.message.startsWith(ip)) {
            const d = limitDetail(e), err = new ExecutionLimit(`${ip}: ${e.message}`);
            throw d ? markLimit(err, d.name, d.reached, d.limit, d.place ?? ip) : err;
          } throw e;
        }
      }, true);
      writeSeq(w, o.outputs, "outputs", b, (it, ip) => { const out = asObj(it, ip, ["name", "type", "relation"]); w.head(4, 3).text(checkText(out.name, `${ip}.name`, b)); writeType(w, out.type, `${ip}.type`, b, 1); writeRel(w, out.relation, `${ip}.relation`, b); });
    }, budget);
  } catch (e) { if (e instanceof SpecError) return { ok: false, reason: e.message }; throw e; }
  const checked = checkProgramBytes(bytes, budget);
  if (!checked.ok) return withWhy("site" in checked ? { ok: false, reason: checked.reason, site: checked.site } : { ok: false, reason: checked.reason }, refusalWhy(checked));
  return { ok: true, bytes, pin: programPin(checked.plan), interface: programInterface(checked.plan) };
}

export function encodeProgramBytes(spec: unknown, budget: Budget = new Budget()): EncodeProgramResult {
  const expanded = expandProgramSpec(spec, budget);
  return expanded.ok ? encodeExpandedBytes(expanded.spec, budget) : expanded;
}
