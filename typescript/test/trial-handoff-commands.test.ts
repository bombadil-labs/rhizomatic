// Slice 4.22 (docs/alg2/4-22-check-one.md): the four documented commands of
// typescript/trials/handoff/one.ts, their exact text and status, usage errors before any evidence
// and local interruptions. The expected text is written here from the vectors, line by line, with
// the source of every value beside it; it is not a capture of the trial's output.
//
// Sources of the values (derivations recorded for the later Rust export):
// - file: 41,847 octets and fe562ead… (handoff §4); the reduced file: member 21 removed, 41,542
//   octets and 16f1de7e… (handoff §6), so 53 members.
// - T's choices: Replay ef150741… (handoff §4), One c60fb884… (handoff §1), its import 97116c2b…
//   (lab-authority §1, the policy pin), the publication ff3e561d… (handoff §1), the edition 01 Ref
//   63b230fe… (lab-authority §1), the pins file of 5,910 octets at 1eb552c6… (handoff §6).
// - The budget comparison: O1's elapsedMs 1000 at position 1 and E's limitSeconds 4/5 at position
//   0 (handoff §§1–2). O1 is member 50 (handoff §6), E member 4 (replay §11). Entry numbers are
//   Basis order (see ./trial-handoff-fixture.ts): 19 R pointers O1, 6 E pointers E.
// - a's pointers: measurement O1 at 0, budget E at 1 (handoff §1), answered by entries 14 and 13;
//   a's header entry 8 and proof entry 16; b's 7 and 15. n negates b: M's incoming at b, entry 10.
//   The endpoint reads of the pair n → b go through the union (M, A) in slot order: n's header 9
//   (M), 1 (A); n's proof 17 (M), 5 (A); b's header 7 (M), 0 (A) (handoff §4: the header of b in M
//   was already read at instruction 18).
// - The two empty answers at n: entries 12 (M) and 4 (A) in the order the correction visits its
//   slot (M, then A). Observations, receipts and proof positions: replay §§5 and 11 (A: 21, 14,
//   44, 40; M: 24, 13, 47, 22). A's receipt is receipts §5's Z, f6b38162…; M's receipt Ref is the
//   SHA-256 of member 47.
// - Work: 4 items + 1 publication + 2 program pins + 42 coverage bodies + 15 (request, row body)
//   pairs = 64 digest lookups, one candidate each, and 21 roster questions. On the reduced file
//   the 4.19 check resolves every reachable coverage body: 42 less A's unreachable receipt = 41
//   lookups, of which 40 find a body; with the 7 before it, 48 lookups and 47 candidates.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";
import { type Fixture, main, render } from "../trials/handoff/one.ts";
import { BATCH_PROGRAM, LIMIT_PROGRAM, NUMBER_HEAVY, NUMBER_ONE } from "./members-fixture.ts";
import { check, CONTEXT, fileOf, PUBLISHED, refAt, ROOT, T, varied, WITHDRAWAL } from "./trial-handoff-fixture.ts";

const ONE = fileURLToPath(new URL("../trials/handoff/one.ts", import.meta.url));
const run = (...args: string[]) => spawnSync(process.execPath, [ONE, ...args], { cwd: fileURLToPath(ROOT), encoding: "utf8", timeout: 120_000 });

const HEAD = [
  "Check One offline · synthetic rehearsal of vectors/alg2/handoff.md",
];
const PREPARED = [
  "Prepared  withheld member 21 (af3f0549…, archive A's observation of incoming negates at n)",
  "          and checked only the resulting 53-member file",
];
const inputs = (file: string) => [
  "Inputs",
  file,
  "  T chose   Replay ef150741…, One c60fb884… importing 97116c2b…, publication ff3e561d…",
  "            K for coverage, J as observer. T's observation table takes 5,910 octets (sha256 1eb552c6…)",
  "            J for the roster of use \"report\" at edition 63b230fe…, J as mapper, J as publisher",
  "Premises",
  "  roster    63b230fe… signed by its issuer J for T's use. Its only member is K, as T expected",
  "  program   publication ff3e561d… admits One and is signed by its author J",
  "Check",
];
const FULL = "  file 0    41,847 octets, 54 members, sha256 fe562ead…";
const REDUCED = "  file 0    41,542 octets, 53 members, sha256 16f1de7e…";
const VERIFIED = [
  "  VERIFIED  the prior Replay ef150741… reproduces from this evidence under T's choices.",
  "What the verified record says",
  "  verdict   report O1 over budget E for T's use: true",
  "            O1 elapsedMs at position 1 = 1000 (entry 19, body member 50)",
  "            E limitSeconds at position 0 = 4/5 (entry 6, body member 4)",
  "            K signed O1 (proof entry 20). E names J as author. T chose E by Ref without author proof.",
  "            The budget is 4/5 s = 800 ms. 1000 ms > 800 ms (instruction 11).",
  "  support   mapping a d321507d…, 1 surviving act, threshold met",
  "            a's pointer 0 names O1 (measurement, entry 14). Its pointer 1 names E (budget, entry 13).",
  "            author J (header entry 8) with J's proof (entry 16)",
  "  withdrawn mapping b b6e17c10…: same keys, author J (header entry 7, proof entry 15), standing lost",
  "            n edbdbe4e… negates b (incoming entry 10): suppress, effective",
  "            n's header entries 9 (M), 1 (A), n's proof entries 17 (M), 5 (A), b's header entries 7 (M), 0 (A)",
  "  why the archive's empty answer at n matters",
  "            A withdrawal of n could restore b. Both M and archive A reported zero withdrawals of n.",
  "            Each empty answer has its own signed receipt and observation.",
  "            M entry 12: J's observation accc5048… (member 24, proof 13)",
  `              of K's receipt ${refAt(47).slice(0, 8)}… (member 47, proof 22)`,
  "            A entry 4: J's observation af3f0549… (member 21, proof 14)",
  "              of K's receipt f6b38162… (member 44, proof 40)",
  "            M covers only its own records. Ruling out a withdrawal in A requires A's evidence too.",
  "References",
  "  O1  74bff5089cd6d08b85a44b033f031ecbc91aba072f0cb5ad15b854c1290d8827",
  "  E   e8a4e771cf5e92e5e825b8f85b22a120097713320e198f559994fcda8403bb49",
  "  a   d321507d0977592640756d1ce30c53a963910091d44aa014ad64e31d00d89c86",
  "  b   b6e17c100e1af5b21bd4d78130d3f9e81b5ecd109ef6ef5720522fb1b5fac576",
  "  n   edbdbe4e118c6f503a56dec796c7c5928df3d1d7fa90d86142e0f7aaf1cbcb7a",
  "Limits of this result",
  "  It confirms signatures, bindings and a repetition of One under T's stipulated choices.",
  "  The measurement is synthetic. This checks a prior decision.",
  "  It cannot establish a lab's actual inventory or whether the lab published these records.",
];
const UNVERIFIED = [
  "  NOT VERIFIED  the prior Replay does not reproduce from this evidence under T's choices.",
  "  This gives no verdict, no claim that anything is absent and no refusal site.",
];
const NOT_GRANTED = "Fresh run  not granted (--run-again grants one on this evidence)";
const FRESH_REPLAY = `Fresh run  granted, completed: Replay ${PUBLISHED.replay[1]}, equal to the prior report`;
const FRESH_REFUSAL = [
  `Fresh run  granted, refused incomplete at instructions[24]: 66-octet refusal, sha256 ${PUBLISHED.refusal[1]}`,
  "           the run looked up af3f0549… and the evidence lacks it",
  "           This is a new run's outcome. It does not explain the check above.",
];
const work = (octets: string, members: number, lookups: number, candidates: number) => [
  `Work  1 delivery, ${octets} octets, ${members} members inspected, ${members} index entries`,
  `      check ${lookups} digest lookups (${candidates} candidates), 21 question lookups`,
];
const text = (...blocks: (string | readonly string[])[]) => `${blocks.flat().join("\n")}\n`;

const EXPECTED = {
  one: text(HEAD, inputs(FULL), VERIFIED, NOT_GRANTED, work("41,847", 54, 64, 64)),
  withheld: text(HEAD, PREPARED, inputs(REDUCED), UNVERIFIED, NOT_GRANTED, work("41,542", 53, 48, 47)),
  withheldAgain: text(HEAD, PREPARED, inputs(REDUCED), UNVERIFIED, FRESH_REFUSAL, work("41,542", 53, 48, 47)),
  again: text(HEAD, inputs(FULL), VERIFIED, FRESH_REPLAY, work("41,847", 54, 64, 64)),
};

describe("the four documented commands", () => {
  test("command 1: One verifies; status 0; the exact text; no fresh outcome line without a grant", () => {
    const r = run();
    assert.equal(r.status, 0);
    assert.equal(r.stdout, EXPECTED.one);
    assert.ok(!r.stdout.includes("Fresh run  granted"));
  });
  test("command 2: the archive observation withheld; status 1; no verdict, no absence claim, no site, no fresh run", () => {
    const r = run("--without-archive-observation");
    assert.equal(r.status, 1);
    assert.equal(r.stdout, EXPECTED.withheld);
    for (const s of ["  verdict   ", "What the verified record says", "instructions[", "incomplete", "Fresh run  granted"]) assert.ok(!r.stdout.includes(s), s);
  });
  test("command 3: with a separate grant the fresh run refuses incomplete at instructions[24]; still status 1", () => {
    const r = run("--without-archive-observation", "--run-again");
    assert.equal(r.status, 1);
    assert.equal(r.stdout, EXPECTED.withheldAgain);
  });
  test("command 4: the fresh run on the complete file reproduces Replay ef150741…; status 0", () => {
    const r = run("--run-again");
    assert.equal(r.status, 0);
    assert.equal(r.stdout, EXPECTED.again);
  });
  test("the options in either order give the same text; every command is deterministic", () => {
    assert.equal(run("--run-again", "--without-archive-observation").stdout, EXPECTED.withheldAgain);
    assert.equal(run().stdout, run().stdout);
  });
});

describe("usage and interruption", () => {
  const io = (files: Partial<Record<Fixture, Uint8Array>> = {}) => {
    const out: string[] = [];
    const err: string[] = [];
    const reads: Fixture[] = [];
    const all: Record<Fixture, Uint8Array> = {
      file: WITHDRAWAL, pins: CONTEXT.pins, roster: CONTEXT.roster, rosterProof: CONTEXT.rosterProof, publicationProof: CONTEXT.publicationProof, ...files,
    };
    return { out, err, reads, io: { read: (f: Fixture) => (reads.push(f), all[f]), out: (l: string) => out.push(l), err: (l: string) => err.push(l) } };
  };

  test("the output names the chosen keys and distinguishes a rejected premise from failed repetition", () => {
    const x = io();
    const c = varied({ mapper: T.coverageIssuer, observer: T.coverageIssuer, coverageIssuer: T.observer });
    assert.equal(main(["--run-again"], x.io, c), 1);
    const out = x.out.join("\n");
    assert.match(out, /J for coverage, K as observer/);
    assert.match(out, /K as mapper, J as publisher/);
    assert.match(out, /PREMISE REJECTED.*mapper/);
    assert.match(out, /Fresh run  granted, not started/);
    assert.doesNotMatch(out, /NOT VERIFIED|  verdict   /);
    const y = io();
    const key = new Uint8Array(32);
    assert.equal(main([], y.io, varied({ rosterIssuer: T.coverageIssuer, publisher: key })), 1);
    assert.match(y.out.join("\n"), /K for the roster .*J as mapper, 0{64} as publisher/);
  });

  test("actor labels follow the report even when two roles no longer share a key", () => {
    // Exercise only the renderer with substituted fields, never present this as verified evidence.
    const report = check([WITHDRAWAL]);
    const x = report.explanation!;
    const k = T.coverageIssuer;
    const mappings = x.mappings.map((m) => m.kept ? { ...m, proof: { ...m.proof, signer: k } }
      : { ...m, header: { ...m.header, author: k } });
    const explanation = { ...x, mappings, reportProof: { ...x.reportProof, signer: T.mapper },
      limit: { ...x.limit, claimedAuthor: k } };
    const out = render({ ...report, explanation }, T, null, CONTEXT).join("\n");
    assert.match(out, /J signed O1 .*E names K as author/);
    assert.match(out, /author J .*with K's proof/);
    assert.match(out, /withdrawn mapping b .*author K/);
  });

  test("an unknown or repeated option gives status 2 before any evidence is read", () => {
    for (const argv of [["--verbose"], ["--run-again", "--run-again"], ["--without-archive-observation", "--without-archive-observation"], ["run-again"], [""]]) {
      const x = io();
      assert.equal(main(argv, x.io), 2, argv.join(" "));
      assert.deepEqual(x.reads, [], "no fixture read");
      assert.deepEqual(x.out, []);
      assert.match(x.err.join("\n"), /usage:/);
    }
    const r = run("--again");
    assert.equal(r.status, 2);
    assert.equal(r.stdout, "");
  });

  test("a local limit during inspection: INTERRUPTED, status 2, no verification result", () => {
    // 4.21: Number 1/1 spends one unit, the heavy pair needs the whole allowance: ExecutionLimit.
    const x = io({ file: fileOf([NUMBER_ONE, NUMBER_HEAVY]) });
    assert.equal(main([], x.io), 2);
    const out = x.out.join("\n");
    assert.match(out, /INTERRUPTED by a local limit/);
    assert.match(out, /This is not a negative verification\./);
    assert.ok(!out.includes("NOT VERIFIED") && !out.includes("VERIFIED  "));
  });

  // Superseded by slice 3.65 (docs/alg2/3-65-census.md): the batch program was this witness's last
  // deferred program form. It is now an accepted member, so inspection completes and the check ends
  // at its premises (the delivery lacks T's publication), status 1. No file input reaches the trial's
  // deferred-form branch any more; a program beyond the 64-slot limit still interrupts as a local limit.
  test("a batch program no longer interrupts inspection (3.65); a program beyond a local limit does, status 2", () => {
    const x = io({ file: fileOf([BATCH_PROGRAM, NUMBER_ONE]) });
    assert.equal(main([], x.io), 1);
    const out = x.out.join("\n");
    assert.ok(!out.includes("INTERRUPTED"));
    assert.match(out, /PREMISE REJECTED {2}the delivery lacks T's publication\. No verdict\./);
    const y = io({ file: fileOf([LIMIT_PROGRAM, NUMBER_ONE]) });
    assert.equal(main([], y.io), 2);
    assert.match(y.out.join("\n"), /INTERRUPTED by a local limit/);
  });

  test("a fixture that cannot be read stops locally with status 2, not as a negative verification", () => {
    const x = io();
    const broken = { ...x.io, read: (f: Fixture) => { if (f === "roster") throw new Error("missing"); return x.io.read(f); } };
    assert.throws(() => main([], broken), /missing/);
  });
});
