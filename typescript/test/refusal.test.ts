// Slice 4.32 (docs/alg2/4-32-selection-refusals.md), evidence 1 and 2: result bytes §16. Which
// failure can a colleague send? ./refusal-fixture.ts holds the derivation of every item, site,
// order and lookup. Each selection's own reason and whole site is compared with the hand answer
// before anything is encoded.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { graphPrograms, graphProgram, programPin } from "../src/program.ts";
import { PublicationWork, selectionGraph, selectionLinks, selectPublications, type SelectionRefusal, type SelectResult } from "../src/publication.ts";
import {
  decodeResult, encodeSelectionRefusal, projectResult, resultBytes, resultDigest, resultField, resultFields, resultForm, resultLabels, resultLength,
  resultRefusal, type PortableResult,
} from "../src/result.ts";
import {
  at, BODY, choice, COLUMN, GRID, gridCase, H, hex, itemOf, KP, KP3, KP3_CUT, KP3_G3, P, P3, parentOf, PIN, PINNED, PMISSING, PNULL, Q, ROWS, rootOf, S,
  sha, table, tx, unhex, W, ZERO32, type Choice, type Refusal,
} from "./refusal-fixture.ts";
import { BR, DEST_PIN, ORIGINAL, PATHS, THREE } from "./publication-fixture.ts";

const u = unhex;
const exact = (n: Refusal) => ({ ok: false, reason: n.reason, site: n.site.map(([s, o]) => [s, o]) });
const wide = (n: Refusal) => ({ reason: n.reason, site: n.site.map(([s, o]) => [s, BigInt(o)]) });

/** The refusal of a selection, after its own reason and whole site agree with the hand answer. */
function refusal(r: SelectResult, expected: Refusal): SelectionRefusal {
  assert.equal("selection" in r, false);
  assert.ok(!r.ok && "site" in r);
  const { ok, reason, site } = r;
  assert.deepEqual({ ok, reason, site }, exact(expected));
  return r;
}
/** Everything a holder of the result can read, against the hand item. */
function holds(r: PortableResult, n: Refusal) {
  const h = itemOf(n);
  assert.equal(resultForm(r), "refusal");
  assert.equal(hex(resultBytes(r)), h);
  assert.equal(resultLength(r), h.length / 2);
  assert.equal(hex(resultDigest(r)), sha(h));
  assert.deepEqual(resultRefusal(r), wide(n));
  assert.equal(projectResult(r), r, "projection preserves the refusal");
  for (const record of ["answer", "candidates"] as const) {
    assert.throws(() => resultFields(r, record), TypeError);
    assert.throws(() => resultLabels(r, record), TypeError);
    assert.throws(() => resultField(r, record, 0), TypeError);
  }
}
/** Encode, compare, then decode the actual bytes under the hand digest. */
function sent(r: SelectResult, n: Refusal): string {
  const result = encodeSelectionRefusal(refusal(r, n));
  holds(result, n);
  const d = decodeResult(resultBytes(result), u(sha(itemOf(n))));
  assert.ok(d.ok);
  holds(d.result, n);
  return hex(resultBytes(result));
}
const go = (root: string, items: readonly Uint8Array[], choices: readonly Choice[]) => {
  const log: string[] = [];
  const m = new PublicationWork();
  return { r: selectPublications(u(root), table(items, log), choices, m), log, m };
};

describe("result bytes §16 by hand", () => {
  test("P3, its publication, H′, the root with 25 imports and the edited children have the derived octets and pins", () => {
    const measured = (b: Uint8Array) => [b.length, sha(b)];
    assert.deepEqual(measured(P), [110, PIN.P]);
    assert.deepEqual(measured(H), [195, PIN.H]);
    assert.deepEqual(measured(Q), [115, PIN.Q]);
    assert.deepEqual(measured(W), [110, PIN.W]);
    assert.deepEqual(measured(S), [109, PIN.S]);
    assert.deepEqual(measured(KP), [223, "fa632fb79094fad8c6436d994048c21dca35f08f304bba58a346f046072e8681"]);
    assert.deepEqual(measured(P3), [110, "8c936e8188f56ed7a8d736ac3c5c644016f7a5663e6fc96717ea511b1d296b11"]);
    assert.deepEqual(measured(parentOf(Q)), [195, "a14d68708f8412153401cb89c5cb0995ed442ffe9e5a32487401fd9179985a84"]);
    assert.deepEqual(measured(rootOf(24, Q)), [2_202, "e5f49cea77fddc03960720cbe6471aa0d8cdfb8f58963841655f090fac48fdc3"]);
    // Program bytes §6: the fourth output item, alone and in its parent.
    assert.deepEqual(measured(PNULL), [111, "6805a3caa83bb5c4c4d56164230e5b4b409c2ee003e03f3a3d46128f977d1b12"]);
    assert.equal(sha(parentOf(PNULL)), "3cd866bc4155f4f70b4b5bf92ff6e7b3ae785784b792281e9e7969e95b2d27fb");
    // From the separate Python encoder: "missing" is six letters longer than "f".
    assert.deepEqual(measured(PMISSING), [116, "cf3636d374dc7cc0f569faaba35b7833991c2608d0de1980685c41b86eede1ed"]);
    assert.deepEqual(measured(KP3), [223, "8a4d1517a14637018581eeb7e3cf05d9415f191e20a988f0e18739216c62c4e2"]);
    assert.deepEqual(measured(KP3_G3), [223, "ff2c747b7531da141caa70280c700717afb1bc11d3b99390e4b2ea138d1f4ce7"]);
    assert.deepEqual(measured(rootOf(1, Q)), [278, "148abc565b11669ed26049054eb834a38582a0ab01152d169942647f77e16533"]);
    assert.deepEqual(measured(rootOf(23, Q)), [2_118, "90febc9945a51cccae9606f9f62d078361b25a3e4658b1e1f6f1cd02d7d35a3d"]);
  });
  test("each published refusal has its octets and digest", () => {
    for (const [what, n, octets, digest] of PINNED) assert.deepEqual([itemOf(n).length / 2, sha(itemOf(n))], [octets, digest], what);
  });
  test("the 48 expected outcomes: three successes, six framing failures and the 39-item column", () => {
    assert.equal(GRID.length, 48);
    assert.equal(GRID.filter((c) => c.expected === "ok").length, 3);
    assert.equal(GRID.filter((c) => c.expected === "framing").length, 6);
    const items = GRID.flatMap((c) => (typeof c.expected === "string" ? [] : [itemOf(c.expected)]));
    assert.deepEqual(items.slice(26).map((h) => h.length / 2), [55, 76, 76, 86, 91, 72, 75, 75, 75, 75, 75, 75, 72], "j = 24");
    assert.deepEqual([items.length, new Set(items).size, items.join("").length / 2, sha(items.join(""))],
      [COLUMN.items, COLUMN.distinct, COLUMN.octets, COLUMN.digest]);
  });
});

describe("result bytes §16: a publication or a program", () => {
  const pin = sha(P3);
  const select = (body: Uint8Array): Choice[] => [choice([], body, pin)];

  test("an assertion of generation 3 fails admission: no lookup, no site, no result", () => {
    const { r, log, m } = go(pin, [P3], select(KP3_G3));
    assert.deepEqual(r, { ok: false, reason: "unsupported" });
    assert.deepEqual([log, m.lookups, m.resolutions, m.admitted], [[], 0, 0, 0]);
    assert.throws(() => encodeSelectionRefusal(r as SelectionRefusal), TypeError);
  });
  test("a supported assertion that names P3: one lookup, unsupported at [], 51 octets", () => {
    const { r, log, m } = go(pin, [P3], select(KP3));
    assert.deepEqual([log, m.lookups, m.admitted, m.pathSteps, m.destinationChecks], [[pin], 1, 1, 0, 0]);
    assert.equal(sha(sent(r, { reason: "unsupported", site: [] })), PINNED[0]![3]);
    // The same bytes without any publication: they identify neither the program nor its publication.
    assert.equal(sent(go(pin, [P3], []).r, { reason: "unsupported", site: [] }), itemOf(PINNED[0]![1]));
  });
  test("P3 absent from the table: one lookup, invalid-program at [], not filled from the publication", () => {
    const { r, log, m } = go(pin, [], select(KP3));
    assert.deepEqual([log, m.lookups, m.views, m.admitted], [[pin], 1, 0, 1]);
    assert.equal(sha(sent(r, { reason: "invalid-program", site: [] })), PINNED[1]![3]);
  });
  test("unsupported three ways: an assertion, a program and a result", () => {
    const program = resultBytes(encodeSelectionRefusal(refusal(go(pin, [P3], select(KP3)).r, { reason: "unsupported", site: [] })));
    // The program refusal is a preview.1 result. Another generation or profile outside it is a decoder error.
    assert.ok(decodeResult(program).ok);
    const domain = tx("rhizomatic.result");
    const h = hex(program);
    const other = [h.replace(domain + "02", domain + "03"), h.replace(tx("preview.1"), tx("preview.2"))];
    for (const x of other) {
      assert.notEqual(x, h);
      assert.deepEqual(decodeResult(u(x)), { ok: false, reason: "unsupported" });
    }
  });
});

describe("result bytes §16: an unused branch", () => {
  test("all 48 selections in order: the diagnosis, five lookups, the paths walked, each item and the column", () => {
    const items: string[] = [];
    let successes = 0;
    let framing = 0;
    for (const c of GRID) {
      const { r, log, m } = go(sha(c.root), c.items, c.choices);
      assert.deepEqual(log, c.lookups, c.name);
      assert.equal(new Set(log).size, 5, c.name);
      assert.deepEqual([m.lookups, m.pathSteps, m.destinationChecks, m.admitted], [5, ...c.walked, c.choices.length], c.name);
      if (c.expected === "ok") {
        assert.ok(r.ok, c.name);
        successes++;
      } else if (c.expected === "framing") {
        assert.deepEqual(r, { ok: false, reason: "invalid-encoding" }, c.name);
        assert.throws(() => encodeSelectionRefusal(r as SelectionRefusal), TypeError);
        framing++;
      } else {
        items.push(sent(r, c.expected));
      }
    }
    assert.deepEqual([successes, framing, items.length, new Set(items).size], [3, 6, COLUMN.items, COLUMN.distinct]);
    const column = items.join("");
    assert.deepEqual([column.length / 2, sha(column)], [COLUMN.octets, COLUMN.digest]);
  });
  test("the three successful selections resolve five programs with no links and give nothing to encode", () => {
    for (const j of [1, 23, 24]) {
      const c = gridCase(j, true, ROWS[0]!);
      const { r } = go(sha(c.root), c.items, c.choices);
      assert.ok(r.ok);
      const graph = selectionGraph(r.selection);
      assert.deepEqual([graphPrograms(graph), selectionLinks(r.selection)], [5, 0]);
      assert.deepEqual([0, 1, 2, 3, 4].map((i) => hex(programPin(graphProgram(graph, i)))), c.lookups);
      assert.throws(() => encodeSelectionRefusal(r as unknown as SelectionRefusal), TypeError);
    }
  });
  test("repeating the selection exposes a changed site that still decodes", () => {
    const c = gridCase(24, true, ROWS[5]!);
    const honest = { reason: "invalid-program", site: [at.I(24), at.I(0), at.T(0)] };
    const moved = { reason: "invalid-program", site: [at.I(23), at.I(0), at.T(0)] };
    const bytes = sent(go(sha(c.root), c.items, c.choices).r, honest);
    const forged = u(itemOf(moved));
    const d = decodeResult(forged, u(sha(itemOf(moved))));
    assert.ok(d.ok, "legal under its own digest");
    holds(d.result, moved);
    assert.deepEqual(decodeResult(forged, u(sha(bytes))), { ok: false, reason: "address-mismatch" });
    const again = encodeSelectionRefusal(refusal(go(sha(c.root), c.items, c.choices).r, honest));
    assert.notEqual(hex(resultBytes(again)), hex(resultBytes(d.result)));
    assert.equal(hex(resultBytes(again)), bytes);
  });
});

describe("invocations §12: a bad path in the two paths to P", () => {
  const BOUND = { reason: "invalid-binding", site: [] };
  const full = ORIGINAL.map((name, i) => choice(PATHS[i]!, BODY[name], DEST_PIN[i]!));
  const last = (c: Choice): Choice[] => [...full.slice(0, 3), c];
  // [] takes no step, [0] one and [0,0] two, each with one destination check: three steps, three checks.
  const missing = last(choice([1n, 1n], BODY.DP, PIN.P));
  const deeper = last(choice([1n, 0n, 0n], BODY.DP, PIN.P));
  const unequal = last(choice([1n, 0n], BODY.KQ, PIN.Q));

  test("a missing edge and an unequal destination at the unused import give the same root refusal", () => {
    const seen = new Set<string>();
    for (const [choices, steps, checks] of [[missing, 5, 3], [deeper, 6, 3], [unequal, 5, 4]] as const) {
      const { r, log, m } = go(PIN.BR, THREE, choices);
      assert.deepEqual(log, [PIN.BR, PIN.H, PIN.P]);
      assert.deepEqual([m.admitted, m.pathSteps, m.destinationChecks, m.links], [4, steps, checks, 0]);
      seen.add(sent(r, BOUND));
    }
    assert.deepEqual([...seen].map((h) => sha(h)), [PINNED[2]![3]]);
    assert.ok(go(PIN.BR, THREE, full).r.ok);
  });
  test("a bad publication wins over the bad path, with no lookup and nothing to encode", () => {
    for (const [choices, reason] of [
      [last(choice([1n, 1n], BODY.DP, PIN.P, ZERO32)), "address-mismatch"],
      [last(choice([1n, 1n], BODY.DP, PIN.Q)), "invalid-publication"],
      [last(choice([1n, 1n], KP3_CUT, sha(P3))), "invalid-encoding"],
      [last(choice([1n, 1n], KP3_G3, sha(P3))), "unsupported"],
    ] as const) {
      const { r, log, m } = go(PIN.BR, THREE, choices);
      assert.deepEqual(r, { ok: false, reason });
      assert.deepEqual([log, m.pathSteps], [[], 0]);
      assert.throws(() => encodeSelectionRefusal(r as SelectionRefusal), TypeError);
    }
  });
  test("a faulty import wins over the bad path, before any step", () => {
    for (const choices of [missing, deeper, unequal]) {
      const { r, m } = go(PIN.BR, [BR, H], choices);
      assert.equal(m.pathSteps, 0);
      sent(r, { reason: "invalid-program", site: [at.I(0), at.I(0)] });
    }
    // In the unused import too, at every j of the grid: KP at an edge that does not exist.
    for (const j of [1, 23, 24]) {
      const root = rootOf(j, W);
      const { r, m } = go(sha(root), [root, H, P, parentOf(W), W], [choice([BigInt(j), 1n], KP, PIN.P)]);
      assert.equal(m.pathSteps, 0);
      sent(r, { reason: "invalid-program", site: [at.I(j), at.I(0), at.T(0)] });
    }
  });
});
