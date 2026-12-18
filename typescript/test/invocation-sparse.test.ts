// Slice 4.5 (docs/alg2/4-5-invocation-items.md), evidence 3: §9 sparse paths and large ordinals
// and §10 repeated names of vectors/alg2/invocations.md, plus neighbours at 2^53 and across 2^64
// in each ordinal role. Items come from the hand encoder of ./invocation-fixture.ts. The §9 and
// §10 lengths, digests and counts were reproduced by hand before the witness existed; the §10
// outcomes are predicted here by an independent predicate written from 13 §4 step 3.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { inspectValue } from "../src/value.ts";
import {
  callInstruction, decodeInvocation, identityArgument, identityArguments, identityDigest, invocationAt, invocationBatch,
  invocationCandidates, invocationComponent, invocationComponents, invocationLevel, invocationOutputs, invocationPublication,
  invocationPublications, invocationRestriction, type InvocationIdentity,
} from "../src/invocation.ts";
import {
  B64, callHex, clean, COMP_A, COMP_B, compSA, compZ, E_SPEC, hex, int, NINE, refOf, rebuild, rootHex, sha,
  SPARSE_CUTOFFS, SPARSE_LARGE_SPEC, SPARSE_PATHS, SPARSE_RESTRICTIONS, SPARSE_SPEC, sparseCall, T, TEN, TEN_COMPONENTS, TEN_NAMES,
  tenSpec, unhex, type Component, type Restriction, type RootSpec,
} from "./invocation-fixture.ts";

type Domain = "root" | "call";
const reason = (domain: Domain, h: string, expected?: string) => {
  const d = decodeInvocation(domain, unhex(h), expected === undefined ? undefined : unhex(expected));
  return d.ok ? "decodes" : d.reason;
};
const identity = (domain: Domain, h: string): InvocationIdentity => {
  const d = decodeInvocation(domain, unhex(h));
  assert.ok(d.ok, `decodes: ${d.ok ? "" : d.reason}`);
  assert.equal(rebuild(d.identity), clean(h));
  return d.identity;
};
const root = (s: RootSpec) => reason("root", rootHex(s));
const swap = <X>(xs: readonly X[], i: number): X[] => {
  const out = [...xs];
  [out[i], out[i + 1]] = [out[i + 1]!, out[i]!];
  return out;
};
const repeat = <X>(xs: readonly X[], i: number): X[] => [...xs.slice(0, i + 1), xs[i]!, ...xs.slice(i + 1)];

// ---------------------------------------------------------------------------------------------
// §9

describe("§9 sparse paths and large ordinals", () => {
  const sparse = rootHex(SPARSE_SPEC);
  const call = sparseCall(NINE.root.digest);
  const large = rootHex(SPARSE_LARGE_SPEC);

  test("the three items: lengths, digests, and exact integers, Text and paths on inspection", () => {
    assert.deepEqual([clean(sparse).length / 2, sha(sparse)], [NINE.root.octets, NINE.root.digest]);
    assert.deepEqual([clean(call).length / 2, sha(call)], [NINE.call.octets, NINE.call.digest]);
    assert.deepEqual([clean(large).length / 2, sha(large)], [NINE.large.octets, NINE.large.digest]);
    const r = identity("root", sparse);
    assert.equal(hex(identityDigest(r)), NINE.root.digest);
    assert.equal(invocationPublications(r), 9);
    for (let j = 0; j < 9; j += 1) assert.deepEqual(invocationPublication(r, j), { importPath: [...SPARSE_PATHS[j]!], ref: unhex(refOf(j)) });
    assert.deepEqual(invocationOutputs(r), [0n, T, T + 1n, B64 + 3n]);
    assert.deepEqual(invocationCandidates(r), [1n, B64 - 1n, B64]);
    assert.equal(invocationLevel(r), "basis");
    assert.equal(invocationAt(r), -B64 - 1n);
    assert.equal(invocationBatch(r), true);
    assert.equal(identityArguments(r), 0);
    assert.deepEqual(invocationComponent(r, 0, 1).cutoffs, SPARSE_CUTOFFS.map(([op, t, inc]) => [BigInt(op), BigInt(t), inc]));
    assert.deepEqual(invocationComponent(r, 0, 0).cutoffs, []);
    assert.equal(invocationComponents(r, 1), 1);
    assert.deepEqual(invocationRestriction(r, 0), {
      callPath: [0n], slot: T,
      retained: [{ parent: 0n }, { parent: T, name: "", boundary: unhex("02"), cutoffs: [] }, { parent: T + 1n, name: "\u00e9", boundary: unhex("03"), cutoffs: [] }],
    });
    assert.deepEqual(invocationRestriction(r, 2), { callPath: [0n, 0n], slot: 0n, retained: [{ parent: B64, name: "", boundary: unhex("01"), cutoffs: [] }] });
    const c = identity("call", call);
    assert.equal(callInstruction(c), B64 + 3n);
    assert.deepEqual(inspectValue(identityArgument(c, 0)).value, { kind: "number", numerator: -1n, denominator: 3n });
    assert.deepEqual(inspectValue(identityArgument(c, 1)), { type: { kind: "record", fields: [] }, value: [] });
    const l = identity("root", large);
    assert.deepEqual([2, 3].map((i) => invocationRestriction(l, i).callPath), [[T], [T + 1n]]);
  });

  test("a publication path and a restriction path may spell the same sequence", () => {
    const r = identity("root", sparse);
    assert.deepEqual(invocationPublication(r, 1).importPath, invocationRestriction(r, 0).callPath);
  });

  test("[T+1] replaced by [T] in the second root: two restrictions at one path and slot", () => {
    const s = { ...SPARSE_LARGE_SPEC, restrictions: [...SPARSE_LARGE_SPEC.restrictions.slice(0, 3), [[T], 0, [[0, "A", "01", []]]] as Restriction] };
    assert.equal(root(s), "invalid-invocation");
  });

  test("exchange or repeat adjacent entries in every ordered sequence", () => {
    const pubs = SPARSE_SPEC.publications;
    for (let i = 0; i + 1 < pubs.length; i += 1) {
      assert.equal(root({ ...SPARSE_SPEC, publications: swap(pubs, i) }), "invalid-invocation", `publications ${i}`);
    }
    for (let i = 0; i < pubs.length; i += 1) assert.equal(root({ ...SPARSE_SPEC, publications: repeat(pubs, i) }), "invalid-invocation");
    for (const key of ["outputs", "candidates", "restrictions"] as const) {
      const xs = SPARSE_SPEC[key] as readonly unknown[];
      for (let i = 0; i + 1 < xs.length; i += 1) assert.equal(root({ ...SPARSE_SPEC, [key]: swap(xs, i) }), "invalid-invocation", `${key} ${i}`);
      for (let i = 0; i < xs.length; i += 1) assert.equal(root({ ...SPARSE_SPEC, [key]: repeat(xs, i) }), "invalid-invocation", `${key} repeat ${i}`);
    }
    const first = SPARSE_RESTRICTIONS[0]!;
    const withRetained = (rs: Restriction[2]) => ({ ...SPARSE_SPEC, restrictions: [[first[0], first[1], rs] as Restriction, ...SPARSE_RESTRICTIONS.slice(1)] });
    for (let i = 0; i + 1 < first[2].length; i += 1) assert.equal(root(withRetained(swap(first[2], i))), "invalid-invocation");
    for (let i = 0; i < first[2].length; i += 1) assert.equal(root(withRetained(repeat(first[2], i))), "invalid-invocation");
    const withCutoffs = (cs: Component[3]) => ({ ...SPARSE_SPEC, slots: [[compZ, [compSA[0], compSA[1], compSA[2], cs, compSA[4]] as Component], [compZ]] });
    for (let i = 0; i + 1 < SPARSE_CUTOFFS.length; i += 1) assert.equal(root(withCutoffs(swap(SPARSE_CUTOFFS, i))), "invalid-invocation", `cutoffs ${i}`);
    for (let i = 0; i < SPARSE_CUTOFFS.length; i += 1) assert.equal(root(withCutoffs(repeat(SPARSE_CUTOFFS, i))), "invalid-invocation");
    // The unmodified sequences pass.
    assert.equal(root(SPARSE_SPEC), "decodes");
  });

  test("a candidate equal to a nonadjacent output overlaps", () => {
    assert.equal(root({ ...SPARSE_SPEC, candidates: [T, B64 - 1n, B64] }), "invalid-invocation");
    // Each candidate against each output position, by one ordered pass.
    for (const o of SPARSE_SPEC.outputs) {
      assert.equal(root({ ...SPARSE_SPEC, candidates: [o] }), "invalid-invocation");
      assert.equal(root({ ...SPARSE_SPEC, outputs: [o], candidates: [...SPARSE_SPEC.candidates] }), "decodes");
    }
    assert.equal(root({ ...SPARSE_SPEC, outputs: [5], candidates: [1, 2, 3, 4, 5] }), "invalid-invocation");
    assert.equal(root({ ...SPARSE_SPEC, outputs: [1, 2, 3, 4, 5], candidates: [5] }), "invalid-invocation");
    assert.equal(root({ ...SPARSE_SPEC, outputs: [1, 3, 5], candidates: [0, 2, 4, 6] }), "decodes");
  });

  test("Z and A exchanged is another root; a repeated Z with another trust choice is refused", () => {
    const swapped = rootHex({ ...SPARSE_SPEC, slots: [[compSA, compZ], [compZ]] });
    assert.equal(reason("root", swapped), "decodes");
    assert.notEqual(sha(swapped), NINE.root.digest);
    const z2: Component = [compZ[0], compZ[1], compZ[2], compZ[3], ["54", "02"]];
    assert.equal(root({ ...SPARSE_SPEC, slots: [[compZ, compSA], [z2]] }), "invalid-invocation");
  });

  test("instruction B+2 is another call; with the original digest it is an address-mismatch", () => {
    const other = sparseCall(NINE.root.digest, B64 + 2n);
    assert.equal(reason("call", other), "decodes");
    assert.notEqual(sha(other), NINE.call.digest);
    assert.equal(reason("call", other, NINE.call.digest), "address-mismatch");
    assert.equal(reason("call", call, NINE.call.digest), "decodes");
  });

  test("T as a bignum or B with an extra leading zero is invalid-encoding before any digest", () => {
    // T = 2^53 in the first output: 1b 0020000000000000. As a bignum: c2 47 20000000000000.
    const tShort = clean(sparse).replace("8400" + int(T) + int(T + 1n), "8400c24720000000000000" + int(T + 1n));
    assert.notEqual(tShort, clean(sparse));
    assert.equal(reason("root", tShort, NINE.root.digest), "invalid-encoding");
    // B = 2^64 as the last candidate: c2 49 010000000000000000; with a leading zero: c2 4a 00 01...
    const bHex = int(B64);
    assert.equal(bHex, "c249010000000000000000");
    const lead = clean(sparse).replace(int(B64 - 1n) + bHex, int(B64 - 1n) + "c24a00010000000000000000");
    assert.notEqual(lead, clean(sparse));
    assert.equal(reason("root", lead, NINE.root.digest), "invalid-encoding");
  });
});

// ---------------------------------------------------------------------------------------------
// Neighbours at 2^53 and across 2^64 in each ordinal role, negative ordinals, signed time

const N53 = 1n << 53n;
const POINTS = [N53 - 1n, N53, N53 + 1n, B64 - 1n, B64, B64 + 1n];
const PIN = "00".repeat(32);
const BASE: RootSpec = {
  pin: PIN, publications: [], args: [], outputs: [0], candidates: [], level: "answer", at: null, batch: false, slots: [], restrictions: [],
};
const comp = (name: string): Component => [name, "53", "01", [], ["54", "01"]];

/** Each ordered role as a function of two neighbouring ordinals a, b in wire order. */
const ROLES: Record<string, (a: bigint, b: bigint) => RootSpec> = {
  "import path element": (a, b) => ({ ...BASE, publications: [[[7, a], refOf(1)], [[7, b], refOf(2)]] }),
  "call path element": (a, b) => ({ ...BASE, slots: [[comp("A")]], restrictions: [[[7, a], 0, [[0]]], [[7, b], 0, [[0]]]] }),
  output: (a, b) => ({ ...BASE, outputs: [a, b] }),
  candidate: (a, b) => ({ ...BASE, outputs: [1], candidates: [a, b] }),
  "selections across": (a, b) => ({ ...BASE, outputs: [a], candidates: [b] }),
  "restriction slot": (a, b) => ({ ...BASE, slots: [[comp("A")]], restrictions: [[[1], a, [[0]]], [[1], b, [[0]]]] }),
  "retained parent": (a, b) => ({ ...BASE, slots: [[comp("A")]], restrictions: [[[1], 0, [[a], [b]]]] }),
};

describe("neighbours in each ordinal role", () => {
  for (const [role, make] of Object.entries(ROLES)) {
    test(`${role}: exact at 2^53 and 2^64, ascending accepted, descending and equal refused`, () => {
      for (let i = 0; i + 1 < POINTS.length; i += 1) {
        const [a, b] = [POINTS[i]!, POINTS[i + 1]!];
        const up = rootHex(make(a, b));
        identity("root", up);
        if (role === "selections across") {
          // Disjoint but unordered across the two lists: both orders decode, equality overlaps.
          assert.equal(root(make(b, a)), "decodes");
        } else {
          assert.equal(root(make(b, a)), "invalid-invocation", `${role} ${b} before ${a}`);
        }
        assert.equal(root(make(a, a)), "invalid-invocation", `${role} ${a} twice`);
      }
    });
  }

  test("the instruction ordinal is exact at every point, and each point is a distinct item", () => {
    const digests = new Set<string>();
    for (const x of POINTS) {
      const h = callHex("00".repeat(32), x, []);
      assert.equal(callInstruction(identity("call", h)), x);
      digests.add(sha(h));
    }
    assert.equal(digests.size, POINTS.length);
  });

  test("a negative ordinal in each role is invalid-invocation, small or a negative bignum", () => {
    for (const neg of [-1n, -N53, -B64, -B64 - 1n]) {
      for (const [role, make] of Object.entries(ROLES)) {
        assert.equal(root(make(neg, 0n)), "invalid-invocation", `${role} ${neg}`);
      }
      assert.equal(reason("call", callHex("00".repeat(32), neg, [])), "invalid-invocation");
      assert.equal(root({ ...BASE, publications: [[[neg], refOf(1)]] }), "invalid-invocation");
    }
  });

  test("time takes either sign of bignum exactly; cutoffs order by signed time then false before true", () => {
    for (const t of [-B64 - 2n, -B64 - 1n, -B64, -1n, 0n, B64 - 1n, B64, B64 + 1n]) {
      assert.equal(invocationAt(identity("root", rootHex({ ...BASE, at: t }))), t);
    }
    const withCuts = (cs: Component[3]) => rootHex({ ...BASE, slots: [[["A", "53", "01", cs, ["54", "01"]]]] });
    // Ascending signed times across 2^64, including negative bignums, then a flag tie-break.
    const times = [-B64 - 2n, -B64 - 1n, -B64, -1n, 0n, B64 - 1n, B64];
    for (let i = 0; i + 1 < times.length; i += 1) {
      assert.equal(reason("root", withCuts([[2, times[i]!, true], [2, times[i + 1]!, false]])), "decodes");
      assert.equal(reason("root", withCuts([[2, times[i + 1]!, false], [2, times[i]!, true]])), "invalid-invocation");
    }
    assert.equal(reason("root", withCuts([[3, 5, false], [3, 5, true]])), "decodes");
    assert.equal(reason("root", withCuts([[3, 5, true], [3, 5, false]])), "invalid-invocation");
    assert.equal(reason("root", withCuts([[3, 5, true], [3, 5, true]])), "invalid-invocation");
    // Unsigned comparison of the encodings would put -1 (20) before 0 (00) the wrong way.
    assert.equal(reason("root", withCuts([[0, -1, false], [0, 0, false]])), "decodes");
    assert.equal(reason("root", withCuts([[0, 0, false], [0, -1, false]])), "invalid-invocation");
    // op outside 0–4 (the malformed-type cases are in ./invocation-faults.test.ts).
    assert.equal(reason("root", withCuts([[5, 0, false]])), "invalid-invocation");
    assert.equal(reason("root", withCuts([[-1, 0, false]])), "invalid-invocation");
    // A contradictory pair of restrictions on time is allowed.
    assert.equal(reason("root", withCuts([[0, 0, false], [4, 10, false]])), "decodes");
  });

  test("comparisons decided late in long common prefixes, and a proper prefix first", () => {
    const zeros = Array.from({ length: 200 }, () => 0n);
    const p = (tail: bigint[]) => [...zeros, ...tail];
    assert.equal(root({ ...BASE, publications: [[p([4n]), refOf(1)], [p([5n]), refOf(2)]] }), "decodes");
    assert.equal(root({ ...BASE, publications: [[p([5n]), refOf(1)], [p([4n]), refOf(2)]] }), "invalid-invocation");
    assert.equal(root({ ...BASE, publications: [[p([]), refOf(1)], [p([0n]), refOf(2)]] }), "decodes");
    assert.equal(root({ ...BASE, publications: [[p([0n]), refOf(1)], [p([]), refOf(2)]] }), "invalid-invocation");
    // Longer first but smaller: [0..0,4,9] before [0..0,5].
    assert.equal(root({ ...BASE, publications: [[p([4n, 9n]), refOf(1)], [p([5n]), refOf(2)]] }), "decodes");
    assert.equal(root({ ...BASE, publications: [[p([B64]), refOf(1)], [p([B64 + 1n]), refOf(2)]] }), "decodes");
    const rs = (a: bigint[], b: bigint[]): RootSpec => ({ ...BASE, slots: [[comp("A")]], restrictions: [[[1n, ...a], 0, [[0]]], [[1n, ...b], 0, [[0]]]] });
    assert.equal(root(rs(p([N53]), p([N53 + 1n]))), "decodes");
    assert.equal(root(rs(p([N53 + 1n]), p([N53]))), "invalid-invocation");
    assert.equal(root(rs(p([7n, 1n]), p([8n]))), "decodes");
    assert.equal(root(rs(p([8n]), p([7n, 1n]))), "invalid-invocation");
    // Equal path, slot decides.
    const same = (a: bigint, b: bigint): RootSpec => ({ ...BASE, slots: [[comp("A")]], restrictions: [[p([1n]), a, [[0]]], [p([1n]), b, [[0]]]] });
    assert.equal(root(same(B64, B64 + 1n)), "decodes");
    assert.equal(root(same(B64 + 1n, B64)), "invalid-invocation");
  });

  test("one publication Ref at two distinct paths, empty publication path and gaps", () => {
    assert.equal(root({ ...BASE, publications: [[[], refOf(5)], [[3], refOf(5)], [[3, 9], refOf(5)]] }), "decodes");
  });
});

// ---------------------------------------------------------------------------------------------
// §10

/** 13 §4 step 3 for root slots, independently: distinct names per slot, equal components per name. */
function rootPasses(slots: readonly (readonly Component[])[]): boolean {
  const seen = new Map<string, string>();
  for (const slot of slots) {
    const here = new Set<string>();
    for (const c of slot) {
      if (here.has(c[0])) return false;
      here.add(c[0]);
      const key = JSON.stringify(c);
      const prior = seen.get(c[0]);
      if (prior !== undefined && prior !== key) return false;
      seen.set(c[0], key);
    }
  }
  return true;
}

describe("§10 which repeated names can the recipient reject?", () => {
  test("all 4,096 choices: each outcome, 68 roots, 12 name pairs, 816 accepted, and the concatenation", () => {
    let roots = 0;
    const pairs = new Set<string>();
    const accepted: string[] = [];
    let refused = 0;
    for (let c0 = 0; c0 < 4; c0 += 1) for (let c1 = 0; c1 < 4; c1 += 1) for (let c2 = 0; c2 < 4; c2 += 1) for (let c3 = 0; c3 < 4; c3 += 1) {
      const slots = [[TEN_COMPONENTS[c0]!, TEN_COMPONENTS[c1]!], [TEN_COMPONENTS[c2]!, TEN_COMPONENTS[c3]!]];
      const rootOk = rootPasses(slots);
      if (rootOk) roots += 1;
      for (let m = 0; m < 4; m += 1) for (let n = 0; n < 4; n += 1) {
        const namesOk = TEN_NAMES[m] !== TEN_NAMES[n];
        if (namesOk) pairs.add(`${m}${n}`);
        const h = rootHex(tenSpec([c0, c1, c2, c3], m, n));
        const got = reason("root", h);
        assert.equal(got, rootOk && namesOk ? "decodes" : "invalid-invocation", `${c0}${c1}${c2}${c3} ${m}${n}`);
        if (got === "decodes") accepted.push(clean(h));
        else refused += 1;
      }
    }
    assert.equal(roots, 68);
    assert.equal(pairs.size, 12);
    assert.equal(accepted.length, TEN.accepted);
    assert.equal(refused, TEN.refused);
    const all = accepted.join("");
    assert.equal(all.length / 2, TEN.octets);
    assert.equal(sha(all), TEN.digest);
  });

  test("a narrowing name equal to the parent's name passes if distinct from the other one", () => {
    // Slot (A, B) narrowed to m = A and n = empty: decodes; the real change of scope needs bindings.
    assert.equal(root(tenSpec([0, 2, 2, 3], 0, 1)), "decodes");
  });

  test("changing only source, boundary, a cutoff flag or trust authority on a repeated root name is refused", () => {
    const A: Component = ["A", "53", "01", [[1, 0, false]], ["54", "07"]];
    const base = (second: Component): RootSpec => ({ ...E_SPEC, slots: [[A, COMP_B], [second]] });
    assert.equal(root(base(A)), "decodes");
    assert.equal(root(base(["A", "54", "01", [[1, 0, false]], ["54", "07"]])), "invalid-invocation");
    assert.equal(root(base(["A", "53", "02", [[1, 0, false]], ["54", "07"]])), "invalid-invocation");
    assert.equal(root(base(["A", "53", "01", [[1, 0, true]], ["54", "07"]])), "invalid-invocation");
    assert.equal(root(base(["A", "53", "01", [[1, 0, false]], ["55", "07"]])), "invalid-invocation");
    assert.equal(root(base(["A", "53", "01", [[1, 0, false]], ["54", "08"]])), "invalid-invocation");
    assert.equal(root(base(["A", "53", "01", [[1, 0, false], [2, 0, false]], ["54", "07"]])), "invalid-invocation");
    assert.equal(root(base(["A", "53", "01", [], ["54", "07"]])), "invalid-invocation");
    // Equal coordinates under different names are allowed, and do not collapse.
    const r = identity("root", rootHex(base(["C", "53", "01", [[1, 0, false]], ["54", "07"]])));
    assert.deepEqual([invocationComponent(r, 0, 0).name, invocationComponent(r, 1, 0).name], ["A", "C"]);
    // A repeated name in the third slot is compared with the first occurrence, not the latest.
    assert.equal(root({ ...E_SPEC, slots: [[A], [COMP_B], [A], [A]] }), "decodes");
    assert.equal(root({ ...E_SPEC, slots: [[A], [COMP_B], [A], [A, A]] }), "invalid-invocation");
  });

  test("U+FEFF then A, and U+00E9 against U+0065 U+0301: both roots decode and keep the exact names", () => {
    const bom = rootHex({ ...E_SPEC, slots: [[COMP_A, ["\ufeffA", "52", "02", [], ["54", "08"]]]] });
    const r1 = identity("root", bom);
    assert.deepEqual([invocationComponent(r1, 0, 0).name, invocationComponent(r1, 0, 1).name], ["A", "\ufeffA"]);
    const nfc = rootHex({ ...E_SPEC, slots: [[["\u00e9", "53", "01", [], ["54", "07"]], ["e\u0301", "52", "02", [], ["54", "08"]]]] });
    const r2 = identity("root", nfc);
    assert.deepEqual([invocationComponent(r2, 0, 0).name, invocationComponent(r2, 0, 1).name], ["\u00e9", "e\u0301"]);
    // The repeated BOM name across slots needs the identical component; the plain name does not.
    assert.equal(root({ ...E_SPEC, slots: [[["\ufeffA", "52", "02", [], ["54", "08"]]], [COMP_A]] }), "decodes");
  });
});
