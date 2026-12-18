// Discovery §§11–13 through the conditional calculation (4.13, evidence 2).
// Use the rows of §8. A Basis keeps the response per question but carries no
// revision, signed request or body from which to infer an unasked occurrence.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  calculationCause, calculationCorrection, calculationDecision, calculationHits, calculationIncomingRow,
  calculationIncomingUse, calculationMember, calculationPair, calculationQuestion, calculationVertex,
  type BasisCalculation,
} from "../src/calculation.ts";
import { encodeValue, inspectRule, type Value } from "../src/value.ts";
import { ar, bs, hex, m, ma, mb, n, POINTER_T, rec, sha, tx } from "./hand.ts";
import { decl, HEAD, opd, program, standalone, X } from "./policy-fixture.ts";
import { CAUSES_T, correctOp, DECISIONS_T, ROLES_T, ruleOf, RX, SEEDS_T } from "./handoff-fixture.ts";
import { incomingEntry, keyHex, model, ports, ptrHex, tableOrder, type Disposition, type Ptr } from "./incoming-fixture.ts";
import { item, record } from "./inputs-fixture.ts";
import { calculated } from "./calculation-fixture.ts";
import { split } from "./result-fixture.ts";
import { graphOf } from "./restrictions-helpers.ts";

const f = "21062aaee092a24b81ec054a41d2819704810201e0ed72af0cd34f602555cbe5";
const a = "6f42211d68b5711fbcf8baf97047eae2af0f1addc6fc2bca647b89c26cbe7a65";
const b = "575f58bf90fd1adfcb91679bc0df85605399e4b4b486c164c4222e034a767843";
const c = "bb169c24f798e541eb3be6f9af1b95cd01535c0bb0dd3324e7e1005e0d936d7b";
const d = "66dbff5f95202648042cc769ad734a5f87a0434de416e7ca9fb314e585c51f73";
const ptr = (source: string, target: string, role: string, pos = 0, context: string | null = null): Ptr =>
  ({ source, target, role, n: BigInt(pos), d: 1n, context });
const shared = [ptr(a, f, "uses"), ptr(a, f, "uses", 1), ptr(a, f, "quotes", 2, "c")];
const paths = {
  seeds: [f], roles: ["quotes", "uses"],
  stores: [
    { name: "L", rows: [...shared, ptr(c, a, "uses"), ptr(c, b, "uses", 1)] },
    { name: "R", rows: [...shared, ptr(b, f, "quotes"), ptr(d, c, "uses")] },
  ],
};

const digest = (h: string) => [h.length / 2, sha(h)];
const encoded = (v: Value) => hex(encodeValue(v).bytes);
type Published = readonly (readonly [number, string])[];
// Lengths and digests in survivors, causes, decisions order from discovery §§10, 11 and 13.
const published = {
  suppress: [
    [41, "9e33819608f6e29b2504c5bb86cc5da9daac19758760cab103b1aff04c7bec6b"],
    [360, "b64374a947c54c5cd90eec652f2d318fe74483189ef8a06ce938679a2bcf6e81"],
    [474, "af85b8d9056396da337ad5e03b8e58181cd10eef025ababb10c2e062a46faaae"],
  ],
  dispute: [
    [76, "7db8d023bc5a5265aca3c875f54e2fd42e105363c0e55aa0fc17533c2990cb1a"],
    [428, "0a780e860d775a5d9150d34d7943d1c451c92bd5aac114059375f401becfcba1"],
    [469, "7e8877a43a92c4cf34f7c5bee3464b1ba997c7656841cfb6c95453eee376859b"],
  ],
  ignore: [
    [76, "7db8d023bc5a5265aca3c875f54e2fd42e105363c0e55aa0fc17533c2990cb1a"],
    [110, "49af04a1f3befeed61328e680be1946ed6f5fe2fd5c36947e9e23160bf29fdc4"],
    [233, "768360f2cf6d8df6481ef4ee7f8c83a54b7c09b700f4506e30116dbd5d023a2a"],
  ],
  uses: [
    [41, "9e33819608f6e29b2504c5bb86cc5da9daac19758760cab103b1aff04c7bec6b"],
    [360, "755683abc5991a625ae878171b7d8009da36897bd823b9170b59cecdf03506e4"],
    [473, "f9002b8b08055f4f22216ac3f97945cdd8251a2a3c070a4c5642997d75528fc4"],
  ],
  quotes: [
    [41, "9e33819608f6e29b2504c5bb86cc5da9daac19758760cab103b1aff04c7bec6b"],
    [289, "06cb4fb103287805a4f74c23de995fc8d7a57168a42715312f649e511bda0509"],
    [393, "2a697a2f52eded3a77f609d75fb85cc9070c22d7f67184dc903b9127b6f98fee"],
  ],
  restoreSuppress: [
    [111, "1486c930ba7e9997fb352c0c2211eee5bf8ef82b9ceeb6199c353162513a300d"],
    [255, "61f47533a4710bcb2d8392ec545f3fd86402a5756b59567e2e55985bc11c16e0"],
    [237, "5ea7aca703737e257d43b0b3e404d1a0a7aba0406be5545c4a8a68987f0243d9"],
  ],
  restoreDispute: [
    [111, "1486c930ba7e9997fb352c0c2211eee5bf8ef82b9ceeb6199c353162513a300d"],
    [289, "899061864ab982cfdcf0d4f96c824bf9d773e960c4f68d85d4aebcd0d9a28e08"],
    [235, "44d23ad86a1f7c8b297b1508fa2e29767818dd4c835a6659595657a244a98768"],
  ],
  restoreIgnore: [
    [111, "1486c930ba7e9997fb352c0c2211eee5bf8ef82b9ceeb6199c353162513a300d"],
    [147, "cfe9cc117002b6da3616a6738ee8f05c51b13d1177caf91f5ac6d33c563735e3"],
    [156, "f0a9742937ee72803e8e695cba24a4d0c5bdbef024b5e4cd779fb16bb74f9dd1"],
  ],
} as const;

/** Supply a hand judgment for each pair. Derive the table and both records before running the reader. */
function check(data: typeof paths, reverse: boolean, rule: string, wanted: string | null,
  decide: (source: string, target: string) => Disposition, published?: Published) {
  const { seeds, roles } = data;
  const stores = reverse ? data.stores.slice().reverse() : data.stores;
  const expected = model(seeds, roles, stores.map((s) => s.rows), ([p]) => decide(p!.source, p!.target));
  const [s, cs, ds] = ports(expected);
  const results = [standalone(SEEDS_T, s), standalone(CAUSES_T, cs), standalone(DECISIONS_T, ds)];
  if (published) assert.deepEqual(results.map(digest), published);
  const params = [decl.param("D", "relation", SEEDS_T), decl.param("roles", "relation", ROLES_T)];
  const args: [number, string][] = [[0, ar(SEEDS_T, ar(...seeds.map((r) => ar(bs(r)))))],
    [1, ar(ROLES_T, ar(...roles.map((r) => ar(tx(r)))))]];
  if (wanted !== null) {
    params.push(decl.param("wanted", "value", "02"));
    args.push([2, ar("02", tx(wanted))]);
  }
  const prog = program({
    params, slots: [decl.slot("u")],
    instructions: [decl.ins("fix", correctOp(opd("D"), "u", opd("roles"), "u", "u", rule))],
    outputs: [decl.out("survivors", SEEDS_T, opd("fix", "survivors")), decl.out("causes", CAUSES_T, opd("fix", "causes")),
      decl.out("decisions", DECISIONS_T, opd("fix", "decisions"))],
  });
  const demands = expected.visited.flatMap((t) => roles.flatMap((r) => stores.map(({ name, rows }) => incomingEntry(name, r, t, rows))));
  const requests = tableOrder(demands);
  const claim = item({
    pin: sha(prog), publications: [], at: null, args, restrictions: [],
    slots: [stores.map(({ name }) => [name, name.charCodeAt(0).toString(16), "01", []])],
    requests, outputs: record([["survivors", SEEDS_T, s]]), candidates: record([["causes", CAUSES_T, cs], ["decisions", DECISIONS_T, ds]]),
  });
  const calc = calculated(claim, graphOf(prog, []));
  const fix = calculationCorrection(calc, 0);
  assert.deepEqual(fix.ports.map(encoded), results);
  assert.deepEqual(fix.parameters.map(([name, v]) => [name, encoded(v)]),
    wanted === null ? [] : [["wanted", standalone("02", tx(wanted))]]);
  assert.equal(fix.uses, demands.length);
  const visits = Array.from({ length: fix.visits }, (_, i) => hex(calculationVertex(calc, 0, i).ref));
  const causes = visits.map((_, i) => hex(calculationCause(calc, 0, i).target));
  const uses = demands.map((demand, i) => {
    const u = calculationIncomingUse(calc, i);
    const q = calculationQuestion(calc, u.entry);
    const key = Math.floor(i / stores.length);
    assert.deepEqual([u.visit, u.role, u.member], [Math.floor(key / roles.length), key % roles.length, i % stores.length]);
    assert.deepEqual([u.entry, q.name, encoded(q.key)], [requests.indexOf(demand), demand.name,
      standalone(rec(["role", "02"], ["target", "0a"]), keyHex(roles[u.role]!, visits[u.visit]!))]);
    return u;
  });
  const misses = uses.filter((u) => u.rows === 0).length;
  const pairs = Array.from({ length: fix.pairs }, (_, i) => calculationPair(calc, 0, i));
  const pairAt = (source: string, target: string) => {
    const i = pairs.findIndex((p) => hex(p.source) === source && hex(p.target) === target);
    assert.notEqual(i, -1);
    assert.equal(calculationDecision(calc, 0, pairs[i]!.decision), i);
    return i;
  };
  return { calc, visits, causes, uses, misses, pairs, pairAt, demands };
}

function links(calc: BasisCalculation, pair: number, member: number, expected: number[][]) {
  const actual = calculationMember(calc, 0, pair, member);
  assert.deepEqual(actual.contributors.map(({ use, row }) => [use, row]), expected);
  for (const { use, row } of actual.contributors) {
    assert.deepEqual(calculationIncomingRow(calc, use, row), { correction: 0, pair, member });
  }
}

// Two roles and two stores per visit. The local rows keep their numbers when the slot reverses.
function checkPaths(run: ReturnType<typeof check>, reverse: boolean, visits: string[], decisions: number[]) {
  const { calc, pairs, pairAt, uses, misses, demands } = run;
  assert.deepEqual(run.visits, visits);
  // Four questions even at d, which has no pairs. Both a and b cite f.
  let start = 0;
  for (const [v, target] of visits.entries()) {
    const vertex = calculationVertex(calc, 0, v);
    const end = start + (target === f ? 2 : target === d ? 0 : 1);
    assert.deepEqual([vertex.first, vertex.uses, vertex.pairsStart, vertex.pairsEnd], [4 * v, 4, start, end]);
    for (let i = start; i < end; i++) assert.equal(pairs[i]!.visit, v);
    start = end;
  }
  assert.equal(start, pairs.length);
  assert.deepEqual([uses.length, misses, pairs.length],
    visits.length === 1 ? [4, 0, 2] : visits.length === 4 ? [16, 10, 4] : [20, 13, 5]);
  const use = (target: string, role: number, store: number) => visits.indexOf(target) * 4 + role * 2 + (reverse ? 1 - store : store);
  const af = pairAt(a, f);
  const bf = pairAt(b, f);
  assert.equal(pairs[af]!.members, 3);
  for (const j of [0, 1]) links(calc, af, j, [[2, j], [3, j]]);
  links(calc, af, 2, reverse ? [[0, 1], [1, 0]] : [[0, 0], [1, 1]]);
  links(calc, bf, 0, [[use(f, 0, 1), 0]]);
  const order = [af, bf];
  if (visits.includes(a)) {
    order.push(pairAt(c, a));
    links(calc, pairAt(c, a), 0, [[use(a, 1, 0), 0]]);
  }
  if (visits.includes(b)) {
    order.push(pairAt(c, b), pairAt(d, c));
    links(calc, pairAt(c, b), 0, [[use(b, 1, 0), 0]]);
    links(calc, pairAt(d, c), 0, [[use(c, 1, 1), 0]]);
  }
  assert.deepEqual(order.map((i) => pairs[i]!.decision), decisions);
  if (!reverse && visits.length > 1) {
    const responses = demands.map((q) => HEAD + q.response.slice(2)).join("");
    assert.deepEqual(digest(responses), visits.length === 5
      ? [3526, "0913b521e5b1e86748a789a13268d39e7befb04a338749ff68ad658bec6ebf39"]
      : [2947, "78907941ad4905489546ab83b692fc97e950c14c6693ff50671413cb31356a80"]);
  }
}

describe("discovery §11 through a Basis with no rule tests", () => {
  for (const fallback of ["suppress", "dispute", "ignore"] as const) {
    test(`six contributions to a → f under constant ${fallback} in both slot orders`, () => {
      for (const reverse of [false, true]) {
        const run = check(paths, reverse, ruleOf([], fallback), null, () => fallback, published[fallback]);
        const visits = fallback === "ignore" ? [f] : reverse ? [f, b, a, c, d] : [f, a, b, c, d];
        assert.deepEqual(inspectRule(calculationCorrection(run.calc, 0).rule).sites, []);
        const decisions = { suppress: [4, 2, 1, 0, 3], dispute: [2, 0, 4, 3, 1], ignore: [1, 0] };
        checkPaths(run, reverse, visits, decisions[fallback]);
        assert.deepEqual(run.causes, { suppress: [b, d, a, f, c], dispute: [d, f, c, b, a], ignore: [f] }[fallback]);
        for (const p of run.pairs) assert.deepEqual([p.tests, p.winner, p.disposition], [[], null, fallback]);
      }
    });
  }

  test("Restore and Copy under three constant rules retain every contributor at b", () => {
    const withdrawal = ptr(n, mb, "negates");
    for (const copy of [false, true]) for (const reverse of [false, true]) {
      const data = {
        seeds: [mb, ma], roles: ["negates"], stores: [
          { name: "M", rows: [withdrawal] },
          { name: "A", rows: [ptr(m, n, "negates"), ...(copy ? [withdrawal] : [])] },
        ],
      };
      for (const [fallback, expected] of [
        ["suppress", published.restoreSuppress], ["dispute", published.restoreDispute], ["ignore", published.restoreIgnore],
      ] as const) {
        const run = check(data, reverse, ruleOf([], fallback), null, () => fallback, expected);
        assert.deepEqual(run.visits, fallback === "ignore" ? [mb, ma] : [mb, ma, n, m]);
        links(run.calc, run.pairAt(n, mb), 0, copy ? [[0, 0], [1, 0]] : [[reverse ? 1 : 0, 0]]);
        if (fallback !== "ignore") links(run.calc, run.pairAt(m, n), 0, [[reverse ? 4 : 5, 0]]);
        else assert.equal(run.pairs[0]!.sourceVertex, null);
      }
      // With n itself seeded, even ignore visits n and records m → n, without reaching m.
      const seeded = check({ ...data, seeds: [mb, ma, n] }, reverse, ruleOf([], "ignore"), null, () => "ignore");
      assert.deepEqual(seeded.visits, [mb, ma, n]);
      const sources = [0, 1].map((r) => seeded.pairs[calculationDecision(seeded.calc, 0, r)]!.sourceVertex);
      assert.deepEqual(sources, [null, 2]);
      links(seeded.calc, seeded.pairAt(m, n), 0, [[reverse ? 4 : 5, 0]]);
    }
  });
});

// §12. M(U and C) asks for one witness. M(U) and M(C) can use two different ones.
const pointer = RX.field(RX.row, "p");
const role = RX.field(pointer, "role");
const U = RX.bin("eq", role, RX.param("wanted"));
const C = RX.bin("eq", RX.field(pointer, "context"), X.literal(ar("0b", "02"), ar(tx("c"))));
const Q = RX.bin("eq", role, RX.text("quotes"));
const M = RX.matching;
const isA = (field: string) => RX.bin("eq", RX.field(RX.row, field), X.literal("06", bs(a)));
const tests = [
  [M(RX.bin("and", U, C)), "ignore"],
  [RX.bin("and", M(U), M(C)), "dispute"],
  [RX.bin("or", RX.bool(true), M(Q)), "suppress"],
  [ar(tx("if"), RX.bool(false), M(U), isA("source")), "ignore"],
  [RX.bin("or", M(U), M(U)), "suppress"],
] as const;
const sites = [[0, 0], [1, 0], [1, 1], [2, 0], [3, 0], [4, 0], [4, 1]] as const;
function hits(calc: BasisCalculation, pair: number) {
  return sites.map(([test, site]) => calculationHits(calc, 0, pair, test, site));
}

describe("discovery §§12–13 through the same five tests at every visit", () => {
  for (const wanted of ["uses", "quotes", "absent"] as const) {
    test(`wanted = ${wanted} retains seven separate witness lists in both slot orders`, () => {
      for (const reverse of [false, true]) {
        const run = check(paths, reverse, ruleOf(tests, "dispute"), wanted,
          (source) => source !== a || wanted === "absent" ? "suppress" : wanted === "uses" ? "dispute" : "ignore",
          published[wanted === "absent" ? "suppress" : wanted]);
        const { calc, pairAt, pairs } = run;
        const visits = wanted === "quotes" ? [f, b, c, d] : reverse ? [f, b, a, c, d] : [f, a, b, c, d];
        checkPaths(run, reverse, visits, { uses: [0, 3, 2, 1, 4], quotes: [0, 2, 1, 3], absent: [4, 2, 1, 0, 3] }[wanted]);
        assert.deepEqual(run.causes, { uses: [b, d, a, c, f], quotes: [b, d, f, c], absent: [b, d, a, f, c] }[wanted]);
        assert.deepEqual(inspectRule(calculationCorrection(calc, 0).rule).sites, [1, 2, 1, 1, 2]);
        const af = pairAt(a, f);
        assert.deepEqual(digest(encoded(pairs[af]!.pair)), [119, "97afa0702d359d84ae53c8ff62f285b70d43ddff6fc2f15516a954c40d291662"]);
        assert.deepEqual(pairs[af]!.tests, [wanted === "quotes", wanted !== "absent", true, true, wanted !== "absent"]);
        assert.equal(pairs[af]!.winner, { uses: 1, quotes: 0, absent: 2 }[wanted]);
        const u = { uses: [0, 1], quotes: [2], absent: [] }[wanted];
        assert.deepEqual(hits(calc, af), [wanted === "quotes" ? [2] : [], u, [2], [2], u, u, u]);
        // Reassemble the three §12 predicate environments from the inspected Pointers and pair.
        const [pairType, pairPayload] = split(encoded(pairs[af]!.pair));
        const environments = shared.map((p, j) => {
          const pointer = encoded(calculationMember(calc, 0, af, j).pointer);
          assert.equal(pointer, standalone(POINTER_T, ptrHex(p)));
          const [type, payload] = split(pointer);
          return digest(standalone(rec(["p", type], ["pair", pairType]), ar(payload, pairPayload)));
        });
        assert.deepEqual(environments, [
          [260, "693c16da755b42bb3de05dff0e61243b0c3a6f919f5b2f92836aaeb125eeef21"],
          [260, "dc4de7524af4301af5fd7f159d9e450d848a76478a54a4287390834341b8c9dc"],
          [264, "28e7333d6439091bce6d36dddbcaae0ad57da30d24c6d76037b2da1b2ffbea0f"],
        ]);
        for (const [i, pair] of pairs.entries()) {
          if (i === af) continue;
          const quotes = hex(pair.source) === b;
          const match = wanted === (quotes ? "quotes" : "uses") ? [0] : [];
          assert.deepEqual(hits(calc, i), [[], match, [], quotes ? [0] : [], match, match, match]);
          assert.equal(pair.winner, 2);
          assert.equal(pair.effective, hex(pair.source) !== c);
        }
      }
    });
  }

  test("one losing test takes the dispute fallback with no winning position", () => {
    const run = check(paths, false, ruleOf([tests[0]], "dispute"), "uses", () => "dispute", published.dispute);
    const i = run.pairAt(a, f);
    assert.deepEqual([run.pairs[i]!.winner, run.pairs[i]!.tests, calculationHits(run.calc, 0, i, 0, 0)], [null, [false], []]);
  });

  test("c → a ignored and c → b effective lead to the same source in either encounter order", () => {
    const rule = ruleOf([[RX.bin("and", isA("target"), M(U)), "ignore"]], "dispute");
    for (const reverse of [false, true]) {
      const run = check(paths, reverse, rule, "uses", (_, target) => target === a ? "ignore" : "dispute");
      const ca = run.pairAt(c, a);
      const cb = run.pairAt(c, b);
      assert.equal(cb < ca, reverse);
      const left = run.pairs[ca]!;
      const right = run.pairs[cb]!;
      assert.deepEqual([left.sourceVertex, right.sourceVertex, left.effective, right.effective], [3, 3, false, true]);
      assert.equal(hex(calculationVertex(run.calc, 0, 3).ref), c);
    }
  });
});
