// Hand fixtures for slice 3.43 (docs/alg2/3-43-restrictions.md): Window of program bytes §11 over
// Compare and Parent of §10, the narrowed component D, its fresh signed evidence, the five-column
// Withdraw table with trust (54,08) and the three restrictions. Everything here is assembled by the
// hand encoder and signer of ./hand.ts, ./policy-fixture.ts, ./calls-fixture.ts and
// ./slots-fixture.ts; no witness code builds an expected value.

import type { ContextColumn } from "../src/program.ts";
import type { Column } from "../src/acquire.ts";
import { arg, call, imp, iface, port, src } from "./calls-fixture.ts";
import {
  bodyAt, clean, column, COMPARE, decl, EMPTY_H, fresh, H_T, HEADERS_N, I_, KEY, opd, ONE_SLOTS, PARENT, program, Q_PARAM,
  sha, store, unhex, withdraw, type Call, type Coords, type Evidence, type Store, type Withdraw,
} from "./slots-fixture.ts";
import { mb, n, N } from "./slots-fixture.ts";

// ---------------------------------------------------------------------------------------------
// Program bytes §11: Window

export const PIN_PARENT = sha(PARENT);
/** F: Parent's exact interface, ports viaMaps, viaChanges and allChanges. */
export const PARENT_IFACE = iface([Q_PARAM], ONE_SLOTS, [port("viaMaps", H_T), port("viaChanges", H_T), port("allChanges", H_T)]);
export const ASK = decl.ins("ask", call("pair", [arg("q", "relation", opd("ids", "rows"))],
  [src("lab", "lab"), src("engineering", "engineering"), src("maps", "catalog"), src("changes", "catalog")],
  ["viaMaps", "viaChanges", "allChanges"]));
export const WINDOW = clean(program({
  params: [Q_PARAM],
  slots: [decl.slot("lab"), decl.slot("engineering"), decl.slot("catalog")],
  imports: [imp("pair", PIN_PARENT, PARENT_IFACE)],
  instructions: [
    decl.ins("h", I_.read("catalog", "body", opd("q"))),
    decl.ins("ids", I_.project(opd("h", "rows"), KEY)),
    ASK,
  ],
  outputs: [decl.out("original", H_T, opd("h", "rows")), decl.out("limited", H_T, opd("ask", "viaChanges"))],
}));
export { COMPARE, PARENT };

// ---------------------------------------------------------------------------------------------
// D: M narrowed to boundary 03, its two questions and fresh complete evidence

export const D_AT: Coords = { source: "4d", revision: "02", boundary: "03" };
export const QDB = bodyAt(D_AT, mb);
export const QDN = bodyAt(D_AT, n);
export const RESP_N = HEADERS_N;

/** The trust pair (54,08) of every component, hex. */
export const TRUST = { authority: "54", choice: "08" } as const;

export interface Five extends Withdraw {
  readonly D: Store;
}

/** The Withdraw stores of §10 plus D: the empty H at b and the n-only H at n, n again as a witness. */
export function five(o: { withhold?: string } = {}): Five {
  const w = withdraw(o.withhold === undefined ? {} : { withhold: o.withhold });
  const D = store();
  const put = (q: string, delivered: string, candidates: readonly Uint8Array[]): Evidence =>
    fresh(D, q, delivered, { delivered: o.withhold === q ? null : delivered, candidates });
  w.evidence.set(QDB, put(QDB, EMPTY_H, []));
  w.evidence.set(QDN, put(QDN, RESP_N, [N]));
  return { ...w, D };
}

export interface Meta {
  readonly generation?: number;
  readonly profile?: string;
  readonly authority?: string;
  readonly choice?: string;
}
/** A 3.24 column with its declaration: generation 2, preview.1 and trust (54,08) unless varied. */
export const declared = (c: Column, m: Meta = {}): ContextColumn => ({
  ...c,
  generation: m.generation ?? 2,
  profile: m.profile ?? "preview.1",
  trust: { authority: unhex(m.authority ?? TRUST.authority), choice: unhex(m.choice ?? TRUST.choice) },
});

export const R_AT: Coords = { source: "52", revision: "01", boundary: "01" };
export const E_AT: Coords = { source: "45", revision: "01", boundary: "01" };
export const M_AT: Coords = { source: "4d", revision: "02", boundary: "01" };
export const A_AT: Coords = { source: "41", revision: "01", boundary: "01" };

/** Table R, E, A, M, D at positions 0 to 4. */
export function tableOf(f: Five, log: Call[], armed = false): ContextColumn[] {
  return [
    declared(column("R", R_AT, f.R, log, armed)),
    declared(column("E", E_AT, f.E, log, armed)),
    declared(column("A", A_AT, f.A, log, armed)),
    declared(column("M", M_AT, f.M, log, armed)),
    declared(column("D", D_AT, f.D, log, armed)),
  ];
}
export const R = 0;
export const E = 1;
export const A = 2;
export const M = 3;
export const D = 4;
