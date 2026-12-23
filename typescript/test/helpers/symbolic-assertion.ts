// Test-only shim for src/internal/assertion.ts used by symbolic-resolve-child.ts to inject cyclic pins into public resolveProgram.

import * as real from "../../src/internal/assertion.ts";
export * from "../../src/internal/assertion.ts";

let pinMap: ReadonlyMap<string, Uint8Array> | null = null;

export function setSymbolicPins(map: ReadonlyMap<string, Uint8Array> | null): void {
  pinMap = map;
}

export function sha256(bytes: Uint8Array): Uint8Array {
  if (pinMap !== null) {
    const h = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("hex");
    const mapped = pinMap.get(h);
    if (mapped !== undefined) return new Uint8Array(mapped);
  }
  return real.sha256(bytes);
}
