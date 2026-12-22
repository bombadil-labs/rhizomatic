// The import of Encounters by internal/decisions.ts, forwarded inside the child of
// ./symbolic.test.ts: the real continuing comparison under the label of the run in progress. Bodies,
// their checked Refs and every other user of the class, the response checker included, are untouched.

import assert from "node:assert/strict";
import { Encounters as Real, type Encounter } from "../src/internal/identity.ts";
import type { Work } from "../src/restricted.ts";
import { armed, hexOf, type Experiment } from "./symbolic-experiment.ts";

export type { Encounter };

export class Encounters extends Real {
  readonly #run: Experiment;
  constructor(work: Work, label: ((ref: Uint8Array) => Uint8Array) | null) {
    assert.equal(label, null, "a public entry point runs without a label of its own");
    const run = armed();
    const file = run.label;
    super(work, file === null ? null : (ref) => {
      const address = file(ref);
      run.addresses.push(hexOf(address));
      return address;
    });
    this.#run = run;
    run.comparisons += 1;
  }
  override encounter(ref: Uint8Array, bytes: Uint8Array): Encounter {
    assert.equal(armed(), this.#run, "a comparison never outlives its run");
    const seen = super.encounter(ref, bytes);
    this.#run.encounters.push({ ref: hexOf(ref), bytes, seen });
    return seen;
  }
}
