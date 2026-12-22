// Encountered identity comparison: one representative per address (spec/alg2/01-values.md §4, 04-coverage.md §4).
import { compareBytes, type Work } from "../restricted.ts";
import { latin1 } from "./octets.ts";

export type Encounter = "new" | "repeat" | "conflict";

export class Encounters {
  readonly #work: Work;
  readonly #label: ((ref: Uint8Array) => Uint8Array) | null;
  readonly #representatives = new Map<string, Uint8Array>();
  #conflict = false;

  /** Only the collision tests supply a label: it files bodies at a symbolic address for this comparison only. */
  constructor(work: Work, label: ((ref: Uint8Array) => Uint8Array) | null) {
    this.#work = work;
    this.#label = label;
  }

  /** Whether two unequal bodies were encountered at one address. */
  get conflict(): boolean { return this.#conflict; }
  /** Distinct addresses holding a representative. */
  get size(): number { return this.#representatives.size; }

  /** Compare one accepted body at its checked Ref with the representative there. */
  encounter(ref: Uint8Array, bytes: Uint8Array): Encounter {
    const address = latin1(this.#label === null ? ref : this.#label(new Uint8Array(ref)));
    const first = this.#representatives.get(address);
    if (first === undefined) {
      this.#representatives.set(address, bytes);
      return "new";
    }
    if (first.length === bytes.length && compareBytes(first, bytes, this.#work) === 0) return "repeat";
    this.#conflict = true;
    return "conflict";
  }
}
