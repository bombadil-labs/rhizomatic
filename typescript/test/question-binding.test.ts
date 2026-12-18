// Slice 4.18 (docs/alg2/4-18-replay-question.md), evidence 4: the recipient's own choices varied one
// at a time, Window's two derivations of D, its idle variant and the impossible grandchild position,
// two paths to one program, the decisions and root work of 4.7, and host behaviour: armed route
// getters, views changed during decisions, host exceptions, reentry, forged handles, copies, direct
// imports and each changed module loaded first. Every claim is built by the hand encoders.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import { basisBytes } from "../src/basis.ts";
import { bindRoot, compareRoot, rootBindingBytes, ROOT_LIMITS, RootWork } from "../src/root.ts";
import { replayRecordRoot } from "../src/retain.ts";
import { decodeInvocation } from "../src/invocation.ts";
import { encodeRequest } from "../src/request.ts";
import { decodeReplayItem, ReplayItem } from "../src/replay.ts";
import { makeValue } from "../src/value.ts";
import {
  isReplayQuestion, matchReplayQuestion, questionRequest, questionRevisionColumn, QuestionWork, ReplayQuestion,
} from "../src/question.ts";
import * as internal from "../src/internal/question.ts";
import { PROGRAM_LIMITS } from "../src/internal/program.ts";
import { matchQuestionFor } from "../src/internal/calls.ts";
import { a as A_REF, clean, hex, qHex, REF_KEY_T, refKey, sha, unhex } from "./hand.ts";
import { EMPTY_RECORD } from "./basis-fixture.ts";
import { evaluationHex, TWO_REQUEST, type EvaluationSpec } from "./replay-fixture.ts";
import { p1 } from "./retain-cases.ts";
import { retain } from "./retain-fixture.ts";
import { A_SPEC, callHex, EIGHT, EIGHT_SPECS, qBN, R_ARG, rootHex, type RootSpec } from "./invocation-fixture.ts";
import { BODY, BR, H, P, PIN, REF } from "./publication-fixture.ts";
import { COMPARE, PARENT, WINDOW } from "./restrictions-fixture.ts";
import { choiceOf, col, pairValue, recorder, selectionOf, type Armed } from "./root-fixture.ts";
import {
  ask, checkMatch, claimOf, itemsOf, relayRecipient, relayRoot, reviewed, type Claim, type Items, type Recipient,
} from "./question-fixture.ts";

const sized = (h: string) => [unhex(h).length, sha(h)];
/** Any decoded Basis serves as the claimed Basis: the check never inspects it beyond its identity. */
const BASIS = hex(basisBytes(retain(p1()).r.basis!));
const emptySpec = (root: string, revisions: EvaluationSpec["revisions"], requests: EvaluationSpec["requests"] = []): EvaluationSpec => ({
  invocation: sha(root), revisions, context: EMPTY_RECORD, requests, authentications: [],
});

// ---------------------------------------------------------------------------------------------
// Relay with one choice varied

const relayClaim = (c: Parameters<typeof relayRoot>[0], a = "11", b = "12"): Claim => {
  const root = relayRoot(c);
  return claimOf(evaluationHex(emptySpec(root, [["A", a], ["B", b], ["C", c.parent === 0 ? a : b]])), BASIS, root);
};

describe("the recipient's own choices, one at a time", () => {
  test("level, batch, candidate designation, unused argument, trust and slot order: each matches only its own claim", () => {
    type V = Partial<Parameters<typeof relayRoot>[0]> & { clock?: bigint | null; union?: boolean };
    const variants: readonly V[] = [
      {}, { level: "answer" }, { level: "candidates" }, { level: "basis" }, { batch: true }, { digits: [1, 0, 0, 0] }, { z: true }, { choice: "08" },
    ];
    const claims = variants.map((v) => relayClaim({ parent: 0, ...v }));
    claims.forEach((c, i) => {
      const items = itemsOf(c);
      variants.forEach((v, j) => {
        const a = ask(items, relayRecipient({ parent: 0, a: "11", b: "12", ...v }));
        assert.equal(a.r.ok, i === j, `claim ${JSON.stringify(variants[i])} recipient ${JSON.stringify(v)}`);
        if (i !== j) assert.deepEqual([a.meter.root.roots, a.meter.root.matches], [1, 0]);
      });
    });
    // The level is kept as requested: an Answer-level recipient never becomes a Replay request.
    const answer = ask(itemsOf(claims[1]!), relayRecipient({ parent: 0, a: "11", b: "12", level: "answer" }));
    assert.ok(answer.r.ok);
    assert.equal((answer.seen[0] as { level?: string }).level, "answer");
  });

  test("the clock: history against Time(0) is another root", () => {
    const items = itemsOf(relayClaim({ parent: 0 }));
    const a = ask(items, { ...relayRecipient({ parent: 0, a: "11", b: "12" }), clock: null });
    assert.deepEqual([a.r.ok, a.meter.root.roots, a.meter.root.matches], [false, 1, 0]);
  });

  test("slot order (B, A) is another root; the union spelling (A, (B, A)) with positions adjusted is not", () => {
    const items = itemsOf(relayClaim({ parent: 0 }));
    const base = relayRecipient({ parent: 0, a: "11", b: "12" });
    const ba = ask(items, { ...base, assignments: [["s", [1, 0]]], restrictions: [[[1], 0, [[1, 2]]]] });
    assert.deepEqual([ba.r.ok, ba.meter.root.roots, ba.meter.root.matches], [false, 1, 0]);
    assert.ok(ask(items, { ...base, assignments: [["s", [0, 1]]] }).r.ok);
  });

  test("the decisions and root work equal 4.7's bindRoot and compareRoot on the same inputs", () => {
    const c = relayClaim({ parent: 1 });
    const items = itemsOf(c);
    const o = relayRecipient({ parent: 1, a: "11", b: "12" });
    const a = ask(items, o);
    assert.ok(a.r.ok);
    const rec = recorder();
    const work = new RootWork();
    const b = bindRoot(o.selection(), o.args() as never, o.answers, o.candidates!, "replay", false, 0n, o.table([]) as never, o.assignments as never,
      o.restrictions as never, rec.decide, work);
    assert.ok(b.ok);
    const id = decodeInvocation("root", unhex(c.invocation));
    assert.ok(id.ok);
    assert.equal(compareRoot(b.binding, id.identity, work), true);
    assert.deepEqual(a.seen, rec.seen);
    assert.deepEqual(a.meter.root.toJSON(), work.toJSON());
    assert.deepEqual(a.meter.root.program.toJSON(), work.program.toJSON());
    assert.deepEqual(a.meter.root.value.toJSON(), work.value.toJSON());
  });
});

// ---------------------------------------------------------------------------------------------
// Window (invocations §8)

const W_TRUST = "08";
const windowTable = (armed?: Armed) => [
  col({ name: "R", source: "52", revision: "01", choice: W_TRUST }, armed), col({ name: "E", source: "45", revision: "01", choice: W_TRUST }, armed),
  col({ name: "A", source: "41", revision: "01", choice: W_TRUST }, armed), col({ name: "M", source: "4d", revision: "02", choice: W_TRUST }, armed),
  col({ name: "D", source: "4d", revision: "02", boundary: "03", choice: W_TRUST }, armed),
];
const W_RESTRICT = [[[2], 2, [[1]]], [[2], 3, [[1, 4]]], [[2, 1], 1, [[0, 4]]]] as const;
const windowRecipient = (answers: string[], o: { armed?: Armed; restrictions?: unknown } = {}): Recipient => ({
  selection: () => selectionOf(WINDOW, [PARENT, COMPARE]), args: () => [["q", pairValue(qBN)]], answers, level: "replay",
  table: () => windowTable(o.armed), assignments: [["lab", [0]], ["engineering", [1]], ["catalog", [2, 3]]],
  restrictions: (o.restrictions ?? W_RESTRICT) as never,
});
/** Revisions A, D, E, M, R; one strict body read recorded under D, which only the two narrowings bind. */
const D_Q = clean(qHex("4d", "02", "03", null, "body", REF_KEY_T, refKey(A_REF)));
const windowClaim = (spec: RootSpec): Claim => {
  const root = rootHex(spec);
  const ev = evaluationHex(emptySpec(root, [["A", "01"], ["D", "02"], ["E", "01"], ["M", "02"], ["R", "01"]], [{ ...TWO_REQUEST, name: "D" }]));
  return claimOf(ev, BASIS, root);
};

describe("Window: two derivations of D, the idle variant and the impossible grandchild position", () => {
  test("by hand: both roots at their published lengths and digests", () => {
    assert.deepEqual(sized(rootHex(EIGHT_SPECS.window)), [EIGHT.window.octets, EIGHT.window.digest]);
    assert.deepEqual(sized(rootHex(EIGHT_SPECS.original)), [EIGHT.original.octets, EIGHT.original.digest]);
    assert.deepEqual(sized(rootHex(EIGHT_SPECS.position1)), [EIGHT.position1.octets, EIGHT.position1.digest]);
  });

  test("both outputs and the idle variant: five names from six appearances; D's q from D's own scope; no route read", () => {
    for (const [answers, spec] of [[["original", "limited"], EIGHT_SPECS.window], [["original"], EIGHT_SPECS.original]] as const) {
      const c = windowClaim(spec);
      const items = itemsOf(c);
      const armed: Armed = { log: [] };
      const a = ask(items, windowRecipient([...answers], { armed }));
      checkMatch(a, items, c, { columns: [2, 4, 1, 3, 0], requests: [{ revision: 1, q: D_Q }] });
      assert.deepEqual([a.meter.appearances, a.meter.names, armed.log], [6, 5, []]);
      // The other selection of outputs is another question.
      const other = ask(items, windowRecipient(answers.length === 2 ? ["original"] : ["original", "limited"]));
      assert.deepEqual([other.r.ok, other.meter.root.matches], [false, 0]);
    }
  });

  test("the impossible position 1 at [2,1]: the claim decodes, the recipient's binding refuses, a negative answer", () => {
    const c = windowClaim(EIGHT_SPECS.position1);
    const items = itemsOf(c);
    const changed = [W_RESTRICT[0], W_RESTRICT[1], [[2, 1], 1, [[1, 4]]]];
    for (const answers of [["original", "limited"], ["original"]]) {
      const a = ask(items, windowRecipient(answers, { restrictions: changed }));
      assert.deepEqual([a.r.ok, a.meter.refusals, a.meter.root.roots], [false, 1, 0]);
    }
    // The genuine restriction binds but names another root.
    const g = ask(items, windowRecipient(["original", "limited"]));
    assert.deepEqual([g.r.ok, g.meter.root.matches], [false, 0]);
  });
});

// ---------------------------------------------------------------------------------------------
// Two paths to one program (invocations §12)

describe("two paths to P: every selected path, the unused one included", () => {
  const pubs = (kp: "KP" | "DP", dp: "KP" | "DP" | null) => [
    choiceOf([], BODY.KB, PIN.BR), choiceOf([0n], BODY.JH, PIN.H), choiceOf([0n, 0n], BODY[kp], PIN.P),
    ...(dp === null ? [] : [choiceOf([1n, 0n], BODY[dp], PIN.P)]),
  ];
  const spec = (kp: "KP" | "DP", dp: "KP" | "DP" | null): RootSpec => ({
    ...A_SPEC, pin: PIN.BR,
    publications: [[[], REF.KB], [[0], REF.JH], [[0, 0], REF[kp]], ...(dp === null ? [] : [[[1, 0], REF[dp]] as const])],
  });
  const recipient = (kp: "KP" | "DP", dp: "KP" | "DP" | null): Recipient => ({
    selection: () => selectionOf(hex(BR), [hex(H), hex(P)], pubs(kp, dp)), args: () => [["r", pairValue(R_ARG)]], answers: ["keep"], level: "answer",
    table: () => [],
  });
  const CHOICES = [["KP", "DP"], ["DP", "KP"], ["KP", null], ["KP", "KP"]] as const;
  test("four claims against four recipients: each matches only its own", () => {
    const claims = CHOICES.map(([kp, dp]) => {
      const root = rootHex(spec(kp, dp));
      return claimOf(evaluationHex(emptySpec(root, [])), BASIS, root);
    });
    claims.forEach((c, i) => {
      const items = itemsOf(c);
      CHOICES.forEach(([kp, dp], j) => {
        const a = ask(items, recipient(kp, dp));
        assert.equal(a.r.ok, i === j, `claim ${i} recipient ${j}`);
        if (i === j) checkMatch(a, items, c, { columns: [], requests: [] });
      });
    });
  });
});

// ---------------------------------------------------------------------------------------------
// Host behaviour

const C13 = (() => {
  const root = relayRoot({ parent: 1 });
  return claimOf(evaluationHex(emptySpec(root, [["A", "11"], ["B", "12"], ["C", "12"]],
    (["A", "B", "C"] as const).map((name) => ({ ...TWO_REQUEST, name })))), BASIS, root);
})();
const R13 = () => relayRecipient({ parent: 1, a: "11", b: "12" });
const Q13 = [qHex("53", "11", "01", 0n, "body", REF_KEY_T, refKey(A_REF)), qHex("53", "12", "02", 0n, "body", REF_KEY_T, refKey(A_REF)),
  qHex("53", "12", "03", 0n, "body", REF_KEY_T, refKey(A_REF), [[1, -1, false]])].map(clean);
const X13 = { columns: [0, 1, 2], requests: Q13.map((q, i) => ({ revision: i, q })) };

describe("host behaviour", () => {
  test("armed route getters stay unread; views changed during every decision change nothing", () => {
    const items = itemsOf(C13);
    const armed: Armed = { log: [] };
    const base = R13();
    const table = (base.table([]) as Record<string, unknown>[]).map((c) => ({ ...c }));
    const armedTable = table.map((c) => {
      for (const route of ["pins", "lookup", "answer"]) {
        Object.defineProperty(c, route, { get() { armed.log.push(String(c.name) + route); throw new Error("a route getter"); } });
      }
      return c;
    });
    // The digest occupies a subview. Its own properties describe a different buffer.
    const expected = new Uint8Array(new SharedArrayBuffer(65), 33, 32);
    expected.set(items.expected);
    Object.defineProperties(expected, {
      buffer: { value: new ArrayBuffer(32) }, byteOffset: { value: 0 }, length: { value: 1 },
    });
    const a = ask({ ...items, expected }, {
      ...base, table: () => armedTable,
      decide: () => {
        // Overwrite every view the caller still holds.
        expected.fill(0);
        for (const c of armedTable) {
          (c.revision as Uint8Array).fill(0xee);
          (c.boundary as Uint8Array).fill(0xee);
          (c.source as Uint8Array).fill(0xee);
          c.name = `${String(c.name)}x`;
        }
        return true;
      },
    });
    checkMatch(a, items, C13, X13);
    assert.deepEqual(armed.log, []);
  });

  test("host exceptions propagate unchanged with no result: a decision, an argument getter, a table entry", () => {
    const items = itemsOf(C13);
    const boom = new Error("host");
    assert.throws(() => ask(items, { ...R13(), decide: () => { throw boom; } }), (e) => e === boom);
    assert.throws(() => ask(items, { ...R13(), args: () => { const x: unknown[] = []; Object.defineProperty(x, 0, { get() { throw boom; } }); x.length = 2; return x as never; } }), (e) => e === boom);
    const m = new QuestionWork();
    assert.throws(() => ask(items, { ...R13(), table: () => { const t = R13().table([]) as unknown[]; Object.defineProperty(t, 1, { get() { throw boom; } }); return t; } }, { meter: m }), (e) => e === boom);
    assert.deepEqual([m.checks, m.bindings, m.matches, m.negatives], [1, 1, 0, 0]);
  });

  test("reentry from a decision on the same meter: each check has its own allowance; counts accumulate", () => {
    const items = itemsOf(C13);
    const m = new QuestionWork();
    let inner: ReturnType<typeof ask> | null = null;
    const outer = ask(items, {
      ...R13(),
      decide: () => {
        if (inner === null) inner = ask(items, R13(), { meter: m, limits: { questions: 271 } });
        return true;
      },
    }, { meter: m, limits: { questions: 271 } });
    assert.ok(outer.r.ok);
    assert.ok(inner !== null && (inner as ReturnType<typeof ask>).r.ok);
    assert.deepEqual([m.checks, m.matches, m.built, m.questionOctets, m.root.bindings, m.root.roots], [2, 2, 6, 542, 2, 2]);
  });

  test("forged, proxied and wrong-kind handles and meters throw TypeError in the stated order; nothing is counted", () => {
    const items = itemsOf(C13);
    const o = R13();
    const call = (x: Partial<Items> & { meter?: unknown; context?: unknown }) =>
      matchReplayQuestion((x.expected ?? items.expected) as never, (x.replay ?? items.replay) as never, (x.evaluation ?? items.evaluation) as never,
        (x.basis ?? items.basis) as never, (x.invocation ?? items.invocation) as never, o.selection(), o.args() as never, o.answers, o.candidates!,
        "replay", false, 0n, o.table([]) as never, o.assignments as never, o.restrictions as never, () => true,
        (x.context ?? o.context!()) as never, (x.meter ?? new QuestionWork()) as never);
    const proxy = <T extends object>(t: T) => new Proxy(t, {});
    const notRecord = makeValue({ kind: "number" }, { kind: "number", numerator: 1n, denominator: 1n });
    assert.ok(notRecord.ok);
    const callId = (() => {
      const d = decodeInvocation("call", unhex(callHex(sha(C13.invocation), 1, [])));
      assert.ok(d.ok, "a hand call item decodes");
      return d.identity;
    })();
    const detached = new Uint8Array(32);
    structuredClone(detached.buffer, { transfer: [detached.buffer] });
    const bad: [string, Parameters<typeof call>[0]][] = [
      ["forged meter", { meter: {} }], ["proxied meter", { meter: proxy(new QuestionWork()) }],
      ["31-octet digest", { expected: items.expected.subarray(0, 31) }], ["array digest", { expected: [...items.expected] as never }],
      ["detached digest", { expected: detached }],
      ["evaluation as Replay", { replay: items.evaluation }], ["forged Replay", { replay: Object.create(ReplayItem.prototype) }],
      ["proxied Replay", { replay: proxy(items.replay) }], ["Replay as evaluation", { evaluation: items.replay }],
      ["forged Basis", { basis: {} as never }], ["root as Basis", { basis: items.invocation as never }],
      ["Basis as invocation", { invocation: items.basis as never }], ["proxied invocation", { invocation: proxy(items.invocation) }],
      ["a Number as context", { context: notRecord.value }], ["plain context", { context: {} }],
    ];
    bad.push(["call identity", { invocation: callId }]);
    for (const [what, x] of bad) {
      const meter = new QuestionWork();
      assert.throws(() => call({ meter, ...x }), TypeError, what);
      if (x.meter === undefined) assert.deepEqual([meter.checks, meter.digestComparisons, meter.root.bindings], [0, 0, 0], what);
    }
    // Order: a forged meter before a bad digest; a bad digest before a forged Replay; the four handles before the context.
    assert.throws(() => call({ meter: {}, expected: new Uint8Array(1) }), /QuestionWork/);
    assert.throws(() => call({ expected: new Uint8Array(1), replay: {} as never }), /digest/);
    assert.throws(() => call({ invocation: {} as never, context: {} }), /InvocationIdentity/);
    // Private limits: only lowering, checked first.
    assert.throws(() => matchQuestionFor(items.expected, items.replay, items.evaluation, items.basis, items.invocation, o.selection(), o.args(), o.answers,
      o.candidates, "replay", false, 0n, o.table([]), o.assignments, o.restrictions, () => true, o.context!(), new QuestionWork(),
      { questions: 16_777_217 }), TypeError);
    // Binding inputs are checked only at binding: a forged selection after a context mismatch is a negative answer.
    const m = new QuestionWork();
    const neg = matchReplayQuestion(items.expected, items.replay, items.evaluation, items.basis, items.invocation, {} as never, [] as never, [], [],
      "replay", "no" as never, 0n, [] as never, [] as never, [] as never, () => true, pairValue(reviewed()), m);
    assert.deepEqual([neg.ok, m.contexts, m.bindings], [false, 1, 0]);
    assert.throws(() => matchReplayQuestion(items.expected, items.replay, items.evaluation, items.basis, items.invocation, {} as never, [] as never, [],
      [], "replay", false, 0n, [] as never, [] as never, [] as never, () => true, o.context!()), TypeError);
  });

  test("inspection: forged and wrong handles throw TypeError, bad positions RangeError; fresh records around shared q", () => {
    const items = itemsOf(C13);
    const a = ask(items, R13());
    assert.ok(a.r.ok);
    const d = a.r.description;
    for (const p of [-1, 3, 1.5, Number.NaN, "0" as never]) assert.throws(() => questionRequest(d, p), RangeError);
    for (const p of [-1, 3, 0.5]) assert.throws(() => questionRevisionColumn(d, p), RangeError);
    // A forgery with the shape of a description: no field of it is ever read.
    const shaped = Object.assign(Object.create(ReplayQuestion.prototype), {
      replay: items.replay, evaluation: items.evaluation, basis: items.basis, invocation: items.invocation, root: null,
      columns: Int32Array.of(7), requestRevisions: Int32Array.of(0), requestColumns: Int32Array.of(7), questions: [questionRequest(d, 0).question],
    });
    assert.throws(() => questionRevisionColumn(shaped, 0), TypeError);
    for (const x of [{}, new Proxy(d, {}), items.replay, Object.create(ReplayQuestion.prototype), shaped]) {
      assert.throws(() => questionRequest(x as never, 0), TypeError);
      assert.equal(isReplayQuestion(x), false);
    }
    assert.throws(() => questionRequest(d, 0, {} as never), TypeError);
    const first = questionRequest(d, 2);
    const again = questionRequest(d, 2);
    assert.notEqual(first, again);
    assert.equal(first.question, again.question, "the sealed q is shared");
    (first as { column: number }).column = 99;
    assert.equal(questionRequest(d, 2).column, 2);
    const bytes = encodeRequest(first.question);
    bytes.fill(0);
    assert.equal(hex(encodeRequest(questionRequest(d, 2).question)), Q13[2]);
    const m = new QuestionWork();
    questionRequest(d, 0, m);
    questionRevisionColumn(d, 1, m);
    assert.deepEqual([m.lookups, m.positions], [2, 2]);
    assert.ok(Object.isFrozen(d));
  });

  test("direct imports: no constructor, emitter or keyed step is reachable", () => {
    const items = itemsOf(C13);
    assert.throws(() => Reflect.construct(internal.ReplayQuestion, [Symbol("x"), {}]), /only a matching check/);
    // With the key check removed all other arguments to beginQuestion would pass.
    assert.throws(() => internal.beginQuestion(Symbol("calls"), new QuestionWork(), internal.QUESTION_LIMITS, ROOT_LIMITS, PROGRAM_LIMITS,
      items.expected, items.replay, items.evaluation, items.basis, items.invocation, R13().context!()), /only the call recorder/);
    // finishQuestion must reject the key before opening any purported binding state.
    const trap = new Proxy({}, { get() { throw new Error("opened state before checking the key"); } }) as never;
    assert.throws(() => internal.finishQuestion(undefined, trap, trap, trap, new QuestionWork()), /only the call recorder/);
    assert.throws(() => internal.loweredQuestion({ questions: -1 }), TypeError);
    assert.ok(Object.isFrozen(internal.QUESTION_LIMITS));
    assert.deepEqual(Object.keys(internal).filter((k) => /construct|emit|seal/i.test(k)), []);
  });

  test("each changed source module loads first in a fresh process", () => {
    const src = new URL("../src/", import.meta.url).href;
    for (const first of ["request", "internal/replay", "internal/retain", "internal/question", "internal/calls", "question", "retain", "replay"]) {
      const probe = spawnSync(process.execPath, ["--input-type=module", "-e", `
        const load = (name) => import(new URL(name + ".ts", ${JSON.stringify(src)}));
        await load(${JSON.stringify(first)});
        const { questionRequests, questionRequest } = await load("question");
        const { encodeRequest } = await load("request");
        const { ask, itemsOf, relayRecipient } = await import(${JSON.stringify(new URL("./question-fixture.ts", import.meta.url).href)});
        const { r } = ask(itemsOf(${JSON.stringify(C13)}), relayRecipient({ parent: 1, a: "11", b: "12" }));
        if (!r.ok || questionRequests(r.description) !== 3) process.exit(3);
        const q = questionRequest(r.description, 2).question;
        if (Buffer.from(encodeRequest(q)).toString("hex") !== ${JSON.stringify(Q13[2])}) process.exit(4);
      `], { encoding: "utf8", timeout: 60_000 });
      assert.equal(probe.status, 0, `${first}: ${probe.stderr}`);
    }
  });
});

// The claim of §1 checked through the public entry with every default, as a smoke test of the entry.
test("§1 through the public entry with a default meter", () => {
  const p = retain(p1());
  const root = hex(rootBindingBytes(replayRecordRoot(p.r.record!)));
  const c = claimOf(evaluationHex(emptySpec(root, [])), BASIS, root);
  const items = itemsOf(c);
  const o = { ...p1(), table: () => [] };
  const r = matchReplayQuestion(items.expected, items.replay, items.evaluation, items.basis, items.invocation, o.selection(), o.args() as never, o.answers,
    [], "replay", false, null, [], [], [], () => true, pairValue(EMPTY_RECORD));
  assert.ok(r.ok && isReplayQuestion(r.description));
  const d = decodeReplayItem("replay", unhex(c.replay), unhex(sha(c.replay)));
  assert.ok(d.ok);
});
