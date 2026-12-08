// The tour page (docs/tour.html) runs demo/tour/tour.ts. Its logic lives in tour-logic.ts with no
// DOM. These tests run that logic and assert the exact values that the page shows, so a change
// that breaks a widget's computation turns CI red. Issue #152: the tour threw at load from 2026-09
// to 2026-11-22, and no check failed. The ids and digests below are content addresses of fixed
// inputs, so they are stable (P5).

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canonicalHex, computeId } from "../packages/algebra/src/delta/delta.js";
import { DeltaSet, makeDelta } from "../packages/algebra/src/delta/set.js";
import { syncBoth } from "../packages/peer/src/federation/peer.js";
import { resolveView } from "../packages/algebra/src/resolve-kernel/resolution.js";
import {
  SCHEMAS,
  atomBytes,
  atomClaims,
  historyText,
  hviewAt,
  makeDerivation,
  makeWorldA,
  makeWorldB,
  packRoundTrip,
  paneFor,
  perspectiveClaims,
  retract,
  runConformance,
  shuffledReplay,
  valueOf,
  TOUR_VECTOR_FILES,
  type TourVectors,
} from "../demo/tour/tour-logic.js";

const read = (file: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../../${file}`, import.meta.url), "utf8"));

// The same documents that tour.ts bundles, read from disk.
const VECTORS = Object.fromEntries(
  Object.entries(TOUR_VECTOR_FILES).map(([key, file]) => [key, read(file)]),
) as unknown as TourVectors;

type Key = keyof typeof TOUR_VECTOR_FILES;
const names = (key: Key, field: "name" | "keyId"): string[] =>
  (read(TOUR_VECTOR_FILES[key]) as Array<Record<string, string>>).map((v) => v[field]!);
const evalNames = (key: Key): string[] => [
  "fixture ids are pinned",
  ...(read(TOUR_VECTOR_FILES[key]) as { cases: Array<{ name: string }> }).cases.map((c) => c.name),
];

// Each suite of the widget, in page order: the vector file it must run, and its case names.
const EXPECTED: ReadonlyArray<readonly [string, Key, string[]]> = [
  ["canonical CBOR bytes + content addresses", "deltas", names("deltas", "name")],
  ["Ed25519 keys derive from pinned seeds", "keys", names("keys", "keyId")],
  ["deterministic signatures, verification, tamper-rejection", "signed", names("signed", "name")],
  ["delta-set digest (order-independent)", "setDigest", ["set of all deltas.json vectors"]],
  ["evaluator: select / union / mask", "evalBasic", evalNames("evalBasic")],
  ["evaluator: group / prune (HyperViews)", "evalHview", evalNames("evalHview")],
  ["evaluator: expand / fix (schemas)", "evalExpand", evalNames("evalExpand")],
  ["evaluator: resolve (schemas → Views)", "evalResolve", evalNames("evalResolve")],
  ["evaluator: parameterized terms (holes)", "evalHoles", evalNames("evalHoles")],
  ["evaluator: the aliased closure (SPEC-9)", "evalAliased", evalNames("evalAliased")],
];

describe("the tour's conformance widget", () => {
  it("source text: tour.ts imports each file of TOUR_VECTOR_FILES and passes it under its own key", () => {
    // tour.ts cannot load without a DOM, so this reads its source text. It does not run it.
    const tour = readFileSync(new URL("../demo/tour/tour.ts", import.meta.url), "utf8");
    for (const [key, file] of Object.entries(TOUR_VECTOR_FILES)) {
      expect(tour, key).toContain(`import ${key}Json from "../../../../${file}" with`);
      expect(tour, key).toContain(`  ${key}: ${key}Json,`);
    }
    expect(tour).toContain("runConformance(VECTORS)");
    expect(tour).toContain("runRustConformance(RUST, VECTORS)");
  });

  it("runs each suite on its own vector file: the label, the file, and every case name in order", () => {
    const suites = runConformance(VECTORS);
    expect(suites.map((s) => [s.label, s.file])).toEqual(
      EXPECTED.map(([label, key]) => [label, TOUR_VECTOR_FILES[key]]),
    );
    for (const [i, [label, , expected]] of EXPECTED.entries()) {
      expect(expected.length, label).toBeGreaterThan(0);
      expect(
        suites[i]!.cases.map((c) => c.name),
        label,
      ).toEqual(expected);
    }
  });

  it("every case of every suite passes", () => {
    for (const s of runConformance(VECTORS)) {
      expect(
        s.cases.filter((c) => !c.pass).map((c) => c.name),
        s.label,
      ).toEqual([]);
    }
  });
});

describe("the tour's widgets, without a DOM", () => {
  const atomInput = {
    author: "alice",
    timestamp: 1,
    entity: "movie:blade_runner",
    role: "movie",
    prop: "director",
    value: "Ridley Scott",
  };

  it("§1 the atom: the default inputs give the exact canonical bytes and id; an empty role is refused", () => {
    const claims = atomClaims(atomInput);
    expect(claims).toEqual({
      author: "alice",
      timestamp: 1,
      validFrom: 1,
      pointers: [
        {
          role: "movie",
          target: {
            kind: "entity",
            entity: { id: "movie:blade_runner", context: "director" },
          },
        },
        { role: "director", target: { kind: "primitive", value: "Ridley Scott" } },
      ],
    });
    const { hex, id } = atomBytes(claims);
    expect(hex).toBe(canonicalHex(claims));
    expect(id).toBe(computeId(claims));
    expect(hex).toBe(
      "a466617574686f7265616c69636568706f696e7465727382a264726f6c65656d6f76696566746172676574a2" +
        "626964726d6f7669653a626c6164655f72756e6e657267636f6e74657874686469726563746f72a264726f6c" +
        "65686469726563746f72667461726765746c5269646c65792053636f74746974696d657374616d70f93c0069" +
        "76616c696446726f6df93c00",
    );
    expect(id).toBe("1e20d6cd5d9d7e56db65565d7be5d88a4220e00a191d0c510f82cd0059eeccffc935");
    expect(atomClaims({ ...atomInput, value: "1982" }).pointers[1]!.target).toEqual({
      kind: "primitive",
      value: 1982,
    });
    expect(atomClaims({ ...atomInput, value: " " }).pointers[1]!.target).toEqual({
      kind: "primitive",
      value: " ",
    });
    expect(() => atomBytes(atomClaims({ ...atomInput, role: "" }))).toThrow();
  });

  it("§2 perspectives: one delta gives the exact view at each end; no context means no backpointer", () => {
    const claims = perspectiveClaims(
      "movie:blade_runner",
      "director",
      "person:ridley_scott",
      "movies",
    );
    expect(claims.pointers.map((p) => p.role)).toEqual(["movie", "director"]);
    const set = DeltaSet.from([makeDelta(claims)]);
    expect(paneFor(set, "movie:blade_runner")).toBe('{\n  "director": "person:ridley_scott"\n}');
    expect(paneFor(set, "person:ridley_scott")).toBe('{\n  "movies": "movie:blade_runner"\n}');
    const one = DeltaSet.from([
      makeDelta(perspectiveClaims("movie:blade_runner", "director", "person:ridley_scott", "")),
    ]);
    expect(paneFor(one, "person:ridley_scott")).toBe(
      "{}  ← no backpointer. The reference exists;\n    the property was never granted.",
    );
    expect(paneFor(one, "movie:blade_runner")).toBe('{\n  "director": "person:ridley_scott"\n}');
  });

  it("§2 superposition: the two director claims, each with its value, author, time and id", () => {
    const A = makeWorldA();
    const entries = hviewAt(A.alice, undefined, false).props.get("director") ?? [];
    expect(
      entries.map((e) => [
        valueOf(e.delta.claims),
        A.whoIs(e.delta.claims.author),
        e.delta.claims.timestamp,
        e.delta.id.slice(4, 16),
      ]),
    ).toEqual([
      ['"Denis Villeneuve"', "Bob", 5, "b5a2b7f33afe"],
      ['"Ridley Scott"', "Alice", 3, "f36d6de26b5f"],
    ]);
  });

  it("§3 lenses: the exact view of each of the four lenses", () => {
    const A = makeWorldA();
    const hview = hviewAt(A.alice, undefined, false);
    expect(SCHEMAS.map((p) => [p.label, JSON.stringify(resolveView(p.make(A), hview))])).toEqual([
      ["latest wins", '{"title":"Blade Runner","director":"Denis Villeneuve","year":1982}'],
      ["trust Alice", '{"title":"Blade Runner","director":"Ridley Scott","year":1982}'],
      ["trust Bob", '{"title":"Blade Runner","director":"Denis Villeneuve","year":1982}'],
      [
        "surface conflicts",
        '{"director":["Denis Villeneuve","Ridley Scott"],"title":"Blade Runner","year":1982}',
      ],
    ]);
  });

  it("§4 history: the exact view and audit before and after a retraction, and as of an earlier time", () => {
    const A = makeWorldA();
    expect(A.clock()).toBe(8);
    expect(historyText(A, undefined, false)).toBe(
      '{\n  "title": "Blade Runner",\n  "director": "Denis Villeneuve",\n  "year": 1982\n}',
    );
    expect(historyText(A, undefined, true)).toBe(
      [
        '✓ director = "Denis Villeneuve"  — Bob @ t=5',
        '✓ director = "Ridley Scott"  — Alice @ t=3',
        '✓ title = "Blade Runner"  — Alice @ t=1',
        "✓ year = 1982  — Bob @ t=7",
      ].join("\n"),
    );
    const bobs = A.alice.reactor.arrivalLog().find((d) => d.claims.timestamp === 5)!;
    retract(A, bobs);
    const negation = A.bob.reactor.arrivalLog().at(-1)!;
    expect(negation.claims.author).toBe(A.bob.author);
    expect(negation.claims.timestamp).toBe(9);
    expect(A.alice.reactor.negationsOf(bobs.id)).toEqual([negation.id]);
    expect(A.bob.reactor.digest()).toBe(A.alice.reactor.digest());
    expect(historyText(A, undefined, false)).toBe(
      '{\n  "title": "Blade Runner",\n  "director": "Ridley Scott",\n  "year": 1982\n}',
    );
    expect(historyText(A, undefined, true)).toBe(
      [
        '✗ director = "Denis Villeneuve"  — Bob @ t=5  [retracted]',
        '✓ director = "Ridley Scott"  — Alice @ t=3',
        '✓ title = "Blade Runner"  — Alice @ t=1',
        "✓ year = 1982  — Bob @ t=7",
      ].join("\n"),
    );
    expect(historyText(A, 8, false)).toBe(
      '{\n  "title": "Blade Runner",\n  "director": "Denis Villeneuve",\n  "year": 1982\n}',
    );
    expect(historyText(A, 4, false)).toBe(
      '{\n  "title": "Blade Runner",\n  "director": "Ridley Scott"\n}',
    );
  });

  it("§5 federation: the exact digest of each peer, before and after one sync", () => {
    const B = makeWorldB();
    expect([B.kenobi.reactor.digest(), B.vader.reactor.digest()]).toEqual([
      "1e200bc9caeabbcbe05285dc802e0b2d9464695d7e11b196a0999541726d7f08cc87",
      "1e2082d52f48b7ddcb73c76ecc2a9408223821181e0f25a435e2391b04bef1d4b136",
    ]);
    expect([B.kenobi.reactor.size, B.vader.reactor.size]).toEqual([2, 2]);
    syncBoth(B.kenobi, B.vader);
    const synced = "1e20c9dca4f77e1222380b7d8c1942e04e524d6be422a00a3542ea00ce1d64ca6082";
    expect([B.kenobi.reactor.digest(), B.vader.reactor.digest()]).toEqual([synced, synced]);
    expect(B.kenobi.reactor.size).toBe(4);
  });

  it("§5b replay: a shuffled replay of the log gives the exact order and the same digest", () => {
    const B = makeWorldB();
    syncBoth(B.kenobi, B.vader);
    let seed = 7;
    const random = (): number => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646;
    const synced = "1e20c9dca4f77e1222380b7d8c1942e04e524d6be422a00a3542ea00ce1d64ca6082";
    expect(shuffledReplay(B.kenobi.reactor, random)).toEqual({
      count: 4,
      order: [3, 4, 2, 1],
      original: synced,
      replayed: synced,
    });
  });

  it("§6c packs: the exact size, byte count and pack id of the round trip", () => {
    const B = makeWorldB();
    expect(packRoundTrip(B.kenobi.reactor.snapshot())).toEqual({
      size: 2,
      bytes: 736,
      packId: "1e2055b1b3f3f588e685e051915cd063a082f6fd78870ace323e801adffebffa0c0f",
      restored: 2,
      match: true,
    });
  });

  it("§7 derivation: the exact ratings and receipt, a replay that verifies, and a tampered function that fails", () => {
    const d = makeDerivation();
    expect(d.ratings()).toEqual(["8", "9"]);
    const receipt = (avg: string, id: string, from: string): string[] => [
      `avgRating = ${avg}`,
      "",
      "author  ed25519:c9077518cfa438767ed68c71…  (the bot's own keypair)",
      `id      ${id}…`,
      "rhizomatic.derived.by    = fn:avgRating",
      `rhizomatic.derived.from  = ${from}…  (the content hash of the exact input view)`,
      "rhizomatic.derived.under = binding:avg",
    ];
    expect(d.receipt()).toEqual(
      receipt("8.5", "1e2066757592c9fa83c866413795a8d4", "1e206d9779eaaa26b1eb21ae"),
    );
    expect(d.verify()).toEqual({ genuine: true, tampered: false });
    d.rate(10, "did:key:zYou");
    expect(d.ratings()).toEqual(["8", "10", "9"]);
    expect(d.receipt()).toEqual(
      receipt("9", "1e20e2155609d638dc4503ce10ca942f", "1e202dd270e4381d88c19510"),
    );
    expect(d.verify()).toEqual({ genuine: true, tampered: false });
  });
});
