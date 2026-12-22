import { ExecutionLimit } from "../restricted.ts";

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

export class Totals {
  readonly #limits: Limits;
  #demands = 0;
  #rosters = 0;
  #members = 0;
  #candidates = 0;
  #octets = 0;

  constructor(limits: Limits) {
    this.#limits = limits;
  }

  demands(n: number): void {
    this.#demands += n;
    if (this.#demands > this.#limits.demands) throw new ExecutionLimit(`a comparison reads more than ${this.#limits.demands} demands`);
  }

  rosters(n: number): void {
    this.#rosters += n;
    if (this.#rosters > this.#limits.rosters) throw new ExecutionLimit(`a comparison reads more than ${this.#limits.rosters} roster entries`);
  }

  members(n: number): void {
    this.#members += n;
    if (this.#members > this.#limits.members) throw new ExecutionLimit(`a comparison follows more than ${this.#limits.members} members`);
  }

  candidates(n: number): void {
    this.#candidates += n;
    if (this.#candidates > this.#limits.candidates) {
      throw new ExecutionLimit(`a comparison reads more than ${this.#limits.candidates} candidates`);
    }
  }

  octets(n: number): void {
    this.#octets += n;
    if (this.#octets > this.#limits.octets) throw new ExecutionLimit(`a comparison reads more than ${this.#limits.octets} octets`);
  }
}
