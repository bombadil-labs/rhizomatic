// Hand fixtures for slice 4.19 (docs/alg2/4-19-replay-coverage.md): the signed coverage of listed
// entries under vectors/alg2/replay.md §§14–16. Every body, proof, evaluation, invocation and Replay
// here is assembled by the hand encoders of ./hand.ts, ./replay-fixture.ts and ./invocation-fixture.ts
// from the fields receipts §§5–6 and replay §§9, 11 and 14–16 state, or read from the committed
// withdrawal file, and checked against the published lengths and digests before any witness check.
// The recipient's rosters are written from those same choices, never from the evaluation, and every
// expected decision is derived in the test beside it from 06 §4, 04 §4 and the brief.

import assert from "node:assert/strict";
import { isReplayQuestion, type ReplayQuestion } from "../src/question.ts";
import { encodeRequest, type Request } from "../src/request.ts";
import { checkListedFor, ListedWork, LISTED_LIMITS, type ListedLimits, type ListedResult } from "../src/internal/listed.ts";
import {
  authenticationBody, authenticationOccurrence, authenticationOccurrences, bodyAuthentication, bodyOccurrence, checkListedCoverage, listedAuthentications,
  listedBodies, listedBody, listedEntries, listedEntry, listedIssuer, listedOccurrence, listedQuestion, type ListedCoverage,
} from "../src/listed.ts";
import { questionEvaluation } from "../src/question.ts";
import { evaluationAuthentication, evaluationAuthentications } from "../src/replay.ts";
import type { RosterEntry } from "../src/coverage.ts";
import {
  ar, author, bs, clean, COVERAGE, hd, hex, J, K, OBSERVATION, observation, receipt, SEED_J, SEED_K, sha, signBy, ownerOf, tx, unhex, wrap,
} from "./hand.ts";
import { fileMembers, handoffFile, labFile, replayHex, WITHDRAW, withdrawalContext } from "./replay-fixture.ts";
import { arrayItems, valueOf } from "./retain-fixture.ts";
import { ask, itemsOf, type Claim, type Recipient } from "./question-fixture.ts";
import { choiceOf, selectionOf } from "./root-fixture.ts";
import { JONE, PIN, POLICY, ONE as ONE_BYTES, TWO as TWO_BYTES } from "./publication-fixture.ts";
import { ONE_PUB } from "./invocation-fixture.ts";
import { bindOf, labOf, tableOf as labTableOf } from "./handoff-fixture.ts";
import { BUDGET, G, REPORT } from "./threshold-fixture.ts";
import { value } from "./restrictions-helpers.ts";
import type { Call } from "./policy-fixture.ts";

export { ar, bs, clean, hex, J, K, sha, unhex };

export const sized = (h: string): [number, string] => [unhex(h).length, sha(h)];
/** The other key's valid signature on a body: a co-signature, never its author's proof. */
export const cosign = (body: Uint8Array) => unhex(signBy(ownerOf(body) === K ? SEED_J : SEED_K, body));

// ---------------------------------------------------------------------------------------------
// The withdrawal file and One at Withdraw

export const FILE = fileMembers(handoffFile("withdrawal.cbor")).map((x) => x.member);
export const fileHex = (i: number) => hex(FILE[i]!);
/** The file position of each member by its SHA-256, for §16's position octets. */
export const FILE_POSITION = new Map(FILE.map((m, i) => [sha(m), i] as const));
export const member = (k: keyof typeof WITHDRAW) => fileHex(WITHDRAW[k].member);

/** A's incoming negates question at n at Withdraw (handoff question 17) and its empty response. */
const WITHDRAW_LAB = labOf("withdraw");
export const Q4 = clean(WITHDRAW_LAB.questions.get(17)!.q);
export const NEG_EMPTY = clean(WITHDRAW_LAB.questions.get(17)!.resp);
export const D = sha(NEG_EMPTY);
export const ZERO32 = "00".repeat(32);

// ---------------------------------------------------------------------------------------------
// Receipts §§5–6 at Q4

const recBy = (by: string, qual: string, answer: string | null) => wrap(by, COVERAGE, receipt(Q4, qual, answer));
const obsBy = (by: string, issuer: string, token: string, members: Uint8Array[]) => wrap(by, OBSERVATION, observation(Q4, issuer, token, members.map(sha)));
export const Z = recBy(K, "01", D);
export const W = recBy(K, "01", null);
export const ZJ = recBy(J, "01", D);
export const WJ = recBy(J, "01", null);
export const QJ = recBy(J, "02", D);
export const DJ = recBy(J, "01", ZERO32);
export const P = obsBy(J, K, "01", [Z]);
export const T = obsBy(J, K, "02", [W]);
export const S2 = obsBy(J, K, "03", []);
export const BOTH = obsBy(J, K, "04", [W, Z]);
export const SELF = obsBy(K, K, "05", [Z]);
export const SJ = obsBy(K, J, "11", []);
export const PJ = obsBy(K, J, "12", [ZJ]);
export const TJ = obsBy(K, J, "13", [WJ]);
export const UJ = obsBy(K, J, "14", [QJ]);
export const VJ = obsBy(K, J, "15", [DJ]);
/** The two sides of §14, in its enumeration order, each with the receipts it lists. */
export const K_CHOICES = [["P", P, [Z]], ["T", T, [W]], ["S2", S2, []], ["Both", BOTH, [W, Z]], ["Self", SELF, [Z]]] as const;
export const J_CHOICES = [["SJ", SJ, []], ["PJ", PJ, [ZJ]], ["TJ", TJ, [WJ]], ["UJ", UJ, [QJ]], ["VJ", VJ, [DJ]]] as const;
/** The published Refs of receipts §§5–6, for the transcription check. */
export const PUBLISHED_REFS: Record<string, string> = {
  Z: "f6b38162f16131bab3d44b5cf77a2a2805e5070e434cb47e1f493dc67aaba96f",
  P: "af3f0549e28d73d1d8e59f0837a2f53e964de880fcafce18e3269b3f1be5ced5",
  W: "c4663110a9d8172796456701b11d3ec69b28cbff1435b7c17fb7f96eb8b2e78f",
  T: "1569668c3e05e58e733850ab1ac03835991a0ae56ffad43e08c8e668f9a09f6d",
  S2: "30fc3e350e000f7fd2ed03feb409477dd440463df197d4bfe2f778a212739ae8",
  Both: "7570c7691d6ccf863e32c594701aca5e5351d11d8445dab98c354f53f005251c",
  Self: "d2d5509a3f08cad9def7c01a978e05fdd846919aa4331a3e93dbabdd6dda36f9",
  ZJ: "aee88d0b732186cde245ebf42e209728b09322a8f5dca66d9b3196b734eeaa7e",
  WJ: "c052df11a2be267bf9b48234afc1ca551e9229c86b7150d10e93b0fd9cd2cae7",
  QJ: "d1a07270efd291b8a6238508a908d344c9f6e66672dbb9e3c86d83226eb54b74",
  DJ: "38373bac57f5c593fbb2d308e1cefb6ad0efbefec27b8395646189addf0441bb",
  SJ: "ed82b9b76d454eba08db087026baca9793bd903fcf1fcd55a3291b1213d060aa",
  PJ: "abcf4b41b2908a41b562ebbf49f6429b47cd59360bfb7d6a93c37bc87ec40e16",
  TJ: "c73f294804b93d1490ad5d7a7415cbd43d898aae6b0bc66d3385144816bebea2",
  UJ: "f5f879384b8b5051cddc99c1ae88430e0aee8173f2601a9f29a3ad7952e77230",
  VJ: "de28cc27b7e902b8eb64e3335d276633aa068d9e7ccdace653b258fb413921cf",
};
export const BODIES: Record<string, Uint8Array> = { Z, P, W, T, S2, Both: BOTH, Self: SELF, ZJ, WJ, QJ, DJ, SJ, PJ, TJ, UJ, VJ };
/** Receipts §6's second author proof of Z: the first five fields of Z's proof with another signature. */
export const Z2 = (() => {
  const h = hex(author(Z));
  const sig = "75d4482b07d0e57f3e3aa2727a8e1be995ab0947b0f6033a55d566316db1e876" + "1ef994856e4648a75f7b36971172c69aa320039257bad3d8ea8de3f8db39c60f";
  const out = h.slice(0, h.length - 128) + sig;
  assert.equal(sha(out), "7818b5607623a329bbabbea5a1c53f67bad74aeb2ba5a762a9661c4ebb19a848");
  return unhex(out);
})();

// ---------------------------------------------------------------------------------------------
// The changed invocation of §14: A's trust (T,01) becomes (T,02)

const A_COMPONENT = (choice: string) => ar(tx("A"), bs("41"), bs("01"), "80", ar(bs("54"), bs(choice)));
export const CHANGED_ROOT = (() => {
  const original = member("invocation");
  const from = clean(A_COMPONENT("01"));
  const at = original.indexOf(from);
  assert.ok(at >= 0 && at % 2 === 0 && original.indexOf(from, at + 1) < 0, "A's component occurs once");
  const out = original.slice(0, at) + clean(A_COMPONENT("02")) + original.slice(at + from.length);
  assert.deepEqual(sized(out), [461, "02f69d02f146f4c7e721ae0f3a17edf62863cefb159b2a83bfbeeb8c0b96a18d"]);
  return out;
})();

// ---------------------------------------------------------------------------------------------
// Evaluations around One at Withdraw

export const EVALUATION_ITEMS = arrayItems(member("evaluation"));
export const ORIGINAL_REQUESTS = arrayItems(EVALUATION_ITEMS[6]!);
export const ORIGINAL_PROOFS = arrayItems(EVALUATION_ITEMS[7]!).map((b) => b.slice(4)); // each a 58a7 Bstr
/** [issuer, observer, observation Ref] hex triples, in issuer order. */
export type Triple = readonly [string, string, string];
const authorities = (ts: readonly Triple[]) => hd(4, ts.length) + ts.map(([i, o, r]) => ar(bs(i), bs(o), bs(r))).join("");
/** A request entry with its authorities and strict flag replaced. */
export const withAuthorities = (request: string, ts: readonly Triple[], strict?: boolean) => {
  const [name, index, key, s] = arrayItems(request);
  return ar(name!, index!, key!, strict === undefined ? s! : strict ? "f5" : "f4", authorities(ts));
};
const sortHex = (xs: readonly string[]) => [...xs].sort((a, b) => Buffer.compare(unhex(a), unhex(b)));
/** An evaluation of One at Withdraw: invocation address, the four revisions and context kept, these requests and proofs. */
export const evaluationWith = (invocation: string, requests: readonly string[], proofs: readonly string[]) => {
  const ps = sortHex(proofs);
  return ar(...EVALUATION_ITEMS.slice(0, 3), bs(invocation), EVALUATION_ITEMS[4]!, EVALUATION_ITEMS[5]!,
    hd(4, requests.length) + requests.map(clean).join(""), hd(4, ps.length) + ps.map(bs).join(""));
};
export const claimWith = (evaluation: string, invocation = CHANGED_ROOT): Claim =>
  ({ replay: replayHex(sha(evaluation), WITHDRAW.basis.digest), evaluation, basis: member("basis"), invocation });

/** The triples of one §14 claim: J pinned to K's observation of J, K to its own observer's. */
export const triplesOf = (k: (typeof K_CHOICES)[number], j: (typeof J_CHOICES)[number]): Triple[] =>
  [[J, K, sha(j[1])], [K, k[0] === "Self" ? K : J, sha(k[1])]];
/** Exactly the proofs of both named observations and every listed receipt. */
export const proofsOf = (k: (typeof K_CHOICES)[number], j: (typeof J_CHOICES)[number]) =>
  [k[1], ...k[2], j[1], ...j[2]].map((b) => hex(author(b)));

// ---------------------------------------------------------------------------------------------
// The recipient: One at Withdraw with A's trust as chosen

const PUBLICATION_PROOF = hex(handoffFile("publication-proof.cbor"));
const ONE_CONTEXT = withdrawalContext(PUBLICATION_PROOF);
const ONE_SELECTION = () => selectionOf(hex(ONE_BYTES), [hex(POLICY)], [choiceOf([], JONE, PIN.ONE, ONE_PUB)]);
/** One's recipient at Withdraw; A's trust choice as given (table R, E, M, A). */
export const oneRecipient = (aChoice = "02"): Recipient => ({
  selection: ONE_SELECTION,
  args: () => [["report", value(REPORT)], ["budget", value(BUDGET)], ["g", value(G[1])]],
  answers: ["verdicts"], candidates: ["support"],
  table: (log) => labTableOf(WITHDRAW_LAB, log as Call[]).map((c, i) => (i === 3 ? { ...c, trust: { authority: unhex("54"), choice: unhex(aChoice) } } : c)),
  assignments: bindOf(),
  context: () => valueOf(ONE_CONTEXT),
});
const TWO_TERMS = "terms declares these three fields. At Time(0) reader T directly accepted the experiment report use in g, J as its roster issuer and exactly the edition in roster under rosterProof. Reader T chose O1 as the report, E by Ref as its budget and J as mapper. Reader T chose Two directly. roster is the roster body. rosterProof is the selected author proof.";
/** Two's context of replay §11 by hand: three Bytes fields in name order. */
export const TWO_CONTEXT = ar(
  ar("0e", ar(ar(tx("roster"), "03"), ar(tx("rosterProof"), "03"), ar(tx("terms"), "03"))),
  ar(
    ar(tx("application/cbor"), bs(hex(labFile("roster-1.cbor")))),
    ar(tx("application/cbor"), bs(hex(labFile("proof-1.cbor")))),
    ar(tx("text/plain"), bs(Buffer.from(TWO_TERMS, "ascii").toString("hex"))),
  ),
);
/** Two's own recipient at Withdraw: Two chosen directly, its own premises, the original trust. */
export const twoRecipient = (): Recipient => ({
  ...oneRecipient("01"), selection: () => selectionOf(hex(TWO_BYTES), [hex(POLICY)]), context: () => valueOf(TWO_CONTEXT),
});
/** A 4.18 match of a claim under One's recipient. */
export function matchOf(claim: Claim, recipient: Recipient = oneRecipient()): ReplayQuestion {
  const a = ask(itemsOf(claim), recipient);
  assert.ok(a.r.ok, "the bound question matches");
  assert.ok(isReplayQuestion(a.r.description));
  return a.r.description;
}

/** The stipulated handoff pin of each of the 21 q at Withdraw: K observed by J under the file's observation. */
export const WITHDRAW_PINS = new Map([...WITHDRAW_LAB.evidence].map(([k, ev]) => [clean(WITHDRAW_LAB.questions.get(k)!.q), sha(ev.o)] as const));

// ---------------------------------------------------------------------------------------------
// Callbacks and one check

export const pin = (issuer: string, observer: string, observation: string): RosterEntry =>
  ({ issuer: unhex(issuer), pin: { observer: unhex(observer), observation: unhex(observation) } });
export const qHexOf = (q: Request) => hex(encodeRequest(q));

/** A log of every callback, by kind and argument. */
export type Logged = readonly ["roster", number, string] | readonly ["resolve", string];
export interface Holdings {
  /** By Ref hex: the candidate bodies, or null for absence. Unlisted Refs fail the test. */
  readonly get: (ref: string) => readonly Uint8Array[] | null;
}
/** A local collection holding exactly these bodies, each once. */
export const holding = (bodies: readonly Uint8Array[]): Holdings => {
  const by = new Map(bodies.map((b) => [sha(b), b] as const));
  return { get: (ref) => (by.has(ref) ? [by.get(ref)!] : null) };
};

export interface Checked {
  readonly r: ListedResult;
  readonly log: Logged[];
  readonly meter: ListedWork;
}
/**
 * One check: the roster by (column, q hex) from `rosters`, the resolver from `held`. Every callback
 * is logged and checked to be a free call with exactly its arguments.
 */
export function check(d: ReplayQuestion, rosters: (column: number, q: string) => readonly RosterEntry[] | null, held: Holdings, o: {
  readonly meter?: ListedWork; readonly limits?: Partial<ListedLimits>;
} = {}): Checked {
  const log: Logged[] = [];
  const meter = o.meter ?? new ListedWork();
  const roster = function (this: unknown, ...args: unknown[]) {
    assert.equal(this, undefined, "a free call");
    assert.equal(args.length, 2);
    const [column, q] = args as [number, Request];
    const qh = qHexOf(q);
    log.push(["roster", column, qh]);
    return rosters(column, qh);
  };
  const resolve = function (this: unknown, ...args: unknown[]) {
    assert.equal(this, undefined, "a free call");
    assert.equal(args.length, 1);
    const ref = args[0] as Uint8Array;
    assert.ok(ref instanceof Uint8Array && ref.length === 32);
    const k = hex(ref);
    log.push(["resolve", k]);
    return held.get(k);
  };
  const r = o.limits === undefined
    ? checkListedCoverage(d, roster as never, resolve as never, meter)
    : checkListedFor(d, roster, resolve, meter, { ...LISTED_LIMITS, ...o.limits });
  return { r, log, meter };
}
export { ListedWork, LISTED_LIMITS };

// ---------------------------------------------------------------------------------------------
// Tracing a description both ways against a hand expectation


/** One issuer as the hand expects it: Keys, the pinned observation's Ref and its receipt's, or null for silence. */
export interface IssuerExpectation {
  readonly issuer: string;
  readonly observer: string;
  readonly observation: string;
  readonly receipt: string | null;
}
export interface EntryExpectation {
  readonly disposition: "complete" | "unavailable";
  readonly qualification: number;
  readonly digest: string | null;
  readonly issuers: readonly IssuerExpectation[];
}
/** The Ref inside a 167-octet proof (03 §1: the second Bstr of 32). */
export const proofRef = (proof: string) => clean(proof).slice(69 * 2, 101 * 2);
export const proofSigner = (proof: string) => clean(proof).slice(35 * 2, 67 * 2);

/**
 * Every link of a passing description against the hand expectation: each entry and issuer, each
 * body's Ref, bytes and author, every authentication's body by the Ref inside the proof, and both
 * occurrence lists, computed here from the expectation alone. `bodies` maps Ref hex to body bytes.
 * Returns the authentication positions behind each body Ref.
 */
export function trace(desc: ListedCoverage, d: ReplayQuestion, entries: readonly EntryExpectation[], bodies: ReadonlyMap<string, Uint8Array>) {
  assert.equal(listedQuestion(desc), d);
  const ev = questionEvaluation(d);
  assert.equal(listedEntries(desc), entries.length);
  // The expected occurrences of each Ref, in entry then issuer order.
  const occ = new Map<string, [number, number, string][]>();
  const add = (ref: string, x: [number, number, string]) => { if (!occ.has(ref)) occ.set(ref, []); occ.get(ref)!.push(x); };
  entries.forEach((e, p) => e.issuers.forEach((x, i) => {
    add(x.observation, [p, i, "observation"]);
    if (x.receipt !== null) add(x.receipt, [p, i, "receipt"]);
  }));
  const authors = new Map<string, string>();
  entries.forEach((e) => e.issuers.forEach((x) => { authors.set(x.observation, x.observer); if (x.receipt !== null) authors.set(x.receipt, x.issuer); }));
  const n = evaluationAuthentications(ev);
  const proofsByRef = new Map<string, number[]>();
  for (let a = 0; a < n; a += 1) {
    const r = proofRef(hex(evaluationAuthentication(ev, a).proof));
    if (!proofsByRef.has(r)) proofsByRef.set(r, []);
    proofsByRef.get(r)!.push(a);
  }
  assert.equal(listedBodies(desc), occ.size, "one body per distinct reached Ref");
  assert.equal(listedAuthentications(desc), n);
  const bodyOfRef = new Map<string, number>();
  for (let b = 0; b < listedBodies(desc); b += 1) {
    const body = listedBody(desc, b);
    const ref = hex(body.ref);
    assert.equal(sha(body.bytes), ref);
    assert.equal(hex(body.bytes), hex(bodies.get(ref)!), "the exact accepted bytes");
    assert.equal(hex(body.author), authors.get(ref), "the claimed author");
    bodyOfRef.set(ref, b);
    const want = occ.get(ref)!;
    assert.equal(body.occurrences, want.length);
    for (let k = 0; k < want.length; k += 1) {
      const o = bodyOccurrence(desc, b, k);
      assert.deepEqual([o.entry, o.issuer, o.role], want[k]);
    }
    const auths = proofsByRef.get(ref) ?? [];
    assert.equal(body.authentications, auths.length);
    assert.ok(auths.length >= 1, "every reached body has a recorded proof");
    for (let k = 0; k < auths.length; k += 1) assert.equal(bodyAuthentication(desc, b, k), auths[k]);
  }
  entries.forEach((e, p) => {
    const got = listedEntry(desc, p);
    assert.deepEqual([got.disposition, got.qualification, got.digest === null ? null : hex(got.digest), got.issuers],
      [e.disposition, e.qualification, e.digest, e.issuers.length], `entry ${p}`);
    e.issuers.forEach((x, i) => {
      const g = listedIssuer(desc, p, i);
      assert.deepEqual([hex(g.issuer), hex(g.observer)], [x.issuer, x.observer]);
      assert.equal(g.observation, bodyOfRef.get(x.observation));
      assert.equal(listedOccurrence(desc, p, i, "observation"), g.observation);
      if (x.receipt === null) {
        assert.equal(g.receipt, null);
        assert.throws(() => listedOccurrence(desc, p, i, "receipt"), RangeError);
      } else {
        assert.equal(g.receipt, bodyOfRef.get(x.receipt));
        assert.equal(listedOccurrence(desc, p, i, "receipt"), g.receipt);
      }
    });
  });
  // From each authentication: its body, then every occurrence it supports.
  for (let a = 0; a < n; a += 1) {
    const ref = proofRef(hex(evaluationAuthentication(ev, a).proof));
    assert.equal(authenticationBody(desc, a), bodyOfRef.get(ref), `authentication ${a}`);
    const want = occ.get(ref)!;
    assert.equal(authenticationOccurrences(desc, a), want.length);
    for (let k = 0; k < want.length; k += 1) {
      const o = authenticationOccurrence(desc, a, k);
      assert.deepEqual([o.entry, o.issuer, o.role], want[k]);
    }
  }
  return proofsByRef;
}
