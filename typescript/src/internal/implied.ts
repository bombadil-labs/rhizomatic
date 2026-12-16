// The implied-row test of spec/alg2/04-coverage.md §4 ("Consistency and refusal") over the
// individually valid strict responses of one passed 3.20 comparison, under the local policy of
// docs/alg2/3-21-implied.md. Only ./decisions.ts calls it, with the private states of sealed
// IndividualResponse handles. It returns a bare decision and never produces a handle.
//
// For one strict position let S be its checked set of rows and I the set of rows implied at its
// exact key by every witness of every strict answer in its scope: each body supporting a row and
// each verified proof of a Proof row. Every row of S passed 3.19 against its own supporting body
// and proof, which are witnesses of the same scope, so S ⊆ I. Both are finite, so S = I exactly
// when |S| = |I|. The test therefore counts I and never builds it.
//
// Scope: equal canonical request prefixes through the effective time (source, revision,
// boundary, exact cutoff array, time mode and effective time, generation and profile). Equal
// scopes share one view under 04 §4: one window for time and one authorized inventory, so every
// witness of the scope is admitted for every question in it. A component name, an alias or a
// trust choice never separates two scopes, and different cutoffs always do.
//
// No body or value is decoded or validated again, no fraction is reduced, nothing is hashed or
// verified and nothing is looked up. The test reads already checked fields of the decoded bodies
// that 3.19 kept for supporting bodies, the Refs and proof octets it kept per row, and the checked
// requests.

import type { Target } from "../assertion.ts";
import { inspectRequest, requestScope, RequestWork, type Request } from "../request.ts";
import { inspectValue, type ValueInput } from "../value.ts";
import type { KeptBody, State } from "./response.ts";

/**
 * Counts for the implied-row test, accumulated across calls. Only the test writes them. A reused
 * meter keeps its counts; no decision reads them.
 */
export class ImpliedWork {
  #checks = 0;
  #positions = 0;
  #scopes = 0;
  #questions = 0;
  #uses = 0;
  #bodies = 0;
  #proofRows = 0;
  #proofs = 0;
  #visits = 0;
  #lookups = 0;
  #increments = 0;
  #keyOctets = 0;

  /** Calls of the test. */
  get checks() { return this.#checks; }
  /** Strict positions examined, repeated questions included. */
  get positions() { return this.#positions; }
  /** Distinct scopes among the strict positions of each call. */
  get scopes() { return this.#scopes; }
  /** Distinct questions within each scope. */
  get questions() { return this.#questions; }
  /** Supporting body uses: one per distinct supporting body of each strict response. */
  get uses() { return this.#uses; }
  /** Distinct supporting bodies per scope, by Ref. */
  get bodies() { return this.#bodies; }
  /** Proof rows read across strict responses. */
  get proofRows() { return this.#proofRows; }
  /** Distinct verified proofs per scope, by Ref and exact proof octets. */
  get proofs() { return this.#proofs; }
  /** Pointer positions visited: each distinct body at most once per scope, only when asked. */
  get visits() { return this.#visits; }
  /** Pointer-derived key lookups among the demanded incoming and location keys. */
  get lookups() { return this.#lookups; }
  /** Matches: one per matching position per distinct question. */
  get increments() { return this.#increments; }
  /** Characters of scope and question strings taken from the checked requests. */
  get keyOctets() { return this.#keyOctets; }

  toJSON() {
    return {
      checks: this.#checks,
      positions: this.#positions,
      scopes: this.#scopes,
      questions: this.#questions,
      uses: this.#uses,
      bodies: this.#bodies,
      proofRows: this.#proofRows,
      proofs: this.#proofs,
      visits: this.#visits,
      lookups: this.#lookups,
      increments: this.#increments,
      keyOctets: this.#keyOctets,
    };
  }

  // Private fields throughout: a caller can shadow the public getters.
  static check(m: ImpliedWork): void { m.#checks++; }
  static position(m: ImpliedWork, keyOctets: number): void { m.#positions++; m.#keyOctets += keyOctets; }
  static scope(m: ImpliedWork): void { m.#scopes++; }
  static question(m: ImpliedWork): void { m.#questions++; }
  static use(m: ImpliedWork): void { m.#uses++; }
  static body(m: ImpliedWork): void { m.#bodies++; }
  static proofRow(m: ImpliedWork): void { m.#proofRows++; }
  static proof(m: ImpliedWork): void { m.#proofs++; }
  static visit(m: ImpliedWork): void { m.#visits++; }
  static lookup(m: ImpliedWork): void { m.#lookups++; }
  static increment(m: ImpliedWork): void { m.#increments++; }
  static brand(m: ImpliedWork): ImpliedWork { m.#checks; return m; }
}

// ---------------------------------------------------------------------------------------------
// Exact private keys. Every field carries its kind or its length, so two keys are equal exactly
// when the typed values are: no delimiter collision, no normalization and no lossy number.
// Integers are written in hexadecimal (linear in their width), octets as Latin-1 characters and
// Text as the exact decoded string, U+FEFF included. Strings are compared by code unit, which is
// a total order; nothing relies on hashing them.

const latin1 = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.length).toString("latin1");
const field = (s: string) => `${s.length}:${s}`;
const hexInt = (z: bigint) => field(z.toString(16));

/** The tagged Target, including the External version and the Bytes media. */
function targetKey(t: Target): string {
  switch (t.kind) {
    case "bool": return t.value ? "0t" : "0f";
    case "number": return `1${hexInt(t.numerator)}${hexInt(t.denominator)}`;
    case "text": return `2${field(t.value)}`;
    case "bytes": return `3${field(t.media)}${field(latin1(t.contents))}`;
    case "time": return `4${hexInt(t.microseconds)}`;
    case "entity": return `5${field(latin1(t.name))}`;
    case "ref": return `6${field(latin1(t.address))}`;
    case "key": return `7${field(latin1(t.key))}`;
    case "external": return `8${field(t.scheme)}${field(t.locator)}${field(t.version)}`;
    case "occurrence": return `9${field(latin1(t.address))}${hexInt(t.position)}`;
  }
}
/** An Option(Text) context: explicit None and Some stay distinct from an omitted constraint. */
const contextKey = (context: string | null) => (context === null ? "n" : `s${field(context)}`);

// The four incoming key forms and the location form. The shape letter keeps them apart.
const forTarget = (tk: string) => `T${tk}`;
const forRole = (role: string, tk: string) => `R${field(role)}${tk}`;
const forContext = (context: string, tk: string) => `C${context}${tk}`;
const forBoth = (role: string, context: string, tk: string) => `B${field(role)}${context}${tk}`;
const forLocation = (scheme: string, locator: string) => `L${field(scheme)}${field(locator)}`;

/** Ascending order of strings by code unit, without locale. */
const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** A sorted table of distinct demanded keys; each lookup is a binary search, never a hash. */
class Keys {
  readonly #keys: string[];
  readonly #values: number[];
  constructor(entries: [string, number][]) {
    entries.sort((x, y) => order(x[0], y[0]));
    this.#keys = entries.map((e) => e[0]);
    this.#values = entries.map((e) => e[1]);
  }
  get size() { return this.#keys.length; }
  find(key: string): number {
    let lo = 0;
    let hi = this.#keys.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      const c = order(this.#keys[mid]!, key);
      if (c === 0) return this.#values[mid]!;
      if (c < 0) lo = mid + 1;
      else hi = mid;
    }
    return -1;
  }
}

// ---------------------------------------------------------------------------------------------
// Questions

type Fields = readonly (readonly [string, ValueInput])[];
const named = (r: Fields, name: string): ValueInput | undefined => {
  for (const [n, v] of r) if (n === name) return v;
  return undefined;
};
const textOf = (x: ValueInput) => (x as { readonly value: string }).value;
const bytesOf = (x: ValueInput, k: "address" | "key") => (x as unknown as Record<string, Uint8Array>)[k]!;

/** One distinct question of a scope and the size of its implied set. */
interface Question {
  readonly index: string;
  /** The Ref or author Key of a body, pointers, proof or author question, as Latin-1; else "". */
  readonly at: string;
  implied: number;
}

/** One strict position: its question within the scope and its checked state. */
interface Use {
  readonly scope: string;
  readonly question: string;
  readonly state: State;
}

/** One position of a passed comparison: its checked q, and for strict its checked state. */
export interface Answer {
  readonly request: Request;
  /** null for a probe: it supplies no rows and no witnesses and is never an empty answer. */
  readonly state: State | null;
}

/**
 * Whether every strict answer of the comparison holds every row implied in its scope. Positions
 * come in input order. A shortfall at any position is an omission. An excess cannot occur
 * (S ⊆ I) and would be an internal error.
 */
export function implied(answers: readonly Answer[], meter: ImpliedWork): boolean {
  const m = ImpliedWork.brand(meter);
  ImpliedWork.check(m);
  const scratch = new RequestWork(); // charges only its own Work, never the comparison's

  const uses: Use[] = [];
  for (const { request, state } of answers) {
    if (state === null) continue; // a probe: no rows, no witnesses, no question to answer here
    const { scope, question } = requestScope(request, scratch);
    ImpliedWork.position(m, scope.length + question.length);
    uses.push({ scope, question, state });
  }
  // Group by scope, then by question: n log n string comparisons, each until the first difference.
  uses.sort((x, y) => order(x.scope, y.scope) || order(x.question, y.question));

  for (let start = 0; start < uses.length;) {
    let end = start + 1;
    while (end < uses.length && uses[end]!.scope === uses[start]!.scope) end += 1;
    if (!scope(uses.slice(start, end), m)) return false;
    start = end;
  }
  return true;
}

/** The test within one scope. Its uses are sorted by question. */
function scope(uses: readonly Use[], m: ImpliedWork): boolean {
  ImpliedWork.scope(m);

  // Distinct questions, each read once from its checked request.
  const questions: Question[] = [];
  const of: number[] = []; // the question of each use
  const incoming: [string, number][] = [];
  const shapes = { target: false, role: false, context: false, both: false, location: false };
  let authors = false;
  for (let i = 0; i < uses.length; i += 1) {
    if (i > 0 && uses[i]!.question === uses[i - 1]!.question) {
      of.push(questions.length - 1);
      continue;
    }
    ImpliedWork.question(m);
    const q = inspectRequest(uses[i]!.state.request);
    const key = inspectValue(q.key).value as unknown as Fields;
    const id = questions.length;
    let at = "";
    switch (q.index) {
      case "body":
      case "pointers":
      case "proof":
        at = latin1(bytesOf(named(key, "ref")!, "address"));
        break;
      case "author":
        at = latin1(bytesOf(named(key, "author")!, "key"));
        authors = true;
        break;
      case "all":
        break;
      case "incoming": {
        const tk = targetKey(named(key, "target") as unknown as Target);
        const role = named(key, "role");
        const context = named(key, "context") as { readonly kind: "none" } | { readonly kind: "some"; readonly value: ValueInput } | undefined;
        const ck = context === undefined ? null : contextKey(context.kind === "none" ? null : textOf(context.value));
        if (role === undefined && ck === null) { shapes.target = true; incoming.push([forTarget(tk), id]); }
        else if (ck === null) { shapes.role = true; incoming.push([forRole(textOf(role!), tk), id]); }
        else if (role === undefined) { shapes.context = true; incoming.push([forContext(ck, tk), id]); }
        else { shapes.both = true; incoming.push([forBoth(textOf(role), ck, tk), id]); }
        break;
      }
      case "location":
        shapes.location = true;
        incoming.push([forLocation(textOf(named(key, "scheme")!), textOf(named(key, "locator")!)), id]);
        break;
    }
    questions.push({ index: q.index, at, implied: 0 });
    of.push(id);
  }

  // Witnesses: each distinct supporting body by Ref, each distinct verified proof by its Ref and
  // exact octets. Repeated copies count once. Nothing else enters: no probe, coverage body,
  // unused candidate or pointer target.
  const bodies = new Map<string, KeptBody>();
  const proofs = new Set<string>();
  const proofsAt = new Map<string, number>();
  for (const u of uses) {
    for (const b of u.state.bodies) {
      ImpliedWork.use(m);
      const r = latin1(b.ref);
      if (!bodies.has(r)) {
        ImpliedWork.body(m);
        bodies.set(r, b);
      }
    }
    for (const row of u.state.rows) {
      if (row.proof === null) continue;
      ImpliedWork.proofRow(m);
      const r = latin1(u.state.bodies[row.body]!.ref);
      const id = `${r}${latin1(row.proof)}`; // the Ref has a fixed width
      if (!proofs.has(id)) {
        ImpliedWork.proof(m);
        proofs.add(id);
        proofsAt.set(r, (proofsAt.get(r) ?? 0) + 1);
      }
    }
  }

  // Author counts, only for demanded authors.
  const byAuthor = new Map<string, number>();
  if (authors) {
    for (const q of questions) if (q.index === "author") byAuthor.set(q.at, 0);
    for (const b of bodies.values()) {
      const k = latin1(b.body.author);
      const n = byAuthor.get(k);
      if (n !== undefined) byAuthor.set(k, n + 1);
    }
  }

  for (const q of questions) {
    switch (q.index) {
      case "body": q.implied = bodies.has(q.at) ? 1 : 0; break;
      case "pointers": q.implied = bodies.get(q.at)?.body.pointers.length ?? 0; break;
      case "proof": q.implied = proofsAt.get(q.at) ?? 0; break;
      case "author": q.implied = byAuthor.get(q.at)!; break;
      case "all": q.implied = bodies.size; break;
      default: break; // incoming and location below
    }
  }

  // One walk of each distinct body's pointers, only when an incoming or location question was
  // asked here. Each position supplies at most four incoming keys and one location key, only in
  // the demanded forms, and each match adds one to one distinct question.
  if (incoming.length > 0) {
    const keys = new Keys(incoming);
    const find = (k: string) => {
      ImpliedWork.lookup(m);
      const id = keys.find(k);
      if (id >= 0) {
        ImpliedWork.increment(m);
        questions[id]!.implied += 1;
      }
    };
    const anyIncoming = shapes.target || shapes.role || shapes.context || shapes.both;
    for (const b of bodies.values()) {
      for (const p of b.body.pointers) {
        ImpliedWork.visit(m);
        if (anyIncoming) {
          const tk = targetKey(p.target);
          const ck = contextKey(p.context);
          if (shapes.target) find(forTarget(tk));
          if (shapes.role) find(forRole(p.role, tk));
          if (shapes.context) find(forContext(ck, tk));
          if (shapes.both) find(forBoth(p.role, ck, tk));
        }
        if (shapes.location && p.target.kind === "external") find(forLocation(p.target.scheme, p.target.locator));
      }
    }
  }

  // Every strict position, repeated questions included.
  for (let i = 0; i < uses.length; i += 1) {
    const rows = uses[i]!.state.rows.length;
    const want = questions[of[i]!]!.implied;
    if (rows > want) throw new Error("an individually valid response holds a row its own witnesses do not imply");
    if (rows < want) return false;
  }
  return true;
}
