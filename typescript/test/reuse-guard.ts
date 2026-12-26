import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";

const BLOCKED = new URL(import.meta.url).hash === "#loose"
  ? /[\\/]files[\\/](?:connect-01|loose-01|incoming-b-e|incoming-b-s)\.cbor$/
  : /[\\/]files[\\/](?:ready-04|split-wide|split|survey-04|survey-local|survey-08)\.cbor$/;
const pathOf = (x: unknown): string => (x instanceof URL ? decodeURIComponent(x.pathname) : typeof x === "string" ? x : Buffer.isBuffer(x) ? x.toString() : "");
const g = globalThis as { blockedReads?: string[] };
g.blockedReads = [];
const guard = (name: string, f: (...a: unknown[]) => unknown) =>
  function (this: unknown, path: unknown, ...rest: unknown[]) {
    const p = pathOf(path);
    if (BLOCKED.test(p)) {
      g.blockedReads!.push(`${name} ${p}`);
      throw new Error(`blocked: ${name} ${p}`);
    }
    return f.call(this, path, ...rest);
  };
const sync = fs as unknown as Record<string, (...a: unknown[]) => unknown>;
for (const name of ["readFileSync", "openSync", "readFile", "open", "createReadStream", "existsSync", "statSync", "accessSync", "copyFileSync"]) {
  sync[name] = guard(name, sync[name]!);
}
const promises = fs.promises as unknown as Record<string, (...a: unknown[]) => unknown>;
for (const name of ["readFile", "open", "copyFile"]) promises[name] = guard(`promises.${name}`, promises[name]!);
syncBuiltinESMExports();
