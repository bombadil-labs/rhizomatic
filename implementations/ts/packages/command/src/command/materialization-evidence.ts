// Complete supplied evidence validation. Structure/attribution do not prove gather execution.
import { encode } from "@bombadil/rhizomatic-algebra";
import { contentAddress } from "@bombadil/rhizomatic-algebra";
import type { MaterializationLimits } from "../command-data/materialization-codec.js";
import { decodeHViewEnvelope, hviewCanonicalHex } from "@bombadil/rhizomatic-algebra";
import { type EvidenceHView } from "@bombadil/rhizomatic-algebra/internal";
import { EvidenceCodecError } from "@bombadil/rhizomatic-algebra";
import { validateMaterializationReading } from "@bombadil/rhizomatic-algebra/internal";
import { CommandProgramError } from "@bombadil/rhizomatic-algebra";
import {
  materializationBasisProgram,
  validateMaterializationBasis,
} from "./materialization-basis.js";
import { mBytes, mFields, mText, mId, mFail, mLimit } from "./materialization-values.js";
import type { CborValue } from "@bombadil/rhizomatic-algebra";
export function validateGatherMaterializationEvidence(
  body: CborValue,
  limits: MaterializationLimits,
) {
  const fs = mFields(body, ["kind", "root", "basis", "envelope", "transport", "hview"]);
  if (mText(fs.get("kind")) !== "gather" || !mText(fs.get("root"))) mFail();
  const hview = validateMaterializationEnvelope(
    mBytes(fs.get("envelope")),
    mId(fs.get("transport")),
    mId(fs.get("hview")),
    limits,
  );
  const program = materializationBasisProgram(fs.get("basis")!, limits);
  validateMaterializationBasis(fs.get("basis")!, limits);
  mLimit(encode(body).length, limits.artifactBytes);
  return { fields: fs, hview, program };
}
/**
 * Strict HView envelope readback (MR-20): decode under the limits, recompute transport and hview
 * digests from the bytes, and refuse any reading the materialization grammar cannot run.
 */
export function validateMaterializationEnvelope(
  envelope: Uint8Array,
  transport: string,
  hviewId: string,
  limits: MaterializationLimits,
): EvidenceHView {
  let hview: EvidenceHView;
  try {
    hview = decodeHViewEnvelope(envelope, {
      artifactBytes: limits.artifactBytes,
      appearances: limits.appearances,
      entries: limits.entries,
      nodes: limits.nodes,
      depth: limits.depth,
      pointers: limits.pointers,
      buckets: limits.buckets,
      readings: limits.readings,
      syntaxDepth: limits.syntaxDepth,
      syntaxNodes: limits.syntaxNodes,
    });
  } catch (e) {
    if (e instanceof EvidenceCodecError) mFail(e.code);
    throw e;
  }
  const hviewBytes = materializationHexBytes(hviewCanonicalHex(hview));
  if (contentAddress(envelope) !== transport || contentAddress(hviewBytes) !== hviewId) mFail();
  const check = (node: EvidenceHView): void => {
    for (const entries of node.props.values())
      for (const entry of entries) {
        for (const reading of entry.readings?.values() ?? []) {
          try {
            validateMaterializationReading(reading, new Map());
          } catch (e) {
            if (e instanceof CommandProgramError) mFail(e.code);
            throw e;
          }
        }
        for (const child of entry.expanded?.values() ?? []) check(child);
      }
  };
  check(hview);
  return hview;
}
export function materializationHasMissingReading(hview: EvidenceHView): boolean {
  for (const bucket of hview.props.values())
    for (const entry of bucket)
      for (const [index, child] of entry.expanded ?? [])
        if (!entry.readings?.has(index) || materializationHasMissingReading(child)) return true;
  return false;
}
export function materializationHexBytes(hex: string): Uint8Array {
  return Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16));
}
