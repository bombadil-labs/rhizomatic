// Slice 4.6: selected import paths, invocations §§12–13. Expected bytes, counts and orders come
// from the vector tables and from the separate model below, written from the table in §13.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ar, bs, hex, int, K, sha, unhex } from "./hand.ts";
import { rootHex, R_ARG, type RootSpec } from "./invocation-fixture.ts";
import {
  BODY, BR, choice, DEST_PIN, digitChoice, generation3, H, ORIGINAL, P, PATHS, PIN, publish, Q, REF, table, THREE, W, withImports, ZERO32,
  type Choice,
} from "./publication-fixture.ts";
import {
  isSelection, publicationContents, publicationRef, PublicationWork, selectionArrivals, selectionBody, selectionGraph, selectionLink,
  selectionLinks, selectionPath, selectionPublication, selectPublications, type SelectResult,
} from "../src/publication.ts";
import { decodeInvocation, invocationPublication, invocationPublications } from "../src/invocation.ts";
import { graphImport, graphProgram, graphPrograms, programBytes, programPin } from "../src/program.ts";

const u = unhex;
const outcome = (r: SelectResult) => (r.ok ? "ok" : "site" in r ? `${r.reason} at ${JSON.stringify(r.site)}` : r.reason);
const FULL: readonly Choice[] = ORIGINAL.map((name, i) => choice(PATHS[i]!, BODY[name], DEST_PIN[i]!));

function permutations<T>(xs: readonly T[]): T[][] {
  if (xs.length <= 1) return [xs.slice()];
  return xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((rest) => [x, ...rest]));
}

const pathHex = (p: readonly bigint[]) => ar(...p.map((x) => int(x)));
const rootOf = (pubs: readonly (readonly [readonly bigint[], string])[]): RootSpec => ({
  pin: PIN.BR, publications: pubs, args: [R_ARG], outputs: [0], candidates: [], level: "answer", at: null, batch: false, slots: [], restrictions: [],
});

describe("invocations §12: two paths to P", () => {
  test("Branches occupies 278 octets at its pin, and the three programs take 583 octets", () => {
    assert.equal(BR.length, 278);
    assert.equal(sha(BR), PIN.BR);
    assert.equal(BR.length + H.length + P.length, 583);
  });

  test("the full selection in all 24 host orders: counts, lookups and links", () => {
    let orders = 0;
    for (const order of permutations(FULL)) {
      const log: string[] = [];
      const m = new PublicationWork();
      const r = selectPublications(u(PIN.BR), table(THREE, log), order, m);
      assert.ok(r.ok);
      orders++;
      assert.deepEqual(log, [PIN.BR, PIN.H, PIN.P]);
      assert.equal(m.admissions, 4);
      assert.equal(m.assertionHashes, 4);
      assert.equal(m.assertionHashedOctets, 1_307);
      assert.equal(m.pointerVisits, 6);
      assert.equal(m.contentsHashes, 4);
      assert.equal(m.contentsHashedOctets, 693);
      assert.equal(m.lookups, 3);
      assert.equal(m.programHashes, 3);
      assert.equal(m.programHashedOctets, 583);
      assert.equal(m.importEdges, 3);
      assert.equal(m.pathSteps, 5);
      assert.equal(m.destinationChecks, 4);
      assert.equal(m.links, 4);
      const s = r.selection;
      assert.equal(selectionLinks(s), 4);
      assert.deepEqual([0, 1, 2, 3].map((i) => selectionBody(s, i)), [0, 1, 2, 2]);
      assert.deepEqual([0, 1, 2, 3].map((i) => selectionPath(s, i)), PATHS.map((p) => [...p]));
      assert.deepEqual([0, 1, 2, 3].map((i) => hex(publicationRef(selectionPublication(s, i)))), ORIGINAL.map((n) => REF[n]));
    }
    assert.equal(orders, 24);
  });

  test("the four roots of the table, checked through 4.5 and compared with the links", () => {
    const rows: [string, readonly Choice[], number, string][] = [
      ["as above", FULL, 249, "a2c0d8896a6da66784ae2563b2855550b5bb7bc7ee3f86db6cea4a6e5535d5d7"],
      ["exchange KP and DP", [FULL[0]!, FULL[1]!, choice(PATHS[2]!, BODY.DP, PIN.P), choice(PATHS[3]!, BODY.KP, PIN.P)], 249,
        "98d2bef52d0a955b500c7ac097a85c1aced198e66e96a4fa7f324f4fc326c47c"],
      ["omit [1,0]", FULL.slice(0, 3), 211, "f28511d62928a06eac3ea6fc02d047de6b3ed9f7e21a8b82fbb2ad15dc7dc866"],
      ["KP at both leaves", [...FULL.slice(0, 3), choice(PATHS[3]!, BODY.KP, PIN.P)], 249,
        "76d5ced45f6942fc55b98e5dd8495dfb284bc34333d4c8224cc9f191558de429"],
    ];
    const digests = new Set<string>();
    for (const [what, choices, octets, digest] of rows) {
      const spec = rootOf(choices.map(([p, ref]) => [p, hex(ref)] as const));
      const item = u(rootHex(spec));
      assert.equal(item.length, octets, what);
      assert.equal(sha(item), digest, what);
      digests.add(digest);
      const id = decodeInvocation("root", item, u(digest));
      assert.ok(id.ok, what);
      const r = selectPublications(u(PIN.BR), table(THREE), [...choices].reverse());
      assert.ok(r.ok, what);
      assert.equal(invocationPublications(id.identity), selectionLinks(r.selection));
      for (let i = 0; i < selectionLinks(r.selection); i += 1) {
        const p = invocationPublication(id.identity, i);
        assert.deepEqual(p.importPath, selectionPath(r.selection, i), what);
        assert.equal(hex(p.ref), hex(publicationRef(selectionPublication(r.selection, i))), what);
      }
    }
    assert.equal(digests.size, 4);
    const seq = u(ar(...FULL.map(([p, ref]) => ar(pathHex(p), bs(hex(ref))))));
    assert.equal(seq.length, 150);
    assert.equal(sha(seq), "653e5375f1afa1e9a18b8f1b649dafa13f73f2339b01eb5817aaabf59872e074");
  });

  test("question 3: trace both leaf publications to P and back with the lookup armed to throw", () => {
    const armed = { throws: false };
    const r = selectPublications(u(PIN.BR), table(THREE, [], armed), FULL);
    assert.ok(r.ok);
    armed.throws = true;
    const s = r.selection;
    const graph = selectionGraph(s);
    assert.equal(graphPrograms(graph), 3);
    // Two different import paths reach one body and keep different publications.
    for (const i of [2, 3]) {
      const link = selectionLink(s, i);
      assert.equal(link.body, 2);
      assert.equal(selectionBody(s, i), 2);
      assert.equal(selectionPublication(s, i), link.publication);
      assert.deepEqual(selectionPath(s, i), [BigInt(i - 2), 0n]);
      assert.equal(hex(programPin(graphProgram(graph, link.body))), PIN.P);
      assert.equal(hex(programBytes(graphProgram(graph, link.body))), hex(P));
      assert.equal(hex(publicationContents(link.publication)), hex(P));
    }
    assert.notEqual(hex(publicationRef(selectionPublication(s, 2))), hex(publicationRef(selectionPublication(s, 3))));
    // Back from P's body to the links ending there, and from the root through both imports of Branches.
    assert.deepEqual(selectionArrivals(s, 2), [2, 3]);
    assert.deepEqual(selectionArrivals(s, 1), [1]);
    assert.deepEqual(selectionArrivals(s, 0), [0]);
    assert.equal(graphImport(graph, 0, 0), 1);
    assert.equal(graphImport(graph, 0, 1), 1);
    assert.equal(graphImport(graph, 1, 0), 2);
    assert.ok(isSelection(s));
  });

  test("the wrong Ref on the second copy of KP refuses before any lookup, after admitting the same bytes", () => {
    const log: string[] = [];
    const m = new PublicationWork();
    const choices = [...FULL.slice(0, 3), choice(PATHS[3]!, BODY.KP, PIN.P, ZERO32)];
    assert.equal(outcome(selectPublications(u(PIN.BR), table(THREE, log), choices, m)), "address-mismatch");
    assert.deepEqual(log, []);
    assert.equal(m.admissions, 4);
    assert.equal(m.admitted, 3);
  });

  test("moving DP or replacing it with KQ: each admits and each binding fails at the root", () => {
    const rows: [Choice, number, number][] = [
      [choice([1n, 1n], BODY.DP, PIN.P), 5, 3],
      [choice([1n, 0n, 0n], BODY.DP, PIN.P), 6, 3],
      [choice([1n, 0n], BODY.KQ, PIN.Q), 5, 4],
    ];
    for (const [c, steps, checks] of rows) {
      const m = new PublicationWork();
      const log: string[] = [];
      assert.equal(outcome(selectPublications(u(PIN.BR), table(THREE, log), [...FULL.slice(0, 3), c], m)), "invalid-binding at []");
      assert.equal(m.admitted, 4);
      assert.equal(m.pathSteps, steps);
      assert.equal(m.destinationChecks, checks);
      assert.deepEqual(log, [PIN.BR, PIN.H, PIN.P]);
    }
  });

  test("withholding P, P and Q under P's pin, and two copies of P", () => {
    const at = 'invalid-program at [["imports",0],["imports",0]]';
    const lookup = (items: Map<string, Uint8Array[]>) => (pin: Uint8Array) => items.get(hex(pin)) ?? [];
    const withheld = new Map([[PIN.BR, [BR]], [PIN.H, [H]]]);
    assert.equal(outcome(selectPublications(u(PIN.BR), lookup(withheld), FULL)), at);
    assert.equal(outcome(selectPublications(u(PIN.BR), lookup(withheld), [...FULL.slice(0, 3), choice([1n, 1n], BODY.DP, PIN.P)])), at);
    const both = new Map([...withheld, [PIN.P, [P, Q]]]);
    assert.equal(outcome(selectPublications(u(PIN.BR), lookup(both), FULL)), at);
    const twice = new Map([...withheld, [PIN.P, [P, P.slice()]]]);
    assert.equal(outcome(selectPublications(u(PIN.BR), lookup(twice), FULL)), "ok");
  });

  test("with P withheld, an admission refusal comes before any lookup, address-mismatch first in path order", () => {
    const log: string[] = [];
    const withheld = table([BR, H], log);
    const dpQ = choice(PATHS[3]!, BODY.DP, PIN.Q);
    assert.equal(outcome(selectPublications(u(PIN.BR), withheld, [...FULL.slice(0, 3), dpQ])), "invalid-publication");
    const kbWrong = choice([], BODY.KB, PIN.BR, ZERO32);
    assert.equal(outcome(selectPublications(u(PIN.BR), withheld, [FULL[1]!, FULL[2]!, dpQ, kbWrong])), "address-mismatch");
    assert.deepEqual(log, []);
  });

  test("a wrong Ref at [0,0] precedes a wrong pin at [1]; restoring the Ref leaves invalid-publication", () => {
    const jh1 = choice([1n], BODY.JH, PIN.P);
    const wrong = choice(PATHS[2]!, BODY.KP, PIN.P, ZERO32);
    for (const order of permutations([FULL[0]!, FULL[1]!, wrong, FULL[3]!, jh1])) {
      assert.equal(outcome(selectPublications(u(PIN.BR), table(THREE), order)), "address-mismatch");
    }
    assert.equal(outcome(selectPublications(u(PIN.BR), table(THREE), [...FULL, jh1])), "invalid-publication");
  });

  test("two paths ending with the same ordinal, where only one reaches P", () => {
    const kpAt0 = choice([0n], BODY.KP, PIN.P);
    const kpAt00 = choice([0n, 0n], BODY.KP, PIN.P);
    assert.equal(outcome(selectPublications(u(PIN.BR), table(THREE), [kpAt00])), "ok");
    assert.equal(outcome(selectPublications(u(PIN.BR), table(THREE), [kpAt0])), "invalid-binding at []");
    assert.equal(outcome(selectPublications(u(PIN.BR), table(THREE), [choice([0n], BODY.JH, PIN.H), kpAt00])), "ok");
    // A pin found elsewhere in the graph never satisfies a path.
    assert.equal(outcome(selectPublications(u(PIN.BR), table(THREE), [choice([1n], BODY.KP, PIN.P)])), "invalid-binding at []");
    assert.equal(outcome(selectPublications(u(PIN.BR), table(THREE), [choice([], BODY.JH, PIN.H)])), "invalid-binding at []");
  });
});

// ---------------------------------------------------------------------------------------------
// §13: an independent model of the first outcome and the work in each case

const FAULT = ["", "", "", "address-mismatch", "invalid-publication", "unsupported", "invalid-body", "invalid-encoding"] as const;

interface Expected {
  readonly outcome: string;
  readonly log: readonly string[];
  readonly admissions: number;
  readonly assertionHashes: number;
  readonly contentsHashes: number;
  readonly pathSteps: number;
  readonly destinationChecks: number;
  readonly concatenation: string;
}

function model(digits: readonly number[]): Expected {
  let admissions = 0;
  let hashes = 0;
  let contents = 0;
  for (const d of digits) {
    if (d === 0) continue;
    admissions++;
    // Digits 1 through 4 decode a whole body and hash it for its Ref; 5, 6 and 7 stop earlier.
    if (d <= 4) hashes++;
    if (d === 1 || d === 2) {
      contents++;
      continue;
    }
    return { outcome: FAULT[d]!, log: [], admissions, assertionHashes: hashes, contentsHashes: contents, pathSteps: 0, destinationChecks: 0, concatenation: "" };
  }
  let steps = 0;
  let checks = 0;
  for (let i = 0; i < 4; i += 1) {
    const d = digits[i]!;
    if (d === 0) continue;
    steps += PATHS[i]!.length;
    checks++;
    if (d === 2) {
      return { outcome: "invalid-binding at []", log: [PIN.BR, PIN.H, PIN.P], admissions, assertionHashes: hashes, contentsHashes: contents, pathSteps: steps, destinationChecks: checks, concatenation: "" };
    }
  }
  const entries = digits.flatMap((d, i) => (d === 1 ? [ar(pathHex(PATHS[i]!), bs(REF[ORIGINAL[i]!]))] : []));
  return { outcome: "ok", log: [PIN.BR, PIN.H, PIN.P], admissions, assertionHashes: hashes, contentsHashes: contents, pathSteps: steps, destinationChecks: checks, concatenation: ar(...entries) };
}

describe("invocations §13: which check decides first?", () => {
  const choices: (Choice | null)[][] = [0, 1, 2, 3].map((i) => [0, 1, 2, 3, 4, 5, 6, 7].map((d) => digitChoice(i, d)));

  for (const reversed of [false, true]) {
    test(`all 4,096 cases in ${reversed ? "reversed" : "forward"} host order`, () => {
      const totals = new Map<string, number>();
      let admissions = 0;
      let contents = 0;
      let lookups = 0;
      let steps = 0;
      let checks = 0;
      let concatenation = "";
      for (let n = 0; n < 4096; n += 1) {
        const digits = [(n >> 9) & 7, (n >> 6) & 7, (n >> 3) & 7, n & 7];
        const list = digits.flatMap((d, i) => (d === 0 ? [] : [choices[i]![d]!]));
        if (reversed) list.reverse();
        const log: string[] = [];
        const m = new PublicationWork();
        const r = selectPublications(u(PIN.BR), table(THREE, log), list, m);
        const want = model(digits);
        const got = outcome(r);
        if (got !== want.outcome || log.length !== want.log.length || log.some((x, i) => x !== want.log[i])
          || m.admissions !== want.admissions || m.assertionHashes !== want.assertionHashes || m.contentsHashes !== want.contentsHashes
          || m.pathSteps !== want.pathSteps || m.destinationChecks !== want.destinationChecks) {
          assert.fail(`case ${digits.join("")}: ${got} ${JSON.stringify(m.toJSON())} versus ${JSON.stringify(want)}`);
        }
        if (r.ok) {
          const s = r.selection;
          const entries = [];
          for (let i = 0; i < selectionLinks(s); i += 1) entries.push(ar(pathHex(selectionPath(s, i)), bs(hex(publicationRef(selectionPublication(s, i))))));
          const seq = ar(...entries);
          assert.equal(seq, want.concatenation, digits.join(""));
          concatenation += seq;
        }
        totals.set(want.outcome, (totals.get(want.outcome) ?? 0) + 1);
        admissions += m.admissions;
        contents += m.contentsHashes;
        lookups += m.lookups;
        steps += m.pathSteps;
        checks += m.destinationChecks;
      }
      assert.deepEqual(Object.fromEntries([...totals].sort()), {
        "address-mismatch": 803, "invalid-binding at []": 65, "invalid-body": 803, "invalid-encoding": 803,
        "invalid-publication": 803, ok: 16, unsupported: 803,
      });
      assert.equal(admissions, 5_621);
      assert.equal(contents, 1_606);
      assert.equal(lookups, 243);
      assert.equal(steps, 116);
      assert.equal(checks, 130);
      const bytes = u(concatenation);
      assert.equal(bytes.length, 1_208);
      assert.equal(sha(bytes), "b11fac86c08e1cb6003f57ca1532f1aaa361b2a088503a8b679279e51f3b7f58");
    });
  }
});

describe("bad paths crossed with program faults, and unsupported assertions with unsupported programs", () => {
  const bad = choice([1n, 1n], BODY.DP, PIN.P);
  test("a truncated program, an unsupported import and a nested structural fault each precede the bad path", () => {
    // Branches whose second import pins a truncated H.
    const Ht = H.subarray(0, H.length - 1);
    const truncated = withImports([["p", sha(H)], ["other", sha(Ht)]]);
    assert.equal(outcome(selectPublications(u(sha(truncated)), table([truncated, H, Ht, P]), [choice([], publish(K, truncated), sha(truncated)), bad])), "invalid-encoding");
    // H with an import of generation 3.
    const P3 = u(hex(P).replace("02697072657669657", "03697072657669657"));
    assert.notEqual(hex(P3), hex(P));
    const unsupported = withImports([["p", sha(P3)]]);
    const top = withImports([["p", sha(unsupported)], ["other", sha(H)]]);
    assert.equal(outcome(selectPublications(u(sha(top)), table([top, unsupported, P3, H, P]), [bad])), 'unsupported at [["imports",0],["imports",0]]');
    // A nested structural fault: P is missing beneath the second import only.
    const H2 = u(hex(H).replace(PIN.P, sha(Q)));
    const nested = withImports([["p", sha(H)], ["other", sha(H2)]]);
    assert.equal(outcome(selectPublications(u(sha(nested)), table([nested, H, P, H2]), [bad])), 'invalid-program at [["imports",1],["imports",0]]');
  });

  test("an unsupported assertion precedes an unsupported program; the sites distinguish them", () => {
    const P3 = u(hex(P).replace("02697072657669657", "03697072657669657"));
    const log: string[] = [];
    const g3 = generation3(BODY.KP);
    assert.equal(outcome(selectPublications(u(sha(P3)), table([P3], log), [choice([], g3, sha(P3))])), "unsupported");
    assert.deepEqual(log, []);
    const kp3 = publish(K, P3);
    assert.equal(outcome(selectPublications(u(sha(P3)), table([P3], log), [choice([], kp3, sha(P3))])), "unsupported at []");
    assert.deepEqual(log, [sha(P3)]);
  });

  test("an unused import that fails validation, and an unrequested table entry that would throw", () => {
    // The unused second import of Branches names W, whose instruction fails.
    const withW = withImports([["p", sha(H)], ["other", PIN.W]]);
    assert.equal(sha(W), PIN.W);
    assert.equal(outcome(selectPublications(u(sha(withW)), table([withW, H, P, W]), [])), 'invalid-program at [["imports",1],["instructions",0]]');
    // A lookup that throws for a pin nobody requests is never asked.
    const never = (pin: Uint8Array) => {
      const k = hex(pin);
      if (k === PIN.Q) throw new Error("unrequested");
      return k === PIN.BR ? [BR] : k === PIN.H ? [H] : k === PIN.P ? [P] : [];
    };
    assert.equal(outcome(selectPublications(u(PIN.BR), never, FULL)), "ok");
  });

  test("a shared graph with 2^20 paths and only a few selections", () => {
    const levels: Uint8Array[] = [P];
    for (let k = 1; k <= 20; k += 1) {
      const child = sha(levels[k - 1]!);
      levels.push(withImports([["p", child], ["other", child]]));
    }
    const top = levels[20]!;
    const alternate = Array.from({ length: 20 }, (_, i) => BigInt(i & 1));
    const ones = Array.from({ length: 20 }, () => 1n);
    const m = new PublicationWork();
    const log: string[] = [];
    const r = selectPublications(u(sha(top)), table(levels, log), [choice(alternate, BODY.KP, PIN.P), choice(ones, BODY.DP, PIN.P)], m);
    assert.ok(r.ok);
    assert.equal(log.length, 21);
    assert.equal(m.pathSteps, 40);
    assert.equal(m.importEdges, 40);
    assert.equal(selectionBody(r.selection, 0), 20);
    assert.equal(selectionBody(r.selection, 1), 20);
    // One step past P is one missing edge.
    const m2 = new PublicationWork();
    assert.equal(outcome(selectPublications(u(sha(top)), table(levels), [choice([...ones, 0n], BODY.KP, PIN.P)], m2)), "invalid-binding at []");
    assert.equal(m2.pathSteps, 21);
    assert.equal(m2.destinationChecks, 0);
  });
});
