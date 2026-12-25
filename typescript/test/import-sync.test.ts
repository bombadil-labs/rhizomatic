// Proof tests for withdrawn-match warnings, declarative draft sync, list --count/--dump, 200-step randomized sync, and ALG2.md.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { encodeAssertion, GENERATION, PROFILE, sha256, signAssertion } from "../src/assertion.ts";
import { rel, T } from "../src/author.ts";
import { hexOf, short } from "../src/cli/offline.ts";
import { planSync, type PreparedDraft } from "../src/cli/sync.ts";
import { localStore, storeStanding, type ContainerId } from "../src/store.ts";
import { makeKey } from "./helpers/store.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const CLI = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const utf8 = (s: string) => new TextEncoder().encode(s);

function withDir<T>(fn: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "rhizomatic-sync-"));
  try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
function cli(args: readonly string[], cwd: string) {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: "utf8", timeout: 60_000 });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}
function cliJson(args: readonly string[], cwd: string) {
  const r = cli(args, cwd);
  assert.equal(r.status, 0, `expected exit 0 for ${args.join(" ")}, got ${r.status}\nstderr: ${r.stderr}\nstdout: ${r.stdout}`);
  return { json: JSON.parse(r.stdout) as Record<string, unknown>, stderr: r.stderr };
}
const writeJson = (p: string, data: unknown): string => { writeFileSync(p, `${JSON.stringify(data, null, 2)}\n`); return p; };
const fileHash = (p: string): string => hexOf(sha256(readFileSync(p)));

function setupLab(dir: string) {
  const keysPath = join(dir, "keys.json");
  const { json: keyOut } = cliJson(["keys", "--out", keysPath], dir);
  const keys = JSON.parse(readFileSync(keysPath, "utf8")) as Record<string, { seed: string; public: string }>;
  const other = makeKey();
  keys.other = { seed: hexOf(other.seed), public: hexOf(other.key) };
  writeFileSync(keysPath, `${JSON.stringify(keys, null, 2)}\n`, { mode: 0o600 });
  const pub = keyOut.publicKeys as { author: string; issuer: string; observer: string };
  const trust = { authority: "reader", choice: "01", accepted: [{ issuer: pub.issuer, observer: pub.observer }] };
  const cfgPath = writeJson(join(dir, "config.json"), {
    store: "./lab.sqlite", keys: "./keys.json",
    containers: { lab: { source: "lab", boundary: "01" }, archive: { source: "archive", boundary: "02" } },
    trust,
  });
  return { keysPath, cfgPath, pub, otherPub: hexOf(other.key), storePath: join(dir, "lab.sqlite") };
}

const stateDraft = (state: string, author = "author") => ({
  author,
  pointers: [
    { role: "job", target: { kind: "entity", name: "aa01" }, context: null },
    { role: "state", target: { kind: "text", value: state }, context: null },
  ],
});

describe("Item 1: warn and refuse when import --draft matches a withdrawn assertion", () => {
  test("detects withdrawn match, prints warning and withdrawnMatches JSON, exits 3 without writing, allows with --allow-withdrawn", () => {
    withDir((dir) => {
      const { cfgPath, storePath } = setupLab(dir);
      const readyDraft = stateDraft("ready"), runningDraft = stateDraft("running");
      const imp1 = cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", writeJson(join(dir, "d1.json"), [readyDraft])], dir);
      const readyRef = (imp1.json.refs as string[])[0]!;

      // Outsider withdrawal does NOT count: re-importing ready succeeds with exit 0 and no warning.
      cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", writeJson(join(dir, "out-neg.json"), [
        { author: "other", pointers: [{ role: "negates", target: { kind: "ref", address: readyRef }, context: null }] },
      ])], dir);
      const afterOutsider = cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", writeJson(join(dir, "d1b.json"), [readyDraft])], dir);
      assert.equal("withdrawnMatches" in afterOutsider.json, false);
      assert.doesNotMatch(afterOutsider.stderr, /warning: draft/);

      // Same-author withdrawal of ready.
      const negImp = cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", writeJson(join(dir, "neg.json"), [
        { author: "author", pointers: [{ role: "negates", target: { kind: "ref", address: readyRef }, context: null }] },
      ])], dir);
      const negRef = (negImp.json.refs as string[])[0]!;
      const revBefore = negImp.json.rev as number;
      const hashBefore = fileHash(storePath);

      // Re-import [runningDraft, readyDraft]: refuses with exit 3, prints warning + JSON withdrawnMatches, writes NOTHING (runningDraft does NOT land).
      const mixedPath = writeJson(join(dir, "mixed.json"), [runningDraft, readyDraft]);
      const refused = cli(["import", "--config", cfgPath, "--container", "lab", "--draft", mixedPath], dir);
      assert.equal(refused.status, 3, `expected exit 3, got ${refused.status}: ${refused.stderr}`);
      assert.match(refused.stderr, new RegExp(`draft\\[1\\].*${readyRef}.*${negRef}`));
      const refusedJson = JSON.parse(refused.stdout) as { created: boolean; rev: number; withdrawnMatches: { index: number; ref: string; withdrawnBy: string[] }[] };
      assert.equal(refusedJson.created, false);
      assert.equal(refusedJson.rev, revBefore);
      assert.deepEqual(refusedJson.withdrawnMatches, [{ index: 1, ref: readyRef, withdrawnBy: [negRef] }]);
      assert.equal(fileHash(storePath), hashBefore, "refused import must write nothing to store");
      const listCheck = cliJson(["list", "--config", cfgPath], dir).json.containers as { name: string; head: number }[];
      assert.equal(listCheck.find((c) => c.name === "lab")?.head, revBefore);

      // With --allow-withdrawn: still warns and outputs withdrawnMatches, exits 0, adds runningDraft while ready stays withdrawn.
      const allowed = cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", mixedPath, "--allow-withdrawn"], dir);
      assert.match(allowed.stderr, new RegExp(`draft\\[1\\].*${readyRef}.*${negRef}`));
      assert.deepEqual(allowed.json.withdrawnMatches, [{ index: 1, ref: readyRef, withdrawnBy: [negRef] }]);
      assert.equal(allowed.json.bodiesAdded, 1);
      assert.equal(allowed.json.rev, revBefore + 1);

      // Withdrawing the withdrawal reinstates ready: re-importing ready now succeeds cleanly with no warning.
      cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", writeJson(join(dir, "unneg.json"), [
        { author: "author", pointers: [{ role: "negates", target: { kind: "ref", address: negRef }, context: null }] },
      ])], dir);
      const reinstated = cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", writeJson(join(dir, "d1c.json"), [readyDraft])], dir);
      assert.equal("withdrawnMatches" in reinstated.json, false);
      assert.doesNotMatch(reinstated.stderr, /warning: draft/);
    });
  });
});

describe("Item 2: import --draft --sync (cycles, idempotence, isolation, guards, dry-run)", () => {
  test("ready -> running -> ready three times round verified at every revision by a record program, plus idempotence and dry-run", () => {
    withDir((dir) => {
      const { cfgPath, storePath } = setupLab(dir);
      const readyPath = writeJson(join(dir, "ready.json"), [stateDraft("ready")]);
      const runningPath = writeJson(join(dir, "running.json"), [stateDraft("running")]);
      const progPath = join(dir, "state.cbor");
      cliJson(["author", "--spec", writeJson(join(dir, "state.json"), {
        records: [{ name: "st", from: "lab", head: "job", fields: { job: ["job", "entity"], state: ["state", "text"] } }],
        outputs: [{ name: "states", type: T.set(T.record({ job: T.entity, ref: T.ref, state: T.text })), relation: rel("st", "rows") }],
      }), "--out", progPath], dir);
      const runIn = writeJson(join(dir, "in.json"), { arguments: {}, slots: { lab: ["lab"] }, answers: ["states"], batch: true });

      // Dry-run on empty container writes nothing.
      const dry0 = cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", readyPath, "--sync", "--dry-run"], dir);
      assert.equal(dry0.json.dryRun, true);
      assert.equal(dry0.json.wouldWrite, true);
      assert.equal((dry0.json.additions as string[]).length, 1);
      assert.deepEqual(dry0.json.revivals, []);
      assert.deepEqual(dry0.json.withdrawals, []);
      const listEmpty = cliJson(["list", "--config", cfgPath], dir).json.containers as { name: string; head: number | null }[];
      assert.equal(listEmpty.find((c) => c.name === "lab")?.head, null);

      // 3 full cycles: ready -> running -> ready -> running -> ready -> running -> ready (7 revisions).
      const sequence = ["ready", "running", "ready", "running", "ready", "running", "ready"] as const;
      const revs: number[] = [];
      for (let step = 0; step < sequence.length; step += 1) {
        const want = sequence[step]!;
        const draftFile = want === "ready" ? readyPath : runningPath;
        if (step > 0) {
          // Verify dry-run before sync writes nothing (head rev & SQLite file hash unchanged) and reports withdrawal role & summary.
          const headBeforeDry = revs[revs.length - 1]!;
          const hashBeforeDry = fileHash(storePath);
          const dry = cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", draftFile, "--sync", "--dry-run"], dir);
          assert.equal(dry.json.dryRun, true);
          assert.equal(dry.json.rev, headBeforeDry);
          const ws = dry.json.withdrawals as { ref: string; role: string; summary: string }[];
          assert.equal(ws.length, 1);
          assert.equal(ws[0]?.role, "job");
          assert.match(ws[0]!.summary, /state=(ready|running)/);
          assert.equal(fileHash(storePath), hashBeforeDry, "--dry-run must not modify SQLite file");
        }
        const synced = cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", draftFile, "--sync"], dir);
        assert.equal(synced.json.created, true);
        const rev = synced.json.rev as number;
        revs.push(rev);
        if (step === 0) {
          assert.equal((synced.json.additions as string[]).length, 1);
          assert.deepEqual(synced.json.revivals, []);
          assert.deepEqual(synced.json.withdrawals, []);
        } else if (step === 1) {
          assert.equal((synced.json.additions as string[]).length, 1);
          assert.deepEqual(synced.json.revivals, []);
          assert.equal((synced.json.withdrawals as unknown[]).length, 1);
        } else {
          assert.deepEqual(synced.json.additions, []);
          assert.equal((synced.json.revivals as string[]).length, 1);
          assert.equal((synced.json.withdrawals as unknown[]).length, 1);
        }

        // Idempotence: second sync with the exact same file writes nothing and creates no revision!
        const hashAfterSync = fileHash(storePath);
        const again = cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", draftFile, "--sync"], dir);
        assert.equal(again.json.created, false);
        assert.equal(again.json.rev, rev);
        assert.equal(again.json.bodiesAdded, 0);
        assert.equal(again.json.proofsAdded, 0);
        assert.deepEqual(again.json.additions, []);
        assert.deepEqual(again.json.revivals, []);
        assert.deepEqual(again.json.withdrawals, []);
        assert.equal(fileHash(storePath), hashAfterSync, "idempotent sync must not modify SQLite file");
      }

      // Check EVERY committed revision 1..7 with the record program!
      for (let i = 0; i < sequence.length; i += 1) {
        const ran = cliJson(["run", "--config", cfgPath, "--program", progPath, "--input", runIn, "--rev", `lab=${revs[i]!}`], dir);
        const rows = (ran.json.result as { answer: { states: { state: string }[] } }).answer.states;
        assert.deepEqual(rows.map((r) => r.state), [sequence[i]!], `rev ${revs[i]!} must stand only ${sequence[i]!}`);
      }
    });
  });

  test("sync leaves another author's assertions and another container alone", () => {
    withDir((dir) => {
      const { cfgPath } = setupLab(dir);
      const otherInLab = stateDraft("other-state", "other");
      const mineInLab = stateDraft("mine-v1", "author");
      const mineInArchive = stateDraft("archive-state", "author");
      const otherImp = cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", writeJson(join(dir, "o.json"), [otherInLab])], dir);
      const archImp = cliJson(["import", "--config", cfgPath, "--container", "archive", "--draft", writeJson(join(dir, "a.json"), [mineInArchive])], dir);
      cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", writeJson(join(dir, "m1.json"), [mineInLab]), "--sync"], dir);

      // Sync lab to mine-v2: withdraws mine-v1 only; leaves otherInLab and archive untouched.
      const mineV2 = stateDraft("mine-v2", "author");
      const s2 = cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", writeJson(join(dir, "m2.json"), [mineV2]), "--sync"], dir);
      assert.equal((s2.json.withdrawals as unknown[]).length, 1);

      const dumpLab = cliJson(["list", "--config", cfgPath, "--container", "lab", "--dump", "--role", "job"], dir).json as unknown as { ref: string; author: string }[];
      assert.equal(dumpLab.length, 2);
      assert.ok(dumpLab.some((d) => d.ref === (otherImp.json.refs as string[])[0]));
      const dumpArch = cliJson(["list", "--config", cfgPath, "--container", "archive", "--dump"], dir).json as unknown as { ref: string }[];
      assert.deepEqual(dumpArch.map((d) => d.ref), archImp.json.refs);

      // Even empty-file sync with --allow-mass-withdrawal leaves other author and archive alone!
      cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", writeJson(join(dir, "empty.json"), []), "--sync", "--allow-mass-withdrawal"], dir);
      const dumpLabAfter = cliJson(["list", "--config", cfgPath, "--container", "lab", "--dump", "--role", "job"], dir).json as unknown as { ref: string }[];
      assert.deepEqual(dumpLabAfter.map((d) => d.ref), otherImp.json.refs);
      const dumpArchAfter = cliJson(["list", "--config", cfgPath, "--container", "archive", "--dump"], dir).json as unknown as { ref: string }[];
      assert.deepEqual(dumpArchAfter.map((d) => d.ref), archImp.json.refs);
    });
  });

  test("mass-withdrawal guard (>10 AND >20%) and empty-file guard refuse without --allow-mass-withdrawal", () => {
    withDir((dir) => {
      const { cfgPath, storePath } = setupLab(dir);
      const mkDrafts = (n: number) => Array.from({ length: n }, (_, i) => ({
        author: "author", pointers: [{ role: "item", target: { kind: "text", value: `v${i}` }, context: null }],
      }));
      const emptyPath = writeJson(join(dir, "empty.json"), []);

      // Empty file refused even on an empty container without --allow-mass-withdrawal.
      const emp0 = cli(["import", "--config", cfgPath, "--container", "lab", "--draft", emptyPath, "--sync"], dir);
      assert.equal(emp0.status, 1);
      assert.match(emp0.stderr, /empty draft file.*--allow-mass-withdrawal/);

      // Populate 55 assertions.
      const all55 = mkDrafts(55);
      cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", writeJson(join(dir, "d55.json"), all55), "--sync"], dir);

      // Empty file refused with 55 assertions and writes nothing.
      const h55 = fileHash(storePath);
      const emp55 = cli(["import", "--config", cfgPath, "--container", "lab", "--draft", emptyPath, "--sync"], dir);
      assert.equal(emp55.status, 1);
      assert.equal(fileHash(storePath), h55);

      // Removing 12 of 55 (12 > 10 AND 12/55 = 21.8% > 20%) is REFUSED with counts and writes nothing.
      const keep43Path = writeJson(join(dir, "d43.json"), all55.slice(0, 43));
      const massRefused = cli(["import", "--config", cfgPath, "--container", "lab", "--draft", keep43Path, "--sync"], dir);
      assert.equal(massRefused.status, 1);
      assert.match(massRefused.stderr, /12 of 55.*--allow-mass-withdrawal/);
      assert.equal(fileHash(storePath), h55);

      // Removing 11 of 55 (11 > 10, but 11/55 = 20.0% is NOT > 20%) is ALLOWED without flag!
      const keep44Path = writeJson(join(dir, "d44.json"), all55.slice(0, 44));
      const ok20 = cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", keep44Path, "--sync"], dir);
      assert.equal((ok20.json.withdrawals as unknown[]).length, 11);

      // Now 44 stand: removing 10 (10 is NOT > 10, even though 10/44 > 20%) is ALLOWED without flag!
      const keep34Path = writeJson(join(dir, "d34.json"), all55.slice(0, 34));
      const ok10 = cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", keep34Path, "--sync"], dir);
      assert.equal((ok10.json.withdrawals as unknown[]).length, 10);

      // With --allow-mass-withdrawal, removing 20 of 34 succeeds.
      const keep14Path = writeJson(join(dir, "d14.json"), all55.slice(0, 14));
      const forced = cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", keep14Path, "--sync", "--allow-mass-withdrawal"], dir);
      assert.equal((forced.json.withdrawals as unknown[]).length, 20);

      // Flag misuse refusals.
      assert.equal(cli(["import", "--config", cfgPath, "--container", "lab", "--draft", keep14Path, "--dry-run"], dir).status, 2);
      assert.equal(cli(["import", "--config", cfgPath, "--container", "lab", "--draft", keep14Path, "--sync", "--allow-withdrawn"], dir).status, 2);
    });
  });
});

describe("Item 3: list --container --count and --dump, round-trip to --sync, and stderr escaping", () => {
  test("--count at head and historical --rev, --dump with --role/--limit, --dump -> --sync no-op, and safeText stderr escaping", () => {
    withDir((dir) => {
      const { cfgPath, pub, otherPub, storePath } = setupLab(dir);
      const ctrlRole = "bad\x1b[31m\u202erole\nline";
      const d1 = [
        { author: "author", authored: 1_700_000_000_000_000, pointers: [{ role: "metric", target: { kind: "number", numerator: 4, denominator: 5 }, context: null }] },
        { author: "author", pointers: [{ role: "metric", target: { kind: "time", microseconds: 1_700_000_001_000_000 }, context: null }] },
        { author: "author", pointers: [{ role: ctrlRole, target: { kind: "text", value: "ok\x1b[31m\nbell" }, context: null }] },
        { author: "other", pointers: [{ role: "note", target: { kind: "entity", name: "e001" }, context: "ctx" }] },
      ];
      const imp1 = cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", writeJson(join(dir, "d1.json"), d1)], dir);
      const refs1 = imp1.json.refs as string[];
      // Withdraw metric[1] at rev 2.
      cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", writeJson(join(dir, "w.json"), [
        { author: "author", pointers: [{ role: "negates", target: { kind: "ref", address: refs1[1]! }, context: null }] },
      ])], dir);

      // --count at rev 1: 4 standing, 0 withdrawn.
      const cnt1 = cliJson(["list", "--config", cfgPath, "--container", "lab", "--rev", "1", "--count"], dir);
      assert.equal(cnt1.json.standing, 4);
      assert.equal(cnt1.json.withdrawn, 0);
      assert.deepEqual(cnt1.json.byRole, { [ctrlRole]: 1, metric: 2, note: 1 });
      assert.deepEqual(cnt1.json.byAuthor, { [short(pub.author)]: 3, [short(otherPub)]: 1 });
      // Stderr must escape raw ESC, bidi, and newline, while JSON keeps raw string.
      assert.doesNotMatch(cnt1.stderr, /\x1b|\u202e/);
      assert.match(cnt1.stderr, /\\u001b.*\\u202e.*\\u000a/);
      // Dry-run withdrawal summary also escapes raw ESC and newline on stderr.
      const dryEsc = cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", writeJson(join(dir, "d-esc.json"), d1.slice(0, 1)), "--sync", "--dry-run"], dir);
      assert.doesNotMatch(dryEsc.stderr, /\x1b|\u202e/);
      assert.match(dryEsc.stderr, /\\u001b/);

      // --count at head (rev 2): 4 standing (3 non-withdrawals + 1 standing negates), 1 withdrawn.
      const cnt2 = cliJson(["list", "--config", cfgPath, "--container", "lab", "--count"], dir);
      assert.equal(cnt2.json.rev, 2);
      assert.equal(cnt2.json.standing, 4);
      assert.equal(cnt2.json.withdrawn, 1);
      assert.deepEqual(cnt2.json.byRole, { [ctrlRole]: 1, metric: 1, negates: 1, note: 1 });

      // --dump --role metric --limit 1
      const dumpRole = cliJson(["list", "--config", cfgPath, "--container", "lab", "--rev", "1", "--dump", "--role", "metric", "--limit", "1"], dir);
      const arrRole = dumpRole.json as unknown as { ref: string; author: string; pointers: { role: string }[] }[];
      assert.equal(arrRole.length, 1);
      assert.equal(arrRole[0]?.pointers[0]?.role, "metric");
      assert.equal(arrRole[0]?.author, pub.author);
      assert.match(dumpRole.stderr, /limited to 1/);

      // Single-author container: --dump output given back to import --draft --sync writes NOTHING!
      cliJson(["import", "--config", cfgPath, "--container", "archive", "--draft", writeJson(join(dir, "arch.json"), d1.slice(0, 3)), "--sync"], dir);
      cliJson(["import", "--config", cfgPath, "--container", "archive", "--draft", writeJson(join(dir, "arch2.json"), d1.slice(0, 2)), "--sync"], dir);
      const dumpArch = cli(["list", "--config", cfgPath, "--container", "archive", "--dump"], dir);
      assert.equal(dumpArch.status, 0);
      const dumpPath = join(dir, "dump-archive.json");
      writeFileSync(dumpPath, dumpArch.stdout);
      const hashBefore = fileHash(storePath);
      const syncBack = cliJson(["import", "--config", cfgPath, "--container", "archive", "--draft", dumpPath, "--sync"], dir);
      assert.equal(syncBack.json.created, false);
      assert.equal(syncBack.json.bodiesAdded, 0);
      assert.equal(syncBack.json.proofsAdded, 0);
      assert.deepEqual(syncBack.json.additions, []);
      assert.deepEqual(syncBack.json.revivals, []);
      assert.deepEqual(syncBack.json.withdrawals, []);
      assert.equal(fileHash(storePath), hashBefore, "--dump fed back to --sync must write nothing");

      // Editing a dumped assertion and giving it back to import --draft succeeds.
      const parsedDump = JSON.parse(dumpArch.stdout) as { ref: string; author: string; pointers: { role: string; target: unknown; context: string | null }[] }[];
      const edited = [{ ...parsedDump[0]!, pointers: [{ role: "edited", target: { kind: "text", value: "updated" }, context: null }] }];
      const impEdited = cliJson(["import", "--config", cfgPath, "--container", "archive", "--draft", writeJson(join(dir, "edited.json"), edited)], dir);
      assert.equal(impEdited.json.created, true);
      assert.equal(impEdited.json.bodiesAdded, 1);

      // Flag misuse checks on list.
      assert.equal(cli(["list", "--config", cfgPath, "--container", "lab"], dir).status, 2);
      assert.equal(cli(["list", "--config", cfgPath, "--container", "lab", "--count", "--dump"], dir).status, 2);
      assert.equal(cli(["list", "--config", cfgPath, "--container", "lab", "--count", "--role", "metric"], dir).status, 2);
    });
  });
});

describe("Randomized 200-step sync proof (fixed seed, 12 assertions)", () => {
  test("every step converges to the exact target standing set, stays idempotent, and preserves other author", () => {
    withDir((dir) => {
      const store = localStore(join(dir, "rand.sqlite"));
      try {
        const author = makeKey(), other = makeKey();
        const cid: ContainerId = { source: utf8("lab"), boundary: Uint8Array.of(0x01) };

        // Seed one bystander assertion by `other` that must always stand.
        const bysEnc = encodeAssertion({ generation: GENERATION, profile: PROFILE, author: other.key, authored: null, lower: null, upper: null, pointers: [{ role: "bystander", target: { kind: "text", value: "keep" }, context: null }] });
        assert.equal(bysEnc.ok, true);
        const bysSig = signAssertion(bysEnc.bytes, "author", other.seed);
        assert.equal(bysSig.ok, true);
        assert.equal(store.importItems(cid, [bysEnc.bytes, bysSig.proof]).ok, true);
        const bystanderHex = hexOf(bysEnc.ref);

        // Build 12 distinct candidate assertions by `author`.
        const universe: PreparedDraft[] = Array.from({ length: 12 }, (_, i) => {
          const enc = encodeAssertion({
            generation: GENERATION, profile: PROFILE, author: author.key, authored: null, lower: null, upper: null,
            pointers: [{ role: "item", target: { kind: "number", numerator: BigInt(i), denominator: 1n }, context: null }],
          });
          assert.equal(enc.ok, true);
          const sig = signAssertion(enc.bytes, "author", author.seed);
          assert.equal(sig.ok, true);
          return { index: i, ref: enc.ref, refHex: hexOf(enc.ref), author: author.key, items: [enc.bytes, sig.proof] };
        });

        let seed = 0x5eed2026 >>> 0;
        const nextBit = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) & 1; };

        for (let step = 0; step < 200; step += 1) {
          const target = universe.filter(() => nextBit() === 1);
          const wantRefs = target.map((d) => d.refHex).sort();
          const planned = planSync(store, cid, store.head(cid), target, author, true);
          assert.equal(planned.ok, true, `step ${step} planSync failed: ${planned.ok ? "" : planned.reason}`);
          if (planned.plan.items.length > 0) {
            const imp = store.importItems(cid, planned.plan.items);
            assert.equal(imp.ok, true, `step ${step} importItems failed`);
          }
          const head = store.head(cid)!;
          const check = storeStanding({ store, container: cid, revision: head.revision, all: true });
          assert.equal(check.ok, true, `step ${step} storeStanding failed`);
          const gotAuthor = check.standing
            .filter((a) => hexOf(a.author) === hexOf(author.key) && a.pointers[0]?.role !== "negates")
            .map((a) => hexOf(a.ref)).sort();
          assert.deepEqual(gotAuthor, wantRefs, `step ${step} standing set mismatch`);
          assert.ok(check.standing.some((a) => hexOf(a.ref) === bystanderHex), `step ${step} bystander lost`);

          // Idempotence check every 10 steps (plus final step).
          if (step % 10 === 0 || step === 199) {
            const noop = planSync(store, cid, head, target, author, true);
            assert.equal(noop.ok, true);
            assert.equal(noop.plan.items.length, 0, `step ${step} repeat sync must be a no-op`);
            assert.equal(noop.plan.additions.length, 0);
            assert.equal(noop.plan.revivals.length, 0);
            assert.equal(noop.plan.withdrawals.length, 0);
          }
        }
      } finally { store.close(); }
    });
  });
});

describe("ALG2.md sync section", () => {
  test('ALG2.md "Keep a container in step with your files" covers all 10 targets, repairs, result.answer and runs verbatim', () => {
    const alg2 = readFileSync(join(ROOT, "ALG2.md"), "utf8");
    const m = alg2.match(/## Keep a container in step with your files\n[\s\S]*?(?=\n## )/);
    assert.notEqual(m, null, "ALG2.md must contain ## Keep a container in step with your files");
    const section = m![0];
    assert.match(section, /withdraw the withdrawal/);
    assert.match(section, /authored/);
    assert.match(section, /microseconds/);
    assert.match(section, /result\.answer/);
    for (const kind of ["bool", "number", "text", "bytes", "time", "entity", "ref", "key", "external", "occurrence"]) {
      assert.match(section, new RegExp(`kind: "${kind}"`), `ALG2.md section must show target kind ${kind}`);
    }
    const fence = section.match(/```sh\n([\s\S]*?)\n```/);
    assert.notEqual(fence, null, "section must contain a ```sh block");
    withDir((dir) => {
      const script = fence![1]!.replace(/WORK=\$\(mktemp -d\)/, `WORK=${JSON.stringify(dir)}`);
      const run = spawnSync("bash", ["-euo", "pipefail", "-c", script], { cwd: ROOT, encoding: "utf8", timeout: 120_000 });
      assert.equal(run.status, 0, `ALG2.md sync section failed:\nstderr:\n${run.stderr}\nstdout:\n${run.stdout}`);
      const dry = JSON.parse(readFileSync(join(dir, "dry.json"), "utf8")) as { dryRun: boolean; additions: string[] };
      const sync = JSON.parse(readFileSync(join(dir, "sync.json"), "utf8")) as { created: boolean; additions: string[] };
      const count = JSON.parse(readFileSync(join(dir, "count.json"), "utf8")) as { standing: number; withdrawn: number };
      const dump = JSON.parse(readFileSync(join(dir, "dump.json"), "utf8")) as unknown[];
      const ran = JSON.parse(readFileSync(join(dir, "run.json"), "utf8")) as { result: { answer: { states: { state: string }[] } } };
      assert.equal(dry.dryRun, true);
      assert.equal(dry.additions.length, 2);
      assert.equal(sync.created, true);
      assert.equal(count.standing, 2);
      assert.equal(count.withdrawn, 0);
      assert.equal(dump.length, 2);
      assert.equal(ran.result.answer.states[0]?.state, "ready");
    });
  });
});

describe("Entity text in --dump, --roles with --sync, and command --help", () => {
  test("--dump prints clean entity text (omits dirty), round-trips into --sync with no writes; --roles works with --sync; import/list --help list new options", () => {
    withDir((dir) => {
      const { cfgPath, storePath } = setupLab(dir);
      const rolesPath = writeJson(join(dir, "roles.json"), ["cites", "stance"]);
      const d1 = [
        { author: "author", pointers: [{ role: "cites", target: { kind: "entity", text: "study/alpha" }, context: null }, { role: "stance", target: { kind: "text", value: "supports" }, context: null }] },
        { author: "author", pointers: [{ role: "cites", target: { kind: "entity", name: "e001" }, context: null }, { role: "stance", target: { kind: "text", value: "raw" }, context: null }] },
      ];
      // --roles works with --sync (allows valid roles)
      const s1 = cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", writeJson(join(dir, "d1.json"), d1), "--sync", "--roles", rolesPath], dir);
      assert.equal(s1.json.created, true);
      assert.equal((s1.json.additions as string[]).length, 2);

      // --dump prints entity name + clean text (and name-only for non-UTF-8 e001)
      const dumpRes = cli(["list", "--config", cfgPath, "--container", "lab", "--dump"], dir);
      assert.equal(dumpRes.status, 0);
      const dumped = JSON.parse(dumpRes.stdout) as { pointers: { role: string; target: { kind: string; name?: string; text?: string } }[] }[];
      const targets = dumped.map((a) => a.pointers[0]!.target);
      const alpha = targets.find((t) => t.text === "study/alpha");
      assert.deepEqual(alpha, { kind: "entity", name: Buffer.from("study/alpha", "utf8").toString("hex"), text: "study/alpha" });
      const rawEnt = targets.find((t) => t.name === "e001");
      assert.deepEqual(rawEnt, { kind: "entity", name: "e001" });

      // Feeding --dump (containing entity text) back to --sync writes nothing!
      const dumpFile = join(dir, "dump.json");
      writeFileSync(dumpFile, dumpRes.stdout);
      const hashBefore = fileHash(storePath);
      const noop = cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", dumpFile, "--sync", "--roles", rolesPath], dir);
      assert.equal(noop.json.created, false);
      assert.deepEqual(noop.json.additions, []);
      assert.deepEqual(noop.json.revivals, []);
      assert.deepEqual(noop.json.withdrawals, []);
      assert.equal(fileHash(storePath), hashBefore);

      // --sync with --roles can still withdraw removed assertions (internal negates does not need to be in --roles)
      const s2 = cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", writeJson(join(dir, "d2.json"), [d1[0]]), "--sync", "--roles", rolesPath], dir);
      assert.equal(s2.json.created, true);
      assert.equal((s2.json.withdrawals as unknown[]).length, 1);

      // --sync with --roles refuses unknown role before writing anything
      const hashBeforeBad = fileHash(storePath);
      const bad = cli(["import", "--config", cfgPath, "--container", "lab", "--draft", writeJson(join(dir, "bad.json"), [
        { author: "author", pointers: [{ role: "typo", target: { kind: "text", value: "nope" }, context: null }] },
      ]), "--sync", "--roles", rolesPath], dir);
      assert.notEqual(bad.status, 0);
      assert.match(bad.stderr, /unknown role "typo"/);
      assert.equal(fileHash(storePath), hashBeforeBad);

      // import --help and list --help show all new options
      const impHelp = cli(["import", "--help"], dir);
      assert.equal(impHelp.status, 0);
      for (const opt of ["--roles", "--allow-withdrawn", "--sync", "--dry-run", "--allow-mass-withdrawal"]) {
        assert.ok(impHelp.stdout.includes(opt), `import --help missing ${opt}:\n${impHelp.stdout}`);
      }
      const listHelp = cli(["list", "--help"], dir);
      assert.equal(listHelp.status, 0);
      for (const opt of ["--container", "--rev", "--count", "--dump", "--role", "--limit"]) {
        assert.ok(listHelp.stdout.includes(opt), `list --help missing ${opt}:\n${listHelp.stdout}`);
      }
    });
  });
});
