// Program publication admission and import selection: spec/alg2/11-program-bytes.md §§5–6 and 13-invocations.md §§1, 4.

import { decodeAssertion, sha256, type DecodeRefusal } from "../assertion.ts";
import { equal, ExecutionLimit } from "../restricted.ts";
import {
  graphImport, graphProgram, graphPrograms, PROGRAM_LIMITS, programImportCount, programPin, resolveProgramWith,
  type ProgramGraph, type Site,
} from "./program.ts";
import { copy, suppliedView } from "./octets.ts";
import { lowerLimits, position } from "./host.ts";

export interface PublicationLimits {
  readonly choices: number;
  readonly ordinals: number;
  readonly ordinalBits: number;
  readonly octets: number;
}

export const PUBLICATION_LIMITS: PublicationLimits = Object.freeze({
  choices: 1_024,
  ordinals: 16_384,
  ordinalBits: 256,
  octets: 16_777_216,
});

/** Each supplied limit is a nonnegative integer no greater than the default. For tests. */
export function loweredPublication(limits: unknown): PublicationLimits {
  return lowerLimits(PUBLICATION_LIMITS, limits);
}

export type AdmissionRefusal = DecodeRefusal | "invalid-publication";
export type AdmitResult =
  | { readonly ok: true; readonly publication: Publication }
  | { readonly ok: false; readonly reason: AdmissionRefusal };
export type SelectResult =
  | { readonly ok: true; readonly selection: Selection }
  | { readonly ok: false; readonly reason: AdmissionRefusal }
  | SelectionRefusal;
/** The alternative of a failed selection that has a site: the program or binding refusal itself. */
export type SelectionRefusal = { readonly ok: false; readonly reason: "unsupported" | "invalid-program" | "invalid-binding"; readonly site: Site };

interface PublicationState {
  readonly bytes: Uint8Array;
  readonly ref: Uint8Array;
  readonly author: Uint8Array;
  readonly pointer: number;
  readonly contents: Uint8Array;
  readonly pin: Uint8Array;
}

interface LinkState {
  readonly path: readonly bigint[];
  readonly publication: Publication;
  readonly body: number;
}

interface SelectionState {
  readonly graph: ProgramGraph;
  readonly links: readonly LinkState[];
  /** For each body of the graph, the positions of the links ending there, ascending. */
  readonly arrivals: readonly (readonly number[])[];
}

const sealedPublication = Symbol("publication");
const sealedSelection = Symbol("selection");
let constructPublication: (state: PublicationState) => Publication;
let openPublication: (x: unknown) => PublicationState | null;
let constructSelection: (state: SelectionState) => Selection;
let openSelection: (x: unknown) => SelectionState | null;

export class Publication {
  readonly #state: PublicationState;
  private constructor(token: typeof sealedPublication, state: PublicationState) {
    if (token !== sealedPublication) throw new TypeError("only admission produces a Publication");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructPublication = (state) => new Publication(sealedPublication, state);
    openPublication = (x) => (typeof x === "object" && x !== null && #state in x ? (x as Publication).#state : null);
  }
}

export class Selection {
  readonly #state: SelectionState;
  private constructor(token: typeof sealedSelection, state: SelectionState) {
    if (token !== sealedSelection) throw new TypeError("only selectPublications produces a Selection");
    this.#state = state;
    Object.freeze(this);
  }
  static {
    constructSelection = (state) => new Selection(sealedSelection, state);
    openSelection = (x) => (typeof x === "object" && x !== null && #state in x ? (x as Selection).#state : null);
  }
}

function publicationOf(x: unknown): PublicationState {
  const s = openPublication(x);
  if (s === null) throw new TypeError("expected a Publication");
  return s;
}
function selectionOf(x: unknown): SelectionState {
  const s = openSelection(x);
  if (s === null) throw new TypeError("expected a Selection");
  return s;
}

export function isPublication(x: unknown): x is Publication { return openPublication(x) !== null; }
/** A fresh copy of the exact assertion bytes. */
export function publicationBytes(p: Publication): Uint8Array { return copy(publicationOf(p).bytes); }
export function publicationLength(p: Publication): number { return publicationOf(p).bytes.length; }
/** A fresh copy of the 32-octet assertion Ref. */
export function publicationRef(p: Publication): Uint8Array { return copy(publicationOf(p).ref); }
/** A fresh copy of the claimed author key. Admission verifies no proof. */
export function publicationAuthor(p: Publication): Uint8Array { return copy(publicationOf(p).author); }
/** The zero-based position of the designated pointer in authored order. */
export function publicationPointer(p: Publication): number { return publicationOf(p).pointer; }
/** A fresh copy of the designated contents: the program bytes, never parsed here. */
export function publicationContents(p: Publication): Uint8Array { return copy(publicationOf(p).contents); }
/** A fresh copy of the 32-octet program pin, the SHA-256 of the contents. */
export function publicationPin(p: Publication): Uint8Array { return copy(publicationOf(p).pin); }

export function selectionChoices(x: unknown): { readonly graph: ProgramGraph; readonly links: readonly { readonly path: readonly bigint[]; readonly ref: Uint8Array }[] } {
  const s = selectionOf(x);
  return { graph: s.graph, links: s.links.map((l) => ({ path: l.path, ref: publicationRef(l.publication) })) };
}

export function selectionBorrowed(x: unknown): { readonly graph: ProgramGraph; readonly bodies: Iterable<Uint8Array> } {
  const { graph, links } = selectionOf(x);
  function* publications() {
    for (const link of links) yield publicationOf(link.publication).bytes;
  }
  return { graph, bodies: publications() };
}

export function isSelection(x: unknown): x is Selection { return openSelection(x) !== null; }
export function selectionGraph(s: Selection): ProgramGraph { return selectionOf(s).graph; }
/** The number of links, one per choice. */
export function selectionLinks(s: Selection): number { return selectionOf(s).links.length; }
/** A fresh copy of the exact import path of link i. */
export function selectionPath(s: Selection, i: number): bigint[] {
  const ls = selectionOf(s).links;
  return [...ls[position(i, ls.length)]!.path];
}
export function selectionPublication(s: Selection, i: number): Publication {
  const ls = selectionOf(s).links;
  return ls[position(i, ls.length)]!.publication;
}
/** The destination body of link i in the graph's numbering. */
export function selectionBody(s: Selection, i: number): number {
  const ls = selectionOf(s).links;
  return ls[position(i, ls.length)]!.body;
}
/** Link i as a fresh record. */
export function selectionLink(s: Selection, i: number): { readonly importPath: bigint[]; readonly publication: Publication; readonly body: number } {
  const ls = selectionOf(s).links;
  const l = ls[position(i, ls.length)]!;
  return { importPath: [...l.path], publication: l.publication, body: l.body };
}
/** A fresh array of the positions of the links that end at a body, ascending. */
export function selectionArrivals(s: Selection, body: number): number[] {
  const a = selectionOf(s).arrivals;
  return [...a[position(body, a.length)]!];
}

/** Copies a view of a checked extent at once. */
function own(e: Uint8Array): Uint8Array {
  return new Uint8Array(e);
}

/** A 32-octet Ref or pin, owned. */
function own32(x: unknown, what: string): Uint8Array {
  const e = suppliedView(x, what);
  if (e.length !== 32) throw new TypeError(`${what} has exactly 32 octets`);
  return own(e);
}

/** A dense host list: its length read once, each own entry read once. */
function hostList(x: unknown, what: string): { readonly n: number; readonly get: (i: number) => unknown } {
  if (!Array.isArray(x)) throw new TypeError(`${what} must be an array`);
  const n: unknown = x.length;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 0xffff_ffff) throw new TypeError(`${what} has an invalid length`);
  return {
    n,
    get(i: number) {
      const d = Reflect.getOwnPropertyDescriptor(x, i);
      if (d === undefined) throw new TypeError(`${what} has a missing entry`);
      if (Object.hasOwn(d, "value")) return d.value;
      return d.get === undefined ? undefined : Reflect.apply(d.get, x, []);
    },
  };
}

interface Choice {
  readonly path: readonly bigint[];
  readonly ref: Uint8Array;
  readonly pin: Uint8Array;
  readonly bytes: Uint8Array;
}

/** Remaining allowances of one call. */
interface Allowance {
  choices: number;
  ordinals: number;
  octets: number;
}

function ownAssertion(x: unknown, what: string, left: Allowance): Uint8Array {
  const e = suppliedView(x, what);
  if (e.length > left.octets) throw new ExecutionLimit("the assertions of one call exceed the octet ceiling");
  left.octets -= e.length;
  return own(e);
}

/** One choice [path, ref, pin, bytes], each field owned before the next is read. */
function ownChoice(x: unknown, left: Allowance, limits: PublicationLimits): Choice {
  const fields = hostList(x, "a choice");
  if (fields.n !== 4) throw new TypeError("a choice is [path, ref, pin, bytes]");
  const ps = hostList(fields.get(0), "an import path");
  if (ps.n > left.ordinals) throw new ExecutionLimit("the import paths of one selection exceed the ordinal ceiling");
  left.ordinals -= ps.n;
  const path: bigint[] = [];
  const top = 1n << BigInt(limits.ordinalBits);
  for (let i = 0; i < ps.n; i += 1) {
    const o = ps.get(i);
    if (typeof o !== "bigint") throw new TypeError("an import ordinal is a bigint");
    if (o < 0n) throw new TypeError("an import ordinal is nonnegative");
    if (o >= top) throw new ExecutionLimit("an import ordinal exceeds the bit ceiling");
    path.push(o);
  }
  Object.freeze(path);
  const ref = own32(fields.get(1), "an expected Ref");
  const pin = own32(fields.get(2), "an expected pin");
  const bytes = ownAssertion(fields.get(3), "an assertion", left);
  return { path, ref, pin, bytes };
}

const DESIGNATED_ROLE = "rhizomatic.program";
const DESIGNATED_MEDIA = "application/cbor";
const INVALID_PUBLICATION = Object.freeze({ ok: false, reason: "invalid-publication" } as const);

function admit(bytes: Uint8Array, ref: Uint8Array, pin: Uint8Array): AdmitResult {
  const decoded = decodeAssertion(bytes, ref);
  if (!decoded.ok) return Object.freeze({ ok: false, reason: decoded.reason });
  const pointers = decoded.body.pointers;
  let found = -1;
  let count = 0;
  for (let i = 0; i < pointers.length; i += 1) {
    if (pointers[i]!.role === DESIGNATED_ROLE) {
      count++;
      if (found < 0) found = i;
    }
  }
  if (count !== 1) return INVALID_PUBLICATION;
  const p = pointers[found]!;
  if (p.context !== null || p.target.kind !== "bytes" || p.target.media !== DESIGNATED_MEDIA) return INVALID_PUBLICATION;
  const contents = p.target.contents;
  const digest = sha256(contents);
  if (!equal(digest, pin)) return INVALID_PUBLICATION;
  return Object.freeze({
    ok: true,
    publication: constructPublication(Object.freeze({
      bytes, ref: decoded.ref, author: decoded.body.author, pointer: found, contents, pin,
    })),
  });
}

export function admitPublicationWith(bytes: unknown, ref: unknown, pin: unknown, requested: PublicationLimits): AdmitResult {
  const limits = loweredPublication(requested);
  const left: Allowance = { choices: 0, ordinals: 0, octets: limits.octets };
  const ownedBytes = ownAssertion(bytes, "the assertion", left);
  const ownedRef = own32(ref, "the expected Ref");
  const ownedPin = own32(pin, "the expected pin");
  return admit(ownedBytes, ownedRef, ownedPin);
}

function comparePaths(a: readonly bigint[], b: readonly bigint[]): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i += 1) {
    const x = a[i]!;
    const y = b[i]!;
    if (x !== y) return x < y ? -1 : 1;
  }
  return a.length - b.length;
}

function sortChoices(choices: Choice[]): { readonly sorted: Choice[]; readonly duplicate: boolean } {
  let from = choices.slice();
  let to: Choice[] = new Array<Choice>(from.length);
  let duplicate = false;
  for (let width = 1; width < from.length; width *= 2) {
    for (let lo = 0; lo < from.length; lo += 2 * width) {
      const mid = Math.min(lo + width, from.length);
      const hi = Math.min(lo + 2 * width, from.length);
      let i = lo;
      let j = mid;
      let k = lo;
      while (i < mid && j < hi) {
        const order = comparePaths(from[i]!.path, from[j]!.path);
        if (order === 0) duplicate = true;
        to[k++] = order <= 0 ? from[i++]! : from[j++]!;
      }
      while (i < mid) to[k++] = from[i++]!;
      while (j < hi) to[k++] = from[j++]!;
    }
    [from, to] = [to, from];
  }
  return { sorted: from, duplicate };
}

const ROOT_SITE: Site = Object.freeze([]);

const issued = new WeakSet<object>();

/** Builds, deeply freezes and registers one refusal as a selection returns it. */
function refused(reason: SelectionRefusal["reason"], site: Site): SelectionRefusal {
  for (const step of site) Object.freeze(step);
  const refusal: SelectionRefusal = Object.freeze({ ok: false, reason, site: Object.freeze(site) });
  issued.add(refusal);
  return refusal;
}

export function isSelectionRefusal(x: unknown): x is SelectionRefusal {
  return typeof x === "object" && x !== null && issued.has(x);
}

export function selectPublicationsWith(
  rootPin: unknown, lookup: unknown, choices: unknown, requested: PublicationLimits,
): SelectResult {
  const limits = loweredPublication(requested);
  if (typeof lookup !== "function") throw new TypeError("the table is a lookup function");
  const root = own32(rootPin, "the root pin");
  const list = hostList(choices, "the choices");
  const left: Allowance = { choices: limits.choices, ordinals: limits.ordinals, octets: limits.octets };
  if (list.n > left.choices) throw new ExecutionLimit("a selection exceeds the choice ceiling");
  const owned: Choice[] = [];
  for (let i = 0; i < list.n; i += 1) {
    owned.push(ownChoice(list.get(i), left, limits));
  }
  const { sorted, duplicate } = sortChoices(owned);
  if (duplicate) throw new TypeError("two choices name the same import path");

  // Admission in path order. The first refusal decides, before any program lookup.
  const publications: Publication[] = [];
  for (const choice of sorted) {
    const a = admit(choice.bytes, choice.ref, choice.pin);
    if (!a.ok) return a;
    publications.push(a.publication);
  }

  const resolved = resolveProgramWith(root, lookup, PROGRAM_LIMITS);
  if (!resolved.ok) {
    return resolved.reason === "invalid-encoding" ? Object.freeze(resolved) : refused(resolved.reason, resolved.site);
  }
  const graph = resolved.graph;

  // Each selected path in the same order, from the root body over declared import edges.
  const links: LinkState[] = [];
  for (let k = 0; k < sorted.length; k += 1) {
    const choice = sorted[k]!;
    let body = 0;
    for (const ordinal of choice.path) {
      const imports = programImportCount(graphProgram(graph, body));
      if (ordinal >= BigInt(imports)) return refused("invalid-binding", ROOT_SITE);
      body = graphImport(graph, body, Number(ordinal));
    }
    if (!equal(programPin(graphProgram(graph, body)), choice.pin)) return refused("invalid-binding", ROOT_SITE);
    links.push(Object.freeze({ path: choice.path, publication: publications[k]!, body }));
  }
  const arrivals: number[][] = Array.from({ length: graphPrograms(graph) }, () => []);
  for (let k = 0; k < links.length; k += 1) arrivals[links[k]!.body]!.push(k);
  return Object.freeze({
    ok: true,
    selection: constructSelection(Object.freeze({
      graph, links: Object.freeze(links), arrivals: Object.freeze(arrivals.map((a) => Object.freeze(a))),
    })),
  });
}
