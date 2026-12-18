// Slice 4.7 (docs/alg2/4-7-root.md), evidence 4: fields varied one at a time, the exact comparison,
// inspection copies, caller mutation during decisions, omissions, holes, malformed replies, nested
// and successive use of one meter, and forged or proxied handles and meters. Every expected root
// is the hand encoder's item for the stated fields (./invocation-fixture.ts); the compared-octet
// counts are worked out by hand from the layout of 13 §1.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Decision } from "../src/program.ts";
import { decodeInvocation } from "../src/invocation.ts";
import {
  bindRoot, compareRoot, isRootBinding, RootBinding, rootBindingBytes, rootBindingDigest, rootBindingLength, rootBindingSelection, RootWork,
} from "../src/root.ts";
import { E_SPEC, R_ARG, rootHex, rootItems, type Component, type RootSpec } from "./invocation-fixture.ts";
import { bound, claim, clean, col, E_PARENT, FILTER, go, hex, outcome, pairValue, recorder, selectionOf, sha, unhex, type ColumnSpec } from "./root-fixture.ts";

const R = () => pairValue(R_ARG);
const A_SPEC_COL: ColumnSpec = { name: "A", source: "53", revision: "11", boundary: "01", choice: "07" };
const B_SPEC_COL: ColumnSpec = { name: "B", source: "52", revision: "12", boundary: "02", choice: "08" };
const C_SPEC_COL: ColumnSpec = { name: "C", source: "52", revision: "12", boundary: "03", cutoffs: [[1, -1n, false]], choice: "08" };
const compOf = (c: ColumnSpec): Component => [c.name, c.source, c.boundary ?? "01", (c.cutoffs ?? []).map(([op, t, i]) => [op, t, i] as const), [c.authority ?? "54", c.choice ?? "01"]];
const selE = () => selectionOf(E_PARENT, [FILTER]);

/** E with the three columns as given (narrowing B to C by default) and its hand-built expected root. */
function eWith(a: ColumnSpec, b: ColumnSpec, c: ColumnSpec, o: { clock?: bigint | null; restrictions?: "narrow" | "keep" | "none"; extra?: ColumnSpec[] } = {}) {
  const r = o.restrictions ?? "narrow";
  const host = r === "narrow" ? [[[0], 0, [[1, 2]]]] : r === "keep" ? [[[0], 0, [[1]]]] : [];
  const spec: RootSpec = {
    ...E_SPEC, at: o.clock === undefined ? 0n : o.clock, slots: [[compOf(a), compOf(b)]],
    restrictions: r === "narrow" ? [[[0], 0, [[1, c.name, c.boundary ?? "01", (c.cutoffs ?? []).map(([op, t, i]) => [op, t, i] as const)]]]]
      : r === "keep" ? [[[0], 0, [[1]]]] : [],
  };
  const result = go({
    selection: selE(), args: [["r", R()]], answers: ["keep"], level: "replay", clock: o.clock === undefined ? 0n : o.clock,
    table: [col(a), col(b), col(c), ...(o.extra ?? []).map((x) => col(x))], assignments: [["s", [0, 1]]], restrictions: host as never,
  });
  return { result, expected: clean(rootHex(spec)) };
}
const same = (x: ReturnType<typeof eWith>) => assert.equal(hex(rootBindingBytes(bound(x.result))), x.expected);

describe("fields varied one at a time", () => {
  test("exact Unicode names: a leading U+FEFF, U+00E9 and e with U+0301 travel as given, each distinct", () => {
    for (const [a, b] of [["A", "\ufeffA"], ["\u00e9", "e\u0301"], ["e\u0301", "\u00e9"]] as const) {
      const x = eWith({ ...A_SPEC_COL, name: a }, { ...B_SPEC_COL, name: b }, C_SPEC_COL);
      same(x);
      const d = decodeInvocation("root", unhex(x.expected));
      assert.ok(d.ok);
    }
    // The narrowed name too.
    same(eWith(A_SPEC_COL, B_SPEC_COL, { ...C_SPEC_COL, name: "\ufeffC" }));
    same(eWith(A_SPEC_COL, B_SPEC_COL, { ...C_SPEC_COL, name: "" }));
  });

  test("equal coordinates under distinct names stay two components", () => {
    same(eWith(A_SPEC_COL, { ...A_SPEC_COL, name: "B" }, { ...C_SPEC_COL, source: "53", revision: "11", choice: "07" }));
  });

  test("each trust field alone changes the root at that field; C inherits B's pair", () => {
    const base = eWith(A_SPEC_COL, B_SPEC_COL, C_SPEC_COL).expected;
    for (const t of [{ authority: "55" }, { choice: "09" }, { authority: "5455" }]) {
      const x = eWith({ ...A_SPEC_COL, ...t }, B_SPEC_COL, C_SPEC_COL);
      same(x);
      assert.notEqual(x.expected, base);
    }
    same(eWith(A_SPEC_COL, { ...B_SPEC_COL, authority: "56" }, { ...C_SPEC_COL, authority: "56" }));
    assert.equal(outcome(eWith(A_SPEC_COL, { ...B_SPEC_COL, authority: "56" }, C_SPEC_COL).result), `invalid-binding [["instructions",0],["slots",0]]`);
  });

  test("signed times beyond 64 bits: the clock and every cutoff time, exact", () => {
    const big = 1n << 70n;
    for (const clock of [-(1n << 64n) - 1n, big, -(1n << 64n), (1n << 64n) - 1n, null]) same(eWith(A_SPEC_COL, B_SPEC_COL, C_SPEC_COL, { clock }));
    same(eWith({ ...A_SPEC_COL, cutoffs: [[0, -big, false], [0, -big, true], [4, big, false]] }, B_SPEC_COL,
      { ...C_SPEC_COL, cutoffs: [[1, -(1n << 64n) - 1n, true], [2, 1n << 64n, false]] }));
  });

  test("cutoff flags alone, a narrowing that replaces the parent's cutoffs and an unrelated column", () => {
    const f = eWith(A_SPEC_COL, B_SPEC_COL, { ...C_SPEC_COL, cutoffs: [[1, -1n, true]] });
    same(f);
    assert.notEqual(f.expected, eWith(A_SPEC_COL, B_SPEC_COL, C_SPEC_COL).expected);
    // B carries its own cutoffs; C keeps exactly [[1,-1,false]], never B's appended.
    same(eWith(A_SPEC_COL, { ...B_SPEC_COL, cutoffs: [[0, 5n, true]] }, C_SPEC_COL));
    // A narrowing may change only the cutoffs.
    same(eWith(A_SPEC_COL, B_SPEC_COL, { ...C_SPEC_COL, boundary: "02" }));
    // An unrelated column stays out of the root.
    assert.equal(hex(rootBindingBytes(bound(eWith(A_SPEC_COL, B_SPEC_COL, C_SPEC_COL, { extra: [{ name: "X", source: "58" }] }).result))),
      eWith(A_SPEC_COL, B_SPEC_COL, C_SPEC_COL).expected);
  });
});

// ---------------------------------------------------------------------------------------------
// The comparison

describe("compareRoot: exact bytes, lengths first", () => {
  const e = () => bound(eWith(A_SPEC_COL, B_SPEC_COL, C_SPEC_COL).result);
  test("equal: every octet compared; a last-octet difference: all compared; a first pin octet: 37; different lengths: none", () => {
    const b = e();
    const n = rootBindingLength(b);
    const m = new RootWork();
    assert.equal(compareRoot(b, claim(rootHex({ ...E_SPEC })), m), true);
    assert.deepEqual([m.comparisons, m.comparedOctets, m.matches], [1, n, 1]);
    // The last item is the restrictions: change the final cutoff flag false → true, same length.
    const last = clean(rootHex({ ...E_SPEC, restrictions: [[[0], 0, [[1, "C", "03", [[1, -1, true]]]]]] }));
    assert.equal(last.length / 2, n);
    assert.equal(last.slice(0, -2), hex(rootBindingBytes(b)).slice(0, -2));
    compareRoot(b, claim(last), m);
    assert.deepEqual([m.comparisons, m.comparedOctets, m.matches], [2, 2 * n, 1]);
    // The pin starts after 1 + 22 + 1 + 10 envelope octets and its 2-octet head: offset 36, so 37 compared.
    const pin = clean(rootHex({ ...E_SPEC, pin: "00" + E_SPEC.pin.slice(2) }));
    const before = m.comparedOctets;
    assert.equal(compareRoot(b, claim(pin), m), false);
    assert.equal(m.comparedOctets - before, 37);
    // A different length: nothing compared.
    const shorter = clean(rootHex({ ...E_SPEC, restrictions: [] }));
    const again = m.comparedOctets;
    assert.equal(compareRoot(b, claim(shorter), m), false);
    assert.equal(m.comparedOctets - again, 0);
  });

  test("a mismatch leaves the binding intact; no digest shortcut: equal digests are not consulted", () => {
    const b = e();
    const before = hex(rootBindingBytes(b));
    compareRoot(b, claim(rootHex({ ...E_SPEC, restrictions: [] })));
    assert.equal(hex(rootBindingBytes(b)), before);
    assert.equal(hex(rootBindingDigest(b)), sha(before));
  });

  test("forged and proxied handles, reversed arguments and call items throw TypeError", () => {
    const b = e();
    const id = claim(rootHex(E_SPEC));
    const call = decodeInvocation("call", unhex(clean("866f7268697a6f6d617469632e63616c6c0269707265766965772e315820" + "00".repeat(32) + "0080")));
    assert.ok(call.ok);
    for (const [x, y] of [
      [id, b], [b, b], [id, id], [new Proxy(b, {}), id], [b, new Proxy(id, {})], [{}, id], [b, {}], [null, id], [b, call.identity],
      [Object.create(RootBinding.prototype), id],
    ] as const) assert.throws(() => compareRoot(x as never, y as never), TypeError);
    assert.throws(() => compareRoot(b, id, {} as never), TypeError);
    assert.throws(() => compareRoot(b, id, new Proxy(new RootWork(), {})), TypeError);
  });
});

// ---------------------------------------------------------------------------------------------
// Inspection, ownership and host misuse

describe("inspection, ownership and host misuse", () => {
  test("inspection returns fresh copies; the selection is the caller's own handle", () => {
    const sel = selE();
    const b = bound(go({ selection: sel, args: [["r", R()]], answers: ["keep"], level: "replay", clock: 0n,
      table: [col(A_SPEC_COL), col(B_SPEC_COL), col(C_SPEC_COL)], assignments: [["s", [0, 1]]], restrictions: [[[0], 0, [[1, 2]]]] }));
    const x = rootBindingBytes(b);
    const y = rootBindingBytes(b);
    assert.notEqual(x, y);
    x.fill(0);
    rootBindingDigest(b).fill(0);
    assert.equal(hex(rootBindingBytes(b)), clean(rootHex(E_SPEC)));
    assert.equal(sha(rootBindingBytes(b)), hex(rootBindingDigest(b)));
    assert.equal(rootBindingSelection(b), sel);
    assert.ok(isRootBinding(b));
    assert.ok(!isRootBinding(new Proxy(b, {})) && !isRootBinding({}) && !isRootBinding(null));
    assert.throws(() => new (RootBinding as unknown as new (...a: unknown[]) => unknown)(Symbol("root binding"), {}), TypeError);
    for (const f of [rootBindingBytes, rootBindingDigest, rootBindingLength, rootBindingSelection]) assert.throws(() => f({} as never), TypeError);
  });

  test("caller mutation during every decision changes nothing: inputs were owned before the first decision", () => {
    const args: [string, ReturnType<typeof R>][] = [["r", R()]];
    const answers = ["keep"];
    const candidates: string[] = [];
    const table = [col(A_SPEC_COL), col(B_SPEC_COL), col(C_SPEC_COL)];
    const assignments: [string, number[]][] = [["s", [0, 1]]];
    const restrictions: [number[], number, number[][]][] = [[[0], 0, [[1, 2]]]];
    const decide = (d: Decision) => {
      args.length = 0;
      answers.push("keep");
      candidates.push("nope");
      for (const c of table as unknown as Record<string, unknown>[]) {
        (c.source as Uint8Array).fill(0xff);
        (c.boundary as Uint8Array).fill(0xff);
        (c.trust as Record<string, Uint8Array>).authority!.fill(0xff);
        (c.trust as Record<string, Uint8Array>).choice!.fill(0xff);
        c.name = "Z";
      }
      assignments[0]![1]!.push(2);
      restrictions[0]![2]![0]![0] = 0;
      if (d.kind === "execution") assert.throws(() => (d.selection as string[]).push("x"), TypeError);
      return true;
    };
    const b = bound(go({ selection: selE(), args, answers, candidates, level: "replay", clock: 0n, table, assignments, restrictions: restrictions as never, decide }));
    assert.equal(hex(rootBindingBytes(b)), clean(rootHex(E_SPEC)));
  });

  test("the execution decision and every publication record are deeply frozen and hold no contents", () => {
    const rec = recorder();
    bound(go({ selection: selectionOf(E_PARENT, [FILTER]), args: [["r", R()]], answers: ["keep"], level: "replay", clock: 0n,
      table: [col(A_SPEC_COL), col(B_SPEC_COL), col(C_SPEC_COL)], assignments: [["s", [0, 1]]], decide: rec.decide }));
    const d = rec.seen[0]!;
    assert.ok(Object.isFrozen(d) && d.kind === "execution");
    assert.deepEqual(Object.keys(d).sort(), ["batch", "candidates", "kind", "level", "path", "pin", "publications", "selection"]);
    assert.ok(Object.isFrozen(d.publications) && Object.isFrozen(d.selection) && Object.isFrozen(d.candidates));
  });

  test("the meter, the selection and the batch flag first: TypeError before any decision or count", () => {
    const sel = selE();
    const rec = recorder();
    const m = new RootWork();
    const call = (o: { selection?: unknown; batch?: unknown; meter?: unknown; level?: unknown; args?: unknown }) =>
      bindRoot((o.selection ?? sel) as never, (o.args ?? [["r", R()]]) as never, ["keep"], [], (o.level ?? "answer") as never, (o.batch ?? false) as never, null,
        [], [], [], rec.decide, (o.meter ?? m) as never);
    assert.throws(() => call({ meter: {}, selection: {} }), /RootWork/);
    assert.throws(() => call({ meter: new Proxy(new RootWork(), {}) }), TypeError);
    assert.throws(() => call({ selection: {}, batch: "yes" }), /Selection/);
    assert.throws(() => call({ selection: new Proxy(sel, {}) }), TypeError);
    assert.throws(() => call({ batch: 1 }), /Boolean/);
    assert.deepEqual([rec.seen.length, m.bindings, m.program.runs], [0, 0, 0]);
    // A bad level is a context preflight fault: after the entry began, before any decision.
    assert.throws(() => call({ level: "Replay" }), TypeError);
    assert.throws(() => call({ level: "basis ", batch: true }), TypeError);
    assert.deepEqual([rec.seen.length, m.bindings, m.program.runs, m.program.selections], [0, 2, 2, 2]);
  });

  test("holes, inherited entries, malformed replies and host exceptions", () => {
    const sel = selE();
    const table = [col(A_SPEC_COL), col(B_SPEC_COL), col(C_SPEC_COL)];
    const base = { selection: sel, args: [["r", R()]] as [string, ReturnType<typeof R>][], answers: ["keep"], level: "replay" as const, clock: 0n, table, assignments: [["s", [0, 1]]] as [string, number[]][] };
    // eslint-disable-next-line no-sparse-arrays
    assert.throws(() => go({ ...base, answers: [, "keep"] as never }), TypeError);
    assert.throws(() => go({ ...base, candidates: Object.setPrototypeOf([], ["keep"]).concat([]) as never, answers: new Array(1) as never }), TypeError);
    assert.throws(() => go({ ...base, table: [table[0]!, , table[2]!] as never }), TypeError);
    for (const reply of [1, "yes", null, {}]) assert.throws(() => go({ ...base, decide: () => reply as never }), TypeError);
    const boom = new Error("host");
    assert.throws(() => go({ ...base, decide: () => { throw boom; } }), (e) => e === boom);
    const getter = { ...A_SPEC_COL };
    const throwing = Object.defineProperty({ ...col(getter) }, "boundary", { get() { throw boom; } });
    assert.throws(() => go({ ...base, table: [throwing as never, table[1]!, table[2]!] }), (e) => e === boom);
    // Omitting every route is fine; a column without trust is malformed.
    const noTrust = { ...col(A_SPEC_COL) } as Record<string, unknown>;
    delete noTrust.trust;
    assert.throws(() => go({ ...base, table: [noTrust as never, table[1]!, table[2]!] }), TypeError);
  });

  test("nested and successive bindings on one meter: fresh allowances each, counts accumulate", () => {
    const m = new RootWork();
    const one = () => go({ selection: selE(), args: [["r", R()]], answers: ["keep"], level: "replay", clock: 0n,
      table: [col(A_SPEC_COL), col(B_SPEC_COL), col(C_SPEC_COL)], assignments: [["s", [0, 1]]], restrictions: [[[0], 0, [[1, 2]]]], meter: m });
    let inner: string | null = null;
    const outer = go({ selection: selE(), args: [["r", R()]], answers: ["keep"], level: "replay", clock: 0n,
      table: [col(A_SPEC_COL), col(B_SPEC_COL), col(C_SPEC_COL)], assignments: [["s", [0, 1]]], restrictions: [[[0], 0, [[1, 2]]]], meter: m,
      decide: (d) => {
        if (d.kind === "execution" && inner === null) inner = hex(rootBindingBytes(bound(one())));
        return true;
      },
    });
    const later = one();
    for (const r of [outer, later]) assert.equal(hex(rootBindingBytes(bound(r))), clean(rootHex(E_SPEC)));
    assert.equal(inner, clean(rootHex(E_SPEC)));
    assert.deepEqual([m.bindings, m.roots, m.hashes, m.hashedOctets, m.writtenOctets, m.components, m.restrictions, m.narrowings],
      [3, 3, 3, 3 * 143, 3 * 143, 6, 3, 3]);
    assert.equal(m.program.executed, 0);
    assert.equal(m.program.steps, 0);
  });

  test("a root never derives from a parsed claim or host data: the only issuer is a successful binding", () => {
    const id = claim(rootHex(E_SPEC));
    assert.ok(!isRootBinding(id));
    assert.throws(() => rootBindingBytes(id as never), TypeError);
    void rootItems;
  });
});
