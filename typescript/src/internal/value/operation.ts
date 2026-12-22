// Relation operation checking: spec/alg2/07-relations.md §§1–6.

import { Unimplemented } from "../../restricted.ts";
import { MAX_OPERATION_COMPONENTS, MAX_OPERATION_STEPS } from "../limits.ts";
import { LIST, OPTION, RECORD, SET, type Ty, type ValueType } from "./rep.ts";
import { ExpressionWork } from "./work.ts";
import { MAX_CHECK_VISITS, typeFits } from "./budget.ts";
import { compareText, typeEqual, type Visits } from "./order.ts";
import { Build, Invalid } from "./construct.ts";
import { showType } from "./inspect.ts";
import { BOOL, NUMBER, optionOf } from "./types.ts";
import {
  type CheckedOperation, type Declarations, makeOperation, type MatchMode, openContext,
  openOperation, operationNodes, type ParameterDeclaration, type ProgramContext,
  type ProgramDeclaration, type ProgramState, type Right,
} from "./plan.ts";
import {
  checkSyntax, Compile, compile, declared, instruction, isRowType, parametersRead, relationOperand,
} from "./expression.ts";

/** Executed expression occurrences across all rows of one operation run, inclusive. */
export { MAX_OPERATION_STEPS };
/** Value components visited in comparisons across one operation run, inclusive. */
export { MAX_OPERATION_COMPONENTS };

export type CheckOperationResult =
  | { readonly ok: true; readonly operation: CheckedOperation }
  | { readonly ok: false; readonly reason: "invalid-program" };

/** Other instruction tags of 11 §3. Their checks are outside this interface. */
const OTHER_INSTRUCTIONS = [
  "values",
  "summarize",
  "read",
  "probe",
  "discover",
  "correct",
  "call",
] as const;

/** Every instruction tag of 11 §3, including those handled by a separate checker. */
export const INSTRUCTIONS: readonly string[] = ["where", "project", "match", "join", "attach", "expand", "union", "walk", ...OTHER_INSTRUCTIONS];

/** A fresh copy of the inferred result type: the input Set type for where, match, union and walk, Set(S) for
 * project, Set({left R, right S}) for join, Set({left R, right Option(S)}) for attach, and for
 * expand Set({left R, value T}) or, for a List, Set({left R, position Number, value T}). */
export function operationType(operation: CheckedOperation): ValueType {
  return showType(openOperation(operation).result);
}

export function checkOperation(
  item: unknown,
  parameters: readonly ParameterDeclaration[],
  meter: ExpressionWork = new ExpressionWork(),
): CheckOperationResult {
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  return checkOperationIn(item, parameters, meter, undefined);
}

export function checkProgramOperation(
  item: unknown,
  parameters: readonly ProgramDeclaration[],
  context: ProgramContext,
  meter: ExpressionWork,
): CheckOperationResult {
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  return checkOperationIn(item, parameters, meter, openContext(context));
}

/** The distinct value parameter names a checked operation reads, in Text order. */
export function operationParameters(operation: CheckedOperation, meter: ExpressionWork): string[] {
  const op = openOperation(operation);
  return parametersRead(op.decls, operationNodes(op), meter);
}

function checkOperationIn(
  syntax: unknown,
  parameters: readonly (ParameterDeclaration | ProgramDeclaration)[],
  meter: ExpressionWork,
  context: ProgramState | undefined,
): CheckOperationResult {
  return checkSyntax<CheckOperationResult>(meter, (b) => {
    const decls = declared(b, meter, parameters, context !== undefined);
    const { item, tag, length } = instruction(syntax);
    if (tag === "union") {
      if (length !== 3) throw new Invalid();
      return { ok: true, operation: checkUnion(b, meter, decls, item) };
    }
    if (tag === "walk") {
      if (length !== 3) throw new Invalid();
      return { ok: true, operation: checkWalk(b, meter, decls, item) };
    }
    if (tag !== "where" && tag !== "project" && tag !== "match" && tag !== "join" && tag !== "attach" && tag !== "expand") {
      if (tag === "values") throw new Unimplemented("checkOperation does not take values: use checkValues");
      if (tag === "summarize") throw new Unimplemented("checkOperation does not take summarize: use checkSummary");
      if (typeof tag === "string" && (OTHER_INSTRUCTIONS as readonly string[]).includes(tag)) {
        throw new Unimplemented(`the ${tag} instruction is not implemented`);
      }
      throw new Invalid();
    }
    const paired = tag === "match" || tag === "join" || tag === "attach";
    if (length !== (tag === "match" ? 6 : paired ? 5 : 3)) throw new Invalid();
    let mode: MatchMode | undefined;
    if (tag === "match") {
      const supplied: unknown = item[5];
      if (supplied !== "present" && supplied !== "absent") throw new Invalid();
      mode = supplied;
    }
    const at = relationOperand(b, meter, decls, item[1]);
    const rightAt = paired ? relationOperand(b, meter, decls, item[2]) : -1;
    const input = decls.types[at]!;
    const c = new Compile(b, meter, (input as { of: Ty }).of, decls, context);
    const root = compile(c, item[paired ? 3 : 2], 1);
    let result: Ty;
    let right: Right | undefined;
    if (paired) {
      // The right key sees only its own row and the value parameters, under the same allowances.
      const rightInput = decls.types[rightAt]!;
      c.row = (rightInput as { of: Ty }).of;
      const rightRoot = compile(c, item[4], 1);
      if (!typeEqual(b.m, root.ty, rightRoot.ty, c.visits)) throw new Invalid();
      right = Object.freeze({ mode, at: rightAt, input: rightInput, root: rightRoot });
      // "left" precedes "right" in name order. Both row types are the declared ones, shared.
      // attach wraps the right row type in Option.
      const rightRow = (rightInput as { of: Ty }).of;
      result = tag === "match" ? input : Object.freeze({
        k: SET,
        of: Object.freeze({
          k: RECORD,
          names: Object.freeze(["left", "right"]),
          types: Object.freeze([(input as { of: Ty }).of, tag === "attach" ? optionOf(rightRow) : rightRow]),
        }),
      });
    } else if (tag === "where") {
      if (root.ty.k !== BOOL.k) throw new Invalid();
      result = input;
    } else if (tag === "expand") {
      result = expandedType((input as { of: Ty }).of, root.ty);
    } else {
      if (!isRowType(root.ty)) throw new Invalid();
      result = Object.freeze({ k: SET, of: root.ty });
    }
    typeFits(result);
    return { ok: true, operation: makeOperation(Object.freeze({ kind: tag, at, input, root, decls, result, right, second: undefined })) };
  });
}

function checkUnion(b: Build, xm: ExpressionWork, decls: Declarations, item: readonly unknown[]): CheckedOperation {
  const at = relationOperand(b, xm, decls, item[1]);
  const secondAt = relationOperand(b, xm, decls, item[2]);
  const input = decls.types[at]!;
  const other = decls.types[secondAt]!;
  const visits: Visits = { left: MAX_CHECK_VISITS };
  if (!typeEqual(b.m, (input as { of: Ty }).of, (other as { of: Ty }).of, visits, true)) throw new Invalid();
  return makeOperation(Object.freeze({
    kind: "union", at, input, root: null, decls, result: input, right: undefined,
    second: Object.freeze({ at: secondAt, input: other }),
  }));
}

function checkWalk(b: Build, xm: ExpressionWork, decls: Declarations, item: readonly unknown[]): CheckedOperation {
  const at = relationOperand(b, xm, decls, item[1]);
  const edgesAt = relationOperand(b, xm, decls, item[2]);
  const input = decls.types[at]!;
  const edges = decls.types[edgesAt]!;
  const seedRow = (input as { of: Ty }).of;
  const edgeRow = (edges as { of: Ty }).of;
  const named = (row: Ty, names: readonly string[]): readonly Ty[] => {
    if (row.k !== RECORD) throw new Invalid();
    const r = row as Extract<Ty, { k: typeof RECORD }>;
    if (r.names.length !== names.length) throw new Invalid();
    for (let i = 0; i < names.length; i += 1) if (compareText(b.m, r.names[i]!, names[i]!) !== 0) throw new Invalid();
    return r.types;
  };
  const vertex = named(seedRow, WALK_SEED_NAMES)[0]!;
  const ends = named(edgeRow, WALK_EDGE_NAMES);
  const visits: Visits = { left: MAX_CHECK_VISITS };
  if (!typeEqual(b.m, vertex, ends[0]!, visits, true)) throw new Invalid();
  if (!typeEqual(b.m, vertex, ends[1]!, visits, true)) throw new Invalid();
  return makeOperation(Object.freeze({
    kind: "walk", at, input, root: null, decls, result: input, right: undefined,
    second: Object.freeze({ at: edgesAt, input: edges }),
  }));
}
const WALK_SEED_NAMES: readonly string[] = Object.freeze(["vertex"]);
const WALK_EDGE_NAMES: readonly string[] = Object.freeze(["from", "to"]);

function expandedType(row: Ty, selection: Ty): Ty {
  const k = selection.k;
  if (k !== OPTION && k !== SET && k !== LIST) throw new Invalid();
  const of = (selection as { of: Ty }).of;
  const names = k === LIST ? ["left", "position", "value"] : ["left", "value"];
  const types = k === LIST ? [row, NUMBER, of] : [row, of];
  return Object.freeze({ k: SET, of: Object.freeze({ k: RECORD, names: Object.freeze(names), types: Object.freeze(types) }) });
}
