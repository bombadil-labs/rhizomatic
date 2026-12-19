// Slice 4.19 (docs/alg2/4-19-replay-coverage.md), evidence 4: host inputs, hostile callbacks, sealed
// handles, positions, copies, direct imports and a fresh process per changed module. The claims are
// replay §2 (one entry, K observed by J at O, C under X) and One at Withdraw with a permuted table;
// every expectation is derived from the brief in the comment beside it.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import { basisBytes } from "../src/basis.ts";
import { rootBindingBytes } from "../src/root.ts";
import { replayRecordRoot } from "../src/retain.ts";
import {
  authenticationBody, authenticationOccurrence, authenticationOccurrences, bodyAuthentication, bodyOccurrence, checkListedCoverage, isListedCoverage,
  ListedCoverage, listedBody, listedEntry, listedIssuer, listedOccurrence, listedQuestion, ListedWork, LISTED_LIMITS as LISTED,
} from "../src/listed.ts";
import { checkListedFor, requireListedKey } from "../src/internal/listed.ts";
import { runListedJoint } from "../src/internal/decisions.ts";
import { DemandsWork } from "../src/demands.ts";
import { LIMITS } from "../src/internal/totals.ts";
import { isRequest } from "../src/request.ts";
import { A as A_BODY } from "./hand.ts";
import { C_BODY, C_REF, evaluationHex, O_BODY, O_REF, TWO_SPEC, X, Y } from "./replay-fixture.ts";
import { retain, valueOf } from "./retain-fixture.ts";
import { two } from "./retain-cases.ts";
import { ask, claimOf, itemsOf, reviewed } from "./question-fixture.ts";
import { bindOf, labOf, tableOf as labTableOf } from "./handoff-fixture.ts";
import type { Call } from "./policy-fixture.ts";
import { check, clean, hex, holding, J, K, matchOf, member, oneRecipient, pin, sha, unhex, WITHDRAW_PINS } from "./listed-fixture.ts";

const TWO_CLAIM = (() => {
  const p = retain(two());
  return claimOf(evaluationHex({ ...TWO_SPEC, authentications: [Y, X] }), hex(basisBytes(p.r.basis!)), hex(rootBindingBytes(replayRecordRoot(p.r.record!))));
})();
const D2 = () => matchOf(TWO_CLAIM, two());
const ROSTER = () => [pin(K, J, O_REF)];
const HELD = holding([O_BODY, C_BODY]);
const run = (roster: unknown, resolve: unknown, meter: unknown = new ListedWork(), d: unknown = D2()) =>
  checkListedCoverage(d as never, roster as never, resolve as never, meter as never);
const plainResolve = (ref: Uint8Array) => HELD.get(hex(ref));
const passed = () => {
  const r = run(() => ROSTER(), plainResolve);
  assert.ok(r.ok);
  return r.description;
};

describe("host inputs and callbacks", () => {
  test("preflight order: meter, limits, description, roster, resolver; every misuse throws TypeError before any callback", () => {
    const never = () => assert.fail("no callback");
    const d = D2();
    assert.throws(() => run(never, never, {}, "not a description"), /ListedWork/);
    assert.throws(() => checkListedFor(d, never, never, new ListedWork(), { entries: LIMITS.demands + 1 }), /lowered/);
    assert.throws(() => run(never, never, new ListedWork(), { ...d }), /ReplayQuestion/);
    assert.throws(() => run("roster", never), /roster/);
    assert.throws(() => run(never, null), /resolver/);
    const m = new ListedWork();
    assert.throws(() => run(never, 1, m), TypeError);
    assert.equal(m.checks, 0, "a check is counted after preflight");
  });

  test("null, empty, duplicate, extra and missing rosters or pins; a mismatch at the last octet", () => {
    const cases: [string, unknown, "negative" | "type"][] = [
      ["null", null, "negative"],
      ["empty", [], "negative"],
      ["missing pin", [{ issuer: unhex(K), pin: null }], "negative"],
      ["extra issuer", [pin(K, J, O_REF), pin(J, K, O_REF)], "negative"],
      ["duplicate issuer", [pin(K, J, O_REF), pin(K, J, O_REF)], "type"],
      ["not an array", { length: 1 }, "type"],
      ["short key", [{ issuer: unhex(K).subarray(1), pin: { observer: unhex(J), observation: unhex(O_REF) } }], "type"],
      ["last octet", [pin(K, J, O_REF.slice(0, -2) + (O_REF.endsWith("00") ? "01" : "00"))], "negative"],
      ["observer", [pin(K, K, O_REF)], "negative"],
      ["issuer", [pin(J, J, O_REF)], "negative"],
    ];
    for (const [name, roster, want] of cases) {
      const lookups: string[] = [];
      const f = () => run(() => roster, (ref: Uint8Array) => { lookups.push(hex(ref)); return plainResolve(ref); });
      if (want === "type") assert.throws(f, TypeError, name);
      else assert.deepEqual(f(), { ok: false }, name);
      assert.deepEqual(lookups, [], `${name}: no lookup after a roster failure`);
    }
  });

  test("the recorded triple differs from the roster in the observer alone, then in the Ref alone", () => {
    // The roster is right for the evidence; the report's triple is not. Coverage under the roster
    // would pass, so only the comparison can refuse it.
    const p = retain(two());
    const basis = hex(basisBytes(p.r.basis!));
    const root = hex(rootBindingBytes(replayRecordRoot(p.r.record!)));
    for (const authority of [[K, K, O_REF], [K, J, sha(C_REF)]] as const) {
      const claim = claimOf(evaluationHex({ ...TWO_SPEC, requests: [{ ...TWO_SPEC.requests[0]!, authorities: [authority] }], authentications: [Y, X] }), basis, root);
      const r = run(() => ROSTER(), plainResolve, new ListedWork(), matchOf(claim, two()));
      assert.deepEqual(r, { ok: false });
    }
  });

  test("an empty delivery still charges the selected proof while an absent delivery charges only q", () => {
    for (const reply of [null, []]) {
      const m = new ListedWork();
      assert.deepEqual(run(ROSTER, () => reply, m), { ok: false });
      assert.deepEqual([m.lookups, m.absent, m.demands.candidates, m.demands.octets],
        reply === null ? [1, 1, 0, 89] : [1, 0, 1, 89 + 167]);
    }
  });

  test("resolver replies: empty array, wrong address, repeats, malformed and absent", () => {
    const at = (bodies: (ref: string) => unknown) => run(() => ROSTER(), (ref: Uint8Array) => bodies(hex(ref)));
    assert.deepEqual(at((r) => (r === C_REF ? [] : plainResolve(unhex(r)))), { ok: false }, "an empty array establishes nothing");
    assert.deepEqual(at((r) => (r === C_REF ? [A_BODY] : plainResolve(unhex(r)))), { ok: false }, "a body at another address");
    assert.ok(at((r) => (r === C_REF ? [C_BODY, C_BODY, A_BODY] : r === O_REF ? [O_BODY, O_BODY] : null)).ok, "repeats agree");
    assert.ok(at((r) => (r === C_REF ? [new Uint8Array([0xff]), C_BODY] : plainResolve(unhex(r)))).ok, "a refused candidate is ignored");
    assert.throws(() => at((r) => (r === C_REF ? ["c"] : plainResolve(unhex(r)))), TypeError);
    assert.throws(() => at(() => undefined), TypeError);
    assert.throws(() => at(() => ({ bodies: [O_BODY], proofs: [] })), TypeError, "the resolver returns bodies alone");
    assert.deepEqual(at(() => null), { ok: false });
  });

  test("armed getters and changed views: one read per field, copies as read, later changes change nothing", () => {
    let reads = 0;
    const entry = { get issuer() { reads += 1; return unhex(K); }, pin: { observer: unhex(J), observation: unhex(O_REF) } };
    const kept: Uint8Array[] = [];
    const r = run(() => [entry], (ref: Uint8Array) => {
      // Mutate the address given and the earlier roster's views: neither reaches the check.
      kept.push(ref);
      ref.fill(0);
      entry.pin.observer.fill(0);
      entry.pin.observation.fill(0);
      return plainResolve(unhex(kept.length === 1 ? O_REF : C_REF));
    });
    assert.ok(r.ok);
    assert.equal(reads, 1);
    // A resolver's returned views changed after return change nothing.
    const views: Uint8Array[] = [];
    const s = run(() => ROSTER(), (ref: Uint8Array) => {
      const b = plainResolve(ref);
      if (b !== null) views.push(...b.map((x) => new Uint8Array(x)));
      return b === null ? null : views.slice(-b.length);
    });
    assert.ok(s.ok);
    for (const v of views) v.fill(0);
    assert.equal(sha(listedBody(s.description, 0).bytes), O_REF);
    // A throwing getter on a roster field propagates the host's own error.
    const boom = new Error("armed");
    assert.throws(() => run(() => [{ get issuer() { throw boom; } }], plainResolve), (e) => e === boom);
  });

  test("callback arguments: free calls with (column, q) and one copied Ref; host exceptions propagate unchanged", () => {
    const seen: unknown[][] = [];
    const r = run(function (this: unknown, ...args: unknown[]) {
      seen.push([this, ...args]);
      return ROSTER();
    }, function (this: unknown, ...args: unknown[]) {
      seen.push([this, ...args]);
      return plainResolve(args[0] as Uint8Array);
    });
    assert.ok(r.ok);
    assert.equal(seen.length, 3);
    assert.deepEqual([seen[0]![0], seen[0]!.length, seen[0]![1]], [undefined, 3, 0]);
    assert.ok(isRequest(seen[0]![2]));
    assert.deepEqual(seen.slice(1).map((x) => [x[0], x.length, hex(x[1] as Uint8Array)]), [[undefined, 2, O_REF], [undefined, 2, C_REF]]);
    const boom = new Error("host");
    const m = new ListedWork();
    assert.throws(() => run(() => { throw boom; }, plainResolve, m), (e) => e === boom);
    assert.throws(() => run(() => ROSTER(), () => { throw boom; }, m), (e) => e === boom);
    assert.deepEqual([m.checks, m.passes, m.negatives, m.rosterCalls, m.lookups], [2, 0, 0, 2, 1]);
  });

  test("reentry: a nested check on the same meter has its own allowances and index", () => {
    const m = new ListedWork();
    let inner: unknown = null;
    const tight = { entries: 1, rosters: 1, members: 1, candidates: 4, octets: 89 + 278 + 239 + 2 * 167, authentications: 2 };
    const outer = checkListedFor(D2(), () => ROSTER(), (ref: Uint8Array) => {
      if (inner === null) inner = checkListedFor(D2(), () => ROSTER(), plainResolve, m, { ...LISTED, ...tight });
      return plainResolve(ref);
    }, m, { ...LISTED, ...tight });
    assert.ok(outer.ok);
    assert.ok((inner as { ok: boolean }).ok);
    assert.deepEqual([m.checks, m.passes, m.lookups, m.demands.candidates], [2, 2, 4, 8]);
    // Two sequential checks at the exact fit: nothing carries over.
    for (let i = 0; i < 2; i += 1) assert.ok(checkListedFor(D2(), () => ROSTER(), plainResolve, m, { ...LISTED, ...tight }).ok);
  });

  test("a permuted table: each roster is asked under the recipient's own column for its q", () => {
    const order = ["A", "M", "E", "R"] as const;
    const lab = labOf("withdraw");
    const recipient = { ...oneRecipient("01"), table: (log: unknown[]) => labTableOf(lab, log as Call[], { order }), assignments: bindOf(order) };
    const claim = { replay: member("replay"), evaluation: member("evaluation"), basis: member("basis"), invocation: member("invocation") };
    const d = matchOf(claim, recipient);
    const component = new Map([...lab.questions.values()].map((x) => [clean(x.q), x.component] as const));
    const c = check(d, (column, q) => {
      assert.equal(column, order.indexOf(component.get(q)!), "the permuted column of q");
      return [pin(K, J, WITHDRAW_PINS.get(q)!)];
    }, holding([...lab.evidence.values()].flatMap((e) => [e.o, e.z])));
    assert.ok(c.r.ok);
  });
});

describe("sealed handles, positions, copies and direct imports", () => {
  test("forged, proxied and wrong-kind handles and meters throw TypeError; bad positions RangeError", () => {
    const desc = passed();
    const forged = Object.create(ListedCoverage.prototype) as ListedCoverage;
    const proxied = new Proxy(desc, {});
    for (const x of [forged, proxied, D2(), {}, null]) {
      assert.equal(isListedCoverage(x), false);
      assert.throws(() => listedEntry(x as never, 0), TypeError);
      assert.throws(() => listedQuestion(x as never), TypeError);
    }
    assert.throws(() => listedEntry(desc, 0, {} as never), TypeError);
    assert.throws(() => listedEntry(desc, 0, new Proxy(new ListedWork(), {})), TypeError);
    assert.throws(() => new (ListedCoverage as unknown as new (t: symbol, s: object) => object)(Symbol("listed coverage"), {}), TypeError);
    for (const p of [-1, 1, 0.5, Number.NaN, "0" as unknown as number]) assert.throws(() => listedEntry(desc, p), RangeError, String(p));
    assert.throws(() => listedIssuer(desc, 0, 1), RangeError);
    assert.throws(() => listedOccurrence(desc, 0, 0, "row" as never), TypeError);
    assert.throws(() => listedBody(desc, 2), RangeError);
    assert.throws(() => bodyAuthentication(desc, 0, 1), RangeError);
    assert.throws(() => bodyOccurrence(desc, 1, 1), RangeError);
    assert.throws(() => authenticationBody(desc, 2), RangeError);
    assert.throws(() => authenticationOccurrence(desc, 1, 1), RangeError);
    assert.throws(() => authenticationOccurrences(desc, -1), RangeError);
  });

  test("copies: changing returned bytes changes no later inspection; inspection is counted", () => {
    const desc = passed();
    const m = new ListedWork();
    const b = listedBody(desc, 1, m);
    b.ref.fill(0);
    b.bytes.fill(0);
    b.author.fill(0);
    const e = listedEntry(desc, 0, m);
    e.digest!.fill(0);
    const i = listedIssuer(desc, 0, 0, m);
    i.issuer.fill(0);
    i.observer.fill(0);
    assert.deepEqual([hex(listedBody(desc, 1).ref), hex(listedBody(desc, 1).author)], [C_REF, K]);
    assert.notEqual(hex(listedEntry(desc, 0).digest!), "00".repeat(32));
    assert.deepEqual([hex(listedIssuer(desc, 0, 0).issuer), hex(listedIssuer(desc, 0, 0).observer)], [K, J]);
    assert.deepEqual([m.inspections, m.positions], [3, 3]);
  });

  test("direct imports: the key, the keyed joint step and the private constructor stay closed", () => {
    assert.throws(() => requireListedKey(Symbol("listed coverage")), TypeError);
    const dm = new DemandsWork();
    for (const key of [Symbol("listed coverage"), undefined]) {
      assert.throws(() => runListedJoint(key, [], dm, DemandsWork.totals(dm, LIMITS)), TypeError);
    }
  });

  test("every changed module loads first in a fresh process", () => {
    for (const m of ["src/listed.ts", "src/internal/listed.ts", "src/internal/decisions.ts"]) {
      const code = `const x = await import(${JSON.stringify(new URL(`../${m}`, import.meta.url).href)}); if (Object.keys(x).length === 0) throw new Error("empty");
        const l = await import(${JSON.stringify(new URL("../src/listed.ts", import.meta.url).href)}); if (typeof l.checkListedCoverage !== "function") throw new Error("entry");`;
      const r = spawnSync(process.execPath, ["--input-type=module", "-e", code], { encoding: "utf8", timeout: 60_000 });
      assert.equal(r.status, 0, `${m}: ${r.stderr}`);
    }
  });
});

describe("4.18 across a context mismatch", () => {
  test("an invalid selection and batch flag behind a context mismatch give a negative; with matching context a TypeError", () => {
    const items = itemsOf(TWO_CLAIM);
    const bad = { ...two(), selection: () => ({}) as never, batch: "yes" as never };
    const wrong = ask(items, bad, { context: valueOfReviewed() });
    assert.deepEqual([wrong.r.ok, wrong.meter.contexts, wrong.meter.bindings], [false, 1, 0]);
    assert.throws(() => ask(items, bad), TypeError);
  });
});

const valueOfReviewed = () => valueOf(reviewed());
