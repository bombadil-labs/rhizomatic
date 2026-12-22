// Slice 4.32 (docs/alg2/4-32-selection-refusals.md), evidence 3 and 4: which values the encoder
// accepts, what it keeps, and its work and stops. The counts follow the derivation of
// ./refusal-fixture.ts: one encoding, one visit per site step, and the item's octets once out and
// once hashed.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import { ExecutionLimit, Work } from "../src/restricted.ts";
import { checkProgram, resolveProgram, runProgramObserved } from "../src/program.ts";
import { admitPublication, selectPublications, type SelectionRefusal, type SelectResult } from "../src/publication.ts";
import {
  decodeResult, encodeObservation, encodeSelectionRefusal, resultBytes, resultDigest, resultLength, resultRefusal, ResultWork, type PortableResult,
} from "../src/result.ts";
import * as publicationInternals from "../src/internal/publication.ts";
import * as resultInternals from "../src/internal/result.ts";
import * as publicationPublic from "../src/publication.ts";
import { encodeObservationWith, encodeSelectionRefusalWith, loweredResult, RESULT_LIMITS } from "../src/internal/result.ts";
import { ValueWork } from "../src/value.ts";
import { INSPECT, x } from "./calls-fixture.ts";
import { value } from "./observed-fixture.ts";
import { qValue } from "./policy-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";
import { catalog, INSPECT_PARENT } from "./result-fixture.ts";
import {
  at, chain, choice, gridCase, H, hex, itemOf, KP, KP3, KP3_G3, P, P3, PIN, ROWS, S, sha, table, unhex, W, type Refusal,
} from "./refusal-fixture.ts";

const u = unhex;
const lim = (o: Partial<typeof RESULT_LIMITS>) => loweredResult({ ...RESULT_LIMITS, ...o });
/** The failure itself, typed by its site. */
function failed(r: SelectResult): SelectionRefusal {
  assert.ok(!r.ok && "site" in r);
  return r;
}
const run = (i: number, j = 24, present = true) => {
  const c = gridCase(j, present, ROWS[i]!);
  return failed(selectPublications(u(sha(c.root)), table(c.items), c.choices));
};
const INSTRUCTION: Refusal = { reason: "invalid-program", site: [at.I(24), at.I(0), at.T(0)] };
const UNSUPPORTED: Refusal = { reason: "unsupported", site: [at.I(24), at.I(0)] };
const same = (r: PortableResult, n: Refusal) => {
  assert.equal(hex(resultBytes(r)), itemOf(n));
  assert.equal(hex(resultDigest(r)), sha(itemOf(n)));
  assert.deepEqual(resultRefusal(r), { reason: n.reason, site: n.site.map(([s, o]) => [s, BigInt(o)]) });
};
/** Every counter of a meter, hash calls included. */
const work = (m: ResultWork) => ({ ...m.toJSON(), hashes: Work.hashCount(m.value.work) });
const NONE = work(new ResultWork());
const counted = (encodings: number, siteSteps: number, octets: number, hashes: number) =>
  ({ ...NONE, encodings, siteSteps, outputOctets: octets, hashes, work: { ...NONE.work, hashed: octets } });

/** §2 of the result bytes: an observed refusal of two steps and 80 octets. */
const observedRefusal = () => {
  const r = runProgramObserved(graphOf(INSPECT_PARENT, [INSPECT]), [["keys", value(qValue([x]))]], ["queue"], "answer", null,
    [catalog([], { pointers: "withhold" })], [["evidence", [0]]], [], () => true, []);
  assert.ok(!r.ok);
  return r;
};

describe("ownership: only the selection's own refusal", () => {
  test("a failure outlives its table and its caller's buffers; interleaved failures keep their own bytes on one meter", () => {
    const armed = { throws: false };
    const views: Uint8Array[] = [];
    const start = (i: number) => {
      const c = gridCase(24, true, ROWS[i]!);
      const root = u(sha(c.root));
      const items = c.items.map((b) => new Uint8Array(b));
      views.push(root, ...items);
      return failed(selectPublications(root, table(items, [], armed), []));
    };
    const [a, b] = [start(5), start(6)];
    // A root binding refusal, with every choice buffer kept for the edit.
    const c = gridCase(24, true, ROWS[1]!);
    const path = [24n, 0n];
    const fields = [u(sha(KP)), u(PIN.P), new Uint8Array(KP)] as const;
    views.push(...fields);
    const bound = failed(selectPublications(u(sha(c.root)), table(c.items, [], armed), [[path, ...fields]]));
    armed.throws = true;
    for (const v of views) v.fill(0xa5);
    path.length = 0;
    const m = new ResultWork();
    const BOUND: Refusal = { reason: "invalid-binding", site: [] };
    const results: [PortableResult, Refusal][] = [];
    for (let round = 0; round < 2; round += 1) {
      for (const [f, n] of [[a, INSTRUCTION], [b, UNSUPPORTED], [bound, BOUND]] as const) {
        const r = encodeSelectionRefusal(f, m);
        same(r, n);
        // Every mutable thing handed out belongs to the caller alone.
        const bytes = resultBytes(r);
        const digest = resultDigest(r);
        const { site } = resultRefusal(r) as unknown as { site: unknown[][] };
        bytes.fill(0);
        digest.fill(0);
        if (site.length > 0) site[0]![1] = 7n;
        site.push(["outputs", 9n]);
        same(r, n);
        results.push([r, n]);
      }
    }
    for (const [r, n] of results) same(r, n);
    // Two rounds of 3 + 2 + 0 steps and 91 + 72 + 55 octets.
    assert.deepEqual(work(m), counted(6, 10, 436, 6));
  });
  test("the refusal is deeply frozen and holds only its reason and site", () => {
    const f = run(5);
    assert.deepEqual(Reflect.ownKeys(f), ["ok", "reason", "site"]);
    assert.ok(Object.isFrozen(f) && Object.isFrozen(f.site) && f.site.every((s) => Object.isFrozen(s)));
    const loose = f as unknown as { reason: string; site: unknown[][] };
    assert.throws(() => { loose.reason = "unsupported"; }, TypeError);
    assert.throws(() => { loose.site.pop(); }, TypeError);
    assert.throws(() => { loose.site[0]![1] = 23; }, TypeError);
    same(encodeSelectionRefusal(f), INSTRUCTION);
  });
  test("copies, inheritors, proxies, other failures, successes and received results throw TypeError and charge nothing", () => {
    const f = run(5);
    const calls: string[] = [];
    const trap = new Proxy({}, { get: (_, name) => () => { calls.push(String(name)); throw new Error("a trap ran"); } });
    const getters = Object.defineProperties({}, Object.fromEntries(["ok", "reason", "site"].map((k) =>
      [k, { enumerable: true, get() { calls.push(k); throw new Error("a getter ran"); } }])));
    const c = gridCase(24, true, ROWS[5]!);
    const root = u(sha(c.root));
    const plan = checkProgram(W);
    const resolved = resolveProgram(root, table(c.items));
    assert.deepEqual(resolved, { ...f }, "the resolver reports the same failure");
    assert.ok(!plan.ok);
    const success = selectPublications(u(PIN.H), table([H, P]), []);
    assert.ok(success.ok);
    const received = decodeResult(u(itemOf(INSTRUCTION)));
    assert.ok(received.ok);
    const observed = observedRefusal();
    const strangers: [string, unknown][] = [
      ["a spread copy", { ...f }], ["a structured clone", structuredClone(f)], ["a frozen copy", Object.freeze({ ...f })],
      ["an inherited object", Object.create(f)], ["a transparent proxy", new Proxy(f, {})], ["a trapping proxy", new Proxy(f, trap)],
      ["hostile getters", getters], ["a site alone", f.site], ["a standalone check", plan], ["a resolution failure", resolved],
      ["a successful selection", success], ["its Selection", success.selection],
      ["an admission refusal", admitPublication(KP3_G3, u(sha(KP3_G3)), u(sha(P3)))],
      ["a refused selection's admission", selectPublications(u(sha(P3)), table([P3]), [choice([], KP3_G3, sha(P3))])],
      ["a framing failure", selectPublications(u(PIN.S), table([S]), [])],
      ["a received result", received], ["its PortableResult", received.result], ["its refusal", resultRefusal(received.result)],
      ["an observed failure", observed], ["its Observation", observed.observation],
      ["null", null], ["undefined", undefined], ["a reason", "invalid-program"], ["a function", () => f],
    ];
    const m = new ResultWork();
    for (const [what, s] of strangers) {
      assert.throws(() => encodeSelectionRefusal(s as SelectionRefusal, m), (e) => e instanceof TypeError && /returned by selectPublications/.test(e.message), what);
      assert.equal(publicationInternals.isSelectionRefusal(s), false, what);
    }
    assert.deepEqual(calls, [], "nothing of a stranger is read");
    assert.deepEqual(work(m), NONE);
    // The other entry does not accept a selection's failure.
    assert.throws(() => encodeObservation(f as never, m), TypeError);
    assert.deepEqual(work(m), NONE);
    // The original still works after every attempt.
    same(encodeSelectionRefusal(f, m), INSTRUCTION);
  });
  test("the meter is checked first, and misuse charges nothing", () => {
    const f = run(5);
    const real = new ResultWork();
    const forged: unknown[] = [null, {}, new ValueWork(), new Proxy(real, {}), Object.create(ResultWork.prototype), Object.create(real)];
    for (const meter of forged) {
      for (const failure of [f, { ...f }]) {
        assert.throws(() => encodeSelectionRefusal(failure, meter as ResultWork), (e) => e instanceof TypeError && /ResultWork/.test(e.message));
      }
    }
    assert.throws(() => encodeSelectionRefusalWith(f, real, { ...RESULT_LIMITS, steps: 1_025 }), TypeError, "no raised ceiling");
    assert.deepEqual(work(real), NONE);
  });
  test("the internal modules export the membership test and no way to register, and a second instance issues nothing here", async () => {
    const added = Object.keys(publicationInternals).filter((k) => /refus|issue|regist/i.test(k));
    assert.deepEqual(added, ["isSelectionRefusal"]);
    assert.deepEqual(Object.keys(publicationPublic).filter((k) => /refus|issue|regist/i.test(k)), []);
    assert.deepEqual(Object.keys(resultInternals).filter((k) => /refus/i.test(k)).sort(), ["encodeSelectionRefusalWith", "readRefusal", "resultRefusal"]);
    // No exported function of the module accepts a caller's refusal on request.
    const copy = Object.freeze({ ...run(5) });
    for (const f of Object.values(publicationInternals)) {
      if (typeof f !== "function") continue;
      try { Reflect.apply(f, undefined, [copy, copy.site, copy.reason]); } catch { /* misuse of an unrelated entry */ }
    }
    assert.equal(publicationInternals.isSelectionRefusal(copy), false);
    // A second copy of the module has a set of its own.
    const second = await import(`${new URL("../src/internal/publication.ts", import.meta.url).href}?second`) as typeof publicationInternals;
    const c = gridCase(24, true, ROWS[5]!);
    const foreign = second.selectPublicationsWith(u(sha(c.root)), table(c.items), [], new second.PublicationWork(), second.PUBLICATION_LIMITS);
    assert.equal(second.isSelectionRefusal(foreign), true);
    assert.throws(() => encodeSelectionRefusal(foreign as SelectionRefusal), TypeError);
  });
  test("the encoder reads the refusal's own fields, never an earlier failure", () => {
    const kept = run(6);
    run(5);
    same(encodeSelectionRefusal(kept), UNSUPPORTED);
    const later = run(5);
    run(2);
    same(encodeSelectionRefusal(later), INSTRUCTION);
  });
  test("each affected public module and both internal ones load first in a fresh process", () => {
    const src = new URL("../src/", import.meta.url).href;
    const tests = new URL("./", import.meta.url).href;
    for (const first of ["publication", "result", "root", "calls", "export", "basis", "support", "verify", "program", "observation", "file", "internal/publication", "internal/result"]) {
      const probe = spawnSync(process.execPath, ["--input-type=module", "-e", `
        import assert from "node:assert/strict";
        await import(${JSON.stringify(`${src}${first}.ts`)});
        const { selectPublications } = await import(${JSON.stringify(`${src}publication.ts`)});
        const { encodeSelectionRefusal, resultBytes } = await import(${JSON.stringify(`${src}result.ts`)});
        const f = await import(${JSON.stringify(`${tests}refusal-fixture.ts`)});
        const c = f.gridCase(24, true, f.ROWS[5]);
        const r = selectPublications(f.unhex(f.sha(c.root)), f.table(c.items), []);
        assert.equal(f.hex(resultBytes(encodeSelectionRefusal(r))), f.itemOf(c.expected));
      `], { timeout: 60_000, encoding: "utf8" });
      assert.equal(probe.status, 0, `${first}: ${probe.stderr}`);
    }
  });
});

describe("work and stops", () => {
  test("one encoding, one visit per step, the item once out and once hashed, at each published shape", () => {
    const root = failed(selectPublications(u(sha(P3)), table([P3]), [choice([], KP3, sha(P3))]));
    // The octets follow §16: 51, 55, 76, 86, 91 and 72.
    for (const [f, steps, octets] of [[root, 0, 51], [run(1), 0, 55], [run(3), 2, 76], [run(4), 3, 86], [run(5), 3, 91], [run(6), 2, 72]] as const) {
      const m = new ResultWork();
      assert.equal(resultLength(encodeSelectionRefusal(f, m)), octets);
      assert.deepEqual(work(m), counted(1, steps, octets, 1));
    }
  });
  test("a deep import chain costs its steps and octets: n imports and one instruction", () => {
    // W under n parents fails at n imports steps and instructions[0]: 55 + 10n + 15 octets.
    for (const n of [1, 8, 64]) {
      const items = chain(n, W);
      const f = failed(selectPublications(u(sha(items[0]!)), table(items), []));
      const expected: Refusal = { reason: "invalid-program", site: [...Array.from({ length: n }, () => at.I(0)), at.T(0)] };
      assert.deepEqual(f.site, expected.site);
      const m = new ResultWork();
      const r = encodeSelectionRefusal(f, m);
      // Past 23 steps the site's array head takes a second octet.
      const octets = 70 + 10 * n + (n + 1 < 24 ? 0 : 1);
      assert.equal(resultLength(r), octets);
      assert.deepEqual(work(m), counted(1, n + 1, octets, 1));
      same(r, expected);
    }
  });
  test("j = 24, the instruction fault: 3 steps and 91 octets fit, 2 steps stop before a visit, 90 octets after three", () => {
    const f = run(5);
    const fits = new ResultWork();
    same(encodeSelectionRefusalWith(f, fits, lim({ steps: 3, octets: 91 })), INSTRUCTION);
    assert.deepEqual(work(fits), counted(1, 3, 91, 1));
    for (const [limits, visits] of [[{ steps: 2 }, 0], [{ octets: 90 }, 3], [{ steps: 2, octets: 90 }, 0]] as const) {
      const m = new ResultWork();
      assert.throws(() => encodeSelectionRefusalWith(f, m, lim(limits)), ExecutionLimit);
      assert.deepEqual(work(m), counted(1, visits, 0, 0), JSON.stringify(limits));
      // The same failure and the same meter still serve.
      same(encodeSelectionRefusal(f, m), INSTRUCTION);
      assert.deepEqual(work(m), counted(2, visits + 3, 91, 1));
    }
  });
  test("zero steps fit every root refusal; one octet below its length stops it", () => {
    const pin = u(sha(P3));
    const roots: [SelectionRefusal, number][] = [
      [failed(selectPublications(pin, table([P3]), [])), 51], [failed(selectPublications(pin, table([]), [])), 55], [run(1), 55],
    ];
    for (const [f, octets] of roots) {
      assert.deepEqual(f.site, []);
      const m = new ResultWork();
      assert.equal(resultLength(encodeSelectionRefusalWith(f, m, lim({ steps: 0, octets }))), octets);
      assert.deepEqual(work(m), counted(1, 0, octets, 1));
      const stopped = new ResultWork();
      assert.throws(() => encodeSelectionRefusalWith(f, stopped, lim({ steps: 0, octets: octets - 1 })), ExecutionLimit);
      assert.deepEqual(work(stopped), counted(1, 0, 0, 0));
      assert.equal(resultLength(encodeSelectionRefusal(f, stopped)), octets);
    }
    assert.throws(() => encodeSelectionRefusalWith(run(6), new ResultWork(), lim({ steps: 0 })), ExecutionLimit);
  });
  test("the observed refusal keeps its path through the same writer", () => {
    // Result bytes §2: instructions[0]/instructions[2], 80 octets.
    const o = observedRefusal().observation;
    const DIGEST = "dfb031f7214ba0266562085ef40ddff061ecc20948c6c980c749af5fa0780b47";
    const m = new ResultWork();
    assert.equal(hex(resultDigest(encodeObservationWith(o, m, lim({ steps: 2, octets: 80 })))), DIGEST);
    assert.deepEqual(work(m), counted(1, 2, 80, 1));
    for (const [limits, visits] of [[{ steps: 1 }, 0], [{ octets: 79 }, 2]] as const) {
      const s = new ResultWork();
      assert.throws(() => encodeObservationWith(o, s, lim(limits)), ExecutionLimit);
      assert.deepEqual(work(s), counted(1, visits, 0, 0));
      assert.equal(hex(resultDigest(encodeObservation(o, s))), DIGEST);
    }
  });
});
