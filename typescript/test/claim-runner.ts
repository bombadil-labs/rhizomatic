// The claim-1 runner of vectors/alg2/claim.md, "Run the suite". Slice 1B.1 runs body rows only.
//
//     node test/claim-runner.ts <suite-path>
//
// Stdout: one JSON array of [id, actual] rows in file order. Stderr: diagnostics.
// Exit 0 on complete agreement, 1 on a mismatch, 2 on a malformed or unsupported suite or a
// host error. A malformed suite or a host error emits no rows.

import { readFileSync } from "node:fs";
import { decodeAssertion, encodeAssertion, type AssertionBody, type Target } from "../src/assertion.ts";

type Json = null | boolean | string | readonly Json[];

/** A suite fault, found before any operation runs. */
class SuiteError extends Error {}

const ID = /^[a-z][a-z0-9-]*$/;
const HEX = /^(?:[0-9a-f]{2})*$/;
const INTEGER = /^(?:0|-?[1-9][0-9]*)$/;
const OPERATIONS = new Set(["body", "sign", "verify", "file", "export", "receive"]);
const BODY_REFUSALS = new Set(["invalid-encoding", "unsupported", "invalid-body", "address-mismatch"]);

interface BodyCase {
  readonly id: string;
  readonly bytes: Uint8Array;
  readonly pin: Uint8Array | null;
  readonly expected: Json;
}

/** Reads and checks a complete suite independently of the system under test. */
function readSuite(raw: Uint8Array): BodyCase[] {
  let parsed: unknown;
  try {
    // Strict UTF-8. A byte order mark is kept, so JSON.parse refuses it.
    parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(raw));
  } catch (error) {
    throw new SuiteError(`the suite is not UTF-8 JSON: ${(error as Error).message}`);
  }
  const [tag, cases] = array(parsed, 2, "the suite");
  if (tag !== "claim-1") throw new SuiteError(`the suite tag is ${JSON.stringify(tag)}, not "claim-1"`);
  if (!Array.isArray(cases) || cases.length === 0) throw new SuiteError("the cases must be a nonempty array");
  const ids = new Set<string>();
  return cases.map((raw: unknown, at): BodyCase => {
    const [id, operation, inputs, expected] = array(raw, 4, `case ${at}`);
    if (typeof id !== "string" || !ID.test(id)) throw new SuiteError(`case ${at}: bad id ${JSON.stringify(id)}`);
    if (ids.has(id)) throw new SuiteError(`${id}: duplicate id`);
    ids.add(id);
    if (typeof operation !== "string" || !OPERATIONS.has(operation)) {
      throw new SuiteError(`${id}: unknown operation ${JSON.stringify(operation)}`);
    }
    if (operation !== "body") throw new SuiteError(`${id}: operation ${operation} is outside slice 1B.1`);
    const [bytes, pin] = array(inputs, 2, `${id} inputs`);
    return {
      id,
      bytes: hex(bytes, `${id} body bytes`),
      pin: pin === null ? null : hex(pin, `${id} pin`, 32),
      expected: bodyExpected(expected, id),
    };
  });
}

/** Runs one case on its inputs alone. */
function runCase(bytes: Uint8Array, pin: Uint8Array | null): { actual: Json; roundTrip: boolean } {
  const result = decodeAssertion(bytes, pin ?? undefined);
  if (!result.ok) return { actual: result.reason, roundTrip: true };
  const again = encodeAssertion(result.body);
  return {
    actual: ["ok", body(result.body), toHex(result.ref)],
    roundTrip: again.ok && Buffer.compare(again.bytes, bytes) === 0 && Buffer.compare(again.ref, result.ref) === 0,
  };
}

function body(value: AssertionBody): Json {
  const time = (t: bigint | null): Json => (t === null ? null : t.toString());
  return [
    toHex(value.author),
    time(value.authored),
    time(value.lower),
    time(value.upper),
    value.pointers.map(({ role, target, context }) => [role, targetJson(target), context]),
  ];
}

function targetJson(t: Target): Json {
  switch (t.kind) {
    case "bool":
      return ["bool", t.value];
    case "number":
      return ["number", t.numerator.toString(), t.denominator.toString()];
    case "text":
      return ["text", t.value];
    case "bytes":
      return ["bytes", t.media, toHex(t.contents)];
    case "time":
      return ["time", t.microseconds.toString()];
    case "entity":
      return ["entity", toHex(t.name)];
    case "ref":
      return ["ref", toHex(t.address)];
    case "key":
      return ["key", toHex(t.key)];
    case "external":
      return ["external", t.scheme, t.locator, t.version];
    case "occurrence":
      return ["occurrence", toHex(t.address), t.position.toString()];
  }
}

// ---------------------------------------------------------------------------------------------
// Shape of an expected body result

function bodyExpected(value: unknown, id: string): Json {
  if (typeof value === "string") {
    if (!BODY_REFUSALS.has(value)) throw new SuiteError(`${id}: unknown result ${JSON.stringify(value)}`);
    return value;
  }
  const where = `${id} expected`;
  const [ok, fields, ref] = array(value, 3, where);
  if (ok !== "ok") throw new SuiteError(`${id}: unknown result ${JSON.stringify(value)}`);
  hex(ref, `${where} ref`, 32);
  const [key, authored, lower, upper, pointers] = array(fields, 5, `${where} body`);
  hex(key, `${where} key`, 32);
  for (const t of [authored, lower, upper]) if (t !== null) integer(t, `${where} time`);
  if (!Array.isArray(pointers)) throw new SuiteError(`${where}: pointers must be an array`);
  for (const pointer of pointers) {
    const [role, target, context] = array(pointer, 3, `${where} pointer`);
    text(role, `${where} role`);
    if (context !== null) text(context, `${where} context`);
    targetShape(target, `${where} target`);
  }
  return value as Json;
}

function targetShape(value: unknown, where: string): void {
  if (!Array.isArray(value) || value.length === 0) throw new SuiteError(`${where}: expected a target`);
  const [kind, ...rest] = value as unknown[];
  const shapes: Record<string, readonly ((v: unknown, w: string) => void)[]> = {
    bool: [(v, w) => void (typeof v === "boolean" || fail(w))],
    number: [integer, integer],
    text: [text],
    bytes: [text, (v, w) => void hex(v, w)],
    time: [integer],
    entity: [(v, w) => void hex(v, w)],
    ref: [(v, w) => void hex(v, w, 32)],
    key: [(v, w) => void hex(v, w, 32)],
    external: [text, text, text],
    occurrence: [(v, w) => void hex(v, w, 32), integer],
  };
  const shape = typeof kind === "string" && Object.hasOwn(shapes, kind) ? shapes[kind]! : undefined;
  if (shape === undefined || shape.length !== rest.length) {
    throw new SuiteError(`${where}: unknown target ${JSON.stringify(value)}`);
  }
  shape.forEach((check, i) => check(rest[i], `${where} ${kind}`));
}

function array(value: unknown, length: number, where: string): unknown[] {
  if (!Array.isArray(value) || value.length !== length) {
    throw new SuiteError(`${where}: expected an array of ${length}`);
  }
  return value;
}

function hex(value: unknown, where: string, octets?: number): Uint8Array {
  if (typeof value !== "string" || !HEX.test(value) || (octets !== undefined && value.length !== 2 * octets)) {
    throw new SuiteError(`${where}: invalid hex ${JSON.stringify(value)}`);
  }
  return new Uint8Array(Buffer.from(value, "hex"));
}

function text(value: unknown, where: string): void {
  if (typeof value !== "string" || !value.isWellFormed()) fail(where);
}

function integer(value: unknown, where: string): void {
  if (typeof value !== "string" || !INTEGER.test(value)) fail(where);
}

function fail(where: string): never {
  throw new SuiteError(`${where}: wrong type`);
}

function toHex(bytes: Uint8Array): string {
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length).toString("hex");
}

// ---------------------------------------------------------------------------------------------

function main(argv: readonly string[]): number {
  if (argv.length !== 1) {
    process.stderr.write("usage: node test/claim-runner.ts <suite-path>\n");
    return 2;
  }
  let cases: BodyCase[];
  try {
    cases = readSuite(readFileSync(argv[0]!));
  } catch (error) {
    process.stderr.write(`refused suite: ${(error as Error).message}\n`);
    return 2;
  }
  const rows: Json[] = [];
  const mismatched: string[] = [];
  for (const { id, bytes, pin, expected } of cases) {
    try {
      const { actual, roundTrip } = runCase(bytes, pin);
      rows.push([id, actual]);
      if (!roundTrip) process.stderr.write(`round trip failed: ${id}\n`);
      if (!roundTrip || JSON.stringify(actual) !== JSON.stringify(expected)) mismatched.push(id);
    } catch (error) {
      process.stderr.write(`host error in ${id}: ${(error as Error).message}\n`);
      return 2;
    }
  }
  process.stdout.write(`${JSON.stringify(rows)}\n`);
  if (mismatched.length > 0) {
    process.stderr.write(`mismatch: ${mismatched.join(" ")}\n`);
    return 1;
  }
  return 0;
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2));
