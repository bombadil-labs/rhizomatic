import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, test } from "node:test";
import { basisBytes } from "../src/basis.ts";
import type { Limits } from "../src/limits.ts";
import { ExecutionLimit } from "../src/restricted.ts";
import { replayItemBytes } from "../src/replay.ts";
import { replayRecordEvaluation, replayRecordReplay, replayRecordRoot } from "../src/retain.ts";
import { rootBindingBytes } from "../src/root.ts";
import { verifyReplay } from "../src/reproduce.ts";
import { A as A_BODY, clean, hex, J, K, sha, unhex } from "./hand.ts";
import { C_BODY, evaluationHex, O_BODY, O_REF, X } from "./replay-fixture.ts";
import { H, nineInputs, nineRoot, nineSpec, rColumn, rInputs, SILENCE, SILENCE_REF, X2 } from "./retain-cases.ts";
import { retain, type RetainInputs } from "./retain-fixture.ts";
import { claimOf, itemsOf, type Claim } from "./question-fixture.ts";
import { pin, member, oneRecipient, WITHDRAW_PINS } from "./listed-fixture.ts";
import { collection, heldOf, verifyClaim, type Verify } from "./reproduce-fixture.ts";
import { LAB, withdrawHeld } from "./helpers/relay.ts";

const BOTH = [pin(J, K, SILENCE_REF), pin(K, J, O_REF)];
const BODIES = collection([SILENCE, O_BODY, C_BODY], (b) => sha(hex(b)));
const FOUR_BASIS = (() => hex(basisBytes(retain(nineInputs("z,aa", true, [X], [X2])).r.basis!)))();
const FOUR = (): Claim => claimOf(evaluationHex(nineSpec("z,aa", true, [X], [X2])), FOUR_BASIS, nineRoot("z,aa"));
const recipient = () => nineInputs("z,aa", true, [X], [X2]);
const HA = heldOf(H, [A_BODY]);
const four = (x: Partial<Verify> = {}) => verifyClaim(FOUR(), recipient(), { rosters: () => BOTH, bodies: BODIES, held: () => HA, ...x });
const crosses = (f: () => unknown) => assert.throws(f, ExecutionLimit);

const WITHDRAW_COVERAGE = collection([...LAB.evidence.values()].flatMap((e) => [e.o, e.z]), (b) => sha(hex(b)));
const COMPONENT = new Map([...LAB.questions.values()].map((x) => [clean(x.q), x.component] as const));
const withdraw = (x: Partial<Verify> = {}) => verifyClaim(
  { replay: member("replay"), evaluation: member("evaluation"), basis: member("basis"), invocation: member("invocation") }, oneRecipient("01"),
  { rosters: (_c, q) => (COMPONENT.has(q) ? [pin(K, J, WITHDRAW_PINS.get(q)!)] : null), bodies: WITHDRAW_COVERAGE, held: withdrawHeld, ...x },
);

describe("limits: defaults pass and lowered limits stop", () => {
  test("§9's four-proof case passes defaults and stops under lowered candidates, suppliedOctets, outputOctets, itemOctets and steps", () => {
    assert.equal(four().r.ok, true);
    for (const limits of [{ candidates: 10 }, { suppliedOctets: 2_000 }, { outputOctets: 150 }, { itemOctets: 150 }, { steps: 5 }] as Limits[]) {
      crosses(() => four({ limits }));
    }
  });

  test("the limits object is snapshotted before a roster callback can change it", () => {
    const limits = { candidates: 10 };
    crosses(() => four({ limits, rosters: () => {
      limits.candidates = 100;
      return BOTH;
    } }));
  });

  test("One at Withdraw passes defaults and stops under lowered candidates and suppliedOctets", () => {
    assert.equal(withdraw().r.ok, true);
    crosses(() => withdraw({ limits: { candidates: 50 } }));
    crosses(() => withdraw({ limits: { suppliedOctets: 10_000 } }));
  });
});

describe("growth: many positions sharing one body", () => {
  test("48 names share O and C with X and X′ alternating", () => {
    const n = 48;
    const names = Array.from({ length: n }, (_, i) => `n${String(i).padStart(2, "0")}`);
    const o: RetainInputs = rInputs((log) => names.flatMap((name, i) => rColumn(name, { cProofs: i % 2 === 0 ? [X] : [X2] })(log)),
      [["s", names.map((_, i) => i)]]);
    const p = retain(o);
    assert.ok(p.r.record !== null);
    const rec = p.r.record!;
    const claim: Claim = {
      replay: hex(replayItemBytes(replayRecordReplay(rec))), evaluation: hex(replayItemBytes(replayRecordEvaluation(rec))),
      basis: hex(basisBytes(p.r.basis!)), invocation: hex(rootBindingBytes(replayRecordRoot(rec))),
    };
    const v = verifyClaim(claim, o, { rosters: () => [pin(K, J, O_REF)], bodies: collection([O_BODY, C_BODY], (b) => sha(hex(b))), held: () => HA });
    assert.equal(v.r.ok, true);
  });
});

describe("host boundaries", () => {
  test("allowances are fresh, even on reentry from a decision", () => {
    const limits: Limits = { candidates: 100 };
    let inner: ReturnType<typeof four> | null = null;
    const outer = verifyClaim(FOUR(), {
      ...recipient(),
      decide: () => {
        if (inner === null) inner = four({ limits });
        return true;
      },
    }, { rosters: () => BOTH, bodies: BODIES, held: () => HA, limits });
    assert.equal(outer.r.ok, true);
    assert.equal(inner!.r.ok, true);
    assert.equal(four({ limits }).r.ok, true);
  });

  test("a response view with a real extent inside a larger buffer; a later callback rewriting an earlier reply changes nothing", () => {
    const h = unhex(H);
    const buffer = new Uint8Array(h.length + 16).fill(0xee);
    buffer.set(h, 8);
    const view = buffer.subarray(8, 8 + h.length);
    const a = new Uint8Array(A_BODY);
    let calls = 0;
    const v = four({
      held: () => {
        calls += 1;
        if (calls === 2) {
          view.fill(0);
          a.fill(0);
        }
        return { response: view, candidates: [a] };
      },
    });
    assert.equal(v.r.ok, false);
    let n = 0;
    const fresh = () => {
      const b = new Uint8Array(buffer);
      b.set(h, 8);
      return b.subarray(8, 8 + h.length);
    };
    const replies: Uint8Array[] = [];
    const w = four({
      held: () => {
        n += 1;
        const r = fresh();
        replies.push(r);
        if (n === 2) replies[0]!.fill(0);
        return { response: r, candidates: [new Uint8Array(A_BODY)] };
      },
    });
    assert.equal(w.r.ok, true);
  });

  test("malformed host replies throw TypeError with no result", () => {
    assert.throws(() => four({ held: () => 42 as never }), TypeError);
    assert.throws(() => four({ held: () => ({ response: "x", candidates: [] }) as never }), TypeError);
    assert.throws(() => four({ held: () => ({ response: unhex(H), candidates: "x" }) as never }), TypeError);
    assert.throws(() => four({ rosters: () => "x" as never }), TypeError);
    assert.throws(() => four({ bodies: () => 42 as never }), TypeError);
  });

  test("host exceptions propagate by identity from the answer, roster, resolver and decision functions", () => {
    const thrown = { mark: "host" };
    const raise = () => {
      throw thrown;
    };
    for (const x of [{ held: raise }, { rosters: raise }, { bodies: raise }] as Partial<Verify>[]) {
      assert.throws(() => four(x), (e) => e === thrown);
    }
    assert.throws(() => verifyClaim(FOUR(), { ...recipient(), decide: raise as never }, { rosters: () => BOTH, bodies: BODIES, held: () => HA }),
      (e) => e === thrown);
  });

  test("preflight order: limits, then the roster, resolver and answer functions", () => {
    const items = itemsOf(FOUR());
    const r = recipient();
    const call = (roster: unknown, resolve: unknown, answer: unknown, limits?: unknown, expected: unknown = items.expected) => () =>
      verifyReplay(expected as never, items.replay, items.evaluation, items.basis, items.invocation, r.selection(), r.args() as never, r.answers, [], "replay", false, null,
        [], [], [], () => true, undefined as never, roster as never, resolve as never, answer as never, limits as never);
    const f = () => null;
    assert.throws(call(1, 1, 1, { outputOctets: -1 }), TypeError);
    assert.throws(call(1, 1, 1), /roster/);
    assert.throws(call(f, 1, 1), /resolver/);
    assert.throws(call(f, f, 1), /answer/);
    assert.throws(call(f, f, f, undefined, new Uint8Array(31)), /32 octets/);
  });

  test("each changed module loads first in a fresh process and the entry still runs", () => {
    for (const first of ["internal/basis", "internal/replay", "internal/program", "internal/calls", "internal/listed", "internal/reproduce", "reproduce", "listed", "retain", "produce"]) {
      const probe = spawnSync(process.execPath, ["--input-type=module", "-e", `
        const load = name => import(new URL(name + ".ts", ${JSON.stringify(new URL("../src/", import.meta.url))}));
        await load(${JSON.stringify(first)});
        const { verifyReplay } = await load("reproduce");
        if (typeof verifyReplay !== "function") throw new Error("missing entry");
        let threw = false;
        try { verifyReplay(new Uint8Array(32), {}, {}, {}, {}, {}, [], [], [], "replay", false, null, [], [], [], () => true, {}, () => null, () => null, () => null); }
        catch (e) { threw = e instanceof TypeError; }
        if (!threw) throw new Error("a forged item is a TypeError");
      `], { timeout: 30_000, encoding: "utf8" });
      assert.equal(probe.status, 0, first + ": " + probe.stderr);
    }
  });
});
