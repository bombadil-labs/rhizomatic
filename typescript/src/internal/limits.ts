// Defaults read during module initialization. The Basis calculation and the modules that check
// its private key import each other. These constants must be available whichever loads first.
import type { InvocationLimits } from "./invocation.ts";
import type { SequenceLimits } from "./sequence.ts";
import { LIMITS } from "./totals.ts";
import type { RuleLimits } from "../value.ts";

export const MAX_NODES = 65_536;
export const MAX_TYPE_LEVELS = 128;
export const MAX_ITEM_OCTETS = 16_777_216;
export const MAX_RESULT_FIELDS = 64;
export const MAX_ARITHMETIC_UNITS = 1_048_576;
export const MAX_OPERATION_STEPS = 1_048_576;
export const MAX_OPERATION_COMPONENTS = 1_048_576;
/** The private key of runLoweredWalk in ../value.ts (docs/alg2/3-61-reach.md, "Work and limits"). */
export const LOWERED_WALK: unique symbol = Symbol("lowered walk");
export const RULE_LIMITS: RuleLimits = Object.freeze({
  steps: MAX_OPERATION_STEPS,
  components: MAX_OPERATION_COMPONENTS,
  units: MAX_ARITHMETIC_UNITS,
});

export const INVOCATION_LIMITS: InvocationLimits = Object.freeze({
  octets: 16_777_216,
  arguments: 64,
  argumentNodes: 262_144,
  selections: 64,
  publications: 1_024,
  slots: 64,
  components: 1_024,
  restrictions: 1_024,
  pathOrdinals: 16_384,
  retained: 16_384,
  cutoffs: 65_536,
});

export const MAX_USE_OCTETS = 16_777_216;
export const DEFAULT_SEQUENCE_LIMITS: SequenceLimits = Object.freeze({ joint: LIMITS, useOctets: MAX_USE_OCTETS });
