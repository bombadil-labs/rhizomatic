// Counts for checking and running one pinned program (docs/alg2/3-39-policy.md, "Bounds and
// ownership"). The checker and runner in ./program.ts write them; no decision reads them.
//
// One ValueWork is shared by the acquisition meter (a DemandsWork) and the expression meter, so
// one Work holds the framing, copies, hashes, verifications and the single fraction budget.
// The meter only accumulates. Per-call limits, indexes and results never live here, so a callback
// holding the meter cannot change a running check or run.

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

  /** Type checks, comparisons, octets and widths shared by every phase. */
  get value() { return this.#value; }
  /** Framing, copies, hashes, verifications and the single fraction budget. */
  get work() { return ValueWork.budget(this.#value); }
  /** The 3.20–3.25 meter of the reads: demands, lookups, verifications, octets, sequence and assembly. */
  get demands() { return this.#demands; }
  /** The expression meter: occurrences checked and executed, lookups, inferred and constructed nodes. */
  get expressions() { return this.#expressions; }
  /**
   * The rule meter of checking and binding the rule of each correct instruction
   * (docs/alg2/3-46-handoff.md), with its own expression counts, so ordinary and rule occurrences
   * stay apart. Executed rule steps are counted on demands.correct.rule.
   */
  get rules() { return this.#rules; }

  /** Calls of checkProgram with a genuine meter and a Uint8Array. */
  get checks() { return this.#checks; }
  /** Checks that returned a plan. */
  get accepted() { return this.#accepted; }
  /** Program octets copied into each owned snapshot. */
  get octets() { return this.#octets; }
  /** Items of the decoded syntax tree, built once per check after framing. */
  get syntax() { return this.#syntax; }
  /** Declarations reached in order, including a faulty or deferred one. */
  get declarations() { return this.#declarations; }
  /** Names indexed into the local namespace and the output labels, each once per check. */
  get namespace() { return this.#namespace; }
  /** Relation operands resolved to a parameter or an earlier result, outputs included. */
  get operands() { return this.#operands; }
  /** Value parameter references recovered from checked operations. */
  get references() { return this.#references; }
  /** Embedded literal pairs decoded by the shared codec when the compiler reached them. */
  get literals() { return this.#literals; }
  /** Type items read by the shared strict type reader: declarations and none forms. */
  get types() { return this.#types; }
  /** Checks that returned invalid-encoding, unsupported or invalid-program. */
  get checkRefusals() { return this.#checkRefusals; }

  /** Calls of runProgram with a genuine plan and meter. */
  get runs() { return this.#runs; }
  /** Argument entries read. */
  get arguments() { return this.#arguments; }
  /** Selected labels read. */
  get selections() { return this.#selections; }
  /** Relation operand links followed while marking: one per selected output and per operand of a marked instruction. */
  get edges() { return this.#edges; }
  /** Instructions marked as demanded, each once. */
  get marked() { return this.#marked; }
  /** Instructions executed, each once: strict reads assembled and operations run. */
  get executed() { return this.#executed; }
  /** Steps reached, in declaration order: each demanded read and correction once, empty keys included. */
  get steps() { return this.#steps; }
  /** Strict reads assembled from passed steps. */
  get assemblies() { return this.#assemblies; }
  /** Selected relations returned. */
  get results() { return this.#results; }
  /** Rows of the selected relations returned. */
  get resultRows() { return this.#resultRows; }
  /** Links retained by successful runs: marks, step mapping, operand links and results. */
  get retained() { return this.#retained; }
  /** Runs that returned invalid-program, invalid-binding or a refusal from a read. */
  get runRefusals() { return this.#runRefusals; }

  /** Call arguments checked against their formal, value and relation ones. */
  get argumentChecks() { return this.#argumentChecks; }
  /** Calls of resolveProgram with a genuine meter. */
  get resolutions() { return this.#resolutions; }
  /** Distinct pins looked up, each once per resolution, the root and missing ones included. */
  get lookups() { return this.#lookups; }
  /** Candidate views read from lookup answers, every copy counted. */
  get views() { return this.#views; }
  /** Supplied octets copied from candidate views, every copy counted. */
  get suppliedOctets() { return this.#suppliedOctets; }
  /** Distinct uniquely matching bodies framed, once each per resolution. */
  get framedBodies() { return this.#framedBodies; }
  /** Bodies whose declarations were checked during a resolution, once each at their first visit. */
  get bodiesChecked() { return this.#bodiesChecked; }
  /** Import edges resolved and compared, a shared body once per edge. */
  get importEdges() { return this.#importEdges; }
  /** Resolutions that returned a graph, and the bodies those graphs hold. */
  get resolved() { return this.#resolved; }
  get graphBodies() { return this.#graphBodies; }
  /** Resolutions that returned invalid-encoding, unsupported or invalid-program. */
  get resolutionRefusals() { return this.#resolutionRefusals; }
  /** Declared call instances of the runs, the root and unused call sites included, saturating above the ceiling. */
  get declaredInstances() { return this.#declaredInstances; }
  /** Demanded instances prepared, the root included. */
  get instances() { return this.#instances; }
  /** Instances that finished executing. */
  get executedInstances() { return this.#executedInstances; }
  /** Value arguments evaluated at executed calls. */
  get valueArguments() { return this.#valueArguments; }
  /** Relation arguments bound at executed calls. */
  get relationArguments() { return this.#relationArguments; }
  /** Operand rows charged before each operation: read keys, operation operands and relation arguments. */
  get operandRows() { return this.#operandRows; }
  /** Root assignment entries read. */
  get assignments() { return this.#assignments; }
  /** Raw union members read, every nested array one member of its parent, each appearance counted. */
  get members() { return this.#members; }
  /** Columns kept in the flattened root assignments, after removing repeats within each slot. */
  get flattened() { return this.#flattened; }
  /** Mapping links: one per mapped child slot of each entered child. */
  get mappings() { return this.#mappings; }
  /** Actual slot widths summed over the demanded reads and the S, H and P of demanded corrections, reserved before any source call. */
  get widths() { return this.#widths; }
  /** Links of the entry index retained by successful runs: one column per distinct entry and one per use. */
  get entryLinks() { return this.#entryLinks; }

  // Binding in a supplied context (docs/alg2/3-43-restrictions.md), distinct from demanded work.
  /** Root parameters and the slots and instructions visited in every declared instance. */
  get bindingVisits() { return this.#bindingVisits; }
  /** Decisions asked, by kind: execution at the root, each slot, each call's arguments and each read's keys. */
  get executionDecisions() { return this.#executionDecisions; }
  get slotDecisions() { return this.#slotDecisions; }
  get argumentDecisions() { return this.#argumentDecisions; }
  get keyDecisions() { return this.#keyDecisions; }
  /** One per declared correct instruction: its whole recursive key flow (docs/alg2/3-46-handoff.md). */
  get correctionDecisions() { return this.#correctionDecisions; }
  /** Discovery decisions asked (docs/alg2/3-62-echoes.md), one per declared discover. */
  get discoveryDecisions() { return this.#discoveryDecisions; }
  /** Whole-and-parts discovery decisions asked (docs/alg2/3-63-inside.md), one per declared whole-and-parts discover. */
  get partsDecisions() { return this.#partsDecisions; }
  /** Probe decisions asked (docs/alg2/3-64-ready.md), one per declared probe. */
  get probeDecisions() { return this.#probeDecisions; }
  /** Restriction entries read, call ordinals read over their paths and retained members read. */
  get restrictions() { return this.#restrictions; }
  get pathOrdinals() { return this.#pathOrdinals; }
  get retainedMembers() { return this.#retainedMembers; }
  /** Authority and choice octets read over the table. */
  get trustOctets() { return this.#trustOctets; }
  /** Octets charged before checking each narrowing: both prefixes and four trust strings. */
  get comparisonOctets() { return this.#comparisonOctets; }
  /** Parent links stored for the retained members of changed slots. */
  get parentLinks() { return this.#parentLinks; }
  /**
   * Expanded result nodes of each completed expand, join, attach and summarize, each result's type and Set
   * payload node included, every appearance of a reused row or field counted (docs/alg2/3-44-threshold.md).
   * An instruction stopped by a limit adds nothing.
   */
  get resultNodes() { return this.#resultNodes; }

  // Observed runs (docs/alg2/4-1-observed-outputs.md), distinct from execution.
  /** Candidate designation entries read. */
  get designations() { return this.#designations; }
  /** Relation parameters marked by the root walk from the answer, each once. */
  get parameterMarks() { return this.#parameterMarks; }
  /** Fields placed in sealed observations: each answer and each designated candidate. */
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

  // Internal reads must not invoke shadowing properties supplied by the host.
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
