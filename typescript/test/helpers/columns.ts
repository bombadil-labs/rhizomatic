// Keyed source columns: each route accepts exactly the listed inputs and logs its calls.

import assert from "node:assert/strict";
import type { StrictAnswer } from "../../src/coverage.ts";
import type { Column } from "../../src/internal/acquire.ts";
import type { Lookup, RosterEntry } from "../../src/coverage.ts";
import { encodeRequest, isRequest } from "../../src/coverage.ts";
import { author, clean, COVERAGE, hex, J, K, OBSERVATION, observation, qHex, receipt, sha, unhex, wrap } from "../hand.ts";
import { roleKey, RT } from "./standing.ts";

/** Handoff §4: K's receipt [q, qual, digest] and J's observation [q, K, token, [Z]]; the pin is the observation's Ref. */
export function stipulated(q: string, resp: string | null, token = "01", qual = "01") {
  const z = wrap(K, COVERAGE, receipt(q, qual, resp === null ? null : sha(resp)));
  const o = wrap(J, OBSERVATION, observation(q, K, token, [sha(z)]));
  return { z, o, pin: sha(o) };
}

/** Plain-function checks: no receiver and exactly one argument of the stated kind. */
export function plain(self: unknown, args: unknown[]): void {
  assert.equal(self, undefined, "called with a receiver");
  assert.equal(args.length, 1, "exactly one argument");
}

export interface Coords {
  readonly source: Uint8Array;
  readonly revision: Uint8Array;
  readonly boundary: Uint8Array;
  readonly cutoffs: readonly (readonly [number, bigint, boolean])[];
}
export type Held = { readonly bodies: readonly Uint8Array[]; readonly proofs: readonly Uint8Array[] } | null;

export interface Store {
  readonly pins: Map<string, () => unknown>;
  readonly held: Map<string, () => Held>;
  readonly answers: Map<string, () => unknown>;
}

export interface Call { readonly route: string; readonly kind: "pins" | "lookup" | "answer"; readonly arg: string }
/** The finite callback guard: no small test here makes more than this many calls. */
export const GUARD = 400;

/** A column whose three functions accept only the inputs listed in its store; `armed.on` makes every call throw. */
export function column(name: string, c: Coords, s: Store, log: Call[], armed: { on: boolean } = { on: false }, guard = GUARD): Column {
  const check = () => {
    if (armed.on) throw new Error("a callback ran during inspection");
    if (log.length >= guard) throw new Error("the callback guard stopped a traversal");
  };
  return {
    name, ...c,
    pins: function (this: unknown, ...args: unknown[]) {
      plain(this, args);
      check();
      const q = args[0];
      assert.ok(isRequest(q), "a checked Request");
      const k = hex(encodeRequest(q));
      log.push({ route: name, kind: "pins", arg: k });
      const f = s.pins.get(k);
      if (f === undefined) throw new Error(`unlisted q at ${name}'s pins`);
      return f() as readonly RosterEntry[];
    },
    lookup: function (this: unknown, ...args: unknown[]) {
      plain(this, args);
      check();
      const ref = args[0];
      assert.ok(ref instanceof Uint8Array && ref.length === 32 && ref.byteOffset === 0 && ref.buffer.byteLength === 32);
      const k = hex(ref);
      ref.fill(0);
      log.push({ route: name, kind: "lookup", arg: k });
      const f = s.held.get(k);
      if (f === undefined) throw new Error(`unlisted Ref at ${name}'s lookup`);
      const h = f();
      return h === null ? null : { bodies: h.bodies, proofs: h.proofs };
    } as Lookup,
    answer: function (this: unknown, ...args: unknown[]) {
      plain(this, args);
      check();
      const q = args[0];
      assert.ok(isRequest(q));
      const k = hex(encodeRequest(q));
      log.push({ route: name, kind: "answer", arg: k });
      const f = s.answers.get(k);
      if (f === undefined) throw new Error(`unlisted q at ${name}'s answers`);
      return f() as StrictAnswer;
    },
  };
}
export const pinOf = (issuer: string, observer: string, obs: string | null): RosterEntry =>
  ({ issuer: unhex(issuer), pin: obs === null ? null : { observer: unhex(observer), observation: unhex(obs) } });

/** List q's evidence in a store: the pin, both bodies with their proofs and the strict answer. */
export function offer(s: Store, q: string, ev: { o: Uint8Array; z: Uint8Array; pin: string }, resp: string | null, candidates: Uint8Array[] = [],
  proofs: { o?: Uint8Array[]; z?: Uint8Array[] } = {}) {
  s.pins.set(clean(q), () => [pinOf(K, J, ev.pin)]);
  s.held.set(sha(ev.o), () => ({ bodies: [ev.o], proofs: proofs.o ?? [author(ev.o)] }));
  s.held.set(sha(ev.z), () => ({ bodies: [ev.z], proofs: proofs.z ?? [author(ev.z)] }));
  s.answers.set(clean(q), () => ({ response: resp === null ? null : unhex(resp), candidates }));
}
export const store = (): Store => ({ pins: new Map(), held: new Map(), answers: new Map() });
/** Offer q with fresh stipulated evidence for resp. */
export const offerFresh = (s: Store, q: string, resp: string, candidates: Uint8Array[] = [], token = "01", qual = "01") =>
  offer(s, q, stipulated(q, resp, token, qual), resp, candidates);
export const calls = (log: Call[], kind: Call["kind"]) => log.filter((c) => c.kind === kind);
export const coords = (source: string, revision: string, boundary = "01", cutoffs: readonly (readonly [number, bigint, boolean])[] = []): Coords =>
  ({ source: unhex(source), revision: unhex(revision), boundary: unhex(boundary), cutoffs });
/** The question of component L (ASCII 4c) or R (52) at a role and target; revision and boundary 01. */
export const qLR = (comp: "L" | "R", role: string, t: string) =>
  qHex(comp === "L" ? "4c" : "52", "01", "01", null, "incoming", RT, roleKey(role, t));
/** The stipulated evidence of one entry of ./rows-fixture.ts with its two deterministic author proofs. */
export const evidenceOf = (q: string, resp: string) => {
  const ev = stipulated(q, resp);
  return { o: ev.o, z: ev.z, po: author(ev.o), pz: author(ev.z) };
};
export const pinsAsked = (log: Call[]) => log.filter((x) => x.kind === "pins").map((x) => x.arg);
export const answersAsked = (log: Call[]) => log.filter((x) => x.kind === "answer").map((x) => x.arg);
export const noRetry = (log: Call[]) => {
  const p = pinsAsked(log);
  assert.equal(new Set(p).size, p.length, "no q is asked twice");
};
export const askedAny = (log: Call[], ...qs: string[]) => log.some((x) => qs.map(clean).includes(x.arg));
