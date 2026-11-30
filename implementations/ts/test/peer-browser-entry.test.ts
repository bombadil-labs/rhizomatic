import { build } from "esbuild";
import { describe, expect, it } from "vitest";

describe("typed peer API browser entry", () => {
  it("bundles the public pure API without Node file APIs", async () => {
    const result = await build({
      stdin: {
        contents: `import {
          openSinglePeer, admitSinglePeerTransfer, emptyDurablePeerState,
          encodeDurablePeerState, decodeDurablePeerState,
          planSignedLooseOrdinaryTransfer, OrdinaryJournalPeer
        } from "./src/index.ts";
        console.log(openSinglePeer, admitSinglePeerTransfer, emptyDurablePeerState,
          encodeDurablePeerState, decodeDurablePeerState, planSignedLooseOrdinaryTransfer,
          OrdinaryJournalPeer);`,
        resolveDir: process.cwd(),
        sourcefile: "peer-browser-entry.ts",
      },
      bundle: true,
      platform: "browser",
      format: "esm",
      write: false,
      external: ["node:http"], // Existing transport export has a separate browser stub.
    });
    const javascript = result.outputFiles[0]!.text;
    expect(javascript).not.toMatch(/node:(?:fs|crypto|path)/);
    expect(javascript).toContain("openSinglePeer");
    expect(javascript).toContain("OrdinaryJournalPeer");
  });

  it("bundles the whole aggregate root for a browser, with node:http its only Node module (SPEC-19 PK-4)", async () => {
    const result = await build({
      stdin: {
        contents: `import * as all from "./src/index.ts"; console.log(all);`,
        resolveDir: process.cwd(),
        sourcefile: "aggregate-browser-entry.ts",
      },
      bundle: true,
      platform: "browser",
      format: "esm",
      write: false,
      external: ["node:http"],
    });
    const javascript = result.outputFiles[0]!.text;
    expect([...new Set(javascript.match(/node:[a-z_/]+/g))]).toEqual(["node:http"]);
    expect(javascript).toContain("servePeer");
  });

  it.each(["algebra", "store", "store-driver", "peer", "command"])(
    "bundles the tier entry %s for a browser with no Node module (SPEC-19 PK-4)",
    async (entry) => {
      const result = await build({
        stdin: {
          contents: `import * as all from "./src/packages/${entry}.ts"; console.log(all);`,
          resolveDir: process.cwd(),
          sourcefile: `${entry}-browser-entry.ts`,
        },
        bundle: true,
        platform: "browser",
        format: "esm",
        write: false,
      });
      expect(result.outputFiles[0]!.text).not.toMatch(/node:/);
    },
  );
});
