// Local SQLite store for alg 2 assertion bodies, detached proofs, containers and additive revisions.

import { closeSync, existsSync, openSync, readSync, realpathSync, statSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { DatabaseSync, type StatementSync } from "node:sqlite";
import {
  acceptBody, ASSERTION_DOMAIN, bound, checkSize, decodeAssertionIn, GENERATION, PROFILE,
  readHead, sha256, type AssertionBody, type Target,
} from "../assertion.ts";
import { Budget, freshBudget, type Limits } from "../budget.ts";
import type { Qualification } from "../evidence.ts";
import { MEMBER_DOMAINS, type MemberRefusal } from "../domains.ts";
import { compareOctets, hexOf, latin1 } from "../octets.ts";
import { checkProof, proofFields, SIGNATURE_DOMAIN } from "../proof.ts";
import { inspectRequest, isRequest, responseType, type Request } from "../request.ts";
import { admits, keyOf, named, PROOF_MEDIA, refOf, sameTarget, textOf, windowOf, type Fields } from "../response.ts";
import { equal } from "../restricted.ts";
import { encodeValue, inspectValue, type Value, type ValueInput } from "../../value.ts";
import { encodedOctets } from "../value/bytes.ts";
import { makeValueIn } from "../value/construct.ts";
import {
  contextKey, coordHash, isLockError, locationHash, revisionDigest, roleHash, StoreError,
  targetHash, validateContainer, validatePath, type ContainerId, type StoreErrorReason,
} from "./keys.ts";
import {
  DDL, EXPECTED_SCHEMA, PRAGMAS, SCHEMA_CHECK_SQL, STATEMENTS, STORE_FORMAT, STORE_PROFILE,
  STORE_VERSION, TX, type StatementName,
} from "./statements.ts";

export { StoreError, type ContainerId, type StoreErrorReason };

const SQLITE_MAGIC = Buffer.from("SQLite format 3\0", "ascii");
const NONE_OBSERVED: Qualification = 1;
const DEFAULT_BUSY_TIMEOUT_MS = 5_000;

export interface StoreOptions {
  readonly busyTimeoutMs?: number;
  /** Set false to require an initialized store. The handle still permits imports. */
  readonly create?: boolean;
}
export interface RevisionInfo { readonly rev: number; readonly revision: Uint8Array; readonly qualification: Qualification }
export type ImportRefusal = Exclude<MemberRefusal, "invalid-program"> | "unsupported-member" | "identity-conflict" | "head-changed";
export type ImportResult =
  | { readonly ok: true; readonly rev: number; readonly revision: Uint8Array; readonly created: boolean; readonly bodiesAdded: number; readonly proofsAdded: number }
  | { readonly ok: false; readonly reason: ImportRefusal; readonly member: number | null };
export interface QueryOptions { readonly allowBatch?: boolean; readonly includeBodies?: boolean; readonly limits?: Limits }
export type StoreAnswer =
  | { readonly kind: "complete"; readonly qualification: Qualification; readonly rows: Uint8Array; readonly digest: Uint8Array; readonly bodies?: readonly Uint8Array[] }
  | { readonly kind: "unavailable"; readonly qualification: Qualification }
  | { readonly kind: "missing" };
export interface Store {
  readonly importItems: (container: ContainerId, items: readonly Uint8Array[], limits?: Limits, expectedHead?: Uint8Array | null) => ImportResult;
  readonly query: (requests: readonly Request[], opts?: QueryOptions) => StoreAnswer[];
  readonly head: (container: ContainerId) => RevisionInfo | null;
  readonly revision: (container: ContainerId, rev: number) => RevisionInfo | null;
  readonly close: () => void;
}
export interface SkippedProofs { readonly source: Uint8Array; readonly boundary: Uint8Array; readonly proofs: string[]; readonly refs: [string, string][]; }
const storeSkipped = new WeakMap<Store, () => SkippedProofs[]>();
/** Diagnostic counts of stored proofs read by the proof index and skipped for failing verification on this handle (spec/alg2/03-proofs.md §4). */
export function skippedProofs(store: Store): SkippedProofs[] { return storeSkipped.get(store)?.() ?? []; }

type NoAnswer = Exclude<StoreAnswer, { readonly kind: "complete" }>;
type RowsAnswer = NoAnswer | { readonly kind: "complete"; readonly rows: ValueInput };
type QueryRows = (requests: readonly Request[], opts?: QueryOptions) => RowsAnswer[];
const localRows = new WeakMap<Store, { readonly query: Store["query"]; readonly rows: QueryRows }>();
/** Inspected rows without the byte round trip, only for a handle made by localStore that still holds its own query. */
export function localQueryRows(store: Store): QueryRows | undefined {
  const own = localRows.get(store);
  return own !== undefined && Object.getOwnPropertyDescriptor(store, "query")?.value === own.query ? own.rows : undefined;
}

interface PreparedPointer { readonly position: number; readonly targetHash: Uint8Array; readonly roleHash: Uint8Array; readonly contextKey: Uint8Array; readonly locHash: Uint8Array | null }
interface PreparedBody { readonly index: number; readonly ref: Uint8Array; readonly bytes: Uint8Array; readonly author: Uint8Array; readonly pointers: readonly PreparedPointer[] }
interface PreparedProof { readonly index: number; readonly proofHash: Uint8Array; readonly targetRef: Uint8Array; readonly bytes: Uint8Array }
interface ResolvedRevision { readonly containerId: number; readonly rev: number; readonly qualification: Qualification }
type BodyRow = { readonly ref: Uint8Array; readonly bytes: Uint8Array | null };
type PointerRow = { readonly ref: Uint8Array; readonly position: number; readonly bytes: Uint8Array | null };

const optTime = (t: bigint | null): ValueInput => t === null ? { kind: "none" } : { kind: "some", value: { kind: "time", microseconds: t } };
const optText = (s: string | null): ValueInput => s === null ? { kind: "none" } : { kind: "some", value: { kind: "text", value: s } };
const headerInput = (ref: Uint8Array, body: AssertionBody): ValueInput => [
  ["author", { kind: "key", key: body.author }], ["authored", optTime(body.authored)],
  ["generation", { kind: "number", numerator: BigInt(GENERATION), denominator: 1n }],
  ["lower", optTime(body.lower)], ["profile", { kind: "text", value: PROFILE }],
  ["ref", { kind: "ref", address: ref }], ["upper", optTime(body.upper)],
];
const pointerInput = (ref: Uint8Array, pos: number, body: AssertionBody): ValueInput => {
  const p = body.pointers[pos]!;
  return [["context", optText(p.context)], ["position", { kind: "number", numerator: BigInt(pos), denominator: 1n }], ["ref", { kind: "ref", address: ref }], ["role", { kind: "text", value: p.role }], ["target", p.target]];
};
const proofInput = (ref: Uint8Array, signer: Uint8Array, proofBytes: Uint8Array): ValueInput =>
  [["proof", { kind: "bytes", media: PROOF_MEDIA, contents: proofBytes }], ["ref", { kind: "ref", address: ref }], ["signer", { kind: "key", key: signer }]];

function mapSqliteError(error: unknown, fallback: StoreErrorReason, message: string): StoreError {
  if (error instanceof StoreError) return error;
  if (isLockError(error)) return new StoreError("locked", "store database is locked by another writer", { cause: error });
  return new StoreError(fallback, message, { cause: error });
}

/** O(1) read-only check before setting WAL. Returns true when an empty-schema SQLite file still needs creation. */
function inspectExistingFile(filePath: string): boolean {
  const stat = statSync(filePath);
  if (stat.isDirectory()) throw new StoreError("invalid-path", "the store path is a directory");
  if (stat.size === 0) throw new StoreError("empty-file", "existing store file is empty");
  const headLen = Math.min(stat.size, 100);
  const header = Buffer.alloc(headLen);
  const fd = openSync(filePath, "r");
  try { readSync(fd, header, 0, headLen, 0); } finally { closeSync(fd); }
  const magicLen = Math.min(headLen, SQLITE_MAGIC.length);
  if (!header.subarray(0, magicLen).equals(SQLITE_MAGIC.subarray(0, magicLen))) {
    throw new StoreError("not-sqlite", "file does not begin with a SQLite header");
  }
  if (stat.size < 100) throw new StoreError("truncated", "SQLite header is truncated");
  const rawPs = header.readUInt16BE(16);
  const pageSize = rawPs === 1 ? 65536 : rawPs;
  if (pageSize < 512 || pageSize > 65536 || (pageSize & (pageSize - 1)) !== 0) {
    throw new StoreError("corrupt", "invalid SQLite page size");
  }
  const hdrPages = header.readUInt32BE(28);
  const walPath = `${filePath}-wal`;
  const hasWal = existsSync(walPath) && statSync(walPath).size > 0;
  if (stat.size < pageSize || stat.size % pageSize !== 0 || (!hasWal && hdrPages > 0 && stat.size < hdrPages * pageSize)) {
    throw new StoreError("truncated", "database file length disagrees with its SQLite header");
  }

  let ro: DatabaseSync;
  try { ro = new DatabaseSync(filePath, { readOnly: true }); } catch (error) {
    throw mapSqliteError(error, "corrupt", "failed to open existing SQLite file read-only");
  }
  try {
    if (!hasWal) {
      const pageCount = Number((ro.prepare(PRAGMAS.getPageCount).get() as { page_count?: number } | undefined)?.page_count ?? 0);
      if (pageCount < 1 || stat.size < pageCount * pageSize) {
        throw new StoreError("truncated", "database file is shorter than its declared page count");
      }
    }
    return needsSchema(ro);
  } catch (error) {
    throw mapSqliteError(error, "corrupt", "existing store file failed read-only verification");
  } finally {
    ro.close();
  }
}

function needsSchema(db: DatabaseSync): boolean {
  const schema = db.prepare(SCHEMA_CHECK_SQL).all() as { type: string; name: string; tbl_name: string; sql: string | null }[];
  if (schema.length === 0) return true;
  if (
    schema.length !== EXPECTED_SCHEMA.length
    || schema.some((r, i) => {
      const [t, n, tbl, sql] = EXPECTED_SCHEMA[i]!;
      return r.type !== t || r.name !== n || r.tbl_name !== tbl || r.sql !== sql;
    })
  ) {
    throw new StoreError("foreign-database", "SQLite database does not match the alg 2 store schema");
  }
  const meta = db.prepare(STATEMENTS.getMeta);
  const val = (k: string) => (meta.get(k) as { value?: string } | undefined)?.value;
  if (val("format") !== STORE_FORMAT || val("version") !== STORE_VERSION || val("profile") !== STORE_PROFILE) {
    throw new StoreError("wrong-format", "store format marker does not match this store");
  }
  return false;
}

function applyPragmas(db: DatabaseSync, busyTimeoutMs: number): void {
  const check = (setSql: string, getSql: string, col: string, ok: (v: unknown) => boolean) => {
    db.exec(setSql);
    const row = db.prepare(getSql).get() as Record<string, unknown> | undefined;
    if (!ok(row?.[col])) throw new StoreError("pragma-mismatch", `pragma check failed for ${col}`);
  };
  check(`PRAGMA busy_timeout = ${busyTimeoutMs}`, PRAGMAS.getBusyTimeout, "timeout", (v) => v === busyTimeoutMs);
  check(PRAGMAS.setForeignKeys, PRAGMAS.getForeignKeys, "foreign_keys", (v) => v === 1);
  check(PRAGMAS.setWal, PRAGMAS.getJournalMode, "journal_mode", (v) => String(v ?? "").toLowerCase() === "wal");
  check(PRAGMAS.setSynchronousFull, PRAGMAS.getSynchronous, "synchronous", (v) => v === 2);
}

/** Validates, decodes and pre-hashes every import item before any write transaction starts. */
function prepareImport(
  items: readonly Uint8Array[],
  budget: Budget,
): { readonly ok: true; readonly bodies: readonly PreparedBody[]; readonly proofs: readonly PreparedProof[] }
  | { readonly ok: false; readonly reason: ImportRefusal; readonly member: number } {
  const bodies = new Map<string, PreparedBody>();
  const proofs = new Map<string, PreparedProof>();
  budget.spendCandidates(items.length);
  budget.step(items.length);
  for (let i = 0; i < items.length; i += 1) {
    const raw: unknown = items[i];
    if (!(raw instanceof Uint8Array)) throw new TypeError("each import item must be a Uint8Array");
    if (raw.length === 0) return { ok: false, reason: "invalid-encoding", member: i };
    checkSize(raw);
    budget.checkItemOctets(raw.length, "member");
    budget.spendSuppliedOctets(raw.length);
    const copy = new Uint8Array(raw);
    const head = readHead(copy);
    if (!head.ok) return { ok: false, reason: "invalid-encoding", member: i };
    if (head.domain === ASSERTION_DOMAIN) {
      if (!bound(head.reader, head.count)) return { ok: false, reason: "unsupported", member: i };
      const decoded = acceptBody(copy, head.reader, head.count, budget);
      if (!decoded.ok) return { ok: false, reason: "invalid-body", member: i };
      const k = latin1(decoded.ref);
      const prev = bodies.get(k);
      if (prev !== undefined) {
        if (!equal(prev.bytes, copy)) return { ok: false, reason: "identity-conflict", member: i };
        continue;
      }
      const pointers = decoded.body.pointers.map((p, position) => ({
        position, targetHash: targetHash(p.target, budget), roleHash: roleHash(p.role),
        contextKey: contextKey(p.context), locHash: p.target.kind === "external" ? locationHash(p.target.scheme, p.target.locator) : null,
      }));
      bodies.set(k, { index: i, ref: decoded.ref, bytes: copy, author: decoded.body.author, pointers });
    } else if (head.domain === SIGNATURE_DOMAIN) {
      if (!bound(head.reader, head.count)) return { ok: false, reason: "unsupported", member: i };
      const shape = proofFields(head.reader, head.count);
      if (!shape.ok) return { ok: false, reason: "invalid-proof", member: i };
      const hash = sha256(copy);
      const k = latin1(hash);
      const prev = proofs.get(k);
      if (prev !== undefined) {
        if (!equal(prev.bytes, copy)) return { ok: false, reason: "identity-conflict", member: i };
        continue;
      }
      proofs.set(k, { index: i, proofHash: hash, targetRef: shape.ref, bytes: copy });
    } else {
      return { ok: false, reason: MEMBER_DOMAINS.includes(head.domain) ? "unsupported-member" : "invalid-encoding", member: i };
    }
  }
  return { ok: true, bodies: [...bodies.values()], proofs: [...proofs.values()] };
}

/** Opens or creates a local alg 2 SQLite store file. Body and proof bytes are verified against their Ref and hash on read; missing or altered membership and index rows are not detected. */
export function localStore(path: string, opts?: StoreOptions): Store {
  const filePath = validatePath(path);
  if (opts !== undefined && (typeof opts !== "object" || opts === null)) throw new TypeError("store options must be an object");
  const busyTimeoutMs = opts?.busyTimeoutMs ?? DEFAULT_BUSY_TIMEOUT_MS;
  if (typeof busyTimeoutMs !== "number" || !Number.isSafeInteger(busyTimeoutMs) || busyTimeoutMs < 0) {
    throw new TypeError("busyTimeoutMs must be a nonnegative safe integer");
  }
  const { create = true } = opts ?? {};
  if (typeof create !== "boolean") throw new TypeError("create must be a boolean");
  const exists = existsSync(filePath);
  if (!create && !exists) throw new StoreError("missing-store", "store file does not exist");
  const target = create ? filePath : realpathSync(filePath);
  const needsInit = !exists || inspectExistingFile(target);
  if (!create && needsInit) throw new StoreError("missing-store", "SQLite file has no store schema");

  let db: DatabaseSync;
  // Enforce non-creation at SQLite open too, in case the file vanished after inspection.
  try { db = new DatabaseSync(create ? target : pathToFileURL(target).href + "?mode=rw"); } catch (error) {
    throw mapSqliteError(error, "corrupt", "failed to open SQLite store file");
  }
  try {
    // The path may now point at a different database. Check the handle we will use before setting WAL.
    if (!create && needsSchema(db)) throw new StoreError("missing-store", "SQLite file has no store schema");
    applyPragmas(db, busyTimeoutMs);
    if (needsInit) {
      db.exec(TX.beginImmediate);
      try {
        for (const sql of DDL) db.exec(sql);
        const putMeta = db.prepare(STATEMENTS.putMeta);
        putMeta.run("format", STORE_FORMAT);
        putMeta.run("version", STORE_VERSION);
        putMeta.run("profile", STORE_PROFILE);
        db.exec(TX.commit);
      } catch (error) {
        try { db.exec(TX.rollback); } catch { /* rollback best effort */ }
        throw error;
      }
    }
  } catch (error) {
    db.close();
    throw mapSqliteError(error, "corrupt", "failed to initialize SQLite store");
  }

  let closed = false;
  const cache = new Map<StatementName, StatementSync>();
  const revCache = new Map<string, ResolvedRevision>();
  const skipped = new Map<string, { source: Uint8Array; boundary: Uint8Array; proofs: Set<string>; refs: Map<string, string> }>();
  const noteSkipped = (src: Uint8Array, bnd: Uint8Array, hash: Uint8Array, ref: Uint8Array, role: string) => {
    const ck = `${src.length}:${latin1(src)}|${latin1(bnd)}`;
    const rec = skipped.get(ck) ?? { source: new Uint8Array(src), boundary: new Uint8Array(bnd), proofs: new Set(), refs: new Map() };
    skipped.set(ck, rec); rec.proofs.add(hexOf(hash)); rec.refs.set(hexOf(ref), role);
  };
  const ensureOpen = () => { if (closed) throw new StoreError("closed", "store is closed"); };
  const stmt = (name: StatementName): StatementSync => {
    let s = cache.get(name);
    if (s === undefined) cache.set(name, (s = db.prepare(STATEMENTS[name])));
    return s;
  };

  function decodeBodyRow(ref: Uint8Array, bytes: Uint8Array | null, budget: Budget) {
    if (!(bytes instanceof Uint8Array)) throw new StoreError("corrupt", "missing body payload for indexed ref");
    const decoded = decodeAssertionIn(bytes, ref, budget);
    if (!decoded.ok) throw new StoreError("corrupt", `stored body failed verification: ${decoded.reason}`);
    return { bytes: new Uint8Array(bytes), body: decoded.body };
  }

  function resolveRevision(source: Uint8Array, boundary: Uint8Array, revision: Uint8Array): ResolvedRevision | null {
    const cRow = stmt("getContainer").get(coordHash(source, boundary), source, boundary) as { id: number; head_rev: number } | undefined;
    if (cRow === undefined) return null;
    const rRow = stmt("getRevision").get(cRow.id, revision) as { rev: number; qualification: number } | undefined;
    return rRow === undefined ? null : { containerId: cRow.id, rev: rRow.rev, qualification: rRow.qualification as Qualification };
  }

  function importItems(container: ContainerId, items: readonly Uint8Array[], limits?: Limits, expectedHead?: Uint8Array | null): ImportResult {
    ensureOpen();
    const { source, boundary } = validateContainer(container);
    if (!Array.isArray(items)) throw new TypeError("import items must be an array");
    const badHead = expectedHead !== undefined && expectedHead !== null && !(expectedHead instanceof Uint8Array);
    if (badHead) throw new TypeError("expectedHead must be Uint8Array or null");
    const prepared = prepareImport(items, freshBudget(limits));
    if (!prepared.ok) return prepared;

    const cHash = coordHash(source, boundary);
    try { db.exec(TX.beginImmediate); } catch (error) {
      if (isLockError(error)) throw new StoreError("locked", "store database is locked by another writer", { cause: error });
      throw error;
    }
    try {
      const cRow = stmt("getContainer").get(cHash, source, boundary) as { id: number; head_rev: number } | undefined;
      const existingId = cRow?.id ?? null;
      const headRev = cRow?.head_rev ?? 0;
      if (expectedHead !== undefined) {
        const cur = existingId !== null && headRev > 0
          ? (stmt("getRevisionBySeq").get(existingId, headRev) as { revision_bytes: Uint8Array } | undefined)?.revision_bytes ?? null : null;
        if (expectedHead === null ? cur !== null : cur === null || !equal(cur, expectedHead)) {
          db.exec(TX.rollback); return { ok: false, reason: "head-changed", member: null };
        }
      }
      const newBodies = prepared.bodies.filter((b) => existingId === null || stmt("hasContainerBody").get(existingId, b.ref) === undefined);
      const newProofs: { readonly proof: PreparedProof; readonly id: number | null }[] = [];
      for (const p of prepared.proofs) {
        const pRow = stmt("getProofByHash").get(p.proofHash) as { id: number; bytes: Uint8Array } | undefined;
        if (pRow !== undefined) {
          if (!equal(pRow.bytes, p.bytes)) { db.exec(TX.rollback); return { ok: false, reason: "identity-conflict", member: p.index }; }
          if (existingId !== null && stmt("hasContainerProof").get(existingId, pRow.id) !== undefined) continue;
          newProofs.push({ proof: p, id: pRow.id });
        } else {
          newProofs.push({ proof: p, id: null });
        }
      }
      if (existingId !== null && headRev > 0 && newBodies.length === 0 && newProofs.length === 0) {
        const cur = stmt("getRevisionBySeq").get(existingId, headRev) as { revision_bytes: Uint8Array } | undefined;
        if (cur === undefined) throw new StoreError("corrupt", "container head revision row is missing");
        db.exec(TX.commit);
        return { ok: true, rev: headRev, revision: new Uint8Array(cur.revision_bytes), created: false, bodiesAdded: 0, proofsAdded: 0 };
      }

      const containerId = existingId ?? Number(stmt("insertContainer").run(cHash, source, boundary, 0).lastInsertRowid);
      let parent: Uint8Array | ContainerId = { source, boundary };
      if (headRev > 0) {
        const prev = stmt("getRevisionBySeq").get(containerId, headRev) as { revision_bytes: Uint8Array } | undefined;
        if (prev === undefined) throw new StoreError("corrupt", "previous revision row is missing");
        parent = prev.revision_bytes;
      }
      const nextRev = headRev + 1;
      const revBytes = revisionDigest(parent, newBodies.map((b) => b.ref), newProofs.map((x) => x.proof.proofHash));
      stmt("updateContainerHead").run(nextRev, containerId);
      stmt("insertRevision").run(containerId, revBytes, nextRev, NONE_OBSERVED);

      for (const b of newBodies) {
        const bRow = stmt("getBodyByRef").get(b.ref) as { id: number; bytes: Uint8Array } | undefined;
        let bodyId: number;
        if (bRow !== undefined) {
          if (!equal(bRow.bytes, b.bytes)) { db.exec(TX.rollback); return { ok: false, reason: "identity-conflict", member: b.index }; }
          bodyId = bRow.id;
        } else {
          bodyId = Number(stmt("insertBody").run(b.ref, b.bytes).lastInsertRowid);
        }
        stmt("insertContainerBody").run(containerId, b.ref, bodyId, nextRev);
        stmt("insertAuthor").run(containerId, b.author, nextRev, bodyId, b.ref);
        for (const p of b.pointers) {
          stmt("insertIncoming").run(containerId, p.targetHash, nextRev, bodyId, p.position, b.ref, p.roleHash, p.contextKey);
          if (p.locHash !== null) stmt("insertLocation").run(containerId, p.locHash, nextRev, bodyId, p.position, b.ref);
        }
      }
      for (const { proof: p, id } of newProofs) {
        const proofId = id ?? Number(stmt("insertProof").run(p.proofHash, p.bytes).lastInsertRowid);
        stmt("insertContainerProof").run(containerId, p.targetRef, nextRev, proofId);
      }

      db.exec(TX.commit);
      return { ok: true, rev: nextRev, revision: revBytes, created: true, bodiesAdded: newBodies.length, proofsAdded: newProofs.length };
    } catch (error) {
      try { db.exec(TX.rollback); } catch { /* rollback best effort */ }
      if (isLockError(error)) throw new StoreError("locked", "store database is locked by another writer", { cause: error });
      throw error;
    }
  }

  /** The one query loop. `complete` charges the response octets and gives each complete answer its form. */
  function answerAll<A>(
    requests: readonly Request[], opts: QueryOptions | undefined,
    complete: (value: Value, qualification: Qualification, budget: Budget, bodies: readonly Uint8Array[] | undefined) => A,
  ): (A | NoAnswer)[] {
    ensureOpen();
    if (!Array.isArray(requests)) throw new TypeError("requests must be an array");
    if (opts !== undefined && (typeof opts !== "object" || opts === null)) throw new TypeError("query options must be an object");
    const budget = freshBudget(opts?.limits);
    budget.spendKeyColumns(requests.length);
    for (const req of requests) if (!isRequest(req)) throw new TypeError("each request must be a checked Request");

    const allowBatch = opts?.allowBatch === true;
    const includeBodies = opts?.includeBodies === true;
    const answers: (A | NoAnswer)[] = [];

    for (const req of requests) {
      budget.step(1);
      const q = inspectRequest(req);
      const revKey = `${q.source.length}:${latin1(q.source)}|${q.boundary.length}:${latin1(q.boundary)}|${latin1(q.revision)}`;
      let resolved: ResolvedRevision | null = revCache.get(revKey) ?? null;
      if (resolved === null) {
        resolved = resolveRevision(q.source, q.boundary, q.revision);
        if (resolved !== null) {
          if (revCache.size >= 1024) revCache.clear();
          revCache.set(revKey, resolved);
        }
      }
      if (resolved === null) { answers.push({ kind: "missing" }); continue; }
      const { containerId, rev, qualification } = resolved;
      if (q.index === "all" && !allowBatch) { answers.push({ kind: "unavailable", qualification }); continue; }

      const w = windowOf(q.cutoffs, q.at);
      const keyInput = inspectValue(q.key).value;
      const keyFields = keyInput as Fields;
      const rowInputs: ValueInput[] = [];
      const keptBodies = new Map<string, { readonly ref: Uint8Array; readonly bytes: Uint8Array }>();
      const decodedCache = new Map<string, { readonly bytes: Uint8Array; readonly body: AssertionBody }>();
      const keepBody = (ref: Uint8Array, bytes: Uint8Array) => {
        if (!includeBodies) return;
        const k = latin1(ref);
        if (!keptBodies.has(k)) {
          budget.spendOutputOctets(bytes.length, "query bodies");
          keptBodies.set(k, { ref: new Uint8Array(ref), bytes });
        }
      };
      const loadBody = (ref: Uint8Array, bytes: Uint8Array | null) => {
        const k = latin1(ref);
        let entry = decodedCache.get(k);
        if (entry === undefined) decodedCache.set(k, (entry = decodeBodyRow(ref, bytes, budget)));
        return entry;
      };
      const emitHeader = (row: BodyRow, authorFilter?: Uint8Array) => {
        budget.step(1);
        const { bytes, body } = loadBody(row.ref, row.bytes);
        if ((authorFilter !== undefined && !equal(body.author, authorFilter)) || !admits(w, body)) return;
        rowInputs.push([["key", keyInput], ["value", headerInput(row.ref, body)]]);
        keepBody(row.ref, bytes);
      };
      const emitPointer = (row: PointerRow, match: (p: AssertionBody["pointers"][number]) => boolean) => {
        budget.step(1);
        const { bytes, body } = loadBody(row.ref, row.bytes);
        if (row.position < 0 || row.position >= body.pointers.length) throw new StoreError("corrupt", "indexed pointer position is out of bounds");
        if (!admits(w, body) || !match(body.pointers[row.position]!)) return;
        rowInputs.push([["key", keyInput], ["value", pointerInput(row.ref, row.position, body)]]);
        keepBody(row.ref, bytes);
      };

      switch (q.index) {
        case "body": {
          const row = stmt("queryBody").get(containerId, refOf(named(keyFields, "ref")!), rev) as BodyRow | undefined;
          if (row !== undefined) emitHeader(row);
          break;
        }
        case "pointers": {
          const row = stmt("queryBody").get(containerId, refOf(named(keyFields, "ref")!), rev) as BodyRow | undefined;
          if (row !== undefined) {
            budget.step(1);
            const { bytes, body } = loadBody(row.ref, row.bytes);
            if (admits(w, body)) {
              for (let pos = 0; pos < body.pointers.length; pos += 1) rowInputs.push([["key", keyInput], ["value", pointerInput(row.ref, pos, body)]]);
              keepBody(row.ref, bytes);
            }
          }
          break;
        }
        case "author": {
          const author = keyOf(named(keyFields, "author")!);
          for (const row of stmt("queryAuthor").iterate(containerId, author, rev) as IterableIterator<BodyRow>) emitHeader(row, author);
          break;
        }
        case "incoming": {
          const target = named(keyFields, "target") as Target;
          const tHash = targetHash(target, budget);
          const roleField = named(keyFields, "role");
          const contextField = named(keyFields, "context") as { readonly kind: "none" } | { readonly kind: "some"; readonly value: ValueInput } | undefined;
          const wantRole = roleField === undefined ? undefined : textOf(roleField);
          const hasContext = contextField !== undefined;
          const wantContext = !hasContext ? undefined : contextField.kind === "none" ? null : textOf(contextField.value);
          const iter = (
            wantRole !== undefined && hasContext ? stmt("queryIncomingRoleContext").iterate(containerId, tHash, rev, roleHash(wantRole), contextKey(wantContext!))
            : wantRole !== undefined ? stmt("queryIncomingRole").iterate(containerId, tHash, rev, roleHash(wantRole))
            : hasContext ? stmt("queryIncomingContext").iterate(containerId, tHash, rev, contextKey(wantContext!))
            : stmt("queryIncomingTarget").iterate(containerId, tHash, rev)
          ) as IterableIterator<PointerRow>;
          for (const row of iter) {
            emitPointer(row, (p) => sameTarget(p.target, target) && (wantRole === undefined || p.role === wantRole) && (!hasContext || p.context === wantContext));
          }
          break;
        }
        case "location": {
          const scheme = textOf(named(keyFields, "scheme")!);
          const locator = textOf(named(keyFields, "locator")!);
          for (const row of stmt("queryLocation").iterate(containerId, locationHash(scheme, locator), rev) as IterableIterator<PointerRow>) {
            emitPointer(row, (p) => p.target.kind === "external" && p.target.scheme === scheme && p.target.locator === locator);
          }
          break;
        }
        case "proof": {
          const ref = refOf(named(keyFields, "ref")!);
          const bodyRow = stmt("queryBody").get(containerId, ref, rev) as BodyRow | undefined;
          if (bodyRow !== undefined) {
            budget.step(1);
            const { bytes, body } = loadBody(bodyRow.ref, bodyRow.bytes);
            if (admits(w, body)) {
              for (const pRow of stmt("queryProofs").iterate(containerId, ref, rev) as IterableIterator<{ proof_hash: Uint8Array; bytes: Uint8Array | null }>) {
                budget.step(1);
                if (!(pRow.bytes instanceof Uint8Array)) throw new StoreError("corrupt", "missing proof payload for indexed proof");
                if (!equal(sha256(pRow.bytes), pRow.proof_hash)) throw new StoreError("corrupt", "stored proof hash mismatch");
                const checked = checkProof(bodyRow.ref, body.author, pRow.bytes);
                if (!checked.ok) { noteSkipped(q.source, q.boundary, pRow.proof_hash, bodyRow.ref, body.pointers[0]?.role ?? ""); continue; }
                rowInputs.push([["key", keyInput], ["value", proofInput(bodyRow.ref, checked.signer, checked.proof)]]);
                keepBody(bodyRow.ref, bytes);
              }
            }
          }
          break;
        }
        case "all": {
          for (const row of stmt("queryAll").iterate(containerId, rev) as IterableIterator<BodyRow>) emitHeader(row);
          break;
        }
      }

      const made = makeValueIn(responseType(req), rowInputs, budget);
      if (!made.ok) throw new Error("store produced an invalid response value");
      const bodies = includeBodies ? [...keptBodies.values()].sort((a, b) => compareOctets(a.ref, b.ref)).map((e) => e.bytes) : undefined;
      answers.push(complete(made.value, qualification, budget, bodies));
    }
    return answers;
  }

  const maxRowOctets = (budget: Budget): number => Math.min(budget.limits.itemOctets, budget.outputOctets);
  function query(requests: readonly Request[], opts?: QueryOptions): StoreAnswer[] {
    return answerAll<StoreAnswer>(requests, opts, (value, qualification, budget, bodies) => {
      const encoded = encodeValue(value, { ...budget.limits, itemOctets: maxRowOctets(budget) });
      budget.spendOutputOctets(encoded.bytes.length, "query rows");
      return { kind: "complete", qualification, rows: encoded.bytes, digest: encoded.digest, ...(bodies === undefined ? {} : { bodies }) };
    });
  }
  const queryRows: QueryRows = (requests, opts) => answerAll(requests, opts, (value, _qualification, budget) => {
    budget.spendOutputOctets(encodedOctets(value, maxRowOctets(budget)), "query rows");
    return { kind: "complete" as const, rows: inspectValue(value).value };
  });

  function head(container: ContainerId): RevisionInfo | null {
    ensureOpen();
    const { source, boundary } = validateContainer(container);
    const cRow = stmt("getContainer").get(coordHash(source, boundary), source, boundary) as { id: number; head_rev: number } | undefined;
    if (cRow === undefined || cRow.head_rev === 0) return null;
    const rRow = stmt("getRevisionBySeq").get(cRow.id, cRow.head_rev) as { revision_bytes: Uint8Array; qualification: number } | undefined;
    if (rRow === undefined) throw new StoreError("corrupt", "container head revision row is missing");
    return { rev: cRow.head_rev, revision: new Uint8Array(rRow.revision_bytes), qualification: rRow.qualification as Qualification };
  }

  function revision(container: ContainerId, rev: number): RevisionInfo | null {
    ensureOpen();
    const { source, boundary } = validateContainer(container);
    if (typeof rev !== "number" || !Number.isSafeInteger(rev) || rev < 1) return null;
    const cRow = stmt("getContainer").get(coordHash(source, boundary), source, boundary) as { id: number; head_rev: number } | undefined;
    if (cRow === undefined || rev > cRow.head_rev) return null;
    const rRow = stmt("getRevisionBySeq").get(cRow.id, rev) as { revision_bytes: Uint8Array; qualification: number } | undefined;
    if (rRow === undefined) throw new StoreError("corrupt", "committed revision row is missing");
    return { rev, revision: new Uint8Array(rRow.revision_bytes), qualification: rRow.qualification as Qualification };
  }

  function close(): void {
    if (closed) return;
    closed = true;
    cache.clear();
    revCache.clear();
    db.close();
  }

  const handle: Store = { importItems, query, head, revision, close };
  localRows.set(handle, { query, rows: queryRows });
  storeSkipped.set(handle, () => [...skipped.values()].map((s) => ({
    source: new Uint8Array(s.source), boundary: new Uint8Array(s.boundary),
    proofs: [...s.proofs].sort(), refs: [...s.refs.entries()].sort((a, b) => a[0].localeCompare(b[0])),
  })));
  return handle;
}
