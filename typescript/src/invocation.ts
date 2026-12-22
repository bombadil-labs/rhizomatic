// Standalone invocation and call identities: spec/alg2/13-invocations.md §§1–4.

import { decodeInvocationWith, INVOCATION_LIMITS, InvocationWork, type DecodeInvocation, type IdentityKind } from "./internal/invocation.ts";

export {
  callInstruction, callParent, identityArgument, identityArguments, identityBytes, identityDigest, identityKind, identityLength,
  invocationAt, invocationBatch, invocationCandidates, invocationComponent, invocationComponents, InvocationIdentity, invocationLevel,
  invocationOutputs, invocationPin, invocationPublication, invocationPublications, invocationRestriction, invocationRestrictions,
  invocationSlots, InvocationWork, isInvocationIdentity,
  type Cutoff, type DecodeInvocation, type IdentityKind, type InvocationLevel, type InvocationRefusal,
} from "./internal/invocation.ts";

export function decodeInvocation(domain: IdentityKind, bytes: Uint8Array, expected?: Uint8Array, meter: InvocationWork = new InvocationWork()): DecodeInvocation {
  return decodeInvocationWith(domain, bytes, expected, meter, INVOCATION_LIMITS);
}
