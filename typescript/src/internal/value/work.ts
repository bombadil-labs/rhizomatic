import { Work } from "../../restricted.ts";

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

  get work() { return this.#work; }
  get typeNodes() { return this.#typeNodes; }
  get valueNodes() { return this.#valueNodes; }
  get typeChecks() { return this.#typeChecks; }
  get comparisons() { return this.#comparisons; }
  get components() { return this.#components; }
  get octets() { return this.#octets; }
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

  get values() { return this.#values; }
  get checked() { return this.#checked; }
  get executed() { return this.#executed; }
  get lookups() { return this.#lookups; }
  get declarationNodes() { return this.#declarationNodes; }
  get inferredNodes() { return this.#inferredNodes; }
  get constructedNodes() { return this.#constructedNodes; }
  get pairs() { return this.#pairs; }
  get attachments() { return this.#attachments; }
  get expansions() { return this.#expansions; }
  get summaries() { return this.#summaries; }
  get vertexVisits() { return this.#vertexVisits; }
  get edgeVisits() { return this.#edgeVisits; }
  get productUnits() { return this.#productUnits; }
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
