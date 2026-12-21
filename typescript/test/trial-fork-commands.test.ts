// Slice 4.23 (docs/alg2/4-23-fork-two.md), evidence 1: the three fork commands of
// typescript/trials/handoff/fork.ts, their exact text and status, usage errors before any input,
// a missing fixture and an interrupted intake. The expected text is written here from the vectors,
// line by line, with the source of each value beside it; it is not a capture of the trial's output.
//
// Sources (see also ./trial-fork-fixture.ts and ./trial-handoff-commands.test.ts):
// - One c60fb884…, its publication ff3e561d… by J and Replay ef150741… (handoff §§1, 4); Two
//   61af2921…, 4,311 octets (handoff §1); Start 647 octets at 2e5459b5… (handoff §3); the edition
//   01 Ref 63b230fe… (lab-authority §1); the 5,910-octet pins table (handoff §6).
// - Two's Replay 90bb631c…, root 425, Basis 7,196, evaluation 11,634, Replay 98 (invocations §6,
//   basis §11, replay §11).
// - The readings and the decision (handoff §§1–2): O1 elapsedMs 1000 at position 1, E limitSeconds
//   4/5 = 800 ms, instruction 11; a stands and n withdraws b at 24; one surviving mapping at 27;
//   the threshold at 28 from the one differing octet 3633, 01 and 02 (program-bytes §13).
// - Reports (handoff §§3, 7): One → Two 506 at ceabf842…; loss 540 at b3050856… with
//   removedSupport (x, true, b); stop 506 at 906af38d…; the gap refusal 66 at 2f651451….
// - Work: One's check is 4.22's (64 digests, 21 questions; 48 and 47 on the reduced file); Two's
//   run 2 program lookups, 21 + 21 questions, 42 coverage lookups (41 on the gap), 15 row pairs;
//   62 digest lookups = 4 items + policy + 42 + 15 (61 and 60 found on the gap: 41 coverage, one
//   of them missing). One comparison: 2 result lookups; with Start 3 reports and 6 lookups.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";
import { ExecutionLimit } from "../src/restricted.ts";
import { Results } from "../trials/handoff/compare.ts";
import { T, TWO } from "../trials/handoff/choices.ts";
import { type ForkFixture, type ForkIo, main } from "../trials/handoff/fork.ts";
import { NUMBER_HEAVY, NUMBER_ONE } from "./members-fixture.ts";
import { CONTEXT, fileOf, PUBLISHED, ROOT, WITHDRAWAL } from "./trial-handoff-fixture.ts";
import { FORK, START, TWO_PROGRAM } from "./trial-fork-fixture.ts";

const FORK_TS = fileURLToPath(new URL("../trials/handoff/fork.ts", import.meta.url));
const run = (...args: string[]) => spawnSync(process.execPath, [FORK_TS, ...args], { cwd: fileURLToPath(ROOT), encoding: "utf8", timeout: 120_000 });
const text = (...blocks: (string | readonly string[])[]) => `${blocks.flat().join("\n")}\n`;

const HEAD = [
  "Fork One to Two offline · synthetic rehearsal of vectors/alg2/handoff.md §7",
  "  One and Two are rules. O1 is the measurement report.",
];
const PREPARED = [
  "Prepared  withheld member 21 (af3f0549…, archive A's observation of incoming negates at n)",
  "          once, before intake, and gave only the resulting 53-member file to both readers",
];
const sender = (file: string) => ["From the sender", file];
const FULL_FILE = "  file 0    41,847 octets, 54 members, sha256 fe562ead…";
const REDUCED_FILE = "  file 0    41,542 octets, 53 members, sha256 16f1de7e…";
const reader = (start: boolean) => [
  "From the reader T",
  "  One       c60fb884… under publication ff3e561d… by J, Replay ef150741… expected",
  "  Two       61af2921… chosen directly, no publication. Supplied apart from the file:",
  "            4,311 octets, sha256 61af2921…, expected 4,311 at 61af2921…",
  ...(start ? ["  Start     647 octets, sha256 2e5459b5…: a supplied result with a stipulated origin"] : []),
  "  shared    report O1, budget E, use \"report\", roster by J at 63b230fe…, J as mapper,",
  "            K for coverage, J as observer, T's 5,910-octet observation table",
  "  grants    check One (repeat yes), run Two (yes, --run-two); no new run of One",
];
const ONE_VERIFIED = [
  "Check One",
  `  VERIFIED  the prior Replay ${PUBLISHED.replay[1]}`,
  "            reproduces from this evidence under T's choices for One.",
];
const ONE_UNVERIFIED = [
  "Check One",
  "  NOT VERIFIED  the prior Replay does not reproduce from this evidence under T's choices.",
  "  This gives no verdict, no claim that anything is absent and no refusal site.",
];
const TWO_DONE = [
  "Run Two",
  `  granted, completed: Replay ${FORK.twoReplay[1]}`,
  "  new items  root 425, Basis 7,196, evaluation 11,634 and Replay 98 octets.",
  "             The root pins 61af2921… with no publication. No new file and no file digest.",
  "  reused     T's 21 observation pins, the file's 21 recorded answers, 42 coverage bodies",
  "             and 42 recorded proofs, the policy from the file, the roster and its proof.",
  "  not used   One's publication and its proof, One's recorded outputs and its verification.",
];
const TWO_REFUSED = [
  "Run Two",
  `  granted, refused incomplete at instructions[24]: 66-octet refusal, sha256 ${FORK.refusal[1]}`,
  "  the run looked up af3f0549… and the evidence lacks it",
  "  This is Two's own outcome. It does not explain the check of One.",
];
const RULES = [
  "What each rule says at Withdraw",
  "  budget    O1 elapsedMs 1000 against E limitSeconds 4/5 (= 800 ms), instruction 11:",
  "            1000 ms > 800 ms under One, 1000 ms > 800 ms under Two",
  "  standing  a kept and b withdrawn by n under One; a kept and b withdrawn under Two (instruction 24)",
  "  count     1 surviving mapping under One, 1 under Two (instruction 27)",
  "  programs  4,311 octets each, equal except octet 3633: 01 in One, 02 in Two",
  "            handoff §2 reads that octet as the threshold numerator at instruction 28: at least 1 for One, 2 for Two",
  "  threshold met under One, not met under Two",
  "  first changed result  instruction 28: 1 row under One, 0 rows under Two;",
  "            instructions 0–27 give equal results, empty relations included",
  "  One       verdict true, support a (mapping d321507d…)",
  "  Two       no verdict, no support. Both labels are present and empty.",
  "            An empty result is a success: not a false verdict and not a refusal. Two still finds",
  "            the run over budget and still keeps mapping a. It requires two mappings, so it emits nothing.",
];
const checked = (octets: string, digest: string) => [
  `  report    ${octets} octets, sha256 ${digest}`,
  "  check     verified against T's expected sides; equal to the report T expected",
];
const OTHERS = "            the other 5 relations empty. Unit \"mapping Ref\", labels verdicts and support";
const COMPARISON = [
  "Comparison One → Two at Withdraw (chapter 12)",
  "  changes   removedVerdicts = {(x, true)}",
  OTHERS,
  ...checked("506", FORK.oneToTwo[1]),
];
const START_BLOCK = [
  "Start to Withdraw (Start is supplied; its origin is stipulated, its run is not reproduced)",
  "  One       Start stipulated as One's result at Start, under One's pin",
  "  changes   removedSupport = {(x, true, b)}",
  OTHERS,
  ...checked("540", FORK.loss[1]),
  "  One keeps its alert after losing witness b.",
  "  Two       the same item stipulated separately as Two's result at Start, under Two's pin",
  "  changes   removedVerdicts = {(x, true)}",
  OTHERS,
  ...checked("506", FORK.stop[1]),
  "  Two's verdict disappeared, so its change names no lost witness. Neither check reproduces Start or Restore.",
];
const NO_COMPARISON = "Comparison  none: One is not verified, so no successful One side is available.";
const LIMITS = [
  "Limits of this result",
  "  T adopts these choices for this synthetic exercise only. The fork is supplied, so authoring is untested.",
  "  No comparison here infers why a set changed. The changed threshold is read from the programs.",
];
const work = (file: string, members: number, check: string, coverage: number, digests: string, compare: string) => [
  `Work  intake once: 1 delivery, ${file} octets, ${members} members inspected, ${members} index entries`,
  `      check One  ${check}, 21 question lookups`,
  `      run Two    2 program lookups, 21 pin and 21 answer questions, ${coverage} coverage lookups, 15 row pairs;`,
  `                 ${digests} in all`,
  `      compare    ${compare}`,
];

const EXPECTED = {
  fork: text(HEAD, sender(FULL_FILE), reader(false), ONE_VERIFIED, TWO_DONE, RULES, COMPARISON, LIMITS,
    work("41,847", 54, "64 digest lookups (64 candidates)", 42, "62 digest lookups (62 candidates)", "1 report, 1 verification, 2 result lookups (2 views)")),
  start: text(HEAD, sender(FULL_FILE), reader(true), ONE_VERIFIED, TWO_DONE, RULES, COMPARISON, START_BLOCK, LIMITS,
    work("41,847", 54, "64 digest lookups (64 candidates)", 42, "62 digest lookups (62 candidates)", "3 reports, 3 verifications, 6 result lookups (6 views)")),
  gap: text(HEAD, PREPARED, sender(REDUCED_FILE), reader(false), ONE_UNVERIFIED, TWO_REFUSED, NO_COMPARISON, LIMITS.slice(0, 2),
    work("41,542", 53, "48 digest lookups (47 candidates)", 41, "61 digest lookups (60 candidates)", "0 reports, 0 verifications, 0 result lookups (0 views)")),
};

describe("the three documented fork commands", () => {
  test("command 1: One verified, Two completed, One → Two checked; status 0; the exact text", () => {
    const r = run("--run-two");
    assert.equal(r.status, 0);
    assert.equal(r.stdout, EXPECTED.fork);
  });
  test("command 2: with Start both comparisons from Start are checked; status 0", () => {
    const r = run("--run-two", "--with-start");
    assert.equal(r.status, 0);
    assert.equal(r.stdout, EXPECTED.start);
  });
  test("command 3: the gap for both readers; One unverified, Two refuses at 24, no comparison; status 1", () => {
    const r = run("--run-two", "--without-archive-observation");
    assert.equal(r.status, 1);
    assert.equal(r.stdout, EXPECTED.gap);
    for (const s of ["  verdict", "changes", "standing", "report    ", "What each rule says"]) assert.ok(!r.stdout.includes(s), s);
  });
  test("either flag order gives the same text; the commands are deterministic", () => {
    assert.equal(run("--with-start", "--run-two").stdout, EXPECTED.start);
    assert.equal(run("--without-archive-observation", "--run-two").stdout, EXPECTED.gap);
    assert.equal(run("--run-two").stdout, run("--run-two").stdout);
  });
});

describe("usage, missing inputs and interruption", () => {
  const io = (files: Partial<Record<ForkFixture, Uint8Array | null>> = {}) => {
    const out: string[] = [];
    const err: string[] = [];
    const reads: ForkFixture[] = [];
    const all: Record<ForkFixture, Uint8Array | null> = {
      file: WITHDRAWAL, pins: CONTEXT.pins, roster: CONTEXT.roster, rosterProof: CONTEXT.rosterProof, publicationProof: CONTEXT.publicationProof,
      two: TWO_PROGRAM, start: START, ...files,
    };
    const x: ForkIo = {
      read: (f, limit) => {
        reads.push(f);
        const b = all[f];
        if (b === null) throw new Error(`missing fixture ${f}`);
        return b.subarray(0, limit);
      },
      out: (l) => out.push(l),
      err: (l) => err.push(l),
    };
    return { out, err, reads, io: x };
  };

  test("unknown, repeated or missing options and the forbidden combination give status 2 before any input is read", () => {
    const cases = [[], ["--with-start"], ["--run-two", "--run-two"], ["--run-two", "--verbose"], ["--run-again"], ["--run-two", "--with-start", "--without-archive-observation"],
      ["--without-archive-observation", "--with-start", "--run-two"], ["run-two"], [""]];
    for (const argv of cases) {
      const x = io();
      assert.equal(main(argv, x.io), 2, argv.join(" "));
      assert.deepEqual([x.reads, x.out], [[], []], argv.join(" "));
      assert.match(x.err.join("\n"), /usage:/);
    }
    const r = run("--with-start");
    assert.deepEqual([r.status, r.stdout], [2, ""]);
  });

  test("Start is read only with --with-start: without it, the two other commands still work", () => {
    for (const [argv, status] of [[["--run-two"], 0], [["--run-two", "--without-archive-observation"], 1]] as const) {
      const x = io({ start: null });
      assert.equal(main(argv, x.io), status, argv.join(" "));
      assert.ok(!x.reads.includes("start"));
    }
    const x = io({ start: null });
    assert.throws(() => main(["--run-two", "--with-start"], x.io), /missing fixture start/);
  });

  test("a missing Two or 4.22 fixture stops locally; the command turns it into status 2", () => {
    for (const f of ["two", "file", "pins"] as const) {
      const x = io({ [f]: null });
      assert.throws(() => main(["--run-two"], x.io), new RegExp(`missing fixture ${f}`));
    }
  });

  test("each standalone read is bounded by its pinned size; a longer Two is not T's program", () => {
    const x = io({ two: new Uint8Array([...TWO_PROGRAM, 0]) });
    assert.equal(main(["--run-two"], x.io), 1);
    assert.match(x.out.join("\n"), /granted, not started: the supplied Two is not the program T chose\. No site\./);
    assert.match(x.out.join("\n"), /4,312 octets, sha256 [0-9a-f]{8}…, expected 4,311/);
  });

  test("an interrupted intake: INTERRUPTED, status 2, no run of Two and no comparison", () => {
    const x = io({ file: fileOf([NUMBER_ONE, NUMBER_HEAVY]) });
    assert.equal(main(["--run-two"], x.io), 2);
    const out = x.out.join("\n");
    assert.match(out, /INTERRUPTED by a local limit/);
    assert.match(out, /This is not a negative verification\./);
    assert.match(out, /granted, not started: the delivery was not admitted\. No site\./);
    assert.ok(!out.includes("NOT VERIFIED") && !out.includes("report    "));
  });

  test("a local stop during comparison gives no verdict or comparison", (t) => {
    const x = io();
    t.mock.method(Results.prototype, "lookup", () => { throw new ExecutionLimit("comparison interrupted"); });
    assert.equal(main(["--run-two"], x.io), 2);
    const out = x.out.join("\n");
    assert.match(out, /INTERRUPTED by a local limit: comparison interrupted/);
    assert.doesNotMatch(out, /VERIFIED|completed|refused|standing|verdict|Comparison/);
  });

  test("a failed comparison gives no account of the change", () => {
    const bad = { ...TWO.expect.two, candidates: TWO.expect.one.candidates };
    const x = io();
    assert.equal(main(["--run-two"], x.io, T, { ...TWO, expect: { ...TWO.expect, two: bad } }), 1);
    const out = x.out.join("\n");
    assert.match(out, /FAILED against T's expected sides/);
    assert.doesNotMatch(out, /What each rule says|first changed result|removedVerdicts|changed threshold/);

    // Only the expected Start → Two report is wrong. The other two checks still stand.
    const y = io();
    const reports = { ...TWO.expect.reports, stop: TWO.expect.reports.loss };
    assert.equal(main(["--run-two", "--with-start"], y.io, T, { ...TWO, expect: { ...TWO.expect, reports } }), 1);
    const lines = y.out.join("\n");
    assert.match(lines, /removedSupport/);
    assert.match(lines, /DIFFERENT FROM/);
    assert.equal(lines.match(/removedVerdicts/g)?.length, 1);
    assert.doesNotMatch(lines, /Two's verdict disappeared/);
  });

  test("a failed Start comparison for One prevents success even when Two checks out", () => {
    const x = io();
    const reports = { ...TWO.expect.reports, loss: TWO.expect.reports.stop };
    assert.equal(main(["--run-two", "--with-start"], x.io, T, { ...TWO, expect: { ...TWO.expect, reports } }), 1);
    const out = x.out.join("\n");
    assert.match(out, /DIFFERENT FROM/);
    assert.doesNotMatch(out, /removedSupport|One keeps its alert/);
    assert.match(out, /Two's verdict disappeared/);
    assert.equal(out.match(/removedVerdicts/g)?.length, 2);
  });

  test("a denied execution decision at the root prints the root with no site label", () => {
    const x = io();
    // Two's grant is kept; its decide authorizes only One's execution decision (pin and publication at []).
    const choices = { ...TWO, decisions: [T.decisions[0]!, ...TWO.decisions.slice(1)] };
    assert.equal(main(["--run-two"], x.io, T, choices), 1);
    const out = x.out.join("\n");
    assert.match(out, /granted, refused invalid-binding at the root \(no site\): \d+-octet refusal/);
    assert.doesNotMatch(out, /invalid-binding at \S*\[/);
    assert.match(out, /Comparison One → Two at Withdraw/);
    assert.match(out, /outcome   status/);
    assert.match(out, /FAILED against T's expected sides; DIFFERENT FROM the report T expected/);
  });
});
