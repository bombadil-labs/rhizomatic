// Slice 4.31 (docs/alg2/4-31-bindings.md), evidence 1 and 4: every published item, column and
// individual pin of vectors/alg2/replay.md §§59–60 from the hand model of ./bindings-fixture.ts alone.
// This file calls no entry point of the witness. The runs are in the other bindings tests.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { concatenation } from "./calculation-fixture.ts";
import { arrayItems } from "./retain-fixture.ts";
import {
  COLUMNS, CONTEXTS, firstDifference, LEVELS, RELAY_ROWS, relayItems, sha, WINDOW_ROWS, windowItems, type HandItems, type RelayRow, type WindowRow,
} from "./bindings-fixture.ts";
import type { Level } from "./invocation-fixture.ts";

type Pin = readonly [octets: number, digest: string];
const sized = (h: string): Pin => [h.length / 2, sha(h)];
const column = (rows: readonly HandItems[], k: keyof HandItems) => {
  const xs = rows.map((r) => r[k]);
  return [new Set(xs).size, ...concatenation(xs)];
};
const RELAY: Record<keyof HandItems, readonly [number, number, string]> = {
  answer: [2, 14112, "555a93ed1efef160b6e15e40d44fdfed715b783b0b3418b538f0b6ddc2f9c36f"],
  candidates: [2, 21792, "adcc415a83a954717b4a376386723ab653cd2bf2911bf1e8e142e1c386f0f918"],
  invocation: [32, 32112, "eabfafe26b927ae46fd18baead30a03ba7dcbb024871c5761b221dc964935d5d"],
  evaluation: [192, 24768, "eb09ae080b08aa5efb98e7fb7f12a3002480f55da37dfdd1e4704b433572c800"],
  basis: [6, 38976, "414e0b5c293b8f9238f14ad5196d0ad13a6f09984473aae85ad5513932aded9f"],
  replay: [192, 18816, "5f71a9383d961dceef31a3b2ee0344f6527f1a781d94ee2122ab25c4c38fe295"],
};
const WINDOW: Record<keyof HandItems, readonly [number, number, string]> = {
  answer: [2, 8168, "89808e9fad24b4f6a33236f3ae861eb80812705b36aff30257ec3aa49d556de7"],
  candidates: [2, 8312, "a7eeec7f58d22b13c3085f38b77e257b7fd240983a7882be20834e2d7cb53670"],
  invocation: [16, 3980, "50daac7d9dcf141344ae6fbbf91a6d8834bfd4d7c112164d419e0fcf47d562e9"],
  evaluation: [16, 41296, "0da395cf0a8553b85f0f1585dc968464a5a30e71ad30375951165431fdea9126"],
  basis: [3, 31164, "fcf7dc7e6a25dd33a69e0f3d806efc4382848249771bac433310c3d0d2412867"],
  replay: [16, 1568, "70eada80d111218bd15b63d124f5f87cd0d28ab05898424da0ccef2033556926"],
};
const relay = (x: Partial<RelayRow> = {}): RelayRow => ({ digits: "1200", level: "replay", published: true, parent: 0, b: "11", context: "empty", ...x });
const LEVEL_OCTETS: Record<Level, number> = { answer: 0, candidates: 4, basis: -1, replay: 0 };

describe("§59 by hand", () => {
  const rows = RELAY_ROWS.map((r) => relayItems(r));
  test("the earlier roots, Bases, evaluations and Replays of invocations §14, basis §9 and replay §§10, 12 and 13", () => {
    const root = (x: Partial<RelayRow>) => sized(relayItems(relay(x)).invocation);
    assert.deepEqual(root({}), [184, "60ea568ce34beb0e213ee2aeceb337e0434b9237c49e2e60a1840272802897f7"]);
    assert.deepEqual(root({ parent: 1 }), [184, "9ad274b06e50f0ab3736946926b3c5d802cd24b6c8339197a7d0d77fe3255328"]);
    assert.deepEqual(root({ level: "answer" }), [184, "895f9aec8391cf0da232419a9bc294f793fddff694debb736d01113bf8cfed3c"]);
    assert.deepEqual(root({ level: "answer", parent: 1 }), [184, "e78cdfda5e986789584847f170857f225e5bc6cf79634b44840a0e7ef76b7cbd"]);
    assert.deepEqual(root({ level: "answer", published: false }), [147, "83b1111f195b149366446cfb66a0df26ae2170bef8788ea23b2c0d37e6f277f1"]);
    assert.deepEqual(root({ level: "answer", digits: "2121" }), [186, "bad054b2d154de1eafc0787879a506d663ca3ed9236d75d3e051fcc371f41205"]);
    const basis = (x: Partial<RelayRow>) => sized(relayItems(relay(x)).basis);
    for (const parent of [0, 1] as const) assert.deepEqual(basis({ parent }), [194, "9968e5ddc5148e2b1eda97bb42399c6cf26434eba2aee939915317848cc44a4e"]);
    assert.deepEqual(basis({ digits: "2121" }), [249, "5642b6b590ffad5407297e4cb162493726594319ab1321dbb4cc105579977ebb"]);
    assert.deepEqual(basis({ digits: "2121", parent: 1 }), [249, "b809647b190aa6366dac3427691e596cda5b46d2d342a3c70960687991eb4699"]);
    const last = (x: Partial<RelayRow>) => {
      const i = relayItems(relay(x));
      return [...sized(i.evaluation), sha(i.replay)];
    };
    assert.deepEqual(last({}), [91, "51bbd88eb284a627ca4ae1308116181ddd8185c1fb617bad60c44854fe1645fb", "e33b7219b2400e186601a8793bafc7d45eb35d6240a014cadb1d94fc13508621"]);
    assert.deepEqual(last({ context: "reviewed" }), [153, "3bbc45c902e06c9b14f67e8b435e9763e6a7f4697dadc5c181c439ac89ee0849", "25dc863efd8072af7c3037a53f06d01b71e309e74e8a1e1e82f8dabfec11eb92"]);
    assert.deepEqual(last({ b: "12" }), [91, "5971913f0e706c5ec5e4ee80a430099b34b6a72186c0394583e97148bf9cabf1", "8be239b8fcfdb6b0202489ad10dd0be606786d16a2c397f162c1018ada4c0bd8"]);
    assert.deepEqual(last({ b: "12", parent: 1 }), [91, "b89bb0ab4b3841c0c42271d4791516e45535d0c41ef6ddf9ab2b85e0d9569f2f", "718fffd31249606ef1efe34340c1be0de0baddf31f2ef8914d67c5bbff3c5aa3"]);
  });
  test("192 rows and the six columns: distinct items, octets and digests", () => {
    assert.equal(rows.length, 192);
    for (const k of COLUMNS) assert.deepEqual(column(rows, k), RELAY[k], k);
  });
  test("each row's lengths: level, publication, digits and declaration alone; the last item apart, the changed declaration keeps true", () => {
    RELAY_ROWS.forEach((r, i) => {
      const x = rows[i]!;
      const wide = r.digits === "2121";
      const direct = r.published ? 0 : 37;
      assert.equal(x.invocation.length / 2, 184 + LEVEL_OCTETS[r.level] + (wide ? 2 : 0) - direct);
      assert.equal(x.basis.length / 2, (wide ? 249 : 194) - direct);
      assert.equal(x.evaluation.length / 2, { empty: 91, reviewed: 153, changed: 143 }[r.context]);
      assert.equal(x.replay.length / 2, 98);
    });
    const bool = (h: string) => arrayItems(arrayItems(arrayItems(h)[1]!)[0]!)[1];
    assert.deepEqual([bool(CONTEXTS.reviewed), bool(CONTEXTS.changed)], ["f5", "f5"]);
    // The parent position is octet 174 of the 1200 root, counting from zero.
    assert.equal(firstDifference(relayItems(relay()).invocation, relayItems(relay({ parent: 1 })).invocation), 175);
  });
});

describe("§60 by hand", () => {
  const rows = WINDOW_ROWS.map((r) => windowItems(r));
  const at = (x: Partial<WindowRow>, parent = 0) => windowItems({ selection: "both", scope: "all", level: "replay", ...x }, parent);
  test("the individual pins: five Replay invocations and the bad parent's, and the three Bases", () => {
    assert.deepEqual(sized(at({}).invocation), [255, "2d239c16d44b3b844edd22fc5e6170cd7428f4e5b06d8e87fd850541b8ff7f14"]);
    assert.deepEqual(sized(at({ selection: "original" }).invocation), [254, "2902d3636af3dccd2195c840342cd425f78301305494b17cea47f3469b98b02b"]);
    assert.deepEqual(sized(at({ selection: "original", scope: "without" }).invocation), [241, "1f458419a239ae563ed58ea258ef7516ede7b0b50bd6432290aecbc03876fc8f"]);
    assert.deepEqual(sized(at({ scope: "without" }).invocation), [242, "e02abfa5f8da10c3279c46bb9d81c3790d442adca671c8d3894791fabaf967a1"]);
    assert.deepEqual(sized(at({}, 1).invocation), [255, "2290da8f85ab6a445224b18d62623b57bce797e6c62c3c56d7aae6abf907903f"]);
    assert.deepEqual(sized(at({}).basis), [2336, "c5a37b72b67ff1a62cb57adeba717f6efadd4fd3237e6bab2663675c48776ca6"]);
    assert.deepEqual(sized(at({ scope: "without" }).basis), [2323, "dfb9904923b0d02b363708a8fc8801f35d5d74b7f97d138b076f6ddab10d9a88"]);
    for (const scope of ["all", "without"] as const) {
      assert.deepEqual(sized(at({ selection: "original", scope }).basis), [1566, "4a27c2b73b3ad4319705f4664a16d28ff5e6e2cc14f70bf8ea02c79368f012c1"]);
    }
  });
  test("16 rows and the six columns: distinct items, octets and digests", () => {
    assert.equal(rows.length, 16);
    for (const k of COLUMNS) assert.deepEqual(column(rows, k), WINDOW[k], k);
  });
  test("level changes its own Text and the digests that depend on it; scope leaves requests, authentications and results", () => {
    for (const selection of ["original", "both"] as const) {
      for (const scope of ["all", "without"] as const) {
        const replay = at({ selection, scope });
        for (const level of LEVELS) {
          const x = at({ selection, scope, level });
          assert.equal(x.invocation.length / 2, replay.invocation.length / 2 + LEVEL_OCTETS[level]);
          const differ = (k: "invocation" | "evaluation") => arrayItems(x[k]).flatMap((e, i) => (e === arrayItems(replay[k])[i] ? [] : [i]));
          assert.deepEqual([differ("invocation"), differ("evaluation")], level === "replay" ? [[], []] : [[8], [3]]);
          assert.deepEqual([x.basis, x.answer, x.candidates], [replay.basis, replay.answer, replay.candidates]);
        }
      }
      const [x, y] = [at({ selection }), at({ selection, scope: "without" })];
      assert.deepEqual(arrayItems(x.evaluation).slice(4), arrayItems(y.evaluation).slice(4));
      assert.deepEqual([x.answer, x.candidates], [y.answer, y.candidates]);
    }
  });
});
