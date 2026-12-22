// The meters of typed values and row expressions: spec/alg2/01-values.md §1 and 07-relations.md §1.
// Their static methods are for src/internal/ alone.

import { Work } from "../../restricted.ts";

/**
 * Counts for typed values, kept apart from the ten counters of Work. The fraction budget of a
 * construction stays on Work: pass the same Work to share one budget across operations.
 */
export class ValueWork {
  readonly #work: Work;
  #typeNodes = 0;
  #valueNodes = 0;
  #typeChecks = 0;
  #comparisons = 0;
  #components = 0;
  #octets = 0;
  #widths = 0;

  constructor(work: Work = new Work()) {
    if (!(work instanceof Work)) throw new TypeError("a ValueWork needs a Work");
    this.#work = work;
  }

  /** The meter that holds the fraction budget. */
  get work() { return this.#work; }
  /** Type and input value occurrences visited by construction, each shared input per appearance. */
  get typeNodes() { return this.#typeNodes; }
  get valueNodes() { return this.#valueNodes; }
  /** Type nodes examined to check that two checked values have the same type. */
  get typeChecks() { return this.#typeChecks; }
  /** Element comparisons: one per sort, deduplication or probe step, or compareValues call. */
  get comparisons() { return this.#comparisons; }
  /** Value components visited inside those comparisons, the compared elements included. */
  get components() { return this.#components; }
  /** Text charges UTF-8 widths on each validation and on both sides through the last
   * scalar compared. An unpaired surrogate charges its two input bytes. For byte arrays
   * count each snapshot once per construction and one unit per compared position. */
  get octets() { return this.#octets; }
  /** Integer magnitude octets measured at construction and width products of Number comparisons. */
  get widths() { return this.#widths; }

  toJSON() {
    return {
      typeNodes: this.#typeNodes,
      valueNodes: this.#valueNodes,
      typeChecks: this.#typeChecks,
      comparisons: this.#comparisons,
      components: this.#components,
      octets: this.#octets,
      widths: this.#widths,
      fractions: this.#work.fractions,
    };
  }

  static nodes(m: ValueWork, type: number, value: number): void {
    m.#typeNodes += type;
    m.#valueNodes += value;
  }
  static budget(m: ValueWork): Work { return m.#work; }
  static typeCheck(m: ValueWork): void { m.#typeChecks++; }
  static comparisonCount(m: ValueWork): number { return m.#comparisons; }
  static comparison(m: ValueWork): void { m.#comparisons++; }
  static component(m: ValueWork): void { m.#components++; }
  static octets(m: ValueWork, n: number): void { m.#octets += n; }
  static widths(m: ValueWork, n: number): void { m.#widths += n; }
}

/**
 * Counts for one phase of expression work. Type, comparison and Text work goes to `values`, a
 * ValueWork that a caller may share with other operations. Pass a fresh meter to each phase to
 * see that phase alone.
 */
export class ExpressionWork {
  readonly #values: ValueWork;
  #checked = 0;
  #executed = 0;
  #lookups = 0;
  #declarationNodes = 0;
  #inferredNodes = 0;
  #constructedNodes = 0;
  #pairs = 0;
  #attachments = 0;
  #expansions = 0;
  #summaries = 0;
  #vertexVisits = 0;
  #edgeVisits = 0;
  #productUnits = 0;
  #arithmeticUnits = 0;

  constructor(values: ValueWork = new ValueWork()) {
    if (!(values instanceof ValueWork)) throw new TypeError("an ExpressionWork needs a ValueWork");
    this.#values = values;
  }

  /** Type checks, comparisons, octets and widths, as defined by ValueWork. */
  get values() { return this.#values; }
  /** Expression occurrences checked, each shared input per appearance. */
  get checked() { return this.#checked; }
  /** Expression occurrences evaluated. An unchosen arm and a skipped operand add nothing. */
  get executed() { return this.#executed; }
  /** Name comparisons for declarations, record fields, bindings and reducers, and in scanning
   * the active option binders for a binder or a local reference. */
  get lookups() { return this.#lookups; }
  /** Expanded type nodes of the current record type or the declared row type of values, every
   * parameter type and each type supplied to `none`, per appearance: the nodes of the shared
   * allowance. */
  get declarationNodes() { return this.#declarationNodes; }
  /** Expanded type nodes summed over record, tuple, `inject`, `none`, `some`, `extract`, `div`,
   * `list`, `set` and Bytes `octets` occurrences, including the Option, List or Set wrapper where present. */
  get inferredNodes() { return this.#inferredNodes; }
  /** Expanded type and payload nodes of each constructed result, summed: records, tuples,
   * injected Targets, Some and None, Lists with every item and Sets with each distinct element.
   * This includes Options returned by division and Lists selected from Bytes. */
  get constructedNodes() { return this.#constructedNodes; }
  /** Pairs a join has formed, each counted as it is built, including in a run that then stops.
   * A join that stops at its size bound forms none. */
  get pairs() { return this.#pairs; }
  /** Rows an attach has formed, each counted as it is built, including in a run that then stops.
   * An attach that refuses ambiguous or stops at its size bound forms none. */
  get attachments() { return this.#attachments; }
  /** Rows an expand has formed, each counted as it is built. An expand that stops, at its size
   * bound or anywhere else, forms none, since it sizes the whole result before forming a row. */
  get expansions() { return this.#expansions; }
  /** Summary rows placed in final order, one per request. Sizing, evaluation and ordering
   * must all finish before any row is counted. */
  get summaries() { return this.#summaries; }
  /** Vertices a walk has visited, one per reached vertex as it leaves the queue
   * (docs/alg2/3-61-reach.md, "Work and limits"). Indexing, sizing and link assembly add nothing.
   * A walk that stops at output sizing has already counted every visit. */
  get vertexVisits() { return this.#vertexVisits; }
  /** Supplied edges a walk has visited, one per edge from a reached source, even when its
   * destination was already reached. */
  get edgeVisits() { return this.#edgeVisits; }
  /** Multiplication units reserved by products that went ahead, summed over every call that used
   * this meter. A product that does not fit adds nothing (docs/alg2/3-12-product.md). */
  get productUnits() { return this.#productUnits; }
  /** Arithmetic units reserved by every `add`, `sub`, `mul` and `div` that went ahead, summed over
   * every call that used this meter: productUnits plus the other three tags. An operation that does
   * not fit adds nothing (docs/alg2/3-13-sensors.md, "Local allowance"). */
  get arithmeticUnits() { return this.#arithmeticUnits; }

  toJSON() {
    return {
      checked: this.#checked,
      executed: this.#executed,
      lookups: this.#lookups,
      declarationNodes: this.#declarationNodes,
      inferredNodes: this.#inferredNodes,
      constructedNodes: this.#constructedNodes,
      pairs: this.#pairs,
      attachments: this.#attachments,
      expansions: this.#expansions,
      summaries: this.#summaries,
      vertexVisits: this.#vertexVisits,
      edgeVisits: this.#edgeVisits,
      productUnits: this.#productUnits,
      arithmeticUnits: this.#arithmeticUnits,
      values: this.#values.toJSON(),
    };
  }

  static valueMeter(m: ExpressionWork): ValueWork { return m.#values; }
  static checkedCount(m: ExpressionWork): number { return m.#checked; }
  static executedCount(m: ExpressionWork): number { return m.#executed; }
  static checked(m: ExpressionWork): void { m.#checked++; }
  static executed(m: ExpressionWork): void { m.#executed++; }
  static lookup(m: ExpressionWork): void { m.#lookups++; }
  static declarationNodes(m: ExpressionWork, n: number): void { m.#declarationNodes += n; }
  static inferred(m: ExpressionWork, n: number): void { m.#inferredNodes += n; }
  static constructed(m: ExpressionWork, n: number): void { m.#constructedNodes += n; }
  static pair(m: ExpressionWork): void { m.#pairs++; }
  static attachment(m: ExpressionWork): void { m.#attachments++; }
  static expansion(m: ExpressionWork): void { m.#expansions++; }
  static summary(m: ExpressionWork): void { m.#summaries++; }
  static vertexVisit(m: ExpressionWork): void { m.#vertexVisits++; }
  static edgeVisit(m: ExpressionWork): void { m.#edgeVisits++; }
  static productUnits(m: ExpressionWork, n: number): void { m.#productUnits += n; }
  static arithmeticUnits(m: ExpressionWork, n: number): void { m.#arithmeticUnits += n; }
}
