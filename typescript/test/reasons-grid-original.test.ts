import { describe, test } from "node:test";
import { checkGrid } from "./reasons-grid.ts";

describe("§35: same decisions, different contributors (original)", () => {
  test("64 runs: every report verifies offline; every root on both paths; 960 C, 448 M, 640 P and 384 X evaluations; 160 hits and 280 copies; all columns", () => {
    checkGrid("original");
  });
});
