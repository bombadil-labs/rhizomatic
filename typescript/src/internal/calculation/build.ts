// Build the plain read-only BasisCalculation from evaluator state: spec/alg2/14-basis.md §3.

import type { partitionMisses, PartsState } from "../discover.ts";
import type {
  CheckedRule, ItemInspection, OperationRun, RuleRoot, SummaryRun, Value, ValuesRun,
} from "../../value.ts";
import { type Limits, resolveLimits } from "../budget.ts";
import {
  buildCalculationSites, type CalculationProjection, calculationRuleSite, calculationRuleTest,
} from "../value/basis-rule.ts";
import type { BuiltPointers } from "../value/discovery.ts";
import { prepareArgumentItems } from "../value/item.ts";
import type { CalculationPair as JudgedPair } from "../value/judgment.ts";
import type { CalculationSource } from "../value/source.ts";
import type { BuiltUnion } from "../value/strict-union.ts";
import { type IndexName, keyResponseType } from "../request.ts";
import { basisAt, basisRequest } from "../basis.ts";
import { type BasisInputs, inputsState } from "../inputs.ts";
import { boundByName, type CheckedLink } from "../program.ts";
import type {
  BasisCalculation, CalculationCause, CalculationContributor, CalculationCorrection,
  CalculationDiscovery, CalculationEndpointRead, CalculationEntry, CalculationInstance,
  CalculationInstruction, CalculationPair, CalculationPairField, CalculationPartsTarget,
  CalculationPartsVisit, CalculationProbe, CalculationQuestion, CalculationRead,
  CalculationSourceRead, CalculationUse, CalculationVertex, EndpointField,
} from "./types.ts";

/** One executed instruction. A read names its read; a call its child, arguments and ports. */
export type Ran =
  | { readonly kind: "read"; readonly value: Value; readonly read: number }
  | { readonly kind: "probe"; readonly value: Value; readonly probe: number }
  | { readonly kind: "values"; readonly value: Value; readonly run: ValuesRun }
  | { readonly kind: "where" | "project" | "match" | "expand" | "join" | "attach" | "union" | "walk"; readonly value: Value; readonly run: OperationRun }
  | { readonly kind: "summarize"; readonly value: Value; readonly run: SummaryRun }
  | { readonly kind: "call"; readonly child: number; readonly arguments: readonly Value[]; readonly ports: readonly Value[] }
  | { readonly kind: "correct"; readonly correction: number; readonly ports: readonly Value[] }
  | { readonly kind: "discover"; readonly value: Value; readonly discovery: number };

export interface DiscoveryRun {
  readonly instance: number;
  readonly instruction: number;
  readonly operands: readonly CheckedLink[];
  readonly S: number;
  readonly components: readonly number[];
  readonly seeds: Value;
  readonly roles: Value;
  readonly roleCount: number;
  readonly order: readonly Uint8Array[];
  readonly seedCount: number;
  readonly visits: number;
  readonly first: number;
  readonly reached: Value;
  readonly union: BuiltPointers;
  readonly misses: readonly number[];
  readonly sizes: Uint32Array;
  readonly pairDemands: Uint32Array;
  readonly mode: "whole" | "whole-and-parts";
  readonly parts: PartsState | null;
  readonly byIndex: ReturnType<typeof partitionMisses>;
}

export interface PairRun {
  readonly visit: number;
  readonly judged: JudgedPair;
  readonly uses: Int32Array;
  readonly reaches: boolean;
}

export interface EndpointReadRun {
  readonly index: "body" | "proof";
  readonly ref: Uint8Array;
  readonly slot: number;
  readonly components: readonly number[];
  readonly first: number;
  readonly union: BuiltUnion;
  readonly projection: CalculationProjection;
  readonly unionRows: readonly Uint32Array[];
  readonly misses: readonly number[];
  readonly answers: Int32Array;
}

export interface SourceReadRun {
  readonly ref: Uint8Array;
  readonly first: number;
  readonly union: BuiltUnion;
  readonly source: CalculationSource;
  readonly unionRows: readonly Uint32Array[];
  readonly misses: readonly number[];
  readonly pairs: Int32Array;
}

export interface CorrectionRun {
  readonly instance: number;
  readonly instruction: number;
  readonly operands: readonly CheckedLink[];
  readonly S: number;
  readonly H: number;
  readonly P: number;
  readonly components: readonly (readonly number[])[];
  readonly seeds: Value;
  readonly roles: Value;
  readonly relations: readonly Value[];
  readonly rule: CheckedRule;
  readonly parameters: () => [string, Value][];
  readonly base: readonly number[];
  readonly reached: readonly Uint8Array[];
  readonly seedCount: number;
  readonly visits: number;
  readonly roleCount: number;
  readonly first: number;
  readonly visitFirst: Int32Array;
  readonly mask: number;
  readonly endpointReads: readonly EndpointReadRun[];
  readonly pairFields: Int32Array;
  readonly pointers: boolean;
  readonly sourceReads: readonly SourceReadRun[];
  readonly pairSources: Int32Array;
  readonly visitPairs: Int32Array;
  readonly visitDecisions: Uint32Array;
  readonly pairs: readonly PairRun[];
  readonly pairSource: Int32Array;
  readonly reachedBy: Int32Array;
  readonly sizes: Int32Array;
  readonly rowStarts: Int32Array;
  readonly rowPair: Int32Array;
  readonly rowMember: Int32Array;
  readonly ports: readonly Value[];
  readonly standing: Uint8Array;
  readonly causeVertex: Uint32Array;
  readonly vertexCause: Uint32Array;
  readonly decisionPair: Uint32Array;
  readonly pairDecision: Uint32Array;
  readonly pairEffective: Uint8Array;
  readonly effStarts: Uint32Array;
  readonly split: Uint32Array;
  readonly effective: Uint32Array;
}

export interface InstanceRun {
  readonly values: readonly (Value | undefined)[];
  readonly runs: readonly (Ran | null)[];
  readonly results: readonly Value[];
}

export interface ReadRun {
  readonly instance: number;
  readonly instruction: number;
  readonly slot: number;
  readonly index: IndexName;
  readonly keys: Value;
  readonly members: readonly number[];
  readonly first: number;
  readonly union: BuiltUnion;
}

export interface ProbeRun {
  readonly instance: number;
  readonly instruction: number;
  readonly slot: number;
  readonly index: IndexName;
  readonly keys: Value;
  readonly members: readonly number[];
  readonly first: number;
  readonly value: Value;
  readonly demands: Uint32Array;
  readonly rowOf: Uint32Array;
}

export interface CalculationState {
  readonly inputs: BasisInputs;
  readonly probes: readonly ProbeRun[];
  readonly instances: readonly InstanceRun[];
  readonly reads: readonly ReadRun[];
  readonly corrections: readonly CorrectionRun[];
  readonly discoveries: readonly DiscoveryRun[];
  readonly useKind: Uint8Array;
  readonly useRead: Int32Array;
  readonly useKey: Int32Array;
  readonly useRole: Int32Array;
  readonly useMember: Int32Array;
  readonly useEntry: Int32Array;
  readonly entryStarts: Int32Array;
  readonly entryUses: Int32Array;
  readonly outputs: readonly Value[];
  readonly candidates: readonly Value[];
}

const FIELDS: readonly EndpointField[] = ["sourceHeader", "sourceSigners", "targetHeader", "targetSigners"];
const copy = (b: Uint8Array) => new Uint8Array(b);

function position(i: unknown, length: number): number {
  if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i >= length) throw new RangeError("a position is within the sequence");
  return i;
}

function copyCheckedLink(l: CheckedLink): CheckedLink {
  return l.kind === "parameter"
    ? { kind: "parameter", parameter: l.parameter }
    : { kind: "instruction", instruction: l.instruction, label: l.label, port: l.port };
}

function sliceContributors(
  first: number, starts: Uint32Array, demands: Uint32Array, rows: Uint32Array, row: number,
): CalculationContributor[] {
  const out: CalculationContributor[] = [];
  for (let p = starts[row]!; p < starts[row + 1]!; p += 1) {
    out.push({ use: first + demands[p]!, row: rows[p]! });
  }
  return out;
}

export function buildCalculation(s: CalculationState): BasisCalculation {
  const inputs = inputsState(s.inputs);

  const instances: CalculationInstance[] = s.instances.map((inst, x) => {
    const info = inputs.instances[x]!;
    const st = inputs.bodies[info.body]!.state;
    // Keep a private snapshot of parameter bindings so consumer edits to instance.arguments cannot change argumentItems.
    const privateValues = inst.values.slice();
    const instructions: CalculationInstruction[] = inst.runs.map((r, k): CalculationInstruction => {
      if (r === null) return { executed: false };
      switch (r.kind) {
        case "read": return { executed: true, operation: "read", value: r.value, read: r.read };
        case "probe": return { executed: true, operation: "probe", value: r.value, probe: r.probe };
        case "call": {
          const callDef = st.instructions[k]!.call!;
          return {
            executed: true,
            operation: "call",
            child: r.child,
            arguments: r.arguments.slice(),
            ports: r.ports.slice(),
            argumentItems(argument: number): ItemInspection<"call"> {
              const a = callDef.arguments[position(argument, callDef.arguments.length)]!;
              if (a.expression === null) throw new TypeError("a relation argument has an operand link, not an expression");
              return prepareArgumentItems(a.expression, boundByName(st, privateValues), {
                instance: x, instruction: k, argument, name: a.name,
              });
            },
          };
        }
        case "correct": return { executed: true, operation: "correct", correction: r.correction, ports: r.ports.slice() };
        case "discover": return { executed: true, operation: "discover", value: r.value, discovery: r.discovery };
        case "values": return { executed: true, operation: "values", value: r.value, run: r.run };
        case "summarize": return { executed: true, operation: "summarize", value: r.value, run: r.run };
        default: return { executed: true, operation: r.kind, value: r.value, run: r.run };
      }
    });
    return {
      arguments: inst.values.slice(),
      instructions,
      results: info.requested.map((output, i) => ({ output, value: inst.results[i]! })),
    };
  });

  const entryCount = s.entryStarts.length - 1;
  const at = basisAt(inputs.basis);
  const entries: CalculationEntry[] = Array.from({ length: entryCount }, (_, e) => ({
    get uses() { return Array.from(s.entryUses.subarray(s.entryStarts[e]!, s.entryStarts[e + 1]!)); },
    get question(): CalculationQuestion {
      const component = inputs.entries[e]!;
      const comp = inputs.components[component]!;
      const q = basisRequest(inputs.basis, e);
      const schema = keyResponseType(q.index, q.key)!;
      return {
        component,
        name: comp.name,
        source: copy(comp.source),
        boundary: copy(comp.boundary),
        cutoffs: comp.cutoffs.map(([o, t, u]) => [o, t, u] as const),
        at,
        profile: "preview.1",
        index: q.index,
        key: q.key,
        schema,
        issuers: q.issuers,
        qualification: q.qualification,
      };
    },
  }));

  const reads: CalculationRead[] = s.reads.map((read) => {
    const u = read.union;
    const ranges = Array.from({ length: u.ranges.length - 1 }, (_, i) => ({
      start: u.ranges[i]!,
      end: u.ranges[i + 1]!,
    }));
    // Keep contributor objects lazy: one Basis response reused across many demands can reach millions of contributors.
    const rows = Array.from({ length: u.starts.length - 1 }, (_, row) => ({
      get contributors() { return sliceContributors(read.first, u.starts, u.demands, u.rows, row); },
    }));
    return {
      instance: read.instance,
      instruction: read.instruction,
      slot: read.slot,
      index: read.index,
      keys: read.keys,
      width: read.members.length,
      first: read.first,
      uses: (u.ranges.length - 1) * read.members.length,
      value: u.value,
      ranges,
      rows,
      contributions: u.demands.length,
    };
  });

  const probes: CalculationProbe[] = s.probes.map((r) => {
    const w = r.members.length;
    return {
      instance: r.instance,
      instruction: r.instruction,
      slot: r.slot,
      components: r.members.slice(),
      index: r.index,
      keys: r.keys,
      first: r.first,
      uses: r.demands.length,
      value: r.value,
      reports: Array.from(r.demands, (d) => ({ use: r.first + d, key: Math.floor(d / w), member: d % w })),
    };
  });

  const discoveries: CalculationDiscovery[] = s.discoveries.map((k) => {
    const rows = Array.from({ length: k.union.starts.length - 1 }, (_, r) => ({
      get contributors() { return sliceContributors(k.first, k.union.starts, k.pairDemands, k.union.rows, r); },
    }));
    const misses = k.misses.map((p) => k.first + p);
    const missesByIndex = k.byIndex === null
      ? { pointers: [], incoming: misses.slice() }
      : { pointers: k.byIndex.pointers.map((p) => k.first + p), incoming: k.byIndex.incoming.map((p) => k.first + p) };
    const base = {
      instance: k.instance,
      instruction: k.instruction,
      operands: k.operands.map(copyCheckedLink),
      slot: k.S,
      components: k.components.slice(),
      seeds: k.seeds,
      roles: k.roles,
      reached: k.reached,
      value: k.union.value,
      roleCount: k.roleCount,
      first: k.first,
      demands: k.sizes.length,
      rows,
      contributions: k.union.demands.length,
      misses,
      missesByIndex,
    };
    if (k.parts === null) {
      return {
        ...base,
        mode: "whole",
        visits: Array.from({ length: k.visits }, (_, v) => copy(k.order[v]!)),
      };
    }
    const p = k.parts;
    const w = k.components.length;
    const visits: CalculationPartsVisit[] = Array.from({ length: k.visits }, (_, v) => {
      const tStart = p.targetStarts[v]!;
      const tEnd = p.targetStarts[v + 1]!;
      const targets: CalculationPartsTarget[] = Array.from({ length: tEnd - tStart }, (_, t) => {
        const g = tStart + t;
        return {
          visit: v,
          target: t,
          position: p.positions[g]!,
          get contributors() { return sliceContributors(k.first, p.exposeStarts, p.exposeDemands, p.exposeRows, g); },
          first: k.first + p.visitStarts[v]! + w + t * k.roleCount * w,
        };
      });
      return {
        visit: v,
        ref: copy(k.order[v]!),
        first: k.first + p.visitStarts[v]!,
        demands: p.visitStarts[v + 1]! - p.visitStarts[v]!,
        targets,
      };
    });
    return {
      ...base,
      mode: "whole-and-parts",
      visits,
      targetCount: p.positions.length,
    };
  });

  const corrections: CalculationCorrection[] = s.corrections.map((k, c) => {
    const endpointReads: CalculationEndpointRead[] = k.endpointReads.map((read) => {
      const u = read.union;
      const p = read.projection;
      const rows = Array.from({ length: u.starts.length - 1 }, (_, row) => ({
        element: p.rowElements[row]!,
        get contributors() { return sliceContributors(read.first, u.starts, u.demands, u.rows, row); },
      }));
      const elements = Array.from({ length: p.starts.length - 1 }, (_, el) =>
        Array.from(p.rows.subarray(p.starts[el]!, p.starts[el + 1]!)),
      );
      return {
        index: read.index,
        ref: copy(read.ref),
        slot: read.slot,
        components: read.components.slice(),
        first: read.first,
        width: read.components.length,
        misses: read.misses.slice(),
        union: u.value,
        rows,
        contributions: u.demands.length,
        value: p.value,
        elements,
        answers: Array.from(read.answers, (a) => ({ pair: a >> 2, field: FIELDS[a & 3]! })),
      };
    });

    const S = k.components[0]!;
    const sourceReads: CalculationSourceRead[] = k.sourceReads.map((read) => {
      const u = read.union;
      const rows = Array.from({ length: u.starts.length - 1 }, (_, row) => ({
        pointer: read.source.pointers[row]!,
        get contributors() { return sliceContributors(read.first, u.starts, u.demands, u.rows, row); },
      }));
      return {
        ref: copy(read.ref),
        slot: k.S,
        components: S.slice(),
        first: read.first,
        width: S.length,
        misses: read.misses.slice(),
        union: u.value,
        rows,
        contributions: u.demands.length,
        pairs: Array.from(read.pairs),
      };
    });

    const per = k.roleCount * S.length;
    const vertices: CalculationVertex[] = Array.from({ length: k.reached.length }, (_, v) => {
      const visited = v < k.visits;
      const by = k.reachedBy[v]!;
      return {
        ref: copy(k.reached[v]!),
        seed: v < k.seedCount,
        reachedBy: by < 0 ? null : by,
        visited,
        first: visited ? k.visitFirst[v]! : k.first,
        // An unvisited vertex occurs only when roleCount is 0, so per is already 0.
        uses: per,
        pairsStart: visited ? k.visitPairs[v]! : 0,
        pairsEnd: visited ? k.visitPairs[v + 1]! : 0,
        cause: k.vertexCause[v]!,
        standing: k.standing[v] === 1,
      };
    });

    const causes: CalculationCause[] = Array.from({ length: k.causeVertex.length }, (_, row) => {
      const v = k.causeVertex[row]!;
      const lo = k.effStarts[v]!;
      const mid = lo + k.split[v]!;
      const hi = k.effStarts[v + 1]!;
      const toDecisions = (from: number, to: number) =>
        Array.from(k.effective.subarray(from, to), (pair) => k.pairDecision[pair]!);
      const decisions = v < k.visits ? Array.from(k.visitDecisions.subarray(k.visitPairs[v], k.visitPairs[v + 1])) : [];
      return {
        vertex: v,
        target: copy(k.reached[v]!),
        standing: k.standing[v] === 1,
        suppressors: toDecisions(lo, mid),
        disputes: toDecisions(mid, hi),
        decisions,
      };
    });

    const pairs: CalculationPair[] = k.pairs.map((r, p) => {
      const sv = k.pairSource[p]!;
      const pairReads = Array.from(k.pairFields.subarray(4 * p, 4 * p + 4), (e) => (e < 0 ? null : e));
      const fields: CalculationPairField[] = pairReads.map((er, f) =>
        er === null
          ? { selected: false, field: FIELDS[f]! }
          : { selected: true, field: FIELDS[f]!, read: er, value: k.endpointReads[er]!.projection.value },
      );
      const sourceRead = k.pairSources[p]! < 0 ? null : k.pairSources[p]!;
      const members = Array.from({ length: r.judged.members.length }, (_, m) => ({
        pointer: r.judged.members[m]!,
        get contributors(): readonly CalculationContributor[] {
          const out: CalculationContributor[] = [];
          for (let i = r.judged.starts[m]!; i < r.judged.starts[m + 1]!; i += 1) {
            out.push({ use: r.uses[i]!, row: r.judged.rows[i]! });
          }
          return out;
        },
      }));
      const place = { correction: c, pair: p, instance: k.instance, instruction: k.instruction };
      const judged = r.judged;
      const rule = k.rule;
      return {
        visit: r.visit,
        sourceVertex: sv < 0 ? null : sv,
        source: copy(judged.source),
        target: copy(k.reached[r.visit]!),
        pair: judged.pair,
        reads: pairReads,
        fields,
        sourceRead,
        members,
        tests: judged.outcomes.slice(),
        get sites() { return buildCalculationSites(rule, judged, k.operands, k.relations, sourceRead); },
        winner: judged.winner < 0 ? null : judged.winner,
        disposition: judged.disposition,
        admitted: judged.disposition !== "ignore",
        effective: k.pairEffective[p] === 1,
        reaches: r.reaches,
        decision: k.pairDecision[p]!,
        testItems(test: number, limits?: Limits): ItemInspection<"rule"> {
          return calculationRuleTest(rule, judged, place, resolveLimits(limits), test);
        },
        siteItems(
          test: number, site: number, root: RuleRoot, coordinates: readonly number[], limits?: Limits,
        ): ItemInspection<"rule"> | null {
          return calculationRuleSite(rule, judged, place, resolveLimits(limits), test, site, root, coordinates);
        },
      };
    });

    return {
      instance: k.instance,
      instruction: k.instruction,
      operands: k.operands.map(copyCheckedLink),
      slots: { S: k.S, H: k.H, P: k.P },
      components: { S: S.slice(), H: k.components[1]!.slice(), P: k.components[2]!.slice() },
      seeds: k.seeds,
      roles: k.roles,
      rule: k.rule,
      parameters: k.parameters(),
      selectedFields: {
        sourceHeader: (k.mask & 1) !== 0,
        sourceSigners: (k.mask & 2) !== 0,
        targetHeader: (k.mask & 4) !== 0,
        targetSigners: (k.mask & 8) !== 0,
      },
      pointers: k.pointers,
      seedCount: k.seedCount,
      visits: k.visits,
      first: k.first,
      uses: k.sizes.length,
      ports: k.ports.slice(),
      vertices,
      pairs,
      causes,
      decisions: Array.from(k.decisionPair),
      endpointReads,
      sourceReads,
    };
  });

  const probeForms = new Map<number, "rows" | "commitment" | "unavailable">();
  const uses: CalculationUse[] = Array.from({ length: s.useEntry.length }, (_, u): CalculationUse => {
    const kind = s.useKind[u]!;
    const entry = s.useEntry[u]!;
    const member = s.useMember[u]!;
    switch (kind) {
      case 0: {
        const readIndex = s.useRead[u]!;
        const read = s.reads[readIndex]!;
        const key = s.useKey[u]!;
        return {
          kind: "read",
          read: readIndex,
          key,
          member,
          component: read.members[member]!,
          entry,
          rowCount: read.union.sizes[key * read.members.length + member]!,
        };
      }
      case 1: {
        const cIndex = s.useRead[u]!;
        const k = s.corrections[cIndex]!;
        const local = u - k.first;
        const start = k.rowStarts[local]!;
        const end = k.rowStarts[local + 1]!;
        return {
          kind: "incoming",
          correction: cIndex,
          instance: k.instance,
          instruction: k.instruction,
          slot: k.S,
          visit: s.useKey[u]!,
          role: s.useRole[u]!,
          member,
          component: k.components[0]![member]!,
          entry,
          get rows() {
            return Array.from({ length: end - start }, (_, i) => ({
              pair: k.rowPair[start + i]!,
              member: k.rowMember[start + i]!,
            }));
          },
        };
      }
      case 2: {
        const cIndex = s.useRead[u]!;
        const k = s.corrections[cIndex]!;
        const readIndex = s.useKey[u]!;
        const r = k.endpointReads[readIndex]!;
        return {
          kind: "endpoint",
          correction: cIndex,
          instance: k.instance,
          instruction: k.instruction,
          read: readIndex,
          index: r.index,
          slot: r.slot,
          member,
          component: r.components[member]!,
          entry,
          get rows() {
            return Array.from(r.unionRows[member]!, (unionRow) => ({
              unionRow,
              element: r.projection.rowElements[unionRow]!,
            }));
          },
        };
      }
      case 3: {
        const cIndex = s.useRead[u]!;
        const k = s.corrections[cIndex]!;
        const readIndex = s.useKey[u]!;
        const r = k.sourceReads[readIndex]!;
        return {
          kind: "source",
          correction: cIndex,
          instance: k.instance,
          instruction: k.instruction,
          read: readIndex,
          slot: k.S,
          member,
          component: k.components[0]![member]!,
          entry,
          get rows() { return Array.from(r.unionRows[member]!); },
        };
      }
      case 4: {
        const dIndex = s.useRead[u]!;
        const k = s.discoveries[dIndex]!;
        const demand = u - k.first;
        if (k.parts === null) {
          return {
            kind: "discovery",
            mode: "whole",
            discovery: dIndex,
            instance: k.instance,
            instruction: k.instruction,
            slot: k.S,
            demand,
            visit: s.useKey[u]!,
            role: s.useRole[u]!,
            member,
            component: k.components[member]!,
            entry,
            rowCount: k.union.sizes[demand]!,
          };
        }
        const p = k.parts;
        const built = discoveries[dIndex]!;
        const w = k.components.length;
        const v = p.demandVisit[demand]!;
        const offset = demand - p.visitStarts[v]!;
        if (offset < w) {
          const kk = v * w + offset;
          const targets = built.mode === "whole-and-parts" ? built.visits[v]!.targets : [];
          return {
            kind: "discovery",
            mode: "whole-and-parts",
            discovery: dIndex,
            use: u,
            demand,
            index: "pointers",
            visit: v,
            target: null,
            position: null,
            role: null,
            member: offset,
            component: k.components[offset]!,
            entry,
            rowCount: k.sizes[demand]!,
            get exposed() {
              return Array.from(
                p.rowTargets.subarray(p.rowStarts[kk]!, p.rowStarts[kk + 1]!),
                (g) => targets[g - p.targetStarts[v]!]!,
              );
            },
          };
        }
        const o = offset - w;
        const m = o % w;
        const tr = (o - m) / w;
        const role = tr % k.roleCount;
        const target = (tr - role) / k.roleCount;
        return {
          kind: "discovery",
          mode: "whole-and-parts",
          discovery: dIndex,
          use: u,
          demand,
          index: "incoming",
          visit: v,
          target,
          position: p.positions[p.targetStarts[v]! + target]!,
          role,
          member: m,
          component: k.components[m]!,
          entry,
          rowCount: k.sizes[demand]!,
          exposed: null,
        };
      }
      default: {
        const pIndex = s.useRead[u]!;
        const r = s.probes[pIndex]!;
        const key = s.useKey[u]!;
        let form = probeForms.get(entry);
        if (form === undefined) {
          form = basisRequest(inputs.basis, entry).response.form;
          probeForms.set(entry, form);
        }
        return {
          kind: "probe",
          probe: pIndex,
          key,
          member,
          component: r.members[member]!,
          entry,
          form,
          report: r.rowOf[key * r.members.length + member]!,
        };
      }
    }
  });

  return {
    inputs: s.inputs,
    outputs: s.outputs.slice(),
    candidates: s.candidates.slice(),
    instances,
    entries,
    uses,
    reads,
    probes,
    discoveries,
    corrections,
  };
}
