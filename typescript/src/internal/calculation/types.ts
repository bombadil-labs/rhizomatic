// Plain read-only surface of one Basis calculation: spec/alg2/14-basis.md §3.
// Lists that can hold one element per candidate (contributors, hits, group, combinations, sites, the rows
// and exposed of a use, the uses of an entry) are built anew on each read: read one into a local before a loop.

import type {
  CheckedRule, ItemInspection, OperationRun, RuleDisposition, RuleRoot, SummaryRun, Value,
  ValuesRun, ValueType,
} from "../../value.ts";
import type { Limits } from "../budget.ts";
import type { IndexName } from "../request.ts";
import type { Qualification } from "../basis.ts";
import type { BasisInputs } from "../inputs.ts";
import type { CheckedLink } from "../program.ts";

/** One local response row that contributed to a union or group row: global use and local row index. */
export interface CalculationContributor {
  readonly use: number;
  readonly row: number;
}

export type EndpointField = "sourceHeader" | "sourceSigners" | "targetHeader" | "targetSigners";

export type CalculationInstruction =
  | { readonly executed: false }
  | { readonly executed: true; readonly operation: "read"; readonly value: Value; /** Index into calculation.reads. */ readonly read: number }
  | { readonly executed: true; readonly operation: "probe"; readonly value: Value; /** Index into calculation.probes. */ readonly probe: number }
  | { readonly executed: true; readonly operation: "values"; readonly value: Value; readonly run: ValuesRun }
  | {
      readonly executed: true;
      readonly operation: "where" | "project" | "match" | "expand" | "join" | "attach" | "union" | "walk";
      readonly value: Value;
      readonly run: OperationRun;
    }
  | { readonly executed: true; readonly operation: "summarize"; readonly value: Value; readonly run: SummaryRun }
  | {
      readonly executed: true;
      readonly operation: "call";
      /** Callee instance index in calculation.instances. */
      readonly child: number;
      readonly arguments: readonly Value[];
      readonly ports: readonly Value[];
      /** Lazily inspect expression items of value argument at position `argument`. */
      argumentItems(argument: number): ItemInspection<"call">;
    }
  | { readonly executed: true; readonly operation: "correct"; /** Index into calculation.corrections. */ readonly correction: number; readonly ports: readonly Value[] }
  | { readonly executed: true; readonly operation: "discover"; readonly value: Value; /** Index into calculation.discoveries. */ readonly discovery: number };

export interface CalculationInstance {
  /** Parameter value at each position; undefined only at the root for a parameter the Basis omits. */
  readonly arguments: readonly (Value | undefined)[];
  readonly instructions: readonly CalculationInstruction[];
  /** Requested outputs in the instance's requested order (root answers or call ports). */
  readonly results: readonly { readonly output: number; readonly value: Value }[];
}

export interface CalculationQuestion {
  readonly component: number;
  readonly name: string;
  readonly source: Uint8Array;
  readonly boundary: Uint8Array;
  /** Authored-time cutoffs [operator, time, includeUntimed] bound to the component. */
  readonly cutoffs: readonly (readonly [op: bigint, time: bigint, includeUntimed: boolean])[];
  /** Effective time of the Basis, or null for history. */
  readonly at: bigint | null;
  readonly profile: "preview.1";
  readonly index: IndexName;
  readonly key: Value;
  readonly schema: ValueType;
  readonly issuers: readonly { readonly key: Uint8Array; readonly spoke: boolean }[];
  readonly qualification: Qualification;
}

export interface CalculationEntry {
  /** Global use positions in calculation.uses answering this table entry, in execution order. */
  readonly uses: readonly number[];
  readonly question: CalculationQuestion;
}

export interface CalculationRead {
  readonly instance: number;
  readonly instruction: number;
  readonly slot: number;
  readonly index: IndexName;
  readonly keys: Value;
  /** Number of components in the read's slot. */
  readonly width: number;
  /** First global use position in calculation.uses; logical uses span first .. first + uses in key-major slot order. */
  readonly first: number;
  /** Number of logical uses (keys × width). */
  readonly uses: number;
  /** Union Set Value before any projection. */
  readonly value: Value;
  /** Half-open union row range [start, end) of each key in value, empty when every response missed. */
  readonly ranges: readonly { readonly start: number; readonly end: number }[];
  /** Contributors of each distinct union row, in slot order. */
  readonly rows: readonly { readonly contributors: readonly CalculationContributor[] }[];
  /** Total contributor count across all union rows. */
  readonly contributions: number;
}

export interface CalculationProbe {
  readonly instance: number;
  readonly instruction: number;
  readonly slot: number;
  readonly components: readonly number[];
  readonly index: IndexName;
  readonly keys: Value;
  /** First global use position in calculation.uses; logical uses span first .. first + uses in key-major slot order. */
  readonly first: number;
  readonly uses: number;
  readonly value: Value;
  /** For each report row in value: its global use position, key index, and slot member position. */
  readonly reports: readonly { readonly use: number; readonly key: number; readonly member: number }[];
}

export interface CalculationPartsTarget {
  readonly visit: number;
  /** Target index within this visit (0 is the whole Ref; 1+ are distinct claimed positions). */
  readonly target: number;
  /** Claimed position, exact; null for the whole Ref (target 0). */
  readonly position: bigint | null;
  /** Every exposing (pointers use, local row), in slot then row order. */
  readonly contributors: readonly CalculationContributor[];
  /** First global use position in calculation.uses for this target's incoming demands. */
  readonly first: number;
}

export interface CalculationPartsVisit {
  readonly visit: number;
  readonly ref: Uint8Array;
  /** First global use position in calculation.uses for this visit's pointers demands, and total demand count. */
  readonly first: number;
  readonly demands: number;
  /** Target 0 is the whole Ref; 1 + e is the e-th distinct claimed position in increasing order. */
  readonly targets: readonly CalculationPartsTarget[];
}

interface CalculationDiscoveryBase {
  readonly instance: number;
  readonly instruction: number;
  /** Operands [seeds, roles] bound to this instruction. */
  readonly operands: readonly CheckedLink[];
  readonly slot: number;
  readonly components: readonly number[];
  readonly seeds: Value;
  readonly roles: Value;
  readonly reached: Value;
  readonly value: Value;
  readonly roleCount: number;
  /** First global use position in calculation.uses; logical uses span first .. first + demands. */
  readonly first: number;
  readonly demands: number;
  /** Contributors of each result row in value, in use order. */
  readonly rows: readonly { readonly contributors: readonly CalculationContributor[] }[];
  /** Total contributor count across all result rows. */
  readonly contributions: number;
  /** Global use positions with empty responses, ascending. */
  readonly misses: readonly number[];
  /** Empty-response global use positions partitioned by index ("pointers" vs "incoming"), ascending. */
  readonly missesByIndex: { readonly pointers: readonly number[]; readonly incoming: readonly number[] };
}

export type CalculationDiscovery =
  | (CalculationDiscoveryBase & {
      readonly mode: "whole";
      /** Visited Refs in visit order (seeds first, in typed order). */
      readonly visits: readonly Uint8Array[];
    })
  | (CalculationDiscoveryBase & {
      readonly mode: "whole-and-parts";
      readonly visits: readonly CalculationPartsVisit[];
      /** Total targets across all visits. */
      readonly targetCount: number;
    });

export interface CalculationVertex {
  readonly ref: Uint8Array;
  /** Whether this vertex came from the initial seeds Set D. */
  readonly seed: boolean;
  /** Pair index in correction.pairs that first reached this vertex, or null for a seed. */
  readonly reachedBy: number | null;
  /** Whether incoming demands were issued for this vertex (false only when roles is empty). */
  readonly visited: boolean;
  /** First global use position of this vertex's incoming block, or correction.first when not visited. */
  readonly first: number;
  /** Number of incoming uses issued for this vertex (roleCount × components.S.length when visited, 0 otherwise). */
  readonly uses: number;
  /** Half-open range [pairsStart, pairsEnd) in correction.pairs targeting this vertex. */
  readonly pairsStart: number;
  readonly pairsEnd: number;
  /** Row index of this vertex in correction.causes. */
  readonly cause: number;
  readonly standing: boolean;
}

export type CalculationPairField =
  | { readonly selected: false; readonly field: EndpointField }
  | { readonly selected: true; readonly field: EndpointField; /** Index into correction.endpointReads. */ readonly read: number; readonly value: Value };

export type CalculationSite =
  | {
      readonly kind: "matching";
      /** Matching positions in pair.members, ascending. */
      readonly hits: readonly number[];
    }
  | {
      readonly kind: "pointer";
      /** Matching union row positions in correction.sourceReads[pair.sourceRead].rows, ascending. */
      readonly hits: readonly number[];
    }
  | {
      readonly kind: "exists";
      /** Matching operand row positions in rows (0 .. operandRowCount - 1), ascending. */
      readonly hits: readonly number[];
      /** Index into correction.operands (0 is seeds D, 1 is roles, 2+ are rule relation operands). */
      readonly operand: number;
      readonly link: CheckedLink;
      readonly rows: Value;
      /** Computed lookup key E for this pair. */
      readonly key: Value;
      /** Operand row positions whose key F equals key, in operand order. */
      readonly group: readonly number[];
      readonly operandRowCount: number;
      /** Row Value and computed key F at operand position, or undefined if out of range. */
      operandRow(position: number): { readonly row: Value; readonly key: Value } | undefined;
    }
  | {
      readonly kind: "correlate";
      /** Source union row positions in correction.sourceReads[read].rows (0 .. sourceRowCount - 1) that matched at least one operand row, ascending. */
      readonly hits: readonly number[];
      /** Index into correction.operands (0 is seeds D, 1 is roles, 2+ are rule relation operands). */
      readonly operand: number;
      readonly link: CheckedLink;
      readonly rows: Value;
      /** Index into correction.sourceReads answering the source pointers for this pair. */
      readonly read: number;
      /** Matching [sourceRow, operandRow] pairs (source union row in correction.sourceReads[read].rows, operand row position in rows), in source then operand order. */
      readonly combinations: readonly (readonly [sourceRow: number, operandRow: number])[];
      readonly sourceRowCount: number;
      /** Computed key E, equal-key operand group, and matching operand positions for one source union row, or undefined if out of range. */
      sourceRow(position: number): {
        readonly key: Value;
        readonly group: readonly number[];
        readonly hits: readonly number[];
      } | undefined;
      readonly operandRowCount: number;
      /** Row Value and computed key F at operand position, or undefined if out of range. */
      operandRow(position: number): { readonly row: Value; readonly key: Value } | undefined;
    };

export interface CalculationPair {
  /** Target visit index in correction.vertices. */
  readonly visit: number;
  /** Reached vertex index of source in correction.vertices, or null if source was never reached. */
  readonly sourceVertex: number | null;
  readonly source: Uint8Array;
  readonly target: Uint8Array;
  readonly pair: Value;
  /** Endpoint read index in correction.endpointReads for [sourceHeader, sourceSigners, targetHeader, targetSigners], or null when unselected. */
  readonly reads: readonly (number | null)[];
  readonly fields: readonly CalculationPairField[];
  /** Index into correction.sourceReads for this pair's source pointers, or null if the rule inspects no pointers. */
  readonly sourceRead: number | null;
  /** Distinct incoming pointers of this pair, each with its Pointer Value and contributors in encounter order. */
  readonly members: readonly { readonly pointer: Value; readonly contributors: readonly CalculationContributor[] }[];
  /** Boolean outcome of every rule test in test order. */
  readonly tests: readonly boolean[];
  /** Sites evaluated per test, in test then tree order. */
  readonly sites: readonly (readonly CalculationSite[])[];
  /** Index of the first winning test, or null when the rule fell through to its default disposition. */
  readonly winner: number | null;
  readonly disposition: RuleDisposition;
  /** Whether disposition is not "ignore". */
  readonly admitted: boolean;
  /** Whether this pair acted on its target (admitted and source stands). */
  readonly effective: boolean;
  /** Whether admitting this pair first reached its source Ref. */
  readonly reaches: boolean;
  /** Row index of this pair in correction.decisions (and the decisions output Set). */
  readonly decision: number;
  /** Lazily inspect expression items of outer rule test `test`. */
  testItems(test: number, limits?: Limits): ItemInspection<"rule">;
  /** Lazily inspect expression items of one site root at `coordinates`, or null when the predicate was not evaluated there. */
  siteItems(
    test: number, site: number, root: RuleRoot, coordinates: readonly number[], limits?: Limits,
  ): ItemInspection<"rule"> | null;
}

export interface CalculationCause {
  readonly vertex: number;
  readonly target: Uint8Array;
  readonly standing: boolean;
  /** Decision row indices (into correction.decisions) of effective suppressors, effective disputes, and all pairs targeting target. */
  readonly suppressors: readonly number[];
  readonly disputes: readonly number[];
  readonly decisions: readonly number[];
}

export interface CalculationEndpointRead {
  readonly index: "body" | "proof";
  readonly ref: Uint8Array;
  readonly slot: number;
  readonly components: readonly number[];
  readonly first: number;
  readonly width: number;
  readonly misses: readonly number[];
  readonly union: Value;
  /** For each union row in union: its projected element index and contributors. */
  readonly rows: readonly { readonly element: number; readonly contributors: readonly CalculationContributor[] }[];
  readonly contributions: number;
  readonly value: Value;
  /** Union row positions behind each projected element (Some at 0, or each signer in Set order), ascending. */
  readonly elements: readonly (readonly number[])[];
  /** Every (pair, field) answered by this endpoint read, in first-demand order. */
  readonly answers: readonly { readonly pair: number; readonly field: EndpointField }[];
}

export interface CalculationSourceRead {
  readonly ref: Uint8Array;
  readonly slot: number;
  readonly components: readonly number[];
  readonly first: number;
  readonly width: number;
  readonly misses: readonly number[];
  readonly union: Value;
  readonly rows: readonly { readonly pointer: Value; readonly contributors: readonly CalculationContributor[] }[];
  readonly contributions: number;
  /** Pair indices in correction.pairs answered by this source read, in encounter order. */
  readonly pairs: readonly number[];
}

export interface CalculationCorrection {
  readonly instance: number;
  readonly instruction: number;
  /** Operands bound to this correction (0 is seeds D, 1 is roles, 2+ are rule relation operands). */
  readonly operands: readonly CheckedLink[];
  /** Slot ordinals for pointers/incoming (S), bodies/headers (H), and proofs/signers (P). */
  readonly slots: { readonly S: number; readonly H: number; readonly P: number };
  readonly components: { readonly S: readonly number[]; readonly H: readonly number[]; readonly P: readonly number[] };
  readonly seeds: Value;
  readonly roles: Value;
  readonly rule: CheckedRule;
  readonly parameters: readonly (readonly [name: string, value: Value])[];
  /** Which endpoint fields the correction rule inspects, matching spec/alg2/08-discovery.md §3. */
  readonly selectedFields: {
    readonly sourceHeader: boolean;
    readonly sourceSigners: boolean;
    readonly targetHeader: boolean;
    readonly targetSigners: boolean;
  };
  /** Whether the correction rule inspects source pointers (pointer or correlate sites). */
  readonly pointers: boolean;
  readonly seedCount: number;
  readonly visits: number;
  readonly first: number;
  readonly uses: number;
  /** Output Values [survivors, causes, decisions]. */
  readonly ports: readonly Value[];
  readonly vertices: readonly CalculationVertex[];
  readonly pairs: readonly CalculationPair[];
  readonly causes: readonly CalculationCause[];
  /** Pair index in pairs behind each decisions row in ports[2], in typed result order. */
  readonly decisions: readonly number[];
  readonly endpointReads: readonly CalculationEndpointRead[];
  readonly sourceReads: readonly CalculationSourceRead[];
}

export type CalculationUse =
  | {
      readonly kind: "read";
      readonly read: number;
      readonly key: number;
      readonly member: number;
      readonly component: number;
      readonly entry: number;
      /** Number of rows in this use's response. */
      readonly rowCount: number;
    }
  | {
      readonly kind: "probe";
      readonly probe: number;
      readonly key: number;
      readonly member: number;
      readonly component: number;
      readonly entry: number;
      /** Response form recorded on the Basis entry, and report row index in probe.reports / probe.value. */
      readonly form: "rows" | "commitment" | "unavailable";
      readonly report: number;
    }
  | {
      readonly kind: "incoming";
      readonly correction: number;
      readonly instance: number;
      readonly instruction: number;
      readonly slot: number;
      readonly visit: number;
      readonly role: number;
      readonly member: number;
      readonly component: number;
      readonly entry: number;
      /** Pair and member index in this correction for each local response row. */
      readonly rows: readonly { readonly pair: number; readonly member: number }[];
    }
  | {
      readonly kind: "endpoint";
      readonly correction: number;
      readonly instance: number;
      readonly instruction: number;
      readonly read: number;
      readonly index: "body" | "proof";
      readonly slot: number;
      readonly member: number;
      readonly component: number;
      readonly entry: number;
      /** Union row and projected element index in this endpoint read for each local response row. */
      readonly rows: readonly { readonly unionRow: number; readonly element: number }[];
    }
  | {
      readonly kind: "source";
      readonly correction: number;
      readonly instance: number;
      readonly instruction: number;
      readonly read: number;
      readonly slot: number;
      readonly member: number;
      readonly component: number;
      readonly entry: number;
      /** Union row index in this source read for each local response row. */
      readonly rows: readonly number[];
    }
  | {
      readonly kind: "discovery";
      readonly mode: "whole";
      readonly discovery: number;
      readonly instance: number;
      readonly instruction: number;
      readonly slot: number;
      /** Local demand index within this discovery (use - discovery.first). */
      readonly demand: number;
      readonly visit: number;
      readonly role: number;
      readonly member: number;
      readonly component: number;
      readonly entry: number;
      /** Number of rows in this use's response. */
      readonly rowCount: number;
    }
  | {
      readonly kind: "discovery";
      readonly mode: "whole-and-parts";
      readonly discovery: number;
      readonly use: number;
      /** Local demand index within this discovery (use - discovery.first). */
      readonly demand: number;
      readonly index: "pointers" | "incoming";
      readonly visit: number;
      /** Target index, claimed position, and role for an incoming demand; null for a pointers demand. */
      readonly target: number | null;
      readonly position: bigint | null;
      readonly role: number | null;
      readonly member: number;
      readonly component: number;
      readonly entry: number;
      /** Number of rows in this use's response. */
      readonly rowCount: number;
      /** For a pointers use: the target exposed by each response row; null for an incoming use. */
      readonly exposed: readonly CalculationPartsTarget[] | null;
    };

export interface BasisCalculation {
  readonly inputs: BasisInputs;
  readonly outputs: readonly Value[];
  readonly candidates: readonly Value[];
  readonly instances: readonly CalculationInstance[];
  readonly entries: readonly CalculationEntry[];
  readonly uses: readonly CalculationUse[];
  readonly reads: readonly CalculationRead[];
  readonly probes: readonly CalculationProbe[];
  readonly discoveries: readonly CalculationDiscovery[];
  readonly corrections: readonly CalculationCorrection[];
}
