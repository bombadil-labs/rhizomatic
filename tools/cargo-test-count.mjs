// SPEC-19 D-12: a `cargo test` call that selects tests by a filter names its package and requires
// a count. In a workspace, a filter on the wrong package matches no test, and cargo exits 0.
// The package comes from the Rust source map: the facade holds the test programs `witness` and
// `private_source`, and a unit test is in the package of its module.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { rustSource } from './package-boundary-scan.mjs';

export const rustTestProgramPackage = rustSource.facadePackage;
export const rustUnitTestPackage = (module) => rustSource.packageOf(module);

// Each test that started and was not ignored or failed. With `--nocapture`, the output of a test
// can fall between the name and its result, so the start of the line is what counts.
export function startedTests(log) {
  return [...log.matchAll(/^test (\S+) \.\.\. (.*)$/gm)]
    .filter((m) => !/^(ignored|FAILED)\b/.test(m[2]))
    .map((m) => m[1]);
}
export function passedCount(log) {
  return [...log.matchAll(/^test result: ok\. (\d+) passed;/gm)].reduce((sum, m) => sum + Number(m[1]), 0);
}
// `each: "one"`: each filter is the full path of one test, run with `--exact`, so exactly one
// started test has that name. `each: "some"`: each filter names a module, so at least one started
// test contains it. In both, the passes that the
// run reports equal the started tests, and every started test matches a filter.
export function requireNamedPasses(log, filters, { each = "one", label = "cargo test" } = {}) {
  if (!Array.isArray(filters) || filters.length === 0 || filters.some((f) => typeof f !== "string" || !f))
    throw new Error(`${label}: the count needs the name of each filter; it has none`);
  const started = startedTests(log);
  for (const filter of filters) {
    const matched = started.filter((name) => (each === "one" ? name === filter : name.includes(filter)));
    if (matched.length === 0)
      throw new Error(`${label}: the filter ${filter} matched no test. In a workspace, a filter on the wrong package passes with zero tests; name the package with -p`);
    if (each === "one" && matched.length !== 1)
      throw new Error(`${label}: the filter ${filter} matched ${matched.length} tests (${matched.join(", ")}); it must name one`);
  }
  const stray = started.filter((name) => !filters.some((f) => (each === "one" ? name === f : name.includes(f))));
  if (stray.length) throw new Error(`${label}: tests that no filter names ran: ${stray.join(", ")}`);
  const passed = passedCount(log);
  const expected = each === "one" ? filters.length : started.length;
  if (passed !== expected || started.length !== expected)
    throw new Error(`${label}: the run reports ${passed} passed and ${started.length} started tests; the filters require exactly ${expected}`);
  return started;
}

// A shell step pipes the output of cargo test into this file:
//   cargo test ... 2>&1 | node tools/cargo-test-count.mjs --exact <test path>...
//   cargo test ... 2>&1 | node tools/cargo-test-count.mjs --some <module filter>... --passes <n>
// It exits 1 unless the output has the named passes, and with --passes, exactly n passes.
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(2);
  const at = args.indexOf("--passes");
  const passes = at === -1 ? undefined : Number(args[at + 1]);
  const filters = args.filter((a, i) => !a.startsWith("--") && i !== at + 1);
  const each = args.includes("--some") ? "some" : "one";
  const log = readFileSync(0, "utf8");
  try {
    if (!args.includes("--some") && !args.includes("--exact")) throw new Error("name --exact or --some");
    const started = requireNamedPasses(log, filters, { each, label: "cargo test" });
    if (passes !== undefined && passedCount(log) !== passes)
      throw new Error(`cargo test: the run reports ${passedCount(log)} passed; ${passes} must pass`);
    console.log(`cargo test count: ${started.length} named passes for ${filters.join(", ")}`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
