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
  type CoverageSigner,
  type KeySigner,
  type StoreColumnConfig,
} from "./internal/store/column.ts";

export { gatherProgram, standingPublications, storeStanding, type GatherProgramInput, type StandingAssertion, type StandingPublicationsInput, type StandingQueryInput, type StandingResult } from "./internal/store/gather.ts";
