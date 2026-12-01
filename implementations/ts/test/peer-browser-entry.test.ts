import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";

const pkg = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const scan = pathToFileURL(resolve(pkg, "../../tools/package-boundary-scan.mjs")).href;
const entries = [
  "@bombadil/rhizomatic-algebra",
  "@bombadil/rhizomatic-algebra/internal",
  "@bombadil/rhizomatic-store",
  "@bombadil/rhizomatic-store/internal",
  "@bombadil/rhizomatic-store/driver",
  "@bombadil/rhizomatic-peer",
  "@bombadil/rhizomatic-peer/internal",
  "@bombadil/rhizomatic-command",
];
/**
 * Bundles `contents` for a browser and reads esbuild's metafile: the declared host modules among
 * the bundled source files, and every import that is not a file (`node:` modules, packages).
 */
async function browserBundle(
  contents: string,
  external: string[] = [],
): Promise<{ hosts: string[]; modules: string[]; text: string }> {
  const { hostModules, sourceMap, boundaryCards } = (await import(scan)) as {
    hostModules: Record<string, unknown>;
    sourceMap: (o: { ts: string; cards: unknown }) => { byPath: Map<string, { key: string }> };
    boundaryCards: (repository: string) => unknown;
  };
  const map = sourceMap({ ts: pkg, cards: boundaryCards(resolve(pkg, "../..")) });
  const result = await build({
    stdin: { contents, resolveDir: process.cwd(), sourcefile: "browser-entry.ts" },
    bundle: true,
    platform: "browser",
    format: "esm",
    write: false,
    metafile: true,
    conditions: ["@bombadil/source"],
    external,
  });
  const inputs = Object.entries(result.metafile.inputs);
  return {
    hosts: inputs
      .map(([path]) => map.byPath.get(resolve(process.cwd(), path))?.key ?? path)
      .filter((path) => Object.hasOwn(hostModules, path))
      .sort(),
    modules: [
      ...new Set(
        inputs.flatMap(([, input]) =>
          input.imports
            .filter((i) => !/^[./]/.test(i.path) && !Object.hasOwn(result.metafile.inputs, i.path))
            .map((i) => i.path),
        ),
      ),
    ].sort(),
    text: result.outputFiles[0]!.text,
  };
}

/** The tier-bundle assertion: no host module is bundled, and no Node module or driver is imported. */
function expectNoHost(bundle: { hosts: string[]; modules: string[] }): void {
  expect(bundle.hosts).toEqual([]);
  expect(bundle.modules.filter((m) => m.startsWith("node:") || m === "better-sqlite3")).toEqual([]);
}

describe("typed peer API browser entry", () => {
  it("bundles the public pure API without Node file APIs", async () => {
    const bundle = await browserBundle(
      `import {
          openSinglePeer, admitSinglePeerTransfer, emptyDurablePeerState,
          encodeDurablePeerState, decodeDurablePeerState,
          planSignedLooseOrdinaryTransfer, OrdinaryJournalPeer
        } from "./src/index.ts";
        console.log(openSinglePeer, admitSinglePeerTransfer, emptyDurablePeerState,
          encodeDurablePeerState, decodeDurablePeerState, planSignedLooseOrdinaryTransfer,
          OrdinaryJournalPeer);`,
      ["node:http"], // Existing transport export has a separate browser stub.
    );
    expect(bundle.hosts).toEqual(["federation/http.ts"]);
    expect(bundle.modules.filter((m) => m.startsWith("node:"))).toEqual(["node:http"]);
    expect(bundle.text).toContain("openSinglePeer");
    expect(bundle.text).toContain("OrdinaryJournalPeer");
  });

  it("bundles the whole aggregate root for a browser, with HTTP its only host module (SPEC-19 PK-4)", async () => {
    const bundle = await browserBundle(`import * as all from "./src/index.ts"; console.log(all);`, [
      "node:http",
    ]);
    expect(bundle.hosts).toEqual(["federation/http.ts"]);
    expect(bundle.modules.filter((m) => m.startsWith("node:"))).toEqual(["node:http"]);
    expect(bundle.modules).not.toContain("better-sqlite3");
  });

  it("reads modules, not text: a property named node is no Node module", async () => {
    const bundle = await browserBundle(
      `const node = { hash: 1 }; const prefix = 2; console.log({ prefix, node: node.hash });`,
    );
    expect(bundle.text).toMatch(/node:/);
    expectNoHost(bundle);
  });

  it.each(entries)(
    "bundles the tier entry %s for a browser with no host module and no Node module (SPEC-19 PK-4)",
    async (entry) => {
      const bundle = await browserBundle(`import * as all from "${entry}"; console.log(all);`);
      expectNoHost(bundle);
    },
  );
});
