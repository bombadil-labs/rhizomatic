// Shared comparison across supplied reads, discoveries, probes and corrections.
import { bindKeys, type IndexName } from "./request.ts";
import { setSize, type Value } from "../value.ts";
import { type BoundRule } from "./value/rule.ts";
import { assembleStrictIn, type StrictRead } from "./strict.ts";
import { assembleReportsIn, type ProbeReports } from "./probe.ts";
import { makeValueIn } from "./value/construct.ts";
import { Budget } from "./budget.ts";
import { buildPointerUnion, reachedRefs } from "./value/discovery.ts";
import { type startSourceRule } from "./value/rule-session.ts";
import { type Correction, finishCorrection } from "./correct.ts";
import { type DemandEntry, sharedSealer } from "./comparison.ts";
import {
  responseValue, traverseDiscovery, traverseDiscoveryParts, traverseEndpoints, responseRows,
  type Position, type Acquirer, type PartsVisitRun, type Failure, SharedStepper, type UseKind,
} from "./decisions.ts";
import { demandsPerRef, indexParts, partitionMisses, type PartsRanges, type PartsState, POINTER_SET } from "./discover.ts";
import {
  prepareCheckedStepwise, type CheckedColumns,
} from "./sequence.ts";
import { refusalWhy, withWhy } from "./why.ts";

/** Keep component positions and entry numbers alongside the assembled result. */
interface Query {
  readonly slot: readonly number[];
  readonly entries: Uint32Array;
}

type QueryState = Query & (
  | { readonly kind: "read"; readonly read: StrictRead }
  | { readonly kind: "probe"; readonly reports: ProbeReports }
);

/** One passed correction: the genuine Correction, its slots and the entry at each local demand by kind. */
interface CorrectionState {
  readonly kind: "correct";
  readonly correction: Correction;
  readonly S: readonly number[];
  readonly H: readonly number[];
  readonly P: readonly number[];
  readonly incoming: Uint32Array;
  readonly endpoint: Uint32Array;
  readonly source: Uint32Array;
}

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
  readonly mode: "whole" | "whole-and-parts";
  /** The visits, targets and pointers links of a whole-and-parts discovery; null for whole. */
  readonly parts: PartsState | null;
  readonly byIndex: ReturnType<typeof partitionMisses>;
}

type Step = QueryState | CorrectionState | DiscoveryState;

/** One distinct (column, q) entry of a passed run. */
interface EntryState {
  readonly column: number;
  readonly entry: DemandEntry;
}

/** A passed run: steps in the original order, the column names, entries and every use in order. */
export interface SharedRun {
  readonly names: readonly string[];
  readonly steps: readonly Step[];
  /** Each entry's strict DemandEntry once it has a strict use, otherwise its probe DemandEntry. */
  readonly entries: readonly EntryState[];
  /** Use u was step useStep[u], kind useKind[u], local demand useDemand[u] and entry useEntry[u], in the order asked. */
  readonly useStep: Uint32Array;
  readonly useKind: Uint8Array;
  readonly useDemand: Uint32Array;
  readonly useEntry: Uint32Array;
  /** Entry e's uses are entryUses[entryStart[e]..entryStart[e + 1]], in the order asked. */
  readonly entryStart: Uint32Array;
  readonly entryUses: Uint32Array;
}

const KINDS: readonly UseKind[] = Object.freeze(["read", "incoming", "endpoint", "source", "discovery", "probe"]);

interface ProgramCorrection {
  readonly seeds: Value;
  readonly roles: Value;
  readonly rule: BoundRule;
  readonly S: readonly number[];
  readonly H: readonly number[];
  readonly P: readonly number[];
  /** Whether D and roles both came unchanged from root arguments: their uses were reserved in preflight. */
  readonly known: boolean;
}

type ProgramStep<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly reason: Failure | "cycle" };

export function beginProgramShared(
  count: number,
  widths: number,
  answering: ReadonlySet<number>,
  reserved: number,
  budget: Budget,
  checked: CheckedColumns,
  rules: (rule: BoundRule) => ReturnType<typeof startSourceRule>,
) {
  const prepared = prepareCheckedStepwise(checked, count, widths, answering, reserved, budget);
  const stepper = new SharedStepper(prepared, budget);
  const sealer = sharedSealer();
  const done: Step[] = [];
  return {
    query(kind: "read" | "probe", index: IndexName, keys: Value, known: boolean, slot: readonly number[]): ProgramStep<QueryState> {
      const binding = bindKeys(index, keys);
      if (binding === null) throw new Error("checked keys have an exact key schema of the index");
      const k = setSize(keys);
      if (!known) stepper.reserve(k * slot.length);
      const mode = kind === "read" ? "strict" : "probe";
      const stepped = stepper.step({ mode, binding, k, slot });
      if (stepped.outcome !== "passed") return withWhy({ ok: false, reason: stepped.outcome }, refusalWhy(stepped));
      const names = slot.map((j) => prepared.names[j]!);
      const { demands, entries } = sealer.step(mode, stepped.uses);
      const state: QueryState = kind === "read"
        ? { kind, slot, entries, read: assembleStrictIn(index, keys, names, demands, budget) }
        : { kind, slot, entries, reports: assembleReportsIn(index, keys, names, demands, budget) };
      done.push(state);
      return { ok: true, value: state };
    },
    correct(plan: ProgramCorrection): ProgramStep<CorrectionState> {
      const r = setSize(plan.roles);
      if (!plan.known) stepper.reserve(setSize(plan.seeds) * r * plan.S.length);
      stepper.open();
      const session = rules(plan.rule);
      const acquirer: Acquirer = {
        x: stepper.traverse(),
        target: (n) => stepper.reserve(n),
        read: (w) => stepper.reserve(w),
        ask: (parts) => stepper.ask(parts),
      };
      const run = traverseEndpoints({ seeds: plan.seeds, roles: plan.roles, r, S: plan.S, H: plan.H, P: plan.P, names: prepared.names },
        session, acquirer);
      if (run.outcome !== "passed") {
        stepper.refuse();
        return withWhy({ ok: false, reason: run.outcome }, run.outcome === "incomplete" ? stepper.why : undefined);
      }
      if (!stepper.rows()) {
        stepper.refuse();
        return { ok: false, reason: "incomplete" };
      }
      const numberOf = (p: Position) => stepper.entryOf(p);
      const finished = finishCorrection(sealer.correction(run, numberOf), budget);
      if (!finished.ok) {
        stepper.refuse();
        return { ok: false, reason: finished.reason };
      }
      const state: CorrectionState = {
        kind: "correct", correction: finished.run, S: plan.S, H: plan.H, P: plan.P,
        incoming: Uint32Array.from(run.visits.flatMap((v) => v.positions.map(numberOf))),
        endpoint: Uint32Array.from(run.endpoints.positions.map(numberOf)),
        source: Uint32Array.from(run.endpoints.sources.positions.map(numberOf)),
      };
      done.push(state);
      stepper.close();
      return { ok: true, value: state };
    },
    discover(seeds: Value, roles: Value, S: readonly number[], known: boolean, mode: "whole" | "whole-and-parts"): ProgramStep<DiscoveryState> {
      const r = setSize(roles);
      if (!known) stepper.reserve(setSize(seeds) * demandsPerRef(mode, r, S.length));
      stepper.open();
      const firstUse = stepper.log.entry.length;
      const acquirer: Acquirer = {
        x: stepper.traverse(),
        target: (n) => stepper.reserve(n),
        read: () => {
          throw new Error("a discovery makes no endpoint or source read");
        },
        ask: (parts) => stepper.ask(parts),
      };
      const dplan = { seeds, roles, r, S };
      const run = mode === "whole" ? traverseDiscovery(dplan, acquirer) : traverseDiscoveryParts(dplan, acquirer);
      if (run.outcome !== "passed") {
        stepper.refuse();
        return withWhy({ ok: false, reason: run.outcome }, run.outcome === "incomplete" ? stepper.why : undefined);
      }
      if (!stepper.rows()) {
        stepper.refuse();
        return { ok: false, reason: "incomplete" };
      }
      // Every local demand in order, and the incoming ones that feed the result.
      let all: Position[];
      let incoming: Position[];
      let incomingDemand: Uint32Array | null = null;
      let ranges: PartsRanges | null = null;
      if (mode === "whole") {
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
        ranges = {
          visitStarts, targetStarts, positions: positions, exposeStarts: Uint32Array.from(exposeStarts),
          exposeDemands: Uint32Array.from(exposeDemands), exposeRows: Uint32Array.from(exposeRows),
        };
      }
      const responses = incoming.map((p) => {
        if (p.response === null || !p.response.ok) throw new Error("a passed discovery holds checked responses");
        return responseValue(p.response.response).value;
      });
      const empty = makeValueIn(POINTER_SET, [], budget);
      if (!empty.ok) throw new Error("Set(Pointer) is a legal type");
      const built = buildPointerUnion(empty.value, responses, budget);
      const reached = reachedRefs(seeds, run.found, budget);
      // Sizes and misses over every local demand, both indexes; contributors by local demand.
      const sizes = new Uint32Array(all.length);
      for (let d = 0; d < all.length; d += 1) sizes[d] = responseRows(all[d]!);
      const parts = ranges === null ? null : indexParts(ranges, S.length, sizes);
      let missCount = 0;
      for (let d = 0; d < all.length; d += 1) if (sizes[d] === 0) missCount += 1;
      const misses = new Uint32Array(missCount);
      for (let d = 0, t = 0; d < all.length; d += 1) if (sizes[d] === 0) misses[t++] = d;
      const pairDemands = incomingDemand === null ? built.demands : built.demands.map((u) => incomingDemand![u]!);
      const discovery = Uint32Array.from(all.map((p) => stepper.entryOf(p)));
      const state: DiscoveryState = {
        kind: "discover", seeds, roles, S, names: S.map((j) => prepared.names[j]!),
        reached, visits: run.visits.map((v) => v.ref), roleCount: r, value: built.value, starts: built.starts,
        pairDemands, pairRows: built.rows, sizes, misses, discovery, firstUse, mode, parts,
        byIndex: partitionMisses(parts, S.length, misses),
      };
      done.push(state);
      stepper.close();
      return { ok: true, value: state };
    },
    seal(): SharedRun {
      if (done.length !== count) throw new Error("only a complete run seals");
      return sealState(stepper, sealer, prepared.names, done);
    },
  };
}

/** Every use in the order asked, and the uses of each entry by one stable counting pass. */
function sealState(
  stepper: SharedStepper, sealer: ReturnType<typeof sharedSealer>, names: readonly string[],
  done: readonly Step[],
): SharedRun {
  const log = stepper.log;
  const U = log.entry.length;
  const E = stepper.table.length;
  const entryStart = new Uint32Array(E + 1);
  for (const e of log.entry) entryStart[e + 1] = entryStart[e + 1]! + 1;
  for (let e = 0; e < E; e += 1) entryStart[e + 1] = entryStart[e + 1]! + entryStart[e]!;
  const entryUses = new Uint32Array(U);
  const fill = entryStart.slice(0, E);
  for (let u = 0; u < U; u += 1) entryUses[fill[log.entry[u]!]!++] = u;
  const entries = stepper.table.map((e): EntryState => {
    if (e.position !== null) return { column: e.column, entry: sealer.entry(e.number, e.position) };
    return { column: e.column, entry: sealer.probed(e.number) };
  });
  return {
    names, steps: done.slice(), entries: entries,
    useStep: Uint32Array.from(log.step), useKind: Uint8Array.from(log.kind.map((k) => KINDS.indexOf(k))),
    useDemand: Uint32Array.from(log.demand), useEntry: Uint32Array.from(log.entry), entryStart, entryUses,
  };
}
