import { Work } from "../restricted.ts";
import { DemandsWork } from "./demands.ts";
import { ExpressionWork, RuleWork, ValueWork } from "../value.ts";

export class ProgramWork {
  readonly #value: ValueWork;
  readonly #demands: DemandsWork;
  readonly #expressions: ExpressionWork;
  readonly #rules: RuleWork;
  #checks = 0;
  #accepted = 0;
  #octets = 0;
  #syntax = 0;
  #declarations = 0;
  #namespace = 0;
  #operands = 0;
  #references = 0;
  #literals = 0;
  #types = 0;
  #checkRefusals = 0;
  #runs = 0;
  #arguments = 0;
  #selections = 0;
  #edges = 0;
  #marked = 0;
  #executed = 0;
  #steps = 0;
  #assemblies = 0;
  #results = 0;
  #resultRows = 0;
  #retained = 0;
  #runRefusals = 0;
  #argumentChecks = 0;
  #resolutions = 0;
  #lookups = 0;
  #views = 0;
  #suppliedOctets = 0;
  #framedBodies = 0;
  #bodiesChecked = 0;
  #importEdges = 0;
  #resolved = 0;
  #graphBodies = 0;
  #resolutionRefusals = 0;
  #declaredInstances = 0;
  #instances = 0;
  #executedInstances = 0;
  #valueArguments = 0;
  #relationArguments = 0;
  #operandRows = 0;
  #assignments = 0;
  #members = 0;
  #flattened = 0;
  #mappings = 0;
  #widths = 0;
  #entryLinks = 0;
  #bindingVisits = 0;
  #executionDecisions = 0;
  #slotDecisions = 0;
  #argumentDecisions = 0;
  #keyDecisions = 0;
  #correctionDecisions = 0;
  #discoveryDecisions = 0;
  #partsDecisions = 0;
  #probeDecisions = 0;
  #restrictions = 0;
  #pathOrdinals = 0;
  #retainedMembers = 0;
  #trustOctets = 0;
  #comparisonOctets = 0;
  #parentLinks = 0;
  #resultNodes = 0;
  #designations = 0;
  #parameterMarks = 0;
  #exposedFields = 0;

  constructor(value: ValueWork = new ValueWork()) {
    if (!Work.isWork(ValueWork.budget(value))) throw new TypeError("a ProgramWork needs a ValueWork");
    this.#value = value;
    this.#demands = new DemandsWork(value);
    this.#expressions = new ExpressionWork(value);
    this.#rules = new RuleWork(new ExpressionWork(value));
  }

  static isProgramWork(x: unknown): x is ProgramWork {
    return typeof x === "object" && x !== null && #checks in x;
  }

  get value() { return this.#value; }
  get work() { return ValueWork.budget(this.#value); }
  get demands() { return this.#demands; }
  get expressions() { return this.#expressions; }
  get rules() { return this.#rules; }

  get checks() { return this.#checks; }
  get accepted() { return this.#accepted; }
  get octets() { return this.#octets; }
  get syntax() { return this.#syntax; }
  get declarations() { return this.#declarations; }
  get namespace() { return this.#namespace; }
  get operands() { return this.#operands; }
  get references() { return this.#references; }
  get literals() { return this.#literals; }
  get types() { return this.#types; }
  get checkRefusals() { return this.#checkRefusals; }

  get runs() { return this.#runs; }
  get arguments() { return this.#arguments; }
  get selections() { return this.#selections; }
  get edges() { return this.#edges; }
  get marked() { return this.#marked; }
  get executed() { return this.#executed; }
  get steps() { return this.#steps; }
  get assemblies() { return this.#assemblies; }
  get results() { return this.#results; }
  get resultRows() { return this.#resultRows; }
  get retained() { return this.#retained; }
  get runRefusals() { return this.#runRefusals; }

  get argumentChecks() { return this.#argumentChecks; }
  get resolutions() { return this.#resolutions; }
  get lookups() { return this.#lookups; }
  get views() { return this.#views; }
  get suppliedOctets() { return this.#suppliedOctets; }
  get framedBodies() { return this.#framedBodies; }
  get bodiesChecked() { return this.#bodiesChecked; }
  get importEdges() { return this.#importEdges; }
  get resolved() { return this.#resolved; }
  get graphBodies() { return this.#graphBodies; }
  get resolutionRefusals() { return this.#resolutionRefusals; }
  get declaredInstances() { return this.#declaredInstances; }
  get instances() { return this.#instances; }
  get executedInstances() { return this.#executedInstances; }
  get valueArguments() { return this.#valueArguments; }
  get relationArguments() { return this.#relationArguments; }
  get operandRows() { return this.#operandRows; }
  get assignments() { return this.#assignments; }
  get members() { return this.#members; }
  get flattened() { return this.#flattened; }
  get mappings() { return this.#mappings; }
  get widths() { return this.#widths; }
  get entryLinks() { return this.#entryLinks; }

  get bindingVisits() { return this.#bindingVisits; }
  get executionDecisions() { return this.#executionDecisions; }
  get slotDecisions() { return this.#slotDecisions; }
  get argumentDecisions() { return this.#argumentDecisions; }
  get keyDecisions() { return this.#keyDecisions; }
  get correctionDecisions() { return this.#correctionDecisions; }
  get discoveryDecisions() { return this.#discoveryDecisions; }
  get partsDecisions() { return this.#partsDecisions; }
  get probeDecisions() { return this.#probeDecisions; }
  get restrictions() { return this.#restrictions; }
  get pathOrdinals() { return this.#pathOrdinals; }
  get retainedMembers() { return this.#retainedMembers; }
  get trustOctets() { return this.#trustOctets; }
  get comparisonOctets() { return this.#comparisonOctets; }
  get parentLinks() { return this.#parentLinks; }
  get resultNodes() { return this.#resultNodes; }

  get designations() { return this.#designations; }
  get parameterMarks() { return this.#parameterMarks; }
  get exposedFields() { return this.#exposedFields; }

  toJSON() {
    return {
      checks: this.#checks,
      accepted: this.#accepted,
      octets: this.#octets,
      syntax: this.#syntax,
      declarations: this.#declarations,
      namespace: this.#namespace,
      operands: this.#operands,
      references: this.#references,
      literals: this.#literals,
      types: this.#types,
      checkRefusals: this.#checkRefusals,
      runs: this.#runs,
      arguments: this.#arguments,
      selections: this.#selections,
      edges: this.#edges,
      marked: this.#marked,
      executed: this.#executed,
      steps: this.#steps,
      assemblies: this.#assemblies,
      results: this.#results,
      resultRows: this.#resultRows,
      retained: this.#retained,
      runRefusals: this.#runRefusals,
      argumentChecks: this.#argumentChecks,
      resolutions: this.#resolutions,
      lookups: this.#lookups,
      views: this.#views,
      suppliedOctets: this.#suppliedOctets,
      framedBodies: this.#framedBodies,
      bodiesChecked: this.#bodiesChecked,
      importEdges: this.#importEdges,
      resolved: this.#resolved,
      graphBodies: this.#graphBodies,
      resolutionRefusals: this.#resolutionRefusals,
      declaredInstances: this.#declaredInstances,
      instances: this.#instances,
      executedInstances: this.#executedInstances,
      valueArguments: this.#valueArguments,
      relationArguments: this.#relationArguments,
      operandRows: this.#operandRows,
      assignments: this.#assignments,
      members: this.#members,
      flattened: this.#flattened,
      mappings: this.#mappings,
      widths: this.#widths,
      entryLinks: this.#entryLinks,
      bindingVisits: this.#bindingVisits,
      executionDecisions: this.#executionDecisions,
      slotDecisions: this.#slotDecisions,
      argumentDecisions: this.#argumentDecisions,
      keyDecisions: this.#keyDecisions,
      correctionDecisions: this.#correctionDecisions,
      discoveryDecisions: this.#discoveryDecisions,
      partsDecisions: this.#partsDecisions,
      probeDecisions: this.#probeDecisions,
      restrictions: this.#restrictions,
      pathOrdinals: this.#pathOrdinals,
      retainedMembers: this.#retainedMembers,
      trustOctets: this.#trustOctets,
      comparisonOctets: this.#comparisonOctets,
      parentLinks: this.#parentLinks,
      resultNodes: this.#resultNodes,
      designations: this.#designations,
      parameterMarks: this.#parameterMarks,
      exposedFields: this.#exposedFields,
      work: this.work.toJSON(),
      expressions: this.#expressions.toJSON(),
      rules: this.#rules.toJSON(),
    };
  }

  static valueMeter(m: ProgramWork) { return m.#value; }
  static budget(m: ProgramWork) { return ValueWork.budget(m.#value); }
  static demandMeter(m: ProgramWork) { return m.#demands; }
  static expressionMeter(m: ProgramWork) { return m.#expressions; }
  static ruleMeter(m: ProgramWork) { return m.#rules; }
  static check(m: ProgramWork, octets: number): void { m.#checks++; m.#octets += octets; }
  static accept(m: ProgramWork): void { m.#accepted++; }
  static syntax(m: ProgramWork, n: number): void { m.#syntax += n; }
  static declaration(m: ProgramWork): void { m.#declarations++; }
  static name(m: ProgramWork): void { m.#namespace++; }
  static operand(m: ProgramWork): void { m.#operands++; }
  static references(m: ProgramWork, n: number): void { m.#references += n; }
  static literal(m: ProgramWork): void { m.#literals++; }
  static type(m: ProgramWork): void { m.#types++; }
  static checkRefusal(m: ProgramWork): void { m.#checkRefusals++; }
  static run(m: ProgramWork): void { m.#runs++; }
  static argument(m: ProgramWork): void { m.#arguments++; }
  static selection(m: ProgramWork): void { m.#selections++; }
  static edge(m: ProgramWork): void { m.#edges++; }
  static mark(m: ProgramWork): void { m.#marked++; }
  static execute(m: ProgramWork): void { m.#executed++; }
  static steps(m: ProgramWork, n: number): void { m.#steps += n; }
  static assembly(m: ProgramWork): void { m.#assemblies++; }
  static result(m: ProgramWork, rows: number): void { m.#results++; m.#resultRows += rows; }
  static retain(m: ProgramWork, n: number): void { m.#retained += n; }
  static runRefusal(m: ProgramWork): void { m.#runRefusals++; }
  static argumentCheck(m: ProgramWork): void { m.#argumentChecks++; }
  static resolution(m: ProgramWork): void { m.#resolutions++; }
  static lookup(m: ProgramWork): void { m.#lookups++; }
  static view(m: ProgramWork, octets: number): void { m.#views++; m.#suppliedOctets += octets; }
  static framedBody(m: ProgramWork): void { m.#framedBodies++; }
  static bodyChecked(m: ProgramWork): void { m.#bodiesChecked++; }
  static importEdge(m: ProgramWork): void { m.#importEdges++; }
  static resolved(m: ProgramWork, bodies: number): void { m.#resolved++; m.#graphBodies += bodies; }
  static resolutionRefusal(m: ProgramWork): void { m.#resolutionRefusals++; }
  static declaredInstances(m: ProgramWork, n: number): void { m.#declaredInstances += n; }
  static instances(m: ProgramWork, n: number): void { m.#instances += n; }
  static executedInstance(m: ProgramWork): void { m.#executedInstances++; }
  static valueArgument(m: ProgramWork): void { m.#valueArguments++; }
  static relationArgument(m: ProgramWork): void { m.#relationArguments++; }
  static operandRows(m: ProgramWork, n: number): void { m.#operandRows += n; }
  static assignment(m: ProgramWork): void { m.#assignments++; }
  static members(m: ProgramWork, n: number): void { m.#members += n; }
  static flattened(m: ProgramWork, n: number): void { m.#flattened += n; }
  static mappings(m: ProgramWork, n: number): void { m.#mappings += n; }
  static widths(m: ProgramWork, n: number): void { m.#widths += n; }
  static entryLinks(m: ProgramWork, n: number): void { m.#entryLinks += n; }
  static bindingVisit(m: ProgramWork): void { m.#bindingVisits++; }
  static decision(m: ProgramWork, kind: "execution" | "slot" | "argument" | "key" | "probe" | "correction" | "discovery" | "parts"): void {
    if (kind === "execution") m.#executionDecisions++;
    else if (kind === "probe") m.#probeDecisions++;
    else if (kind === "slot") m.#slotDecisions++;
    else if (kind === "argument") m.#argumentDecisions++;
    else if (kind === "key") m.#keyDecisions++;
    else if (kind === "discovery") m.#discoveryDecisions++;
    else if (kind === "parts") m.#partsDecisions++;
    else m.#correctionDecisions++;
  }
  static restriction(m: ProgramWork): void { m.#restrictions++; }
  static pathOrdinals(m: ProgramWork, n: number): void { m.#pathOrdinals += n; }
  static retainedMembers(m: ProgramWork, n: number): void { m.#retainedMembers += n; }
  static trustOctets(m: ProgramWork, n: number): void { m.#trustOctets += n; }
  static comparisonOctets(m: ProgramWork, n: number): void { m.#comparisonOctets += n; }
  static parentLinks(m: ProgramWork, n: number): void { m.#parentLinks += n; }
  static resultNodes(m: ProgramWork, n: number): void { m.#resultNodes += n; }
  static designation(m: ProgramWork): void { m.#designations++; }
  static parameterMark(m: ProgramWork): void { m.#parameterMarks++; }
  static exposedFields(m: ProgramWork, n: number): void { m.#exposedFields += n; }
}
