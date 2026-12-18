// Slice 4.11 (docs/alg2/4-11-basis-inputs.md), evidence 1: the four grids of vectors/alg2/basis.md
// §§13–15 and Gate. Each claim is assembled by the hand encoder of ./basis-fixture.ts and decoded
// afresh at its own digest. Each decision is derived below from the text of the cases, before the
// witness runs; both published concatenations of every grid are checked on the hand-built claims
// first, then every individual decision of the witness is compared with the derivation.
//
// Why can a claim that no run could produce still decode? The 4.9 reader checks shape alone: Relay
// with K's Filter at import path [1], an extra argument or a restriction on an idle call is a
// well-formed item. Only the program closure shows that Relay has one import, that z is never
// mentioned and that the call is not demanded.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, test } from "node:test";
import { inputsComponent, inputsInstance, inputsInstances, inputsMember, inputsSlot } from "../src/inputs.ts";
import type { Restriction } from "../src/program.ts";
import {
  A_REF, BODY_T, E_PAIR, entry, inspectedSpec, J, L, O_EMPTY, O_ONE, pair, R_ARG, R_T, S_SPEC, responseT, type BasisSpec, type Component4,
} from "./basis-fixture.ts";
import {
  A_SPEC as BODY_A, ar, ctxP, header, INCOMING_T, pointer, POINTER_T, refKey, tg, tx,
} from "./hand.ts";
import { described, item, record, sha, verdict, WINDOW_GRAPH, WINDOW_ITEMS, windowInputs } from "./inputs-fixture.ts";
import { graphOf, lazyValue } from "./restrictions-helpers.ts";
import { FILTER, K_FILTER_REF, RELAY, RELAY_LABELS } from "./root-fixture.ts";
import { checkItem, produce, R_PROGRAM, GATE, aPair, boolPair, numberPair, A_T } from "./produce-fixture.ts";

const R_GRAPH = lazyValue(() => graphOf(R_PROGRAM, []));
const RELAY_GRAPH = lazyValue(() => graphOf(RELAY, [FILTER]));

/** Concatenate whole items without separators: octets and SHA-256. */
function concatenation(items: readonly string[]): readonly [number, string] {
  const h = createHash("sha256");
  let octets = 0;
  for (const x of items) {
    const b = Buffer.from(x, "hex");
    octets += b.length;
    h.update(b);
  }
  return [octets, h.digest("hex")];
}

// ---------------------------------------------------------------------------------------------
// §13 Gate

const GATE_GRAPH = lazyValue(() => graphOf(GATE, []));
const GATE_PIN = sha(GATE);
const ON = (b: boolean) => [0, boolPair(b)] as const;
const IN = (rows: readonly number[]) => [1, aPair(rows)] as const;
const LIMIT = (n: number) => [2, numberPair(n)] as const;
/** One Gate claim: the selection, the arguments, and each selected relation by hand. */
const gateClaim = (sel: "kept" | "input", args: readonly (readonly [number, string])[], value: readonly number[]): string => {
  const payload = ar(...value.map((n) => ar(ar(n < 24 ? n.toString(16).padStart(2, "0") : "18" + n.toString(16), "01"))));
  return item({
    pin: GATE_PIN, publications: [], at: null, args, slots: [], restrictions: [], requests: [],
    outputs: record([[sel, A_T, payload]]), candidates: record([]),
  });
};
// The seven published rows of §9: select, on, a, limit, the selected relation.
const GATE_ROWS = [
  ["kept", false, [6], 5, [6]], ["kept", false, [6], 6, [6]], ["kept", true, [], 5, []], ["kept", true, [], 6, []],
  ["input", true, [6], 5, [6]], ["kept", true, [6], 5, [6]], ["kept", true, [6], 6, []],
] as const;
const gateDigests = [
  "5818e515c614cda78d98dbe1e03bf550060cd50cc084e502494fa8bfe9aa5253", "19d3cbdd057f45397ebb8366a548b40fbcff6b280c615eef381dee2b3e9a8734",
  "7c05b6379d8fd26240bd89ea3114ac6bb81af257729dee1552d982a95ec59865", "065e43e44f5a4fab536874e2be4068385a70a30c56e8cc0598317133783b0ba6",
  "bcb196def0d4862fdb1cecc16b1f427700e76acfd57546d56b228b440a713425", "67d53431ff6c994c58a508fbb84e0ba260243f4eb836efaafbef3bc0e989c1de",
  "f03b7a95d8a4337d079ca205880d5aabba0572bf4eb89d6d0bb8441dbf175307",
];

describe("§13 Gate: which arguments can belong to this selection?", () => {
  // By hand: kept demands f, whose predicate mentions on and limit and whose operand is a; input
  // exports a directly. So kept needs 0, 1 and 2 and input needs 1 alone, whatever the rows.
  const argsOf = (sel: string, on: boolean, a: readonly number[], limit: number) =>
    sel === "kept" ? [ON(on), IN(a), LIMIT(limit)] : [IN(a)];
  test("every published row rebuilds by hand to its digest and passes", () => {
    GATE_ROWS.forEach(([sel, on, a, limit, kept], i) => {
      const h = gateClaim(sel, argsOf(sel, on, a, limit), kept);
      assert.equal(sha(h), gateDigests[i]);
      assert.equal(verdict(h, GATE_GRAPH()), "pass", `row ${i + 1}`);
    });
  });
  test("rows 1 and 3 without limit fail although no comparison runs; row 5 fails without a or with on added", () => {
    for (const i of [0, 2]) {
      const [sel, on, a, , kept] = GATE_ROWS[i]!;
      assert.equal(verdict(gateClaim(sel, [ON(on), IN(a)], kept), GATE_GRAPH()), "fail", `row ${i + 1} without limit`);
    }
    assert.equal(verdict(gateClaim("input", [], [6]), GATE_GRAPH()), "fail");
    assert.equal(verdict(gateClaim("input", [ON(true), IN([6])], [6]), GATE_GRAPH()), "fail");
    // Renumbering after the gap: a at ordinal 0 is a different parameter.
    assert.equal(verdict(gateClaim("input", [[0, aPair([6])]], [6]), GATE_GRAPH()), "fail");
  });
  test("row 5 with an empty input of its declared type passes: only the calculation compares the result", () => {
    assert.equal(verdict(gateClaim("input", [IN([6])], []), GATE_GRAPH()), "pass");
    // A relation of another type is refused at once.
    const wrong = item({
      pin: GATE_PIN, publications: [], at: null, args: [IN([6])], slots: [], restrictions: [], requests: [],
      outputs: record([["input", R_T, "80"]]), candidates: record([]),
    });
    assert.equal(verdict(wrong, GATE_GRAPH()), "fail");
  });
});

// ---------------------------------------------------------------------------------------------
// §13 Relay: 2,080 claims

const RELAY_PIN = sha(RELAY);
const A_C: Component4 = ["A", "53", "01", []];
const B_C: Component4 = ["B", "53", "02", []];
/** C's complete scope (invocations §14): boundary 03 and the cutoff (≤, −1, false). */
const toC = (parent: number) => [parent, "C", "03", [[1, -1n, false]]] as const;
const RESTRICTION_CHOICES: readonly (readonly Restriction[] | readonly unknown[])[] = [
  [], [[[1], 0, [toC(0)]]], [[[1], 0, [toC(1)]]], [[[1], 0, [[0], [1]]]],
];
const BOTH_ROWS = ar(ar("f4"), ar("f5"));
const TRUE_ROW = ar(ar("f5"));

/** The 65 assignments of invocations §15 in their order: four digits, lexicographic, at least one 1. */
function assignments(): number[][] {
  const out: number[][] = [];
  for (let n = 0; n < 81; n += 1) {
    const d = [Math.floor(n / 27) % 3, Math.floor(n / 9) % 3, Math.floor(n / 3) % 3, n % 3];
    if (d.includes(1)) out.push(d);
  }
  return out;
}
const relayRecord = (d: readonly number[], digit: number) => record(
  RELAY_LABELS.map((label, k) => [label, d[k]!] as const)
    .filter(([, x]) => x === digit)
    .map(([label]) => [label, R_T, label === "zulu" || label === "alpha" ? BOTH_ROWS : TRUE_ROW] as const)
    .sort(([a], [b]) => (a < b ? -1 : 1)),
);
function relayClaim(d: readonly number[], args: number, restriction: number, path: number): string {
  const argChoices = [[], [[0, "8200f4"]], [[1, R_ARG]], [[0, "8200f4"], [1, R_ARG]]] as const;
  return item({
    pin: RELAY_PIN, publications: [[[path], K_FILTER_REF]], at: 0, args: argChoices[args]!, slots: [[A_C, B_C]],
    restrictions: RESTRICTION_CHOICES[restriction] as never, requests: [],
    outputs: relayRecord(d, 1), candidates: relayRecord(d, 2),
  });
}
/**
 * By hand (09 §5, 14 §3): every answer demands r, directly or through f; z is never mentioned; only
 * late or early as an answer demands the call; a designated call port needs that demand; Relay has
 * one import, so path [1] has no edge; an idle call takes no restriction; an active one takes any
 * change of its slot but never an explicit retention of the whole list.
 */
function relayPasses(d: readonly number[], args: number, restriction: number, path: number): boolean {
  const active = d[2] === 1 || d[3] === 1;
  const designatesCall = d[2] === 2 || d[3] === 2;
  if (designatesCall && !active) return false;
  if (args !== 2 || path !== 0) return false;
  return active ? restriction !== 3 : restriction === 0;
}

describe("§13 Relay: 2,080 claims, 140 pass", () => {
  test("by hand: the counts and both published concatenations", () => {
    const all: string[] = [];
    const passing: string[] = [];
    let idle = 0;
    let active = 0;
    let designated = 0;
    for (const d of assignments()) {
      const isActive = d[2] === 1 || d[3] === 1;
      if (!isActive && (d[2] === 2 || d[3] === 2)) designated += 1;
      else if (isActive) active += 1;
      else idle += 1;
      for (let a = 0; a < 4; a += 1) for (let r = 0; r < 4; r += 1) for (let p = 0; p < 2; p += 1) {
        const h = relayClaim(d, a, r, p);
        all.push(h);
        if (relayPasses(d, a, r, p)) passing.push(h);
      }
    }
    assert.deepEqual([assignments().length, designated, idle, active], [65, 15, 5, 45]);
    assert.deepEqual([all.length, passing.length], [2080, 140]);
    assert.deepEqual(concatenation(all), [442_584, "b5c13a88a53197fba2cefa0635354802a13e687e802aba483e2f3066b25f1a2c"]);
    assert.deepEqual(concatenation(passing), [30_834, "db0d00a7a29b652cb83e83e7533117308d597d0410a514571a5457cc8e8e62a4"]);
  });
  test("every claim decodes afresh and the witness agrees with each derived decision", () => {
    const graph = RELAY_GRAPH();
    let n = 0;
    for (const d of assignments()) {
      for (let a = 0; a < 4; a += 1) for (let r = 0; r < 4; r += 1) for (let p = 0; p < 2; p += 1) {
        const expected = relayPasses(d, a, r, p) ? "pass" : "fail";
        assert.equal(verdict(relayClaim(d, a, r, p), graph), expected, `${d.join("")} args ${a} restriction ${r} path ${p}`);
        n += 1;
      }
    }
    assert.equal(n, 2080);
  });
  test("the 135 active items: Filter at 1 and its instruction 0, the argument from Relay's 0, A and B unchanged, C with its own parent link", () => {
    const graph = RELAY_GRAPH();
    let seen = 0;
    for (const d of assignments()) {
      if (!(d[2] === 1 || d[3] === 1)) continue;
      for (const r of [0, 1, 2]) {
        const i = described(relayClaim(d, 2, r, 0), graph);
        seen += 1;
        assert.equal(inputsInstances(i), 2);
        const top = inputsInstance(i, 0);
        const child = inputsInstance(i, 1);
        assert.deepEqual([top.marked, top.children, top.parameters], [[0, 1], [[1, 1]], [1]]);
        assert.deepEqual([child.parent, child.call, child.path, child.marked, child.requested], [0, 1, [1], [0], [0]]);
        assert.equal(inputsSlot(i, 1, 0).caller, 0);
        const names = (x: number, j: number) => Array.from({ length: inputsSlot(i, x, j).length }, (_, p) => {
          const m = inputsMember(i, x, j, p);
          return [inputsComponent(i, m.component).name, m.parent];
        });
        if (r === 0) assert.deepEqual(names(1, 0), [["A", 0], ["B", 1]]);
        else assert.deepEqual(names(1, 0), [["C", r - 1]]);
        assert.equal(inputsSlot(i, 1, 0).restriction, r === 0 ? -1 : 0);
      }
    }
    assert.equal(seen, 135);
  });
});

// ---------------------------------------------------------------------------------------------
// §14 Window: 189 claims

const D_SCOPE = (parent: number, boundary: string) => [parent, "D", boundary, []] as const;
/** Choices 1–3 of §14, each with null for an absent restriction. */
const MAPS = [null, [[[2], 2, [[0]]]], [[[2], 2, [[1]]]]] as const;
const CHANGES = [null, [[[2], 3, [D_SCOPE(0, "03")]]], [[[2], 3, [D_SCOPE(1, "03")]]]] as const;
const BACK = [null, ...[0, 1].flatMap((p) => ["03", "04", "01"].map((b) => [[[2, 1], 1, [D_SCOPE(p, b)]]]))] as const;
const windowClaim = (base: BasisSpec, m: number, c: number, k: number) =>
  item({ ...base, restrictions: [...(MAPS[m] ?? []), ...(CHANGES[c] ?? []), ...(BACK[k] ?? [])] as never });
/**
 * By hand: catalog is (A, M), A at source 41 and M at 4d, both boundary 01, no cutoffs. maps keeps
 * (A, M), (A) or (M); changes is (A, M) or narrows one of them to D at 03. The check slot at 2/1 is
 * mapped from maps first, so its position 0 is A, A or M. A narrowing must change the boundary
 * (01 changes nothing) and its position must exist. With original alone the call is idle and takes
 * no restriction. Otherwise D must exist for its entries and every D shares one source and boundary.
 */
function windowPasses(original: boolean, m: number, c: number, k: number): boolean {
  if (original) return m === 0 && c === 0 && k === 0;
  const scope = { A: { src: "41", b: "01" }, M: { src: "4d", b: "01" } } as const;
  const maps = m === 0 ? (["A", "M"] as const) : m === 1 ? (["A"] as const) : (["M"] as const);
  const ds: { src: string; b: string }[] = [];
  if (c > 0) ds.push({ src: scope[c === 1 ? "A" : "M"].src, b: "03" });
  if (k > 0) {
    const pos = k <= 3 ? 0 : 1;
    const b = ["03", "04", "01"][(k - 1) % 3]!;
    if (pos >= maps.length) return false;
    const from = scope[maps[pos]!];
    if (b === from.b) return false;
    ds.push({ src: from.src, b });
  }
  if (ds.length === 0) return false;
  return ds.every((x) => x.src === ds[0]!.src && x.b === ds[0]!.b);
}

describe("§14 Window: where did D come from?", () => {
  const bases = lazyValue(() => (["both", "limited", "original"] as const).map((k) => {
    const w = WINDOW_ITEMS[k];
    const b = checkItem(produce(windowInputs(w.answers)).r, w.octets, w.digest);
    return { key: k, spec: inspectedSpec(b), item: b };
  }));
  test("by hand: 18 of 63 choices per active selection, six, eight and four by narrowings; both published concatenations", () => {
    const all: string[] = [];
    const passing: string[] = [];
    for (const { key, spec } of bases()) {
      const kinds = { second: 0, third: 0, both: 0 };
      let pass = 0;
      for (let m = 0; m < 3; m += 1) for (let c = 0; c < 3; c += 1) for (let k = 0; k < 7; k += 1) {
        const h = windowClaim(spec, m, c, k);
        all.push(h);
        if (!windowPasses(key === "original", m, c, k)) continue;
        passing.push(h);
        pass += 1;
        if (c > 0 && k > 0) kinds.both += 1;
        else if (c > 0) kinds.second += 1;
        else if (k > 0) kinds.third += 1;
      }
      assert.equal(pass, key === "original" ? 1 : 18);
      if (key !== "original") assert.deepEqual(kinds, { second: 6, third: 8, both: 4 });
    }
    assert.deepEqual([all.length, passing.length], [189, 37]);
    assert.deepEqual(concatenation(all), [371_223, "2e92cdd4cebe1036803280a8b0bca8c2331a5c96059c52035544048d6b910f3c"]);
    assert.deepEqual(concatenation(passing), [78_848, "3079b1f3e2d4ed1c7f7e465bb2108c39ce9b81121b34f06d9dd0210095dc7c86"]);
  });
  test("every claim decodes afresh and the witness agrees with each derived decision; Parent and both Compares when limited is needed", () => {
    const graph = WINDOW_GRAPH();
    for (const { key, spec } of bases()) {
      for (let m = 0; m < 3; m += 1) for (let c = 0; c < 3; c += 1) for (let k = 0; k < 7; k += 1) {
        const pass = windowPasses(key === "original", m, c, k);
        const h = windowClaim(spec, m, c, k);
        assert.equal(verdict(h, graph), pass ? "pass" : "fail", `${key} ${m}${c}${k}`);
        if (!pass) continue;
        const i = described(h, graph);
        const paths = Array.from({ length: inputsInstances(i) }, (_, x) => inputsInstance(i, x).path.join("/"));
        assert.deepEqual(paths, key === "original" ? [""] : ["", "2", "2/0", "2/1"]);
      }
    }
  });
  test("the unedited item: D at 2/1 in look through changes to catalog 1, in check through maps 0 to catalog 1; two derivations, one component", () => {
    const i = described(bases()[0]!.item, WINDOW_GRAPH());
    const name = (x: number, j: number, p: number) => inputsComponent(i, inputsMember(i, x, j, p).component).name;
    // Instances in preorder: root 0, Parent 1 at [2], Compare 2 at [2,0], Compare 3 at [2,1].
    assert.deepEqual(inputsInstance(i, 3).path, [2, 1]);
    // look (slot 0) ← changes (Parent slot 3), unchanged: position 0 → changes 0 → catalog 1.
    assert.deepEqual([inputsSlot(i, 3, 0), inputsMember(i, 3, 0, 0).parent], [{ length: 1, caller: 3, restriction: -1 }, 0]);
    assert.deepEqual([inputsSlot(i, 1, 3).caller, inputsMember(i, 1, 3, 0).parent, name(1, 3, 0)], [2, 1, "D"]);
    // check (slot 1) ← maps (Parent slot 2) narrowed at its 0: maps 0 → catalog 1 (M).
    assert.deepEqual([inputsSlot(i, 3, 1).caller, inputsSlot(i, 3, 1).restriction, inputsMember(i, 3, 1, 0).parent, name(3, 1, 0)], [2, 2, 0, "D"]);
    assert.deepEqual([inputsSlot(i, 1, 2).restriction, inputsMember(i, 1, 2, 0).parent, name(1, 2, 0)], [0, 1, "M"]);
    assert.deepEqual([name(0, 2, 1), inputsMember(i, 0, 2, 1).parent], ["M", -1]);
    // Both narrowings reach one component D: one projected component, two parent links.
    assert.equal(inputsMember(i, 3, 1, 0).component, inputsMember(i, 1, 3, 0).component);
    const d = inputsComponent(i, inputsMember(i, 3, 1, 0).component);
    assert.deepEqual([Buffer.from(d.source).toString("hex"), Buffer.from(d.boundary).toString("hex"), d.origin], ["4d", "03", { kind: "restriction", restriction: 1, retained: 0 }]);
  });
  test("remove just maps: the last narrowing inherits A's source and fails; its parent 1 restores agreement", () => {
    const spec = bases()[0]!.spec;
    const [, changes, back] = spec.restrictions;
    assert.equal(verdict(item({ ...spec, restrictions: [changes!, back!] }), WINDOW_GRAPH()), "fail");
    const repaired: Restriction = [[2, 1], 1, [[1, "D", "03", []]]] as never;
    assert.equal(verdict(item({ ...spec, restrictions: [changes!, repaired] as never }), WINDOW_GRAPH()), "pass");
  });
});

// ---------------------------------------------------------------------------------------------
// §15 Header and incoming grids

const H_ROW = (key: string, value: string) => ar(key, value);
const RESPONSES = [
  E_PAIR,
  pair(BODY_T, ar(H_ROW(refKey(A_REF), header(A_REF, BODY_A)))),
  pair(BODY_T, ar(H_ROW(refKey(A_REF), header(A_REF, BODY_A, { author: J })))),
  pair(BODY_T, ar(H_ROW(refKey("00".repeat(32)), header(A_REF, BODY_A)))),
  pair(BODY_T, ar(H_ROW(refKey(A_REF), header("00".repeat(32), BODY_A)))),
];
const M_C: Component4 = ["M", L[1], L[2], L[3]];
const headerClaim = (l: number, m: number) => item({
  ...S_SPEC, slots: [[L, M_C]],
  requests: [entry({ response: RESPONSES[l]! }), entry({ name: "M", response: RESPONSES[m]! })],
  outputs: l === 0 && m === 0 ? O_EMPTY : O_ONE,
});
/** By hand: 4 and 5 break the row's own match; otherwise only two different Headers at A's Ref fail. */
const headerPasses = (l: number, m: number) => l < 3 && m < 3 && !((l === 1 && m === 2) || (l === 2 && m === 1));

const POS = ar("00", "01");
const ZERO = "00".repeat(32);
const CONTEXTS = [undefined, null, "", "c"] as const;
const ROLES = [undefined, "r", "R"] as const;
const VERSIONS = ["0", "1"] as const;
const ext = (v: string) => tg.ext("s", "l", v);
function incomingClaim(kc: number, kr: number, kv: number, pc: number, pr: number, pv: number): string {
  const ctx = CONTEXTS[kc];
  const role = ROLES[kr];
  const keyT = ctx === undefined ? (role === undefined ? INCOMING_T.t : INCOMING_T.rt) : role === undefined ? INCOMING_T.ct : INCOMING_T.crt;
  const k: { context?: string | null; role?: string; target: string } = { target: ext(VERSIONS[kv]!) };
  if (ctx !== undefined) k.context = ctx;
  if (role !== undefined) k.role = role;
  const keyPayload = (() => {
    const parts: string[] = [];
    if (ctx !== undefined) parts.push(ctxP(ctx));
    if (role !== undefined) parts.push(tx(role));
    parts.push(k.target);
    return ar(...parts);
  })();
  const p = pointer([null, "", "c"][pc]!, POS, ZERO, ["r", "R"][pr]!, ext(VERSIONS[pv]!));
  return item({
    ...S_SPEC,
    requests: [entry({ index: "incoming", key: pair(keyT, keyPayload), response: pair(responseT(keyT, POINTER_T), ar(ar(keyPayload, p))) })],
  });
}
/** By hand: the target must equal exactly; a supplied role or context must equal; omission allows any. */
function incomingPasses(kc: number, kr: number, kv: number, pc: number, pr: number, pv: number): boolean {
  const contextOk = kc === 0 || kc - 1 === pc;
  const roleOk = kr === 0 || kr - 1 === pr;
  return contextOk && roleOk && kv === pv;
}

describe("§15 does each row answer its own question?", () => {
  test("Header: by hand 7 of 25 and both published concatenations; the witness agrees with each decision", () => {
    const all: string[] = [];
    const passing: string[] = [];
    for (let l = 0; l < 5; l += 1) for (let m = 0; m < 5; m += 1) {
      all.push(headerClaim(l, m));
      if (headerPasses(l, m)) passing.push(headerClaim(l, m));
    }
    assert.deepEqual([all.length, passing.length], [25, 7]);
    assert.deepEqual(concatenation(all), [20_189, "932ba2efe63e17a6e704421ad507a18cd813ffe88d5208bfe935185cc2576d20"]);
    assert.deepEqual(concatenation(passing), [5265, "08da704c2936282e61385a4f03ce7f38e813d050ba2c1d5d8002b833ab7b920a"]);
    for (let l = 0; l < 5; l += 1) for (let m = 0; m < 5; m += 1) {
      assert.equal(verdict(headerClaim(l, m), R_GRAPH()), headerPasses(l, m) ? "pass" : "fail", `L ${l + 1} M ${m + 1}`);
    }
  });
  test("incoming: by hand 6 × 4 × 2 = 48 of 288 and both published concatenations; the witness agrees with each decision", () => {
    const all: string[] = [];
    const passing: string[] = [];
    const counts = { context: new Set<string>(), role: new Set<string>(), version: new Set<string>() };
    for (let kc = 0; kc < 4; kc += 1) for (let kr = 0; kr < 3; kr += 1) for (let kv = 0; kv < 2; kv += 1) {
      for (let pc = 0; pc < 3; pc += 1) for (let pr = 0; pr < 2; pr += 1) for (let pv = 0; pv < 2; pv += 1) {
        const h = incomingClaim(kc, kr, kv, pc, pr, pv);
        all.push(h);
        if (kc === 0 || kc - 1 === pc) counts.context.add(`${kc}${pc}`);
        if (kr === 0 || kr - 1 === pr) counts.role.add(`${kr}${pr}`);
        if (kv === pv) counts.version.add(`${kv}${pv}`);
        if (incomingPasses(kc, kr, kv, pc, pr, pv)) passing.push(h);
      }
    }
    assert.deepEqual([counts.context.size, counts.role.size, counts.version.size, all.length, passing.length], [6, 4, 2, 288, 48]);
    assert.deepEqual(concatenation(all), [122_976, "ff103dc420dda1546c7d24bab7eae18d57dbb4a5441995052ddad6a58053aec9"]);
    assert.deepEqual(concatenation(passing), [20_016, "b7b723beb8ef6b423b5326b3ee2dfbe4dcaf8a9c431d5a429f51aed839a3d71d"]);
    let contextual = 0;
    for (let kc = 0; kc < 4; kc += 1) for (let kr = 0; kr < 3; kr += 1) for (let kv = 0; kv < 2; kv += 1) {
      for (let pc = 0; pc < 3; pc += 1) for (let pr = 0; pr < 2; pr += 1) for (let pv = 0; pv < 2; pv += 1) {
        const pass = incomingPasses(kc, kr, kv, pc, pr, pv);
        assert.equal(verdict(incomingClaim(kc, kr, kv, pc, pr, pv), R_GRAPH()), pass ? "pass" : "fail", `${kc}${kr}${kv}${pc}${pr}${pv}`);
        // No authored body can give an External target a context; the row check does not ask.
        if (pass && pc > 0) contextual += 1;
      }
    }
    assert.equal(contextual, 32);
  });
});

