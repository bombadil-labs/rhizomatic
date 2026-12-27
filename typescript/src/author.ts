// Plain-data program descriptions and authoring helpers: spec/alg2/09-programs.md and 11-program-bytes.md.

import type { Target } from "./assertion.ts";
import type { IndexName } from "./coverage.ts";
import { freshBudget, type Limits } from "./internal/budget.ts";
import {
  authorReference, encodeProgramBytes, parseTargetJson, parseValueJson, type BinaryOp, type CallArgSpec,
  type EncodeProgramResult, type Expr, type ImportSpec, type InstructionSpec, type JsonInt, type JsonTarget,
  type JsonValue, type OperationSpec, type OrderSpec, type OutputSpec, type ParameterSpec, type ProgramSpec,
  type Reducer, type ReducerEntry, type RelationOperand, type RuleSpec, type SlotSpec,
} from "./internal/program/encode.ts";
import {
  programDraftsIn, reviseProgramDraftsIn, type AssertionDraft, type DeclarationRow, type DraftPointer,
  type ProgramDraftsOptions, type ProgramDraftsResult, type ReviseDraftsResult,
} from "./internal/program/assemble.ts";
import {
  expandProgramSpec, type ExpandProgramResult, type RecordFieldSpec, type RecordHeaderField, type RecordKeySpec,
  type RecordKeyTarget, type RecordSpec,
} from "./internal/program/records.ts";
import { checkProgramBytes } from "./internal/program/check.ts";
import { programInterface, programPin } from "./internal/program/plan-fields.ts";
import type { DiscoverMode } from "./internal/program/state.ts";
import type { MatchMode, RuleDisposition, ScalarKind, Value, ValueType } from "./value.ts";

export { authorReference };
export type {
  AssertionDraft, BinaryOp, CallArgSpec, DeclarationRow, DraftPointer, EncodeProgramResult, ExpandProgramResult, Expr, ImportSpec, InstructionSpec, JsonInt, JsonTarget, JsonValue,
  OperationSpec, OrderSpec, OutputSpec, ParameterSpec, ProgramDraftsOptions, ProgramDraftsResult, ProgramSpec, RecordFieldSpec, RecordHeaderField, RecordKeySpec, RecordKeyTarget, RecordSpec,
  Reducer, ReducerEntry, RelationOperand, ReviseDraftsResult, RuleSpec, SlotSpec,
};

const scalar = <K extends ScalarKind | "target">(kind: K) => Object.freeze({ kind } as const);
const entries = <V>(f: Readonly<Record<string, V>> | readonly (readonly [string, V])[]) =>
  Array.isArray(f) ? f.map(([k, v]) => [k, v] as const) : Object.entries(f);
export const T = Object.freeze({
  bool: scalar("bool"), number: scalar("number"), text: scalar("text"), bytes: scalar("bytes"), time: scalar("time"),
  entity: scalar("entity"), ref: scalar("ref"), key: scalar("key"), external: scalar("external"), occurrence: scalar("occurrence"), target: scalar("target"),
  option: (of: ValueType): ValueType => ({ kind: "option", of }), list: (of: ValueType): ValueType => ({ kind: "list", of }), set: (of: ValueType): ValueType => ({ kind: "set", of }),
  record: (fields: Readonly<Record<string, ValueType>> | readonly (readonly [string, ValueType])[] = {}): ValueType => ({ kind: "record", fields: entries(fields) }),
  tuple: (...items: ValueType[]): ValueType => ({ kind: "tuple", items }),
});
const bin = (op: BinaryOp) => (left: Expr, right: Expr): Expr => [op, left, right];
export const E = Object.freeze({
  literal: (type: ValueType, value: JsonValue): Expr => ["literal", type, value], param: (name: string): Expr => ["param", name],
  row: Object.freeze(["row"] as const) as Expr, local: (name: string): Expr => ["local", name],
  record: (fields: Readonly<Record<string, Expr>> | readonly (readonly [string, Expr])[] = {}): Expr => ["record", entries(fields)],
  tuple: (...items: Expr[]): Expr => ["tuple", items], field: (of: Expr, selector: string | number): Expr => ["field", of, selector],
  list: (of: ValueType, items: readonly Expr[]): Expr => ["list", of, items], set: (of: ValueType, items: readonly Expr[]): Expr => ["set", of, items],
  inject: (kind: ScalarKind, expr: Expr): Expr => ["inject", kind, expr], is: (kind: ScalarKind, expr: Expr): Expr => ["is", kind, expr], extract: (kind: ScalarKind, expr: Expr): Expr => ["extract", kind, expr],
  none: (of: ValueType): Expr => ["none", of], some: (expr: Expr): Expr => ["some", expr], not: (expr: Expr): Expr => ["not", expr],
  case: (option: Expr, onNone: Expr, name: string, onSome: Expr): Expr => ["case", option, onNone, name, onSome],
  if: (cond: Expr, then: Expr, otherwise: Expr): Expr => ["if", cond, then, otherwise],
  and: bin("and"), or: bin("or"), eq: bin("eq"), ne: bin("ne"), lt: bin("lt"), le: bin("le"), gt: bin("gt"), ge: bin("ge"),
  member: bin("member"), prefix: bin("prefix"), occurrence: bin("occurrence"), add: bin("add"), sub: bin("sub"), mul: bin("mul"), div: bin("div"),
});
export const Op = Object.freeze({
  values: (type: ValueType, rows: readonly Expr[]): OperationSpec => ({ op: "values", type, rows }),
  where: (input: RelationOperand, expr: Expr): OperationSpec => ({ op: "where", input, expr }),
  project: (input: RelationOperand, expr: Expr): OperationSpec => ({ op: "project", input, expr }),
  expand: (input: RelationOperand, expr: Expr): OperationSpec => ({ op: "expand", input, expr }),
  union: (left: RelationOperand, right: RelationOperand): OperationSpec => ({ op: "union", left, right }),
  match: (left: RelationOperand, right: RelationOperand, leftKey: Expr, rightKey: Expr, mode: MatchMode): OperationSpec => ({ op: "match", left, right, leftKey, rightKey, mode }),
  join: (left: RelationOperand, right: RelationOperand, leftKey: Expr, rightKey: Expr): OperationSpec => ({ op: "join", left, right, leftKey, rightKey }),
  attach: (left: RelationOperand, right: RelationOperand, leftKey: Expr, rightKey: Expr): OperationSpec => ({ op: "attach", left, right, leftKey, rightKey }),
  summarize: (keys: RelationOperand, input: RelationOperand, group: Expr, reducers: readonly ReducerEntry[]): OperationSpec => ({ op: "summarize", keys, input, group, reducers }),
  walk: (seeds: RelationOperand, edges: RelationOperand): OperationSpec => ({ op: "walk", seeds, edges }),
  read: (slot: string, index: IndexName, keys: RelationOperand): OperationSpec => ({ op: "read", slot, index, keys }),
  probe: (slot: string, index: IndexName, keys: RelationOperand): OperationSpec => ({ op: "probe", slot, index, keys }),
  discover: (slot: string, seeds: RelationOperand, roles: RelationOperand, mode: DiscoverMode): OperationSpec => ({ op: "discover", slot, seeds, roles, mode }),
  correct: (seeds: RelationOperand, slot: string, roles: RelationOperand, headers: string, proofs: string, rule: RuleSpec): OperationSpec => ({ op: "correct", seeds, slot, roles, headers, proofs, rule }),
  call: (imp: string, args: readonly CallArgSpec[], sources: readonly (readonly [string, string])[], selected: readonly string[]): OperationSpec => ({ op: "call", import: imp, arguments: args, sources, selected }),
});
export const Red = Object.freeze({
  count: (): Reducer => ["count"], collect: (expr: Expr): Reducer => ["collect", expr],
  list: (expr: Expr, order: readonly OrderSpec[]): Reducer => ["list", expr, order], first: (order: readonly OrderSpec[]): Reducer => ["first", order],
  sum: (expr: Expr): Reducer => ["sum", expr], mean: (expr: Expr): Reducer => ["mean", expr],
});
export const Rule = Object.freeze({
  rule: (tests: readonly (readonly [Expr, RuleDisposition])[], fallback: RuleDisposition): RuleSpec => ({ tests, fallback }),
  when: (test: Expr, disposition: RuleDisposition): readonly [Expr, RuleDisposition] => [test, disposition],
  matching: (predicate: Expr): Expr => ["matching", predicate], pointer: (predicate: Expr): Expr => ["pointer", predicate],
  exists: (relation: RelationOperand, left: Expr, right: Expr, predicate: Expr): Expr => ["exists", relation, left, right, predicate],
  correlate: (relation: RelationOperand, left: Expr, right: Expr, predicate: Expr): Expr => ["correlate", relation, left, right, predicate],
});
export const rel = (name: string, label?: string): RelationOperand => (label === undefined ? [name] : [name, label]);
export function importFrom(name: string, childBytes: Uint8Array, limits?: Limits): ImportSpec {
  const checked = checkProgramBytes(childBytes, freshBudget(limits));
  if (!checked.ok) throw new Error(`importFrom("${name}"): child program refused (${checked.reason})`);
  const pin = programPin(checked.plan);
  return { name, pin: Buffer.from(pin.buffer, pin.byteOffset, pin.length).toString("hex"), interface: programInterface(checked.plan) };
}
export const parseTarget = (raw: unknown, path = "target", limits?: Limits): { readonly ok: true; readonly target: Target } | { readonly ok: false; readonly reason: string } =>
  parseTargetJson(raw, path, freshBudget(limits));
export const parseValue = (type: ValueType, raw: unknown, path = "value", limits?: Limits): { readonly ok: true; readonly value: Value } | { readonly ok: false; readonly reason: string } =>
  parseValueJson(type, raw, path, freshBudget(limits));
export const expandProgram = (spec: unknown, limits?: Limits): ExpandProgramResult => expandProgramSpec(spec, freshBudget(limits));
export const encodeProgram = (spec: unknown, limits?: Limits): EncodeProgramResult => encodeProgramBytes(spec, freshBudget(limits));
export const programDrafts = (spec: unknown, options: ProgramDraftsOptions, limits?: Limits): ProgramDraftsResult => programDraftsIn(spec, options, freshBudget(limits));
export const reviseProgramDrafts = (spec: unknown, existing: Value | readonly DeclarationRow[], options: ProgramDraftsOptions, limits?: Limits): ReviseDraftsResult => reviseProgramDraftsIn(spec, existing, options, freshBudget(limits));
