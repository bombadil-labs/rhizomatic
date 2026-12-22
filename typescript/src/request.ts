// Exact standalone requests: spec/alg2/06-receipts.md §§1, 4 and spec/alg2/04-coverage.md §2.

import { isSharedArrayBuffer, isUint8Array } from "node:util/types";
import { width } from "./assertion.ts";
import { compareBytes, ExecutionLimit, framed, Reader, Work } from "./restricted.ts";
import {
  decodeValuePair,
  encodeValuePair,
  hasType,
  isValue,
  MAX_ITEM_OCTETS,
  type Value,
  ValueWork,
  type ValueType,
  setElement,
} from "./value.ts";
import { argumentOf, envelope, headSize, integerSize, ItemWriter, stringSize } from "./internal/wire.ts";
import { extent, owned, realLength, realView } from "./internal/octets.ts";

export const REQUEST_DOMAIN = "rhizomatic.request";

export const MAX_REQUEST_OCTETS = MAX_ITEM_OCTETS;

export const MAX_CUTOFFS = 65_536;

const GENERATION = 2;
const PROFILE = "preview.1";

/** The seven index names of 04 §2, exactly as they appear on the wire. */
export type IndexName = "body" | "pointers" | "incoming" | "location" | "author" | "proof" | "all";

/** [op, time, includeUntimed]: op 0 <, 1 ≤, 2 =, 3 ≥, 4 >; time in microseconds. */
export type Cutoff = readonly [op: number, time: bigint, includeUntimed: boolean];

/** The explicit fields of one request. The generation and op are small integer numbers. */
export interface RequestInput {
  readonly generation: number;
  readonly profile: string;
  readonly source: Uint8Array;
  readonly revision: Uint8Array;
  readonly boundary: Uint8Array;
  readonly cutoffs: readonly Cutoff[];
  /** null for history, or the effective time of a validity read. */
  readonly at: bigint | null;
  readonly index: IndexName;
  readonly key: Value;
}

/** A fresh copy of the fields of one checked request. The key is an immutable checked Value. */
export interface RequestFields {
  readonly generation: 2;
  readonly profile: "preview.1";
  readonly source: Uint8Array;
  readonly revision: Uint8Array;
  readonly boundary: Uint8Array;
  readonly cutoffs: Cutoff[];
  readonly at: bigint | null;
  readonly index: IndexName;
  readonly key: Value;
}

export type MakeRequestResult =
  | { readonly ok: true; readonly request: Request }
  | { readonly ok: false; readonly reason: "unsupported" | "invalid-request" };
export type DecodeRequestResult =
  | { readonly ok: true; readonly request: Request }
  | { readonly ok: false; readonly reason: "invalid-encoding" | "unsupported" | "invalid-request" };

export class RequestWork {
  readonly #value: ValueWork;
  #supplied = 0;
  #emitted = 0;
  #entries = 0;
  #comparisons = 0;
  #widths = 0;

  constructor(value: ValueWork = new ValueWork()) {
    if (!Work.isWork(ValueWork.budget(value))) throw new TypeError("a RequestWork needs a valid Work budget");
    this.#value = value;
  }

  get value() { return this.#value; }
  get work() { return ValueWork.budget(this.#value); }
  get supplied() { return this.#supplied; }
  get emitted() { return this.#emitted; }
  get entries() { return this.#entries; }
  get comparisons() { return this.#comparisons; }
  get widths() { return this.#widths; }

  toJSON() {
    return {
      supplied: this.#supplied,
      emitted: this.#emitted,
      entries: this.#entries,
      comparisons: this.#comparisons,
      widths: this.#widths,
      value: this.#value.toJSON(),
      work: ValueWork.budget(this.#value).toJSON(),
    };
  }

  static valueMeter(m: RequestWork): ValueWork { return m.#value; }
  static budget(m: RequestWork): Work { return ValueWork.budget(m.#value); }
  static supply(m: RequestWork, n: number): void { m.#supplied += n; }
  static emit(m: RequestWork, n: number): void { m.#emitted += n; }
  static entry(m: RequestWork): void { m.#entries++; }
  static comparison(m: RequestWork): void { m.#comparisons++; }
  static widths(m: RequestWork, n: number): void { m.#widths += n; }
}

type Row = "header" | "pointer" | "proof";

function freeze<T>(x: T): T {
  if (typeof x === "object" && x !== null) {
    for (const v of Object.values(x)) freeze(v);
    Object.freeze(x);
  }
  return x;
}

const REF: ValueType = { kind: "ref" };
const KEY: ValueType = { kind: "key" };
const TEXT: ValueType = { kind: "text" };
const NUMBER: ValueType = { kind: "number" };
const TARGET: ValueType = { kind: "target" };
const OPTION_TIME: ValueType = { kind: "option", of: { kind: "time" } };
const OPTION_TEXT: ValueType = { kind: "option", of: TEXT };
const record = (...fields: [string, ValueType][]): ValueType => freeze({ kind: "record", fields });

const ROWS: ReadonlyMap<Row, ValueType> = new Map<Row, ValueType>([
  [
    "header",
    record(
      ["author", KEY],
      ["authored", OPTION_TIME],
      ["generation", NUMBER],
      ["lower", OPTION_TIME],
      ["profile", TEXT],
      ["ref", REF],
      ["upper", OPTION_TIME],
    ),
  ],
  ["pointer", record(["context", OPTION_TEXT], ["position", NUMBER], ["ref", REF], ["role", TEXT], ["target", TARGET])],
  ["proof", record(["proof", { kind: "bytes" }], ["ref", REF], ["signer", KEY])],
]);

const REF_KEY = record(["ref", REF]);

/** For each index, the accepted key schemas and the value row type. */
const INDEXES: ReadonlyMap<string, { readonly keys: readonly ValueType[]; readonly row: Row }> = new Map([
  ["body", { keys: [REF_KEY], row: "header" as Row }],
  ["pointers", { keys: [REF_KEY], row: "pointer" as Row }],
  [
    "incoming",
    {
      // Role and context are independently optional. Target is the tagged Target type.
      keys: [
        record(["target", TARGET]),
        record(["role", TEXT], ["target", TARGET]),
        record(["context", OPTION_TEXT], ["target", TARGET]),
        record(["context", OPTION_TEXT], ["role", TEXT], ["target", TARGET]),
      ],
      row: "pointer" as Row,
    },
  ],
  ["location", { keys: [record(["locator", TEXT], ["scheme", TEXT])], row: "pointer" as Row }],
  ["author", { keys: [record(["author", KEY])], row: "header" as Row }],
  ["proof", { keys: [REF_KEY], row: "proof" as Row }],
  ["all", { keys: [record()], row: "header" as Row }],
]);

/** The key schema the checked key has exactly, or null. Stops at the first match. */
function keySchema(vw: ValueWork, index: string, key: Value): ValueType | null {
  for (const schema of INDEXES.get(index)!.keys) if (hasType(key, schema, vw)) return schema;
  return null;
}

function copyType(t: ValueType): ValueType {
  switch (t.kind) {
    case "option":
    case "list":
    case "set":
      return { kind: t.kind, of: copyType(t.of) };
    case "record":
      return { kind: "record", fields: t.fields.map(([name, type]) => [name, copyType(type)] as const) };
    case "tuple":
      return { kind: "tuple", items: t.items.map(copyType) };
    default:
      return { kind: t.kind };
  }
}

interface Span { readonly start: number; readonly end: number }
interface Cut { readonly op: number; readonly time: bigint; readonly untimed: boolean }
interface State {
  readonly bytes: Uint8Array;
  readonly source: Span;
  readonly revision: Span;
  readonly boundary: Span;
  readonly cutoffs: readonly Cut[];
  readonly at: bigint | null;
  /** The end of the effective time item: the prefix through it is the scope of q. */
  readonly scope: number;
  readonly index: IndexName;
  readonly key: Value;
  /** The private frozen key schema it matched. */
  readonly schema: ValueType;
  readonly row: Row;
}

const checked = Symbol("checked request");
let construct: (state: State) => Request;
let open: (request: unknown) => State;

/** One checked request q. Immutable from outside this module. */
export class Request {
  readonly #state: State;
  private constructor(token: typeof checked, state: State) {
    if (token !== checked) throw new TypeError("use makeRequest or decodeRequest to obtain a Request");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    construct = (state) => new Request(checked, state);
    open = (request) => {
      if (typeof request !== "object" || request === null || !(#state in request)) {
        throw new TypeError("expected a checked Request");
      }
      return (request as Request).#state;
    };
  }
}

/** Whether x is a checked Request. Reads nothing from a forgery. */
export function isRequest(x: unknown): x is Request {
  try {
    open(x);
    return true;
  } catch {
    return false;
  }
}

function meterOf(meter: RequestWork): RequestWork {
  RequestWork.valueMeter(meter);
  return meter;
}

/** A fresh copy of the canonical bytes of q. */
export function encodeRequest(request: Request, meter: RequestWork = new RequestWork()): Uint8Array {
  const s = open(request);
  const m = meterOf(meter);
  RequestWork.emit(m, s.bytes.length);
  return new Uint8Array(s.bytes);
}

export function sameRequest(a: Request, b: Request, meter: RequestWork = new RequestWork()): boolean {
  const x = open(a).bytes;
  const y = open(b).bytes;
  const m = meterOf(meter);
  return x.length === y.length && compareBytes(x, y, RequestWork.budget(m)) === 0;
}

/** The octet length of the canonical bytes of q, read without a copy. */
export function requestOctets(request: Request): number {
  return open(request).bytes.length;
}

/** Canonical prefix through boundary as a Latin-1 string (self-delimiting items); excludes cutoffs, effective time, index and key. */
export function requestInventory(request: Request, meter: RequestWork = new RequestWork()): string {
  const s = open(request);
  const m = meterOf(meter);
  Work.copy(RequestWork.budget(m), s.boundary.end);
  return Buffer.from(s.bytes.buffer, s.bytes.byteOffset, s.boundary.end).toString("latin1");
}

/** Splits canonical q into self-delimiting Latin-1 prefix (through effective time) and suffix (index and key pair) so q === scope + question. */
export function requestScope(request: Request, meter: RequestWork = new RequestWork()): { readonly scope: string; readonly question: string } {
  const s = open(request);
  const m = meterOf(meter);
  Work.copy(RequestWork.budget(m), s.bytes.length);
  const text = (start: number, end: number) => Buffer.from(s.bytes.buffer, s.bytes.byteOffset + start, end - start).toString("latin1");
  return { scope: text(0, s.scope), question: text(s.scope, s.bytes.length) };
}

/** Canonical index and key pair for reuse within a single fixed column. */
export function requestSuffix(request: Request, meter: RequestWork): string {
  const s = open(request);
  const length = s.bytes.length - s.scope;
  Work.copy(RequestWork.budget(meterOf(meter)), length);
  return Buffer.from(s.bytes.buffer, s.bytes.byteOffset + s.scope, length).toString("latin1");
}

export function requestQuestion(request: Request): { readonly index: IndexName; readonly key: Value } {
  const s = open(request);
  return { index: s.index, key: s.key };
}

export function sameScope(a: Request, b: Request, meter: RequestWork = new RequestWork()): boolean {
  const x = open(a);
  const y = open(b);
  const m = meterOf(meter);
  return x.scope === y.scope
    && compareBytes(x.bytes.subarray(0, x.scope), y.bytes.subarray(0, y.scope), RequestWork.budget(m)) === 0;
}

/** Checks whether keys is Set(R) for an exact index key schema R (e.g. a Set of bare Refs is not a body-key Set). */
export function hasKeySetType(index: unknown, keys: Value, meter: ValueWork = new ValueWork()): boolean {
  return keySetResponseType(index, keys, meter) !== null;
}

export function keySetResponseType(index: unknown, keys: Value, meter: ValueWork = new ValueWork()): ValueType | null {
  if (!isIndexName(index)) throw new TypeError("expected one of the seven index names");
  const { keys: schemas, row } = INDEXES.get(index)!;
  for (const schema of schemas) {
    if (hasType(keys, { kind: "set", of: schema }, meter)) {
      return { kind: "set", of: { kind: "record", fields: [["key", copyType(schema)], ["value", copyType(ROWS.get(row)!)]] } };
    }
  }
  return null;
}

export function keyResponseType(index: unknown, key: Value, meter: ValueWork = new ValueWork()): ValueType | null {
  if (!isIndexName(index)) throw new TypeError("expected one of the seven index names");
  if (!isValue(key)) throw new TypeError("expected a checked Value");
  const schema = keySchema(meter, index, key);
  if (schema === null) return null;
  return { kind: "set", of: { kind: "record", fields: [["key", copyType(schema)], ["value", copyType(ROWS.get(INDEXES.get(index)!.row)!)]] } };
}

/** Fresh copies of every field. No returned array changes the request or a later inspection. */
export function inspectRequest(request: Request): RequestFields {
  const s = open(request);
  const slice = (span: Span) => s.bytes.slice(span.start, span.end);
  return {
    generation: GENERATION,
    profile: PROFILE,
    source: slice(s.source),
    revision: slice(s.revision),
    boundary: slice(s.boundary),
    cutoffs: s.cutoffs.map((c) => [c.op, c.time, c.untimed] as const),
    at: s.at,
    index: s.index,
    key: s.key,
  };
}

export function responseType(request: Request): ValueType {
  const s = open(request);
  return {
    kind: "set",
    of: {
      kind: "record",
      fields: [
        ["key", copyType(s.schema)],
        ["value", copyType(ROWS.get(s.row)!)],
      ],
    },
  };
}

/** ["rhizomatic.request", 2, "preview.1": the array head and three fixed items. */
const PREFIX = envelope(10, REQUEST_DOMAIN);

/** The encoded size of one integer, measuring the magnitude of its argument once. */
function measuredSize(m: RequestWork, z: bigint): number {
  const w = width(argumentOf(z));
  RequestWork.widths(m, w);
  return integerSize(z, w);
}

/** A running total that stops as soon as the request would exceed the local ceiling. */
class Size {
  total = PREFIX.length;
  readonly columns: PrefixBudget | undefined;
  constructor(columns?: PrefixBudget) {
    this.columns = columns;
    if (columns) PrefixBudget.charge(columns, this.total);
  }
  add(octets: number): void {
    if (this.columns) PrefixBudget.charge(this.columns, octets);
    this.total += octets;
    if (this.total > MAX_REQUEST_OCTETS) {
      throw new ExecutionLimit(`a request exceeds ${MAX_REQUEST_OCTETS} octets`);
    }
  }
}

/** Strict order of distinct triples: op, then time, then false before true. */
function compareCuts(m: RequestWork, a: Cut, b: Cut): number {
  RequestWork.comparison(m);
  if (a.op !== b.op) return a.op - b.op;
  if (a.time !== b.time) return a.time < b.time ? -1 : 1;
  return Number(a.untimed) - Number(b.untimed);
}

const INVALID = Object.freeze({ ok: false, reason: "invalid-request" } as const);
const UNSUPPORTED = Object.freeze({ ok: false, reason: "unsupported" } as const);

function coordinate(m: RequestWork, size: Size, value: unknown): Uint8Array | null {
  const length = extent(value);
  if (length === null || length === 0) return null;
  size.add(stringSize(length));
  RequestWork.supply(m, length);
  return owned(RequestWork.budget(m), value, length);
}

// One scope codec for standalone requests and acquisition. Read the clock last in wire order.
function readScope(
  m: RequestWork, size: Size, input: RequestInput | Record<string, unknown>, clock: () => unknown,
) {
  const source = coordinate(m, size, input.source);
  if (source === null) return null;
  const revision = coordinate(m, size, input.revision);
  if (revision === null) return null;
  const boundary = coordinate(m, size, input.boundary);
  if (boundary === null) return null;

  const cutoffs: unknown = input.cutoffs;
  if (!Array.isArray(cutoffs)) return null;
  const count: number = cutoffs.length;
  if (!Number.isInteger(count) || count < 0) return null;
  if (count > MAX_CUTOFFS) throw new ExecutionLimit(`a request exceeds ${MAX_CUTOFFS} cutoffs`);
  if (size.columns) PrefixBudget.cutoffs(size.columns, count);
  size.add(headSize(count));
  const cuts: Cut[] = [];
  for (let i = 0; i < count; i += 1) {
    // A column must supply its own entries, including the fields of each cutoff.
    if (size.columns && !Object.hasOwn(cutoffs, i)) return null;
    const entry: unknown = cutoffs[i];
    RequestWork.entry(m);
    if (!Array.isArray(entry) || entry.length !== 3) return null;
    if (size.columns && !Object.hasOwn(entry, 0)) return null;
    const op: unknown = entry[0];
    if (size.columns && !Object.hasOwn(entry, 1)) return null;
    const time: unknown = entry[1];
    if (size.columns && !Object.hasOwn(entry, 2)) return null;
    const untimed: unknown = entry[2];
    if (typeof op !== "number" || !Number.isInteger(op) || op < 0 || op > 4) return null;
    if (typeof time !== "bigint" || typeof untimed !== "boolean") return null;
    size.add(3 + measuredSize(m, time));
    // Host −0 and 0 both denote op 0. Inspection must match decoding.
    const cut = Object.freeze({ op: op === 0 ? 0 : op, time, untimed });
    if (i > 0 && compareCuts(m, cuts[i - 1]!, cut) >= 0) return null;
    cuts.push(cut);
  }

  const at: unknown = clock();
  if (at !== null && typeof at !== "bigint") return null;
  size.add(at === null ? 1 : measuredSize(m, at));

  return { source, revision, boundary, cuts, at };
}

function writeScope(out: ItemWriter, { source, revision, boundary, cuts, at }: NonNullable<ReturnType<typeof readScope>>) {
  out.raw(PREFIX);
  const contents = (b: Uint8Array): Span => {
    out.bstr(b);
    return { start: out.at - b.length, end: out.at };
  };
  const spans = [contents(source), contents(revision), contents(boundary)] as const;
  out.head(4, cuts.length);
  for (const c of cuts) {
    out.head(4, 3);
    out.head(0, c.op);
    out.integer(c.time);
    out.head(7, c.untimed ? 21 : 20);
  }
  if (at === null) out.head(7, 22);
  else out.integer(at);
  return spans;
}

export function makeRequest(input: RequestInput, meter: RequestWork = new RequestWork()): MakeRequestResult {
  const m = meterOf(meter);
  if (typeof input !== "object" || input === null) throw new TypeError("makeRequest needs an object of fields");
  const key: unknown = input.key;
  if (!isValue(key)) throw new TypeError("the key must be a checked Value from makeValue");

  if (input.generation !== GENERATION) return UNSUPPORTED;
  if (input.profile !== PROFILE) return UNSUPPORTED;

  const size = new Size();
  const fields = readScope(m, size, input, () => input.at);
  if (fields === null) return INVALID;
  const { cuts, at } = fields;
  const index: unknown = input.index;
  if (!isIndexName(index)) return INVALID;
  size.add(1 + index.length);

  const schema = keySchema(RequestWork.valueMeter(m), index, key);
  if (schema === null) return INVALID;
  const pair = encodeValuePair(key, RequestWork.valueMeter(m)).bytes;
  size.add(pair.length);

  const out = new ItemWriter(new Uint8Array(size.total));
  const spans = writeScope(out, fields);
  const scope = out.at;
  out.text(index, index.length);
  out.raw(pair);
  if (out.at !== out.bytes.length) throw new Error("request size disagrees with its encoding");
  RequestWork.emit(m, out.bytes.length);

  return {
    ok: true,
    request: construct(
      Object.freeze({
        bytes: out.bytes,
        source: spans[0],
        revision: spans[1],
        boundary: spans[2],
        cutoffs: Object.freeze(cuts),
        at,
        scope,
        index: index as IndexName,
        key,
        schema,
        row: INDEXES.get(index)!.row,
      }),
    ),
  };
}

const NOT_ENCODED = Object.freeze({ ok: false, reason: "invalid-encoding" } as const);

export function decodeRequest(bytes: Uint8Array, meter: RequestWork = new RequestWork()): DecodeRequestResult {
  const m = meterOf(meter);
  if (!isUint8Array(bytes)) throw new TypeError("the input must be a Uint8Array");
  const length = realLength(bytes);
  if (length > MAX_REQUEST_OCTETS) throw new ExecutionLimit(`a request exceeds ${MAX_REQUEST_OCTETS} octets`);
  RequestWork.supply(m, length);
  let input = realView(bytes, length);
  const shared = isSharedArrayBuffer(input.buffer);
  if (shared) {
    Work.copy(RequestWork.budget(m), length);
    input = new Uint8Array(input);
  }

  if (!framed(input, RequestWork.budget(m))) return NOT_ENCODED;
  const r = new Reader(input);
  const items = r.arrayHead();
  if (items === null || items === 0 || r.textOrNull() !== REQUEST_DOMAIN) return NOT_ENCODED;
  if (items < 3 || r.smallUint() !== GENERATION || r.textOrNull() !== PROFILE) return UNSUPPORTED;
  if (items !== 10) return INVALID;

  const span = (): Span | null => {
    const view = r.bstrView();
    if (view === null || view.length === 0) return null;
    return { start: r.position - view.length, end: r.position };
  };
  const source = span();
  if (source === null) return INVALID;
  const revision = span();
  if (revision === null) return INVALID;
  const boundary = span();
  if (boundary === null) return INVALID;

  const count = r.arrayHead();
  if (count === null) return INVALID;
  if (count > MAX_CUTOFFS) throw new ExecutionLimit(`a request exceeds ${MAX_CUTOFFS} cutoffs`);
  const cuts: Cut[] = [];
  for (let i = 0; i < count; i += 1) {
    RequestWork.entry(m);
    if (r.arrayHead() !== 3) return INVALID;
    const op = r.smallUint();
    if (op === null || op > 4) return INVALID;
    const time = r.integer();
    if (time === null) return INVALID;
    const untimed = r.bool();
    if (untimed === null) return INVALID;
    RequestWork.widths(m, width(argumentOf(time)));
    const cut = Object.freeze({ op, time, untimed });
    if (i > 0 && compareCuts(m, cuts[i - 1]!, cut) >= 0) return INVALID;
    cuts.push(cut);
  }

  let at: bigint | null = null;
  if (!r.peekNull()) {
    at = r.integer();
    if (at === null) return INVALID;
    RequestWork.widths(m, width(argumentOf(at)));
  }
  const scope = r.position;

  const index = r.textOrNull();
  if (index === null || !INDEXES.has(index)) return INVALID;

  if (!shared) {
    Work.copy(RequestWork.budget(m), length);
    input = new Uint8Array(input);
  }
  const decoded = decodeValuePair(input.subarray(r.position), undefined, RequestWork.valueMeter(m));
  if (!decoded.ok) return INVALID;
  const schema = keySchema(RequestWork.valueMeter(m), index, decoded.value);
  if (schema === null) return INVALID;

  return {
    ok: true,
    request: construct(
      Object.freeze({
        bytes: input,
        source,
        revision,
        boundary,
        cutoffs: Object.freeze(cuts),
        at,
        scope,
        index: index as IndexName,
        key: decoded.value,
        schema,
        row: INDEXES.get(index)!.row,
      }),
    ),
  };
}

export const MAX_PREFIX_OCTETS = 16_777_216;
export const MAX_PREFIX_CUTOFFS = 65_536;

/** Running sizes across the columns of one acquisition. Fresh for every call. */
export class PrefixBudget {
  #octets = 0;
  #cutoffs = 0;
  get octets() { return this.#octets; }
  get cutoffs() { return this.#cutoffs; }
  static charge(b: PrefixBudget, n: number): void {
    if (!Number.isSafeInteger(n) || n < 0) throw new TypeError("invalid prefix size");
    if (b.#octets + n > MAX_PREFIX_OCTETS) {
      throw new ExecutionLimit(`the column prefixes exceed ${MAX_PREFIX_OCTETS} octets`);
    }
    b.#octets += n;
  }
  static cutoffs(b: PrefixBudget, n: number): void {
    if (!Number.isSafeInteger(n) || n < 0) throw new TypeError("invalid cutoff count");
    if (b.#cutoffs + n > MAX_PREFIX_CUTOFFS) throw new ExecutionLimit(`the columns exceed ${MAX_PREFIX_CUTOFFS} cutoffs`);
    b.#cutoffs += n;
  }
}

interface PrefixState {
  readonly bytes: Uint8Array;
  readonly source: Span;
  readonly revision: Span;
  readonly boundary: Span;
  readonly cutoffs: readonly Cut[];
  readonly at: bigint | null;
}

const prefixToken = Symbol("column prefix");
let constructPrefix: (state: PrefixState) => ColumnPrefix;
let openPrefix: (prefix: unknown) => PrefixState;

/** One checked column prefix. Immutable from outside this module. */
export class ColumnPrefix {
  readonly #state: PrefixState;
  private constructor(token: typeof prefixToken, state: PrefixState) {
    if (token !== prefixToken) throw new TypeError("use makePrefix to obtain a ColumnPrefix");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructPrefix = (state) => new ColumnPrefix(prefixToken, state);
    openPrefix = (prefix) => {
      if (typeof prefix !== "object" || prefix === null || !(#state in prefix)) throw new TypeError("expected a ColumnPrefix");
      return (prefix as ColumnPrefix).#state;
    };
  }
}

/** The octet length of a checked column prefix. */
export function prefixOctets(prefix: ColumnPrefix): number {
  return openPrefix(prefix).bytes.length;
}

/** Exact canonical-byte field equality under a shared clock; since the trailing clock item matches by construction, scope compares from the boundary head to the end. */
export function comparePrefixes(a: ColumnPrefix, b: ColumnPrefix, meter: RequestWork): {
  readonly source: boolean; readonly revision: boolean; readonly scope: boolean;
} {
  const x = openPrefix(a);
  const y = openPrefix(b);
  const work = RequestWork.budget(meterOf(meter));
  const same = (p: Uint8Array, q: Uint8Array) => compareBytes(p, q, work) === 0;
  return {
    source: same(x.bytes.subarray(x.source.start, x.source.end), y.bytes.subarray(y.source.start, y.source.end)),
    revision: same(x.bytes.subarray(x.revision.start, x.revision.end), y.bytes.subarray(y.revision.start, y.revision.end)),
    scope: same(x.bytes.subarray(x.revision.end), y.bytes.subarray(y.revision.end)),
  };
}

export function prefixItems(prefix: ColumnPrefix): { readonly source: Uint8Array; readonly scope: Uint8Array; readonly cutoffs: number } {
  const p = openPrefix(prefix);
  const clock = p.at === null ? 1 : integerSize(p.at);
  const sourceStart = p.source.start - headSize(p.source.end - p.source.start);
  const scopeStart = p.boundary.start - headSize(p.boundary.end - p.boundary.start);
  return {
    source: p.bytes.slice(sourceStart, p.source.end),
    scope: p.bytes.slice(scopeStart, p.bytes.length - clock),
    cutoffs: p.cutoffs.length,
  };
}

export function prefixRevision(prefix: ColumnPrefix): Uint8Array {
  const p = openPrefix(prefix);
  return p.bytes.slice(p.revision.start, p.revision.end);
}

/** Fresh copies of the coordinates and cutoffs of a checked prefix. */
export function inspectPrefix(prefix: ColumnPrefix): {
  readonly source: Uint8Array; readonly revision: Uint8Array; readonly boundary: Uint8Array; readonly cutoffs: Cutoff[];
} {
  const p = openPrefix(prefix);
  return {
    source: p.bytes.slice(p.source.start, p.source.end),
    revision: p.bytes.slice(p.revision.start, p.revision.end),
    boundary: p.bytes.slice(p.boundary.start, p.boundary.end),
    cutoffs: p.cutoffs.map((c) => [c.op, c.time, c.untimed] as const),
  };
}

export function makePrefix(column: Record<string, unknown>, at: bigint | null, budget: PrefixBudget, meter: RequestWork): ColumnPrefix {
  const m = meterOf(meter);
  if (!(budget instanceof PrefixBudget)) throw new TypeError("expected a PrefixBudget");
  if (at !== null && typeof at !== "bigint") throw new TypeError("the clock is null or a bigint Time");
  const size = new Size(budget);
  const fields = readScope(m, size, column, () => at);
  if (fields === null) throw new TypeError("invalid column coordinates or cutoffs");
  const out = new ItemWriter(new Uint8Array(size.total));
  const spans = writeScope(out, fields);
  if (out.at !== out.bytes.length) throw new Error("prefix size disagrees with its encoding");
  return constructPrefix(Object.freeze({
    bytes: out.bytes, source: spans[0], revision: spans[1], boundary: spans[2], cutoffs: Object.freeze(fields.cuts), at,
  }));
}

interface BindingState {
  readonly index: IndexName;
  readonly keys: Value;
  /** The private frozen key schema the element type matched. */
  readonly schema: ValueType;
  readonly row: Row;
  /** Acquisition visits all columns for one key before advancing to the next. */
  current: { position: number; key: Value; pair: Uint8Array } | null;
}

const bindingToken = Symbol("key binding");
let constructBinding: (state: BindingState) => KeyBinding;
let openBinding: (binding: unknown) => BindingState;

/** The index and the exact key schema of one checked key Set. Immutable from outside this module. */
export class KeyBinding {
  readonly #state: BindingState;
  private constructor(token: typeof bindingToken, state: BindingState) {
    if (token !== bindingToken) throw new TypeError("use bindKeys to obtain a KeyBinding");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructBinding = (state) => new KeyBinding(bindingToken, state);
    openBinding = (binding) => {
      if (typeof binding !== "object" || binding === null || !(#state in binding)) throw new TypeError("expected a KeyBinding");
      return (binding as KeyBinding).#state;
    };
  }
}

/** Check the index before asking a caller for the key Set. */
export function isIndexName(index: unknown): index is IndexName {
  return typeof index === "string" && INDEXES.has(index);
}

export function bindKeys(index: unknown, keys: Value, meter: ValueWork): KeyBinding | null {
  if (!isIndexName(index)) throw new TypeError("expected one of the seven index names");
  if (!isValue(keys)) throw new TypeError("the keys must be a checked Value");
  const { keys: schemas, row } = INDEXES.get(index)!;
  for (const schema of schemas) {
    if (hasType(keys, { kind: "set", of: schema }, meter)) {
      return constructBinding({ index: index as IndexName, keys, schema, row, current: null });
    }
  }
  return null;
}

/** Cache only the current checked element and its encoding, independent of the size of K. */
function keyAt(s: BindingState, i: number, m: RequestWork) {
  if (s.current?.position === i) return s.current;
  const key = setElement(s.keys, i);
  const pair = encodeValuePair(key, RequestWork.valueMeter(m)).bytes;
  return s.current = { position: i, key, pair };
}

/** The exact length of q for key i under a column prefix, before it is built. */
export function questionOctets(prefix: ColumnPrefix, binding: KeyBinding, i: number, meter: RequestWork): number {
  const p = openPrefix(prefix);
  const s = openBinding(binding);
  const m = meterOf(meter);
  return p.bytes.length + 1 + s.index.length + keyAt(s, i, m).pair.length;
}

export function buildQuestion(prefix: ColumnPrefix, binding: KeyBinding, i: number, meter: RequestWork): Request {
  const p = openPrefix(prefix);
  const s = openBinding(binding);
  const m = meterOf(meter);
  const { key, pair } = keyAt(s, i, m);
  return writeQuestion(p, s.index, s.schema, s.row, key, pair, m);
}

function writeQuestion(p: PrefixState, index: IndexName, schema: ValueType, row: Row, key: Value, pair: Uint8Array, m: RequestWork): Request {
  const total = p.bytes.length + 1 + index.length + pair.length;
  if (total > MAX_REQUEST_OCTETS) throw new ExecutionLimit(`a request exceeds ${MAX_REQUEST_OCTETS} octets`);
  const out = new ItemWriter(new Uint8Array(total));
  out.raw(p.bytes);
  const scope = out.at;
  out.text(index, index.length);
  out.raw(pair);
  if (out.at !== out.bytes.length) throw new Error("request size disagrees with its encoding");
  Work.copy(RequestWork.budget(m), p.bytes.length);
  RequestWork.emit(m, out.bytes.length);
  return construct(Object.freeze({
    bytes: out.bytes,
    source: p.source,
    revision: p.revision,
    boundary: p.boundary,
    cutoffs: p.cutoffs,
    at: p.at,
    scope,
    index,
    key,
    schema,
    row,
  }));
}

export interface KeyQuestion {
  /** The exact length of q. */
  readonly octets: number;
  /** Writes the checked q once, by the same writer as buildQuestion. */
  readonly build: () => Request;
}

export function sizeKeyQuestion(prefix: ColumnPrefix, index: unknown, key: Value, meter: RequestWork): KeyQuestion | null {
  const p = openPrefix(prefix);
  const m = meterOf(meter);
  if (!isIndexName(index)) throw new TypeError("expected one of the seven index names");
  if (!isValue(key)) throw new TypeError("the key must be a checked Value");
  const vw = RequestWork.valueMeter(m);
  const schema = keySchema(vw, index, key);
  if (schema === null) return null;
  const pair = encodeValuePair(key, vw).bytes;
  const octets = p.bytes.length + 1 + index.length + pair.length;
  let built = false;
  return Object.freeze({
    octets,
    build: () => {
      if (built) throw new Error("a sized q is written once");
      built = true;
      return writeQuestion(p, index, schema, INDEXES.get(index)!.row, key, pair, m);
    },
  });
}
