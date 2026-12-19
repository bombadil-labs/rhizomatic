// Slice 3.55 (docs/alg2/3-55-rule-items.md), evidence 1: §35's 64 runs of the original program
// (vectors/alg2/replay.md §§34–35). See ./reasons-grid.ts; the expected figures come from the
// hand model of ./reasons-fixture.ts and §§23 and 35's published tables.

import { describe, test } from "node:test";
import { checkGrid } from "./reasons-grid.ts";

describe("§35: same decisions, different contributors (original)", () => {
  test("64 runs: every report verifies offline; every root on both paths; 960 C, 448 M, 640 P and 384 X evaluations; 160 hits and 280 copies; all columns", () => {
    checkGrid("original");
  });
});
