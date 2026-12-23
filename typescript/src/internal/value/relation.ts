// Values item checking and execution: spec/alg2/07-relations.md §§1–2 and 6.

import { Unimplemented } from "../../restricted.ts";
import { Budget, freshBudget, type Limits } from "../budget.ts";
import { construct, type P, SET, type Ty, typeNodes, type Value, type ValueType } from "./rep.ts";
import { typeEqual } from "./order.ts";
import { checkType, Invalid, typeFits } from "./construct.ts";
import { at, showType } from "./inspect.ts";
import {
  type Binding, type CheckedValues, type Declarations, makeValues, openContext, openValues,
  type ParameterDeclaration, type ProgramContext, type ProgramDeclaration, type ProgramState,
  type SharedBindings, type Vals,
} from "./plan.ts";
import {
  checkSyntax, Compile, compile, declared, instruction, isRowType, parametersRead,
} from "./expression.ts";
import {
  bindParameters, bindSharedValues, type Env, evaluate, isSharedBindings, presentBindings,
} from "./evaluate.ts";
import { resultSet } from "./group.ts";
import { INSTRUCTIONS } from "./operation.ts";
import { coalesce } from "./operation-run.ts";

/** The distinct value parameter names a checked values item reads, in Text order. */
export function valuesParameters(values: CheckedValues): string[] {
  const vals = openValues(values);
  return parametersRead(vals.decls, vals.roots);
}

export type CheckValuesResult =
  | { readonly ok: true; readonly values: CheckedValues }
  | { readonly ok: false; readonly reason: "invalid-program" };
export type RunValuesResult =
  | { readonly ok: true; readonly run: ValuesRun }
  | { readonly ok: false; readonly reason: "invalid-binding" };

export interface ValuesLinks {
  readonly kind: "values";
  readonly expressions: number;
  readonly contributors: number[][];
}

/** A fresh copy of the inferred result type Set(R), even with no expressions. */
export function valuesType(values: CheckedValues): ValueType {
  return showType(openValues(values).result);
}

export function checkValues(
  item: unknown,
  parameters: readonly ParameterDeclaration[],
  limits?: Limits,
): CheckValuesResult {
  return checkValuesIn(item, parameters, undefined, freshBudget(limits));
}

export function checkProgramValues(
  item: unknown,
  parameters: readonly ProgramDeclaration[] | Declarations,
  context: ProgramContext,
  budget: Budget = new Budget(),
): CheckValuesResult {
  return checkValuesIn(item, parameters, openContext(context), budget);
}

function checkValuesIn(
  syntax: unknown,
  parameters: readonly (ParameterDeclaration | ProgramDeclaration)[] | Declarations,
  context: ProgramState | undefined,
  budget: Budget,
): CheckValuesResult {
  return checkSyntax<CheckValuesResult>((b) => {
    const decls = declared(b, parameters, context !== undefined);
    const { item, tag, length } = instruction(syntax);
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
    if (!isRowType(row)) throw new Invalid();
    const result: Ty = Object.freeze({ k: SET, of: row });
    typeFits(result, b.budget);
    const c = new Compile(b, undefined, decls, context);
    const roots = c.items(item[2], (x) => {
      const root = compile(c, x, 1);
      if (!typeEqual(row, root.ty, c.b.budget)) throw new Invalid();
      return root;
    });
    return { ok: true, values: makeValues(Object.freeze({ decls, row, result, roots: Object.freeze(roots) })) };
  }, budget);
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

export function runValues(
  values: CheckedValues,
  bindings: readonly Binding[],
  limits?: Limits,
): RunValuesResult {
  return runProgramValues(values, bindings, freshBudget(limits));
}

export function runProgramValues(
  values: CheckedValues,
  bindings: readonly Binding[] | SharedBindings,
  budget: Budget,
  sparse = false,
): RunValuesResult {
  const vals = openValues(values);
  const bound = isSharedBindings(bindings)
    ? bindSharedValues(bindings, vals.decls, sparse ? vals.roots : undefined)
    : bindParameters(bindings, vals.decls, sparse ? vals.roots : undefined);
  if (bound === undefined) return { ok: false, reason: "invalid-binding" };
  const { params } = bound;
  budget.checkValueNodes(typeNodes(vals.result) + 1, "result set");
  const env: Env = { row: undefined, params, locals: [], budget };
  const rows: P[] = [];
  for (const root of vals.roots) rows.push(evaluate(env, root));
  const { output, contributors, total } = coalesce(vals.row, vals.result, rows, budget);
  budget.spendRunNodes(total, "run");
  const { payload, result } = resultSet(vals.result, output, total);
  return {
    ok: true,
    run: makeValuesRun(Object.freeze({
      vals,
      values,
      bound: bound.values,
      result,
      output: payload,
      contributors,
      resultNodes: total,
    })),
  };
}
