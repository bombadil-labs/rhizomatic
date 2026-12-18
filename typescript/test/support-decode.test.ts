// Slice 4.3 (docs/alg2/4-3-support.md), evidence 4: what a recipient can reject before recomputing.
// Result bytes §5's support rows, malformed sides, wrong arity and types, bad sites and ordinals,
// each set missing, repeated and descending rows, malformed nested values, well-formed false
// reports, adjacent error phases with the hash work at each, and every truncation of the 305 octets.
// Each mutation is made by hand on the hand items of ./support-fixture.ts; the expected decoder
// error follows from 12 §4's order and 02 §4's framing, worked out in the comments.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { decodeResult } from "../src/result.ts";
import { decodeSupport, SupportWork } from "../src/support.ts";
import { answerItem, candidatesItem } from "./result-fixture.ts";
import { rec } from "./hand.ts";
import { ar, bs, clean, int, obs, outcome, pinOf, reportHex, sha, sixSets, tripleRow, tx, unhex, verdictRow, type HandSide } from "./support-fixture.ts";
import { check } from "./support-check.ts";

const P1 = pinOf("01");
const T3 = { v: ar("0d", rec(["question", "02"], ["verdict", "00"])), s: ar("0d", rec(["question", "02"], ["verdict", "00"], ["witness", "02"])) };
const zrow = ar(tx("z"), "f5");
const ITEM = {
  answer: answerItem([["v", T3.v, ar(zrow)]]),
  before: candidatesItem([["v", T3.v, ar(zrow)]], [["s", T3.s, ar(ar(tx("z"), "f5", tx("J")), ar(tx("z"), "f5", tx("K")))]]),
  after: candidatesItem([["v", T3.v, ar(zrow)]], [["s", T3.s, ar(ar(tx("z"), "f5", tx("K")))]]),
};
const base = (o: string): HandSide => ({ expected: P1, verdict: "v", support: "s", unit: "label", actual: P1, observation: o });
const B = base(obs.candidates(sha(ITEM.before)));
const A = base(obs.candidates(sha(ITEM.after)));
const Jrow = ar(tx("z"), "f5", tx("J"));
const Krow = ar(tx("z"), "f5", tx("K"));
const CH = (sets: string[]) => outcome.changes("02", "00", "02", sets);
const SETS = ["80", "80", "80", ar(Jrow), "80", "80"];
const REPORT = reportHex(B, A, CH(SETS));
/** A report from raw parts: the array head counts the items given. */
const raw = (...items: string[]) => ar(...items);
const env = (gen = "02", profile = "preview.1") => [tx("rhizomatic.support"), gen, tx(profile)];
const sideRaw = (...items: string[]) => ar(...items);
const SIDE_B = [bs(P1), tx("v"), tx("s"), tx("label"), bs(P1), B.observation];
const SIDE_A = [bs(P1), tx("v"), tx("s"), tx("label"), bs(P1), A.observation];
const reason = (h: string) => {
  const d = decodeSupport(unhex(h));
  return d.ok ? "ok" : d.reason;
};

describe("result bytes §5: decoding is separate from verification", () => {
  test("a result decoded as a support item, and a report decoded as a result: invalid-encoding", () => {
    assert.equal(reason(ITEM.answer), "invalid-encoding");
    assert.deepEqual(decodeResult(unhex(REPORT)), { ok: false, reason: "invalid-encoding" });
    assert.equal(reason(REPORT + "f6"), "invalid-encoding", "an octet after the complete item");
  });
  test("generation 3 or another profile: unsupported; generation 3 with the final octet deleted: invalid-encoding", () => {
    assert.equal(reason(raw(...env("03"), sideRaw(...SIDE_B), sideRaw(...SIDE_A), CH(SETS))), "unsupported");
    assert.equal(reason(raw(...env("02", "preview.2"), sideRaw(...SIDE_B), sideRaw(...SIDE_A), CH(SETS))), "unsupported");
    assert.equal(reason(raw(...env("03"))), "unsupported", "nothing after the binding");
    assert.equal(reason(raw(tx("rhizomatic.support"))), "unsupported", "domain alone");
    const g3 = raw(...env("03"), sideRaw(...SIDE_B), sideRaw(...SIDE_A), CH(SETS));
    assert.equal(reason(g3.slice(0, -2)), "invalid-encoding");
  });
  test("the sixth set omitted, or the removed triple duplicated: invalid-comparison", () => {
    assert.equal(reason(reportHex(B, A, ar(tx("changes"), "02", "00", "02", ...SETS.slice(0, 5)))), "invalid-comparison");
    assert.equal(reason(reportHex(B, A, CH(["80", "80", "80", ar(Jrow, Jrow), "80", "80"]))), "invalid-comparison");
  });
  test("status with the two successful sides: invalid-comparison", () => {
    assert.equal(reason(reportHex(B, A, outcome.status())), "invalid-comparison");
  });
  test("well-formed false reports decode: J changed to K, swapped digests, another unit on both sides", () => {
    for (const [b, a, sets] of [
      [B, A, ["80", "80", "80", ar(Krow), "80", "80"]],
      [A, B, SETS],
      [{ ...B, unit: "person" }, { ...A, unit: "person" }, SETS],
    ] as const) {
      const h = reportHex(b, a, CH([...sets]));
      const d = decodeSupport(unhex(h), unhex(sha(h)));
      assert.ok(d.ok);
      check(d.report, { item: h, before: b, after: a, outcome: "changes", types: ["02", "00", "02"], sets: [...sets] });
    }
  });
  test("the first Answer digest as the expected digest of the report: address-mismatch, after one hash", () => {
    const m = new SupportWork();
    assert.deepEqual(decodeSupport(unhex(REPORT), unhex(sha(ITEM.answer)), m), { ok: false, reason: "address-mismatch" });
    assert.deepEqual([m.value.work.hashed, m.inputOctets], [305, 305]);
  });
});

describe("malformed sides, outcomes and sets", () => {
  const withSide = (which: 0 | 1, items: string[]) => raw(...env(), which === 0 ? sideRaw(...items) : sideRaw(...SIDE_B), which === 1 ? sideRaw(...items) : sideRaw(...SIDE_A), CH(SETS));
  test("side arity, pins, labels, the actual pin and the observation item", () => {
    const cases: [string, string[]][] = [
      ["five items", SIDE_B.slice(0, 5)],
      ["seven items", [...SIDE_B, "f6"]],
      ["a 31-octet expected pin", [bs("01".repeat(31)), ...SIDE_B.slice(1)]],
      ["a 33-octet expected pin", [bs("01".repeat(33)), ...SIDE_B.slice(1)]],
      ["a Text expected pin", [tx("pin"), ...SIDE_B.slice(1)]],
      ["a null expected pin", ["f6", ...SIDE_B.slice(1)]],
      ["a Bstr verdict label", [SIDE_B[0]!, bs("76"), ...SIDE_B.slice(2)]],
      ["an integer unit", [...SIDE_B.slice(0, 3), "00", ...SIDE_B.slice(4)]],
      ["a 31-octet actual pin", [...SIDE_B.slice(0, 4), bs("01".repeat(31)), SIDE_B[5]!]],
      ["false as the actual pin", [...SIDE_B.slice(0, 4), "f4", SIDE_B[5]!]],
      ["an unknown observation tag", [...SIDE_B.slice(0, 5), ar(tx("success"), bs(sha(ITEM.before)))]],
      ["an empty observation", [...SIDE_B.slice(0, 5), ar()]],
      ["a digest without its tag", [...SIDE_B.slice(0, 5), bs(sha(ITEM.before))]],
      ["candidates with no digest", [...SIDE_B.slice(0, 5), ar(tx("candidates"))]],
      ["candidates with a 31-octet digest", [...SIDE_B.slice(0, 5), ar(tx("candidates"), bs("00".repeat(31)))]],
      ["candidates with a Text digest", [...SIDE_B.slice(0, 5), ar(tx("candidates"), tx("x"))]],
      ["answer with an extra item", [...SIDE_B.slice(0, 5), ar(tx("answer"), bs(sha(ITEM.answer)), "f6")]],
      ["missing with an item", [...SIDE_B.slice(0, 5), ar(tx("missing"), "f6")]],
      ["an upper-case status", [...SIDE_B.slice(0, 5), ar(tx("Missing"))]],
    ];
    for (const [name, items] of cases) assert.equal(reason(withSide(0, items)), "invalid-comparison", name);
    for (const [name, items] of cases) assert.equal(reason(withSide(1, items)), "invalid-comparison", `after: ${name}`);
  });
  test("embedded refusals: reasons, sections, middle steps, ordinals, arity", () => {
    const ref = (r: string, site: string) => [...SIDE_B.slice(0, 5), ar(tx("refusal"), tx(r), site)];
    const step = (s: string, o: string) => ar(tx(s), o);
    const st = (...steps: string[]) => ar(...steps);
    const ok: [string, string][] = [
      ["incomplete", st(step("instructions", "00"), step("instructions", "02"))],
      ["invalid-binding", st()],
      ["invalid-binding", st(step("instructions", "00"), step("slots", "01"))],
      ["invalid-program", st(step("imports", "00"), step("outputs", "03"))],
      ["unsupported", st()],
      ["cycle", st(step("instructions", int(2n ** 64n)))],
    ];
    for (const [r, site] of ok) {
      const h = raw(...env(), sideRaw(...ref(r, site)), sideRaw(...SIDE_A), outcome.status());
      assert.equal(reason(h), "ok", `${r} ${site}`);
    }
    const bad: [string, string, string][] = [
      ["invalid-publication", st(step("instructions", "00")), "invalid-comparison"],
      ["incomplete", st(), "invalid-comparison"],
      ["incomplete", st(step("instructions", "00"), step("slots", "01"), step("instructions", "02")), "invalid-comparison"],
      ["invalid-binding", st(step("parameters", "00"), step("slots", "01")), "invalid-comparison"],
      ["invalid-binding", st(step("instructions", "00"), step("imports", "01")), "invalid-comparison"],
      ["invalid-program", st(step("instructions", "00"), step("outputs", "01")), "invalid-comparison"],
      ["unsupported", st(step("instructions", "00")), "invalid-comparison"],
      ["incomplete", st(step("instructions", "20")), "invalid-comparison"],
      ["incomplete", st(step("instructions", tx("1"))), "invalid-comparison"],
      ["incomplete", st(step("Instructions", "01")), "invalid-comparison"],
      ["incomplete", st(ar(tx("instructions"))), "invalid-comparison"],
      ["incomplete", st(ar(tx("instructions"), "01", "01")), "invalid-comparison"],
      // Nonminimal ordinals fail framing (02 §4): a one-octet head for 2, a bignum below 2^64.
      ["incomplete", st(step("instructions", "1802")), "invalid-encoding"],
      ["incomplete", st(step("instructions", `c2${bs("02")}`)), "invalid-encoding"],
      ["incomplete", st(step("instructions", `c2${bs("00ffffffffffffffff")}`)), "invalid-encoding"],
    ];
    for (const [r, site, want] of bad) {
      const h = raw(...env(), sideRaw(...ref(r, site)), sideRaw(...SIDE_A), outcome.status());
      assert.equal(reason(h), want, `${r} ${site}`);
    }
    // The refusal item itself has arity 3.
    assert.equal(reason(raw(...env(), sideRaw(...SIDE_B.slice(0, 5), ar(tx("refusal"), tx("incomplete"))), sideRaw(...SIDE_A), outcome.status())), "invalid-comparison");
  });
  test("outcome arity and tags; each set missing; an extra set", () => {
    const out = (o: string) => reportHex(B, A, o);
    assert.equal(reason(out(ar())), "invalid-comparison");
    assert.equal(reason(out(ar(tx("status"), "f6"))), "invalid-comparison");
    assert.equal(reason(out(ar(tx("insufficient-observation"), "f6"))), "invalid-comparison");
    assert.equal(reason(out(ar(tx("changed"), "02", "00", "02", ...SETS))), "invalid-comparison");
    assert.equal(reason(out(tx("changes"))), "invalid-comparison");
    for (let i = 0; i < 6; i += 1) {
      const sets = SETS.filter((_, k) => k !== i);
      assert.equal(reason(out(ar(tx("changes"), "02", "00", "02", ...sets))), "invalid-comparison", `set ${i} missing`);
    }
    assert.equal(reason(out(ar(tx("changes"), "02", "00", "02", ...SETS, "80"))), "invalid-comparison");
    assert.equal(reason(out(ar(tx("changes"), "02", "00", ...SETS, "80"))), "invalid-comparison", "W missing");
  });
  test("repeated and descending rows in each set, at every depth; wrong row arity and types", () => {
    const v1 = ar(tx("a"), "f4");
    const v2 = ar(tx("a"), "f5");
    const t1 = ar(tx("a"), "f5", tx("J"));
    const t2 = ar(tx("a"), "f5", tx("K"));
    for (let i = 0; i < 6; i += 1) {
      const [x, y] = i < 2 ? [v1, v2] : [t1, t2];
      const put = (s: string) => SETS.map((_, k) => (k === i ? s : "80"));
      assert.equal(reason(reportHex(B, A, CH(put(ar(x, y))))), "ok", `set ${i} ascending`);
      assert.equal(reason(reportHex(B, A, CH(put(ar(y, x))))), "invalid-comparison", `set ${i} descending`);
      assert.equal(reason(reportHex(B, A, CH(put(ar(x, x))))), "invalid-comparison", `set ${i} repeated`);
      assert.equal(reason(reportHex(B, A, CH(put(ar(i < 2 ? t1 : v1))))), "invalid-comparison", `set ${i} wrong row arity`);
      assert.equal(reason(reportHex(B, A, CH(put(ar(i < 2 ? ar("f5", "f5") : ar("f5", "f5", "f5")))))), "invalid-comparison", `set ${i} wrong types`);
      assert.equal(reason(reportHex(B, A, CH(put(x)))), "invalid-comparison", `set ${i} not a set`);
    }
  });
});

describe("result bytes §10: decoding checks typed order at every depth", () => {
  const P3 = pinOf("03");
  const VT = ar("0d", rec(["question", "01"], ["verdict", ar("0b", "02")]));
  const ST = ar("0d", rec(["question", "01"], ["verdict", ar("0b", "02")], ["witness", ar("0d", "02")]));
  const third = { key: "a", hex: ar(int(1), int(3)) };
  const half = { key: "b", hex: ar(int(1), int(2)) };
  const none = { key: "0", hex: ar() };
  const ok = { key: "1ok", hex: ar(tx("ok")) };
  const V = [verdictRow(third, none), verdictRow(half, ok)];
  const T = [tripleRow(third, none, { key: "aa", hex: ar(tx("aa")) }), tripleRow(third, none, { key: "z", hex: ar(tx("z")) }),
    tripleRow(half, ok, { key: "aa", hex: ar(tx("aa")) }), tripleRow(half, ok, { key: "z", hex: ar(tx("z")) })];
  const before = candidatesItem([["v", VT, ar(...V.map((r) => r.hex))]], [["s", ST, ar()]]);
  const after = candidatesItem([["v", VT, ar(...V.map((r) => r.hex))]], [["s", ST, ar(...T.map((r) => r.hex))]]);
  const b: HandSide = { expected: P3, verdict: "v", support: "s", unit: "tags", actual: P3, observation: obs.candidates(sha(before)) };
  const a: HandSide = { ...b, observation: obs.candidates(sha(after)) };
  const third_ = (rows: string[]) => reportHex(b, a, outcome.changes("01", ar("0b", "02"), ar("0d", "02"), ["80", "80", ar(...rows), "80", "80", "80"]));
  const R = sixSets(V, [], V, T)[2]!;
  const rows = T.map((t) => t.hex);
  test("the published third set decodes; each single change is invalid-comparison; an empty first witness decodes", () => {
    assert.equal(clean(ar(...rows)), R);
    assert.equal(reason(third_(rows)), "ok");
    assert.equal(reason(third_([rows[2]!, rows[3]!, rows[0]!, rows[1]!])), "invalid-comparison", "groups swapped");
    assert.equal(reason(third_([rows[1]!, rows[0]!, rows[2]!, rows[3]!])), "invalid-comparison", "first two swapped");
    assert.equal(reason(third_([ar(ar(int(1), int(3)), ar(), ar(tx("z"), tx("aa"))), ...rows.slice(1)])), "invalid-comparison", "[\"z\",\"aa\"]");
    assert.equal(reason(third_([ar(ar(int(1), int(3)), ar(), ar(tx("aa"), tx("aa"))), ...rows.slice(1)])), "invalid-comparison", "a repeated element");
    assert.equal(reason(third_([ar(ar(int(2), int(6)), ar(), ar(tx("aa"))), ...rows.slice(1)])), "invalid-comparison", "2/6");
    assert.equal(reason(third_([ar(ar(int(1), int(3)), ar(tx("ok"), tx("ok")), ar(tx("aa"))), ...rows.slice(1)])), "invalid-comparison", "an Option of two");
    assert.equal(reason(third_([ar(ar(int(1), int(0)), ar(), ar(tx("aa"))), ...rows.slice(1)])), "invalid-comparison", "a zero denominator");
    assert.equal(reason(third_([ar(ar(int(1), int(3)), ar(), ar()), ...rows.slice(1)])), "ok", "a false but well-formed calculation");
  });
  test("malformed Q, V and W type items", () => {
    const out = (q: string, v: string, w: string) => reportHex(b, a, outcome.changes(q, v, w, ["80", "80", "80", "80", "80", "80"]));
    assert.equal(reason(out("01", ar("0b", "02"), ar("0d", "02"))), "ok");
    for (const [q, v, w] of [["10", "00", "00"], ["00", ar("0b"), "00"], ["00", "00", ar("0e", ar(ar(tx("b"), "00"), ar(tx("a"), "00")))],
      ["00", "00", ar("0f", ar())], ["00", "00", tx("Bool")], ["00", "00", ar("0d", "02", "02")]]) {
      assert.equal(reason(out(q!, v!, w!)), "invalid-comparison", `${q} ${v} ${w}`);
    }
  });
});

describe("adjacent error phases and the hash work at each", () => {
  const work = (h: string, expected?: string) => {
    const m = new SupportWork();
    const d = decodeSupport(unhex(h), expected === undefined ? undefined : unhex(expected), m);
    return [d.ok ? "ok" : d.reason, m.value.work.hashed];
  };
  const bad = reportHex(B, A, outcome.status()); // a shape fault: status with two successes
  test("framing with a wrong profile; a wrong profile with a shape fault; a shape fault with a wrong digest; the digest alone", () => {
    const profiled = (h: string) => h.replace(clean(tx("preview.1")), clean(tx("preview.7")));
    assert.deepEqual(work(profiled(REPORT).slice(0, -2)), ["invalid-encoding", 0]);
    assert.deepEqual(work(profiled(bad)), ["unsupported", 0]);
    assert.deepEqual(work(bad, sha(ITEM.answer)), ["invalid-comparison", 0]);
    assert.deepEqual(work(REPORT, sha(ITEM.answer)), ["address-mismatch", 305]);
    assert.deepEqual(work(REPORT, sha(REPORT)), ["ok", 305]);
    assert.deepEqual(work(REPORT), ["ok", 305]);
    // A domain fault with a wrong profile, and a wrong generation with an unknown outcome tag.
    assert.deepEqual(work(REPORT.replace(clean(tx("rhizomatic.support")), clean(tx("rhizomatic.supporr")))), ["invalid-encoding", 0]);
    assert.deepEqual(work(raw(...env("03"), sideRaw(...SIDE_B), sideRaw(...SIDE_A), ar(tx("nonsense")))), ["unsupported", 0]);
  });
  test("every truncation of the 305 octets is invalid-encoding with no hash", () => {
    const full = unhex(REPORT);
    for (let n = 0; n < full.length; n += 1) {
      const m = new SupportWork();
      assert.deepEqual(decodeSupport(full.subarray(0, n), undefined, m), { ok: false, reason: "invalid-encoding" }, `${n}`);
      assert.equal(m.value.work.hashed, 0);
    }
  });
});
