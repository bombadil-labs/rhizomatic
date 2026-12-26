// Store column adapter tests: parity, offline Replay verification, cutoffs, trust choices, multi-container overview and missing revisions.

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, test } from "node:test";
import { Point } from "@noble/ed25519";
import { decodeAssertion, GENERATION, PROFILE, sha256, verifyProof, type Target } from "../src/assertion.ts";
import {
  decideCoverage, encodeRequest, inspectCoverage, inspectRequest, inspectResponse, makeObservation, makeReceipt,
  makeRequest, rowEvidence, type Candidates, type Cutoff, type Request, type RosterEntry, type StrictAnswer,
} from "../src/coverage.ts";
import { exportReplay, inspectFile, type MemberOutcome } from "../src/file.ts";
import { ExecutionLimit } from "../src/limits.ts";
import {
  bindRoot, rootBindingBytes, runCalls, runProgramObserved, selectionGraph,
  type Assignment, type Clock, type ContextColumn, type Decision, type Restriction, type RootColumn, type Selection,
} from "../src/program.ts";
import {
  basisBytes, basisRequest, evaluationInvocation, evaluationRequests, replayBasis, replayEvaluation,
  replayItemBytes, replayItemDigest, replayRecordBasis, replayRecordEntry, replayRecordEvaluation,
  replayRecordReplay, replayRecordRoot, runBasis, runReplay, verifyReplay, type ReplayRecord,
} from "../src/replay.ts";
import { encodeObservation, observationField, resultBytes } from "../src/result.ts";
import {
  localSigner, localStore, storeColumn, type ContainerId, type CoverageSigner, type KeySigner,
  type Store, type StoreColumnConfig,
} from "../src/store.ts";
import { encodeValue, inspectValue, type Value, type ValueInput } from "../src/value.ts";
import { ed25519Signer } from "../src/internal/ed25519.ts";
import { clearProofCache } from "../src/internal/proof.ts";
import { Writer } from "../src/internal/restricted.ts";
import {
  A, a, ar, bs, E, file, K, HEADER_T, hex, INCOMING_T, M as M_BODY, MA, MB, N, O1, O1_PROOF, rec, sha, tx, unhex,
} from "./hand.ts";
import { decl, I_, opd, program, X } from "./policy-fixture.ts";
import { choiceOf, selectionOf } from "./root-fixture.ts";
import { BUDGET, G, REPORT } from "./threshold-fixture.ts";
import { JONE, ONE as ONE_BYTES, PIN, POLICY, TWO as TWO_BYTES } from "./publication-fixture.ts";
import { ONE_PUB } from "./invocation-fixture.ts";
import { bindOf as handoffBind, ruleOf, type Snapshot } from "./handoff-fixture.ts";
import { runPublicCorrect } from "./helpers/public-reads.ts";
import { dOf, rolesOf } from "./helpers/standing.ts";
import { withdrawalContext } from "./replay-fixture.ts";
import { PUBLICATION_PROOF, TWO_CONTEXT } from "./helpers/relay.ts";
import { emptyContext, valueOf } from "./retain-fixture.ts";
import { value } from "./restrictions-helpers.ts";
import { PUBLISHED } from "./trial-handoff-fixture.ts";
import { FORK } from "./trial-fork-fixture.ts";
import {
  BODIES as CONNECT_BODIES, CASE as CONNECT_CASE, CONNECT, bindOf as connectBind, proofBy, SEEDS, signersOf,
} from "./connect-fixture.ts";
import { argsOf as connectArgs, LOOSE } from "./loose-fixture.ts";
import { FILES as CONNECT_FILES } from "./fork-loose-fixture.ts";
import { askHex, CENSUS } from "./census-fixture.ts";
import { READY, wantedHex } from "./ready-fixture.ts";
import { discoverOp, ECHOES, echoes, rolesHex, seedsHex } from "./echoes-fixture.ts";
import { BODY as ROWS_BODY, L0, R0 } from "./rows-fixture.ts";
import { L9, R9, W } from "./inside-fixture.ts";
import { makeBody, makeKey, referenceAnswer, sign, val, withTempDir } from "./helpers/store.ts";

const utf8 = (s: string): Uint8Array => new TextEncoder().encode(s);

function keyFromSeed(seed: Uint8Array): KeySigner & { readonly seed: Uint8Array } {
  const s = ed25519Signer(seed);
  return { seed: new Uint8Array(seed), key: s.key, sign: s.sign };
}
const SIGNER_K = keyFromSeed(unhex(SEEDS.K!));
const SIGNER_J = keyFromSeed(unhex(SEEDS.J!));
const SIGNER_L = keyFromSeed(unhex(SEEDS.L!));
const SIGNER_KJ: CoverageSigner = { issuer: SIGNER_K, observer: SIGNER_J };
type TrustConfig = StoreColumnConfig["trust"];
const TRUST_T: TrustConfig = {
  authority: utf8("T"), choice: Uint8Array.of(1), accepted: [{ issuer: SIGNER_K.key, observer: SIGNER_J.key }],
};

/** Independent deterministic observation token matching chapter 06 §2 for hand-supplied parity runs. */
function deriveToken(q: Request, issuer: Uint8Array, observer: Uint8Array, receiptRef: Uint8Array): Uint8Array {
  return sha256(
    new Writer()
      .head(4, 7).text("rhizomatic.store.observation").head(0, GENERATION).text(PROFILE)
      .bstr(encodeRequest(q)).bstr(issuer).bstr(observer).bstr(receiptRef)
      .finish(),
  );
}

/** Pure in-memory reference column built from raw bodies and proofs (no SQLite, independent of storeColumn). */
function handColumn(
  cfg: StoreColumnConfig,
  rawBodies: readonly Uint8Array[],
  rawProofs: readonly Uint8Array[],
  signer: { readonly issuer: KeySigner & { readonly seed: Uint8Array }; readonly observer: KeySigner & { readonly seed: Uint8Array } },
  unavailableAll = false,
): RootColumn & ContextColumn {
  const bodies = rawBodies.map((bytes) => {
    const d = decodeAssertion(bytes);
    assert.ok(d.ok);
    return { bytes, ref: d.ref, body: d.body };
  });
  const held = new Map<string, Candidates>();
  const evalQ = (q: Request) =>
    inspectRequest(q).index === "all" && unavailableAll ? null : referenceAnswer(q, bodies, rawProofs);

  return {
    name: cfg.name, source: cfg.source, revision: cfg.revision, boundary: cfg.boundary,
    cutoffs: cfg.cutoffs ?? [], generation: GENERATION, profile: PROFILE,
    trust: { authority: cfg.trust.authority, choice: cfg.trust.choice },
    pins(q: Request): readonly RosterEntry[] {
      const a = evalQ(q);
      const r = makeReceipt({ request: q, author: signer.issuer.key, qualification: 1, answer: a === null ? null : a.digest });
      assert.ok(r.ok);
      const rp = sign(r.bytes, "author", signer.issuer.seed);
      const token = deriveToken(q, signer.issuer.key, signer.observer.key, r.ref);
      const o = makeObservation({ request: q, author: signer.observer.key, issuer: signer.issuer.key, token, members: [r.ref] });
      assert.ok(o.ok);
      const op = sign(o.bytes, "author", signer.observer.seed);
      held.set(hex(r.ref), { bodies: [r.bytes], proofs: [rp] });
      held.set(hex(o.ref), { bodies: [o.bytes], proofs: [op] });
      return [{ issuer: signer.issuer.key, pin: { observer: signer.observer.key, observation: o.ref } }];
    },
    lookup: (ref: Uint8Array) => held.get(hex(ref)) ?? null,
    answer(q: Request): StrictAnswer {
      const a = evalQ(q);
      return a === null ? { response: null, candidates: [] } : { response: a.rows, candidates: a.bodies };
    },
  };
}

interface RunSpec {
  readonly label: string;
  readonly selection: Selection;
  readonly args: readonly (readonly [string, Value])[];
  readonly answers: readonly string[];
  readonly candidates: readonly string[];
  readonly batch?: boolean;
  readonly clock?: Clock;
  readonly storeTable: () => readonly (RootColumn & ContextColumn)[];
  readonly handTable: () => readonly (RootColumn & ContextColumn)[];
  readonly assignments: readonly Assignment[];
  readonly restrictions?: readonly Restriction[];
  readonly decide?: (d: Decision) => boolean;
  readonly context?: Value;
  readonly published?: { readonly answer?: string; readonly candidates?: string; readonly basis?: string; readonly invocation?: string };
}

/** Verifies an exportReplay chapter 16 file offline using only exported bytes and pinned observations. */
function verifyExportedOffline(exportedBytes: Uint8Array, record: ReplayRecord, spec: RunSpec): void {
  const inspected = inspectFile(exportedBytes);
  assert.ok(inspected.ok, `${spec.label}: export inspects cleanly`);
  const byDigest = new Map<string, { bytes: Uint8Array; outcome: MemberOutcome }[]>();
  for (const m of inspected.members) {
    const k = sha(m.bytes);
    const list = byDigest.get(k) ?? [];
    list.push({ bytes: m.bytes, outcome: m.outcome });
    byDigest.set(k, list);
  }
  const one = <K extends MemberOutcome["kind"]>(digest: Uint8Array, kind: K): Extract<MemberOutcome, { kind: K }> => {
    const hit = byDigest.get(hex(digest));
    assert.ok(hit !== undefined && hit.length === 1 && hit[0]!.outcome.kind === kind, `${spec.label}: exported ${kind}`);
    return hit[0]!.outcome as Extract<MemberOutcome, { kind: K }>;
  };

  const replayDigest = replayItemDigest(replayRecordReplay(record));
  const replay = one(replayDigest, "replay").item;
  const evaluation = one(replayEvaluation(replay), "evaluation").item;
  const basis = one(replayBasis(replay), "basis").basis;
  const invocation = one(evaluationInvocation(evaluation), "invocation").identity;

  const pins = new Map<string, RosterEntry[]>();
  for (let p = 0; p < evaluationRequests(evaluation); p += 1) {
    const { demand } = replayRecordEntry(record, p);
    const name = basisRequest(basis, p).name;
    pins.set(`${name}\0${hex(encodeRequest(demand.request))}`, inspectCoverage(demand.coverage).issuers.map((i) => ({
      issuer: i.issuer, pin: { observer: i.observer, observation: i.observation.ref },
    })));
  }

  const rootCols: RootColumn[] = spec.storeTable().map((c) => ({
    name: c.name, source: c.source, revision: c.revision, boundary: c.boundary,
    cutoffs: c.cutoffs, generation: c.generation, profile: c.profile, trust: c.trust,
  }));
  const v = verifyReplay(
    replayDigest, replay, evaluation, basis, invocation,
    spec.selection, spec.args, spec.answers, spec.candidates, "replay",
    spec.batch ?? false, spec.clock ?? null, rootCols, spec.assignments, spec.restrictions ?? [],
    spec.decide ?? (() => true), spec.context ?? emptyContext(),
    (col, q) => pins.get(`${rootCols[col]!.name}\0${hex(encodeRequest(q))}`) ?? null,
    (ref) => byDigest.get(hex(ref))?.map((x) => x.bytes) ?? null,
    (pos): StrictAnswer => {
      const req = basisRequest(basis, pos);
      if (req.response.form !== "rows") return { response: null, candidates: [] };
      const refs = new Map<string, Uint8Array>();
      for (const row of inspectValue(req.response.rows).value as readonly ValueInput[]) {
        const vf = (row as readonly (readonly [string, ValueInput])[]).find(([k]) => k === "value")![1] as readonly (readonly [string, ValueInput])[];
        const ref = (vf.find(([k]) => k === "ref")![1] as { readonly address: Uint8Array }).address;
        refs.set(hex(ref), ref);
      }
      return { response: encodeValue(req.response.rows).bytes, candidates: [...refs.values()].flatMap((r) => (byDigest.get(hex(r)) ?? []).map((x) => x.bytes)) };
    },
  );
  assert.equal(v.ok, true, `${spec.label}: verifyReplay succeeds offline`);
}

/** Runs store-backed and hand-supplied at all 4 levels, asserting byte parity, determinism and offline verification. */
function assertFullParity(spec: RunSpec): { readonly record: ReplayRecord; readonly exported: Uint8Array } {
  const graph = selectionGraph(spec.selection);
  const batch = spec.batch ?? false;
  const clock = spec.clock ?? null;
  const restrictions = spec.restrictions ?? [];
  const decide = spec.decide ?? (() => true);
  const ctx = spec.context ?? emptyContext();
  const runLevel = (lvl: "answer" | "candidates", table: readonly (RootColumn & ContextColumn)[]) =>
    batch
      ? runCalls(spec.selection, spec.args, spec.answers, spec.candidates, lvl, true, clock, table, spec.assignments, restrictions, decide).outcome
      : runProgramObserved(graph, spec.args, spec.answers, lvl, clock, table, spec.assignments, restrictions, decide, spec.candidates);

  // Levels 1 & 2: answer and candidates.
  for (const lvl of ["answer", "candidates"] as const) {
    const sr = runLevel(lvl, spec.storeTable());
    const hr = runLevel(lvl, spec.handTable());
    assert.ok(sr.ok && hr.ok, `${spec.label}: ${lvl} succeeds`);
    const sb = resultBytes(encodeObservation(sr.observation));
    assert.deepEqual(sb, resultBytes(encodeObservation(hr.observation)), `${spec.label}: ${lvl} bytes`);
    const pub = spec.published?.[lvl];
    if (pub) assert.equal(sha(sb), pub, `${spec.label}: published ${lvl}`);
  }

  // Level 3: basis.
  const sBas = runBasis(spec.selection, spec.args, spec.answers, spec.candidates, "basis", batch, clock, spec.storeTable(), spec.assignments, restrictions, decide);
  const hBas = runBasis(spec.selection, spec.args, spec.answers, spec.candidates, "basis", batch, clock, spec.handTable(), spec.assignments, restrictions, decide);
  assert.ok(sBas.basis !== null && hBas.basis !== null, `${spec.label}: basis succeeds`);
  assert.deepEqual(basisBytes(sBas.basis), basisBytes(hBas.basis), `${spec.label}: basis bytes`);
  if (spec.published?.basis) assert.equal(sha(basisBytes(sBas.basis)), spec.published.basis, `${spec.label}: published basis`);

  // Level 4: replay (plus second run for determinism).
  const sRep = runReplay(spec.selection, spec.args, spec.answers, spec.candidates, "replay", batch, clock, spec.storeTable(), spec.assignments, restrictions, decide, ctx);
  const hRep = runReplay(spec.selection, spec.args, spec.answers, spec.candidates, "replay", batch, clock, spec.handTable(), spec.assignments, restrictions, decide, ctx);
  assert.ok(sRep.record !== null && hRep.record !== null, `${spec.label}: replay succeeds`);
  const [sRec, hRec] = [sRep.record, hRep.record];

  const sRoot = rootBindingBytes(replayRecordRoot(sRec));
  assert.deepEqual(sRoot, rootBindingBytes(replayRecordRoot(hRec)), `${spec.label}: invocation bytes`);
  if (spec.published?.invocation) assert.equal(sha(sRoot), spec.published.invocation, `${spec.label}: published invocation`);
  assert.deepEqual(basisBytes(replayRecordBasis(sRec)), basisBytes(replayRecordBasis(hRec)), `${spec.label}: replay basis bytes`);
  assert.deepEqual(replayItemBytes(replayRecordEvaluation(sRec)), replayItemBytes(replayRecordEvaluation(hRec)), `${spec.label}: evaluation bytes`);
  assert.deepEqual(replayItemBytes(replayRecordReplay(sRec)), replayItemBytes(replayRecordReplay(hRec)), `${spec.label}: replay bytes`);

  const count = evaluationRequests(replayRecordEvaluation(sRec));
  assert.equal(count, evaluationRequests(replayRecordEvaluation(hRec)), `${spec.label}: request count`);
  for (let p = 0; p < count; p += 1) {
    const sd = replayRecordEntry(sRec, p).demand;
    const hd = replayRecordEntry(hRec, p).demand;
    assert.deepEqual(encodeRequest(sd.request), encodeRequest(hd.request), `${spec.label}: q[${p}]`);
    assert.equal(sd.mode, hd.mode, `${spec.label}: mode[${p}]`);
    assert.deepEqual(inspectCoverage(sd.coverage).issuers, inspectCoverage(hd.coverage).issuers, `${spec.label}: coverage[${p}]`);
    if (sd.mode === "strict" && hd.mode === "strict") {
      const [sr, hr] = [inspectResponse(sd.response), inspectResponse(hd.response)];
      assert.deepEqual(sr.bytes, hr.bytes, `${spec.label}: response[${p}]`);
      assert.deepEqual(sr.digest, hr.digest, `${spec.label}: digest[${p}]`);
      for (let r = 0; r < sr.rows; r += 1) {
        assert.deepEqual(rowEvidence(sd.response, r).body, rowEvidence(hd.response, r).body, `${spec.label}: row[${p}.${r}]`);
      }
    }
  }

  const sRep2 = runReplay(spec.selection, spec.args, spec.answers, spec.candidates, "replay", batch, clock, spec.storeTable(), spec.assignments, restrictions, decide, ctx);
  assert.ok(sRep2.record !== null);
  assert.deepEqual(replayItemBytes(replayRecordReplay(sRep2.record)), replayItemBytes(replayRecordReplay(sRec)), `${spec.label}: deterministic replay`);

  const exp = exportReplay(sRec, () => true);
  assert.ok(exp.ok, `${spec.label}: exportReplay succeeds`);
  verifyExportedOffline(exp.bytes, sRec, spec);
  return { record: sRec, exported: exp.bytes };
}

describe("scene 4: handoff parity (One, Two, Connect, Loose)", () => {
  const ONE_BASES: Record<Snapshot, string> = {
    start: "34844949d673415efa71b63d7ad77590c7ff104eb8c71eef649551537022f90c",
    withdraw: PUBLISHED.basis[1],
    restore: "984b17c7c0fa4928c5b3bc9d1d2a8741ad4658e305517722471b528f1ec1ed81",
  };

  test("One (Start, Withdraw, Restore) and Two (Withdraw): byte parity across all 4 levels and offline Replay verification", () => {
    withTempDir((dir) => {
      const store = localStore(join(dir, "handoff.sqlite"));
      const boundary = Uint8Array.of(1);
      const [cR, cE, cM, cA]: ContainerId[] = ["R", "E", "M", "A"].map((n) => ({ source: utf8(n), boundary }));
      const [aProof, bProof, nProof, mProof, o1Proof] = [file("a-proof.cbor"), file("b-proof.cbor"), file("n-proof.cbor"), file("m-proof.cbor"), unhex(O1_PROOF)];

      const rR = store.importItems(cR!, [O1, o1Proof]);
      const rE = store.importItems(cE!, [E]);
      const rM1 = store.importItems(cM!, [MA, MB, aProof, bProof]);
      const rM2 = store.importItems(cM!, [N, nProof]);
      const rA1 = store.importItems(cA!, []);
      const rA2 = store.importItems(cA!, [M_BODY, mProof]);
      assert.ok(rR.ok && rE.ok && rM1.ok && rM2.ok && rA1.ok && rA2.ok);

      const selOne = selectionOf(hex(ONE_BYTES), [hex(POLICY)], [choiceOf([], JONE, PIN.ONE, ONE_PUB)]);
      const selTwo = selectionOf(hex(TWO_BYTES), [hex(POLICY)]);
      const args: [string, Value][] = [["report", value(REPORT)], ["budget", value(BUDGET)], ["g", value(G[1])]];
      const oneCtx = valueOf(withdrawalContext(PUBLICATION_PROOF));
      const twoCtx = valueOf(TWO_CONTEXT);

      const tables = (snap: Snapshot) => {
        const cfgs: StoreColumnConfig[] = [
          { name: "R", source: cR!.source, revision: rR.revision, boundary, trust: TRUST_T },
          { name: "E", source: cE!.source, revision: rE.revision, boundary, trust: TRUST_T },
          { name: "M", source: cM!.source, revision: snap === "start" ? rM1.revision : rM2.revision, boundary, trust: TRUST_T },
          { name: "A", source: cA!.source, revision: snap === "restore" ? rA2.revision : rA1.revision, boundary, trust: TRUST_T },
        ];
        const raw: [Uint8Array[], Uint8Array[]][] = [
          [[O1], [o1Proof]], [[E], []],
          snap === "start" ? [[MA, MB], [aProof, bProof]] : [[MA, MB, N], [aProof, bProof, nProof]],
          snap === "restore" ? [[M_BODY], [mProof]] : [[], []],
        ];
        return {
          storeTable: () => cfgs.map((c) => storeColumn(store, c, SIGNER_KJ)),
          handTable: () => cfgs.map((c, i) => handColumn(c, raw[i]![0], raw[i]![1], { issuer: SIGNER_K, observer: SIGNER_J })),
          cfgs,
        };
      };

      let withdrawExport: { record: ReplayRecord; exported: Uint8Array } | null = null;
      for (const snap of ["start", "withdraw", "restore"] as const) {
        const t = tables(snap);
        const res = assertFullParity({
          label: `One/${snap}`, selection: selOne, args, answers: ["verdicts"], candidates: ["support"],
          storeTable: t.storeTable, handTable: t.handTable, assignments: handoffBind(), context: oneCtx,
          published: snap === "withdraw"
            ? { answer: PUBLISHED.answer[1], candidates: PUBLISHED.candidates[1], basis: ONE_BASES[snap], invocation: PUBLISHED.invocation[1] }
            : { basis: ONE_BASES[snap], invocation: PUBLISHED.invocation[1] },
        });
        if (snap === "withdraw") withdrawExport = res;
      }

      const tw = tables("withdraw");
      assertFullParity({
        label: "Two/withdraw", selection: selTwo, args, answers: ["verdicts"], candidates: ["support"],
        storeTable: tw.storeTable, handTable: tw.handTable, assignments: handoffBind(), context: twoCtx,
        published: { answer: FORK.twoAnswer[1], candidates: FORK.twoCandidates[1], basis: FORK.twoBasis[1], invocation: FORK.twoRoot[1] },
      });

      store.close();
      verifyExportedOffline(withdrawExport!.exported, withdrawExport!.record, {
        label: "One/withdraw-closed", selection: selOne, args, answers: ["verdicts"], candidates: ["support"],
        storeTable: () => tw.cfgs.map((c) => ({ ...c, cutoffs: [], generation: GENERATION, profile: PROFILE })) as unknown as (RootColumn & ContextColumn)[],
        handTable: () => [], assignments: handoffBind(), context: oneCtx,
      });
    }, "rhiz-s2-");
  });

  test("Connect (01, 05) and Loose (01): byte parity across all 4 levels and offline Replay verification", () => {
    withTempDir((dir) => {
      const store = localStore(join(dir, "tools.sqlite"));
      const boundary = Uint8Array.of(1);
      const loadCase = (caseName: "01" | "05") => {
        const c = CONNECT_CASE[caseName];
        const comps = (["C", "E", "S"] as const).map((name) => {
          const id: ContainerId = { source: utf8(`tools/${name}`), boundary };
          // Skip connect-fixture's unreachable decoy body "t" (Text target with non-null context, invalid under chapter 02).
          const hold = (name === "C" ? c.C : name === "E" ? c.E : ["s"]).filter((n) => n !== "t");
          const bodies = hold.map((n) => CONNECT_BODIES[n]!);
          const proofs = hold.flatMap((n) => signersOf(c, n).map((who) => unhex(proofBy(who, CONNECT_BODIES[n]!))));
          const imp = store.importItems(id, [...bodies, ...proofs]);
          assert.ok(imp.ok);
          return { cfg: { name, source: id.source, revision: imp.revision, boundary, trust: TRUST_T } as StoreColumnConfig, bodies, proofs };
        });
        return {
          storeTable: () => comps.map((x) => storeColumn(store, x.cfg, SIGNER_KJ)),
          handTable: () => comps.map((x) => handColumn(x.cfg, x.bodies, x.proofs, { issuer: SIGNER_K, observer: SIGNER_J })),
        };
      };

      const t01 = loadCase("01");
      assertFullParity({
        label: "Connect/01", selection: selectionOf(CONNECT, []), args: connectArgs(),
        answers: ["answer"], candidates: ["contributors"], storeTable: t01.storeTable, handTable: t01.handTable, assignments: connectBind(),
        published: {
          answer: CONNECT_FILES.connect.items[0]![1], candidates: CONNECT_FILES.connect.items[1]![1],
          invocation: CONNECT_FILES.connect.items[2]![1], basis: CONNECT_FILES.connect.items[4]![1],
        },
      });
      assertFullParity({
        label: "Loose/01", selection: selectionOf(LOOSE, []), args: connectArgs(),
        answers: ["answer"], candidates: ["contributors"], storeTable: t01.storeTable, handTable: t01.handTable, assignments: connectBind(),
        published: {
          answer: CONNECT_FILES.loose.items[0]![1], candidates: CONNECT_FILES.loose.items[1]![1],
          invocation: CONNECT_FILES.loose.items[2]![1], basis: CONNECT_FILES.loose.items[4]![1],
        },
      });
      const t05 = loadCase("05");
      assertFullParity({
        label: "Connect/05", selection: selectionOf(CONNECT, []), args: connectArgs(),
        answers: ["answer"], candidates: ["contributors"], storeTable: t05.storeTable, handTable: t05.handTable, assignments: connectBind(),
        published: { basis: "830dfa76a8f8cd0052c60ec53919ba5a8a73e05f5ba7f44686118ec8a9ed7df1" },
      });
      store.close();
    }, "rhiz-s2-");
  });
});

describe("scene 4: probe and discover parity", () => {
  test("probe (CENSUS unavailable + complete, READY probe+read): never calls answer on probe; full parity", () => {
    withTempDir((dir) => {
      const store = localStore(join(dir, "probe.sqlite"));
      const boundary = Uint8Array.of(1);
      const [cL, cR]: readonly [ContainerId, ContainerId] = [{ source: utf8("L"), boundary }, { source: utf8("R"), boundary }];
      const [bL, bR] = [L9.holds.map((l) => W.body[l]!), R9.holds.map((l) => W.body[l]!)];
      const [rL, rR] = [store.importItems(cL, bL), store.importItems(cR, bR)];
      assert.ok(rL.ok && rR.ok);

      let probeBodyRequests = 0;
      const unavailableStub: Store = {
        ...store,
        query: (qs, opts) => {
          if (opts?.includeBodies) probeBodyRequests += 1;
          return qs.map((q) => (inspectRequest(q).index === "all" ? { kind: "unavailable", qualification: 1 } : store.query([q], opts)[0]!));
        },
      };
      const cfgs: StoreColumnConfig[] = [
        { name: "L", source: cL.source, revision: rL.revision, boundary, trust: TRUST_T },
        { name: "R", source: cR.source, revision: rR.revision, boundary, trust: TRUST_T },
      ];
      const censusSel = selectionOf(CENSUS, []);
      const askVal = valueOf(askHex(true));
      assertFullParity({
        label: "CENSUS/probe-unavailable", selection: censusSel, args: [["ask", askVal]],
        answers: ["reports"], candidates: [], batch: true,
        storeTable: () => cfgs.map((c) => storeColumn(unavailableStub, c, SIGNER_KJ)),
        handTable: () => cfgs.map((c, i) => handColumn(c, i === 0 ? bL : bR, [], { issuer: SIGNER_K, observer: SIGNER_J }, true)),
        assignments: [["u", [0, 1]]],
      });
      assert.equal(probeBodyRequests, 0, "probe never fetches bodies or calls answer");

      assertFullParity({
        label: "CENSUS/probe+read-batch", selection: censusSel, args: [["ask", askVal]],
        answers: ["catalog", "reports"], candidates: ["headers"], batch: true,
        storeTable: () => cfgs.map((c) => storeColumn(store, c, SIGNER_KJ)),
        handTable: () => cfgs.map((c, i) => handColumn(c, i === 0 ? bL : bR, [], { issuer: SIGNER_K, observer: SIGNER_J })),
        assignments: [["u", [0, 1]]],
      });

      assertFullParity({
        label: "READY/probe+read", selection: selectionOf(READY, []), args: [["wanted", valueOf(wantedHex(["a", "f"]))]],
        answers: ["found"], candidates: ["reports", "eligible"],
        storeTable: () => cfgs.map((c) => storeColumn(store, c, SIGNER_KJ)),
        handTable: () => cfgs.map((c, i) => handColumn(c, i === 0 ? bL : bR, [], { issuer: SIGNER_K, observer: SIGNER_J })),
        assignments: [["u", [0, 1]]],
      });
      store.close();
    }, "rhiz-s2-");
  });

  test("discover (ECHOES whole and whole-and-parts): full byte parity and offline Replay verification", () => {
    withTempDir((dir) => {
      const store = localStore(join(dir, "discover.sqlite"));
      const boundary = Uint8Array.of(1);
      const loadPair = (sL: string, sR: string, bL: Uint8Array[], bR: Uint8Array[]) => {
        const [cL, cR]: readonly [ContainerId, ContainerId] = [{ source: utf8(sL), boundary }, { source: utf8(sR), boundary }];
        const [rL, rR] = [store.importItems(cL, bL), store.importItems(cR, bR)];
        assert.ok(rL.ok && rR.ok);
        const cfgs: StoreColumnConfig[] = [
          { name: "L", source: cL.source, revision: rL.revision, boundary, trust: TRUST_T },
          { name: "R", source: cR.source, revision: rR.revision, boundary, trust: TRUST_T },
        ];
        return {
          storeTable: () => cfgs.map((c) => storeColumn(store, c, SIGNER_KJ)),
          handTable: () => cfgs.map((c, i) => handColumn(c, i === 0 ? bL : bR, [], { issuer: SIGNER_K, observer: SIGNER_J })),
        };
      };

      const whole = loadPair("L", "R", L0.holds.map((l) => ROWS_BODY[l]!), R0.holds.map((l) => ROWS_BODY[l]!));
      assertFullParity({
        label: "ECHOES/whole", selection: selectionOf(ECHOES, []),
        args: [["seeds", valueOf(seedsHex(["f"]))], ["roles", valueOf(rolesHex(["quotes", "uses"]))]],
        answers: ["citing"], candidates: ["citations"],
        storeTable: whole.storeTable, handTable: whole.handTable, assignments: [["u", [0, 1]]],
      });

      const parts = loadPair("LP", "RP", L9.holds.map((l) => W.body[l]!), R9.holds.map((l) => W.body[l]!));
      const partsProg = echoes({ found: discoverOp(tx("u"), opd("seeds"), opd("roles"), tx("whole-and-parts")) });
      assertFullParity({
        label: "ECHOES/whole-and-parts", selection: selectionOf(partsProg, []),
        args: [["seeds", valueOf(ar(ar("0d", rec(["ref", "06"])), ar(ar(bs(W.ref.f!)))))], ["roles", valueOf(rolesHex(["uses"]))]],
        answers: ["citing"], candidates: ["citations"],
        storeTable: parts.storeTable, handTable: parts.handTable, assignments: [["u", [0, 1]]],
      });
      store.close();
    }, "rhiz-s2-");
  });
});

describe("carry-over checks on the store path", () => {
  const AUTHOR_KEY_T = rec(["author", "07"]);
  const AUTHOR_PROG = program({
    params: [decl.param("who", "relation", ar("0d", AUTHOR_KEY_T))],
    slots: [decl.slot("s")],
    instructions: [
      decl.ins("r", I_.read("s", "author", opd("who"))),
      decl.ins("ids", I_.project(opd("r", "rows"), X.record(["ref", X.field(X.field(X.row, "value"), "ref")]))),
    ],
    outputs: [
      decl.out("refs", ar("0d", rec(["ref", "06"])), opd("ids", "rows")),
      decl.out("rows", ar("0d", rec(["key", AUTHOR_KEY_T], ["value", HEADER_T])), opd("r", "rows")),
    ],
  });

  test("coverage §3: an expired correction stops suppressing at the same revision", () => {
    withTempDir((dir) => {
      const store = localStore(join(dir, "validity.sqlite"));
      try {
        const id = { source: utf8("run"), boundary: utf8("main") };
        const correction = makeBody({
          author: unhex(K), upper: 10n,
          pointers: [{ role: "negates", target: { kind: "ref", address: unhex(a) }, context: null }],
        });
        const imp = store.importItems(id, [A, correction.bytes]);
        assert.ok(imp.ok);
        const col = storeColumn(store, { ...id, name: "run", revision: imp.revision, trust: TRUST_T }, SIGNER_KJ);
        for (const at of [9n, 10n, null]) {
          const result = runPublicCorrect({
            seeds: dOf(a), roles: rolesOf("negates"), ruleHex: ruleOf([], "suppress"),
            at, columns: [col], S: [0], H: [0], P: [0],
          });
          assert.ok(result.ok);
          assert.deepEqual(encodeValue(result.survivors), encodeValue(at === 10n ? dOf(a) : dOf()), String(at));
        }
      } finally {
        store.close();
      }
    });
  });

  test("demanded read under a nonempty authored-time cutoff at all four levels", () => {
    withTempDir((dir) => {
      const store = localStore(join(dir, "cutoff.sqlite"));
      const alice = makeKey();
      const c: ContainerId = { source: utf8("lab"), boundary: utf8("main") };
      const b1 = makeBody({ author: alice.key, authored: 1_000n, pointers: [{ role: "n", target: { kind: "text", value: "early" }, context: null }] });
      const b2 = makeBody({ author: alice.key, authored: 2_000n, pointers: [{ role: "n", target: { kind: "text", value: "edge" }, context: null }] });
      const b3 = makeBody({ author: alice.key, authored: 3_000n, pointers: [{ role: "n", target: { kind: "text", value: "late" }, context: null }] });
      const b4 = makeBody({ author: alice.key, authored: null, pointers: [{ role: "n", target: { kind: "text", value: "untimed" }, context: null }] });
      const allBodies = [b1.bytes, b2.bytes, b3.bytes, b4.bytes];
      const imp = store.importItems(c, allBodies);
      assert.ok(imp.ok);

      const sel = selectionOf(AUTHOR_PROG, []);
      const whoArg = val({ kind: "set", of: { kind: "record", fields: [["author", { kind: "key" }]] } }, [[["author", { kind: "key", key: alice.key }]]]);
      const cutoffs: Cutoff[] = [[1, 2_000n, false]];
      const cfg: StoreColumnConfig = { name: "S", source: c.source, revision: imp.revision, boundary: c.boundary, cutoffs, trust: TRUST_T };

      const res = assertFullParity({
        label: "cutoff/le-2000-no-untimed", selection: sel, args: [["who", whoArg]],
        answers: ["refs"], candidates: ["rows"],
        storeTable: () => [storeColumn(store, cfg, SIGNER_KJ)],
        handTable: () => [handColumn(cfg, allBodies, [], { issuer: SIGNER_K, observer: SIGNER_J })],
        assignments: [["s", [0]]],
      });
      const rowsReq = basisRequest(replayRecordBasis(res.record), 0);
      assert.equal(rowsReq.response.form, "rows");
      const gotRefs = (inspectValue(rowsReq.response.rows).value as readonly ValueInput[]).map((row) => {
        const vf = (row as readonly (readonly [string, ValueInput])[]).find(([k]) => k === "value")![1] as readonly (readonly [string, ValueInput])[];
        return hex((vf.find(([k]) => k === "ref")![1] as { address: Uint8Array }).address);
      }).sort();
      assert.deepEqual(gotRefs, [hex(b1.ref), hex(b2.ref)].sort());

      const cfgUntimed: StoreColumnConfig = { ...cfg, cutoffs: [[1, 2_000n, true]] };
      const resUntimed = assertFullParity({
        label: "cutoff/le-2000-with-untimed", selection: sel, args: [["who", whoArg]],
        answers: ["refs"], candidates: ["rows"],
        storeTable: () => [storeColumn(store, cfgUntimed, SIGNER_KJ)],
        handTable: () => [handColumn(cfgUntimed, allBodies, [], { issuer: SIGNER_K, observer: SIGNER_J })],
        assignments: [["s", [0]]],
      });
      assert.notDeepEqual(basisBytes(replayRecordBasis(res.record)), basisBytes(replayRecordBasis(resUntimed.record)));
      store.close();
    }, "rhiz-s2-");
  });

  test("varying only the coverage trust choice on an active read (accepted vs not accepted)", () => {
    withTempDir((dir) => {
      const store = localStore(join(dir, "trust.sqlite"));
      const alice = makeKey();
      const c: ContainerId = { source: utf8("lab"), boundary: utf8("main") };
      const b1 = makeBody({ author: alice.key, pointers: [{ role: "n", target: { kind: "text", value: "v1" }, context: null }] });
      const imp = store.importItems(c, [b1.bytes]);
      assert.ok(imp.ok);

      const sel = selectionOf(AUTHOR_PROG, []);
      const graph = selectionGraph(sel);
      const whoArg = val({ kind: "set", of: { kind: "record", fields: [["author", { kind: "key" }]] } }, [[["author", { kind: "key", key: alice.key }]]]);
      const base = { name: "S", source: c.source, revision: imp.revision, boundary: c.boundary };
      const accepted: TrustConfig = { authority: utf8("T"), choice: Uint8Array.of(1), accepted: [{ issuer: SIGNER_K.key, observer: SIGNER_J.key }] };
      const wrongIssuer: TrustConfig = { authority: utf8("T"), choice: Uint8Array.of(2), accepted: [{ issuer: SIGNER_L.key, observer: SIGNER_J.key }] };
      const wrongObserver: TrustConfig = { authority: utf8("T"), choice: Uint8Array.of(3), accepted: [{ issuer: SIGNER_K.key, observer: SIGNER_L.key }] };
      const emptyTrust: TrustConfig = { authority: utf8("T"), choice: Uint8Array.of(4), accepted: [] };
      const colOf = (trust: TrustConfig) => [storeColumn(store, { ...base, trust }, SIGNER_KJ)];

      assert.ok(runProgramObserved(graph, [["who", whoArg]], ["refs"], "answer", null, colOf(accepted), [["s", [0]]], [], () => true, ["rows"]).ok);
      assert.ok(runProgramObserved(graph, [["who", whoArg]], ["refs"], "candidates", null, colOf(accepted), [["s", [0]]], [], () => true, ["rows"]).ok);
      assert.ok(runBasis(sel, [["who", whoArg]], ["refs"], ["rows"], "basis", false, null, colOf(accepted), [["s", [0]]], [], () => true).basis !== null);
      assert.ok(runReplay(sel, [["who", whoArg]], ["refs"], ["rows"], "replay", false, null, colOf(accepted), [["s", [0]]], [], () => true, emptyContext()).record !== null);

      const rootOk = bindRoot(sel, [["who", whoArg]], ["refs"], ["rows"], "replay", false, null, colOf(accepted), [["s", [0]]], [], () => true);
      assert.ok(rootOk.ok);
      for (const bad of [wrongIssuer, wrongObserver, emptyTrust]) {
        const rootBad = bindRoot(sel, [["who", whoArg]], ["refs"], ["rows"], "replay", false, null, colOf(bad), [["s", [0]]], [], () => true);
        assert.ok(rootBad.ok);
        assert.notDeepEqual(rootBindingBytes(rootOk.binding), rootBindingBytes(rootBad.binding));
        for (const r of [
          runProgramObserved(graph, [["who", whoArg]], ["refs"], "answer", null, colOf(bad), [["s", [0]]], [], () => true, ["rows"]),
          runProgramObserved(graph, [["who", whoArg]], ["refs"], "candidates", null, colOf(bad), [["s", [0]]], [], () => true, ["rows"]),
          runBasis(sel, [["who", whoArg]], ["refs"], ["rows"], "basis", false, null, colOf(bad), [["s", [0]]], [], () => true).outcome,
          runReplay(sel, [["who", whoArg]], ["refs"], ["rows"], "replay", false, null, colOf(bad), [["s", [0]]], [], () => true, emptyContext()).outcome,
        ]) {
          assert.equal(r.ok, false);
          assert.equal(r.reason, "incomplete");
          assert.deepEqual(r.site, [["instructions", 0]]);
        }
      }
      store.close();
    }, "rhiz-s2-");
  });
});

describe("scene 5: director overview across eng (rev 1) and res (rev 2)", () => {
  const V = X.field(X.row, "value");
  const DIRECTOR_PROG = program({
    params: [decl.param("keys", "relation", ar("0d", INCOMING_T.t))],
    slots: [decl.slot("both"), decl.slot("eng"), decl.slot("res")],
    instructions: [
      decl.ins("u", I_.read("both", "incoming", opd("keys"))),
      decl.ins("e", I_.read("eng", "incoming", opd("keys"))),
      decl.ins("r", I_.read("res", "incoming", opd("keys"))),
      decl.ins("merged", I_.project(opd("u", "rows"), X.record(["position", X.field(V, "position")], ["ref", X.field(V, "ref")], ["role", X.field(V, "role")]))),
      decl.ins("ep", I_.project(opd("e", "rows"), X.record(["lab", X.literal("02", tx("eng"))], ["position", X.field(V, "position")], ["ref", X.field(V, "ref")], ["role", X.field(V, "role")]))),
      decl.ins("rp", I_.project(opd("r", "rows"), X.record(["lab", X.literal("02", tx("res"))], ["position", X.field(V, "position")], ["ref", X.field(V, "ref")], ["role", X.field(V, "role")]))),
      decl.ins("labeled", ar(tx("union"), opd("ep", "rows"), opd("rp", "rows"))),
    ],
    outputs: [
      decl.out("overview", ar("0d", rec(["position", "01"], ["ref", "06"], ["role", "02"])), opd("merged", "rows")),
      decl.out("byLab", ar("0d", rec(["lab", "02"], ["position", "01"], ["ref", "06"], ["role", "02"])), opd("labeled", "rows")),
    ],
  });

  test("union slot vs two separate slots: distinct coverage, lab provenance kept in two-slot form, store unchanged", () => {
    withTempDir((dir) => {
      const dbPath = join(dir, "director.sqlite");
      const store = localStore(dbPath);
      const engSigner: CoverageSigner = { issuer: makeKey(), observer: makeKey() };
      const resSigner: CoverageSigner = { issuer: makeKey(), observer: makeKey() };
      const [engAuthor, resAuthor] = [makeKey(), makeKey()];

      const topic: Target = { kind: "entity", name: utf8("milestone-q4") };
      const engOnly = makeBody({ author: engAuthor.key, pointers: [{ role: "status", target: topic, context: null }] });
      const shared = makeBody({ author: engAuthor.key, pointers: [{ role: "review", target: topic, context: null }] });
      const resRev1 = makeBody({ author: resAuthor.key, pointers: [{ role: "note", target: { kind: "text", value: "early" }, context: null }] });
      const resRev2 = makeBody({ author: resAuthor.key, pointers: [{ role: "finding", target: topic, context: null }] });

      const engId: ContainerId = { source: utf8("bombadil"), boundary: utf8("eng") };
      const resId: ContainerId = { source: utf8("bombadil"), boundary: utf8("res") };
      const engR1 = store.importItems(engId, [engOnly.bytes, shared.bytes, sign(engOnly.bytes, "author", engAuthor.seed)]);
      const resR1 = store.importItems(resId, [resRev1.bytes]);
      const resR2 = store.importItems(resId, [resRev2.bytes, shared.bytes, sign(resRev2.bytes, "author", resAuthor.seed)]);
      assert.ok(engR1.ok && resR1.ok && resR2.ok && engR1.rev === 1 && resR2.rev === 2);

      const headEngBefore = store.head(engId);
      const headResBefore = store.head(resId);
      const dbBytesBefore = readFileSync(dbPath);
      const walPath = `${dbPath}-wal`;
      const walBytesBefore = existsSync(walPath) ? readFileSync(walPath) : null;
      const countRows = () => {
        const ro = new DatabaseSync(dbPath, { readOnly: true });
        try {
          return ["containers", "revisions", "bodies", "proofs", "container_bodies", "container_proofs"].map((t) =>
            Number((ro.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n));
        } finally { ro.close(); }
      };
      const countsBefore = countRows();

      const sel = selectionOf(DIRECTOR_PROG, []);
      const keysArg = val({ kind: "set", of: { kind: "record", fields: [["target", { kind: "target" }]] } }, [[["target", topic]]]);
      const makeCols = () => [
        storeColumn(store, {
          name: "eng", source: engId.source, revision: engR1.revision, boundary: engId.boundary,
          trust: { authority: utf8("director"), choice: utf8("eng-v1"), accepted: [{ issuer: engSigner.issuer.key, observer: engSigner.observer.key }] },
        }, engSigner),
        storeColumn(store, {
          name: "res", source: resId.source, revision: resR2.revision, boundary: resId.boundary,
          trust: { authority: utf8("director"), choice: utf8("res-v1"), accepted: [{ issuer: resSigner.issuer.key, observer: resSigner.observer.key }] },
        }, resSigner),
      ];
      const assignments: Assignment[] = [["both", [0, 1]], ["eng", [0]], ["res", [1]]];

      const rUnion = runReplay(sel, [["keys", keysArg]], ["overview"], [], "replay", false, null, makeCols(), assignments, [], () => true, emptyContext());
      const rSplit = runReplay(sel, [["keys", keysArg]], ["byLab"], [], "replay", false, null, makeCols(), assignments, [], () => true, emptyContext());
      assert.ok(rUnion.record !== null && rUnion.outcome.ok && rSplit.record !== null && rSplit.outcome.ok);

      const issuersOf = (rec: ReplayRecord) => [0, 1].map((p) => [
        basisRequest(replayRecordBasis(rec), p).name,
        hex(inspectCoverage(replayRecordEntry(rec, p).demand.coverage).issuers[0]!.issuer),
      ] as const);
      assert.deepEqual(issuersOf(rUnion.record), [["eng", hex(engSigner.issuer.key)], ["res", hex(resSigner.issuer.key)]]);
      assert.deepEqual(issuersOf(rSplit.record), [["eng", hex(engSigner.issuer.key)], ["res", hex(resSigner.issuer.key)]]);

      for (const [label, ans, rec] of [["director/union", "overview", rUnion.record], ["director/two-slots", "byLab", rSplit.record]] as const) {
        const exp = exportReplay(rec, () => true);
        assert.ok(exp.ok);
        verifyExportedOffline(exp.bytes, rec, {
          label, selection: sel, args: [["keys", keysArg]], answers: [ans], candidates: [], storeTable: makeCols, handTable: () => [], assignments,
        });
      }

      const getField = (row: ValueInput, name: string) => (row as readonly (readonly [string, ValueInput])[]).find(([k]) => k === name)![1];
      const rowsU = inspectValue(observationField(rUnion.outcome.observation, "answer", 0).value).value as readonly ValueInput[];
      const rowsS = inspectValue(observationField(rSplit.outcome.observation, "answer", 0).value).value as readonly ValueInput[];
      assert.equal(rowsU.length, 3, "union coalesces shared assertion into 3 rows without lab provenance");
      assert.equal(rowsS.length, 4, "two-slot form keeps both eng and res rows for shared assertion");
      assert.deepEqual(
        rowsS.map((r) => [(getField(r, "lab") as { value: string }).value, hex((getField(r, "ref") as { address: Uint8Array }).address)]).sort(),
        [["eng", hex(engOnly.ref)], ["eng", hex(shared.ref)], ["res", hex(resRev2.ref)], ["res", hex(shared.ref)]].sort(),
      );

      assert.deepEqual(store.head(engId), headEngBefore);
      assert.deepEqual(store.head(resId), headResBefore);
      assert.deepEqual(countRows(), countsBefore);
      assert.deepEqual(readFileSync(dbPath), dbBytesBefore);
      assert.deepEqual(existsSync(walPath) ? readFileSync(walPath) : null, walBytesBefore);
      store.close();
    }, "rhiz-s2-");
  });
});

describe("missing means incomplete and adapter boundaries", () => {
  const REF_KEYS_T = ar("0d", rec(["ref", "06"]));
  const READ_AND_PROBE = program({
    params: [decl.param("k", "relation", REF_KEYS_T)],
    slots: [decl.slot("u")],
    instructions: [
      decl.ins("p", ar(tx("probe"), tx("u"), tx("body"), opd("k"))),
      decl.ins("r", I_.read("u", "body", opd("k"))),
    ],
    outputs: [
      decl.out("probed", ar("0d", rec(["component", "02"], ["disposition", "02"], ["key", rec(["ref", "06"])], ["qualification", "02"])), opd("p", "rows")),
      decl.out("bodies", ar("0d", rec(["key", rec(["ref", "06"])], ["value", HEADER_T])), opd("r", "rows")),
    ],
  });

  test("uncommitted revision and unknown container stop as incomplete on read, probe and union slots", () => {
    withTempDir((dir) => {
      const store = localStore(join(dir, "missing.sqlite"));
      const b = makeBody({ author: makeKey().key, pointers: [{ role: "n", target: { kind: "text", value: "x" }, context: null }] });
      const eng: ContainerId = { source: utf8("bombadil"), boundary: utf8("eng") };
      const imp = store.importItems(eng, [b.bytes]);
      assert.ok(imp.ok);

      const graph = selectionGraph(selectionOf(READ_AND_PROBE, []));
      const kArg = val({ kind: "set", of: { kind: "record", fields: [["ref", { kind: "ref" }]] } }, [[["ref", { kind: "ref", address: b.ref }]]]);
      const validCol = () => storeColumn(store, { name: "eng", source: eng.source, revision: imp.revision, boundary: eng.boundary, trust: TRUST_T }, SIGNER_KJ);
      const missingRev = () => storeColumn(store, { name: "eng", source: eng.source, revision: new Uint8Array(32).fill(0xee), boundary: eng.boundary, trust: TRUST_T }, SIGNER_KJ);
      const missingCont = () => storeColumn(store, { name: "ghost", source: utf8("unknown"), revision: imp.revision, boundary: utf8("none"), trust: TRUST_T }, SIGNER_KJ);

      for (const [label, col] of [["uncommitted revision", missingRev], ["unknown container", missingCont]] as const) {
        for (const out of ["bodies", "probed"] as const) {
          const r = runProgramObserved(graph, [["k", kArg]], [out], "answer", null, [col()], [["u", [0]]], [], () => true);
          assert.equal(r.ok, false, `${label} ${out}`);
          assert.equal(r.reason, "incomplete", `${label} ${out}`);
        }
      }
      const unionMissing = runProgramObserved(graph, [["k", kArg]], ["bodies"], "answer", null, [validCol(), missingCont()], [["u", [0, 1]]], [], () => true);
      assert.equal(unionMissing.ok, false);
      assert.equal(unionMissing.reason, "incomplete");

      // Construction validation: unknown limit key and duplicate issuer in accepted fail immediately.
      assert.throws(() => storeColumn(store, {
        name: "eng", source: eng.source, revision: imp.revision, boundary: eng.boundary, trust: TRUST_T, limits: { bogus: 1 } as never,
      }, SIGNER_KJ), TypeError);
      assert.throws(() => storeColumn(store, {
        name: "eng", source: eng.source, revision: imp.revision, boundary: eng.boundary,
        trust: { authority: utf8("T"), choice: Uint8Array.of(1), accepted: [{ issuer: SIGNER_K.key, observer: SIGNER_J.key }, { issuer: SIGNER_K.key, observer: SIGNER_L.key }] },
      }, SIGNER_KJ), TypeError);

      // Foreign container and revision checks on direct pins(q) and answer(q), plus config.limits reaching answer(q).
      const other: ContainerId = { source: eng.source, boundary: utf8("other") };
      const impOther = store.importItems(other, [b.bytes]);
      const impRev2 = store.importItems(eng, [makeBody({ author: makeKey().key, pointers: [{ role: "n", target: { kind: "text", value: "y" }, context: null }] }).bytes]);
      assert.ok(impOther.ok && impRev2.ok);

      let foreignQueries = 0;
      const countingStore: Store = {
        ...store,
        query: (qs, opts) => { foreignQueries += 1; return store.query(qs, opts); },
      };
      const seenMessages: number[] = [];
      const [srcBuf, revBuf] = [new Uint8Array(eng.source), new Uint8Array(imp.revision)];
      const col = storeColumn(countingStore, { name: "eng", source: srcBuf, revision: revBuf, boundary: eng.boundary, trust: TRUST_T }, {
        issuer: { key: SIGNER_K.key, sign: (m) => { seenMessages.push(m.length); return SIGNER_K.sign(m); } },
        observer: { key: SIGNER_J.key, sign: (m) => { seenMessages.push(m.length); return SIGNER_J.sign(m); } },
      });
      srcBuf.fill(0);
      revBuf.fill(0);
      assert.equal(col.lookup(new Uint8Array(32).fill(0xaa)), null);

      const mkBodyQ = (source: Uint8Array, revision: Uint8Array, boundary: Uint8Array) => {
        const r = makeRequest({
          generation: GENERATION, profile: PROFILE, source, revision, boundary, cutoffs: [], at: null, index: "body",
          key: val({ kind: "record", fields: [["ref", { kind: "ref" }]] }, [["ref", { kind: "ref", address: b.ref }]]),
        });
        assert.ok(r.ok);
        return r.request;
      };
      const qSelf = mkBodyQ(eng.source, imp.revision, eng.boundary);
      const qOtherBoundaryOnly = mkBodyQ(eng.source, imp.revision, other.boundary);
      const qOtherRevOnly = mkBodyQ(eng.source, impRev2.revision, eng.boundary);
      const qOtherCommitted = mkBodyQ(other.source, impOther.revision, other.boundary);

      // Direct pins(q) for another boundary or another revision returns a null pin, queries nothing and signs nothing.
      assert.equal(col.pins(qOtherBoundaryOnly)[0]!.pin, null);
      assert.equal(col.pins(qOtherRevOnly)[0]!.pin, null);
      assert.equal(foreignQueries, 0);
      assert.equal(seenMessages.length, 0);

      // Direct answer(q) for a foreign committed container returns no response.
      assert.deepEqual(col.answer!(qOtherCommitted), { response: null, candidates: [] });
      assert.equal(foreignQueries, 0);

      // Matching q queries the store and signs both receipt and observation (97-octet messages).
      assert.ok(col.pins(qSelf)[0]!.pin !== null);
      assert.equal(foreignQueries, 1);
      assert.deepEqual(seenMessages, [97, 97]);

      // config.limits reaches answer(q): a low outputOctets limit stops the query with ExecutionLimit.
      const tight = storeColumn(store, {
        name: "eng", source: eng.source, revision: imp.revision, boundary: eng.boundary, trust: TRUST_T, limits: { outputOctets: 8 },
      }, SIGNER_KJ);
      assert.throws(() => tight.answer!(qSelf), ExecutionLimit);

      // Bad coverage keys: non-prime-order keys fail at construction; mismatched (key, sign) pairs fail on first pin with nothing held.
      const badKeys = [
        new Uint8Array(32),
        Uint8Array.from([1, ...new Array(31).fill(0)]),
        unhex("5ca7ced5657291c4cb376e2929ebbb0747dee3aee81452ea424f42974f81fdba"),
      ];
      for (const badKey of badKeys) {
        assert.throws(() => storeColumn(store, {
          name: "eng", source: eng.source, revision: imp.revision, boundary: eng.boundary, trust: TRUST_T,
        }, { issuer: { key: badKey, sign: SIGNER_K.sign }, observer: SIGNER_J }), TypeError);
        assert.throws(() => storeColumn(store, {
          name: "eng", source: eng.source, revision: imp.revision, boundary: eng.boundary, trust: TRUST_T,
        }, { issuer: SIGNER_K, observer: { key: badKey, sign: SIGNER_J.sign } }), TypeError);
      }

      const mismatchIssuer = storeColumn(store, {
        name: "eng", source: eng.source, revision: imp.revision, boundary: eng.boundary, trust: TRUST_T,
      }, { issuer: { key: SIGNER_K.key, sign: SIGNER_J.sign }, observer: SIGNER_J });
      assert.throws(() => mismatchIssuer.pins(qSelf), /a generated proof failed its own check/);
      assert.throws(() => runReplay(
        selectionOf(READ_AND_PROBE, []), [["k", kArg]], ["bodies"], [], "replay", false, null, [mismatchIssuer], [["u", [0]]], [], () => true, emptyContext(),
      ), /a generated proof failed its own check/);

      const mismatchObserver = storeColumn(store, {
        name: "eng", source: eng.source, revision: imp.revision, boundary: eng.boundary, trust: TRUST_T,
      }, { issuer: SIGNER_K, observer: { key: SIGNER_J.key, sign: SIGNER_K.sign } });
      assert.throws(() => mismatchObserver.pins(qSelf), /a generated proof failed its own check/);

      // A signer returning wrong-length or malformed 64-byte output is refused before anything enters held.
      const shortSigCol = storeColumn(store, {
        name: "eng", source: eng.source, revision: imp.revision, boundary: eng.boundary, trust: TRUST_T,
      }, { issuer: { key: SIGNER_K.key, sign: () => new Uint8Array(63) }, observer: SIGNER_J });
      assert.throws(() => shortSigCol.pins(qSelf), TypeError);

      const zeroSigCol = storeColumn(store, {
        name: "eng", source: eng.source, revision: imp.revision, boundary: eng.boundary, trust: TRUST_T,
      }, { issuer: { key: SIGNER_K.key, sign: () => new Uint8Array(64) }, observer: SIGNER_J });
      assert.throws(() => zeroSigCol.pins(qSelf), /a generated proof failed its own check/);

      // Non-local signer that is right on call 1 and wrong on call 2+ (both key-J and flipped-bit-in-S variants) must throw with nothing held or exported.
      const b2 = makeBody({ author: makeKey().key, pointers: [{ role: "n", target: { kind: "text", value: "z" }, context: null }] });
      const imp2 = store.importItems(eng, [b2.bytes]);
      assert.ok(imp2.ok);
      const q1 = mkBodyQ(eng.source, imp2.revision, eng.boundary);
      const q2 = makeRequest({
        generation: GENERATION, profile: PROFILE, source: eng.source, revision: imp2.revision, boundary: eng.boundary,
        cutoffs: [], at: null, index: "body",
        key: val({ kind: "record", fields: [["ref", { kind: "ref" }]] }, [["ref", { kind: "ref", address: b2.ref }]]),
      });
      assert.ok(q2.ok);
      const twoKeysArg = val(
        { kind: "set", of: { kind: "record", fields: [["ref", { kind: "ref" }]] } },
        [[["ref", { kind: "ref", address: b.ref }]], [["ref", { kind: "ref", address: b2.ref }]]],
      );
      const locK = localSigner(unhex(SEEDS.K!));
      const locJ = localSigner(unhex(SEEDS.J!));

      for (const [label, badSign] of [
        ["key-J-on-call-2", (m: Uint8Array) => SIGNER_J.sign(m)],
        ["flipped-S-on-call-2", (m: Uint8Array) => { const s = SIGNER_K.sign(m); s[63] = s[63]! ^ 0x01; return s; }],
      ] as const) {
        let issuerCalls = 0;
        const flakyIssuer: KeySigner = { key: locK.key, sign: (m) => (++issuerCalls === 1 ? SIGNER_K.sign(m) : badSign(m)) };
        const flakyCol = storeColumn(store, {
          name: "eng", source: eng.source, revision: imp2.revision, boundary: eng.boundary, trust: TRUST_T,
        }, { issuer: flakyIssuer, observer: locJ });
        const pin1 = flakyCol.pins(q1);
        assert.ok(pin1[0]!.pin !== null, `${label}: call 1 succeeds`);
        assert.throws(() => flakyCol.pins(q2.request), /a generated proof failed its own check/, `${label}: call 2 throws`);

        // Full runReplay with the same right-once-wrong-after non-local signer throws before producing any record or export.
        let runCallsCount = 0;
        const flakyForRun = storeColumn(store, {
          name: "eng", source: eng.source, revision: imp2.revision, boundary: eng.boundary, trust: TRUST_T,
        }, { issuer: { key: locK.key, sign: (m) => (++runCallsCount === 1 ? SIGNER_K.sign(m) : badSign(m)) }, observer: locJ });
        assert.throws(() => runReplay(
          selectionOf(READ_AND_PROBE, []), [["k", twoKeysArg]], ["bodies"], [], "replay", false, null,
          [flakyForRun], [["u", [0]]], [], () => true, emptyContext(),
        ), /a generated proof failed its own check/, `${label}: runReplay must throw`);
      }

      // Same-shape non-local observer right on call 1 and wrong on call 2 also throws.
      let obsCalls = 0;
      const flakyObsCol = storeColumn(store, {
        name: "eng", source: eng.source, revision: imp2.revision, boundary: eng.boundary, trust: TRUST_T,
      }, { issuer: locK, observer: { key: locJ.key, sign: (m) => (++obsCalls === 1 ? SIGNER_J.sign(m) : SIGNER_K.sign(m)) } });
      assert.ok(flakyObsCol.pins(q1)[0]!.pin !== null);
      assert.throws(() => flakyObsCol.pins(q2.request), /a generated proof failed its own check/);

      // Offline verification in the same process still runs Ed25519 on exported coverage proofs (never reuses storeColumn's self-signed fast path).
      const okReplay = runReplay(
        selectionOf(READ_AND_PROBE, []), [["k", kArg]], ["bodies"], [], "replay", false, null, [validCol()], [["u", [0]]], [], () => true, emptyContext(),
      );
      assert.ok(okReplay.outcome.ok && okReplay.record !== null);
      const entry0 = replayRecordEntry(okReplay.record, 0).demand;
      assert.equal(entry0.mode, "strict");
      const covIssuer = inspectCoverage(entry0.coverage).issuers[0]!;
      assert.ok(covIssuer.receipt !== null);
      assert.equal(verifyProof(covIssuer.observation.bytes, covIssuer.observation.proofs[0]!).ok, true);
      assert.equal(verifyProof(covIssuer.receipt.bytes, covIssuer.receipt.proofs[0]!).ok, true);
      const badObsProof = new Uint8Array(covIssuer.observation.proofs[0]!);
      badObsProof[badObsProof.length - 1] = badObsProof[badObsProof.length - 1]! ^ 0x01;
      assert.equal(verifyProof(covIssuer.observation.bytes, badObsProof).ok, false);

      store.close();
    }, "rhiz-s2-");
  });

  test("per-column self-signed registry is bound strictly to one lookup identity", (t) => {
    withTempDir((dir) => {
      const store = localStore(join(dir, "reg.sqlite"));
      const b = makeBody({ author: makeKey().key, pointers: [{ role: "n", target: { kind: "text", value: "x" }, context: null }] });
      const eng: ContainerId = { source: utf8("bombadil"), boundary: utf8("eng") };
      const imp = store.importItems(eng, [b.bytes]);
      assert.ok(imp.ok);
      const q = makeRequest({
        generation: GENERATION, profile: PROFILE, source: eng.source, revision: imp.revision, boundary: eng.boundary,
        cutoffs: [], at: null, index: "body",
        key: val({ kind: "record", fields: [["ref", { kind: "ref" }]] }, [["ref", { kind: "ref", address: b.ref }]]),
      });
      assert.ok(q.ok);

      const locK = localSigner(unhex(SEEDS.K!));
      const locJ = localSigner(unhex(SEEDS.J!));
      const colA = storeColumn(store, { name: "eng", source: eng.source, revision: imp.revision, boundary: eng.boundary, trust: TRUST_T }, { issuer: locK, observer: locJ });
      const rosterA = colA.pins(q.request);
      assert.ok(rosterA[0]!.pin !== null);

      clearProofCache();
      t.after(clearProofCache);
      const mock = t.mock.method(Point, "fromBytes", () => { throw new Error("bad point: y not sqrt"); });
      try {
        // Presenting colA's held proof through colA.lookup skips checkProof and succeeds.
        const viaA = decideCoverage(q.request, rosterA, colA.lookup);
        assert.equal(viaA.ok, true, "colA.lookup should reuse colA's self-signed proof");

        // Presenting the exact same proof through a different lookup (column B's / wrapper lookup) must verify in full and fail under mocked Point.fromBytes.
        const lookupB = (ref: Uint8Array) => colA.lookup(ref);
        const viaB = decideCoverage(q.request, rosterA, lookupB);
        assert.equal(viaB.ok, false, "another lookup presenting colA's proof must run full Ed25519 verification");
        assert.equal(viaB.reason, "incomplete");
      } finally {
        mock.mock.restore();
        store.close();
      }
    }, "rhiz-reg-");
  });
});
