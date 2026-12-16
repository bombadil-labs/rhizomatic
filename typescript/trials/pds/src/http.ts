// The bounded XRPC transport of the trial: docs/alg2/2-5-local-pds.md, "HTTP boundary".
//
// One request to a fixed loopback address. A 10-second absolute deadline runs from the start of
// the request to the last octet. Response headers are limited to 16 KiB. A redirect is never
// followed. Identity encoding is requested and any other content encoding fails. Every body,
// including an error body, is bounded to MAX_BODY octets inclusive: an excess declared length
// fails before the body is read, and each chunk is counted before it is retained. Success is
// HTTP 200 with application/json, optionally with a UTF-8 charset, and a complete body. The body
// octets are returned as received, concatenated once, never parsed or reserialized here.
//
// Slice 2.6 (docs/alg2/2-6-signed-blob.md) adds one other response kind for com.atproto.sync.getBlob:
// success is HTTP 200 with exactly application/octet-stream and no parameter, and every body,
// including an error body, is bounded to the request's own ceiling (2.7 below). A request may also send
// raw octets as application/octet-stream (uploadBlob). The head, deadline and coding rules are
// the same for both kinds.
//
// Slice 2.7 (docs/alg2/2-7-server-size.md): a getBlob request names its own inclusive body
// ceiling, the selected member's exact length, at most MAX_BLOB_BODY. The ceiling never comes from
// a reply. Every request is recorded once in requestLog: method, operation, member, status,
// outcome and octet counts. No query, token, password or body is recorded.
//
// A server may answer before it has read the whole request body. A complete response decides the
// outcome even if the request body could not be finished. A request-side failure before a
// response head is a connection failure: no status, no body. `sent` is the request body length
// this client offered. It is not evidence of how many octets a server read: a server that refuses
// at the head can stop reading at any point, and this client cannot observe that. `received`
// counts response body octets only. It stays null if the head is absent or rejected.
//
// Slice 2.8 (docs/alg2/2-8-media.md): each log entry also names the account's safe label and the
// request body's media type. One request body type is new: STAGED_PDF, which only the pending
// upload of the 2.8 trial sends. Every record write and every carrier upload still sends JSON or
// application/octet-stream.

import http from "node:http";

/** The fixed loopback destination. No name resolution. */
export const LOOPBACK = "127.0.0.1";
/** Response body ceiling in octets, inclusive. */
export const MAX_BODY = 1_048_576;
/** Response header ceiling in octets. */
export const MAX_HEADERS = 16_384;
/** Absolute deadline per request in milliseconds. */
export const DEADLINE_MS = 10_000;
/** The largest getBlob body ceiling a request may name, inclusive: chapter 17's largest blob member. */
export const MAX_BLOB_BODY = 8_388_608;
/** The only media type of a blob request body and a blob response, without parameters. */
export const OCTET_STREAM = "application/octet-stream";
/** The request body type of the one pending upload of slice 2.8, outside the carrier. Never a record field. */
export const STAGED_PDF = "application/pdf";

/** What a response must be: a JSON reply (1 MiB), or blob octets (the request's own ceiling). */
export type Expect = "json" | "blob";

/** Response metadata kept for the report. No body, no secret. */
export interface Meta {
  readonly contentType: readonly string[];
  readonly contentLength: string | null;
  readonly chunked: boolean;
}

export type TransportFailure =
  | "deadline"
  | "header-overflow"
  | "invalid-head"
  | "interim"
  | "trailers"
  | "transfer-encoding"
  | "declared-too-large"
  | "body-overflow"
  | "incomplete"
  | "content-encoding"
  | "media-type"
  | "status"
  | "connection";

export type Transport =
  | {
      readonly ok: true;
      readonly status: 200;
      /** The exact body octets. */
      readonly body: Uint8Array;
      /** Octets sent in the request body. */
      readonly sent: number;
      readonly meta: Meta;
    }
  | {
      readonly ok: false;
      readonly failure: TransportFailure;
      /** The HTTP status, when a response head arrived. */
      readonly status: number | null;
      /** A complete bounded body for a non-200 response, else null. */
      readonly body: Uint8Array | null;
      readonly sent: number;
      /** Body octets received before failure, or null if body counting never started. */
      readonly received: number | null;
      readonly meta: Meta | null;
      /** The socket error code for a connection failure (for example ECONNRESET or EPIPE), else null. */
      readonly code: string | null;
    };

export interface Request {
  readonly port: number;
  readonly method: "GET" | "POST";
  /** Path and query, starting with /xrpc/. */
  readonly path: string;
  /** Request body: JSON octets for a POST, or raw octets when bodyType is octet-stream. */
  readonly body?: Uint8Array;
  /** The request body's media type. Default application/json. */
  readonly bodyType?: "application/json" | typeof OCTET_STREAM | typeof STAGED_PDF;
  /** The response kind. Default json. */
  readonly expect?: Expect;
  /** For expect blob only, and required there: the inclusive body ceiling, 0 to MAX_BLOB_BODY. */
  readonly maxBody?: number;
  /** The member this request carries or asks for, for the request log. */
  readonly member?: string;
  /** The safe label of the account this request acts for, for the request log. Never a credential. */
  readonly account?: string;
  /** A bearer token. Never logged. */
  readonly bearer?: string;
  /** Overrides for the controls only. */
  readonly deadlineMs?: number;
}

const JSON_TYPE = /^application\/json(?:[ \t]*;[ \t]*charset[ \t]*=[ \t]*(?:utf-8|"utf-8"))?[ \t]*$/i;

/** True when the media type is application/json with at most a UTF-8 charset parameter. */
export function jsonMedia(value: string | undefined): boolean {
  return value !== undefined && JSON_TYPE.test(value);
}

/** True when the media type is exactly application/octet-stream with no parameter. */
export function blobMedia(value: string | undefined): boolean {
  return value !== undefined && value.toLowerCase() === OCTET_STREAM;
}

/** One entry of the request log: no query, token, password or body. */
export interface Logged {
  readonly method: "GET" | "POST";
  /** The XRPC method name, without the query. */
  readonly operation: string;
  readonly member: string | null;
  /** The safe label of the account the request acts for, or null. */
  readonly account: string | null;
  readonly authenticated: boolean;
  /** The request body's media type, or null without a body. */
  readonly contentType: string | null;
  /** The HTTP status of the response head, when one arrived. */
  readonly status: number | null;
  /** ok, or the transport failure. */
  readonly outcome: "pending" | "ok" | TransportFailure;
  /** Request body length offered by this client. */
  readonly sent: number;
  /** Response body octets received, or null if body counting never started. */
  readonly received: number | null;
  /** The inclusive response body ceiling of this request. */
  readonly ceiling: number;
  readonly ms: number;
}

/** Every request of this process, in order. Recovery never consults it. */
export const requestLog: Logged[] = [];

/** One bounded request. Never throws for a network or protocol fault: it reports a failure. */
export function request(req: Request): Promise<Transport> {
  const sent = req.body?.length ?? 0;
  const blob = req.expect === "blob";
  if (blob !== (req.maxBody !== undefined)) throw new TypeError("a blob request, and only a blob request, names its body ceiling");
  if (blob && !(Number.isSafeInteger(req.maxBody) && req.maxBody! >= 0 && req.maxBody! <= MAX_BLOB_BODY)) {
    throw new RangeError(`a blob ceiling is 0 to ${MAX_BLOB_BODY} octets`);
  }
  const maxBody = blob ? req.maxBody! : MAX_BODY;
  const started = performance.now();
  const headers: Record<string, string> = {
    accept: blob ? OCTET_STREAM : "application/json",
    "accept-encoding": "identity",
    connection: "close",
  };
  if (req.body !== undefined) {
    headers["content-type"] = req.bodyType ?? "application/json";
    headers["content-length"] = String(req.body.length);
  }
  if (req.bearer !== undefined) headers["authorization"] = `Bearer ${req.bearer}`;

  return new Promise((resolve) => {
    let settled = false;
    let status: number | null = null;
    let meta: Meta | null = null;
    let received: number | null = null;
    let code: string | null = null;
    const finish = (result: Transport): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      outgoing.destroy();
      requestLog[index] = {
        ...entry,
        status: result.ok ? 200 : result.status,
        outcome: result.ok ? "ok" : result.failure,
        received: result.ok ? result.body.length : result.received,
        ms: Math.round(performance.now() - started),
      };
      resolve(result);
    };
    const fail = (failure: TransportFailure, body: Uint8Array | null = null): void =>
      finish({ ok: false, failure, status, body, sent, received, meta, code });

    // Keep issue order, including any request still in flight at the final check.
    const entry: Logged = {
      method: req.method,
      operation: req.path.slice("/xrpc/".length).split("?")[0]!,
      member: req.member ?? null,
      account: req.account ?? null,
      authenticated: req.bearer !== undefined,
      contentType: req.body === undefined ? null : (req.bodyType ?? "application/json"),
      status: null,
      outcome: "pending",
      sent,
      received: null,
      ceiling: maxBody,
      ms: 0,
    };
    const index = requestLog.push(entry) - 1;
    const outgoing = http.request({
      host: LOOPBACK,
      port: req.port,
      method: req.method,
      path: req.path,
      headers,
      agent: false,
      maxHeaderSize: MAX_HEADERS,
      insecureHTTPParser: false,
      setHost: true,
    });
    // Node counts parsed field bytes and can discard late fields. Read every
    // field, but first bound the raw status line, fields and ending CRLF CRLF.
    outgoing.maxHeadersCount = 0;
    let headComplete = false;
    outgoing.once("socket", (socket) => {
      let octets = 0;
      let lastFour = 0;
      const countHead = (data: Buffer): void => {
        for (const byte of data) {
          if (++octets > MAX_HEADERS) return fail("header-overflow");
          // Node skips leading blank lines. Require the status line to start
          // immediately so a blank preamble cannot end the count early.
          if (octets === 1 && byte !== 0x48 /* H in HTTP */) return fail("invalid-head");
          lastFour = (lastFour << 8) | byte;
          if (lastFour === 0x0d0a0d0a) {
            headComplete = true;
            socket.off("data", countHead);
            return;
          }
        }
      };
      socket.prependListener("data", countHead);
    });
    // Exactly one head per connection. Never let an informational head
    // consume the budget while leaving the final one unchecked.
    outgoing.on("information", () => fail("interim"));
    outgoing.on("upgrade", (_, socket) => {
      socket.destroy();
      fail("interim");
    });
    // The absolute deadline covers connection, head and every body octet.
    const timer = setTimeout(() => fail("deadline"), req.deadlineMs ?? DEADLINE_MS);

    outgoing.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "HPE_HEADER_OVERFLOW") return fail("header-overflow");
      // After a response head, the response alone decides: a complete response stands even when
      // the request body could not be finished, and an interrupted one fails as incomplete.
      if (status !== null) return;
      code = error.code ?? null;
      fail("connection");
    });
    outgoing.on("response", (res) => {
      if (settled) return;
      if (!headComplete) return fail("incomplete");
      status = res.statusCode ?? null;
      meta = {
        contentType: res.headersDistinct["content-type"] ?? [],
        contentLength: res.headers["content-length"] ?? null,
        chunked: res.headers["transfer-encoding"] !== undefined,
      };
      const transfer = res.headers["transfer-encoding"];
      if (transfer !== undefined && transfer.toLowerCase() !== "chunked") return fail("transfer-encoding");
      if (res.headers["trailer"] !== undefined) return fail("trailers");
      const encoding = res.headers["content-encoding"];
      if (encoding !== undefined && encoding.trim().toLowerCase() !== "identity") return fail("content-encoding");
      const declared = res.headers["content-length"];
      if (declared !== undefined && Number(declared) > maxBody) return fail("declared-too-large");

      const chunks: Buffer[] = [];
      let count = 0;
      received = 0;
      res.on("data", (chunk: Buffer) => {
        if (settled) return;
        // Count before retaining. The ceiling is inclusive.
        count += chunk.length;
        received = count;
        if (count > maxBody) return fail("body-overflow"); // MUTATION:oversized-chunked
        chunks.push(chunk);
      });
      res.on("aborted", () => fail("incomplete"));
      res.on("error", () => fail("incomplete"));
      res.on("close", () => {
        if (settled) return;
        if (!res.complete) return fail("incomplete");
        if (res.rawTrailers.length !== 0) return fail("trailers");
        const body = new Uint8Array(Buffer.concat(chunks, count));
        if (status !== 200) return fail("status", body);
        const types = res.headersDistinct["content-type"];
        if (types?.length !== 1 || !(blob ? blobMedia(types[0]) : jsonMedia(types[0]))) return fail("media-type");
        finish({ ok: true, status: 200, body, sent, meta: meta! });
      });
    });
    outgoing.end(req.body);
  });
}
