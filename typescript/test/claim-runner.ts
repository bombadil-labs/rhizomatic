// The claim-1 runner of vectors/alg2/claim.md, "Run the suite": all six operations, in any order.
//
//     node test/claim-runner.ts <suite-path>
//
// Stdout: one JSON array of [id, actual] rows in file order. Stderr: diagnostics.
// Exit 0 on complete agreement, 1 on a mismatch, 2 on a malformed suite, a violated precondition
// (a sign or export input without an acceptable body, a receive input with a refused delivery),
// an unimplemented member check, or a host error. Those exit-2 cases emit no rows. An ordinary
// member refusal in a file row is data.

import { readFileSync } from "node:fs";
import { decodeAssertion, encodeAssertion, type AssertionBody, type Target } from "../src/assertion.ts";
import { encodeFile, exportClaim, inspectFile, receiveClaim } from "../src/file.ts";
import { signAssertion, verifyProof, type SignMode } from "../src/proof.ts";

type Json = null | boolean | string | readonly Json[];

/** A suite fault, found before any operation runs. */
class SuiteError extends Error {}

const ID = /^[a-z][a-z0-9-]*$/;
const HEX = /^(?:[0-9a-f]{2})*$/;
const INTEGER = /^(?:0|-?[1-9][0-9]*)$/;
const OPERATIONS = new Set(["body", "sign", "verify", "file", "export", "receive"]);
const BODY_REFUSALS = new Set(["invalid-encoding", "unsupported", "invalid-body", "address-mismatch"]);
const VERIFY_REFUSALS = new Set([...BODY_REFUSALS, "invalid-proof"]);
const MODES = new Set(["author", "co-sign"]);
const FILE_REFUSALS = new Set(["invalid-encoding", "unsupported", "invalid-file", "address-mismatch"]);
const MEMBER_RESULTS = new Set(["body", "proof", "invalid-encoding", "unsupported", "invalid-body", "invalid-proof"]);
/** The published RFC 8032 §7.1 test seeds (tests 1 and 2). Test identities only. */
const FIXTURES: Readonly<Record<string, string>> = {
  K: "9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60",
  J: "4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb",
};

type Case = { readonly id: string; readonly expected: Json } & (
  | { readonly operation: "body"; readonly bytes: Uint8Array; readonly pin: Uint8Array | null }
  | { readonly operation: "sign"; readonly bytes: Uint8Array; readonly mode: SignMode; readonly fixture: string }
  | { readonly operation: "verify"; readonly bytes: Uint8Array; readonly proof: Uint8Array }
  | { readonly operation: "file"; readonly bytes: Uint8Array; readonly pin: Uint8Array | null }
  | { readonly operation: "export"; readonly bytes: Uint8Array; readonly proofs: readonly Uint8Array[] }
  | { readonly operation: "receive"; readonly files: readonly Uint8Array[]; readonly ref: Uint8Array }
);

/** A violated input precondition: the run fails with no rows. */
class PreconditionError extends Error {}

/** Reads and checks a complete suite independently of the system under test. */
function readSuite(raw: Uint8Array): Case[] {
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
  return cases.map((raw: unknown, at): Case => {
    const [id, operation, inputs, expected] = array(raw, 4, `case ${at}`);
    if (typeof id !== "string" || !ID.test(id)) throw new SuiteError(`case ${at}: bad id ${JSON.stringify(id)}`);
    if (ids.has(id)) throw new SuiteError(`${id}: duplicate id`);
    ids.add(id);
    if (typeof operation !== "string" || !OPERATIONS.has(operation)) {
      throw new SuiteError(`${id}: unknown operation ${JSON.stringify(operation)}`);
    }
    switch (operation) {
      case "body": {
        const [bytes, pin] = array(inputs, 2, `${id} inputs`);
        return {
          id,
          operation,
          bytes: hex(bytes, `${id} body bytes`),
          pin: pin === null ? null : hex(pin, `${id} pin`, 32),
          expected: bodyExpected(expected, id),
        };
      }
      case "sign": {
        const [bytes, mode, fixture] = array(inputs, 3, `${id} inputs`);
        if (typeof mode !== "string" || !MODES.has(mode)) {
          throw new SuiteError(`${id}: unknown mode ${JSON.stringify(mode)}`);
        }
        if (typeof fixture !== "string" || !Object.hasOwn(FIXTURES, fixture)) {
          throw new SuiteError(`${id}: unknown fixture ${JSON.stringify(fixture)}`);
        }
        return {
          id,
          operation,
          bytes: hex(bytes, `${id} body bytes`),
          mode: mode as SignMode,
          fixture,
          expected: signExpected(expected, id),
        };
      }
      case "verify": {
        const [bytes, proof] = array(inputs, 2, `${id} inputs`);
        return {
          id,
          operation,
          bytes: hex(bytes, `${id} body bytes`),
          proof: hex(proof, `${id} proof bytes`),
          expected: verifyExpected(expected, id),
        };
      }
      case "file": {
        const [bytes, pin] = array(inputs, 2, `${id} inputs`);
        return {
          id,
          operation,
          bytes: hex(bytes, `${id} file bytes`),
          pin: pin === null ? null : hex(pin, `${id} pin`, 32),
          expected: fileExpected(expected, id),
        };
      }
      case "export": {
        const [bytes, proofs] = array(inputs, 2, `${id} inputs`);
        return {
          id,
          operation,
          bytes: hex(bytes, `${id} body bytes`),
          proofs: list(proofs, `${id} proofs`).map((proof, i) => hex(proof, `${id} proof ${i}`)),
          expected: exportExpected(expected, id),
        };
      }
      default: {
        const [files, ref] = array(inputs, 2, `${id} inputs`);
        return {
          id,
          operation: "receive",
          files: list(files, `${id} files`).map((file, i) => hex(file, `${id} file ${i}`)),
          ref: hex(ref, `${id} ref`, 32),
          expected: receiveExpected(expected, id),
        };
      }
    }
  });
}

/**
 * Runs one case on its inputs alone. `checked` is false when a check beyond the row fails: a body
 * success that does not re-encode, a verification success that does not retain the input proof,
 * or an accepted file that does not re-encode from all its members, refused ones included.
 */
function runCase(c: Case): { actual: Json; checked: boolean } {
  switch (c.operation) {
    case "body": {
      const result = decodeAssertion(c.bytes, c.pin ?? undefined);
      if (!result.ok) return { actual: result.reason, checked: true };
      const again = encodeAssertion(result.body);
      return {
        actual: ["ok", body(result.body), toHex(result.ref)],
        checked: again.ok && Buffer.compare(again.bytes, c.bytes) === 0 && Buffer.compare(again.ref, result.ref) === 0,
      };
    }
    case "sign": {
      const result = signAssertion(c.bytes, c.mode, new Uint8Array(Buffer.from(FIXTURES[c.fixture]!, "hex")));
      if (result.ok) return { actual: ["ok", toHex(result.message), toHex(result.proof)], checked: true };
      if (result.reason !== "author-mismatch") {
        throw new PreconditionError(`${c.id}: the sign input body is refused (${result.reason})`);
      }
      return { actual: result.reason, checked: true };
    }
    case "verify": {
      const result = verifyProof(c.bytes, c.proof);
      if (!result.ok) return { actual: result.reason, checked: true };
      return {
        actual: ["ok", toHex(result.ref), toHex(result.signer), result.supportsAuthor],
        checked: Buffer.compare(result.proof, c.proof) === 0,
      };
    }
    case "file": {
      const result = inspectFile(c.bytes, c.pin ?? undefined);
      if (!result.ok) return { actual: result.reason, checked: true };
      const members = result.members.map(({ bytes }) => bytes);
      const outcomes = result.members.map(({ outcome }) =>
        outcome.kind === "refused" ? outcome.reason : outcome.kind,
      );
      return { actual: ["ok", outcomes], checked: Buffer.compare(encodeFile(members).bytes, c.bytes) === 0 };
    }
    case "export": {
      const result = exportClaim(c.bytes, c.proofs);
      if (result.ok) return { actual: ["ok", toHex(result.bytes)], checked: true };
      if (result.reason !== "unavailable") {
        throw new PreconditionError(`${c.id}: the export input body is refused (${result.reason})`);
      }
      return { actual: result.reason, checked: true };
    }
    case "receive": {
      const result = receiveClaim(c.files, c.ref);
      if (!result.ok) {
        const member = result.member === null ? "" : ` member ${result.member}`;
        const at = result.file === null ? "" : ` at file ${result.file}${member}`;
        throw new PreconditionError(`${c.id}: a receive input is refused (${result.reason}${at})`);
      }
      return {
        actual: ["ok", result.verified.map(toHex), result.signers.map(toHex), result.author],
        checked: true,
      };
    }
  }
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

function signExpected(value: unknown, id: string): Json {
  if (value === "author-mismatch") return value;
  if (typeof value === "string") throw new SuiteError(`${id}: unknown result ${JSON.stringify(value)}`);
  const [ok, message, proof] = array(value, 3, `${id} expected`);
  if (ok !== "ok") throw new SuiteError(`${id}: unknown result ${JSON.stringify(value)}`);
  hex(message, `${id} expected message`);
  hex(proof, `${id} expected proof`);
  return value as Json;
}

function verifyExpected(value: unknown, id: string): Json {
  if (typeof value === "string") {
    if (!VERIFY_REFUSALS.has(value)) throw new SuiteError(`${id}: unknown result ${JSON.stringify(value)}`);
    return value;
  }
  const [ok, ref, signer, flag] = array(value, 4, `${id} expected`);
  if (ok !== "ok") throw new SuiteError(`${id}: unknown result ${JSON.stringify(value)}`);
  hex(ref, `${id} expected ref`, 32);
  hex(signer, `${id} expected signer`, 32);
  if (typeof flag !== "boolean") fail(`${id} expected authorship flag`);
  return value as Json;
}

function fileExpected(value: unknown, id: string): Json {
  if (typeof value === "string") {
    if (!FILE_REFUSALS.has(value)) throw new SuiteError(`${id}: unknown result ${JSON.stringify(value)}`);
    return value;
  }
  const [ok, members] = array(value, 2, `${id} expected`);
  if (ok !== "ok") throw new SuiteError(`${id}: unknown result ${JSON.stringify(value)}`);
  for (const member of list(members, `${id} expected members`)) {
    if (typeof member !== "string" || !MEMBER_RESULTS.has(member)) {
      throw new SuiteError(`${id}: unknown member result ${JSON.stringify(member)}`);
    }
  }
  return value as Json;
}

function exportExpected(value: unknown, id: string): Json {
  if (value === "unavailable") return value;
  if (typeof value === "string") throw new SuiteError(`${id}: unknown result ${JSON.stringify(value)}`);
  const [ok, file] = array(value, 2, `${id} expected`);
  if (ok !== "ok") throw new SuiteError(`${id}: unknown result ${JSON.stringify(value)}`);
  hex(file, `${id} expected file`);
  return value as Json;
}

function receiveExpected(value: unknown, id: string): Json {
  if (typeof value === "string") throw new SuiteError(`${id}: unknown result ${JSON.stringify(value)}`);
  const [ok, proofs, signers, author] = array(value, 4, `${id} expected`);
  if (ok !== "ok") throw new SuiteError(`${id}: unknown result ${JSON.stringify(value)}`);
  list(proofs, `${id} expected proofs`).forEach((proof, i) => hex(proof, `${id} expected proof ${i}`));
  list(signers, `${id} expected signers`).forEach((key, i) => hex(key, `${id} expected signer ${i}`, 32));
  if (author !== null && typeof author !== "boolean") fail(`${id} expected author`);
  return value as Json;
}

function list(value: unknown, where: string): unknown[] {
  if (!Array.isArray(value)) throw new SuiteError(`${where}: expected an array`);
  return value;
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

const CHECK_NAMES: Readonly<Record<Case["operation"], string>> = {
  body: "round trip",
  sign: "sign",
  verify: "proof identity",
  file: "file re-encoding",
  export: "export",
  receive: "receive",
};

function main(argv: readonly string[]): number {
  if (argv.length !== 1) {
    process.stderr.write("usage: node test/claim-runner.ts <suite-path>\n");
    return 2;
  }
  let cases: Case[];
  try {
    cases = readSuite(readFileSync(argv[0]!));
  } catch (error) {
    process.stderr.write(`refused suite: ${(error as Error).message}\n`);
    return 2;
  }
  const rows: Json[] = [];
  const mismatched: string[] = [];
  for (const c of cases) {
    try {
      const { actual, checked } = runCase(c);
      rows.push([c.id, actual]);
      if (!checked) process.stderr.write(`${CHECK_NAMES[c.operation]} failed: ${c.id}\n`);
      if (!checked || JSON.stringify(actual) !== JSON.stringify(c.expected)) mismatched.push(c.id);
    } catch (error) {
      const kind = error instanceof PreconditionError ? "refused suite" : `host error in ${c.id}`;
      process.stderr.write(`${kind}: ${(error as Error).message}\n`);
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

process.exitCode = main(process.argv.slice(2));
