// Shared SPEC-14 evidence and authority decisions, in both ingest orders.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { computeId } from "../packages/algebra/src/delta/delta.js";
import { parseClaims } from "../packages/algebra/src/delta/json-profile.js";
import {
  associatedKeys,
  authorsForPrincipal,
  resolvePrincipal,
} from "../packages/peer/src/principal/principal.js";
import {
  evalPrincipalTerm,
  principalResolver,
  principalResolverForReactor,
  registerPrincipalMaterialization,
} from "../packages/peer/src/principal/principal.js";
import { Reactor } from "../packages/peer/src/reactor/reactor.js";
import {
  authorForSeed,
  signClaims,
  verifyCanonicalDelta,
  verifyDelta,
} from "../packages/algebra/src/delta/sign.js";
import { evalTerm, resultCanonicalHex } from "../packages/algebra/src/resolve/eval.js";
import type { Term } from "../packages/algebra/src/resolve/eval.js";
import { parseTerm } from "../packages/algebra/src/syntax/term-json.js";
import { termToJson } from "../packages/algebra/src/syntax/term-io.js";
import { termHash } from "../packages/algebra/src/syntax/term-io.js";
import { SchemaRegistry } from "../packages/algebra/src/schema/schema.js";
import { DeltaSet } from "../packages/algebra/src/delta/set.js";
import type { DeltaSource } from "../packages/algebra/src/delta/source.js";
import type { Delta } from "../packages/algebra/src/delta/types.js";
import { heldRows } from "./support/held-rows.js";

const here = dirname(fileURLToPath(import.meta.url));
const vector = JSON.parse(
  readFileSync(resolve(here, "../../../vectors/principal/evidence.json"), "utf8"),
) as {
  keys: Record<string, string>;
  deltas: Array<{
    name: string;
    id: string;
    sig?: string;
    verdict?: "invalid";
    claims: unknown;
  }>;
  cases: Array<{
    name: string;
    members: string[];
    at: number;
    now?: number;
    key: string;
    root?: string;
    scope: string;
    scopePolicy?: "exact" | "prefix";
    suppression?: "sameAuthor" | "rootOrSameAuthor";
    expected: {
      grade: string;
      authorized: boolean;
      delegable: boolean;
      authors: string[];
      authorityPaths?: string[][];
    };
  }>;
  history: Array<{
    name: string;
    members: string[];
    now: number;
    expected: Array<{ key: string; via: string[]; negated: boolean }>;
  }>;
  predicates: Array<{
    name: string;
    members: string[];
    now: number;
    expected: string[];
    term: unknown;
    missingResolverMustThrow: boolean;
  }>;
  defaults: { root: string; now: number; scopePolicy: "exact"; suppression: "sameAuthor" };
};

describe("frozen principal evidence fixtures (SPEC-14)", () => {
  const named = new Map<string, Delta>();
  for (const entry of vector.deltas) {
    const claims = parseClaims(entry.claims);
    const delta: Delta = {
      id: entry.id,
      claims,
      ...(entry.sig === undefined ? {} : { sig: entry.sig }),
    };
    named.set(entry.name, delta);
  }

  // Offer each member in this order. A reactor refuses a member whose verdict is "invalid" and
  // accepts each other one (SPEC-4 §2), so the order cannot change what it holds.
  const invalid = new Set(vector.deltas.filter((d) => d.verdict === "invalid").map((d) => d.name));
  const offered = (names: readonly string[]): Reactor => {
    const reactor = new Reactor();
    for (const name of names) {
      const { status } = reactor.ingest(named.get(name)!);
      expect(status, name).toBe(invalid.has(name) ? "rejected" : "accepted");
    }
    return reactor;
  };
  // The members as held rows, or undefined when two members have one id.
  const held = (names: readonly string[]): DeltaSource | undefined => {
    const rows = names.map((name) => named.get(name)!);
    return new Set(rows.map((row) => row.id)).size === rows.length ? heldRows(rows) : undefined;
  };

  it("pins every content address and detached signature", () => {
    expect(named.size).toBe(vector.deltas.length);
    for (const { name, verdict } of vector.deltas) {
      const delta = named.get(name)!;
      expect(computeId(delta.claims), name).toBe(delta.id);
      expect(verifyCanonicalDelta(delta), name).toBe(
        verdict ?? (delta.sig === undefined ? "unsigned" : "verified"),
      );
      // Only the spelling of a delta with verdict "invalid" is wrong (SPEC-1 ERRATA D19): the
      // legacy verifier, which decodes either case, accepts its bytes.
      if (verdict === "invalid") expect(verifyDelta(delta), name).toBe("verified");
    }
    expect(vector.deltas.filter((d) => d.verdict === "invalid").length).toBe(6);
  });

  it("pins every referenced subset and author alias in both ingest orders", () => {
    const cases = [...vector.cases, ...vector.history, ...vector.predicates];
    expect(new Set(cases.map((c) => c.name)).size).toBe(cases.length);
    for (const c of cases) {
      expect(new Set(c.members).size).toBe(c.members.length);
      for (const name of c.members) expect(named.has(name), `${c.name}: ${name}`).toBe(true);
      for (const order of [c.members, [...c.members].reverse()]) {
        const reactor = offered(order);
        expect(reactor.size).toBe(c.members.filter((name) => !invalid.has(name)).length);
      }
    }
    for (const c of vector.cases) {
      expect(Number.isFinite(c.at)).toBe(true);
      if (c.now !== undefined) expect(Number.isFinite(c.now)).toBe(true);
      expect(vector.keys[c.key]).toBeDefined();
      if (c.root !== undefined) expect(vector.keys[c.root]).toBeDefined();
      for (const alias of c.expected.authors) expect(vector.keys[alias]).toBeDefined();
    }
    for (const c of vector.history) {
      for (const row of c.expected) {
        expect(vector.keys[row.key]).toBeDefined();
        for (const name of row.via) expect(named.has(name)).toBe(true);
      }
    }
    for (const c of vector.predicates) {
      expect(c.term).toBeDefined();
      for (const name of c.expected) expect(named.has(name)).toBe(true);
    }
  });

  it("matches every curated association and authority decision in both ingest orders", () => {
    for (const c of vector.cases) {
      // The held rows show the read's own rule: it ignores a row that an old journal holds.
      const sources = [offered(c.members), offered([...c.members].reverse()), held(c.members)];
      for (const source of sources) {
        if (source === undefined) continue;
        const root = vector.keys[c.root ?? vector.defaults.root]!;
        const key = vector.keys[c.key]!;
        const options = {
          at: c.at,
          now: c.now ?? vector.defaults.now,
          scope: c.scope,
          scopePolicy: c.scopePolicy ?? vector.defaults.scopePolicy,
          suppression: c.suppression ?? vector.defaults.suppression,
        } as const;
        const result = resolvePrincipal(source, root, key, options);
        expect(result.grade, c.name).toBe(c.expected.grade);
        expect(result.authorized, c.name).toBe(c.expected.authorized);
        expect(result.delegable, c.name).toBe(c.expected.delegable);
        const expectedAuthors = c.expected.authors.map((alias) => vector.keys[alias]!).sort();
        expect(result.authors, c.name).toEqual(expectedAuthors);
        expect(authorsForPrincipal(source, root, options), c.name).toEqual(expectedAuthors);
        if (c.expected.authorityPaths !== undefined) {
          expect(result.authorityPaths, c.name).toEqual(
            c.expected.authorityPaths.map((path) => path.map((name) => named.get(name)!.id)),
          );
        }
      }
    }
  });

  it("keeps historical association paths after effective negation", () => {
    for (const c of vector.history) {
      const sources = [offered(c.members), offered([...c.members].reverse()), held(c.members)];
      for (const source of sources) {
        if (source === undefined) continue;
        const rows = associatedKeys(
          source,
          vector.keys[vector.defaults.root]!,
          c.now,
          "sameAuthor",
        );
        expect(
          rows.map((row) => ({ key: row.key, via: row.via, negated: row.negated })),
          c.name,
        ).toEqual(
          c.expected.map((row) => ({
            key: vector.keys[row.key],
            via: row.via.map((name) => named.get(name)!.id),
            negated: row.negated,
          })),
        );
        for (const row of rows) {
          expect(row.intervals).toEqual(
            row.via.map((id) => {
              const claims = source.get(id)!.claims;
              return {
                validFrom: claims.validFrom,
                ...(claims.validUntil === undefined ? {} : { validUntil: claims.validUntil }),
              };
            }),
          );
        }
      }
    }
  });

  it("lowers serializable actsFor predicates through a supplied principal resolver", () => {
    for (const c of vector.predicates) {
      const term = parseTerm(c.term);
      expect(termToJson(term), c.name).toEqual(c.term);
      for (const members of [c.members, [...c.members].reverse()]) {
        const reactor = new Reactor();
        for (const name of members) {
          expect(reactor.ingest(named.get(name)!)).toEqual({ status: "accepted" });
        }
        const input = reactor.snapshot();
        if (c.missingResolverMustThrow) {
          expect(() => evalTerm(term, input, c.now), c.name).toThrow(/principal resolver/);
        }
        const result = evalPrincipalTerm(term, input, c.now, principalResolver("sameAuthor"));
        expect(result.sort, c.name).toBe("dset");
        if (result.sort !== "dset") throw new Error("principal predicate must select a delta set");
        expect(result.set.ids(), c.name).toEqual(
          c.expected.map((alias) => named.get(alias)!.id).sort(),
        );
      }
    }
  });

  it("the resolver answers over a set that holds a row in another spelling", () => {
    // Such a set comes from a journal that took the row before a gate refused it. The row does
    // not count, and it does not make the read fail (SPEC-14 ERRATA P2).
    const root = vector.keys[vector.defaults.root]!;
    const authors = (names: readonly string[], scope: string, at: number) =>
      principalResolver("rootOrSameAuthor")(
        DeltaSet.from(names.map((name) => named.get(name)!)),
        root,
        { kind: "prefix", scope },
        at,
      );
    expect(authors(["userDelegationUppercaseSig", "dataRoot"], "ada", 1)).toEqual([root]);
    expect(
      authors(
        ["userDelegation", "connectionDelegation", "negateConnectionByRootUppercaseSig"],
        "ada:journal",
        12,
      ),
    ).toEqual([root, vector.keys.userKey!, vector.keys.connection!].sort());
  });

  it("refreshes principal membership when delegation arrives or reaches its start", () => {
    const select = parseTerm(vector.predicates[0]!.term);
    const term: Term = { kind: "group", key: { kind: "byRole" }, of: select };
    const resolver = principalResolver("sameAuthor");
    const root = vector.keys[vector.defaults.root]!;
    const expectedHex = (reactor: Reactor, now: number) =>
      resultCanonicalHex(evalPrincipalTerm(term, reactor.snapshot(), now, resolver, root));

    const timed = new Reactor();
    for (const name of ["userDelegation", "connectionDelegation", "dataConnection"]) {
      expect(timed.ingest(named.get(name)!)).toEqual({ status: "accepted" });
    }
    registerPrincipalMaterialization(timed, "member", term, [root], 4, resolver);
    const before = timed.materializedHex("member", root);
    expect(before).toBe(expectedHex(timed, 4));
    timed.advanceTime(5);
    expect(timed.materializedHex("member", root)).toBe(expectedHex(timed, 5));
    expect(timed.materializedHex("member", root)).not.toBe(before);

    const arriving = new Reactor();
    for (const name of ["userDelegation", "dataConnection"]) {
      expect(arriving.ingest(named.get(name)!)).toEqual({ status: "accepted" });
    }
    registerPrincipalMaterialization(arriving, "member", term, [root], 6, resolver);
    const beforeArrival = arriving.materializedHex("member", root);
    expect(beforeArrival).toBe(expectedHex(arriving, 6));
    expect(arriving.ingest(named.get("connectionDelegation")!)).toEqual({ status: "accepted" });
    expect(arriving.materializedHex("member", root)).toBe(expectedHex(arriving, 6));
    expect(arriving.materializedHex("member", root)).not.toBe(beforeArrival);
  });

  it("lowers actsFor in named and pinned HyperSchema bodies", () => {
    const reactor = new Reactor();
    for (const name of ["userDelegation", "connectionDelegation", "dataConnection"]) {
      expect(reactor.ingest(named.get(name)!)).toEqual({ status: "accepted" });
    }
    const root = vector.keys[vector.defaults.root]!;
    const body: Term = {
      kind: "group",
      key: { kind: "byRole" },
      of: parseTerm(vector.predicates[0]!.term),
    };
    const registry = SchemaRegistry.build([{ name: "principal-members", alg: 2, body }]);
    const resolver = principalResolver("sameAuthor");
    const input = reactor.snapshot();
    const expected = resultCanonicalHex(evalPrincipalTerm(body, input, 6, resolver, root));
    for (const schema of [
      { kind: "name" as const, name: "principal-members" },
      { kind: "pinned" as const, hash: termHash(body) },
    ]) {
      const fix: Term = { kind: "fix", schema, entity: root };
      expect(
        resultCanonicalHex(evalPrincipalTerm(fix, input, 6, resolver, undefined, registry)),
      ).toBe(expected);
    }

    const fix: Term = {
      kind: "fix",
      schema: { kind: "name", name: "principal-members" },
      entity: root,
    };
    registerPrincipalMaterialization(
      reactor,
      "principal-members",
      fix,
      [root],
      4,
      resolver,
      registry,
    );
    const before = reactor.materializedHex("principal-members", root);
    expect(before).toBe(
      resultCanonicalHex(evalPrincipalTerm(fix, input, 4, resolver, undefined, registry)),
    );
    reactor.advanceTime(5);
    expect(reactor.materializedHex("principal-members", root)).toBe(expected);
    expect(reactor.materializedHex("principal-members", root)).not.toBe(before);
  });

  it("drops cached signature authority when a held evidence object changes", () => {
    const root = vector.keys.userRoot!;
    const delegation = structuredClone(named.get("userDelegation")!);
    const reactor = new Reactor();
    expect(reactor.ingest(delegation)).toEqual({ status: "accepted" });
    expect(reactor.ingest(named.get("connectionDelegation")!)).toEqual({ status: "accepted" });
    const options = {
      at: 6,
      now: 6,
      scope: "ada:journal",
      scopePolicy: "prefix" as const,
      suppression: "rootOrSameAuthor" as const,
    };
    const expected = [root, vector.keys.userKey!, vector.keys.connection!].sort();
    expect(authorsForPrincipal(reactor, root, options)).toEqual(expected);
    expect(authorsForPrincipal(reactor, root, options)).toEqual(expected);

    // The reactor holds its own copy of each delta (issue #133), so the change is made to that.
    const mutable = reactor.snapshot().get(delegation.id)! as {
      id: string;
      sig?: string;
      claims: Delta["claims"];
    };
    const originalSig = mutable.sig!;
    mutable.sig = named.get("connectionDelegation")!.sig!;
    expect(authorsForPrincipal(reactor, root, options)).toEqual([root]);
    mutable.sig = originalSig;
    const originalClaims = mutable.claims;
    mutable.claims = { ...originalClaims, timestamp: originalClaims.timestamp + 1 };
    expect(authorsForPrincipal(reactor, root, options)).toEqual([root]);
    mutable.claims = originalClaims;
    expect(authorsForPrincipal(reactor, root, options)).toEqual(expected);
  });

  it("uses live principal indexes only for that reactor's exact current input", () => {
    const reactor = new Reactor();
    for (const name of ["userDelegation", "connectionDelegation", "dataConnection"]) {
      expect(reactor.ingest(named.get(name)!)).toEqual({ status: "accepted" });
    }
    const term = parseTerm(vector.predicates[0]!.term);
    const fast = principalResolverForReactor(reactor, "rootOrSameAuthor");
    const oldInput = reactor.snapshot();
    expect(resultCanonicalHex(evalPrincipalTerm(term, oldInput, 6, fast))).toBe(
      resultCanonicalHex(
        evalPrincipalTerm(term, oldInput, 6, principalResolver("rootOrSameAuthor")),
      ),
    );
    expect(reactor.ingest(named.get("dataUser")!)).toEqual({ status: "accepted" });
    expect(() => evalPrincipalTerm(term, oldInput, 6, fast)).toThrow(/input differs/);
    const current = reactor.snapshot();
    expect(resultCanonicalHex(evalPrincipalTerm(term, current, 6, fast))).toBe(
      resultCanonicalHex(
        evalPrincipalTerm(term, current, 6, principalResolver("rootOrSameAuthor")),
      ),
    );
  });
});

// Issue #242: the read listed every delegation path, so its cost grew as a factorial of the
// delegation count. It now lists one path for each final edge (SPEC-14 §4).
describe("principal authority reads stay bounded (SPEC-14 §4, issue #242)", () => {
  const seed = (n: number) => n.toString(16).padStart(2, "0").repeat(32);
  const rootSeed = seed(1);
  const root = authorForSeed(rootSeed);
  const delegation = (signer: string, key: string, t: number): Delta =>
    signClaims(
      {
        timestamp: t,
        validFrom: 0,
        author: authorForSeed(signer),
        pointers: [
          {
            role: "principal",
            target: { kind: "entity", entity: { id: root, context: "rhizomatic.principal" } },
          },
          { role: "kind", target: { kind: "primitive", value: "delegation" } },
          { role: "key", target: { kind: "primitive", value: key } },
          { role: "scope", target: { kind: "primitive", value: "app" } },
          { role: "delegable", target: { kind: "primitive", value: true } },
        ],
      },
      signer,
    );
  const options = {
    at: 10,
    now: 10,
    scope: "app",
    scopePolicy: "exact",
    suppression: "sameAuthor",
  } as const;
  const reactorOf = (deltas: readonly Delta[]): Reactor => {
    const reactor = new Reactor();
    for (const delta of deltas) expect(reactor.ingest(delta)).toEqual({ status: "accepted" });
    return reactor;
  };
  const sortedPaths = (paths: string[][]): string[][] =>
    paths.sort((left, right) => {
      for (let i = 0; i < Math.min(left.length, right.length); i++) {
        if (left[i] !== right[i]) return left[i]! < right[i]! ? -1 : 1;
      }
      return left.length - right.length;
    });

  it("lists one path for each self-delegation of a delegate", () => {
    // The old read listed floor(e * m!) paths here: 326 at m = 5, about 10^62 at m = 48.
    const delegate = authorForSeed(seed(2));
    for (const m of [5, 48]) {
      const grant = delegation(rootSeed, delegate, 1);
      const selves = Array.from({ length: m }, (_, i) => delegation(seed(2), delegate, 100 + i));
      const reactor = reactorOf([grant, ...selves]);
      const result = resolvePrincipal(reactor, root, delegate, options);
      expect(result.authorized).toBe(true);
      expect(result.delegable).toBe(true);
      expect(result.authors).toEqual([root, delegate].sort());
      expect(result.authorityPaths).toEqual(
        sortedPaths([[grant.id], ...selves.map((self) => [grant.id, self.id])]),
      );
      expect(authorsForPrincipal(reactor, root, options)).toEqual([root, delegate].sort());
    }
  });

  it("lists one path for each final edge of a ladder of doubled edges", () => {
    // The old read listed 2^(n-1) paths to the last key: 16384 at n = 15, 2^39 at n = 40.
    for (const n of [5, 40]) {
      const key = (i: number) => authorForSeed(seed(10 + i));
      const deltas = [delegation(rootSeed, key(1), 1)];
      for (let i = 1; i < n; i++) {
        deltas.push(delegation(seed(10 + i), key(i + 1), 2 * i));
        deltas.push(delegation(seed(10 + i), key(i + 1), 2 * i + 1));
      }
      const reactor = reactorOf(deltas);
      const result = resolvePrincipal(reactor, root, key(n), options);
      expect(result.authorized).toBe(true);
      expect(result.authorityPaths).toHaveLength(2);
      // Both paths share one witness prefix: at each rung, the edge with the lesser id.
      const prefix = [deltas[0]!.id];
      for (let i = 1; i < n - 1; i++) {
        const [a, b] = [deltas[2 * i - 1]!.id, deltas[2 * i]!.id];
        prefix.push(a < b ? a : b);
      }
      const last = [deltas[2 * n - 3]!.id, deltas[2 * n - 2]!.id];
      expect(result.authorityPaths).toEqual(sortedPaths(last.map((id) => [...prefix, id])));
      const everyKey = Array.from({ length: n }, (_, i) => key(i + 1));
      expect(authorsForPrincipal(reactor, root, options)).toEqual([root, ...everyKey].sort());
    }
  });
});
