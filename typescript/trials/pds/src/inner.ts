// One run of the trial inside the isolated namespace. outer.ts starts it as
//   unshare -Urn --fork --pid --kill-child sh -c '<ip> link set lo up && exec node inner.ts <dir> <setting>'
// with an empty environment. Run directly on the host, the network check fails and it exits 3
// before starting any service.
//
// The setting is `default` or `raised` (docs/alg2/2-7-server-size.md). The two differ only in
// blobUploadLimit, which the raised setting gives to envToCfg as 8,388,608.
//
// Default order: the network check, the fixture checks, fresh secrets, the identity directory
// stand-in, the PDS, the effective upload limit, two accounts, the selection of
// docs/alg2/2-5-local-pds.md steps 2–5, the blob selection of docs/alg2/2-6-signed-blob.md steps
// 1–4 in the first account, then the 2.7 selections: [Inline, Maximum, Over] refused before any
// write, and [Inline, Maximum] with Maximum refused by the server's size limit.
//
// Slice 2.8 (docs/alg2/2-8-media.md) appends six requests to the default order after the size
// checks: in the first account the B and B-marked upload probes and Marked through the writer, in
// the second account Large staged as application/pdf, the identical Large through the writer and
// that writer's one create. Then two recoveries from reads already made, with no request.
//
// Raised order: the same checks before any write, one account, [Inline, Maximum, Over] refused
// before any write, then [Maximum] written, its record read and one blob download.
//
// Slice 2.9 (docs/alg2/2-9-inline-retry.md) appends six requests to the raised order, in the same
// repository, which holds neither A nor P: create and read P; create A with the acknowledgment
// withheld from the publisher, then its fresh read; the second publisher's delayed create of A at
// the occupied key, then its own fresh read. The default order is unchanged.
//
// Slice 2.10 (docs/alg2/2-10-blob-repair.md) appends seven requests to the default order after
// 2.8, all for the first account's Large. The harness moves aside the one permanent Large file of
// this run's own disk store into a private directory inside the run (src/disk.ts). One repair
// sequence (src/repair.ts) then reads the record and gets the missing-blob response, uploads the
// identical Large once with continuing permission, and reads again: still missing, unresolved.
// Only after that outcome is recorded does a separate operator intervention restore the held
// file without overwriting anything. A new read with no upload permission then recovers Large,
// and the earlier repair attempt stays unresolved. The raised order is unchanged.
//
// Each run prints one line `REPORT <json>` with no secret in it and exits 0 only when every
// expected check of its setting ran and passed and the logged requests after startup are exactly
// the expected ones.

import { spawn, type ChildProcess } from "node:child_process";
import { createHash, generateKeyPairSync, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { claimRunRoot, holdBlob, newCost, restoreBlob, type DiskCost, type Held, type RunRoot } from "./disk.ts";
import { intendBlob, readBlobOnce, repairBlob, uploadReplies, BLOB_NOT_FOUND, type BlobRead, type IntentState, type RepairAttempt, type RepairPermission } from "./repair.ts";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  checkBlobFixture,
  checkFixture,
  checkMediaFixture,
  checkSizeFixture,
  DEFAULT_UPLOAD_LIMIT,
  K,
  LARGE_FILE_OCTETS,
  LARGE_FILE_SHA256,
  RAISED_UPLOAD_LIMIT,
  rawCid,
  type BlobFixture,
  type Fixture,
  type MediaFixture,
  type SizeFixture,
} from "./fixture.ts";
import { MAX_BODY, OCTET_STREAM, request, requestLog, STAGED_PDF, type Logged } from "./http.ts";
import { asPredicted, createRow, DICOM, expectedUploadReply, mediaFirst, mediaSecond, mimeConflict, type UploadObservation } from "./media.ts";
import { checkIsolation } from "./isolation.ts";
import { Clock, gate, intend, publish, retry, stipulate, type Attempt, type Binding, type Settlement } from "./reconcile.ts";
import { startDirectory, type Directory } from "./plc.ts";
import { COLLECTION, Work } from "./witness.ts";
import {
  createAccount,
  createRecord,
  deliverBlob,
  describeBlob,
  describeServer,
  downloadLog,
  fetchBlob,
  readRecord,
  recover,
  selectBlob,
  strictCreate,
  uploadLog,
  writeSelection,
  type Ack,
  type Read,
  type Recovery,
  type Session,
  type Upload,
} from "./xrpc.ts";

const PDS_PORT = 2583;
const DIRECTORY_PORT = 2582;
const STARTUP_MS = 60_000;
const EXPECTED_STRICT = "Unknown lexicon type: pub.rhizomatic.object2p1";
/** The error name of a 413 in the pinned @atproto/xrpc-server: XRPCError(ResponseType.PayloadTooLarge). */
const EXPECTED_413 = "PayloadTooLarge";

export type Setting = "default" | "raised";

/** Every check a passing default run must contain, in order: the 30 of 2.5 and 2.6, and 2.7's. */
export const DEFAULT_CHECKS = [
  "isolation",
  "fixture",
  "blob fixture",
  "size fixture",
  "media fixture",
  "health",
  "effective limit",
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
  "create Proof",
  "read Proof",
  "recover Proof alone",
  "upload Large",
  "create Large",
  "describe Large",
  "recover Proof + described Large",
  "download Large",
  "recover Proof + Large",
  "reorder and repeat",
  "blob requests",
  "directory",
  "extra members",
  "plan Over",
  "create Inline",
  "refuse Maximum",
  "read Inline",
  "upload B",
  "upload B-marked",
  "deliver Marked",
  "stage Large as PDF",
  "upload Large second",
  "create Large second",
  "Proof without a second body",
  "first selection unchanged",
  // Slice 2.10 (docs/alg2/2-10-blob-repair.md): seven more requests for the first account's Large.
  "repair fixture",
  "hold Large",
  "missing Large",
  "recover Proof + missing Large",
  "upload Large again",
  "still missing Large",
  "recover Proof + second read",
  "repair unresolved",
  "restore Large",
  "later read Large",
  "recover Proof + later Large",
  "repair still unresolved",
  "earlier selection unchanged",
  "repair requests",
  "requests",
] as const;

/** Every check a passing raised run must contain, in order. */
export const RAISED_CHECKS = [
  "isolation",
  "fixture",
  "blob fixture",
  "size fixture",
  "health",
  "effective limit",
  "accounts",
  "plan Over",
  "upload Maximum",
  "create Maximum",
  "describe Maximum",
  "download Maximum",
  "recover Maximum",
  "directory",
  // Slice 2.9 (docs/alg2/2-9-inline-retry.md): six more requests in the same repository.
  "retry fixture",
  "gate second attempt",
  "create P",
  "read P",
  "recover P alone",
  "create A withheld",
  "reconcile A first",
  "recover P + A first",
  "create A race",
  "reconcile A second",
  "recover P + A second",
  "retry requests",
  "requests",
] as const;

type CheckName = (typeof DEFAULT_CHECKS)[number] | (typeof RAISED_CHECKS)[number];

const sha256 = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");
const same = (a: Uint8Array | null, b: Uint8Array): boolean => a !== null && Buffer.from(a).equals(b);

const report: {
  ok: boolean;
  setting: Setting | null;
  effectiveUploadLimit: number | null;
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
  /** The four outcomes of docs/alg2/2-7-server-size.md step 3, kept apart. */
  outcomes: unknown[];
  /** The six requests of docs/alg2/2-8-media.md as observed, apart from format requirements. */
  media: unknown[];
  /** The 2.9 attempts, reads and gate decisions, apart from the checks. */
  retry: unknown[];
  /** The 2.10 intent, disk fault, repair attempt, operator restoration and later read, apart from the checks. */
  repair: unknown[];
  /** The run root claimed at the start, without its path. */
  runRoot: unknown;
  /** Every request after startup, as the transport logged it. */
  requests: Logged[];
  work: unknown;
  failure: string | null;
} = {
  ok: false,
  setting: null,
  effectiveUploadLimit: null,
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
  outcomes: [],
  media: [],
  retry: [],
  repair: [],
  runRoot: null,
  requests: [],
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

function startPds(dir: string, setting: Setting): ChildProcess {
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
    // The only difference between the two settings.
    ...(setting === "raised" ? { blobUploadLimit: RAISED_UPLOAD_LIMIT } : {}),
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

/** An upload outcome for the report: the reply octets stay out, their length and digest stay in. */
function withoutReply(upload: Upload): Omit<Upload, "reply"> {
  const { reply: _reply, ...rest } = upload as Upload & { reply?: Uint8Array };
  return rest;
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

function blobRead(repo: string, name: string, read: Read): Read {
  const { member: _member, ...rest } = read as Read & { member?: Uint8Array };
  // A read after a download is the recheck of the one described record: no second getRecord.
  report.operations.push({ op: read.ok || read.downloaded ? "recheck with getBlob" : "getRecord", repo, member: name, ...rest });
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
    verified: recovery.verified,
    failed: recovery.failed,
    pending: recovery.pending,
    members: recovery.members,
    exportStatus: recovery.exportStatus,
    file: recovery.file === null ? null : { octets: recovery.file.length, sha256: sha256(recovery.file) },
  });
  return recovery;
}

async function scenario(fx: Fixture, alpha: Session, beta: Session, work: Work): Promise<{ p1: Read; a1: Read; a2: Read }> {
  const acked = (ack: Ack, member: { cid: string }): boolean => ack.status === "acknowledged" && ack.cid === member.cid;
  const exact = (r: Recovery): boolean => same(r.file, fx.claim) && r.signers.length === 1 && r.signers[0] === K && r.author === true;

  // Step 2–3: P first, read P before A exists.
  check("create P first", acked(ackReport("first", "P", await createRecord(PDS_PORT, alpha, fx.P)), fx.P));
  const p1 = readReport("first", "P", await readRecord(PDS_PORT, alpha.did, fx.P.key, work, "P"));
  check("read P first", p1.ok && p1.kind === "proof" && p1.cid === fx.P.cid && same(p1.member, fx.P.bytes));
  const alone = recoveryReport("P@first", recover([p1], fx.A.key, work));
  check("recover P alone", !alone.body && alone.signers.length === 0 && alone.author === null && alone.pending === 1 && alone.file === null);

  check("create A first", acked(ackReport("first", "A", await createRecord(PDS_PORT, alpha, fx.A)), fx.A));
  const a1 = readReport("first", "A", await readRecord(PDS_PORT, alpha.did, fx.A.key, work, "A"));
  check("read A first", a1.ok && a1.kind === "body" && a1.cid === fx.A.cid && same(a1.member, fx.A.bytes));
  const first = recoveryReport("P@first + A@first", recover([p1, a1], fx.A.key, work));
  check(
    "recover P + A first",
    exact(first) && first.sources.every((s) => s.did === alpha.did),
  );

  // Step 4: the repost of A in the second repository, fetched separately.
  check("create A second", acked(ackReport("second", "A", await createRecord(PDS_PORT, beta, fx.A)), fx.A));
  const a2 = readReport("second", "A", await readRecord(PDS_PORT, beta.did, fx.A.key, work, "A"));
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
  return { p1, a1, a2 };
}

/**
 * docs/alg2/2-6-signed-blob.md steps 1–4, in the first account: Proof first, then the upload of
 * Large, its check, one create, the record without bytes and one download. Every recovery uses
 * only admitted reads: never the upload, the prepared data, an earlier download or the expected file.
 */
async function blobScenario(bx: BlobFixture, alpha: Session, work: Work): Promise<{ proof: Read; large: Read }> {
  const exact = (r: Recovery): boolean =>
    same(r.file, bx.file) && r.signers.length === 1 && r.signers[0] === K && r.author === true;
  const pending = (r: Recovery): boolean =>
    !r.body && r.signers.length === 0 && r.author === null && r.pending === 1 && r.file === null;

  // Step 1: Proof, fetched before Large is uploaded. Proof alone is pending.
  const proofAck = ackReport("first", "Proof", await createRecord(PDS_PORT, alpha, bx.Proof));
  check("create Proof", proofAck.status === "acknowledged" && proofAck.cid === bx.Proof.cid);
  const proof = readReport("first", "Proof", await readRecord(PDS_PORT, alpha.did, bx.Proof.key, work, "Proof"));
  check("read Proof", proof.ok && proof.kind === "proof" && proof.cid === bx.Proof.cid && same(proof.member, bx.Proof.bytes));
  check("recover Proof alone", pending(recoveryReport("Proof@first", recover([proof], bx.Large.key, work))));

  // Step 2: the upload, its descriptor check, then one create only on a match.
  const delivery = await deliverBlob(PDS_PORT, alpha, bx.Large, work);
  const { upload } = delivery;
  report.operations.push({ op: "uploadBlob", repo: "first", member: "Large", ...withoutReply(upload) });
  check(
    "upload Large",
    upload.status === "matched" && upload.sent === bx.Large.bytes.length,
    upload.status === "matched" ? undefined : `${upload.status} ${"reason" in upload ? upload.reason : upload.httpStatus}`,
  );
  const ack = delivery.ack === null ? null : ackReport("first", "Large", delivery.ack);
  check("create Large", ack !== null && ack.status === "acknowledged" && ack.cid === bx.Large.cid);

  if (!report.checks.every((c) => c.ok)) throw new Error("Large was not delivered: no record read");

  // Step 3: the record without bytes: blob-unavailable at the selected CID. Proof stays pending.
  const described = await describeBlob(PDS_PORT, alpha.did, bx.Large.key, selectBlob(bx.Large), work);
  blobRead("first", "Large", described.read);
  check(
    "describe Large",
    described.ok && described.delivery.cid === bx.Large.cid && described.delivery.did === alpha.did &&
      !described.read.ok && described.read.reason === "blob-unavailable" && downloadLog.length === 0,
  );
  check(
    "recover Proof + described Large",
    pending(recoveryReport("Proof@first + Large@first described", recover([proof, described.read], bx.Large.key, work))),
  );
  // No earlier failure permits a blob request.
  if (!described.ok || !report.checks.every((c) => c.ok)) throw new Error("an earlier check failed: no blob request");

  // Step 4: one getBlob by the requested DID and the raw CID that the key fixes.
  const large = blobRead("first", "Large", await fetchBlob(PDS_PORT, described, work));
  const download = downloadLog[0];
  report.operations.push({
    op: "getBlob",
    repo: "first",
    member: "Large",
    ...(download === undefined
      ? {}
      : download.ok
        ? { ok: true, did: download.did, cid: download.cid, octets: download.bytes.length, sha256: sha256(download.bytes), meta: download.meta }
        : { ...download }),
  });
  check(
    "download Large",
    large.ok && large.kind === "body" && large.cid === bx.Large.cid && large.did === alpha.did &&
      large.blob !== null && large.blob.did === alpha.did && large.blob.cid === rawCid(bx.Large.key) &&
      large.blob.octets === 32_769 && large.inclusion === "unproven",
  );
  const both = recoveryReport("Proof@first + Large@first", recover([proof, large], bx.Large.key, work));
  check(
    "recover Proof + Large",
    exact(both) && both.sources.length === 2 && both.sources[1]?.blob?.cid === rawCid(bx.Large.key) && both.sources[1]?.blob?.did === alpha.did,
  );
  // Reordered and repeated admitted results, with no further request.
  const reversed = recoveryReport("Large@first + Proof@first", recover([large, proof], bx.Large.key, work));
  const repeated = recoveryReport("Proof + Large + Large + Proof", recover([proof, large, large, proof], bx.Large.key, work));
  check("reorder and repeat", exact(reversed) && exact(repeated));
  check(
    "blob requests",
    uploadLog.length === 1 && downloadLog.length === 1,
    `uploads ${uploadLog.length}, downloads ${downloadLog.length}`,
  );
  return { proof, large };
}


// ---------------------------------------------------------------------------------------------
// Slice 2.7 (docs/alg2/2-7-server-size.md)

/**
 * One expected request after startup: method, operation, member, account label, authenticated,
 * request body type, response body ceiling, status and outcome.
 */
type Expected = readonly [Logged["method"], string, string | null, string | null, boolean, string | null, number, number, Logged["outcome"]];

const REPO = "com.atproto.repo.";
const JSON_TYPE = "application/json";
/** A request as the transport must log it. A POST carries JSON unless a type is given; a GET carries no body. */
const req = (
  method: Logged["method"],
  operation: string,
  member: string | null,
  account: string | null,
  authenticated: boolean,
  { type = method === "POST" ? JSON_TYPE : null, ceiling = MAX_BODY, status = 200, outcome = "ok" }: { type?: string | null; ceiling?: number; status?: number; outcome?: Logged["outcome"] } = {},
): Expected => [method, operation, member, account, authenticated, type, ceiling, status, outcome];

/** The exact requests of a default run after startup, in order. */
export const DEFAULT_REQUESTS: readonly Expected[] = [
  req("GET", "com.atproto.server.describeServer", null, null, false),
  req("POST", "com.atproto.server.createAccount", null, "first", false),
  req("POST", "com.atproto.server.createAccount", null, "second", false),
  // 2.5
  req("POST", `${REPO}createRecord`, "P", "first", true),
  req("GET", `${REPO}getRecord`, "P", null, false),
  req("POST", `${REPO}createRecord`, "A", "first", true),
  req("GET", `${REPO}getRecord`, "A", null, false),
  req("POST", `${REPO}createRecord`, "A", "second", true),
  req("GET", `${REPO}getRecord`, "A", null, false),
  req("POST", `${REPO}createRecord`, "P", "second", true, { status: 400, outcome: "status" }),
  // 2.6
  req("POST", `${REPO}createRecord`, "Proof", "first", true),
  req("GET", `${REPO}getRecord`, "Proof", null, false),
  req("POST", `${REPO}uploadBlob`, "Large", "first", true, { type: OCTET_STREAM }),
  req("POST", `${REPO}createRecord`, "Large", "first", true),
  req("GET", `${REPO}getRecord`, "Large", null, false),
  req("GET", "com.atproto.sync.getBlob", "Large", null, false, { ceiling: 32_769 }),
  // 2.7: [Inline, Maximum, Over] sends nothing. [Inline, Maximum]: create, refused upload, no create.
  req("POST", `${REPO}createRecord`, "Inline", "first", true),
  req("POST", `${REPO}uploadBlob`, "Maximum", "first", true, { type: OCTET_STREAM, status: 413, outcome: "status" }),
  req("GET", `${REPO}getRecord`, "Inline", null, false),
  // 2.8: exactly one request per row of the brief's table, then no request for the recoveries.
  req("POST", `${REPO}uploadBlob`, "B", "first", true, { type: OCTET_STREAM }),
  req("POST", `${REPO}uploadBlob`, "B-marked", "first", true, { type: OCTET_STREAM }),
  req("POST", `${REPO}uploadBlob`, "Marked", "first", true, { type: OCTET_STREAM }),
  req("POST", `${REPO}uploadBlob`, "Large", "second", true, { type: STAGED_PDF }),
  req("POST", `${REPO}uploadBlob`, "Large", "second", true, { type: OCTET_STREAM }),
  req("POST", `${REPO}createRecord`, "Large", "second", true, { status: 400, outcome: "status" }),
  // 2.10: the first account's Large after its permanent file was moved aside. A read, one upload of
  // the identical bytes, a read that still fails, then after the operator's restoration a new read.
  req("GET", `${REPO}getRecord`, "Large", null, false),
  req("GET", "com.atproto.sync.getBlob", "Large", null, false, { ceiling: 32_769, status: 400, outcome: "status" }),
  req("POST", `${REPO}uploadBlob`, "Large", "first", true, { type: OCTET_STREAM }),
  req("GET", `${REPO}getRecord`, "Large", null, false),
  req("GET", "com.atproto.sync.getBlob", "Large", null, false, { ceiling: 32_769, status: 400, outcome: "status" }),
  req("GET", `${REPO}getRecord`, "Large", null, false),
  req("GET", "com.atproto.sync.getBlob", "Large", null, false, { ceiling: 32_769 }),
];

/** The exact requests of a raised run after startup, in order. */
export const RAISED_REQUESTS: readonly Expected[] = [
  req("GET", "com.atproto.server.describeServer", null, null, false),
  req("POST", "com.atproto.server.createAccount", null, "first", false),
  req("POST", `${REPO}uploadBlob`, "Maximum", "first", true, { type: OCTET_STREAM }),
  req("POST", `${REPO}createRecord`, "Maximum", "first", true),
  req("GET", `${REPO}getRecord`, "Maximum", null, false),
  req("GET", "com.atproto.sync.getBlob", "Maximum", null, false, { ceiling: 8_388_608 }),
  // 2.9: P, then A with its acknowledgment withheld, then the delayed retry of the second attempt at
  // the occupied key. Each create of A is settled by its own fresh read.
  req("POST", `${REPO}createRecord`, "P", "first", true),
  req("GET", `${REPO}getRecord`, "P", null, false),
  req("POST", `${REPO}createRecord`, "A", "first", true),
  req("GET", `${REPO}getRecord`, "A", null, false),
  req("POST", `${REPO}createRecord`, "A", "first", true, { status: 500, outcome: "status" }),
  req("GET", `${REPO}getRecord`, "A", null, false),
];

const asExpected = (l: Logged): Expected => [
  l.method, l.operation, l.member, l.account, l.authenticated, l.contentType, l.ceiling, l.status ?? -1, l.outcome,
];

/** The planned selection [Inline, Maximum, Over]: unavailable before any request, in either setting. */
async function planOver(sx: SizeFixture, alpha: Session, work: Work): Promise<void> {
  const before = requestLog.length;
  const plan = await writeSelection(PDS_PORT, alpha, [sx.Inline, sx.Maximum, sx.Over], work);
  report.operations.push({ op: "writeSelection", repo: "first", selection: "Inline, Maximum, Over", status: plan.status, ...(plan.status === "unavailable" ? { member: plan.member, reason: plan.reason } : {}), requests: requestLog.length - before });
  check(
    "plan Over",
    plan.status === "unavailable" && plan.member === "Over" && plan.reason === "unavailable" && plan.writes.length === 0 && requestLog.length === before,
    `${plan.status}, ${requestLog.length - before} requests`,
  );
  if (plan.status === "unavailable" && plan.member === "Over") {
    report.outcomes.push({ member: "Over", outcome: "no carrier record", reason: plan.reason, requests: requestLog.length - before });
  }
}

/**
 * The default setting: the exact-export guard on the service's own reads, the plan with Over, then
 * [Inline, Maximum] through the same writer. Maximum must meet a complete HTTP 413 at the upload:
 * no create and no read. A connection failure in its place fails the run; nothing is retried.
 */
async function sizeDefault(
  fx: Fixture,
  sx: SizeFixture,
  reads: { p1: Read; a1: Read; a2: Read; proof: Read; large: Read },
  alpha: Session,
  limit: number | null,
  work: Work,
): Promise<void> {
  // Rows 2 and 3 of "Keep the selection intact", from reads already made: no request.
  const before = requestLog.length;
  const withProof = recoveryReport("A@first + P@first + Proof@first", recover([reads.a1, reads.p1, reads.proof], fx.A.key, work));
  const withLarge = recoveryReport("A@first + P@first + Large@first", recover([reads.a1, reads.p1, reads.large], fx.A.key, work));
  const repost = recoveryReport("A@first + P@first + A@second", recover([reads.a1, reads.p1, reads.a2], fx.A.key, work));
  const extra = (r: Recovery): boolean =>
    r.file === null && r.exportStatus === "not-the-selection" && r.gaps === 0 && r.sources.length === 3 && r.members === 3 &&
    r.signers.length === 1 && r.signers[0] === K && r.author === true;
  check(
    "extra members",
    extra(withProof) && extra(withLarge) && same(repost.file, fx.claim) && repost.exportStatus === "exact" &&
      repost.sources.length === 3 && repost.members === 2 && requestLog.length === before,
  );

  report.outcomes.push({
    selection: "A@first + P@first + Proof@first",
    outcome: withProof.file === null ? "exact signed export unavailable" : "exported",
    gaps: withProof.gaps,
    evidence: { body: withProof.body, signers: withProof.signers, author: withProof.author, exportStatus: withProof.exportStatus },
  });

  await planOver(sx, alpha, work);

  const pair = await writeSelection(PDS_PORT, alpha, [sx.Inline, sx.Maximum], work);
  const [inlineWrite, maximumWrite] = pair.writes;
  const inlineAck = inlineWrite?.kind === "inline" ? ackReport("first", "Inline", inlineWrite.ack) : null;
  check("create Inline", inlineAck !== null && inlineAck.status === "acknowledged" && inlineAck.cid === sx.Inline.cid);
  const upload = maximumWrite?.kind === "blob" ? maximumWrite.delivery.upload : null;
  if (upload !== null) report.operations.push({ op: "uploadBlob", repo: "first", member: "Maximum", ...withoutReply(upload) });
  const refused =
    upload !== null && upload.status === "size-refused" && upload.error === EXPECTED_413 && upload.sent === sx.Maximum.bytes.length &&
    maximumWrite?.kind === "blob" && maximumWrite.delivery.ack === null && pair.status === "stopped" && pair.writes.length === 2 &&
    limit === DEFAULT_UPLOAD_LIMIT && limit < sx.Maximum.bytes.length;
  check(
    "refuse Maximum",
    refused,
    upload === null ? "no upload" : upload.status === "size-refused" ? `413 ${upload.error} limit ${limit}` : `${upload.status} ${"failure" in upload ? upload.failure : ""}`,
  );
  // Four outcomes, kept apart. Only a complete 413 establishes a server size limit.
  if (upload?.status === "size-refused") {
    report.outcomes.push({
      member: "Maximum",
      outcome: "server refused the upload",
      httpStatus: upload.httpStatus,
      error: upload.error,
      message: upload.message,
      effectiveUploadLimit: limit,
      requestBodyOctets: upload.sent,
      responseBodyOctets: upload.received,
      octetsReadByServer: "unknown: the service refuses at the declared length and this client cannot observe what it read",
    });
  }
  if (upload?.status === "interrupted") {
    report.outcomes.push({ member: "Maximum", outcome: "upload interrupted", failure: upload.failure, code: upload.code, httpStatus: upload.httpStatus });
  }

  // Inline: one unauthenticated getRecord, the bytes from the reply, no blob operation.
  const inline = readReport("first", "Inline", await readRecord(PDS_PORT, alpha.did, sx.Inline.key, work, "Inline"));
  const alone = recoveryReport("Inline@first", recover([inline], sx.Inline.key, work));
  check(
    "read Inline",
    inline.ok && inline.kind === "body" && inline.cid === sx.Inline.cid && inline.blob === null && same(inline.member, sx.Inline.bytes) &&
      alone.body && alone.signers.length === 0 && alone.author === false && alone.file === null && alone.exportStatus === "no-author",
  );
}

/** The raised setting: [Maximum] through the same writer, its record, then one download. */
async function sizeRaised(sx: SizeFixture, alpha: Session, limit: number | null, work: Work): Promise<void> {
  await planOver(sx, alpha, work);
  const written = await writeSelection(PDS_PORT, alpha, [sx.Maximum], work);
  const write = written.writes[0];
  const upload = write?.kind === "blob" ? write.delivery.upload : null;
  if (upload !== null) report.operations.push({ op: "uploadBlob", repo: "first", member: "Maximum", ...withoutReply(upload) });
  check(
    "upload Maximum",
    upload !== null && upload.status === "matched" && upload.sent === sx.Maximum.bytes.length && limit === RAISED_UPLOAD_LIMIT,
    upload === null ? "no upload" : `${upload.status} limit ${limit}`,
  );
  const ack = write?.kind === "blob" && write.delivery.ack !== null ? ackReport("first", "Maximum", write.delivery.ack) : null;
  check("create Maximum", ack !== null && ack.status === "acknowledged" && ack.cid === sx.Maximum.cid && ack.uri === `at://${alpha.did}/pub.rhizomatic.object2p1/${sx.Maximum.key}` && written.status === "written");
  if (!report.checks.every((c) => c.ok)) throw new Error("Maximum was not delivered: no record read");

  const described = await describeBlob(PDS_PORT, alpha.did, sx.Maximum.key, selectBlob(sx.Maximum), work);
  blobRead("first", "Maximum", described.read);
  check(
    "describe Maximum",
    described.ok && described.delivery.cid === sx.Maximum.cid && described.delivery.did === alpha.did &&
      !described.read.ok && described.read.reason === "blob-unavailable" && downloadLog.length === 0,
  );
  if (!described.ok || !report.checks.every((c) => c.ok)) throw new Error("an earlier check failed: no blob request");

  const maximum = blobRead("first", "Maximum", await fetchBlob(PDS_PORT, described, work));
  const download = downloadLog[0];
  report.operations.push({
    op: "getBlob",
    repo: "first",
    member: "Maximum",
    ...(download === undefined
      ? {}
      : download.ok
        ? { ok: true, did: download.did, cid: download.cid, octets: download.bytes.length, sha256: sha256(download.bytes), meta: download.meta }
        : { ...download }),
  });
  check(
    "download Maximum",
    maximum.ok && maximum.kind === "body" && maximum.cid === sx.Maximum.cid && maximum.did === alpha.did && maximum.key === sx.Maximum.key &&
      same(maximum.member, sx.Maximum.bytes) && maximum.blob !== null && maximum.blob.did === alpha.did &&
      maximum.blob.cid === sx.Maximum.rawCid && maximum.blob.octets === 8_388_608 && maximum.inclusion === "unproven" && downloadLog.length === 1,
  );
  // A body alone: no signer, author false, no signed export. Sources keep DID, key, record CID and raw CID.
  const r = recoveryReport("Maximum@first", recover([maximum], sx.Maximum.key, work));
  check(
    "recover Maximum",
    r.body && r.signers.length === 0 && r.author === false && r.file === null && r.exportStatus === "no-author" && r.gaps === 0 &&
      r.sources.length === 1 && r.sources[0]?.did === alpha.did && r.sources[0]?.key === sx.Maximum.key &&
      r.sources[0]?.cid === sx.Maximum.cid && r.sources[0]?.blob?.cid === sx.Maximum.rawCid && r.sources[0]?.blob?.did === alpha.did,
  );
}

// ---------------------------------------------------------------------------------------------
// Slice 2.8 (docs/alg2/2-8-media.md)

/** The observation for the report: no token and no reply octets, only their length and digest. */
function mediaReport(row: string, observation: UploadObservation | null, decision: Record<string, unknown>): void {
  report.media.push({ row, ...(observation ?? { observation: null }), ...decision });
}

/**
 * The six further requests, appended after the size checks. Each row is one request. A discrepancy
 * stops the run: no later row is sent. Then two recoveries from reads already made, with no request.
 */
async function mediaDefault(bx: BlobFixture, mx: MediaFixture, reads: { proof: Read; large: Read }, alpha: Session, beta: Session, work: Work): Promise<void> {
  if (!report.checks.every((c) => c.ok)) throw new Error("an earlier check failed: no 2.8 request");
  const firstAccount = (o: UploadObservation | null): boolean => o !== null && o.account === "first" && o.sent === 32_769;
  const secondAccount = (o: UploadObservation | null): boolean => o !== null && o.account === "second" && o.sent === 32_769;
  const uploads = requestLog.length;

  // First account: two probes, then Marked through the writer. No record for B or B-marked.
  const first = await mediaFirst(PDS_PORT, alpha, mx, bx.Marked, work);
  mediaReport("first: upload B", first.b, { use: "probe only, no record" });
  check("upload B", firstAccount(first.b) && first.b.requestType === OCTET_STREAM && asPredicted(first.b, mx.B.rawCid), detail(first.b));
  if (first.bMarked !== null) mediaReport("first: upload B-marked", first.bMarked, { use: "probe only, no record" });
  check(
    "upload B-marked",
    firstAccount(first.bMarked) && first.bMarked!.requestType === OCTET_STREAM && asPredicted(first.bMarked!, mx.BMarked.rawCid),
    detail(first.bMarked),
  );
  if (first.stopped !== null) throw new Error(`2.8 stopped at ${first.stopped}`);
  const marked = first.marked!;
  const markedWrite = marked.write.writes[0];
  const markedUpload = markedWrite?.kind === "blob" ? markedWrite.delivery.upload : null;
  mediaReport("first: Marked through the writer", marked.observation, {
    writer: markedUpload === null ? null : markedUpload.status,
    reason: markedUpload !== null && "reason" in markedUpload ? markedUpload.reason : null,
    create: markedWrite?.kind === "blob" && markedWrite.delivery.ack !== null,
    delivered: marked.delivered,
  });
  check(
    "deliver Marked",
    firstAccount(marked.observation) && asPredicted(marked.observation!, bx.Marked.rawCid) && marked.observation!.predicted === DICOM &&
      markedUpload?.status === "refused" && markedUpload.reason === "invalid-record" &&
      markedWrite?.kind === "blob" && markedWrite.delivery.ack === null && marked.write.status === "stopped" &&
      marked.write.writes.length === 1 && marked.delivered.length === 0,
    `${detail(marked.observation)}, writer ${markedUpload?.status ?? "none"}`,
  );
  if (!report.checks.every((c) => c.ok)) throw new Error("2.8 stopped after the first account");

  // Second account: the pending PDF upload, then the identical Large through the writer and its one create.
  const second = await mediaSecond(PDS_PORT, beta, bx.Large, work);
  mediaReport("second: stage Large as application/pdf", second.staged, { use: "pending upload outside the carrier, no record" });
  check("stage Large as PDF", secondAccount(second.staged) && second.staged.requestType === STAGED_PDF && asPredicted(second.staged, bx.Large.rawCid), detail(second.staged));
  if (second.stopped !== null) throw new Error(`2.8 stopped at ${second.stopped}`);
  const large = second.large!;
  const largeWrite = large.write.writes[0];
  const largeUpload = largeWrite?.kind === "blob" ? largeWrite.delivery.upload : null;
  check(
    "upload Large second",
    secondAccount(large.observation) && large.observation!.requestType === OCTET_STREAM && asPredicted(large.observation!, bx.Large.rawCid) &&
      large.observation!.predicted === OCTET_STREAM && largeUpload?.status === "matched",
    `${detail(large.observation)}, writer ${largeUpload?.status ?? "none"}`,
  );
  const ack = large.ack;
  mediaReport("second: identical Large through the writer", large.observation, { writer: largeUpload?.status ?? null, create: ack !== null });
  report.media.push(createRow(large));
  check(
    "create Large second",
    mimeConflict(ack, STAGED_PDF, OCTET_STREAM) && large.write.status === "stopped" && large.write.writes.length === 1 && large.delivered.length === 0,
    ack === null ? "no create" : ack.status === "unresolved" ? `${ack.httpStatus} ${ack.error} ${JSON.stringify(ack.message)}` : "acknowledged",
  );

  // Neither upload supplies a read. The first account's Proof alone stays pending, and the first
  // account's original selection still gives K and the exact 32,970 octets. No request.
  const before = requestLog.length;
  const alone = recoveryReport("Proof@first, no second-account body", recover([reads.proof], bx.Large.key, work));
  check(
    "Proof without a second body",
    !alone.body && alone.pending === 1 && alone.signers.length === 0 && alone.author === null && alone.file === null &&
      alone.sources.length === 1 && alone.sources[0]?.did === alpha.did,
  );
  const original = recoveryReport("Proof@first + Large@first, after 2.8", recover([reads.proof, reads.large], bx.Large.key, work));
  check(
    "first selection unchanged",
    same(original.file, bx.file) && original.file?.length === 32_970 && original.signers.length === 1 && original.signers[0] === K &&
      original.author === true && original.sources.every((s) => s.did === alpha.did) && requestLog.length === before &&
      requestLog.length - uploads === 6,
    `${requestLog.length - uploads} requests in 2.8`,
  );
}

const detail = (o: UploadObservation | null): string =>
  o === null ? "not sent" : `${o.account} ${o.requestType} ${o.httpStatus} ${o.outcome} ${o.fields?.mimeType ?? "-"} exact ${o.exact}`;

// ---------------------------------------------------------------------------------------------
// Slice 2.9 (docs/alg2/2-9-inline-retry.md)

/** The create body octets for a 32-character DID, from the brief: P and A. */
const CREATE_OCTETS = { P: 448, A: 328 } as const;
/** The observed compact getRecord spelling without padding, from the brief: reported, not required. */
const READ_OCTETS = { P: 494, A: 375 } as const;
/** The locked service's predicted answer to a create at an occupied key. */
const OCCUPIED = { status: 500, error: "InternalServerError" } as const;

const workDelta = (before: Record<string, number>, after: Record<string, number>): Record<string, number> =>
  Object.fromEntries(Object.entries(after).map(([k, v]) => [k, v - (before[k] ?? 0)]));
const snapshotWork = (work: Work): Record<string, number> => work.toJSON() as Record<string, number>;

function attemptReport(step: string, attempt: Attempt, note?: string): void {
  report.retry.push({
    step,
    member: attempt.intended.name,
    location: { did: attempt.intended.did, collection: attempt.intended.collection, key: attempt.intended.key },
    intendedCid: attempt.intended.cid,
    intendedOctets: attempt.intended.octets,
    lastDispatch: attempt.lastDispatch,
    experimentLog: attempt.ack,
    publisherView: attempt.view,
    ...(note === undefined ? {} : { note }),
  });
}

function settlementReport(step: string, settlement: Settlement | null, work: Record<string, number>): void {
  if (settlement === null) {
    report.retry.push({ step, settlement: null });
    return;
  }
  const { read, ...rest } = settlement;
  report.retry.push({
    step,
    ...rest,
    read: read.ok ? { ok: true, did: read.did, key: read.key, cid: read.cid, kind: read.kind, inclusion: read.inclusion, octets: read.member.length, padded: read.padded } : { ...read },
    work,
  });
}

/**
 * Six requests in the raised setting's repository, which holds neither A nor P after the size
 * trial. The second publisher's attempt for A passes the retry gate on fixture premises before
 * the first publisher creates A, and its create is delayed until the first publisher has settled.
 */
async function retryRaised(fx: Fixture, alpha: Session, startup: number, work: Work): Promise<void> {
  if (!report.checks.every((c) => c.ok)) throw new Error("an earlier check failed: no 2.9 request");
  const before = requestLog.length;
  // §1 again, before any new request, and no earlier request of this run named A or P.
  const again = checkFixture();
  check(
    "retry fixture",
    same(again.A.bytes, fx.A.bytes) && same(again.P.bytes, fx.P.bytes) && again.A.cid === fx.A.cid && again.P.cid === fx.P.cid &&
      same(again.claim, fx.claim) && requestLog.slice(startup).every((l) => l.member !== "A" && l.member !== "P") && alpha.did.length === 32,
    `DID ${alpha.did.length} characters`,
  );
  const clock = new Clock();
  const resolve: Binding = (did) => (did === alpha.did ? PDS_PORT : null);
  const exact = (r: Recovery): boolean =>
    same(r.file, fx.claim) && r.file?.length === 278 && r.signers.length === 1 && r.signers[0] === K && r.author === true && r.exportStatus === "exact";
  const pending = (r: Recovery): boolean =>
    !r.body && r.signers.length === 0 && r.author === null && r.pending === 1 && r.file === null;

  // Authorize the exact selection, then fix each intended member before dispatch.
  const P = intend(alpha.did, fx.P, work);
  const A = intend(alpha.did, fx.A, work);
  const secondA = intend(alpha.did, fx.A, work);
  report.retry.push({
    step: "authorize",
    selection: [P, A].map((m) => ({ member: m.name, did: m.did, collection: m.collection, key: m.key, cid: m.cid, octets: m.bytes.length })),
    permission: "continuing",
  });

  // The second publisher: an earlier unresolved dispatch, then a vacancy established after it, both
  // fixture premises, all before the first publisher creates A. The gate decides now; the create
  // waits until the first publisher has settled.
  const stipulated = stipulate(secondA, clock);
  const vacancy = { did: alpha.did, collection: secondA.collection, key: secondA.key, at: clock.tick() };
  const premises = { permission: "continuing", removal: "none", vacancy } as const;
  const planned = gate(stipulated.attempt, stipulated.settlement, premises, fx.A.bytes, work);
  attemptReport("second publisher: stipulated earlier dispatch", stipulated.attempt, "fixture premise: no request");
  report.retry.push({ step: "second publisher: gate", premises: { permission: "continuing", removal: "none", vacancy, note: "fixture premise, established after the stipulated dispatch and before the first create of A" }, gate: planned });
  check("gate second attempt", planned.allowed && requestLog.length === before, JSON.stringify(planned));
  if (!planned.allowed) throw new Error("the gate refused the second attempt");

  // 1. P, read P. The admitted proof alone is pending.
  const p = await publish(PDS_PORT, resolve, alpha, P, clock, work);
  attemptReport("create P", p.attempt);
  const pAck = p.attempt.ack;
  check(
    "create P",
    p.attempt.view.status === "acknowledged" && p.settlement === null && pAck?.status === "acknowledged" && pAck.cid === P.cid &&
      pAck.uri === `at://${alpha.did}/${COLLECTION}/${P.key}`,
  );
  const pRead = readReport("first", "P", await readRecord(PDS_PORT, alpha.did, P.key, work, "P"));
  check("read P", pRead.ok && pRead.kind === "proof" && pRead.cid === P.cid && same(pRead.member, P.bytes));
  const alone = recoveryReport("2.9 P@first", recover([pRead], A.key, work));
  check("recover P alone", pending(alone));
  if (!report.checks.every((c) => c.ok)) throw new Error("P was not delivered: no create of A");

  // 2. A, the service's acknowledgment withheld from the publisher at the client boundary.
  let mark = snapshotWork(work);
  const first = await publish(PDS_PORT, resolve, alpha, A, clock, work, { withhold: true });
  attemptReport("first publisher: create A", first.attempt, "simulated loss: the matching acknowledgment is kept in the experiment log and withheld from the publisher");
  settlementReport("first publisher: reconcile A", first.settlement, workDelta(mark, snapshotWork(work)));
  const aAck = first.attempt.ack;
  check(
    "create A withheld",
    aAck?.status === "acknowledged" && aAck.cid === A.cid && aAck.uri === `at://${alpha.did}/${COLLECTION}/${A.key}` &&
      first.attempt.view.status === "uncertain" && first.attempt.view.reason === "withheld",
    aAck === null ? "not sent" : aAck.status,
  );
  const s1 = first.settlement;
  check(
    "reconcile A first",
    s1 !== null && s1.outcome === "satisfied" && s1.requested && s1.cid === A.cid && s1.did === alpha.did && s1.key === A.key &&
      s1.read.ok && same(s1.read.member, A.bytes),
    s1 === null ? "no read" : `${s1.outcome} ${s1.stage} ${s1.reason}`,
  );
  mark = snapshotWork(work);
  const r1 = recoveryReport("2.9 P@first + A@first, first publisher's read", recover(s1 === null ? [pRead] : [pRead, s1.read], A.key, work));
  report.retry.push({ step: "recover P + the first publisher's A", work: workDelta(mark, snapshotWork(work)) });
  check("recover P + A first", s1 !== null && exact(r1) && r1.sources.length === 2 && r1.sources.every((x) => x.did === alpha.did));

  // 3. The second publisher's delayed create at the now occupied key, then its own fresh read.
  // Only after the first publisher's create was acknowledged in the log and settled by its read.
  if (!report.checks.every((c) => c.ok)) throw new Error("A was not settled: the second create is never sent");
  mark = snapshotWork(work);
  const second = retry(PDS_PORT, resolve, alpha, stipulated.attempt, stipulated.settlement, premises, fx.A.bytes, clock, work);
  if (second.result === null) throw new Error("the gate refused the delayed create");
  const raced = await second.result;
  attemptReport("second publisher: create A at the occupied key", raced.attempt, "sent only after the first publisher settled");
  settlementReport("second publisher: reconcile A", raced.settlement, workDelta(mark, snapshotWork(work)));
  const bAck = raced.attempt.ack;
  check(
    "create A race",
    bAck?.status === "unresolved" && bAck.reason === "transport" && bAck.failure === "status" && bAck.httpStatus === OCCUPIED.status &&
      bAck.error === OCCUPIED.error && bAck.received !== null && aAck !== null && bAck.requestSha256 === aAck.requestSha256 &&
      bAck.sent === aAck.sent && raced.attempt.view.status === "uncertain" && raced.attempt.lastDispatch > vacancy.at,
    bAck === null ? "not sent" : bAck.status === "unresolved" ? `${bAck.reason} ${bAck.failure} ${bAck.httpStatus} ${bAck.error} ${JSON.stringify(bAck.message)}` : "acknowledged",
  );
  const s2 = raced.settlement;
  check(
    "reconcile A second",
    s2 !== null && s2.outcome === "satisfied" && s2.requested && s2.cid === A.cid && s2.read.ok && same(s2.read.member, A.bytes) && s2.read !== s1?.read,
    s2 === null ? "no read" : `${s2.outcome} ${s2.stage} ${s2.reason}`,
  );
  mark = snapshotWork(work);
  const r2 = recoveryReport("2.9 P@first + A@first, second publisher's read", recover(s2 === null ? [pRead] : [pRead, s2.read], A.key, work));
  report.retry.push({ step: "recover P + the second publisher's A", work: workDelta(mark, snapshotWork(work)) });
  check("recover P + A second", s2 !== null && exact(r2) && r2.sources.length === 2);

  // Exactly six requests, one session for every write, the same create body for both attempts.
  const logged = requestLog.slice(before);
  const sizes = {
    createP: pAck?.sent ?? null,
    createA: [aAck?.sent ?? null, bAck?.sent ?? null],
    readP: pRead.ok ? pRead.replyOctets : null,
    readA: [s1?.replyOctets ?? null, s2?.replyOctets ?? null],
    expected: { create: CREATE_OCTETS, read: READ_OCTETS, note: "the read lengths describe the observed spelling and are reported, not required" },
    readSha256: [pRead.ok ? pRead.replySha256 : null, s1?.replySha256 ?? null, s2?.replySha256 ?? null],
    padded: [pRead.ok ? pRead.padded : null, s1?.read.ok ? s1.read.padded : null, s2?.read.ok ? s2.read.padded : null],
  };
  report.retry.push({ step: "sizes", ...sizes, ms: logged.map((l) => l.ms) });
  check(
    "retry requests",
    logged.length === 6 && logged.filter((l) => l.method === "POST").every((l) => l.account === "first" && l.authenticated) &&
      logged.filter((l) => l.method === "GET").every((l) => !l.authenticated && l.account === null) &&
      sizes.createP === CREATE_OCTETS.P && sizes.createA[0] === CREATE_OCTETS.A && sizes.createA[1] === CREATE_OCTETS.A,
    `${logged.length} requests, create ${sizes.createP}/${sizes.createA.join("/")}, read ${sizes.readP}/${sizes.readA.join("/")}`,
  );
}

// ---------------------------------------------------------------------------------------------
// Slice 2.10 (docs/alg2/2-10-blob-repair.md)

/** A fresh read for the report: no member octets. */
function blobReadReport(read: BlobRead): Record<string, unknown> {
  const { read: admitted, ...rest } = read;
  return {
    ...rest,
    read: admitted.ok
      ? { ok: true, did: admitted.did, key: admitted.key, cid: admitted.cid, kind: admitted.kind, inclusion: admitted.inclusion, octets: admitted.member.length, blob: admitted.blob }
      : { ...admitted },
  };
}

/** The attempt for the report: no member octets. A pure function of the frozen attempt. */
function repairReport(attempt: RepairAttempt): Record<string, unknown> {
  return {
    intended: attempt.intended,
    first: blobReadReport(attempt.first),
    offer: attempt.offer,
    dispatch: attempt.dispatch,
    upload: attempt.upload,
    second: attempt.second === null ? null : blobReadReport(attempt.second),
    outcome: attempt.outcome,
    stage: attempt.stage,
    reason: attempt.reason,
    inclusion: attempt.inclusion,
  };
}

const exactMissing = (read: BlobRead | null): boolean =>
  read !== null && read.outcome === "unresolved" && read.stage === "download" && read.reason === "status" && read.missing === "InvalidRequest" &&
  read.download !== null && read.download.httpStatus === 400 && read.download.error === "InvalidRequest" && read.download.message === BLOB_NOT_FOUND &&
  read.download.ceiling === 32_769;

/**
 * Seven requests for the first account's Large, after 2.8. The disk fault, the repair attempt, the
 * operator's restoration and a new read, in that order. A discrepancy stops the run.
 */
async function repairDefault(bx: BlobFixture, reads: { proof: Read; large: Read }, alpha: Session, root: RunRoot, work: Work): Promise<void> {
  if (!report.checks.every((c) => c.ok)) throw new Error("an earlier check failed: no 2.10 request");
  const before = requestLog.length;
  const resolve: Binding = (did) => (did === alpha.did ? PDS_PORT : null);
  const exact = (r: Recovery): boolean =>
    same(r.file, bx.file) && r.file?.length === LARGE_FILE_OCTETS && sha256(r.file) === LARGE_FILE_SHA256 &&
    r.signers.length === 1 && r.signers[0] === K && r.author === true && r.exportStatus === "exact";
  const pending = (r: Recovery): boolean =>
    !r.body && r.signers.length === 0 && r.author === null && r.pending === 1 && r.file === null && r.gaps === 1;
  const phase = (): { work: Record<string, number>; requests: number } => ({ work: snapshotWork(work), requests: requestLog.length });
  const since = (mark: { work: Record<string, number>; requests: number }) => ({
    work: workDelta(mark.work, snapshotWork(work)),
    requests: requestLog.slice(mark.requests).map((l) => ({ operation: l.operation, status: l.status, outcome: l.outcome, sent: l.sent, received: l.received, ceiling: l.ceiling, ms: l.ms })),
  });

  // Freeze the intended delivery and check it against §5 before anything else.
  const intended = intendBlob(alpha.did, bx.Large, work);
  const earlier = recoveryReport("2.10 Proof@first + Large@first, the 2.6 selection", recover([reads.proof, reads.large], bx.Large.key, work));
  check(
    "repair fixture",
    intended.did === alpha.did && intended.key === "a1e6c5f6f0f8e83957e911af38f5e7bee4e6e677c3d76e1d9be09d375ccd31c6" &&
      intended.cid === "bafyreihp3lnhu23eald5cvoxdngjr3qyl5ayxp4hlfxqcwquhwgwlg4ali" &&
      intended.rawCid === "bafkreifb43c7n4hy5a4vp2irv44plz564ttom56d25xb3g7atu3vztjryy" && intended.rawCid === rawCid(intended.key) &&
      intended.size === 32_769 && intended.sha256 === intended.key && same(intended.bytes, bx.Large.bytes) && same(intended.record, bx.Large.record) &&
      exact(earlier) && requestLog.length === before,
  );
  report.repair.push({ step: "intend", intended: { name: intended.name, did: intended.did, collection: intended.collection, key: intended.key, cid: intended.cid, rawCid: intended.rawCid, size: intended.size, sha256: intended.sha256 } });

  if (!report.checks.every((c) => c.ok)) throw new Error("the repair fixture failed: no disk fault");
  // The disk fault: the harness, never the publisher or the reader, moves aside the one file.
  const holdCost: DiskCost = newCost();
  let held: Held | null = null;
  try {
    held = holdBlob(root, alpha.did, intended.rawCid, bx.Large.bytes, holdCost);
  } catch (error) {
    report.repair.push({ step: "harness: hold Large", refused: error instanceof Error ? error.message : "unknown", cost: holdCost });
  }
  if (held !== null) {
    report.repair.push({ step: "harness: hold Large", source: ["<run>", ...held.relative].join("/"), holding: `<run>/${held.holding.slice(root.path.length + 1)}`, size: held.size, sha256: held.sha256, cost: holdCost });
  }
  check("hold Large", held !== null && held.sha256 === intended.sha256 && requestLog.length === before, held === null ? "refused" : undefined);
  if (held === null) throw new Error("the disk fault was refused: no 2.10 request");

  // The repair: one sequence with continuing permission for this exact delivery, service and session.
  let intent: IntentState = { permission: "continuing", removal: "none" };
  const permission: RepairPermission = {
    did: intended.did, collection: intended.collection, key: intended.key, cid: intended.cid, rawCid: intended.rawCid, sha256: intended.sha256,
    service: PDS_PORT, account: alpha.account, state: () => intent,
  };
  let mark = phase();
  const attempt = await repairBlob(resolve, alpha, intended, permission, work);
  // The intent ends with the sequence. Nothing below may upload.
  intent = { permission: "ended", removal: "none" };
  const repairCost = since(mark);
  const recorded = JSON.stringify(repairReport(attempt));
  report.repair.push({ step: "repair attempt", attempt: JSON.parse(recorded) as unknown, ...repairCost });

  check("missing Large", attempt.first.cid === intended.cid && attempt.first.record.httpStatus === 200 && exactMissing(attempt.first) && attempt.offer === "InvalidRequest", `${attempt.first.stage} ${attempt.first.reason} ${attempt.first.download?.httpStatus ?? "-"} ${attempt.first.download?.error ?? "-"} ${JSON.stringify(attempt.first.download?.message ?? null)}`);
  mark = phase();
  const withFirst = recoveryReport("2.10 Proof@first + first read of Large", recover([reads.proof, attempt.first.read], bx.Large.key, work));
  check("recover Proof + missing Large", pending(withFirst) && requestLog.length === mark.requests);
  const reply = uploadReplies.get(attempt) ?? null;
  check(
    "upload Large again",
    attempt.dispatch?.allowed === true && attempt.upload !== null && attempt.upload.status === "matched" && attempt.upload.sent === 32_769 &&
      same(reply, expectedUploadReply(intended.rawCid, OCTET_STREAM, 32_769)),
    attempt.upload === null ? `no upload: ${JSON.stringify(attempt.dispatch)}` : `${attempt.upload.status}`,
  );
  check("still missing Large", attempt.second !== null && attempt.second.cid === intended.cid && exactMissing(attempt.second), attempt.second === null ? "no second read" : `${attempt.second.stage} ${attempt.second.reason}`);
  const withSecond = recoveryReport("2.10 Proof@first + second read of Large", recover(attempt.second === null ? [reads.proof] : [reads.proof, attempt.second.read], bx.Large.key, work));
  check("recover Proof + second read", pending(withSecond));
  check(
    "repair unresolved",
    attempt.outcome === "unresolved" && attempt.stage === "second-read" && attempt.inclusion === "unproven" && Object.isFrozen(attempt) &&
      Object.isFrozen(attempt.first) && attempt.second !== null && Object.isFrozen(attempt.second) && !attempt.read.ok &&
      requestLog.length - before === 5,
    `${attempt.outcome} ${attempt.stage} ${attempt.reason}`,
  );
  if (!report.checks.every((c) => c.ok)) throw new Error("the repair did not go as predicted: no restoration");

  // The separate operator intervention, only after the unresolved outcome is recorded.
  const restoreCost: DiskCost = newCost();
  let restored = false;
  let refusal: string | null = null;
  try {
    restoreBlob(held, bx.Large.bytes, restoreCost);
    restored = true;
  } catch (error) {
    refusal = error instanceof Error ? error.message : "unknown";
  }
  report.repair.push({ step: "operator: restore Large", intervention: "separate operator intervention, not part of the repair attempt", restored, refusal, cost: restoreCost });
  check("restore Large", restored && requestLog.length - before === 5, refusal ?? undefined);
  if (!restored) throw new Error("the restoration was refused: no later read");

  // A new read, with no upload permission: requests 6 and 7.
  mark = phase();
  const later = await readBlobOnce(resolve, intended, work);
  report.repair.push({ step: "later read, no permission", read: blobReadReport(later), ...since(mark) });
  check(
    "later read Large",
    later.outcome === "satisfied" && later.cid === intended.cid && later.read.ok && later.read.kind === "body" && same(later.read.member, intended.bytes) &&
      later.read.blob !== null && later.read.blob.octets === 32_769 && later.read.blob.cid === intended.rawCid && later.read.inclusion === "unproven" &&
      later.download?.octets === 32_769 && later.download.sha256 === intended.sha256,
    `${later.outcome} ${later.stage} ${later.reason}`,
  );
  mark = phase();
  const withLater = recoveryReport("2.10 Proof@first + later read of Large", recover([reads.proof, later.read], bx.Large.key, work));
  report.repair.push({ step: "recover Proof + the later read", ...since(mark) });
  check("recover Proof + later Large", exact(withLater) && withLater.sources.length === 2 && withLater.sources[1]?.blob?.cid === intended.rawCid && withLater.sources.every((x) => x.did === alpha.did));

  // The earlier attempt is untouched by the later read: still unresolved, the same record.
  check(
    "repair still unresolved",
    attempt.outcome === "unresolved" && JSON.stringify(repairReport(attempt)) === recorded && Object.isFrozen(attempt) && !attempt.read.ok &&
      attempt.second !== null && !attempt.second.read.ok,
    `${attempt.outcome} ${attempt.stage} ${attempt.reason}`,
  );
  report.repair.push({ step: "repair attempt after the later read", outcome: attempt.outcome, stage: attempt.stage, reason: attempt.reason, unchanged: JSON.stringify(repairReport(attempt)) === recorded });
  const again = recoveryReport("2.10 Proof@first + Large@first, the 2.6 selection again", recover([reads.proof, reads.large], bx.Large.key, work));
  check("earlier selection unchanged", exact(again) && reads.large.ok && reads.large.blob?.did === alpha.did);

  const logged = requestLog.slice(before);
  check(
    "repair requests",
    logged.length === 7 && logged.filter((l) => l.method === "POST").length === 1 && logged.every((l) => l.member === "Large") &&
      logged.filter((l) => l.method === "POST").every((l) => l.account === "first" && l.authenticated && l.operation === `${REPO}uploadBlob`) &&
      logged.filter((l) => l.method === "GET").every((l) => !l.authenticated && l.account === null) &&
      logged.every((l) => l.operation !== `${REPO}createRecord`),
    `${logged.length} requests: ${logged.map((l) => `${l.operation.split(".").pop()} ${l.status}`).join(", ")}`,
  );
}

async function main(): Promise<number> {
  const [dir, mode] = process.argv.slice(2);
  const setting: Setting = mode === "raised" ? "raised" : "default";
  report.setting = setting;
  const expectedChecks: readonly string[] = setting === "raised" ? RAISED_CHECKS : DEFAULT_CHECKS;
  const expectedRequests = setting === "raised" ? RAISED_REQUESTS : DEFAULT_REQUESTS;
  let startup = 0;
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
  if (dir === undefined || (mode !== undefined && !["default", "raised", "--hang"].includes(mode))) {
    report.failure = "usage: inner.ts <private run directory> [default | raised | --hang]";
    return 2;
  }
  const work = new Work();
  let child: ChildProcess | null = null;
  let directory: Directory | null = null;
  try {
    // Slice 2.10: claim the fresh private run root before anything is written into it.
    const rootCost = newCost();
    const root = claimRunRoot(dir, rootCost);
    report.runRoot = { claimed: true, mode: "0700", fresh: true, cost: rootCost };
    const fx = checkFixture();
    check("fixture", true);
    const bx = checkBlobFixture(fx);
    check("blob fixture", true);
    const sx = checkSizeFixture(fx);
    check("size fixture", true);
    // Slice 2.8: all four 32,769-octet inputs before any write. The raised setting is unchanged.
    const mx = setting === "default" ? checkMediaFixture(bx) : null;
    if (mx !== null) check("media fixture", true);
    directory = await startDirectory(DIRECTORY_PORT);
    child = startPds(dir, setting);
    report.startupMs = await waitHealthy(child);
    check("health", true);
    startup = requestLog.length;
    if (mode === "--hang") {
      // For the timeout demonstration only: hold the services until the outer deadline.
      process.stdout.write("HANGING\n");
      await new Promise(() => undefined);
    }
    // The service's own report of its effective upload limit.
    const described = await describeServer(PDS_PORT);
    report.effectiveUploadLimit = described.blobUploadLimit;
    const limit = described.blobUploadLimit;
    check(
      "effective limit",
      limit === (setting === "raised" ? RAISED_UPLOAD_LIMIT : DEFAULT_UPLOAD_LIMIT),
      `blobUploadLimit ${limit}`,
    );
    const alpha = await createAccount(PDS_PORT, "trialfirst", "first");
    if (setting === "raised") {
      report.accounts = [{ name: "first", did: alpha.did, handle: alpha.handle, sent: alpha.sent, received: alpha.received }];
      check("accounts", alpha.did.startsWith("did:plc:"));
      await sizeRaised(sx, alpha, limit, work);
      report.directory = { ...directory.counts };
      check("directory", directory.counts.accepted === 1 && directory.counts.refused === 0);
      await retryRaised(fx, alpha, startup, work);
    } else {
      const beta = await createAccount(PDS_PORT, "trialsecond", "second");
      report.accounts = [
        { name: "first", did: alpha.did, handle: alpha.handle, sent: alpha.sent, received: alpha.received },
        { name: "second", did: beta.did, handle: beta.handle, sent: beta.sent, received: beta.received },
      ];
      check("accounts", alpha.did !== beta.did && alpha.did.startsWith("did:plc:") && beta.did.startsWith("did:plc:"));
      const inline = await scenario(fx, alpha, beta, work);
      const blob = await blobScenario(bx, alpha, work);
      report.directory = { ...directory.counts };
      check("directory", directory.counts.accepted === 2 && directory.counts.refused === 0);
      await sizeDefault(fx, sx, { ...inline, ...blob }, alpha, limit, work);
      await mediaDefault(bx, mx!, blob, alpha, beta, work);
      await repairDefault(bx, blob, alpha, root, work);
    }
    // Every request after startup, exactly and in order.
    const actual = requestLog.slice(startup).map(asExpected);
    const matches = JSON.stringify(actual) === JSON.stringify(expectedRequests);
    check("requests", matches, matches ? `${actual.length} requests` : `got ${JSON.stringify(actual)}`);
  } catch (error) {
    report.failure = error instanceof Error ? error.message : "unknown failure";
  } finally {
    await stop(child, directory);
    report.work = work.toJSON();
    report.requests = requestLog.slice(startup);
  }
  const names = report.checks.map((c) => c.name).join("|");
  report.ok = report.failure === null && names === expectedChecks.join("|") && report.checks.every((c) => c.ok);
  return report.ok ? 0 : 1;
}

const code = await main();
process.stdout.write(`REPORT ${JSON.stringify(report)}\n`);
process.exit(code);
