// One run of the trial inside the isolated namespace. outer.ts starts it as
//   unshare -Urn --fork --pid --kill-child sh -c '<ip> link set lo up && exec node inner.ts <dir>'
// with an empty environment. Run directly on the host, the network check fails and it exits 3
// before starting any service.
//
// Order: the network check, the fixture check, fresh secrets, the identity directory stand-in,
// the PDS, two accounts, then the selection of docs/alg2/2-5-local-pds.md steps 2–5. It prints
// one line `REPORT <json>` with no secret in it and exits 0 only when every expected check ran
// and passed.

import { spawn, type ChildProcess } from "node:child_process";
import { createHash, generateKeyPairSync, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkFixture, K, type Fixture } from "./fixture.ts";
import { request } from "./http.ts";
import { checkIsolation } from "./isolation.ts";
import { startDirectory, type Directory } from "./plc.ts";
import { Work } from "./witness.ts";
import {
  createAccount,
  createRecord,
  readRecord,
  recover,
  strictCreate,
  type Ack,
  type Read,
  type Recovery,
  type Session,
} from "./xrpc.ts";

const PDS_PORT = 2583;
const DIRECTORY_PORT = 2582;
const STARTUP_MS = 60_000;
const EXPECTED_STRICT = "Unknown lexicon type: pub.rhizomatic.object2p1";

/** Every check a passing run must contain, in order. */
export const EXPECTED_CHECKS = [
  "isolation",
  "fixture",
  "health",
  "accounts",
  "create P first",
  "read P first",
  "recover P alone",
  "create A first",
  "read A first",
  "recover P + A first",
  "create A second",
  "read A second",
  "identical A",
  "recover P + A second",
  "recover P + both A",
  "separate indexes",
  "strict control",
  "directory",
] as const;

type CheckName = (typeof EXPECTED_CHECKS)[number];

const sha256 = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");
const same = (a: Uint8Array | null, b: Uint8Array): boolean => a !== null && Buffer.from(a).equals(b);

const report: {
  ok: boolean;
  versions: Record<string, string>;
  settings: Record<string, unknown>;
  isolation: unknown;
  startupMs: number | null;
  directory: unknown;
  accounts: { name: string; did: string; handle: string; sent: number; received: number }[];
  operations: unknown[];
  recoveries: unknown[];
  strict: unknown;
  checks: { name: CheckName; ok: boolean; detail?: string }[];
  work: unknown;
  failure: string | null;
} = {
  ok: false,
  versions: {},
  settings: {},
  isolation: null,
  startupMs: null,
  directory: null,
  accounts: [],
  operations: [],
  recoveries: [],
  strict: null,
  checks: [],
  work: null,
  failure: null,
};

function check(name: CheckName, ok: boolean, detail?: string): boolean {
  report.checks.push(detail === undefined ? { name, ok } : { name, ok, detail });
  return ok;
}

function version(path: string): string {
  return (JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8")) as { version: string }).version;
}

/** A fresh secp256k1 private key as 64 hex digits, for the PDS's PLC rotation key. */
function k256Hex(): string {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "secp256k1" });
  const d = privateKey.export({ format: "jwk" }).d;
  if (typeof d !== "string") throw new Error("no private scalar");
  return Buffer.from(d, "base64url").toString("hex").padStart(64, "0");
}

function startPds(dir: string): ChildProcess {
  const data = join(dir, "pds");
  mkdirSync(join(data, "blobs"), { recursive: true, mode: 0o700 });
  mkdirSync(join(dir, "tmp"), { recursive: true, mode: 0o700 });
  const settings = {
    port: PDS_PORT,
    hostname: "pds.test",
    dataDirectory: data,
    blobstoreDiskLocation: join(data, "blobs"),
    didPlcUrl: `http://127.0.0.1:${DIRECTORY_PORT}`,
    inviteRequired: false,
    crawlers: [],
  };
  report.settings = { ...settings, dataDirectory: "<run>/pds", blobstoreDiskLocation: "<run>/pds/blobs", devMode: "unset (false)" };
  const secrets = {
    jwtSecret: randomBytes(32).toString("hex"),
    adminPassword: randomBytes(32).toString("hex"),
    plcRotationKeyK256PrivateKeyHex: k256Hex(),
  };
  const file = join(dir, "settings.json");
  writeFileSync(file, JSON.stringify({ ...settings, ...secrets }), { mode: 0o600, flag: "wx" });
  const child = spawn(
    process.execPath,
    ["--max-old-space-size=768", fileURLToPath(new URL("./service.ts", import.meta.url)), file, dir],
    { env: { TMPDIR: join(dir, "tmp"), HOME: join(dir, "tmp") }, stdio: ["ignore", "pipe", "pipe"] },
  );
  // Drain both pipes without printing service logs or letting them stall the server.
  child.stdout!.resume();
  child.stderr!.resume();
  return child;
}

async function waitHealthy(child: ChildProcess): Promise<number> {
  const start = performance.now();
  const deadline = start + STARTUP_MS;
  let exited = false;
  child.once("exit", () => (exited = true));
  while (performance.now() < deadline) {
    if (exited) throw new Error("the PDS exited during startup");
    const deadlineMs = Math.min(2000, deadline - performance.now());
    const health = await request({ port: PDS_PORT, method: "GET", path: "/xrpc/_health", deadlineMs });
    if (health.ok && performance.now() <= deadline) return Math.round(performance.now() - start);
    await new Promise((resolve) => setTimeout(resolve, Math.min(250, deadline - performance.now())));
  }
  throw new Error("the PDS did not become healthy within 60 seconds");
}

async function stop(child: ChildProcess | null, directory: Directory | null): Promise<void> {
  if (child !== null && child.exitCode === null && child.signalCode === null) {
    const exited = new Promise((resolve) => child.once("exit", resolve));
    child.kill("SIGTERM");
    const timer = setTimeout(() => child.kill("SIGKILL"), 10_000);
    await exited;
    clearTimeout(timer);
  }
  await directory?.close();
}

function ackReport(repo: string, name: string, ack: Ack): Ack {
  report.operations.push({ op: "createRecord", repo, member: name, ...ack });
  return ack;
}

function readReport(repo: string, name: string, read: Read): Read {
  const { member: _member, ...rest } = read as Read & { member?: Uint8Array };
  report.operations.push({ op: "getRecord", repo, member: name, ...rest });
  return read;
}

function recoveryReport(label: string, recovery: Recovery): Recovery {
  report.recoveries.push({
    selection: label,
    sources: recovery.sources,
    gaps: recovery.gaps,
    body: recovery.body,
    signers: recovery.signers,
    author: recovery.author,
    pending: recovery.pending,
    file: recovery.file === null ? null : { octets: recovery.file.length, sha256: sha256(recovery.file) },
  });
  return recovery;
}

async function scenario(fx: Fixture, alpha: Session, beta: Session, work: Work): Promise<void> {
  const acked = (ack: Ack, member: { cid: string }): boolean => ack.status === "acknowledged" && ack.cid === member.cid;
  const exact = (r: Recovery): boolean => same(r.file, fx.claim) && r.signers.length === 1 && r.signers[0] === K && r.author === true;

  // Step 2–3: P first, read P before A exists.
  check("create P first", acked(ackReport("first", "P", await createRecord(PDS_PORT, alpha, fx.P)), fx.P));
  const p1 = readReport("first", "P", await readRecord(PDS_PORT, alpha.did, fx.P.key, work));
  check("read P first", p1.ok && p1.kind === "proof" && p1.cid === fx.P.cid && same(p1.member, fx.P.bytes));
  const alone = recoveryReport("P@first", recover([p1], fx.A.key, work));
  check("recover P alone", !alone.body && alone.signers.length === 0 && alone.author === null && alone.pending === 1 && alone.file === null);

  check("create A first", acked(ackReport("first", "A", await createRecord(PDS_PORT, alpha, fx.A)), fx.A));
  const a1 = readReport("first", "A", await readRecord(PDS_PORT, alpha.did, fx.A.key, work));
  check("read A first", a1.ok && a1.kind === "body" && a1.cid === fx.A.cid && same(a1.member, fx.A.bytes));
  const first = recoveryReport("P@first + A@first", recover([p1, a1], fx.A.key, work));
  check(
    "recover P + A first",
    exact(first) && first.sources.every((s) => s.did === alpha.did),
  );

  // Step 4: the repost of A in the second repository, fetched separately.
  check("create A second", acked(ackReport("second", "A", await createRecord(PDS_PORT, beta, fx.A)), fx.A));
  const a2 = readReport("second", "A", await readRecord(PDS_PORT, beta.did, fx.A.key, work));
  check("read A second", a2.ok && a2.kind === "body" && a2.cid === fx.A.cid && a2.did === beta.did);
  check(
    "identical A",
    a1.ok && a2.ok && Buffer.from(a1.member).equals(a2.member) && a1.cid === a2.cid && a1.did !== a2.did,
  );
  const second = recoveryReport("P@first + A@second", recover([p1, a2], fx.A.key, work));
  check(
    "recover P + A second",
    exact(second) && second.sources[0]?.did === alpha.did && second.sources[1]?.did === beta.did,
  );
  const both = recoveryReport("P@first + A@first + A@second", recover([p1, a1, a2], fx.A.key, work));
  check(
    "recover P + both A",
    exact(both) && both.sources.map((s) => s.did).join() === [alpha.did, alpha.did, beta.did].join(),
  );
  // Separate proof-index lookups keep their own boundaries: A at the second DID alone has no signer.
  const onlyA = recoveryReport("A@second alone", recover([a2], fx.A.key, work));
  const onlyP = recoveryReport("P@first alone, separate lookup", recover([p1], fx.A.key, work));
  check(
    "separate indexes",
    onlyA.body && onlyA.signers.length === 0 && onlyA.author === false && onlyA.file === null &&
      !onlyP.body && onlyP.pending === 1 && [...onlyA.signers, ...onlyP.signers].length === 0,
  );

  // Step 5: the strict control in the second repository's working session, at P's unused key.
  const strict = await strictCreate(PDS_PORT, beta, fx.P);
  report.strict = { repo: "second", member: "P", validate: true, ...strict };
  check(
    "strict control",
    strict.httpStatus === 400 && strict.message === EXPECTED_STRICT,
    `${strict.httpStatus} ${strict.error} ${JSON.stringify(strict.message)}`,
  );
}

async function main(): Promise<number> {
  const [dir, mode] = process.argv.slice(2);
  report.versions = {
    node: process.version,
    "@atproto/pds": version("../node_modules/@atproto/pds/package.json"),
    "better-sqlite3": version("../node_modules/better-sqlite3/package.json"),
    "@did-plc/lib": version("../node_modules/@did-plc/lib/package.json"),
  };
  // Fail closed before anything else.
  const isolation = await checkIsolation();
  report.isolation = isolation;
  if (!check("isolation", isolation.ok, isolation.reason ?? undefined)) {
    report.failure = "network isolation check failed: no service started";
    return 3;
  }
  if (dir === undefined) {
    report.failure = "usage: inner.ts <private run directory>";
    return 2;
  }
  const work = new Work();
  let child: ChildProcess | null = null;
  let directory: Directory | null = null;
  try {
    const fx = checkFixture();
    check("fixture", true);
    directory = await startDirectory(DIRECTORY_PORT);
    child = startPds(dir);
    report.startupMs = await waitHealthy(child);
    check("health", true);
    if (mode === "--hang") {
      // For the timeout demonstration only: hold the services until the outer deadline.
      process.stdout.write("HANGING\n");
      await new Promise(() => undefined);
    }
    const alpha = await createAccount(PDS_PORT, "trialfirst");
    const beta = await createAccount(PDS_PORT, "trialsecond");
    report.accounts = [
      { name: "first", did: alpha.did, handle: alpha.handle, sent: alpha.sent, received: alpha.received },
      { name: "second", did: beta.did, handle: beta.handle, sent: beta.sent, received: beta.received },
    ];
    check("accounts", alpha.did !== beta.did && alpha.did.startsWith("did:plc:") && beta.did.startsWith("did:plc:"));
    await scenario(fx, alpha, beta, work);
    report.directory = { ...directory.counts };
    check("directory", directory.counts.accepted === 2 && directory.counts.refused === 0);
  } catch (error) {
    report.failure = error instanceof Error ? error.message : "unknown failure";
  } finally {
    await stop(child, directory);
    report.work = work.toJSON();
  }
  const names = report.checks.map((c) => c.name).join("|");
  report.ok = report.failure === null && names === EXPECTED_CHECKS.join("|") && report.checks.every((c) => c.ok);
  return report.ok ? 0 : 1;
}

const code = await main();
process.stdout.write(`REPORT ${JSON.stringify(report)}\n`);
process.exit(code);
