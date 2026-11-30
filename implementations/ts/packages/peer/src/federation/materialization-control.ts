// SPEC-16 MR-22: the thin federation facade over the reactor's normalized control codecs and
// planner and the storage CAS seam. Command reaches both through this existing edge; no second
// state machine is introduced here.
export {
  MATERIALIZATION_CONTROL_FORMAT,
  MATERIALIZATION_CONTROL_EMPTY_REVISION,
  MaterializationControlError,
  materializationAppearanceKey,
  emptyMaterializationControl,
  materializationControlImage,
  encodeMaterializationControl,
  decodeMaterializationControl,
  materializationControlRevision,
  planMaterializationControl,
  type MaterializationControlLimits,
  type MaterializationControlStatus,
  type MaterializationControlEntry,
  type MaterializationControlImage,
  type MaterializationControlSelection,
  type MaterializationControlActive,
  type MaterializationControlTransition,
  type MaterializationControlPlan,
} from "../reactor/materialization-control.js";
export type {
  MaterializationControlStore,
  MaterializationControlInitialize,
  MaterializationControlRead,
  MaterializationControlWrite,
} from "@bombadil/rhizomatic-store";
import type { MaterializationControlStore } from "@bombadil/rhizomatic-store";
/**
 * The storage-owned compare-and-set control store, named by federation so that command reaches it
 * through this facade (SPEC-19 C-13). Its public name stays `MaterializationControlStore` in store.
 */
export type MaterializationControlCasStore = MaterializationControlStore;
