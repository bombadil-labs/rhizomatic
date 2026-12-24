// Shared test helpers for the local SQLite store and column adapter.

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  decodeAssertion, encodeAssertion, GENERATION, PROFILE, signAssertion,
  type AssertionBody, type Pointer, type Target,
} from "../../src/assertion.ts";
import { inspectRequest, responseType, type Request } from "../../src/coverage.ts";
import { encodeValue, inspectValue, makeValue, type Value, type ValueInput, type ValueType } from "../../src/value.ts";
import { ed25519Signer } from "../../src/internal/ed25519.ts";
import { checkProof } from "../../src/internal/proof.ts";
import { admits, sameTarget, windowOf } from "../../src/internal/response.ts";
import { equal } from "../../src/internal/restricted.ts";

export interface BuiltBody {
  readonly bytes: Uint8Array;
  readonly ref: Uint8Array;
  readonly body: AssertionBody;
}

export function withTempDir<T>(fn: (dir: string) => T, prefix = "rhiz-store-test-"): T {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

export function makeKey() {
  const seed = new Uint8Array(randomBytes(32));
  const signer = ed25519Signer(seed);
  return { seed, key: signer.key, sign: signer.sign };
}

export function makeBody(opts: {
  author: Uint8Array; authored?: bigint | null; lower?: bigint | null; upper?: bigint | null; pointers: readonly Pointer[];
}): BuiltBody {
  const res = encodeAssertion({
    generation: GENERATION, profile: PROFILE, author: opts.author,
    authored: opts.authored ?? null, lower: opts.lower ?? null, upper: opts.upper ?? null, pointers: opts.pointers,
  });
  assert.ok(res.ok, "fixture body");
  const dec = decodeAssertion(res.bytes);
  assert.ok(dec.ok);
  return { bytes: res.bytes, ref: res.ref, body: dec.body };
}

export function sign(bodyBytes: Uint8Array, mode: "author" | "co-sign", seed: Uint8Array): Uint8Array {
  const res = signAssertion(bodyBytes, mode, seed);
  assert.ok(res.ok, "fixture proof");
  return res.proof;
}

export function val(type: ValueType, input: ValueInput): Value {
  const r = makeValue(type, input);
  assert.ok(r.ok, "fixture value");
  return r.value;
}

const optT = (t: bigint | null): ValueInput => t === null ? { kind: "none" } : { kind: "some", value: { kind: "time", microseconds: t } };
const optS = (s: string | null): ValueInput => s === null ? { kind: "none" } : { kind: "some", value: { kind: "text", value: s } };
const hdr = (ref: Uint8Array, b: AssertionBody): ValueInput => [
  ["author", { kind: "key", key: b.author }], ["authored", optT(b.authored)],
  ["generation", { kind: "number", numerator: 2n, denominator: 1n }], ["lower", optT(b.lower)],
  ["profile", { kind: "text", value: PROFILE }], ["ref", { kind: "ref", address: ref }], ["upper", optT(b.upper)],
];
const ptr = (ref: Uint8Array, pos: number, b: AssertionBody): ValueInput => {
  const p = b.pointers[pos]!;
  return [
    ["context", optS(p.context)], ["position", { kind: "number", numerator: BigInt(pos), denominator: 1n }],
    ["ref", { kind: "ref", address: ref }], ["role", { kind: "text", value: p.role }], ["target", p.target],
  ];
};

/** Independent in-memory reference builder producing canonical response bytes, digest and supporting bodies. */
export function referenceAnswer(
  q: Request,
  bodies: readonly BuiltBody[],
  proofs: readonly Uint8Array[],
): { readonly rows: Uint8Array; readonly digest: Uint8Array; readonly bodies: Uint8Array[] } {
  const fields = inspectRequest(q);
  const w = windowOf(fields.cutoffs, fields.at);
  const keyInput = inspectValue(fields.key).value;
  const kf = keyInput as readonly (readonly [string, ValueInput])[];
  const get = (name: string) => kf.find(([k]) => k === name)?.[1];
  const rows: ValueInput[] = [];
  const used = new Map<string, Uint8Array>();
  const keep = (b: BuiltBody) => used.set(Buffer.from(b.ref).toString("hex"), b.bytes);
  const admitted = bodies.filter((b) => admits(w, b.body));

  switch (fields.index) {
    case "body": {
      const want = (get("ref") as { address: Uint8Array }).address;
      for (const b of admitted) if (equal(b.ref, want)) { rows.push([["key", keyInput], ["value", hdr(b.ref, b.body)]]); keep(b); }
      break;
    }
    case "pointers": {
      const want = (get("ref") as { address: Uint8Array }).address;
      for (const b of admitted) if (equal(b.ref, want)) {
        for (let i = 0; i < b.body.pointers.length; i += 1) rows.push([["key", keyInput], ["value", ptr(b.ref, i, b.body)]]);
        keep(b);
      }
      break;
    }
    case "author": {
      const want = (get("author") as { key: Uint8Array }).key;
      for (const b of admitted) if (equal(b.body.author, want)) { rows.push([["key", keyInput], ["value", hdr(b.ref, b.body)]]); keep(b); }
      break;
    }
    case "incoming": {
      const target = get("target") as Target;
      const role = get("role") as { value: string } | undefined;
      const ctx = get("context") as { kind: "none" } | { kind: "some"; value: { value: string } } | undefined;
      for (const b of admitted) {
        for (let i = 0; i < b.body.pointers.length; i += 1) {
          const p = b.body.pointers[i]!;
          if (!sameTarget(p.target, target)) continue;
          if (role !== undefined && p.role !== role.value) continue;
          if (ctx !== undefined && p.context !== (ctx.kind === "none" ? null : ctx.value.value)) continue;
          rows.push([["key", keyInput], ["value", ptr(b.ref, i, b.body)]]);
          keep(b);
        }
      }
      break;
    }
    case "location": {
      const scheme = (get("scheme") as { value: string }).value;
      const locator = (get("locator") as { value: string }).value;
      for (const b of admitted) {
        for (let i = 0; i < b.body.pointers.length; i += 1) {
          const p = b.body.pointers[i]!;
          if (p.target.kind === "external" && p.target.scheme === scheme && p.target.locator === locator) {
            rows.push([["key", keyInput], ["value", ptr(b.ref, i, b.body)]]);
            keep(b);
          }
        }
      }
      break;
    }
    case "proof": {
      const want = (get("ref") as { address: Uint8Array }).address;
      for (const b of admitted) if (equal(b.ref, want)) {
        for (const p of proofs) {
          const checked = checkProof(b.ref, b.body.author, p);
          if (!checked.ok) continue;
          rows.push([
            ["key", keyInput],
            ["value", [["proof", { kind: "bytes", media: "application/cbor", contents: checked.proof }], ["ref", { kind: "ref", address: b.ref }], ["signer", { kind: "key", key: checked.signer }]]],
          ]);
          keep(b);
        }
      }
      break;
    }
    case "all": {
      for (const b of admitted) { rows.push([["key", keyInput], ["value", hdr(b.ref, b.body)]]); keep(b); }
      break;
    }
  }
  const encoded = encodeValue(val(responseType(q), rows));
  return { rows: encoded.bytes, digest: encoded.digest, bodies: [...used.values()] };
}
