// The exported names of source modules (SPEC-19 PK-10): the runtime names are the keys of the
// loaded module, and the type names are the other names that the TypeScript checker sees.
// `tsx tools/package-surface.ts` prints the three surfaces of the aggregate.

import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const pkg = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export type Surface = { values: string[]; types: string[] };

/** The aggregate's entry points, by subpath, as source files of this package. */
export const AGGREGATE_ENTRIES = {
  ".": "src/index.ts",
  "./node": "src/node.ts",
  "./store/sqlite": "src/store-sqlite.ts",
} as const;

/** The runtime and type names of each module, by its path from the package directory. */
export async function surfacesOf(files: readonly string[]): Promise<Record<string, Surface>> {
  const paths = files.map((f) => resolve(pkg, f));
  const program = ts.createProgram(paths, {
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    target: ts.ScriptTarget.ES2022,
    strict: true,
    skipLibCheck: true,
    noEmit: true,
    types: ["node"],
  });
  const checker = program.getTypeChecker();
  const out: Record<string, Surface> = {};
  for (const [index, path] of paths.entries()) {
    const source = program.getSourceFile(path);
    const symbol = source && checker.getSymbolAtLocation(source);
    if (!symbol) throw new Error(`no module symbol for ${files[index]}`);
    const names = checker.getExportsOfModule(symbol).map((s) => s.name);
    const runtime = Object.keys((await import(pathToFileURL(path).href)) as object);
    const missing = runtime.filter((n) => !names.includes(n));
    if (missing.length > 0)
      throw new Error(
        `${files[index]}: runtime names the checker does not see: ${missing.join(", ")}`,
      );
    out[files[index]!] = {
      values: [...runtime].sort(),
      types: names.filter((n) => !runtime.includes(n)).sort(),
    };
  }
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = process.argv.slice(2);
  console.log(JSON.stringify(await surfacesOf(files), null, 2));
}
