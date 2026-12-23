// AT Protocol binary records, JSON records and getRecord reply parsing: spec/alg2/17-at-records.md.

export {
  checkCarrier,
  COLLECTION,
  inspectCarried,
  inspectDelivery,
  MAX_BLOB,
  MAX_INLINE,
  MIME,
  prepareRecord,
  type CarrierFacts,
  type CarrierRefusal,
  type CarrierResult,
  type Delivery,
  type DeliveryResult,
  type Prepared,
  type PrepareResult,
} from "./internal/at.ts";

export {
  checkJsonCarrier,
  inspectJsonDelivery,
  MAX_JSON,
  prepareJsonRecord,
  type JsonPrepareResult,
} from "./internal/at-json.ts";

export {
  MAX_REPLY,
  readRecordReply,
  type ReplyResult,
} from "./internal/at-reply.ts";
