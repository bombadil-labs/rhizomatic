// Hand fixtures for slice 4.7 (docs/alg2/4-7-root.md): the slotted filter and parent of invocation
// cases §2, Relay and Filter's publication of §14, the grandchild variant of §2, metadata-only
// table columns, recorded decisions and the root entry with its selection. Programs and bodies are
// assembled by the hand encoder of ./hand.ts and ./policy-fixture.ts and checked against the
// published lengths and pins; every expected root is built by the independent encoder of
// ./invocation-fixture.ts from the fields the cases state, never from the witness.

import assert from "node:assert/strict";
import { decodeValuePair, type Value } from "../src/value.ts";
import { selectPublications, type PublicationChoice, type Selection } from "../src/publication.ts";
import { bindRoot, RootWork, type BindRootResult, type RootColumn } from "../src/root.ts";
import { bindRootFor, ROOT_LIMITS, type RootLimits } from "../src/internal/root.ts";
import { PROGRAM_LIMITS, type ProgramLimits } from "../src/internal/program.ts";
import type { Assignment, Decision, Restriction } from "../src/program.ts";
import { decodeInvocation, type InvocationIdentity } from "../src/invocation.ts";
import { ar, bs, clean, hex, K, sha, tx, unhex } from "./hand.ts";
import { decl, I_, OK_FIELD, OK_T, opd, program } from "./policy-fixture.ts";
import { arg, call, iface, imp, port, src } from "./calls-fixture.ts";
import { R_ARG } from "./invocation-fixture.ts";
import { publish } from "./publication-fixture.ts";

export { ar, bs, clean, hex, K, sha, tx, unhex };

// ---------------------------------------------------------------------------------------------
// Invocation cases §2: P and its parent with one indexed slot s each

const PARAM_R = decl.param("r", "relation", OK_T);
const SLOT_S = decl.slot("s");
/** The child interface: r, s and keep. */
export const FILTER_IFACE = iface([PARAM_R], [SLOT_S], [port("keep", OK_T)]);
/** §2's child, called Filter in §14: P with slot s, 121 octets. */
export const FILTER = clean(program({
  params: [PARAM_R], slots: [SLOT_S],
  instructions: [decl.ins("f", I_.where(opd("r"), OK_FIELD))],
  outputs: [decl.out("keep", OK_T, opd("f", "rows"))],
}));
export const FILTER_PIN = "1be5ee1779f8e92478588f3f7592c289268b26dd73f455ac0cf52dd761e49631";
/** A parent that passes s to s at instruction 0, importing the given child pin under the child interface. */
export const slottedParent = (childPin: string) => clean(program({
  params: [PARAM_R], slots: [SLOT_S],
  imports: [imp("p", childPin, FILTER_IFACE)],
  instructions: [decl.ins("c", call("p", [arg("r", "relation", opd("r"))], [src("s", "s")], ["keep"]))],
  outputs: [decl.out("keep", OK_T, opd("c", "keep"))],
}));
/** §2's restricted parent, 222 octets. */
export const E_PARENT = slottedParent(sha(FILTER));
export const E_PARENT_PIN = "8e4cd5030fdff7cc0813b81b70cf38c5e5287af0766d642069bb125f76252003";
/**
 * §2's grandchild variant: a child that calls a program with its own interface at instruction 0,
 * passing s to s, before the filter. The pins are derived here; the cases state none.
 */
export const MID = clean(program({
  params: [PARAM_R], slots: [SLOT_S],
  imports: [imp("g", sha(FILTER), FILTER_IFACE)],
  instructions: [
    decl.ins("c", call("g", [arg("r", "relation", opd("r"))], [src("s", "s")], ["keep"])),
    decl.ins("f", I_.where(opd("r"), OK_FIELD)),
  ],
  outputs: [decl.out("keep", OK_T, opd("f", "rows"))],
}));
export const GRAND_PARENT = slottedParent(sha(MID));

// ---------------------------------------------------------------------------------------------
// Invocation cases §14: Relay and K's publication of Filter

export const RELAY = clean(program({
  params: [decl.param("z", "value", "00"), PARAM_R],
  slots: [SLOT_S],
  imports: [imp("p", sha(FILTER), FILTER_IFACE)],
  instructions: [
    decl.ins("f", I_.where(opd("r"), OK_FIELD)),
    decl.ins("c", call("p", [arg("r", "relation", opd("f", "rows"))], [src("s", "s")], ["keep"])),
  ],
  outputs: [
    decl.out("zulu", OK_T, opd("r")), decl.out("alpha", OK_T, opd("r")),
    decl.out("late", OK_T, opd("c", "keep")), decl.out("early", OK_T, opd("c", "keep")),
  ],
}));
export const RELAY_PIN = "58d6263c4406c1cc5eb01b0cfaa455b779fcd4f93bcfc5cb1ab9f60cb6d16059";
export const RELAY_LABELS = ["zulu", "alpha", "late", "early"] as const;
export const K_FILTER = publish(K, unhex(FILTER));
export const K_FILTER_REF = "d1edd8c8fc87ab9311200c7a43e0f9f93f83abf81f7fdbd218e3ecb740128058";

// ---------------------------------------------------------------------------------------------
// Values, columns, decisions

/** A checked Value from one embedded pair in hex. */
export function pairValue(h: string): Value {
  const d = decodeValuePair(unhex(h));
  assert.ok(d.ok, "a hand pair decodes");
  return d.value;
}

export type Cut = readonly [op: number, time: bigint, includeUntimed: boolean];
export interface ColumnSpec {
  readonly name: string;
  readonly source: string;
  readonly revision?: string;
  readonly boundary?: string;
  readonly cutoffs?: readonly Cut[];
  readonly authority?: string;
  readonly choice?: string;
  readonly generation?: number;
  readonly profile?: string;
}
/** Routes that must never be read: each getter throws and logs. */
export interface Armed {
  readonly log: string[];
}
/** A metadata-only column. With `armed`, getters for pins, lookup and answer throw if read. */
export function col(s: ColumnSpec, armed?: Armed): RootColumn {
  const c: Record<string, unknown> = {
    name: s.name, source: unhex(s.source), revision: unhex(s.revision ?? "11"), boundary: unhex(s.boundary ?? "01"),
    cutoffs: (s.cutoffs ?? []).map((x) => [...x]), generation: s.generation ?? 2, profile: s.profile ?? "preview.1",
    trust: { authority: unhex(s.authority ?? "54"), choice: unhex(s.choice ?? "01") },
  };
  if (armed !== undefined) {
    for (const route of ["pins", "lookup", "answer"]) {
      Object.defineProperty(c, route, {
        enumerable: true,
        get() {
          armed.log.push(`${s.name}.${route}`);
          throw new Error(`route ${route} of ${s.name} was read`);
        },
      });
    }
  }
  return c as unknown as RootColumn;
}

/** A recording decision function: permits unless `deny` returns true. */
export function recorder(deny: (d: Decision) => boolean = () => false) {
  const seen: Decision[] = [];
  const decide = (d: Decision) => {
    seen.push(d);
    return !deny(d);
  };
  return { decide, seen };
}
/** [kind, path, ordinal or null] of each decision, for compact comparison. */
export const sites = (ds: readonly Decision[]) => ds.map((d) => [d.kind, d.path.map(Number), "ordinal" in d ? d.ordinal : null] as const);

// ---------------------------------------------------------------------------------------------
// Selection and binding

/** A lookup over the given program items (hex), logging each pin and throwing once armed. */
export function lookupOf(items: readonly string[], log: string[] = [], armed: { throws: boolean } = { throws: false }) {
  const byPin = new Map<string, Uint8Array[]>();
  for (const x of items) {
    const k = sha(x);
    byPin.set(k, [...(byPin.get(k) ?? []), unhex(x)]);
  }
  return (pin: Uint8Array): Uint8Array[] => {
    if (armed.throws) throw new Error("a program lookup after selection");
    const k = hex(pin);
    log.push(k);
    return byPin.get(k) ?? [];
  };
}
/** The caller's own selection: the root pin, a table of items and the choices. */
export function selectionOf(root: string, items: readonly string[], choices: readonly PublicationChoice[] = [], armed: { throws: boolean } = { throws: false }): Selection {
  const r = selectPublications(unhex(sha(root)), lookupOf([root, ...items], [], armed), choices);
  assert.ok(r.ok, `the selection checks: ${JSON.stringify(r)}`);
  // Every program lookup ends with selection: arm the table for the rest of the test.
  armed.throws = true;
  return r.selection;
}
export const choiceOf = (path: readonly bigint[], body: Uint8Array, pin: string, ref = sha(body)): PublicationChoice =>
  [path, unhex(ref), unhex(pin), body];

export interface Go {
  readonly selection: Selection;
  readonly args?: readonly (readonly [string, Value])[];
  readonly answers: readonly string[];
  readonly candidates?: readonly string[];
  readonly level?: "answer" | "candidates" | "basis" | "replay";
  readonly batch?: boolean;
  readonly clock?: bigint | null | "missing";
  readonly table?: readonly RootColumn[];
  readonly assignments?: readonly Assignment[];
  readonly restrictions?: readonly Restriction[];
  readonly decide?: (d: Decision) => boolean | undefined;
  readonly meter?: RootWork;
  readonly limits?: RootLimits;
  readonly programLimits?: ProgramLimits;
}
/** One binding with defaults: no candidates, Answer, batch false, history, no table, everything permitted. */
export function go(o: Go): BindRootResult {
  const args = o.args ?? [];
  if (o.limits !== undefined || o.programLimits !== undefined) {
    return bindRootFor(o.selection, args, o.answers, o.candidates ?? [], o.level ?? "answer", o.batch ?? false, o.clock ?? null, o.table ?? [],
      o.assignments ?? [], o.restrictions ?? [], o.decide ?? (() => true), o.meter ?? new RootWork(), o.limits ?? ROOT_LIMITS,
      o.programLimits ?? PROGRAM_LIMITS);
  }
  return bindRoot(o.selection, args, o.answers, o.candidates ?? [], o.level ?? "answer", o.batch ?? false, o.clock ?? null, o.table ?? [],
    o.assignments ?? [], o.restrictions ?? [], o.decide ?? (() => true), o.meter);
}
export const outcome = (r: BindRootResult) => (r.ok ? "ok" : `${r.reason} ${JSON.stringify(r.site)}`);
export const bound = (r: BindRootResult) => {
  assert.ok(r.ok, `binds: ${outcome(r)}`);
  return r.binding;
};
/** Decode an expected root with the 4.5 reader. */
export function claim(h: string, expected?: string): InvocationIdentity {
  const d = decodeInvocation("root", unhex(h), expected === undefined ? undefined : unhex(expected));
  assert.ok(d.ok, `the claim decodes: ${JSON.stringify(d)}`);
  return d.identity;
}

/** Site strings as 3.43 writes them. */
export const at = (...steps: (readonly [string, number])[]) => JSON.stringify(steps);
export const insAt = (...ks: number[]) => ks.map((k) => ["instructions", k] as const);
/** A metadata column whose routes must never be called: Relay and Filter make no request. */
export const quiet = (spec: Parameters<typeof col>[0]) => {
  const never = () => {
    throw new Error(`a route of ${spec.name} was called`);
  };
  return { ...col(spec), pins: never, lookup: never, answer: never };
};
export const R = () => pairValue(R_ARG);
