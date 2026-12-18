// Slice 4.17 (docs/alg2/4-17-retain-replay.md), evidence 2: vectors/alg2/replay.md §10 over Relay
// and the four digits of invocations §15, and the revision list's other rules. Every expected
// root is built by the hand encoder of ./invocation-fixture.ts and checked against the published
// §14 row before any run; every expected evaluation by the encoder of ./replay-fixture.ts from the
// column coordinates the test supplies.
//
// Why keep C's revision when Relay never calls Filter? C is a bound name: the root's changed list
// narrows the parent at position 0 or 1 to C whether or not the call runs, so binding gives C a
// revision and the evaluation commits to it. At 1200 the call is idle; advancing all three
// revisions to 12 changes the evaluation and leaves both the invocation and the Basis fixed.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, test } from "node:test";
import { basisBytes } from "../src/basis.ts";
import { rootBindingBytes, rootBindingSelection } from "../src/root.ts";
import { replayItemBytes } from "../src/replay.ts";
import { replayRecordEvaluation, replayRecordReplay, replayRecordRoot } from "../src/retain.ts";
import { graphProgram, graphPrograms, programBytes } from "../src/program.ts";
import { publicationBytes, selectionGraph, selectionLinks, selectionPath, selectionPublication } from "../src/publication.ts";
import { ar, bs, hex, sha, tx, unhex } from "./hand.ts";
import { choiceOf, col, FILTER, FILTER_PIN, K_FILTER, K_FILTER_REF, RELAY, RELAY_LABELS, RELAY_PIN, selectionOf } from "./root-fixture.ts";
import { R_ARG, rootHex, type Component, type RootSpec } from "./invocation-fixture.ts";
import { pairValue } from "./root-fixture.ts";
import { evaluationHex, replayHex, type EvaluationSpec } from "./replay-fixture.ts";
import { checkRecord, EMPTY_RECORD, retain, valueOf, type RetainInputs } from "./retain-fixture.ts";

const site = (r: { ok: boolean; reason?: string; site?: unknown }) => (r.ok ? "ok" : `${r.reason} ${JSON.stringify(r.site)}`);

// ---------------------------------------------------------------------------------------------
// By hand: the reviewed context, Relay's root and the §10 rows

/** The single field reviewed of replay §3: type [15,[3,0]], payload (text/plain "verified publication authorship", true). */
const declaration = (text: string) => Buffer.from(text, "ascii").toString("hex");
const reviewed = (text = "verified publication authorship") =>
  ar(ar("0e", ar(ar(tx("reviewed"), ar("0f", ar("03", "00"))))), ar(ar(ar(tx("text/plain"), bs(declaration(text))), "f5")));
const Z = (b: boolean) => `8200${b ? "f5" : "f4"}`;
const TRUST = ["54", "07"] as const;
const comp = (name: string, boundary: string): Component => [name, "53", boundary, [], TRUST];

/** Relay's root by hand for one assignment of the four digits, batch, z and the parent of C. */
function relayRoot(digits: readonly number[], batch: boolean, z: boolean, parent: 0 | 1): string {
  const spec: RootSpec = {
    pin: RELAY_PIN, publications: [[[0], K_FILTER_REF]], args: [Z(z), R_ARG],
    outputs: digits.flatMap((d, k) => (d === 1 ? [k] : [])), candidates: digits.flatMap((d, k) => (d === 2 ? [k] : [])),
    level: "replay", at: 0, batch, slots: [[comp("A", "01"), comp("B", "02")]],
    restrictions: [[[1], 0, [[parent, "C", "03", [[1, -1, false]]]]]],
  };
  return rootHex(spec);
}
const relaySpec = (root: string, revision: string, context: string): EvaluationSpec => ({
  invocation: sha(root), revisions: [["A", revision], ["B", revision], ["C", revision]], context, requests: [], authentications: [],
});

const TEN = {
  root: [184, "60ea568ce34beb0e213ee2aeceb337e0434b9237c49e2e60a1840272802897f7"],
  basis: [194, "9968e5ddc5148e2b1eda97bb42399c6cf26434eba2aee939915317848cc44a4e"],
  rows: [
    ["11", false, 91, "51bbd88eb284a627ca4ae1308116181ddd8185c1fb617bad60c44854fe1645fb", "e33b7219b2400e186601a8793bafc7d45eb35d6240a014cadb1d94fc13508621"],
    ["11", true, 153, "3bbc45c902e06c9b14f67e8b435e9763e6a7f4697dadc5c181c439ac89ee0849", "25dc863efd8072af7c3037a53f06d01b71e309e74e8a1e1e82f8dabfec11eb92"],
    ["12", false, 91, "e5df69c3612854e36b332d15c953c1f2a484ea3a0340ce13ac185971ef2ef87e", "74e855e6f57a11638725293e9be54e84bec1c2afed471f58554c1c69e94bc6b0"],
    ["12", true, 153, "809e528865bd3f17f651e0e2d7bbd5fc0f2b372dbc706e6f8c09e9db79bb253c", "f87ce8043ccd5835edb00fb9445a2754bfad55ed1235285d57d2d5ab30b24d4c"],
  ],
  grid: {
    invocation: [400, 295680, "5d95fa672d57a1b3fe1ddbee535425302f2a40c3f933ec0e5505e3550f6074ac"],
    basis: [95, 356352, "56c5b9742cf8fe3b46d230a90e00ac328cdbe32a2cd1cc0399473c8f56e3a5d0"],
    evaluation: [1600, 195200, "8b2c5dfec873df532a4961044a168439584e49b6187d83254fd252df6acdfb4d"],
    replay: [1600, 156800, "aa840cfde977279f756d8d909acbfb113a5cf050dc7f133318b27d7a41fcf003"],
  },
} as const;

/** A metadata column whose routes must never be called: Relay and Filter make no request. */
const quiet = (spec: Parameters<typeof col>[0]) => {
  const never = () => {
    throw new Error(`a route of ${spec.name} was called`);
  };
  return { ...col(spec), pins: never, lookup: never, answer: never };
};
const RELAY_SEL = () => selectionOf(RELAY, [FILTER], [choiceOf([0n], K_FILTER, FILTER_PIN, K_FILTER_REF)]);
function relayInputs(digits: readonly number[], batch: boolean, z: boolean, parent: 0 | 1, revision: string, context: string, o: {
  readonly extra?: boolean; readonly choice?: string;
} = {}): RetainInputs {
  return {
    selection: RELAY_SEL,
    args: () => [["z", pairValue(Z(z))], ["r", pairValue(R_ARG)]],
    answers: digits.flatMap((d, k) => (d === 1 ? [RELAY_LABELS[k]!] : [])),
    candidates: digits.flatMap((d, k) => (d === 2 ? [RELAY_LABELS[k]!] : [])),
    batch, clock: 0n,
    table: () => [
      quiet({ name: "A", source: "53", revision, boundary: "01", choice: o.choice ?? "07" }),
      quiet({ name: "B", source: "53", revision, boundary: "02", choice: o.choice ?? "07" }),
      quiet({ name: "C", source: "53", revision, boundary: "03", cutoffs: [[1, -1n, false]], choice: o.choice ?? "07" }),
      // An unbound column: in the table, in no slot and no narrowing.
      ...(o.extra === true ? [quiet({ name: "D", source: "53", revision: "99", boundary: "04", choice: o.choice ?? "07" })] : []),
    ],
    assignments: [["s", [0, [1, 0]]]], restrictions: [[[1], 0, [[parent, 2]]]],
    context: () => valueOf(context),
  };
}

describe("§10: what changes when Relay reads nothing?", () => {
  test("by hand: the reviewed context, Relay's first root row and the four evaluations at 1200", () => {
    assert.equal(sha(RELAY), RELAY_PIN);
    const root = relayRoot([1, 2, 0, 0], false, false, 0);
    assert.deepEqual([unhex(root).length, sha(root)], TEN.root);
    for (const [revision, rev, octets, ev, rp] of TEN.rows) {
      const h = evaluationHex(relaySpec(root, revision, rev ? reviewed() : EMPTY_RECORD));
      assert.deepEqual([unhex(h).length, sha(h), sha(replayHex(sha(h), TEN.basis[1]))], [octets, ev, rp]);
    }
  });

  test("the four rows at 1200: the selected publication and whole closure; A, B, C in order; the call is idle", () => {
    const root = relayRoot([1, 2, 0, 0], false, false, 0);
    const evaluations = new Set<string>();
    for (const [revision, rev, , ev, rp] of TEN.rows) {
      const context = rev ? reviewed() : EMPTY_RECORD;
      const p = retain(relayInputs([1, 2, 0, 0], false, false, 0, revision, context));
      const rec = checkRecord(p, { evaluation: evaluationHex(relaySpec(root, revision, context)), basis: TEN.basis, invocation: root });
      assert.equal(sha(hex(replayItemBytes(replayRecordReplay(rec)))), rp);
      assert.equal(sha(hex(replayItemBytes(replayRecordEvaluation(rec)))), ev);
      evaluations.add(ev);
      // The record reaches the selected publication by K at [0] and both standalone programs, though Filter never runs.
      const sel = rootBindingSelection(replayRecordRoot(rec));
      assert.equal(selectionLinks(sel), 1);
      assert.deepEqual(selectionPath(sel, 0), [0n]);
      assert.equal(hex(publicationBytes(selectionPublication(sel, 0))), hex(K_FILTER));
      const g = selectionGraph(sel);
      const programs = Array.from({ length: graphPrograms(g) }, (_, i) => hex(programBytes(graphProgram(g, i))));
      assert.deepEqual(programs.slice().sort(), [RELAY, FILTER].sort());
      // Three bound names, no entry and no proof; the unused argument z travels in the root.
      assert.deepEqual([p.meter.names, p.meter.entries, p.meter.appearances, p.meter.columns], [3, 0, 0, 3]);
    }
    assert.equal(evaluations.size, 4);
  });

  test("the whole grid: 2,080 attempts, 480 refusals at the root, 1,600 successes and the four published concatenations", () => {
    const assignments: number[][] = [];
    for (let n = 0; n < 81; n += 1) {
      const d = [Math.floor(n / 27) % 3, Math.floor(n / 9) % 3, Math.floor(n / 3) % 3, n % 3];
      if (d.includes(1)) assignments.push(d);
    }
    const refuses = (d: readonly number[]) => [2, 3].some((k) => d[k] === 2) && ![2, 3].some((k) => d[k] === 1);
    const idle = (d: readonly number[]) => ![2, 3].some((k) => d[k] === 1);
    const hashes = { invocation: createHash("sha256"), basis: createHash("sha256"), evaluation: createHash("sha256"), replay: createHash("sha256") };
    const octets = { invocation: 0, basis: 0, evaluation: 0, replay: 0 };
    const distinct = { invocation: new Set<string>(), basis: new Set<string>(), evaluation: new Set<string>(), replay: new Set<string>() };
    const roots = new Map<string, number>();
    let refusals = 0;
    let successes = 0;
    let idleSuccesses = 0;
    for (const d of assignments) for (const batch of [false, true]) for (const z of [false, true]) for (const parent of [0, 1] as const) {
      for (const revision of ["11", "12"]) for (const context of [EMPTY_RECORD, reviewed()]) {
        const p = retain(relayInputs(d, batch, z, parent, revision, context));
        if (refuses(d)) {
          assert.equal(site(p.r.outcome as never), "invalid-binding []");
          assert.deepEqual([p.r.basis, p.r.record, p.meter.assemblies], [null, null, 0]);
          refusals += 1;
          continue;
        }
        successes += 1;
        if (idle(d)) idleSuccesses += 1;
        const root = relayRoot(d, batch, z, parent);
        const rec = checkRecord(p, { evaluation: evaluationHex(relaySpec(root, revision, context)), invocation: root });
        const items = {
          invocation: hex(rootBindingBytes(replayRecordRoot(rec))), basis: hex(basisBytes(p.r.basis!)),
          evaluation: hex(replayItemBytes(replayRecordEvaluation(rec))), replay: hex(replayItemBytes(replayRecordReplay(rec))),
        };
        roots.set(items.invocation, (roots.get(items.invocation) ?? 0) + 1);
        for (const k of ["invocation", "basis", "evaluation", "replay"] as const) {
          hashes[k].update(unhex(items[k]));
          octets[k] += items[k].length / 2;
          distinct[k].add(items[k]);
        }
      }
    }
    assert.deepEqual([refusals, successes, idleSuccesses], [480, 1600, 160]);
    assert.ok([...roots.values()].every((n) => n === 4), "each successful invocation occurs four times");
    for (const k of ["invocation", "basis", "evaluation", "replay"] as const) {
      assert.deepEqual([distinct[k].size, octets[k], hashes[k].digest("hex")], TEN.grid[k], k);
    }
  });

  test("changing C's parent changes the invocation; advancing the revisions or adding the premise leaves it; all three keep the Basis", () => {
    const run = (parent: 0 | 1, revision: string, context: string) => {
      const p = retain(relayInputs([1, 2, 1, 0], false, false, parent, revision, context));
      const rec = p.r.record!;
      return { root: hex(rootBindingBytes(replayRecordRoot(rec))), basis: hex(basisBytes(p.r.basis!)), ev: hex(replayItemBytes(replayRecordEvaluation(rec))) };
    };
    const base = run(0, "11", EMPTY_RECORD);
    const parent = run(1, "11", EMPTY_RECORD);
    const advanced = run(0, "12", EMPTY_RECORD);
    const premise = run(0, "11", reviewed());
    assert.notEqual(parent.root, base.root);
    assert.deepEqual([advanced.root, premise.root], [base.root, base.root]);
    assert.notEqual(advanced.ev, base.ev);
    assert.notEqual(premise.ev, base.ev);
    // With the call running, the Basis keeps the restriction and therefore the parent; revisions and context leave it.
    assert.deepEqual([advanced.basis, premise.basis], [base.basis, base.basis]);
    assert.notEqual(parent.basis, base.basis);
  });

  test("a declaration-only change of the premise changes the evaluation and nothing else", () => {
    const a = retain(relayInputs([1, 2, 0, 0], false, false, 0, "11", reviewed()));
    const b = retain(relayInputs([1, 2, 0, 0], false, false, 0, "11", reviewed("checked external grant")));
    const root = relayRoot([1, 2, 0, 0], false, false, 0);
    checkRecord(b, { evaluation: evaluationHex(relaySpec(root, "11", reviewed("checked external grant"))), basis: TEN.basis, invocation: root });
    assert.notEqual(hex(replayItemBytes(replayRecordEvaluation(a.r.record!))), hex(replayItemBytes(replayRecordEvaluation(b.r.record!))));
    assert.equal(hex(basisBytes(a.r.basis!)), hex(basisBytes(b.r.basis!)));
  });

  test("an unbound column adds no revision; a different trust choice changes the invocation, not the revision list", () => {
    const root = relayRoot([1, 2, 0, 0], false, false, 0);
    const extra = retain(relayInputs([1, 2, 0, 0], false, false, 0, "11", EMPTY_RECORD, { extra: true }));
    checkRecord(extra, { evaluation: evaluationHex(relaySpec(root, "11", EMPTY_RECORD)), basis: TEN.basis, invocation: root });
    const trust = retain(relayInputs([1, 2, 0, 0], false, false, 0, "11", EMPTY_RECORD, { choice: "08" }));
    const rec = trust.r.record!;
    const changed = hex(rootBindingBytes(replayRecordRoot(rec)));
    assert.notEqual(changed, root);
    checkRecord(trust, { evaluation: evaluationHex(relaySpec(changed, "11", EMPTY_RECORD)), basis: TEN.basis });
  });
});

// ---------------------------------------------------------------------------------------------
// Window: D derived twice, with and without the call

import { COMPARE, PARENT, WINDOW, tableOf as fiveTable, five } from "./restrictions-fixture.ts";
import { ARGS as WINDOW_ARGS, BIND as WINDOW_BIND, RESTRICT } from "./restrictions-helpers.ts";
import { evaluationRevision, evaluationRevisions } from "../src/replay.ts";
import { expectedSpec, type Use } from "./retain-fixture.ts";
import type { Call } from "./policy-fixture.ts";
import type { Restriction } from "../src/program.ts";

/** Each q asked of a store with stipulated K/J evidence: the roster it lists and the proofs it holds. */
function storeUses(log: readonly unknown[], stores: Readonly<Record<string, { pins: Map<string, () => unknown>; held: Map<string, () => unknown> }>>): Use[] {
  type Held = { bodies: Uint8Array[]; proofs: Uint8Array[] };
  return (log as Call[]).filter((c) => c.kind === "pins").map((c) => {
    const s = stores[c.route]!;
    const roster = s.pins.get(c.arg)!() as { issuer: Uint8Array; pin: { observer: Uint8Array; observation: Uint8Array } }[];
    const proofs: string[] = [];
    for (const r of roster) {
      const ref = hex(r.pin.observation);
      const o = s.held.get(ref)!() as Held;
      proofs.push(...o.proofs.map(hex));
      for (const [k, f] of s.held) if (k !== ref && hex(o.bodies[0]!).includes(k)) proofs.push(...(f() as Held).proofs.map(hex));
    }
    return { name: c.route, q: c.arg, authorities: roster.map((r) => [hex(r.issuer), hex(r.pin.observer), hex(r.pin.observation)] as const), proofs };
  });
}

const WINDOW_ROOTS = {
  both: [255, "2d239c16d44b3b844edd22fc5e6170cd7428f4e5b06d8e87fd850541b8ff7f14"],
  original: [254, "2902d3636af3dccd2195c840342cd425f78301305494b17cea47f3469b98b02b"],
} as const;
const WINDOW_REVISIONS = [["A", "01"], ["D", "02"], ["E", "01"], ["M", "02"], ["R", "01"]] as const;

describe("Window: D's two derivations give one name with or without the call", () => {
  test("both outputs and original alone, restrictions in both orders: the revision list A, D, E, M, R; each evaluation by hand", () => {
    for (const [k, answers] of [["both", ["original", "limited"]], ["original", ["original"]]] as const) {
      for (const rs of [RESTRICT, RESTRICT.slice().reverse()] as Restriction[][]) {
        const f = five();
        const p = retain({
          selection: () => selectionOf(WINDOW, [PARENT, COMPARE]), args: WINDOW_ARGS, answers, table: (log) => fiveTable(f, log as Call[]),
          assignments: WINDOW_BIND, restrictions: rs,
        });
        const spec = expectedSpec({ invocation: WINDOW_ROOTS[k][1], revisions: WINDOW_REVISIONS, uses: storeUses(p.log, f as never) });
        const rec = checkRecord(p, { evaluation: evaluationHex(spec) });
        const root = rootBindingBytes(replayRecordRoot(rec));
        assert.deepEqual([root.length, sha(hex(root))], WINDOW_ROOTS[k]);
        const ev = replayRecordEvaluation(rec);
        assert.deepEqual(Array.from({ length: evaluationRevisions(ev) }, (_, i) => evaluationRevision(ev, i).name), ["A", "D", "E", "M", "R"]);
        // Slots R, E, (A, M) and two narrowings to D: five appearances, four root members, five names.
        assert.deepEqual([p.meter.columns, p.meter.names], [6, 5]);
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Names: z and aa, the empty name, a proper prefix, U+E000 and U+10000

import { author, COVERAGE, J, K, OBSERVATION, observation, receipt, wrap, A as A_BODY } from "./hand.ts";
import { column, pinOf, store } from "./policy-fixture.ts";
import { declared } from "./threshold-fixture.ts";
import { Q_ARG } from "./basis-fixture.ts";
import { R_PROGRAM } from "./produce-fixture.ts";
import { C_BODY, C_REF, H_PAIR, O_BODY, O_REF, Q, TWO_SPEC, X, Y } from "./replay-fixture.ts";
import { standalone } from "./basis-fixture.ts";
import { handRoot, type ColumnLike } from "./retain-fixture.ts";

describe("names: UTF-8 order with a proper prefix first, every name its own entry", () => {
  test("z, aa, the empty name, a, U+10000 and U+E000 over one union at L's coordinates", () => {
    const names = ["z", "aa", "", "a", "\u{10000}", "\u{E000}"];
    const H = standalone(H_PAIR);
    const table = (log: unknown[]) => names.map((name) => {
      const s = store();
      s.pins.set(Q, () => [pinOf(K, J, O_REF)]);
      s.held.set(O_REF, () => ({ bodies: [O_BODY], proofs: [unhex(Y)] }));
      s.held.set(C_REF, () => ({ bodies: [C_BODY], proofs: [unhex(X)] }));
      s.answers.set(Q, () => ({ response: unhex(H), candidates: [A_BODY] }));
      return declared(column(name, { source: "53", revision: "01", boundary: "50" }, s, log as Call[]));
    });
    const columns = table([]) as unknown as ColumnLike[];
    const root = handRoot({ program: R_PROGRAM, args: [pairValue(Q_ARG)], outputs: [0], candidates: [], at: null, columns, slots: [names.map((_, i) => i)] });
    // By hand: unsigned UTF-8 order puts U+E000 (ee 80 80) before U+10000 (f0 90 80 80); UTF-16 would not.
    const order = ["", "a", "aa", "z", "\u{E000}", "\u{10000}"];
    const spec: EvaluationSpec = {
      invocation: sha(root), revisions: order.map((n) => [n, "01"] as const), context: EMPTY_RECORD,
      requests: order.map((name) => ({ ...TWO_SPEC.requests[0]!, name })), authentications: [Y, X],
    };
    const p = retain({ selection: () => selectionOf(R_PROGRAM, []), args: () => [["r", pairValue(Q_ARG)]], answers: ["o"], table, assignments: [["s", names.map((_, i) => i)]] });
    checkRecord(p, { evaluation: evaluationHex(spec), invocation: root });
    // Six entries with byte-equal q and revisions under distinct names; twelve appearances, two proofs.
    assert.deepEqual([p.meter.names, p.meter.entries, p.meter.appearances, p.meter.proofs], [6, 6, 12, 2]);
    void [author, COVERAGE, OBSERVATION, observation, receipt, wrap];
  });
});
