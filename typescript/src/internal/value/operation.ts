// Checks relation operations: spec/alg2/07-relations.md §§1–6.

import { ExecutionLimit, Unimplemented } from "../../restricted.ts";
import {
  MAX_NODES, MAX_OPERATION_COMPONENTS, MAX_OPERATION_STEPS, MAX_TYPE_LEVELS,
} from "../limits.ts";
import {
  LIST, OPTION, RECORD, SET, TUPLE, type Ty, typeLevels, typeNodes, type ValueType,
} from "./rep.ts";
import { ExpressionWork, ValueWork } from "./work.ts";
import { MAX_CHECK_VISITS } from "./budget.ts";
import { compareText, typeEqual, type Visits } from "./order.ts";
import { Build, Invalid } from "./construct.ts";
import { showType } from "./inspect.ts";
import { BOOL, NUMBER, optionOf } from "./types.ts";
import {
  type CheckedOperation, type Declarations, makeOperation, type MatchMode, type Node, openContext,
  openOperation, type ParameterDeclaration, type ProgramContext, type ProgramDeclaration,
  type ProgramState, type Right, X_PARAM,
} from "./plan.ts";
import { Compile, compile, declarations, isRowType, relationOperand } from "./expression.ts";

// ---------------------------------------------------------------------------------------------
// Filter and project a supplied relation: spec/alg2/07-relations.md §§1–2 and 6, 09 §§1–2 and
// 11 §§1–3 under docs/alg2/3-5-filter-project.md. Match two supplied relations: 07 §§1, 3 and 6
// under docs/alg2/3-6-match.md. Join them: the same sections under docs/alg2/3-7-join.md. Attach
// a unique match: the same sections, 09 §4 and 10 §§1–2 under docs/alg2/3-8-attach.md. Expand an
// Option, Set or List per row: 07 §§1–2 and 6, 01 §1, 09 §§1–2 and 4 and 11 §§1–3 under
// docs/alg2/3-10-expand.md.
//
// checkOperation checks one `where`, `project`, `match`, `join`, `attach` or `expand` operation item against parameter
// declarations, before any argument exists. Each relation operand names a relation parameter of
// type Set(R). Each expression is checked once with its own current row, borrowed from that
// declaration. runOperation binds every parameter once, then evaluates each expression once per
// distinct row of its operand in the value order. The run keeps the checked operation, the bound
// inputs, the result and the immediate row links together: each where decision, true or false,
// every project contributor grouped by result row, for match each left key, its complete group
// of right rows and its decision, for join the same keys and groups with both input positions
// of every pair, and for attach the same keys and groups with the left position and the right
// position or explicit miss of every result row, and for expand what the expression returned for
// each input row, its range of result rows and the input and list position of every result row.
// Positions are zero-based in the retained ordered sets.
//
// Slice 3.59 (docs/alg2/3-59-union.md) adds `["union", [A], [B]]` to the same interface: arity three,
// A then B as relation operands, then exact equality of the two row types by a full structural walk
// under the check's visit allowance, names included, even when one declaration fills both roles. It
// keeps A's Set type and has no expression, so it reads no value parameter and checks or executes no
// occurrence. The run merges the two checked inputs in chapter 01 order: one whole-row comparison
// of the two current rows, the earlier emitted, both advanced on equality, then the remaining tail
// with no comparison; at most max(0, m + n − 1) comparisons under the run's component allowance.
// Each distinct row is sized as it is admitted, tail included, against the union's own 65,536
// nodes (type, Set payload and each emitted row's full payload), before the next comparison; a stop
// throws ExecutionLimit with no partial run. Rows are shared, never copied or re-encoded. The run
// keeps both bound inputs (input, rightInput, inputRow, rightRow) and, per result position, its left
// and right input position or none: m + n links in two arrays of the result's length.
// OperationRun.unionSources reads one position's two links in constant work; links() gives every
// position under the bulk convention. A union has no expression root, so every item inspection and
// every key, group, pair, attachment or expansion accessor refuses it with TypeError. In a program
// it shares the operand rules of join (docs/alg2/3-7-join.md): both operands charged before the
// merge, one operand in both roles bound once.
//
// Slice 3.61 (docs/alg2/3-61-reach.md) adds `["walk", [K], [A]]` (07 §5): arity three, K then A as
// relation operands. K's row is exactly the record {vertex T} and A's exactly {from T, to T}, names
// compared as Text, then both endpoint types compared with T by a full structural walk under one
// allowance of the check's visits, each endpoint walked even when it shares T's checked tree. T can
// be any legal field type. The result keeps K's Set type. A walk has no expression, so it reads no
// value parameter and checks or executes no occurrence; a self walk fails the schema check. The run
// takes the m seed rows and n edge rows and indexes their N = m + 2n vertex positions once: a stable
// merge sort of the positions by whole vertex comparison (01 §1), then one comparison of each
// adjacent pair to group equal vertices, ids assigned in typed order: at most N⌈log2 N⌉ + N − 1
// comparisons, every component under the run's fresh 1,048,576 component allowance. Outgoing ranges
// by source id are filled in edge order. The traversal marks on enqueue, starts from the seeds in
// seed order and uses an iterative queue: one vertex visit per reached vertex and one edge visit per
// edge from a reached source (ExpressionWork.vertexVisits and edgeVisits), with no recursion, path
// enumeration or pair matrix. Only once the traversal completes is the output sized from stored
// sizes: the result type, the Set payload node and per reached vertex its record and full vertex
// payload, against the walk's own 65,536 nodes (no shared result allowance). A stop throws
// ExecutionLimit with every visit already counted and no partial run or links. The result rows
// follow id order, which is typed order: a seed's own row, or a fresh record sharing the vertex
// payload of the first position in its group. Links: each seed's result position; per result
// position its seed position or none and every incoming edge whose source was reached, in
// increasing edge position (a compact incoming table filled in edge order); per edge position its
// source and destination result positions when its source was reached, otherwise no contribution.
// OperationRun.walkSeed, walkSources and walkEdge read one position in constant work plus what they
// return; links() gives the bulk convention. Storage outside the meters: N positions and ids, the
// outgoing and incoming tables, one mark and one queue entry per vertex and one result position per
// vertex, all typed integer arrays (OperationRun.walkStorage). Inside a program a walk shares the
// operand rules of union: both operands charged before the operation, even with no seeds.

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

/**
 * Checks `["where", [name], E]`, `["project", [name], E]` (docs/alg2/3-5-filter-project.md,
 * "Check and run one operation") or `["match", [A], [B], E, F, mode]`
 * (docs/alg2/3-6-match.md, "Check and run"). Every declaration is checked first, under the
 * shared allowance of expanded type nodes, each counted once. Then the item: its tag and exact
 * arity, the mode of a match, each relation operand in order and each expression in order.
 * where requires Bool and keeps the input Set type. project requires a record or tuple S and
 * infers Set(S), checked against 128 levels and 65,536 type nodes even when no row will ever
 * exist. match checks E with current row R of A, then F with current row S of B, under one
 * allowance of occurrences, supplied type nodes and structural visits, and requires exactly
 * the same key type. It keeps the type Set(R) of A. `["join", [A], [B], E, F]`
 * (docs/alg2/3-7-join.md, "Check and run") checks as match does without a mode and infers
 * Set({left R, right S}), whose row type counts R and S per appearance, so a self join includes
 * the row type twice; the declaration still counts once. `["attach", [A], [B], E, F]`
 * (docs/alg2/3-8-attach.md, "Check one operation") checks as join does and infers
 * Set({left R, right Option(S)}); the extra Option counts in depth and expanded size even when
 * no row will ever exist. `["expand", [A], E]` (docs/alg2/3-10-expand.md, "Check and run one
 * expansion") checks E once with current row R of A and requires Option(T), Set(T) or List(T). It
 * infers Set({left R, value T}) for the first two and Set({left R, position Number, value T}) for
 * a List, checked against 128 levels and 65,536 type nodes even when no row will ever exist, R and
 * T counted on each appearance. `["union", [A], [B]]` (docs/alg2/3-59-union.md) checks arity
 * three, A then B, then exact row type equality by a full structural walk, and keeps A's Set type.
 * `["walk", [K], [A]]` (docs/alg2/3-61-reach.md) checks arity three, K then A, K's row exactly
 * {vertex T}, A's exactly {from T, to T} with both endpoints walked against T, and keeps K's Set type.
 * A fault gives invalid-program with no plan.
 * Another instruction tag or an earlier-instruction operand throws Unimplemented. No expression
 * form is deferred (docs/alg2/3-58-bytes.md). Local limits throw ExecutionLimit. Host errors propagate.
 */
export function checkOperation(
  item: unknown,
  parameters: readonly ParameterDeclaration[],
  meter: ExpressionWork = new ExpressionWork(),
): CheckOperationResult {
  if (!(meter instanceof ExpressionWork)) throw new TypeError("the meter must be an ExpressionWork");
  return checkOperationIn(item, parameters, meter, undefined);
}

// ---------------------------------------------------------------------------------------------
// The program hook (docs/alg2/3-39-policy.md). Only ./internal/program.ts uses it.

/**
 * checkOperation for one where, project or match instruction of a program. The caller has
 * already replaced each relation operand by a declared relation of its own, so earlier results
 * arrive as ordinary relation declarations. Embedded literals and type items stay in the
 * decoded tree until the compiler reaches them. A binder must also avoid the whole namespace.
 */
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
  const seen = new Uint8Array(op.decls.names.length);
  const stack: Node[] = op.root === null ? [] : [op.root];
  if (op.right !== undefined) stack.push(op.right.root);
  while (stack.length > 0) {
    const n = stack.pop()!;
    ExpressionWork.lookup(meter);
    if (n.op === X_PARAM) seen[n.at] = 1;
    for (const k of n.kids) stack.push(k);
  }
  const out: string[] = [];
  for (let i = 0; i < seen.length; i += 1) if (seen[i] === 1) out.push(op.decls.names[i]!);
  return out;
}

function checkOperationIn(
  item: unknown,
  parameters: readonly (ParameterDeclaration | ProgramDeclaration)[],
  meter: ExpressionWork,
  context: ProgramState | undefined,
): CheckOperationResult {
  const b = new Build(ExpressionWork.valueMeter(meter));
  try {
    const decls = declarations(b, meter, parameters, context !== undefined);
    ExpressionWork.declarationNodes(meter, MAX_NODES - b.remaining);
    if (!Array.isArray(item)) throw new Invalid();
    const length: number = item.length;
    if (!Number.isSafeInteger(length) || length < 1) throw new Invalid();
    const tag: unknown = item[0];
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
    const c = new Compile(b, meter, (input as { of: Ty }).of, decls);
    c.context = context;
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
    if (typeLevels(result) > MAX_TYPE_LEVELS) throw new ExecutionLimit(`a result type exceeds ${MAX_TYPE_LEVELS} levels`);
    if (typeNodes(result) > MAX_NODES) throw new ExecutionLimit(`a result type exceeds ${MAX_NODES} expanded nodes`);
    return { ok: true, operation: makeOperation(Object.freeze({ kind: tag, at, input, root, decls, result, right, second: undefined })) };
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, reason: "invalid-program" };
    throw error;
  }
}

/**
 * `["union", [A], [B]]` (docs/alg2/3-59-union.md, "Combine two relations"), after the declarations:
 * exact arity three, A then B resolved as relation operands, then exact equality of the two row
 * types under one allowance of MAX_CHECK_VISITS structural visits. The walk compares the full
 * structure, names included, even when both operands share one declaration or one checked tree. The
 * result keeps A's Set type. No expression, key, binder or mode exists, so a union checks no
 * occurrence and reads no value parameter.
 */
function checkUnion(b: Build, xm: ExpressionWork, decls: Declarations, item: unknown[]): CheckedOperation {
  const at = relationOperand(b, xm, decls, item[1]);
  const secondAt = relationOperand(b, xm, decls, item[2]);
  const input = decls.types[at]!;
  const other = decls.types[secondAt]!;
  const visits: Visits = { left: MAX_CHECK_VISITS };
  if (!walkEqual(b.m, (input as { of: Ty }).of, (other as { of: Ty }).of, visits)) throw new Invalid();
  return makeOperation(Object.freeze({
    kind: "union", at, input, root: null, decls, result: input, right: undefined,
    second: Object.freeze({ at: secondAt, input: other }),
  }));
}

/**
 * `["walk", [K], [A]]` (docs/alg2/3-61-reach.md, "Follow supplied edges", item 1), after the
 * declarations: exact arity three, K then A resolved as relation operands. Then K's row must be a
 * record whose only name is vertex, and A's a record whose only names are from and to, each name
 * compared as Text; then from and to are each compared with vertex's type T by a full structural
 * walk under one allowance of MAX_CHECK_VISITS, even when they share one checked tree. A tuple, an
 * extra or renamed field, or any type difference is invalid-program. The result keeps K's Set type.
 */
function checkWalk(b: Build, xm: ExpressionWork, decls: Declarations, item: unknown[]): CheckedOperation {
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
  if (!walkEqual(b.m, vertex, ends[0]!, visits)) throw new Invalid();
  if (!walkEqual(b.m, vertex, ends[1]!, visits)) throw new Invalid();
  return makeOperation(Object.freeze({
    kind: "walk", at, input, root: null, decls, result: input, right: undefined,
    second: Object.freeze({ at: edgesAt, input: edges }),
  }));
}
const WALK_SEED_NAMES: readonly string[] = Object.freeze(["vertex"]);
const WALK_EDGE_NAMES: readonly string[] = Object.freeze(["from", "to"]);

/**
 * Exact type equality without the identity shortcut of typeEqual: every node of the shorter
 * common structure is visited and charged as one type check, names compared, even when a and b
 * are one tree. Under a check's allowance, stop before the visit that would exceed it.
 */
function walkEqual(m: ValueWork, a: Ty, b: Ty, visits: Visits): boolean {
  if (visits.left === 0) throw new ExecutionLimit(`a check exceeds ${MAX_CHECK_VISITS} type-node visits`);
  visits.left--;
  ValueWork.typeCheck(m);
  if (a.k !== b.k) return false;
  switch (a.k) {
    case OPTION:
    case LIST:
    case SET:
      return walkEqual(m, (a as { of: Ty }).of, (b as { of: Ty }).of, visits);
    case RECORD: {
      const x = a as Extract<Ty, { k: typeof RECORD }>;
      const y = b as Extract<Ty, { k: typeof RECORD }>;
      if (x.names.length !== y.names.length) return false;
      for (let i = 0; i < x.names.length; i += 1) {
        if (compareText(m, x.names[i]!, y.names[i]!) !== 0) return false;
        if (!walkEqual(m, x.types[i]!, y.types[i]!, visits)) return false;
      }
      return true;
    }
    case TUPLE: {
      const x = (a as { types: readonly Ty[] }).types;
      const y = (b as { types: readonly Ty[] }).types;
      if (x.length !== y.length) return false;
      for (let i = 0; i < x.length; i += 1) if (!walkEqual(m, x[i]!, y[i]!, visits)) return false;
      return true;
    }
    default:
      return true; // equal scalar or Target codes
  }
}

/**
 * The result type of expand for row type R and the type of its expression: Set({left R, value T})
 * for Option(T) or Set(T), and Set({left R, position Number, value T}) for List(T). The names are
 * in name order. R and T are shared, so a part they have in common counts on each appearance.
 * Any other expression type is invalid.
 */
function expandedType(row: Ty, selection: Ty): Ty {
  const k = selection.k;
  if (k !== OPTION && k !== SET && k !== LIST) throw new Invalid();
  const of = (selection as { of: Ty }).of;
  const names = k === LIST ? ["left", "position", "value"] : ["left", "value"];
  const types = k === LIST ? [row, NUMBER, of] : [row, of];
  return Object.freeze({ k: SET, of: Object.freeze({ k: RECORD, names: Object.freeze(names), types: Object.freeze(types) }) });
}
