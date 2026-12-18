// Hand-built publications for slice 4.6 (docs/alg2/4-6-publications.md) under
// spec/alg2/11-program-bytes.md §5 and 13-invocations.md §§1 and 4. Every body and program here
// is assembled by the hand encoder of ./hand.ts from the fields that vectors/alg2/invocations.md
// §§11–13 and program-bytes.md state, never from the witness. The expected lengths, Refs, pins and
// digests are the published table values; a separate Python encoder reproduced them before any
// witness call (see the PR body).

import { readFileSync } from "node:fs";
import { ar, bodyHex, bs, CBOR, clean, file, hex, J, K, rec, sha, tg, tx, unhex, VECTORS, type Ptr } from "./hand.ts";

export { ar, bs, hex, int, J, K, sha, tg, tx, unhex } from "./hand.ts";

const markdown = readFileSync(new URL("program-bytes.md", VECTORS), "utf8");
const block = (i: number) => unhex(markdown.split("```text")[i]!.split("```")[0]!);

// ---------------------------------------------------------------------------------------------
// Programs (program-bytes §§1–2, invocations §§11–12)

export const P = block(1);
export const Q = block(2);
/** The parent of P. */
export const H = block(3);
/** §3: K's publication of P, the committed hex. */
export const KP_PUBLISHED = block(5);
export const T = ar("0d", rec(["ok", "00"]));
export const IFACE = ar(ar(ar(tx("r"), tx("relation"), T)), "80", ar(ar(tx("keep"), T)));
const importsOf = (entries: (readonly [name: string, pin: string])[]) => ar(...entries.map(([n, p]) => ar(tx(n), bs(p), IFACE)));

/** Replace H's import list by the given entries, the same interface each time. */
export function withImports(entries: (readonly [name: string, pin: string])[]): Uint8Array {
  const h = hex(H);
  const old = clean(importsOf([["p", sha(P)]]));
  if (h.split(old).length !== 2) throw new Error("H holds its import list once");
  return unhex(h.replace(old, clean(importsOf(entries))));
}

export const BR = withImports([["p", sha(H)], ["other", sha(H)]]);
export const W = unhex(hex(P).replace(clean(tx("where")), clean(tx("WHERE"))));
export const S = P.subarray(0, P.length - 1);
export const E0 = new Uint8Array(0);
export const ONE = file("one.cbor");
export const TWO = file("two.cbor");
export const POLICY = new Uint8Array(readFileSync(new URL("lab/policy.cbor", VECTORS)));
export const JONE = file("publication.cbor");
export const JONE_PROOF = file("publication-proof.cbor");

export const PIN = {
  P: "f8c0de9410e071966b4d0fb0fd937bc92b032d2be8bf9e081eecc229082050cd",
  Q: "9c35d83042ac093f87eb57ff85ae652f237d29f673125041d646e4b6e544400e",
  H: "5432a29d711a223ad5b8909f4edbab9d2e93f10f686970f4b65f5cbe8ecf0ab4",
  BR: "9ea56d0d81fab2f8eb9819c503967c360538b27c3eb08c3aaa057f80e32d566f",
  W: "7ddbc64d035dc2244f4c3faf1d1bbf1370e542ae4cba9560edf2f2928963b179",
  S: "2be1ec29ad61e009aef7670d0e3872a867373ffe2c87e538c858e524750d3a93",
  ONE: "c60fb884bb5f2ec97133e89d4f7bf9b1b665a9c5c3ba3f491c05754b60e3cefa",
  TWO: "61af292106c2bd28f6a5911703acb7680fa35efbb6b389e7286beb4d2e42a5c8",
  POLICY: "97116c2bcbc7016808448dcfc632ed418e0fcf3a2c613a8acd96c4eac8dbab18",
} as const;
export const E0_PIN = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

// ---------------------------------------------------------------------------------------------
// Bodies (invocations §§11–12)

export const program = (x: Uint8Array): Ptr => ["rhizomatic.program", tg.bytes(CBOR, hex(x)), null];
/** A simple publication of X by an author: no times, one contextless designated pointer. */
export const publish = (author: string, x: Uint8Array) => unhex(bodyHex({ author, pointers: [program(x)] }));
export const DP_POINTERS: readonly Ptr[] = [["example", tg.bytes(CBOR, hex(Q)), null], program(P), ["topic", tg.entity("52"), "lab"]];
export const DP = unhex(bodyHex({ author: J, authored: -1n, lower: -2n, upper: 3n, pointers: DP_POINTERS }));

/** JTwo replaces the contents of the committed publication with Two. */
export const JTWO = (() => {
  const h = hex(JONE);
  const one = hex(ONE);
  if (h.split(one).length !== 2 || ONE.length !== TWO.length) throw new Error("JOne holds One once");
  return unhex(h.replace(one, hex(TWO)));
})();

export const BODY = {
  KP: publish(K, P), JP: publish(J, P), DP, KQ: publish(K, Q), KW: publish(K, W), KS: publish(K, S), KE0: publish(K, E0),
  JOne: JONE, JTwo: JTWO, KB: publish(K, BR), JH: publish(J, H),
} as const;
export type BodyName = keyof typeof BODY;

/** Octets and Ref of each body, from the tables of invocations §§11–12. */
export const TABLE: Readonly<Record<BodyName, readonly [number, string]>> = {
  KP: [223, "fa632fb79094fad8c6436d994048c21dca35f08f304bba58a346f046072e8681"],
  JP: [223, "0ef8e884a4aef958ace726b3b66b7d88faff7b140edebdedb3ee973cfd8cd3c2"],
  DP: [384, "54ae4fddd961ee3eb10b59841bcd73b36ba3b5295d21b10b6771d362edf371b6"],
  KQ: [228, "9e53645e79158816e5792a1e3f5cb736fe0fb1911b4057fca22a2770ba57aba7"],
  KW: [223, "accaacd47360a4c6eaf29eaac83857b183982c79d1709f5d706fd5915f6e458f"],
  KS: [222, "30ff5eb6d954e945b4f1e9f7e36ce07858a7be4df81781724b024efffc16aee7"],
  KE0: [112, "226fe2eaa2cb383989ed49912aeb47c9122b5eb1722a5f242bd830d9359f329b"],
  JOne: [4425, "ff3e561dabd266a26127ab77636188c5c91cafee07be9186030f165b1ab16b7b"],
  JTwo: [4425, "8d7af7a54395b9b5928b41b36ad29e7b1404c4725b5118d40cea2599d1edc55e"],
  KB: [392, "2043f94f2747f340411e43855e409fff086eefcededbe14582e6943e993fddf4"],
  JH: [308, "d5060692e00b383ed1586e9b1a160f5311692ea62e0082c8b7e28f48e42a421e"],
};
export const REF = Object.fromEntries(Object.entries(TABLE).map(([k, [, r]]) => [k, r])) as Record<BodyName, string>;

/** The pin each body's designated contents should hash to. */
export const BODY_PIN: Readonly<Record<BodyName, string>> = {
  KP: PIN.P, JP: PIN.P, DP: PIN.P, KQ: PIN.Q, KW: PIN.W, KS: PIN.S, KE0: E0_PIN, JOne: PIN.ONE, JTwo: PIN.TWO, KB: PIN.BR, JH: PIN.H,
};

/** Change the generation 2 after the assertion domain to 3. */
export const generation3 = (b: Uint8Array) => {
  const lead = clean(ar(tx("rhizomatic.assertion"))).slice(2);
  const h = hex(b);
  if (!h.startsWith("88" + lead + "02")) throw new Error("an assertion header");
  return unhex("88" + lead + "03" + h.slice(2 + lead.length + 2));
};
export const dropLast = (b: Uint8Array) => b.slice(0, b.length - 1);

// ---------------------------------------------------------------------------------------------
// §12 and §13

/** The four paths of §12 in path order, their original bodies and the pin at each. */
export const PATHS: readonly (readonly bigint[])[] = [[], [0n], [0n, 0n], [1n, 0n]];
export const ORIGINAL: readonly BodyName[] = ["KB", "JH", "KP", "DP"];
export const DEST_PIN: readonly string[] = [PIN.BR, PIN.H, PIN.P, PIN.P];

/** The pointers of each original body, for the §13 variants. */
const POINTERS: Readonly<Record<"KB" | "JH" | "KP" | "DP", { author: string; times: readonly [bigint | null, bigint | null, bigint | null]; pointers: readonly Ptr[]; designated: number }>> = {
  KB: { author: K, times: [null, null, null], pointers: [program(BR)], designated: 0 },
  JH: { author: J, times: [null, null, null], pointers: [program(H)], designated: 0 },
  KP: { author: K, times: [null, null, null], pointers: [program(P)], designated: 0 },
  DP: { author: J, times: [-1n, -2n, 3n], pointers: DP_POINTERS, designated: 1 },
};
const build = (name: keyof typeof POINTERS, pointers: readonly Ptr[]) => {
  const s = POINTERS[name];
  return unhex(bodyHex({ author: s.author, authored: s.times[0], lower: s.times[1], upper: s.times[2], pointers }));
};
/** Digit 4: append a copy of the designated pointer. */
export const appended = (name: keyof typeof POINTERS) => build(name, [...POINTERS[name].pointers, POINTERS[name].pointers[POINTERS[name].designated]!]);
/** Digit 6: the designated pointer with context "lab". */
export const contextual = (name: keyof typeof POINTERS) => {
  const ps = POINTERS[name].pointers.map((p, i): Ptr => (i === POINTERS[name].designated ? [p[0], p[1], "lab"] : p));
  return build(name, ps);
};

export type Choice = readonly [path: readonly bigint[], ref: Uint8Array, pin: Uint8Array, bytes: Uint8Array];
export const choice = (path: readonly bigint[], body: Uint8Array, pin: string, ref: string = sha(body)): Choice =>
  [path, unhex(ref), unhex(pin), body];

export const ZERO32 = "00".repeat(32);

/** The §13 choice for one digit at path position i, or null for no selection. */
export function digitChoice(i: number, d: number): Choice | null {
  const name = ORIGINAL[i]! as keyof typeof POINTERS;
  const original = BODY[name];
  const path = PATHS[i]!;
  const pin = DEST_PIN[i]!;
  switch (d) {
    case 0: return null;
    case 1: return choice(path, original, pin);
    case 2: return choice(path, BODY.KQ, PIN.Q);
    case 3: return choice(path, original, pin, ZERO32);
    case 4: return choice(path, appended(name), pin);
    case 5: return choice(path, generation3(original), pin);
    case 6: return choice(path, contextual(name), pin);
    case 7: return choice(path, dropLast(original), pin);
    default: throw new Error("a digit is 0 through 7");
  }
}

/** A program table from items, logging each lookup by pin. */
export function table(items: readonly Uint8Array[], log: string[] = [], armed: { throws: boolean } = { throws: false }) {
  const byPin = new Map<string, Uint8Array[]>();
  for (const x of items) {
    const k = sha(x);
    byPin.set(k, [...(byPin.get(k) ?? []), x]);
  }
  return (pin: Uint8Array): Uint8Array[] => {
    if (armed.throws) throw new Error("the lookup is armed");
    const k = hex(pin);
    log.push(k);
    return byPin.get(k) ?? [];
  };
}
export const THREE = [BR, H, P] as const;
