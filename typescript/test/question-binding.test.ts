import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { basisBytes } from "../src/replay.ts";
import { bindRoot, compareRoot, decodeInvocation } from "../src/program.ts";
import { a as A_REF, clean, hex, qHex, REF_KEY_T, refKey, sha, unhex } from "./hand.ts";
import { EMPTY_RECORD } from "./basis-fixture.ts";
import { evaluationHex, TWO_REQUEST, type EvaluationSpec } from "./replay-fixture.ts";
import { p1 } from "./retain-cases.ts";
import { retain } from "./retain-fixture.ts";
import { A_SPEC, EIGHT, EIGHT_SPECS, qBN, R_ARG, rootHex, type RootSpec } from "./invocation-fixture.ts";
import { BODY, BR, H, P, PIN, REF } from "./publication-fixture.ts";
import { COMPARE, PARENT, WINDOW } from "./restrictions-fixture.ts";
import { choiceOf, col, pairValue, recorder, selectionOf, type Armed } from "./root-fixture.ts";
import {
  ask, checkMatch, claimOf, itemsOf, relayRecipient, relayRoot, type Claim, type Recipient,
} from "./question-fixture.ts";

const sized = (h: string) => [unhex(h).length, sha(h)];
/** Any decoded Basis serves as the claimed Basis: the check never inspects it beyond its identity. */
const BASIS = hex(basisBytes(retain(p1()).r.basis!));
const emptySpec = (root: string, revisions: EvaluationSpec["revisions"], requests: EvaluationSpec["requests"] = []): EvaluationSpec => ({
  invocation: sha(root), revisions, context: EMPTY_RECORD, requests, authentications: [],
});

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
    assert.deepEqual(a.r.ok, false);
  });

  test("slot order (B, A) is another root; the union spelling (A, (B, A)) with positions adjusted is not", () => {
    const items = itemsOf(relayClaim({ parent: 0 }));
    const base = relayRecipient({ parent: 0, a: "11", b: "12" });
    const ba = ask(items, { ...base, assignments: [["s", [1, 0]]], restrictions: [[[1], 0, [[1, 2]]]] });
    assert.deepEqual(ba.r.ok, false);
    assert.ok(ask(items, { ...base, assignments: [["s", [0, 1]]] }).r.ok);
  });

  test("the decisions and root work equal 4.7's bindRoot and compareRoot on the same inputs", () => {
    const c = relayClaim({ parent: 1 });
    const items = itemsOf(c);
    const o = relayRecipient({ parent: 1, a: "11", b: "12" });
    const a = ask(items, o);
    assert.ok(a.r.ok);
    const rec = recorder();
    const b = bindRoot(o.selection(), o.args() as never, o.answers, o.candidates!, "replay", false, 0n, o.table([]) as never, o.assignments as never,
      o.restrictions as never, rec.decide);
    assert.ok(b.ok);
    const id = decodeInvocation("root", unhex(c.invocation));
    assert.ok(id.ok);
    assert.equal(compareRoot(b.binding, id.identity), true);
    assert.deepEqual(a.seen, rec.seen);
  });
});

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
      assert.deepEqual(armed.log, []);
      // The other selection of outputs is another question.
      const other = ask(items, windowRecipient(answers.length === 2 ? ["original"] : ["original", "limited"]));
      assert.deepEqual(other.r.ok, false);
    }
  });

  test("the impossible position 1 at [2,1]: the claim decodes, the recipient's binding refuses, a negative answer", () => {
    const c = windowClaim(EIGHT_SPECS.position1);
    const items = itemsOf(c);
    const changed = [W_RESTRICT[0], W_RESTRICT[1], [[2, 1], 1, [[1, 4]]]];
    for (const answers of [["original", "limited"], ["original"]]) {
      const a = ask(items, windowRecipient(answers, { restrictions: changed }));
      assert.deepEqual(a.r.ok, false);
    }
    // The genuine restriction binds but names another root.
    const g = ask(items, windowRecipient(["original", "limited"]));
    assert.deepEqual(g.r.ok, false);
  });
});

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
    const expected = new Uint8Array(65).subarray(33, 65);
    expected.set(items.expected);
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

  test("host exceptions from a decision propagate unchanged with no result", () => {
    const items = itemsOf(C13);
    const boom = new Error("host");
    assert.throws(() => ask(items, { ...R13(), decide: () => { throw boom; } }), (e) => e === boom);
  });

  test("reentry from a decision: each check has its own allowance", () => {
    const items = itemsOf(C13);
    let inner: ReturnType<typeof ask> | null = null;
    const outer = ask(items, {
      ...R13(),
      decide: () => {
        if (inner === null) inner = ask(items, R13(), { limits: { outputOctets: 1000 } });
        return true;
      },
    }, { limits: { outputOctets: 1000 } });
    assert.ok(outer.r.ok);
    assert.ok(inner !== null && (inner as ReturnType<typeof ask>).r.ok);
  });
});
