// Local SQLite store for alg 2 assertion bodies, detached proofs, containers and additive revisions.

export {
  localStore,
  revisionCoordinate,
  StoreError,
  type ContainerId,
  type ImportRefusal,
  type ImportResult,
  type QueryOptions,
  type RevisionInfo,
  type Store,
  type StoreAnswer,
  type StoreErrorReason,
} from "./internal/store/index.ts";
