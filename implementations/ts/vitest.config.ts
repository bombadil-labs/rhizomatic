import { defineConfig } from "vitest/config";

// SPEC-19 C-4: the gates resolve each workspace package to its source through the
// `rhizomatic-source` export condition, in the client and in the server (SSR) transform. The
// workspace packages stay in the transform pipeline, so no test reads a package's dist.
export default defineConfig({
  resolve: { conditions: ["rhizomatic-source"] },
  ssr: { resolve: { conditions: ["rhizomatic-source"] } },
  test: { server: { deps: { inline: [/^rhizomatic-/] } } },
});
