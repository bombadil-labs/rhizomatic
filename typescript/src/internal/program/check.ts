// The check of one program body from its bytes: spec/alg2/11-program-bytes.md §§1–4.

import { isUint8Array } from "node:util/types";
import { sha256 } from "../../assertion.ts";
import { isIndexName, keySetResponseType } from "../../request.ts";
import { ExecutionLimit, framed, Unimplemented, Work } from "../../restricted.ts";
import {
  decodeValuePair, ExpressionWork, makeValue, type MatchMode, RuleWork, type Value, type ValueType,
} from "../../value.ts";
import { readTypeItem } from "../value/bytes.ts";
import {
  checkProgramExpression, expressionHasType, expressionParameters,
} from "../value/expression.ts";
import { checkProgramOperation, operationParameters } from "../value/operation.ts";
import { makeProgramContext, type ProgramDeclaration, ProgramType } from "../value/plan.ts";
import { checkProgramValues, valuesParameters } from "../value/relation.ts";
import { checkProgramRule, ruleParameters } from "../value/rule.ts";
import { checkProgramSummary, summaryParameters, summaryProgramType } from "../value/summary.ts";
import { ProgramWork } from "../program-work.ts";
import { lowered, PROGRAM_LIMITS, type ProgramLimits } from "./limits.ts";
import {
  type CallArgument, type CheckProgramResult, constructPlan, type DiscoverMode,
  type ExpectedInterface, type ExpressionSpan, type ImportDecl, type Instruction, type Link,
  type Operation, type Output, type Parameter, type PlanState, type Port, type Section, type Site,
} from "./state.ts";

// ---------------------------------------------------------------------------------------------
// The decoded tree

/**
 * The syntax tree of one framed item, built iteratively: arrays, Text, integers (a number when
 * safe, otherwise a bigint or an opaque bignum), byte strings as views, booleans and null.
 * Every array records its octet span in the snapshot.
 */
export function decodeTree(bytes: Uint8Array): { root: unknown; spans: WeakMap<object, readonly [number, number]>; items: number } {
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
// Checking one body

/** A program fault at one site, thrown inside a check and caught at the boundary. */
export class Fault {
  readonly site: Site;
  constructor(site: Site) {
    this.site = site;
  }
}

export const DOMAIN = "rhizomatic.program";
export const GENERATION = 2;
export const PROFILE = "preview.1";
export const ROOT: Site = Object.freeze([]);
export const at = (section: Section, ordinal: number): Site => Object.freeze([Object.freeze([section, ordinal] as const)]);
export const prefixed = (section: Section, ordinal: number, site: Site): Site =>
  Object.freeze([Object.freeze([section, ordinal] as const), ...site]);

/** Known operation tags of 11 §3 that this slice stops on locally: none since docs/alg2/3-64-ready.md. */
const DEFERRED = new Set<string>();

/** The three results of correct, in port order, and their exact types (08 §6). */
const CORRECT_LABELS: readonly string[] = Object.freeze(["survivors", "causes", "decisions"]);
const REF_T: ValueType = { kind: "ref" };
const SEEDS_T: ValueType = { kind: "set", of: { kind: "record", fields: [["ref", REF_T]] } };
const ROLES_T: ValueType = { kind: "set", of: { kind: "record", fields: [["role", { kind: "text" }]] } };
/** The rows of discover: Set(Pointer) with the five fields of 04 §2 (docs/alg2/3-62-echoes.md). */
const POINTERS_T: ValueType = {
  kind: "set",
  of: {
    kind: "record",
    fields: [
      ["context", { kind: "option", of: { kind: "text" } }], ["position", { kind: "number" }], ["ref", REF_T], ["role", { kind: "text" }],
      ["target", { kind: "target" }],
    ],
  },
};
const CORRECT_TYPES: readonly ValueType[] = Object.freeze([
  SEEDS_T,
  { kind: "set", of: { kind: "record", fields: [["disputes", { kind: "set", of: REF_T }], ["suppressors", { kind: "set", of: REF_T }], ["target", REF_T]] } },
  { kind: "set", of: { kind: "record", fields: [["disposition", { kind: "text" }], ["effective", { kind: "bool" }], ["source", REF_T], ["target", REF_T]] } },
]);

/**
 * The rows of a probe (04 §4, docs/alg2/3-22-probe.md): one record per demand with exactly the fields
 * component, disposition, key and qualification, the key at the exact key schema R of the index
 * response Set({key R, value V}).
 */
function reportsType(response: ValueType): ValueType {
  if (response.kind !== "set" || response.of.kind !== "record" || response.of.fields[0]![0] !== "key") throw new Error("an index response type");
  const text: ValueType = { kind: "text" };
  return { kind: "set", of: { kind: "record", fields: [["component", text], ["disposition", text], ["key", response.of.fields[0]![1]], ["qualification", text]] } };
}

export const isName = (x: unknown): x is string => typeof x === "string" && x !== "";
export const isPin = (x: unknown): x is Uint8Array => x instanceof Uint8Array && x.length === 32;

/**
 * The resolution of a body's imports during a resolved check. A standalone check has none: it
 * checks each expected interface and stops locally at an interface it cannot run.
 */
export interface ImportHook {
  /** Resolve one import's pin and compare the child's interface with the expected one; the target body. */
  resolve(k: number, decl: ImportDecl): number;
  /** Check the target body at its first visit, its faults prefixed by the import. */
  descend(k: number, target: number): void;
}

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
    const { state } = checkTree(root, owned, tree.spans, null, meter, limits, null);
    ProgramWork.accept(meter);
    return { ok: true, plan: constructPlan(state) };
  } catch (error) {
    if (error instanceof Fault) return refuse({ ok: false, reason: "invalid-program", site: error.site });
    throw error;
  }
}

export function checkTree(
  root: unknown[],
  owned: Uint8Array,
  spans: WeakMap<object, readonly [number, number]>,
  knownPin: Uint8Array | null,
  meter: ProgramWork,
  limits: ProgramLimits,
  hook: ImportHook | null,
): { state: PlanState; targets: number[] } {
  // The program root first: exact arity, five section arrays and at least one output.
  if (root.length !== 8) throw new Fault(ROOT);
  const sections = root.slice(3) as unknown[];
  for (const s of sections) if (!Array.isArray(s)) throw new Fault(ROOT);
  const [params, slots, imports, instructions, outputs] = sections as unknown[][];
  if (outputs!.length === 0) throw new Fault(ROOT);
  if (params!.length > limits.parameters) throw new ExecutionLimit(`a program exceeds ${limits.parameters} parameters`);
  if (slots!.length > limits.slots) throw new ExecutionLimit(`a program exceeds ${limits.slots} slots`);
  if (imports!.length > limits.imports) throw new ExecutionLimit(`a program exceeds ${limits.imports} imports`);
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
  // 01 §1 and 09 §1. A relation has named or positional record rows at every interface.
  const isRelation = (type: ValueType) =>
    type.kind === "set" && (type.of.kind === "record" || type.of.kind === "tuple");
  /** One [name, kind, type] parameter entry, or null for any violation of its form. */
  const parameterOf = (e: unknown): Parameter | null => {
    if (!Array.isArray(e) || e.length !== 3) return null;
    const [name, kind, typeItem] = e as [unknown, unknown, unknown];
    if (!isName(name) || (kind !== "value" && kind !== "relation")) return null;
    const type = typeOf(typeItem);
    if (type === null) return null;
    let empty: Value | null = null;
    if (kind === "relation") {
      if (!isRelation(type)) return null;
      empty = emptyOf(type);
    }
    const checkedType = empty === null ? ProgramType.fromType(type, vm) : ProgramType.ofValue(empty);
    return Object.freeze({ name, kind, type, empty, checked: checkedType });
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
    const name = e[0];
    if (!isName(name)) throw new Fault(site);
    declare(name, site);
    const p = parameterOf(e);
    if (p === null) throw new Fault(site);
    if (p.kind === "value") valueParameters.push(i);
    parameterIndex.set(name, i);
    parameters.push(p);
  }

  // Every slot in declaration order, unused ones included. A read and a call resolve a slot name
  // to its local ordinal. Each keeps its exact mode (docs/alg2/3-65-census.md, item 1).
  const slotDecls: { readonly name: string; readonly mode: "indexed" | "batch" }[] = [];
  const slotIndex = new Map<string, number>();
  for (let j = 0; j < slots!.length; j += 1) {
    const site = at("slots", j);
    ProgramWork.declaration(meter);
    const e = slots![j];
    if (!Array.isArray(e) || e.length !== 2) throw new Fault(site);
    const [name, mode] = e as [unknown, unknown];
    if (!isName(name)) throw new Fault(site);
    declare(name, site);
    if (mode !== "indexed" && mode !== "batch") throw new Fault(site);
    slotIndex.set(name, j);
    slotDecls.push(Object.freeze({ name, mode }));
  }

  /** An expected interface (11 §1): exact entry forms, kinds, modes and types, distinct names, at least one port. */
  const checkInterface = (iface: unknown, site: Site): ExpectedInterface => {
    if (!Array.isArray(iface) || iface.length !== 3) throw new Fault(site);
    const [ps, ss, os] = iface as [unknown, unknown, unknown];
    if (!Array.isArray(ps) || !Array.isArray(ss) || !Array.isArray(os)) throw new Fault(site);
    if (ps.length > limits.parameters) throw new ExecutionLimit(`an interface exceeds ${limits.parameters} parameters`);
    if (ss.length > limits.slots) throw new ExecutionLimit(`an interface exceeds ${limits.slots} slots`);
    if (os.length > limits.outputs) throw new ExecutionLimit(`an interface exceeds ${limits.outputs} ports`);
    const names = new Map<string, true>();
    const distinct = (name: string) => {
      ProgramWork.name(meter);
      if (names.has(name)) throw new Fault(site);
      names.set(name, true);
    };
    const formals: Parameter[] = [];
    for (const e of ps) {
      const p = parameterOf(e);
      if (p === null) throw new Fault(site);
      distinct(p.name);
      formals.push(p);
    }
    const childSlots: { name: string; mode: "indexed" | "batch" }[] = [];
    for (const e of ss) {
      if (!Array.isArray(e) || e.length !== 2) throw new Fault(site);
      const [name, mode] = e as [unknown, unknown];
      if (!isName(name) || (mode !== "indexed" && mode !== "batch")) throw new Fault(site);
      distinct(name);
      childSlots.push(Object.freeze({ name, mode }));
    }
    if (os.length === 0) throw new Fault(site);
    const labels = new Map<string, true>();
    const ports: Port[] = [];
    for (const e of os) {
      if (!Array.isArray(e) || e.length !== 2) throw new Fault(site);
      const [name, typeItem] = e as [unknown, unknown];
      if (!isName(name)) throw new Fault(site);
      ProgramWork.name(meter);
      if (labels.has(name)) throw new Fault(site);
      labels.set(name, true);
      const type = typeOf(typeItem);
      if (type === null || !isRelation(type)) throw new Fault(site);
      ports.push(Object.freeze({ name, type, checked: ProgramType.ofValue(emptyOf(type)) }));
    }
    return Object.freeze({
      parameters: Object.freeze(formals),
      slots: Object.freeze(childSlots),
      ports: Object.freeze(ports),
      spans: Object.freeze([spans.get(ps)!, spans.get(ss)!, spans.get(os)!]),
    });
  };

  const importDecls: ImportDecl[] = [];
  const importIndex = new Map<string, number>();
  const targets: number[] = [];
  for (let k = 0; k < imports!.length; k += 1) {
    const site = at("imports", k);
    ProgramWork.declaration(meter);
    const e = imports![k];
    if (!Array.isArray(e) || e.length !== 3) throw new Fault(site);
    const [name, pin, iface] = e as [unknown, unknown, unknown];
    if (!isName(name)) throw new Fault(site);
    declare(name, site);
    if (!isPin(pin)) throw new Fault(site);
    const expected = checkInterface(iface, site);
    const decl: ImportDecl = Object.freeze({ name, pin: pin.slice(), iface: expected });
    // Resolve and compare the exact interface, slot modes included, then descend.
    const target = hook === null ? -1 : hook.resolve(k, decl);
    if (hook !== null) hook.descend(k, target);
    importDecls.push(decl);
    importIndex.set(name, k);
    targets.push(target);
  }

  // Look ahead once for every instruction name a binder must avoid: each entry with the exact
  // form [name, operation] declares its name, whatever its operation. Any other entry declares
  // nothing here and still faults at its own position, so the earliest fault decides.
  const namespace: string[] = [...parameters.map((p) => p.name)];
  for (const d of slotDecls) namespace.push(d.name);
  for (const d of importDecls) namespace.push(d.name);
  for (const e of instructions!) {
    if (Array.isArray(e) && e.length === 2 && isName(e[0])) namespace.push(e[0]);
  }
  const context = makeProgramContext(namespace, literalOf, typeOf, xm);
  const valueDecls = (): ProgramDeclaration[] =>
    valueParameters.map((i) => [parameters[i]!.name, "value", parameters[i]!.checked] as const);

  const checked: Instruction[] = [];
  const earlier = new Map<string, number>();
  const operand = (x: unknown, site: Site): Link => {
    ProgramWork.operand(meter);
    if (!Array.isArray(x)) throw new Fault(site);
    if (x.length === 1) {
      const p = isName(x[0]) ? parameterIndex.get(x[0]) : undefined;
      if (p === undefined || parameters[p]!.kind !== "relation") throw new Fault(site);
      return Object.freeze({ kind: "parameter", parameter: p });
    }
    if (x.length !== 2) throw new Fault(site);
    const k = isName(x[0]) ? earlier.get(x[0]) : undefined;
    if (k === undefined) throw new Fault(site);
    const label: unknown = x[1];
    const producer = checked[k]!;
    const labels = producer.call !== null ? producer.call.labels : producer.correct !== null ? producer.correct.labels : null;
    if (labels === null) {
      if (label !== "rows") throw new Fault(site);
      return Object.freeze({ kind: "instruction", instruction: k, label: "rows", port: 0 });
    }
    // A call's results are exactly its selected labels, a correction's its three ports: check the
    // link by producer and label. A correction has no rows port.
    const port = typeof label === "string" ? labels.indexOf(label) : -1;
    if (port < 0) throw new Fault(site);
    return Object.freeze({ kind: "instruction", instruction: k, label: labels[port]!, port });
  };
  const linkType = (link: Link): ProgramType => {
    if (link.kind === "parameter") return parameters[link.parameter]!.checked;
    const producer = checked[link.instruction]!;
    if (producer.call !== null) return producer.call.results[link.port]!;
    if (producer.correct !== null) return producer.correct.results[link.port]!;
    return producer.result;
  };
  const sameLink = (a: Link, b: Link): boolean =>
    a.kind === "parameter" ? b.kind === "parameter" && a.parameter === b.parameter
      : b.kind === "instruction" && a.instruction === b.instruction && a.port === b.port;
  const linkName = (link: Link): string =>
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
    if (tag === "read" || tag === "probe" || tag === "correct" || tag === "discover") {
      // Reads, probes, discoveries and corrections count together (docs/alg2/3-46-handoff.md, "Work",
      // docs/alg2/3-62-echoes.md, "Work and limits", and docs/alg2/3-64-ready.md, "Work").
      reads += 1;
      if (reads > limits.reads) throw new ExecutionLimit(`a program exceeds ${limits.reads} reads, discoveries and corrections`);
      instruction = tag === "read" || tag === "probe" ? checkRead(op, tag, name, site)
        : tag === "correct" ? checkCorrect(op, name, site) : checkDiscover(op, name, site);
    } else if (tag === "values") {
      instruction = checkValuesItem(op, name, site);
    } else if (
      tag === "where" || tag === "project" || tag === "match" || tag === "expand" || tag === "join" || tag === "attach" || tag === "union" ||
      tag === "walk"
    ) {
      instruction = checkPure(op, tag, name, site);
    } else if (tag === "summarize") {
      instruction = checkSummaryItem(op, name, site);
    } else if (tag === "call") {
      instruction = checkCall(op, name, site);
    } else if (DEFERRED.has(tag)) {
      throw new Unimplemented(`the ${tag} instruction is not implemented`);
    } else {
      throw new Fault(site);
    }
    checked.push(instruction);
    earlier.set(name, k);
  }

  function base(name: string, operation: Operation): Omit<Instruction, "operands" | "parameters" | "result" | "expressions" | "checked"> {
    return {
      name, operation, index: null, mode: null, slot: null, checkedOperation: null, bindingNames: Object.freeze([]), checkedValues: null,
      checkedSummary: null, reducers: null, reducerTags: null, call: null, correct: null, discover: null,
    };
  }

  /**
   * ["discover", S, K, roles, mode] (docs/alg2/3-62-echoes.md, "One program instruction"): exact
   * arity; S, a declared slot of either mode by name; K, a relation operand of exactly Set({ref Ref}); roles,
   * a relation operand of exactly Set({role Text}); then the mode, "whole" or "whole-and-parts"
   * (docs/alg2/3-63-inside.md); any other mode is a fault. Every fault belongs to the instruction.
   * Its one port is rows, Set(Pointer).
   */
  function checkDiscover(op: unknown[], name: string, site: Site): Instruction {
    if (op.length !== 5) throw new Fault(site);
    const S = typeof op[1] === "string" ? slotIndex.get(op[1]) : undefined;
    if (S === undefined) throw new Fault(site);
    const K = operand(op[2], site);
    if (!linkType(K).matches(emptyOf(SEEDS_T), vm)) throw new Fault(site);
    const roles = operand(op[3], site);
    if (!linkType(roles).matches(emptyOf(ROLES_T), vm)) throw new Fault(site);
    const mode = op[4];
    if (mode !== "whole" && mode !== "whole-and-parts") throw new Fault(site);
    return Object.freeze({
      ...base(name, "discover"), operands: Object.freeze([K, roles]), parameters: Object.freeze([]),
      result: ProgramType.ofValue(emptyOf(POINTERS_T)), expressions: Object.freeze([]), checked: 0,
      discover: Object.freeze({ S, mode: mode as DiscoverMode }),
    }) satisfies Instruction;
  }

  /**
   * ["correct", D, S, roles, H, P, rule] (docs/alg2/3-46-handoff.md, "Check the instruction from
   * bytes"): exact arity; D, a relation operand of exactly Set({ref Ref}); S, a declared slot; roles,
   * a relation operand of exactly Set({role Text}); H and P, each a declared slot, any of the three
   * possibly the same; then the rule under the program's value parameters, resolvers and whole
   * namespace (checkProgramRule), which can stop locally. Faults all belong to the instruction.
   */
  function checkCorrect(op: unknown[], name: string, site: Site): Instruction {
    if (op.length !== 7) throw new Fault(site);
    const slotOf = (x: unknown): number => {
      const ordinal = typeof x === "string" ? slotIndex.get(x) : undefined;
      if (ordinal === undefined) throw new Fault(site);
      return ordinal;
    };
    const D = operand(op[1], site);
    if (!linkType(D).matches(emptyOf(SEEDS_T), vm)) throw new Fault(site);
    const S = slotOf(op[2]);
    const roles = operand(op[3], site);
    if (!linkType(roles).matches(emptyOf(ROLES_T), vm)) throw new Fault(site);
    const H = slotOf(op[4]);
    const P = slotOf(op[5]);
    const rm = ProgramWork.ruleMeter(meter);
    const start = ExpressionWork.checkedCount(RuleWork.expressionMeter(rm));
    // docs/alg2/3-48-program-grants.md, items 1 and 4, and 3-49-program-correlate.md, items 1 and 3:
    // each exists or correlate appearance resolves its A here, in
    // the syntax pass, as an ordinary relation operand of this instruction: a relation parameter or
    // one result of an earlier instruction by exact label. One link per appearance, repeats
    // included, follows D and roles.
    const links: Link[] = [D, roles];
    const resolveA = (x: unknown): ProgramType | null => {
      let link: Link;
      try {
        link = operand(x, site);
      } catch (error) {
        if (error instanceof Fault) return null;
        throw error;
      }
      links.push(link);
      return linkType(link);
    };
    const result = checkProgramRule(op[6], valueDecls(), context, rm, resolveA);
    if (!result.ok) throw new Fault(site);
    const used = ruleParameters(result.plan, RuleWork.expressionMeter(rm));
    ProgramWork.references(meter, used.length);
    const positions = used.map((n) => parameterIndex.get(n)!).sort((x, y) => x - y);
    const results = CORRECT_TYPES.map((t) => ProgramType.ofValue(emptyOf(t)));
    const span = spans.get(op[6] as object)!;
    return Object.freeze({
      ...base(name, "correct"), operands: Object.freeze(links), parameters: Object.freeze(positions), result: results[0]!,
      expressions: Object.freeze([Object.freeze({ path: Object.freeze([6]), start: span[0], end: span[1] })]),
      checked: ExpressionWork.checkedCount(RuleWork.expressionMeter(rm)) - start,
      correct: Object.freeze({ rule: result.plan, S, H, P, labels: CORRECT_LABELS, results: Object.freeze(results) }),
    }) satisfies Instruction;
  }

  /**
   * ["read", S, index, K] and ["probe", S, index, K] (docs/alg2/3-64-ready.md, item 1): the same
   * checks in the same order, idle or not. A probe's one port is the report Set of 04 §4 (3.22):
   * Set({component Text, disposition Text, key R, qualification Text}) for the exact key schema R.
   */
  function checkRead(op: unknown[], tag: "read" | "probe", name: string, site: Site): Instruction {
    if (op.length !== 4) throw new Fault(site);
    const [, source, index, keys] = op;
    const ordinal = typeof source === "string" ? slotIndex.get(source) : undefined;
    if (ordinal === undefined) throw new Fault(site);
    if (!isIndexName(index)) throw new Fault(site);
    // docs/alg2/3-65-census.md, item 2: only a batch slot can use the all index. The mode is
    // checked at the index, before the key operand; every indexed operation stays available.
    if (index === "all" && slotDecls[ordinal]!.mode !== "batch") throw new Fault(site);
    const link = operand(keys, site);
    // The exact key schema against the operand's checked type: a parameter's or an earlier
    // result's, shared and never expanded. Only the bounded index schemas are compared.
    const keyType = link.kind === "parameter" ? parameters[link.parameter]!.empty! : linkType(link).emptySet();
    if (keyType === null) throw new Error("a relation operand has a Set type");
    const result = keySetResponseType(index, keyType, vm);
    if (result === null) throw new Fault(site);
    const rows = tag === "read" ? result : reportsType(result);
    return Object.freeze({
      ...base(name, tag), index, slot: ordinal, operands: Object.freeze([link]), parameters: Object.freeze([]),
      result: ProgramType.ofValue(emptyOf(rows)), expressions: Object.freeze([]), checked: 0,
    }) satisfies Instruction;
  }

  function checkValuesItem(op: unknown[], name: string, site: Site): Instruction {
    // Only the value parameters are declared: no relation operand supplies a row.
    const start = ExpressionWork.checkedCount(xm);
    const result = checkProgramValues(op, valueDecls(), context, xm);
    if (!result.ok) throw new Fault(site);
    const used = valuesParameters(result.values, xm);
    ProgramWork.references(meter, used.length);
    const positions = used.map((n) => parameterIndex.get(n)!).sort((x, y) => x - y);
    const rows = op[2] as unknown[];
    return Object.freeze({
      ...base(name, "values"), operands: Object.freeze([]), parameters: Object.freeze(positions),
      result: ProgramType.ofValues(result.values),
      expressions: Object.freeze(rows.map((row, i) => {
        const span = spans.get(row as object)!;
        return Object.freeze({ path: Object.freeze([2, i]), start: span[0], end: span[1] });
      })),
      checked: ExpressionWork.checkedCount(xm) - start, checkedValues: result.values,
    }) satisfies Instruction;
  }

  /**
   * where, project, match, expand, join, attach and union. ["union", A, B] (docs/alg2/3-59-union.md): exact
   * arity three, A then B resolved as relation operands, then the shared check of exact row type
   * equality with both declared privately (once for one operand in both roles). A union has no
   * expression, span, binder or mode and checks no occurrence. ["attach", A, B, E, F]
   * (docs/alg2/3-60-unique.md) checks as join does: exact arity five, A then B as relation operands,
   * E on A's row, F on B's row, identical key types; it infers Set({left R, right Option(S)}) and
   * keeps both expression spans, [3] and [4]. ["walk", K, A] (docs/alg2/3-61-reach.md) has union's
   * shape: exact arity three, K then A as relation operands declared privately, then the shared
   * schema check of ../../value.ts (K's row {vertex T}, A's {from T, to T}); no expression or span.
   */
  function checkPure(
    op: unknown[], tag: "where" | "project" | "match" | "expand" | "join" | "attach" | "union" | "walk", name: string, site: Site,
  ): Instruction {
    const bare = tag === "union" || tag === "walk";
    const paired = tag === "match" || tag === "join" || tag === "attach" || bare;
    if (op.length !== (tag === "match" ? 6 : bare ? 3 : paired ? 5 : 3)) throw new Fault(site);
    let mode: MatchMode | null = null;
    if (tag === "match") {
      if (op[5] !== "present" && op[5] !== "absent") throw new Fault(site);
      mode = op[5];
    }
    const links = [operand(op[1], site)];
    if (paired) links.push(operand(op[2], site));
    const { decls, names } = privateDeclarations(links, name);
    const item = tag === "match" ? [tag, [names[0]], [names[1]], op[3], op[4], op[5]]
      : bare ? [tag, [names[0]], [names[1]]]
      : paired ? [tag, [names[0]], [names[1]], op[3], op[4]] : [tag, [names[0]], op[2]];
    const start = ExpressionWork.checkedCount(xm);
    const result = checkProgramOperation(item, decls, context, xm);
    if (!result.ok) throw new Fault(site);
    const used = operationParameters(result.operation, xm);
    ProgramWork.references(meter, used.length);
    const positions = used.map((n) => parameterIndex.get(n)!).sort((x, y) => x - y);
    const paths = bare ? [] : paired ? [3, 4] : [2];
    return Object.freeze({
      ...base(name, tag), mode, operands: Object.freeze(links), parameters: Object.freeze(positions),
      result: ProgramType.ofOperation(result.operation),
      expressions: Object.freeze(paths.map((p) => {
        const span = spans.get(op[p] as object)!;
        return Object.freeze({ path: Object.freeze([p]), start: span[0], end: span[1] });
      })),
      checked: ExpressionWork.checkedCount(xm) - start, checkedOperation: result.operation, bindingNames: Object.freeze(names),
    }) satisfies Instruction;
  }

  /**
   * Each operand becomes a declared relation under a private local name that no value parameter
   * carries: its parameter's or producer's name. Two different results of one call take the
   * producer's name and this instruction's own name, so neither label is conflated. One operand in
   * both positions (a self match, join or summary) declares its relation once and keeps both
   * operand positions.
   */
  function privateDeclarations(links: readonly Link[], name: string): { decls: ProgramDeclaration[]; names: string[] } {
    const decls = valueDecls();
    const self = links.length === 2 && sameLink(links[0]!, links[1]!);
    const names = links.map(linkName);
    if (links.length === 2 && !self && names[0] === names[1]) names[1] = name;
    const distinct = self ? 1 : links.length;
    for (let j = 0; j < distinct; j += 1) decls.push([names[j]!, "relation", linkType(links[j]!)]);
    return { decls, names };
  }

  /**
   * ["summarize", K, A, E, reducers] (docs/alg2/3-44-threshold.md): exact arity, then K and A in
   * order, then the shared summary check with K and A declared privately. A program runs all six
   * reducers: count, collect (docs/alg2/3-47-two-tools.md), list and first
   * (docs/alg2/3-50-ordered-choices.md), sum and mean (docs/alg2/3-51-program-means.md). The plan
   * keeps the reducer names, tags and order directions (null for count, collect, sum and mean) in
   * declaration order and the octets of E at path [3], then for each reducer i in declaration order
   * the collect, list, sum or mean V at [4, i, 1, 1] and each written order term j at
   * [4, i, 1, k, j, 0], k = 2 for list and 1 for first, repeats kept. A count has no term and no
   * order term is implicit. A V written twice keeps one span per occurrence.
   */
  function checkSummaryItem(op: unknown[], name: string, site: Site): Instruction {
    if (op.length !== 5) throw new Fault(site);
    const links = [operand(op[1], site), operand(op[2], site)];
    const { decls, names } = privateDeclarations(links, name);
    const start = ExpressionWork.checkedCount(xm);
    const result = checkProgramSummary(["summarize", [names[0]], [names[1]], op[3], op[4]], decls, context, xm);
    if (!result.ok) throw new Fault(site);
    const used = summaryParameters(result.summary, xm);
    ProgramWork.references(meter, used.length);
    const positions = used.map((n) => parameterIndex.get(n)!).sort((x, y) => x - y);
    // A checked expression is an array: E's span, then each collect, list, sum or mean V and each
    // order term in reducer order. Count reducers carry no expression. The entries were read and
    // checked, so each is an array, as is each order and each of its pairs.
    const span = spans.get(op[3] as object)!;
    const tags = result.summary.reducerTags();
    const expressions: ExpressionSpan[] = [Object.freeze({ path: Object.freeze([3]), start: span[0], end: span[1] })];
    const entries = op[4] as unknown[][];
    for (let i = 0; i < tags.length; i += 1) {
      const tag = tags[i];
      const reducer = entries[i]![1] as unknown[];
      if (tag === "collect" || tag === "list" || tag === "sum" || tag === "mean") {
        const v = spans.get(reducer[1] as object)!;
        expressions.push(Object.freeze({ path: Object.freeze([4, i, 1, 1]), start: v[0], end: v[1] }));
      }
      if (tag !== "list" && tag !== "first") continue;
      const k = tag === "list" ? 2 : 1;
      const order = reducer[k] as unknown[][];
      for (let j = 0; j < order.length; j += 1) {
        const e = spans.get(order[j]![0] as object)!;
        expressions.push(Object.freeze({ path: Object.freeze([4, i, 1, k, j, 0]), start: e[0], end: e[1] }));
      }
    }
    return Object.freeze({
      ...base(name, "summarize"), operands: Object.freeze(links), parameters: Object.freeze(positions),
      result: summaryProgramType(result.summary),
      expressions: Object.freeze(expressions),
      checked: ExpressionWork.checkedCount(xm) - start, bindingNames: Object.freeze(names),
      checkedSummary: result.summary, reducers: Object.freeze(result.summary.reducers()), reducerTags: Object.freeze(tags),
    }) satisfies Instruction;
  }

  /** 09 §3 and 11 §3: exactly one argument per formal, every slot mapped, a nonempty ordered selection. */
  function checkCall(op: unknown[], name: string, site: Site): Instruction {
    if (op.length !== 5) throw new Fault(site);
    const [, importName, args, sources, selected] = op;
    const i = isName(importName) ? importIndex.get(importName) : undefined;
    if (i === undefined) throw new Fault(site);
    const iface = importDecls[i]!.iface;
    if (!Array.isArray(args) || args.length !== iface.parameters.length) throw new Fault(site);
    const callArgs: CallArgument[] = [];
    const operands: Link[] = [];
    const expressions: ExpressionSpan[] = [];
    const used = new Set<number>();
    let occurrences = 0;
    for (let j = 0; j < args.length; j += 1) {
      const formal = iface.parameters[j]!;
      const entry: unknown = args[j];
      if (!Array.isArray(entry) || entry.length !== 3) throw new Fault(site);
      ProgramWork.argumentCheck(meter);
      if (entry[0] !== formal.name || entry[1] !== formal.kind) throw new Fault(site);
      const x: unknown = entry[2];
      if (formal.kind === "relation") {
        const link = operand(x, site);
        if (!linkType(link).matches(formal.empty!, vm)) throw new Fault(site);
        operands.push(link);
        callArgs.push(Object.freeze({ name: formal.name, kind: formal.kind, link, expression: null, span: null, parameters: Object.freeze([]), checked: 0 }));
        continue;
      }
      // A value argument: an expression with no current row in the caller, under its own allowances.
      const start = ExpressionWork.checkedCount(xm);
      const result = checkProgramExpression(x, valueDecls(), context, xm);
      if (!result.ok || !expressionHasType(result.expression, formal.checked, vm)) throw new Fault(site);
      const n = ExpressionWork.checkedCount(xm) - start;
      occurrences += n;
      const names = expressionParameters(result.expression, xm);
      ProgramWork.references(meter, names.length);
      const positions = names.map((p) => parameterIndex.get(p)!).sort((a, b) => a - b);
      for (const p of positions) used.add(p);
      const s = spans.get(x as object)!;
      const span = Object.freeze({ path: Object.freeze([2, j, 2]), start: s[0], end: s[1] });
      expressions.push(span);
      callArgs.push(Object.freeze({
        name: formal.name, kind: formal.kind, link: null, expression: result.expression, span, parameters: Object.freeze(positions), checked: n,
      }));
    }
    // Exactly one mapping per child slot, by name in child declaration order. Each right side
    // names a declared caller slot, which can supply several child slots.
    if (!Array.isArray(sources) || sources.length !== iface.slots.length) throw new Fault(site);
    const mapped: { child: string; caller: number }[] = [];
    for (let j = 0; j < sources.length; j += 1) {
      const entry: unknown = sources[j];
      if (!Array.isArray(entry) || entry.length !== 2) throw new Fault(site);
      const childSlot = iface.slots[j]!;
      if (entry[0] !== childSlot.name) throw new Fault(site);
      // docs/alg2/3-65-census.md, item 1: after resolving both names, before the next mapping. A
      // batch caller slot supplies either mode; an indexed one supplies only an indexed child slot.
      const caller = typeof entry[1] === "string" ? slotIndex.get(entry[1]) : undefined;
      if (caller === undefined) throw new Fault(site);
      if (childSlot.mode === "batch" && slotDecls[caller]!.mode !== "batch") throw new Fault(site);
      mapped.push(Object.freeze({ child: childSlot.name, caller }));
    }
    if (!Array.isArray(selected) || selected.length === 0) throw new Fault(site);
    const positions: number[] = [];
    let last = -1;
    for (const label of selected) {
      if (!isName(label)) throw new Fault(site);
      let p = -1;
      for (let o = last + 1; o < iface.ports.length; o += 1) {
        ProgramWork.name(meter);
        if (iface.ports[o]!.name === label) {
          p = o;
          break;
        }
      }
      // Unknown, repeated or out of the imported port order.
      if (p < 0) throw new Fault(site);
      positions.push(p);
      last = p;
    }
    const results = positions.map((p) => iface.ports[p]!.checked);
    return Object.freeze({
      ...base(name, "call"), operands: Object.freeze(operands), parameters: Object.freeze([...used].sort((a, b) => a - b)),
      result: results[0]!, expressions: Object.freeze(expressions), checked: occurrences,
      call: Object.freeze({
        import: i,
        arguments: Object.freeze(callArgs),
        sources: Object.freeze(mapped),
        selected: Object.freeze(positions),
        labels: Object.freeze(positions.map((p) => iface.ports[p]!.name)),
        results: Object.freeze(results),
      }),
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
    if (type === null || !isRelation(type)) throw new Fault(site);
    const link = operand(x, site);
    const checked = linkType(link);
    if (!checked.matches(emptyOf(type), vm)) throw new Fault(site);
    outputIndex.set(label, o);
    out.push(Object.freeze({ name: label, type, checked, operand: link }));
  }

  return {
    state: Object.freeze({
      bytes: owned,
      pin: knownPin ?? hashOnce(owned, meter),
      parameters: Object.freeze(parameters),
      slots: Object.freeze(slotDecls),
      imports: Object.freeze(importDecls),
      instructions: Object.freeze(checked),
      outputs: Object.freeze(out),
      parameterIndex,
      slotIndex,
      outputIndex,
      valueParameters: Object.freeze(valueParameters),
    }),
    targets,
  };
}

/** The program pin: SHA-256 of exactly the accepted octets, once. */
function hashOnce(bytes: Uint8Array, meter: ProgramWork): Uint8Array {
  Work.hash(ProgramWork.budget(meter), bytes.length);
  return sha256(bytes);
}
