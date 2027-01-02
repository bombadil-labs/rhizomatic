// Proof tests for withdrawn-match warnings, declarative draft sync, list --count/--dump, 200-step randomized sync, and typescript/README.md.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { encodeAssertion, GENERATION, localSigner, PROFILE, sha256, signAssertion, type KeySigner } from "../src/assertion.ts";
import { rel, T } from "../src/author.ts";
import { hexOf, short } from "../src/cli/offline.ts";
import { planSync, type PreparedDraft } from "../src/cli/sync.ts";
import { DEFAULT_LIMITS, ExecutionLimit } from "../src/limits.ts";
import { localStore, storeStanding, type ContainerId } from "../src/store.ts";
import { createCliHelper } from "./helpers/cli.ts";
import { makeBody, makeKey, sign } from "./helpers/store.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const utf8 = (s: string) => new TextEncoder().encode(s);

const { cli, cliJson, withDir, writeJson } = createCliHelper({ dirPrefix: "rhizomatic-sync-" });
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

  test("small-set guard: 2 or more withdrawals that are half or more of the set stop; one withdrawal passes", () => {
    withDir((dir) => {
      const { cfgPath, storePath } = setupLab(dir);
      const mk = (tag: string, n: number) => Array.from({ length: n }, (_, i) => ({
        author: "author", pointers: [{ role: "item", target: { kind: "text", value: `${tag}${i}` }, context: null }],
      }));
      const sync = (name: string, drafts: unknown, ...more: string[]) =>
        cli(["import", "--config", cfgPath, "--container", "lab", "--draft", writeJson(join(dir, `${name}.json`), drafts), "--sync", ...more], dir);
      // [set size, largest count that passes, smallest count that stops]
      for (const [n, pass, stop] of [[1, 1, null], [2, 1, 2], [5, 2, 3], [20, 9, 10]] as const) {
        const all = mk(`s${n}-`, n), other = mk(`o${n}-`, 1);
        assert.equal(sync(`all${n}`, all, "--allow-mass-withdrawal").status, 0);
        if (stop !== null) {
          const before = fileHash(storePath), cut = [...all.slice(0, n - stop), ...other];
          const refused = sync(`cut${n}`, cut);
          assert.equal(refused.status, 1, `${stop} of ${n} must stop`);
          assert.match(refused.stderr, new RegExp(`${stop} of ${n}.*--allow-mass-withdrawal`));
          assert.equal(fileHash(storePath), before);
          const dry = sync(`cut${n}`, cut, "--dry-run");
          assert.equal(dry.status, 0);
          assert.match(dry.stderr, /a run without --dry-run stops: .*edited assertion counts as withdrawn/);
          const shown = JSON.parse(dry.stdout) as { withdrawals: unknown[]; wouldRefuse: string | null };
          assert.equal(shown.withdrawals.length, stop);
          assert.match(shown.wouldRefuse ?? "", new RegExp(`${stop} of ${n}`));
          assert.equal(fileHash(storePath), before);
        }
        const kept = sync(`keep${n}`, [...all.slice(0, n - pass), ...other]);
        assert.equal(kept.status, 0, `${pass} of ${n} must pass`);
        assert.equal((JSON.parse(kept.stdout) as { withdrawals: unknown[] }).withdrawals.length, pass);
      }
      const fine = JSON.parse(sync("fine", mk("s20-", 11).concat(mk("o20-", 1)), "--dry-run").stdout) as { wouldRefuse: string | null };
      assert.equal(fine.wouldRefuse, null);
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

      // --dump --role metric --limit 1: cuts 2 -> 1, prints the 1 row JSON to stdout, says 1 left out on stderr, exits 4.
      const dumpRole = cli(["list", "--config", cfgPath, "--container", "lab", "--rev", "1", "--dump", "--role", "metric", "--limit", "1"], dir);
      assert.equal(dumpRole.status, 4);
      const arrRole = JSON.parse(dumpRole.stdout) as { ref: string; author: string; pointers: { role: string }[] }[];
      assert.equal(arrRole.length, 1);
      assert.equal(arrRole[0]?.pointers[0]?.role, "metric");
      assert.equal(arrRole[0]?.author, pub.author);
      assert.match(dumpRole.stderr, /1 left out by --limit 1/);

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
          return { index: i, ref: enc.ref, refHex: hexOf(enc.ref), author: author.key, headRole: "item", items: [enc.bytes, sig.proof] };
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

describe("typescript/README.md sync section", () => {
  test('typescript/README.md "Keep a container in step with your files" covers all 10 targets, repairs, result.answer and runs verbatim', () => {
    const alg2 = readFileSync(join(ROOT, "typescript/README.md"), "utf8");
    const m = alg2.match(/## Keep a container in step with your files\n[\s\S]*?(?=\n## )/);
    assert.notEqual(m, null, "typescript/README.md must contain ## Keep a container in step with your files");
    const section = m![0];
    assert.match(section, /withdraw the withdrawal/);
    assert.match(section, /authored/);
    assert.match(section, /microseconds/);
    assert.match(section, /result\.answer/);
    for (const kind of ["bool", "number", "text", "bytes", "time", "entity", "ref", "key", "external", "occurrence"]) {
      assert.match(section, new RegExp(`kind: "${kind}"`), `typescript/README.md section must show target kind ${kind}`);
    }
    const fence = section.match(/```sh\n([\s\S]*?)\n```/);
    assert.notEqual(fence, null, "section must contain a ```sh block");
    withDir((dir) => {
      const script = fence![1]!.replace(/WORK=\$\(mktemp -d\)/, `WORK=${JSON.stringify(dir)}`);
      const run = spawnSync("bash", ["-euo", "pipefail", "-c", script], { cwd: ROOT, encoding: "utf8", timeout: 120_000 });
      assert.equal(run.status, 0, `typescript/README.md sync section failed:\nstderr:\n${run.stderr}\nstdout:\n${run.stdout}`);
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
      for (const opt of ["--container", "--rev", "--count", "--dump", "--role", "--author", "--limit"]) {
        assert.ok(listHelp.stdout.includes(opt), `list --help missing ${opt}:\n${listHelp.stdout}`);
      }
      // S6: import --help states signing key, guard numbers, and reserved/negates scope.
      assert.match(impHelp.stdout, /author/);
      assert.match(impHelp.stdout, /rhizomatic\.\*/);
      assert.match(impHelp.stdout, /2 or more that are half or more, or > 10 that are > 20%/);
      assert.match(impHelp.stdout, /empty/);

      // S9: unknown container escapes control/bidi chars via safeName.
      const badCont = cli(["list", "--config", cfgPath, "--container", "bad\u202econt", "--count"], dir);
      assert.notEqual(badCont.status, 0);
      assert.match(badCont.stderr, /unknown container "bad\\u202econt"/);
    });
  });
});

describe("Review fixes M1, M2, S1-S5 and mutant-killing proofs", () => {
  test("M1 & S1: sync ignores rhizomatic.* declarations/publications, refuses reserved and negates drafts, and keeps run --pin working", () => {
    withDir((dir) => {
      const { cfgPath, pub, storePath } = setupLab(dir);
      // Author, import, and publish a program into "lab" (acting as director container).
      const specPath = writeJson(join(dir, "prog.json"), {
        records: [{ name: "st", from: "lab", head: "item", fields: { v: ["item", "number"] } }],
        outputs: [{ name: "items", type: T.set(T.record({ ref: T.ref, v: T.number })), relation: rel("st", "rows") }],
      });
      const progDrafts = join(dir, "prog.drafts.json");
      cliJson(["author", "--spec", specPath, "--drafts", progDrafts, "--program-id", "myprog"], dir);
      cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", progDrafts], dir);
      const published = cliJson(["publish", "--config", cfgPath, "--container", "lab", "--program-id", "myprog"], dir);
      const pin = String(published.json.pin);

      // Import 30 lab drafts into the SAME container, then sync with only those 30 drafts.
      const labDrafts = Array.from({ length: 30 }, (_, i) => ({
        author: "author",
        pointers: [{ role: "item", target: { kind: "number", numerator: i, denominator: 1 }, context: null }],
      }));
      const labFile = writeJson(join(dir, "lab30.json"), labDrafts);
      cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", labFile], dir);
      const synced = cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", labFile, "--sync"], dir);
      assert.equal(synced.json.created, false);
      assert.deepEqual(synced.json.withdrawals, []);
      assert.deepEqual(synced.json.additions, []);
      assert.deepEqual(synced.json.revivals, []);

      // Published program pin STILL runs after sync!
      const inPath = writeJson(join(dir, "in.json"), { arguments: {}, slots: { lab: ["lab"] }, answers: ["items"], batch: true });
      const ran = cliJson(["run", "--config", cfgPath, "--pin", pin, "--from", "lab", "--publisher", pub.author, "--input", inPath], dir);
      assert.equal(((ran.json.result as { answer: { items: unknown[] } }).answer.items).length, 30);

      // Sync refuses a file containing a reserved rhizomatic.* head role without writing.
      const h1 = fileHash(storePath);
      const badRes = cli(["import", "--config", cfgPath, "--container", "lab", "--draft", writeJson(join(dir, "res.json"), [
        { author: "author", pointers: [{ role: "rhizomatic.program", target: { kind: "text", value: "x" }, context: null }] },
      ]), "--sync"], dir);
      assert.notEqual(badRes.status, 0);
      assert.match(badRes.stderr, /reserved head role.*author\/publish/);
      assert.equal(fileHash(storePath), h1);

      // S1: sync refuses a file containing a negates draft (even alongside its target) without writing.
      const badNeg = cli(["import", "--config", cfgPath, "--container", "lab", "--draft", writeJson(join(dir, "neg.json"), [
        labDrafts[0],
        { author: "author", pointers: [{ role: "negates", target: { kind: "ref", address: "00".repeat(32) }, context: null }] },
      ]), "--sync"], dir);
      assert.notEqual(badNeg.status, 0);
      assert.match(badNeg.stderr, /head role "negates"/);
      assert.equal(fileHash(storePath), h1);
    });
  });

  test("M2 & S2: 220-draft dump has no default limit (sync dry-run empty), explicit --limit exits 4 with count, --dump --author isolates one author", () => {
    withDir((dir) => {
      const { cfgPath, pub } = setupLab(dir);
      const drafts220 = Array.from({ length: 220 }, (_, i) => ({
        author: "author",
        pointers: [{ role: "row", target: { kind: "number", numerator: i, denominator: 1 }, context: null }],
      }));
      cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", writeJson(join(dir, "d220.json"), drafts220)], dir);

      // Dump without --limit returns all 220 rows and exits 0; sync dry-run gives empty plan.
      const dumped = cli(["list", "--config", cfgPath, "--container", "lab", "--dump"], dir);
      assert.equal(dumped.status, 0);
      const rows = JSON.parse(dumped.stdout) as unknown[];
      assert.equal(rows.length, 220);
      const dumpFile = join(dir, "dump220.json");
      writeFileSync(dumpFile, dumped.stdout);
      const dry = cliJson(["import", "--config", cfgPath, "--container", "lab", "--draft", dumpFile, "--sync", "--dry-run"], dir);
      assert.equal(dry.json.wouldWrite, false);
      assert.deepEqual(dry.json.additions, []);
      assert.deepEqual(dry.json.revivals, []);
      assert.deepEqual(dry.json.withdrawals, []);

      // Explicit --limit 50 prints 50 rows, exits 4, and says 170 left out on stderr.
      const cut = cli(["list", "--config", cfgPath, "--container", "lab", "--dump", "--limit", "50"], dir);
      assert.equal(cut.status, 4);
      assert.equal((JSON.parse(cut.stdout) as unknown[]).length, 50);
      assert.match(cut.stderr, /170 left out by --limit 50/);

      // S2: two-author container -> --dump --author (by name and by hex) filters to one author and feeds sync cleanly.
      cliJson(["import", "--config", cfgPath, "--container", "archive", "--draft", writeJson(join(dir, "two.json"), [
        { author: "author", pointers: [{ role: "note", target: { kind: "text", value: "mine" }, context: null }] },
        { author: "other", pointers: [{ role: "note", target: { kind: "text", value: "theirs" }, context: null }] },
      ])], dir);
      const byName = cli(["list", "--config", cfgPath, "--container", "archive", "--dump", "--author", "author"], dir);
      assert.equal(byName.status, 0);
      assert.equal((JSON.parse(byName.stdout) as { author: string }[]).length, 1);
      assert.equal((JSON.parse(byName.stdout) as { author: string }[])[0]!.author, pub.author);
      const byHex = cli(["list", "--config", cfgPath, "--container", "archive", "--dump", "--author", pub.author], dir);
      assert.equal(byHex.status, 0);
      assert.equal(byHex.stdout, byName.stdout);
      const filteredPath = join(dir, "mine.json");
      writeFileSync(filteredPath, byName.stdout);
      const syncMine = cliJson(["import", "--config", cfgPath, "--container", "archive", "--draft", filteredPath, "--sync"], dir);
      assert.equal(syncMine.json.created, false);
    });
  });

  test("S3, S4, S5: dry-run limit matches store, unsigned body gets missing author proof, and expectedHead refuses stale head", () => {
    withDir((dir) => {
      const store = localStore(join(dir, "unit.sqlite"));
      try {
        const author = makeKey();
        const cid: ContainerId = { source: utf8("lab"), boundary: Uint8Array.of(1) };
        const mkDraft = (n: number, idx = 0): PreparedDraft => {
          const enc = encodeAssertion({
            generation: GENERATION, profile: PROFILE, author: author.key, authored: null, lower: null, upper: null,
            pointers: [{ role: "k", target: { kind: "number", numerator: BigInt(n), denominator: 1n }, context: null }],
          });
          assert.ok(enc.ok);
          const sig = signAssertion(enc.bytes, "author", author.seed);
          assert.ok(sig.ok);
          return { index: idx, ref: enc.ref, refHex: hexOf(enc.ref), author: author.key, headRole: "k", items: [enc.bytes, sig.proof] };
        };
        const d0 = mkDraft(0, 0), d1 = mkDraft(1, 1);

        // S3: planSync checks candidate and suppliedOctets limits with the exact same ExecutionLimit message as store.importItems.
        let storeErr = "", planErr = "";
        try { store.importItems(cid, [...d0.items, ...d1.items], { candidates: 3 }); } catch (e) { storeErr = (e as Error).message; }
        try { planSync(store, cid, null, [d0, d1], author, false, { candidates: 3 }); } catch (e) {
          assert.ok(e instanceof ExecutionLimit); planErr = e.message;
        }
        assert.equal(planErr, storeErr);
        assert.equal(planErr, "run exceeds 3 candidates");

        // S4: body imported unsigned -> sync adds missing author proof (proofsAdded: 1, bodiesAdded: 0) then becomes no-op.
        const impBodyOnly = store.importItems(cid, [d0.items[0]!]);
        assert.ok(impBodyOnly.ok && impBodyOnly.bodiesAdded === 1 && impBodyOnly.proofsAdded === 0);
        const h1 = store.head(cid)!;
        const pProof = planSync(store, cid, h1, [d0], author, false);
        assert.ok(pProof.ok);
        assert.deepEqual(pProof.plan.additions, []);
        assert.equal(pProof.plan.items.length, 1);
        const addP = store.importItems(cid, pProof.plan.items, undefined, h1.revision);
        assert.ok(addP.ok && addP.created && addP.bodiesAdded === 0 && addP.proofsAdded === 1);
        const pAgain = planSync(store, cid, store.head(cid)!, [d0], author, false);
        assert.ok(pAgain.ok && pAgain.plan.items.length === 0);

        // S5: stale expectedHead (both non-null and null) refused inside write transaction with "head-changed".
        const staleNonNull = store.importItems(cid, [...d1.items], undefined, h1.revision);
        assert.deepEqual(staleNonNull, { ok: false, reason: "head-changed", member: null });
        const staleNull = store.importItems(cid, [...d1.items], undefined, null);
        assert.deepEqual(staleNull, { ok: false, reason: "head-changed", member: null });
      } finally { store.close(); }
    });
  });

  test("Mutant-killing cases m1, m3, m7, m8, m10", () => {
    withDir((dir) => {
      const store = localStore(join(dir, "mutants.sqlite"));
      try {
        const author = makeKey();
        const cid: ContainerId = { source: utf8("lab"), boundary: Uint8Array.of(9) };
        const mk = (role: string, val: string, idx = 0): PreparedDraft => {
          const enc = encodeAssertion({
            generation: GENERATION, profile: PROFILE, author: author.key, authored: null, lower: null, upper: null,
            pointers: [{ role, target: { kind: "text", value: val }, context: null }],
          });
          assert.ok(enc.ok);
          const sig = signAssertion(enc.bytes, "author", author.seed);
          assert.ok(sig.ok);
          return { index: idx, ref: enc.ref, refHex: hexOf(enc.ref), author: author.key, headRole: role, items: [enc.bytes, sig.proof] };
        };
        const a = mk("item", "alpha", 0), b = mk("item", "beta", 1), c = mk("item", "gamma", 2);

        // m10: duplicate drafts in file must be deduplicated (additions length 1, items length 2).
        const dupPlan = planSync(store, cid, null, [a, { ...a, index: 1 }], author, false);
        assert.ok(dupPlan.ok);
        assert.deepEqual(dupPlan.plan.additions, [a.refHex]);
        assert.equal(dupPlan.plan.items.length, 2);
        assert.ok(store.importItems(cid, dupPlan.plan.items).ok);

        // m1 & m8: unsigned canonical negates -> a does NOT suppress a; planSync withdrawing a adds the missing proof for that negates!
        const wCanon = encodeAssertion({
          generation: GENERATION, profile: PROFILE, author: author.key, authored: null, lower: null, upper: null,
          pointers: [{ role: "negates", target: { kind: "ref", address: a.ref }, context: null }],
        });
        assert.ok(wCanon.ok);
        assert.ok(store.importItems(cid, [wCanon.bytes]).ok);
        const stM1 = storeStanding({ store, container: cid, revision: store.head(cid)!.revision, refs: [a.ref] });
        assert.ok(stM1.ok);
        assert.equal(stM1.standing.length, 1, "m1: unsigned withdrawal must not suppress target");
        assert.equal(stM1.suppressors.size, 0);
        // Sync to [b] withdraws a by adding the proof for the existing unsigned wCanon (bodiesAdded=1 for b, proofsAdded=2 for b + wCanon)!
        const pM8 = planSync(store, cid, store.head(cid)!, [b], author, false);
        assert.ok(pM8.ok);
        const impM8 = store.importItems(cid, pM8.plan.items);
        assert.ok(impM8.ok && impM8.bodiesAdded === 1 && impM8.proofsAdded === 2);
        const stAfterM8 = storeStanding({ store, container: cid, revision: store.head(cid)!.revision, refs: [a.ref] });
        assert.ok(stAfterM8.ok && stAfterM8.standing.length === 0, "m8: proof for existing unsigned withdrawal must suppress a");

        // m3: a single signed withdrawal with TWO negates pointers at the same target b must deduplicate and suppress b cleanly.
        const wDup = encodeAssertion({
          generation: GENERATION, profile: PROFILE, author: author.key, authored: null, lower: null, upper: null,
          pointers: [
            { role: "negates", target: { kind: "ref", address: b.ref }, context: null },
            { role: "negates", target: { kind: "ref", address: b.ref }, context: null },
          ],
        });
        assert.ok(wDup.ok);
        const sDup = signAssertion(wDup.bytes, "author", author.seed);
        assert.ok(sDup.ok);
        assert.ok(store.importItems(cid, [wDup.bytes, sDup.proof]).ok);
        const stM3 = storeStanding({ store, container: cid, revision: store.head(cid)!.revision, refs: [b.ref] });
        assert.ok(stM3.ok, `m3: duplicate negates pointers in one source must not fail: ${stM3.ok ? "" : stM3.reason}`);
        assert.equal(stM3.standing.length, 0);

        // m7: two distinct signed withdrawals on c -> sync reviving c must withdraw BOTH suppressors so c stands.
        assert.ok(store.importItems(cid, [...c.items]).ok);
        for (const t of [100n, 200n]) {
          const w = encodeAssertion({
            generation: GENERATION, profile: PROFILE, author: author.key, authored: t, lower: null, upper: null,
            pointers: [{ role: "negates", target: { kind: "ref", address: c.ref }, context: null }],
          });
          assert.ok(w.ok);
          const s = signAssertion(w.bytes, "author", author.seed);
          assert.ok(s.ok);
          assert.ok(store.importItems(cid, [w.bytes, s.proof]).ok);
        }
        const stBeforeM7 = storeStanding({ store, container: cid, revision: store.head(cid)!.revision, refs: [c.ref] });
        assert.ok(stBeforeM7.ok && stBeforeM7.suppressors.get(c.refHex)?.length === 2);
        const pM7 = planSync(store, cid, store.head(cid)!, [c], author, false);
        assert.ok(pM7.ok);
        assert.deepEqual(pM7.plan.revivals, [c.refHex]);
        assert.ok(store.importItems(cid, pM7.plan.items).ok);
        const stAfterM7 = storeStanding({ store, container: cid, revision: store.head(cid)!.revision, refs: [c.ref] });
        assert.ok(stAfterM7.ok && stAfterM7.standing.length === 1, "m7: reviving c must withdraw both suppressors");
      } finally { store.close(); }
    });
  });

  test("storeStanding on a local store agrees with the response-byte path of a wrapped store", () => {
    withDir((dir) => {
      const path = join(dir, "direct.sqlite"), store = localStore(path), wrapped = { ...store };
      const cid: ContainerId = { source: utf8("lab"), boundary: Uint8Array.of(3) };
      const a = makeKey(), b = makeKey();
      type Query = Partial<Parameters<typeof storeStanding>[0]>;
      const outcome = (s: typeof store, q: Query) => {
        try { return storeStanding({ store: s, container: cid, revision: store.head(cid)!.revision, ...q }); } catch (e) {
          return { name: (e as Error).name, text: e instanceof ExecutionLimit ? ExecutionLimit.format(e) : (e as Error).message };
        }
      };
      const same = (q: Query) => { const got = outcome(store, q); assert.deepEqual(got, outcome(wrapped, q)); return got; };
      const standing = (q: Query) => { const r = same(q); assert.ok("ok" in r && r.ok); return r; };
      try {
        const target = (address: Uint8Array) => [{ role: "negates", target: { kind: "ref", address } as const, context: null }];
        const rich = makeBody({ author: a.key, authored: 5n, lower: 1n, upper: 9n, pointers: [
          { role: "number", target: { kind: "number", numerator: -(2n ** 80n), denominator: 3n }, context: null },
          { role: "bytes", target: { kind: "bytes", media: "x/y", contents: Uint8Array.of(0, 255) }, context: null },
          { role: "external", target: { kind: "external", scheme: "s", locator: "l", version: "" }, context: null },
          { role: "occurrence", target: { kind: "occurrence", address: new Uint8Array(32), position: 2n ** 64n }, context: "\u{1f33f}" },
          { role: "time", target: { kind: "time", microseconds: -1n }, context: null },
          { role: "bool", target: { kind: "bool", value: false }, context: null },
        ] });
        const mine = makeBody({ author: a.key, pointers: [{ role: "r", target: { kind: "text", value: "mine" }, context: null }] });
        const forged = makeBody({ author: b.key, pointers: [{ role: "r", target: { kind: "entity", name: utf8("e") }, context: null }] });
        const badProof = sign(forged.bytes, "author", b.seed); badProof[badProof.length - 1]! ^= 1;
        const no = makeBody({ author: a.key, pointers: target(mine.ref) }), yes = makeBody({ author: a.key, pointers: target(no.ref) });
        const outsider = makeBody({ author: b.key, pointers: target(rich.ref) });
        const add = (...items: Uint8Array[]) => { const r = store.importItems(cid, items); assert.ok(r.ok); return r.revision; };
        const all: Query = { all: true, checkSigned: [rich.ref, mine.ref, forged.ref, new Uint8Array(32)] };
        const refs = (q: Query) => standing(q).standing.map((x) => hexOf(x.ref)).sort();
        const expected = (...xs: { ref: Uint8Array }[]) => xs.map((x) => hexOf(x.ref)).sort();

        const first = add(rich.bytes, sign(rich.bytes, "author", a.seed), mine.bytes, sign(mine.bytes, "co-sign", b.seed), forged.bytes, badProof,
          outsider.bytes, sign(outsider.bytes, "author", b.seed));
        assert.deepEqual(standing(all).signed, new Set([hexOf(rich.ref)]));
        assert.deepEqual(refs(all), expected(rich, mine, forged, outsider));
        assert.deepEqual(standing(all).standing.find((x) => hexOf(x.ref) === hexOf(rich.ref))!.pointers, rich.body.pointers);
        add(no.bytes); assert.ok(refs(all).includes(hexOf(mine.ref)), "an unsigned negation suppresses nothing");
        add(sign(no.bytes, "author", a.seed));
        assert.deepEqual(refs(all), expected(rich, forged, outsider, no));
        add(yes.bytes, sign(yes.bytes, "author", a.seed));
        assert.deepEqual(refs(all), expected(rich, mine, forged, outsider, yes));
        assert.deepEqual(refs({ ...all, revision: first }), expected(rich, mine, forged, outsider));
        for (const q of [{ authors: [b.key, a.key] }, { refs: [mine.ref, new Uint8Array(32)] }, { refs: [new Uint8Array(32)] }]) standing(q);
        assert.deepEqual(same({ ...all, revision: new Uint8Array(32) }), { ok: false, reason: "incomplete" });

        for (const key of Object.keys(ExecutionLimit.ceilings)) for (const n of [0, 1, 7, 60, 400, 3_000]) same({ ...all, limits: { [key]: n } });
        // On an empty response the decoder needs more steps than construction, so a custom limit can stop only there.
        for (let steps = 0; steps < 200; steps += 1) same({ refs: [new Uint8Array(32)], limits: { steps } });
        assert.ok("text" in same({ ...all, limits: { itemOctets: 400 } }));
        let firstRead = true;
        assert.throws(() => storeStanding({ store, container: cid, revision: store.head(cid)!.revision, all: true,
          get limits() { if (!firstRead) return undefined; firstRead = false; return { itemOctets: 400 }; },
        }), ExecutionLimit);

        // The body fits the default item limit and its pointer response does not.
        const big = makeBody({ author: a.key, pointers: [{ role: "r", target: { kind: "text", value: "x".repeat(16_777_216 - 120) }, context: null }] });
        add(big.bytes);
        const stop = same({ refs: [big.ref] });
        assert.ok("text" in stop && /^limit itemOctets exceeded: a typed value item exceeds/.test(stop.text));

        // Five individually valid pointer responses together exceed the default output budget.
        const value = "x".repeat(Math.ceil(DEFAULT_LIMITS.outputOctets / 5));
        const batch = Array.from({ length: 5 }, (_, i) => {
          const item = makeBody({ author: a.key, authored: BigInt(i), pointers: [{ role: "r", target: { kind: "text", value }, context: null }] });
          add(item.bytes);
          return item.ref;
        });
        const exhausted = same({ refs: batch });
        assert.ok("text" in exhausted && /^limit itemOctets exceeded:/.test(exhausted.text));

        const own = store.query; let calls = 0;
        Object.assign(store, { query: (...args: Parameters<typeof own>) => { calls += 1; return own(...args).map(() => ({ kind: "missing" })); } });
        assert.deepEqual(outcome(store, { refs: [mine.ref] }), { ok: false, reason: "incomplete" });
        assert.equal(calls, 1, "a replaced query is the one asked");
        Object.assign(store, { query: own });

        const db = new DatabaseSync(path);
        try {
          db.prepare("UPDATE proofs SET bytes = ? WHERE bytes = ?").run(badProof, sign(rich.bytes, "author", a.seed));
          assert.deepEqual(same({ refs: [rich.ref], checkSigned: [rich.ref] }), { name: "StoreError", text: "stored proof hash mismatch" });
          db.prepare("UPDATE bodies SET bytes = ? WHERE ref = ?").run(mine.bytes, rich.ref);
          assert.match((same({ refs: [rich.ref] }) as { text: string }).text, /^stored body failed verification/);
        } finally { db.close(); }
      } finally { store.close(); }
    });
  });

  test("right-once-wrong-after non-local signer is refused on import and sync paths with nothing written", () => {
    withDir((dir) => {
      const store = localStore(join(dir, "flaky-sync.sqlite"));
      const cid: ContainerId = { source: utf8("res"), boundary: Uint8Array.of(1) };
      const k1 = makeKey();
      const k2 = makeKey();
      const loc1 = localSigner(k1.seed);
      const loc2 = localSigner(k2.seed);

      const mkBody = (label: string) => {
        const enc = encodeAssertion({
          generation: GENERATION, profile: PROFILE, author: loc1.key, authored: null, lower: null, upper: null,
          pointers: [{ role: "note", target: { kind: "text", value: label }, context: null }],
        });
        assert.ok(enc.ok);
        return enc;
      };

      const variants: readonly [string, (m: Uint8Array) => Uint8Array][] = [
        ["wrong-key-on-call-2", (m) => loc2.sign(m)],
        ["flipped-S-on-call-2", (m) => { const s = loc1.sign(m); s[63] = s[63]! ^ 0x01; return s; }],
      ];

      // Seed store with 3 standing assertions so sync withdrawing 2 of them signs twice.
      const keep = mkBody("keep"), drop1 = mkBody("drop1"), drop2 = mkBody("drop2");
      const sKeep = signAssertion(keep.bytes, "author", loc1);
      const sDrop1 = signAssertion(drop1.bytes, "author", loc1);
      const sDrop2 = signAssertion(drop2.bytes, "author", loc1);
      assert.ok(sKeep.ok && sDrop1.ok && sDrop2.ok);
      assert.ok(store.importItems(cid, [keep.bytes, sKeep.proof, drop1.bytes, sDrop1.proof, drop2.bytes, sDrop2.proof]).ok);
      const headBefore = store.head(cid)!;
      const keepDraft: PreparedDraft = {
        index: 0, ref: keep.ref, refHex: hexOf(keep.ref), author: loc1.key, headRole: "note", items: [keep.bytes, sKeep.proof],
      };

      try {
        for (const [name, badSign] of variants) {
          // Import path: signing two drafted assertions with a right-once-wrong-after non-local signer throws before store.importItems.
          let impCalls = 0;
          const flakyImport: KeySigner = { key: loc1.key, sign: (m) => (++impCalls === 1 ? loc1.sign(m) : badSign(m)) };
          const d1 = mkBody(`imp-a-${name}`), d2 = mkBody(`imp-b-${name}`);
          assert.throws(() => {
            const p1 = signAssertion(d1.bytes, "author", flakyImport);
            assert.ok(p1.ok);
            const p2 = signAssertion(d2.bytes, "author", flakyImport);
            assert.ok(p2.ok);
            store.importItems(cid, [d1.bytes, p1.proof, d2.bytes, p2.proof]);
          }, /a generated proof failed its own check/, `${name}: import path must throw on call 2`);

          // Sync path: planSync withdrawing 2 assertions with a right-once-wrong-after non-local signer throws before returning any items.
          let syncCalls = 0;
          const flakySync: KeySigner = { key: loc1.key, sign: (m) => (++syncCalls === 1 ? loc1.sign(m) : badSign(m)) };
          assert.throws(
            () => planSync(store, cid, headBefore, [keepDraft], flakySync, true),
            /a generated proof failed its own check/,
            `${name}: sync path must throw on call 2`,
          );

          assert.deepEqual(store.head(cid), headBefore, `${name}: store head must be unchanged`);
        }

        // Control: a genuine localSigner succeeds across multiple withdrawals in planSync.
        const okPlan = planSync(store, cid, headBefore, [keepDraft], loc1, true);
        assert.ok(okPlan.ok && okPlan.plan.withdrawals.length === 2);
      } finally { store.close(); }
    });
  });
});
