// Standalone member inspection across all domains: spec/alg2/16-files.md §2.

import { acceptBody, ASSERTION_DOMAIN, bound, readHead, type AssertionBody } from "../assertion.ts";
import { proofFields, SIGNATURE_DOMAIN, type ProofShapeOk } from "../proof.ts";
import { decodeRequestIn, type Request } from "../request.ts";
import type { Value } from "../value.ts";
import { BASIS_LIMITS, decodeBasisWith, type BasisItem } from "./basis.ts";
import { type FractionBudget, freshFractionBudget } from "./fractions.ts";
import { decodeInvocationWith, INVOCATION_LIMITS, type InvocationIdentity } from "./invocation.ts";
import { checkProgramWith, PROGRAM_LIMITS, type ProgramPlan, type Site } from "./program.ts";
import { decodeReplayWith, REPLAY_LIMITS, type ReplayItem } from "./replay.ts";
import { decodeResultWith, RESULT_LIMITS, type PortableResult } from "./result.ts";
import { decodeSupportWith, SUPPORT_LIMITS, type SupportReport } from "./support.ts";
import { decodeValueIn } from "./value/bytes.ts";

/** The literal domains of 16 §2, in its table order. */
export const MEMBER_DOMAINS = Object.freeze([
  ASSERTION_DOMAIN,
  SIGNATURE_DOMAIN,
  "rhizomatic.value",
  "rhizomatic.request",
  "rhizomatic.program",
  "rhizomatic.result",
  "rhizomatic.support",
  "rhizomatic.invocation",
  "rhizomatic.call",
  "rhizomatic.basis",
  "rhizomatic.evaluation",
  "rhizomatic.replay",
] as const);

/** Every refusal one of the twelve standalone checks can give with no expected address or type. */
export type MemberRefusal =
  | "invalid-encoding"
  | "unsupported"
  | "invalid-body"
  | "invalid-proof"
  | "invalid-value"
  | "invalid-request"
  | "invalid-program"
  | "invalid-result"
  | "invalid-comparison"
  | "invalid-invocation"
  | "invalid-basis"
  | "invalid-evaluation"
  | "invalid-replay";

/** A refused member. Only invalid-program has a site: the declaration where the check failed. */
export type MemberRefused =
  | { readonly kind: "refused"; readonly reason: Exclude<MemberRefusal, "invalid-program"> }
  | { readonly kind: "refused"; readonly reason: "invalid-program"; readonly site: Site };

export type MemberOutcome =
  | { readonly kind: "body"; readonly ref: Uint8Array; readonly body: AssertionBody }
  | { readonly kind: "proof"; readonly ref: Uint8Array; readonly signer: Uint8Array }
  | { readonly kind: "value"; readonly value: Value; readonly digest: Uint8Array }
  | { readonly kind: "request"; readonly request: Request }
  | { readonly kind: "program"; readonly plan: ProgramPlan }
  | { readonly kind: "result"; readonly result: PortableResult }
  | { readonly kind: "support"; readonly report: SupportReport }
  | { readonly kind: "invocation"; readonly identity: InvocationIdentity }
  | { readonly kind: "call"; readonly identity: InvocationIdentity }
  | { readonly kind: "basis"; readonly basis: BasisItem }
  | { readonly kind: "evaluation"; readonly item: ReplayItem }
  | { readonly kind: "replay"; readonly item: ReplayItem }
  | MemberRefused;

export interface Inspected {
  readonly outcome: MemberOutcome;
  /** The shape of an accepted detached proof, for verification against a body later. */
  readonly shape: ProofShapeOk | null;
}

const refused = (reason: Exclude<MemberRefusal, "invalid-program">): Inspected => ({ outcome: { kind: "refused", reason }, shape: null });
const accepted = (outcome: MemberOutcome): Inspected => ({ outcome, shape: null });

/** A reader refusal can only be one of that reader's own. Anything else is a defect here. */
function narrow<R extends MemberRefusal>(reason: string, allowed: readonly R[]): R {
  if (!(allowed as readonly string[]).includes(reason)) throw new Error(`a standalone reader gave ${reason} for a member`);
  return reason as R;
}

export function inspectOwned(bytes: Uint8Array, fractions: FractionBudget = freshFractionBudget()): Inspected {
  const head = readHead(bytes);
  if (!head.ok) return refused("invalid-encoding");
  const { domain, reader, count } = head;
  if (!(MEMBER_DOMAINS as readonly string[]).includes(domain)) return refused("invalid-encoding");
  if (!bound(reader, count)) return refused("unsupported");
  switch (domain) {
    case ASSERTION_DOMAIN: {
      const body = acceptBody(bytes, reader, count, fractions);
      return body.ok ? accepted({ kind: "body", ref: body.ref, body: body.body }) : refused("invalid-body");
    }
    case SIGNATURE_DOMAIN: {
      const shape = proofFields(reader, count);
      if (!shape.ok) return refused("invalid-proof");
      return { outcome: { kind: "proof", ref: shape.ref, signer: shape.signer }, shape };
    }
    case "rhizomatic.value": {
      const r = decodeValueIn(bytes, undefined, fractions);
      return r.ok ? accepted({ kind: "value", value: r.value, digest: r.digest }) : refused(narrow(r.reason, ["invalid-encoding", "unsupported", "invalid-value"]));
    }
    case "rhizomatic.request": {
      const r = decodeRequestIn(bytes, fractions);
      return r.ok ? accepted({ kind: "request", request: r.request }) : refused(r.reason);
    }
    case "rhizomatic.program": {
      const r = checkProgramWith(bytes, PROGRAM_LIMITS, fractions);
      if (r.ok) return accepted({ kind: "program", plan: r.plan });
      if (r.reason === "invalid-program") return { outcome: { kind: "refused", reason: r.reason, site: r.site }, shape: null };
      return refused(r.reason);
    }
    case "rhizomatic.result": {
      const r = decodeResultWith(bytes, undefined, RESULT_LIMITS, fractions);
      return r.ok ? accepted({ kind: "result", result: r.result }) : refused(narrow(r.reason, ["invalid-encoding", "unsupported", "invalid-result"]));
    }
    case "rhizomatic.support": {
      const r = decodeSupportWith(bytes, undefined, SUPPORT_LIMITS, fractions);
      return r.ok ? accepted({ kind: "support", report: r.report }) : refused(narrow(r.reason, ["invalid-encoding", "unsupported", "invalid-comparison"]));
    }
    case "rhizomatic.invocation":
    case "rhizomatic.call": {
      const kind = domain === "rhizomatic.call" ? "call" : "root";
      const r = decodeInvocationWith(kind, bytes, undefined, INVOCATION_LIMITS, fractions);
      if (!r.ok) return refused(narrow(r.reason, ["invalid-encoding", "unsupported", "invalid-invocation"]));
      return accepted(kind === "call" ? { kind: "call", identity: r.identity } : { kind: "invocation", identity: r.identity });
    }
    case "rhizomatic.basis": {
      const r = decodeBasisWith(bytes, undefined, BASIS_LIMITS, fractions);
      return r.ok ? accepted({ kind: "basis", basis: r.basis }) : refused(narrow(r.reason, ["invalid-encoding", "unsupported", "invalid-basis"]));
    }
    case "rhizomatic.evaluation":
    case "rhizomatic.replay": {
      const kind = domain === "rhizomatic.replay" ? "replay" : "evaluation";
      const r = decodeReplayWith(kind, bytes, undefined, REPLAY_LIMITS, fractions);
      if (!r.ok) return refused(narrow(r.reason, ["invalid-encoding", "unsupported", "invalid-evaluation", "invalid-replay"]));
      return accepted(kind === "replay" ? { kind: "replay", item: r.item } : { kind: "evaluation", item: r.item });
    }
    default:
      throw new Error("unreachable member domain");
  }
}
