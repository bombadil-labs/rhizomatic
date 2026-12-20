// Preparation of the reduced evidence for the second and third commands. This is not part of the
// consumer: it builds a new file, and only that file reaches the check. It uses the public file
// operations alone: read the envelope, find the one member whose original bytes have the given
// SHA-256, and write the remaining set with encodeFile.

import { createHash } from "node:crypto";
import { encodeFile, readFile } from "../../src/file.ts";

/**
 * J's observation of K's receipt for archive A's question "incoming negates at n" at Withdraw:
 * handoff §6 entry 4, file member 21, replay §5 request 4.
 */
export const ARCHIVE_OBSERVATION = "af3f0549e28d73d1d8e59f0837a2f53e964de880fcafce18e3269b3f1be5ced5";

export interface Prepared {
  readonly bytes: Uint8Array;
  readonly digest: Uint8Array;
  /** The removed member's position in the original file. */
  readonly position: number;
  readonly members: number;
}

/** The same set without the one member at this Ref, or null when the file is not a file or holds no such member. */
export function withhold(file: Uint8Array, ref: string): Prepared | null {
  const read = readFile(file);
  if (!read.ok) return null;
  const at = read.members.findIndex((m) => createHash("sha256").update(m).digest("hex") === ref);
  if (at < 0) return null;
  const rest = read.members.filter((_, i) => i !== at);
  const out = encodeFile(rest);
  return { bytes: out.bytes, digest: out.digest, position: at, members: rest.length };
}
