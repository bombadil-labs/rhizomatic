// A local control server on 127.0.0.1 that answers the trial's own XRPC paths with scripted raw
// HTTP/1.1 responses. It stands in for nothing in the run: it exists only to supply the transport
// and reply cases of the brief's control table through the same client code. Every request is
// counted, so a test can show that no follow-up request was made.

import net from "node:net";

export interface Seen {
  readonly method: string;
  readonly path: string;
  readonly body: Buffer;
  /** An Authorization field was present. Its value is never kept. */
  readonly authorization: boolean;
  readonly contentType: string | null;
}

/** Writes the response to the socket. May keep it open, drip, or close early. */
export type Responder = (seen: Seen, socket: net.Socket) => void;

export interface Control {
  readonly port: number;
  readonly seen: Seen[];
  close(): Promise<void>;
}

export function startControl(respond: Responder): Promise<Control> {
  const seen: Seen[] = [];
  const sockets = new Set<net.Socket>();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => undefined);
    let buffered = Buffer.alloc(0);
    let handled = false;
    socket.on("data", (chunk: Buffer) => {
      if (handled) return;
      buffered = Buffer.concat([buffered, chunk]);
      const end = buffered.indexOf("\r\n\r\n");
      if (end < 0) return;
      const head = buffered.subarray(0, end).toString("latin1").split("\r\n");
      const [method = "", path = ""] = head[0]!.split(" ");
      const lengthLine = head.find((line) => /^content-length:/i.test(line));
      const length = lengthLine === undefined ? 0 : Number(lengthLine.split(":")[1]);
      if (buffered.length < end + 4 + length) return;
      handled = true;
      const field = (name: string): string | null => {
        const line = head.find((l) => l.toLowerCase().startsWith(`${name}:`));
        return line === undefined ? null : line.slice(name.length + 1).trim();
      };
      const entry = {
        method,
        path,
        body: buffered.subarray(end + 4, end + 4 + length),
        authorization: field("authorization") !== null,
        contentType: field("content-type"),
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
