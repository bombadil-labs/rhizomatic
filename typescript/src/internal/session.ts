// A 3.25 sequence whose later keys become known one step at a time (docs/alg2/3-40-computed-reads.md).
// Only ./program.ts runs one. The fixed sequence of ../sequence.ts and this session share the same
// stepper (./decisions.ts) and the same step sealing, so one comparison, one question index, one
// set of joint totals and one use and octet allowance continue across every step of a call.
//
// The public modules ../demands.ts and ../sequence.ts provide their private constructors here once,
// when they load. This module never exports them: a session seals only the steps it executed itself,
// and a symbolic session (collision tests only) never seals a Sequence.

import type { DemandEntry, Demands, SealedStep } from "../demands.ts";
import { bindKeys, type IndexName } from "../request.ts";
import type { Sequence } from "../sequence.ts";
import { setSize, type Value } from "../value.ts";
import { startSequence, sequenceUseLimit, type Stepper } from "./decisions.ts";
import { DemandsWork } from "./demands.ts";
import { ResponseWork } from "./response.ts";
import { DEFAULT_SEQUENCE_LIMITS, prepareStepwise, type SequenceLimits, type StepRun } from "./sequence.ts";

type SealDemands = (entries: readonly DemandEntry[]) => Demands;
type SealSequence = (state: { readonly entries: number; readonly steps: readonly SealedStep[] }) => Sequence;
let sealDemands: SealDemands | null = null;
let sealSequence: SealSequence | null = null;

/** Called once by ../demands.ts as it loads. */
export function provideDemands(seal: SealDemands): void {
  if (sealDemands !== null) throw new TypeError("the Demands constructor is already provided");
  sealDemands = seal;
}

/** Called once by ../sequence.ts as it loads. */
export function provideSequence(seal: SealSequence): void {
  if (sealSequence !== null) throw new TypeError("the Sequence constructor is already provided");
  sealSequence = seal;
}

/**
 * Seals passed steps of one call into genuine Demands. A probe use carries only the request and
 * coverage of its entry, even after a strict use; a strict use also its response. Entries used
 * again share one DemandEntry across steps.
 */
export function stepSealer(seal: SealDemands): (step: StepRun) => SealedStep {
  const probes = new Map<number, DemandEntry>();
  const stricts = new Map<number, DemandEntry>();
  return (step) => {
    const cache = step.mode === "probe" ? probes : stricts;
    const demandEntries = step.uses.map((u) => {
      let e = cache.get(u.entry);
      if (e === undefined) {
        if (step.mode === "probe") e = Object.freeze({ mode: "probe", request: u.request, coverage: u.coverage });
        else if (u.response === null) throw new Error("a strict use holds a response");
        else e = Object.freeze({ mode: "strict", request: u.request, coverage: u.coverage, response: u.response });
        cache.set(u.entry, e);
      }
      return e;
    });
    return Object.freeze({
      mode: step.mode, index: step.index, keys: step.keys, names: step.names,
      demands: seal(Object.freeze(demandEntries)), entries: Object.freeze(step.uses.map((u) => u.entry)),
    });
  };
}

export type SessionStep =
  | { readonly ok: true; readonly step: SealedStep }
  | { readonly ok: false; readonly reason: "identity-conflict" | "incomplete" };

/**
 * One stepwise sequence of strict reads over the whole slot. Its comparison state is private and
 * lives for one call. After a refusal, a local stop or a host exception it takes no further step.
 */
export class SequenceSession {
  readonly #stepper: Stepper;
  readonly #seal: (step: StepRun) => SealedStep;
  readonly #names: readonly string[];
  readonly #slot: readonly number[];
  readonly #meter: DemandsWork;
  readonly #symbolic: boolean;
  readonly #steps: SealedStep[] = [];
  #open = true;

  private constructor(stepper: Stepper, names: readonly string[], meter: DemandsWork, symbolic: boolean) {
    if (sealDemands === null) throw new Error("the Demands constructor is provided when ../demands.ts loads");
    this.#stepper = stepper;
    this.#seal = stepSealer(sealDemands);
    this.#names = names;
    this.#slot = Object.freeze(names.map((_, j) => j));
    this.#meter = meter;
    this.#symbolic = symbolic;
  }

  static begin(stepper: Stepper, names: readonly string[], meter: DemandsWork, symbolic: boolean): SequenceSession {
    return new SequenceSession(stepper, names, meter, symbolic);
  }

  /** The slot's component names in declared order. */
  get names(): readonly string[] { return this.#names; }

  /**
   * One strict step over the whole slot with keys known now. The program has already checked their
   * exact key schema. Unless `reserved`, its k × c logical uses are reserved first, before any
   * callback of the step.
   */
  step(index: IndexName, keys: Value, reserved: boolean): SessionStep {
    if (!this.#open) throw new Error("a closed session takes no further step");
    this.#open = false;
    const vw = ResponseWork.valueMeter(DemandsWork.responseMeter(this.#meter));
    const binding = bindKeys(index, keys, vw);
    if (binding === null) throw new Error("checked keys have an exact key schema of the index");
    const k = setSize(keys);
    if (!reserved) this.#stepper.reserve(k * this.#slot.length);
    const plan = Object.freeze({ mode: "strict" as const, index, keys, binding, k, slot: this.#slot });
    const stepped = this.#stepper.step(plan);
    if (stepped.outcome !== "passed") return { ok: false, reason: stepped.outcome };
    const sealed = this.#seal(Object.freeze({ mode: "strict", index, keys, names: this.#names, uses: stepped.uses }));
    this.#steps.push(sealed);
    this.#open = true;
    return { ok: true, step: sealed };
  }

  /** The passed sequence of every step so far. Never for a symbolic session. */
  seal(): Sequence {
    if (!this.#open || this.#symbolic) throw new Error("only an open, nonsymbolic session seals its sequence");
    if (sealSequence === null) throw new Error("the Sequence constructor is provided when ../sequence.ts loads");
    this.#open = false;
    return sealSequence(Object.freeze({ entries: this.#stepper.entries, steps: Object.freeze(this.#steps.slice()) }));
  }
}

/**
 * The preflight of a stepwise sequence: the clock, the column array, `steps` slot widths and the
 * `reserved` known uses, then every column in order, answer functions required when any step will
 * run. Nothing calls out here.
 */
export function beginSequence(
  at: bigint | null,
  columns: readonly unknown[],
  steps: number,
  reserved: number,
  meter: DemandsWork,
  label: ((ref: Uint8Array) => Uint8Array) | null = null,
  limits: SequenceLimits = DEFAULT_SEQUENCE_LIMITS,
): SequenceSession {
  const maxUses = sequenceUseLimit(limits);
  const prepared = prepareStepwise(at, columns, steps, reserved, meter, maxUses);
  const stepper = startSequence(prepared, meter, reserved, label, limits);
  return SequenceSession.begin(stepper, prepared.names, meter, label !== null);
}
