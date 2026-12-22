// Hand fixtures for slice 4.13 (docs/alg2/4-13-incoming.md): the Review program of
// vectors/alg2/basis.md §21 and its claims, assembled by the hand encoders of ./hand.ts,
// ./policy-fixture.ts, ./handoff-fixture.ts and ./basis-fixture.ts, and a small hand model of the
// correction (08 §§3–6) that derives every expected reached set, pair, decision, standing, cycle
// and table from the text of the cases. Nothing here calls the witness to derive an expectation.

import { ar, bs, INCOMING_T, incomingKey, int, K, POINTER_T, pointer, rec, sha, tg, tx } from "./hand.ts";
import { pair, type Component4, type Entry } from "./basis-fixture.ts";
import { item, record } from "./inputs-fixture.ts";
import { decl, I_, opd, program, X } from "./policy-fixture.ts";
import { CAUSES_T, correctOp, DECISIONS_T, ROLES_T, RX, ruleOf, SEEDS_T } from "./handoff-fixture.ts";
import { RT } from "./helpers/standing.ts";

// ---------------------------------------------------------------------------------------------
// Review (§21) and its §24 variant

export const roleTest = (role: string) => RX.matching(RX.bin("eq", RX.field(RX.field(RX.row, "p"), "role"), RX.text(role)));
export const REVIEW_RULE = (suppressRole = "s") =>
  ruleOf([[RX.bin("and", RX.param("act"), roleTest(suppressRole)), "suppress"], [roleTest("d"), "dispute"]], "ignore");
export const reviewProgram = (suppressRole = "s", rule = REVIEW_RULE(suppressRole)) => program({
  params: [decl.param("idle", "value", "00"), decl.param("D", "relation", SEEDS_T), decl.param("act", "value", "00"), decl.param("roles", "relation", ROLES_T)],
  slots: [decl.slot("u")],
  instructions: [decl.ins("fix", correctOp(opd("D"), "u", opd("roles"), "u", "u", rule))],
  outputs: [
    decl.out("survivors", SEEDS_T, opd("fix", "survivors")), decl.out("causes", CAUSES_T, opd("fix", "causes")),
    decl.out("decisions", DECISIONS_T, opd("fix", "decisions")),
  ],
});
export const REVIEW = reviewProgram();
export const REVIEW_PIN = "f2eb6ea7517e54508ecf8b7421586fc54d35bc1f57e5da69010174c059b79098";
export const NEGATES = reviewProgram("negates");
export const NEGATES_PIN = "57a8487db852f9e744f3afde22cdfa4ab4535ca0483b59d748456b69d5989694";

export const A = "0a".repeat(32);
export const B = "0b".repeat(32);
export const C = "0c".repeat(32);
export const Z: Component4 = ["z", "4d", "01", []];
export const AA: Component4 = ["aa", "4d", "01", []];

// ---------------------------------------------------------------------------------------------
// A small typed order for the values used here (01 §1): Text and Ref by octets, Bool false first,
// Number by value, Option None first, a Set as its ascending sequence (a proper prefix first), a
// record by its fields in name order.

export type HV =
  | { readonly k: "text"; readonly v: string } | { readonly k: "ref"; readonly v: string } | { readonly k: "bool"; readonly v: boolean }
  | { readonly k: "num"; readonly n: bigint; readonly d: bigint } | { readonly k: "opt"; readonly v: HV | null }
  | { readonly k: "seq"; readonly v: readonly HV[] } | { readonly k: "rec"; readonly v: readonly HV[] }
  | { readonly k: "target"; readonly tag: number; readonly v: HV };
const octets = (a: Buffer, b: Buffer) => Buffer.compare(a, b);
export function cmp(a: HV, b: HV): number {
  switch (a.k) {
    case "text": return octets(Buffer.from(a.v, "utf8"), Buffer.from((b as typeof a).v, "utf8"));
    case "ref": return octets(Buffer.from(a.v, "hex"), Buffer.from((b as typeof a).v, "hex"));
    case "bool": return Number(a.v) - Number((b as typeof a).v);
    case "num": {
      const y = b as typeof a;
      const l = a.n * y.d;
      const r = y.n * a.d;
      return l < r ? -1 : l > r ? 1 : 0;
    }
    case "opt": {
      const y = b as typeof a;
      if (a.v === null || y.v === null) return (a.v === null ? 0 : 1) - (y.v === null ? 0 : 1);
      return cmp(a.v, y.v);
    }
    case "target": {
      const y = b as typeof a;
      return a.tag !== y.tag ? a.tag - y.tag : cmp(a.v, y.v);
    }
    case "seq":
    case "rec": {
      const y = (b as typeof a).v;
      for (let i = 0; i < Math.min(a.v.length, y.length); i += 1) {
        const c = cmp(a.v[i]!, y[i]!);
        if (c !== 0) return c;
      }
      return a.v.length - y.length;
    }
  }
}
export const hText = (v: string): HV => ({ k: "text", v });
export const hRef = (v: string): HV => ({ k: "ref", v });
export const hSet = (xs: readonly HV[]): HV => ({ k: "seq", v: xs.slice().sort(cmp) });

// ---------------------------------------------------------------------------------------------
// The incoming rows supplied for one Pointer, and entries of one component

/** One supplied Pointer: its citing Ref, role, target, position n/d and context (null for None). */
export interface Ptr {
  readonly source: string;
  readonly role: string;
  readonly target: string;
  readonly n: bigint;
  readonly d: bigint;
  readonly context: string | null;
}
export const ptrOrder = (p: Ptr): HV => ({
  k: "rec", v: [
    { k: "opt", v: p.context === null ? null : hText(p.context) }, { k: "num", n: p.n, d: p.d }, hRef(p.source), hText(p.role),
    { k: "target", tag: 6, v: hRef(p.target) },
  ],
});
export const ptrHex = (p: Ptr) => pointer(p.context, ar(int(p.n), int(p.d)), p.source, p.role, tg.ref(p.target));

export const RESP_T = ar("0d", rec(["key", RT], ["value", POINTER_T]));
export const keyHex = (role: string, target: string) => incomingKey({ role, target: tg.ref(target) });
/** The entry of one component for (role, target): every supplied Pointer with that role and target, in Pointer order. */
export function incomingEntry(name: string, role: string, target: string, pointers: readonly Ptr[]): Entry {
  const key = keyHex(role, target);
  const rows = pointers.filter((p) => p.role === role && p.target === target).sort((x, y) => cmp(ptrOrder(x), ptrOrder(y)));
  return {
    name, index: "incoming", key: pair(RT, key), issuers: [[K, true]], qualification: "01",
    response: pair(RESP_T, ar(...rows.map((p) => ar(key, ptrHex(p))))),
  };
}
/** Table order: name, index, then the encoded key pair (lowercase hex orders as unsigned octets, a prefix first). */
export const tableOrder = (es: readonly Entry[]) => es.slice().sort((x, y) =>
  x.name !== y.name ? (Buffer.compare(Buffer.from(x.name), Buffer.from(y.name))) : x.index !== y.index ? (x.index < y.index ? -1 : 1) : x.key < y.key ? -1 : x.key > y.key ? 1 : 0);

// ---------------------------------------------------------------------------------------------
// A hand model of correct (08 §§3–6) for a matching-only rule on supplied rows

export type Disposition = "ignore" | "dispute" | "suppress";
export interface ModelPair {
  readonly source: string;
  readonly target: string;
  /** Distinct Pointers in Pointer order. */
  readonly members: readonly Ptr[];
  readonly disposition: Disposition;
  readonly effective: boolean;
}
export interface Model {
  /** Reached Refs in traversal order, D first. */
  readonly reached: readonly string[];
  readonly visited: readonly string[];
  /** Pairs in encounter order. */
  readonly pairs: readonly ModelPair[];
  readonly cycle: boolean;
  readonly standing: ReadonlyMap<string, boolean>;
  readonly survivors: readonly string[];
}
/**
 * At each reached t, for every role in typed order and every component of S in slot order, the
 * supplied rows of (role, t) in Pointer order; one pair per citing source in first encounter
 * order; each pair judged once by `decide` on its distinct members; an admitted source appended
 * on first reach. Then Kahn's layers over the admitted edges, or a cycle.
 */
export function model(D: readonly string[], roles: readonly string[], components: readonly (readonly Ptr[])[],
  decide: (members: readonly Ptr[]) => Disposition): Model {
  const sortedRoles = roles.slice().sort((x, y) => cmp(hText(x), hText(y)));
  const reached = D.slice().sort((x, y) => cmp(hRef(x), hRef(y)));
  const visited: string[] = [];
  const pairs: { source: string; target: string; members: Ptr[]; disposition: Disposition }[] = [];
  for (let i = 0; sortedRoles.length > 0 && i < reached.length; i += 1) {
    const t = reached[i]!;
    visited.push(t);
    const order: string[] = [];
    const groups = new Map<string, Ptr[]>();
    for (const role of sortedRoles) {
      for (const comp of components) {
        const rows = comp.filter((p) => p.role === role && p.target === t).sort((x, y) => cmp(ptrOrder(x), ptrOrder(y)));
        for (const p of rows) {
          if (!groups.has(p.source)) {
            groups.set(p.source, []);
            order.push(p.source);
          }
          const g = groups.get(p.source)!;
          if (!g.some((q) => cmp(ptrOrder(q), ptrOrder(p)) === 0)) g.push(p);
        }
      }
    }
    for (const n of order) {
      const members = groups.get(n)!.sort((x, y) => cmp(ptrOrder(x), ptrOrder(y)));
      const disposition = decide(members);
      pairs.push({ source: n, target: t, members, disposition });
      if (disposition !== "ignore" && !reached.includes(n)) reached.push(n);
    }
  }
  // Standing by layers: sources before targets.
  const admitted = pairs.filter((p) => p.disposition !== "ignore");
  const standing = new Map<string, boolean>();
  let progress = true;
  while (progress) {
    progress = false;
    for (const t of reached) {
      if (standing.has(t)) continue;
      const incoming = admitted.filter((p) => p.target === t);
      if (!incoming.every((p) => standing.has(p.source))) continue;
      standing.set(t, !incoming.some((p) => p.disposition === "suppress" && standing.get(p.source) === true));
      progress = true;
    }
  }
  const cycle = standing.size < reached.length;
  return {
    reached, visited, cycle, standing,
    pairs: pairs.map((p) => ({ ...p, effective: p.disposition !== "ignore" && standing.get(p.source) === true })),
    survivors: D.filter((r) => standing.get(r) === true),
  };
}

/** The three ports of a model by hand, as payload hex in typed order: survivors, causes, decisions. */
export function ports(m: Model): readonly [string, string, string] {
  const survivors = m.survivors.slice().sort((x, y) => cmp(hRef(x), hRef(y))).map((r) => ar(bs(r)));
  const causes = m.reached.map((t) => {
    const eff = m.pairs.filter((p) => p.target === t && p.effective);
    const disputes = eff.filter((p) => p.disposition === "dispute").map((p) => p.source).sort();
    const suppressors = eff.filter((p) => p.disposition === "suppress").map((p) => p.source).sort();
    return { order: { k: "rec", v: [hSet(disputes.map(hRef)), hSet(suppressors.map(hRef)), hRef(t)] } as HV,
      hex: ar(ar(...disputes.map(bs)), ar(...suppressors.map(bs)), bs(t)) };
  }).sort((x, y) => cmp(x.order, y.order)).map((x) => x.hex);
  const decisions = m.pairs.map((p) => ({
    order: { k: "rec", v: [hText(p.disposition), { k: "bool", v: p.effective }, hRef(p.source), hRef(p.target)] } as HV,
    hex: ar(tx(p.disposition), p.effective ? "f5" : "f4", bs(p.source), bs(p.target)),
  })).sort((x, y) => cmp(x.order, y.order)).map((x) => x.hex);
  return [ar(...survivors), ar(...causes), ar(...decisions)];
}

// ---------------------------------------------------------------------------------------------
// §§21–23: one Review claim

export interface ReviewCase {
  readonly act: boolean;
  readonly D: readonly string[];
  readonly roles: readonly string[];
  /** Pointers supplied by each component of u, in slot order. */
  readonly components: readonly (readonly Ptr[])[];
  readonly slot?: readonly Component4[];
  /** Results to claim instead of the true ones. */
  readonly claim?: readonly [string, string, string];
  /** Entries to supply instead of exactly the reached questions. */
  readonly entries?: readonly Entry[];
  readonly program?: string;
}
export const reviewDecide = (act: boolean, suppressRole = "s") => (members: readonly Ptr[]): Disposition =>
  act && members.some((p) => p.role === suppressRole) ? "suppress" : members.some((p) => p.role === "d") ? "dispute" : "ignore";
export const reviewModel = (c: ReviewCase, suppressRole = "s") => model(c.D, c.roles, c.components, reviewDecide(c.act, suppressRole));
/** Exactly the reached questions: one entry per visited t, role and component of the slot. */
export function reachedEntries(c: ReviewCase, m: Model): Entry[] {
  const slot = c.slot ?? [Z];
  const out: Entry[] = [];
  for (const t of m.visited) for (const role of c.roles) slot.forEach(([name], j) => out.push(incomingEntry(name, role, t, c.components[j]!)));
  return out;
}
export const EMPTY_PORTS: readonly [string, string, string] = ["80", "80", "80"];
export function reviewClaim(c: ReviewCase): string {
  const m = reviewModel(c);
  const [survivors, causes, decisions] = c.claim ?? (m.cycle ? EMPTY_PORTS : ports(m));
  return item({
    pin: sha(c.program ?? REVIEW), publications: [], at: 5,
    args: [
      [1, pair(SEEDS_T, ar(...c.D.slice().sort().map((r) => ar(bs(r)))))], [2, pair("00", c.act ? "f5" : "f4")],
      [3, pair(ROLES_T, ar(...c.roles.slice().sort((x, y) => cmp(hText(x), hText(y))).map((r) => ar(tx(r)))))],
    ],
    slots: [c.slot ?? [Z]], restrictions: [], requests: tableOrder(c.entries ?? reachedEntries(c, m)),
    outputs: record([["survivors", SEEDS_T, survivors]]),
    candidates: record([["causes", CAUSES_T, causes], ["decisions", DECISIONS_T, decisions]]),
  });
}

/** §21: the four possible pairs; digit 0 none, 1 a d Pointer at 2i, 2 an s Pointer at 2i + 1, 3 both. */
export const PAIRS: readonly (readonly [source: string, target: string])[] = [[B, A], [C, A], [C, B], [B, C]];
export function gridPointers(digits: string): Ptr[] {
  const out: Ptr[] = [];
  PAIRS.forEach(([source, target], i) => {
    const d = Number(digits[i]);
    if (d & 1) out.push({ source, target, role: "d", n: BigInt(2 * i), d: 1n, context: null });
    if (d & 2) out.push({ source, target, role: "s", n: BigInt(2 * i + 1), d: 1n, context: null });
  });
  return out;
}
export const gridCase = (act: boolean, digits: string): ReviewCase => ({ act, D: [A], roles: ["d", "s"], components: [gridPointers(digits)] });
export const gridDigits = (): string[] => Array.from({ length: 256 }, (_, x) => x.toString(4).padStart(4, "0"));

// ---------------------------------------------------------------------------------------------
// Both: reads before and after two corrections on one answer, an idle sibling and a consumer

export const KEYS_T = ar("0d", INCOMING_T.rt);
export const RULE_B = ruleOf([[roleTest("d"), "suppress"]], "dispute");
export const BOTH = program({
  params: [decl.param("D", "relation", SEEDS_T), decl.param("act", "value", "00"), decl.param("roles", "relation", ROLES_T), decl.param("keys", "relation", KEYS_T)],
  slots: [decl.slot("u")],
  instructions: [
    decl.ins("r0", I_.read("u", "incoming", opd("keys"))),
    decl.ins("fix1", correctOp(opd("D"), "u", opd("roles"), "u", "u", REVIEW_RULE())),
    decl.ins("fix2", correctOp(opd("D"), "u", opd("roles"), "u", "u", RULE_B)),
    decl.ins("r1", I_.read("u", "incoming", opd("keys"))),
    decl.ins("idle", correctOp(opd("D"), "u", opd("roles"), "u", "u", RULE_B)),
    decl.ins("down", I_.where(opd("fix2", "decisions"), X.field(X.row, "effective"))),
  ],
  outputs: [
    decl.out("a", SEEDS_T, opd("fix1", "survivors")), decl.out("b", CAUSES_T, opd("fix2", "causes")),
    decl.out("down", DECISIONS_T, opd("down", "rows")), decl.out("r0", RESP_T, opd("r0", "rows")), decl.out("r1", RESP_T, opd("r1", "rows")),
    decl.out("unused", SEEDS_T, opd("idle", "survivors")),
  ],
});

/** B → A with a d Pointer: fix1 (Review, act true) disputes, fix2 suppresses; the true results of each. */
export function bothClaim(): string {
    const ptrs = gridPointers("1000"); // B → A with a d Pointer.
    // fix1 (Review, act true): d disputes, B reached, B has no rows. fix2: d suppresses.
    const decideB = (ms: readonly Ptr[]) => (ms.some((x) => x.role === "d") ? "suppress" as const : "dispute" as const);
    const m1 = model([A], ["d", "s"], [ptrs], reviewDecide(true));
    const m2 = model([A], ["d", "s"], [ptrs], decideB);
    const entries = tableOrder(m1.visited.flatMap((t) => ["d", "s"].map((r) => incomingEntry("z", r, t, ptrs))));
    const keyArg = pair(KEYS_T, ar(keyHex("d", A)));
    const [s1] = ports(m1);
    const [, c2, d2] = ports(m2);
    // down: the effective rows of fix2's decisions. Only B → A, effective.
    const r0 = ar(ar(keyHex("d", A), ar("80", ar("00", "01"), bs(B), tx("d"), tg.ref(A))));
    const claim = item({
      pin: sha(BOTH), publications: [], at: 5,
      args: [[0, pair(SEEDS_T, ar(ar(bs(A))))], [1, pair("00", "f5")], [2, pair(ROLES_T, ar(ar(tx("d")), ar(tx("s"))))], [3, keyArg]],
      slots: [[Z]], restrictions: [], requests: entries,
      outputs: record([["a", SEEDS_T, s1], ["b", CAUSES_T, c2], ["down", DECISIONS_T, d2], ["r0", RESP_T, r0], ["r1", RESP_T, r0]]),
      candidates: record([]),
    });
  return claim;
}
