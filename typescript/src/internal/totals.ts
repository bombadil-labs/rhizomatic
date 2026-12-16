// Joint totals for 3.20 (docs/alg2/3-20-demands.md, "Work and ownership"). One Totals belongs to
// one comparison call over a fixed sequence of demands. It is fresh for every call, never on a
// meter and never shared with a nested call. The individual 3.18 and 3.19 ceilings stay where
// they are; these inclusive limits bound the private work of the whole call.
import { ExecutionLimit } from "../restricted.ts";

/** Inclusive limits of one call. A private execution policy, not a wire rule. */
export interface Limits {
  readonly demands: number;
  readonly rosters: number;
  readonly members: number;
  readonly candidates: number;
  readonly octets: number;
}

export const LIMITS: Limits = Object.freeze({
  demands: 1_024,
  rosters: 4_096,
  members: 65_536,
  candidates: 4_096,
  octets: 16_777_216,
});

/** Accumulated counts owned by a meter. Only Totals writes them, after each charge fits. */
export interface Counts {
  demands: number;
  rosters: number;
  members: number;
  candidates: number;
  octets: number;
}

export class Totals {
  readonly #limits: Limits;
  readonly #counts: Counts;
  #demands = 0;
  #rosters = 0;
  #members = 0;
  #candidates = 0;
  #octets = 0;

  constructor(limits: Limits, counts: Counts) {
    this.#limits = limits;
    this.#counts = counts;
  }

  /** The number of demands, before reading any entry. */
  demands(n: number): void {
    this.#demands += n;
    if (this.#demands > this.#limits.demands) throw new ExecutionLimit(`a comparison reads more than ${this.#limits.demands} demands`);
    this.#counts.demands += n;
  }

  /** One roster's entry count, before reading its entries. */
  rosters(n: number): void {
    this.#rosters += n;
    if (this.#rosters > this.#limits.rosters) throw new ExecutionLimit(`a comparison reads more than ${this.#limits.rosters} roster entries`);
    this.#counts.rosters += n;
  }

  /** One eligible list's length, before following it. */
  members(n: number): void {
    this.#members += n;
    if (this.#members > this.#limits.members) throw new ExecutionLimit(`a comparison follows more than ${this.#limits.members} members`);
    this.#counts.members += n;
  }

  /** A strict candidate array or one lookup reply's pair of arrays, before reading entries. */
  candidates(n: number): void {
    this.#candidates += n;
    if (this.#candidates > this.#limits.candidates) {
      throw new ExecutionLimit(`a comparison reads more than ${this.#limits.candidates} candidates`);
    }
    this.#counts.candidates += n;
  }

  /** One charged view or one checked q, before copying it. */
  octets(n: number): void {
    this.#octets += n;
    if (this.#octets > this.#limits.octets) throw new ExecutionLimit(`a comparison reads more than ${this.#limits.octets} octets`);
    this.#counts.octets += n;
  }
}
