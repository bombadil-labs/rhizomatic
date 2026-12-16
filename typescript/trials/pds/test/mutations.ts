// The four named mutations of docs/alg2/2-5-local-pds.md, "Evidence for merge", the three of
// docs/alg2/2-6-signed-blob.md, the six of docs/alg2/2-7-server-size.md, the two of
// docs/alg2/2-8-media.md, the four of docs/alg2/2-9-inline-retry.md and the four of
// docs/alg2/2-10-blob-repair.md. Each runs in a
// disposable copy of src/ and test/ outside the repository: the copy's witness.ts points at this
// checkout's witness by absolute URL, one exact text in the copy is replaced, and its named control runs
// under a timeout, a bounded heap and at most four test workers. The checkout is never edited;
// its sources are hashed before and after to show that. A baseline copy runs all controls first and must pass.
//
//   node test/mutations.ts      exit 0 when the baseline passes and every mutant fails as named

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const TRIAL = fileURLToPath(new URL("../", import.meta.url));
const WITNESS = new URL("../../../", import.meta.url).href;
const TIMEOUT_MS = 180_000;

interface Mutation {
  readonly name: string;
  readonly file: string;
  readonly from: string;
  readonly to: string;
  /** The control that must fail. */
  readonly control: string;
}

const MUTATIONS: readonly Mutation[] = [
  {
    name: "accept an oversized chunked reply",
    file: "src/http.ts",
    from: 'if (count > maxBody) return fail("body-overflow"); // MUTATION:oversized-chunked',
    to: 'if (count > maxBody && res.headers["content-length"] !== undefined) return fail("body-overflow");',
    control: "one more octet chunked without a length stops without a delivery",
  },
  {
    name: "ignore an acknowledgment CID",
    file: "src/xrpc.ts",
    from: 'if (cid !== member.cid) return unresolved("wrong-cid"); // MUTATION:ignore-ack-cid',
    to: "",
    control: "an acknowledgment with the wrong CID is an unresolved write, not retried",
  },
  {
    name: "substitute the prepared A when its read fails",
    file: "src/xrpc.ts",
    from: "continue; // MUTATION:fill-gap",
    to: "const fx = __fixture(); if (read.key === fx.A.key) members.push(fx.A.bytes); continue;",
    control: "P alone while the required A read fails: P stays pending and nothing exports",
  },
  {
    name: "reuse the previously read A after the repost read fails",
    file: "src/xrpc.ts",
    from: "continue; // MUTATION:fill-gap",
    to: "const earlier = readLog.find((r) => r.ok && r.key === read.key); if (earlier?.ok) members.push(earlier.member); continue;",
    control: "after a complete first recovery, a failed repost read leaves P + repost pending",
  },
  {
    name: "ignore mimeType in the upload reply",
    file: "src/xrpc.ts",
    from: "const candidate = asRecord(result.body); // MUTATION:upload-mime",
    to: 'const candidate = asRecord(Buffer.from(Buffer.from(result.body).toString("utf8").replace(/"mimeType":"[^"]*"/, \'"mimeType":"application/octet-stream"\')));',
    control: "the mimeType is changed: no create for Large",
  },
  {
    name: "fetch the blob before checking the advertised record CID against the selection",
    file: "src/xrpc.ts",
    from: 'if (reply.delivery.cid !== selected.cid) return failed("selection", "not-selected", body.length); // MUTATION:fetch-before-cid',
    to: "",
    control: "a self-consistent descriptor with size 32770 and its own CID: no blob request",
  },
  {
    name: "reuse a previous download when a download fails",
    file: "src/xrpc.ts",
    from: "const bytes = download.ok ? download.bytes : null; // MUTATION:reuse-download",
    to: "const bytes = download.ok ? download.bytes : ((downloadLog.find((d) => d.ok && d.cid === download.cid) as { bytes?: Uint8Array } | undefined)?.bytes ?? null);",
    control: "a failed download leaves Proof pending",
  },
  {
    name: "allow a partial signed export",
    file: "src/xrpc.ts",
    from: 'else if (!Buffer.from(exported.bytes).equals(admitted.bytes)) exportStatus = "not-the-selection"; // MUTATION:partial-export',
    to: 'else if (false) exportStatus = "not-the-selection";',
    control: "A, P and P with its last bit flipped: K verified, author true, no signed export",
  },
  {
    name: "ignore a gap",
    file: "src/xrpc.ts",
    from: 'if (gaps !== 0) exportStatus = "gaps"; // MUTATION:ignore-gap',
    to: 'if (false) exportStatus = "gaps";',
    control: "Proof, good Large and a failed second read of Large: one gap, no signed export",
  },
  {
    name: "write Inline before checking Over",
    file: "src/xrpc.ts",
    from: 'if (refused !== null) return { status: "unavailable", ...refused, writes: [] }; // MUTATION:write-before-check',
    to: 'if (refused !== null) { for (const m of planned) if (!("rawCid" in m)) await createRecord(port, session, m); return { status: "unavailable", ...refused, writes: [] }; }',
    control: "[Inline, Maximum, Over] is unavailable before any request",
  },
  {
    name: "give every download the full 8 MiB allowance",
    file: "src/xrpc.ts",
    from: "const ceiling = described.selected.size; // MUTATION:full-allowance",
    to: "const ceiling = 8_388_608;",
    control: "one byte over, separately chunked: transport failure, no follow-up",
  },
  {
    name: "report any failed upload as a size refusal",
    file: "src/xrpc.ts",
    from: 'if (result.failure === "status" && result.status === 413 && result.body !== null) { // MUTATION:any-failure-is-size',
    to: "if (true) {",
    control: "a connection reset before any response is an interrupted upload, not a size refusal: no create",
  },
  {
    name: "send a second getBlob",
    file: "src/xrpc.ts",
    from: "const download = await getBlob(port, did, rawCid(key), ceiling, described.selected.name); // MUTATION:second-getblob",
    to: "await getBlob(port, did, rawCid(key), ceiling, described.selected.name); const download = await getBlob(port, did, rawCid(key), ceiling, described.selected.name);",
    control: "a complete chunked Maximum passes with one getBlob and a ceiling of 8,388,608",
  },
  {
    name: "count a matched upload as a successful write despite the refused create",
    file: "src/xrpc.ts",
    from: '.filter((w) => (w.kind === "inline" ? w.ack : w.delivery.ack)?.status === "acknowledged") // MUTATION:upload-is-write',
    to: '.filter((w) => (w.kind === "inline" ? w.ack.status === "acknowledged" : w.delivery.upload.status === "matched"))',
    control: "a matching upload followed by InvalidMimeType leaves no delivered member",
  },
  {
    name: "accept a generic 400 as the observed conflict",
    file: "src/media.ts",
    from: 'return ack.error === "InvalidMimeType" && ack.message === mimeMessage(stored, supplied); // MUTATION:generic-400',
    to: "return true;",
    control: "a generic 400 is not the observed conflict",
  },
  {
    name: "take an occupied key as success without a read",
    file: "src/reconcile.ts",
    from: "const settlement = await reconcile(resolve, intended, work); // MUTATION:occupied-is-success",
    to: 'const settlement = attempt.view.status === "uncertain" && attempt.view.httpStatus === 500 ? { outcome: "satisfied", did: intended.did, collection: intended.collection, key: intended.key, requested: false, stage: "exact", reason: "duplicate key", httpStatus: 500, error: attempt.view.error, cid: intended.cid, later: null, replyOctets: null, replySha256: null, read: { ok: false, did: intended.did, key: intended.key, stage: "transport", reason: "status", replyOctets: null } } : await reconcile(resolve, intended, work);',
    control: "an occupied-key error is not success: one fresh read follows and RecordNotFound leaves it unresolved",
  },
  {
    name: "treat RecordNotFound as vacancy",
    file: "src/reconcile.ts",
    from: "const vacancy = premises.vacancy; // MUTATION:notfound-vacancy",
    to: 'const vacancy = premises.vacancy ?? (settlement.error === "RecordNotFound" ? { did: path.did, collection: path.collection, key: path.key, at: Number.MAX_SAFE_INTEGER } : null);',
    control: "RecordNotFound after an uncertain create establishes no vacancy: zero writes",
  },
  {
    name: "reuse the earlier A",
    file: "src/reconcile.ts",
    from: "return settle(decide(intended, observation, work)); // MUTATION:reuse-earlier-a",
    to: 'const decided = decide(intended, observation, work); const earlier = readLog.find((r) => r.ok && r.did === intended.did && r.key === intended.key); return settle(decided.outcome === "satisfied" || earlier === undefined ? decided : { ...decided, outcome: "satisfied", read: earlier });',
    control: "only exact A gives a file: RecordNotFound, a failed read and another occupant give none",
  },
  {
    name: "skip the byte comparison",
    file: "src/reconcile.ts",
    from: 'if (!same(inspected.member, intended.bytes)) return conflict("bytes", "unequal-bytes", null); // MUTATION:skip-byte-compare',
    to: "",
    control: "unequal member bytes at the intended record CID conflict through the same decision",
  },
  {
    name: "upload after a known removal",
    file: "src/repair.ts",
    from: 'if (state.removal !== "none") return { allowed: false, reason: "removed" }; // MUTATION:upload-after-removal',
    to: "",
    control: "a known removal at dispatch: zero uploads",
  },
  {
    name: "claim success from a matching upload alone",
    file: "src/repair.ts",
    from: "  // MUTATION:upload-is-success",
    to: '  return finish("satisfied", "upload", "matching upload", { dispatch, upload });',
    control: "a matching upload, the same verified record, the download still unavailable: unresolved, Proof pending",
  },
  {
    name: "use the old descriptor after the upload",
    file: "src/repair.ts",
    from: "const second = await observe(resolve, intended, work); // MUTATION:old-descriptor",
    to: "const second = { settled: judgeDownload(intended, first.fetched!.delivery, first.fetched!.evidence, await observeDownload(resolve(intended.did)!, intended), work) };",
    control: "after a matching upload, Marked's record at Large's key: conflict, member-mismatch kept, no blob request",
  },
  {
    name: "upload again after the second failed download",
    file: "src/repair.ts",
    from: "return decided; // MUTATION:repair-again",
    to: 'if (decided.second?.missing !== null) { const again = await uploadBlob(dispatch.port, session, asMember(intended), work); const third = await observe(resolve, intended, work); return finish(third.settled.outcome, "second-read", third.settled.reason, { dispatch, upload: again, second: third.settled, read: third.settled.read }); } return decided;',
    control: "a second missing blob permits no second upload: one upload, two reads",
  },
];

function sourceDigest(): string {
  const hash = createHash("sha256");
  for (const dir of ["src", "test"]) {
    for (const name of readdirSync(join(TRIAL, dir)).sort()) {
      hash.update(`${dir}/${name}\0`).update(readFileSync(join(TRIAL, dir, name)));
    }
  }
  return hash.digest("hex");
}

/** A disposable copy with the witness path made absolute. */
function copy(): string {
  const dir = mkdtempSync(join(tmpdir(), "rhizomatic-pds-mutant-"));
  cpSync(join(TRIAL, "src"), join(dir, "src"), { recursive: true });
  cpSync(join(TRIAL, "test"), join(dir, "test"), { recursive: true });
  writeFileSync(join(dir, "package.json"), '{"type":"module","private":true}\n');
  const bridge = join(dir, "src/witness.ts");
  const text = readFileSync(bridge, "utf8");
  writeFileSync(bridge, text.replaceAll('"../../../', `"${WITNESS}`).replace("new URL(\"../../../\", import.meta.url)", `new URL("${WITNESS}")`));
  return dir;
}

function apply(dir: string, m: Mutation): void {
  const path = join(dir, m.file);
  const text = readFileSync(path, "utf8");
  if (text.split(m.from).length !== 2) throw new Error(`${m.name}: the target text is not present exactly once`);
  const mutated = text.replace(m.from, m.to);
  // A mutant that reads the prepared fixture needs its import.
  writeFileSync(path, m.to.includes("__fixture") ? `import { checkFixture as __fixture } from "./fixture.ts";\n${mutated}` : mutated);
}

function controls(dir: string, target?: string) {
  // A broad mutation can cause many unrelated failures with large binary diagnostics.
  // Require a green full baseline, then exercise the designated counterexample in isolation.
  const args = ["test/controls.sh"];
  if (target !== undefined) args.push("--test-name-pattern=" + target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const run = spawnSync(
    "/bin/sh",
    args,
    { cwd: dir, env: { PATH: process.env.PATH }, encoding: "utf8", timeout: TIMEOUT_MS,
      killSignal: "SIGKILL", maxBuffer: 16 * 1_048_576 },
  );
  const failed = [...run.stdout.matchAll(/^\s*not ok \d+ - (.+)$/gm)].map((m) => m[1]!.trim());
  const passed = [...run.stdout.matchAll(/^\s*ok \d+ - (.+)$/gm)].map((m) => m[1]!.trim());
  return { exit: run.status, failed, passed, timedOut: run.error !== undefined };
}

const before = sourceDigest();
let ok = true;
const baseline = copy();
try {
  const result = controls(baseline);
  const pass = result.exit === 0 && result.failed.length === 0 && MUTATIONS.every((m) => result.passed.includes(m.control));
  ok &&= pass;
  console.log(`baseline: ${pass ? "PASS" : "FAIL"} exit=${result.exit} failed=${JSON.stringify(result.failed)}`);
} finally {
  rmSync(baseline, { recursive: true, force: true });
}
for (const m of MUTATIONS) {
  const dir = copy();
  try {
    apply(dir, m);
    const result = controls(dir, m.control);
    const named = result.exit !== 0 && result.failed.includes(m.control);
    ok &&= named && !result.timedOut;
    console.log(
      `mutant "${m.name}": ${named ? "KILLED" : "SURVIVED"} exit=${result.exit} timedOut=${result.timedOut}\n` +
        `  failing controls: ${result.failed.filter((f) => !/^(create acknowledgments|body bounds|raw HTTP response|transport failures|reply and record|recovery keeps|upload descriptor|record before download|download|after a successful recovery|keep the selection intact|one selection writer|upload outcomes|Maximum downloads|upload replies|first account|second account|the second account's report|an uncertain create of A|a withheld acknowledgment|the retry gate|one decision for every read|repair cases|the first read decides the offer|the dispatch check|one decision for every blob read)/.test(f)).join(" | ")}`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const after = sourceDigest();
console.log(`checkout sources unchanged: ${before === after} (${before.slice(0, 16)})`);
ok &&= before === after;
process.exitCode = ok ? 0 : 1;
