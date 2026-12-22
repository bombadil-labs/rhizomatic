// Helpers for slice 4.20 (docs/alg2/4-20-verify-replay.md): run one verification on the recipient's
// own inputs with every original route armed to throw, an independent roster by (column, q), a local
// collection of coverage bodies and an answer function of the evaluation position alone. Every
// callback is logged and checked to be a free call with exactly its arguments. Expected decisions
// and logs come from each test's own derivation, never from a witness output.

import assert from "node:assert/strict";
import { encodeRequest, type Request } from "../src/request.ts";
import { verifyReplay, VerifyWork, type VerifyResult } from "../src/reproduce.ts";
import { verifyReplayFor } from "../src/internal/calls.ts";
import type { VerifyLimits } from "../src/internal/reproduce.ts";
import type { RosterEntry } from "../src/coverage.ts";
import type { Decision } from "../src/program.ts";
import type { Value } from "../src/value.ts";
import { ar as arHex, hex, tx, unhex } from "./hand.ts";
import { emptyContext } from "./retain-fixture.ts";
import { itemsOf, type Claim, type Items, type Recipient } from "./question-fixture.ts";

/** What the caller holds for one evaluation position: a standalone response (or null) and its candidate row bodies. */
export interface Held {
  readonly response: Uint8Array | null;
  readonly candidates: readonly Uint8Array[];
}
export type Logged =
  | readonly ["roster", number, string]
  | readonly ["resolve", string]
  | readonly ["answer", number];

export interface Verified {
  readonly r: VerifyResult;
  readonly log: Logged[];
  readonly seen: Decision[];
  readonly meter: VerifyWork;
}

/** Every route property of a recipient column throws when read: the verifier must never touch one. */
export function armed(columns: readonly unknown[]): object[] {
  return columns.map((c) => {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(c as object)) if (k !== "pins" && k !== "lookup" && k !== "answer") out[k] = (c as Record<string, unknown>)[k];
    for (const k of ["pins", "lookup", "answer"]) {
      Object.defineProperty(out, k, { enumerable: true, get() { throw new Error(`an original route property ${k} was read`); } });
    }
    return out;
  });
}

/** A log whose push throws: any original route call fails the test. */
const closedLog = (): unknown[] => {
  const log: unknown[] = [];
  Object.defineProperty(log, "push", { value: () => { throw new Error("an original route was called"); } });
  return log;
};

export interface Verify {
  /** The independent roster by recipient column and q hex, or null for none. */
  readonly rosters: (column: number, q: string) => readonly RosterEntry[] | null;
  /** The local collection of coverage bodies by Ref hex: candidate bodies or null. */
  readonly bodies: (ref: string) => readonly Uint8Array[] | null;
  /** What the caller holds at each evaluation position, or a function that throws. */
  readonly held: (position: number) => Held;
  readonly meter?: VerifyWork;
  readonly limits?: Partial<VerifyLimits>;
  readonly context?: Value;
}

/** One verification. With private limits it goes through the driver; otherwise through the public entry. */
export function verify(items: Items, o: Recipient, x: Verify): Verified {
  const log: Logged[] = [];
  const seen: Decision[] = [];
  const meter = x.meter ?? new VerifyWork();
  const roster = function (this: unknown, ...args: unknown[]) {
    assert.equal(this, undefined, "a free call");
    assert.equal(args.length, 2);
    const [column, q] = args as [number, Request];
    const qh = hex(encodeRequest(q));
    log.push(["roster", column, qh]);
    return x.rosters(column, qh);
  };
  const resolve = function (this: unknown, ...args: unknown[]) {
    assert.equal(this, undefined, "a free call");
    assert.equal(args.length, 1);
    const ref = args[0] as Uint8Array;
    assert.ok(ref instanceof Uint8Array && ref.length === 32);
    const k = hex(ref);
    log.push(["resolve", k]);
    return x.bodies(k);
  };
  const answer = function (this: unknown, ...args: unknown[]) {
    assert.equal(this, undefined, "a free call");
    assert.equal(args.length, 1);
    const p = args[0] as number;
    assert.ok(Number.isInteger(p) && p >= 0);
    log.push(["answer", p]);
    return x.held(p);
  };
  const decide = (d: Decision) => {
    seen.push(d);
    return o.decide === undefined ? true : o.decide(d);
  };
  const context = x.context ?? (o.context === undefined ? emptyContext() : o.context());
  const table = armed(o.table(closedLog()) as unknown[]);
  const level = o.level ?? "replay";
  const r = x.limits !== undefined
    ? verifyReplayFor(items.expected, items.replay, items.evaluation, items.basis, items.invocation, o.selection(), o.args(), o.answers,
      o.candidates ?? [], level, o.batch ?? false, o.clock ?? null, table, o.assignments ?? [], o.restrictions ?? [], decide, context,
      roster, resolve, answer, meter, x.limits)
    : verifyReplay(items.expected, items.replay, items.evaluation, items.basis, items.invocation, o.selection(), o.args() as never, o.answers,
      o.candidates ?? [], level, o.batch ?? false, o.clock ?? null, table as never, (o.assignments ?? []) as never, (o.restrictions ?? []) as never,
      decide, context, roster, resolve, answer as never, meter);
  assert.ok(Object.isFrozen(r), "the result is frozen");
  assert.deepEqual(Object.keys(r), ["ok"], "the result has ok alone");
  return { r, log, seen, meter };
}
export const verifyClaim = (claim: Claim, o: Recipient, x: Verify) => verify(itemsOf(claim), o, x);

/** A local collection of exactly these bodies, each once, by Ref hex. */
export const collection = (bodies: readonly Uint8Array[], sha: (b: Uint8Array) => string) => {
  const by = new Map(bodies.map((b) => [sha(b), b] as const));
  return (ref: string) => (by.has(ref) ? [by.get(ref)!] : null);
};

/** A response and bodies from hex. */
export const heldOf = (response: string | null, candidates: readonly Uint8Array[] = []): Held =>
  ({ response: response === null ? null : unhex(response), candidates });
export const nothing: Held = Object.freeze({ response: null, candidates: [] });
/** The answers the log shows, in order. */
export const answersOf = (log: readonly Logged[]) => log.filter((x) => x[0] === "answer").map((x) => x[1] as number);

// ---------------------------------------------------------------------------------------------
// Transport: the recipient's own holdings for a claim, from the stores in table order

import { arrayItems, textOf } from "./retain-fixture.ts";
import type { Store } from "./policy-fixture.ts";

/**
 * The recipient's holdings after transport: rosters by (column, q) from each store's own pins, the
 * coverage bodies by Ref from every store, and the answer at each evaluation position from the store
 * of its named column, its q found by the entry's own index and key among that store's questions.
 * The claimed evaluation fixes the positions; nothing comes from a witness output.
 */
export function transport(stores: readonly Store[], names: readonly string[], evaluation: string) {
  const requests = arrayItems(arrayItems(evaluation)[6]!);
  const at = requests.map((r) => {
    const [name, index, key] = arrayItems(r);
    const column = names.indexOf(textOf(name!));
    assert.ok(column >= 0, "a listed name is a table column");
    const qs = [...new Set([...stores[column]!.answers.keys(), ...stores[column]!.pins.keys()])].filter((q) => {
      const it = arrayItems(q);
      return it[8] === index && it[9] === key;
    });
    assert.equal(qs.length, 1, "one q per entry in its store");
    return { column, q: qs[0]! };
  });
  return {
    at,
    rosters: (column: number, q: string) => {
      const f = stores[column]?.pins.get(q);
      return f === undefined ? null : (f() as readonly RosterEntry[]);
    },
    bodies: (ref: string) => {
      for (const s of stores) {
        const f = s.held.get(ref);
        if (f !== undefined) {
          const h = f();
          return h === null ? null : h.bodies;
        }
      }
      return null;
    },
    held: (p: number): Held => {
      const { column, q } = at[p]!;
      const f = stores[column]!.answers.get(q);
      assert.ok(f !== undefined, "the caller holds an answer for each listed entry");
      return f() as Held;
    },
  };
}

/** Change just one record. Remove a row when possible. Otherwise append a field of type Set({}). */
export function editResult(basis: string, which: "outputs" | "candidates"): string {
  const items = arrayItems(basis);
  const k = which === "outputs" ? 10 : 11;
  const [type, payload] = arrayItems(items[k]!);
  const fields = arrayItems(payload!);
  const i = fields.findIndex((f) => unhex(f)[0]! >> 5 === 4 && arrayItems(f).length > 0);
  if (i < 0) {
    const schema = arrayItems(arrayItems(type!)[1]!);
    const last = schema.length === 0 ? "" : textOf(arrayItems(schema.at(-1)!)[0]!);
    schema.push(arHex(tx(last + "x"), arHex("0d", arHex("0e", "80"))));
    items[k] = arHex(arHex("0e", arHex(...schema)), arHex(...fields, "80"));
  } else {
    const rows = arrayItems(fields[i]!);
    fields[i] = arHex(...rows.slice(0, -1));
    items[k] = arHex(type!, arHex(...fields));
  }
  return arHex(...items);
}

/** Verifies a claim with no roster, body or answer: asking for one throws. */
export function verifyAlone(claim: Claim, r: Recipient): Verified {
  const v = verifyClaim(claim, r, {
    rosters: () => { throw new Error("a roster was asked for"); },
    bodies: () => { throw new Error("a body was asked for"); },
    held: () => { throw new Error("an answer was asked for"); },
  });
  assert.deepEqual(v.log, [], "no store callback ran");
  return v;
}
