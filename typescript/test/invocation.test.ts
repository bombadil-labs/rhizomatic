// Slice 4.5 (docs/alg2/4-5-invocation-items.md), evidence 1 and 2: the invocation cases §§1–4 and
// §§6–8 of vectors/alg2/invocations.md. Every expected item is assembled by the hand encoder of
// ./invocation-fixture.ts from the stated fields, and its length and digest were checked against
// the published tables before the witness was written. Each positive item is decoded with and
// without its digest, inspected, and rebuilt from the inspected fields by an independent encoder.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { inspectValue } from "../src/value.ts";
import {
  callInstruction, callParent, decodeInvocation, identityArgument, identityArguments, identityBytes, identityDigest, identityKind,
  identityLength, invocationAt, invocationBatch, invocationCandidates, invocationComponent, invocationComponents, invocationLevel,
  invocationOutputs, invocationPin, invocationPublication, invocationPublications, invocationRestriction, invocationRestrictions,
  invocationSlots, InvocationWork, type InvocationIdentity,
} from "../src/invocation.ts";
import {
  A_DIGEST, A_PUBLISHED, A_SPEC, ar, B_DIGEST, B_PUBLISHED, B_REF, B_SPEC, bs, C_DIGEST, C_PUBLISHED, C_SPEC, callHex, clean,
  D_DIGEST, D_PUBLISHED, E_CHILD_DIGEST, E_DIGEST, E_PUBLISHED, E_RESTRICTION, E_SPEC, EIGHT, EIGHT_SPECS, gArg, hex, I_T,
  K_PUB, N_REF, oneChild, P_PARENT_PIN, P_PIN, pair, qBN, qO1, R_ARG, rebuild, rootHex, ROSTER_1, ROSTER_2, SEVEN, SEVEN_SPECS, sha,
  SIX, SIX_SPECS, tx, unhex, valuePairHex, withdrawalMember, WINDOW_PIN, type RootSpec,
} from "./invocation-fixture.ts";

type Domain = "root" | "call";
const decode = (domain: Domain, h: string | Uint8Array, expected?: string, meter?: InvocationWork) =>
  decodeInvocation(domain, typeof h === "string" ? unhex(h) : h, expected === undefined ? undefined : unhex(expected), meter);
const reason = (domain: Domain, h: string, expected?: string) => {
  const d = decode(domain, h, expected);
  return d.ok ? "decodes" : d.reason;
};
const identity = (domain: Domain, h: string, expected?: string): InvocationIdentity => {
  const d = decode(domain, h, expected);
  assert.ok(d.ok, `decodes: ${d.ok ? "" : d.reason}`);
  return d.identity;
};

/** Decode without and with the digest, then check bytes, length, digest and the independent rebuild. */
function positive(domain: Domain, h: string, octets: number, digest: string): InvocationIdentity {
  assert.equal(clean(h).length / 2, octets);
  assert.equal(sha(h), digest);
  const id = identity(domain, h);
  identity(domain, h, digest);
  assert.equal(identityKind(id), domain);
  assert.equal(identityLength(id), octets);
  assert.equal(hex(identityBytes(id)), clean(h));
  assert.equal(hex(identityDigest(id)), digest);
  assert.equal(rebuild(id), clean(h));
  return id;
}

const ordinals = (xs: bigint[]) => xs.map(String);

// ---------------------------------------------------------------------------------------------
// §1 and §2

describe("§1 one answer, three bound questions", () => {
  test("A, B and C are the published hex blocks, their digests and their fields", () => {
    assert.equal(rootHex(A_SPEC), clean(A_PUBLISHED));
    assert.equal(rootHex(B_SPEC), clean(B_PUBLISHED));
    assert.equal(rootHex(C_SPEC), clean(C_PUBLISHED));
    const a = positive("root", A_PUBLISHED, 100, A_DIGEST);
    const b = positive("root", B_PUBLISHED, 136, B_DIGEST);
    const c = positive("root", C_PUBLISHED, 137, C_DIGEST);
    // A and B use the same pin; only B selects K's publication at [].
    assert.equal(hex(invocationPin(a)), P_PIN);
    assert.equal(hex(invocationPin(b)), P_PIN);
    assert.equal(invocationPublications(a), 0);
    assert.deepEqual(invocationPublication(b, 0), { importPath: [], ref: unhex(K_PUB) });
    // C pins the parent and selects K's publication of P at import path [0].
    assert.equal(hex(invocationPin(c)), P_PARENT_PIN);
    assert.deepEqual(invocationPublication(c, 0), { importPath: [0n], ref: unhex(K_PUB) });
    for (const id of [a, b, c]) {
      assert.equal(identityArguments(id), 1);
      const { type, value } = inspectValue(identityArgument(id, 0));
      assert.deepEqual(type, { kind: "set", of: { kind: "record", fields: [["ok", { kind: "bool" }]] } });
      assert.deepEqual(value, [[["ok", { kind: "bool", value: false }]], [["ok", { kind: "bool", value: true }]]]);
      assert.deepEqual(invocationOutputs(id), [0n]);
      assert.deepEqual(invocationCandidates(id), []);
      assert.equal(invocationLevel(id), "answer");
      assert.equal(invocationAt(id), null);
      assert.equal(invocationBatch(id), false);
      assert.equal(invocationSlots(id), 0);
      assert.equal(invocationRestrictions(id), 0);
    }
  });

  test("D enters P from C: C's digest, instruction 0 and the same argument; D cannot stand in for B", () => {
    assert.equal(callHex(C_DIGEST, 0, [R_ARG]), clean(D_PUBLISHED));
    const d = positive("call", D_PUBLISHED, 80, D_DIGEST);
    assert.equal(hex(callParent(d)), C_DIGEST);
    assert.equal(callInstruction(d), 0n);
    assert.equal(valueHex(d, 0), R_ARG);
    // D is a call, not a root: the root reader refuses its domain, and its digest is not B's.
    assert.equal(reason("root", D_PUBLISHED), "invalid-encoding");
    assert.notEqual(D_DIGEST, B_DIGEST);
  });

  test("Inputs in the reverse order name the same relation, but only the canonical spelling is an item", () => {
    const reversed = rootHex({ ...A_SPEC, args: [pair(ar("0d", ar("0e", ar(ar(tx("ok"), "00")))), ar(ar("f5"), ar("f4")))] });
    assert.equal(reason("root", reversed), "invalid-invocation");
  });
});

describe("§2 pass one narrowed source", () => {
  test("E and its child: slots, the one restriction and the parent digest", () => {
    assert.equal(rootHex(E_SPEC), clean(E_PUBLISHED));
    const e = positive("root", E_PUBLISHED, 143, E_DIGEST);
    assert.equal(invocationLevel(e), "replay");
    assert.equal(invocationAt(e), 0n);
    assert.equal(invocationSlots(e), 1);
    assert.equal(invocationComponents(e, 0), 2);
    assert.deepEqual(invocationComponent(e, 0, 0), {
      name: "A", source: unhex("53"), boundary: unhex("01"), cutoffs: [], trust: { authority: unhex("54"), choice: unhex("07") },
    });
    assert.deepEqual(invocationComponent(e, 0, 1), {
      name: "B", source: unhex("52"), boundary: unhex("02"), cutoffs: [], trust: { authority: unhex("54"), choice: unhex("08") },
    });
    assert.deepEqual(invocationRestriction(e, 0), {
      callPath: [0n], slot: 0n, retained: [{ parent: 1n, name: "C", boundary: unhex("03"), cutoffs: [[1n, -1n, false]] }],
    });
    const child = callHex(E_DIGEST, 0, [R_ARG]);
    const c = positive("call", child, 80, E_CHILD_DIGEST);
    assert.equal(hex(callParent(c)), E_DIGEST);
  });

  test("the structural changes of the §2 table: a different item for each, all decode", () => {
    // Retain B unchanged as [[1]]; remove all restrictions; a new trust choice for B.
    const kept = rootHex({ ...E_SPEC, restrictions: [[[0], 0, [[1]]]] });
    const none = rootHex({ ...E_SPEC, restrictions: [] });
    const trust = rootHex({ ...E_SPEC, slots: [[E_SPEC.slots[0]![0]!, ["B", "52", "02", [], ["54", "0a"]]]] });
    const seen = new Set([sha(E_PUBLISHED)]);
    for (const h of [kept, none, trust]) {
      assert.equal(reason("root", h), "decodes");
      assert.ok(!seen.has(sha(h)));
      seen.add(sha(h));
    }
    // Their children differ too: only the parent digest changes.
    const children = [kept, none, trust].map((h) => sha(callHex(sha(h), 0, [R_ARG])));
    assert.equal(new Set([...children, E_CHILD_DIGEST]).size, 4);
    // A restriction keeping [[0]] decodes standalone; omitting it is a reconstruction rule.
    assert.equal(reason("root", rootHex({ ...E_SPEC, restrictions: [[[0], 0, [[0]]]] })), "decodes");
    // The grandchild restriction path [0,0] decodes; whether component 1 exists there is deferred.
    assert.equal(reason("root", rootHex({ ...E_SPEC, restrictions: [E_RESTRICTION, [[0, 0], 0, [[1]]]] })), "decodes");
  });
});

/** Argument i of a call identity, re-encoded by hand from its inspected Value. */
function valueHex(id: InvocationIdentity, i: number): string {
  return valuePairHex(identityArgument(id, i));
}

/** The hex of each argument pair of a call item, located by the published layout. */
function argumentSpans(h: string): string[] {
  // A call: 86, domain (16), 02, profile (10), parent (34), instruction, arguments.
  const b = unhex(h);
  let at = 1 + 16 + 1 + 10 + 34;
  at += intLength(b, at);
  const n = b[at]! & 0x1f;
  at += 1;
  const out: string[] = [];
  for (let i = 0; i < n; i += 1) {
    const end = skip(b, at);
    out.push(hex(b.subarray(at, end)));
    at = end;
  }
  return out;
}
function intLength(b: Uint8Array, at: number): number {
  const info = b[at]! & 0x1f;
  if (b[at]! >> 5 === 6) return 1 + skip(b, at + 1) - (at + 1);
  return 1 + (info < 24 ? 0 : 1 << (info - 24));
}
function skip(b: Uint8Array, at: number): number {
  const major = b[at]! >> 5;
  const info = b[at]! & 0x1f;
  let p = at + 1;
  let arg = info;
  if (info >= 24) {
    const w = 1 << (info - 24);
    arg = 0;
    for (let i = 0; i < w; i += 1) arg = arg * 256 + b[p++]!;
  }
  if (major === 2 || major === 3) return p + arg;
  if (major === 4) {
    for (let i = 0; i < arg; i += 1) p = skip(b, p);
    return p;
  }
  if (major === 6) return skip(b, p);
  return p;
}

// ---------------------------------------------------------------------------------------------
// §3 When a child identity exists

describe("§3 call items", () => {
  const X = "78".repeat(32);
  const PARENT = "11".repeat(32);
  const keys = pair(I_T, ar(ar(bs(X))));
  const empty = pair(I_T, "80");
  test("a covered miss and a returned body give different child items; Echo's ignored argument still counts", () => {
    const miss = identity("call", callHex(PARENT, 2, [keys, empty]));
    const body = identity("call", callHex(PARENT, 2, [keys, keys]));
    assert.notEqual(hex(identityDigest(miss)), hex(identityDigest(body)));
    // The empty relation keeps its whole type.
    assert.deepEqual(inspectValue(identityArgument(miss, 1)), { type: { kind: "set", of: { kind: "record", fields: [["ref", { kind: "ref" }]] } }, value: [] });
    assert.equal(rebuild(miss), clean(callHex(PARENT, 2, [keys, empty])));
  });

  test("two calls with equal arguments at instructions 2 and 7 are distinct items; neither shape says which entered", () => {
    const at2 = identity("call", callHex(PARENT, 2, [keys, keys]));
    const at7 = identity("call", callHex(PARENT, 7, [keys, keys]));
    assert.notEqual(hex(identityDigest(at2)), hex(identityDigest(at7)));
    assert.equal(callInstruction(at2), 2n);
    assert.equal(callInstruction(at7), 7n);
    // Calling the parent from two sites distinguishes descendants through the parent digest.
    const other = identity("call", callHex("22".repeat(32), 2, [keys, keys]));
    assert.notEqual(hex(identityDigest(at2)), hex(identityDigest(other)));
    // An item carries no flag of entry or verification: only these fields exist.
    assert.deepEqual(Object.keys(at2), []);
    assert.equal(Object.isFrozen(at2), true);
  });
});

// ---------------------------------------------------------------------------------------------
// §4 Decoding and checking

describe("§4 every standalone row", () => {
  const A = clean(A_PUBLISHED);
  const B = clean(B_PUBLISHED);
  const D = clean(D_PUBLISHED);
  const E = clean(E_PUBLISHED);
  const restrictE = (retained: RootSpec["restrictions"][number][2]) => rootHex({ ...E_SPEC, restrictions: [[[0], 0, retained]] });
  const rows: [string, Domain, string, string][] = [
    ["Append a raw f6 after A", "root", `${A}f6`, "invalid-encoding"],
    ["Decode D as a root", "root", D, "invalid-encoding"],
    // Generation 3 with one octet fewer: the array still declares 13 items.
    ["Change generation to 3 in A and remove the final raw 80", "root", A.replace(/^(8d757268697a6f6d617469632e696e766f636174696f6e)02/, "$103").slice(0, -2), "invalid-encoding"],
    ["Change generation to 3 in A and set outputs to []", "root", rootHex({ ...A_SPEC, outputs: [] }).replace(/^(8d757268697a6f6d617469632e696e766f636174696f6e)02/, "$103"), "unsupported"],
    ["Reverse the two encoded rows of r in B", "root", rootHex({ ...B_SPEC, args: [pair(ar("0d", ar("0e", ar(ar(tx("ok"), "00")))), ar(ar("f5"), ar("f4")))] }), "invalid-invocation"],
    ["Repeat B's publication entry", "root", rootHex({ ...B_SPEC, publications: [[[], K_PUB], [[], K_PUB]] }), "invalid-invocation"],
    ["Set candidates to [0] in A", "root", rootHex({ ...A_SPEC, candidates: [0] }), "invalid-invocation"],
    ["Replace the integer time in E by false", "root", E.replace("667265706c617900f4", "667265706c6179f4f4"), "invalid-invocation"],
    ["Set the restriction path in E to []", "root", rootHex({ ...E_SPEC, restrictions: [[[], 0, E_RESTRICTION[2]]] }), "invalid-invocation"],
    ["Use retained [[1],[0]] in E", "root", restrictE([[1], [0]]), "invalid-invocation"],
    ["In E use retained [[0,C,03,[]],[1,C,03,[]]]", "root", restrictE([[0, "C", "03", []], [1, "C", "03", []]]), "invalid-invocation"],
    ["In E use retained [[0],[1,A,03,[]]]: cannot verify, the resulting slot repeats A", "root", restrictE([[0], [1, "A", "03", []]]), "decodes"],
    ["Set instruction to -1 in D", "call", callHex(C_DIGEST, -1, [R_ARG]), "invalid-invocation"],
    ["Use [] for arguments in A: cannot verify against P", "root", rootHex({ ...A_SPEC, args: [] }), "decodes"],
    ["Use retained [[0],[1]] in E: an unchanged binding must be omitted", "root", restrictE([[0], [1]]), "decodes"],
    ["Use instruction 1 in D: cannot verify against C", "call", callHex(C_DIGEST, 1, [R_ARG]), "decodes"],
    ["Replace the publication path in C with []: cannot verify K's publication against the parent pin", "root", rootHex({ ...C_SPEC, publications: [[[], K_PUB]] }), "decodes"],
  ];
  for (const [name, domain, h, want] of rows) {
    test(name, () => {
      assert.equal(reason(domain, h), want);
    });
  }
  test("Supply A's digest when checking B: address-mismatch, after B decodes", () => {
    assert.equal(reason("root", B, A_DIGEST), "address-mismatch");
    assert.equal(reason("root", B, B_DIGEST), "decodes");
  });
  test("the generation-3 rows are exactly the stated edits", () => {
    // The raw octet 02 after the domain is the generation; the structural edit sets outputs to 80.
    assert.equal(A.slice(0, 48), "8d757268697a6f6d617469632e696e766f636174696f6e02");
    assert.ok(A.endsWith("80"));
  });
});

// ---------------------------------------------------------------------------------------------
// §6 Which lab question survived the withdrawal?

describe("§6 One and Two", () => {
  const items = Object.fromEntries(Object.entries(SIX_SPECS).map(([k, s]) => [k, rootHex(s)])) as Record<keyof typeof SIX_SPECS, string>;
  const children = {
    oneChild: oneChild(SIX.one.digest),
    twoChild: oneChild(SIX.two.digest),
    directChild: oneChild(SIX.direct.digest),
    edition2Child: oneChild(SIX.edition2.digest, gArg(ROSTER_2, "02")),
  };

  test("every row of the table, decoded, inspected and rebuilt", () => {
    for (const [k, h] of Object.entries(items)) positive("root", h, SIX[k as keyof typeof SIX].octets, SIX[k as keyof typeof SIX].digest);
    for (const [k, h] of Object.entries(children)) {
      const c = positive("call", h, SIX[k as keyof typeof SIX].octets, SIX[k as keyof typeof SIX].digest);
      assert.equal(callInstruction(c), 1n);
    }
  });

  test("One's item equals member 53 of the committed withdrawal file", () => {
    const member = withdrawalMember(53);
    assert.equal(hex(member), clean(items.one));
    const id = identity("root", hex(member), SIX.one.digest);
    assert.equal(rebuild(id), clean(items.one));
  });

  test("One's fields: publication at [], three arguments, the four slots and no restrictions", () => {
    const one = identity("root", items.one);
    assert.deepEqual(invocationPublication(one, 0).importPath, []);
    assert.equal(invocationPublications(one), 1);
    assert.equal(identityArguments(one), 3);
    assert.deepEqual(inspectValue(identityArgument(one, 0)).type, { kind: "ref" });
    assert.deepEqual(inspectValue(identityArgument(one, 1)).type, { kind: "ref" });
    assert.equal(inspectValue(identityArgument(one, 2)).type.kind, "record");
    assert.deepEqual(invocationOutputs(one), [0n]);
    assert.deepEqual(invocationCandidates(one), [1n]);
    assert.equal(invocationLevel(one), "replay");
    const names = Array.from({ length: invocationSlots(one) }, (_, s) =>
      Array.from({ length: invocationComponents(one, s) }, (_, j) => invocationComponent(one, s, j).name).join(""));
    assert.deepEqual(names, ["R", "E", "M", "MA"]);
    assert.equal(invocationRestrictions(one), 0);
  });

  test("Question 1: One and Two at Start differ in their policy calls only by the parent digest", () => {
    const one = identity("call", children.oneChild);
    const two = identity("call", children.twoChild);
    const direct = identity("call", children.directChild);
    // Same instruction, same argument bytes: q of type I with the O1 row, then the complete g.
    assert.equal(callInstruction(one), callInstruction(two));
    assert.deepEqual(argumentSpans(children.oneChild), argumentSpans(children.twoChild));
    assert.deepEqual(argumentSpans(children.oneChild), [clean(qO1), clean(gArg(ROSTER_1, "01"))]);
    // Only the parent digest changes, and removing the publication alone gives a third one.
    const parents = [one, two, direct].map((c) => hex(callParent(c)));
    assert.deepEqual(parents, [SIX.one.digest, SIX.two.digest, SIX.direct.digest]);
    assert.equal(new Set(parents).size, 3);
    // The parents differ in pin and publication: Two pins its own program with no publication.
    const roots = [items.one, items.two, items.direct].map((h) => identity("root", h));
    assert.deepEqual(roots.map((r) => hex(invocationPin(r))), [SIX_SPECS.one.pin, SIX_SPECS.two.pin, SIX_SPECS.one.pin]);
    assert.deepEqual(roots.map((r) => invocationPublications(r)), [1, 0, 0]);
  });

  test("Question 2: edition changes arguments; store revisions are not in the item at all", () => {
    const one = identity("call", children.oneChild);
    const e2 = identity("call", children.edition2Child);
    // Edition 02 changes the child's g, not just its parent digest.
    const [, g1] = argumentSpans(children.oneChild);
    const [q2, g2] = argumentSpans(children.edition2Child);
    assert.equal(q2, clean(qO1));
    assert.notEqual(g1, g2);
    const revision = (id: InvocationIdentity) => {
      const v = inspectValue(identityArgument(id, 1)).value as readonly (readonly [string, { address?: Uint8Array }])[];
      return hex(v[0]![1].address!);
    };
    assert.equal(revision(one), ROSTER_1);
    assert.equal(revision(e2), ROSTER_2);
    // A component is exactly [name, source, boundary, cutoffs, trust]: no revision travels. So
    // Start (M 01), Withdraw (M 02) and Restore (A 02) share One's root and child items.
    const root = identity("root", items.one);
    const m = invocationComponent(root, 2, 0);
    assert.deepEqual(Object.keys(m).sort(), ["boundary", "cutoffs", "name", "source", "trust"]);
    assert.equal(hex(withdrawalMember(53)), hex(identityBytes(root)));
  });

  test("an Answer request differs from Replay disclosed as Answer; designation survives at Answer", () => {
    const asked = identity("root", items.answerDesignating);
    assert.equal(invocationLevel(asked), "answer");
    assert.deepEqual(invocationCandidates(asked), [1n]);
    const bare = identity("root", items.answerBare);
    assert.deepEqual(invocationCandidates(bare), []);
    // Requesting Replay and disclosing only Answer leaves One's item as it was.
    assert.notEqual(SIX.answerDesignating.digest, SIX.one.digest);
    assert.equal(invocationLevel(identity("root", items.one)), "replay");
  });

  test("the two orderings of changes are different roots", () => {
    const am = identity("root", items.changesAM);
    assert.deepEqual([0, 1].map((j) => invocationComponent(am, 3, j).name), ["A", "M"]);
    assert.notEqual(SIX.changesAM.digest, SIX.one.digest);
  });
});

// ---------------------------------------------------------------------------------------------
// §7 Same count, different questions

describe("§7 Connect and Loose", () => {
  test("every row, decoded, inspected and rebuilt; both tool orders; trust alone changes the item", () => {
    for (const [k, s] of Object.entries(SEVEN_SPECS)) positive("root", rootHex(s), SEVEN[k as keyof typeof SEVEN].octets, SEVEN[k as keyof typeof SEVEN].digest);
    const connect = identity("root", rootHex(SEVEN_SPECS.connect));
    const se = identity("root", rootHex(SEVEN_SPECS.toolsSE));
    assert.deepEqual([0, 1].map((j) => invocationComponent(connect, 1, j).name), ["E", "S"]);
    assert.deepEqual([0, 1].map((j) => invocationComponent(se, 1, j).name), ["S", "E"]);
    assert.deepEqual(invocationComponent(connect, 1, 1).source, new Uint8Array(Buffer.from("tools/S")));
    const trust = identity("root", rootHex(SEVEN_SPECS.trustS));
    // Every request coordinate of S is unchanged; only the trust choice differs.
    const s0 = invocationComponent(connect, 1, 1);
    const s1 = invocationComponent(trust, 1, 1);
    assert.deepEqual([s0.source, s0.boundary, s0.cutoffs], [s1.source, s1.boundary, s1.cutoffs]);
    assert.deepEqual([hex(s0.trust.choice), hex(s1.trust.choice)], ["01", "02"]);
    // Connect and Loose differ only in their pins.
    const loose = identity("root", rootHex(SEVEN_SPECS.loose));
    assert.notEqual(hex(invocationPin(connect)), hex(invocationPin(loose)));
    assert.deepEqual(
      Array.from({ length: 3 }, (_, i) => inspectValue(identityArgument(loose, i)).type.kind),
      ["entity", "entity", "key"],
    );
  });
});

// ---------------------------------------------------------------------------------------------
// §8 Whose parent authorized D?

describe("§8 Window", () => {
  const window = rootHex(EIGHT_SPECS.window);
  const parent = callHex(EIGHT.window.digest, 2, [qBN]);
  const compare0 = callHex(EIGHT.parent.digest, 0, [qBN]);
  const compare1 = callHex(EIGHT.parent.digest, 1, [qBN]);

  test("every row, decoded, inspected and rebuilt", () => {
    positive("root", window, EIGHT.window.octets, EIGHT.window.digest);
    positive("call", parent, EIGHT.parent.octets, EIGHT.parent.digest);
    positive("call", compare0, EIGHT.compare0.octets, EIGHT.compare0.digest);
    positive("call", compare1, EIGHT.compare1.octets, EIGHT.compare1.digest);
    positive("root", rootHex(EIGHT_SPECS.original), EIGHT.original.octets, EIGHT.original.digest);
    positive("root", rootHex(EIGHT_SPECS.position1), EIGHT.position1.octets, EIGHT.position1.digest);
  });

  test("Window's three restrictions, both explicit D names and the retained positions 1, 1 and 0", () => {
    const w = identity("root", window);
    assert.equal(hex(invocationPin(w)), WINDOW_PIN);
    assert.equal(invocationRestrictions(w), 3);
    const rs = [0, 1, 2].map((i) => invocationRestriction(w, i));
    assert.deepEqual(rs.map((r) => ordinals(r.callPath)), [["2"], ["2"], ["2", "1"]]);
    assert.deepEqual(rs.map((r) => r.slot), [2n, 3n, 1n]);
    assert.deepEqual(rs.map((r) => r.retained.map((e) => e.parent)), [[1n], [1n], [0n]]);
    assert.deepEqual(rs[0]!.retained[0], { parent: 1n });
    assert.deepEqual(rs[1]!.retained[0], { parent: 1n, name: "D", boundary: unhex("03"), cutoffs: [] });
    assert.deepEqual(rs[2]!.retained[0], { parent: 0n, name: "D", boundary: unhex("03"), cutoffs: [] });
    // q: b then n.
    const q = inspectValue(identityArgument(w, 0)).value as readonly (readonly (readonly [string, { address: Uint8Array }])[])[];
    assert.deepEqual(q.map((row) => hex(row[0]![1].address)), [B_REF, N_REF]);
  });

  test("the three calls: Parent under Window, both Compares under Parent, one differing octet", () => {
    const p = identity("call", parent);
    const c0 = identity("call", compare0);
    const c1 = identity("call", compare1);
    assert.equal(hex(callParent(p)), EIGHT.window.digest);
    assert.equal(callInstruction(p), 2n);
    assert.deepEqual([c0, c1].map((c) => hex(callParent(c))), [EIGHT.parent.digest, EIGHT.parent.digest]);
    assert.deepEqual([c0, c1].map((c) => callInstruction(c)), [0n, 1n]);
    // All three take the same q as Window.
    for (const h of [parent, compare0, compare1]) assert.deepEqual(argumentSpans(h), [clean(qBN)]);
    const a = identityBytes(c0);
    const b = identityBytes(c1);
    const diffs = [...a.keys()].filter((i) => a[i] !== b[i]);
    // 86, the 15-octet domain with its head (16), 02, "preview.1" (10), the parent (34): offset 62.
    assert.deepEqual(diffs, [62]);
    assert.deepEqual([a[62], b[62]], [0x00, 0x01]);
  });

  test("Question 3: the alternative parent digest and the impossible position still decode", () => {
    // Window's digest in place of Parent's: a well-formed item that cannot document those calls.
    const wrong = identity("call", callHex(EIGHT.window.digest, 0, [qBN]));
    assert.equal(hex(callParent(wrong)), EIGHT.window.digest);
    assert.notEqual(hex(identityDigest(wrong)), EIGHT.compare0.digest);
    // Position 1 at [2,1]: Parent's maps has only position 0 after the first restriction, but that
    // needs Parent's mapped slots and the earlier restriction applied: reconstruction, not shape.
    const bad = identity("root", rootHex(EIGHT_SPECS.position1));
    assert.deepEqual(invocationRestriction(bad, 2), { callPath: [2n, 1n], slot: 1n, retained: [{ parent: 1n, name: "D", boundary: unhex("03"), cutoffs: [] }] });
    // Also with original alone: still decodes, all three restrictions kept.
    const both = rootHex({ ...EIGHT_SPECS.position1, outputs: [0] });
    assert.equal(invocationRestrictions(identity("root", both)), 3);
  });

  test("a narrowing equal to the parent's name, or the same name in two restrictions, is not refused here", () => {
    const sameAsParent = rootHex({ ...EIGHT_SPECS.window, restrictions: [[[2], 3, [[1, "M", "03", []]]]] });
    assert.equal(reason("root", sameAsParent), "decodes");
    const rootName = rootHex({ ...EIGHT_SPECS.window, restrictions: [[[2], 3, [[1, "R", "03", []]]]] });
    assert.equal(reason("root", rootName), "decodes");
  });

});
