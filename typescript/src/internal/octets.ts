// Reads the real extent of caller byte arrays: a caller can shadow `length` or `buffer` on its own
// object or subclass, and a check of a shadowed value would bound nothing.

/** The octet length of a real Uint8Array or Buffer, whatever the object says. */
export function realLength(b: Uint8Array): number {
  return Reflect.get(Uint8Array.prototype, "length", b) as number;
}

/** A plain view of the same storage. Nothing is copied. Pass a length that was already checked: the storage can grow. */
export function realView(b: Uint8Array, length: number = realLength(b)): Uint8Array {
  const buffer = Reflect.get(Uint8Array.prototype, "buffer", b) as ArrayBufferLike;
  const offset = Reflect.get(Uint8Array.prototype, "byteOffset", b) as number;
  return new Uint8Array(buffer, offset, length);
}
