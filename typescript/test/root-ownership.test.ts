// The same checked handles can participate in later bindings. Even a direct import of
// a helper used to assemble the root must preserve the pin, Ref, prefix and argument.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bindRootWith, graphProgram, programPin, PROGRAM_LIMITS } from "../src/internal/program.ts";
import { ProgramWork } from "../src/internal/program-work.ts";
import { selectionChoices } from "../src/internal/publication.ts";
import { makePrefix, prefixItems, PrefixBudget, RequestWork } from "../src/request.ts";
import { ValueWork } from "../src/value.ts";
import { sizeArgumentPairs } from "../src/internal/value/bytes.ts";
import { R_ARG } from "./invocation-fixture.ts";
import { choiceOf, col, FILTER, FILTER_PIN, hex, K_FILTER, K_FILTER_REF, pairValue, selectionOf } from "./root-fixture.ts";

const select = () => selectionOf(FILTER, [], [choiceOf([], K_FILTER, FILTER_PIN)]);

test("a publication Ref used in a root cannot rewrite the selection", () => {
  const s = select();
  selectionChoices(s).links[0]!.ref.fill(0);
  assert.equal(hex(selectionChoices(s).links[0]!.ref), K_FILTER_REF);
});

test("the snapshot passed to the root writer cannot rewrite the program pin", () => {
  const { graph } = selectionChoices(select());
  const r = bindRootWith(graph, [["r", pairValue(R_ARG)]], ["keep"], [], "answer", null,
    [col({ name: "A", source: "53" })], [["s", [0]]], [], () => true,
    { batch: false, publications: [], emit: (b) => b.pin.fill(0) }, new ProgramWork(), PROGRAM_LIMITS);
  assert.ok(r.ok);
  assert.equal(hex(programPin(graphProgram(graph, 0))), FILTER_PIN);
});

test("the source and scope items cannot rewrite the prefix or expose its revision", () => {
  const p = makePrefix({ source: Uint8Array.of(83), revision: Uint8Array.of(17), boundary: Uint8Array.of(1), cutoffs: [] },
    null, new PrefixBudget(), new RequestWork());
  const { source, scope } = prefixItems(p);
  source.fill(0);
  scope.fill(0);
  assert.equal(hex(prefixItems(p).source), "4153");
  assert.equal(hex(prefixItems(p).scope), "410180");
  assert.equal(source.buffer.byteLength, source.byteLength);
  assert.equal(scope.buffer.byteLength, scope.byteLength);
});

test("measuring and writing pairs does not delegate access to private values to the supplied containers", () => {
  const values = [pairValue("82054153")]; // Entity S
  Object.defineProperty(values, "map", { get() { throw Error("caller map"); } });
  const measured = sizeArgumentPairs(values, 0, { levels: 1, pairNodes: 2, nodes: 2, octets: 4 },
    new ValueWork(), { pair() {}, measured() {} });
  const dest = new Uint8Array(6);
  Object.defineProperty(dest, "subarray", { get() { throw Error("caller subarray"); } });
  assert.equal(measured.write(dest, 1), 5);
  assert.equal(hex(dest), "008205415300");
});
