// Slice 3.63 (docs/alg2/3-63-inside.md): the Positions stream of §50 rebuilt from real links, on
// execution (runDiscovery, the shared run and the Basis links) and after transport (the calculation
// of the received Basis). Nothing here builds an expected value: compare with insideModel. Each hop
// is checked as it is read, not only the concatenation: every demand's index, target and key against
// its canonical table position, and every exposing row against the target it names.

import assert from "node:assert/strict";
import { basisRequest } from "../src/basis.ts";
import {
  calculationDiscovery, calculationDiscoveryContributors, calculationInstruction, calculationPartsExposed, calculationPartsTarget, calculationPartsUse,
  calculationPartsVisit, type BasisCalculation,
} from "../src/calculation.ts";
import { runDiscovery, runInstanceInstruction, runShared, type ProgramRun } from "../src/program.ts";
import { linkPosition, type BasisLinks } from "../src/produce.ts";
import {
  sharedDiscoveryContributors, sharedEntryFields, sharedPartsDemand, sharedPartsExposed, sharedPartsTarget, sharedPartsVisit, sharedStep,
} from "../src/shared.ts";
import type { OperationRun } from "../src/value.ts";
import { arrayItems } from "./retain-fixture.ts";
import { basisItem } from "./question-fixture.ts";
import { ar, clean, hex, tg } from "./hand.ts";
import { REF_KEY_T, refKey } from "./hand.ts";
import { enc, payloadOf, refRows } from "./echoes-paths.ts";
import { RT } from "./inside-fixture.ts";

/** citing position of each found row, from the project operation's own contributor links. */
function citingOf(distinct: OperationRun, rows: number): number[] {
  const links = distinct.links();
  assert.ok(links.kind === "project");
  const out = new Array<number>(rows).fill(-1);
  links.contributors.forEach((ks, q) => {
    for (const k of ks) {
      assert.equal(out[k], -1, "each found row projects once");
      out[k] = q;
    }
  });
  assert.ok(out.every((q) => q >= 0));
  return out;
}
/** The tagged target of a visit's Ref and an optional position. */
const targetOf = (ref: string, at: bigint | null) => (at === null ? tg.ref(ref) : tg.occ(ref, at));
const small = (z: bigint) => {
  assert.ok(z >= 0n && z < 256n, "one octet per authored position");
  return Number(z);
};

/** §50's Positions on execution: instance `instance`'s discovery `found` and projection `distinct`. */
export function runPartsPositions(run: ProgramRun, links: BasisLinks, basis: string | null, instance = 0, found = 0, distinct = 1): number[] {
  const d = runDiscovery(run, instance, found);
  assert.ok(d.executed);
  assert.equal(d.mode, "whole-and-parts");
  const shared = runShared(run);
  const st = sharedStep(shared, d.step);
  assert.ok(st.kind === "discover" && st.mode === "whole-and-parts");
  const reached = refRows(st.reached);
  const out = [reached.length];
  const visitRefs: string[] = [];
  for (let v = 0; v < st.visits; v += 1) {
    const ref = hex(sharedPartsVisit(shared, d.step, v).ref);
    visitRefs.push(ref);
    out.push(reached.indexOf(ref));
  }
  // Part 2: each visit's exposed positions, each with its exposing (pointers demand, local row).
  for (let v = 0; v < st.visits; v += 1) {
    const vf = sharedPartsVisit(shared, d.step, v);
    out.push(vf.targets - 1);
    assert.equal(sharedPartsTarget(shared, d.step, v, 0).position, null, "target 0 is the whole Ref");
    for (let t = 1; t < vf.targets; t += 1) {
      const x = sharedPartsTarget(shared, d.step, v, t);
      assert.ok(x.position !== null);
      out.push(small(x.position), x.contributors.length);
      for (const c of x.contributors) {
        // The exposing row: a pointers demand of this visit; that row names exactly this target.
        const dm = sharedPartsDemand(shared, d.step, c.demand);
        assert.deepEqual([dm.index, dm.visit], ["pointers", v]);
        assert.equal(sharedPartsExposed(shared, d.step, c.demand, c.row).target, t);
        const e = sharedEntryFields(shared, dm.entry);
        assert.ok(e.demand.mode === "strict");
        out.push(c.demand, c.row);
      }
    }
  }
  // Part 3: demands and citations, then each demand's canonical table position.
  out.push(st.demands, st.rows);
  const item = basis === null ? null : basisItem(basis);
  const roles = arrayItems(payloadOf(enc(st.roles)));
  for (let k = 0; k < st.demands; k += 1) {
    const dm = sharedPartsDemand(shared, d.step, k);
    const p = linkPosition(links, dm.entry);
    if (item !== null) {
      const q = basisRequest(item, p);
      assert.equal(q.name, st.names[dm.component]);
      assert.equal(q.name, sharedEntryFields(shared, dm.entry).name);
      assert.equal(q.index, dm.index);
      const ref = visitRefs[dm.visit]!;
      if (dm.index === "pointers") {
        assert.equal(enc(q.key), clean(ar(REF_KEY_T, refKey(ref))));
      } else {
        const role = arrayItems(roles[dm.role!]!)[0]!;
        assert.equal(enc(q.key), clean(ar(RT, ar(role, targetOf(ref, dm.position)))));
      }
    }
    out.push(p);
  }
  // Part 4: each citation's citing position and its incoming contributors.
  const project = runInstanceInstruction(run, instance, distinct);
  assert.ok(project.executed && project.operation !== null);
  const citing = citingOf(project.operation, st.rows);
  for (let u = 0; u < st.rows; u += 1) {
    const copies = sharedDiscoveryContributors(shared, d.step, u);
    out.push(citing[u]!, copies.length);
    for (const c of copies) {
      assert.equal(sharedPartsDemand(shared, d.step, c.demand).index, "incoming");
      out.push(c.demand, c.row);
    }
  }
  return out;
}

/** §50's Positions after transport: discovery `index` of the calculation and its projection. */
export function calculationPartsPositions(calc: BasisCalculation, index = 0, distinct = 1, basis: string | null = null): number[] {
  const d = calculationDiscovery(calc, index);
  assert.equal(d.mode, "whole-and-parts");
  const reached = refRows(d.reached);
  const out = [reached.length];
  const visitRefs: string[] = [];
  for (let v = 0; v < d.visits; v += 1) {
    const ref = hex(calculationPartsVisit(calc, index, v).ref);
    visitRefs.push(ref);
    out.push(reached.indexOf(ref));
  }
  for (let v = 0; v < d.visits; v += 1) {
    const vf = calculationPartsVisit(calc, index, v);
    out.push(vf.targets - 1);
    for (let t = 1; t < vf.targets; t += 1) {
      const x = calculationPartsTarget(calc, index, v, t);
      assert.ok(x.position !== null);
      out.push(small(x.position), x.contributors.length);
      for (const c of x.contributors) {
        const u = calculationPartsUse(calc, c.use);
        assert.deepEqual([u.index, u.visit], ["pointers", v]);
        assert.equal(calculationPartsExposed(calc, c.use, c.row).target, t);
        out.push(c.use - d.first, c.row);
      }
    }
  }
  out.push(d.demands, d.rows);
  const item = basis === null ? null : basisItem(basis);
  const roles = arrayItems(payloadOf(enc(d.roles)));
  for (let k = 0; k < d.demands; k += 1) {
    const u = calculationPartsUse(calc, d.first + k);
    assert.equal(u.demand, k);
    if (item !== null) {
      const q = basisRequest(item, u.entry);
      assert.equal(q.index, u.index);
      const ref = visitRefs[u.visit]!;
      if (u.index === "pointers") assert.equal(enc(q.key), clean(ar(REF_KEY_T, refKey(ref))));
      else assert.equal(enc(q.key), clean(ar(RT, ar(arrayItems(roles[u.role!]!)[0]!, targetOf(ref, u.position)))));
    }
    out.push(u.entry);
  }
  const project = calculationInstruction(calc, d.instance, distinct);
  assert.ok(project.executed && "run" in project && project.operation === "project");
  const citing = citingOf(project.run as OperationRun, d.rows);
  for (let u = 0; u < d.rows; u += 1) {
    const copies = calculationDiscoveryContributors(calc, index, u);
    out.push(citing[u]!, copies.length);
    for (const c of copies) {
      assert.equal(calculationPartsUse(calc, c.use).index, "incoming");
      out.push(c.use - d.first, c.row);
    }
  }
  return out;
}
