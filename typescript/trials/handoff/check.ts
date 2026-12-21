// The consumer of 4.22 (docs/alg2/4-22-check-one.md): check One offline from supplied file bytes
// and reader T's independent choices. It uses only the public top-level modules of ../../src and
// Node built-ins: no internal module, test helper, signing, private key, direct CBOR handling or
// fixture offset. It never reads a file itself. The caller hands it the deliveries and the four
// small context inputs: T's observation table and the roster, roster proof and publication proof.
//
// In order:
// 1. T's inspection permission, then the exercise limits: at most four deliveries and 262,144 file
//    octets in all, inclusive, duplicates counted, before any intake.
// 2. Intake. Every delivery goes through inspectFile with one intake Work. A refused envelope ends
//    the check; a local stop propagates and leaves no partial result. Then one index by SHA-256 of
//    each member's original bytes: exact copies across deliveries combine, unequal candidates at
//    one address all stay, with no first or last winner, refused members included. The deliveries
//    are not read again after this point.
// 3. T's observation table, indexed once by (component name, exact q octets). A repeated question
//    is an ambiguous choice and ends the check.
// 4. The premises of chapter 21 §2 and of the publication, before anything from the delivery is
//    trusted: the roster at T's edition Ref by T's issuer, for exactly T's use and with exactly
//    T's expected members, then its proof; g from that roster; the publication at T's Ref admitted
//    for One's pin, then J's proof of it. A failed premise gives no verified claim and no fresh run.
// 5. The four items by digest from T's expected Replay digest: the Replay, the evaluation and Basis
//    it names and the root it names. The program closure through selectPublications, resolving
//    only T's two pins. No scan for a likely root and no program taken from a publication.
// 6. verifyReplay itself, with T's choices: K as sole issuer and J as observer at T's pins, the
//    coverage bodies by Ref, and each evaluation position answered from the Basis's own embedded
//    pair with the file candidates at each distinct row Ref. Its private result stays Boolean.
// 7. Only on success, and only with T's permission to disclose, the explanation of ./explain.ts.
// 8. Only with T's separate fresh grant, a new run of the same bound question on the same local
//    evidence through runReplay, with a new binding and decision walk (./fresh.ts).
//
// Steps 1–3 are admit, steps 4–8 checkAdmitted; checkOne is the two in order. The fork of 4.23
// (./fork.ts) admits a snapshot once and gives the same Admitted to One's check and to Two's run
// (./two.ts). Nothing in Admitted is specific to One.
//
// Work. CheckWork counts deliveries, file octets, members inspected and the intake Work's fraction
// units; index entries built, exact copies combined and the candidate comparisons made while
// building; questions indexed; and, separately for the check, the explanation and the fresh run,
// digest lookups, candidates visited by those lookups and question lookups. Outside the counters:
// the index Map with one hex key per distinct address, the member copies inspectFile returns, the
// question Map with one key per table row, the decoded context inputs and the witness's own
// meters and storage, documented in each public module.

import { createHash } from "node:crypto";
import { decodeAssertion } from "../../src/assertion.ts";
import { type BasisItem, basisRequest } from "../../src/basis.ts";
import type { StrictAnswer } from "../../src/acquire.ts";
import type { RosterEntry } from "../../src/coverage.ts";
import { ExecutionLimit, inspectFile, memberMeters, type MemberOutcome, Unimplemented, Work } from "../../src/file.ts";
import { type InvocationIdentity } from "../../src/invocation.ts";
import type { Decision } from "../../src/program.ts";
import { verifyProof } from "../../src/proof.ts";
import { admitPublication, selectionGraph, selectPublications } from "../../src/publication.ts";
import { evaluationInvocation, type ReplayItem, replayBasis, replayEvaluation } from "../../src/replay.ts";
import { verifyReplay, VerifyWork } from "../../src/reproduce.ts";
import { encodeRequest, type Request } from "../../src/request.ts";
import type { RootColumn } from "../../src/root.ts";
import { compareValues, decodeValue, encodeValue, inspectValue, makeValue, type Value, type ValueInput, type ValueType } from "../../src/value.ts";
import { type Choices, KEY_J } from "./choices.ts";
import { explain, type Explanation } from "./explain.ts";
import { runFresh, type Fresh } from "./fresh.ts";

export const LIMITS = Object.freeze({ files: 4, octets: 262_144, context: 65_536 });

// ---------------------------------------------------------------------------------------------
// Work

export class Lookups {
  digests = 0;
  candidates = 0;
  questions = 0;
}

/** The consumer's own work record. Construction first, then lookups by phase. */
export class CheckWork {
  deliveries = 0;
  fileOctets = 0;
  membersInspected = 0;
  fractionUnits = 0;
  indexEntries = 0;
  copiesCombined = 0;
  buildComparisons = 0;
  questionsIndexed = 0;
  answersIndexed = 0;
  proofsIndexed = 0;
  readonly check = new Lookups();
  readonly explain = new Lookups();
  readonly fresh = new Lookups();
}

// ---------------------------------------------------------------------------------------------
// The index

export const hexOf = (b: Uint8Array): string => Buffer.from(b.buffer, b.byteOffset, b.length).toString("hex");
export const sha256 = (b: Uint8Array): Uint8Array => new Uint8Array(createHash("sha256").update(b).digest());

/** Where a member arrived: the delivery and its position in that file. */
export interface Location {
  readonly delivery: number;
  readonly position: number;
}
export interface Candidate {
  /** The member's original bytes, refused or not. */
  readonly bytes: Uint8Array;
  readonly outcome: MemberOutcome;
  readonly at: Location[];
}

export const sameBytes = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && Buffer.compare(a, b) === 0;

/** Members by the digest of their original bytes. Built once; each lookup visits one address. */
export class Index {
  readonly #map = new Map<string, Candidate[]>();
  readonly #address: (bytes: Uint8Array) => Uint8Array;
  readonly #work: CheckWork;
  constructor(address: (bytes: Uint8Array) => Uint8Array, work: CheckWork) {
    this.#address = address;
    this.#work = work;
  }
  add(bytes: Uint8Array, outcome: MemberOutcome, at: Location): void {
    const key = hexOf(this.#address(bytes));
    let list = this.#map.get(key);
    if (list === undefined) {
      list = [];
      this.#map.set(key, list);
    }
    for (const c of list) {
      this.#work.buildComparisons += 1;
      if (sameBytes(c.bytes, bytes)) {
        c.at.push(at);
        this.#work.copiesCombined += 1;
        return;
      }
    }
    list.push({ bytes, outcome, at: [at] });
    this.#work.indexEntries += 1;
  }
  /** Every candidate at one address, unequal ones included, each counted as visited. */
  lookup(digest: Uint8Array, lookups: Lookups): readonly Candidate[] {
    lookups.digests += 1;
    const list = this.#map.get(hexOf(digest)) ?? [];
    lookups.candidates += list.length;
    return list;
  }
}

// ---------------------------------------------------------------------------------------------
// T's observation table

/** One accepted observation pin: the component's question and the Ref of J's observation. */
export class Questions {
  readonly #map = new Map<string, Uint8Array>();
  readonly octets: number;
  readonly rows: number;
  private constructor(map: Map<string, Uint8Array>, octets: number) {
    this.#map = map;
    this.octets = octets;
    this.rows = map.size;
  }
  /** Parses T's table: [name, q hex, observation Ref hex] rows. Null for a malformed or ambiguous table. */
  static parse(table: Uint8Array, names: readonly string[], work: CheckWork): Questions | null {
    let rows: unknown;
    try {
      rows = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(table));
    } catch {
      return null;
    }
    if (!Array.isArray(rows)) return null;
    const map = new Map<string, Uint8Array>();
    const hex = /^(?:[0-9a-f]{2})+$/;
    for (const row of rows) {
      if (!Array.isArray(row) || row.length !== 3) return null;
      const [name, q, ref] = row as unknown[];
      if (typeof name !== "string" || !names.includes(name) || typeof q !== "string" || !hex.test(q) || typeof ref !== "string" || !/^[0-9a-f]{64}$/.test(ref)) return null;
      const key = Questions.key(name, q);
      if (map.has(key)) return null; // a repeated question is an ambiguous choice
      map.set(key, new Uint8Array(Buffer.from(ref, "hex")));
      work.questionsIndexed += 1;
    }
    return new Questions(map, table.length);
  }
  static key(name: string, q: string): string {
    return `${name}\u0000${q}`;
  }
  /** T's observation pin for this component and exact question, or undefined. */
  pin(name: string, q: Request, lookups: Lookups): Uint8Array | undefined {
    lookups.questions += 1;
    return this.#map.get(Questions.key(name, hexOf(encodeRequest(q))));
  }
}

// ---------------------------------------------------------------------------------------------
// Values T builds from its own choices

const U_TYPE: ValueType = { kind: "record", fields: [["account", { kind: "text" }], ["lab", { kind: "entity" }], ["purpose", { kind: "text" }], ["scope", { kind: "entity" }]] };
const R_TYPE: ValueType = { kind: "record", fields: [["edition", { kind: "entity" }], ["members", { kind: "set", of: { kind: "key" } }], ["use", U_TYPE]] };
const G_TYPE: ValueType = { kind: "record", fields: [["revision", { kind: "ref" }], ["roster", R_TYPE]] };
const CONTEXT_TYPE: ValueType = {
  kind: "record",
  fields: [["publicationProof", { kind: "bytes" }], ["roster", { kind: "bytes" }], ["rosterProof", { kind: "bytes" }], ["terms", { kind: "bytes" }]],
};

export const made = (type: ValueType, input: ValueInput): Value => {
  const r = makeValue(type, input);
  if (!r.ok) throw new Error("a value built from T's own choices is invalid");
  return r.value;
};
const refValue = (address: Uint8Array): Value => made({ kind: "ref" }, { kind: "ref", address });
const equalValues = (a: Value, b: Value): boolean => {
  const r = compareValues(a, b);
  return r.ok && r.order === "equal";
};
/** A named field of an inspected record input. */
export const fieldOf = (input: ValueInput, name: string): ValueInput => {
  const f = (input as readonly (readonly [string, ValueInput])[]).find(([n]) => n === name);
  if (f === undefined) throw new Error(`no field ${name}`);
  return f[1];
};

export interface Premises {
  /** The selected publication's exact bytes, as resolved from the delivery. */
  readonly publicationBytes: Uint8Array;
  readonly roster: { readonly ref: Uint8Array; readonly edition: Uint8Array; readonly members: number; readonly signer: Uint8Array };
  readonly publication: { readonly ref: Uint8Array; readonly author: Uint8Array; readonly signer: Uint8Array; readonly at: readonly Location[] };
  readonly g: Value;
  readonly context: Value;
}

type PremiseResult = { readonly ok: true; readonly premises: Premises } | { readonly ok: false; readonly stage: "mapper" | "roster" | "publication"; readonly reason: string };

/** Chapter 21 §2 for T's single choice, then g. Every failure is "unestablished": no empty roster stands in. */
export function checkRoster(c: Choices, roster: Uint8Array, proof: Uint8Array) {
  const body = decodeAssertion(roster, c.rosterEdition);
  if (!body.ok) return { ok: false, reason: `the roster is not T's edition (${body.reason})` } as const;
  const b = body.body;
  if (b.authored !== null || b.lower !== null || b.upper !== null) return { ok: false, reason: "the roster carries a time" } as const;
  if (!sameBytes(b.author, c.rosterIssuer)) return { ok: false, reason: "the roster's claimed author is not T's roster issuer" } as const;
  const p = b.pointers;
  const t = p.length === 1 ? p[0]!.target : null;
  if (p.length !== 1 || p[0]!.role !== "rhizomatic.roster" || p[0]!.context !== null || t === null || t.kind !== "bytes" || t.media !== "application/cbor") {
    return { ok: false, reason: "the roster does not have the shape of chapter 21 §2" } as const;
  }
  const r = decodeValue(t.contents, R_TYPE);
  if (!r.ok) return { ok: false, reason: `the roster contents are not a roster (${r.reason})` } as const;
  const rInput = inspectValue(r.value).value;
  // The intended use first: with the right edition and another use, g is never built.
  const use = made(U_TYPE, [["account", { kind: "text", value: c.use.account }], ["lab", { kind: "entity", name: c.use.lab }],
    ["purpose", { kind: "text", value: c.use.purpose }], ["scope", { kind: "entity", name: c.use.scope }]]);
  if (!equalValues(made(U_TYPE, fieldOf(rInput, "use")), use)) return { ok: false, reason: "the roster is for another use than T's" } as const;
  const expected = made({ kind: "set", of: { kind: "key" } }, c.expectedMembers.map((key) => ({ kind: "key", key })));
  const members = made({ kind: "set", of: { kind: "key" } }, fieldOf(rInput, "members"));
  if (!equalValues(members, expected)) return { ok: false, reason: "the roster members differ from T's expectation" } as const;
  const v = verifyProof(roster, proof);
  if (!v.ok) return { ok: false, reason: `the roster proof does not verify (${v.reason})` } as const;
  if (!sameBytes(v.signer, c.rosterIssuer)) return { ok: false, reason: "the roster proof is not by T's roster issuer" } as const;
  const edition = fieldOf(rInput, "edition") as { readonly name: Uint8Array };
  const g = made(G_TYPE, [["revision", { kind: "ref", address: body.ref }], ["roster", rInput]]);
  return { ok: true, g, ref: body.ref, edition: edition.name, members: c.expectedMembers.length, signer: v.signer } as const;
}

function checkPremises(c: Choices, index: Index, ctx: Context, lookups: Lookups): PremiseResult {
  // Handoff §2, instructions 18–22 of the pinned One require J as mapping author.
  // This is independent of the publisher and of whether T permits repetition.
  if (hexOf(c.mapper) !== KEY_J) return { ok: false, stage: "mapper", reason: "T's mapper differs from the one required by One" };
  const roster = checkRoster(c, ctx.roster, ctx.rosterProof);
  if (!roster.ok) return { ok: false, stage: "roster", reason: roster.reason };
  // The publication T selected, resolved from the delivery by its Ref; admission, then authorship.
  const found = index.lookup(c.publication, lookups);
  if (found.length !== 1) return { ok: false, stage: "publication", reason: found.length === 0 ? "the delivery lacks T's publication" : "two bodies claim T's publication Ref" };
  const pub = found[0]!;
  const admitted = admitPublication(pub.bytes, c.publication, c.onePin);
  if (!admitted.ok) return { ok: false, stage: "publication", reason: `T's publication does not admit One (${admitted.reason})` };
  const body = decodeAssertion(pub.bytes, c.publication);
  if (!body.ok || !sameBytes(body.body.author, c.publisher)) return { ok: false, stage: "publication", reason: "the publication's claimed author is not T's publisher" };
  const v = verifyProof(pub.bytes, ctx.publicationProof);
  if (!v.ok) return { ok: false, stage: "publication", reason: `the publication proof does not verify (${v.reason})` };
  if (!sameBytes(v.signer, c.publisher)) return { ok: false, stage: "publication", reason: "the publication proof is not by T's publisher" };
  const bytesField = (media: string, contents: Uint8Array): ValueInput => ({ kind: "bytes", media, contents });
  const context = made(CONTEXT_TYPE, [
    ["publicationProof", bytesField("application/cbor", ctx.publicationProof)],
    ["roster", bytesField("application/cbor", ctx.roster)],
    ["rosterProof", bytesField("application/cbor", ctx.rosterProof)],
    ["terms", bytesField("text/plain", c.terms)],
  ]);
  return {
    ok: true,
    premises: {
      publicationBytes: pub.bytes,
      roster: { ref: roster.ref, edition: roster.edition, members: roster.members, signer: roster.signer },
      publication: { ref: c.publication, author: body.body.author, signer: v.signer, at: pub.at },
      g: roster.g,
      context,
    },
  };
}

// ---------------------------------------------------------------------------------------------
// The four items and the closure

export interface Items {
  readonly replay: ReplayItem;
  readonly evaluation: ReplayItem;
  readonly basis: BasisItem;
  readonly invocation: InvocationIdentity;
}

type ItemsResult = { readonly ok: true; readonly items: Items } | { readonly ok: false; readonly reason: string };

/** One item by digest: exactly one candidate of the expected kind, else nothing. */
function single<K extends MemberOutcome["kind"]>(index: Index, digest: Uint8Array, kind: K, lookups: Lookups): Extract<MemberOutcome, { kind: K }> | string {
  const found = index.lookup(digest, lookups);
  if (found.length === 0) return `the delivery lacks the ${kind} ${hexOf(digest).slice(0, 8)}…`;
  if (found.length > 1) return `two unequal members claim the ${kind} ${hexOf(digest).slice(0, 8)}…`;
  const o = found[0]!.outcome;
  if (o.kind !== kind) return `the member at ${hexOf(digest).slice(0, 8)}… is not a ${kind}`;
  return o as Extract<MemberOutcome, { kind: K }>;
}

export function resolveItems(c: Choices, index: Index, lookups: Lookups): ItemsResult {
  const replay = single(index, c.replay, "replay", lookups);
  if (typeof replay === "string") return { ok: false, reason: replay };
  const evaluation = single(index, replayEvaluation(replay.item), "evaluation", lookups);
  if (typeof evaluation === "string") return { ok: false, reason: evaluation };
  const basis = single(index, replayBasis(replay.item), "basis", lookups);
  if (typeof basis === "string") return { ok: false, reason: basis };
  const invocation = single(index, evaluationInvocation(evaluation.item), "invocation", lookups);
  if (typeof invocation === "string") return { ok: false, reason: invocation };
  return { ok: true, items: { replay: replay.item, evaluation: evaluation.item, basis: basis.basis, invocation: invocation.identity } };
}

/** The closure resolved through T's two pins only, every candidate at each, refused bytes included. */
export function selectOne(c: Choices, index: Index, premises: Premises, lookups: Lookups) {
  const pins = [hexOf(c.onePin), hexOf(c.importPin)];
  const lookup = (pin: Uint8Array): readonly Uint8Array[] =>
    pins.includes(hexOf(pin)) ? index.lookup(pin, lookups).map((x) => x.bytes) : [];
  return selectPublications(c.onePin, lookup, [[[], c.publication, c.onePin, premises.publicationBytes]]);
}

// ---------------------------------------------------------------------------------------------
// Decisions

const canonical = (x: unknown): string => JSON.stringify(x, (_k, v: unknown) => {
  if (typeof v === "bigint") return `${v}n`;
  if (v !== null && typeof v === "object" && !Array.isArray(v)) {
    return Object.fromEntries(Object.keys(v).sort().map((k) => [k, (v as Record<string, unknown>)[k]]));
  }
  return v;
});

/** T's decision function: exactly this rule's listed decisions, with its own execution and disclosure grants. */
export function decider(decisions: readonly string[], execution: boolean, disclose: boolean): (d: Decision) => boolean {
  const granted = new Set(decisions.map((d) => canonical(JSON.parse(d))));
  return (d) => {
    if (!granted.has(canonical(d))) return false;
    if (d.kind === "execution") return execution && disclose;
    return true;
  };
}

// ---------------------------------------------------------------------------------------------
// The answers of the recorded evidence

/** The row Refs of one strict response, in typed row order, copies kept. */
export function rowRefs(rows: Value): Uint8Array[] {
  return (inspectValue(rows).value as readonly ValueInput[]).map((row) => (fieldOf(fieldOf(row, "value"), "ref") as { readonly address: Uint8Array }).address);
}

/** The standalone response of Basis entry p from its embedded pair, with the file candidates at each distinct row Ref. */
export function heldAt(basis: BasisItem, p: number, index: Index, lookups: Lookups): StrictAnswer {
  const e = basisRequest(basis, p);
  if (e.response.form !== "rows") return { response: null, candidates: [] };
  const distinct = new Map<string, Uint8Array>();
  for (const ref of rowRefs(e.response.rows)) distinct.set(hexOf(ref), ref);
  const candidates = [...distinct.values()].flatMap((ref) => index.lookup(ref, lookups).map((x) => x.bytes));
  return { response: encodeValue(e.response.rows).bytes, candidates };
}

export const tableOf = (c: Choices): RootColumn[] => c.columns.map((x) => ({
  name: x.name, source: x.source, revision: x.revision, boundary: x.boundary, cutoffs: [], generation: 2, profile: "preview.1", trust: c.trust,
}));
export const argsOf = (c: Choices, g: Value): [string, Value][] => [["report", refValue(c.report)], ["budget", refValue(c.budget)], ["g", g]];
export const assignmentsOf = (c: Choices) => c.slots.map(([slot, columns]) => [slot, [...columns]] as [string, number[]]);
export const rosterOf = (c: Choices, pin: Uint8Array | undefined): RosterEntry[] =>
  [{ issuer: c.coverageIssuer, pin: pin === undefined ? null : { observer: c.observer, observation: pin } }];

// ---------------------------------------------------------------------------------------------
// The check

export interface Context {
  /** T's observation table, as JSON bytes. */
  readonly pins: Uint8Array;
  readonly roster: Uint8Array;
  readonly rosterProof: Uint8Array;
  readonly publicationProof: Uint8Array;
}

export interface Options {
  /** Tests only: a symbolic address function in place of SHA-256. */
  readonly address?: (bytes: Uint8Array) => Uint8Array;
  /** Tests only: called once after intake and indexing, before any other step. */
  readonly afterIntake?: () => void;
}

export type Stage = "permission" | "limits" | "envelope" | "pins" | "roster" | "publication" | "items" | "selection" | "verification" | "mapper";

export interface Intake {
  readonly deliveries: readonly { readonly octets: number; readonly digest: Uint8Array; readonly members: number }[];
  readonly distinct: number;
}

export interface Report {
  /** 0 verified, 1 not verified, 2 usage or local interruption. */
  readonly status: 0 | 1 | 2;
  /** Where a check that did not verify ended, and why; null when verified. */
  readonly ended: { readonly stage: Stage; readonly reason: string } | null;
  /** A local stop: ExecutionLimit or Unimplemented. Never a negative verification. */
  readonly interrupted: { readonly kind: "limit" | "deferred"; readonly message: string } | null;
  readonly intake: Intake | null;
  readonly premises: Premises | null;
  /** The four items found from T's expected Replay digest, once resolved. */
  readonly items: Items | null;
  readonly explanation: Explanation | null;
  readonly fresh: Fresh;
  readonly work: CheckWork;
  readonly verifyWork: VerifyWork | null;
  readonly index: Index | null;
}

export const interruption = (e: unknown): { kind: "limit" | "deferred"; message: string } | null =>
  e instanceof ExecutionLimit ? { kind: "limit", message: e.message } : e instanceof Unimplemented ? { kind: "deferred", message: e.message } : null;

/** The deliveries after intake: one index, T's question table and the intake summary. */
export interface Admitted {
  readonly intake: Intake;
  readonly index: Index;
  readonly questions: Questions;
}

type Admission = { readonly ok: true; readonly admitted: Admitted } | { readonly ok: false; readonly report: Report };

const notStartedFor = (c: Choices, reason: string): Fresh => (c.permissions.fresh ? { kind: "not-started", reason } : { kind: "not-authorized" });

/**
 * Steps 1–3 of the module comment: T's inspection permission, the limits, intake with one Work, one
 * index and T's question table. Shared by every check and run of one snapshot; nothing here is
 * specific to One. A refusal or local stop is returned as a finished report.
 */
export function admit(deliveries: readonly Uint8Array[], context: Context, c: Choices, work: CheckWork, o: Options = {}): Admission {
  let intake: Intake | null = null;
  let index: Index | null = null;
  const end = (status: 1 | 2, stage: Stage, reason: string): Admission => ({
    ok: false,
    report: {
      status, ended: { stage, reason }, interrupted: null, intake, premises: null, items: null, explanation: null,
      fresh: notStartedFor(c, "the check ended before the evidence was established"), work, verifyWork: null, index,
    },
  });
  if (!c.permissions.inspect) return end(1, "permission", "T has not permitted inspection of the delivered items");
  if (!Array.isArray(deliveries) || deliveries.some((d) => !(d instanceof Uint8Array))) throw new TypeError("deliveries are an array of Uint8Array");
  if (deliveries.length > LIMITS.files) return end(2, "limits", `more than ${LIMITS.files} files`);
  const octets = deliveries.reduce((n, d) => n + d.length, 0);
  if (octets > LIMITS.octets) return end(2, "limits", `more than ${LIMITS.octets} file octets in all`);
  for (const [k, v] of Object.entries(context)) {
    if (!(v instanceof Uint8Array)) throw new TypeError(`the context input ${k} is a Uint8Array`);
    if (v.length > LIMITS.context) return end(2, "limits", `the context input ${k} exceeds ${LIMITS.context} octets`);
  }
  try {
    // 2. Intake with one Work, then one index.
    const intakeWork = new Work();
    const inspected = [];
    for (const d of deliveries) {
      work.deliveries += 1;
      work.fileOctets += d.length;
      inspected.push(inspectFile(d, undefined, intakeWork));
    }
    work.membersInspected = memberMeters(intakeWork).attempts;
    work.fractionUnits = intakeWork.fractions;
    const refused = inspected.findIndex((r) => !r.ok);
    if (refused >= 0) {
      const r = inspected[refused]!;
      return end(1, "envelope", `delivery ${refused} is not a file (${r.ok ? "" : r.reason}); nothing from this check is used`);
    }
    index = new Index(o.address ?? sha256, work);
    const summary = [];
    for (let k = 0; k < inspected.length; k += 1) {
      const r = inspected[k]!;
      if (!r.ok) throw new Error("unreachable");
      for (const m of r.members) index.add(m.bytes, m.outcome, { delivery: k, position: m.position });
      summary.push({ octets: deliveries[k]!.length, digest: r.digest, members: r.members.length });
    }
    intake = { deliveries: summary, distinct: work.indexEntries };
    o.afterIntake?.();
    // 3. T's observation table.
    const questions = Questions.parse(context.pins, c.columns.map((x) => x.name), work);
    if (questions === null) return end(1, "pins", "T's observation table is malformed or names one question twice");
    return { ok: true, admitted: { intake, index, questions } };
  } catch (e) {
    const i = interruption(e);
    if (i === null) throw e;
    return {
      ok: false,
      report: {
        status: 2, ended: null, interrupted: i, intake, premises: null, items: null, explanation: null,
        fresh: { kind: "not-started", reason: "the check was interrupted" }, work, verifyWork: null, index,
      },
    };
  }
}

/** Checks One from these deliveries under T's choices (see the module comment). */
export function checkOne(deliveries: readonly Uint8Array[], context: Context, c: Choices, o: Options = {}): Report {
  const work = new CheckWork();
  const a = admit(deliveries, context, c, work, o);
  return a.ok ? checkAdmitted(a.admitted, context, c, work) : a.report;
}

/** Steps 4–8 of the module comment on an admitted snapshot. */
export function checkAdmitted(admitted: Admitted, context: Context, c: Choices, work: CheckWork): Report {
  const { intake, index, questions } = admitted;
  let premises: Premises | null = null;
  let items: Items | null = null;
  let verifyWork: VerifyWork | null = null;
  const notStarted = (reason: string): Fresh => notStartedFor(c, reason);
  const end = (status: 1 | 2, stage: Stage, reason: string, fresh: Fresh = notStarted("the check ended before the evidence was established")): Report =>
    ({ status, ended: { stage, reason }, interrupted: null, intake, premises, items, explanation: null, fresh, work, verifyWork, index });

  try {
    // 4. Premises.
    const p = checkPremises(c, index, context, work.check);
    if (!p.ok) return end(1, p.stage, p.reason, notStarted("a premise was not established, so no fresh authority exists"));
    premises = p.premises;

    // 5. Items and closure.
    const resolved = resolveItems(c, index, work.check);
    if (!resolved.ok) return end(1, "items", resolved.reason, notStarted("the recorded evaluation and Basis are not both available"));
    items = resolved.items;
    const selected = selectOne(c, index, premises, work.check);
    if (!selected.ok) {
      return end(1, "selection", `the program closure does not resolve at T's pins (${selected.reason})`, notStarted("the program closure does not resolve"));
    }

    // 6. The check itself. A denied repetition or disclosure is denied inside the binding walk.
    const table = tableOf(c);
    const found = items;
    verifyWork = new VerifyWork();
    const ok = verifyReplay(
      c.replay, found.replay, found.evaluation, found.basis, found.invocation, selected.selection,
      argsOf(c, premises.g), ["verdicts"], ["support"], "replay", false, null, table, assignmentsOf(c), [], decider(c.decisions, c.permissions.repeat, c.permissions.disclose),
      premises.context,
      (column: number, q: Request) => {
        const pin = questions.pin(table[column]!.name, q, work.check);
        return pin === undefined ? null : rosterOf(c, pin);
      },
      (ref: Uint8Array) => {
        const hit = index.lookup(ref, work.check);
        return hit.length === 0 ? null : hit.map((x) => x.bytes);
      },
      (position: number) => heldAt(found.basis, position, index, work.check),
      verifyWork,
    ).ok;
    // 7. The explanation, only on success and only with T's permission to disclose.
    const explanation = ok && c.permissions.disclose ? explain(c, found, selectionGraph(selected.selection), index, work.explain) : null;
    // The verified record identifies the supporting mapper. If T rejects that author,
    // withhold the verdict and stop before using any fresh grant.
    if (explanation !== null && !explanation.mapperAccepted) {
      return end(1, "mapper", "the supporting mapping is not by the curator T accepted",
        notStarted("T rejected the supporting mapper"));
    }
    // 8. A fresh run, only with its own grant. Its outcome never changes the status.
    const fresh = c.permissions.fresh ? freshly(() => runFresh(c, index, questions, found, premises!, work)) : { kind: "not-authorized" } as const;
    if (!ok) {
      const why = !c.permissions.repeat ? "T has not permitted repetition of this invocation"
        : !c.permissions.disclose ? "T has not permitted disclosure of this record"
          : "the prior Replay does not reproduce from this evidence under T's choices";
      return end(1, "verification", why, fresh);
    }
    return { status: 0, ended: null, interrupted: null, intake, premises, items, explanation, fresh, work, verifyWork, index };
  } catch (e) {
    const i = interruption(e);
    if (i === null) throw e;
    return { status: 2, ended: null, interrupted: i, intake, premises, items, explanation: null, fresh: { kind: "not-started", reason: "the check was interrupted" }, work, verifyWork, index };
  }
}

/** A fresh run's own local stop is reported as its outcome, never as the check's. */
function freshly(run: () => Fresh): Fresh {
  try {
    return run();
  } catch (e) {
    const i = interruption(e);
    if (i === null) throw e;
    return { kind: "interrupted", stop: i.kind, message: i.message };
  }
}
