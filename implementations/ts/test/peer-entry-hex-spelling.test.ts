// Issue #250: SPEC-1 §5 names lower-case hex for the author key and for `sig`. The loose entry
// gate (SPEC-6 vNext §2 step 1) refuses every other spelling. An upper-case copy of a public
// signed delta needs no key. Before the fix it was admitted, and the journal source capture
// then answered "source-unavailable" for good.
import { ed25519 } from "@noble/curves/ed25519";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils";
import { describe, expect, it } from "vitest";
import type { Claims, Delta } from "../packages/algebra/src/delta/types.js";
import {
  authorForSeed,
  signClaims,
  verifyCanonicalDelta,
  verifyDelta,
} from "../packages/algebra/src/delta/sign.js";
import { computeId, makeDelta } from "../packages/algebra/src/index.js";
import { looseEntryStatus } from "../packages/peer/src/federation/entry.js";
import {
  captureOrdinaryJournalSource,
  OrdinaryJournalPeer,
  type DurableOrdinaryJournalStore,
  type OrdinaryJournalAdmissionResult,
  type OrdinaryJournalHead,
  type OrdinaryJournalRead,
} from "../packages/peer/src/federation/ordinary-journal-peer.js";
import type { PeerImageWrite } from "../packages/peer/src/federation/single-peer.js";

class JournalStore implements DurableOrdinaryJournalStore {
  head: string | null = null;
  frames: Uint8Array[] = [];
  rows = new Map<string, Delta>();
  async readJournal(): Promise<OrdinaryJournalRead> {
    if (this.head === null)
      return this.rows.size ? { status: "rows-without-journal" } : { status: "empty" };
    return {
      status: "journal",
      head: this.head,
      frames: this.frames.map((frame) => Uint8Array.from(frame)),
    };
  }
  async readAdmittedRows(_peerId: string, ids: readonly string[]): Promise<readonly Delta[]> {
    return ids.flatMap((id) => (this.rows.has(id) ? [structuredClone(this.rows.get(id)!)] : []));
  }
  async readHead(): Promise<OrdinaryJournalHead> {
    return this.head === null ? { status: "missing" } : { status: "head", head: this.head };
  }
  async compareAndAppend(
    _peerId: string,
    expected: string | null,
    next: string,
    frame: Uint8Array | null,
    rows: readonly Delta[],
  ): Promise<PeerImageWrite> {
    if (this.head !== expected) return { status: "conflict" };
    this.head = next;
    if (frame !== null) this.frames.push(Uint8Array.from(frame));
    for (const row of rows) this.rows.set(row.id, structuredClone(row));
    return { status: "durable" };
  }
}

const seedA = "a1".repeat(32);
const keyA = authorForSeed(seedA);
const receiver = authorForSeed("b2".repeat(32));
const claimsBy = (author: string, n: number): Claims => ({
  timestamp: 1765000000000 + n,
  validFrom: 1765000000000 + n,
  author,
  pointers: [{ role: "note", target: { kind: "primitive", value: `v${n}` } }],
});
const transfer = (offered: Delta[], from: string, at: number) => ({
  offered,
  origin: { kind: "authenticated-peer" as const, peerId: from },
  arrivedAt: at,
  policyState: {},
  guards: [],
  isErasureCandidate: () => false,
  mode: "individual" as const,
});
const outcomeOf = (result: OrdinaryJournalAdmissionResult): string =>
  result.status === "committed" || result.status === "rejected"
    ? (result.outcomes[0]?.status ?? "none")
    : result.status;

// Admit `first`, then `second` from another sender, then capture the journal source.
async function journal(first: Delta, second?: Delta) {
  const store = new JournalStore();
  const opened = await OrdinaryJournalPeer.open(store, receiver);
  if (opened.status !== "open") throw new Error(opened.status);
  const r1 = outcomeOf(
    await opened.peer.admit(transfer([first], authorForSeed("c3".repeat(32)), 1)),
  );
  const r2 =
    second === undefined
      ? undefined
      : outcomeOf(await opened.peer.admit(transfer([second], authorForSeed("d4".repeat(32)), 2)));
  const capture = await captureOrdinaryJournalSource(store, receiver, () => {});
  return { r1, r2, capture: capture.status, stored: [...store.rows.values()] };
}

const honest = signClaims(claimsBy(keyA, 0), seedA);
const upperSig: Delta = { id: honest.id, claims: honest.claims, sig: honest.sig!.toUpperCase() };
// The author's own key signs claims whose author key is spelled in upper case: a new id.
const upperAuthorClaims = claimsBy(
  "ed25519:" + bytesToHex(ed25519.getPublicKey(hexToBytes(seedA))).toUpperCase(),
  1,
);
const upperAuthor = makeDelta(
  upperAuthorClaims,
  bytesToHex(ed25519.sign(hexToBytes(computeId(upperAuthorClaims)), hexToBytes(seedA))),
);

describe("hex spelling at the loose entry gate (SPEC-1 §5, issue #250)", () => {
  it("[gap: legacy verifyDelta decodes either case] only the canonical verifier refuses", () => {
    // The public verifyDelta keeps its legacy answer (spec/16-materialization.md). The entry
    // gate does not use it.
    expect(verifyDelta(upperSig)).toBe("verified");
    expect(verifyDelta(upperAuthor)).toBe("verified");
    expect(verifyCanonicalDelta(upperSig)).toBe("invalid");
    expect(verifyCanonicalDelta(upperAuthor)).toBe("invalid");
  });

  it("the gate refuses an upper-case sig and admits the honest spelling", () => {
    expect(looseEntryStatus(honest, new Set(), new Set())).toBe("eligible");
    expect(looseEntryStatus(upperSig, new Set(), new Set())).toBe("invalid");
  });

  it("the gate refuses an upper-case author key", () => {
    expect(looseEntryStatus(upperAuthor, new Set(), new Set())).toBe("invalid");
  });

  it("a keyless upper-case copy delivered first is refused; the honest copy then lands", async () => {
    const control = await journal(honest);
    expect(control).toMatchObject({ r1: "admitted", capture: "captured" });
    const attacked = await journal(upperSig, honest);
    expect(attacked).toMatchObject({ r1: "invalid", r2: "admitted", capture: "captured" });
    expect(attacked.stored.map((row) => row.sig)).toEqual([honest.sig]);
  });

  it("an upper-case author key does not reach the journal", async () => {
    const result = await journal(upperAuthor);
    expect(result).toMatchObject({ r1: "invalid", capture: "captured", stored: [] });
  });
});
