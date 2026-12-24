// Local SQLite store for alg 2 assertion bodies, detached proofs, containers and additive revisions.

export {
  localStore,
  StoreError,
  type ContainerId,
  type ImportRefusal,
  type ImportResult,
  type QueryOptions,
  type RevisionInfo,
  type Store,
  type StoreAnswer,
  type StoreErrorReason,
  type StoreOptions,
} from "./internal/store/index.ts";

export {
  storeColumn,
  type AcceptedAuthority,
  type CoverageSigner,
  type KeySigner,
  type StoreColumn,
  type StoreColumnConfig,
  type StoreTrust,
} from "./internal/store/column.ts";
