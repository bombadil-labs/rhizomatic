import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decl, opd, X } from "./policy-fixture.ts";
import {
  accord, accordInputs, accordRun, ar, argHexes, bs, clean, COLUMNS, handEvaluation, itemsOf, PARAM_NAMES, PARAMS, sha, slotOf, tx, unhex,
  verifyAccord, type AccordRun, type Items6,
} from "./accord-fixture.ts";
import { checks, KEY, NO, SAME, SIGNER_OK, SOURCE_OK, TARGET_OK, X_FORM, YES, reasonsModel, type PairModel } from "./reasons-fixture.ts";
import { arrayItems as arrayItemsOf, handRoot, retain, valueOf, type RetainInputs, type Retained } from "./retain-fixture.ts";
import type { Claim, Recipient } from "./question-fixture.ts";
import type { Verified } from "./reproduce-fixture.ts";
import { scalarPrefix } from "./series-fixture.ts";
import { OPT_REF } from "./helpers/claims.ts";

export { ar, bs, clean, sha, tx, unhex, itemsOf };

const ctor = (tag: "list" | "set", type: string, items: readonly string[]) => ar(tx(tag), type, ar(...items));
const f2 = (a: string, b: string) => X.field(X.field(X.row, a), b);
/** §37's role condition: prefix(p.role, role.locator); the selector can be edited. */
export const ROLE_PREFIX = (selector: string = "locator") => X.bin("prefix", f2("p", "role"), X.field(X.param("role"), selector));
export const C_FORM = (role = ROLE_PREFIX()) => ar(tx("correlate"), opd("grants"), ctor("list", OPT_REF, [KEY]),
  ctor("list", OPT_REF, [X.some(X.field(X.row, "target"))]), checks(SOURCE_OK, TARGET_OK, role, SIGNER_OK));
export const M_FORM = (role = ROLE_PREFIX()) => ar(tx("matching"), checks(role, SAME));
export const P_FORM = (role = ROLE_PREFIX()) => ar(tx("pointer"), checks(role, SAME));
export const RULE = (role = ROLE_PREFIX()) => ar(
  ar(ar(X.bin("member", YES, ctor("set", "00", [C_FORM(role), NO])), tx("suppress")),
    ar(X.if(NO, X.bin("member", YES, ctor("set", "00", [M_FORM(role), P_FORM(role), X_FORM])), X.bin("member", YES, ctor("set", "00", []))), tx("ignore"))),
  tx("dispute"));
/** Accord's five parameters with role declared as External. */
export const ROLE_PARAMS = [...PARAMS().slice(0, 4), decl.param("role", "value", "08")];
export const roleSeries = (selector = "locator") => accord({ rule: RULE(ROLE_PREFIX(selector)), params: ROLE_PARAMS });
export const ROLE_SERIES = roleSeries();
export const ROLE_SERIES_PIN = [1458, "d4a99c7dbd07ebf75028897abd82c6d915f4e34ba989d4c99f142c49772959aa"] as const;
export const ROLE_SERIES_FILE = readFileSync(new URL("../../vectors/alg2/role-series.cbor", import.meta.url)).toString("hex");

export interface RoleRun extends Omit<AccordRun, "role" | "program"> {
  /** The locator of the role External: "use", "quo", "" or "Use". */
  readonly stem?: string;
  readonly version?: string;
  readonly program?: string;
}
export const roleHex = (stem: string, version: string) => ar("08", ar(tx("policy"), tx(stem), tx(version)));
/** The case §37 starts from: uses for "use" and the controls, quotes for "quo". */
export const baseRole = (stem: string): "uses" | "quotes" => (stem === "quo" ? "quotes" : "uses");
export const roleArgHexes = (o: RoleRun = {}) => {
  const a = argHexes({ ...o, role: "uses" });
  a[4] = roleHex(o.stem ?? "use", o.version ?? "v1");
  return a;
};
export function roleInputs(o: RoleRun = {}): RetainInputs {
  const args = roleArgHexes(o);
  return {
    ...accordInputs({ ...o, program: o.program ?? ROLE_SERIES }),
    args: () => PARAM_NAMES.map((name, i) => [name, valueOf(args[i]!)] as const),
  };
}
export const roleRun = (o: RoleRun = {}): Retained => retain(roleInputs(o));
export function verifyRole(claim: Claim, o: RoleRun & { level?: "answer" | "candidates" | "basis" | "replay" } = {}): Verified {
  const r: Recipient = { ...roleInputs(o), ...(o.level === undefined ? {} : { level: o.level }) };
  return verifyAccord(claim, { ...(o.vary === undefined ? {} : { vary: o.vary }) }, r);
}
/** The invocation by the hand root encoder, with the External role. */
export const roleInvocation = (o: RoleRun = {}) => handRoot({
  program: o.program ?? ROLE_SERIES, args: roleArgHexes(o).map(valueOf), outputs: [0], candidates: [1, 2], at: null, columns: COLUMNS, slots: [slotOf(o.S)],
});
export { handEvaluation };
export const roleReplay = (evaluation: string, basis: string) =>
  ar(tx("rhizomatic.replay"), "02", tx("preview.1"), bs(sha(evaluation)), bs(sha(basis)));

/**
 * §37's Basis by hand from §22's Basis of the base case: the root pin and the entire role argument
 * entry replaced, nothing else.
 */
export function roleBasis(accordBasis: string, o: RoleRun = {}): string {
  const top = arrayItemsOf(accordBasis);
  const accordPin = "3ff0df7215fa1ce9eb4cb8e11d1051cdd2ca9c4a5550868d292fa923ca84b190";
  const root = top[3]!;
  assert.equal(root, bs(accordPin), "§22's root pin");
  top[3] = bs(sha(o.program ?? ROLE_SERIES));
  const args = arrayItemsOf(top[6]!);
  assert.equal(args[4], ar("04", ar("02", tx(baseRole(o.stem ?? "use")))), "§22's role entry");
  args[4] = ar("04", roleHex(o.stem ?? "use", o.version ?? "v1"));
  top[6] = ar(...args);
  return ar(...top);
}

/** §22's six items of the base case. */
const accordCache = new Map<string, Items6>();
export const accordItems = (role: "uses" | "quotes"): Items6 => {
  if (!accordCache.has(role)) accordCache.set(role, itemsOf(accordRun({ role })));
  return accordCache.get(role)!;
};

/** The hand model: Reasons' model with the role condition prefix(role, stem). */
export const roleModel = (o: RoleRun = {}): PairModel[] => {
  const stem = o.stem ?? "use";
  return reasonsModel({ ...o, program: o.program ?? ROLE_SERIES, roleOK: (role) => scalarPrefix(role, stem) });
};
