import assert from "node:assert/strict";
import { demandAt } from "./helpers/strict.ts";
import { inspectReports, reportAt } from "./helpers/probe.ts";
import { linkEntry, linkPosition, type BasisCalculation, type BasisLinks } from "../src/replay.ts";

import { type ProgramRun } from "../src/program.ts";
import { sharedEntryFields } from "./helpers/shared.ts";
import { contributorsAt, inspectStrict, strictDemand } from "./helpers/strict.ts";
import { sharedDemands, sharedEntry, sharedUse, sharedUseCount, sharedUses } from "./helpers/shared.ts";
import { runInstanceInstruction, runProbe, runShared, runStepKind } from "./helpers/program-run.ts";

/** Instruction ordinals of one Census instance: the probe, the strict read and the project. */
export interface CensusOrdinals { readonly check: number; readonly fetch: number; readonly refs: number }
export const ORIGINAL: CensusOrdinals = { check: 0, fetch: 1, refs: 2 };

/** The §54 stream of one Census instance on execution, its uses in execution order across the run. */
export function runCensusPositions(run: ProgramRun, links: BasisLinks, instance = 0, k: CensusOrdinals = ORIGINAL): number[] {
  const shared = runShared(run);
  const check = runInstanceInstruction(run, instance, k.check);
  assert.ok(check.executed && check.step !== null);
  const probe = check.step;
  assert.equal(runStepKind(run, probe), "probe");
  const fetch = runInstanceInstruction(run, instance, k.fetch);
  const read = fetch.executed ? fetch.step! : -1;
  const pr = runProbe(run, probe);
  const rows = inspectReports(pr.reports).rows;
  const out = [rows];
  for (let u = 0; u < rows; u += 1) {
    const l = reportAt(pr.reports, u);
    out.push(l.demand);
    const e = sharedEntry(shared, probe, "probe", l.demand);
    assert.equal(pr.entries[l.demand], e);
    assert.equal(demandAt(pr.demands, l.demand).mode, "probe", "a probe use carries only request and coverage");
    assert.ok(sharedUses(shared, e).some((x) => x.step === probe && x.kind === "probe" && x.demand === l.demand));
  }
  for (let u = 0; u < sharedUseCount(shared); u += 1) {
    const x = sharedUse(shared, u);
    if (x.step !== probe && x.step !== read) continue;
    const t = linkPosition(links, x.entry);
    assert.equal(linkEntry(links, t), x.entry, "the table position leads back to the run entry");
    assert.ok(sharedUses(shared, x.entry).some((y) => y.step === x.step && y.kind === x.kind && y.demand === x.demand));
    out.push(t);
  }
  const refs = runInstanceInstruction(run, instance, k.refs);
  if (!refs.executed) {
    out.push(0);
    return out;
  }
  assert.ok(refs.operation !== null && fetch.executed && fetch.read !== null && read >= 0);
  const pl = refs.operation.links();
  assert.ok(pl.kind === "project");
  out.push(pl.contributors.length);
  const strictRead = fetch.read;
  const w = inspectStrict(strictRead).names.length;
  for (const group of pl.contributors) {
    assert.equal(group.length, 1, "one Header per Ref in these holdings");
    const producer = group[0]!;
    const cs = contributorsAt(strictRead, producer);
    out.push(producer, cs.length);
    for (const c of cs) {
      out.push(c.demand, c.row);
      // The copy's demand is a strict use whose entry holds that row.
      const e = sharedEntry(shared, read, "read", c.demand);
      assert.equal(sharedEntryFields(shared, e).demand.mode, "strict");
      assert.ok(strictDemand(strictRead, Math.floor(c.demand / w), c.demand % w).rows > c.row);
    }
  }
  assert.ok(sharedDemands(shared, read, "read") >= 0);
  return out;
}

/** The same stream from a calculation of the received Basis: probe p, read r and the project at refs. */
export function calcCensusPositions(calc: BasisCalculation, p = 0, r = 0, instance = 0, k: CensusOrdinals = ORIGINAL): number[] {
  const probe = calc.probes[p]!;
  const out = [probe.reports.length];
  for (let u = 0; u < probe.reports.length; u += 1) {
    const l = probe.reports[u]!;
    out.push(l.use - probe.first);
    const pu = calc.uses[l.use]!;
    assert.ok(pu.kind === "probe");
    assert.equal(pu.report, u);
    assert.ok(calc.entries[pu.entry]!.uses.includes(l.use));
  }
  const fetch = calc.instances[instance]!.instructions[k.fetch]!;
  const strict = fetch.executed ? calc.reads[r]! : null;
  const span = [[probe.first, probe.first + probe.uses], ...(strict === null ? [] : [[strict.first, strict.first + strict.uses]])];
  for (let u = 0; u < calc.uses.length; u += 1) {
    if (!span.some(([a, b]) => u >= a! && u < b!)) continue;
    const entry = calc.uses[u]!.entry;
    assert.ok(calc.entries[entry]!.uses.includes(u));
    out.push(entry);
  }
  const refs = calc.instances[instance]!.instructions[k.refs]!;
  if (!refs.executed) {
    out.push(0);
    return out;
  }
  if (refs.operation !== "project" || strict === null) assert.fail("expected project and strict read");
  const read = strict;
  const pl = refs.run.links();
  if (pl.kind !== "project") assert.fail("expected project links");
  out.push(pl.contributors.length);
  for (const group of pl.contributors) {
    assert.equal(group.length, 1);
    const producer = group[0]!;
    const cs = read.rows[producer]!.contributors;
    out.push(producer, cs.length);
    for (const c of cs) {
      assert.equal(calc.uses[c.use]!.kind, "read");
      out.push(c.use - read.first, c.row);
    }
  }
  return out;
}
