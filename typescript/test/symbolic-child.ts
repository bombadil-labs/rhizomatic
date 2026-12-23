import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const at = (path: string) => new URL(path, import.meta.url).href;
const IDENTITY = at("../src/internal/identity.ts");
const STANDING = at("../src/standing.ts");
const STANDING_HANDLE = at("../src/internal/standing-handle.ts");
/** [importer, imported, forwarding module] */
const EDGES = [
  [at("../src/internal/decisions.ts"), IDENTITY, at("./symbolic-encounters.ts")],
  [at("../src/internal/correct.ts"), STANDING_HANDLE, at("./symbolic-standing.ts")],
] as const;

const redirected: string[] = [];
const ordinary: (readonly [string | undefined, string])[] = [];
const hooks = registerHooks({
  resolve(specifier, context, next) {
    const resolved = next(specifier, context);
    const edge = EDGES.find(([from, to]) => context.parentURL === from && resolved.url === to);
    if (edge === undefined) {
      if (resolved.url === IDENTITY || resolved.url === STANDING) ordinary.push([context.parentURL, resolved.url]);
      return resolved;
    }
    redirected.push(edge[0]);
    return { ...resolved, url: edge[2], shortCircuit: true };
  },
});
const { main } = await import("./symbolic-run.ts");
hooks.deregister();

assert.deepEqual([...redirected].sort(), EDGES.map(([from]) => from).sort(), "exactly the two edges, once each");
const has = (from: string, to: string) => ordinary.some(([f, t]) => f === at(from) && t === to);
assert.ok(has("../src/internal/response.ts", IDENTITY), "the response checker keeps the real comparison at real addresses");
assert.ok(has("../src/internal/program.ts", STANDING), "the program runner keeps the real module");

process.stdout.write(`${JSON.stringify(main(process.argv.slice(2)))}\n`);
