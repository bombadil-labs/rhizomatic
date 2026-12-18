// Slice 4.17 (docs/alg2/4-17-retain-replay.md), evidence 6: one small named test per fault of the
// brief, so that each disposable mutant can be run against its own test alone. Each expectation is
// a published value of vectors/alg2/replay.md or the hand encoder's item, derived before the run.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { inspectCoverage } from "../src/coverage.ts";
import { rootBindingBytes, rootBindingSelection } from "../src/root.ts";
import { selectionLinks } from "../src/publication.ts";
import { evaluationRevision, evaluationRevisions, replayItemBytes } from "../src/replay.ts";
import { replayRecordEntry, replayRecordEvaluation, replayRecordOccurrences, replayRecordReplay, replayRecordRoot, ReplayRecord, RetainWork } from "../src/retain.ts";
import { ProduceWork, runBasis } from "../src/produce.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import type { Decision } from "../src/program.ts";
import { ar, bs, hex, sha, tx, unhex } from "./hand.ts";
import { choiceOf, col, FILTER, FILTER_PIN, K_FILTER, K_FILTER_REF, pairValue, RELAY, RELAY_LABELS, selectionOf } from "./root-fixture.ts";
import { P as P_BYTES, JONE, PIN, POLICY, ONE as ONE_BYTES } from "./publication-fixture.ts";
import { ONE_PUB, R_ARG } from "./invocation-fixture.ts";
import { bindOf, labOf, tableOf as labTableOf } from "./handoff-fixture.ts";
import { BUDGET, G, REPORT } from "./threshold-fixture.ts";
import { value } from "./restrictions-helpers.ts";
import type { Call } from "./policy-fixture.ts";
import { evaluationHex, FIVE, handoffFile, replayHex, TWO, TWO_EVALUATION_PUBLISHED, TWO_REPLAY_PUBLISHED, TWO_SPEC, WITHDRAW, withdrawalContext, X, Y } from "./replay-fixture.ts";
import { fileMembers } from "./replay-fixture.ts";
import { produce } from "./produce-fixture.ts";
import { checkRecord, retain, valueOf, type RetainInputs } from "./retain-fixture.ts";
import { drive, four, lowered, nineInputs, nineSpec, numberRecord, numInputs, p1, rColumn, rInputs, two, X2, Z } from "./retain-cases.ts";

const site = (r: { ok: boolean; reason?: string; site?: unknown }) => (r.ok ? "ok" : `${r.reason} ${JSON.stringify(r.site)}`);
const evaluationOf = (p: { r: { record: unknown } }) => hex(replayItemBytes(replayRecordEvaluation(p.r.record as ReplayRecord)));

// Relay at 1200 with C through position 0 (replay §10).
const quiet = (spec: Parameters<typeof col>[0]) => {
  const never = () => {
    throw new Error(`a route of ${spec.name} was called`);
  };
  return { ...col(spec), pins: never, lookup: never, answer: never };
};
const reviewed = ar(ar("0e", ar(ar(tx("reviewed"), ar("0f", ar("03", "00"))))),
  ar(ar(ar(tx("text/plain"), bs(Buffer.from("verified publication authorship", "ascii").toString("hex"))), "f5")));
const relay = (o: { context?: string; extra?: boolean; decide?: (d: Decision) => boolean; digits?: readonly number[] } = {}): RetainInputs => {
  const digits = o.digits ?? [1, 2, 0, 0];
  return {
    selection: () => selectionOf(RELAY, [FILTER], [choiceOf([0n], K_FILTER, FILTER_PIN, K_FILTER_REF)]),
    args: () => [["z", pairValue("8200f4")], ["r", pairValue(R_ARG)]],
    answers: digits.flatMap((d, k) => (d === 1 ? [RELAY_LABELS[k]!] : [])), candidates: digits.flatMap((d, k) => (d === 2 ? [RELAY_LABELS[k]!] : [])),
    clock: 0n,
    table: () => [
      quiet({ name: "A", source: "53", revision: "11", boundary: "01", choice: "07" }),
      quiet({ name: "B", source: "53", revision: "11", boundary: "02", choice: "07" }),
      quiet({ name: "C", source: "53", revision: "11", boundary: "03", cutoffs: [[1, -1n, false]], choice: "07" }),
      ...(o.extra === true ? [quiet({ name: "D", source: "53", revision: "99", boundary: "04", choice: "07" })] : []),
    ],
    assignments: [["s", [0, [1, 0]]]], restrictions: [[[1], 0, [[0, 2]]]],
    ...(o.context === undefined ? {} : { context: () => valueOf(o.context!) }),
    ...(o.decide === undefined ? {} : { decide: o.decide }),
  };
};
const RELAY_EMPTY = "51bbd88eb284a627ca4ae1308116181ddd8185c1fb617bad60c44854fe1645fb";
const RELAY_REVIEWED = "3bbc45c902e06c9b14f67e8b435e9763e6a7f4697dadc5c181c439ac89ee0849";
const RELAY_ROOT = "60ea568ce34beb0e213ee2aeceb337e0434b9237c49e2e60a1840272802897f7";

const one = (): RetainInputs => ({
  selection: () => selectionOf(hex(ONE_BYTES), [hex(POLICY)], [choiceOf([], JONE, PIN.ONE, ONE_PUB)]),
  args: () => [["report", value(REPORT)], ["budget", value(BUDGET)], ["g", value(G[1])]],
  answers: ["verdicts"], candidates: ["support"], table: (log) => labTableOf(labOf("withdraw"), log as Call[]), assignments: bindOf(),
  context: () => valueOf(withdrawalContext(hex(handoffFile("publication-proof.cbor")))),
});
const MEMBER_51 = () => hex(fileMembers(handoffFile("withdrawal.cbor"))[WITHDRAW.evaluation.member]!.member);

describe("probes: binding, decisions and assembly", () => {
  test("probe: bind twice", () => {
    const p = retain(two());
    assert.ok(p.r.outcome.ok);
    const q = produce({ ...two(), level: "replay" });
    assert.deepEqual([p.seen.length, p.meter.executions, p.meter.produce.root.bindings, p.meter.produce.root.roots, p.meter.produce.root.program.executionDecisions],
      [q.seen.length, 1, 1, 1, 1]);
  });
  test("probe: read a route again", () => {
    const p = retain(two());
    const q = produce({ ...two(), level: "replay" });
    assert.deepEqual(p.log, q.log);
    assert.equal(p.log.length, 4);
  });
  test("probe: skip an idle denial", () => {
    const deny = (d: Decision) => !(d.kind === "slot" && JSON.stringify(d.path) === "[1]");
    const p = retain(relay({ decide: deny }));
    assert.equal(site(p.r.outcome as never), `invalid-binding [["instructions",1],["slots",0]]`);
    assert.equal(p.r.record, null);
  });
  test("probe: ask for recordCalls", () => {
    const p = retain(two());
    const e = p.seen[0] as Decision & { kind: "execution" };
    assert.deepEqual([e.kind, e.level, Object.hasOwn(e, "recordCalls")], ["execution", "replay", false]);
  });
  test("probe: keep evidence on refusal", () => {
    const p = retain(rInputs(rColumn("L", { cProofs: [] })));
    assert.equal(site(p.r.outcome as never), `incomplete [["instructions",0]]`);
    assert.deepEqual(Object.keys(p.r), ["outcome", "basis", "links", "record"]);
    assert.deepEqual([p.r.basis, p.r.links, p.r.record], [null, null, null]);
    assert.deepEqual(Object.keys(p.r.outcome).sort(), ["observation", "ok", "reason", "site"]);
  });
  test("probe: assemble before success", () => {
    const p = retain(rInputs(rColumn("L", { cProofs: [] })));
    assert.equal(p.r.outcome.ok, false);
    assert.deepEqual([p.meter.assemblies, p.meter.columns, p.meter.names, p.meter.entries, p.meter.appearances, p.meter.items], [0, 0, 0, 0, 0, 0]);
  });
  test("probe: let 4.10 issue Replay", () => {
    const b = runBasis(selectionOf(hex(P_BYTES), []), [["r", pairValue(R_ARG)]], ["keep"], [], "replay", false, null, [], [], [], () => true);
    assert.ok(b.outcome.ok);
    assert.deepEqual(Object.keys(b), ["outcome", "basis", "links"]);
    assert.equal("records" in new ProduceWork(), false);
  });
});

describe("probes: revisions and context", () => {
  test("probe: omit an idle derived name", () => {
    assert.equal(sha(evaluationOf(retain(relay()))), RELAY_EMPTY);
  });
  test("probe: include an unbound column", () => {
    assert.equal(sha(evaluationOf(retain(relay({ extra: true })))), RELAY_EMPTY);
  });
  test("probe: repeat a name per slot", () => {
    const p = retain(one());
    const ev = replayRecordEvaluation(p.r.record!);
    assert.deepEqual(Array.from({ length: evaluationRevisions(ev) }, (_, i) => evaluationRevision(ev, i).name), ["A", "E", "M", "R"]);
  });
  test("probe: merge equal coordinates", () => {
    assert.equal(sha(evaluationOf(retain(four()))), "290b6f14d76acf69c6ad69e74528ae38f2611394c25793eedd0fe22204c4bac9");
  });
  test("probe: order names by UTF-16", () => {
    const names = ["\u{10000}", "\u{E000}"];
    const p = retain(rInputs((log) => names.flatMap((n) => rColumn(n)(log)), [["s", [0, 1]]]));
    const ev = replayRecordEvaluation(p.r.record!);
    assert.deepEqual(Array.from({ length: evaluationRevisions(ev) }, (_, i) => evaluationRevision(ev, i).name), ["\u{E000}", "\u{10000}"]);
  });
  test("probe: drop an unused publication", () => {
    const p = retain(relay());
    const root = replayRecordRoot(p.r.record!);
    assert.equal(sha(hex(rootBindingBytes(root))), RELAY_ROOT);
    assert.equal(selectionLinks(rootBindingSelection(root)), 1);
  });
  test("probe: substitute an empty context", () => {
    assert.equal(sha(evaluationOf(retain(relay({ context: reviewed })))), RELAY_REVIEWED);
  });
  test("probe: parse a Bytes payload", () => {
    const opaque = ar(ar("0e", ar(ar(tx("reviewed"), "03"))), ar(ar(tx("application/cbor"), bs("ff"))));
    const p = retain({ ...two(), context: () => valueOf(opaque) });
    assert.equal(evaluationOf(p), evaluationHex({ ...TWO_SPEC, context: opaque }));
  });
});

describe("probes: requests, authorities and proofs", () => {
  test("probe: use first-use order", () => {
    assert.equal(evaluationOf(retain(one())), MEMBER_51());
  });
  test("probe: drop a completed miss", () => {
    assert.equal(evaluationOf(retain(one())), MEMBER_51());
  });
  test("probe: drop a silent issuer", () => {
    assert.equal(evaluationOf(retain(four())), evaluationHex(nineSpec("z,aa", true, [X], [X2])));
  });
  test("probe: use issuer for observer", () => {
    assert.equal(evaluationOf(retain(two())), TWO_EVALUATION_PUBLISHED.replace(/\s+/g, ""));
  });
  test("probe: use receipt Ref for observation Ref", () => {
    assert.equal(evaluationOf(retain(two())), TWO_EVALUATION_PUBLISHED.replace(/\s+/g, ""));
  });
  test("probe: mark a strict request false", () => {
    assert.equal(evaluationOf(retain(two())), TWO_EVALUATION_PUBLISHED.replace(/\s+/g, ""));
  });
  test("probe: omit the second valid receipt signature", () => {
    assert.equal(sha(evaluationOf(retain(rInputs(rColumn("L", { cProofs: [X, X2] }))))), "753f031b70d3de7bd11d47209624a5045b2e26c2d5efccafd192aec04dd8be5c");
  });
  test("probe: keep duplicate proof bytes", () => {
    const p = retain(four());
    assert.equal(evaluationOf(p), evaluationHex(nineSpec("z,aa", true, [X], [X2])));
    assert.deepEqual([p.meter.appearances, p.meter.proofs], [6, 4]);
  });
  test("probe: include an indexed proof", () => {
    const p = retain(one());
    assert.equal(p.meter.proofs, 42);
    assert.equal(evaluationOf(p), MEMBER_51());
  });
  test("probe: sort proofs by Ref first", () => {
    const e = evaluationOf(retain(one()));
    const proofs = e.slice(e.lastIndexOf("982a") + 4).match(/.{338}/g)!.map((x) => x.slice(4)).join("");
    assert.deepEqual([proofs.length / 2, sha(proofs)], [FIVE.proofs.octets, FIVE.proofs.digest]);
  });
  test("probe: lose the second occurrence of a shared proof", () => {
    const rec = retain(four()).r.record!;
    // Y and Z each occur at both names.
    assert.deepEqual([0, 1, 2, 3].map((a) => replayRecordOccurrences(rec, a).length), [2, 2, 1, 1]);
    void [Y, Z];
  });
  test("probe: return request zero's evidence for all entries", () => {
    const rec = retain(one()).r.record!;
    for (const pin of FIVE.pins) {
      assert.equal(hex(inspectCoverage(replayRecordEntry(rec, pin.request).demand.coverage).issuers[0]!.observation.ref), pin.observation);
    }
  });
});

describe("probes: digests and limits", () => {
  test("probe: substitute the program pin for the invocation digest", () => {
    const e = evaluationOf(retain(two()));
    assert.equal(e.slice(72, 136), TWO.invocation);
  });
  test("probe: swap the Replay digests", () => {
    const p = retain(two());
    assert.equal(hex(replayItemBytes(replayRecordReplay(p.r.record!))), TWO_REPLAY_PUBLISHED.replace(/\s+/g, ""));
    assert.equal(hex(replayItemBytes(replayRecordReplay(p.r.record!))), replayHex(sha(TWO_EVALUATION_PUBLISHED.replace(/\s+/g, "")), TWO.basis));
  });
  test("probe: count appearances against the distinct proof ceiling", () => {
    const d = drive(four(), lowered({ authentications: 4 }));
    assert.ok(d.r.outcome.ok);
  });
  test("probe: reset fractions at keys", () => {
    // The assembler stops while sizing: nothing is written or handed to the reader.
    const m = new RetainWork();
    assert.throws(() => retain(numInputs(() => numberRecord(1n << 8184n, (1n << 8184n) + 1n)), m), /fraction/);
    assert.deepEqual([m.items, m.writtenOctets, m.reader.items], [0, 0, 0]);
  });
  test("probe: reset authorities per entry", () => {
    // The second (last) request crosses before any proof is gathered or anything written.
    const m = new RetainWork();
    assert.throws(() => drive(four(), lowered({ authorityAppearances: 3 }), m), /authority appearances/);
    assert.deepEqual([m.entries, m.authorities, m.appearances, m.items, m.reader.items], [2, 2, 0, 0, 0]);
  });
  test("probe: hash a crossing item", () => {
    const m = new RetainWork();
    assert.throws(() => drive(p1(), lowered({ octets: 97 }), m), ExecutionLimit);
    assert.deepEqual([m.reader.hashes, m.items], [1, 1]);
  });
  test("probe: accept a forged record", () => {
    for (const forged of [{}, Object.create(ReplayRecord.prototype), new Proxy(retain(two()).r.record!, {})]) {
      assert.throws(() => replayRecordEntry(forged as never, 0), TypeError);
    }
  });
});

void [checkRecord, unhex, TWO_SPEC];
