// Slice 4.31 (docs/alg2/4-31-bindings.md), evidence 3 and the traces of 4: from Relay's early and late
// and from Window's limited n back to the rows that support them, on a run and on the calculation of
// a Basis after its bytes travel. Every position is written down from the program texts of
// invocations §14 and program bytes §§10–11 first.
//
// Derivation, for the Rust export:
//   Relay 2121  early (output 3) and late (output 2) both name the call's keep. The call is
//               instruction 1; keep is Filter's instruction 0, whose row 0 is row 0 of its argument,
//               which is Relay's instruction 0, whose row 0 is row 1 of r: the true row. The false row
//               is refused by Relay's own filter and never reaches Filter.
//   paths       the publication is chosen at import path [0] (Relay has one import, ordinal 0). The
//               restriction and the child are at instruction path [1] (the call is ordinal 1).
//   Relay 1200  neither output demands instruction 1. The restriction still binds C, so the
//               invocation and the revisions keep it, and the Basis has nothing to say about it.
//   Window n    limited ← ask.viaChanges ← Parent back.again ← Compare v at check, instruction 2 of
//               [2,1], row 0 ← demand 0 ← D n (table 3), or M n (table 5) without the last
//               restriction. The key n came through ids from h row 0 at [2,1], from D n at 2/1/0.
//   derivations check at [2,1]: position 0 of maps at [2], then 1 of catalog. look at [2,1] and check at
//               [2,0]: position 0 of changes, then 1 of catalog. In maps position 0 is M; the last
//               restriction is what makes it D. In changes it is D already.
//   uses        flat positions: 0–3, 4–5, 6–7, 8–9, 10 over the five reads. D b is used at 6 and 8, D n
//               at 7, 9 and 10 with the restriction, M n at 3, 5 and 10 without it.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisPublication, basisPublications, basisRequest, basisRestriction, basisRestrictions } from "../src/basis.ts";
import {
  calculationContributors, calculationEntryUses, calculationField, calculationInputs, calculationInstruction, calculationRead, calculationReads, calculationUse,
  calculationUses, type BasisCalculation,
} from "../src/calculation.ts";
import { inputsBasis, inputsComponent, inputsEntry, inputsGraph, inputsInstance, inputsInstances, inputsMember, inputsPublication, inputsSlot } from "../src/inputs.ts";
import { invocationPublication, invocationRestriction, invocationRestrictions } from "../src/invocation.ts";
import { linkEntry, linkPosition, type BasisLinks } from "../src/produce.ts";
import {
  graphProgram, programPin, runBinding, runCall, runCandidate, runComponent, runDeclared, runDeclaredAt, runDerivation, runEntries, runEntry, runInstance, runInstanceAt,
  runInstanceInstruction, runInstances, runRestriction, runRestrictions, runResults, type ProgramRun,
} from "../src/program.ts";
import { contributorsAt } from "../src/strict.ts";
import type { OperationRun, Value } from "../src/value.ts";
import { calculated } from "./calculation-fixture.ts";
import { rootItem } from "./question-fixture.ts";
import { decidedByBasis } from "./reach-paths.ts";
import { arrayItems } from "./retain-fixture.ts";
import { enc, entriesOf, graphOf, lazyValue, missesOf, sitesOf, WINDOW_GRAPH } from "./restrictions-helpers.ts";
import { FILTER, FILTER_PIN, K_FILTER_REF, RELAY } from "./root-fixture.ts";
import { HEADERS_BN, HEADERS_N } from "./slots-fixture.ts";
import {
  basisOf, claimBy, FALSE_PAYLOAD, hex, LEVELS, relayInputs, relayItems, rootOf, runAt, SCOPES, SELECTIONS, sha, TRUE_PAYLOAD, verifyRelay, windowInputs,
  WINDOW_TABLE, withBasis, type RelayRow, type Scope, type Selection,
} from "./bindings-fixture.ts";

/** The payload of one row or of a relation, from its standalone encoding. */
const payload = (v: Value) => arrayItems(enc(v))[4]!;
const rows = (v: Value) => arrayItems(payload(v));
const relay = (x: Partial<RelayRow> = {}): RelayRow => ({ digits: "2121", level: "replay", published: true, parent: 0, b: "11", context: "empty", ...x });
const RELAY_GRAPH = lazyValue(() => graphOf(RELAY, [FILTER]));

// ---------------------------------------------------------------------------------------------
// §59: Relay

/** What Relay's call and the two filters did, on a run or in a calculation. */
interface RelayPath {
  readonly name: string;
  readonly early: Value;
  readonly late: Value;
  readonly outer: OperationRun;
  readonly argument: Value;
  readonly keep: Value;
  readonly inner: OperationRun;
  readonly path: readonly number[];
  readonly parent: number;
  readonly component: string;
}
function relayRunPath(run: ProgramRun): RelayPath {
  const f = runInstanceInstruction(run, 0, 0);
  const c = runCall(run, 0, 1);
  assert.ok(f.executed && f.operation !== null && c.executed);
  const inner = runInstanceInstruction(run, c.child, 0);
  assert.ok(inner.executed && inner.operation !== null);
  assert.deepEqual([runInstances(run), c.child, c.ports.map((p) => p.label)], [2, 1, ["keep"]]);
  const declared = runDeclaredAt(run, [1]);
  assert.equal(runDeclared(run, declared).executed, c.child);
  const bound = runBinding(run, declared, 0);
  const early = runResults(run).find((r) => r.label === "early")!;
  // Candidates keep declaration order: zulu, then late.
  const late = runCandidate(run, 1);
  assert.deepEqual([early.output, late.label], [3, "late"]);
  return {
    name: "run", early: early.value, late: late.value, outer: f.operation, argument: c.arguments[0]!, keep: c.ports[0]!.value, inner: inner.operation,
    path: runInstance(run, c.child).path, parent: bound.parents![0]!, component: bound.names[0]!,
  };
}
function relayCalculationPath(c: BasisCalculation): RelayPath {
  const inputs = calculationInputs(c);
  const f = calculationInstruction(c, 0, 0);
  const k = calculationInstruction(c, 0, 1);
  assert.ok(f.executed && f.operation === "where" && k.executed && k.operation === "call");
  const inner = calculationInstruction(c, k.child, 0);
  assert.ok(inner.executed && inner.operation === "where");
  assert.deepEqual([inputsInstances(inputs), k.child, k.ports.length], [2, 1, 1]);
  const m = inputsMember(inputs, k.child, 0, 0);
  return {
    // Records sort by Text: alpha, early and late, zulu.
    name: "calculation", early: calculationField(c, "outputs", 1), late: calculationField(c, "candidates", 0), outer: f.run, argument: k.arguments[0]!, keep: k.ports[0]!,
    inner: inner.run, path: inputsInstance(inputs, k.child).path, parent: m.parent, component: inputsComponent(inputs, m.component).name,
  };
}
function checkRelayPath(p: RelayPath, parent: 0 | 1, what: string) {
  const name = `${what} ${p.name}`;
  // Both outputs are the one call result.
  assert.equal(p.early, p.keep, name);
  assert.equal(p.late, p.keep, name);
  assert.deepEqual(rows(p.keep), [TRUE_PAYLOAD], name);
  // Filter's row 0 from its argument's row 0.
  assert.equal(p.inner.result, p.keep, name);
  assert.equal(p.inner.input, p.argument, name);
  assert.deepEqual(p.inner.links(), { kind: "where", decisions: [true], kept: [0] }, name);
  assert.equal(payload(p.inner.inputRow(0)), TRUE_PAYLOAD, name);
  // The argument's row 0 from r's row 1. r's row 0 is the false row, refused here.
  assert.equal(p.outer.result, p.argument, name);
  assert.deepEqual(p.outer.links(), { kind: "where", decisions: [false, true], kept: [1] }, name);
  assert.deepEqual([payload(p.outer.inputRow(0)), payload(p.outer.inputRow(1)), payload(p.outer.resultRow(0))], [FALSE_PAYLOAD, TRUE_PAYLOAD, TRUE_PAYLOAD], name);
  assert.deepEqual([p.path, p.parent, p.component], [[1], parent, "C"], name);
}

describe("§59: what entering Filter keeps", () => {
  test("2121: early and late lead through one call to r's true row, with the parent position kept at equal revisions", () => {
    for (const published of [true, false]) {
      for (const b of ["11", "12"] as const) {
        for (const parent of [0, 1] as const) {
          const row = relay({ published, b, parent });
          const what = `${published} ${b} ${parent}`;
          const r = runAt(relayInputs(row));
          checkRelayPath(relayRunPath(r.run!), parent, what);
          const c = runComponent(r.run!, runDeclaredAt(r.run!, [1]), 0, 0);
          assert.deepEqual([c.name, c.parent, c.narrowed, hex(c.revision)], ["C", parent, true, parent === 0 ? "11" : b], what);
          checkRelayPath(relayCalculationPath(calculated(basisOf(r), RELAY_GRAPH())), parent, what);
        }
      }
    }
    // At equal revisions the two reports differ in the parent position, in the root and in the Basis.
    const [x, y] = [relayItems(relay()), relayItems(relay({ parent: 1 }))];
    assert.deepEqual([x.answer === y.answer, x.invocation === y.invocation, x.basis === y.basis], [true, false, false]);
  });

  test("1200: no child is entered; the invocation keeps the restriction and the Basis of either parent leaves it out", () => {
    for (const published of [true, false]) {
      const bases = ([0, 1] as const).map((parent) => {
        const row = relay({ digits: "1200", published, parent, b: "12" });
        const run = runAt(relayInputs(row));
        const declared = runDeclaredAt(run.run!, [1]);
        assert.deepEqual([runInstances(run.run!), runInstanceInstruction(run.run!, 0, 0).executed, runCall(run.run!, 0, 1).executed], [1, false, false]);
        assert.deepEqual([runDeclared(run.run!, declared).executed, runRestrictions(run.run!), runBinding(run.run!, declared, 0).parents], [null, 1, [parent]]);
        const calc = calculated(basisOf(run), RELAY_GRAPH());
        assert.deepEqual([inputsInstances(calculationInputs(calc)), calculationInstruction(calc, 0, 1).executed, calculationReads(calc)], [1, false, 0]);
        const root = rootItem(rootOf(run)!);
        assert.equal(invocationRestrictions(root), 1);
        assert.equal(invocationRestriction(root, 0).retained[0]!.parent, BigInt(parent));
        assert.equal(basisRestrictions(run.basis!), 0);
        return basisOf(run);
      });
      assert.equal(bases[0], bases[1]);
    }
  });

  test("the publication is at import path [0] and the restriction at instruction path [1], under both selections", () => {
    for (const digits of ["1200", "2121"] as const) {
      const row = relay({ digits });
      const run = runAt(relayInputs(row));
      const root = rootItem(rootOf(run)!);
      // Import 0 names Filter even if no instance of Filter was needed.
      const inputs = calculationInputs(calculated(basisOf(run), RELAY_GRAPH()));
      assert.equal(hex(programPin(graphProgram(inputsGraph(inputs), inputsPublication(inputs, 0)))), FILTER_PIN, digits);
      const [rp, bp] = [invocationPublication(root, 0), basisPublication(run.basis!, 0)];
      for (const p of [rp, bp]) assert.deepEqual([p.importPath, hex(p.ref)], [[0n], K_FILTER_REF], digits);
      assert.deepEqual([invocationRestriction(root, 0).callPath, runRestriction(run.run!, 0).path], [[1n], [1]], digits);
      if (digits === "2121") assert.deepEqual([basisRestrictions(run.basis!), basisRestriction(run.basis!, 0).callPath], [1, [1n]]);
      else assert.equal(basisRestrictions(run.basis!), 0);
    }
  });
});

describe("§59: a substituted Basis", () => {
  // Each edit starts from the report through A with K's publication, revision 11 and the empty context.
  const EDITS = [
    ["2121 with the Basis through B", relay(), relay({ parent: 1 })],
    ["2121 with the Basis without K's publication", relay(), relay({ published: false })],
    ["1200 with the Basis without K's publication", relay({ digits: "1200" }), relay({ digits: "1200", published: false })],
  ] as const;
  for (const [name, mine, theirs] of EDITS) {
    test(`${name}: it calculates, and verification repeats the run and stops at comparison two, at every level`, () => {
      const digests = new Set<string>();
      for (const level of LEVELS) {
        const x = relayItems({ ...mine, level });
        const received = relayItems({ ...theirs, level }).basis;
        const calc = calculated(received, RELAY_GRAPH());
        const inputs = calculationInputs(calc);
        const item = inputsBasis(inputs);
        // The calculation follows what this Basis states: B's position, or no publication.
        assert.equal(basisPublications(item), theirs.published ? 1 : 0);
        if (!theirs.published) assert.throws(() => inputsPublication(inputs, 0), RangeError);
        if (mine.digits === "2121") checkRelayPath(relayCalculationPath(calc), theirs.parent, name);
        else assert.equal(inputsInstances(calculationInputs(calc)), 1);
        const claim = withBasis(x, received);
        digests.add(sha(claim.replay)).add(sha(x.replay));
        const v = verifyRelay(claim, relayInputs({ ...mine, level }));
        assert.equal(v.r.ok, false, level);
        const m = v.meter;
        assert.deepEqual([m.question.root.matches, m.question.revisionComparisons, m.listings, m.executions, m.assemblies, v.log], [1, 7, 1, 1, 3, []], level);
        decidedByBasis(m, x.evaluation, x.basis, received);
        const good = verifyRelay(claimBy(x), relayInputs({ ...mine, level }));
        assert.deepEqual([good.r.ok, good.meter.comparisons, good.meter.executions], [true, 3, 1], level);
      }
      assert.equal(digests.size, 8, "each edit has its own expected digest");
    });
  }
});

// ---------------------------------------------------------------------------------------------
// §60: Window

/** The five reads by hand: site, instance path, slot, table entries of its uses, and the uses that missed. */
interface Read { readonly site: string; readonly uses: readonly number[]; readonly misses: readonly number[]; readonly value: string }
const READS: Record<Selection, Record<Scope, readonly Read[]>> = (() => {
  const first: Read = { site: "0", uses: [0, 4, 1, 5], misses: [0, 2], value: HEADERS_BN };
  const middle: Read[] = [
    { site: "2/0/0", uses: [4, 5], misses: [], value: HEADERS_BN },
    { site: "2/0/2", uses: [2, 3], misses: [0], value: HEADERS_N },
    { site: "2/1/0", uses: [2, 3], misses: [0], value: HEADERS_N },
  ];
  const last = (e: number): Read => ({ site: "2/1/2", uses: [e], misses: [], value: HEADERS_N });
  const alone: Read[] = [{ ...first, uses: [0, 2, 1, 3] }];
  return { both: { all: [first, ...middle, last(3)], without: [first, ...middle, last(5)] }, original: { all: alone, without: alone } };
})();
/** Use positions of each table entry, by hand: the inverse of the table of §60. */
const INVERSE: Record<Selection, Record<Scope, readonly (readonly number[])[]>> = {
  both: { all: [[0], [2], [6, 8], [7, 9, 10], [1, 4], [3, 5]], without: [[0], [2], [6, 8], [7, 9], [1, 4], [3, 5, 10]] },
  original: { all: [[0], [2], [1], [3]], without: [[0], [2], [1], [3]] },
};
/** First-use numbers of program bytes §11 by table position: A b, A n, D b, D n, M b, M n. */
const NUMBER: Record<Selection, readonly number[]> = { both: [0, 2, 4, 5, 1, 3], original: [0, 2, 1, 3] };

/** One derivation: each hop's instance path, slot, immediate position and component there. */
type Hop = readonly [path: string, slot: number, position: number, component: string];
const CATALOG: Hop = ["", 2, 1, "M"];
const DERIVATIONS: Record<Scope, { readonly check: readonly Hop[]; readonly look: readonly Hop[]; readonly out: readonly Hop[] }> = (() => {
  const viaChanges = (path: string, slot: number): Hop[] => [[path, slot, 0, "D"], ["2", 3, 0, "D"], CATALOG];
  const common = { look: viaChanges("2/1", 0), out: viaChanges("2/0", 1) };
  return {
    all: { ...common, check: [["2/1", 1, 0, "D"], ["2", 2, 0, "M"], CATALOG] },
    without: { ...common, check: [["2/1", 1, 0, "M"], ["2", 2, 0, "M"], CATALOG] },
  };
})();
function runHops(run: ProgramRun, path: readonly number[], slot: number): Hop[] {
  const hops = runDerivation(run, runDeclaredAt(run, path), slot, 0);
  // Each binding and component on the way names the next hop's position: its immediate parent, never the root's.
  hops.forEach(([d, j, i], k) => {
    const next = hops[k + 1]?.[2] ?? null;
    assert.deepEqual([runBinding(run, d, j).parents?.[i] ?? null, runComponent(run, d, j, i).parent], [next, next], `${path} hop ${k}`);
  });
  return hops.map(([d, j, i]) => [runDeclared(run, d).path.join("/"), j, i, runBinding(run, d, j).names[i]!]);
}
function calculationHops(c: BasisCalculation, path: readonly number[], slot: number): Hop[] {
  const inputs = calculationInputs(c);
  let x = calculationInstanceAt(c, path);
  const out: Hop[] = [];
  for (let j = slot, p = 0; ;) {
    const m = inputsMember(inputs, x, j, p);
    out.push([inputsInstance(inputs, x).path.join("/"), j, p, inputsComponent(inputs, m.component).name]);
    if (m.parent < 0) return out;
    j = inputsSlot(inputs, x, j).caller;
    p = m.parent;
    x = inputsInstance(inputs, x).parent;
  }
}

/** Limited's n from Window's port to the last read, on either path: the value at each hop and the read that made it. */
interface Limited {
  readonly name: string;
  readonly values: readonly Value[];
  readonly paths: readonly (readonly number[])[];
  /** The table entry and response row behind row 0 of the last read, and of h at [2,1], which gave the key. */
  readonly support: readonly [entry: number, row: number];
  readonly key: readonly [entry: number, row: number];
}
function limitedRun(run: ProgramRun, links: BasisLinks): Limited {
  const ask = runCall(run, 0, 2);
  assert.ok(ask.executed);
  const back = runCall(run, ask.child, 1);
  assert.ok(back.executed);
  const [h, v] = [runInstanceInstruction(run, back.child, 0), runInstanceInstruction(run, back.child, 2)];
  assert.ok(h.executed && v.executed);
  assert.deepEqual([ask.ports.map((p) => p.label), back.ports.map((p) => p.label)], [["viaMaps", "viaChanges", "allChanges"], ["seen", "again"]]);
  assert.deepEqual([h.step, v.step], [3, 4]);
  const from = (x: typeof h, demand: number) => {
    assert.ok(x.executed);
    const cs = contributorsAt(x.read!, 0);
    assert.deepEqual(cs.map((c) => c.demand), [demand]);
    return [linkPosition(links, entriesOf(run)[x.step!]![cs[0]!.demand]!), cs[0]!.row] as const;
  };
  return {
    name: "run", values: [runResults(run)[1]!.value, ask.ports[1]!.value, back.ports[1]!.value, v.value],
    paths: [runInstance(run, ask.child).path, runInstance(run, back.child).path], support: from(v, 0), key: from(h, 1),
  };
}
function limitedCalculation(c: BasisCalculation): Limited {
  const ask = calculationInstruction(c, 0, 2);
  assert.ok(ask.executed && ask.operation === "call");
  const back = calculationInstruction(c, ask.child, 1);
  assert.ok(back.executed && back.operation === "call");
  const [h, v] = [calculationInstruction(c, back.child, 0), calculationInstruction(c, back.child, 2)];
  assert.ok(h.executed && h.operation === "read" && v.executed && v.operation === "read");
  // With all restrictions, both contributors name D n. Only use 10 supports the last read.
  assert.deepEqual([h.read, v.read], [3, 4]);
  const from = (read: number, use: number) => {
    const cs = calculationContributors(c, read, 0);
    assert.deepEqual(cs.map((x) => x.use), [use]);
    return [calculationUse(c, cs[0]!.use).entry, cs[0]!.row] as const;
  };
  const inputs = calculationInputs(c);
  return {
    // The outputs record sorts limited before original.
    name: "calculation", values: [calculationField(c, "outputs", 0), ask.ports[1]!, back.ports[1]!, v.value],
    paths: [inputsInstance(inputs, ask.child).path, inputsInstance(inputs, back.child).path], support: from(v.read, 10), key: from(h.read, 9),
  };
}

describe("§60: which read uses the narrower scope", () => {
  for (const scope of SCOPES) {
    const last = scope === "all" ? 3 : 5;
    test(`${scope}: limited's n through Parent and the second Compare to the last read and ${scope === "all" ? "D" : "M"}'s row for n`, () => {
      const row = { selection: "both", scope, level: "replay" } as const;
      const r = runAt(windowInputs(row));
      const c = calculated(basisOf(r), WINDOW_GRAPH());
      const n = arrayItems(arrayItems(HEADERS_N)[4]!)[0]!;
      for (const p of [limitedRun(r.run!, r.links!), limitedCalculation(c)]) {
        // One value passes unchanged from the last read out to Window, and its only row is n.
        for (const v of p.values) {
          assert.equal(v, p.values[0], p.name);
          assert.deepEqual(rows(v), [n], p.name);
        }
        assert.deepEqual(p.paths, [[2], [2, 1]], p.name);
        assert.deepEqual([p.support, p.key], [[last, 0], [3, 0]], p.name);
      }
      for (const e of [last, 3]) {
        const q = basisRequest(inputsBasis(calculationInputs(c)), e);
        assert.ok(q.response.form === "rows");
        assert.deepEqual([q.name, rows(q.response.rows)], [WINDOW_TABLE.both[e]!.name, [n]]);
      }
    });

    test(`${scope}: D derives through changes at two sites; check at [2,1] derives through maps`, () => {
      const r = runAt(windowInputs({ selection: "both", scope, level: "replay" }));
      const c = calculated(basisOf(r), WINDOW_GRAPH());
      const want = DERIVATIONS[scope];
      for (const [path, slot, hops] of [[[2, 1], 1, want.check], [[2, 1], 0, want.look], [[2, 0], 1, want.out]] as const) {
        assert.deepEqual(runHops(r.run!, path, slot), hops, `run ${path}`);
        assert.deepEqual(calculationHops(c, path, slot), hops, `calculation ${path}`);
      }
      const run = r.run!;
      const at = runDeclaredAt(run, [2, 1]);
      assert.deepEqual([runBinding(run, at, 1).restriction, runComponent(run, at, 1, 0).narrowed, runComponent(run, at, 1, 0).parent], [scope === "all" ? 2 : null, scope === "all", 0]);
      assert.equal(inputsSlot(calculationInputs(c), calculationInstanceAt(c, [2, 1]), 1).restriction, scope === "all" ? 2 : -1);
      // catalog is A at 0 and M at 1. Position 0 names A only in the root slot.
      assert.deepEqual([runBinding(run, 0, 2).names, runBinding(run, runDeclaredAt(run, [2]), 2).parents], [["A", "M"], [1]]);
    });
  }

  test("every use of every read, empty answers included, and the uses of every entry, on the run and the calculation", () => {
    for (const selection of SELECTIONS) {
      for (const scope of SCOPES) {
        const what = `${selection} ${scope}`;
        const reads = READS[selection][scope];
        const r = runAt(windowInputs({ selection, scope, level: "replay" }));
        const run = r.run!;
        const links = r.links!;
        // The run numbers entries by first use (program bytes §11); links give the table position.
        assert.deepEqual(sitesOf(run), reads.map((x) => x.site), what);
        const number = NUMBER[selection];
        assert.deepEqual(entriesOf(run), reads.map((x) => x.uses.map((p) => number[p]!)), what);
        assert.deepEqual(missesOf(run), reads.map((x) => x.misses), what);
        assert.equal(runEntries(run), number.length, what);
        number.forEach((e, p) => assert.deepEqual([linkEntry(links, p), linkPosition(links, e), runEntry(run, e).name], [e, p, WINDOW_TABLE[selection][p]!.name], what));
        const flat = reads.flatMap((x, step) => x.uses.map((p, demand) => ({ step, demand, p, miss: x.misses.includes(demand) })));
        const inverse = INVERSE[selection][scope];
        number.forEach((e, p) => assert.deepEqual(runEntry(run, e).uses, inverse[p]!.map((u) => [flat[u]!.step, flat[u]!.demand]), what));

        const c = calculated(basisOf(r), WINDOW_GRAPH());
        const inputs = calculationInputs(c);
        assert.deepEqual([calculationReads(c), calculationUses(c)], [reads.length, flat.length], what);
        reads.forEach((x, k) => {
          const read = calculationRead(c, k);
          assert.equal([...inputsInstance(inputs, read.instance).path, read.instruction].join("/"), x.site, what);
          assert.equal(enc(read.value), x.value, `${what} ${x.site}`);
        });
        flat.forEach((u, i) => {
          const f = calculationUse(c, i);
          assert.equal(f.component, inputsEntry(inputs, u.p), `${what} component at use ${i}`);
          assert.equal(inputsComponent(inputs, f.component).name, WINDOW_TABLE[selection][u.p]!.name, `${what} source at use ${i}`);
          assert.deepEqual([f.read, f.key * calculationRead(c, f.read).width + f.member, f.entry, f.rows], [u.step, u.demand, u.p, u.miss ? 0 : 1], `${what} use ${i}`);
        });
        inverse.forEach((us, p) => assert.deepEqual(calculationEntryUses(c, p), us, `${what} entry ${p}`));
      }
    }
  });

  test("original alone: one instance and one read; D stays bound under both scopes and answers nothing", () => {
    for (const scope of SCOPES) {
      const r = runAt(windowInputs({ selection: "original", scope, level: "replay" }));
      const run = r.run!;
      const c = calculated(basisOf(r), WINDOW_GRAPH());
      assert.deepEqual([runInstances(run), runCall(run, 0, 2).executed, runRestrictions(run)], [1, false, scope === "all" ? 3 : 2]);
      for (const path of [[2], [2, 0], [2, 1]]) assert.equal(runDeclared(run, runDeclaredAt(run, path)).executed, null);
      assert.throws(() => runInstanceAt(run, [2]), RangeError);
      // The unused call's scope is still decided, position by position.
      assert.deepEqual([runHops(run, [2, 1], 1), runHops(run, [2, 1], 0)], [DERIVATIONS[scope].check, DERIVATIONS[scope].look]);
      assert.deepEqual([inputsInstances(calculationInputs(c)), basisRestrictions(r.basis!), calculationInstruction(c, 0, 2).executed], [1, 0, false]);
      assert.deepEqual(Array.from({ length: runEntries(run) }, (_, e) => runEntry(run, e).name), ["A", "M", "A", "M"]);
    }
  });
});
function calculationInstanceAt(c: BasisCalculation, path: readonly number[]): number {
  const inputs = calculationInputs(c);
  return Array.from({ length: inputsInstances(inputs) }, (_, i) => i).find((i) => inputsInstance(inputs, i).path.join("/") === path.join("/"))!;
}
