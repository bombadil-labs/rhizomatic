// The Positions stream of replay §52 from actual links, on execution and on a Basis calculation
// (docs/alg2/3-64-ready.md, evidence 1). Each number is read from a link of the witness and then
// followed back the other way: a report to its demand and that demand's report, a use to its entry
// and the entry's uses, a found row to its contributor and the contributor's response row. Nothing
// here derives an expectation; the tests compare these streams with the hand model.

import assert from "node:assert/strict";
import { demandAt } from "../src/demands.ts";
import { inspectReports, reportAt } from "../src/probe.ts";
import { linkEntry, linkPosition, type BasisLinks } from "../src/produce.ts";
import { runProbe, runShared, runStepKind, runInstanceInstruction, type ProgramRun } from "../src/program.ts";
import { sharedDemands, sharedEntry, sharedEntryFields, sharedUse, sharedUseCount, sharedUses } from "../src/shared.ts";
import { contributorsAt, inspectStrict, strictDemand, type StrictRead } from "../src/strict.ts";
import {
  calculationContributors, calculationEntryUses, calculationProbe, calculationProbeReport, calculationProbeUse, calculationProbes, calculationRead,
  calculationReads, calculationUse, calculationUseKind, calculationUses, type BasisCalculation,
} from "../src/calculation.ts";
import { inspectCoverage } from "../src/coverage.ts";

/** The steps of one Ready instance: its probe step and its strict step (−1 when fetch is idle). */
function readySteps(run: ProgramRun, instance: number): { probe: number; read: number } {
  const check = runInstanceInstruction(run, instance, 0);
  const fetch = runInstanceInstruction(run, instance, 3);
  assert.ok(check.executed && check.step !== null);
  return { probe: check.step, read: fetch.executed ? fetch.step! : -1 };
}

/**
 * The §52 stream of one Ready instance on execution. Uses are taken in execution order across the
 * whole run when `uses` is null, or only the given run use numbers (Split's per-call view).
 */
export function runPositions(run: ProgramRun, links: BasisLinks, instance = 0): number[] {
  const shared = runShared(run);
  const { probe, read } = readySteps(run, instance);
  assert.equal(runStepKind(run, probe), "probe");
  const pr = runProbe(run, probe);
  const rows = inspectReports(pr.reports).rows;
  const out = [rows];
  const demandsOfReports: number[] = [];
  for (let u = 0; u < rows; u += 1) {
    const l = reportAt(pr.reports, u);
    demandsOfReports.push(l.demand);
    out.push(l.demand);
    // Back the other way: the demand's entry is the same as the probe step's entry at that demand.
    const e = sharedEntry(shared, probe, "probe", l.demand);
    assert.equal(pr.entries[l.demand], e);
    const d = demandAt(pr.demands, l.demand);
    assert.equal(d.mode, "probe", "a probe use carries only request and coverage");
    assert.ok(sharedUses(shared, e).some((x) => x.step === probe && x.kind === "probe" && x.demand === l.demand));
  }
  assert.deepEqual([...demandsOfReports].sort((x, y) => x - y), demandsOfReports.map((_, i) => i), "each demand gives exactly one report");
  let strictRead: StrictRead | null = null;
  const strictCount = read < 0 ? 0 : sharedDemands(shared, read, "read");
  out.push(strictCount);
  if (read >= 0) {
    const f = runInstanceInstruction(run, instance, 3);
    assert.ok(f.executed && f.read !== null);
    strictRead = f.read;
  }
  // Every use of this instance's two steps, in execution order: table positions through the links.
  for (let u = 0; u < sharedUseCount(shared); u += 1) {
    const x = sharedUse(shared, u);
    if (x.step !== probe && x.step !== read) continue;
    const t = linkPosition(links, x.entry);
    assert.equal(linkEntry(links, t), x.entry, "the table position leads back to the run entry");
    assert.ok(sharedUses(shared, x.entry).some((y) => y.step === x.step && y.kind === x.kind && y.demand === x.demand));
    out.push(t);
  }
  const found = strictRead === null ? 0 : inspectStrict(strictRead).rows;
  out.push(found);
  for (let r = 0; r < found; r += 1) {
    const cs = contributorsAt(strictRead!, r);
    assert.equal(cs.length, 1, "one contributor in these holdings");
    const c = cs[0]!;
    out.push(c.demand, c.row);
    // The contributor's demand is a strict use whose entry holds that row.
    const e = sharedEntry(shared, read, "read", c.demand);
    const fields = sharedEntryFields(shared, e);
    assert.equal(fields.demand.mode, "strict");
    const w = inspectStrict(strictRead!).names.length;
    assert.ok(strictDemand(strictRead!, Math.floor(c.demand / w), c.demand % w).rows > c.row);
  }
  return out;
}

/** The same stream from a calculation of the received Basis: probe p and read r of the calculation. */
export function calculationPositions(calc: BasisCalculation, p = 0, r = 0): number[] {
  const probe = calculationProbe(calc, p);
  const out = [probe.reports];
  for (let u = 0; u < probe.reports; u += 1) {
    const l = calculationProbeReport(calc, p, u);
    out.push(l.use - probe.first);
    // Back the other way: the use names this report, and its entry lists the use.
    const pu = calculationProbeUse(calc, l.use);
    assert.equal(pu.report, u);
    assert.ok(calculationEntryUses(calc, pu.entry).includes(l.use));
  }
  const strict = r < calculationReads(calc) ? calculationRead(calc, r) : null;
  out.push(strict === null ? 0 : strict.uses);
  const firstStrict = strict === null ? -1 : strict.first;
  const span = [[probe.first, probe.first + probe.uses], ...(strict === null ? [] : [[strict.first, strict.first + strict.uses]])];
  for (let u = 0; u < calculationUses(calc); u += 1) {
    if (!span.some(([a, b]) => u >= a! && u < b!)) continue;
    const kind = calculationUseKind(calc, u);
    const entry = kind === "probe" ? calculationProbeUse(calc, u).entry : calculationUse(calc, u).entry;
    assert.ok(calculationEntryUses(calc, entry).includes(u));
    out.push(entry);
  }
  out.push(strict === null ? 0 : strict.rows);
  for (let row = 0; strict !== null && row < strict.rows; row += 1) {
    const cs = calculationContributors(calc, r, row);
    assert.equal(cs.length, 1);
    out.push(cs[0]!.use - firstStrict, cs[0]!.row);
    assert.equal(calculationUseKind(calc, cs[0]!.use), "read");
  }
  return out;
}

/** The disposition, qualification and commitment of each probe report on execution, in result order. */
export function runReportEvidence(run: ProgramRun, instance = 0): { disposition: string; qualification: number; digest: string | null; issuers: number }[] {
  const { probe } = readySteps(run, instance);
  const pr = runProbe(run, probe);
  const rows = inspectReports(pr.reports).rows;
  const out = [];
  for (let u = 0; u < rows; u += 1) {
    const d = demandAt(pr.demands, reportAt(pr.reports, u).demand);
    const c = inspectCoverage(d.coverage);
    out.push({ disposition: c.disposition, qualification: c.qualification, digest: c.digest === null ? null : Buffer.from(c.digest).toString("hex"), issuers: c.issuers.length });
  }
  return out;
}
export { calculationProbes };
