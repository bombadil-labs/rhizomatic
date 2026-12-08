import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { canonicalHex, computeId } from "../packages/algebra/src/delta/delta.js";
import { claimsToJson, parseClaims } from "../packages/algebra/src/delta/json-profile.js";
import { decode, encode } from "../packages/algebra/src/delta/cbor.js";
import { bytesToHex } from "../packages/algebra/src/delta/hash.js";
import { cborToJson } from "../packages/algebra/src/syntax/term-io.js";

const here = dirname(fileURLToPath(import.meta.url));
const deltasPath = resolve(here, "../../../vectors/l0-delta/deltas.json");
const bytesPath = resolve(here, "../../../vectors/l0-delta/deltas-bytes.json");
const invalidPath = resolve(here, "../../../vectors/l0-delta/deltas-invalid.json");
const textPath = resolve(here, "../../../vectors/l0-delta/deltas-text.json");

interface DeltaVector {
  name: string;
  spec: string;
  claims: unknown;
  canonicalCborHex: string;
  id: string;
}

const deltas = JSON.parse(readFileSync(deltasPath, "utf8")) as DeltaVector[];

const hexBytes = (hex: string): Uint8Array =>
  Uint8Array.from(hex.match(/../g) ?? [], (h) => Number.parseInt(h, 16));

// A peer that receives the canonical bytes must read the same claims and compute the same id.
function expectDecodeRoundTrip(v: DeltaVector): void {
  const bytes = hexBytes(v.canonicalCborHex);
  const item = decode(bytes);
  const claims = parseClaims(cborToJson(item));
  expect(claims).toEqual(parseClaims(v.claims));
  expect(canonicalHex(claims)).toBe(v.canonicalCborHex);
  expect(computeId(claims)).toBe(v.id);
}

describe("l0-delta vectors (canonical bytes + content address)", () => {
  for (const v of deltas) {
    it(v.name, () => {
      const claims = parseClaims(v.claims);
      expect(canonicalHex(claims)).toBe(v.canonicalCborHex);
      expect(computeId(claims)).toBe(v.id);
    });
  }

  const bytesVectors = JSON.parse(readFileSync(bytesPath, "utf8")) as DeltaVector[];
  describe("bytes target kind (issue #7, ERRATA D12)", () => {
    for (const v of bytesVectors) {
      it(v.name, () => {
        const claims = parseClaims(v.claims);
        expect(canonicalHex(claims)).toBe(v.canonicalCborHex);
        expect(computeId(claims)).toBe(v.id);
      });
    }
    it("each bytes delta decodes from its canonical bytes to the same claims and id", () => {
      for (const v of bytesVectors) expectDecodeRoundTrip(v);
    });
    it("the JSON profile round-trips base64url losslessly", () => {
      for (const v of bytesVectors) {
        const once = parseClaims(v.claims);
        const twice = parseClaims(claimsToJson(once));
        expect(canonicalHex(twice)).toBe(v.canonicalCborHex);
      }
    });
  });

  it("each delta decodes from its canonical bytes to the same claims and id", () => {
    for (const v of deltas) expectDecodeRoundTrip(v);
  });

  const textVectors = JSON.parse(readFileSync(textPath, "utf8")) as DeltaVector[];
  describe("text strings keep every code point (issue #215, ERRATA D18)", () => {
    it("the file holds a leading U+FEFF", () => {
      expect(textVectors.some((v) => v.canonicalCborHex.includes("efbbbf"))).toBe(true);
    });
    for (const v of textVectors) {
      it(`${v.name}: claims encode to the pinned bytes and id`, () => {
        const claims = parseClaims(v.claims);
        expect(canonicalHex(claims)).toBe(v.canonicalCborHex);
        expect(computeId(claims)).toBe(v.id);
      });
      it(`${v.name}: the pinned bytes decode to the same claims and id`, () => {
        expectDecodeRoundTrip(v);
      });
    }
    it("the CBOR decoder keeps a leading U+FEFF of a text string", () => {
      // 0x66, then EF BB BF 74 61 67: the text string "\uFEFFtag".
      const item = decode(hexBytes("66efbbbf746167"));
      expect(item).toEqual({ t: "tstr", v: "\uFEFFtag" });
      expect(bytesToHex(encode(item))).toBe("66efbbbf746167");
    });
  });

  it("pointer order is significant for the id", () => {
    const a = parseClaims({
      timestamp: 0,
      validFrom: 0,
      author: "did:key:zA",
      pointers: [
        { role: "x", target: "1" },
        { role: "y", target: "2" },
      ],
    });
    const b = parseClaims({
      timestamp: 0,
      validFrom: 0,
      author: "did:key:zA",
      pointers: [
        { role: "y", target: "2" },
        { role: "x", target: "1" },
      ],
    });
    expect(computeId(a)).not.toBe(computeId(b));
  });
});

interface InvalidVector {
  name: string;
  spec: string;
  reason: string;
  claims: unknown;
}

const invalid = JSON.parse(readFileSync(invalidPath, "utf8")) as InvalidVector[];

describe("l0-delta invalid vectors (boundary rejection, SPEC-4 §2)", () => {
  for (const v of invalid) {
    it(`${v.name} — ${v.reason}`, () => {
      // Rejection may come from the profile parser or from claims validation;
      // the contract is only that ingestion MUST fail before canonical bytes exist.
      expect(() => canonicalHex(parseClaims(v.claims))).toThrow();
    });
  }
});

describe("assertValidClaims guards the direct API against untyped callers (issue #4)", () => {
  // Plain-JS consumers bypass the static Primitive type entirely; the runtime guard
  // must reject cleanly instead of crashing inside the CBOR encoder.
  const claimsWith = (target: unknown) =>
    ({
      timestamp: 0,
      validFrom: 0,
      author: "did:key:zA",
      pointers: [{ role: "r", target: { kind: "primitive", value: target } }],
    }) as unknown as Parameters<typeof canonicalHex>[0];

  it("null primitive rejects with a boundary error, not a CBOR crash", () => {
    expect(() => canonicalHex(claimsWith(null))).toThrow(/primitive value must be/);
  });

  it("object primitive rejects with a boundary error", () => {
    expect(() => canonicalHex(claimsWith({ nested: true }))).toThrow(/primitive value must be/);
  });

  it("non-string author rejects with a boundary error, not a TypeError", () => {
    const claims = {
      timestamp: 0,
      validFrom: 0,
      author: 42,
      pointers: [{ role: "r", target: { kind: "primitive", value: "x" } }],
    } as unknown as Parameters<typeof canonicalHex>[0];
    expect(() => canonicalHex(claims)).toThrow(/author must be a string/);
  });
});
