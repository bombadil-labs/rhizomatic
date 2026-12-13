// Rebuild signed SPEC-14 evidence bytes. The decisions below are curated from the spec;
// this generator computes ids and signatures, never the expected authority answers.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ed25519 } from "@noble/curves/ed25519";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils";
import { computeId } from "../packages/algebra/src/delta/delta.js";
import { claimsToJson } from "../packages/algebra/src/delta/json-profile.js";
import { makeDelta, makeNegationClaims } from "../packages/algebra/src/delta/set.js";
import { signClaims, verifyCanonicalDelta } from "../packages/algebra/src/delta/sign.js";
import type { Claims, Delta, Pointer, Primitive } from "../packages/algebra/src/delta/types.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");
const keyVectors = JSON.parse(
  readFileSync(resolve(root, "vectors/keys/keys.json"), "utf8"),
) as Array<{ keyId: string; seedHex: string; author: string }>;
const byKeyId = new Map(keyVectors.map((key) => [key.keyId, key]));
const keyIds = {
  userRoot: "test-key-1",
  userKey: "test-key-2",
  connection: "test-key-3",
  replacement: "test-key-4",
  operatorRoot: "test-key-5",
} as const;
type KeyName = keyof typeof keyIds;
const key = (name: KeyName) => byKeyId.get(keyIds[name])!;
const author = (name: KeyName) => key(name).author;
const keys = Object.fromEntries(
  (Object.keys(keyIds) as KeyName[]).map((name) => [name, author(name)]),
);

// `verdict` marks a delta whose signature spelling is not canonical (SPEC-1 ERRATA D19).
const entries: Array<{ name: string; delta: Delta; verdict?: "invalid" }> = [];
const named = new Map<string, Delta>();
function add(name: string, claims: Claims, signer?: KeyName): Delta {
  if (named.has(name)) throw new Error(`duplicate fixture name ${name}`);
  const delta = signer === undefined ? makeDelta(claims) : signClaims(claims, key(signer).seedHex);
  entries.push({ name, delta });
  named.set(name, delta);
  return delta;
}
const id = (name: string) => named.get(name)!.id;
const primitive = (role: string, value: Primitive): Pointer => ({
  role,
  target: { kind: "primitive", value },
});
function record(
  name: string,
  signer: KeyName,
  principal: KeyName,
  kind: string,
  fields: readonly Pointer[],
  from = 0,
  until?: number,
  timestamp = from,
  signed = true,
): Delta {
  return add(
    name,
    {
      author: author(signer),
      timestamp,
      validFrom: from,
      ...(until === undefined ? {} : { validUntil: until }),
      pointers: [
        {
          role: "principal",
          target: {
            kind: "entity",
            entity: { id: author(principal), context: "rhizomatic.principal" },
          },
        },
        primitive("kind", kind),
        ...fields,
      ],
    },
    signed ? signer : undefined,
  );
}
function delegation(
  name: string,
  signer: KeyName,
  principal: KeyName,
  recipient: KeyName,
  scope: string,
  delegable: boolean,
  from = 0,
  until?: number,
  timestamp = from,
): Delta {
  return record(
    name,
    signer,
    principal,
    "delegation",
    [
      primitive("key", author(recipient)),
      primitive("scope", scope),
      primitive("delegable", delegable),
    ],
    from,
    until,
    timestamp,
  );
}
function negation(
  name: string,
  signer: KeyName,
  target: string,
  from: number,
  until?: number,
): Delta {
  return add(
    name,
    {
      ...makeNegationClaims(author(signer), from, id(target)),
      ...(until === undefined ? {} : { validUntil: until }),
    },
    signer,
  );
}

record("userRootDeclaration", "userRoot", "userRoot", "root", []);
record("operatorRootDeclaration", "operatorRoot", "operatorRoot", "root", []);
record(
  "bindingUserKey",
  "userRoot",
  "userRoot",
  "binding",
  [primitive("key", author("userKey"))],
  0,
  50,
);
record("claimedConnectionBinding", "userKey", "userRoot", "binding", [
  primitive("key", author("connection")),
]);
record(
  "successionToReplacement",
  "userRoot",
  "userRoot",
  "succession",
  [primitive("previous", author("userKey")), primitive("key", author("replacement"))],
  10,
);
record(
  "competingSuccession",
  "userRoot",
  "userRoot",
  "succession",
  [primitive("previous", author("userKey")), primitive("key", author("connection"))],
  10,
);
delegation("userDelegation", "userRoot", "userRoot", "userKey", "ada", true, 0, 50, 1000);
delegation(
  "connectionDelegation",
  "userKey",
  "userRoot",
  "connection",
  "ada:journal",
  false,
  5,
  20,
);
delegation("directConnection", "userRoot", "userRoot", "connection", "ada:journal", false, 0, 20);
delegation(
  "connectionSubdelegation",
  "connection",
  "userRoot",
  "replacement",
  "ada:journal:notes",
  false,
  5,
  20,
);
delegation("nondelegableUser", "userRoot", "userRoot", "userKey", "ada", false, 0, 50);
delegation("universalConnection", "userRoot", "userRoot", "connection", "*", false, 0, 50);
record("missingScope", "userRoot", "userRoot", "delegation", [
  primitive("key", author("connection")),
  primitive("delegable", false),
]);
record("missingDelegable", "userRoot", "userRoot", "delegation", [
  primitive("key", author("connection")),
  primitive("scope", "ada:journal"),
]);
record("wrongTypeDelegable", "userRoot", "userRoot", "delegation", [
  primitive("key", author("connection")),
  primitive("scope", "ada:journal"),
  primitive("delegable", "false"),
]);
record(
  "unsignedDelegation",
  "userRoot",
  "userRoot",
  "delegation",
  [
    primitive("key", author("connection")),
    primitive("scope", "ada:journal"),
    primitive("delegable", false),
  ],
  1,
  undefined,
  1,
  false,
);
record("operatorDelegation", "operatorRoot", "operatorRoot", "delegation", [
  primitive("key", author("connection")),
  primitive("scope", "*"),
  primitive("delegable", false),
]);
record("locator", "userRoot", "userRoot", "locator", [
  primitive("address", "https://example.invalid/ada"),
]);
record("otherLocator", "operatorRoot", "operatorRoot", "locator", [
  primitive("address", "https://example.invalid/operator"),
]);
record("dataRoot", "userRoot", "userRoot", "data", [primitive("value", "root")]);
record("dataUser", "userKey", "userRoot", "data", [primitive("value", "user")]);
record("dataConnection", "connection", "userRoot", "data", [primitive("value", "connection")]);
record("dataReplacement", "replacement", "userRoot", "data", [primitive("value", "replacement")]);
negation("negateUserDelegation", "userRoot", "userDelegation", 10, 15);
negation("negateConnectionByRoot", "userRoot", "connectionDelegation", 12, 19);
negation("counterRootByUser", "userKey", "negateConnectionByRoot", 13, 19);
negation("counterRootByRoot", "userRoot", "negateConnectionByRoot", 14, 19);
negation("negateConnectionByUser", "userKey", "connectionDelegation", 11, 16);
negation("negateBinding", "userRoot", "bindingUserKey", 25, 45);
negation("negateSuccession", "userRoot", "successionToReplacement", 15, 18);
add("unsignedRootNegation", makeNegationClaims(author("userRoot"), 10, id("userDelegation")));
add(
  "unsignedRootCounter",
  makeNegationClaims(author("userRoot"), 14, id("negateConnectionByRoot")),
);

// Evidence in a spelling that SPEC-1 §5 does not name (SPEC-14 ERRATA P2, issue #275). The bytes
// of each signature verify; only the hex case differs. Anyone can write such a copy of a signed
// delta without its key: `sig` is detached, so the copy keeps the id of the original.
function addInvalid(name: string, delta: Delta): void {
  if (named.has(name)) throw new Error(`duplicate fixture name ${name}`);
  if (verifyCanonicalDelta(delta) !== "invalid") throw new Error(`${name}: expected invalid`);
  entries.push({ name, delta, verdict: "invalid" });
  named.set(name, delta);
}
for (const name of [
  "userDelegation",
  "bindingUserKey",
  "negateConnectionByRoot",
  "counterRootByRoot",
  "negateBinding",
]) {
  const original = named.get(name)!;
  addInvalid(`${name}UppercaseSig`, { ...original, sig: original.sig!.toUpperCase() });
}
// A claimed binding whose author is userKey in upper-case hex. `signClaims` refuses that author,
// so the signature is made here over the id of these claims.
{
  const spelled: Claims = {
    ...named.get("claimedConnectionBinding")!.claims,
    author: `ed25519:${author("userKey").slice("ed25519:".length).toUpperCase()}`,
  };
  const spelledId = computeId(spelled);
  const sig = bytesToHex(ed25519.sign(hexToBytes(spelledId), hexToBytes(key("userKey").seedHex)));
  addInvalid("claimedConnectionBindingUppercaseAuthor", { id: spelledId, claims: spelled, sig });
}

// Authority evidence paths (SPEC-14 §4, issue #242). The scope "team" pins the witness path rule
// on a small graph: parallel edges, a longer route, a self-delegation and an edge into the root.
delegation("teamRootUserFirst", "userRoot", "userRoot", "userKey", "team", true, 0, undefined, 1);
delegation("teamRootUserSecond", "userRoot", "userRoot", "userKey", "team", true, 0, undefined, 2);
delegation("teamRootConnection", "userRoot", "userRoot", "connection", "team", true);
delegation("teamUserConnection", "userKey", "userRoot", "connection", "team", true);
delegation("teamUserReplacement", "userKey", "userRoot", "replacement", "team", true);
delegation("teamConnectionReplacement", "connection", "userRoot", "replacement", "team", true);
delegation("teamReplacementSelf", "replacement", "userRoot", "replacement", "team", true);
delegation("teamConnectionRoot", "connection", "userRoot", "userRoot", "team", false);
// The scope "mesh" is a dense graph: each of the five keys delegates to each other key. The old
// reader listed every path, more than 26 million of them here.
const meshKeys = ["userRoot", "userKey", "connection", "replacement", "operatorRoot"] as const;
const meshName = (signer: KeyName, recipient: KeyName) =>
  `mesh-${signer}-${recipient}`.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());
for (const signer of meshKeys) {
  for (const recipient of meshKeys) {
    if (signer !== recipient) {
      delegation(meshName(signer, recipient), signer, "userRoot", recipient, "mesh", true);
    }
  }
}
// The scope "route": the root's direct edge to userKey cannot delegate, so userKey's witness path
// is the longer route through connection.
delegation("routeRootUserSealed", "userRoot", "userRoot", "userKey", "route", false);
delegation("routeRootConnection", "userRoot", "userRoot", "connection", "route", true);
delegation("routeConnectionUser", "connection", "userRoot", "userKey", "route", true);
delegation("routeUserReplacement", "userKey", "userRoot", "replacement", "route", false);
const routeMembers = [
  "routeRootUserSealed",
  "routeRootConnection",
  "routeConnectionUser",
  "routeUserReplacement",
];
// The scope "loop": a delegate signs twelve delegations to its own key. The old reader listed
// floor(e * 12!) paths, about 1.3 billion.
delegation("loopRootConnection", "userRoot", "userRoot", "connection", "loop", true);
const loopNames = Array.from({ length: 12 }, (_, i) => `loopConnectionSelf${i + 1}`);
loopNames.forEach((name, i) =>
  delegation(name, "connection", "userRoot", "connection", "loop", true, 0, undefined, i + 1),
);
const teamMembers = [
  "teamRootUserFirst",
  "teamRootUserSecond",
  "teamRootConnection",
  "teamUserConnection",
  "teamUserReplacement",
  "teamConnectionReplacement",
  "teamReplacementSelf",
  "teamConnectionRoot",
];
// The curated "team" paths rely on this id order. A fixture change that breaks it fails here.
if (
  !(
    id("teamRootConnection") < id("teamRootUserSecond") &&
    id("teamRootUserSecond") < id("teamRootUserFirst") &&
    id("teamUserReplacement") < id("teamConnectionReplacement")
  )
) {
  throw new Error("the team fixtures no longer have the id order their curated paths need");
}
const meshMembers = meshKeys.flatMap((signer) =>
  meshKeys.filter((recipient) => recipient !== signer).map((r) => meshName(signer, r)),
);
// The "mesh" case pins "shortest first" only while a longer path sorts before a direct edge.
if (
  !(
    id("meshUserRootOperatorRoot") < id("meshUserRootUserKey") &&
    id("meshUserRootOperatorRoot") < id("meshUserRootConnection")
  )
) {
  throw new Error("the mesh fixtures no longer have the id order their curated case needs");
}
// One path for the root's grant, then one for each self-delegation, in id order.
const loopPaths = [
  ["loopRootConnection"],
  ...[5, 2, 3, 10, 12, 7, 11, 4, 8, 6, 1, 9].map((n) => [
    "loopRootConnection",
    `loopConnectionSelf${n}`,
  ]),
];

const cases = [
  {
    name: "root-needs-no-declaration",
    members: [],
    key: "userRoot",
    at: 0,
    scope: "*",
    expected: { grade: "rooted", authorized: true, delegable: true, authors: ["userRoot"] },
  },
  {
    name: "other-root-does-not-appoint-governor",
    members: ["operatorRootDeclaration", "operatorDelegation"],
    key: "connection",
    at: 0,
    scope: "ada:journal",
    expected: { grade: "unresolved", authorized: false, delegable: false, authors: ["userRoot"] },
  },
  {
    name: "same-set-under-operator-pin",
    members: ["operatorRootDeclaration", "operatorDelegation"],
    root: "operatorRoot",
    key: "connection",
    at: 0,
    scope: "ada:journal",
    expected: {
      grade: "unresolved",
      authorized: true,
      delegable: false,
      authors: ["operatorRoot", "connection"],
    },
  },
  {
    name: "unrooted-claim-is-not-association",
    members: ["claimedConnectionBinding"],
    key: "connection",
    at: 0,
    scope: "ada:journal",
    expected: { grade: "claimed", authorized: false, delegable: false, authors: ["userRoot"] },
  },
  {
    name: "binding-is-not-delegation",
    members: ["bindingUserKey"],
    key: "userKey",
    at: 0,
    scope: "ada",
    expected: { grade: "rooted", authorized: false, delegable: false, authors: ["userRoot"] },
  },
  {
    name: "succession-before-start",
    members: ["bindingUserKey", "successionToReplacement"],
    key: "replacement",
    at: 9,
    scope: "ada",
    expected: { grade: "unresolved", authorized: false, delegable: false, authors: ["userRoot"] },
  },
  {
    name: "succession-needs-previous-association",
    members: ["successionToReplacement"],
    key: "replacement",
    at: 10,
    scope: "ada",
    expected: { grade: "unresolved", authorized: false, delegable: false, authors: ["userRoot"] },
  },
  {
    name: "succession-is-not-delegation",
    members: ["bindingUserKey", "successionToReplacement"],
    key: "replacement",
    at: 10,
    scope: "ada",
    expected: { grade: "rooted", authorized: false, delegable: false, authors: ["userRoot"] },
  },
  {
    name: "succession-dispute-has-no-winner",
    members: ["bindingUserKey", "successionToReplacement", "competingSuccession"],
    key: "replacement",
    at: 10,
    scope: "ada",
    expected: { grade: "disputed", authorized: false, delegable: false, authors: ["userRoot"] },
  },
  {
    name: "succession-negated-inside-window",
    members: ["bindingUserKey", "successionToReplacement", "negateSuccession"],
    key: "replacement",
    at: 15,
    scope: "ada",
    expected: { grade: "unresolved", authorized: false, delegable: false, authors: ["userRoot"] },
  },
  {
    name: "succession-revives-at-negation-end",
    members: ["bindingUserKey", "successionToReplacement", "negateSuccession"],
    key: "replacement",
    at: 18,
    scope: "ada",
    expected: { grade: "rooted", authorized: false, delegable: false, authors: ["userRoot"] },
  },
  {
    name: "binding-negated-but-held",
    members: ["bindingUserKey", "negateBinding"],
    key: "userKey",
    at: 25,
    scope: "ada",
    expected: { grade: "unresolved", authorized: false, delegable: false, authors: ["userRoot"] },
  },
  {
    name: "binding-revives-at-negation-end",
    members: ["bindingUserKey", "negateBinding"],
    key: "userKey",
    at: 45,
    scope: "ada",
    expected: { grade: "rooted", authorized: false, delegable: false, authors: ["userRoot"] },
  },
  {
    name: "delegation-can-authorize-without-association",
    members: ["userDelegation"],
    key: "userKey",
    at: 0,
    scope: "ada",
    expected: {
      grade: "unresolved",
      authorized: true,
      delegable: true,
      authors: ["userRoot", "userKey"],
    },
  },
  {
    name: "prefix-permits-child-scope",
    members: ["userDelegation", "connectionDelegation"],
    key: "connection",
    at: 5,
    scope: "ada:journal",
    scopePolicy: "prefix",
    expected: {
      grade: "unresolved",
      authorized: true,
      delegable: false,
      authors: ["userRoot", "userKey", "connection"],
    },
  },
  {
    name: "exact-does-not-widen-parent",
    members: ["userDelegation", "connectionDelegation"],
    key: "connection",
    at: 5,
    scope: "ada:journal",
    expected: { grade: "unresolved", authorized: false, delegable: false, authors: ["userRoot"] },
  },
  {
    name: "nondelegable-parent-cannot-extend",
    members: ["nondelegableUser", "connectionDelegation"],
    key: "connection",
    at: 5,
    scope: "ada:journal",
    scopePolicy: "prefix",
    expected: {
      grade: "unresolved",
      authorized: false,
      delegable: false,
      authors: ["userRoot", "userKey"],
    },
  },
  {
    name: "nondelegable-connection-cannot-extend",
    members: ["userDelegation", "connectionDelegation", "connectionSubdelegation"],
    key: "replacement",
    at: 5,
    scope: "ada:journal:notes",
    scopePolicy: "prefix",
    expected: {
      grade: "unresolved",
      authorized: false,
      delegable: false,
      authors: ["userRoot", "userKey", "connection"],
    },
  },
  {
    name: "direct-user-root-connection",
    members: ["directConnection", "connectionSubdelegation"],
    key: "connection",
    at: 5,
    scope: "ada:journal",
    scopePolicy: "prefix",
    expected: {
      grade: "unresolved",
      authorized: true,
      delegable: false,
      authors: ["userRoot", "connection"],
    },
  },
  {
    name: "prefix-segment-boundary",
    members: ["userDelegation"],
    key: "userKey",
    at: 5,
    scope: "adam:journal",
    scopePolicy: "prefix",
    expected: { grade: "unresolved", authorized: false, delegable: false, authors: ["userRoot"] },
  },
  {
    name: "universal-scope-is-explicit",
    members: ["universalConnection"],
    key: "connection",
    at: 0,
    scope: "ada:journal",
    expected: {
      grade: "unresolved",
      authorized: true,
      delegable: false,
      authors: ["userRoot", "connection"],
    },
  },
  {
    name: "scoped-edge-does-not-grant-universal",
    members: ["userDelegation"],
    key: "userKey",
    at: 0,
    scope: "*",
    scopePolicy: "prefix",
    expected: { grade: "unresolved", authorized: false, delegable: false, authors: ["userRoot"] },
  },
  {
    name: "missing-scope-is-not-evidence",
    members: ["missingScope"],
    key: "connection",
    at: 0,
    scope: "ada:journal",
    expected: { grade: "unresolved", authorized: false, delegable: false, authors: ["userRoot"] },
  },
  {
    name: "missing-delegable-is-not-evidence",
    members: ["missingDelegable"],
    key: "connection",
    at: 0,
    scope: "ada:journal",
    expected: { grade: "unresolved", authorized: false, delegable: false, authors: ["userRoot"] },
  },
  {
    name: "wrong-type-delegable-is-not-evidence",
    members: ["wrongTypeDelegable"],
    key: "connection",
    at: 0,
    scope: "ada:journal",
    expected: { grade: "unresolved", authorized: false, delegable: false, authors: ["userRoot"] },
  },
  {
    name: "unsigned-is-not-evidence",
    members: ["unsignedDelegation"],
    key: "connection",
    at: 1,
    scope: "ada:journal",
    expected: { grade: "unresolved", authorized: false, delegable: false, authors: ["userRoot"] },
  },
  {
    name: "locator-is-not-authority",
    members: ["locator", "otherLocator"],
    key: "connection",
    at: 0,
    scope: "ada:journal",
    expected: { grade: "unresolved", authorized: false, delegable: false, authors: ["userRoot"] },
  },
  {
    name: "delegation-creation-time-is-not-validity",
    members: ["userDelegation"],
    key: "userKey",
    at: 0,
    scope: "ada",
    expected: {
      grade: "unresolved",
      authorized: true,
      delegable: true,
      authors: ["userRoot", "userKey"],
    },
  },
  {
    name: "observation-time-does-not-create-or-remove-edge",
    members: ["userDelegation"],
    key: "userKey",
    at: 0,
    now: 100,
    scope: "ada",
    expected: {
      grade: "unresolved",
      authorized: true,
      delegable: true,
      authors: ["userRoot", "userKey"],
    },
  },
  {
    name: "delegation-before-connection-start",
    members: ["userDelegation", "connectionDelegation"],
    key: "connection",
    at: 4,
    scope: "ada:journal",
    scopePolicy: "prefix",
    expected: {
      grade: "unresolved",
      authorized: false,
      delegable: false,
      authors: ["userRoot", "userKey"],
    },
  },
  {
    name: "delegation-at-connection-end",
    members: ["userDelegation", "connectionDelegation"],
    key: "connection",
    at: 20,
    scope: "ada:journal",
    scopePolicy: "prefix",
    expected: {
      grade: "unresolved",
      authorized: false,
      delegable: false,
      authors: ["userRoot", "userKey"],
    },
  },
  {
    name: "delegation-at-parent-end",
    members: ["userDelegation", "connectionDelegation"],
    key: "connection",
    at: 50,
    scope: "ada:journal",
    scopePolicy: "prefix",
    expected: { grade: "unresolved", authorized: false, delegable: false, authors: ["userRoot"] },
  },
  ...([9, 10, 15] as const).map((at) => ({
    name: `timed-negation-at-${at}`,
    members: ["userDelegation", "connectionDelegation", "negateUserDelegation"],
    key: "connection",
    at,
    scope: "ada:journal",
    scopePolicy: "prefix",
    expected: {
      grade: "unresolved",
      authorized: at !== 10,
      delegable: false,
      authors: at === 10 ? ["userRoot"] : ["userRoot", "userKey", "connection"],
    },
  })),
  {
    name: "root-revokes-delegates-grant",
    members: ["userDelegation", "connectionDelegation", "negateConnectionByRoot"],
    key: "connection",
    at: 12,
    scope: "ada:journal",
    scopePolicy: "prefix",
    suppression: "rootOrSameAuthor",
    expected: {
      grade: "unresolved",
      authorized: false,
      delegable: false,
      authors: ["userRoot", "userKey"],
    },
  },
  {
    name: "unsigned-root-claim-does-not-revoke",
    members: ["userDelegation", "connectionDelegation", "unsignedRootNegation"],
    key: "connection",
    at: 10,
    scope: "ada:journal",
    scopePolicy: "prefix",
    suppression: "rootOrSameAuthor",
    expected: {
      grade: "unresolved",
      authorized: true,
      delegable: false,
      authors: ["userRoot", "userKey", "connection"],
    },
  },
  {
    name: "unsigned-root-claim-does-not-counter-revocation",
    members: [
      "userDelegation",
      "connectionDelegation",
      "negateConnectionByRoot",
      "unsignedRootCounter",
    ],
    key: "connection",
    at: 14,
    scope: "ada:journal",
    scopePolicy: "prefix",
    suppression: "rootOrSameAuthor",
    expected: {
      grade: "unresolved",
      authorized: false,
      delegable: false,
      authors: ["userRoot", "userKey"],
    },
  },
  {
    name: "same-author-does-not-honor-root-on-delegate",
    members: ["userDelegation", "connectionDelegation", "negateConnectionByRoot"],
    key: "connection",
    at: 12,
    scope: "ada:journal",
    scopePolicy: "prefix",
    expected: {
      grade: "unresolved",
      authorized: true,
      delegable: false,
      authors: ["userRoot", "userKey", "connection"],
    },
  },
  {
    name: "delegate-cannot-counter-root-revocation",
    members: [
      "userDelegation",
      "connectionDelegation",
      "negateConnectionByRoot",
      "counterRootByUser",
    ],
    key: "connection",
    at: 13,
    scope: "ada:journal",
    scopePolicy: "prefix",
    suppression: "rootOrSameAuthor",
    expected: {
      grade: "unresolved",
      authorized: false,
      delegable: false,
      authors: ["userRoot", "userKey"],
    },
  },
  {
    name: "root-can-counter-its-revocation",
    members: [
      "userDelegation",
      "connectionDelegation",
      "negateConnectionByRoot",
      "counterRootByRoot",
    ],
    key: "connection",
    at: 14,
    scope: "ada:journal",
    scopePolicy: "prefix",
    suppression: "rootOrSameAuthor",
    expected: {
      grade: "unresolved",
      authorized: true,
      delegable: false,
      authors: ["userRoot", "userKey", "connection"],
    },
  },
  {
    name: "delegator-can-revoke",
    members: ["userDelegation", "connectionDelegation", "negateConnectionByUser"],
    key: "connection",
    at: 11,
    scope: "ada:journal",
    scopePolicy: "prefix",
    expected: {
      grade: "unresolved",
      authorized: false,
      delegable: false,
      authors: ["userRoot", "userKey"],
    },
  },
  {
    name: "expired-self-revocation-revives",
    members: ["userDelegation", "connectionDelegation", "negateConnectionByUser"],
    key: "connection",
    at: 16,
    scope: "ada:journal",
    scopePolicy: "prefix",
    expected: {
      grade: "unresolved",
      authorized: true,
      delegable: false,
      authors: ["userRoot", "userKey", "connection"],
    },
  },
  // A signature or an author key in upper-case hex verifies as "invalid" (SPEC-1 ERRATA D19). Such
  // a delta gives no authority and no association, and it neither revokes nor restores (P2).
  {
    name: "uppercase-sig-delegation-gives-no-authority",
    members: ["userDelegationUppercaseSig"],
    key: "userKey",
    at: 1,
    scope: "ada",
    expected: { grade: "unresolved", authorized: false, delegable: false, authors: ["userRoot"] },
  },
  {
    name: "uppercase-sig-binding-gives-no-association",
    members: ["bindingUserKeyUppercaseSig"],
    key: "userKey",
    at: 1,
    scope: "ada",
    expected: { grade: "unresolved", authorized: false, delegable: false, authors: ["userRoot"] },
  },
  {
    name: "uppercase-author-claim-is-not-evidence",
    members: ["claimedConnectionBindingUppercaseAuthor"],
    key: "connection",
    at: 1,
    scope: "ada",
    expected: { grade: "unresolved", authorized: false, delegable: false, authors: ["userRoot"] },
  },
  {
    name: "uppercase-sig-revocation-does-not-revoke",
    members: ["userDelegation", "connectionDelegation", "negateConnectionByRootUppercaseSig"],
    key: "connection",
    at: 12,
    scope: "ada:journal",
    scopePolicy: "prefix",
    suppression: "rootOrSameAuthor",
    expected: {
      grade: "unresolved",
      authorized: true,
      delegable: false,
      authors: ["userRoot", "userKey", "connection"],
    },
  },
  {
    name: "uppercase-sig-counter-does-not-restore",
    members: [
      "userDelegation",
      "connectionDelegation",
      "negateConnectionByRoot",
      "counterRootByRootUppercaseSig",
    ],
    key: "connection",
    at: 14,
    scope: "ada:journal",
    scopePolicy: "prefix",
    suppression: "rootOrSameAuthor",
    expected: {
      grade: "unresolved",
      authorized: false,
      delegable: false,
      authors: ["userRoot", "userKey"],
    },
  },
  // Both copies of one revocation. A reactor refuses the upper-case copy at ingest, so it takes no
  // id, and the true one enters in either order (SPEC-4 §2).
  {
    name: "uppercase-copy-does-not-block-the-true-revocation",
    members: [
      "userDelegation",
      "connectionDelegation",
      "negateConnectionByRootUppercaseSig",
      "negateConnectionByRoot",
    ],
    key: "connection",
    at: 12,
    scope: "ada:journal",
    scopePolicy: "prefix",
    suppression: "rootOrSameAuthor",
    expected: {
      grade: "unresolved",
      authorized: false,
      delegable: false,
      authors: ["userRoot", "userKey"],
    },
  },
  // One path for each final edge. Its prefix is the signer's witness path: the shortest delegable
  // path, then the least sequence of delta ids. teamRootConnection sorts before
  // teamRootUserSecond, which sorts before teamRootUserFirst (checked below).
  {
    name: "authority-paths-one-per-final-edge",
    members: teamMembers,
    key: "replacement",
    at: 1,
    scope: "team",
    expected: {
      grade: "unresolved",
      authorized: true,
      delegable: true,
      authors: ["userRoot", "userKey", "connection", "replacement"],
      authorityPaths: [
        ["teamRootConnection", "teamConnectionReplacement"],
        ["teamRootConnection", "teamConnectionReplacement", "teamReplacementSelf"],
        ["teamRootUserSecond", "teamUserReplacement"],
      ],
    },
  },
  {
    name: "authority-paths-for-the-root",
    members: teamMembers,
    key: "userRoot",
    at: 1,
    scope: "team",
    expected: {
      grade: "rooted",
      authorized: true,
      delegable: true,
      authors: ["userRoot", "userKey", "connection", "replacement"],
      authorityPaths: [[], ["teamRootConnection", "teamConnectionRoot"]],
    },
  },
  // A shorter route that cannot delegate does not give the witness path: the read for replacement
  // goes through connection, and userKey keeps both of its final edges.
  {
    name: "witness-path-skips-a-shorter-nondelegable-route",
    members: routeMembers,
    key: "replacement",
    at: 1,
    scope: "route",
    expected: {
      grade: "unresolved",
      authorized: true,
      delegable: false,
      authors: ["userRoot", "userKey", "connection", "replacement"],
      authorityPaths: [["routeRootConnection", "routeConnectionUser", "routeUserReplacement"]],
    },
  },
  {
    name: "a-key-with-a-nondelegable-direct-edge-and-a-delegable-route",
    members: routeMembers,
    key: "userKey",
    at: 1,
    scope: "route",
    expected: {
      grade: "unresolved",
      authorized: true,
      delegable: true,
      authors: ["userRoot", "userKey", "connection", "replacement"],
      authorityPaths: [["routeRootUserSealed"], ["routeRootConnection", "routeConnectionUser"]],
    },
  },
  // Dense graphs. A reader that lists every path cannot finish these. Each witness path here is
  // the root's direct edge, the shortest, though meshUserRootOperatorRoot sorts first.
  {
    name: "dense-delegation-graph",
    members: meshMembers,
    key: "replacement",
    at: 1,
    scope: "mesh",
    expected: {
      grade: "unresolved",
      authorized: true,
      delegable: true,
      authors: ["userRoot", "userKey", "connection", "replacement", "operatorRoot"],
      authorityPaths: [
        ["meshUserRootOperatorRoot", "meshOperatorRootReplacement"],
        ["meshUserRootUserKey", "meshUserKeyReplacement"],
        ["meshUserRootReplacement"],
        ["meshUserRootConnection", "meshConnectionReplacement"],
      ],
    },
  },
  {
    name: "self-delegation-cycle",
    members: ["loopRootConnection", ...loopNames],
    key: "connection",
    at: 1,
    scope: "loop",
    expected: {
      grade: "unresolved",
      authorized: true,
      delegable: true,
      authors: ["userRoot", "connection"],
      authorityPaths: loopPaths,
    },
  },
] as const;

const history = [
  {
    name: "negated-binding-stays-in-history",
    members: ["bindingUserKey", "negateBinding"],
    now: 30,
    expected: [
      { key: "userRoot", via: [], negated: false },
      { key: "userKey", via: ["bindingUserKey"], negated: true },
    ],
  },
  {
    name: "successor-stays-in-history",
    members: ["bindingUserKey", "successionToReplacement", "negateBinding", "negateSuccession"],
    now: 30,
    expected: [
      { key: "userRoot", via: [], negated: false },
      { key: "userKey", via: ["bindingUserKey"], negated: true },
      { key: "replacement", via: ["bindingUserKey", "successionToReplacement"], negated: true },
    ],
  },
  {
    name: "uppercase-sig-binding-has-no-history",
    members: ["bindingUserKeyUppercaseSig"],
    now: 30,
    expected: [{ key: "userRoot", via: [], negated: false }],
  },
  {
    name: "uppercase-sig-revocation-leaves-history-standing",
    members: ["bindingUserKey", "negateBindingUppercaseSig"],
    now: 30,
    expected: [
      { key: "userRoot", via: [], negated: false },
      { key: "userKey", via: ["bindingUserKey"], negated: false },
    ],
  },
] as const;

const predicates = [
  {
    name: "acts-for-prefix",
    members: [
      "userDelegation",
      "connectionDelegation",
      "dataRoot",
      "dataUser",
      "dataConnection",
      "dataReplacement",
    ],
    now: 6,
    policy: { kind: "prefix", scope: "ada:journal" },
    expected: ["userDelegation", "connectionDelegation", "dataRoot", "dataUser", "dataConnection"],
  },
  {
    name: "acts-for-exact",
    members: ["userDelegation", "connectionDelegation", "dataRoot", "dataUser", "dataConnection"],
    now: 6,
    policy: { kind: "exact", scope: "ada:journal" },
    expected: ["userDelegation", "dataRoot"],
  },
] as const;

for (const c of [...cases, ...history, ...predicates]) {
  for (const name of c.members) if (!named.has(name)) throw new Error(`${c.name}: unknown ${name}`);
}
const comparePaths = (left: readonly string[], right: readonly string[]): number => {
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    if (left[i] !== right[i]) return left[i]! < right[i]! ? -1 : 1;
  }
  return left.length - right.length;
};
for (const c of cases) {
  for (const alias of c.expected.authors) {
    if (!(alias in keys)) throw new Error(`${c.name}: unknown expected author ${alias}`);
  }
  // Curated authority paths name member deltas and are listed in the order a reader returns.
  if ("authorityPaths" in c.expected) {
    const paths: readonly (readonly string[])[] = c.expected.authorityPaths;
    const members: readonly string[] = c.members;
    for (const path of paths) {
      for (const name of path) {
        if (!members.includes(name)) throw new Error(`${c.name}: path names non-member ${name}`);
      }
    }
    const ids = paths.map((path) => path.map(id));
    for (let i = 1; i < ids.length; i++) {
      if (comparePaths(ids[i - 1]!, ids[i]!) >= 0) throw new Error(`${c.name}: paths out of order`);
    }
  }
}
const sortedHistory = history.map((c) => ({
  ...c,
  expected: [...c.expected].sort((left, right) => {
    const a = author(left.key);
    const b = author(right.key);
    return a < b ? -1 : a > b ? 1 : 0;
  }),
}));
const predicateCases = predicates.map((c) => ({
  ...c,
  term: {
    op: "select",
    pred: { actsFor: { root: author("userRoot"), policy: c.policy } },
    in: "input",
  },
  missingResolverMustThrow: true,
}));
const output = {
  spec: "SPEC-14 §§1–5",
  keys,
  deltas: entries.map(({ name, delta, verdict }) => ({
    name,
    id: delta.id,
    ...(delta.sig === undefined ? {} : { sig: delta.sig }),
    ...(verdict === undefined ? {} : { verdict }),
    claims: claimsToJson(delta.claims),
  })),
  defaults: { root: "userRoot", now: 30, scopePolicy: "exact", suppression: "sameAuthor" },
  cases,
  history: sortedHistory,
  predicates: predicateCases,
  note: "Expected decisions are curated from SPEC-14, not computed by the generator. Case members name signed deltas above. A delta with `verdict` invalid spells its signature or its author key in upper-case hex (SPEC-1 ERRATA D19). A reactor refuses such a delta at ingest (SPEC-4 §2), so a member with that verdict is offered and not held. A copy with an upper-case signature has the id of the original. Query output author aliases are sets; witnesses compare them after sorting by author id. Implementations must run every case in forward and reverse ingest order.",
};
const out = resolve(root, "vectors/principal/evidence.json");
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(output, null, 2)}\n`);
console.log(`wrote ${entries.length} principal deltas and ${cases.length} authority cases`);
