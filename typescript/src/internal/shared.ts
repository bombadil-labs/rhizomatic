// One comparison across supplied reads and corrections (docs/alg2/3-45-shared-evidence.md), the
// runner behind ../shared.ts. Only this module holds the key that starts its stepper, seals its
// steps and finishes its corrections. The stepper, the question index, the identity and inventory
// comparison, the joint totals and the logical allowances are those of 3.25 and 3.40
// (./decisions.ts); a correction reuses the traversal of correctEndpoints (traverseEndpoints).
import type { Correction } from "../correct.ts";
import { finishShared } from "../correct.ts";
import { sharedSealer, type Demands } from "../demands.ts";
import { bindKeys, isIndexName, type IndexName, type KeyBinding } from "../request.ts";
import { ExecutionLimit } from "../restricted.ts";
import { assembleStrict, type StrictRead } from "../strict.ts";
import { assembleReports, type ProbeReports } from "../probe.ts";
import {
  buildPointerUnion, hasType, isValue, makeValue, MAX_NODES, reachedRefs, RULE_LIMITS, requireBoundRule, setSize, startSharedRules, startSourceRule,
  type BoundRule, type Value, type ValueType,
} from "../value.ts";
import type { Position } from "./decisions.ts";
import { arrayLength } from "./acquire.ts";
import { CorrectWork } from "./correct-work.ts";
import {
  responseValue, sequenceBounds, startSharedStepper, traverseDiscovery, traverseDiscoveryParts, traverseEndpoints, responseRows, type Acquirer, type PartsVisitRun, type Failure, type SharedStepper, type UseKind,
} from "./decisions.ts";
import { DemandsWork } from "./demands.ts";
import { DiscoverWork } from "./discover-work.ts";
import { demandsPerRef, indexParts, partitionMisses, type PartsRanges, type PartsState } from "./discover.ts";
import { ResponseWork } from "./response.ts";
import {
  DEFAULT_SEQUENCE_LIMITS, MAX_SEQUENCE_COLUMNS, prepareCheckedStepwise, prepareStepwise, readColumns, type CheckedColumns, type SequenceLimits,
} from "./sequence.ts";
import { SequenceWork } from "./sequence-work.ts";
import { requireProgramKey } from "./program.ts";

const sharedKey = Symbol("shared reads and corrections");
export function requireSharedKey(key: unknown): void {
  if (key !== sharedKey) throw new TypeError("only a run of supplied reads and corrections can use this step");
}

/** An indexed strict read: its index, checked key Set and slot of distinct table positions. */
export interface SharedRead {
  readonly kind: "read";
  readonly index: IndexName;
  readonly keys: Value;
  readonly slot: readonly number[];
}

/** A correction: checked D and roles, a bound rule and the slots S, H and P of table positions. */
export interface SharedCorrection {
  readonly kind: "correct";
  readonly candidates: Value;
  readonly roles: Value;
  readonly rule: BoundRule;
  readonly S: readonly number[];
  readonly H: readonly number[];
  readonly P: readonly number[];
}

export type SharedStep = SharedRead | SharedCorrection;

/** The private limits of one run. Only tests lower them; none can be raised. */
export interface SharedLimits {
  readonly sequence: SequenceLimits;
  /** One allowance of rule steps, comparison components and arithmetic units across corrections. */
  readonly rule: unknown;
  /** Expanded nodes of one resolved pair, MAX_NODES at most. */
  readonly pairNodes: number;
}

export const DEFAULT_SHARED_LIMITS: SharedLimits = Object.freeze({ sequence: DEFAULT_SEQUENCE_LIMITS, rule: RULE_LIMITS, pairNodes: MAX_NODES });

const SEEDS_T: ValueType = { kind: "set", of: { kind: "record", fields: [["ref", { kind: "ref" }]] } };
const POINTER_SET: ValueType = {
  kind: "set",
  of: {
    kind: "record",
    fields: [
      ["ref", { kind: "ref" }], ["position", { kind: "number" }], ["role", { kind: "text" }],
      ["target", { kind: "target" }], ["context", { kind: "option", of: { kind: "text" } }],
    ],
  },
};
const ROLES_T: ValueType = { kind: "set", of: { kind: "record", fields: [["role", { kind: "text" }]] } };

type ReadPlan = {
  readonly kind: "read";
  readonly index: IndexName;
  readonly keys: Value;
  readonly binding: KeyBinding;
  readonly k: number;
  readonly slot: readonly number[];
};
type CorrectionPlan = {
  readonly kind: "correct";
  readonly seeds: Value;
  readonly roles: Value;
  readonly rule: BoundRule;
  readonly s: number;
  readonly r: number;
  readonly S: readonly number[];
  readonly H: readonly number[];
  readonly P: readonly number[];
};

/**
 * One slot of a step: the length, then the summed widths, then (through `uses`) the logical uses it
 * fixes, before its entries; nonempty, distinct table positions, each own entry read once.
 */
function readSlot(slot: unknown, c: number, what: string, total: { widths: number; uses: number }, bounds: { widths: number; uses: number },
  uses: (w: number) => number): readonly number[] {
  if (!Array.isArray(slot)) throw new TypeError(`${what} must be an array of column positions`);
  const w = arrayLength(slot);
  total.widths += w;
  if (total.widths > bounds.widths) throw new ExecutionLimit(`a run has more than ${bounds.widths} slot entries`);
  total.uses += uses(w);
  if (total.uses > bounds.uses) throw new ExecutionLimit(`a run has more than ${bounds.uses} uses`);
  if (w === 0) throw new TypeError(`${what} names at least one column`);
  const out: number[] = [];
  const seen = new Set<number>();
  for (let x = 0; x < w; x += 1) {
    if (!Object.hasOwn(slot, x)) throw new TypeError(`an entry of ${what} is missing`);
    const v: unknown = slot[x];
    if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v >= c) throw new TypeError(`an entry of ${what} must be a position in the column array`);
    if (seen.has(v)) throw new TypeError(`${what} names each column once`);
    seen.add(v);
    out.push(v === 0 ? 0 : v);
  }
  return Object.freeze(out);
}

/**
 * The whole input before any column entry (3.45 "Supplied operations" 2 and 3): the meter, the
 * clock, the column and step array lengths, then each step in order, then each column once in
 * table order, its answer function exactly when some slot names it, then distinct names. Every
 * field, length and own entry is read once per appearance and owned here.
 */
function prepare(at: unknown, columns: unknown, steps: unknown, meter: DemandsWork, bounds: ReturnType<typeof sequenceBounds>) {
  const sw = DemandsWork.sequenceMeter(meter); // the private brand before reading caller fields
  SequenceWork.call(sw);
  const vw = ResponseWork.valueMeter(DemandsWork.responseMeter(meter));
  if (at !== null && typeof at !== "bigint") throw new TypeError("the clock is null or a bigint Time");
  if (!Array.isArray(columns)) throw new TypeError("the columns must be an array");
  const c = arrayLength(columns);
  if (c > MAX_SEQUENCE_COLUMNS) throw new ExecutionLimit(`a run has more than ${MAX_SEQUENCE_COLUMNS} columns`);
  if (!Array.isArray(steps)) throw new TypeError("the steps must be an array");
  const n = arrayLength(steps);
  if (n > bounds.steps) throw new ExecutionLimit(`a run has more than ${bounds.steps} steps`);

  const plans: (ReadPlan | CorrectionPlan)[] = [];
  const answering = new Set<number>();
  const total = { widths: 0, uses: 0 };
  for (let s = 0; s < n; s += 1) {
    if (!Object.hasOwn(steps, s)) throw new TypeError("a step is missing");
    const raw: unknown = steps[s];
    if (typeof raw !== "object" || raw === null) throw new TypeError("each step must be an object");
    const step = raw as Record<string, unknown>;
    const kind: unknown = step.kind;
    if (kind === "read") {
      const index: unknown = step.index;
      if (!isIndexName(index)) throw new TypeError("expected one of the seven index names");
      const keys: unknown = step.keys;
      const binding = bindKeys(index, keys as Value, vw);
      if (binding === null) throw new TypeError("the keys must be a Set of an exact key schema of the index");
      if (index === "all") throw new TypeError("an indexed read cannot use the all index");
      const k = setSize(keys as Value);
      const slot = readSlot(step.slot, c, "a read slot", total, bounds, (w) => k * w);
      for (const j of slot) answering.add(j);
      plans.push(Object.freeze({ kind, index, keys: keys as Value, binding, k, slot }));
    } else if (kind === "correct") {
      const rule: unknown = step.rule;
      requireBoundRule(rule);
      const seeds: unknown = step.candidates;
      const roles: unknown = step.roles;
      if (!isValue(seeds)) throw new TypeError("the candidates must be a checked Value");
      if (!isValue(roles)) throw new TypeError("the roles must be a checked Value");
      if (!hasType(seeds, SEEDS_T, vw)) throw new TypeError("the candidates must be a Set({ref Ref})");
      if (!hasType(roles, ROLES_T, vw)) throw new TypeError("the roles must be a Set({role Text})");
      const sz = setSize(seeds);
      const r = setSize(roles);
      // S fixes the incoming uses of every seed; H and P cost their widths only.
      const S = readSlot(step.S, c, "the slot S", total, bounds, (w) => sz * r * w);
      const H = readSlot(step.H, c, "the slot H", total, bounds, () => 0);
      const P = readSlot(step.P, c, "the slot P", total, bounds, () => 0);
      for (const j of [...S, ...H, ...P]) answering.add(j);
      plans.push(Object.freeze({ kind, seeds, roles, rule: rule as BoundRule, s: sz, r, S, H, P }));
    } else {
      throw new TypeError("a step is a read or a correction");
    }
  }
  SequenceWork.widths(sw, total.widths);
  return { plans, reserved: total.uses, ...readColumns(at as bigint | null, columns, c, answering, meter) };
}

/** One passed read: its operation, slot names and positions, local Demands and strict result. */
export interface ReadState {
  readonly kind: "read";
  readonly index: IndexName;
  readonly keys: Value;
  readonly slot: readonly number[];
  readonly names: readonly string[];
  readonly demands: Demands;
  readonly read: StrictRead;
  /** The entry at each local demand. */
  readonly entries: Uint32Array;
}

/** One passed correction: the genuine Correction, its slots and the entry at each local demand by kind. */
export interface CorrectionState {
  readonly kind: "correct";
  readonly correction: Correction;
  readonly S: readonly number[];
  readonly H: readonly number[];
  readonly P: readonly number[];
  readonly incoming: Uint32Array;
  readonly endpoint: Uint32Array;
  readonly source: Uint32Array;
}

/**
 * One passed discovery of a program run (docs/alg2/3-62-echoes.md). Local demand
 * (visit × r + role) × |S| + j asks visit's Ref at role (typed order) of component S[j]; it is use
 * firstUse + demand of the run. Result row u's contributors are the (demand, local row) pairs
 * starts[u] .. starts[u + 1], in demand order.
 */
export interface DiscoveryState {
  readonly kind: "discover";
  readonly seeds: Value;
  readonly roles: Value;
  readonly S: readonly number[];
  /** The component names of S in slot order. */
  readonly names: readonly string[];
  /** Set({ref Ref}) of every reached Ref, seeds included, in typed order. */
  readonly reached: Value;
  /** The visited Refs in visit order: none with zero roles. */
  readonly visits: readonly Uint8Array[];
  readonly roleCount: number;
  /** The checked Set(Pointer). */
  readonly value: Value;
  readonly starts: Uint32Array;
  readonly pairDemands: Uint32Array;
  readonly pairRows: Uint32Array;
  /** The response size at each local demand. */
  readonly sizes: Uint32Array;
  /** The local demands with an empty response, ascending. */
  readonly misses: Uint32Array;
  /** The entry at each local demand. */
  readonly discovery: Uint32Array;
  /** The run's use number of local demand 0. */
  readonly firstUse: number;
  /** The mode of the pinned instruction (docs/alg2/3-63-inside.md). */
  readonly mode: "whole" | "whole-and-parts";
  /** The visits, targets and pointers links of a whole-and-parts discovery; null for whole. */
  readonly parts: PartsState | null;
  readonly byIndex: ReturnType<typeof partitionMisses>;
}

/**
 * One passed probe of a program run (docs/alg2/3-64-ready.md): its operation, slot names and
 * positions, local Demands of probe entries (request and coverage only, even after a strict use)
 * and the assembled 3.22 report relation.
 */
export interface ProbeState {
  readonly kind: "probe";
  readonly index: IndexName;
  readonly keys: Value;
  readonly slot: readonly number[];
  readonly names: readonly string[];
  readonly demands: Demands;
  readonly reports: ProbeReports;
  /** The entry at each local demand. */
  readonly entries: Uint32Array;
}

/** One distinct (column, q) entry of a passed run. */
export interface EntryState {
  readonly column: number;
  readonly entry: import("../demands.ts").DemandEntry;
}

/** A passed run: steps in the original order, the column names, entries and every use in order. */
export interface SharedState {
  readonly names: readonly string[];
  readonly steps: readonly (ReadState | CorrectionState | DiscoveryState | ProbeState)[];
  /** Each entry's strict DemandEntry once it has a strict use, otherwise its probe DemandEntry. */
  readonly entries: readonly EntryState[];
  /** Use u was step useStep[u], kind useKind[u], local demand useDemand[u] and entry useEntry[u], in the order asked. */
  readonly useStep: Uint8Array;
  readonly useKind: Uint8Array;
  readonly useDemand: Uint32Array;
  readonly useEntry: Uint32Array;
  /** Entry e's uses are entryUses[entryStart[e]..entryStart[e + 1]], in the order asked. */
  readonly entryStart: Uint32Array;
  readonly entryUses: Uint32Array;
}

export const KINDS: readonly UseKind[] = Object.freeze(["read", "incoming", "endpoint", "source", "discovery", "probe"]);

export type SharedRun =
  | { readonly ok: true; readonly state: SharedState | null }
  | { readonly ok: false; readonly reason: Failure | "cycle"; readonly step: number };

/**
 * The run. Only the collision tests supply a label, which files encountered bodies at a symbolic
 * address in the continuing identity comparison only; such a run assembles nothing, judges no
 * standing and returns only its outcome and site. Only the limit tests supply lower limits.
 */
export function runShared(
  at: unknown,
  columns: unknown,
  steps: unknown,
  meter: DemandsWork,
  label: ((ref: Uint8Array) => Uint8Array) | null = null,
  limits: SharedLimits = DEFAULT_SHARED_LIMITS,
): SharedRun {
  DemandsWork.sequenceMeter(meter);
  const bounds = sequenceBounds(limits.sequence);
  const pairNodes = limits.pairNodes;
  if (!Number.isSafeInteger(pairNodes) || pairNodes < 0 || pairNodes > MAX_NODES) throw new TypeError("a private limit can only be lowered");
  const startRule = startSharedRules(limits.rule);
  const prepared = prepare(at, columns, steps, meter, bounds);
  const stepper = startSharedStepper(sharedKey, prepared, meter, label, bounds, prepared.reserved);
  const execute = stepExecutor(stepper, prepared, meter, startRule, pairNodes, label === null);
  for (let step = 0; step < prepared.plans.length; step += 1) {
    const plan = prepared.plans[step]!;
    const result = plan.kind === "read" ? execute.read(plan) : execute.correct(plan);
    if (!result.ok) return { ok: false, reason: result.reason, step };
  }

  // Never return handles from a symbolic experiment.
  if (label !== null) return { ok: true, state: null };
  return { ok: true, state: execute.seal(prepared.plans.length) };
}

/**
 * Supplied plans and computed operands join the same run after reservation. Only a standalone
 * symbolic probe can stop at comparison. A program needs each result for later instructions,
 * even in a collision test. Neither symbolic path exposes handles to the caller.
 */
function stepExecutor(
  stepper: SharedStepper, prepared: { readonly names: readonly string[] }, meter: DemandsWork,
  rules: (rule: BoundRule) => ReturnType<typeof startSourceRule>, pairNodes: number, materialize: boolean,
) {
  const sealer = sharedSealer(sharedKey);
  const cw = DemandsWork.correctMeter(meter);
  const done: (ReadState | CorrectionState | DiscoveryState | ProbeState)[] = [];
  return {
    read({ index, keys, binding, k, slot }: ReadPlan): ProgramStep<ReadState | null> {
      const stepped = stepper.step({ mode: "strict", index, keys, binding, k, slot });
      if (stepped.outcome !== "passed") return { ok: false, reason: stepped.outcome };
      if (!materialize) return { ok: true, value: null };
      const names = Object.freeze(slot.map((j) => prepared.names[j]!));
      const sealed = sealer.step({ mode: "strict", index, keys, names, uses: stepped.uses });
      const assembled = assembleStrict(index, keys, names, sealed.demands, meter);
      if (!assembled.ok) return { ok: false, reason: assembled.reason, assembled: true };
      const state: ReadState = Object.freeze({
        kind: "read", index, keys, slot, names, demands: sealed.demands, read: assembled.read, entries: Uint32Array.from(sealed.entries),
      });
      done.push(state);
      return { ok: true, value: state };
    },
    /**
     * One probe (docs/alg2/3-64-ready.md): one step of the stepper in key then slot order, pins and
     * coverage at first use, no answer and no implied-row pass, then the 3.22 report relation.
     */
    probe({ index, keys, binding, k, slot }: Omit<ReadPlan, "kind">): ProgramStep<ProbeState> {
      const stepped = stepper.step({ mode: "probe", index, keys, binding, k, slot });
      if (stepped.outcome !== "passed") return { ok: false, reason: stepped.outcome };
      const names = Object.freeze(slot.map((j) => prepared.names[j]!));
      const sealed = sealer.step({ mode: "probe", index, keys, names, uses: stepped.uses });
      const reports = assembleReports(index, keys, names, sealed.demands, meter);
      const state: ProbeState = Object.freeze({
        kind: "probe", index, keys, slot, names, demands: sealed.demands, reports, entries: Uint32Array.from(sealed.entries),
      });
      done.push(state);
      return { ok: true, value: state };
    },
    correct(plan: CorrectionPlan): ProgramStep<CorrectionState | null> {
      const { s, r } = plan;
      stepper.open();
      const session = rules(plan.rule);
      const dw = CorrectWork.traversalMeter(cw);
      DiscoverWork.call(dw);
      DiscoverWork.reserve(dw, s * r * plan.S.length);
      const acquirer: Acquirer = {
        x: stepper.traverse(dw),
        target: (n) => stepper.reserve(n),
        read: (w) => stepper.reserve(w),
        ask: (parts) => stepper.ask(parts),
      };
      const run = traverseEndpoints({ seeds: plan.seeds, roles: plan.roles, r, S: plan.S, H: plan.H, P: plan.P, names: prepared.names, dw },
        session, acquirer, pairNodes, meter);
      if (run.outcome !== "passed") {
        stepper.refuse();
        return { ok: false, reason: run.outcome };
      }
      if (!stepper.rows()) {
        DiscoverWork.refuse(dw);
        CorrectWork.refuse(cw);
        stepper.refuse();
        return { ok: false, reason: "incomplete" };
      }
      if (!materialize) {
        stepper.close();
        return { ok: true, value: null };
      }
      const numberOf = (p: Parameters<typeof stepper.entryOf>[0]) => stepper.entryOf(p);
      const finished = finishShared(sharedKey, sealer.correction(run, numberOf), meter);
      if (!finished.ok) {
        stepper.refuse();
        return { ok: false, reason: finished.reason };
      }
      const state: CorrectionState = Object.freeze({
        kind: "correct", correction: finished.run, S: plan.S, H: plan.H, P: plan.P,
        incoming: Uint32Array.from(run.visits.flatMap((v) => v.positions.map(numberOf))),
        endpoint: Uint32Array.from(run.endpoints.positions.map(numberOf)),
        source: Uint32Array.from(run.endpoints.sources.positions.map(numberOf)),
      });
      done.push(state);
      stepper.close();
      return { ok: true, value: state };
    },
    /**
     * One discovery (docs/alg2/3-62-echoes.md): its own frontier and batches over the run's
     * comparison, question index and allowances, then implied rows over every entry so far once it
     * added one, then the typed result and its contributor links.
     */
    discover(plan: {
      readonly seeds: Value; readonly roles: Value; readonly r: number; readonly S: readonly number[]; readonly mode: "whole" | "whole-and-parts";
    }): ProgramStep<DiscoveryState | null> {
      const dw = DemandsWork.discoverMeter(meter);
      DiscoverWork.call(dw);
      stepper.open();
      const firstUse = stepper.log.entry.length;
      const acquirer: Acquirer = {
        x: stepper.traverse(dw),
        target: (n) => stepper.reserve(n),
        read: () => {
          throw new Error("a discovery makes no endpoint or source read");
        },
        ask: (parts) => stepper.ask(parts),
      };
      const dplan = { seeds: plan.seeds, roles: plan.roles, r: plan.r, S: plan.S, dw };
      const run = plan.mode === "whole" ? traverseDiscovery(dplan, acquirer) : traverseDiscoveryParts(dplan, acquirer);
      if (run.outcome !== "passed") {
        stepper.refuse();
        return { ok: false, reason: run.outcome };
      }
      if (!stepper.rows()) {
        DiscoverWork.refuse(dw);
        stepper.refuse();
        return { ok: false, reason: "incomplete" };
      }
      if (!materialize) {
        stepper.close();
        return { ok: true, value: null };
      }
      const vw = ResponseWork.valueMeter(DemandsWork.responseMeter(meter));
      // Every local demand in order, and the incoming ones that feed the result.
      let all: Position[];
      let incoming: Position[];
      let incomingDemand: Uint32Array | null = null;
      let ranges: PartsRanges | null = null;
      if (plan.mode === "whole") {
        all = (run.visits as readonly { readonly positions: readonly Position[] }[]).flatMap((v) => v.positions);
        incoming = all;
      } else {
        const pv = run.visits as readonly PartsVisitRun[];
        all = [];
        incoming = [];
        const V = pv.length;
        const visitStarts = new Uint32Array(V + 1);
        const targetStarts = new Uint32Array(V + 1);
        const positions: (bigint | null)[] = [];
        const exposeStarts: number[] = [0];
        const exposeDemands: number[] = [];
        const exposeRows: number[] = [];
        const inc: number[] = [];
        for (let v = 0; v < V; v += 1) {
          const x = pv[v]!;
          visitStarts[v] = all.length;
          if (x.first !== all.length) throw new Error("a visit starts after the previous one");
          targetStarts[v] = positions.length;
          // The whole target exposes nothing; each position lists its pointers contributors.
          positions.push(null);
          exposeStarts.push(exposeDemands.length);
          for (let e = 0; e < x.exposed.length; e += 1) {
            positions.push(BigInt(x.exposed[e]!));
            const g = x.contributors[e]!;
            for (let i = 0; i < g.length; i += 2) {
              exposeDemands.push(x.first + g[i]!);
              exposeRows.push(g[i + 1]!);
            }
            exposeStarts.push(exposeDemands.length);
          }
          for (const p of x.pointers) all.push(p);
          for (const p of x.incoming) {
            inc.push(all.length);
            all.push(p);
            incoming.push(p);
          }
        }
        visitStarts[V] = all.length;
        targetStarts[V] = positions.length;
        incomingDemand = Uint32Array.from(inc);
        DiscoverWork.positionLinks(dw, exposeDemands.length);
        ranges = {
          visitStarts, targetStarts, positions: Object.freeze(positions), exposeStarts: Uint32Array.from(exposeStarts),
          exposeDemands: Uint32Array.from(exposeDemands), exposeRows: Uint32Array.from(exposeRows),
        };
      }
      const responses = incoming.map((p) => {
        if (p.response === null || !p.response.ok) throw new Error("a passed discovery holds checked responses");
        return responseValue(p.response.response).value;
      });
      const empty = makeValue(POINTER_SET, [], vw);
      if (!empty.ok) throw new Error("Set(Pointer) is a legal type");
      const built = buildPointerUnion(empty.value, responses, vw, dw);
      const reached = reachedRefs(plan.seeds, run.found, vw, dw);
      // Sizes and misses over every local demand, both indexes; contributors by local demand.
      const sizes = new Uint32Array(all.length);
      for (let d = 0; d < all.length; d += 1) sizes[d] = responseRows(all[d]!);
      const parts = ranges === null ? null : indexParts(ranges, plan.S.length, sizes);
      let missCount = 0;
      for (let d = 0; d < all.length; d += 1) if (sizes[d] === 0) missCount += 1;
      const misses = new Uint32Array(missCount);
      for (let d = 0, t = 0; d < all.length; d += 1) if (sizes[d] === 0) misses[t++] = d;
      const pairDemands = incomingDemand === null ? built.demands : built.demands.map((u) => incomingDemand![u]!);
      const discovery = Uint32Array.from(all.map((p) => stepper.entryOf(p)));
      let retained = run.visits.length + plan.S.length + all.length + missCount + built.starts.length + 2 * built.demands.length;
      if (parts !== null) {
        retained += 2 * (run.visits.length + 1) + parts.positions.length + parts.exposeStarts.length + 2 * parts.exposeDemands.length
          + parts.rowStarts.length + parts.rowTargets.length + all.length + missCount;
      }
      DiscoverWork.retain(dw, missCount, retained);
      const state: DiscoveryState = Object.freeze({
        kind: "discover", seeds: plan.seeds, roles: plan.roles, S: plan.S, names: Object.freeze(plan.S.map((j) => prepared.names[j]!)),
        reached, visits: Object.freeze(run.visits.map((v) => v.ref)), roleCount: plan.r, value: built.value, starts: built.starts,
        pairDemands, pairRows: built.rows, sizes, misses, discovery, firstUse, mode: plan.mode, parts,
        byIndex: partitionMisses(parts, plan.S.length, misses),
      });
      done.push(state);
      stepper.close();
      return { ok: true, value: state };
    },
    seal(count: number): SharedState {
      if (!materialize || done.length !== count) throw new Error("only a complete run seals");
      return sealState(stepper, sealer, prepared.names, done);
    },
  };
}

/** Every use in the order asked, and the uses of each entry by one stable counting pass. */
function sealState(
  stepper: SharedStepper, sealer: ReturnType<typeof sharedSealer>, names: readonly string[],
  done: readonly (ReadState | CorrectionState | DiscoveryState | ProbeState)[],
): SharedState {
  const log = stepper.log;
  const U = log.entry.length;
  const E = stepper.entries;
  const entryStart = new Uint32Array(E + 1);
  for (const e of log.entry) entryStart[e + 1] = entryStart[e + 1]! + 1;
  for (let e = 0; e < E; e += 1) entryStart[e + 1] = entryStart[e + 1]! + entryStart[e]!;
  const entryUses = new Uint32Array(U);
  const fill = entryStart.slice(0, E);
  for (let u = 0; u < U; u += 1) entryUses[fill[log.entry[u]!]!++] = u;
  // A strict entry keeps its one strict DemandEntry; an entry only probed keeps the probe
  // DemandEntry its probe steps share (docs/alg2/3-64-ready.md).
  const entries = stepper.table.map((e): EntryState => {
    if (e.position !== null) return Object.freeze({ column: e.column, entry: sealer.entry(e.number, e.position) });
    return Object.freeze({ column: e.column, entry: sealer.probed(e.number) });
  });
  return Object.freeze({
    names, steps: Object.freeze(done.slice()), entries: Object.freeze(entries),
    useStep: Uint8Array.from(log.step), useKind: Uint8Array.from(log.kind.map((k) => KINDS.indexOf(k))),
    useDemand: Uint32Array.from(log.demand), useEntry: Uint32Array.from(log.entry), entryStart, entryUses,
  });
}

/** One correction of a program (docs/alg2/3-46-handoff.md): its checked operands, bound rule and global slots. */
export interface ProgramCorrection {
  readonly seeds: Value;
  readonly roles: Value;
  readonly rule: BoundRule;
  readonly S: readonly number[];
  readonly H: readonly number[];
  readonly P: readonly number[];
  /** Whether D and roles both came unchanged from root arguments: their uses were reserved in preflight. */
  readonly known: boolean;
}

export type ProgramStep<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly reason: Failure | "cycle"; readonly assembled?: true };

/**
 * The stepper of one program run with at least one demanded correction (docs/alg2/3-46-handoff.md,
 * "Authorize, mark and run"). Only the program runner has the key. It is the 3.45 run with its
 * operands arriving one step at a time: the same preflight of the program path (3.40, 3.42 and
 * 3.43), the same question index, comparison, joint totals and logical allowances, one read per
 * strict step and one correction per correction step. The rule sessions come from the caller, so
 * one private rule allowance covers the whole program. After a refusal, a local stop or a host
 * exception the stepper takes no further step; nothing here can resume.
 */
export function beginProgramShared(
  key: unknown,
  at: bigint | null,
  columns: readonly unknown[],
  count: number,
  widths: number,
  answering: ReadonlySet<number>,
  reserved: number,
  meter: DemandsWork,
  label: ((ref: Uint8Array) => Uint8Array) | null,
  limits: SequenceLimits,
  checked: CheckedColumns | null,
  rules: (rule: BoundRule) => ReturnType<typeof startSourceRule>,
  pairNodes: number = MAX_NODES,
) {
  requireProgramKey(key);
  const bounds = sequenceBounds(limits);
  const prepared = checked === null
    ? prepareStepwise(at, columns, count, widths, answering, reserved, meter, bounds)
    : prepareCheckedStepwise(checked, count, widths, answering, reserved, meter, bounds);
  const stepper = startSharedStepper(sharedKey, prepared, meter, label, bounds, reserved);
  const execute = stepExecutor(stepper, prepared, meter, rules, pairNodes, true);
  const vw = ResponseWork.valueMeter(DemandsWork.responseMeter(meter));
  return {
    names: prepared.names,
    /**
     * One strict read over a slot of global column positions, then strict assembly. Uses on keys
     * not known at the start are reserved here, before the first callback of this step.
     */
    read(index: IndexName, keys: Value, known: boolean, slot: readonly number[]): ProgramStep<ReadState> {
      const binding = bindKeys(index, keys, vw);
      if (binding === null) throw new Error("checked keys have an exact key schema of the index");
      const k = setSize(keys);
      if (!known) stepper.reserve(k * slot.length);
      const result = execute.read({ kind: "read", index, keys, binding, k, slot });
      if (!result.ok) return result;
      if (result.value === null) throw new Error("a program read must produce a result");
      return { ok: true, value: result.value };
    },
    /**
     * One probe over a slot of global column positions (docs/alg2/3-64-ready.md), then its report
     * relation. Uses on keys not known at the start are reserved here, before the first callback.
     */
    probe(index: IndexName, keys: Value, known: boolean, slot: readonly number[]): ProgramStep<ProbeState> {
      const binding = bindKeys(index, keys, vw);
      if (binding === null) throw new Error("checked keys have an exact key schema of the index");
      const k = setSize(keys);
      if (!known) stepper.reserve(k * slot.length);
      return execute.probe({ index, keys, binding, k, slot });
    },
    /**
     * One correction step (3.45 "One step can take several batches"). Computed operands reserve
     * |D| × |roles| × |S| here, before the first pin. Standing runs before the next step. A symbolic
     * run still judges standing so that its real rows can drive later steps; it never seals.
     */
    correct(plan: ProgramCorrection): ProgramStep<CorrectionState> {
      const s = setSize(plan.seeds);
      const r = setSize(plan.roles);
      if (!plan.known) stepper.reserve(s * r * plan.S.length);
      const result = execute.correct({ kind: "correct", ...plan, s, r });
      if (!result.ok) return result;
      if (result.value === null) throw new Error("a program correction must produce a result");
      return { ok: true, value: result.value };
    },
    /**
     * One discovery step (docs/alg2/3-62-echoes.md). Computed operands reserve |K| × |roles| × |S|
     * here, before the first callback of the step; known ones were reserved in preflight.
     */
    discover(seeds: Value, roles: Value, S: readonly number[], known: boolean, mode: "whole" | "whole-and-parts" = "whole"): ProgramStep<DiscoveryState | null> {
      const s = setSize(seeds);
      const r = setSize(roles);
      // Whole: r × |S| per seed. Whole-and-parts (docs/alg2/3-63-inside.md): (1 + r) × |S| per seed
      // with roles, zero without.
      if (!known) stepper.reserve(s * demandsPerRef(mode, r, S.length));
      return execute.discover({ seeds, roles, r, S, mode });
    },
    /** The passed run: every step in order. Only a complete nonsymbolic run seals. */
    seal(): SharedState {
      if (label !== null) throw new Error("only a complete nonsymbolic run seals");
      return execute.seal(count);
    },
  };
}
