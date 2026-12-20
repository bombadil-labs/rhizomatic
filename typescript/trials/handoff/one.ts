// Check One offline: the 4.22 rehearsal (docs/alg2/4-22-check-one.md). See ./README.md.
//
//   node typescript/trials/handoff/one.ts [--without-archive-observation] [--run-again]
//
// Status 0: the check completed and the prior Replay verified. Status 1: the check completed and it
// did not verify. Status 2: a usage error or a local interruption; no verification result.
// With --run-again a separately granted fresh run also takes place; its outcome is printed on its
// own line and never changes the status.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type Choices, KEY_J, KEY_K, T } from "./choices.ts";
import { checkOne, type Context, hexOf, type Report, sha256 } from "./check.ts";
import type { Located } from "./explain.ts";
import { ARCHIVE_OBSERVATION, type Prepared, withhold } from "./prepare.ts";

/** The five fixture files, by their paths from the repository root. */
export const FIXTURES = Object.freeze({
  file: "vectors/alg2/handoff/withdrawal.cbor",
  pins: "vectors/alg2/handoff/withdraw-pins.json",
  roster: "vectors/alg2/lab/roster-1.cbor",
  rosterProof: "vectors/alg2/lab/proof-1.cbor",
  publicationProof: "vectors/alg2/handoff/publication-proof.cbor",
});
export type Fixture = keyof typeof FIXTURES;

export interface Io {
  readonly read: (fixture: Fixture) => Uint8Array;
  readonly out: (line: string) => void;
  readonly err: (line: string) => void;
}

const OPTIONS = ["--without-archive-observation", "--run-again"] as const;
const USAGE = "usage: node typescript/trials/handoff/one.ts [--without-archive-observation] [--run-again]";

const grouped = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const short = (b: Uint8Array | string): string => `${typeof b === "string" ? b.slice(0, 8) : hexOf(b).slice(0, 8)}…`;

const actor = (key: Uint8Array): string => {
  const hex = hexOf(key);
  return hex === KEY_J ? "J" : hex === KEY_K ? "K" : hex;
};

/** Runs one command. Returns the exit status. */
export function main(argv: readonly string[], io: Io, choices: Choices = T): 0 | 1 | 2 {
  // Options first, before any evidence is read.
  const seen = new Set<string>();
  for (const a of argv) {
    if (!(OPTIONS as readonly string[]).includes(a)) {
      io.err(`unknown option ${JSON.stringify(a)}`);
      io.err(USAGE);
      return 2;
    }
    if (seen.has(a)) {
      io.err(`repeated option ${a}`);
      io.err(USAGE);
      return 2;
    }
    seen.add(a);
  }
  const reduced = seen.has("--without-archive-observation");
  const again = seen.has("--run-again");
  const c: Choices = again ? { ...choices, permissions: { ...choices.permissions, fresh: true } } : choices;

  const original = io.read("file");
  let delivery = original;
  let prepared: Prepared | null = null;
  if (reduced) {
    prepared = withhold(original, ARCHIVE_OBSERVATION);
    if (prepared === null) {
      io.err(`the supplied file holds no member ${short(ARCHIVE_OBSERVATION)} to withhold`);
      return 2;
    }
    delivery = prepared.bytes;
  }
  const context: Context = { pins: io.read("pins"), roster: io.read("roster"), rosterProof: io.read("rosterProof"), publicationProof: io.read("publicationProof") };
  const report = checkOne([delivery], context, c);
  for (const line of render(report, c, prepared, context)) io.out(line);
  return report.status;
}

const where = (x: Located, many: boolean): string =>
  x.at.length === 0 ? "not delivered" : x.at.map((l) => (many ? `file ${l.delivery} member ${l.position}` : `member ${l.position}`)).join(", ");

/** The deterministic text of one report. */
export function render(r: Report, c: Choices, prepared: Prepared | null, context: Context): string[] {
  const out: string[] = [];
  const many = (r.intake?.deliveries.length ?? 0) > 1;
  out.push("Check One offline · synthetic rehearsal of vectors/alg2/handoff.md");
  if (prepared !== null) {
    out.push(`Prepared  withheld member ${prepared.position} (${short(ARCHIVE_OBSERVATION)}, archive A's observation of incoming negates at n)`);
    out.push(`          and checked only the resulting ${prepared.members}-member file`);
  }
  out.push("Inputs");
  for (const [k, d] of (r.intake?.deliveries ?? []).entries()) {
    out.push(`  file ${k}    ${grouped(d.octets)} octets, ${d.members} members, sha256 ${short(d.digest)}`);
  }
  out.push(`  T chose   Replay ${short(c.replay)}, One ${short(c.onePin)} importing ${short(c.importPin)}, publication ${short(c.publication)}`);
  out.push(`            ${actor(c.coverageIssuer)} for coverage, ${actor(c.observer)} as observer. T's observation table takes ${grouped(context.pins.length)} octets (sha256 ${short(sha256(context.pins))})`);
  out.push(`            ${actor(c.rosterIssuer)} for the roster of use "${c.use.purpose}" at edition ${short(c.rosterEdition)}, ${actor(c.mapper)} as mapper, ${actor(c.publisher)} as publisher`);
  if (r.premises !== null) {
    out.push("Premises");
    out.push(`  roster    ${short(r.premises.roster.ref)} signed by its issuer ${actor(r.premises.roster.signer)} for T's use. Its only member is ${actor(c.expectedMembers[0]!)}, as T expected`);
    out.push(`  program   publication ${short(r.premises.publication.ref)} admits One and is signed by its author ${actor(r.premises.publication.signer)}`);
  }
  out.push("Check");
  if (r.interrupted !== null) {
    out.push(`  INTERRUPTED by a local ${r.interrupted.kind === "limit" ? "limit" : "deferred form"}: ${r.interrupted.message}`);
    out.push("  No verification result. This is not a negative verification.");
  } else if (r.status === 0) {
    out.push(`  VERIFIED  the prior Replay ${short(c.replay)} reproduces from this evidence under T's choices.`);
  } else if (r.status === 2) {
    out.push(`  STOPPED   ${r.ended!.reason}. No verification result.`);
  } else if (r.ended?.stage === "mapper" || r.ended?.stage === "roster" || r.ended?.stage === "publication") {
    out.push(`  PREMISE REJECTED  ${r.ended.reason}. No verdict.`);
  } else {
    out.push(`  NOT VERIFIED  ${r.ended!.reason}.`);
    out.push("  This gives no verdict, no claim that anything is absent and no refusal site.");
  }
  const x = r.explanation;
  if (x !== null && r.status === 0) {
    const a = x.mappings.find((m) => m.kept)!;
    const b = x.mappings.find((m) => !m.kept)!;
    const w = x.withdrawal;
    const v = x.verdicts[0]!;
    const fieldEntries = (name: string) => {
      const f = w.fields.find((y) => y.field === name)!;
      return `entries ${f.entries.join(" (M), ")} (A)`;
    };
    out.push("What the verified record says");
    out.push(`  verdict   report O1 over budget E for T's use: ${v.verdict}`);
    out.push(`            O1 ${x.reading.role} at position ${x.reading.position} = ${x.reading.value} (entry ${x.reading.entry}, body ${where(x.reading.body, many)})`);
    out.push(`            E ${x.limit.role} at position ${x.limit.position} = ${x.limit.value} (entry ${x.limit.entry}, body ${where(x.limit.body, many)})`);
    out.push(`            ${actor(x.reportProof.signer)} signed O1 (proof entry ${x.reportProof.entry}). E names ${actor(x.limit.claimedAuthor)} as author. T chose E by Ref without author proof.`);
    out.push(`            The budget is ${x.limit.value} s = ${x.limit.milliseconds} ms. ${x.reading.milliseconds} ms ${x.over ? ">" : "≤"} ${x.limit.milliseconds} ms (instruction 11).`);
    out.push(`  support   mapping a ${short(a.ref)}, ${x.count} surviving act, threshold ${x.enough ? "met" : "not met"}`);
    out.push(`            a's pointer ${a.measurement.position} names O1 (measurement, entry ${a.measurement.entry}). Its pointer ${a.budget.position} names E (budget, entry ${a.budget.entry}).`);
    out.push(`            author ${actor(a.header.author)} (header entry ${a.header.entry}) with ${actor(a.proof.signer)}'s proof (entry ${a.proof.entry})`);
    out.push(`  withdrawn mapping b ${short(b.ref)}: same keys, author ${actor(b.header.author)} (header entry ${b.header.entry}, proof entry ${b.proof.entry}), standing ${b.standing ? "kept" : "lost"}`);
    out.push(`            n ${short(w.source)} negates b (incoming entry ${w.incoming.entry}): ${w.disposition}, ${w.effective ? "effective" : "ineffective"}`);
    out.push(`            n's header ${fieldEntries("sourceHeader")}, n's proof ${fieldEntries("sourceSigners")}, b's header ${fieldEntries("targetHeader")}`);
    out.push("  why the archive's empty answer at n matters");
    out.push("            A withdrawal of n could restore b. Both M and archive A reported zero withdrawals of n.");
    out.push("            Each empty answer has its own signed receipt and observation.");
    for (const u of x.atN) {
      const e = x.entries[u.entry]!;
      const r0 = e.receipts[0]!;
      out.push(`            ${e.name} entry ${e.position}: ${actor(c.observer)}'s observation ${short(e.observation.ref)} (${where(e.observation, many)}, proof ${e.observationProofs.join(",")})`);
      out.push(`              of ${actor(c.coverageIssuer)}'s receipt ${short(r0.body.ref)} (${where(r0.body, many)}, proof ${r0.proofs.join(",")})`);
    }
    out.push("            M covers only its own records. Ruling out a withdrawal in A requires A's evidence too.");
    out.push("References");
    out.push(`  O1  ${hexOf(v.report)}`);
    out.push(`  E   ${hexOf(v.budget)}`);
    out.push(`  a   ${hexOf(a.ref)}`);
    out.push(`  b   ${hexOf(b.ref)}`);
    out.push(`  n   ${hexOf(w.source)}`);
    out.push("Limits of this result");
    out.push("  It confirms signatures, bindings and a repetition of One under T's stipulated choices.");
    out.push("  The measurement is synthetic. This checks a prior decision.");
    out.push("  It cannot establish a lab's actual inventory or whether the lab published these records.");
  }
  const f = r.fresh;
  switch (f.kind) {
    case "not-authorized":
      out.push("Fresh run  not granted (--run-again grants one on this evidence)");
      break;
    case "not-started":
      out.push(`Fresh run  granted, not started: ${f.reason}`);
      break;
    case "interrupted":
      out.push(`Fresh run  granted, interrupted by a local ${f.stop === "limit" ? "limit" : "deferred form"}: ${f.message}`);
      break;
    case "success":
      out.push(`Fresh run  granted, completed: Replay ${hexOf(f.replay)}${hexOf(f.replay) === hexOf(c.replay) ? ", equal to the prior report" : ""}`);
      break;
    case "refused": {
      const site = f.site.map(([s, i]) => `${s}[${i}]`).join("/");
      out.push(`Fresh run  granted, refused ${f.reason} at ${site}: ${f.bytes.length}-octet refusal, sha256 ${hexOf(f.digest)}`);
      if (f.absent.length > 0) out.push(`           the run looked up ${f.absent.map((y) => short(y)).join(", ")} and the evidence lacks it`);
      out.push("           This is a new run's outcome. It does not explain the check above.");
      break;
    }
  }
  const w = r.work;
  out.push(`Work  ${w.deliveries} delivery, ${grouped(w.fileOctets)} octets, ${w.membersInspected} members inspected, ${w.indexEntries} index entries`);
  out.push(`      check ${w.check.digests} digest lookups (${w.check.candidates} candidates), ${w.check.questions} question lookups`);
  return out;
}

/** The fixture reader of a checkout: paths from the repository root, three levels above this file. */
export const checkoutIo = (): Io => ({
  read: (fixture) => new Uint8Array(readFileSync(new URL(`../../../${FIXTURES[fixture]}`, import.meta.url))),
  out: (line) => process.stdout.write(`${line}\n`),
  err: (line) => process.stderr.write(`${line}\n`),
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const io = checkoutIo();
  try {
    process.exitCode = main(process.argv.slice(2), io);
  } catch (e) {
    // A missing fixture or any other local failure is never a negative verification.
    io.err(`stopped locally: ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 2;
  }
}
