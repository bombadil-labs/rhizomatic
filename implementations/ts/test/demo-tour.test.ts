// The tour page (docs/tour.html) runs demo/tour/tour.ts. Its logic lives in tour-logic.ts with no
// DOM. These tests run that logic, so a change that breaks a widget's computation turns CI red.
// Issue #152: the tour threw at load from 2026-09 to 2026-11-22, and no check failed.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { computeId } from "../packages/algebra/src/delta/delta.js";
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
  TOUR_VECTOR_FILES,
  type TourVectors,
} from "../demo/tour/tour-logic.js";

const read = (file: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../../${file}`, import.meta.url), "utf8"));

// The same documents that tour.ts bundles, read from disk.
const VECTORS = Object.fromEntries(
  Object.entries(TOUR_VECTOR_FILES).map(([key, file]) => [key, read(file)]),
) as unknown as TourVectors;

const caseCount = (file: string): number => (read(file) as { cases: unknown[] }).cases.length;

describe("the tour's conformance widget", () => {
  it("tour.ts bundles each vector file of TOUR_VECTOR_FILES under its own key", () => {
    const tour = readFileSync(new URL("../demo/tour/tour.ts", import.meta.url), "utf8");
    for (const [key, file] of Object.entries(TOUR_VECTOR_FILES)) {
      expect(tour, key).toContain(`import ${key}Json from "../../../../${file}" with`);
      expect(tour, key).toContain(`  ${key}: ${key}Json,`);
    }
  });

  it("runs ten suites, and every case of every suite passes", () => {
    const suites = runConformance(VECTORS);
    expect(suites.map((s) => s.label)).toHaveLength(10);
    expect(new Set(suites.map((s) => s.label)).size).toBe(10);
    for (const s of suites) {
      expect(s.cases.length, s.label).toBeGreaterThan(0);
      expect(
        s.cases.filter((c) => !c.pass).map((c) => c.name),
        s.label,
      ).toEqual([]);
    }
  });

  it("each evaluator suite runs every case of its vector file, plus the fixture id check", () => {
    for (const s of runConformance(VECTORS).filter((x) => x.file.startsWith("vectors/l1-eval/"))) {
      expect(s.cases.length, s.file).toBe(caseCount(s.file) + 1);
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

  it("§1 the atom: the default inputs give canonical bytes and their id; an empty role is refused", () => {
    const claims = atomClaims(atomInput);
    const { hex, id } = atomBytes(claims);
    expect(hex).toMatch(/^[0-9a-f]+$/);
    expect(id).toBe(computeId(claims));
    expect(atomClaims({ ...atomInput, value: "1982" }).pointers[1]!.target).toEqual({
      kind: "primitive",
      value: 1982,
    });
    expect(() => atomBytes(atomClaims({ ...atomInput, role: "" }))).toThrow();
  });

  it("§2 perspectives: one delta gives a view at each end; no context means no backpointer", () => {
    const claims = perspectiveClaims(
      "movie:blade_runner",
      "director",
      "person:ridley_scott",
      "movies",
    );
    const set = DeltaSet.from([makeDelta(claims)]);
    expect(Object.keys(JSON.parse(paneFor(set, "movie:blade_runner")))).toEqual(["director"]);
    expect(Object.keys(JSON.parse(paneFor(set, "person:ridley_scott")))).toEqual(["movies"]);
    const one = DeltaSet.from([
      makeDelta(perspectiveClaims("movie:blade_runner", "director", "person:ridley_scott", "")),
    ]);
    expect(paneFor(one, "person:ridley_scott")).toContain("no backpointer");
  });

  it("§2 superposition and §3 lenses: two director claims, four lenses, four views", () => {
    const A = makeWorldA();
    const hview = hviewAt(A.alice, undefined, false);
    expect(hview.props.get("director")).toHaveLength(2);
    const views = SCHEMAS.map((p) => resolveView(p.make(A), hview) as Record<string, unknown>);
    expect(views.map((v) => v["director"])).toEqual([
      "Denis Villeneuve",
      "Ridley Scott",
      "Denis Villeneuve",
      ["Denis Villeneuve", "Ridley Scott"],
    ]);
    expect(views[0]).toEqual({ director: "Denis Villeneuve", title: "Blade Runner", year: 1982 });
  });

  it("§4 history: a retraction removes the claim from the view, the audit marks it, and time travel brings it back", () => {
    const A = makeWorldA();
    const bobs = A.alice.reactor
      .arrivalLog()
      .find((d) => d.claims.author === A.bob.author && JSON.stringify(d).includes("Villeneuve"))!;
    const before = A.clock();
    retract(A, bobs);
    expect(A.bob.reactor.digest()).toBe(A.alice.reactor.digest());
    expect(JSON.parse(historyText(A, undefined, false))["director"]).toBe("Ridley Scott");
    const audit = historyText(A, undefined, true).split("\n");
    expect(audit).toContain(
      `✗ director = "Denis Villeneuve"  — Bob @ t=${bobs.claims.timestamp}  [retracted]`,
    );
    expect(audit.filter((l) => l.startsWith("✗"))).toHaveLength(1);
    expect(JSON.parse(historyText(A, before, false))["director"]).toBe("Denis Villeneuve");
  });

  it("§5 federation: the two peers differ, and one sync makes their digests equal", () => {
    const B = makeWorldB();
    expect(B.kenobi.reactor.digest()).not.toBe(B.vader.reactor.digest());
    syncBoth(B.kenobi, B.vader);
    expect(B.kenobi.reactor.digest()).toBe(B.vader.reactor.digest());
    expect(B.kenobi.reactor.size).toBe(4);
  });

  it("§5b replay: a shuffled replay of the log gives the same digest", () => {
    const B = makeWorldB();
    syncBoth(B.kenobi, B.vader);
    let seed = 7;
    const random = (): number => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646;
    const r = shuffledReplay(B.kenobi.reactor, random);
    expect(r.count).toBe(4);
    expect([...r.order].sort()).toEqual([1, 2, 3, 4]);
    expect(r.replayed).toBe(r.original);
  });

  it("§6c packs: a pack round trip restores the same set", () => {
    const B = makeWorldB();
    const t = packRoundTrip(B.kenobi.reactor.snapshot());
    expect(t).toMatchObject({ size: 2, restored: 2, match: true });
    expect(t.bytes).toBeGreaterThan(0);
  });

  it("§7 derivation: the bot averages the ratings, its receipt replays, and a tampered function fails", () => {
    const d = makeDerivation();
    expect(d.ratings().sort()).toEqual(["8", "9"]);
    expect(d.receipt()?.[0]).toBe("avgRating = 8.5");
    expect(d.verify()).toEqual({ genuine: true, tampered: false });
    d.rate(10, "did:key:zYou");
    expect(d.receipt()?.[0]).toBe("avgRating = 9");
    expect(d.verify()).toEqual({ genuine: true, tampered: false });
  });
});
