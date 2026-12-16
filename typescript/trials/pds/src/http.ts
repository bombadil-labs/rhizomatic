// The bounded XRPC transport of the trial: docs/alg2/2-5-local-pds.md, "HTTP boundary".
//
// One request to a fixed loopback address. A 10-second absolute deadline runs from the start of
// the request to the last octet. Response headers are limited to 16 KiB. A redirect is never
// followed. Identity encoding is requested and any other content encoding fails. Every body,
// including an error body, is bounded to MAX_BODY octets inclusive: an excess declared length
// fails before the body is read, and each chunk is counted before it is retained. Success is
// HTTP 200 with application/json, optionally with a UTF-8 charset, and a complete body. The body
// octets are returned as received, concatenated once, never parsed or reserialized here.

import http from "node:http";

/** The fixed loopback destination. No name resolution. */
export const LOOPBACK = "127.0.0.1";
/** Response body ceiling in octets, inclusive. */
export const MAX_BODY = 1_048_576;
/** Response header ceiling in octets. */
export const MAX_HEADERS = 16_384;
/** Absolute deadline per request in milliseconds. */
export const DEADLINE_MS = 10_000;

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
    }
  | {
      readonly ok: false;
      readonly failure: TransportFailure;
      /** The HTTP status, when a response head arrived. */
      readonly status: number | null;
      /** A complete bounded body for a non-200 response, else null. */
      readonly body: Uint8Array | null;
      readonly sent: number;
    };

export interface Request {
  readonly port: number;
  readonly method: "GET" | "POST";
  /** Path and query, starting with /xrpc/. */
  readonly path: string;
  /** Request body: JSON octets for a POST. */
  readonly body?: Uint8Array;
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

/** One bounded request. Never throws for a network or protocol fault: it reports a failure. */
export function request(req: Request): Promise<Transport> {
  const sent = req.body?.length ?? 0;
  const headers: Record<string, string> = {
    accept: "application/json",
    "accept-encoding": "identity",
    connection: "close",
  };
  if (req.body !== undefined) {
    headers["content-type"] = "application/json";
    headers["content-length"] = String(req.body.length);
  }
  if (req.bearer !== undefined) headers["authorization"] = `Bearer ${req.bearer}`;

  return new Promise((resolve) => {
    let settled = false;
    let status: number | null = null;
    const finish = (result: Transport): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      outgoing.destroy();
      resolve(result);
    };
    const fail = (failure: TransportFailure, body: Uint8Array | null = null): void =>
      finish({ ok: false, failure, status, body, sent });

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
      fail(error.code === "HPE_HEADER_OVERFLOW" ? "header-overflow" : status === null ? "connection" : "incomplete");
    });
    outgoing.on("response", (res) => {
      if (settled) return;
      if (!headComplete) return fail("incomplete");
      status = res.statusCode ?? null;
      const transfer = res.headers["transfer-encoding"];
      if (transfer !== undefined && transfer.toLowerCase() !== "chunked") return fail("transfer-encoding");
      if (res.headers["trailer"] !== undefined) return fail("trailers");
      const encoding = res.headers["content-encoding"];
      if (encoding !== undefined && encoding.trim().toLowerCase() !== "identity") return fail("content-encoding");
      const declared = res.headers["content-length"];
      if (declared !== undefined && Number(declared) > MAX_BODY) return fail("declared-too-large");

      const chunks: Buffer[] = [];
      let received = 0;
      res.on("data", (chunk: Buffer) => {
        if (settled) return;
        // Count before retaining. The ceiling is inclusive.
        received += chunk.length;
        if (received > MAX_BODY) return fail("body-overflow"); // MUTATION:oversized-chunked
        chunks.push(chunk);
      });
      res.on("aborted", () => fail("incomplete"));
      res.on("error", () => fail("incomplete"));
      res.on("close", () => {
        if (settled) return;
        if (!res.complete) return fail("incomplete");
        if (res.rawTrailers.length !== 0) return fail("trailers");
        const body = new Uint8Array(Buffer.concat(chunks, received));
        if (status !== 200) return fail("status", body);
        const types = res.headersDistinct["content-type"];
        if (types?.length !== 1 || !jsonMedia(types[0])) return fail("media-type");
        finish({ ok: true, status: 200, body, sent });
      });
    });
    outgoing.end(req.body);
  });
}
