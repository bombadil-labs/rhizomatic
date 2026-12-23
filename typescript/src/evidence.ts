// Receipt and observation bodies: spec/alg2/06-receipts.md §2.

export {
  decodeEvidence,
  EVIDENCE_MEDIA,
  makeObservation,
  makeReceipt,
  OBSERVATION_ROLE,
  RECEIPT_ROLE,
  type DecodeEvidenceResult,
  type MakeEvidenceResult,
  type Observation,
  type ObservationInput,
  type Qualification,
  type Receipt,
  type ReceiptInput,
} from "./internal/evidence.ts";
