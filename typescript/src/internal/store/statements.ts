// SQL schema, pragmas and statement map for the local SQLite store.

export const STORE_FORMAT = "rhizomatic.alg2.store";
export const STORE_VERSION = "1";
export const STORE_PROFILE = "preview.1";

export const PRAGMAS = Object.freeze({
  setForeignKeys: "PRAGMA foreign_keys = ON",
  getForeignKeys: "PRAGMA foreign_keys",
  setWal: "PRAGMA journal_mode = WAL",
  getJournalMode: "PRAGMA journal_mode",
  setSynchronousFull: "PRAGMA synchronous = FULL",
  getSynchronous: "PRAGMA synchronous",
  getPageCount: "PRAGMA page_count",
});

export const TX = Object.freeze({ beginImmediate: "BEGIN IMMEDIATE", commit: "COMMIT", rollback: "ROLLBACK" });

export const SCHEMA_CHECK_SQL =
  "SELECT type, name FROM sqlite_schema WHERE type IN ('table', 'index') AND name NOT LIKE 'sqlite_%' ORDER BY type, name";

/** Every non-internal table and index expected on a valid store file, sorted by type then name. */
export const EXPECTED_SCHEMA: readonly string[] = Object.freeze([
  "index:idx_container_bodies_rev", "index:idx_containers_hash",
  "table:bodies", "table:container_bodies", "table:container_proofs", "table:containers",
  "table:idx_author", "table:idx_incoming", "table:idx_location",
  "table:proofs", "table:revisions", "table:store_meta",
]);

/** Rowid tables hold variable or large payloads; narrow posting tables are WITHOUT ROWID. */
export const DDL: readonly string[] = Object.freeze([
  "CREATE TABLE store_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT, WITHOUT ROWID",
  "CREATE TABLE containers (id INTEGER PRIMARY KEY, coord_hash BLOB NOT NULL, source BLOB NOT NULL, boundary BLOB NOT NULL, head_rev INTEGER NOT NULL) STRICT",
  "CREATE INDEX idx_containers_hash ON containers (coord_hash)",
  "CREATE TABLE revisions (container_id INTEGER NOT NULL REFERENCES containers(id), revision_bytes BLOB NOT NULL, rev INTEGER NOT NULL, qualification INTEGER NOT NULL CHECK (qualification IN (0, 1, 2)), PRIMARY KEY (container_id, revision_bytes), UNIQUE (container_id, rev)) STRICT, WITHOUT ROWID",
  "CREATE TABLE bodies (id INTEGER PRIMARY KEY, ref BLOB NOT NULL UNIQUE, bytes BLOB NOT NULL) STRICT",
  "CREATE TABLE proofs (id INTEGER PRIMARY KEY, proof_hash BLOB NOT NULL UNIQUE, target_ref BLOB NOT NULL, signer BLOB NOT NULL, bytes BLOB NOT NULL) STRICT",
  "CREATE TABLE container_bodies (container_id INTEGER NOT NULL REFERENCES containers(id), ref BLOB NOT NULL, body_id INTEGER NOT NULL REFERENCES bodies(id), added_rev INTEGER NOT NULL, PRIMARY KEY (container_id, ref)) STRICT, WITHOUT ROWID",
  "CREATE INDEX idx_container_bodies_rev ON container_bodies (container_id, added_rev, ref)",
  "CREATE TABLE container_proofs (container_id INTEGER NOT NULL REFERENCES containers(id), target_ref BLOB NOT NULL, added_rev INTEGER NOT NULL, proof_id INTEGER NOT NULL REFERENCES proofs(id), PRIMARY KEY (container_id, target_ref, added_rev, proof_id), UNIQUE (container_id, proof_id)) STRICT, WITHOUT ROWID",
  "CREATE TABLE idx_author (container_id INTEGER NOT NULL REFERENCES containers(id), author BLOB NOT NULL, added_rev INTEGER NOT NULL, body_id INTEGER NOT NULL REFERENCES bodies(id), ref BLOB NOT NULL, PRIMARY KEY (container_id, author, added_rev, body_id)) STRICT, WITHOUT ROWID",
  "CREATE TABLE idx_incoming (container_id INTEGER NOT NULL REFERENCES containers(id), target_hash BLOB NOT NULL, added_rev INTEGER NOT NULL, body_id INTEGER NOT NULL REFERENCES bodies(id), position INTEGER NOT NULL, ref BLOB NOT NULL, role_hash BLOB NOT NULL, context_key BLOB NOT NULL, PRIMARY KEY (container_id, target_hash, added_rev, body_id, position)) STRICT, WITHOUT ROWID",
  "CREATE TABLE idx_location (container_id INTEGER NOT NULL REFERENCES containers(id), loc_hash BLOB NOT NULL, added_rev INTEGER NOT NULL, body_id INTEGER NOT NULL REFERENCES bodies(id), position INTEGER NOT NULL, ref BLOB NOT NULL, PRIMARY KEY (container_id, loc_hash, added_rev, body_id, position)) STRICT, WITHOUT ROWID",
]);

/** Every runtime SQL statement executed by the store. */
export const STATEMENTS = Object.freeze({
  getMeta: "SELECT value FROM store_meta WHERE key = ?",
  putMeta: "INSERT INTO store_meta (key, value) VALUES (?, ?)",
  getContainer: "SELECT id, head_rev FROM containers WHERE coord_hash = ? AND source = ? AND boundary = ?",
  insertContainer: "INSERT INTO containers (coord_hash, source, boundary, head_rev) VALUES (?, ?, ?, ?)",
  updateContainerHead: "UPDATE containers SET head_rev = ? WHERE id = ?",
  getRevision: "SELECT rev, qualification FROM revisions WHERE container_id = ? AND revision_bytes = ?",
  getRevisionBySeq: "SELECT revision_bytes, qualification FROM revisions WHERE container_id = ? AND rev = ?",
  insertRevision: "INSERT INTO revisions (container_id, revision_bytes, rev, qualification) VALUES (?, ?, ?, ?)",
  getBodyByRef: "SELECT id, bytes FROM bodies WHERE ref = ?",
  insertBody: "INSERT INTO bodies (ref, bytes) VALUES (?, ?)",
  getProofByHash: "SELECT id, bytes FROM proofs WHERE proof_hash = ?",
  insertProof: "INSERT INTO proofs (proof_hash, target_ref, signer, bytes) VALUES (?, ?, ?, ?)",
  hasContainerBody: "SELECT 1 FROM container_bodies WHERE container_id = ? AND ref = ?",
  insertContainerBody: "INSERT INTO container_bodies (container_id, ref, body_id, added_rev) VALUES (?, ?, ?, ?)",
  hasContainerProof: "SELECT 1 FROM container_proofs WHERE container_id = ? AND proof_id = ?",
  insertContainerProof: "INSERT INTO container_proofs (container_id, target_ref, added_rev, proof_id) VALUES (?, ?, ?, ?)",
  insertAuthor: "INSERT INTO idx_author (container_id, author, added_rev, body_id, ref) VALUES (?, ?, ?, ?, ?)",
  insertIncoming: "INSERT INTO idx_incoming (container_id, target_hash, added_rev, body_id, position, ref, role_hash, context_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  insertLocation: "INSERT INTO idx_location (container_id, loc_hash, added_rev, body_id, position, ref) VALUES (?, ?, ?, ?, ?, ?)",
  queryBody: "SELECT cb.ref, b.bytes FROM container_bodies cb LEFT JOIN bodies b ON b.id = cb.body_id WHERE cb.container_id = ? AND cb.ref = ? AND cb.added_rev <= ?",
  queryAll: "SELECT cb.ref, b.bytes FROM container_bodies cb LEFT JOIN bodies b ON b.id = cb.body_id WHERE cb.container_id = ? AND cb.added_rev <= ?",
  queryAuthor: "SELECT ia.ref, b.bytes FROM idx_author ia LEFT JOIN bodies b ON b.id = ia.body_id WHERE ia.container_id = ? AND ia.author = ? AND ia.added_rev <= ?",
  queryIncomingTarget: "SELECT ii.ref, ii.position, b.bytes FROM idx_incoming ii LEFT JOIN bodies b ON b.id = ii.body_id WHERE ii.container_id = ? AND ii.target_hash = ? AND ii.added_rev <= ?",
  queryIncomingRole: "SELECT ii.ref, ii.position, b.bytes FROM idx_incoming ii LEFT JOIN bodies b ON b.id = ii.body_id WHERE ii.container_id = ? AND ii.target_hash = ? AND ii.added_rev <= ? AND ii.role_hash = ?",
  queryIncomingContext: "SELECT ii.ref, ii.position, b.bytes FROM idx_incoming ii LEFT JOIN bodies b ON b.id = ii.body_id WHERE ii.container_id = ? AND ii.target_hash = ? AND ii.added_rev <= ? AND ii.context_key = ?",
  queryIncomingRoleContext: "SELECT ii.ref, ii.position, b.bytes FROM idx_incoming ii LEFT JOIN bodies b ON b.id = ii.body_id WHERE ii.container_id = ? AND ii.target_hash = ? AND ii.added_rev <= ? AND ii.role_hash = ? AND ii.context_key = ?",
  queryLocation: "SELECT il.ref, il.position, b.bytes FROM idx_location il LEFT JOIN bodies b ON b.id = il.body_id WHERE il.container_id = ? AND il.loc_hash = ? AND il.added_rev <= ?",
  queryProofs: "SELECT p.proof_hash, p.bytes FROM container_proofs cp LEFT JOIN proofs p ON p.id = cp.proof_id WHERE cp.container_id = ? AND cp.target_ref = ? AND cp.added_rev <= ?",
});

export type StatementName = keyof typeof STATEMENTS;
