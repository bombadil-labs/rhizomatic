// A preload for ./export-generate.ts (docs/alg2/4-24-export-replay.md, evidence 1): from before the
// first module loads, every fs entry point that could open withdrawal.cbor, filter.cbor or read.cbor
// throws, through the CommonJS object and the ESM named exports alike. Every attempt is counted on
// globalThis.blockedReads so the child can report it.

import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";

const BLOCKED = /(?:^|[\\/])(?:withdrawal|filter|read)\.cbor$/;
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
