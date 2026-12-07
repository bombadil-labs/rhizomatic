// Issue #208: CI builds and checks only the modules that formal/Rhizomatic.lean reaches. A file
// under formal/Rhizomatic/ that no import reaches is never built, so its proofs are never checked.
// This check refuses such a file. It reads the import header of formal/Rhizomatic.lean, follows
// each `Rhizomatic.*` import to its file, and requires every .lean file under formal/Rhizomatic/,
// at any depth, to be reached. It also refuses an import with no file and a header line that it
// cannot read.
//   node tools/check-lean-imports.mjs [formal directory]
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const formalDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..", "formal");
const ROOT_MODULE = "Rhizomatic";

const slash = (path) => path.split(sep).join("/");

// The file of a module: Rhizomatic.Foo.Bar is Rhizomatic/Foo/Bar.lean.
export const fileOf = (module) => `${module.split(".").join("/")}.lean`;

// Every .lean file under formal/Rhizomatic/, at any depth, as a path relative to formal/.
export function leanFiles(formal) {
  const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory()
        ? walk(join(dir, e.name))
        : e.name.endsWith(".lean")
          ? [slash(relative(formal, join(dir, e.name)))]
          : [],
    );
  const dir = join(formal, ROOT_MODULE);
  return existsSync(dir) ? walk(dir).sort() : [];
}

// The modules that a file's header imports. The header holds blank lines, comments, `module`,
// `prelude` and import lines. It ends at the first other line. An import line may carry the
// modifiers `public`, `private`, `meta` and `all`. A line that starts an import in another form
// is refused.
export function importsOf(text, label = "a file") {
  const imports = [];
  let inComment = false;
  for (const [index, raw] of text.split("\n").entries()) {
    const line = raw.trim();
    if (inComment) {
      if (line.includes("-/")) inComment = false;
      continue;
    }
    if (line === "" || line.startsWith("--") || line === "module" || line === "prelude") continue;
    if (line.startsWith("/-") && !line.startsWith("/-!")) {
      if (!line.includes("-/", 2)) inComment = true;
      continue;
    }
    const m = line.match(/^(?:(?:public|private|meta)\s+)*import\s+(?:all\s+)?([A-Za-z_][\w.]*)\s*(?:--.*)?$/);
    if (m) {
      imports.push(m[1]);
      continue;
    }
    if (/^(?:(?:public|private|meta)\s+)*import\b/.test(line)) throw new Error(`${label}:${index + 1}: cannot read the import line: ${line}`);
    break;
  }
  return imports;
}

// Follows the imports from formal/Rhizomatic.lean. Returns the reached files and the files under
// formal/Rhizomatic/. Throws with every problem that it finds.
export function checkLeanImports(formal = formalDirectory) {
  const problems = [];
  const reached = new Set();
  const queue = [ROOT_MODULE];
  while (queue.length) {
    const module = queue.shift();
    const file = fileOf(module);
    if (reached.has(file)) continue;
    const path = join(formal, file);
    if (!existsSync(path)) {
      problems.push(`the import ${module} has no file ${file}`);
      continue;
    }
    reached.add(file);
    for (const next of importsOf(readFileSync(path, "utf8"), file))
      if (next === ROOT_MODULE || next.startsWith(`${ROOT_MODULE}.`)) queue.push(next);
  }
  const files = leanFiles(formal);
  for (const file of files)
    if (!reached.has(file))
      problems.push(`${file} is not imported by ${fileOf(ROOT_MODULE)}, directly or through an imported module, so CI never builds it`);
  if (problems.length) throw new Error(problems.join("\n"));
  return { files, reached: [...reached].sort() };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const formal = process.argv[2] ? resolve(process.argv[2]) : formalDirectory;
    const { files } = checkLeanImports(formal);
    console.log(`lean imports: ${fileOf(ROOT_MODULE)} reaches all ${files.length} files under ${ROOT_MODULE}/`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
