// Slice 3.62 (docs/alg2/3-62-echoes.md): the Positions stream of §48 rebuilt from real links, on
// execution (runDiscovery, the shared run and the Basis links) and after transport (the calculation
// of the received Basis). Nothing here builds an expected value: compare with echoModel.

import assert from "node:assert/strict";
import { basisRequest } from "../src/basis.ts";
import {
  calculationDiscovery, calculationDiscoveryContributors, calculationDiscoveryUse, calculationDiscoveryVisit, calculationInstruction,
  type BasisCalculation,
} from "../src/calculation.ts";
import { runDiscovery, runInstanceInstruction, runShared, type ProgramRun } from "../src/program.ts";
import { linkPosition, type BasisLinks } from "../src/produce.ts";
import {
  sharedDemands, sharedDiscoveryContributors, sharedDiscoveryDemand, sharedDiscoveryVisit, sharedEntryFields, sharedStep,
} from "../src/shared.ts";
import { encodeValuePair, type OperationRun, type Value } from "../src/value.ts";
import { arrayItems } from "./retain-fixture.ts";
import { basisItem } from "./question-fixture.ts";
import { ar, clean, hex, tg } from "./hand.ts";
import { RT } from "./rows-fixture.ts";

export const enc = (v: Value) => hex(encodeValuePair(v).bytes);
export const payloadOf = (pair: string) => arrayItems(pair)[1]!;
/** The rows of a checked Set({ref Ref}) as Ref hex, in typed order. */
export const refRows = (v: Value) => arrayItems(payloadOf(enc(v))).map((r) => arrayItems(r)[0]!.slice(4));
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

/** §48's Positions on execution: instance `instance`'s discovery `found` and projection `distinct`. */
export function runPositions(run: ProgramRun, links: BasisLinks, basis: string | null, instance = 0, found = 0, distinct = 1): number[] {
  const d = runDiscovery(run, instance, found);
  assert.ok(d.executed);
  const shared = runShared(run);
  const st = sharedStep(shared, d.step);
  assert.ok(st.kind === "discover");
  const reached = refRows(st.reached);
  const out = [reached.length];
  for (let v = 0; v < st.visits; v += 1) out.push(reached.indexOf(hex(sharedDiscoveryVisit(shared, d.step, v))));
  const demands = sharedDemands(shared, d.step, "discovery");
  out.push(demands, st.rows);
  const item = basis === null ? null : basisItem(basis);
  const roles = arrayItems(payloadOf(enc(st.roles)));
  for (let k = 0; k < demands; k += 1) {
    const dm = sharedDiscoveryDemand(shared, d.step, k);
    const p = linkPosition(links, dm.entry);
    if (item !== null) {
      // The canonical position by name, index and key: S's component name, incoming, and
      // {role, target = Ref(visit)} from the typed role list and the visit's own Ref.
      const q = basisRequest(item, p);
      assert.equal(q.name, st.names[dm.component]);
      assert.equal(q.name, sharedEntryFields(shared, dm.entry).name);
      assert.equal(q.index, "incoming");
      const role = arrayItems(roles[dm.role]!)[0]!;
      assert.equal(enc(q.key), clean(ar(RT, ar(role, tg.ref(hex(sharedDiscoveryVisit(shared, d.step, dm.visit)))))));
    }
    out.push(p);
  }
  const project = runInstanceInstruction(run, instance, distinct);
  assert.ok(project.executed && project.operation !== null);
  const citing = citingOf(project.operation, st.rows);
  for (let u = 0; u < st.rows; u += 1) {
    const copies = sharedDiscoveryContributors(shared, d.step, u);
    out.push(citing[u]!, copies.length);
    for (const c of copies) out.push(c.demand, c.row);
  }
  return out;
}

/** §48's Positions after transport: discovery `index` of the calculation and its projection. */
export function calculationPositions(calc: BasisCalculation, index = 0, distinct = 1): number[] {
  const d = calculationDiscovery(calc, index);
  const reached = refRows(d.reached);
  const out = [reached.length];
  for (let v = 0; v < d.visits; v += 1) out.push(reached.indexOf(hex(calculationDiscoveryVisit(calc, index, v))));
  out.push(d.demands, d.rows);
  for (let k = 0; k < d.demands; k += 1) {
    const u = calculationDiscoveryUse(calc, d.first + k);
    assert.equal(u.demand, k);
    out.push(u.entry);
  }
  const project = calculationInstruction(calc, d.instance, distinct);
  assert.ok(project.executed && "run" in project && project.operation === "project");
  const citing = citingOf(project.run as OperationRun, d.rows);
  for (let u = 0; u < d.rows; u += 1) {
    const copies = calculationDiscoveryContributors(calc, index, u);
    out.push(citing[u]!, copies.length);
    for (const c of copies) out.push(c.use - d.first, c.row);
  }
  return out;
}
