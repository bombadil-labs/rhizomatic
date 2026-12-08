// The playground page (docs/playground.html) runs demo/playground/playground.ts. Its logic lives in
// playground-logic.ts with no DOM: the page's handlers call the same functions as these tests. The
// tests assert the exact text that the view panel shows (issue #152).

import { describe, expect, it } from "vitest";
import {
  makePlayground,
  retract,
  sliderPosition,
  syncPair,
  viewText,
  type ViewInput,
} from "../demo/playground/playground-logic.js";

const at = (input: Partial<ViewInput>): ViewInput => ({
  root: "movie:blade_runner",
  viewer: "Alice",
  schemaKind: "latest",
  audit: false,
  asOf: undefined,
  ...input,
});

const ALICE_PROVENANCE = ["director: f36d6de26b… by Alice t=3", "title: 7ae53e5262… by Alice t=1"];
const BOB_PROVENANCE = ["director: b5a2b7f33a… by Bob t=5", "year: 461d65db70… by Bob t=7"];
const SYNCED_PROVENANCE = [
  "director: b5a2b7f33a… by Bob t=5",
  "director: f36d6de26b… by Alice t=3",
  "title: 7ae53e5262… by Alice t=1",
  "year: 461d65db70… by Bob t=7",
].join("\n");

describe("the playground, without a DOM", () => {
  it("seeds three peers, and each viewer sees exactly its own claims", () => {
    const W = makePlayground();
    expect(Object.keys(W.peers)).toEqual(["Alice", "Bob", "Carol"]);
    expect(W.clock()).toBe(10);
    expect(viewText(W, at({ viewer: "Alice" }))).toEqual({
      output: '{\n  "title": "Blade Runner",\n  "director": "Ridley Scott"\n}',
      provenance: ALICE_PROVENANCE.join("\n"),
    });
    expect(viewText(W, at({ viewer: "Bob" }))).toEqual({
      output: '{\n  "director": "Denis Villeneuve",\n  "year": 1982\n}',
      provenance: BOB_PROVENANCE.join("\n"),
    });
    expect(viewText(W, at({ viewer: "Carol" }))).toEqual({
      output: '{\n  "rating": 9\n}',
      provenance: "rating: 9490059ef2… by Carol t=9",
    });
  });

  it("a sync button joins exactly the two peers, both ways, and leaves the third alone", () => {
    const W = makePlayground();
    const carol = W.peers["Carol"]!.reactor.digest();
    syncPair(W, "Alice", "Bob");
    expect(Object.values(W.peers).map((p) => p.reactor.size)).toEqual([4, 4, 1]);
    expect(W.peers["Alice"]!.reactor.digest()).toBe(W.peers["Bob"]!.reactor.digest());
    expect(W.peers["Carol"]!.reactor.digest()).toBe(carol);
    expect(viewText(W, at({ viewer: "Bob" }))).toEqual({
      output: '{\n  "director": "Denis Villeneuve",\n  "year": 1982,\n  "title": "Blade Runner"\n}',
      provenance: SYNCED_PROVENANCE,
    });
    expect(viewText(W, at({ viewer: "Carol" })).output).toBe('{\n  "rating": 9\n}');
    syncPair(W, "Carol", "Bob");
    expect(Object.values(W.peers).map((p) => p.reactor.size)).toEqual([4, 5, 5]);
  });

  it("after a sync, each policy gives its exact view of the same claims", () => {
    const W = makePlayground();
    syncPair(W, "Alice", "Bob");
    const view = (schemaKind: string): string => viewText(W, at({ schemaKind })).output;
    const latest =
      '{\n  "title": "Blade Runner",\n  "director": "Denis Villeneuve",\n  "year": 1982\n}';
    expect(view("latest")).toBe(latest);
    expect(view("trust-alice")).toBe(
      '{\n  "title": "Blade Runner",\n  "director": "Ridley Scott",\n  "year": 1982\n}',
    );
    expect(view("trust-bob")).toBe(latest);
    expect(view("conflicts")).toBe(
      '{\n  "director": [\n    "Denis Villeneuve",\n    "Ridley Scott"\n  ],\n  "title": "Blade Runner",\n  "year": 1982\n}',
    );
    expect(view("all")).toBe(
      '{\n  "title": [\n    "Blade Runner"\n  ],\n  "director": [\n    "Ridley Scott",\n    "Denis Villeneuve"\n  ],\n  "year": [\n    1982\n  ]\n}',
    );
    expect(viewText(W, at({})).provenance).toBe(SYNCED_PROVENANCE);
  });

  it("the retract button negates exactly its claim: the view, the audit and the provenance show it, and an earlier time does not", () => {
    const W = makePlayground();
    const alice = W.peers["Alice"]!;
    const target = alice.reactor.arrivalLog().find((d) => d.claims.timestamp === 3)!;
    retract(W, "Alice", target.id);
    const negation = alice.reactor.arrivalLog().at(-1)!;
    expect(negation.claims.author).toBe(alice.author);
    expect(negation.claims.timestamp).toBe(11);
    expect(alice.reactor.negationsOf(target.id)).toEqual([negation.id]);
    const retracted = [
      "director: f36d6de26b… by Alice t=3 [retracted]",
      "title: 7ae53e5262… by Alice t=1",
    ];
    expect(viewText(W, at({}))).toEqual({
      output: '{\n  "title": "Blade Runner"\n}',
      provenance: retracted.join("\n"),
    });
    expect(viewText(W, at({ audit: true }))).toEqual({
      output: [
        '✗ director = "Ridley Scott"  — Alice @ t=3  [retracted]',
        '✓ title = "Blade Runner"  — Alice @ t=1',
      ].join("\n"),
      provenance: retracted.join("\n"),
    });
    expect(viewText(W, at({ asOf: 10 }))).toEqual({
      output: '{\n  "title": "Blade Runner",\n  "director": "Ridley Scott"\n}',
      provenance: ALICE_PROVENANCE.join("\n"),
    });
    expect(viewText(W, at({ viewer: "Bob" })).output).toBe(
      '{\n  "director": "Denis Villeneuve",\n  "year": 1982\n}',
    );
  });

  it("the time slider follows the clock until the visitor moves it (issue #226)", () => {
    const W = makePlayground();
    const target = W.peers["Alice"]!.reactor.arrivalLog().find((d) => d.claims.timestamp === 3)!;
    // The page opens with the slider at the clock, 10. The retraction moves the clock to 11.
    retract(W, "Alice", target.id);
    expect(W.clock()).toBe(11);
    // A slider that the visitor did not move goes to the clock, and the view shows the retraction.
    const followed = sliderPosition(W.clock(), 10, false);
    expect(followed).toEqual({ value: 11, asOf: undefined });
    expect(viewText(W, at({ asOf: followed.asOf })).output).toBe('{\n  "title": "Blade Runner"\n}');
    // A slider that the visitor moved stays where the visitor put it.
    const kept = sliderPosition(W.clock(), 10, true);
    expect(kept).toEqual({ value: 10, asOf: 10 });
    expect(viewText(W, at({ asOf: kept.asOf })).output).toBe(
      '{\n  "title": "Blade Runner",\n  "director": "Ridley Scott"\n}',
    );
    // A moved slider at the clock means now.
    expect(sliderPosition(W.clock(), 11, true)).toEqual({ value: 11, asOf: undefined });
  });

  it("an entity with no claims gives an empty view and no provenance", () => {
    const W = makePlayground();
    expect(viewText(W, at({ root: "movie:none" }))).toEqual({
      output: "{}",
      provenance: "(no contributing deltas)",
    });
    expect(viewText(W, at({ root: "movie:none", audit: true })).output).toBe("(nothing here yet)");
  });
});
