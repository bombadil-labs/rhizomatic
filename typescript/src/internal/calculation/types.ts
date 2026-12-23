// Plain read-only surface of one Basis calculation: spec/alg2/14-basis.md §3.

import type {
  CheckedRule, ItemInspection, OperationRun, RuleDisposition, RuleRoot, SummaryRun, Value,
  ValuesRun, ValueType,
} from "../../value.ts";
import type { Limits } from "../budget.ts";
import type { IndexName } from "../request.ts";
import type { Qualification } from "../basis.ts";
import type { BasisInputs } from "../inputs.ts";
import type { CheckedLink } from "../program.ts";

export interface CalculationContributor {
  readonly use: number;
  readonly row: number;
}

export type EndpointField = "sourceHeader" | "sourceSigners" | "targetHeader" | "targetSigners";

export type CalculationInstruction =
  | { readonly executed: false }
  | { readonly executed: true; readonly operation: "read"; readonly value: Value; readonly read: number }
  | { readonly executed: true; readonly operation: "probe"; readonly value: Value; readonly probe: number }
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
      readonly child: number;
      readonly arguments: readonly Value[];
      readonly ports: readonly Value[];
      argumentItems(argument: number): ItemInspection<"call">;
    }
  | { readonly executed: true; readonly operation: "correct"; readonly correction: number; readonly ports: readonly Value[] }
  | { readonly executed: true; readonly operation: "discover"; readonly value: Value; readonly discovery: number };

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
  readonly cutoffs: readonly (readonly [op: bigint, time: bigint, includeUntimed: boolean])[];
  readonly at: bigint | null;
  readonly profile: "preview.1";
  readonly index: IndexName;
  readonly key: Value;
  readonly schema: ValueType;
  readonly issuers: readonly { readonly key: Uint8Array; readonly spoke: boolean }[];
  readonly qualification: Qualification;
}

export interface CalculationEntry {
  /** Global uses answering this table entry, in execution order. */
  readonly uses: readonly number[];
  readonly question: CalculationQuestion;
}

export interface CalculationRead {
  readonly instance: number;
  readonly instruction: number;
  readonly slot: number;
  readonly index: IndexName;
  readonly keys: Value;
  readonly width: number;
  /** Logical uses: first .. first + uses, key-major in slot order. */
  readonly first: number;
  readonly uses: number;
  /** The union before any projection. */
  readonly value: Value;
  /** Half-open union row range of each key, empty when every response missed. */
  readonly ranges: readonly { readonly start: number; readonly end: number }[];
  /** Contributors of each distinct union row, in slot order. */
  readonly rows: readonly { readonly contributors: readonly CalculationContributor[] }[];
  readonly contributions: number;
}

export interface CalculationProbe {
  readonly instance: number;
  readonly instruction: number;
  readonly slot: number;
  readonly components: readonly number[];
  readonly index: IndexName;
  readonly keys: Value;
  /** Logical uses: first .. first + uses, key-major in slot order. */
  readonly first: number;
  readonly uses: number;
  readonly value: Value;
  /** The use, key and slot position behind each report row. */
  readonly reports: readonly { readonly use: number; readonly key: number; readonly member: number }[];
}

export interface CalculationPartsTarget {
  readonly visit: number;
  readonly target: number;
  /** Claimed position, exact; null for the whole Ref. */
  readonly position: bigint | null;
  /** Every exposing (pointers use, local row), in slot then row order. */
  readonly contributors: readonly CalculationContributor[];
  /** Global use of its first role and first component. */
  readonly first: number;
}

export interface CalculationPartsVisit {
  readonly visit: number;
  readonly ref: Uint8Array;
  /** Global use of its first pointers demand and its demand count. */
  readonly first: number;
  readonly demands: number;
  /** Target 0 is the whole Ref; 1 + e is the e-th distinct claimed position in increasing order. */
  readonly targets: readonly CalculationPartsTarget[];
}

interface CalculationDiscoveryBase {
  readonly instance: number;
  readonly instruction: number;
  readonly operands: readonly CheckedLink[];
  readonly slot: number;
  readonly components: readonly number[];
  readonly seeds: Value;
  readonly roles: Value;
  readonly reached: Value;
  readonly value: Value;
  readonly roleCount: number;
  /** Logical uses: first .. first + demands. */
  readonly first: number;
  readonly demands: number;
  /** Contributors of each result row, in use order. */
  readonly rows: readonly { readonly contributors: readonly CalculationContributor[] }[];
  readonly contributions: number;
  /** Global uses with empty responses, ascending. */
  readonly misses: readonly number[];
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
      readonly targetCount: number;
    });

export interface CalculationVertex {
  readonly ref: Uint8Array;
  readonly seed: boolean;
  readonly reachedBy: number | null;
  readonly visited: boolean;
  readonly first: number;
  readonly uses: number;
  readonly pairsStart: number;
  readonly pairsEnd: number;
  readonly cause: number;
  readonly standing: boolean;
}

export type CalculationPairField =
  | { readonly selected: false; readonly field: EndpointField }
  | { readonly selected: true; readonly field: EndpointField; readonly read: number; readonly value: Value };

export type CalculationSite =
  | { readonly kind: "matching"; readonly hits: readonly number[] }
  | { readonly kind: "pointer"; readonly hits: readonly number[] }
  | {
      readonly kind: "exists";
      readonly hits: readonly number[];
      readonly operand: number;
      readonly link: CheckedLink;
      readonly rows: Value;
      readonly key: Value;
      readonly group: readonly number[];
      readonly operandRows: readonly { readonly row: Value; readonly key: Value }[];
    }
  | {
      readonly kind: "correlate";
      readonly hits: readonly number[];
      readonly operand: number;
      readonly link: CheckedLink;
      readonly rows: Value;
      readonly read: number;
      readonly combinations: readonly (readonly [number, number])[];
      readonly sourceRows: readonly {
        readonly key: Value;
        readonly group: readonly number[];
        readonly hits: readonly number[];
      }[];
      readonly operandRows: readonly { readonly row: Value; readonly key: Value }[];
    };

export interface CalculationPair {
  readonly visit: number;
  readonly sourceVertex: number | null;
  readonly source: Uint8Array;
  readonly target: Uint8Array;
  readonly pair: Value;
  /** Endpoint read answering each field (sourceHeader, sourceSigners, targetHeader, targetSigners), or null when unselected. */
  readonly reads: readonly (number | null)[];
  readonly fields: readonly CalculationPairField[];
  readonly sourceRead: number | null;
  /** Distinct members of its incoming group, each with its Pointer and contributors in encounter order. */
  readonly members: readonly { readonly pointer: Value; readonly contributors: readonly CalculationContributor[] }[];
  /** Every test's outcome in test order. */
  readonly tests: readonly boolean[];
  /** Every site per test, in test then tree order. */
  readonly sites: readonly (readonly CalculationSite[])[];
  readonly winner: number | null;
  readonly disposition: RuleDisposition;
  readonly admitted: boolean;
  readonly effective: boolean;
  readonly reaches: boolean;
  readonly decision: number;
  testItems(test: number, limits?: Limits): ItemInspection<"rule">;
  siteItems(
    test: number, site: number, root: RuleRoot, coordinates: readonly number[], limits?: Limits,
  ): ItemInspection<"rule"> | null;
}

export interface CalculationCause {
  readonly vertex: number;
  readonly target: Uint8Array;
  readonly standing: boolean;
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
  readonly rows: readonly { readonly element: number; readonly contributors: readonly CalculationContributor[] }[];
  readonly contributions: number;
  readonly value: Value;
  /** Union rows behind each projected element (Some at 0, or each signer in Set order), ascending. */
  readonly elements: readonly (readonly number[])[];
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
  readonly pairs: readonly number[];
}

export interface CalculationCorrection {
  readonly instance: number;
  readonly instruction: number;
  readonly operands: readonly CheckedLink[];
  readonly slots: { readonly S: number; readonly H: number; readonly P: number };
  readonly components: { readonly S: readonly number[]; readonly H: readonly number[]; readonly P: readonly number[] };
  readonly seeds: Value;
  readonly roles: Value;
  readonly rule: CheckedRule;
  readonly parameters: readonly (readonly [name: string, value: Value])[];
  readonly mask: number;
  readonly pointers: boolean;
  readonly seedCount: number;
  readonly visits: number;
  readonly first: number;
  readonly uses: number;
  readonly ports: readonly Value[];
  readonly vertices: readonly CalculationVertex[];
  readonly pairs: readonly CalculationPair[];
  readonly causes: readonly CalculationCause[];
  /** Pair index behind each decisions row, in typed result order. */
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
      readonly rows: number;
    }
  | {
      readonly kind: "probe";
      readonly probe: number;
      readonly key: number;
      readonly member: number;
      readonly component: number;
      readonly entry: number;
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
      /** Pair and member of each local response row in this correction. */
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
      /** Union row and projected element of each local response row in this endpoint read. */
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
      /** Union row of each local response row in this source read. */
      readonly rows: readonly number[];
    }
  | {
      readonly kind: "discovery";
      readonly mode: "whole";
      readonly discovery: number;
      readonly instance: number;
      readonly instruction: number;
      readonly slot: number;
      readonly demand: number;
      readonly visit: number;
      readonly role: number;
      readonly member: number;
      readonly component: number;
      readonly entry: number;
      readonly rows: number;
    }
  | {
      readonly kind: "discovery";
      readonly mode: "whole-and-parts";
      readonly discovery: number;
      readonly use: number;
      readonly demand: number;
      readonly index: "pointers" | "incoming";
      readonly visit: number;
      readonly target: number | null;
      readonly position: bigint | null;
      readonly role: number | null;
      readonly member: number;
      readonly component: number;
      readonly entry: number;
      readonly rows: number;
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
