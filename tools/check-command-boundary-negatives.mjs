import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { boundaryCards, hostModules } from "./package-boundary-scan.mjs";
import { placeSources } from "./source-fixture.mjs";
const loader = hostModules["storage/sqlite-store.ts"].loader;
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cards = boundaryCards(root);
const dir = mkdtempSync(join(tmpdir(), "command-boundary-"));
try {
  for (const [name, files, pattern] of [
    [
      "parenthesized static random member",
      {
        "delta/a.ts":
          'import {ed25519} from "@noble/curves/ed25519"; export const key=ed25519.utils[("randomPrivateKey")]();',
      },
      /computed randomness/,
    ],
    [
      "parenthesized computed binding",
      { "delta/a.ts": 'const {[("random")]:r}=Math; export const value=r();' },
      /destructured randomness/,
    ],
    [
      "as-const static random member",
      {
        "delta/a.ts":
          'import {ed25519} from "@noble/curves/ed25519"; export const key=ed25519.utils["randomPrivateKey" as const]();',
      },
      /computed randomness/,
    ],
    [
      "asserted static random member",
      {
        "delta/a.ts":
          'import {ed25519} from "@noble/curves/ed25519"; export const key=ed25519.utils[<string>"randomPrivateKey"]();',
      },
      /computed randomness/,
    ],
    [
      "satisfies static random member",
      {
        "delta/a.ts":
          'import {ed25519} from "@noble/curves/ed25519"; export const key=ed25519.utils["randomPrivateKey" satisfies string]();',
      },
      /computed randomness/,
    ],
    [
      "nonnull static random member",
      {
        "delta/a.ts":
          'import {ed25519} from "@noble/curves/ed25519"; export const key=ed25519.utils["randomPrivateKey"!]();',
      },
      /computed randomness/,
    ],
    [
      "template randomness member",
      {
        "delta/a.ts":
          'import {ed25519} from "@noble/curves/ed25519"; export const key=ed25519.utils[`randomPrivateKey`]();',
      },
      /computed randomness/,
    ],
    [
      "computed randomness destructuring",
      { "delta/a.ts": 'const {["random"]:r}=Math; export const x=r();' },
      /destructured randomness/,
    ],
    [
      "template randomness destructuring",
      {
        "delta/a.ts":
          'import {ed25519} from "@noble/curves/ed25519"; const {[`randomPrivateKey`]:r}=ed25519.utils; export const key=r();',
      },
      /destructured randomness/,
    ],
    [
      "file adapter undeclared network global",
      {
        "federation/file-peer-state.ts":
          'export const x=fetch("https://unused.invalid");',
      },
      /undeclared ambient observation fetch/,
    ],
    [
      "file adapter undeclared environment",
      { "federation/file-peer-state.ts": "export const x=process.env;" },
      /undeclared ambient observation process/,
    ],
    [
      "file adapter dynamic process member",
      {
        "federation/file-peer-state.ts":
          'const pid="env"; export const x=process[pid];',
      },
      /undeclared ambient observation process/,
    ],
    [
      "type-only upward",
      {
        "delta/a.ts": 'import type { X } from "../syntax/b.js";',
        "syntax/b.ts": "export type X=string;",
      },
      /undeclared type owner edge/,
    ],
    [
      "runtime upward",
      {
        "delta/a.ts": 'import { x } from "../syntax/b.js";',
        "syntax/b.ts": "export const x=1;",
      },
      /undeclared runtime owner edge/,
    ],
    [
      "aggregate import",
      {
        "delta/a.ts": 'import { x } from "../index.js";',
        "index.ts": 'export { x } from "@bombadil/rhizomatic-algebra";',
        "packages/algebra.ts": 'export { x } from "../delta/b.js";',
        "delta/b.ts": "export const x=1;",
      },
      /leaves the source root of algebra/,
    ],
    [
      "stray aggregate file",
      {
        "alias.ts": 'export { x } from "@bombadil/rhizomatic-algebra";',
        "packages/algebra.ts": 'export { x } from "../delta/b.js";',
        "delta/b.ts": "export const x=1;",
      },
      /only the aggregate's entry points/,
    ],
    [
      "dynamic unresolved",
      { "delta/a.ts": 'const path="x"; import(path);' },
      /unresolved dynamic import/,
    ],
    [
      "external host dependency",
      { "delta/a.ts": 'import fs from "node:fs";' },
      /undeclared external dependency/,
    ],
    [
      "inline type upward",
      {
        "delta/a.ts": 'export type X=import("../syntax/b.js").X;',
        "syntax/b.ts": "export type X=string;",
      },
      /undeclared type owner edge/,
    ],
    [
      "type reexport upward",
      {
        "delta/a.ts": 'export { type X } from "../syntax/b.js";',
        "syntax/b.ts": "export type X=string;",
      },
      /undeclared type owner edge/,
    ],
    [
      "dynamic literal upward",
      {
        "delta/a.ts": 'import("../syntax/b.js");',
        "syntax/b.ts": "export const x=1;",
      },
      /undeclared runtime owner edge/,
    ],
    [
      "external dynamic aggregate",
      { "delta/a.ts": 'import("@bombadil/rhizomatic");' },
      /own aggregate package/,
    ],
    [
      "import equals unresolved",
      { "delta/a.ts": 'import x = require("unknown");' },
      /unsupported import-equals/,
    ],
    [
      "crypto random alias",
      {
        "delta/a.ts": 'import { randomBytes as r } from "@noble/hashes/utils";',
      },
      /undeclared external dependency/,
    ],
    [
      "crypto namespace import",
      { "delta/a.ts": 'import * as utils from "@noble/hashes/utils";' },
      /undeclared external dependency/,
    ],
    [
      "core federation host import",
      { "federation/core.ts": 'import fs from "node:fs";' },
      /undeclared external dependency/,
    ],
    [
      "core federation indirect host",
      {
        "federation/core.ts": 'import { x } from "./file-durable-state.js";',
        "federation/file-durable-state.ts": "export const x=1;",
      },
      /pure module reaches undeclared host capability/,
    ],
    [
      "core federation clock",
      { "federation/core.ts": "export const now=Date.now();" },
      /undeclared ambient observation/,
    ],
    [
      "computed ambient clock",
      { "delta/a.ts": 'export const now=globalThis["Date"].now();' },
      /undeclared ambient observation/,
    ],
    [
      "random function capture",
      { "delta/a.ts": "export const random=Math.random;" },
      /undeclared randomness/,
    ],
    [
      "computed random member",
      { "delta/a.ts": 'export const random=Math["random"];' },
      /computed randomness/,
    ],
    [
      "unknown computed Math member",
      { "delta/a.ts": "export const f=(key:string)=>Math[key];" },
      /computed randomness/,
    ],
    [
      "undeclared file adapter network",
      { "federation/file-peer-state.ts": 'import http from "node:http";' },
      /undeclared external dependency/,
    ],
    [
      "destructured randomness",
      { "delta/a.ts": "const {random:r}=Math; export {r};" },
      /destructured randomness/,
    ],
    [
      "hidden module location",
      { "delta/a.ts": "export const source=import.meta.url;" },
      /module location observation/,
    ],
    [
      "host module location without the location permission",
      { "federation/http.ts": "export const source=import.meta.url;" },
      /module location observation/,
    ],
    [
      "hidden module location by __filename",
      { "delta/a.ts": "export const source=typeof __filename;" },
      /module location observation/,
    ],
    [
      "hidden module location by __dirname",
      { "delta/a.ts": "export const source=typeof __dirname;" },
      /module location observation/,
    ],
    [
      "host unresolved require",
      { "federation/http.ts": "const x=require(variable);" },
      /unsupported require import/,
    ],
    [
      "direct hidden clock",
      { "delta/a.ts": "export const now=Date.now();" },
      /undeclared ambient observation/,
    ],
  ]) {
    const fixture = join(dir, name);
    placeSources(fixture, files, cards);
    const result = spawnSync(
      process.execPath,
      [
        join(root, "tools/check-package-graph.mjs"),
        "--source",
        fixture,
        "--partial-source",
      ],
      { encoding: "utf8" },
    );
    if (result.status === 0 || !pattern.test(result.stderr))
      throw Error(
        `boundary negative accepted or wrong reason: ${name}: ${result.stderr}`,
      );
    console.log(`command-boundary-case:negative:${name}`);
  }
  for (const [name, files] of [
    [
      "declared process ID",
      { "federation/file-peer-state.ts": "export const x=process.pid;" },
    ],
    [
      "declared HTTP fetch",
      { "federation/http.ts": "export const run=(url:string)=>fetch(url);" },
    ],
    [
      "benign property names",
      {
        "delta/a.ts":
          "export const x={process:1,Date:2}; export const y=x.process;",
      },
    ],
    [
      "explicit crypto primitives",
      {
        "delta/a.ts":
          'import { bytesToHex as hex } from "@noble/hashes/utils"; export {hex};',
      },
    ],
    [
      "declared host operation",
      {
        "federation/file-peer-state.ts":
          'import { readFileSync } from "node:fs"; export const read=readFileSync;',
      },
    ],
    [
      "declared module location",
      {
        "storage/sqlite-store.ts":
          [
            loader.import,
            'import { isAbsolute } from "node:path";',
            ...loader.statements,
            `export const driver = ${loader.calls[0]};`,
            'export const source=typeof import.meta.url==="string"?import.meta.url:typeof __filename;',
          ].join("\n"),
      },
    ],
    [
      "allowed type and runtime edges",
      {
        "syntax/a.ts":
          'import {x,type X} from "../delta/b.js"; export {x}; export type Y=X;',
        "delta/b.ts": "export const x=1; export type X=number;",
      },
    ],
  ]) {
    const fixture = join(dir, name);
    placeSources(fixture, files, cards);
    const result = spawnSync(
      process.execPath,
      [
        join(root, "tools/check-package-graph.mjs"),
        "--source",
        fixture,
        "--partial-source",
      ],
      { encoding: "utf8" },
    );
    if (result.status !== 0)
      throw Error(`valid boundary fixture refused: ${name}: ${result.stderr}`);
    console.log(`command-boundary-case:positive:${name}`);
  }
  console.log(
    "Disposable TypeScript AST boundary/observation negative fixtures rejected for their intended reasons.",
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
