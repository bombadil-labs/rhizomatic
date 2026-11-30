// Release A: explicit boot and read-only gather/resolve. Retention cannot install this endpoint.
import { encode, map, tstr, bstr } from "../../../algebra/src/delta/cbor.js";
import { canonicalBytes } from "../../../algebra/src/delta/delta.js";
import { DeltaSet } from "../../../algebra/src/delta/set.js";
import { contentAddress, bytesToHex } from "../../../algebra/src/delta/hash.js";
import type { Delta, Target } from "../../../algebra/src/delta/types.js";
import {
  verifyCommandAppearance,
  isCommandId,
  commandEntity,
  commandNumber,
} from "../command-data/codec.js";
import { materializationDescriptionClaims } from "../command-data/materialization-codec.js";
import type { MaterializationSourceCapability } from "../../../peer/src/federation/materialization-source.js";
import { EvaluationResourceLimit } from "../../../algebra/src/resolve/evaluation-budget.js";
import { evalMaterializationTerm } from "../../../algebra/src/resolve/eval.js";
import { anchorAnalysis, hviewAnchors } from "../../../algebra/src/resolve/anchored.js";
import { encodeHViewEnvelope, hviewCanonicalHex } from "../../../algebra/src/resolve/evidence.js";
import { bindReadingVariables } from "../../../algebra/src/syntax/bind-reading.js";
import { resolveView, viewCanonicalHex } from "../../../algebra/src/resolve-kernel/resolution.js";
import { EvidenceCodecError } from "../../../algebra/src/syntax/evidence-codec.js";
import type { CommandSigner } from "./endpoint.js";
import {
  type MaterializationInputBoot,
  materializationInputCatalog,
  prepareMaterializationInput,
  materializationRequiredBinding,
  validateMaterializationSourceInput,
  validateMaterializationInputProgram,
} from "./materialization-input.js";
import { gatherMaterializationBasis } from "./materialization-basis.js";
import {
  materializationHexBytes,
  validateGatherMaterializationEvidence,
  materializationHasMissingReading,
} from "./materialization-evidence.js";
import {
  mFail,
  mLimit,
  mFields,
  mId,
  mText,
  MaterializationInputError,
} from "./materialization-values.js";
import {
  isLifecycleVerb,
  runMaterializationLifecycle,
  type MaterializationLifecycleHooks,
} from "./materialization-lifecycle.js";
import type { MaterializationControlStore } from "../../../peer/src/federation/materialization-control.js";
export interface MaterializationBoot extends MaterializationInputBoot {
  readonly signer: CommandSigner;
  readonly sourceGrants: ReadonlyMap<string, MaterializationSourceCapability>;
  readonly diagnostic: (fault: unknown) => void;
  /** Release B only: the explicitly initialized control store (MR-15). */
  readonly controlStore?: MaterializationControlStore;
  readonly hooks?: MaterializationLifecycleHooks;
}
export class MaterializationEndpoint {
  private readonly catalogInputs;
  private readonly signer: CommandSigner;
  private readonly sourceGrants: ReadonlyMap<string, MaterializationSourceCapability>;
  private readonly controlStore: MaterializationControlStore | undefined;
  private constructor(private readonly inputs: MaterializationBoot) {
    this.catalogInputs = materializationInputCatalog(inputs);
    if (
      inputs.signer.author !== this.catalogInputs.receiver ||
      typeof inputs.signer.sign !== "function"
    )
      throw Error("invalid materialization signer");
    this.signer = { author: inputs.signer.author, sign: inputs.signer.sign.bind(inputs.signer) };
    this.sourceGrants = new Map(inputs.sourceGrants);
    if ([...this.sourceGrants.keys()].some((k) => !this.catalogInputs.bindings.has(k)))
      throw Error("grant for unselected binding");
    if (this.catalogInputs.release === "B" && !inputs.controlStore)
      throw Error("maintained verbs require an initialized control store");
    this.controlStore = this.catalogInputs.release === "B" ? inputs.controlStore : undefined;
  }
  static boot(inputs: MaterializationBoot): MaterializationEndpoint {
    return new MaterializationEndpoint(inputs);
  }
  catalog(): DeltaSet {
    return DeltaSet.from(
      structuredClone([
        this.catalogInputs.configuration,
        ...[...this.catalogInputs.operations.values()].map((o) => o.delta),
        ...this.catalogInputs.bindings.values(),
      ]),
    );
  }
  invoke(entryId: string, appearances: readonly unknown[], receivedAt: number): Promise<Delta> {
    if (!isCommandId(entryId) || !Array.isArray(appearances) || !Number.isFinite(receivedAt))
      throw Error("invalid materialization transport framing");
    // attempt captures/prepares synchronously before its first capability await.
    return this.attempt(entryId, appearances, receivedAt);
  }
  private outcome(
    entryId: string,
    receivedAt: number,
    status: "completed" | "refused" | "indeterminate",
    body: ReturnType<typeof map>,
  ): Delta {
    const ref = (delta: string): Target => ({ kind: "delta", deltaRef: { delta } });
    const claims = materializationDescriptionClaims(this.signer.author, receivedAt, "outcome/1", {
      receiver: [{ kind: "entity", entity: { id: this.signer.author } }],
      configuration: [ref(this.catalogInputs.configuration.id)],
      request: [ref(entryId)],
      status: [{ kind: "primitive", value: status }],
      result: [{ kind: "bytes", mime: "application/cbor", value: encode(body) }],
    });
    const expected = bytesToHex(canonicalBytes(claims));
    const signed = structuredClone(this.signer.sign(structuredClone(claims)));
    verifyCommandAppearance(signed);
    if (bytesToHex(canonicalBytes(signed.claims)) !== expected)
      throw Error("invalid materialization response signer");
    return signed;
  }
  private async attempt(
    entryId: string,
    appearances: readonly unknown[],
    receivedAt: number,
  ): Promise<Delta> {
    const c = this.catalogInputs;
    try {
      const p = prepareMaterializationInput(c, entryId, appearances, receivedAt);
      if (isLifecycleVerb(p.verb)) {
        const r = await runMaterializationLifecycle(
          {
            catalog: c,
            signer: this.signer,
            sourceGrants: this.sourceGrants,
            controlStore: this.controlStore!,
            hooks: this.inputs.hooks ?? {},
            diagnostic: this.inputs.diagnostic,
          },
          p,
          receivedAt,
        );
        return this.outcome(entryId, receivedAt, r.status, r.body);
      }
      let snapshot;
      let grant: MaterializationSourceCapability | undefined;
      let binding: string | undefined;
      const check = async () => {
        const result = await grant!.checkCurrent(
          binding!,
          snapshot!.revision,
          snapshot!.authority,
          receivedAt,
          snapshot!.historicalCutoff,
          Object.freeze([...p.requiredSupport]),
          snapshot!.scope,
        );
        if (result.status !== "current") mFail(result.status);
      };
      if (p.verb === "gather") {
        binding = materializationRequiredBinding(p);
        grant = this.sourceGrants.get(binding);
        if (!grant) mFail("unauthorized");
        snapshot = validateMaterializationSourceInput(c, p, receivedAt);
        await check();
      }
      const program = validateMaterializationInputProgram(c, p);
      const root = p.verb === "gather" ? commandEntity(p.fields, "root") : "";
      const scope = p.verb === "gather" ? snapshot!.scope : undefined;
      // A scoped capture serves only an anchored program, and only when it covers the root and
      // every constant anchor (SPEC-17 §7.7-8).
      if (scope !== undefined) {
        const analysis = anchorAnalysis(
          program.selected.hyper.body,
          program.selected.registry,
          program.bindings,
        );
        if (!analysis.anchored) mFail("unsupported-operation");
        if (![root, ...analysis.anchors].every((e) => scope.includes(e))) mFail("scope-miss");
      }
      let body;
      if (p.verb === "gather") {
        let gathered;
        try {
          gathered = evalMaterializationTerm(
            program.selected.hyper.body,
            DeltaSet.from(snapshot!.deltas),
            commandNumber(p.fields, "at"),
            c.limits,
            commandEntity(p.fields, "root"),
            program.selected.registry,
            program.bindings,
          );
        } catch (e) {
          if (e instanceof EvaluationResourceLimit) mFail("resource-limit");
          this.inputs.diagnostic(e);
          mFail("execution-failed");
        }
        if (gathered.sort !== "hview") mFail("execution-failed");
        // Every anchor the evaluation reached must lie in the captured scope; otherwise a child was
        // read over a source that was never promised complete for it.
        if (scope !== undefined && hviewAnchors(gathered.hview).some((e) => !scope.includes(e)))
          mFail("scope-miss");
        let envelope;
        try {
          envelope = encodeHViewEnvelope(gathered.hview, {
            artifactBytes: c.limits.artifactBytes,
            appearances: c.limits.appearances,
            entries: c.limits.entries,
            nodes: c.limits.nodes,
            depth: c.limits.depth,
            pointers: c.limits.pointers,
            buckets: c.limits.buckets,
            readings: c.limits.readings,
            syntaxDepth: c.limits.syntaxDepth,
            syntaxNodes: c.limits.syntaxNodes,
          });
        } catch (e) {
          if (e instanceof EvidenceCodecError) mFail(e.code);
          throw e;
        }
        body = map([
          ["kind", tstr("gather")],
          ["root", tstr(commandEntity(p.fields, "root"))],
          ["basis", gatherMaterializationBasis(p.fields, snapshot!, program.deltas, c.limits)],
          ["envelope", bstr(envelope)],
          ["transport", tstr(contentAddress(envelope))],
          [
            "hview",
            tstr(contentAddress(materializationHexBytes(hviewCanonicalHex(gathered.hview)))),
          ],
        ]);
      } else {
        const evidence = validateGatherMaterializationEvidence(p.evidenceBody!, c.limits),
          fs = mFields(p.evidenceBody!, [
            "kind",
            "root",
            "basis",
            "envelope",
            "transport",
            "hview",
          ]);
        if (materializationHasMissingReading(evidence.hview)) mFail("missing-reading");
        let value;
        try {
          value = materializationHexBytes(
            viewCanonicalHex(
              resolveView(
                bindReadingVariables(program.selected.reading, program.bindings),
                evidence.hview,
              ),
            ),
          );
        } catch (e) {
          this.inputs.diagnostic(e);
          mFail("execution-failed");
        }
        mLimit(value.length, c.limits.artifactBytes);
        body = map([
          ["kind", tstr("resolve")],
          ["root", tstr(mText(fs.get("root")))],
          ["basis", fs.get("basis")!],
          ["transport", tstr(mId(fs.get("transport")))],
          ["hview", tstr(mId(fs.get("hview")))],
          ["value", bstr(value)],
          ["view", tstr(contentAddress(value))],
        ]);
      }
      mLimit(encode(body).length, c.limits.artifactBytes);
      if (p.verb === "gather") await check();
      return this.outcome(entryId, receivedAt, "completed", body);
    } catch (e) {
      if (e instanceof MaterializationInputError)
        return this.outcome(entryId, receivedAt, "refused", map([["code", tstr(e.code)]]));
      this.inputs.diagnostic(e);
      throw e;
    }
  }
}
