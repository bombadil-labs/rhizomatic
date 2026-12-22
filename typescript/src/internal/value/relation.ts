// Checks and runs values items: spec/alg2/07-relations.md §§1–2 and 6.

import { ExecutionLimit, Unimplemented } from "../../restricted.ts";
import { MAX_NODES, MAX_TYPE_LEVELS } from "../limits.ts";
import {
  construct, type P, SET, type Ty, typeLevels, typeNodes, type Value, type ValueType,
} from "./rep.ts";
import { ExpressionWork } from "./work.ts";
import { freshBudget, type ProgramOccurrences, resultLimit } from "./budget.ts";
import { typeEqual } from "./order.ts";
import { Build, checkType, Invalid } from "./construct.ts";
import { at, showType } from "./inspect.ts";
import {
  type Binding, type CheckedValues, makeValues, type Node, openContext, openValues,
  type ParameterDeclaration, type ProgramContext, type ProgramDeclaration, type ProgramState,
  type Vals, X_PARAM,
} from "./plan.ts";
import { Compile, compile, declarations, isRowType } from "./expression.ts";
import { type Env, evaluate, placeBindings, presentBindings, readBindings } from "./evaluate.ts";
import { resultSet } from "./group.ts";
import { INSTRUCTIONS } from "./operation.ts";
import { coalesce } from "./operation-run.ts";

/** The distinct value parameter names a checked values item reads, in Text order. */
export function valuesParameters(values: CheckedValues, meter: ExpressionWork): string[] {
  const vals = openValues(values);
  const seen = new Uint8Array(vals.decls.names.length);
  const stack: Node[] = [...vals.roots];
  while (stack.length > 0) {
    const n = stack.pop()!;
    ExpressionWork.lookup(meter);
    if (n.op === X_PARAM) seen[n.at] = 1;
    for (const k of n.kids) stack.push(k);
  }
  const out: string[] = [];
  for (let i = 0; i < seen.length; i += 1) if (seen[i] === 1) out.push(vals.decls.names[i]!);
  return out;
}

// ---------------------------------------------------------------------------------------------
// Construct a relation from row expressions: spec/alg2/07-relations.md §§1–2 and 6, 01 §1, 09
// §§1–2 and 4 and 11 §§1–3 under docs/alg2/3-9-values.md.
//
// checkValues checks one `["values", R, rows]` item against parameter declarations, before any
// argument exists. R is a named record or tuple type, the empty record included. Each row
// expression is checked with no current row and must have type R exactly. runValues binds every
// parameter once, evaluates each expression once in sequence order, orders the results by the
// whole row and coalesces equal rows. The run keeps the checked item, the bound arguments, the
// result, the expression count and, for each result row, every contributing zero-based position
// in the expression sequence. A position names an expression of this item. There is no input
// relation, operand or input row, so the handle and the run are separate from CheckedOperation
// and OperationRun.

export type CheckValuesResult =
  | { readonly ok: true; readonly values: CheckedValues }
  | { readonly ok: false; readonly reason: "invalid-program" };
export type RunValuesResult =
  | { readonly ok: true; readonly run: ValuesRun }
  | { readonly ok: false; readonly reason: "invalid-binding" };

/**
 * The links of one values run, fresh on every call. `contributors[j]` lists, in ascending order,
 * the zero-based expression positions whose results equal result row j. Every position from 0 to
 * `expressions − 1` appears in exactly one group.
 */
export interface ValuesLinks {
  readonly kind: "values";
  readonly expressions: number;
  readonly contributors: number[][];
}

/** A fresh copy of the inferred result type Set(R), even with no expressions. */
export function valuesType(values: CheckedValues): ValueType {
  return showType(openValues(values).result);
}

/**
 * Checks `["values", R, rows]` (docs/alg2/3-9-values.md, "Check, bind and run"). Every
 * declaration is checked first, then the tag and exact arity, then R, all under one shared
 * allowance of MAX_DECLARATION_NODES expanded type nodes that each type supplied to `none` in any
 * row also draws on. R counts once. R must be a named record or a tuple, the empty record
 * included. Set(R) is checked against MAX_TYPE_LEVELS and MAX_NODES before any row expression is
 * read. Then the row count is checked against the occurrences left, before any entry is read,
 * and each expression in sequence order with no current row: occurrences and structural type
 * visits are shared across all expressions, and each comparison of an expression type with R
 * draws on the same visits. A binder ends with its own Some arm, so no binder reaches another
 * expression. A fault gives invalid-program with no plan. Another instruction tag throws
 * Unimplemented. No expression form is deferred (docs/alg2/3-58-bytes.md). Local limits throw
 * ExecutionLimit. Host errors propagate.
 */
export function checkValues(
  item: unknown,
  parameters: readonly ParameterDeclaration[],
  meter: ExpressionWork = new ExpressionWork(),
): CheckValuesResult {
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  return checkValuesIn(item, parameters, meter, undefined);
}

/**
 * checkValues for one values instruction of a program (docs/alg2/3-40-computed-reads.md). Only
 * value parameters are declared: no relation operand supplies a row. The row type R and every
 * embedded literal and type item stay in the decoded tree until the checker reaches them, and
 * a binder must also avoid the whole local namespace, as for checkProgramOperation.
 */
export function checkProgramValues(
  item: unknown,
  parameters: readonly ProgramDeclaration[],
  context: ProgramContext,
  meter: ExpressionWork,
): CheckValuesResult {
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  return checkValuesIn(item, parameters, meter, openContext(context));
}

function checkValuesIn(
  item: unknown,
  parameters: readonly (ParameterDeclaration | ProgramDeclaration)[],
  meter: ExpressionWork,
  context: ProgramState | undefined,
): CheckValuesResult {
  const b = new Build(ExpressionWork.valueMeter(meter));
  try {
    const decls = declarations(b, meter, parameters, context !== undefined);
    if (!Array.isArray(item)) throw new Invalid();
    const length: number = item.length;
    if (!Number.isSafeInteger(length) || length < 1) throw new Invalid();
    const tag: unknown = item[0];
    if (tag !== "values") {
      if (typeof tag === "string" && INSTRUCTIONS.includes(tag)) {
        throw new Unimplemented(`checkValues does not take ${tag}`);
      }
      throw new Invalid();
    }
    if (length !== 3) throw new Invalid();
    let rowInput: unknown = item[1];
    if (context !== undefined) {
      // A program supplies the type item itself, read under the strict wire rules.
      rowInput = context.type(rowInput);
      if (rowInput === null) throw new Invalid();
    }
    const row = checkType(b, rowInput, 1);
    ExpressionWork.declarationNodes(meter, MAX_NODES - b.remaining);
    if (!isRowType(row)) throw new Invalid();
    const result: Ty = Object.freeze({ k: SET, of: row });
    if (typeLevels(result) > MAX_TYPE_LEVELS) throw new ExecutionLimit(`a result type exceeds ${MAX_TYPE_LEVELS} levels`);
    if (typeNodes(result) > MAX_NODES) throw new ExecutionLimit(`a result type exceeds ${MAX_NODES} expanded nodes`);
    const rows: unknown = item[2];
    if (!Array.isArray(rows)) throw new Invalid();
    const count: number = rows.length;
    // One allowance of occurrences, visits and supplied type nodes for the whole sequence.
    const c = new Compile(b, meter, undefined, decls);
    c.context = context;
    c.requireOccurrences(count);
    const roots: Node[] = [];
    for (let i = 0; i < count; i += 1) {
      const root = compile(c, rows[i], 1);
      if (!typeEqual(b.m, row, root.ty, c.visits)) throw new Invalid();
      roots.push(root);
    }
    return { ok: true, values: makeValues(Object.freeze({ decls, row, result, roots: Object.freeze(roots) })) };
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, reason: "invalid-program" };
    throw error;
  }
}

const valuesRun = Symbol("values run");
interface ValuesRan {
  readonly vals: Vals;
  readonly values: CheckedValues;
  /** The caller's immutable Values in name order. */
  readonly bound: readonly Value[];
  readonly result: Value;
  readonly output: readonly P[];
  /** The ascending expression positions behind each result position. */
  readonly contributors: readonly (readonly number[])[];
  readonly resultNodes: number;
}
let makeValuesRun: (ran: ValuesRan) => ValuesRun;
export let openValuesRun: (value: unknown) => ValuesRan;

/** One successful values run: the checked item, its bound arguments, its result and, for each
 * result row, the expression positions that produced it. */
export class ValuesRun {
  readonly #ran: ValuesRan;
  private constructor(token: typeof valuesRun, ran: ValuesRan) {
    if (token !== valuesRun) throw new TypeError("use runValues to construct a ValuesRun");
    this.#ran = ran;
    Object.freeze(this);
  }
  static {
    makeValuesRun = (ran) => new ValuesRun(valuesRun, ran);
    // A brand check reads no caller-defined property, and a Proxy never carries the brand.
    openValuesRun = (value) => {
      if (typeof value !== "object" || value === null || !(#ran in value)) {
        throw new TypeError("expected a ValuesRun from runValues");
      }
      return (value as ValuesRun).#ran;
    };
  }
  get operation(): CheckedValues { return this.#ran.values; }
  get kind(): "values" { return "values"; }
  /** The checked result Set, usable unchanged as a relation argument of another run. */
  get result(): Value { return this.#ran.result; }
  /** The number of row expressions evaluated: one per position of the sequence. */
  get expressions(): number { return this.#ran.vals.roots.length; }
  get resultSize(): number { return this.#ran.output.length; }
  /** Expanded type and payload nodes of the result Set, each distinct row's contents per appearance. */
  get resultNodes(): number { return this.#ran.resultNodes; }
  /** Every bound argument in name order, in a fresh array. */
  bindings(): [string, Value][] {
    const { vals, bound } = this.#ran;
    return presentBindings(vals.decls.names, bound);
  }
  /** The result row at a zero-based position of the result. */
  resultRow(position: number): Value {
    const { vals, output } = this.#ran;
    return construct(vals.row, at(output, position));
  }
  /** The ascending expression positions behind one result row, in a fresh array. */
  contributors(position: number): number[] {
    return [...at(this.#ran.contributors, position)];
  }
  links(): ValuesLinks {
    const r = this.#ran;
    return { kind: "values", expressions: r.vals.roots.length, contributors: r.contributors.map((group) => [...group]) };
  }
}

/**
 * Runs a checked values item (docs/alg2/3-9-values.md, "Check, bind and run"). Every binding is
 * read once and checked against its whole declared type, unused relations included, before any
 * expression runs: a fault gives invalid-binding. Then room for the result type and the Set
 * payload node is checked. Each expression runs once, in sequence order, with no current row,
 * under three fresh run allowances shared by every expression and by ordering and coalescing:
 * MAX_OPERATION_STEPS executed occurrences, MAX_OPERATION_COMPONENTS comparison components and
 * MAX_ARITHMETIC_UNITS arithmetic units.
 * Each constructed value keeps the combined MAX_NODES limit, and so does the Set of distinct
 * results, which counts each distinct row once. A stop throws ExecutionLimit with no partial
 * answer or links. Host errors propagate.
 */
export function runValues(
  values: CheckedValues,
  bindings: readonly Binding[],
  meter: ExpressionWork = new ExpressionWork(),
): RunValuesResult {
  return runProgramValues(values, bindings, meter, undefined);
}

export function runProgramValues(
  values: CheckedValues,
  bindings: readonly Binding[],
  meter: ExpressionWork,
  program: ProgramOccurrences | undefined,
  sparse = false,
): RunValuesResult {
  const vals = openValues(values);
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  const vm = ExpressionWork.valueMeter(meter);
  const refused = { ok: false, reason: "invalid-binding" } as const;
  const supplied = readBindings(bindings, vals.decls);
  if (supplied === undefined) return refused;
  const bound: Value[] = new Array(vals.decls.names.length);
  const params = placeBindings(vm, meter, vals.decls, supplied, bound, sparse ? vals.roots : undefined);
  if (params === undefined) return refused;
  resultLimit(typeNodes(vals.result) + 1);
  const budget = freshBudget(program);
  // No current row. Each Some arm pops its own binding, so one environment serves every expression.
  const env: Env = { row: undefined, params, locals: [], xm: meter, budget, arithmetic: budget };
  const rows: P[] = [];
  for (const root of vals.roots) rows.push(evaluate(env, root));
  const { output, contributors, total } = coalesce(vals.row, vals.result, rows, meter, budget);
  const { payload, result } = resultSet(vals.result, output, total);
  return {
    ok: true,
    run: makeValuesRun(Object.freeze({
      vals,
      values,
      bound: Object.freeze(bound),
      result,
      output: payload,
      contributors,
      resultNodes: total,
    })),
  };
}
