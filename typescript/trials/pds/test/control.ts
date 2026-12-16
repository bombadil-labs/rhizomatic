// A local control server on 127.0.0.1 that answers the trial's own XRPC paths with scripted raw
// HTTP/1.1 responses. It stands in for nothing in the run: it exists only to supply the transport
// and reply cases of the brief's control table through the same client code. Every request is
// counted, so a test can show that no follow-up request was made.
//
// Slice 2.7: a route can be answered as soon as its request head arrives, before the body is read
// (`early`). The server counts the body octets it actually read for each request, apart from the
// length the request declared.
//
// Slice 2.8: the controls use separate dummy sessions. The server keeps which dummy session a
// request carried: only a known dummy label for the corresponding Bearer header,
// else the label <other>. No real credential reaches this server.

import net from "node:net";

export interface Seen {
  readonly method: string;
  readonly path: string;
  readonly body: Buffer;
  /** An Authorization field was present. Its value is never kept. */
  readonly authorization: boolean;
  /** The dummy control token the request carried, <other> for any other value, or null. */
  readonly session: string | null;
  readonly contentType: string | null;
  /** The declared Content-Length of the request body. */
  readonly declared: number;
  /** Request body octets this server actually read, updated while the socket delivers them. */
  readonly read: { octets: number };
}

export interface ControlOptions {
  /** Answer this request as soon as its head arrives, without waiting for the body. */
  readonly early?: (method: string, path: string) => boolean;
}

/** Writes the response to the socket. May keep it open, drip, or close early. */
export type Responder = (seen: Seen, socket: net.Socket) => void;

export interface Control {
  readonly port: number;
  readonly seen: Seen[];
  close(): Promise<void>;
}

export function startControl(respond: Responder, options: ControlOptions = {}): Promise<Control> {
  const seen: Seen[] = [];
  const sockets = new Set<net.Socket>();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => undefined);
    const pieces: Buffer[] = [];
    let total = 0;
    let required = 0;
    let handled = false;
    let counter: { octets: number } | null = null;
    socket.on("data", (chunk: Buffer) => {
      if (handled) {
        if (counter !== null) counter.octets += chunk.length;
        return;
      }
      // Parse the head once it arrives. Avoid copying the growing body on every chunk.
      pieces.push(chunk);
      total += chunk.length;
      if (total < required) return;
      const buffered = Buffer.concat(pieces, total);
      const end = buffered.indexOf("\r\n\r\n");
      if (end < 0) return;
      const head = buffered.subarray(0, end).toString("latin1").split("\r\n");
      const [method = "", path = ""] = head[0]!.split(" ");
      const lengthLine = head.find((line) => /^content-length:/i.test(line));
      const length = lengthLine === undefined ? 0 : Number(lengthLine.split(":")[1]);
      const early = options.early?.(method, path) ?? false;
      required = end + 4 + length;
      if (!early && total < required) return;
      pieces.length = 0;
      handled = true;
      counter = { octets: Math.min(buffered.length - end - 4, length) };
      const field = (name: string): string | null => {
        const line = head.find((l) => l.toLowerCase().startsWith(`${name}:`));
        return line === undefined ? null : line.slice(name.length + 1).trim();
      };
      const entry = {
        method,
        path,
        body: buffered.subarray(end + 4, end + 4 + length),
        authorization: field("authorization") !== null,
        session: dummy(field("authorization")),
        contentType: field("content-type"),
        declared: length,
        read: counter,
      };
      seen.push(entry);
      respond(entry, socket);
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address() as net.AddressInfo;
      resolve({
        port: address.port,
        seen,
        close: () =>
          new Promise((done) => {
            for (const socket of sockets) socket.destroy();
            server.close(() => done());
          }),
      });
    });
  });
}

function dummy(authorization: string | null): string | null {
  if (authorization === null) return null;
  for (const label of ["control-first", "control-second", "control-token"]) {
    if (authorization === `Bearer ${label}`) return label;
  }
  return "<other>";
}

/** A complete response with Content-Length. */
export function whole(status: string, headers: Record<string, string>, body: Buffer | string): Buffer {
  const bytes = Buffer.isBuffer(body) ? body : Buffer.from(body, "utf8");
  const lines = [`HTTP/1.1 ${status}`, ...Object.entries(headers).map(([k, v]) => `${k}: ${v}`)];
  if (!Object.keys(headers).some((k) => k.toLowerCase() === "content-length")) lines.push(`Content-Length: ${bytes.length}`);
  lines.push("Connection: close", "", "");
  return Buffer.concat([Buffer.from(lines.join("\r\n"), "latin1"), bytes]);
}

/** The head of a chunked response. Chunks follow with chunk(). */
export function chunkedHead(status = "200 OK", type = "application/json; charset=utf-8"): Buffer {
  return Buffer.from(`HTTP/1.1 ${status}\r\nContent-Type: ${type}\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n`, "latin1");
}

export function chunk(bytes: Buffer): Buffer {
  return Buffer.concat([Buffer.from(`${bytes.length.toString(16)}\r\n`, "latin1"), bytes, Buffer.from("\r\n", "latin1")]);
}

export const LAST_CHUNK = Buffer.from("0\r\n\r\n", "latin1");

export const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8" };
