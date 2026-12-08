// The playground page (docs/playground.html) runs demo/playground/playground.ts. Its logic lives in
// playground-logic.ts with no DOM. These tests run that logic (issue #152).

import { describe, expect, it } from "vitest";
import { makeNegationClaims } from "../packages/algebra/src/delta/set.js";
import { makePlayground, viewText, type ViewInput } from "../demo/playground/playground-logic.js";

const at = (input: Partial<ViewInput>): ViewInput => ({
  root: "movie:blade_runner",
  viewer: "Alice",
  schemaKind: "latest",
  audit: false,
  asOf: undefined,
  ...input,
});

describe("the playground, without a DOM", () => {
  it("seeds three peers, each holding only its own claims", () => {
    const W = makePlayground();
    expect(Object.keys(W.peers)).toEqual(["Alice", "Bob", "Carol"]);
    expect(W.peers["Alice"]!.reactor.size).toBe(2);
    expect(W.peers["Bob"]!.reactor.size).toBe(2);
    expect(W.peers["Carol"]!.reactor.size).toBe(1);
    expect(W.clock()).toBe(10);
    expect(JSON.parse(viewText(W, at({})).output)).toEqual({
      director: "Ridley Scott",
      title: "Blade Runner",
    });
  });

  it("after a sync, each policy gives its own view of the same claims", () => {
    const W = makePlayground();
    W.peers["Alice"]!.pullFrom(W.peers["Bob"]!);
    const view = (schemaKind: string) =>
      JSON.parse(viewText(W, at({ schemaKind })).output) as Record<string, unknown>;
    expect(view("latest")["director"]).toBe("Denis Villeneuve");
    expect(view("trust-alice")["director"]).toBe("Ridley Scott");
    expect(view("trust-bob")["director"]).toBe("Denis Villeneuve");
    expect(view("conflicts")["director"]).toEqual(["Denis Villeneuve", "Ridley Scott"]);
    expect(view("all")["director"]).toEqual(["Ridley Scott", "Denis Villeneuve"]);
    expect(viewText(W, at({})).provenance.split("\n")).toHaveLength(4);
  });

  it("a retraction leaves the view, shows in the audit, and is absent at an earlier time", () => {
    const W = makePlayground();
    const alice = W.peers["Alice"]!;
    const target = alice.reactor
      .arrivalLog()
      .find((d) => JSON.stringify(d.claims).includes("Ridley Scott"))!;
    const before = W.clock();
    const neg = makeNegationClaims(alice.author, W.tick(), target.id, "retracted in playground");
    alice.authorClaims({
      timestamp: neg.timestamp,
      validFrom: neg.timestamp,
      pointers: [...neg.pointers],
    });
    expect(JSON.parse(viewText(W, at({})).output)).toEqual({ title: "Blade Runner" });
    const audit = viewText(W, at({ audit: true }));
    expect(audit.output).toContain(`✗ director = "Ridley Scott"  — Alice @ t=`);
    expect(audit.provenance).toContain("[retracted]");
    expect(JSON.parse(viewText(W, at({ asOf: before })).output)["director"]).toBe("Ridley Scott");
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
