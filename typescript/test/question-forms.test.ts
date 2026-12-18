// Slice 4.18 (docs/alg2/4-18-replay-question.md), evidence 3: vectors/alg2/replay.md §§1–3 and 8,
// each address changed alone, the context compared exactly, all ten key schemas with both strict
// flags, and the names that order differently in UTF-8 and UTF-16. Every claim is built by the hand
// encoders before the check; every q by qHex of ./hand.ts.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisBytes } from "../src/basis.ts";
import { questionRequest } from "../src/question.ts";
import { decodeRequest, inspectRequest, responseType, makePrefix, PrefixBudget, sizeKeyQuestion, RequestWork } from "../src/request.ts";
import { rootBindingBytes } from "../src/root.ts";
import { replayRecordRoot } from "../src/retain.ts";
import {
  a as A_REF, ALL_KEY, ALL_KEY_T, ar, AUTHOR_KEY_T, authorKey, bs, clean, hex, INCOMING_T, incomingKey, int, K, LOCATION_KEY_T, locationKey, qHex,
  REF_KEY_T, refKey, sha, tg, tx, unhex,
} from "./hand.ts";
import { EMPTY_RECORD, Q_ARG } from "./basis-fixture.ts";
import {
  evaluationHex, G, ONE, ONE_EVALUATION_PUBLISHED, ONE_REPLAY_PUBLISHED, TWO, TWO_EVALUATION_PUBLISHED, TWO_REPLAY_PUBLISHED, TWO_SPEC, X, Y,
  type EvaluationSpec, type Request,
} from "./replay-fixture.ts";
import { p1, rColumn, rInputs, TWO_INVOCATION, X2 } from "./retain-cases.ts";
import { retain } from "./retain-fixture.ts";
import { R_PROGRAM } from "./produce-fixture.ts";
import { rootHex, type Component } from "./invocation-fixture.ts";
import { col, pairValue, selectionOf } from "./root-fixture.ts";
import { ask, checkMatch, claimOf, itemsOf, reviewed, valueOf, type Claim, type Recipient } from "./question-fixture.ts";

const sized = (h: string) => [unhex(h).length, sha(h)];
const Q = clean(qHex("53", "01", "50", null, "body", REF_KEY_T, refKey(A_REF)));

/** §1's root and Basis, §2's Basis, from the 4.17 producer at their published lengths and digests. */
const ONE_ITEMS = (() => {
  const p = retain(p1());
  const root = hex(rootBindingBytes(replayRecordRoot(p.r.record!)));
  const basis = hex(basisBytes(p.r.basis!));
  assert.deepEqual(sized(root), [100, ONE.invocation]);
  assert.deepEqual(sized(basis), [116, ONE.basis]);
  return { root, basis };
})();
const TWO_BASIS = (() => {
  const b = hex(basisBytes(retain(rInputs(rColumn("L"))).r.basis!));
  assert.deepEqual(sized(b), [462, TWO.basis]);
  return b;
})();
const ONE_CLAIM: Claim = { replay: clean(ONE_REPLAY_PUBLISHED), evaluation: clean(ONE_EVALUATION_PUBLISHED), basis: ONE_ITEMS.basis, invocation: ONE_ITEMS.root };
const TWO_CLAIM: Claim = { replay: clean(TWO_REPLAY_PUBLISHED), evaluation: clean(TWO_EVALUATION_PUBLISHED), basis: TWO_BASIS, invocation: clean(TWO_INVOCATION) };
/** R at L's coordinates with trust (54, 07), history; metadata only. */
const L_COLUMN = (name = "L") => col({ name, source: "53", revision: "01", boundary: "50", authority: "54", choice: "07" });
const rRecipient = (o: { table?: () => readonly unknown[]; context?: string; assignments?: Recipient["assignments"] } = {}): Recipient => ({
  selection: () => selectionOf(R_PROGRAM, []), args: () => [["r", pairValue(Q_ARG)]], answers: ["o"],
  table: o.table ?? (() => [L_COLUMN()]), assignments: o.assignments ?? [["s", [0]]],
  context: () => valueOf(o.context ?? EMPTY_RECORD),
});
const pRecipient = (): Recipient => ({ ...p1(), table: () => [] });

describe("§§1–2: the published reports under the recipient's own choices", () => {
  test("§1 P with no sources: no revision and no request", () => {
    const items = itemsOf(ONE_CLAIM);
    assert.equal(sha(ONE_CLAIM.replay), ONE.replay.digest);
    const a = ask(items, pRecipient());
    checkMatch(a, items, ONE_CLAIM, { columns: [], requests: [] });
    assert.deepEqual([a.meter.digestComparisons, a.meter.digestOctets, a.meter.contexts, a.meter.names, a.meter.built], [4, 128, 1, 0, 0]);
  });

  test("§2 one covered read: L's column and the 89-octet q of receipts §1", () => {
    const items = itemsOf(TWO_CLAIM);
    assert.equal(sha(TWO_CLAIM.replay), TWO.replay.digest);
    assert.equal(unhex(Q).length, 89);
    checkMatch(ask(items, rRecipient()), items, TWO_CLAIM, { columns: [0], requests: [{ revision: 0, q: Q }] });
  });

  test("each address changed alone is a negative answer before the context; the step shows in the counters", () => {
    const variants: [Claim, number][] = [
      [{ ...TWO_CLAIM, expected: sha(ONE_CLAIM.replay) }, 1],
      [{ ...TWO_CLAIM, evaluation: ONE_CLAIM.evaluation }, 2],
      [{ ...TWO_CLAIM, basis: ONE_CLAIM.basis }, 3],
      [{ ...TWO_CLAIM, invocation: ONE_CLAIM.invocation }, 4],
    ];
    for (const [c, k] of variants) {
      const a = ask(itemsOf(c), rRecipient());
      assert.deepEqual([a.r.ok, a.meter.digestComparisons, a.meter.contexts, a.meter.bindings, a.meter.negatives], [false, k, 0, 0, 1], `link ${k}`);
      assert.deepEqual(a.seen, []);
    }
  });

  test("§3 supply changes leave the items and the question; §8 changed proof sets with fresh addresses preserve the question", () => {
    const sorted = (ps: readonly string[]) => [...ps].sort();
    const eight = [
      [[Y, X2], 577, "6ef91b0e583f3055b103592bab4a15f26229c79fbdea5a2c5fbe925bf65d2268", "9accc06d7aa1725dcfc41aceead59b7affb62262d23d99732f4da29f76b3ac0f"],
      [[Y, X2, X], 746, "753f031b70d3de7bd11d47209624a5045b2e26c2d5efccafd192aec04dd8be5c", "f4d5477111dfd67858458429bde4f70cb58510b8f27f8cf3b95077d4d4d16564"],
    ] as const;
    for (const [proofs, octets, ev, rp] of eight) {
      const evaluation = evaluationHex({ ...TWO_SPEC, authentications: sorted(proofs) });
      assert.deepEqual(sized(evaluation), [octets, ev]);
      const c = claimOf(evaluation, TWO_BASIS, TWO_CLAIM.invocation);
      assert.equal(sha(c.replay), rp);
      const items = itemsOf(c);
      checkMatch(ask(items, rRecipient()), items, c, { columns: [0], requests: [{ revision: 0, q: Q }] });
      // Under §2's original expected digest the fresh report is another claim.
      assert.equal(ask(itemsOf({ ...c, expected: sha(TWO_CLAIM.replay) }), rRecipient()).r.ok, false);
    }
    // The recipient without permission to run R: a denied execution decision.
    const denied = ask(itemsOf(TWO_CLAIM), { ...rRecipient(), decide: (d) => d.kind !== "execution" });
    assert.deepEqual([denied.r.ok, denied.meter.refusals, denied.seen.length], [false, 1, 1]);
    // A trust coordinate the recipient does not establish: another root.
    const trust = ask(itemsOf(TWO_CLAIM), rRecipient({ table: () => [col({ name: "L", source: "53", revision: "01", boundary: "50", authority: "54", choice: "08" })] }));
    assert.deepEqual([trust.r.ok, trust.meter.root.matches], [false, 0]);
  });
});

// ---------------------------------------------------------------------------------------------
// The context

const field = (name: string, type: string, payload: string) => ar(ar("0e", ar(ar(tx(name), type))), ar(payload));
const declaration = (media: string, text: string) => ar(ar(tx(media), bs(Buffer.from(text, "utf8").toString("hex"))), "f5");
const REVIEWED_T = ar("0f", ar("03", "00"));
const numberField = (n: number, d: number) => field("n", "01", ar(int(n), int(d)));
const opaque = (h: string) => field("doc", "03", ar(tx("application/cbor"), bs(h)));
/** A claim over §2 with the given context. */
const contextClaim = (context: string): Claim =>
  claimOf(evaluationHex({ ...TWO_SPEC, context }), TWO_BASIS, TWO_CLAIM.invocation);

describe("the context: full type and canonical payload", () => {
  test("by hand: the reviewed field of §3 is the tuple of a text/plain declaration and true", () => {
    assert.equal(reviewed(), field("reviewed", REVIEWED_T, declaration("text/plain", "verified publication authorship")));
  });

  const cases: readonly (readonly [string, string, string])[] = [
    ["the field's name", reviewed(), field("reviewer", REVIEWED_T, declaration("text/plain", "verified publication authorship"))],
    ["the field's type", field("xs", ar("0d", "01"), "80"), field("xs", ar("0d", "02"), "80")],
    ["an empty list against an empty set", field("xs", ar("0c", "01"), "80"), field("xs", ar("0d", "01"), "80")],
    ["the declaration", reviewed(), reviewed("checked external grant")],
    ["the media type", reviewed(), field("reviewed", REVIEWED_T, declaration("text/markdown", "verified publication authorship"))],
    ["the last octet", reviewed(), reviewed("verified publication authorshiq")],
    ["the Number's denominator", numberField(1, 2), numberField(1, 3)],
    ["the Number's numerator", numberField(1, 2), numberField(3, 2)],
    ["an opaque document", opaque("ff"), opaque("fe")],
    ["an empty record against a premise", EMPTY_RECORD, reviewed()],
  ];
  for (const [what, claimed, other] of cases) {
    test(`${what}: equal contexts match; a change stops before binding`, () => {
      const c = contextClaim(claimed);
      const items = itemsOf(c);
      checkMatch(ask(items, rRecipient({ context: claimed })), items, c, { columns: [0], requests: [{ revision: 0, q: Q }] });
      const a = ask(items, rRecipient({ context: other }));
      assert.deepEqual([a.r.ok, a.meter.contexts, a.meter.bindings, a.meter.negatives], [false, 1, 0, 1]);
      assert.deepEqual(a.seen, []);
      // And the other way round: the claim with the other context, the recipient with the first.
      const reversed = contextClaim(other);
      assert.equal(ask(itemsOf(reversed), rRecipient({ context: claimed })).r.ok, false);
    });
  }

  test("an opaque ff document is compared verbatim, never parsed", () => {
    const c = contextClaim(opaque("ff"));
    const a = ask(itemsOf(c), rRecipient({ context: opaque("ff") }));
    assert.ok(a.r.ok);
    // The value meter saw the octets of the field name, media, document and the declaration, and no decoding.
    assert.ok(a.meter.value.toJSON().octets >= 1);
  });
});

// ---------------------------------------------------------------------------------------------
// All ten key schemas, both strict flags

const TARGET = tg.entity("41");
const KEYS: readonly (readonly [index: string, keyT: string, key: string])[] = [
  ["body", REF_KEY_T, refKey(A_REF)],
  ["pointers", REF_KEY_T, refKey(A_REF)],
  ["incoming", INCOMING_T.t, incomingKey({ target: TARGET })],
  ["incoming", INCOMING_T.rt, incomingKey({ role: "x", target: TARGET })],
  ["incoming", INCOMING_T.ct, incomingKey({ context: null, target: TARGET })],
  ["incoming", INCOMING_T.crt, incomingKey({ context: "c", role: "x", target: TARGET })],
  ["location", LOCATION_KEY_T, locationKey("here", "file")],
  ["author", AUTHOR_KEY_T, authorKey(K)],
  ["proof", REF_KEY_T, refKey(A_REF)],
  ["all", ALL_KEY_T, ALL_KEY],
];

describe("all ten key schemas", () => {
  test("one entry per schema under L, strict alternating: each q from L's prefix, its index and its whole key", () => {
    const utf8 = (s: string) => Buffer.from(s, "utf8");
    const entries = KEYS.map(([index, keyT, key]) => ({ index, key: ar(keyT, key), q: clean(qHex("53", "01", "50", null, index, keyT, key)) }))
      .sort((a, b) => Buffer.compare(utf8(a.index), utf8(b.index)) || Buffer.compare(unhex(a.key), unhex(b.key)));
    const requests: Request[] = entries.map((e, i) => ({ name: "L", index: e.index, key: e.key, strict: i % 2 === 0 ? "f5" : "f4", authorities: [G] }));
    const spec: EvaluationSpec = { ...TWO_SPEC, requests };
    const c = claimOf(evaluationHex(spec), TWO_BASIS, TWO_CLAIM.invocation);
    const items = itemsOf(c);
    const a = ask(items, rRecipient());
    const d = checkMatch(a, items, c, { columns: [0], requests: entries.map((e) => ({ revision: 0, q: e.q })) });
    // The row kind is implicit in the index and absent from q's bytes. Check the
    // reconstructed handle against a standalone read of each hand-encoded request.
    for (const [position, e] of entries.entries()) {
      const decoded = decodeRequest(unhex(e.q));
      assert.ok(decoded.ok);
      const got = questionRequest(d, position).question;
      assert.deepEqual(responseType(got), responseType(decoded.request), e.index);
      assert.deepEqual(inspectRequest(got), inspectRequest(decoded.request), e.index);
    }
    assert.deepEqual([a.meter.built, a.meter.questionOctets], [10, entries.reduce((n, e) => n + unhex(e.q).length, 0)]);
  });

  test("the single-key writer checks the schema before sizing and writes a fitted q once", () => {
    const m = new RequestWork();
    const prefix = makePrefix({ ...L_COLUMN() }, null, new PrefixBudget(), m);
    const body = decodeRequest(unhex(Q));
    assert.ok(body.ok);
    const { key } = inspectRequest(body.request);
    assert.equal(sizeKeyQuestion(prefix, "author", key, m), null);
    assert.throws(() => sizeKeyQuestion(prefix, "Body", key, m), TypeError);
    assert.throws(() => sizeKeyQuestion(prefix, "body", new Proxy(key, {}), m), TypeError);
    assert.throws(() => sizeKeyQuestion(new Proxy(prefix, {}), "body", key, m), TypeError);
    const sized = sizeKeyQuestion(prefix, "body", key, m);
    assert.ok(sized);
    assert.deepEqual([sized.octets, m.emitted], [89, 0]);
    assert.deepEqual(responseType(sized.build()), responseType(body.request));
    assert.throws(() => sized.build(), /written once/);
    assert.equal(m.emitted, 89);
  });
});

// ---------------------------------------------------------------------------------------------
// Names: a proper prefix, empty Text, U+FEFF, UTF-8 against UTF-16 and canonically equivalent spellings

const NAMES = ["\u{10000}", "é", "", "﻿", "ab", "é", "\u{e000}", "a"] as const;
const BY_UTF8 = [...NAMES].sort((x, y) => Buffer.compare(Buffer.from(x, "utf8"), Buffer.from(y, "utf8")));

describe("eight names at equal coordinates in one slot", () => {
  test("by hand: the UTF-8 order differs from the UTF-16 order", () => {
    assert.deepEqual(BY_UTF8, ["", "a", "ab", "é", "é", "\u{e000}", "﻿", "\u{10000}"]);
    assert.notDeepEqual([...NAMES].sort(), BY_UTF8);
  });

  test("eight revisions in UTF-8 order, each reaching its own original column; eight equal q", () => {
    const comp = (name: string): Component => [name, "53", "50", [], ["54", "07"]];
    const root = rootHex({
      pin: sha(R_PROGRAM), publications: [], args: [Q_ARG], outputs: [0], candidates: [], level: "replay", at: null, batch: false,
      slots: [NAMES.map(comp)], restrictions: [],
    });
    const spec: EvaluationSpec = {
      ...TWO_SPEC, invocation: sha(root), revisions: BY_UTF8.map((n) => [n, "01"] as const),
      requests: BY_UTF8.map((name, i) => ({ ...TWO_SPEC.requests[0]!, name, strict: i % 2 === 0 ? "f5" : "f4" })),
    };
    // The Basis is not inspected beyond its identity: §2's stands in.
    const c = claimOf(evaluationHex(spec), TWO_BASIS, root);
    const items = itemsOf(c);
    const recipient = rRecipient({ table: () => NAMES.map((n) => L_COLUMN(n)), assignments: [["s", NAMES.map((_, i) => i)]] });
    const a = ask(items, recipient);
    const columns = BY_UTF8.map((n) => NAMES.indexOf(n));
    checkMatch(a, items, c, { columns, requests: BY_UTF8.map((_, i) => ({ revision: i, q: Q })) });
    assert.deepEqual([a.meter.names, a.meter.built], [8, 8]);
    // Keep all eight positions and revision bytes but extend just the last name in both
    // evaluation lists. The standalone reader accepts this internally consistent change.
    const rename = (name: string) => name === BY_UTF8.at(-1) ? name + "x" : name;
    const renamed: EvaluationSpec = {
      ...spec, revisions: spec.revisions.map(([n, v]) => [rename(n), v] as const),
      requests: spec.requests.map((r) => ({ ...r, name: rename(r.name) })),
    };
    const other = ask(itemsOf(claimOf(evaluationHex(renamed), TWO_BASIS, root)), recipient, { limits: { questions: 0 } });
    assert.deepEqual(other.r, { ok: false });
    assert.deepEqual([other.meter.revisionComparisons, other.meter.questions], [16, 0]);
    const changed: EvaluationSpec = { ...spec, revisions: spec.revisions.map(([n], i) => [n, i === 0 ? "02" : "01"] as const) };
    assert.equal(ask(itemsOf(claimOf(evaluationHex(changed), TWO_BASIS, root)), recipient).r.ok, false);
  });
});
