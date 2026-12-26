// Shared runner and assertions for the typescript/README.md First session script.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));

export interface FirstSessionOptions {
  readonly workDir: string;
  readonly cliCmd?: string;
  readonly programsDir?: string;
  readonly cwd?: string;
  readonly forbidExperimentalWarning?: boolean;
}

export interface FirstSessionResult {
  readonly o1: string;
  readonly e: string;
  readonly a: string;
  readonly b: string;
  readonly stdout: string;
  readonly stderr: string;
  readonly readOut: (file: string) => Record<string, unknown>;
}

export function runFirstSession(opts: FirstSessionOptions): FirstSessionResult {
  const alg2 = readFileSync(join(ROOT, "typescript/README.md"), "utf8");
  const m = alg2.match(/## First session\n[\s\S]*?(?=\n## )/);
  assert.notEqual(m, null, "typescript/README.md must contain a ## First session section");
  const sectionLines = m![0].trimEnd().split("\n").length;
  assert.ok(sectionLines <= 45, `First session section has ${sectionLines} lines, max 45`);
  const fence = m![0].match(/```sh\n([\s\S]*?)\n```/);
  assert.notEqual(fence, null, "First session must contain a ```sh code block");
  assert.doesNotMatch(fence![1]!, /rm -rf/, "First session must keep the work directory");

  let script = fence![1]!.replace(/WORK=\$\(mktemp -d\)/, `WORK=${JSON.stringify(opts.workDir)}`);
  if (opts.cliCmd !== undefined) {
    assert.match(script, /CLI="node typescript\/src\/cli\.ts"/);
    script = script.replace(/CLI="node typescript\/src\/cli\.ts"/, `CLI=${JSON.stringify(opts.cliCmd)}`);
  }
  if (opts.programsDir !== undefined) {
    assert.match(script, /PROG="\$PWD\/typescript\/programs"/);
    script = script.replace(/PROG="\$PWD\/typescript\/programs"/, `PROG=${JSON.stringify(opts.programsDir)}`);
  }

  const run = spawnSync("bash", ["-euo", "pipefail", "-c", script], {
    cwd: opts.cwd ?? ROOT,
    encoding: "utf8",
    timeout: 120_000,
  });
  assert.equal(run.status, 0, `First session failed (status ${run.status})\nstderr:\n${run.stderr}\nstdout:\n${run.stdout}`);
  assert.ok(run.stdout.includes(opts.workDir), "First session should report where outputs are kept");
  if (opts.forbidExperimentalWarning) {
    assert.doesNotMatch(run.stderr, /ExperimentalWarning/, `unexpected ExperimentalWarning on stderr:\n${run.stderr}`);
  }

  const readOut = (f: string) => JSON.parse(readFileSync(join(opts.workDir, f), "utf8")) as Record<string, unknown>;
  const o1 = (readOut("res.json").refs as string[])[0]!;
  const e = (readOut("eng1.out.json").refs as string[])[0]!;
  const [a, b] = readOut("eng2.out.json").refs as [string, string];
  assert.equal(readOut("desc.json").pin, "c60fb884bb5f2ec97133e89d4f7bf9b1b665a9c5c3ba3f491c05754b60e3cefa");

  const refObj = (address: string) => ({ kind: "ref", address });
  const one2 = readOut("one2.json").result as { answer: { verdicts: { verdict: boolean }[] }; candidates: { support: { witness: { kind: string; address: string } }[] } };
  assert.equal(one2.answer.verdicts.length, 1);
  assert.equal(one2.answer.verdicts[0]?.verdict, true);
  assert.deepEqual(one2.candidates.support.map((s) => s.witness), [a, b].sort().map(refObj));

  const one3 = readOut("one3.json").result as { answer: { verdicts: { verdict: boolean }[] }; candidates: { support: { witness: { kind: string; address: string } }[] } };
  assert.equal(one3.answer.verdicts.length, 1);
  assert.equal(one3.answer.verdicts[0]?.verdict, true);
  assert.deepEqual(one3.candidates.support.map((s) => s.witness), [refObj(a)]);

  const ver = readOut("ver.json");
  assert.equal(ver.verified, true);
  assert.equal(ver.replay, readOut("one3.json").digest);

  const cmpRev = readOut("cmp-rev.json");
  assert.equal(cmpRev.outcome, "changes");
  assert.deepEqual((cmpRev.changes as { removedSupport: { witness: { kind: string; address: string } }[] }).removedSupport.map((s) => s.witness), [refObj(b)]);

  const two3 = readOut("two3.json").result as { answer: { verdicts: unknown[] }; candidates: { support: unknown[] } };
  assert.deepEqual(two3.answer.verdicts, []);
  assert.deepEqual(two3.candidates.support, []);

  const cmpRule = readOut("cmp-rule.json");
  assert.equal(cmpRule.outcome, "changes");
  assert.equal((cmpRule.changes as { removedVerdicts: { verdict: boolean }[] }).removedVerdicts[0]?.verdict, true);

  const exp = readOut("exp.json");
  assert.deepEqual((exp.row as { witness: unknown }).witness, refObj(a));
  assert.deepEqual((exp.refs as string[]).sort(), [a, e, o1].sort());

  const dirOut = readOut("dir.out.json").result as { answer: { verdicts: { verdict: boolean }[] }; candidates: { support: { witness: { kind: string; address: string } }[] } };
  assert.equal(dirOut.answer.verdicts[0]?.verdict, true);
  assert.deepEqual(dirOut.candidates.support.map((s) => s.witness), [refObj(a)]);

  const listed = readOut("list.json").containers as { name: string; head: number }[];
  assert.equal(listed.find((c) => c.name === "res")?.head, 1);
  assert.equal(listed.find((c) => c.name === "eng")?.head, 3);

  return { o1, e, a, b, stdout: run.stdout, stderr: run.stderr, readOut };
}
