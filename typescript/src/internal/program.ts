// Check and run one pinned program from its bytes (spec/alg2/09-programs.md, 11-program-bytes.md
// §§1–3 and 6) under the local policies of docs/alg2/3-39-policy.md and 3-40-computed-reads.md.
// ../program.ts holds the public entry points. The inspection functions live with the private
// state so no export can expose a plan's mutable bytes or indexes. Only tests lower the limits
// or run a symbolic experiment, which returns no handle.

import { isUint8Array } from "node:util/types";
import { sha256 } from "../assertion.ts";
import { isIndexName, keySetResponseType, type IndexName } from "../request.ts";
import { ExecutionLimit, framed, Unimplemented, Work } from "../restricted.ts";
import { MAX_SEQUENCE_COLUMNS, type Sequence } from "../sequence.ts";
import { assembleStrict, strictValue, type StrictRead } from "../strict.ts";
import {
  checkProgramOperation, checkProgramValues, decodeValuePair, ExpressionWork, isValue, makeProgramContext, makeValue,
  operationParameters, ProgramType, readTypeItem, runOperation, runValues, setSize, valuesParameters,
  type CheckedOperation, type CheckedValues, type MatchMode, type OperationRun, type ParameterKind, type ProgramDeclaration,
  type Value, type ValuesRun, type ValueType,
} from "../value.ts";
import type { Column } from "./acquire.ts";
import { ProgramWork } from "./program-work.ts";
import { DEFAULT_SEQUENCE_LIMITS, type SequenceLimits } from "./sequence.ts";
import { beginSequence } from "./session.ts";

// Only execute can start a continuing comparison or seal its results. The modules that
// check this key call the guard only at run time, never during module initialization.
const programKey = Symbol("program execution");
export function requireProgramKey(key: unknown): void {
  if (key !== programKey) throw new TypeError("only program execution can use a continuing sequence");
}

// ---------------------------------------------------------------------------------------------
// Limits

/** The local ceilings of one check or run, inclusive. A private execution policy, not a wire rule. */
export interface ProgramLimits {
  /** Program octets, checked on the real extent before copying. */
  readonly octets: number;
  /** Framed items, checked before the syntax tree is built. */
  readonly items: number;
  readonly parameters: number;
  readonly instructions: number;
  readonly outputs: number;
  /** Read declarations, unused ones included. */
  readonly reads: number;
  /** Argument entries and selected labels of one run, each. */
  readonly arguments: number;
  readonly selection: number;
}

export const PROGRAM_LIMITS: ProgramLimits = Object.freeze({
  octets: 16_777_216,
  items: 65_536,
  parameters: 64,
  instructions: 64,
  outputs: 64,
  reads: 16,
  arguments: 128,
  selection: 128,
});

/** Each supplied limit is a nonnegative integer no greater than the default. */
export function lowered(limits: unknown): ProgramLimits {
  if (typeof limits !== "object" || limits === null) throw new TypeError("limits must be an object");
  const out: Record<string, number> = {};
  for (const k of Object.keys(PROGRAM_LIMITS) as (keyof ProgramLimits)[]) {
    const n: unknown = (limits as Record<string, unknown>)[k];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > PROGRAM_LIMITS[k]) {
      throw new TypeError("a private limit can only be lowered");
    }
    out[k] = n;
  }
  return Object.freeze(out as unknown as ProgramLimits);
}

// ---------------------------------------------------------------------------------------------
// Results

export type Section = "parameters" | "slots" | "imports" | "instructions" | "outputs";
/** Section and zero-based ordinal pairs. The program root is the empty path. */
export type Site = readonly (readonly [section: Section, ordinal: number])[];

export type CheckProgramResult =
  | { readonly ok: true; readonly plan: ProgramPlan }
  | { readonly ok: false; readonly reason: "invalid-encoding" }
  | { readonly ok: false; readonly reason: "unsupported" | "invalid-program"; readonly site: Site };

export type RunProgramResult =
  | { readonly ok: true; readonly run: ProgramRun }
  | { readonly ok: false; readonly reason: "invalid-binding" | "identity-conflict" | "incomplete"; readonly site: Site };

/** A relation operand: a relation parameter, or the rows of an earlier instruction. */
export type OperandLink =
  | { readonly kind: "parameter"; readonly parameter: number }
  | { readonly kind: "instruction"; readonly instruction: number; readonly label: "rows" };

export type Operation = "read" | "values" | "where" | "project" | "match";

/** One expression of an instruction: its array path from the operation item and its octets in the program. */
export interface ExpressionSpan {
  readonly path: readonly number[];
  readonly start: number;
  readonly end: number;
}

interface Parameter {
  readonly name: string;
  readonly kind: ParameterKind;
  readonly type: ValueType;
  readonly checked: ProgramType;
  /** A relation parameter's empty Set, the witness of its type. */
  readonly empty: Value | null;
}

interface Instruction {
  readonly name: string;
  readonly operation: Operation;
  readonly index: IndexName | null;
  readonly mode: MatchMode | null;
  /** The slot position a read uses. */
  readonly slot: number | null;
  /** In operand order; a self match keeps both positions. */
  readonly operands: readonly OperandLink[];
  /** The positions of the value parameters the instruction reads, ascending. */
  readonly parameters: readonly number[];
  readonly result: ProgramType;
  readonly expressions: readonly ExpressionSpan[];
  /** Expression occurrences the instruction checked. */
  readonly checked: number;
  /** A where, project or match: the checked operation and the private binding name of each operand. */
  readonly checkedOperation: CheckedOperation | null;
  readonly bindingNames: readonly string[];
  /** A values item: its checked row expressions. */
  readonly checkedValues: CheckedValues | null;
}

interface Output {
  readonly name: string;
  readonly type: ValueType;
  readonly operand: OperandLink;
}

interface PlanState {
  readonly bytes: Uint8Array;
  readonly pin: Uint8Array;
  readonly parameters: readonly Parameter[];
  readonly slot: { readonly name: string; readonly mode: "indexed" } | null;
  readonly instructions: readonly Instruction[];
  readonly outputs: readonly Output[];
  readonly parameterIndex: ReadonlyMap<string, number>;
  readonly outputIndex: ReadonlyMap<string, number>;
  readonly valueParameters: readonly number[];
}

const sealedPlan = Symbol("checked program");
let constructPlan: (state: PlanState) => ProgramPlan;
let openPlan: (plan: unknown) => PlanState;

/** One checked program: its owned bytes, pin and checked declarations. Immutable. */
export class ProgramPlan {
  readonly #state: PlanState;
  private constructor(token: typeof sealedPlan, state: PlanState) {
    if (token !== sealedPlan) throw new TypeError("only checkProgram produces a ProgramPlan");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructPlan = (state) => new ProgramPlan(sealedPlan, state);
    openPlan = (plan) => {
      if (typeof plan !== "object" || plan === null || !(#state in plan)) throw new TypeError("expected a ProgramPlan from checkProgram");
      return (plan as ProgramPlan).#state;
    };
  }
}

interface InstructionRun {
  readonly value: Value;
  readonly read: StrictRead | null;
  readonly step: number | null;
  readonly operation: OperationRun | null;
  readonly values: ValuesRun | null;
  /** Expression occurrences executed by this instruction. */
  readonly executed: number;
}

interface RunState {
  readonly plan: ProgramPlan;
  readonly state: PlanState;
  /** The bound argument at each parameter position. */
  readonly arguments: readonly Value[];
  /** The selected output positions, ascending. */
  readonly selected: readonly number[];
  readonly instructions: readonly (InstructionRun | null)[];
  readonly sequence: Sequence;
  /** The instruction of each step. */
  readonly stepInstructions: readonly number[];
  /** The selected results in declaration order. */
  readonly results: readonly { readonly label: string; readonly output: number; readonly value: Value }[];
}

const sealedRun = Symbol("program run");
let constructRun: (state: RunState) => ProgramRun;
let openRun: (run: unknown) => RunState;

/** One successful run, sealed. */
export class ProgramRun {
  readonly #state: RunState;
  private constructor(token: typeof sealedRun, state: RunState) {
    if (token !== sealedRun) throw new TypeError("only runProgram produces a ProgramRun");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructRun = (state) => new ProgramRun(sealedRun, state);
    openRun = (run) => {
      if (typeof run !== "object" || run === null || !(#state in run)) throw new TypeError("expected a ProgramRun from runProgram");
      return (run as ProgramRun).#state;
    };
  }
}

// ---------------------------------------------------------------------------------------------
// The decoded tree

/**
 * The syntax tree of one framed item, built iteratively: arrays, Text, integers (a number when
 * safe, otherwise a bigint or an opaque bignum), byte strings as views, booleans and null.
 * Every array records its octet span in the snapshot.
 */
function decodeTree(bytes: Uint8Array): { root: unknown; spans: WeakMap<object, readonly [number, number]>; items: number } {
  const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  const bignum = Symbol("integer outside the syntax range");
  const spans = new WeakMap<object, readonly [number, number]>();
  const frames: { items: unknown[]; left: number; start: number }[] = [];
  let at = 0;
  let items = 0;
  const argument = (info: number): number | bigint => {
    if (info < 24) return info;
    const width = 1 << (info - 24);
    let a = 0n;
    for (let i = 0; i < width; i += 1) a = (a << 8n) | BigInt(bytes[at++]!);
    return a <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(a) : a;
  };
  for (;;) {
    const start = at;
    const initial = bytes[at++]!;
    const major = initial >> 5;
    const info = initial & 0x1f;
    items += 1;
    let value: unknown;
    if (major === 7) {
      value = info === 20 ? false : info === 21 ? true : null;
    } else {
      const a = argument(info);
      if (major === 0) {
        value = a;
      } else if (major === 1) {
        const z = -1n - BigInt(a);
        value = z >= BigInt(Number.MIN_SAFE_INTEGER) ? Number(z) : z;
      } else if (major === 2 || major === 3) {
        const end = at + Number(a);
        value = major === 2 ? bytes.subarray(at, end) : utf8.decode(bytes.subarray(at, end));
        at = end;
      } else if (major === 4) {
        if (a === 0) {
          value = [];
          spans.set(value as object, [start, at]);
        } else {
          frames.push({ items: [], left: Number(a), start });
          continue;
        }
      } else {
        // Framing admitted only the bignum tags 2 and 3, each on one byte string.
        const head = bytes[at++]!;
        const n = Number(argument(head & 0x1f));
        // Only literal payloads can use these integers. The literal reader decodes the
        // original span. Avoid building a growing bigint per octet in the syntax pass.
        at += n;
        items += 1;
        value = bignum;
      }
    }
    for (;;) {
      const top = frames[frames.length - 1];
      if (top === undefined) return { root: value, spans, items };
      top.items.push(value);
      top.left -= 1;
      if (top.left > 0) break;
      frames.pop();
      spans.set(top.items, [top.start, at]);
      value = top.items;
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Checking

/** A program fault at one site, thrown inside a check and caught at the boundary. */
class Fault {
  readonly site: Site;
  constructor(site: Site) {
    this.site = site;
  }
}

const DOMAIN = "rhizomatic.program";
const GENERATION = 2;
const PROFILE = "preview.1";
const ROOT: Site = Object.freeze([]);
const at = (section: Section, ordinal: number): Site => Object.freeze([Object.freeze([section, ordinal] as const)]);

/** Known operation tags of 11 §3 that this slice stops on locally. */
const DEFERRED = new Set(["union", "expand", "join", "attach", "summarize", "walk", "probe", "discover", "correct", "call"]);

const isName = (x: unknown): x is string => typeof x === "string" && x !== "";

export function checkProgramWith(bytes: unknown, meter: unknown, limits: ProgramLimits): CheckProgramResult {
  if (!ProgramWork.isProgramWork(meter)) throw new TypeError("the meter must be a ProgramWork");
  if (limits !== PROGRAM_LIMITS) limits = lowered(limits);
  if (!isUint8Array(bytes)) throw new TypeError("the program must be a Uint8Array");
  // The intrinsic extent, even on a view whose own properties shadow it.
  const length: number = Reflect.get(Uint8Array.prototype, "length", bytes);
  if (length > limits.octets) throw new ExecutionLimit(`a program exceeds ${limits.octets} octets`);
  const buffer: ArrayBufferLike = Reflect.get(Uint8Array.prototype, "buffer", bytes);
  const offset: number = Reflect.get(Uint8Array.prototype, "byteOffset", bytes);
  const owned = new Uint8Array(new Uint8Array(buffer, offset, length));
  ProgramWork.check(meter, length);
  const work = ProgramWork.budget(meter);
  Work.copy(work, length);

  const refuse = (result: CheckProgramResult): CheckProgramResult => {
    ProgramWork.checkRefusal(meter);
    return result;
  };
  const before = Work.itemCount(work);
  if (!framed(owned, work)) return refuse({ ok: false, reason: "invalid-encoding" });
  if (Work.itemCount(work) - before > limits.items) throw new ExecutionLimit(`a program exceeds ${limits.items} framed items`);
  const tree = decodeTree(owned);
  ProgramWork.syntax(meter, tree.items);
  const root = tree.root;
  if (!Array.isArray(root) || root.length === 0 || root[0] !== DOMAIN) return refuse({ ok: false, reason: "invalid-encoding" });
  if (root.length < 3 || root[1] !== GENERATION || root[2] !== PROFILE) return refuse({ ok: false, reason: "unsupported", site: ROOT });
  try {
    const state = checkTree(root, owned, tree.spans, meter, limits);
    ProgramWork.accept(meter);
    return { ok: true, plan: constructPlan(state) };
  } catch (error) {
    if (error instanceof Fault) return refuse({ ok: false, reason: "invalid-program", site: error.site });
    throw error;
  }
}

function checkTree(
  root: unknown[],
  owned: Uint8Array,
  spans: WeakMap<object, readonly [number, number]>,
  meter: ProgramWork,
  limits: ProgramLimits,
): PlanState {
  // The program root first: exact arity, five section arrays and at least one output.
  if (root.length !== 8) throw new Fault(ROOT);
  const sections = root.slice(3) as unknown[];
  for (const s of sections) if (!Array.isArray(s)) throw new Fault(ROOT);
  const [params, slots, imports, instructions, outputs] = sections as unknown[][];
  if (outputs!.length === 0) throw new Fault(ROOT);
  if (params!.length > limits.parameters) throw new ExecutionLimit(`a program exceeds ${limits.parameters} parameters`);
  if (instructions!.length > limits.instructions) throw new ExecutionLimit(`a program exceeds ${limits.instructions} instructions`);
  if (outputs!.length > limits.outputs) throw new ExecutionLimit(`a program exceeds ${limits.outputs} outputs`);

  const vm = ProgramWork.valueMeter(meter);
  const xm = ProgramWork.expressionMeter(meter);
  /** One type item of the tree under the shared strict reader, or null. */
  const typeOf = (item: unknown): ValueType | null => {
    ProgramWork.type(meter);
    if (typeof item === "number") {
      // A scalar code below 24 is a single octet.
      return Number.isInteger(item) && item >= 0 && item < 24 ? readTypeItem(Uint8Array.of(item), vm) : null;
    }
    if (!Array.isArray(item)) return null;
    const span = spans.get(item)!;
    return readTypeItem(owned.subarray(span[0], span[1]), vm);
  };
  const literalOf = (pair: readonly unknown[]): Value | null => {
    ProgramWork.literal(meter);
    const span = spans.get(pair);
    if (span === undefined) return null;
    const decoded = decodeValuePair(owned.subarray(span[0], span[1]), undefined, vm);
    return decoded.ok ? decoded.value : null;
  };
  const emptyOf = (type: ValueType): Value => {
    const made = makeValue(type, [], vm);
    if (!made.ok) throw new Error("a checked Set type has an empty value");
    return made.value;
  };

  // One local namespace: parameters, slots, imports and instructions.
  const local = new Map<string, true>();
  const declare = (name: string, site: Site) => {
    ProgramWork.name(meter);
    if (local.has(name)) throw new Fault(site);
    local.set(name, true);
  };

  const parameters: Parameter[] = [];
  const parameterIndex = new Map<string, number>();
  const valueParameters: number[] = [];
  for (let i = 0; i < params!.length; i += 1) {
    const site = at("parameters", i);
    ProgramWork.declaration(meter);
    const e = params![i];
    if (!Array.isArray(e) || e.length !== 3) throw new Fault(site);
    const [name, kind, typeItem] = e as [unknown, unknown, unknown];
    if (!isName(name)) throw new Fault(site);
    declare(name, site);
    if (kind !== "value" && kind !== "relation") throw new Fault(site);
    const type = typeOf(typeItem);
    if (type === null) throw new Fault(site);
    let empty: Value | null = null;
    if (kind === "relation") {
      if (type.kind !== "set" || (type.of.kind !== "record" && type.of.kind !== "tuple")) throw new Fault(site);
      empty = emptyOf(type);
    } else {
      valueParameters.push(i);
    }
    parameterIndex.set(name, i);
    const checkedType = empty === null ? ProgramType.fromType(type, vm) : ProgramType.ofValue(empty);
    parameters.push(Object.freeze({ name, kind, type, empty, checked: checkedType }));
  }

  let slot: PlanState["slot"] = null;
  for (let j = 0; j < slots!.length; j += 1) {
    const site = at("slots", j);
    ProgramWork.declaration(meter);
    const e = slots![j];
    if (!Array.isArray(e) || e.length !== 2) throw new Fault(site);
    const [name, mode] = e as [unknown, unknown];
    if (!isName(name)) throw new Fault(site);
    declare(name, site);
    if (mode !== "indexed" && mode !== "batch") throw new Fault(site);
    if (mode === "batch") throw new Unimplemented("a batch slot is not implemented");
    if (j > 0) throw new Unimplemented("more than one slot is not implemented");
    slot = Object.freeze({ name, mode });
  }

  if (imports!.length > 0) {
    ProgramWork.declaration(meter);
    throw new Unimplemented("imports are not implemented");
  }

  // Look ahead once for every instruction name a binder must avoid: each entry with the exact
  // form [name, operation] declares its name, whatever its operation. Any other entry declares
  // nothing here and still faults at its own position, so the earliest fault decides.
  const namespace: string[] = [...parameters.map((p) => p.name)];
  if (slot !== null) namespace.push(slot.name);
  for (const e of instructions!) {
    if (Array.isArray(e) && e.length === 2 && isName(e[0])) namespace.push(e[0]);
  }
  const context = makeProgramContext(namespace, literalOf, typeOf, xm);

  const operand = (x: unknown, site: Site, earlier: ReadonlyMap<string, number>): OperandLink => {
    ProgramWork.operand(meter);
    if (!Array.isArray(x)) throw new Fault(site);
    if (x.length === 1) {
      const p = isName(x[0]) ? parameterIndex.get(x[0]) : undefined;
      if (p === undefined || parameters[p]!.kind !== "relation") throw new Fault(site);
      return Object.freeze({ kind: "parameter", parameter: p });
    }
    if (x.length !== 2) throw new Fault(site);
    const k = isName(x[0]) ? earlier.get(x[0]) : undefined;
    if (k === undefined || x[1] !== "rows") throw new Fault(site);
    return Object.freeze({ kind: "instruction", instruction: k, label: "rows" });
  };

  const checked: Instruction[] = [];
  const earlier = new Map<string, number>();
  const linkType = (link: OperandLink): ProgramType =>
    link.kind === "parameter" ? parameters[link.parameter]!.checked : checked[link.instruction]!.result;
  const linkName = (link: OperandLink): string =>
    link.kind === "parameter" ? parameters[link.parameter]!.name : checked[link.instruction]!.name;
  let reads = 0;
  for (let k = 0; k < instructions!.length; k += 1) {
    const site = at("instructions", k);
    ProgramWork.declaration(meter);
    const e = instructions![k];
    if (!Array.isArray(e) || e.length !== 2) throw new Fault(site);
    const [name, op] = e as [unknown, unknown];
    if (!isName(name)) throw new Fault(site);
    declare(name, site);
    if (!Array.isArray(op) || op.length === 0 || typeof op[0] !== "string") throw new Fault(site);
    const tag = op[0];
    let instruction: Instruction;
    if (tag === "read") {
      reads += 1;
      if (reads > limits.reads) throw new ExecutionLimit(`a program exceeds ${limits.reads} reads`);
      instruction = checkRead(op, name, site);
    } else if (tag === "values") {
      instruction = checkValuesItem(op, name, site);
    } else if (tag === "where" || tag === "project" || tag === "match") {
      instruction = checkPure(op, tag, name, site);
    } else if (DEFERRED.has(tag)) {
      throw new Unimplemented(`the ${tag} instruction is not implemented`);
    } else {
      throw new Fault(site);
    }
    checked.push(instruction);
    earlier.set(name, k);
  }

  function checkRead(op: unknown[], name: string, site: Site): Instruction {
    if (op.length !== 4) throw new Fault(site);
    const [, source, index, keys] = op;
    if (slot === null || source !== slot.name) throw new Fault(site);
    if (!isIndexName(index)) throw new Fault(site);
    // Only a batch slot can use the all index; batch slots stop above.
    if (index === "all") throw new Fault(site);
    const link = operand(keys, site, earlier);
    // The exact key schema against the operand's checked type: a parameter's or an earlier
    // result's, shared and never expanded. Only the bounded index schemas are compared.
    const keyType = link.kind === "parameter" ? parameters[link.parameter]!.empty! : linkType(link).emptySet();
    if (keyType === null) throw new Error("a relation operand has a Set type");
    const result = keySetResponseType(index, keyType, vm);
    if (result === null) throw new Fault(site);
    return Object.freeze({
      name, operation: "read", index, mode: null, slot: 0, operands: Object.freeze([link]), parameters: Object.freeze([]),
      result: ProgramType.ofValue(emptyOf(result)), expressions: Object.freeze([]), checked: 0, checkedOperation: null,
      bindingNames: Object.freeze([]), checkedValues: null,
    }) satisfies Instruction;
  }

  function checkValuesItem(op: unknown[], name: string, site: Site): Instruction {
    // Only the value parameters are declared: no relation operand supplies a row.
    const decls: ProgramDeclaration[] = valueParameters.map((i) => [parameters[i]!.name, "value", parameters[i]!.checked] as const);
    const start = ExpressionWork.checkedCount(xm);
    const result = checkProgramValues(op, decls, context, xm);
    if (!result.ok) throw new Fault(site);
    const used = valuesParameters(result.values, xm);
    ProgramWork.references(meter, used.length);
    const positions = used.map((n) => parameterIndex.get(n)!).sort((x, y) => x - y);
    const rows = op[2] as unknown[];
    return Object.freeze({
      name, operation: "values", index: null, mode: null, slot: null, operands: Object.freeze([]), parameters: Object.freeze(positions),
      result: ProgramType.ofValues(result.values),
      expressions: Object.freeze(rows.map((row, i) => {
        const span = spans.get(row as object)!;
        return Object.freeze({ path: Object.freeze([2, i]), start: span[0], end: span[1] });
      })),
      checked: ExpressionWork.checkedCount(xm) - start, checkedOperation: null, bindingNames: Object.freeze([]),
      checkedValues: result.values,
    }) satisfies Instruction;
  }

  function checkPure(op: unknown[], tag: "where" | "project" | "match", name: string, site: Site): Instruction {
    const paired = tag === "match";
    if (op.length !== (paired ? 6 : 3)) throw new Fault(site);
    let mode: MatchMode | null = null;
    if (paired) {
      if (op[5] !== "present" && op[5] !== "absent") throw new Fault(site);
      mode = op[5];
    }
    const links = [operand(op[1], site, earlier)];
    if (paired) links.push(operand(op[2], site, earlier));
    // Each operand becomes a declared relation under the name of its parameter or producing
    // instruction: distinct local names, never a value parameter, so no caller reference can
    // reach it except through the operand itself.
    const decls: ProgramDeclaration[] = valueParameters.map((i) => [parameters[i]!.name, "value", parameters[i]!.checked] as const);
    const names = links.map(linkName);
    // A self match declares its one relation once and keeps both operand positions.
    const distinct = paired && names[0] === names[1] ? 1 : links.length;
    for (let j = 0; j < distinct; j += 1) decls.push([names[j]!, "relation", linkType(links[j]!)]);
    const item = paired ? [tag, [names[0]], [names[1]], op[3], op[4], op[5]] : [tag, [names[0]], op[2]];
    const start = ExpressionWork.checkedCount(xm);
    const result = checkProgramOperation(item, decls, context, xm);
    if (!result.ok) throw new Fault(site);
    const used = operationParameters(result.operation, xm);
    ProgramWork.references(meter, used.length);
    const positions = used.map((n) => parameterIndex.get(n)!).sort((x, y) => x - y);
    const paths = paired ? [3, 4] : [2];
    return Object.freeze({
      name, operation: tag, index: null, mode, slot: null, operands: Object.freeze(links), parameters: Object.freeze(positions),
      result: ProgramType.ofOperation(result.operation),
      expressions: Object.freeze(paths.map((p) => {
        const span = spans.get(op[p] as object)!;
        return Object.freeze({ path: Object.freeze([p]), start: span[0], end: span[1] });
      })),
      checked: ExpressionWork.checkedCount(xm) - start, checkedOperation: result.operation, bindingNames: Object.freeze(names),
      checkedValues: null,
    }) satisfies Instruction;
  }

  const out: Output[] = [];
  const outputIndex = new Map<string, number>();
  for (let o = 0; o < outputs!.length; o += 1) {
    const site = at("outputs", o);
    ProgramWork.declaration(meter);
    const e = outputs![o];
    if (!Array.isArray(e) || e.length !== 3) throw new Fault(site);
    const [label, typeItem, x] = e as [unknown, unknown, unknown];
    if (!isName(label)) throw new Fault(site);
    ProgramWork.name(meter);
    if (outputIndex.has(label)) throw new Fault(site);
    const type = typeOf(typeItem);
    if (type === null || type.kind !== "set") throw new Fault(site);
    const link = operand(x, site, earlier);
    if (!linkType(link).matches(emptyOf(type), vm)) throw new Fault(site);
    outputIndex.set(label, o);
    out.push(Object.freeze({ name: label, type, operand: link }));
  }

  return Object.freeze({
    bytes: owned,
    pin: hashOnce(owned, meter),
    parameters: Object.freeze(parameters),
    slot,
    instructions: Object.freeze(checked),
    outputs: Object.freeze(out),
    parameterIndex,
    outputIndex,
    valueParameters: Object.freeze(valueParameters),
  });
}

/** The program pin: SHA-256 of exactly the accepted octets, once. */
function hashOnce(bytes: Uint8Array, meter: ProgramWork): Uint8Array {
  Work.hash(ProgramWork.budget(meter), bytes.length);
  return sha256(bytes);
}

// ---------------------------------------------------------------------------------------------
// Running

function arrayLength(array: readonly unknown[]): number {
  const n: unknown = array.length;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 0xffff_ffff) throw new TypeError("invalid array length");
  return n;
}

/** Own entries of a host array, each read once. A hole or inherited entry throws TypeError. */
function* ownEntries(array: unknown, limit: number, what: string): Generator<unknown> {
  if (!Array.isArray(array)) throw new TypeError(`${what} must be an array`);
  const n = arrayLength(array);
  if (n > limit) throw new ExecutionLimit(`${what} exceeds ${limit} entries`);
  for (let i = 0; i < n; i += 1) {
    if (!Object.hasOwn(array, i)) throw new TypeError(`${what} has a missing entry`);
    yield array[i];
  }
}

export function runProgramWith(
  plan: unknown,
  args: unknown,
  selection: unknown,
  clock: unknown,
  columns: unknown,
  meter: unknown,
  limits: ProgramLimits,
  sequenceLimits: SequenceLimits = DEFAULT_SEQUENCE_LIMITS,
): RunProgramResult {
  const r = execute(plan, args, selection, clock, columns, meter, limits, sequenceLimits, null);
  if (r.ok && r.run === null) throw new Error("a run without a label returns its run");
  return r as RunProgramResult;
}

/**
 * A collision experiment of the tests only: the label files bodies at a symbolic address in the
 * continuing identity comparison only. The run returns its outcome and never a handle.
 */
export function runSymbolic(
  plan: unknown,
  args: unknown,
  selection: unknown,
  clock: unknown,
  columns: unknown,
  label: (ref: Uint8Array) => Uint8Array,
  meter: unknown = new ProgramWork(),
): { readonly ok: true } | { readonly ok: false; readonly reason: "invalid-binding" | "identity-conflict" | "incomplete"; readonly site: Site } {
  if (typeof label !== "function") throw new TypeError("a symbolic run needs a label");
  const r = execute(plan, args, selection, clock, columns, meter, PROGRAM_LIMITS, DEFAULT_SEQUENCE_LIMITS, label);
  return r.ok ? { ok: true } : r;
}

function execute(
  plan: unknown,
  args: unknown,
  selection: unknown,
  clock: unknown,
  columns: unknown,
  meter: unknown,
  limits: ProgramLimits,
  sequenceLimits: SequenceLimits,
  label: ((ref: Uint8Array) => Uint8Array) | null,
): RunProgramResult | { readonly ok: true; readonly run: null } {
  if (!ProgramWork.isProgramWork(meter)) throw new TypeError("the meter must be a ProgramWork");
  if (limits !== PROGRAM_LIMITS) limits = lowered(limits);
  const s = openPlan(plan);
  ProgramWork.run(meter);
  if (clock !== null && typeof clock !== "bigint") throw new TypeError("the clock is null or a bigint Time");

  // Host inputs, each length and own entry read once and snapshotted.
  const supplied: { readonly name: string; readonly value: Value }[] = [];
  for (const entry of ownEntries(args, limits.arguments, "the arguments")) {
    ProgramWork.argument(meter);
    if (!Array.isArray(entry) || arrayLength(entry) !== 2 || !Object.hasOwn(entry, 0)) {
      throw new TypeError("an argument is a [name, Value] pair");
    }
    const name: unknown = entry[0];
    if (!Object.hasOwn(entry, 1)) throw new TypeError("an argument is missing its value");
    const value: unknown = entry[1];
    if (typeof name !== "string") throw new TypeError("an argument name is Text");
    if (!isValue(value)) throw new TypeError("an argument is a checked Value");
    supplied.push({ name, value });
  }
  const labels: string[] = [];
  for (const label of ownEntries(selection, limits.selection, "the selection")) {
    ProgramWork.selection(meter);
    if (typeof label !== "string") throw new TypeError("a selected label is Text");
    labels.push(label);
  }
  if (!Array.isArray(columns)) throw new TypeError("the columns must be an array");
  const width = arrayLength(columns);
  if (width > MAX_SEQUENCE_COLUMNS) throw new ExecutionLimit(`the columns exceed ${MAX_SEQUENCE_COLUMNS} entries`);

  const refuse = (reason: "invalid-binding" | "identity-conflict" | "incomplete", site: Site): RunProgramResult => {
    ProgramWork.runRefusal(meter);
    return { ok: false, reason, site };
  };

  // Binding in 09 §4 order: the root, then each parameter in declaration order, then the slot.
  const selected = new Uint8Array(s.outputs.length);
  let rootFault = labels.length === 0;
  for (const label of labels) {
    const o = s.outputIndex.get(label);
    if (o === undefined || selected[o] === 1) rootFault = true;
    else selected[o] = 1;
  }
  const counts = new Uint32Array(s.parameters.length);
  const bound: (Value | undefined)[] = new Array(s.parameters.length).fill(undefined);
  for (const a of supplied) {
    const i = s.parameterIndex.get(a.name);
    if (i === undefined) {
      rootFault = true;
      continue;
    }
    counts[i]! += 1;
    bound[i] = a.value;
  }
  if (s.slot === null && width > 0) rootFault = true;
  if (rootFault) return refuse("invalid-binding", ROOT);
  for (let i = 0; i < s.parameters.length; i += 1) {
    if (counts[i] !== 1 || !s.parameters[i]!.checked.matches(bound[i]!, ProgramWork.valueMeter(meter))) return refuse("invalid-binding", at("parameters", i));
  }
  if (s.slot !== null && width === 0) return refuse("invalid-binding", at("slots", 0));
  const values = bound as Value[];

  // Demand: back from the selected outputs through every relation operand, each producer once.
  const n = s.instructions.length;
  const marked = new Uint8Array(n);
  const selectedOutputs: number[] = [];
  for (let o = 0; o < s.outputs.length; o += 1) {
    if (selected[o] !== 1) continue;
    selectedOutputs.push(o);
    const link = s.outputs[o]!.operand;
    ProgramWork.edge(meter);
    if (link.kind === "instruction") marked[link.instruction] = 1;
  }
  for (let k = n - 1; k >= 0; k -= 1) {
    if (marked[k] !== 1) continue;
    ProgramWork.mark(meter);
    for (const link of s.instructions[k]!.operands) {
      ProgramWork.edge(meter);
      if (link.kind === "instruction") marked[link.instruction] = 1;
    }
  }

  // The demanded reads, each over the whole slot in order. The logical uses of a read on parameter
  // keys are known now; a read on computed keys reserves its own when reached.
  let demandedReads = 0;
  let known = 0;
  for (let k = 0; k < n; k += 1) {
    const ins = s.instructions[k]!;
    if (marked[k] !== 1 || ins.operation !== "read") continue;
    demandedReads += 1;
    const link = ins.operands[0]!;
    if (link.kind === "parameter") known += setSize(values[link.parameter]!) * width;
  }
  // The width is already fixed. Let the preflight snapshot each column completely before a
  // getter for the next entry can change its coordinates or routes.
  const slotColumns = new Array<Column>(width);
  for (let j = 0; j < width; j += 1) {
    Object.defineProperty(slotColumns, j, { get() {
      if (!Object.hasOwn(columns, j)) throw new TypeError("a column is missing");
      return columns[j];
    } });
  }
  const dm = ProgramWork.demandMeter(meter);
  const session = beginSequence(programKey, clock as bigint | null, slotColumns, demandedReads, known, dm, label, sequenceLimits);

  // Each marked instruction once, in declaration order, on the actual checked results.
  const runs: (InstructionRun | null)[] = new Array(n).fill(null);
  const stepInstructions: number[] = [];
  const valueOf = (link: OperandLink): Value =>
    link.kind === "parameter" ? values[link.parameter]! : runs[link.instruction]!.value;
  const xm = ProgramWork.expressionMeter(meter);
  const valueBindings = (): (readonly [string, Value])[] => s.valueParameters.map((i) => [s.parameters[i]!.name, values[i]!] as const);
  for (let k = 0; k < n; k += 1) {
    const ins = s.instructions[k]!;
    if (marked[k] !== 1) continue;
    if (ins.operation === "read") {
      const link = ins.operands[0]!;
      ProgramWork.steps(meter, 1);
      const stepped = session.step(ins.index!, valueOf(link), link.kind === "parameter");
      if (!stepped.ok) return refuse(stepped.reason, at("instructions", k));
      const t = stepInstructions.length;
      stepInstructions.push(k);
      const f = stepped.step;
      const assembled = assembleStrict(f.index, f.keys, f.names, f.demands, dm);
      ProgramWork.assembly(meter);
      if (!assembled.ok) return refuse("incomplete", at("instructions", k));
      ProgramWork.execute(meter);
      runs[k] = Object.freeze({ value: strictValue(assembled.read), read: assembled.read, step: t, operation: null, values: null, executed: 0 });
      continue;
    }
    const start = ExpressionWork.executedCount(xm);
    if (ins.operation === "values") {
      const ran = runValues(ins.checkedValues!, valueBindings(), xm);
      if (!ran.ok) throw new Error("a checked values item refused its checked bindings");
      ProgramWork.execute(meter);
      runs[k] = Object.freeze({ value: ran.run.result, read: null, step: null, operation: null, values: ran.run, executed: ExpressionWork.executedCount(xm) - start });
      continue;
    }
    const bindings = valueBindings();
    const self = ins.operands.length === 2 && ins.bindingNames[0] === ins.bindingNames[1];
    const count = self ? 1 : ins.operands.length;
    for (let j = 0; j < count; j += 1) bindings.push([ins.bindingNames[j]!, valueOf(ins.operands[j]!)]);
    const ran = runOperation(ins.checkedOperation!, bindings, xm);
    if (!ran.ok) throw new Error("a checked operation refused its checked bindings");
    ProgramWork.execute(meter);
    runs[k] = Object.freeze({ value: ran.run.result, read: null, step: null, operation: ran.run, values: null, executed: ExpressionWork.executedCount(xm) - start });
  }
  // Never return a handle from a symbolic experiment.
  if (label !== null) return { ok: true, run: null };
  const sequence = session.seal();

  const results = selectedOutputs.map((o) => {
    const value = valueOf(s.outputs[o]!.operand);
    ProgramWork.result(meter, setSize(value));
    return Object.freeze({ label: s.outputs[o]!.name, output: o, value });
  });
  let links = 0;
  for (let k = 0; k < n; k += 1) if (runs[k] !== null) links += 1 + s.instructions[k]!.operands.length;
  ProgramWork.retain(meter, links + stepInstructions.length + results.length);
  return {
    ok: true,
    run: constructRun(Object.freeze({
      plan: plan as ProgramPlan,
      state: s,
      arguments: Object.freeze(values.slice()),
      selected: Object.freeze(selectedOutputs),
      instructions: Object.freeze(runs),
      sequence,
      stepInstructions: Object.freeze(stepInstructions),
      results: Object.freeze(results),
    })),
  };
}

// ---------------------------------------------------------------------------------------------
// The plan

type Plan = ProgramPlan;
type Run = ProgramRun;

function position(x: unknown, length: number, what: string): number {
  if (typeof x !== "number" || !Number.isInteger(x) || x < 0 || x >= length) throw new RangeError(`${what} must be an integer within the program`);
  return x;
}

/** Deep copies of a ValueType, so no inspection can change the plan. */
function copyType(t: ValueType): ValueType {
  switch (t.kind) {
    case "option":
    case "list":
    case "set":
      return { kind: t.kind, of: copyType(t.of) };
    case "record":
      return { kind: "record", fields: t.fields.map(([n, f]) => [n, copyType(f)] as const) };
    case "tuple":
      return { kind: "tuple", items: t.items.map(copyType) };
    default:
      return { kind: t.kind };
  }
}

const copyLink = (l: OperandLink): OperandLink =>
  l.kind === "parameter" ? { kind: "parameter", parameter: l.parameter } : { kind: "instruction", instruction: l.instruction, label: l.label };

/** A fresh copy of the exact accepted octets. */
export function programBytes(plan: Plan): Uint8Array {
  return openPlan(plan).bytes.slice();
}

/** A fresh copy of the 32-octet program pin. */
export function programPin(plan: Plan): Uint8Array {
  return openPlan(plan).pin.slice();
}

export interface ProgramInterface {
  readonly parameters: { readonly name: string; readonly kind: ParameterKind; readonly type: ValueType }[];
  readonly slots: { readonly name: string; readonly mode: "indexed" }[];
  readonly outputs: { readonly name: string; readonly type: ValueType }[];
}

/** The ordered interface: parameters, slots and output labels with their types. Fresh copies. */
export function programInterface(plan: Plan): ProgramInterface {
  const s = openPlan(plan);
  return {
    parameters: s.parameters.map((p) => ({ name: p.name, kind: p.kind, type: copyType(p.type) })),
    slots: s.slot === null ? [] : [{ name: s.slot.name, mode: s.slot.mode }],
    outputs: s.outputs.map((o) => ({ name: o.name, type: copyType(o.type) })),
  };
}

/** The number of declarations in each section. */
export function programCounts(plan: Plan): { parameters: number; slots: number; instructions: number; outputs: number } {
  const s = openPlan(plan);
  return { parameters: s.parameters.length, slots: s.slot === null ? 0 : 1, instructions: s.instructions.length, outputs: s.outputs.length };
}

export interface InstructionFields {
  readonly name: string;
  readonly operation: Operation;
  /** A read's index, otherwise null. */
  readonly index: IndexName | null;
  /** A match's mode, otherwise null. */
  readonly mode: MatchMode | null;
  /** A read's slot position, otherwise null. */
  readonly slot: number | null;
  /** Relation operands in operand order; a self match lists the same operand twice. */
  readonly operands: OperandLink[];
  /** The positions of the value parameters the instruction reads, ascending. */
  readonly parameters: number[];
  /** The exact result type of its rows. */
  readonly result: ValueType;
  /** Each expression's array path from the operation item and its octets in the program bytes. */
  readonly expressions: ExpressionSpan[];
  /** Expression occurrences checked. */
  readonly checked: number;
}

/** One instruction by declaration position. */
export function programInstruction(plan: Plan, instruction: number): InstructionFields {
  const s = openPlan(plan);
  const ins = s.instructions[position(instruction, s.instructions.length, "an instruction")]!;
  return {
    name: ins.name,
    operation: ins.operation,
    index: ins.index,
    mode: ins.mode,
    slot: ins.slot,
    operands: ins.operands.map(copyLink),
    parameters: ins.parameters.slice(),
    result: ins.result.inspect(),
    expressions: ins.expressions.map((e) => ({ path: e.path.slice(), start: e.start, end: e.end })),
    checked: ins.checked,
  };
}

/** One output by declaration position: its label, type and operand. */
export function programOutput(plan: Plan, output: number): { readonly name: string; readonly type: ValueType; readonly operand: OperandLink } {
  const s = openPlan(plan);
  const o = s.outputs[position(output, s.outputs.length, "an output")]!;
  return { name: o.name, type: copyType(o.type), operand: copyLink(o.operand) };
}

// ---------------------------------------------------------------------------------------------
// The run

/** The plan the run used. */
export function runPlan(run: Run): Plan {
  return openRun(run).plan;
}

/** The bound argument at a parameter position. */
export function runArgument(run: Run, parameter: number): Value {
  const r = openRun(run);
  return r.arguments[position(parameter, r.arguments.length, "a parameter")]!;
}

/** The selected labels in declaration order. */
export function runSelection(run: Run): string[] {
  const r = openRun(run);
  return r.selected.map((o) => r.state.outputs[o]!.name);
}

export interface RunResult {
  readonly label: string;
  /** The output's declaration position. */
  readonly output: number;
  readonly value: Value;
}

/** The selected results in declaration order, each with its label and output position. */
export function runResults(run: Run): RunResult[] {
  return openRun(run).results.map((x) => ({ label: x.label, output: x.output, value: x.value }));
}

/** One result by its zero-based index in runResults. */
export function runResult(run: Run, index: number): RunResult {
  const r = openRun(run);
  const x = r.results[position(index, r.results.length, "a result")]!;
  return { label: x.label, output: x.output, value: x.value };
}

export type InstructionRunFields =
  | { readonly executed: false }
  | {
    readonly executed: true;
    readonly value: Value;
    /** A read's strict read and sequence step. */
    readonly read: StrictRead | null;
    readonly step: number | null;
    /** A where, project or match: its run with its row links. */
    readonly operation: OperationRun | null;
    /** A values item: its run with the expression positions behind each result row. */
    readonly values: ValuesRun | null;
    /** Expression occurrences executed. */
    readonly occurrences: number;
  };

/** One instruction by declaration position: skipped, or executed with its Value and evidence. */
export function runInstruction(run: Run, instruction: number): InstructionRunFields {
  const r = openRun(run);
  const x = r.instructions[position(instruction, r.instructions.length, "an instruction")];
  if (x === null || x === undefined) return { executed: false };
  return { executed: true, value: x.value, read: x.read, step: x.step, operation: x.operation, values: x.values, occurrences: x.executed };
}

/** The value an operand of an executed instruction received: an argument or an earlier result. */
export function runOperand(run: Run, instruction: number, operand: number): Value {
  const r = openRun(run);
  const k = position(instruction, r.instructions.length, "an instruction");
  if (r.instructions[k] === null) throw new RangeError("the instruction did not run");
  const links = r.state.instructions[k]!.operands;
  const link = links[position(operand, links.length, "an operand")]!;
  return link.kind === "parameter" ? r.arguments[link.parameter]! : r.instructions[link.instruction]!.value;
}

/** The passed sequence of strict steps, possibly empty. */
export function runSequence(run: Run): Sequence {
  return openRun(run).sequence;
}

/** The instruction behind a zero-based sequence step. */
export function runStepInstruction(run: Run, step: number): number {
  const r = openRun(run);
  return r.stepInstructions[position(step, r.stepInstructions.length, "a step")]!;
}
