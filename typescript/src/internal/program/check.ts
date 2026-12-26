// Program body checking from bytes: spec/alg2/11-program-bytes.md §§1–4.

import { sha256 } from "../assertion.ts";
import { indexRequiresBatch, isIndexName, keySetResponseType } from "../request.ts";
import { Unimplemented } from "../../limits.ts";
import { type MatchMode, type Value, type ValueType } from "../../value.ts";
import { Budget } from "../budget.ts";
import { decodeValuePairIn, readTypeItem } from "../value/bytes.ts";
import { makeValueIn } from "../value/construct.ts";
import {
  checkProgramExpression, expressionHasType, expressionParameters, fmtTy,
} from "../value/expression.ts";
import { checkProgramOperation, operationParameters } from "../value/operation.ts";
import {
  type Declarations, makeProgramContext, makeValueDeclarations, type ProgramType,
  programTypeEmptySet, programTypeFrom, programTypeMatches, programTypeOfOperation,
  programTypeOfValue, programTypeOfValues, withRelations,
} from "../value/plan.ts";
import { checkProgramValues, valuesParameters } from "../value/relation.ts";
import { checkProgramRule, ruleParameters } from "../value/rule.ts";
import { checkProgramSummary, summaryParameters, summaryProgramType } from "../value/summary.ts";
import { framedItems } from "../framing.ts";
import { fmtType, refusalWhy, safeName, showAtom, withWhy } from "../why.ts";
import {
  type CallArgument, type CheckProgramResult, constructPlan, type DiscoverMode,
  type ExpectedInterface, type ExpressionSpan, type ImportDecl, type Instruction, type Link,
  type Operation, type Output, type Parameter, type PlanState, type Port, type Section, type Site,
} from "./state.ts";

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

/** A program fault at one site, thrown inside a check and caught at the boundary. */
export class Fault {
  readonly site: Site;
  readonly why: string | undefined;
  constructor(site: Site, why?: string) {
    this.site = site;
    this.why = why;
  }
}

export const DOMAIN = "rhizomatic.program";
export const GENERATION = 2;
export const PROFILE = "preview.1";
export const ROOT: Site = Object.freeze([]);
export const at = (section: Section, ordinal: number): Site => [[section, ordinal] as const];
export const prefixed = (section: Section, ordinal: number, site: Site): Site =>
  [[section, ordinal] as const, ...site];

const DEFERRED = new Set<string>();

/** The three results of correct, in port order, and their exact types (08 §6). */
const CORRECT_LABELS: readonly string[] = Object.freeze(["survivors", "causes", "decisions"]);
const REF_T: ValueType = { kind: "ref" };
const SEEDS_T: ValueType = { kind: "set", of: { kind: "record", fields: [["ref", REF_T]] } };
const ROLES_T: ValueType = { kind: "set", of: { kind: "record", fields: [["role", { kind: "text" }]] } };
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
export const CORRECT_PORTS: Readonly<Record<string, ValueType>> = Object.freeze(
  Object.fromEntries(CORRECT_LABELS.map((l, i) => [l, CORRECT_TYPES[i]!])),
);

function reportsType(response: ValueType): ValueType {
  if (response.kind !== "set" || response.of.kind !== "record" || response.of.fields[0]![0] !== "key") throw new Error("an index response type");
  const text: ValueType = { kind: "text" };
  return { kind: "set", of: { kind: "record", fields: [["component", text], ["disposition", text], ["key", response.of.fields[0]![1]], ["qualification", text]] } };
}

export const isName = (x: unknown): x is string => typeof x === "string" && x !== "";
export const isPin = (x: unknown): x is Uint8Array => x instanceof Uint8Array && x.length === 32;

export interface ImportHook {
  /** Resolve one import's pin and compare the child's interface with the expected one; the target body. */
  resolve(k: number, decl: ImportDecl): number;
  /** Check the target body at its first visit, its faults prefixed by the import. */
  descend(k: number, target: number): void;
}

export function checkProgramBytes(
  bytes: unknown,
  budget: Budget = new Budget(),
): CheckProgramResult {
  if (!(bytes instanceof Uint8Array)) throw new TypeError("the program must be a Uint8Array");
  budget.checkItemOctets(bytes.length, "program");
  const owned = new Uint8Array(bytes);

  const items = framedItems(owned);
  if (items === null) return { ok: false, reason: "invalid-encoding" };
  budget.checkValueNodes(items, "program");
  budget.spendRunNodes(items, "program");
  const tree = decodeTree(owned);
  const root = tree.root;
  if (!Array.isArray(root) || root.length === 0 || root[0] !== DOMAIN) return { ok: false, reason: "invalid-encoding" };
  if (root.length < 3 || root[1] !== GENERATION || root[2] !== PROFILE) return { ok: false, reason: "unsupported", site: ROOT };
  try {
    const { state } = checkTree(root, owned, tree.spans, null, budget, null);
    return { ok: true, plan: constructPlan(state) };
  } catch (error) {
    if (error instanceof Fault) return withWhy({ ok: false, reason: "invalid-program", site: error.site }, error.why);
    throw error;
  }
}

export function checkTree(
  root: unknown[],
  owned: Uint8Array,
  spans: WeakMap<object, readonly [number, number]>,
  knownPin: Uint8Array | null,
  budget: Budget,
  hook: ImportHook | null,
): { state: PlanState; targets: number[] } {
  // The program root first: exact arity, five section arrays and at least one output.
  if (root.length !== 8) throw new Fault(ROOT, "program root must have 5 section arrays");
  const sections = root.slice(3) as unknown[];
  for (const s of sections) if (!Array.isArray(s)) throw new Fault(ROOT, "program sections must be arrays");
  const [params, slots, imports, instructions, outputs] = sections as unknown[][];
  if (outputs!.length === 0) throw new Fault(ROOT, "program must declare at least one output");
  budget.step(params!.length + slots!.length + imports!.length + instructions!.length + outputs!.length);

  /** One type item of the tree under the shared strict reader, or null. */
  const typeOf = (item: unknown): ValueType | null => {
    if (typeof item === "number") {
      // A scalar code below 24 is a single octet.
      return Number.isInteger(item) && item >= 0 && item < 24 ? readTypeItem(Uint8Array.of(item), budget) : null;
    }
    if (!Array.isArray(item)) return null;
    const span = spans.get(item)!;
    return readTypeItem(owned.subarray(span[0], span[1]), budget);
  };
  const literalOf = (pair: readonly unknown[]): Value | null => {
    const span = spans.get(pair);
    if (span === undefined) return null;
    const decoded = decodeValuePairIn(owned.subarray(span[0], span[1]), undefined, budget);
    return decoded.ok ? decoded.value : null;
  };
  const emptyOf = (type: ValueType): Value => {
    const made = makeValueIn(type, [], budget);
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
    const checkedType = empty === null ? programTypeFrom(type, budget) : programTypeOfValue(empty);
    return { name, kind, type, empty, checked: checkedType };
  };

  // One local namespace: parameters, slots, imports and instructions.
  const local = new Map<string, string>();
  const declare = (name: string, site: Site, kind: string) => {
    const prev = local.get(name);
    if (prev !== undefined) throw new Fault(site, `duplicate name ${safeName(name)} (already declared as ${prev})`);
    local.set(name, kind);
  };

  const parameters: Parameter[] = [];
  const parameterIndex = new Map<string, number>();
  const valueParameters: number[] = [];
  for (let i = 0; i < params!.length; i += 1) {
    const site = at("parameters", i);
    const e = params![i];
    if (!Array.isArray(e) || e.length !== 3) throw new Fault(site);
    const name = e[0];
    if (!isName(name)) throw new Fault(site);
    declare(name, site, "parameter");
    const p = parameterOf(e);
    if (p === null) throw new Fault(site, `invalid parameter ${safeName(name)} (relation parameters must have Set of records or tuples type)`);
    if (p.kind === "value") valueParameters.push(i);
    parameterIndex.set(name, i);
    parameters.push(p);
  }

  const slotDecls: { readonly name: string; readonly mode: "indexed" | "batch" }[] = [];
  const slotIndex = new Map<string, number>();
  for (let j = 0; j < slots!.length; j += 1) {
    const site = at("slots", j);
    const e = slots![j];
    if (!Array.isArray(e) || e.length !== 2) throw new Fault(site);
    const [name, mode] = e as [unknown, unknown];
    if (!isName(name)) throw new Fault(site);
    declare(name, site, "slot");
    if (mode !== "indexed" && mode !== "batch") throw new Fault(site, `slot ${safeName(name)} mode must be "indexed" or "batch"`);
    slotIndex.set(name, j);
    slotDecls.push({ name, mode });
  }

  /** An expected interface (11 §1): exact entry forms, kinds, modes and types, distinct names, at least one port. */
  const checkInterface = (iface: unknown, site: Site): ExpectedInterface => {
    if (!Array.isArray(iface) || iface.length !== 3) throw new Fault(site);
    const [ps, ss, os] = iface as [unknown, unknown, unknown];
    if (!Array.isArray(ps) || !Array.isArray(ss) || !Array.isArray(os)) throw new Fault(site);
    budget.step(ps.length + ss.length + os.length);
    const names = new Map<string, true>();
    const distinct = (name: string) => {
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
      childSlots.push({ name, mode });
    }
    if (os.length === 0) throw new Fault(site);
    const labels = new Map<string, true>();
    const ports: Port[] = [];
    for (const e of os) {
      if (!Array.isArray(e) || e.length !== 2) throw new Fault(site);
      const [name, typeItem] = e as [unknown, unknown];
      if (!isName(name)) throw new Fault(site);
      if (labels.has(name)) throw new Fault(site);
      labels.set(name, true);
      const type = typeOf(typeItem);
      if (type === null || !isRelation(type)) throw new Fault(site);
      ports.push({ name, type, checked: programTypeOfValue(emptyOf(type)) });
    }
    return {
      parameters: formals,
      slots: childSlots,
      ports: ports,
      spans: [spans.get(ps)!, spans.get(ss)!, spans.get(os)!],
    };
  };

  const importDecls: ImportDecl[] = [];
  const importIndex = new Map<string, number>();
  const targets: number[] = [];
  for (let k = 0; k < imports!.length; k += 1) {
    const site = at("imports", k);
    const e = imports![k];
    if (!Array.isArray(e) || e.length !== 3) throw new Fault(site);
    const [name, pin, iface] = e as [unknown, unknown, unknown];
    if (!isName(name)) throw new Fault(site);
    declare(name, site, "import");
    if (!isPin(pin)) throw new Fault(site, `import ${safeName(name)} pin must be 32 octets`);
    const expected = checkInterface(iface, site);
    const decl: ImportDecl = { name, pin: pin.slice(), iface: expected };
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
  const kindOf = (n: string): string => {
    const p = parameterIndex.get(n);
    if (p !== undefined) return parameters[p]!.kind === "relation" ? "relation parameter" : "parameter";
    return slotIndex.has(n) ? "slot" : importIndex.has(n) ? "import" : "instruction";
  };
  const context = makeProgramContext(namespace, literalOf, typeOf, kindOf);
  const { decls: valueDecls, order: valueOrder } = makeValueDeclarations(
    valueParameters.map((i) => [parameters[i]!.name, parameters[i]!.checked, i] as const),
  );

  const checked: Instruction[] = [];
  const earlier = new Map<string, number>();
  const operand = (x: unknown, site: Site): Link => {
    if (!Array.isArray(x)) throw new Fault(site, "relation operand must be [parameter] or [instruction, label]");
    if (x.length === 1) {
      const n = x[0];
      const p = isName(n) ? parameterIndex.get(n) : undefined;
      if (p === undefined) {
        throw new Fault(site, isName(n) && earlier.has(n) ? `operand [${safeName(n)}] names an instruction; specify a result label like [${safeName(n)}, "rows"]` : `unknown relation parameter ${showAtom(n)}`);
      }
      if (parameters[p]!.kind !== "relation") throw new Fault(site, `parameter ${safeName(n)} is a value parameter, not a relation`);
      return { kind: "parameter", parameter: p };
    }
    if (x.length !== 2) throw new Fault(site, "relation operand must be [parameter] or [instruction, label]");
    const n = x[0];
    const k = isName(n) ? earlier.get(n) : undefined;
    if (k === undefined) {
      throw new Fault(site, isName(n) && parameterIndex.has(n) ? `operand ${safeName(n)} is a parameter; write [${safeName(n)}] without a label` : `unknown instruction ${showAtom(n)} (must be declared earlier)`);
    }
    const label: unknown = x[1];
    const producer = checked[k]!;
    const labels = producer.call !== null ? producer.call.labels : producer.correct !== null ? producer.correct.labels : null;
    if (labels === null) {
      if (label !== "rows") throw new Fault(site, `instruction ${safeName(n)} has result label "rows", not ${showAtom(label)}`);
      return { kind: "instruction", instruction: k, label: "rows", port: 0 };
    }
    // A call's results are exactly its selected labels, a correction's its three ports: check the
    // link by producer and label. A correction has no rows port.
    const port = typeof label === "string" ? labels.indexOf(label) : -1;
    if (port < 0) throw new Fault(site, `instruction ${safeName(n)} has no result label ${showAtom(label)} (available: ${labels.map(safeName).join(", ")})`);
    return { kind: "instruction", instruction: k, label: labels[port]!, port };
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

  for (let k = 0; k < instructions!.length; k += 1) {
    const site = at("instructions", k);
    const e = instructions![k];
    if (!Array.isArray(e) || e.length !== 2) throw new Fault(site);
    const [name, op] = e as [unknown, unknown];
    if (!isName(name)) throw new Fault(site);
    declare(name, site, "instruction");
    if (!Array.isArray(op) || op.length === 0 || typeof op[0] !== "string") throw new Fault(site);
    const tag = op[0];
    let instruction: Instruction;
    if (tag === "read" || tag === "probe" || tag === "correct" || tag === "discover") {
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
      throw new Fault(site, `unknown instruction operation ${showAtom(tag)} in ${safeName(name)}`);
    }
    checked.push(instruction);
    earlier.set(name, k);
  }

  function base(name: string, operation: Operation): Omit<Instruction, "operands" | "parameters" | "result" | "expressions"> {
    return {
      name, operation, index: null, mode: null, slot: null, checkedOperation: null, bindingNames: [], checkedValues: null,
      checkedSummary: null, reducers: null, reducerTags: null, call: null, correct: null, discover: null,
    };
  }

  function fmtPt(pt: ProgramType): string { return fmtType(pt.type); }

  function checkDiscover(op: unknown[], name: string, site: Site): Instruction {
    if (op.length !== 5) throw new Fault(site);
    const S = typeof op[1] === "string" ? slotIndex.get(op[1]) : undefined;
    if (S === undefined) throw new Fault(site, `discover ${safeName(name)} references unknown slot ${showAtom(op[1])}`);
    const K = operand(op[2], site);
    if (!programTypeMatches(linkType(K), emptyOf(SEEDS_T))) throw new Fault(site, `discover ${safeName(name)} seeds must be Set({ref: Ref}), got ${fmtPt(linkType(K))}`);
    const roles = operand(op[3], site);
    if (!programTypeMatches(linkType(roles), emptyOf(ROLES_T))) throw new Fault(site, `discover ${safeName(name)} roles must be Set({role: Text}), got ${fmtPt(linkType(roles))}`);
    const mode = op[4];
    if (mode !== "whole" && mode !== "whole-and-parts") throw new Fault(site, `discover ${safeName(name)} mode must be "whole" or "whole-and-parts"`);
    return {
      ...base(name, "discover"), operands: [K, roles], parameters: [],
      result: programTypeOfValue(emptyOf(POINTERS_T)), expressions: [],
      discover: { S, mode: mode as DiscoverMode },
    } satisfies Instruction;
  }

  function checkCorrect(op: unknown[], name: string, site: Site): Instruction {
    if (op.length !== 7) throw new Fault(site);
    const slotOf = (x: unknown, role: string): number => {
      const ordinal = typeof x === "string" ? slotIndex.get(x) : undefined;
      if (ordinal === undefined) throw new Fault(site, `correct ${safeName(name)} ${role} references unknown slot ${showAtom(x)}`);
      return ordinal;
    };
    const D = operand(op[1], site);
    if (!programTypeMatches(linkType(D), emptyOf(SEEDS_T))) throw new Fault(site, `correct ${safeName(name)} seeds must be Set({ref: Ref}), got ${fmtPt(linkType(D))}`);
    const S = slotOf(op[2], "slot");
    const roles = operand(op[3], site);
    if (!programTypeMatches(linkType(roles), emptyOf(ROLES_T))) throw new Fault(site, `correct ${safeName(name)} roles must be Set({role: Text}), got ${fmtPt(linkType(roles))}`);
    const H = slotOf(op[4], "headers");
    const P = slotOf(op[5], "proofs");
    const links: Link[] = [D, roles];
    let ruleErr: string | undefined;
    const resolveA = (x: unknown): ProgramType | null => {
      let link: Link;
      try {
        link = operand(x, site);
      } catch (error) {
        if (error instanceof Fault) { ruleErr ??= error.why; return null; }
        throw error;
      }
      links.push(link);
      return linkType(link);
    };
    const result = checkProgramRule(op[6], valueDecls, context, resolveA, budget);
    if (!result.ok) throw new Fault(site, ruleErr ?? refusalWhy(result));
    const used = ruleParameters(result.plan);
    const positions = used.map((n) => parameterIndex.get(n)!).sort((x, y) => x - y);
    const results = CORRECT_TYPES.map((t) => programTypeOfValue(emptyOf(t)));
    const span = spans.get(op[6] as object)!;
    return {
      ...base(name, "correct"), operands: links, parameters: positions, result: results[0]!,
      expressions: [{ path: [6], start: span[0], end: span[1] }],
      correct: { rule: result.plan, S, H, P, labels: CORRECT_LABELS, results: results },
    } satisfies Instruction;
  }

  function checkRead(op: unknown[], tag: "read" | "probe", name: string, site: Site): Instruction {
    if (op.length !== 4) throw new Fault(site);
    const [, source, index, keys] = op;
    const ordinal = typeof source === "string" ? slotIndex.get(source) : undefined;
    if (ordinal === undefined) throw new Fault(site, `${tag} ${safeName(name)} references unknown slot ${showAtom(source)}`);
    if (!isIndexName(index)) throw new Fault(site, `${tag} ${safeName(name)} references unknown index ${showAtom(index)}`);
    // Only a batch slot may use the "all" index, checked before the key operand.
    if (indexRequiresBatch(index) && slotDecls[ordinal]!.mode !== "batch") {
      throw new Fault(site, `${tag} ${safeName(name)} uses index ${safeName(index)} on ${slotDecls[ordinal]!.mode} slot ${safeName(source as string)}; index ${safeName(index)} requires a batch slot`);
    }
    const link = operand(keys, site);
    // The exact key schema against the operand's checked type: a parameter's or an earlier
    // result's, shared and never expanded. Only the bounded index schemas are compared.
    const keyType = link.kind === "parameter" ? parameters[link.parameter]!.empty! : programTypeEmptySet(linkType(link));
    if (keyType === null) throw new Error("a relation operand has a Set type");
    const result = keySetResponseType(index, keyType);
    if (result === null) throw new Fault(site, `${tag} ${safeName(name)} keys have type ${fmtPt(linkType(link))}, which does not match index "${index}"`);
    const rows = tag === "read" ? result : reportsType(result);
    return {
      ...base(name, tag), index, slot: ordinal, operands: [link], parameters: [],
      result: programTypeOfValue(emptyOf(rows)), expressions: [],
    } satisfies Instruction;
  }

  function checkValuesItem(op: unknown[], name: string, site: Site): Instruction {
    // Only the value parameters are declared: no relation operand supplies a row.
    const result = checkProgramValues(op, valueDecls, context, budget);
    if (!result.ok) throw new Fault(site, refusalWhy(result));
    const used = valuesParameters(result.values);
    const positions = used.map((n) => parameterIndex.get(n)!).sort((x, y) => x - y);
    const rows = op[2] as unknown[];
    return {
      ...base(name, "values"), operands: [], parameters: positions,
      result: programTypeOfValues(result.values),
      expressions: rows.map((row, i) => {
        const span = spans.get(row as object)!;
        return { path: [2, i], start: span[0], end: span[1] };
      }),
      checkedValues: result.values,
    } satisfies Instruction;
  }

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
    const result = checkProgramOperation(item, decls, context, budget);
    if (!result.ok) throw new Fault(site, refusalWhy(result));
    const used = operationParameters(result.operation);
    const positions = used.map((n) => parameterIndex.get(n)!).sort((x, y) => x - y);
    const paths = bare ? [] : paired ? [3, 4] : [2];
    return {
      ...base(name, tag), mode, operands: links, parameters: positions,
      result: programTypeOfOperation(result.operation, budget),
      expressions: paths.map((p) => {
        const span = spans.get(op[p] as object)!;
        return { path: [p], start: span[0], end: span[1] };
      }),
      checkedOperation: result.operation, bindingNames: names,
    } satisfies Instruction;
  }

  /** Assigns operands private local names disjoint from value parameters without copying value declarations. */
  function privateDeclarations(links: readonly Link[], name: string): { decls: Declarations; names: string[] } {
    const self = links.length === 2 && sameLink(links[0]!, links[1]!);
    const names = links.map(linkName);
    if (links.length === 2 && !self && names[0] === names[1]) names[1] = name;
    const distinct = self ? 1 : links.length;
    const rels: [string, ProgramType][] = [];
    for (let j = 0; j < distinct; j += 1) rels.push([names[j]!, linkType(links[j]!)]);
    return { decls: withRelations(valueDecls, rels), names };
  }

  function checkSummaryItem(op: unknown[], name: string, site: Site): Instruction {
    if (op.length !== 5) throw new Fault(site);
    const links = [operand(op[1], site), operand(op[2], site)];
    const { decls, names } = privateDeclarations(links, name);
    const result = checkProgramSummary(["summarize", [names[0]], [names[1]], op[3], op[4]], decls, context, budget);
    if (!result.ok) throw new Fault(site, refusalWhy(result));
    const used = summaryParameters(result.summary);
    const positions = used.map((n) => parameterIndex.get(n)!).sort((x, y) => x - y);
    // A checked expression is an array: E's span, then each collect, list, sum or mean V and each
    // order term in reducer order. Count reducers carry no expression. The entries were read and
    // checked, so each is an array, as is each order and each of its pairs.
    const span = spans.get(op[3] as object)!;
    const tags = result.summary.reducerTags();
    const expressions: ExpressionSpan[] = [{ path: [3], start: span[0], end: span[1] }];
    const entries = op[4] as unknown[][];
    for (let i = 0; i < tags.length; i += 1) {
      const tag = tags[i];
      const reducer = entries[i]![1] as unknown[];
      if (tag === "collect" || tag === "list" || tag === "sum" || tag === "mean") {
        const v = spans.get(reducer[1] as object)!;
        expressions.push({ path: [4, i, 1, 1], start: v[0], end: v[1] });
      }
      if (tag !== "list" && tag !== "first") continue;
      const k = tag === "list" ? 2 : 1;
      const order = reducer[k] as unknown[][];
      for (let j = 0; j < order.length; j += 1) {
        const e = spans.get(order[j]![0] as object)!;
        expressions.push({ path: [4, i, 1, k, j, 0], start: e[0], end: e[1] });
      }
    }
    return {
      ...base(name, "summarize"), operands: links, parameters: positions,
      result: summaryProgramType(result.summary, budget),
      expressions: expressions,
      bindingNames: names,
      checkedSummary: result.summary, reducers: result.summary.reducers(), reducerTags: tags,
    } satisfies Instruction;
  }

  /** 09 §3 and 11 §3: exactly one argument per formal, every slot mapped, a nonempty ordered selection. */
  function checkCall(op: unknown[], name: string, site: Site): Instruction {
    if (op.length !== 5) throw new Fault(site);
    const [, importName, args, sources, selected] = op;
    const i = isName(importName) ? importIndex.get(importName) : undefined;
    if (i === undefined) throw new Fault(site, `call ${safeName(name)} references unknown import ${showAtom(importName)}`);
    const iface = importDecls[i]!.iface;
    if (!Array.isArray(args) || args.length !== iface.parameters.length) throw new Fault(site, `call ${safeName(name)} expects ${iface.parameters.length} argument(s) for import ${safeName(importName as string)}`);
    const callArgs: CallArgument[] = [];
    const operands: Link[] = [];
    const expressions: ExpressionSpan[] = [];
    const used = new Set<number>();
    for (let j = 0; j < args.length; j += 1) {
      const formal = iface.parameters[j]!;
      const entry: unknown = args[j];
      if (!Array.isArray(entry) || entry.length !== 3) throw new Fault(site);
      if (entry[0] !== formal.name || entry[1] !== formal.kind) throw new Fault(site, `call ${safeName(name)} argument ${j} must be ${formal.kind} ${safeName(formal.name)}`);
      const x: unknown = entry[2];
      if (formal.kind === "relation") {
        const link = operand(x, site);
        if (!programTypeMatches(linkType(link), formal.empty!)) throw new Fault(site, `call ${safeName(name)} argument ${safeName(formal.name)} has type ${fmtPt(linkType(link))}, expected ${fmtType(formal.type)}`);
        operands.push(link);
        callArgs.push({ name: formal.name, kind: formal.kind, link, expression: null, span: null, parameters: [] });
        continue;
      }
      // A value argument: an expression with no current row in the caller, under its own allowances.
      const result = checkProgramExpression(x, valueDecls, context, budget);
      if (!result.ok) throw new Fault(site, refusalWhy(result));
      if (!expressionHasType(result.expression, formal.checked)) throw new Fault(site, `call ${safeName(name)} argument ${safeName(formal.name)} has type ${fmtTy(result.expression.root.ty)}, expected ${fmtType(formal.type)}`);
      const names = expressionParameters(result.expression);
      const positions = names.map((p) => parameterIndex.get(p)!).sort((a, b) => a - b);
      for (const p of positions) used.add(p);
      const s = spans.get(x as object)!;
      const span = { path: [2, j, 2], start: s[0], end: s[1] };
      expressions.push(span);
      callArgs.push({
        name: formal.name, kind: formal.kind, link: null, expression: result.expression, span, parameters: positions,
      });
    }
    // Exactly one mapping per child slot, by name in child declaration order. Each right side
    // names a declared caller slot, which can supply several child slots.
    if (!Array.isArray(sources) || sources.length !== iface.slots.length) throw new Fault(site, `call ${safeName(name)} expects ${iface.slots.length} slot mapping(s) for import ${safeName(importName as string)}`);
    const mapped: { child: string; caller: number }[] = [];
    for (let j = 0; j < sources.length; j += 1) {
      const entry: unknown = sources[j];
      if (!Array.isArray(entry) || entry.length !== 2) throw new Fault(site);
      const childSlot = iface.slots[j]!;
      if (entry[0] !== childSlot.name) throw new Fault(site, `call ${safeName(name)} slot mapping ${j} must name child slot ${safeName(childSlot.name)}`);
      // A batch caller slot may supply either mode; an indexed caller slot supplies only an indexed child slot.
      const caller = typeof entry[1] === "string" ? slotIndex.get(entry[1]) : undefined;
      if (caller === undefined) throw new Fault(site, `call ${safeName(name)} references unknown slot ${showAtom(entry[1])}`);
      if (childSlot.mode === "batch" && slotDecls[caller]!.mode !== "batch") throw new Fault(site, `call ${safeName(name)} maps ${slotDecls[caller]!.mode} slot ${safeName(entry[1] as string)} to batch slot ${safeName(childSlot.name)} of import ${safeName(importName as string)}`);
      mapped.push({ child: childSlot.name, caller });
    }
    if (!Array.isArray(selected) || selected.length === 0) throw new Fault(site, `call ${safeName(name)} must select at least one output from import ${safeName(importName as string)}`);
    const positions: number[] = [];
    let last = -1;
    for (const label of selected) {
      if (!isName(label)) throw new Fault(site);
      let p = -1;
      for (let o = last + 1; o < iface.ports.length; o += 1) {
        if (iface.ports[o]!.name === label) {
          p = o;
          break;
        }
      }
      // Unknown, repeated or out of the imported port order.
      if (p < 0) throw new Fault(site, `call ${safeName(name)} selected output ${showAtom(label)} is unknown, repeated, or out of port order for import ${safeName(importName as string)}`);
      positions.push(p);
      last = p;
    }
    const results = positions.map((p) => iface.ports[p]!.checked);
    return {
      ...base(name, "call"), operands: operands, parameters: [...used].sort((a, b) => a - b),
      result: results[0]!, expressions: expressions,
      call: {
        import: i,
        arguments: callArgs,
        sources: mapped,
        selected: positions,
        labels: positions.map((p) => iface.ports[p]!.name),
        results: results,
      },
    } satisfies Instruction;
  }

  const out: Output[] = [];
  const outputIndex = new Map<string, number>();
  for (let o = 0; o < outputs!.length; o += 1) {
    const site = at("outputs", o);
    const e = outputs![o];
    if (!Array.isArray(e) || e.length !== 3) throw new Fault(site);
    const [label, typeItem, x] = e as [unknown, unknown, unknown];
    if (!isName(label)) throw new Fault(site);
    if (outputIndex.has(label)) throw new Fault(site, `duplicate output label ${safeName(label)}`);
    const type = typeOf(typeItem);
    if (type === null || !isRelation(type)) throw new Fault(site, `output ${safeName(label)} type must be a Set of records or tuples`);
    const link = operand(x, site);
    const checked = linkType(link);
    if (!programTypeMatches(checked, emptyOf(type))) throw new Fault(site, `output ${safeName(label)} relation has type ${fmtPt(checked)}, expected ${fmtType(type)}`);
    outputIndex.set(label, o);
    out.push({ name: label, type, checked, operand: link });
  }

  return {
    state: {
      bytes: owned,
      pin: knownPin ?? sha256(owned),
      parameters: parameters,
      slots: slotDecls,
      imports: importDecls,
      instructions: checked,
      outputs: out,
      parameterIndex,
      slotIndex,
      outputIndex,
      valueParameters: valueParameters,
      valueDecls,
      valueOrder,
    },
    targets,
  };
}
