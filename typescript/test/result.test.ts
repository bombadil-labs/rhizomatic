// Slice 4.2 (docs/alg2/4-2-result-bytes.md), evidence 1: result bytes §§1–5. Every expected item
// is assembled by the hand encoder of ./result-fixture.ts from chapter 12 §1 and the typed bytes of
// the earlier fixtures, and checked against the hex, lengths and digests published in
// vectors/alg2/result-bytes.md before any witness call. After decoding, each received field is
// re-encoded by hand from its inspected type and value, so retaining the input cannot hide a
// misread field. The witness is never consulted for an expected value.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { type Value } from "../src/value.ts";
import { checkProgram, runProgramObserved, type ContextColumn, type Decision, type ObservedResult, type ProgramGraph, type ProgramPlan } from "../src/program.ts";
import { compareObservations, projectObservation, type Observation } from "../src/observation.ts";
import {
  decodeResult, encodeObservation, projectResult, resultBytes, resultDigest, resultField, resultFields, resultForm, resultLabels, resultLength,
  resultRefusal, ResultWork, type PortableResult,
} from "../src/result.ts";
import { arg, call, iface, imp, INSPECT, INSPECT_IFACE, src } from "./calls-fixture.ts";
import { decl, I_T, opd, OK_T, program, PROGRAM_P, PROGRAM_Q, qValue, standalone } from "./policy-fixture.ts";
import { rec } from "./hand.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { NO_ROWS, ONE_ROW, TWIN, value } from "./observed-fixture.ts";
import { x } from "./calls-fixture.ts";
import {
  answerItem, ar, bs, candidatesItem, catalog, INSPECT_PARENT, INSPECT_TWINNED, clean, envelope, field, hd, hex, measure, pair, rebuilt, refusalItem, sha, tx, unhex,
  type HandField,
} from "./result-fixture.ts";

// ---------------------------------------------------------------------------------------------
// The published items (vectors/alg2/result-bytes.md), verbatim

const PUBLISHED = {
  empty: [59, "7f38bb6bf61b54051842b8cc034b8def876f77af9c265236fa68f10baa062060", `
    85717268697a6f6d617469632e726573756c740269707265766965772e316661
    6e7377657282820e8182646b656570820d820e8182626f6b008180`],
  trueRow: [61, "036b51430082be1757b8602f586b59548664d6f29872bb53435387c9b017aa49", `
    85717268697a6f6d617469632e726573756c740269707265766965772e316661
    6e7377657282820e8182646b656570820d820e8182626f6b00818181f5`],
  emptyCandidates: [68, "ac7f14394c72abe7b41658c1d328679b71bfc6a44d83a08d35a5bfe8e7093750", `
    86717268697a6f6d617469632e726573756c740269707265766965772e316a63
    616e6469646174657382820e8182646b656570820d820e8182626f6b00818082
    820e8080`],
  inspect: [80, "dfb031f7214ba0266562085ef40ddff061ecc20948c6c980c749af5fa0780b47", `
    86717268697a6f6d617469632e726573756c740269707265766965772e316772
    65667573616c6a696e636f6d706c65746582826c696e737472756374696f6e73
    00826c696e737472756374696f6e7302`],
  sameAnswer: [76, "09277c48de2a5648fdd1b9e4c653f81d1e7a890788ba4803e667bd25f82a726e", `
    85717268697a6f6d617469632e726573756c740269707265766965772e316661
    6e7377657282820e81826176820d820e8282687175657374696f6e0282677665
    726469637400818182617af5`],
  before: [137, "2941926369ba56098dc0cc54548b8fe9954a76ce8cdaff60eac2f2e425f9ed72", `
    86717268697a6f6d617469632e726573756c740269707265766965772e316a63
    616e6469646174657382820e81826176820d820e8282687175657374696f6e02
    82677665726469637400818182617af582820e81826173820d820e8382687175
    657374696f6e028267766572646963740082677769746e65737302818283617a
    f5614a83617af5614b`],
  after: [131, "cedd29dd57369cc4eedb7bc5eaa1888d74b4553593806dd7bd1d448a33ca65b5", `
    86717268697a6f6d617469632e726573756c740269707265766965772e316a63
    616e6469646174657382820e81826176820d820e8282687175657374696f6e02
    82677665726469637400818182617af582820e81826173820d820e8382687175
    657374696f6e028267766572646963740082677769746e65737302818183617a
    f5614b`],
  support: [305, "c5c09719ac87bf23ac415acd684714e87192529e4e4bf5f199313791bf053283", `
    86727268697a6f6d617469632e737570706f72740269707265766965772e3186
    5820010101010101010101010101010101010101010101010101010101010101
    010161766173656c6162656c5820010101010101010101010101010101010101
    0101010101010101010101010101826a63616e64696461746573582029419263
    69ba56098dc0cc54548b8fe9954a76ce8cdaff60eac2f2e425f9ed7286582001
    0101010101010101010101010101010101010101010101010101010101010161
    766173656c6162656c5820010101010101010101010101010101010101010101
    0101010101010101010101826a63616e646964617465735820cedd29dd57369c
    c4eedb7bc5eaa1888d74b4553593806dd7bd1d448a33ca65b58a676368616e67
    65730200028080808183617af5614a8080`],
} as const;
const P = (k: keyof typeof PUBLISHED) => clean(PUBLISHED[k][2]);

// ---------------------------------------------------------------------------------------------
// The same items by hand

const KEEP_EMPTY = field("keep", NO_ROWS);
const KEEP_TRUE = field("keep", ONE_ROW);
const V_T = ar("0d", rec(["question", "02"], ["verdict", "00"]));
const W_T = ar("0d", rec(["question", "02"], ["verdict", "00"], ["witness", "02"]));
const V_ROWS = ar(ar(tx("z"), "f5"));
const wRows = (...ws: string[]) => ar(...ws.map((w) => ar(tx("z"), "f5", tx(w))));
const V_FIELD: HandField = ["v", V_T, V_ROWS];
const sField = (...ws: string[]): HandField => ["s", W_T, wRows(...ws)];
const HAND = {
  empty: answerItem([KEEP_EMPTY]),
  trueRow: answerItem([KEEP_TRUE]),
  emptyCandidates: candidatesItem([KEEP_EMPTY], []),
  inspect: refusalItem("incomplete", [["instructions", 0], ["instructions", 2]]),
  sameAnswer: answerItem([V_FIELD]),
  before: candidatesItem([V_FIELD], [sField("J", "K")]),
  after: candidatesItem([V_FIELD], [sField("K")]),
  zero: candidatesItem([V_FIELD], [sField()]),
};

describe("result bytes §§1–4 by hand", () => {
  test("each published item, its length and SHA-256 agree with the hand encoder", () => {
    for (const k of ["empty", "trueRow", "emptyCandidates", "inspect", "sameAnswer", "before", "after"] as const) {
      const [n, d] = PUBLISHED[k];
      assert.equal(HAND[k], P(k), k);
      assert.deepEqual(measure(P(k)), [n, d], k);
    }
    // §4: zero witnesses replaces the final 81 83 617a f5 614b of after by 80.
    assert.equal(HAND.zero, P("after").slice(0, -clean("8183617af5614b").length) + "80");
    assert.deepEqual(measure(HAND.zero), [125, "24315f0f6fc1370565f4d4679e4be410268af15eceb35a325fee7b71743eef0f"]);
    // The support item of §3 is another domain.
    assert.deepEqual(measure(P("support")), [PUBLISHED.support[0], PUBLISHED.support[1]]);
    // Projection of the Candidates item: the exact outputs pair under the Answer envelope.
    assert.equal(envelope(5, "answer") + HAND.emptyCandidates.slice(envelope(6, "candidates").length, -clean("82820e8080").length), HAND.empty);
  });
});

// ---------------------------------------------------------------------------------------------
// Helpers

const planOf = (h: string): ProgramPlan => {
  const c = checkProgram(unhex(h));
  assert.ok(c.ok, "the hand program checks");
  return c.plan;
};
interface Go {
  args?: [string, Value][];
  labels?: readonly string[];
  candidates?: readonly string[];
  level?: "answer" | "candidates";
  table?: ContextColumn[];
  bind?: [string, number[]][];
  decide?: (d: Decision) => boolean | undefined;
}
const observe = (p: ProgramPlan | ProgramGraph, o: Go = {}): ObservedResult =>
  runProgramObserved(p, o.args ?? [], o.labels ?? [], o.level ?? "candidates", null, o.table ?? [], o.bind ?? [], [], o.decide ?? (() => true),
    o.candidates ?? []);
const observed = (r: ObservedResult): Observation => {
  assert.ok(r.ok, `observed run succeeds: ${r.ok ? "" : `${r.reason} ${JSON.stringify(r.site)}`}`);
  return r.observation;
};
const itemOf = (r: PortableResult) => hex(resultBytes(r));

/** The independent re-encoding of a received result from what a recipient can inspect. */
function reencoded(r: PortableResult): string {
  const form = resultForm(r);
  if (form === "refusal") {
    const { reason, site } = resultRefusal(r);
    return refusalItem(reason, site);
  }
  const fieldsOf = (rec: "answer" | "candidates") =>
    Array.from({ length: resultFields(r, rec) }, (_, i) => rebuilt(resultField(r, rec, i).label, resultField(r, rec, i).value));
  // pair() sorts by hand; the received order must already be that order.
  for (const rec of form === "answer" ? ["answer"] as const : ["answer", "candidates"] as const) {
    const labels = resultLabels(r, rec);
    assert.deepEqual(labels, labels.slice().sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b))));
  }
  return form === "answer" ? answerItem(fieldsOf("answer")) : candidatesItem(fieldsOf("answer"), fieldsOf("candidates"));
}

/** Decode with and without the expected digest; check bytes, length, digest and the independent re-encoding. */
function receive(h: string, digest: string): PortableResult {
  const results: PortableResult[] = [];
  for (const expected of [undefined, unhex(digest)]) {
    const d = decodeResult(unhex(h), expected);
    assert.ok(d.ok, `decodes: ${d.ok ? "" : d.reason}`);
    assert.deepEqual([itemOf(d.result), resultLength(d.result), hex(resultDigest(d.result))], [clean(h), unhex(h).length, digest]);
    assert.equal(reencoded(d.result), clean(h));
    results.push(d.result);
  }
  return results[0]!;
}
/** Encode an observation; check bytes, length and digest against the hand item; decode it back. */
function sent(o: Observation, h: string): PortableResult {
  const r = encodeObservation(o);
  assert.deepEqual([itemOf(r), resultLength(r), hex(resultDigest(r))], [clean(h), unhex(h).length, sha(h)]);
  receive(h, sha(h));
  return r;
}

// ---------------------------------------------------------------------------------------------
// §1 Same result from different programs

const P_PLAN = planOf(PROGRAM_P);
const Q_PLAN = planOf(PROGRAM_Q);
const parentOf = (pin: string) => clean(program({
  params: [decl.param("r", "relation", OK_T)],
  imports: [imp("p", pin, iface([decl.param("r", "relation", OK_T)], [], [ar(tx("keep"), OK_T)]))],
  instructions: [decl.ins("c", call("p", [arg("r", "relation", opd("r"))], [], ["keep"]))],
  outputs: [decl.out("keep", OK_T, opd("c", "keep"))],
}));
const PP = graphOf(parentOf(sha(PROGRAM_P)), [PROGRAM_P]);
const PQ = graphOf(parentOf(sha(PROGRAM_Q)), [PROGRAM_Q]);
const BOTH_ROWS = standalone(OK_T, ar(ar("f4"), ar("f5")));

describe("result bytes §1: the same result from different programs", () => {
  test("empty input: P, Q and both parents send the 59-octet Answer and the 68-octet Candidates item", () => {
    for (const p of [P_PLAN, Q_PLAN, PP, PQ]) {
      const a = sent(observed(observe(p, { args: [["r", value(NO_ROWS)]], labels: ["keep"], level: "answer" })), HAND.empty);
      const c = sent(observed(observe(p, { args: [["r", value(NO_ROWS)]], labels: ["keep"] })), HAND.emptyCandidates);
      assert.deepEqual([resultForm(a), resultForm(c), resultFields(c, "candidates")], ["answer", "candidates", 0]);
      assert.equal(itemOf(projectResult(c)), HAND.empty);
      assert.equal(hex(resultDigest(projectResult(c))), PUBLISHED.empty[1]);
    }
  });
  test("both Boolean rows: P and its parent send the 61-octet true row; Q sends the false row", () => {
    for (const p of [P_PLAN, PP]) sent(observed(observe(p, { args: [["r", value(BOTH_ROWS)]], labels: ["keep"], level: "answer" })), HAND.trueRow);
    const q = encodeObservation(observed(observe(Q_PLAN, { args: [["r", value(BOTH_ROWS)]], labels: ["keep"], level: "answer" })));
    assert.equal(itemOf(q), answerItem([["keep", OK_T, ar(ar("f4"))]]));
    assert.notEqual(itemOf(q), HAND.trueRow);
  });
  test("a designated empty field of the same type is not the empty candidate record; both project to the same Answer", () => {
    const twin = planOf(TWIN);
    const o = observed(observe(twin, { args: [["r", value(NO_ROWS)], ["t", value(NO_ROWS)]], labels: ["keep"], candidates: ["input"] }));
    const h = candidatesItem([KEEP_EMPTY], [field("input", NO_ROWS)]);
    const r = sent(o, h);
    assert.notEqual(itemOf(r), HAND.emptyCandidates);
    assert.equal(itemOf(projectResult(r)), HAND.empty);
    assert.deepEqual(resultLabels(r, "candidates"), ["input"]);
  });
  test("every supplied item decodes with and without its digest", () => {
    for (const k of ["empty", "trueRow", "emptyCandidates", "inspect", "sameAnswer", "before", "after"] as const) receive(P(k), PUBLISHED[k][1]);
    receive(HAND.zero, "24315f0f6fc1370565f4d4679e4be410268af15eceb35a325fee7b71743eef0f");
  });
});

// ---------------------------------------------------------------------------------------------
// §2 A refusal inside a call

const KX = () => value(qValue([x]));

export const inspectRun = (graph: ProgramGraph, labels: string[], level: "answer" | "candidates", candidates: string[] = []) =>
  observe(graph, {
    args: [["keys", KX()]], labels, candidates, level, table: [catalog([], { pointers: "withhold" })], bind: [["evidence", [0]]],
  });

describe("result bytes §2: a refusal inside a call", () => {
  test("the parent requesting both Inspect outputs: incomplete at instructions[0]/instructions[2], 80 octets at every level", () => {
    const g = graphOf(INSPECT_PARENT, [INSPECT]);
    const sentItems = new Set<string>();
    for (const [labels, candidates] of [[["queue"], []], [["queue"], ["flags"]], [["flags"], ["queue"]], [["queue", "flags"], []]] as const) {
      for (const level of ["answer", "candidates"] as const) {
        const r = inspectRun(g, [...labels], level, [...candidates]);
        assert.ok(!r.ok);
        const p = sent(r.observation, HAND.inspect);
        assert.equal(projectResult(p), p, "a refusal projects to itself");
        assert.deepEqual(resultRefusal(p), { reason: "incomplete", site: [["instructions", 0n], ["instructions", 2n]] });
        sentItems.add(itemOf(p));
      }
    }
    assert.equal(sentItems.size, 1);
    // A different root program with the same reason and path: the twinned parent selecting queue.
    const t = inspectRun(graphOf(INSPECT_TWINNED, [INSPECT]), ["queue"], "candidates");
    assert.ok(!t.ok);
    sent(t.observation, HAND.inspect);
    // Changing the final ordinal from 2 to 3 changes the refusal.
    const three = refusalItem("incomplete", [["instructions", 0], ["instructions", 3]]);
    assert.notEqual(sha(three), PUBLISHED.inspect[1]);
    receive(three, sha(three));
  });
});

// ---------------------------------------------------------------------------------------------
// §3 Same answer, one fewer witness, and §4's zero witnesses

// v passes through a call that also takes ps, so selecting v demands ps and s qualifies as a
// candidate (09 §5: a demanded call demands every argument producer).
const SINK = clean(program({
  params: [decl.param("a", "relation", V_T), decl.param("b", "relation", W_T)],
  outputs: [decl.out("first", V_T, opd("a"))],
}));
const SYNTH = clean(program({
  params: [decl.param("pv", "relation", V_T), decl.param("ps", "relation", W_T)],
  imports: [imp("sink", sha(SINK), iface([decl.param("a", "relation", V_T), decl.param("b", "relation", W_T)], [], [ar(tx("first"), V_T)]))],
  instructions: [decl.ins("c", call("sink", [arg("a", "relation", opd("pv")), arg("b", "relation", opd("ps"))], [], ["first"]))],
  outputs: [decl.out("v", V_T, opd("c", "first")), decl.out("s", W_T, opd("ps"))],
}));

describe("result bytes §§3–4: the synthetic label example sent from a program that exports its arguments", () => {
  const g = graphOf(SYNTH, [SINK]);
  const run = (ws: string[], level: "answer" | "candidates", candidates = ["s"]) => observed(observe(g, {
    args: [["pv", value(standalone(V_T, V_ROWS))], ["ps", value(standalone(W_T, wRows(...ws)))]], labels: ["v"], candidates, level,
  }));
  test("before J,K 137; after K 131; both Answer 76; zero witnesses 125; no designation lacks s", () => {
    const before = sent(run(["J", "K"], "candidates"), HAND.before);
    const after = sent(run(["K"], "candidates"), HAND.after);
    sent(run(["J", "K"], "answer"), HAND.sameAnswer);
    sent(run(["K"], "answer"), HAND.sameAnswer);
    const zero = sent(run([], "candidates"), HAND.zero);
    for (const r of [before, after, zero]) assert.equal(itemOf(projectResult(r)), HAND.sameAnswer);
    const none = sent(run(["K"], "candidates", []), candidatesItem([V_FIELD], []));
    assert.deepEqual(resultLabels(none, "candidates"), []);
    // The digests are commitments only; the contents differ.
    assert.notEqual(itemOf(before), itemOf(after));
  });
  test("the support comparison is not a result: the result reader refuses both published reports as invalid-encoding", () => {
    assert.deepEqual(decodeResult(unhex(P("support"))), { ok: false, reason: "invalid-encoding" });
    const zeroReport = P("support")
      .replace(clean(PUBLISHED.after[1]), "24315f0f6fc1370565f4d4679e4be410268af15eceb35a325fee7b71743eef0f")
      .replace(clean("8183617af5614a8080"), clean("8283617af5614a83617af5614b8080"));
    assert.deepEqual(measure(zeroReport), [311, "38f1bb29d538b992df914184786ecbbe23739c68aa1aaa6a92222b97c84f9ee9"]);
    assert.deepEqual(decodeResult(unhex(zeroReport)), { ok: false, reason: "invalid-encoding" });
  });
});

// ---------------------------------------------------------------------------------------------
// §5 Decoding: every result mutation, adjacent phases and truncations

const refuse = (h: string, expected?: string) => {
  const d = decodeResult(unhex(h), expected === undefined ? undefined : unhex(expected));
  assert.equal(d.ok, false, `refused: ${h.slice(0, 80)}`);
  assert.deepEqual(Object.keys(d).sort(), ["ok", "reason"], "a decoder error carries only its reason");
  return d.ok ? null : d.reason;
};
const OUT = pair([KEEP_TRUE]);
const SITE = ar(ar(tx("instructions"), "00"), ar(tx("instructions"), "02"));

describe("result bytes §5: decoding mutations", () => {
  test("framing and domain: a trailing octet, a support item and a support domain on a result", () => {
    assert.equal(refuse(P("empty") + "f6"), "invalid-encoding");
    assert.equal(refuse(P("support")), "invalid-encoding");
    assert.equal(refuse(hd(4, 5) + tx("rhizomatic.support") + P("empty").slice(2 + tx("rhizomatic.result").length)), "invalid-encoding");
    assert.equal(refuse(hd(4, 5) + tx("rhizomatic.value") + P("empty").slice(2 + tx("rhizomatic.result").length)), "invalid-encoding");
    assert.equal(refuse("80"), "invalid-encoding");
    assert.equal(refuse(ar("02", tx("rhizomatic.result"))), "invalid-encoding");
    assert.equal(refuse(""), "invalid-encoding");
  });
  test("generation and profile: generation 3 without outputs, a missing profile, a profile of another name", () => {
    assert.equal(refuse(ar(tx("rhizomatic.result"), "03", tx("preview.1"), tx("answer"))), "unsupported");
    assert.equal(refuse(ar(tx("rhizomatic.result"), "02")), "unsupported");
    assert.equal(refuse(ar(tx("rhizomatic.result"))), "unsupported");
    assert.equal(refuse(ar(tx("rhizomatic.result"), "02", tx("preview.2"), tx("answer"), OUT)), "unsupported");
    assert.equal(refuse(ar(tx("rhizomatic.result"), tx("2"), tx("preview.1"), tx("answer"), OUT)), "unsupported");
    assert.equal(refuse(ar(tx("rhizomatic.result"), "1802", tx("preview.1"), tx("answer"), OUT)), "invalid-encoding", "a nonminimal 2 is a framing fault");
    // The second result of §1 with generation 3 and its final f5 deleted: framing decides first.
    const p = P("trueRow");
    const g3 = p.replace("7402697072", "7403697072");
    assert.notEqual(g3, p);
    assert.equal(refuse(g3.slice(0, -2)), "invalid-encoding");
    assert.equal(refuse(g3), "unsupported");
  });
  test("shape: empty outputs, a Bool field, repeats, wire order, sites and reasons", () => {
    const A = (outputs: string) => envelope(5, "answer") + outputs;
    assert.equal(refuse(A(ar(ar("0e", ar()), ar()))), "invalid-result");
    assert.equal(refuse(A(pair([["keep", "00", "f4"]]))), "invalid-result");
    // A set of a scalar or of a set is not a relation.
    assert.equal(refuse(A(pair([["keep", ar("0d", "00"), ar("f5")]]))), "invalid-result");
    assert.equal(refuse(A(pair([["keep", ar("0d", OK_T), ar()]]))), "invalid-result");
    // keep repeated in candidates, or a row repeated within keep.
    assert.equal(refuse(envelope(6, "candidates") + OUT + pair([KEEP_TRUE])), "invalid-result");
    assert.equal(refuse(A(pair([["keep", OK_T, ar(ar("f5"), ar("f5"))]]))), "invalid-result");
    assert.equal(refuse(A(pair([["keep", OK_T, ar(ar("f5"), ar("f4"))]]))), "invalid-result");
    // z then aa: shorter encoded text first, as in a declaration order, is not Text order.
    const za = ar(ar("0e", ar(ar(tx("z"), OK_T), ar(tx("aa"), OK_T))), ar(ar(), ar()));
    assert.equal(refuse(A(za)), "invalid-result");
    assert.ok(decodeResult(unhex(A(pair([["aa", OK_T, ar()], ["z", OK_T, ar()]])))).ok, "aa then z is the wire order");
    // Missing or extra items, a payload count that disagrees, a label that is empty or not Text.
    assert.equal(refuse(envelope(4, "answer")), "invalid-result");
    assert.equal(refuse(envelope(6, "answer") + OUT + pair([])), "invalid-result");
    assert.equal(refuse(envelope(5, "candidates") + OUT), "invalid-result");
    assert.equal(refuse(envelope(7, "candidates") + OUT + pair([]) + "f6"), "invalid-result");
    assert.equal(refuse(envelope(5, "Answer") + OUT), "invalid-result");
    assert.equal(refuse(A(ar(ar("0e", ar(ar(tx("keep"), OK_T))), ar()))), "invalid-result");
    assert.equal(refuse(A(pair([["", OK_T, ar()]]))), "invalid-result");
    assert.equal(refuse(A(ar(ar("0e", ar(ar(bs("6b"), OK_T))), ar(ar())))), "invalid-result");
    assert.equal(refuse(A(ar(ar("0d", OK_T), ar()))), "invalid-result");
    assert.equal(refuse(A(ar(ar("0e", ar(ar(tx("keep"), OK_T))), ar(ar()), ar()))), "invalid-result");
    // Sites: a Text ordinal, a negative ordinal, an empty site, the reason invalid-publication.
    const R = (reason: string, site: string) => envelope(6, "refusal") + tx(reason) + site;
    assert.ok(decodeResult(unhex(R("incomplete", SITE))).ok, "the §2 refusal itself decodes");
    assert.equal(R("incomplete", SITE), P("inspect"));
    assert.equal(refuse(R("incomplete", ar(ar(tx("instructions"), "00"), ar(tx("instructions"), tx("2"))))), "invalid-result");
    assert.equal(refuse(R("incomplete", ar(ar(tx("instructions"), "00"), ar(tx("instructions"), "22")))), "invalid-result");
    assert.equal(refuse(R("incomplete", ar(ar(tx("instructions"), "00"), ar(tx("instructions"), "c3" + bs("010000000000000000"))))), "invalid-result");
    assert.equal(refuse(R("incomplete", ar())), "invalid-result");
    assert.equal(refuse(R("invalid-publication", SITE)), "invalid-result");
    assert.equal(refuse(R("Incomplete", SITE)), "invalid-result");
    assert.equal(refuse(R("incomplete", ar(ar(tx("instructions"), "00", "00")))), "invalid-result");
    assert.equal(refuse(R("incomplete", ar(ar(tx("instructions"))))), "invalid-result");
    assert.equal(refuse(R("incomplete", ar(ar(tx("calls"), "00")))), "invalid-result");
    assert.equal(refuse(R("incomplete", ar(tx("instructions"), "00"))), "invalid-result");
    assert.equal(refuse(R("incomplete", tx("instructions"))), "invalid-result");
    assert.equal(refuse(envelope(5, "refusal") + tx("incomplete")), "invalid-result");
    assert.equal(refuse(envelope(7, "refusal") + tx("incomplete") + SITE + "f6"), "invalid-result");
  });
  test("the digest last: the first Answer's digest against its Candidates item, a one-bit change, and only on a valid item", () => {
    assert.equal(refuse(P("emptyCandidates"), PUBLISHED.empty[1]), "address-mismatch");
    const flipped = (PUBLISHED.empty[1].slice(0, 63) + (PUBLISHED.empty[1].endsWith("0") ? "1" : "0"));
    assert.equal(refuse(P("empty"), flipped), "address-mismatch");
    assert.ok(decodeResult(unhex(P("empty")), unhex(PUBLISHED.empty[1])).ok);
    // A result digest equal to a program pin's length is still only a commitment to this item.
    assert.equal(refuse(P("inspect"), sha(INSPECT)), "address-mismatch");
  });
  test("adjacent phases combined: the earlier phase decides", () => {
    const meter = () => new ResultWork();
    // Host argument (a 31-octet digest) before the octet ceiling is irrelevant here: TypeError.
    assert.throws(() => decodeResult(unhex(P("empty")), new Uint8Array(31)), TypeError);
    // Framing before generation: generation 3 and truncated.
    const g3 = P("empty").replace("7402697072", "7403697072");
    assert.equal(refuse(g3.slice(0, -2)), "invalid-encoding");
    // Generation before shape: generation 3 with empty outputs; profile 2 with a Bool field.
    assert.equal(refuse(envelope(5, "answer").replace("7402697072", "7403697072") + ar(ar("0e", ar()), ar())), "unsupported");
    assert.equal(refuse(ar(tx("rhizomatic.result"), "02", tx("preview.2"), tx("answer"), pair([["keep", "00", "f4"]]))), "unsupported");
    // Shape before the digest: an empty outputs record with a wrong digest; a wrong reason with the digest of the right item.
    assert.equal(refuse(envelope(5, "answer") + ar(ar("0e", ar()), ar()), PUBLISHED.empty[1]), "invalid-result");
    assert.equal(refuse(envelope(6, "refusal") + tx("invalid-publication") + SITE, PUBLISHED.inspect[1]), "invalid-result");
    // Framing before generation before shape before digest, all four at once.
    assert.equal(refuse(g3.slice(0, -2), PUBLISHED.empty[1]), "invalid-encoding");
    // The digest is never computed for a refused representation.
    const m = meter();
    decodeResult(unhex(envelope(5, "answer") + ar(ar("0e", ar()), ar())), undefined, m);
    decodeResult(unhex(g3), undefined, m);
    decodeResult(unhex(g3.slice(0, -2)), undefined, m);
    assert.deepEqual([m.value.work.hashed, m.decodings], [0, 3]);
    // One hash of the whole item on a valid representation, mismatch included.
    const m2 = meter();
    decodeResult(unhex(P("emptyCandidates")), unhex(PUBLISHED.empty[1]), m2);
    assert.equal(m2.value.work.hashed, PUBLISHED.emptyCandidates[0]);
  });
  test("every truncation of a small item and of the §2 refusal is invalid-encoding", () => {
    for (const k of ["empty", "emptyCandidates", "inspect"] as const) {
      const b = unhex(P(k));
      for (let n = 0; n < b.length; n += 1) {
        const d = decodeResult(b.subarray(0, n));
        assert.deepEqual(d, { ok: false, reason: "invalid-encoding" }, `${k} cut at ${n}`);
      }
    }
  });
});
