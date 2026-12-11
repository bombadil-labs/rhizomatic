import { memberIdsOf, verifyCanonicalDelta } from "rhizomatic-algebra/internal";
import { ownDelta, ownField } from "rhizomatic-algebra/internal";
import { verifyDelta } from "rhizomatic-algebra";
import type { Delta } from "rhizomatic-algebra";

export type LooseEntryStatus = "invalid" | "refused" | "duplicate" | "eligible";

/** A gate's answer, and the own copies (`ownDelta`) it decided on: the manifest first. */
export interface EntryCheck {
  readonly status: LooseEntryStatus;
  readonly deltas: readonly Delta[];
}

function verificationOf(delta: Delta, verify: typeof verifyDelta): ReturnType<typeof verifyDelta> {
  try {
    return verify(delta);
  } catch {
    return "invalid";
  }
}

// The own copies of the given deltas, each read once, or undefined for a delta of the wrong shape.
function owned(given: readonly unknown[]): Delta[] | undefined {
  try {
    return given.map((delta) => ownDelta(delta));
  } catch {
    return undefined;
  }
}

function listed(
  deltas: readonly Delta[],
  activeIds: ReadonlySet<string>,
  refusedIds: ReadonlySet<string>,
): LooseEntryStatus {
  if (deltas.some((delta) => refusedIds.has(delta.id))) return "refused";
  if (deltas.every((delta) => activeIds.has(delta.id))) return "duplicate";
  return "eligible";
}

/** `looseEntryStatus`, with the own copy it decided on. */
export function looseEntry(
  given: Delta,
  activeIds: ReadonlySet<string>,
  refusedIds: ReadonlySet<string>,
): EntryCheck {
  const deltas = owned([given]);
  // SPEC-1 §5 names lower-case hex for the author key and for `sig`. The legacy `verifyDelta`
  // decodes either case, so this gate uses the canonical verifier (issue #250).
  if (deltas === undefined || verificationOf(deltas[0]!, verifyCanonicalDelta) !== "verified")
    return { status: "invalid", deltas: [] };
  return { status: listed(deltas, activeIds, refusedIds), deltas };
}

/** `bundleEntryStatus`, with the own copies it decided on: the manifest first. */
export function bundleEntry(
  givenManifest: Delta,
  givenMembers: readonly Delta[],
  activeIds: ReadonlySet<string>,
  refusedIds: ReadonlySet<string>,
): EntryCheck {
  const invalid = { status: "invalid", deltas: [] } as const;
  const deltas = owned([givenManifest, ...Array.from(givenMembers)]);
  if (deltas === undefined) return invalid;
  const [manifest, ...members] = deltas as [Delta, ...Delta[]];
  if (verificationOf(manifest, verifyDelta) !== "verified") return invalid;
  const committed = memberIdsOf(manifest);
  if (
    committed.length === 0 ||
    members.length === 0 ||
    !members.every((member) => committed.includes(member.id))
  )
    return invalid;
  const hasUnsigned = members.some((member) => ownField(member, "sig") === undefined);
  for (const member of members) {
    if (verificationOf(member, verifyDelta) === "invalid") return invalid;
    if (hasUnsigned && member.claims.author !== manifest.claims.author) return invalid;
  }
  return { status: listed(deltas, activeIds, refusedIds), deltas };
}

/**
 * SPEC-6 vNext §2 step 1 for a self-signed loose candidate. The author key and `sig` must be
 * lower-case hex (SPEC-1 §5). This is only the first gate: an eligible delta still needs the
 * lens, guards, conflict rules and quota before admission.
 * Unsigned members require separately verified signed-bundle coverage and never use this gate.
 * It reads the own copy of the delta (`ownDelta`), once.
 */
export function looseEntryStatus(
  delta: Delta,
  activeIds: ReadonlySet<string>,
  refusedIds: ReadonlySet<string>,
): LooseEntryStatus {
  return looseEntry(delta, activeIds, refusedIds).status;
}

/**
 * Verify one signed-bundle candidate before lens, guards, or quota. It reads the own copy of the
 * manifest and of each member (`ownDelta`), once.
 */
export function bundleEntryStatus(
  manifest: Delta,
  members: readonly Delta[],
  activeIds: ReadonlySet<string>,
  refusedIds: ReadonlySet<string>,
): LooseEntryStatus {
  return bundleEntry(manifest, members, activeIds, refusedIds).status;
}
