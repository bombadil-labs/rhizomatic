// The two shorter-name cases from the 4.5 review (docs/alg2/status.md, "Root and call identities
// landed"): a shorter name followed by bytes that spell the rest of an earlier name. The name
// index must stop at the end of each name, never read the next field.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { hex, unhex } from "./hand.ts";
import { E_SPEC, rootHex, type Component, type RootSpec } from "./invocation-fixture.ts";
import { decodeInvocation, invocationComponent, invocationRestriction } from "../src/invocation.ts";

const reason = (spec: RootSpec) => {
  const d = decodeInvocation("root", unhex(rootHex(spec)));
  return d.ok ? "decodes" : d.reason;
};

describe("4.5 review: a shorter name followed by the rest of an earlier name", () => {
  test("aAS then a with source 53, in one root slot and across slots", () => {
    const long: Component = ["aAS", "52", "01", [], ["54", "01"]];
    const short: Component = ["a", "53", "01", [], ["54", "01"]];
    // Text "a" is 61 61; the source that follows is 41 53, which spells "AS".
    assert.ok(rootHex({ ...E_SPEC, slots: [[long, short]], restrictions: [] }).includes("6161" + "4153"));
    const one = { ...E_SPEC, slots: [[long, short]], restrictions: [] };
    assert.equal(reason(one), "decodes");
    const d = decodeInvocation("root", unhex(rootHex(one)));
    assert.ok(d.ok);
    assert.deepEqual([invocationComponent(d.identity, 0, 0).name, invocationComponent(d.identity, 0, 1).name], ["aAS", "a"]);
    assert.equal(hex(invocationComponent(d.identity, 0, 1).source), "53");
    assert.equal(reason({ ...E_SPEC, slots: [[long], [short]], restrictions: [] }), "decodes");
    // Controls: the same short name twice in one slot, and unequal components under one name.
    assert.equal(reason({ ...E_SPEC, slots: [[short, short]], restrictions: [] }), "invalid-invocation");
    assert.equal(reason({ ...E_SPEC, slots: [[long], [["aAS", "53", "01", [], ["54", "01"]]]], restrictions: [] }), "invalid-invocation");
  });

  test("xA U+0002 then x with boundary 02, among the narrowings of one retained list", () => {
    // Text "x" is 61 78; the boundary that follows is 41 02, which spells "A" U+0002.
    const spec: RootSpec = { ...E_SPEC, restrictions: [[[0], 0, [[0, "xA\u0002", "01", []], [1, "x", "02", []]]]] };
    assert.ok(rootHex(spec).includes("6178" + "4102"));
    assert.equal(reason(spec), "decodes");
    const d = decodeInvocation("root", unhex(rootHex(spec)));
    assert.ok(d.ok);
    const r = invocationRestriction(d.identity, 0);
    assert.deepEqual(r.retained.map((e) => ("name" in e ? e.name : null)), ["xA\u0002", "x"]);
    // The same shape in a root slot.
    const slot: Component[] = [["xA\u0002", "52", "01", [], ["54", "01"]], ["x", "02", "01", [], ["54", "01"]]];
    assert.equal(reason({ ...E_SPEC, slots: [slot], restrictions: [] }), "decodes");
    // Control: a repeated narrowing name in one list.
    assert.equal(reason({ ...E_SPEC, restrictions: [[[0], 0, [[0, "x", "01", []], [1, "x", "02", []]]]] }), "invalid-invocation");
  });
});
