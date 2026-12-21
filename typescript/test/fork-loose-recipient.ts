// The recipient of slice 4.27 (docs/alg2/4-27-loose.md, "One offline fork"): a private test helper for
// one case, Connect forked to Loose, and not a general reader. It uses the public modules of ../src,
// the index helpers of ../trials/handoff/check.ts and the 4.25 recipient (./reuse-recipient.ts:
// receive, verifyReceived, the request index). It never reads a file and holds no store, sender
// record, signing key, expected result or export of Loose: its caller hands it delivered bytes,
// Loose's separately supplied program and the recipient's own choices.
//
// forkOffline, in order; each step needs the one before it:
// 1. admit: at most LIMITS.files deliveries of at most LIMITS.octets octets each, repeats counted.
//    Each entry's handle and bytes are read once; boundedView fixes one plain view at the array's own
//    extent. Only when every view fits is any byte copied or inspected, from those views alone. One
//    pass per delivery builds its member index and, for a supplement, its roles: the standalone
//    requests, the standalone values and the detached proofs by the Ref each names. Deliveries stay
//    apart, each under its own handle; a repeated handle is refused. No index spans two deliveries.
// 2. The prior claim: verifyReceived on the delivery named for Connect against the recipient's own
//    statement of it. Nothing of Connect is reused before this passes.
// 3. The fork grant: a separate permission naming the new program and the verified Replay whose
//    answers may be reused. Without it no route exists and no callback runs.
// 4. The recipient's own choices for the new run: the pin table, and the supplement grants, each
//    naming one delivery by its handle, one component and one exact q. Two grants for one question,
//    or one observation pinned for two questions of a component, are ambiguous and stop here.
// 5. A new runReplay on routes that close when it returns.
//
// The routes. A pin is always the recipient's own, whatever arrived. The source of a question is
// decided once, at its pin, and serves its answer and lookups alone:
// - Connect, when Connect asked this component this exact q: the entry is found by (component, q)
//   and never by a position of the new table. The recipient's binding of the component must equal
//   the one it verified, the entry must be strict with exactly one authority, and issuer, observer
//   and observation must equal the recipient's choices for the new run. The response is restored
//   from the Basis's embedded pair, row bodies and coverage bodies come from Connect's members, and
//   the proofs from its evaluation.
// - Otherwise check the grant for this question before consulting its delivery: "no source" if
//   no grant, then "denied" if permission is absent. For a permitted grant check "no source" if
//   no such delivery, then "not a file", "no supplied request", "several requests", "wrong q".
//   A failure supplies nothing. After those checks the delivery supplies what it holds: its
//   sole standalone value as the response, its bodies by Ref and its detached proofs for that Ref.
//   Another delivery is never consulted. A supplement here can only answer with an empty Set: no
//   row bodies are looked for, so a response with rows would fail the strict check.
// What a source lacks is logged as missing and handed over as missing; coverage and the strict
// checks of the run decide. A lookup names only a Ref: it belongs to the question whose pinned
// observation it is, or whose observation, once read, lists it as a receipt.
//
// Work (ForkWork): files, octets, index and role builds, the grants indexed, request lookups,
// permissions consulted, authority and q matches, callbacks, digest lookups with the candidates
// visited, supplied and missing inputs. Linear in the input and the visited candidates. Outside the
// counters: the hex and Map key strings, one Map entry per member, proof, grant and question, the log
// itself, one decode of each observation read (evidenceReads counts them) and the witness's meters.

import type { StrictAnswer } from "../src/acquire.ts";
import { boundedView } from "../src/at.ts";
import type { Candidates, RosterEntry } from "../src/coverage.ts";
import { decodeEvidence } from "../src/evidence.ts";
import type { InspectedMember } from "../src/file.ts";
import type { ContextColumn, Decision } from "../src/program.ts";
import { selectPublications } from "../src/publication.ts";
import { evaluationAuthentication, evaluationAuthentications, evaluationRequest, replayBasis } from "../src/replay.ts";
import { encodeRequest, type Request } from "../src/request.ts";
import { type ReplayRecord, RetainWork, runReplay, type RunReplayResult } from "../src/retain.ts";
import type { RootColumn } from "../src/root.ts";
import { encodeValue, type Value } from "../src/value.ts";
import { CheckWork, hexOf, Questions, rowRefs, sameBytes } from "../trials/handoff/check.ts";
import type { ClaimChoice } from "./reuse-fixture.ts";
import { type Attempt, entryAt, receive, type Received, ReuseWork, type Verified, verifyReceived } from "./reuse-recipient.ts";

/** Test bounds only, inclusive: Connect and both supplements, repeats counted. */
export const LIMITS = Object.freeze({ files: 3, octets: 65_536 });
export type ForkLimits = { readonly files: number; readonly octets: number };

// ---------------------------------------------------------------------------------------------
// Choices

export interface Delivery {
  /** The recipient's own name for this arrival. */
  readonly handle: string;
  readonly bytes: Uint8Array;
}
export interface SupplementGrant {
  readonly handle: string;
  readonly component: string;
  /** The complete question, exact octets. */
  readonly q: Uint8Array;
  readonly allow: boolean;
}
export interface NewRun extends Omit<ClaimChoice, "replay"> {
  readonly decide: (d: Decision) => boolean;
  readonly context: Value;
}
export interface ForkChoice {
  /** The delivery that should hold Connect, and the recipient's own statement of that claim. */
  readonly prior: string;
  readonly claim: ClaimChoice;
  /** Permission for the new run: its program and the verified Replay whose answers it may reuse. */
  readonly grant: { readonly program: Uint8Array; readonly reuse: Uint8Array } | null;
  /** Loose's standalone program bytes, supplied apart from every delivery. */
  readonly program: Uint8Array;
  readonly run: NewRun;
  readonly supplements: readonly SupplementGrant[];
}

// ---------------------------------------------------------------------------------------------
// Work and log

export class ForkWork {
  /** Intake, verification and the request index of 4.25. */
  readonly base = new ReuseWork();
  files = 0;
  octets = 0;
  roleBuilds = 0;
  grantIndexes = 0;
  grantRows = 0;
  proofIndexes = 0;
  proofRows = 0;
  requestLookups = 0;
  permissions = 0;
  matches = 0;
  evidenceReads = 0;
  readonly callbacks = { pins: 0, answer: 0, lookup: 0 };
  readonly supplied = { prior: 0, supplement: 0 };
  missing = 0;
}

/** One route callback, in order. Positions are member positions in the source's own file. */
export interface Logged {
  readonly kind: "pins" | "answer" | "lookup";
  readonly component: string;
  /** The question it serves (hex), and the callback's own argument: that q, or the Ref looked up. */
  readonly q: string | null;
  readonly arg: string;
  /** The handle of the delivery allowed to supply it, or null with the reason. */
  readonly source: string | null;
  readonly refused: string | null;
  /** Connect's table position, for a reused answer. */
  readonly entry: number | null;
  /** The member holding the response: Connect's Basis, or a supplement's standalone value. */
  readonly response: number | null;
  /** Supporting members: one per response row, or the coverage body. */
  readonly bodies: readonly number[];
  /** Coverage proofs: positions in Connect's authentications, or a supplement's proof members. */
  readonly proofs: readonly number[];
  /** What the allowed source lacks. */
  readonly missing: readonly ("response" | "row body" | "body" | "proof" | "pin")[];
}

// ---------------------------------------------------------------------------------------------
// Step 1

interface Held { readonly bytes: Uint8Array; readonly position: number }
/** The members of one delivery that a supplement grant may draw on, by role. */
export interface Roles {
  readonly requests: Held[];
  readonly values: Held[];
  readonly proofs: Map<string, Held[]>;
}
export interface Arrival {
  readonly handle: string;
  readonly octets: number;
  /** The envelope refusal, or null. */
  readonly refusal: string | null;
  readonly received: Received | null;
  readonly roles: Roles;
}
export type Admission = { readonly ok: true; readonly arrivals: ReadonlyMap<string, Arrival> } | { readonly ok: false; readonly reason: string };

export function admit(deliveries: readonly Delivery[], work: ForkWork, limits: ForkLimits = LIMITS): Admission {
  const { files, octets } = limits;
  if (!Number.isSafeInteger(files) || files < 0 || files > LIMITS.files ||
      !Number.isSafeInteger(octets) || octets < 0 || octets > LIMITS.octets) {
    return { ok: false, reason: "invalid intake limits" };
  }
  const count = deliveries.length;
  if (count > files) return { ok: false, reason: `more than ${files} files` };
  const fixed: Delivery[] = [];
  for (let i = 0; i < count; i += 1) {
    const { handle, bytes } = deliveries[i]!; // one read of each
    const view = boundedView(bytes, 0, octets);
    if (view === null) return { ok: false, reason: `more than ${octets} octets in one file` };
    if (fixed.some((d) => d.handle === handle)) return { ok: false, reason: "one handle for two deliveries" };
    fixed.push({ handle, bytes: view });
  }
  const arrivals = new Map<string, Arrival>();
  for (const { handle, bytes } of fixed) {
    work.files += 1;
    work.octets += bytes.length;
    const roles: Roles = { requests: [], values: [], proofs: new Map() };
    const r = receive(handle, bytes, work.base, octets, (m) => assignRole(roles, m));
    work.roleBuilds += 1;
    arrivals.set(handle, { handle, octets: bytes.length, refusal: r.ok ? null : r.reason, received: r.ok ? r.received : null, roles });
  }
  return { ok: true, arrivals };
}
function assignRole(roles: Roles, m: InspectedMember): void {
  const held = { bytes: m.bytes, position: m.position };
  if (m.outcome.kind === "request") roles.requests.push(held);
  else if (m.outcome.kind === "value") roles.values.push(held);
  else if (m.outcome.kind === "proof") {
    const ref = hexOf(m.outcome.ref);
    const list = roles.proofs.get(ref);
    if (list === undefined) roles.proofs.set(ref, [held]);
    else list.push(held);
  }
}

// ---------------------------------------------------------------------------------------------
// Steps 2–5

export type Stage = "intake" | "verification" | "grant" | "choices" | "selection" | "refused" | "success";
export interface Fork {
  readonly stage: Stage;
  readonly reason: string;
  readonly arrivals: ReadonlyMap<string, Arrival>;
  /** The check of Connect, once attempted. */
  readonly prior: Attempt | null;
  /** The new run, once started: its own result, its closed routes, its log and its meter. */
  readonly run: { readonly result: RunReplayResult; readonly table: readonly (RootColumn & ContextColumn)[]; readonly log: readonly Logged[]; readonly meter: RetainWork } | null;
  readonly record: ReplayRecord | null;
}

/** Connect as a source: the entry position, checked. */
type Source =
  | { readonly kind: "prior"; readonly entry: number }
  | { readonly kind: "supplement"; readonly arrival: Arrival }
  | { readonly kind: "refused"; readonly reason: string };

const sameBinding = (a: RootColumn, b: RootColumn): boolean =>
  sameBytes(a.source, b.source) && sameBytes(a.revision, b.revision) && sameBytes(a.boundary, b.boundary) && a.generation === b.generation && a.profile === b.profile
  && a.cutoffs.length === 0 && b.cutoffs.length === 0 && sameBytes(a.trust.authority, b.trust.authority) && sameBytes(a.trust.choice, b.trust.choice);

export function forkOffline(deliveries: readonly Delivery[], c: ForkChoice, work: ForkWork = new ForkWork(), limits: ForkLimits = LIMITS): Fork {
  const { files, octets } = limits;
  const admitted = admit(deliveries, work, { files, octets });
  const arrivals = admitted.ok ? admitted.arrivals : new Map<string, Arrival>();
  let prior: Attempt | null = null;
  const end = (stage: Stage, reason: string): Fork => ({ stage, reason, arrivals, prior, run: null, record: null });
  if (!admitted.ok) return end("intake", admitted.reason);
  const connect = arrivals.get(c.prior)?.received;
  if (connect === undefined || connect === null) return end("intake", "no accepted file under the handle of the prior claim");
  prior = verifyReceived(connect, c.claim, work.base);
  const verified = prior.verified;
  if (verified === null) return end("verification", prior.reason);
  // The verified claim gives no permission of its own.
  if (c.grant === null) return end("grant", "the new run is not authorized");
  if (!sameBytes(c.grant.reuse, verified.replay)) return end("grant", "reuse is granted for another Replay");
  if (!sameBytes(c.grant.program, c.run.pins[0]!)) return end("grant", "another program is authorized");
  const routes = openRoutes(verified, arrivals, c, work);
  if (typeof routes === "string") return end("choices", routes);
  const program = boundedView(c.program, 0, octets);
  const selected = selectPublications(c.run.pins[0]!, (pin) => (program !== null && sameBytes(pin, c.run.pins[0]!) ? [program] : []), []);
  if (!selected.ok) return end("selection", "the supplied program does not resolve at the recipient's pin");
  const meter = new RetainWork();
  const n = c.run;
  try {
    const result = runReplay(selected.selection, n.args, n.answers, n.candidates, "replay", n.batch, null, routes.table, n.assignments, n.restrictions, n.decide, n.context, meter);
    const run = { result, table: routes.table, log: routes.log, meter };
    const reason = result.outcome.ok ? "" : result.outcome.reason;
    return { stage: result.record === null ? "refused" : "success", reason, arrivals, prior, run, record: result.record };
  } finally {
    routes.close();
  }
}

function openRoutes(connect: Verified, arrivals: ReadonlyMap<string, Arrival>, c: ForkChoice, work: ForkWork) {
  const n = c.run;
  const lookups = work.base.lookups;
  const pins = Questions.parse(n.pinTable, n.columns.map((x) => x.name), new CheckWork());
  if (pins === null) return "the recipient's pin table is malformed or names one question twice";
  const pinned = (JSON.parse(new TextDecoder().decode(n.pinTable)) as [string, string, string][]).map(([name, , ref]) => Questions.key(name, ref));
  if (new Set(pinned).size !== pinned.length) return "one observation pinned for two questions of a component";
  // One index of the grants by (component, exact q).
  const grants = new Map<string, SupplementGrant>();
  work.grantIndexes += 1;
  for (const g of c.supplements) {
    const key = Questions.key(g.component, hexOf(g.q));
    if (grants.has(key)) return "two grants for one question";
    grants.set(key, g);
    work.grantRows += 1;
  }
  // One index of Connect's recorded author proofs by Ref.
  const evaluation = connect.items.evaluation;
  const authentications = new Map<string, Held[]>();
  work.proofIndexes += 1;
  for (let a = 0; a < evaluationAuthentications(evaluation); a += 1) {
    const x = evaluationAuthentication(evaluation, a);
    const ref = hexOf(x.ref);
    const list = authentications.get(ref);
    if (list === undefined) authentications.set(ref, [{ bytes: x.proof, position: a }]);
    else list.push({ bytes: x.proof, position: a });
    work.proofRows += 1;
  }
  const basisAt = connect.received.index.lookup(replayBasis(connect.items.replay), lookups)[0]!.at[0]!.position;
  const priorColumns = new Map(connect.choice.columns.map((x) => [x.name, x] as const));

  const log: Logged[] = [];
  let open = true;
  const enter = (kind: Logged["kind"]) => {
    if (!open) throw new Error("the routes of the new run are closed");
    work.callbacks[kind] += 1;
  };

  const sourceOf = (column: RootColumn, q: Request, qb: Uint8Array, pin: Uint8Array | undefined): Source => {
    const refuse = (reason: string): Source => ({ kind: "refused", reason });
    work.requestLookups += 1;
    const entry = connect.requests.at(column.name, q);
    if (entry !== undefined) {
      work.matches += 1;
      if (!sameBinding(priorColumns.get(column.name)!, column)) return refuse("another binding");
      const e = evaluationRequest(evaluation, entry);
      const a = e.authorities[0]!;
      if (e.authorities.length !== 1 || !sameBytes(a.issuer, n.issuer) || !sameBytes(a.observer, n.observer)) return refuse("another authority");
      if (pin === undefined || !sameBytes(a.observation, pin)) return refuse("another observation");
      if (!e.strict) return refuse("only a commitment");
      return { kind: "prior", entry };
    }
    const g = grants.get(Questions.key(column.name, hexOf(qb)));
    if (g === undefined) return refuse("no source");
    work.permissions += 1;
    if (g.allow !== true) return refuse("denied");
    const arrival = arrivals.get(g.handle);
    if (arrival === undefined) return refuse("no source");
    if (arrival.received === null) return refuse("not a file");
    const { requests } = arrival.roles;
    if (requests.length === 0) return refuse("no supplied request");
    if (requests.length > 1) return refuse("several requests");
    work.matches += 1;
    if (!sameBytes(requests[0]!.bytes, qb)) return refuse("wrong q");
    return { kind: "supplement", arrival };
  };
  const note = (kind: Logged["kind"], component: string, q: string | null, arg: string, s: Source | null, x: Partial<Logged> = {}) => {
    const missing = x.missing ?? [];
    work.missing += missing.length;
    log.push({
      kind, component, q, arg, source: s === null || s.kind === "refused" ? null : s.kind === "prior" ? connect.label : s.arrival.handle,
      refused: s === null ? "no question names this Ref" : s.kind === "refused" ? s.reason : null, entry: s?.kind === "prior" ? s.entry : null,
      response: x.response ?? null, bodies: x.bodies ?? [], proofs: x.proofs ?? [], missing,
    });
  };

  const table: (RootColumn & ContextColumn)[] = n.columns.map((column) => {
    const component = column.name;
    // By exact q: the source, fixed at the pin. By Ref: the question an observation or receipt serves.
    const sources = new Map<string, Source>();
    const serves = new Map<string, string>();
    return {
      ...column,
      pins: (q: Request): RosterEntry[] => {
        enter("pins");
        const qb = encodeRequest(q);
        const key = hexOf(qb);
        const pin = pins.pin(component, q, lookups);
        const s = sourceOf(column, q, qb, pin);
        sources.set(key, s);
        if (pin !== undefined) serves.set(hexOf(pin), key);
        note("pins", component, key, key, s, { missing: pin === undefined ? ["pin"] : [] });
        return [{ issuer: n.issuer, pin: pin === undefined ? null : { observer: n.observer, observation: pin } }];
      },
      answer: (q: Request): StrictAnswer => {
        enter("answer");
        const key = hexOf(encodeRequest(q));
        const s = sources.get(key) ?? null;
        const none: StrictAnswer = { response: null, candidates: [] };
        if (s === null || s.kind === "refused") {
          note("answer", component, key, key, s);
          return none;
        }
        if (s.kind === "supplement") {
          const { values } = s.arrival.roles;
          const response = values.length === 1 ? values[0]! : null;
          note("answer", component, key, key, s, response === null ? { missing: ["response"] } : { response: response.position });
          if (response === null) return none;
          work.supplied.supplement += 1;
          return { response: response.bytes, candidates: [] };
        }
        const { response } = entryAt(connect.items.basis, s.entry, work.base);
        if (response.form !== "rows") {
          note("answer", component, key, key, s, { missing: ["response"] });
          return none;
        }
        const found = new Map<string, readonly { readonly bytes: Uint8Array; readonly position: number }[]>();
        const candidates: Uint8Array[] = [];
        const bodies: number[] = [];
        const missing: "row body"[] = [];
        for (const ref of rowRefs(response.rows)) {
          const r = hexOf(ref);
          let held = found.get(r);
          if (held === undefined) {
            held = connect.received.index.lookup(ref, lookups).map((x) => ({ bytes: x.bytes, position: x.at[0]!.position }));
            found.set(r, held);
            for (const h of held) candidates.push(h.bytes);
          }
          if (held.length === 0) missing.push("row body");
          for (const h of held) bodies.push(h.position);
        }
        work.supplied.prior += 1;
        note("answer", component, key, key, s, { response: basisAt, bodies, missing });
        return { response: encodeValue(response.rows).bytes, candidates };
      },
      lookup: (ref: Uint8Array): Candidates | null => {
        enter("lookup");
        const arg = hexOf(ref);
        const key = serves.get(arg) ?? null;
        const s = key === null ? null : sources.get(key) ?? null;
        if (s === null || s.kind === "refused") {
          note("lookup", component, key, arg, s);
          return null;
        }
        const from = s.kind === "prior" ? connect.received : s.arrival.received!;
        const bodies = from.index.lookup(ref, lookups);
        const proofs = (s.kind === "prior" ? authentications : s.arrival.roles.proofs).get(arg) ?? [];
        // An observation of this source names the receipts of the same question.
        for (const b of bodies) {
          work.evidenceReads += 1;
          const d = decodeEvidence(b.bytes);
          if (d.ok && d.kind === "observation") for (const m of d.observation.members) serves.set(hexOf(m), key!);
        }
        const missing: ("body" | "proof")[] = [];
        if (bodies.length === 0) missing.push("body");
        if (proofs.length === 0) missing.push("proof");
        note("lookup", component, key, arg, s, { bodies: bodies.map((b) => b.at[0]!.position), proofs: proofs.map((p) => p.position), missing });
        return bodies.length === 0 && proofs.length === 0 ? null : { bodies: bodies.map((b) => b.bytes), proofs: proofs.map((p) => p.bytes) };
      },
    };
  });
  return { table, log, close: () => { open = false; } };
}
