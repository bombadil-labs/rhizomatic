// The release command: one exact version for @bombadil/rhizomatic and its tier packages, then the
// release tag. CI publishes the packages when the tag arrives (.github/workflows/release.yml).
// The logic lives in tools/release-set.mjs at the repository root, where its tests run.
//
// Usage: npm run release -- --version 0.12.0-next.0 [--dry-run] [--no-git] [--skip-gates] [--stable]

import { releaseCommand } from "../../../tools/release-set.mjs";

process.exit(releaseCommand(process.argv.slice(2)));
