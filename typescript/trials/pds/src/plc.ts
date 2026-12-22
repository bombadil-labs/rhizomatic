// Local stand-in for the PLC identity directory.

import http from "node:http";
import { assureValidCreationOp, formatDidDoc } from "@did-plc/lib";

const MAX_OP = 65_536;

export interface Directory {
  readonly server: http.Server;
  /** Counts by outcome, for the report. */
  readonly counts: { accepted: number; refused: number; documentReads: number; other: number };
  close(): Promise<void>;
}

type DocData = Awaited<ReturnType<typeof assureValidCreationOp>>;

export function startDirectory(port: number): Promise<Directory> {
  const held = new Map<string, DocData>();
  const counts = { accepted: 0, refused: 0, documentReads: 0, other: 0 };
  const send = (res: http.ServerResponse, status: number, body?: unknown): void => {
    const text = body === undefined ? "" : JSON.stringify(body);
    res.writeHead(status, { "content-type": "application/json", "content-length": Buffer.byteLength(text) });
    res.end(text);
  };
  const server = http.createServer((req, res) => {
    const match = /^\/(did%3Aplc%3A[a-z2-7]{24}|did:plc:[a-z2-7]{24})(\/data)?$/.exec(req.url ?? "");
    const did = match ? decodeURIComponent(match[1]!) : null;
    if (req.method === "GET" && did !== null) {
      counts.documentReads += 1;
      const data = held.get(did);
      if (data === undefined) return send(res, 404, { message: "DID not registered" });
      return send(res, 200, match![2] ? data : formatDidDoc(data));
    }
    if (req.method !== "POST" || did === null || match![2]) {
      counts.other += 1;
      req.resume();
      return send(res, 404, { message: "not found" });
    }
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_OP) req.destroy();
      else chunks.push(chunk);
    });
    req.on("end", () => {
      void (async () => {
        try {
          if (held.has(did)) throw new Error("already registered");
          const op: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          const data = await assureValidCreationOp(did, op as Parameters<typeof assureValidCreationOp>[1]);
          held.set(did, data);
          counts.accepted += 1;
          send(res, 200);
        } catch {
          counts.refused += 1;
          send(res, 400, { message: "operation refused by the stand-in" });
        }
      })();
    });
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () =>
      resolve({
        server,
        counts,
        close: () => new Promise((done) => server.close(() => done())),
      }),
    );
  });
}
