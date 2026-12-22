// Publication admission and selected import paths (spec/alg2/11-program-bytes.md §§5–6 and
// 13-invocations.md §§1 and 4) under the local policy of docs/alg2/4-6-publications.md.
// ../publication.ts holds the public exports. The sealed states, their constructors and the
// limits a test lowers never leave this module.
//
// A Publication is one assertion admitted against an expected Ref and an expected program pin.
// A Selection is a resolved program graph with one link per selected publication in path order.
// Neither establishes a signer, authorization, invocation or run.

import { isSharedArrayBuffer, isUint8Array } from "node:util/types";
import { decodeAssertion, sha256, type DecodeRefusal } from "../assertion.ts";
import { equal, ExecutionLimit, Work } from "../restricted.ts";
import {
  graphImport, graphProgram, graphPrograms, PROGRAM_LIMITS, programImportCount, programPin, resolveProgramWith,
  type ProgramGraph, type ResolveProgramResult, type Site,
} from "./program.ts";
import { ProgramWork } from "./program-work.ts";
import { requireExportKey } from "./export.ts";

// ---------------------------------------------------------------------------------------------
// Limits

/** The private ceilings of one call, inclusive. They bound work here and add no wire rule. */
export interface PublicationLimits {
  /** Choices of one selection. */
  readonly choices: number;
  /** Import ordinals across every path of one selection. */
  readonly ordinals: number;
  /** Bits of one import ordinal. */
  readonly ordinalBits: number;
  /** Assertion octets of one call, counting repeats. */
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
  if (typeof limits !== "object" || limits === null) throw new TypeError("limits must be an object");
  const out: Record<string, number> = {};
  for (const k of Object.keys(PUBLICATION_LIMITS) as (keyof PublicationLimits)[]) {
    const n: unknown = (limits as Record<string, unknown>)[k];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > PUBLICATION_LIMITS[k]) {
      throw new TypeError("a private limit can only be lowered");
    }
    out[k] = n;
  }
  return Object.freeze(out as unknown as PublicationLimits);
}

// ---------------------------------------------------------------------------------------------
// Work

function counters() {
  return {
    admissionCalls: 0, selectionCalls: 0,
    snapshots: 0, copiedOctets: 0,
    choices: 0, ordinals: 0, pathComparisons: 0, ordinalPairs: 0,
    admissions: 0, admitted: 0,
    assertionBodies: 0, assertionFramedOctets: 0, assertionHashes: 0, assertionHashedOctets: 0, assertionCopiedOctets: 0,
    fractionUnits: 0,
    pointerVisits: 0, contentsHashes: 0, contentsHashedOctets: 0,
    resolutions: 0, resolutionRefusals: 0, lookups: 0, views: 0, suppliedOctets: 0, framedBodies: 0, bodiesChecked: 0,
    importEdges: 0, graphBodies: 0, programSyntax: 0, programDeclarations: 0,
    programHashes: 0, programHashedOctets: 0, programFramedOctets: 0, programCopiedOctets: 0, programFractions: 0,
    pathSteps: 0, destinationChecks: 0, links: 0,
  };
}
type Counters = ReturnType<typeof counters>;
let countsOf: (meter: unknown) => Counters;

/**
 * Counts of admitting publications and selecting import paths. It only accumulates. Each body
 * gets its own Work, hence a fresh fraction budget, and each resolution its own ProgramWork; their
 * counts are added here when that step ends, even at a refusal, a limit or a host exception.
 * Allowances belong to one call and never live here. Nothing a caller reads changes a check.
 */
export class PublicationWork {
  readonly #counts = counters();

  static {
    countsOf = (meter) => {
      if (typeof meter !== "object" || meter === null || !(#counts in meter)) throw new TypeError("the meter must be a PublicationWork");
      return (meter as PublicationWork).#counts;
    };
  }

  /** Entries begun after the meter (and lookup) passed: admitPublication and selectPublications. */
  get admissionCalls() { return this.#counts.admissionCalls; }
  get selectionCalls() { return this.#counts.selectionCalls; }
  /** Owned byte snapshots (root pin, each Ref, pin and assertion) and the octets copied into them. */
  get snapshots() { return this.#counts.snapshots; }
  get copiedOctets() { return this.#counts.copiedOctets; }
  /** Choices and import ordinals snapshotted. */
  get choices() { return this.#counts.choices; }
  get ordinals() { return this.#counts.ordinals; }
  /** Path comparisons made while sorting, and ordinal pairs examined inside them. */
  get pathComparisons() { return this.#counts.pathComparisons; }
  get ordinalPairs() { return this.#counts.ordinalPairs; }
  /** Admissions attempted, and those that gave a publication. */
  get admissions() { return this.#counts.admissions; }
  get admitted() { return this.#counts.admitted; }
  /** Assertion reader work: bodies decoded, octets framed, Ref hashes and their octets, copies
   * made by the reader, and fraction units. */
  get assertionBodies() { return this.#counts.assertionBodies; }
  get assertionFramedOctets() { return this.#counts.assertionFramedOctets; }
  get assertionHashes() { return this.#counts.assertionHashes; }
  get assertionHashedOctets() { return this.#counts.assertionHashedOctets; }
  get assertionCopiedOctets() { return this.#counts.assertionCopiedOctets; }
  get fractionUnits() { return this.#counts.fractionUnits; }
  /** Pointers inspected for the program role. */
  get pointerVisits() { return this.#counts.pointerVisits; }
  /** Contents hashes and their octets. A zero-length hash counts one hash of zero octets. */
  get contentsHashes() { return this.#counts.contentsHashes; }
  get contentsHashedOctets() { return this.#counts.contentsHashedOctets; }
  /** Resolver work (3.41), from one fresh ProgramWork per resolution. */
  get resolutions() { return this.#counts.resolutions; }
  get resolutionRefusals() { return this.#counts.resolutionRefusals; }
  get lookups() { return this.#counts.lookups; }
  get views() { return this.#counts.views; }
  get suppliedOctets() { return this.#counts.suppliedOctets; }
  get framedBodies() { return this.#counts.framedBodies; }
  get bodiesChecked() { return this.#counts.bodiesChecked; }
  get importEdges() { return this.#counts.importEdges; }
  get graphBodies() { return this.#counts.graphBodies; }
  get programSyntax() { return this.#counts.programSyntax; }
  get programDeclarations() { return this.#counts.programDeclarations; }
  get programHashes() { return this.#counts.programHashes; }
  get programHashedOctets() { return this.#counts.programHashedOctets; }
  get programFramedOctets() { return this.#counts.programFramedOctets; }
  get programCopiedOctets() { return this.#counts.programCopiedOctets; }
  get programFractions() { return this.#counts.programFractions; }
  /** Path steps attempted (a missing edge counts one), destination pins checked and links sealed. */
  get pathSteps() { return this.#counts.pathSteps; }
  get destinationChecks() { return this.#counts.destinationChecks; }
  get links() { return this.#counts.links; }

  toJSON() {
    return { ...this.#counts };
  }
}

// ---------------------------------------------------------------------------------------------
// The sealed publication and selection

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
  /** The owned snapshot of the assertion, never handed out. */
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

/**
 * One admitted publication (11 §5): exact assertion bytes, Ref, claimed author, designated
 * pointer position, contents and program pin. It establishes no signer or authorization. Immutable.
 */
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

/**
 * One checked selection: the resolved graph and one link per selected publication in path order,
 * each with its exact import path, admitted publication and destination body. Immutable.
 */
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
function position(i: unknown, length: number): number {
  if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i >= length) throw new RangeError("a position is within the sequence");
  return i;
}
const copy = (b: Uint8Array) => new Uint8Array(b);

/** Whether x is a genuine publication. Reads no caller-defined property. */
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

/**
 * The resolved graph and the links of a genuine selection, for the authorized root of
 * ./root.ts (docs/alg2/4-7-root.md): each link's frozen import path and its admitted Ref, in path
 * order. Share only frozen paths and the sealed graph. Copy every Ref.
 */
export function selectionChoices(x: unknown): { readonly graph: ProgramGraph; readonly links: readonly { readonly path: readonly bigint[]; readonly ref: Uint8Array }[] } {
  const s = selectionOf(x);
  return { graph: s.graph, links: s.links.map((l) => ({ path: l.path, ref: publicationRef(l.publication) })) };
}

/**
 * The resolved graph of a genuine selection and the exact owned assertion bytes of each link's
 * publication in link order, a body shared by several links appearing once per link: borrowed,
 * never copied, for the Replay sender of ./export.ts alone, which holds the key (TypeError
 * otherwise). A forged selection throws TypeError.
 */
export function selectionBorrowed(key: unknown, x: unknown): { readonly graph: ProgramGraph; readonly bodies: Iterable<Uint8Array> } {
  requireExportKey(key);
  const { graph, links } = selectionOf(x);
  function* publications() {
    for (const link of links) yield publicationOf(link.publication).bytes;
  }
  return { graph, bodies: publications() };
}

/** Whether x is a genuine selection. Reads no caller-defined property. */
export function isSelection(x: unknown): x is Selection { return openSelection(x) !== null; }
/** The resolved graph, a shared sealed handle. Inspect its programs with ../program.ts. */
export function selectionGraph(s: Selection): ProgramGraph { return selectionOf(s).graph; }
/** The number of links, one per choice. */
export function selectionLinks(s: Selection): number { return selectionOf(s).links.length; }
/** A fresh copy of the exact import path of link i. */
export function selectionPath(s: Selection, i: number): bigint[] {
  const ls = selectionOf(s).links;
  return [...ls[position(i, ls.length)]!.path];
}
/** The admitted publication of link i, a shared sealed handle. */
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

// ---------------------------------------------------------------------------------------------
// Host inputs

/** The true extent of a Uint8Array or Buffer, read through the intrinsic accessors. */
function extent(x: unknown, what: string): { buffer: ArrayBufferLike; offset: number; length: number } {
  if (!isUint8Array(x)) throw new TypeError(`${what} must be a Uint8Array`);
  const buffer: ArrayBufferLike = Reflect.get(Uint8Array.prototype, "buffer", x);
  if (!isSharedArrayBuffer(buffer) && Reflect.get(ArrayBuffer.prototype, "detached", buffer) === true) throw new TypeError(`${what} is detached`);
  const offset: number = Reflect.get(Uint8Array.prototype, "byteOffset", x);
  const length: number = Reflect.get(Uint8Array.prototype, "length", x);
  return { buffer, offset, length };
}

/** Copies a view of a checked extent at once. */
function own(e: { buffer: ArrayBufferLike; offset: number; length: number }, c: Counters): Uint8Array {
  const out = new Uint8Array(new Uint8Array(e.buffer, e.offset, e.length));
  c.snapshots++;
  c.copiedOctets += out.length;
  return out;
}

/** A 32-octet Ref or pin, owned. */
function own32(x: unknown, what: string, c: Counters): Uint8Array {
  const e = extent(x, what);
  if (e.length !== 32) throw new TypeError(`${what} has exactly 32 octets`);
  return own(e, c);
}

/** A dense host list: its length read once, each own entry read once. */
function hostList(x: unknown, what: string): { readonly n: number; readonly get: (i: number) => unknown } {
  if (!Array.isArray(x)) throw new TypeError(`${what} must be an array`);
  const n: unknown = x.length;
  if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 0xffff_ffff) throw new TypeError(`${what} has an invalid length`);
  return {
    n,
    get(i: number) {
      // A proxy can remove the entry after reporting it. A second lookup could fall
      // through to an inherited value. Take the value or getter from the same descriptor.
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

/** An assertion snapshot: the extent against the remaining octets before copying. */
function ownAssertion(x: unknown, what: string, left: Allowance, c: Counters): Uint8Array {
  const e = extent(x, what);
  if (e.length > left.octets) throw new ExecutionLimit("the assertions of one call exceed the octet ceiling");
  left.octets -= e.length;
  return own(e, c);
}

/** One choice [path, ref, pin, bytes], each field owned before the next is read. */
function ownChoice(x: unknown, left: Allowance, limits: PublicationLimits, c: Counters): Choice {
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
    c.ordinals++;
    path.push(o);
  }
  Object.freeze(path);
  const ref = own32(fields.get(1), "an expected Ref", c);
  const pin = own32(fields.get(2), "an expected pin", c);
  const bytes = ownAssertion(fields.get(3), "an assertion", left, c);
  return { path, ref, pin, bytes };
}

// ---------------------------------------------------------------------------------------------
// Admission (11 §5)

const DESIGNATED_ROLE = "rhizomatic.program";
const DESIGNATED_MEDIA = "application/cbor";
const INVALID_PUBLICATION = Object.freeze({ ok: false, reason: "invalid-publication" } as const);

/** Admits owned bytes against an owned Ref and pin. The assertion's Work is fresh. */
function admit(bytes: Uint8Array, ref: Uint8Array, pin: Uint8Array, c: Counters): AdmitResult {
  c.admissions++;
  const work = new Work();
  try {
    const decoded = decodeAssertion(bytes, ref, work);
    if (!decoded.ok) return Object.freeze({ ok: false, reason: decoded.reason });
    const pointers = decoded.body.pointers;
    let found = -1;
    let count = 0;
    for (let i = 0; i < pointers.length; i += 1) {
      c.pointerVisits++;
      if (pointers[i]!.role === DESIGNATED_ROLE) {
        count++;
        if (found < 0) found = i;
      }
    }
    if (count !== 1) return INVALID_PUBLICATION;
    const p = pointers[found]!;
    if (p.context !== null || p.target.kind !== "bytes" || p.target.media !== DESIGNATED_MEDIA) return INVALID_PUBLICATION;
    const contents = p.target.contents;
    c.contentsHashes++;
    c.contentsHashedOctets += contents.length;
    const digest = sha256(contents);
    if (!equal(digest, pin)) return INVALID_PUBLICATION;
    c.admitted++;
    return Object.freeze({
      ok: true,
      publication: constructPublication(Object.freeze({
        bytes, ref: decoded.ref, author: decoded.body.author, pointer: found, contents, pin,
      })),
    });
  } finally {
    const w = work.toJSON();
    c.assertionBodies += w.bodies;
    c.assertionFramedOctets += w.framed;
    c.assertionHashes += Work.hashCount(work);
    c.assertionHashedOctets += w.hashed;
    c.assertionCopiedOctets += w.copied;
    c.fractionUnits += w.fractions;
  }
}

/**
 * Admits one assertion given its bytes, expected Ref and expected program pin (11 §5). Host
 * arguments first (TypeError), each owned before the next is read; the assertion's extent is
 * checked against the octet ceiling before it is copied (ExecutionLimit).
 */
export function admitPublicationWith(bytes: unknown, ref: unknown, pin: unknown, meter: unknown, requested: PublicationLimits): AdmitResult {
  const c = countsOf(meter);
  const limits = requested === PUBLICATION_LIMITS ? requested : loweredPublication(requested);
  c.admissionCalls++;
  const left: Allowance = { choices: 0, ordinals: 0, octets: limits.octets };
  const ownedBytes = ownAssertion(bytes, "the assertion", left, c);
  const ownedRef = own32(ref, "the expected Ref", c);
  const ownedPin = own32(pin, "the expected pin", c);
  return admit(ownedBytes, ownedRef, ownedPin, c);
}

// ---------------------------------------------------------------------------------------------
// Ordering

/**
 * Lexicographic order of mathematical ordinals, proper prefix first. Each call examines at most
 * one ordinal pair beyond the common prefix, so its cost is charged to the entry taken.
 */
function comparePaths(a: readonly bigint[], b: readonly bigint[], c: Counters): number {
  c.pathComparisons++;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i += 1) {
    c.ordinalPairs++;
    const x = a[i]!;
    const y = b[i]!;
    if (x !== y) return x < y ? -1 : 1;
  }
  return a.length - b.length;
}

/**
 * Bottom-up merge sort in balanced rounds: ceil(log2 N) rounds, each taking every entry once.
 * Returns the sorted choices and whether two paths were equal.
 */
function sortChoices(choices: Choice[], c: Counters): { readonly sorted: Choice[]; readonly duplicate: boolean } {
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
        const order = comparePaths(from[i]!.path, from[j]!.path, c);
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

// ---------------------------------------------------------------------------------------------
// Selection (13 §§1 and 4)

const ROOT_SITE: Site = Object.freeze([]);

/**
 * The refusals with a site that a selection has returned (docs/alg2/4-32-selection-refusals.md). An
 * entry is weak and holds only the frozen refusal, so it keeps no graph or caller input and goes
 * with the refusal. Nothing outside this module can add to it.
 */
const issued = new WeakSet<object>();

/** Builds, deeply freezes and registers one refusal as a selection returns it. */
function refused(reason: SelectionRefusal["reason"], site: Site): SelectionRefusal {
  for (const step of site) Object.freeze(step);
  const refusal: SelectionRefusal = Object.freeze({ ok: false, reason, site: Object.freeze(site) });
  issued.add(refusal);
  return refusal;
}

/**
 * Whether x is the very refusal with a site that a selection returned. It decides by identity and
 * reads no property of x: a copy, a proxy, an inheriting object or another check's failure is not one.
 */
export function isSelectionRefusal(x: unknown): x is SelectionRefusal {
  return typeof x === "object" && x !== null && issued.has(x);
}

/**
 * Resolves a root pin against a supplied lookup and the caller's selected publications. In order:
 * the meter and the lookup function (TypeError); the root pin and the choices in host order, each
 * field owned before the next is read, counts and extents checked against the remaining
 * allowances before reading or copying (ExecutionLimit), misuse a TypeError; the sort by path and
 * duplicate paths (TypeError); admission of each choice in path order, the first refusal deciding;
 * the 3.41 resolver unchanged; then each path from body 0 over declared import edges, the first
 * missing edge or unequal destination pin refusing invalid-binding at the root.
 */
export function selectPublicationsWith(
  rootPin: unknown, lookup: unknown, choices: unknown, meter: unknown, requested: PublicationLimits,
): SelectResult {
  const c = countsOf(meter);
  const limits = requested === PUBLICATION_LIMITS ? requested : loweredPublication(requested);
  if (typeof lookup !== "function") throw new TypeError("the table is a lookup function");
  c.selectionCalls++;
  const root = own32(rootPin, "the root pin", c);
  const list = hostList(choices, "the choices");
  const left: Allowance = { choices: limits.choices, ordinals: limits.ordinals, octets: limits.octets };
  if (list.n > left.choices) throw new ExecutionLimit("a selection exceeds the choice ceiling");
  const owned: Choice[] = [];
  for (let i = 0; i < list.n; i += 1) {
    owned.push(ownChoice(list.get(i), left, limits, c));
    c.choices++;
  }
  const { sorted, duplicate } = sortChoices(owned, c);
  if (duplicate) throw new TypeError("two choices name the same import path");

  // Admission in path order. The first refusal decides, before any program lookup.
  const publications: Publication[] = [];
  for (const choice of sorted) {
    const a = admit(choice.bytes, choice.ref, choice.pin, c);
    if (!a.ok) return a;
    publications.push(a.publication);
  }

  // The resolver of 3.41, unchanged, with its own fresh allowances.
  const pw = new ProgramWork();
  let resolved: ResolveProgramResult;
  try {
    resolved = resolveProgramWith(root, lookup, pw, PROGRAM_LIMITS);
  } finally {
    const w = pw.work.toJSON();
    c.resolutions += pw.resolutions;
    c.resolutionRefusals += pw.resolutionRefusals;
    c.lookups += pw.lookups;
    c.views += pw.views;
    c.suppliedOctets += pw.suppliedOctets;
    c.framedBodies += pw.framedBodies;
    c.bodiesChecked += pw.bodiesChecked;
    c.importEdges += pw.importEdges;
    c.graphBodies += pw.graphBodies;
    c.programSyntax += pw.syntax;
    c.programDeclarations += pw.declarations;
    c.programHashes += Work.hashCount(pw.work);
    c.programHashedOctets += w.hashed;
    c.programFramedOctets += w.framed;
    c.programCopiedOctets += w.copied;
    c.programFractions += w.fractions;
  }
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
      c.pathSteps++;
      const imports = programImportCount(graphProgram(graph, body));
      if (ordinal >= BigInt(imports)) return refused("invalid-binding", ROOT_SITE);
      body = graphImport(graph, body, Number(ordinal));
    }
    c.destinationChecks++;
    if (!equal(programPin(graphProgram(graph, body)), choice.pin)) return refused("invalid-binding", ROOT_SITE);
    links.push(Object.freeze({ path: choice.path, publication: publications[k]!, body }));
  }
  const arrivals: number[][] = Array.from({ length: graphPrograms(graph) }, () => []);
  for (let k = 0; k < links.length; k += 1) arrivals[links[k]!.body]!.push(k);
  c.links += links.length;
  return Object.freeze({
    ok: true,
    selection: constructSelection(Object.freeze({
      graph, links: Object.freeze(links), arrivals: Object.freeze(arrivals.map((a) => Object.freeze(a))),
    })),
  });
}
