// Reader T's exercise configuration for 4.22 (docs/alg2/4-22-check-one.md). Everything here is a
// synthetic choice that a person running these commands adopts for this exercise only. None of it
// comes from the delivered file, and no value here is learned from an evaluation. Sources:
// vectors/alg2/handoff.md §§1, 2, 4 and 6, vectors/alg2/lab-authority.md §1 and the public test keys
// of vectors/alg2/proofs.md. Each role is a separate constant, even where two roles name one key.
//
// This is not a policy language. It is one fixed set of answers to the questions the check asks.

const bytes = (hex: string): Uint8Array => {
  if (!/^(?:[0-9a-f]{2})*$/.test(hex)) throw new Error(`not lowercase hex: ${hex}`);
  return new Uint8Array(Buffer.from(hex, "hex"));
};
const ascii = (text: string): Uint8Array => new Uint8Array(Buffer.from(text, "ascii"));

/** The public test identities of proofs.md: J (RFC 8032 test 2) and K (RFC 8032 test 1). */
export const KEY_J = "3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c";
export const KEY_K = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a";

/** One table column T binds: a component name, its source and revision, boundary 01, no cutoffs. */
export interface ColumnChoice {
  readonly name: string;
  readonly source: Uint8Array;
  readonly revision: Uint8Array;
  readonly boundary: Uint8Array;
}

/** What T allows in this exercise. Fresh execution is a separate grant (--run-again). */
export interface Permissions {
  /** Inspect every delivered item and all evidence, the four items and the Basis graph included. */
  readonly inspect: boolean;
  /** Disclose the record and its explanation in this exercise, up to the Replay level. */
  readonly disclose: boolean;
  /** Repeat this particular bound invocation on the recorded evidence (the check). */
  readonly repeat: boolean;
  /** Run the same bound question afresh on the same local evidence. Never inferred from a gap. */
  readonly fresh: boolean;
}

export interface Choices {
  /** The Replay T identifies, independently of any file (handoff §4). */
  readonly replay: Uint8Array;
  /** One's pin and the pin of its single direct import, the lab policy (handoff §1, files §5). */
  readonly onePin: Uint8Array;
  readonly importPin: Uint8Array;
  /** The root publication T selects, by Ref, and the key T accepts as its publisher. */
  readonly publication: Uint8Array;
  readonly publisher: Uint8Array;
  /** The key T accepts as curator of the mappings. */
  readonly mapper: Uint8Array;
  /** The report and budget arguments: the exact O1 and E Refs. */
  readonly report: Uint8Array;
  readonly budget: Uint8Array;
  /** The use U of chapter 21 §1 and lab-authority §1. */
  readonly use: { readonly account: string; readonly lab: Uint8Array; readonly purpose: string; readonly scope: Uint8Array };
  /** The roster issuer T accepts for U, the edition T selects by Ref and the members T expects there. */
  readonly rosterIssuer: Uint8Array;
  readonly rosterEdition: Uint8Array;
  readonly expectedMembers: readonly Uint8Array[];
  /** The sole coverage issuer and the observer T accepts for every question (handoff §4). */
  readonly coverageIssuer: Uint8Array;
  readonly observer: Uint8Array;
  /** The table: R, E, M and A at Withdraw, trust (ASCII T, 01), generation 2, preview.1. */
  readonly columns: readonly ColumnChoice[];
  readonly trust: { readonly authority: Uint8Array; readonly choice: Uint8Array };
  /** lab = R, engineering = E, maps = M, changes = the ordered union (M, A). */
  readonly slots: readonly (readonly [slot: string, columns: readonly number[]])[];
  /** The premises' declaration: one ASCII line of 367 octets with no newline (handoff §4). */
  readonly terms: Uint8Array;
  /** Every binding decision T grants, as JSON of the deeply frozen decision record. */
  readonly decisions: readonly string[];
  readonly permissions: Permissions;
}

const column = (name: string, revision: string): ColumnChoice =>
  ({ name, source: ascii(name), revision: bytes(revision), boundary: bytes("01") });

const TERMS = "terms declares these four fields. At Time(0) reader T directly accepted the experiment report use in g, " +
  "J as its roster issuer and exactly the edition in roster under rosterProof. Reader T chose O1 as the report, E by Ref as " +
  "its budget and J as mapper and program publisher under publicationProof. roster is the roster body. The two proofs are " +
  "selected author proofs.";

const ONE_PIN = "c60fb884bb5f2ec97133e89d4f7bf9b1b665a9c5c3ba3f491c05754b60e3cefa";
const PUBLICATION = "ff3e561dabd266a26127ab77636188c5c91cafee07be9186030f165b1ab16b7b";

/**
 * The binding decisions T grants, each written as the decision record's JSON (bigints as strings).
 * They follow from One's program bytes and handoff §2 alone: the execution of One at Replay with
 * verdicts selected, support designated, no batch and the root publication at path []; the four
 * root slots lab, engineering, maps and changes; sending the second argument (g) into the policy
 * call at instruction 1 and that call's evidence slot s = lab; the policy's two reads h and p
 * (local ordinals 0 and 1); One's reads at 2 (pointers of O1), 7 (pointers of E), 13 (incoming
 * keys in maps), 18 and 19 (headers and proofs in maps); and the negates correction at 24 with
 * S, H and P all the union (M, A). Anything else is denied.
 */
const SHARED_DECISIONS = [
  { kind: "slot", path: [], ordinal: 0, columns: [0], parents: null },
  { kind: "slot", path: [], ordinal: 1, columns: [1], parents: null },
  { kind: "slot", path: [], ordinal: 2, columns: [2], parents: null },
  { kind: "slot", path: [], ordinal: 3, columns: [2, 3], parents: null },
  { kind: "argument", path: [], ordinal: 1 },
  { kind: "slot", path: [1], ordinal: 0, columns: [0], parents: null },
  { kind: "key", path: [1], ordinal: 0, slot: 0, columns: [0] },
  { kind: "key", path: [1], ordinal: 1, slot: 0, columns: [0] },
  { kind: "key", path: [], ordinal: 2, slot: 0, columns: [0] },
  { kind: "key", path: [], ordinal: 7, slot: 1, columns: [1] },
  { kind: "key", path: [], ordinal: 13, slot: 2, columns: [2] },
  { kind: "key", path: [], ordinal: 18, slot: 2, columns: [2] },
  { kind: "key", path: [], ordinal: 19, slot: 2, columns: [2] },
  { kind: "correction", path: [], ordinal: 24, slots: [{ slot: 3, columns: [2, 3] }, { slot: 3, columns: [2, 3] }, { slot: 3, columns: [2, 3] }] },
];
const DECISIONS = [
  { kind: "execution", path: [], pin: ONE_PIN, selection: ["verdicts"], level: "replay", candidates: ["support"], batch: false,
    publications: [{ path: [], ref: PUBLICATION }] },
  ...SHARED_DECISIONS,
].map((d) => JSON.stringify(d));

/** T's choices for this exercise. The commands use exactly these, with fresh set by --run-again. */
export const T: Choices = Object.freeze({
  replay: bytes("ef1507419a79f2a1f65789a48a2ad4a4ca28f69626aade2810e4162bb8b3d126"),
  onePin: bytes(ONE_PIN),
  importPin: bytes("97116c2bcbc7016808448dcfc632ed418e0fcf3a2c613a8acd96c4eac8dbab18"),
  publication: bytes(PUBLICATION),
  publisher: bytes(KEY_J),
  mapper: bytes(KEY_J),
  report: bytes("74bff5089cd6d08b85a44b033f031ecbc91aba072f0cb5ad15b854c1290d8827"),
  budget: bytes("e8a4e771cf5e92e5e825b8f85b22a120097713320e198f559994fcda8403bb49"),
  use: Object.freeze({ account: "did:web:lab.example.com", lab: bytes("4c"), purpose: "report", scope: bytes("75") }),
  rosterIssuer: bytes(KEY_J),
  rosterEdition: bytes("63b230fe3afca759d655f9119245e0001ced22a1a809be9317b02b24bdb9269a"),
  expectedMembers: Object.freeze([bytes(KEY_K)]),
  coverageIssuer: bytes(KEY_K),
  observer: bytes(KEY_J),
  columns: Object.freeze([column("R", "01"), column("E", "01"), column("M", "02"), column("A", "01")]),
  trust: Object.freeze({ authority: ascii("T"), choice: bytes("01") }),
  slots: Object.freeze([["lab", [0]], ["engineering", [1]], ["maps", [2]], ["changes", [2, 3]]] as const),
  terms: ascii(TERMS),
  decisions: Object.freeze(DECISIONS),
  permissions: Object.freeze({ inspect: true, disclose: true, repeat: true, fresh: false }),
});

// ---------------------------------------------------------------------------------------------
// The fork (docs/alg2/4-23-fork-two.md). T's additional choices for running Two and comparing the
// two rules at Withdraw. Sources: vectors/alg2/handoff.md §§1, 3 and 7, replay §11 ("What can Two
// reuse?") and invocations §6. T keeps every choice above (use, roster, mapper, report, budget,
// revisions, slots, clock and coverage) and adds only these. None of them comes from One's
// publication, from J's signature or from a result.

const TWO_PIN = "61af292106c2bd28f6a5911703acb7680fa35efbb6b389e7286beb4d2e42a5c8";

const TWO_TERMS = "terms declares these three fields. At Time(0) reader T directly accepted the experiment report use in g, " +
  "J as its roster issuer and exactly the edition in roster under rosterProof. Reader T chose O1 as the report, E by Ref as " +
  "its budget and J as mapper. Reader T chose Two directly. roster is the roster body. rosterProof is the selected author proof.";

/**
 * Two's execution decision differs from One's in two fields only: Two's pin, and no publication
 * at all (T supplies Two directly and clears the root selection). The other fourteen decisions
 * follow from Two's program bytes, which equal One's except at octet 3633 (handoff §2).
 */
const TWO_DECISIONS = [
  { kind: "execution", path: [], pin: TWO_PIN, selection: ["verdicts"], level: "replay", candidates: ["support"], batch: false, publications: [] },
  ...SHARED_DECISIONS,
].map((d) => JSON.stringify(d));

/** A pinned standalone input: its exact size and SHA-256, checked before use. */
export interface Pinned {
  readonly octets: number;
  readonly digest: Uint8Array;
}

/** One side of T's expected comparison: a program pin and the Candidates result T expects from it. */
export interface ExpectedRule {
  readonly pin: Uint8Array;
  readonly candidates: Pinned;
}

export interface TwoChoices {
  /** Two's program, chosen by T directly by its pin and size (handoff §1). */
  readonly program: Pinned;
  /** The pin of Two's single direct import, the same lab policy One imports. */
  readonly importPin: Uint8Array;
  /** The declaration of Two's three-field context: 351 ASCII octets, no newline (replay §11). */
  readonly terms: Uint8Array;
  /** Every binding decision T grants for Two, as JSON of the decision record. */
  readonly decisions: readonly string[];
  /** T's separate grant to execute Two. A grant for One gives none for Two. */
  readonly grant: boolean;
  /** T allows disclosure of Two's record and explanation independently of One's. */
  readonly disclose: boolean;
  /** The earlier result T supplies only by request: Start Candidates (handoff §3). */
  readonly start: Pinned;
  /** What T expects, fixed before any run (handoff §§3 and 7). */
  readonly expect: {
    readonly unit: string;
    readonly verdictLabel: string;
    readonly supportLabel: string;
    readonly one: ExpectedRule;
    readonly two: ExpectedRule;
    /** The comparison reports: One to Two at Withdraw, and Start to Withdraw for each rule. */
    readonly reports: { readonly oneToTwo: Pinned; readonly loss: Pinned; readonly stop: Pinned };
  };
}

const pinned = (octets: number, digest: string): Pinned => Object.freeze({ octets, digest: bytes(digest) });

/** T's choices for the fork. The commands use exactly these, with grant set by --run-two. */
export const TWO: TwoChoices = Object.freeze({
  program: pinned(4_311, TWO_PIN),
  importPin: bytes("97116c2bcbc7016808448dcfc632ed418e0fcf3a2c613a8acd96c4eac8dbab18"),
  terms: ascii(TWO_TERMS),
  decisions: Object.freeze(TWO_DECISIONS),
  grant: false,
  disclose: true,
  start: pinned(647, "2e5459b585e270c8dcfe1b135c28e59dd019c26571c96ac37f6f74660056bec3"),
  expect: Object.freeze({
    unit: "mapping Ref",
    verdictLabel: "verdicts",
    supportLabel: "support",
    one: Object.freeze({ pin: bytes(ONE_PIN), candidates: pinned(506, "87e298d27c35abee9d30d74a4ddca229a5b75f19eedfbbaaac8459fc3cbaeffa") }),
    two: Object.freeze({ pin: bytes(TWO_PIN), candidates: pinned(258, "b3c9a9d2522b2101d0d3226ab7b1f6e3f6930d48c68eb9d16cf997e0282d10a4") }),
    reports: Object.freeze({
      oneToTwo: pinned(506, "ceabf842b023fe0dcfccfbdfdbe07495d3ab107347562505bdb2df3e42b747a3"),
      loss: pinned(540, "b3050856d6900d55ddd0802bdd98586a1990c57e80e320351e58536e0a3ec91f"),
      stop: pinned(506, "906af38dbff87800ad24c466009a43ea1a72cf29bf4a26227bd540386c62b306"),
    }),
  }),
});
