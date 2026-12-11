import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { canonicalHex, computeId } from "../packages/algebra/src/delta/delta.js";
import { parseClaims } from "../packages/algebra/src/delta/json-profile.js";
import {
  publicKeyFromSeed,
  signClaims,
  verifyCanonicalDelta,
  verifyDelta,
} from "../packages/algebra/src/delta/sign.js";
import type { Delta } from "../packages/algebra/src/delta/types.js";

const here = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) =>
  JSON.parse(readFileSync(resolve(here, "../../../vectors", rel), "utf8")) as never;

interface KeyVector {
  keyId: string;
  seedHex: string;
  publicKeyHex: string;
  author: string;
}

interface SignedVector {
  name: string;
  keyId: string;
  claims: unknown;
  canonicalCborHex: string;
  id: string;
  sig: string;
}

const keys = read("keys/keys.json") as KeyVector[];
const signed = read("l0-delta/deltas-signed.json") as SignedVector[];

describe("test keys (vectors/keys/keys.json)", () => {
  for (const k of keys) {
    it(`${k.keyId} public key derives from seed`, () => {
      expect(publicKeyFromSeed(k.seedHex)).toBe(k.publicKeyHex);
      expect(k.author).toBe(`ed25519:${k.publicKeyHex}`);
    });
  }
});

describe("signed delta vectors (ERRATA D8-D9)", () => {
  for (const v of signed) {
    it(`${v.name}: canonical bytes, id, deterministic signature, verification`, () => {
      const key = keys.find((k) => k.keyId === v.keyId)!;
      const claims = parseClaims(v.claims);
      expect(canonicalHex(claims)).toBe(v.canonicalCborHex);
      expect(computeId(claims)).toBe(v.id);
      // RFC 8032 determinism: re-signing reproduces the pinned signature bytes.
      const resigned = signClaims(claims, key.seedHex);
      expect(resigned.sig).toBe(v.sig);
      expect(verifyDelta({ id: v.id, claims, sig: v.sig })).toBe("verified");
    });
  }

  it("rejects a signature over tampered claims", () => {
    const v = signed[0]!;
    const claims = parseClaims(v.claims);
    const tampered = { ...claims, timestamp: claims.timestamp + 1 };
    // id recomputation fails first (content addressing), so this is invalid.
    expect(verifyDelta({ id: v.id, claims: tampered, sig: v.sig })).toBe("invalid");
  });

  it("rejects a flipped signature byte", () => {
    const v = signed[0]!;
    const claims = parseClaims(v.claims);
    const flipped = (v.sig[0] === "0" ? "1" : "0") + v.sig.slice(1);
    expect(verifyDelta({ id: v.id, claims, sig: flipped })).toBe("invalid");
  });

  it("reports unsigned deltas as unsigned, not invalid", () => {
    const v = signed[0]!;
    const claims = parseClaims(v.claims);
    const unsigned: Delta = { id: v.id, claims };
    expect(verifyDelta(unsigned)).toBe("unsigned");
  });

  interface SigEdgeVector {
    name: string;
    spec: string;
    reason: string;
    claims: unknown;
    id: string;
    sig: string;
    verdict: "verified" | "invalid";
  }

  const sigEdge = read("l0-delta/deltas-sig-edge.json") as SigEdgeVector[];

  // verifyCanonicalDelta is the whole SPEC-1 §5 rule. The legacy verifyDelta also decodes
  // upper-case hex (ERRATA D19), so it must give the verdict only for a lower-case spelling.
  describe("signature acceptance edge cases (SPEC-1 §5.1 strict criterion, ERRATA D13)", () => {
    for (const v of sigEdge) {
      it(`${v.name} — ${v.reason}`, () => {
        const claims = parseClaims(v.claims);
        expect(computeId(claims)).toBe(v.id);
        const delta = { id: v.id, claims, sig: v.sig };
        expect(verifyCanonicalDelta(delta)).toBe(v.verdict);
        if (v.sig === v.sig.toLowerCase() && claims.author === claims.author.toLowerCase())
          expect(verifyDelta(delta)).toBe(v.verdict);
      });
    }
  });

  it("refuses to sign claims whose author mismatches the key (ERRATA D8)", () => {
    const key = keys[0]!;
    const claims = parseClaims({
      timestamp: 0,
      validFrom: 0,
      author: "ed25519:0000000000000000000000000000000000000000000000000000000000000000",
      pointers: [{ role: "x", target: "y" }],
    });
    expect(() => signClaims(claims, key.seedHex)).toThrow(/author must be/);
  });
});

describe("verification memo", () => {
  const seed = "42".repeat(32);
  const claims = {
    author: `ed25519:${publicKeyFromSeed(seed)}`,
    timestamp: 1,
    validFrom: 0,
    pointers: [{ role: "r", target: { kind: "primitive" as const, value: 1 } }],
  };
  it("a remembered success never admits other claims or another signature", () => {
    const good = signClaims(claims, seed);
    expect(verifyDelta(good)).toBe("verified");
    expect(verifyDelta(good)).toBe("verified");
    // Same id and signature, different claims: the id no longer matches.
    expect(verifyDelta({ ...good, claims: { ...claims, timestamp: 2 } })).toBe("invalid");
    // Same id, another signature: checked afresh.
    const flipped = (good.sig![0] === "0" ? "1" : "0") + good.sig!.slice(1);
    expect(verifyDelta({ ...good, sig: flipped })).toBe("invalid");
    const other = signClaims({ ...claims, timestamp: 2 }, seed);
    expect(verifyDelta({ ...good, sig: other.sig! })).toBe("invalid");
  });
});
