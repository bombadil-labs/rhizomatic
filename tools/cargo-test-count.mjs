// SPEC-19 D-12: a `cargo test` call that selects tests by a filter names its package and requires
// a count. In a workspace, a filter on the wrong package matches no test, and cargo exits 0.
// The package comes from the Rust source map: the facade holds the test programs `witness` and
// `private_source`, and a unit test is in the package of its module.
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
// `each`: each filter names one test, so exactly one started test contains it. `some`: each
// filter names a module, so at least one started test contains it. In both, the passes that the
// run reports equal the started tests, and every started test matches a filter.
export function requireNamedPasses(log, filters, { each = "one", label = "cargo test" } = {}) {
  const started = startedTests(log);
  for (const filter of filters) {
    const matched = started.filter((name) => name.includes(filter));
    if (matched.length === 0)
      throw new Error(`${label}: the filter ${filter} matched no test. In a workspace, a filter on the wrong package passes with zero tests; name the package with -p`);
    if (each === "one" && matched.length !== 1)
      throw new Error(`${label}: the filter ${filter} matched ${matched.length} tests (${matched.join(", ")}); it must name one`);
  }
  const stray = started.filter((name) => !filters.some((f) => name.includes(f)));
  if (stray.length) throw new Error(`${label}: tests that no filter names ran: ${stray.join(", ")}`);
  const passed = passedCount(log);
  const expected = each === "one" ? filters.length : started.length;
  if (passed !== expected || started.length !== expected)
    throw new Error(`${label}: the run reports ${passed} passed and ${started.length} started tests; the filters require exactly ${expected}`);
  return started;
}
