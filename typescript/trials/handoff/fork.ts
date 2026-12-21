// Fork One to Two offline: the 4.23 rehearsal (docs/alg2/4-23-fork-two.md). See ./README.md.
//
//   node typescript/trials/handoff/fork.ts --run-two [--with-start | --without-archive-observation]
//
// Status 0: One verified, Two completed under its own grant, the comparison at Withdraw was checked
// against T's expectations, and so were both Start comparisons when --with-start asked for them.
// Status 1: at least one of these could not be established. Status 2: a usage error, a missing
// fixture or a local stop; no semantic conclusion.
//
// Intake happens once. One's check and Two's run share the admitted index and T's observation
// table, and nothing else: each has its own premises, decisions and outcome. A comparison is
// printed only when One verified and Two has a portable outcome.

import { closeSync, openSync, readSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { projectBasis } from "../../src/basis.ts";
import { decodeResult, type PortableResult, resultDigest, resultLength } from "../../src/result.ts";
import { invocationPin } from "../../src/invocation.ts";
import { type Choices, KEY_J, KEY_K, T, TWO, type TwoChoices } from "./choices.ts";
import {
  admit, checkAdmitted, CheckWork, type Context, fieldOf, hexOf, interruption, type Intake, LIMITS, type Options, type Report, sameBytes, sha256,
} from "./check.ts";
import { CompareWork, type Compared, compareRules, expectedOf, Results, sideOf } from "./compare.ts";
import type { Explanation, InstructionResult } from "./explain.ts";
import { FIXTURES as ONE_FIXTURES } from "./one.ts";
import { ARCHIVE_OBSERVATION, type Prepared, withhold } from "./prepare.ts";
import { type TwoOutcome, TwoWork, runTwo } from "./two.ts";

/** The five fixtures of 4.22 and the two standalone inputs of the fork, by their paths from the repository root. */
export const FIXTURES = Object.freeze({
  ...ONE_FIXTURES,
  two: "vectors/alg2/handoff/two.cbor",
  start: "vectors/alg2/handoff/start.cbor",
});
export type ForkFixture = keyof typeof FIXTURES;

export interface ForkIo {
  /** Reads at most `limit` octets of a fixture; a longer file is reported by returning limit octets. */
  readonly read: (fixture: ForkFixture, limit: number) => Uint8Array;
  readonly out: (line: string) => void;
  readonly err: (line: string) => void;
}

const OPTIONS = ["--run-two", "--with-start", "--without-archive-observation"] as const;
const USAGE = "usage: node typescript/trials/handoff/fork.ts --run-two [--with-start | --without-archive-observation]";

// ---------------------------------------------------------------------------------------------
// The fork

export interface ForkWork {
  readonly intake: CheckWork;
  readonly two: TwoWork;
  readonly compare: CompareWork;
}

export interface StartComparisons {
  readonly one: Compared;
  readonly two: Compared;
}

export interface ForkReport {
  readonly status: 0 | 1 | 2;
  /** A local stop anywhere: no semantic conclusion. */
  readonly interrupted: { readonly kind: "limit" | "deferred"; readonly message: string } | null;
  readonly intake: Intake | null;
  readonly one: Report;
  readonly two: TwoOutcome;
  /** One to Two at Withdraw, only with One verified and a portable outcome of Two. */
  readonly comparison: Compared | null;
  /** Requested with Start: null when not requested; a reason when requested and not possible. */
  readonly start: StartComparisons | string | null;
  readonly work: ForkWork;
}

/** The standalone inputs of the fork: Two's program, and Start only by request. */
export interface ForkInputs {
  readonly two: Uint8Array;
  readonly start: Uint8Array | null;
}

const local = (e: unknown) => {
  const i = interruption(e);
  if (i === null) throw e;
  return i;
};

/** Checks One, runs Two and compares them at Withdraw on one admitted snapshot. */
export function forkCheck(deliveries: readonly Uint8Array[], context: Context, inputs: ForkInputs, c: Choices, t: TwoChoices, o: Options = {}): ForkReport {
  // One keeps its own choices; the fork never asks for an additional run of One.
  const oneChoices: Choices = { ...c, permissions: { ...c.permissions, fresh: false } };
  const work: ForkWork = { intake: new CheckWork(), two: new TwoWork(), compare: new CompareWork() };
  const admitted = admit(deliveries, context, oneChoices, work.intake, o);
  if (!admitted.ok) {
    const one = admitted.report;
    const two: TwoOutcome = !t.grant ? { kind: "not-authorized" } : { kind: "not-started", stage: "items", reason: "the delivery was not admitted" };
    return { status: one.status === 2 ? 2 : 1, interrupted: one.interrupted, intake: one.intake, one, two, comparison: null, start: null, work };
  }
  const one = checkAdmitted(admitted.admitted, context, oneChoices, work.intake);
  const base = { intake: admitted.admitted.intake, one, work };
  if (one.interrupted !== null) {
    return { ...base, status: 2, interrupted: one.interrupted, two: { kind: "not-started", stage: "items", reason: "One's check was interrupted" }, comparison: null, start: null };
  }
  const two = runTwo(admitted.admitted, context, c, t, inputs.two, work.two);
  if (two.kind === "interrupted") {
    return { ...base, status: 2, interrupted: { kind: two.stop, message: two.message }, two, comparison: null, start: null };
  }
  const twoResult = two.kind === "success" ? two.candidates : two.kind === "refused" ? two.result : null;
  if (one.status !== 0 || one.items === null || twoResult === null) {
    return { ...base, status: 1, interrupted: null, two, comparison: null, start: inputs.start === null ? null : "no comparison at Withdraw was possible" };
  }
  try {
    const oneResult = projectBasis(one.items.basis, "candidates");
    const results = new Results().add(oneResult);
    if (two.kind === "success") results.add(two.candidates);
    // Each actual pin from its own evidence: One's verified root; Two's decoded root, or after a
    // refusal the pin of the exact program bytes that ran.
    const oneSide = sideOf(t, t.expect.one, invocationPin(one.items.invocation), oneResult);
    const twoSide = sideOf(t, t.expect.two, two.kind === "success" ? two.actualPin : sha256(inputs.two), twoResult);
    const comparison = compareRules(oneSide, twoSide, expectedOf(t, t.expect.one), expectedOf(t, t.expect.two), results, t.expect.reports.oneToTwo, work.compare);
    const start = inputs.start === null ? null : two.kind !== "success" ? "Two has no success at Withdraw" : startComparisons(inputs.start, t, oneSide, twoSide, results, work.compare);
    const ok = two.kind === "success" && comparison.checked && (start === null || (typeof start !== "string" && start.one.checked && start.two.checked));
    return { ...base, status: ok ? 0 : 1, interrupted: null, two, comparison, start };
  } catch (e) {
    return { ...base, status: 2, interrupted: local(e), two, comparison: null, start: null };
  }
}

/**
 * Start Candidates, supplied separately, compared with each rule's actual result at Withdraw. That
 * the item is the disclosed result of One at Start, and also of Two at Start, are two separate
 * stipulations, each with its own pin. Nothing here reproduces a Start run.
 */
function startComparisons(start: Uint8Array, t: TwoChoices, one: ReturnType<typeof sideOf>, two: ReturnType<typeof sideOf>, results: Results, work: CompareWork): StartComparisons | string {
  if (start.length !== t.start.octets || !sameBytes(sha256(start), t.start.digest)) return "the supplied Start is not the item T chose";
  const decoded = decodeResult(start, t.start.digest);
  if (!decoded.ok) return `the supplied Start does not decode (${decoded.reason})`;
  const s: PortableResult = decoded.result;
  results.add(s);
  const stipulated = (rule: typeof t.expect.one) => sideOf(t, rule, rule.pin, s);
  return {
    one: compareRules(stipulated(t.expect.one), one, expectedOf(t, t.expect.one, t.start), expectedOf(t, t.expect.one), results, t.expect.reports.loss, work),
    two: compareRules(stipulated(t.expect.two), two, expectedOf(t, t.expect.two, t.start), expectedOf(t, t.expect.two), results, t.expect.reports.stop, work),
  };
}

/** The first root instruction whose actual result differs, comparing every relation's typed bytes. */
export function firstDifference(a: readonly InstructionResult[], b: readonly InstructionResult[]): number | null {
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const x = a[i];
    const y = b[i];
    if (x === undefined || y === undefined || x.executed !== y.executed || x.values.length !== y.values.length) return i;
    if (x.values.some((v, k) => !sameBytes(v, y.values[k]!))) return i;
  }
  return null;
}

/** Every octet position where two equal-length programs differ, with both octets; null for unequal lengths. */
export function programDifferences(a: Uint8Array, b: Uint8Array): (readonly [number, number, number])[] | null {
  if (a.length !== b.length) return null;
  const out: [number, number, number][] = [];
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) out.push([i, a[i]!, b[i]!]);
  return out;
}

// ---------------------------------------------------------------------------------------------
// The command

const grouped = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const short = (b: Uint8Array | string): string => `${typeof b === "string" ? b.slice(0, 8) : hexOf(b).slice(0, 8)}…`;
const byte = (n: number): string => n.toString(16).padStart(2, "0");
const actor = (key: Uint8Array): string => {
  const hex = hexOf(key);
  return hex === KEY_J ? "J" : hex === KEY_K ? "K" : hex;
};
const siteText = (site: readonly (readonly [string, number])[]): string =>
  site.length === 0 ? "the root (no site)" : site.map(([s, i]) => `${s}[${i}]`).join("/");

/** Runs one command. Returns the exit status. */
export function main(argv: readonly string[], io: ForkIo, c: Choices = T, t: TwoChoices = TWO): 0 | 1 | 2 {
  // Options first, before any input is read.
  const seen = new Set<string>();
  const usage = (why: string): 2 => {
    io.err(why);
    io.err(USAGE);
    return 2;
  };
  for (const a of argv) {
    if (!(OPTIONS as readonly string[]).includes(a)) return usage(`unknown option ${JSON.stringify(a)}`);
    if (seen.has(a)) return usage(`repeated option ${a}`);
    seen.add(a);
  }
  if (!seen.has("--run-two")) return usage("--run-two is required: it grants the execution of Two");
  if (seen.has("--with-start") && seen.has("--without-archive-observation")) return usage("--with-start and --without-archive-observation cannot be combined");
  const reduced = seen.has("--without-archive-observation");
  const withStart = seen.has("--with-start");
  const granted: TwoChoices = { ...t, grant: true };

  const original = io.read("file", LIMITS.octets + 1);
  let delivery = original;
  let prepared: Prepared | null = null;
  if (reduced) {
    // Prepared once, outside the consumer, for both readers.
    prepared = withhold(original, ARCHIVE_OBSERVATION);
    if (prepared === null) {
      io.err(`the supplied file holds no member ${short(ARCHIVE_OBSERVATION)} to withhold`);
      return 2;
    }
    delivery = prepared.bytes;
  }
  const context: Context = {
    pins: io.read("pins", LIMITS.context + 1), roster: io.read("roster", LIMITS.context + 1), rosterProof: io.read("rosterProof", LIMITS.context + 1),
    publicationProof: io.read("publicationProof", LIMITS.context + 1),
  };
  const inputs: ForkInputs = { two: io.read("two", t.program.octets + 1), start: withStart ? io.read("start", t.start.octets + 1) : null };
  const report = forkCheck([delivery], context, inputs, c, granted);
  for (const line of render(report, c, granted, prepared, context, inputs)) io.out(line);
  return report.status;
}

/** The deterministic text of one fork report. */
export function render(r: ForkReport, c: Choices, t: TwoChoices, prepared: Prepared | null, context: Context, inputs: ForkInputs): string[] {
  const out: string[] = [];
  const one = r.one;
  out.push("Fork One to Two offline · synthetic rehearsal of vectors/alg2/handoff.md §7");
  out.push("  One and Two are rules. O1 is the measurement report.");
  if (prepared !== null) {
    out.push(`Prepared  withheld member ${prepared.position} (${short(ARCHIVE_OBSERVATION)}, archive A's observation of incoming negates at n)`);
    out.push(`          once, before intake, and gave only the resulting ${prepared.members}-member file to both readers`);
  }
  out.push("From the sender");
  for (const [k, d] of (r.intake?.deliveries ?? []).entries()) {
    out.push(`  file ${k}    ${grouped(d.octets)} octets, ${d.members} members, sha256 ${short(d.digest)}`);
  }
  out.push("From the reader T");
  out.push(`  One       ${short(c.onePin)} under publication ${short(c.publication)} by ${actor(c.publisher)}, Replay ${short(c.replay)} expected`);
  out.push(`  Two       ${short(t.program.digest)} chosen directly, no publication. Supplied apart from the file:`);
  out.push(`            ${grouped(inputs.two.length)} octets, sha256 ${short(sha256(inputs.two))}, expected ${grouped(t.program.octets)} at ${short(t.program.digest)}`);
  if (inputs.start !== null) {
    out.push(`  Start     ${grouped(inputs.start.length)} octets, sha256 ${short(sha256(inputs.start))}: a supplied result with a stipulated origin`);
  }
  out.push(`  shared    report O1, budget E, use "${c.use.purpose}", roster by ${actor(c.rosterIssuer)} at ${short(c.rosterEdition)}, ${actor(c.mapper)} as mapper,`);
  out.push(`            ${actor(c.coverageIssuer)} for coverage, ${actor(c.observer)} as observer, T's ${grouped(context.pins.length)}-octet observation table`);
  out.push(`  grants    check One (repeat ${c.permissions.repeat ? "yes" : "no"}), run Two (${t.grant ? "yes, --run-two" : "no"}); no new run of One`);

  if (r.interrupted !== null && one.interrupted === null) {
    out.push(`INTERRUPTED by a local ${r.interrupted.kind === "limit" ? "limit" : "deferred form"}: ${r.interrupted.message}`);
    out.push("No conclusion from this exercise.");
    return out;
  }
  out.push("Check One");
  if (one.interrupted !== null) {
    out.push(`  INTERRUPTED by a local ${one.interrupted.kind === "limit" ? "limit" : "deferred form"}: ${one.interrupted.message}`);
    out.push("  No verification result. This is not a negative verification.");
  } else if (one.status === 0) {
    out.push(`  VERIFIED  the prior Replay ${hexOf(c.replay)}`);
    out.push("            reproduces from this evidence under T's choices for One.");
  } else if (one.status === 2) {
    out.push(`  STOPPED   ${one.ended!.reason}. No verification result.`);
  } else if (one.ended?.stage === "mapper" || one.ended?.stage === "roster" || one.ended?.stage === "publication") {
    out.push(`  PREMISE REJECTED  ${one.ended.reason}. No verdict.`);
  } else {
    out.push(`  NOT VERIFIED  ${one.ended!.reason}.`);
    out.push("  This gives no verdict, no claim that anything is absent and no refusal site.");
  }

  out.push("Run Two");
  const two = r.two;
  switch (two.kind) {
    case "not-authorized":
      out.push("  not granted. No run of Two took place.");
      break;
    case "not-started":
      out.push(`  granted, not started: ${two.reason}. No site.`);
      break;
    case "interrupted":
      out.push(`  granted, interrupted by a local ${two.stop === "limit" ? "limit" : "deferred form"}: ${two.message}`);
      out.push("  No outcome. This is not a refusal.");
      break;
    case "refused": {
      const bytes = two.result === null ? "no portable result (a closure refusal before binding)" : `${resultLength(two.result)}-octet refusal, sha256 ${hexOf(resultDigest(two.result))}`;
      out.push(`  granted, refused ${two.reason} at ${siteText(two.site)}: ${bytes}`);
      if (two.absent.length > 0) out.push(`  the run looked up ${two.absent.map((y) => short(y)).join(", ")} and the evidence lacks it`);
      out.push("  This is Two's own outcome. It does not explain the check of One.");
      break;
    }
    case "success": {
      const x = two.explanation;
      const b = two.items.bytes;
      out.push(`  granted, completed: Replay ${hexOf(two.replay)}`);
      out.push(`  new items  root ${b.root.length}, Basis ${grouped(b.basis.length)}, evaluation ${grouped(b.evaluation.length)} and Replay ${b.replay.length} octets.`);
      out.push(`             The root pins ${short(two.actualPin)} with no publication. No new file and no file digest.`);
      out.push(`  reused     T's ${r.work.two.route.pins} observation pins, the file's ${r.work.two.route.answersIndexed} recorded answers, ${r.work.two.route.coverage} coverage bodies`);
      out.push(`             and ${r.work.two.route.proofsIndexed} recorded proofs, the policy from the file, the roster and its proof.`);
      out.push("  not used   One's publication and its proof, One's recorded outputs and its verification.");
      if (one.status !== 0 || one.explanation === null) {
        out.push(`  Two's own record: count ${x.count} at instruction 27, threshold ${x.enough ? "met" : "not met"}, ${x.verdicts.length} verdict.`);
      }
      break;
    }
  }

  const k = r.comparison;
  const ox = one.explanation;
  if (k?.checked && ox !== null && two.kind === "success") {
    const tx = two.explanation;
    const a = ox.mappings.find((m) => m.kept)!;
    const kept = (m: typeof tx.mappings) => m.filter((y) => y.standing).map((y) => `${letter(y.ref, ox)}`).join(",");
    const lost = (m: typeof tx.mappings) => m.filter((y) => !y.standing).map((y) => `${letter(y.ref, ox)}`).join(",");
    const diffs = programDifferences(ox.program, tx.program);
    const first = firstDifference(ox.results, tx.results);
    out.push("What each rule says at Withdraw");
    const over = (y: typeof ox) => `${y.reading.milliseconds} ms ${y.over ? ">" : "≤"} ${y.limit.milliseconds} ms`;
    out.push(`  budget    O1 ${ox.reading.role} ${ox.reading.value} against E ${ox.limit.role} ${ox.limit.value} (= ${ox.limit.milliseconds} ms), instruction 11:`);
    out.push(`            ${over(ox)} under One, ${over(tx)} under Two`);
    out.push(`  standing  ${kept(ox.mappings)} kept and ${lost(ox.mappings)} withdrawn by n under One; ${kept(tx.mappings)} kept and ${lost(tx.mappings)} withdrawn under Two (instruction 24)`);
    out.push(`  count     ${ox.count} surviving mapping under One, ${tx.count} under Two (instruction 27)`);
    if (diffs !== null && diffs.length === 1) {
      const [at, x, y] = diffs[0]!;
      out.push(`  programs  ${grouped(ox.program.length)} octets each, equal except octet ${at}: ${byte(x)} in One, ${byte(y)} in Two`);
      out.push(`            handoff §2 reads that octet as the threshold numerator at instruction 28: at least ${x} for One, ${y} for Two`);
    } else {
      out.push(`  programs  differ at ${diffs === null ? "their lengths" : `${diffs.length} octets`}`);
    }
    out.push(`  threshold ${ox.enough ? "met" : "not met"} under One, ${tx.enough ? "met" : "not met"} under Two`);
    if (first !== null) {
      const rows = (x: InstructionResult | undefined) => (x === undefined || !x.executed ? "not run" : `${x.rows.join("+")} row${x.rows.length === 1 && x.rows[0] === 1 ? "" : "s"}`);
      out.push(`  first changed result  instruction ${first}: ${rows(ox.results[first])} under One, ${rows(tx.results[first])} under Two;`);
      out.push(`            instructions 0–${first - 1} give equal results, empty relations included`);
    }
    out.push(`  One       verdict ${ox.verdicts.map((v) => String(v.verdict)).join(",") || "none"}, support ${ox.support.map((s) => letter(s, ox)).join(",") || "none"} (mapping ${short(a.ref)})`);
    out.push(`  Two       ${tx.verdicts.length === 0 ? "no verdict" : "verdict"}, ${tx.support.length === 0 ? "no support" : "support"}. Both labels are present and empty.`);
    out.push("            An empty result is a success: not a false verdict and not a refusal. Two still finds");
    out.push("            the run over budget and still keeps mapping a. It requires two mappings, so it emits nothing.");
  }

  if (k !== null) {
    out.push("Comparison One → Two at Withdraw (chapter 12)");
    pushCompared(out, k, ox);
  } else {
    out.push(`Comparison  none: ${one.status !== 0 ? "One is not verified, so no successful One side is available" : "Two has no portable outcome"}.`);
  }
  if (r.start !== null) {
    out.push("Start to Withdraw (Start is supplied; its origin is stipulated, its run is not reproduced)");
    if (typeof r.start === "string") {
      out.push(`  not compared: ${r.start}.`);
    } else {
      out.push("  One       Start stipulated as One's result at Start, under One's pin");
      pushCompared(out, r.start.one, ox);
      if (r.start.one.checked) out.push("  One keeps its alert after losing witness b.");
      out.push("  Two       the same item stipulated separately as Two's result at Start, under Two's pin");
      pushCompared(out, r.start.two, ox);
      if (r.start.two.checked) {
        out.push("  Two's verdict disappeared, so its change names no lost witness. Neither check reproduces Start or Restore.");
      }
    }
  }

  out.push("Limits of this result");
  out.push("  T adopts these choices for this synthetic exercise only. The fork is supplied, so authoring is untested.");
  if (k?.checked) out.push("  No comparison here infers why a set changed. The changed threshold is read from the programs.");
  const w = r.work;
  out.push(`Work  intake once: ${w.intake.deliveries} delivery, ${grouped(w.intake.fileOctets)} octets, ${w.intake.membersInspected} members inspected, ${w.intake.indexEntries} index entries`);
  out.push(`      check One  ${w.intake.check.digests} digest lookups (${w.intake.check.candidates} candidates), ${w.intake.check.questions} question lookups`);
  const rw = w.two.route;
  out.push(`      run Two    ${rw.programs} program lookups, ${rw.pins} pin and ${rw.answers} answer questions, ${rw.coverage} coverage lookups, ${rw.rows} row pairs;`);
  out.push(`                 ${w.two.lookups.digests} digest lookups (${w.two.lookups.candidates} candidates) in all`);
  out.push(`      compare    ${w.compare.reports} report${w.compare.reports === 1 ? "" : "s"}, ${w.compare.verifications} verification${w.compare.verifications === 1 ? "" : "s"}, ${w.compare.lookups} result lookups (${w.compare.views} views)`);
  return out;
}

/** The handoff's names for the two mappings, from the verified record: b is the target of n's withdrawal, a the other one. */
function letter(ref: Uint8Array, x: Explanation): string {
  if (sameBytes(ref, x.withdrawal.target)) return "b";
  return x.mappings.some((m) => sameBytes(m.ref, ref)) ? "a" : short(ref);
}

function pushCompared(out: string[], k: Compared, x: Explanation | null): void {
  if (k.checked && k.outcome === "changes") {
    const nonempty = k.changes.filter((ch) => ch.rows.length > 0);
    for (const ch of nonempty) {
      const rows = ch.rows.map((row) => {
        const verdict = (fieldOf(row, "verdict") as { readonly value: boolean }).value;
        const witness = (ch.name.endsWith("Support") || ch.name.startsWith("unmatched")) ? fieldOf(row, "witness") as { readonly address?: Uint8Array } : null;
        return `(x, ${verdict}${witness?.address === undefined ? "" : `, ${x === null ? short(witness.address) : letter(witness.address, x)}`})`;
      });
      out.push(`  changes   ${ch.name} = {${rows.join(", ")}}`);
    }
    out.push(`            the other ${6 - nonempty.length} relations empty. Unit "mapping Ref", labels verdicts and support`);
  } else {
    out.push(k.outcome === "changes" ? "  The comparison failed its check. No change established." : `  outcome   ${k.outcome}`);
  }
  out.push(`  report    ${grouped(k.bytes.length)} octets, sha256 ${hexOf(k.digest)}`);
  const verdict = k.verification === "verified" ? "verified against T's expected sides" : `${k.verification.toUpperCase()} against T's expected sides`;
  out.push(`  check     ${verdict}; ${k.expected ? "equal to" : "DIFFERENT FROM"} the report T expected`);
}

/** Reads at most `limit` octets of a fixture of a checkout: paths from the repository root, three levels above this file. */
export const checkoutIo = (): ForkIo => ({
  read: (fixture, limit) => {
    const fd = openSync(new URL(`../../../${FIXTURES[fixture]}`, import.meta.url), "r");
    try {
      const buffer = new Uint8Array(limit);
      let n = 0;
      while (n < limit) {
        const got = readSync(fd, buffer, n, limit - n, null);
        if (got === 0) break;
        n += got;
      }
      return buffer.subarray(0, n);
    } finally {
      closeSync(fd);
    }
  },
  out: (line) => process.stdout.write(`${line}\n`),
  err: (line) => process.stderr.write(`${line}\n`),
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const io = checkoutIo();
  try {
    process.exitCode = main(process.argv.slice(2), io);
  } catch (e) {
    // A missing fixture or any other local failure is never a semantic conclusion.
    io.err(`stopped locally: ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 2;
  }
}
