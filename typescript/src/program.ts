// Run a pinned program from its bytes: one checked program item (spec/alg2/09-programs.md,
// 11-program-bytes.md §§1–3 and 6), the resolution of a root pin against a supplied table (11 §6,
// 09 §4) and one authorized run (09 §§4–5), under the local policies of docs/alg2/3-39-policy.md,
// docs/alg2/3-40-computed-reads.md, docs/alg2/3-41-calls.md, docs/alg2/3-42-slots.md,
// docs/alg2/3-43-restrictions.md, docs/alg2/3-44-threshold.md, docs/alg2/3-46-handoff.md and
// docs/alg2/3-47-two-tools.md.
//
// checkProgram takes one Uint8Array or Buffer, bounds its intrinsic extent and owns a snapshot.
// It frames the whole restricted item and checks the domain (invalid-encoding, no site), then the
// generation and profile (unsupported at the root), then the root: exactly eight items, five
// section arrays and at least one output. Each declaration follows in order, unused ones included:
// parameters, slots, imports, instructions and outputs. A structural or typing fault gives
// invalid-program at its declaration. The supported part is zero to 64 slots of either mode, imports
// with their expected interfaces, and values, where, project, match, expand, join, attach, union,
// walk, summarize, strict reads and calls in any order. Each operand of expand, join, attach, union,
// walk and summarize names a relation parameter, an earlier result or a selected call port; one operand may
// fill both roles, and two ports of one call stay distinct. A union (docs/alg2/3-59-union.md) checks arity
// three, A then B, and exact row type equality, idle or not; it has no expression, span or occurrence.
// An attach (docs/alg2/3-60-unique.md) is exactly ["attach", A, B, E, F]: arity five, A then B as
// relation operands, E on A's row R, F on B's row S, identical key types, idle or not, with the
// result Set({left R, right Option(S)}) even on empty inputs, one rows port and the spans of E and F
// at [3] and [4]; the value parameters of both keys count in demand and sparse binding even when
// neither key runs. A walk (docs/alg2/3-61-reach.md) is exactly ["walk", K, A]: arity three, K
// then A as relation operands, K's row exactly {vertex T} and A's exactly {from T, to T} for any
// legal field type T, idle or not, even on empty inputs; the result keeps K's Set type in one rows
// port, with no expression, span, key, mode or occurrence, and both operands are demanded even with
// no seeds. A summarize checks K's row {key T}, E on A's row with type T and
// zero or more distinct reducer names, empty Text allowed and "key" excluded, each with count,
// ["collect", V] (docs/alg2/3-47-two-tools.md), ["list", V, order] or ["first", order]
// (docs/alg2/3-50-ordered-choices.md), ["sum", V] or ["mean", V] (docs/alg2/3-51-program-means.md):
// V and every order term are checked on A's row in program context, unused instructions and empty
// inputs included. A collect or list V may have any supported type U, giving Set(U) or List(U);
// first gives Option(R) for A's row R; a sum or mean V must have type Number and gives
// Option(Number). An order is zero or more [E, "asc" or "desc"] pairs over any supported type.
// programInstruction gives the reducer names, tags and the directions of each order in declaration
// order, and the octets of E at path [3], then for each reducer i in declaration order the collect,
// list, sum or mean V at [4, i, 1, 1] and the order terms at [4, i, 1, k, j, 0], k = 2 for list and
// 1 for first, j the term ordinal. A standalone check uses each declared interface and never needs
// the child: it checks even an unused interface, and a call's arguments, slot mappings and
// selection against it. A read
// names a local slot, resolved to its ordinal, and takes its keys from a relation parameter or
// from any earlier result, a call's selected port included, at any bounded index; all only on a
// batch slot (below). A call maps every child slot by name in child declaration order to a declared
// caller slot; one caller slot can supply several. No form valid in preview.1 stops locally any
// more (docs/alg2/3-65-census.md); a program beyond a local limit still throws ExecutionLimit, and a
// stop makes no validity claim. Expressions use the landed
// compiler of slices 3.3–3.9, with the List and Set constructors of slice 3.52
// (docs/alg2/3-52-collection-items.md) wherever an expression is allowed, rule arguments
// included; inspectItems of ./value.ts gives each project or expand input's item links on a run or
// a calculation alike, and slice 3.53 (docs/alg2/3-53-panel-items.md) opens the other roots of the
// same landed runs: inspectValues, inspectPredicate, inspectKey, inspectGrouping, inspectReducer and
// inspectOrder. Slice 3.54 (docs/alg2/3-54-call-items.md) adds runArgumentItems: the item links of
// one value argument of one entered call, evaluated in its caller (see prepareArgumentItems of
// ./value.ts). Probes and discoveries are checked as described below. A value argument is one
// expression with no current row. A case binder must avoid the whole local namespace, imports and
// later instructions included. Each program has its own namespace. The program pin hashes exactly
// the accepted octets.
//
// resolveProgram takes a 32-octet root pin and a synchronous lookup. It looks up each reached pin
// once, on a fresh copy, copies every candidate view, collapses equal copies and recomputes the
// pin; unequal copies or a mismatched item give no resolution, and no winner is chosen. It frames
// every uniquely matching reachable item before judging any profile, following imports
// structurally (index 5, the second item of each entry array), then reports the first profile
// fault in depth-first import order, then checks structure in declaration order: a missing,
// nonunique or mismatched pin fails at its import (the root for the root pin), each edge compares
// the expected interface with the child's actual one before descending, a cycle fails at its
// closing import and each body is checked once. Child faults carry their import prefixes. The
// result is a sealed graph; no lookup happens during binding or execution.
//
// runProgramSlots takes a checked plan or a resolved graph, named arguments as [name, Value] pairs,
// a nonempty selection of output labels, one common clock, one table of 3.24 columns with distinct
// names and an array of named root assignments in any order. Each assignment pairs a root slot
// name with an ordered union: a nonempty array of zero-based table positions or further unions.
// Each assignment flattens left to right, depth first, keeping the first occurrence of each column
// within that slot. A plan with imports fails as with every child missing. The caller has matched
// the pin, established the roster, scope, coordinates, trust and routes of each component and
// authorized execution, the closure, every combination and every flow, reuse included, at every
// declared site of every call instance; there are no restrictions at calls and nothing here
// grants authority. Every assignment is snapshotted and shape-checked first. Binding follows 09
// §4: the root (selection, excess argument, unknown assignment name), each parameter in
// declaration order (missing, repeated or mistyped), then each root slot in declaration order,
// unused ones included (missing, repeated, an empty union at any depth, an active cycle or an
// undefined column). Each call passes its immediate caller's flattened binding unchanged to each
// mapped child slot. runProgram keeps the older shorthand: the ordered columns of the sole root
// slot (an empty array for no binding); a root with several slots stops locally with
// Unimplemented after the import check and before binding.
//
// Declared call instances are bounded before any is allocated. Demand marks back per instance from
// the selected outputs, or from a call's selected ports, through every relation operand; a
// demanded call demands every argument producer and all its selected ports. Before any callback
// the table is checked and snapshotted, answer functions read only for columns some demanded read
// uses, and the actual slot widths of all demanded reads of every instance and the logical uses
// of those on keys forwarded unchanged from a root argument are reserved. Each instance runs its
// marked instructions once in declaration order; a call evaluates its value arguments once, in
// order, and runs its child in place. All demanded reads form one 3.25 sequence with one
// comparison, question index and set of budgets across parent, siblings and descendants; a read on
// computed keys, a call's port included, reserves its uses when reached. Each read visits its keys
// in typed order and its slot's components in slot order; reuse is by global column and complete
// question across slots, positions, call sites and returns. A refusal names the original
// instruction with every call prefix, and nothing later is asked. The selected results return in
// declaration order. A run inspects each entered instance's slots, each step's slot and columns
// and each entry's column and uses directly by position.
//
// runProgramContext runs in a supplied context (docs/alg2/3-43-restrictions.md, 09 §§3–4, 13 §2).
// It is a host interface: the trusted caller has matched the pins, established any publication
// choices and supplies decisions it already established for this exact run. It takes 3.42's
// arguments, selection, table and named root assignments; each column also declares its
// generation, profile and trust pair (authority and choice, nonempty byte strings). The clock is
// null (history), a bigint (validity) or "missing", which is refused at the root. Each
// restriction is [path, slot, retained], in any order: a path of call instruction ordinals from
// the root, a child slot ordinal and a retained list of [i] (keep immediate parent position i) or
// [i, j] (narrow it to table column j). A fourth item reports an attempted time override, refused
// at the child slot and never applied. The decision lookup is called synchronously as a plain
// function with one deeply frozen input and answers true to permit; false or undefined denies,
// any other reply throws TypeError and an exception propagates. Nothing is cached across sites or
// runs, and no policy language or credential discovery follows from it.
//
// Host inputs are snapshotted first: arguments, selection, the table length, the assignments, the
// restrictions (count, then each path's and retained list's length against the run totals before
// their entries), the lookup, then each column once in table order (name, generation, profile,
// trust fields each charged before copying, then the 3.24 prefix check). The kept column
// objects supply the routes after binding; the table is never read again. A standalone plan with
// imports fails at imports[0]. Binding then follows 09 §4 before any source route: bound the
// declared instances; allocate one record per declared path in preorder; walk every restriction
// path against the graph (a missing instruction, a non-call or an empty path is a root fault; a
// missing child slot at a valid path is a fault at that call); ask the execution decision; then
// the missing clock, an unknown path and the 3.42 root faults (all at the root); the parameters;
// then each declared instance in preorder, unused calls included: its slots in declaration order
// (a root slot's assignment, or the immediate caller's mapped slot after any restriction, its
// structure, the generation and profile of new components, then one slot decision with the
// effective columns and, for a changed slot, the parent position of each), then its instructions
// in order (a read's key decision with its effective local slot; a call's argument decision, then
// its restriction faults, then its child before the next sibling). A restriction keeps a
// nonempty strictly increasing list of in-range positions with distinct resulting names, never
// the entire unchanged slot. A narrowing names a different column with the same source, revision
// and trust pair and a different boundary or cutoff list; before each one the run charges both
// full prefixes and all four trust strings against its comparison octets. The first fault refuses
// invalid-binding at its site with every call prefix, before any question. Demanded work then
// runs as in 3.42 over the effective bindings: entered instances keep the executed numbering and
// a skipped call keeps its declared record and binding. On success the run also inspects every
// declared instance by path and position, links both ways with entered instances, each effective
// slot with its mapping, restriction and parent positions, each component's coordinates, trust
// and derivation back to the root, the restrictions and every checked decision, all as copies.
//
// Expand, join and summarize run with the landed evaluators of slices 3.7, 3.10 and 3.11, once per
// marked instruction in declaration order, every operand producer marked, both sides of a join and
// both operands of a summary included. A union (docs/alg2/3-59-union.md) marks both operands and
// runs the shared merge of ./value.ts, binding one operand in both roles once; it keeps its own
// 65,536-node size check and does not draw on the shared result allowance. An attach
// (docs/alg2/3-60-unique.md) marks both operands and runs the landed evaluator of slice 3.8 with
// its key work and lookup order: every E, then every F in input order, the right groups built
// once, the requests looked up in left order. The first request whose group holds two or more
// distinct right rows refuses the whole run `ambiguous` at that instruction, with every enclosing
// call instruction in order, and nothing later runs or is asked; an earlier local stop still wins,
// and an unrequested group of two never refuses. Only after every request passes is the whole
// result sized from stored sizes, each left and attached payload at full size on every appearance,
// before any row is formed. A walk (docs/alg2/3-61-reach.md) marks both operands and runs the
// shared evaluator of ./value.ts (index once, iterative traversal, output sized after traversal
// against its own 65,536 nodes, no shared result allowance); its vertex and edge visits count on
// the run's ExpressionWork (vertexVisits, edgeVisits) and its links are read with walkSeed,
// walkSources, walkEdge and links() of the executed instruction's OperationRun, on a run and on a
// Basis calculation alike. Operand rows are charged
// per role before each operation, twice for one operand in both roles. Expand, join, attach and
// summarize share 4,194,304 result nodes across all instances (resultNodes). The remaining
// allowance tightens each operation's own 65,536-node size checks, which run before any output row
// or link exists (a join before any pair, an attach after its last request, an expand per selected
// input, a summary before E runs), and a completed instruction charges its whole result, type and
// Set payload node included, even when empty; a refused or stopped one charges nothing. The
// meter's resultNodes counts those completed charges only. Every evaluated expression counts toward
// the run's occurrences. An executed instruction's inspection carries its OperationRun (expand and
// join, with expansionSource, pairSources and groups) or its SummaryRun (request, complete group in
// A and reducers in declaration order); programInstruction gives a summary's reducer names. A
// collect field runs its term once per row of each requested group, in request order, reducer
// order and ascending A position, never for an unrequested group, and charges each distinct
// element as it is admitted against the remaining run allowance; SummaryRun.producers gives the
// ascending A positions behind one element of one result row and reducer ordinal. These
// add no store work and no scratch space beyond the landed operations: the stored counts of items
// and groups bound each output before it is allocated.
//
// Work and storage of a context run, besides the 3.42 counts: bindingVisits, the four decision
// counters, restrictions, pathOrdinals, retainedMembers, trustOctets, comparisonOctets and
// parentLinks. Uncounted but bounded: one record per declared instance (at most the instance
// limit), each with its path (at most its depth) and one Int32Array of child links per
// instruction; one frozen input per decision, sharing the frozen column lists; one owned trust
// pair and prefix per column; three route snapshots per column read after binding; and inspection
// copies proportional to the requested list, bytes or depth. Unchanged slots share their parent's
// list; a changed slot stores one column and one parent link per retained member.
//
// Corrections (docs/alg2/3-46-handoff.md). A program may declare ["correct", D, S, roles, H, P, rule]
// (08 §§3–6, 11 §4). D and roles are relation operands of exactly Set({ref Ref}) and Set({role Text}):
// a relation parameter, an earlier result or a selected call port. S, H and P each name a declared
// slot of either mode (3.65); any may coincide. The rule is checked in two passes under the program's value
// parameters, literal and type resolvers and whole namespace: the first pass reads every test and
// arm once and fixes the pair type, rejecting a nested correction form. At exists or correlate it
// checks the arity, resolves A once as a relation parameter or an earlier result (a selected call
// port included) and appends one operand link per appearance after D and roles, in test then tree
// order, repeats included (docs/alg2/3-48-program-grants.md, 3-49-program-correlate.md); a fault it
// already found wins, and a type error only typing could find is not yet checked. The instruction has
// exactly three ports, survivors, causes and decisions, with the types of 08 §6 and no rows port;
// each is checked at its consumer. Reads and corrections count together against the 16 read
// declarations of a body and the 16 steps of a run. programInstruction exposes the checked rule,
// the value parameters it reads, D and roles as operands, the slots and all port types.
//
// In a context run each declared correct asks one decision of kind "correction" in the binding walk,
// even in a skipped call, on empty inputs or under a constant rule: its call path, ordinal and the
// effective binding of S, H and P in that order, each with its local slot ordinal and frozen columns
// after restriction. A missing or negative reply refuses invalid-binding at the instruction with
// its call prefixes before any data. The older entries ask nothing and keep the caller's premise.
// A correct is marked once if any port is needed, demanding both producers. Preflight reserves all
// three widths, snapshots the answer function of every component of S, H and P, and, when D and
// roles both forward root arguments unchanged, reserves |D| × |roles| × |S| uses; otherwise that
// product is reserved at the correction before its first pin. Each correction binds the rule to the
// values of its instance and runs as one step of the 3.45 shared run: one question index by global
// column and complete q, one comparison and one set of totals across every read and correction of
// every instance; the incoming, endpoint and source batches of 3.34 and 3.36; implied rows over
// every entry once a step adds one; then standing. One rule allowance of steps, comparison
// components and arithmetic units covers every correction of the run, across calls, and each rule
// step also spends one of the run's executed occurrences. A refusal (identity-conflict,
// incomplete, then cycle) names the instruction with every call prefix; nothing later is asked.
// The refusal reasons of a run, in its result and observation types, are invalid-program,
// invalid-binding, identity-conflict, incomplete, ambiguous (an attach, docs/alg2/3-60-unique.md)
// and cycle. Each entry carries an ambiguous refusal unchanged: runProgramObserved, runCalls (whose
// call diagnostic keeps the calls entered before it), runBasis and runReplay give the refusal
// alone with its full site and no run, record, Basis, links or partial result, and a Basis
// calculation that meets the same ambiguity on its received inputs is negative, as for a cycle.
//
// Inspection of a run with a correction. runShared gives the sealed shared run of ../shared.ts: its
// steps in execution order, numbered as runStepInstance and runStepInstruction number them, and
// every entry and use in both directions (sharedEntry, sharedUses, sharedEntryFields). runStepKind
// tells a read from a correction, runStepSlots gives a correction's S, H and P, runDemandSlot each
// local demand's slot, position, column and name, and runCorrection an executed correction's step,
// genuine Correction (inspect it with ../correct.ts) and three results. The older single-slot,
// unqualified accessors refuse a correction explicitly with TypeError: runSequence and runEntry for
// any run with a correction, runStepSlot, runStepColumn and runStepPosition for a correction step;
// runInstanceInstruction on a correction throws RangeError. A run without a correction keeps its
// Sequence and the older accessors, and runShared throws TypeError there.
//
// Discoveries (docs/alg2/3-62-echoes.md). A program may declare ["discover", S, K, roles, mode]
// (08 §§1–2, 11 §3): exact arity, then S a declared slot of either mode by name, then K and roles, relation
// operands of exactly Set({ref Ref}) and Set({role Text}) (a parameter, an earlier result or a
// selected call port), then the mode: "whole" or "whole-and-parts" (docs/alg2/3-63-inside.md; the
// local stop of 3.62 is gone, so a later declaration's fault is found); any other mode is
// invalid-program at the instruction. The plan and InstructionFields keep the exact mode. The one port is rows, Set(Pointer);
// discoveries count with reads and corrections against the 16 declarations of a body and the 16
// steps of a run. In a context run each declared whole discover asks one decision of kind "discovery" in
// the binding walk, even in a skipped call or on empty inputs: its call path, ordinal, local slot S
// and frozen effective columns; a missing or negative reply refuses invalid-binding there before any
// data. Marked once when rows are needed, both operands demanded. Preflight reserves the width of S
// and, when K and roles both forward root arguments unchanged, |K| × |roles| × |S| uses; otherwise
// the discovery reserves that product before its first callback. The discovery is one step of the
// shared run of 3.45 and 3.46 (a run with a discovery has no Sequence): its own frontier, one batch
// of incoming questions per reached Ref (role order, then S order, no context), the run's question
// index, comparison and allowances, each new citing Ref reserving |roles| × |S| uses before it is
// queued; at a batch end a known identity conflict wins, otherwise the walk completes, then a failed
// request or disagreement refuses incomplete, then implied rows over every entry so far. Uses are of
// kind "discovery": runStepKind gives "discover", runDiscovery an executed discovery's step, slot,
// columns, inputs, reached Set and result, runDemandSlot its demand's slot position, and the
// sharedDiscovery accessors of ../shared.ts its visits, demands, misses and contributor links.
// runInstanceInstruction returns its rows with its step and a null read. runStepSlot, runStepColumn
// and runStepPosition refuse a discovery step with TypeError; runSequence and runEntry refuse the run.
// Work: discoveryDecisions; the step, width, operand rows and executed instruction; the traversal on
// demands.discover (seeds, visits, marks, enqueued, received, reserved, result rows, nodes and
// contributors, retained links) and the uses on demands.sequence (discoveryUses). Outside the
// counters: one frozen decision input per declared discover; per discovery the queue and mark set of
// reached Refs, one Position per demand while walking, the result union's arrays and one entry number
// per demand.
//
// Whole-and-parts (docs/alg2/3-63-inside.md). Each declared whole-and-parts discover asks a decision
// of the separate kind "parts" (same fields), so a policy granting only "discovery" does not grant
// the recursive disclosure of positions; a whole site keeps "discovery". Preflight reserves
// (1 + |roles|) × |S| uses per known seed when roles is nonempty (zero otherwise); a computed operand
// reserves that at the instruction. At each reached Ref two batches of the shared stepper: pointers
// at {ref} in S order, then, after reserving p × |roles| × |S| uses for the p distinct exposed
// positions, incoming at Ref(t) and at Occurrence(t, i) in increasing i, roles in typed order and
// S at each role. Local demands count both batches; runDiscovery gives the mode; runDemandSlot is
// unchanged (every block is S-aligned). The sharedParts accessors of ../shared.ts follow visits,
// targets (positions as bigint), exposing rows and both kinds of demand. Work: partsDecisions; on
// demands.discover also pointerRows, positions, positionComparisons and positionLinks. Outside the
// counters: per visit one map of positions and its groups; per discovery one visit per demand, one
// position per target and one target per pointers row.
//
// Work of corrections, besides the counts above: correctionDecisions; the rule meter `rules` for
// checking and binding (its own expression counts, so ordinary and rule occurrences stay apart);
// executed rule steps on demands.correct.rules; the traversal, judgments, reads and standing on
// demands.correct as in 3.45. Outside the counters: one frozen decision input per declared
// correction with three binding records sharing the frozen column lists; per correction the
// temporary arrays of its traversal and sealing as in 3.45; three port Values per executed
// correction; and the shared run's use and entry arrays.
//
// Observed runs (docs/alg2/4-1-observed-outputs.md, 10 §1, 12 §§1–2, 13 §1). runProgramObserved
// takes runProgramContext's inputs, an explicit level ("answer" or "candidates") and a separate
// candidate list (default empty). The list is snapshotted with the selection: at most 128 entries
// (ExecutionLimit before any entry is read), own Text entries only; then the level ("basis" and
// "replay" stop locally with Unimplemented, anything else throws TypeError). The execution
// decision also carries the level and the candidate list, both lists in caller order with any
// duplicate or unknown strings. After a positive execution decision and the other root faults,
// one static walk from the answer only marks each selected output's operand and every operand of
// each marked instruction (a call's argument producers included) and each relation parameter so
// named, once. A candidate that is unknown, repeated, selected, or whose export's operand is
// unmarked is invalid-binding at the root, before parameter and slot checks or store callbacks,
// at either level. A call's selected ports and a correction's three ports qualify with their
// instruction; an equal result, a shared argument or an identical instruction confers nothing.
// The root reuses these marks: the walk counts its marks and edges once, as before, plus
// parameterMarks. The run then proceeds unchanged; the designation and level never change
// marking, reservations, order, questions, assembly, charges or refusals.
//
// On success the local run is the usual one (its results are just the answers) and keeps the
// level, both selections in declaration order and, for each designated output, its checked
// operand and local value (runObserved, runCandidate); the execution decision stays in
// runDecision(run, 0). The sealed Observation of ./observation.ts exposes only the answer fields
// and, at Candidates, a separate record of the designated fields, each in root declaration
// order. A semantic refusal gives a sealed refusal with its reason and full site and no run.
// Exceptions and local stops give no observation. Work besides the context run's counts:
// designations read, parameterMarks and exposedFields. Outside the counters: one mark byte per
// root instruction and a temporary byte per parameter and output; per observation two frozen
// field lists and one label index per record, each bounded by the root outputs; per run one
// frozen list of designated ordinals and values, which
// are borrowed from the run, never copied.
//
// Batch access (docs/alg2/3-65-census.md). A slot is ["name", "indexed"] or ["name", "batch"], in
// declarations and in imported interfaces alike; the plan keeps each exact mode, programInterface and
// programImport report it, and a resolution compares it with the child's actual interface. At each
// call every mapping is checked after both slot names resolve and before the next mapping: an
// indexed caller slot supplying a batch child slot is invalid-program at that call, idle or not; a
// batch caller slot supplies either mode, and the child's own declaration governs from there on.
// A read or probe may use the all index only on a batch slot (the mode is checked at the index,
// before the key operand) and only on exactly Set({}), supplied or computed: no rows make no request
// and one empty record one demand per effective component. Every indexed operation stays available
// on a batch slot; all is never substituted for an indexed request. In binding, each root slot of
// mode batch needs the caller's explicit grant: after the execution decision, the root faults and
// the parameters, in declaration order, a root batch slot without it refuses invalid-binding at that
// slot before its slot decision, used or not. Only the root entries of ./root.ts, ./calls.ts,
// ./produce.ts, ./retain.ts, ./question.ts and ./reproduce.ts carry a batch Boolean; runProgram,
// runProgramSlots, runProgramContext and runProgramObserved have none and refuse every batch root
// slot there. The grant authorizes no flow by itself: every slot, key, probe, argument, correction
// and discovery decision, and every restriction, is checked as before down the call tree. A Basis
// calculation is conditional and asks for no grant.
//
// Authorized roots (docs/alg2/4-7-root.md). bindRoot of ./root.ts takes the caller's sealed
// Selection and runs the same preflight and binding walk as runProgramObserved, with any of the
// four requested levels; its execution decision also carries batch (the caller's Boolean) and
// publications (each selected [import path, Ref] in path order: bigint ordinals and lowercase hex).
// It stops once binding succeeds, before any reservation, route, operation or call entry, and
// builds the root item of 13 §1 from that snapshot. The entries here are unchanged.
//
// Authorized executions (docs/alg2/4-8-calls.md). runCalls of ./calls.ts runs the same preflight
// and one binding walk, its execution decision additionally carrying recordCalls: true; it emits
// the 4.7 root at the same point, before any route getter is read, then continues with the
// execution of runProgramObserved unchanged, reporting each demanded call to its recorder after
// the call's arguments are produced and charged and before the child's first instruction. A Basis
// or Replay request exposes the Candidates observation and runObserved reports "candidates"; the
// request stays in runDecision(run, 0), which there also keeps batch, publications and
// recordCalls. runProgramObserved still stops locally on "basis" and "replay".
//
// Probes (docs/alg2/3-64-ready.md). A program may declare ["probe", S, index, K] anywhere: the
// same exact arity, slot, index and key-schema checks as a read, idle or not, the all index on an
// indexed slot invalid-program. Its one port is the
// 3.22 report Set({component Text, disposition Text, key R, qualification Text}) at the exact key
// schema R, even on empty keys and for all four incoming forms. Probes count with reads, discoveries
// and corrections against the 16 declarations of a body and the 16 steps of a run. In a context run
// each declared probe asks a decision of kind "probe" with exactly the fields of a read's "key"
// decision (call path, ordinal, local slot, effective columns), even idle, on empty keys or in a
// skipped call; a denial refuses invalid-binding there with every call prefix before any data. The
// older entries ask nothing and keep the caller's premise (meter: probeDecisions). A run with a
// demanded probe uses the shared run of ../shared.ts (it has no Sequence): one step per probe in
// key then slot order, pins and coverage at first use, no answer, response lookup, union or
// implied-row pass; only columns of demanded strict operations are asked for their answer function,
// even for zero keys, so a probe-only column is never asked. A later strict use of a probed entry,
// in a read, a correction or a discovery, asks its answer once under the very pins of the probe;
// the report stays a report. runStepKind gives "probe"; runProbe gives a probe step's index, keys,
// slot, columns, names, Demands of probe entries, the report relation and each local demand's entry;
// runInstanceInstruction gives its report Set with its step and a null read; runStepSlot,
// runStepColumn, runStepPosition and runDemandSlot (kind "probe") address its demands i × c + j.
// runProbe, the probe demands of runDemandSlot and sharedEntry, and the new calculationProbe
// accessors reject negative zero as a position. Older general step and slot accessors continue
// to accept either spelling of zero, including on a probe step.
// Basis production and Replay retention decide strictness over all uses of each entry: the full pair
// for any strict use (a miss included), otherwise exactly the digest, or null for an unavailable
// report; the evaluation's strict flag follows the same rule.
//
// Basis production (docs/alg2/4-10-produce-basis.md). runBasis of ./produce.ts runs the same
// preflight, accepting only "basis" or "replay" at the level check, and one binding walk whose
// execution decision is 4.7's (no recordCalls); it emits the 4.7 root at the same point and
// continues with the execution of runProgramObserved unchanged, with no call recorder. A run
// without a correction also keeps, for each distinct entry, the DemandEntry of its first use, so
// that a Basis reads each entry's question, coverage and response by direct access.
//
// Misuse throws TypeError: a forged meter, plan, graph or run, a non-Uint8Array program or pin, a
// malformed table answer, clock, argument, selection or column array, holes, inherited entries and
// forged Values, a malformed table or union and duplicate column names. Bad inspection positions
// throw RangeError. Local limits throw ExecutionLimit with
// no result. Host exceptions from getters and callbacks propagate unchanged.

import type { Value } from "./value.ts";
import {
  checkProgramWith, PROGRAM_LIMITS, resolveProgramWith, runContextWith, runObservedWith, runProgramWith, runSlotsWith,
  type Assignment, type Clock, type Decision, type Restriction, type CheckProgramResult, type ObservedResult, type ProgramGraph, type ProgramPlan,
  type ResolveProgramResult, type RunProgramResult,
} from "./internal/program.ts";
import type { Column } from "./internal/acquire.ts";
import { ProgramWork } from "./internal/program-work.ts";

export { ProgramWork } from "./internal/program-work.ts";
export {
  PROGRAM_LIMITS, ProgramGraph, ProgramPlan, ProgramRun,
  programBytes, programPin, programInterface, programCounts, programImport, programImportCount, programInstruction, programOutput,
  graphPrograms, graphProgram, graphImport,
  runPlan, runGraph, runArgument, runSelection, runResults, runResult, runInstruction, runOperand, runSequence, runStepInstruction,
  runStepInstance, runInstances, runInstance, runInstanceAt, runChild, runCall, runArgumentItems, runInstanceInstruction, runInstanceOperand, runExistsOperand, runCorrelateOperand,
  runSlots, runSlot, runStepSlot, runStepColumn, runColumns, runEntries, runEntry,
  runDecisions, runDecision, runDeclaredInstances, runDeclared, runDeclaredChild, runDeclaredAt, runInstanceDeclared, runBinding,
  runComponent, runDerivation, runStepPosition, runRestrictions, runRestriction,
  runShared, runStepKind, runStepSlots, runDemandSlot, runCorrection, runDiscovery, runProbe, runObserved, runCandidate,
  type ObservedResult,
  type DemandSlotFields, type CorrectionRunFields, type CorrectFieldsView, type DiscoveryRunFields,
  type SlotFields, type Union, type Assignment, type Clock, type Retained, type Restriction, type Decision,
  type DeclaredFields, type BindingFields, type ComponentFields,
  type ProgramInterface, type ImportFields, type InstructionFields, type CallFieldsView, type RunResult, type InstructionRunFields,
  type CallRunFields, type InstanceFields,
  type CheckProgramResult, type ExpressionSpan, type OperandLink, type Operation, type ResolveProgramResult, type RunProgramResult,
  type Section, type Site,
} from "./internal/program.ts";

/** Checks one program item (see the module comment). */
export function checkProgram(bytes: Uint8Array, meter: ProgramWork = new ProgramWork()): CheckProgramResult {
  return checkProgramWith(bytes, meter, PROGRAM_LIMITS);
}

/**
 * Resolves a root pin against a supplied table and checks the closure (see the module comment).
 * `lookup` takes a fresh copy of a 32-octet pin and returns the candidate views held under it,
 * an empty array for none. It is called once per reached pin, before any binding or execution.
 */
export function resolveProgram(
  rootPin: Uint8Array,
  lookup: (pin: Uint8Array) => readonly Uint8Array[],
  meter: ProgramWork = new ProgramWork(),
): ResolveProgramResult {
  return resolveProgramWith(rootPin, lookup, meter, PROGRAM_LIMITS);
}

/**
 * Runs a checked plan or a resolved graph once with the older shorthand: the ordered columns of
 * the sole root slot (see the module comment). Every host input is checked before any route.
 */
export function runProgram(
  plan: ProgramPlan | ProgramGraph,
  args: readonly (readonly [name: string, value: Value])[],
  selection: readonly string[],
  at: bigint | null,
  columns: readonly Column[],
  meter: ProgramWork = new ProgramWork(),
): RunProgramResult {
  return runProgramWith(plan, args, selection, at, columns, meter, PROGRAM_LIMITS);
}

/**
 * Runs a checked plan or a resolved graph once with a table of columns and named root
 * assignments (see the module comment). Every host input is checked before any route.
 */
export function runProgramSlots(
  plan: ProgramPlan | ProgramGraph,
  args: readonly (readonly [name: string, value: Value])[],
  selection: readonly string[],
  at: bigint | null,
  table: readonly Column[],
  assignments: readonly Assignment[],
  meter: ProgramWork = new ProgramWork(),
): RunProgramResult {
  return runSlotsWith(plan, args, selection, at, table, assignments, meter, PROGRAM_LIMITS);
}

/**
 * Runs a checked plan or a resolved graph once in a supplied context (see the module comment):
 * the 3.42 table and named root assignments, with each column also declaring its generation,
 * profile and trust pair, one clock (null, a bigint or "missing"), call restrictions and a trusted
 * synchronous decision lookup. Every decision and binding is checked before any source route.
 */
export function runProgramContext(
  plan: ProgramPlan | ProgramGraph,
  args: readonly (readonly [name: string, value: Value])[],
  selection: readonly string[],
  clock: Clock,
  table: readonly ContextColumn[],
  assignments: readonly Assignment[],
  restrictions: readonly Restriction[],
  decide: (decision: Decision) => boolean | undefined,
  meter: ProgramWork = new ProgramWork(),
): RunProgramResult {
  return runContextWith(plan, args, selection, clock, table, assignments, restrictions, decide, meter, PROGRAM_LIMITS);
}

/**
 * Runs a checked plan or a resolved graph once in a supplied context and observes its root
 * outputs (docs/alg2/4-1-observed-outputs.md): the arguments of runProgramContext with a candidate
 * list and an explicit level, "answer" or "candidates". Returns the local run with a sealed
 * Observation, or a sealed semantic refusal (see the module comment and ./observation.ts).
 */
export function runProgramObserved(
  plan: ProgramPlan | ProgramGraph,
  args: readonly (readonly [name: string, value: Value])[],
  selection: readonly string[],
  level: "answer" | "candidates",
  clock: Clock,
  table: readonly ContextColumn[],
  assignments: readonly Assignment[],
  restrictions: readonly Restriction[],
  decide: (decision: Decision) => boolean | undefined,
  candidates: readonly string[] = [],
  meter: ProgramWork = new ProgramWork(),
): ObservedResult {
  return runObservedWith(plan, args, selection, candidates, level, clock, table, assignments, restrictions, decide, meter, PROGRAM_LIMITS);
}

/** One column of a context table: a 3.24 column with its generation, profile and trust pair. */
export interface ContextColumn extends Column {
  readonly generation: number;
  readonly profile: string;
  readonly trust: { readonly authority: Uint8Array; readonly choice: Uint8Array };
}

export function isProgramWork(x: unknown): x is ProgramWork {
  return ProgramWork.isProgramWork(x);
}
