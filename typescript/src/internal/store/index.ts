// Local SQLite store for alg 2 assertion bodies, detached proofs, containers and additive revisions.

import { closeSync, existsSync, openSync, readSync, statSync } from "node:fs";
import { DatabaseSync, type StatementSync } from "node:sqlite";
import {
  acceptBody, ASSERTION_DOMAIN, bound, checkSize, decodeAssertionIn, GENERATION, PROFILE,
  readHead, sha256, type AssertionBody, type Target,
} from "../assertion.ts";
import { Budget, freshBudget, type Limits } from "../budget.ts";
import type { Qualification } from "../evidence.ts";
import { readFile, type FileRefusal } from "../file.ts";
import { MEMBER_DOMAINS, type MemberRefusal } from "../member.ts";
import { compareOctets, latin1 } from "../octets.ts";
import { checkProof, proofFields, SIGNATURE_DOMAIN } from "../proof.ts";
import { inspectRequest, isRequest, responseType, type Request } from "../request.ts";
import { admits, sameTarget, windowOf } from "../response.ts";
import { equal } from "../restricted.ts";
import { encodeValue, inspectValue, type ValueInput } from "../../value.ts";
import { makeValueIn } from "../value/construct.ts";
import {
  contextKey, coordHash, locationHash, revisionCoordinate, roleHash, StoreError, targetHash,
  validateContainer, validatePath, type ContainerId, type StoreErrorReason,
} from "./keys.ts";
import {
  DDL, EXPECTED_SCHEMA, PRAGMAS, SCHEMA_CHECK_SQL, STATEMENTS, STORE_FORMAT, STORE_PROFILE,
  STORE_VERSION, TX, type StatementName,
} from "./statements.ts";

export { revisionCoordinate, StoreError, type ContainerId, type StoreErrorReason };

const SQLITE_MAGIC = Buffer.from("SQLite format 3\0", "ascii");
const PROOF_MEDIA = "application/cbor";
const NONE_OBSERVED: Qualification = 1;

export interface RevisionInfo {
  readonly rev: number;
  readonly revision: Uint8Array;
  readonly qualification: Qualification;
}

export type ImportRefusal =
  | FileRefusal | Exclude<MemberRefusal, "invalid-program"> | "unsupported-member" | "identity-conflict";

export type ImportResult =
  | {
      readonly ok: true; readonly rev: number; readonly revision: Uint8Array;
      readonly created: boolean; readonly bodiesAdded: number; readonly proofsAdded: number;
    }
  | { readonly ok: false; readonly reason: ImportRefusal; readonly member: number | null };

export interface QueryOptions {
  readonly allowBatch?: boolean;
  readonly includeBodies?: boolean;
  readonly limits?: Limits;
}

export type StoreAnswer =
  | {
      readonly kind: "complete"; readonly qualification: Qualification;
      readonly rows: Uint8Array; readonly digest: Uint8Array; readonly bodies?: readonly Uint8Array[];
    }
  | { readonly kind: "unavailable"; readonly qualification: Qualification }
  | { readonly kind: "missing" };

export interface Store {
  readonly importItems: (container: ContainerId, items: readonly Uint8Array[], limits?: Limits) => ImportResult;
  readonly importFile: (container: ContainerId, fileBytes: Uint8Array, limits?: Limits) => ImportResult;
  readonly query: (requests: readonly Request[], opts?: QueryOptions) => StoreAnswer[];
  readonly head: (container: ContainerId) => RevisionInfo | null;
  readonly close: () => void;
}

interface PreparedPointer {
  readonly position: number; readonly targetHash: Uint8Array;
  readonly roleHash: Uint8Array; readonly contextKey: Uint8Array; readonly locHash: Uint8Array | null;
}
interface PreparedBody {
  readonly index: number; readonly ref: Uint8Array; readonly bytes: Uint8Array;
  readonly author: Uint8Array; readonly pointers: readonly PreparedPointer[];
}
interface PreparedProof {
  readonly index: number; readonly proofHash: Uint8Array;
  readonly targetRef: Uint8Array; readonly signer: Uint8Array; readonly bytes: Uint8Array;
}
interface ResolvedRevision { readonly containerId: number; readonly rev: number; readonly qualification: Qualification }
type BodyRow = { readonly ref: Uint8Array; readonly bytes: Uint8Array | null };
type PointerRow = { readonly ref: Uint8Array; readonly position: number; readonly bytes: Uint8Array | null };
type KeyFields = readonly (readonly [string, ValueInput])[];

const named = (fields: KeyFields, name: string): ValueInput | undefined => fields.find(([k]) => k === name)?.[1];
const refOf = (v: ValueInput) => (v as { readonly address: Uint8Array }).address;
const keyOf = (v: ValueInput) => (v as { readonly key: Uint8Array }).key;
const textOf = (v: ValueInput) => (v as { readonly value: string }).value;
const optTime = (t: bigint | null): ValueInput =>
  t === null ? { kind: "none" } : { kind: "some", value: { kind: "time", microseconds: t } };
const optText = (s: string | null): ValueInput =>
  s === null ? { kind: "none" } : { kind: "some", value: { kind: "text", value: s } };

const headerInput = (ref: Uint8Array, body: AssertionBody): ValueInput => [
  ["author", { kind: "key", key: body.author }], ["authored", optTime(body.authored)],
  ["generation", { kind: "number", numerator: BigInt(GENERATION), denominator: 1n }],
  ["lower", optTime(body.lower)], ["profile", { kind: "text", value: PROFILE }],
  ["ref", { kind: "ref", address: ref }], ["upper", optTime(body.upper)],
];
const pointerInput = (ref: Uint8Array, pos: number, body: AssertionBody): ValueInput => {
  const p = body.pointers[pos]!;
  return [
    ["context", optText(p.context)], ["position", { kind: "number", numerator: BigInt(pos), denominator: 1n }],
    ["ref", { kind: "ref", address: ref }], ["role", { kind: "text", value: p.role }], ["target", p.target],
  ];
};
const proofInput = (ref: Uint8Array, signer: Uint8Array, proofBytes: Uint8Array): ValueInput => [
  ["proof", { kind: "bytes", media: PROOF_MEDIA, contents: proofBytes }],
  ["ref", { kind: "ref", address: ref }], ["signer", { kind: "key", key: signer }],
];

/** O(1) read-only check on an existing file before setting WAL; leaves foreign files untouched. */
function inspectExistingFile(filePath: string): void {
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
    throw new StoreError("corrupt", "failed to open existing SQLite file read-only", { cause: error });
  }
  try {
    if (!hasWal) {
      const pageCount = Number((ro.prepare(PRAGMAS.getPageCount).get() as { page_count?: number } | undefined)?.page_count ?? 0);
      if (pageCount < 1 || stat.size < pageCount * pageSize) {
        throw new StoreError("truncated", "database file is shorter than its declared page count");
      }
    }
    const schema = (ro.prepare(SCHEMA_CHECK_SQL).all() as { type: string; name: string }[]).map((r) => `${r.type}:${r.name}`);
    if (schema.length !== EXPECTED_SCHEMA.length || schema.some((entry, i) => entry !== EXPECTED_SCHEMA[i])) {
      throw new StoreError("foreign-database", "SQLite database does not match the alg 2 store schema");
    }
    const meta = ro.prepare(STATEMENTS.getMeta);
    const val = (k: string) => (meta.get(k) as { value?: string } | undefined)?.value;
    if (val("format") !== STORE_FORMAT || val("version") !== STORE_VERSION || val("profile") !== STORE_PROFILE) {
      throw new StoreError("wrong-format", "store format marker does not match this store");
    }
  } catch (error) {
    if (error instanceof StoreError) throw error;
    throw new StoreError("corrupt", "existing store file failed read-only verification", { cause: error });
  } finally {
    ro.close();
  }
}

function applyPragmas(db: DatabaseSync): void {
  const check = (setSql: string, getSql: string, col: string, ok: (v: unknown) => boolean) => {
    db.exec(setSql);
    const row = db.prepare(getSql).get() as Record<string, unknown> | undefined;
    if (!ok(row?.[col])) throw new StoreError("pragma-mismatch", `pragma check failed for ${col}`);
  };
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
  budget.step(items.length);
  for (let i = 0; i < items.length; i += 1) {
    const raw: unknown = items[i];
    if (!(raw instanceof Uint8Array)) throw new TypeError("each import item must be a Uint8Array");
    if (raw.length === 0) return { ok: false, reason: "invalid-encoding", member: i };
    checkSize(raw);
    budget.checkItemOctets(raw.length, "member");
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
      const pointers: PreparedPointer[] = decoded.body.pointers.map((p, position) => ({
        position,
        targetHash: targetHash(p.target, budget),
        roleHash: roleHash(p.role),
        contextKey: contextKey(p.context),
        locHash: p.target.kind === "external" ? locationHash(p.target.scheme, p.target.locator) : null,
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
      proofs.set(k, { index: i, proofHash: hash, targetRef: shape.ref, signer: shape.signer, bytes: copy });
    } else {
      return { ok: false, reason: (MEMBER_DOMAINS as readonly string[]).includes(head.domain) ? "unsupported-member" : "invalid-encoding", member: i };
    }
  }
  return { ok: true, bodies: [...bodies.values()], proofs: [...proofs.values()] };
}

/** Opens or creates a local alg 2 SQLite store file. */
export function localStore(path: string): Store {
  const filePath = validatePath(path);
  const existed = existsSync(filePath);
  if (existed) inspectExistingFile(filePath);

  let db: DatabaseSync;
  try { db = new DatabaseSync(filePath); } catch (error) {
    throw new StoreError("corrupt", "failed to open SQLite store file", { cause: error });
  }
  try {
    applyPragmas(db);
    if (!existed) {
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
    if (error instanceof StoreError) throw error;
    throw new StoreError("corrupt", "failed to initialize SQLite store", { cause: error });
  }

  let closed = false;
  const cache = new Map<StatementName, StatementSync>();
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

  function importItems(container: ContainerId, items: readonly Uint8Array[], limits?: Limits): ImportResult {
    ensureOpen();
    const { source, boundary } = validateContainer(container);
    if (!Array.isArray(items)) throw new TypeError("import items must be an array");
    const prepared = prepareImport(items, freshBudget(limits));
    if (!prepared.ok) return prepared;

    const cHash = coordHash(source, boundary);
    db.exec(TX.beginImmediate);
    try {
      const cRow = stmt("getContainer").get(cHash, source, boundary) as { id: number; head_rev: number } | undefined;
      const existingId = cRow?.id ?? null;
      const headRev = cRow?.head_rev ?? 0;
      const newBodies = prepared.bodies.filter(
        (b) => existingId === null || stmt("hasContainerBody").get(existingId, b.ref) === undefined,
      );
      const newProofs: { readonly proof: PreparedProof; readonly id: number | null }[] = [];
      for (const p of prepared.proofs) {
        const pRow = stmt("getProofByHash").get(p.proofHash) as { id: number; bytes: Uint8Array } | undefined;
        if (pRow !== undefined) {
          if (!equal(pRow.bytes, p.bytes)) {
            db.exec(TX.rollback);
            return { ok: false, reason: "identity-conflict", member: p.index };
          }
          if (existingId !== null && stmt("hasContainerProof").get(existingId, pRow.id) !== undefined) continue;
          newProofs.push({ proof: p, id: pRow.id });
        } else {
          newProofs.push({ proof: p, id: null });
        }
      }
      if (existingId !== null && headRev > 0 && newBodies.length === 0 && newProofs.length === 0) {
        db.exec(TX.commit);
        return { ok: true, rev: headRev, revision: revisionCoordinate(headRev), created: false, bodiesAdded: 0, proofsAdded: 0 };
      }

      const containerId = existingId ?? Number(stmt("insertContainer").run(cHash, source, boundary, 0).lastInsertRowid);
      const nextRev = headRev + 1;
      const revBytes = revisionCoordinate(nextRev);
      stmt("updateContainerHead").run(nextRev, containerId);
      stmt("insertRevision").run(containerId, revBytes, nextRev, NONE_OBSERVED);

      for (const b of newBodies) {
        const bRow = stmt("getBodyByRef").get(b.ref) as { id: number; bytes: Uint8Array } | undefined;
        let bodyId: number;
        if (bRow !== undefined) {
          if (!equal(bRow.bytes, b.bytes)) {
            db.exec(TX.rollback);
            return { ok: false, reason: "identity-conflict", member: b.index };
          }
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
        const proofId = id ?? Number(stmt("insertProof").run(p.proofHash, p.targetRef, p.signer, p.bytes).lastInsertRowid);
        stmt("insertContainerProof").run(containerId, p.targetRef, nextRev, proofId);
      }

      db.exec(TX.commit);
      return { ok: true, rev: nextRev, revision: revBytes, created: true, bodiesAdded: newBodies.length, proofsAdded: newProofs.length };
    } catch (error) {
      try { db.exec(TX.rollback); } catch { /* rollback best effort */ }
      throw error;
    }
  }

  function importFile(container: ContainerId, fileBytes: Uint8Array, limits?: Limits): ImportResult {
    ensureOpen();
    validateContainer(container);
    const file = readFile(fileBytes, undefined, limits);
    return file.ok ? importItems(container, file.members, limits) : { ok: false, reason: file.reason, member: null };
  }

  function query(requests: readonly Request[], opts?: QueryOptions): StoreAnswer[] {
    ensureOpen();
    if (!Array.isArray(requests)) throw new TypeError("requests must be an array");
    if (opts !== undefined && (typeof opts !== "object" || opts === null)) throw new TypeError("query options must be an object");
    for (const req of requests) if (!isRequest(req)) throw new TypeError("each request must be a checked Request");

    const allowBatch = opts?.allowBatch === true;
    const includeBodies = opts?.includeBodies === true;
    const budget = freshBudget(opts?.limits);
    const revCache = new Map<string, ResolvedRevision | null>();
    const answers: StoreAnswer[] = [];

    for (const req of requests) {
      const q = inspectRequest(req);
      const revKey = `${q.source.length}:${latin1(q.source)}|${q.boundary.length}:${latin1(q.boundary)}|${latin1(q.revision)}`;
      let resolved = revCache.get(revKey);
      if (resolved === undefined) {
        resolved = resolveRevision(q.source, q.boundary, q.revision);
        revCache.set(revKey, resolved);
      }
      if (resolved === null) { answers.push({ kind: "missing" }); continue; }
      const { containerId, rev, qualification } = resolved;
      if (q.index === "all" && !allowBatch) { answers.push({ kind: "unavailable", qualification }); continue; }

      const w = windowOf(q.cutoffs, q.at);
      const keyInput = inspectValue(q.key).value;
      const keyFields = keyInput as KeyFields;
      const rowInputs: ValueInput[] = [];
      const keptBodies = new Map<string, { readonly ref: Uint8Array; readonly bytes: Uint8Array }>();
      const decodedCache = new Map<string, { readonly bytes: Uint8Array; readonly body: AssertionBody }>();
      const keepBody = (ref: Uint8Array, bytes: Uint8Array) => {
        if (!includeBodies) return;
        const k = latin1(ref);
        if (!keptBodies.has(k)) keptBodies.set(k, { ref: new Uint8Array(ref), bytes });
      };
      const loadBody = (ref: Uint8Array, bytes: Uint8Array | null) => {
        const k = latin1(ref);
        let entry = decodedCache.get(k);
        if (entry === undefined) decodedCache.set(k, (entry = decodeBodyRow(ref, bytes, budget)));
        return entry;
      };
      const emitHeader = (row: BodyRow, authorFilter?: Uint8Array) => {
        const { bytes, body } = loadBody(row.ref, row.bytes);
        if (authorFilter !== undefined && !equal(body.author, authorFilter)) return;
        if (!admits(w, body)) return;
        rowInputs.push([["key", keyInput], ["value", headerInput(row.ref, body)]]);
        keepBody(row.ref, bytes);
      };
      const emitPointer = (row: PointerRow, match: (p: AssertionBody["pointers"][number]) => boolean) => {
        const { bytes, body } = loadBody(row.ref, row.bytes);
        if (row.position < 0 || row.position >= body.pointers.length) {
          throw new StoreError("corrupt", "indexed pointer position is out of bounds");
        }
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
            const { bytes, body } = loadBody(row.ref, row.bytes);
            if (admits(w, body)) {
              for (let pos = 0; pos < body.pointers.length; pos += 1) {
                rowInputs.push([["key", keyInput], ["value", pointerInput(row.ref, pos, body)]]);
              }
              keepBody(row.ref, bytes);
            }
          }
          break;
        }
        case "author": {
          const author = keyOf(named(keyFields, "author")!);
          for (const row of stmt("queryAuthor").all(containerId, author, rev) as BodyRow[]) emitHeader(row, author);
          break;
        }
        case "incoming": {
          const target = named(keyFields, "target") as Target;
          const tHash = targetHash(target, budget);
          const roleField = named(keyFields, "role");
          const contextField = named(keyFields, "context") as
            | { readonly kind: "none" } | { readonly kind: "some"; readonly value: ValueInput } | undefined;
          const wantRole = roleField === undefined ? undefined : textOf(roleField);
          const hasContext = contextField !== undefined;
          const wantContext = !hasContext ? undefined : contextField.kind === "none" ? null : textOf(contextField.value);
          const rows = (
            wantRole !== undefined && hasContext
              ? stmt("queryIncomingRoleContext").all(containerId, tHash, rev, roleHash(wantRole), contextKey(wantContext!))
              : wantRole !== undefined
                ? stmt("queryIncomingRole").all(containerId, tHash, rev, roleHash(wantRole))
                : hasContext
                  ? stmt("queryIncomingContext").all(containerId, tHash, rev, contextKey(wantContext!))
                  : stmt("queryIncomingTarget").all(containerId, tHash, rev)
          ) as PointerRow[];
          for (const row of rows) {
            emitPointer(row, (p) =>
              sameTarget(p.target, target)
              && (wantRole === undefined || p.role === wantRole)
              && (!hasContext || p.context === wantContext),
            );
          }
          break;
        }
        case "location": {
          const scheme = textOf(named(keyFields, "scheme")!);
          const locator = textOf(named(keyFields, "locator")!);
          const rows = stmt("queryLocation").all(containerId, locationHash(scheme, locator), rev) as PointerRow[];
          for (const row of rows) {
            emitPointer(row, (p) => p.target.kind === "external" && p.target.scheme === scheme && p.target.locator === locator);
          }
          break;
        }
        case "proof": {
          const ref = refOf(named(keyFields, "ref")!);
          const bodyRow = stmt("queryBody").get(containerId, ref, rev) as BodyRow | undefined;
          if (bodyRow !== undefined) {
            const { bytes, body } = loadBody(bodyRow.ref, bodyRow.bytes);
            if (admits(w, body)) {
              const pRows = stmt("queryProofs").all(containerId, ref, rev) as { proof_hash: Uint8Array; bytes: Uint8Array | null }[];
              for (const pRow of pRows) {
                if (!(pRow.bytes instanceof Uint8Array)) throw new StoreError("corrupt", "missing proof payload for indexed proof");
                if (!equal(sha256(pRow.bytes), pRow.proof_hash)) throw new StoreError("corrupt", "stored proof hash mismatch");
                const checked = checkProof(bodyRow.ref, body.author, pRow.bytes);
                if (!checked.ok) continue;
                rowInputs.push([["key", keyInput], ["value", proofInput(bodyRow.ref, checked.signer, checked.proof)]]);
                keepBody(bodyRow.ref, bytes);
              }
            }
          }
          break;
        }
        case "all": {
          for (const row of stmt("queryAll").all(containerId, rev) as BodyRow[]) emitHeader(row);
          break;
        }
      }

      const made = makeValueIn(responseType(req), rowInputs, budget);
      if (!made.ok) throw new Error("store produced an invalid response value");
      const encoded = encodeValue(made.value, opts?.limits);
      answers.push(
        includeBodies
          ? {
              kind: "complete", qualification, rows: encoded.bytes, digest: encoded.digest,
              bodies: [...keptBodies.values()].sort((a, b) => compareOctets(a.ref, b.ref)).map((e) => e.bytes),
            }
          : { kind: "complete", qualification, rows: encoded.bytes, digest: encoded.digest },
      );
    }
    return answers;
  }

  function head(container: ContainerId): RevisionInfo | null {
    ensureOpen();
    const { source, boundary } = validateContainer(container);
    const cRow = stmt("getContainer").get(coordHash(source, boundary), source, boundary) as { id: number; head_rev: number } | undefined;
    if (cRow === undefined || cRow.head_rev === 0) return null;
    const rRow = stmt("getRevisionBySeq").get(cRow.id, cRow.head_rev) as { revision_bytes: Uint8Array; qualification: number } | undefined;
    if (rRow === undefined) throw new StoreError("corrupt", "container head revision row is missing");
    return { rev: cRow.head_rev, revision: new Uint8Array(rRow.revision_bytes), qualification: rRow.qualification as Qualification };
  }

  function close(): void {
    if (closed) return;
    closed = true;
    cache.clear();
    db.close();
  }

  return { importItems, importFile, query, head, close };
}
