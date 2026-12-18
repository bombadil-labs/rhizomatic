// The conditional calculation of a Basis: spec/alg2/14-basis.md §3 steps 2–4 for programs with no
// demanded correction, under the local policy of docs/alg2/4-12-calculation.md.
//
// calculateBasis takes a sealed BasisInputs of ./inputs.ts (4.11) and an optional meter. There is
// no ambient or caller-supplied response, hook, lookup, decision, previous run, proof check or
// invocation. To start from bytes, decode with ./basis.ts (4.9), resolve the program closure
// independently and run 4.11 first; a negative there already defeats the calculation. Local and
// received items take the same path. The trusted recipient has permission to examine and calculate
// on this material. The answer is a sealed BasisCalculation or a single negative { ok: false }
// with no reason, site, partial data or diagnostic. Both leave the inputs usable. No execution
// grant, verified flag, run, observation, wire item, semantic refusal or evidence handle results.
// A pass says only what follows from these rows: a conditional row never becomes an authenticated
// one, and body validity, implied rows, signers, inventory agreement and authorization wait for
// verification against a run.
//
// Order. Misuse first, TypeError: a forged or proxied meter or description, then a limit that is
// not a lowering. Then, before execution, a local stop with Unimplemented when any marked
// instruction of any demanded instance is a correction, even one after an earlier read; an idle
// correction or an unused import does not stop it. Then the supplied entries are indexed once.
// Then the demanded instances run from the root, each marked instruction once in declaration
// order, each call in place: every argument once in the imported parameter order (ignored ones
// included), value arguments evaluated in the caller, relation arguments taken from their
// producers, then every selected port of the child, each linked to its own child output. The root
// binds only the arguments the Basis carries, at their original ordinals: a value parameter it
// leaves out stays unbound and is never read (4.11 guarantees it), with no placeholder; children
// are bound completely. Reads use the actual typed key Set at that point and the effective slot of
// their instance: each key in typed Set order, then each component in slot order, a lookup of the
// complete triple (component, index, exact encoded key pair, schema and every constraint
// included) for every logical use, repeats included. The first absent triple is a negative at
// once. An empty key Set gives a typed empty result and no use. The responses of one read merge
// by whole typed row (the strict union of ./value.ts buildUnion), keeping every contributor, each
// key's range and every completed miss; distinct Pointer rows stay distinct under typed equality.
// No implied-row, body, signer or inventory check. After the last demanded instruction any entry
// with no use is a negative. Then the actual outputs and then the candidates are compared with
// the claimed ones, each record in its Text order, by full canonical typed equality (Numbers by
// reduced numerator and denominator, empty relations included), stopping at the first mismatch.
// No claimed result is read as an operand, and no digest stands in for equality.
//
// Inspection. Direct positional access; a bad position throws RangeError and a forged or proxied
// handle TypeError; values, run handles and the 4.11 description are sealed and shared, arrays
// fresh. calculationInputs gives the description (instances, slots, components, links of the
// checked declarations: see ./inputs.ts and programInstruction of ./program.ts).
// calculationArgument tells an absent root parameter from a bound one; calculationInstruction an
// idle site from an executed one, with its typed result and the landed OperationRun, ValuesRun or
// SummaryRun (decisions, rejected rows, pairs, groups, contributors and collected producers), its
// read, or a call's child, arguments and ports; calculationResult links each returned port to its
// own output of the child. calculationField gives the actual value behind every observed field.
// From a read: its site, local slot, index, keys, union, ranges per key and the contributors of
// each union row as (use, response row). From a use: its read, generating key, slot position,
// component, table position and response size. From an entry: every use in execution order, and
// with calculationQuestion its question without revision.
//
// Work and limits. CALCULATION_LIMITS, inclusive per calculation; tests may lower them. Program
// budgets shared by every call: 67,108,864 executed expression occurrences, 8,388,608 operand rows
// (read keys, relation arguments and every operand position, both roles even when shared, charged
// before the instruction) and 4,194,304 result nodes of expand, join and summarize; the landed
// operation, arithmetic, Number comparison, collect and Set limits stay. Each read when reached:
// one read against 16, then its width against 1,024 slot positions in total, then key count times
// width against 1,024 uses in total, each checked before the work it covers; empty reads count.
// The embedded key pair of every logical use is charged against 16,777,216 octets in total before
// its lookup; each key is sized within what is left before its octets are written once. A
// crossing throws ExecutionLimit with no answer; an earlier missing triple decides before any
// later read's limits. CalculationWork counts each step (see its getters) and accumulates across
// calculations and failures; allowances are per calculation.
//
// Outside the counters, bounded by the item, the graph and the reached work: one encoded key pair
// per table entry and per read key; one group record per (component, index); one Value per bound
// argument, result and key element; the union arrays of each read (k + 1 ranges, one size per
// use, two positions per received row); four integers per use and one per entry for the use
// index; and inspection copies proportional to what is returned.

import { calculateWith, CALCULATION_LIMITS, CalculationWork, type CalculateBasis } from "./internal/calculation.ts";
import type { BasisInputs } from "./inputs.ts";

export {
  BasisCalculation, CalculationWork, CALCULATION_LIMITS, calculationArgument, calculationContributors, calculationEntryUses, calculationField,
  calculationInputs, calculationInstruction, calculationQuestion, calculationRange, calculationRead, calculationReads, calculationResult,
  calculationUse, calculationUses, isBasisCalculation,
  type CalculateBasis, type CalculationInstructionFields, type CalculationLimits, type CalculationQuestionFields, type CalculationReadFields,
  type CalculationUseFields,
} from "./internal/calculation.ts";

/** Calculates one Basis from its checked inputs (see the module comment). */
export function calculateBasis(inputs: BasisInputs, meter: CalculationWork = new CalculationWork()): CalculateBasis {
  return calculateWith(inputs, meter, CALCULATION_LIMITS);
}
