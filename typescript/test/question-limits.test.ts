import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisBytes } from "../src/basis.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { ROOT_LIMITS } from "../src/internal/root.ts";
import { QUESTION_LIMITS } from "../src/internal/question.ts";
import { MAX_REQUEST_OCTETS } from "../src/request.ts";
import { ar, clean, qHex, REF_KEY_T, refKey, sha, unhex } from "./hand.ts";
import { hex } from "./hand.ts";
import { EMPTY_RECORD, Q_ARG } from "./basis-fixture.ts";
import { evaluationHex, G, type EvaluationSpec, type Request } from "./replay-fixture.ts";
import { p1 } from "./retain-cases.ts";
import { retain } from "./retain-fixture.ts";
import { R_PROGRAM } from "./produce-fixture.ts";
import { rootHex, type Component } from "./invocation-fixture.ts";
import { col, pairValue, selectionOf } from "./root-fixture.ts";
import { ask, claimOf, itemsOf, questionsOf, relayRecipient, relayRoot, reviewed, type Claim, type Recipient } from "./question-fixture.ts";
import { TWO_REQUEST } from "./replay-fixture.ts";

const BASIS = hex(basisBytes(retain(p1()).r.basis!));
const KEY = refKey("aa".repeat(32));
const C13 = (() => {
  const root = relayRoot({ parent: 1 });
  const spec: EvaluationSpec = {
    invocation: sha(root), revisions: [["A", "11"], ["B", "12"], ["C", "12"]], context: EMPTY_RECORD,
    requests: (["A", "B", "C"] as const).map((name) => ({ ...TWO_REQUEST, name })), authentications: [],
  };
  return claimOf(evaluationHex(spec), BASIS, root);
})();
const R13 = () => relayRecipient({ parent: 1, a: "11", b: "12" });
const throwingArgs = (): Recipient["args"] => () => {
  const x: unknown[] = [];
  Object.defineProperty(x, 0, { get() { throw new Error("an argument was read"); } });
  x.length = 2;
  return x as never;
};

describe("the first stop", () => {
  test("an address mismatch, then a context mismatch, before a throwing argument getter: negative answers", () => {
    const items = itemsOf(C13);
    const wrong = itemsOf({ ...C13, expected: sha(C13.evaluation) });
    const a = ask(wrong, { ...R13(), args: throwingArgs() });
    assert.equal(a.r.ok, false);
    const b = ask(items, { ...R13(), args: throwingArgs(), context: () => pairValue(reviewed()) });
    assert.equal(b.r.ok, false);
    // With every link and the context equal, the getter is reached and its exception propagates.
    assert.throws(() => ask(items, { ...R13(), args: throwingArgs() }), /an argument was read/);
  });

  test("a denial before a root crossing: a negative answer; without the denial the crossing stops with no result", () => {
    const items = itemsOf(C13);
    const rootLimits = { ...ROOT_LIMITS, octets: 183 };
    // The root has 184 octets (invocations §14): one octet short.
    assert.equal(unhex(C13.invocation).length, 184);
    const denied = ask(items, { ...R13(), decide: (d) => d.kind !== "argument" }, { rootLimits });
    assert.equal(denied.r.ok, false);
    assert.throws(() => ask(items, R13(), { rootLimits }), ExecutionLimit);
    assert.ok(ask(items, R13(), { rootLimits: { ...ROOT_LIMITS, octets: 184 } }).r.ok);
  });

  test("an invocation or a revision mismatch with zero question room: negative answers, nothing sized", () => {
    const items = itemsOf(C13);
    const inv = ask(items, relayRecipient({ parent: 0, a: "11", b: "12" }), { limits: { questions: 0 } });
    assert.equal(inv.r.ok, false);
    const rev = ask(items, relayRecipient({ parent: 1, a: "12", b: "12" }), { limits: { questions: 0 } });
    assert.equal(rev.r.ok, false);
    // A match with zero room stops at the first q.
    assert.throws(() => ask(items, R13(), { limits: { questions: 0 } }), ExecutionLimit);
  });

  test("each check has a fresh allowance", () => {
    const items = itemsOf(C13);
    for (let i = 0; i < 3; i += 1) assert.throws(() => ask(items, R13(), { limits: { questions: 180 } }), ExecutionLimit);
    assert.ok(ask(items, R13(), { limits: { questions: 271 } }).r.ok);
    assert.ok(Object.isFrozen(QUESTION_LIMITS));
    assert.equal(QUESTION_LIMITS.questions, 16_777_216);
  });
});

/** Names n0 … n{k-1}, all at one long scope and one long revision; each asks several keys. */
function growth(k: number, keys: number, revisionOctets: number, boundaryOctets: number) {
  const revision = "5a".repeat(revisionOctets);
  const boundary = "b0".repeat(boundaryOctets);
  const names = Array.from({ length: k }, (_, i) => `n${i}`);
  const comp = (name: string): Component => [name, "53", boundary, [], ["54", "07"]];
  const root = rootHex({
    pin: sha(R_PROGRAM), publications: [], args: [Q_ARG], outputs: [0], candidates: [], level: "replay", at: null, batch: false,
    slots: [names.map(comp)], restrictions: [],
  });
  const keyOf = (j: number) => refKey(j.toString(16).padStart(2, "0").repeat(32));
  const requests: Request[] = [];
  const qs: string[] = [];
  for (const name of [...names].sort()) {
    for (let j = 0; j < keys; j += 1) {
      requests.push({ ...TWO_REQUEST, name, key: ar(REF_KEY_T, keyOf(j)), authorities: [G] });
      qs.push(clean(qHex("53", revision, boundary, null, "body", REF_KEY_T, keyOf(j))));
    }
  }
  const spec: EvaluationSpec = {
    invocation: sha(root), revisions: [...names].sort().map((n) => [n, revision] as const), context: EMPTY_RECORD, requests, authentications: [],
  };
  const claim: Claim = claimOf(evaluationHex(spec), BASIS, root);
  const recipient: Recipient = {
    selection: () => selectionOf(R_PROGRAM, []), args: () => [["r", pairValue(Q_ARG)]], answers: ["o"],
    table: () => names.map((name) => col({ name, source: "53", revision, boundary, authority: "54", choice: "07" })),
    assignments: [["s", names.map((_, i) => i)]],
  };
  return { claim, recipient, qs, total: qs.reduce((n, q) => n + q.length / 2, 0) };
}

describe("growth", () => {
  test("by hand: a q's length is its prefix plus index plus key pair; one q at 1 KiB revision and boundary", () => {
    const one = clean(qHex("53", "5a".repeat(1024), "b0".repeat(1024), null, "body", REF_KEY_T, KEY));
    // Array head 1, domain 1 + 18, generation 1, profile 1 + 9, source 2, revision 3 + 1,024, boundary 3 + 1,024,
    // empty cutoffs 1, history 1, index 1 + 4, the key pair: head 1, the record type 9 and the payload 1 + 2 + 32.
    assert.equal(one.length / 2, 1 + 19 + 1 + 10 + 2 + 1027 + 1027 + 1 + 1 + 5 + (1 + 9 + 35));
    assert.equal(one.length / 2, 2139);
  });

  test("8 names × 4 keys over 1 KiB revisions and boundaries: every q exact, fitted then crossed by one", () => {
    const g = growth(8, 4, 1024, 1024);
    const items = itemsOf(g.claim);
    const a = ask(items, g.recipient, { limits: { questions: g.total } });
    assert.ok(a.r.ok);
    assert.deepEqual(questionsOf(a.r.description), g.qs);
    assert.throws(() => ask(items, g.recipient, { limits: { questions: g.total - 1 } }), ExecutionLimit);
  });

  test("on paper: 1,024 entries of 16,384-octet q exceed the default allowance only beyond 1,024 · 16,384 = 16,777,216", () => {
    assert.equal(1024 * 16_384, QUESTION_LIMITS.questions);
    assert.equal(MAX_REQUEST_OCTETS, 16_777_216);
    // A small lowering of the same shape: 4 entries of one q length fit in 4 · length and cross at 4 · length − 1.
    const g = growth(1, 4, 64, 64);
    const len = g.qs[0]!.length / 2;
    assert.ok(g.qs.every((q) => q.length / 2 === len));
    assert.ok(ask(itemsOf(g.claim), g.recipient, { limits: { questions: 4 * len } }).r.ok);
    assert.throws(() => ask(itemsOf(g.claim), g.recipient, { limits: { questions: 4 * len - 1 } }), ExecutionLimit);
  });
});
