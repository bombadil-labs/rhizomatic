import { describe, expect, it } from "vitest";
import {
  DerivationHost,
  derivedClaims,
  verifyPureDerivation,
  type BindingSpec,
  type DerivedFn,
} from "../packages/command/src/derivation/derivation.js";
import { Reactor } from "../packages/peer/src/reactor/reactor.js";
import { makeDelta, makeNegationClaims } from "../packages/algebra/src/delta/set.js";
import { authorForSeed, signClaims, verifyDelta } from "../packages/algebra/src/delta/sign.js";
import { encode } from "../packages/algebra/src/delta/cbor.js";
import { bytesToHex, contentAddress } from "../packages/algebra/src/delta/hash.js";
import { hviewCanonicalHex, hviewToCbor } from "../packages/algebra/src/algebra/hview.js";
import { parseTerm } from "../packages/algebra/src/syntax/term-json.js";
import { VOCAB_PREFIX } from "../packages/algebra/src/schema-load/schema-deltas.js";
import { SchemaRegistry } from "../packages/algebra/src/schema/schema.js";
import type { Claims, Delta, HView, Pointer, Schema } from "../src/index.js";

const DERIVED_SEED = "0d".repeat(32);
// A fixed clock: the time of a suspension annotation (SPEC-7 §6).
const NOW = 1_700_000_000_000;
const CLOCK = (): number => NOW;
const MOVIE = "movie:matrix";
const ONE_RATING_FROM = "1e203c9cea892f3cb4a24753a9bd105c989b4e896503221ef124cf6e71bc1448e3a8";
const SUPERSEDE_NEGATION_ID =
  "1e201bbb252eca7b6322e36c384863f25b67deea9cdd1aba2595309f0d3d3fa420bf";
const REFUSAL_NOTICE_ID = "1e203b905adfb2e95f42ee18f085cb2dea6ae89e3427531cb8c651f8772759c6631f";

// The watched materialization: everything pointing at the root, by target-context.
const movieBody = parseTerm({
  op: "group",
  key: "byTargetContext",
  in: {
    op: "select",
    pred: { hasPointer: { targetEntity: { var: "root" } } },
    in: { op: "mask", policy: "drop", in: "input" },
  },
});

// The fixture derived function: average the numeric "value" payloads of the rating property,
// emit one claim filing under derived:avgRating at the root.
const avgRating: DerivedFn = (view: HView, root: string): Pointer[][] => {
  const ratings = (view.props.get("rating") ?? [])
    .flatMap((e) => e.delta.claims.pointers)
    .filter((p) => p.role === "value" && p.target.kind === "primitive")
    .map((p) => (p.target as { value: unknown }).value)
    .filter((v): v is number => typeof v === "number");
  if (ratings.length === 0) return [];
  const avg = ratings.reduce((a, b) => a + b, 0) / ratings.length;
  return [
    [
      {
        role: "subject",
        target: { kind: "entity", entity: { id: root, context: "derived:avgRating" } },
      },
      { role: "value", target: { kind: "primitive", value: avg } },
    ],
  ];
};

const spec: BindingSpec = {
  name: "binding:avgRating",
  fnId: "fn:avgRating",
  materialization: "movie",
  pure: true,
  budget: 10,
  emit: "supersede",
};

const ratingClaim = (ts: number, author: string, value: number): Claims => ({
  timestamp: ts,
  validFrom: ts,
  author,
  pointers: [
    { role: "subject", target: { kind: "entity", entity: { id: MOVIE, context: "rating" } } },
    { role: "value", target: { kind: "primitive", value } },
  ],
});

function world(): { host: DerivationHost; author: string } {
  const reactor = new Reactor();
  reactor.register("movie", movieBody, [MOVIE], 1_000_000_000_000_000);
  const host = new DerivationHost(reactor, CLOCK);
  const author = host.install(spec, avgRating, DERIVED_SEED);
  return { host, author };
}

describe("derivation (SPEC-7, ERRATA-7)", () => {
  it("a pure derived author computes, signs, and writes back with full provenance", () => {
    const { host, author } = world();
    host.ingest(makeDelta(ratingClaim(1, "did:key:zA", 8)));
    host.ingest(makeDelta(ratingClaim(2, "did:key:zB", 9)));
    const view = host.reactor.materializedView("movie", MOVIE)!;
    const derivedEntries = view.props.get("derived:avgRating") ?? [];
    expect(derivedEntries).toHaveLength(1);
    const emitted = derivedEntries[0]!.delta;
    expect(emitted.claims.author).toBe(author);
    const value = emitted.claims.pointers.find((p) => p.role === "value");
    expect(value?.target.kind === "primitive" && value.target.value).toBe(8.5);
    // provenance: by / from / under (SPEC-7 §5)
    for (const suffix of ["by", "from", "under"]) {
      expect(
        emitted.claims.pointers.some((p) => p.role === `${VOCAB_PREFIX}.derived.${suffix}`),
      ).toBe(true);
    }
  });

  it("supersede: a new input negates the prior verdict; exactly one live claim", () => {
    const { host } = world();
    host.ingest(makeDelta(ratingClaim(1, "did:key:zA", 8)));
    const first = host.reactor.materializedView("movie", MOVIE)!.props.get("derived:avgRating")![0]!
      .delta;
    host.ingest(makeDelta(ratingClaim(2, "did:key:zB", 9)));
    const entries = host.reactor.materializedView("movie", MOVIE)!.props.get("derived:avgRating")!;
    // mask(drop) in the schema: the superseded claim is suppressed, only the new average lives
    expect(entries).toHaveLength(1);
    expect(entries[0]!.delta.id).not.toBe(first.id);
    expect(host.reactor.negationsOf(first.id)).toHaveLength(1);
  });

  it("supersede: with two live priors, a nested ingest during the first negation negates the second prior, once, over the view it read", () => {
    const reads: string[] = [];
    const two: DerivedFn = (view, root) => {
      reads.push(contentAddress(encode(hviewToCbor(view))));
      const n = (view.props.get("rating") ?? []).length;
      return ["a", "b"].map((tag) => [
        {
          role: "subject",
          target: { kind: "entity", entity: { id: root, context: "derived:avgRating" } },
        },
        { role: "value", target: { kind: "primitive", value: `${tag}:${n}` } },
      ]);
    };
    const reactor = new Reactor();
    reactor.register("movie", movieBody, [MOVIE], 1_000_000_000_000_000);
    const host = new DerivationHost(reactor, CLOCK);
    host.install(spec, two, DERIVED_SEED);
    host.ingest(makeDelta(ratingClaim(1, "did:key:zA", 8)));
    const [p1, p2] = reactor
      .materializedView("movie", MOVIE)!
      .props.get("derived:avgRating")!
      .map((e) => e.delta.id);
    const negationsOf = (id: string) =>
      [...reactor.snapshot()].filter((d) =>
        d.claims.pointers.some(
          (p) =>
            p.role === "negates" && p.target.kind === "delta" && p.target.deltaRef.delta === id,
        ),
      );
    let nested = 0;
    reactor.subscribeRaw(() => {
      if (nested > 0 || negationsOf(p1!).length + negationsOf(p2!).length !== 1) return;
      nested += 1;
      host.ingest(makeDelta(ratingClaim(3, "did:key:zC", 7)));
    });
    host.ingest(makeDelta(ratingClaim(2, "did:key:zB", 9)));
    expect(nested).toBe(1);
    expect(reads).toHaveLength(3);
    const from = (d: Delta) =>
      d.claims.pointers.find((p) => p.role === `${VOCAB_PREFIX}.derived.from`)?.target;
    expect(negationsOf(p1!)).toHaveLength(1);
    expect(negationsOf(p2!)).toHaveLength(1);
    expect([from(negationsOf(p1!)[0]!), from(negationsOf(p2!)[0]!)]).toEqual(
      expect.arrayContaining([
        { kind: "primitive", value: reads[1] },
        { kind: "primitive", value: reads[2] },
      ]),
    );
  });

  for (const emit of ["supersede", { keyed: ["derived:avgRating"] }] as const) {
    it(`${typeof emit === "string" ? emit : "keyed"}: a raw subscriber that ingests during the policy negation gets no second negation of the same prior`, () => {
      const reactor = new Reactor();
      reactor.register("movie", movieBody, [MOVIE], 1_000_000_000_000_000);
      const host = new DerivationHost(reactor, CLOCK);
      host.install({ ...spec, emit }, avgRating, DERIVED_SEED);
      host.ingest(makeDelta(ratingClaim(1, "did:key:zA", 8)));
      const first = reactor.materializedView("movie", MOVIE)!.props.get("derived:avgRating")![0]!
        .delta;
      let nested = 0;
      reactor.subscribeRaw((delta) => {
        const negatesFirst = delta.claims.pointers.some(
          (p) =>
            p.role === "negates" &&
            p.target.kind === "delta" &&
            p.target.deltaRef.delta === first.id,
        );
        if (!negatesFirst || nested > 0) return;
        nested += 1;
        host.ingest(makeDelta(ratingClaim(3, "did:key:zC", 7)));
      });
      host.ingest(makeDelta(ratingClaim(2, "did:key:zB", 9)));
      expect(nested).toBe(1);
      expect(reactor.negationsOf(first.id)).toHaveLength(1);
      expect(host.isSuspended("binding:avgRating")).toBe(false);
    });
  }

  it("pure replay verification reproduces the emitted id (G5)", () => {
    const { host } = world();
    host.ingest(makeDelta(ratingClaim(1, "did:key:zA", 8)));
    const emitted = host.reactor
      .materializedView("movie", MOVIE)!
      .props.get("derived:avgRating")![0]!.delta;
    // The derived.from hash pins the input the function saw: the view WITHOUT the derived claim.
    const fromHash = (
      emitted.claims.pointers.find((p) => p.role === `${VOCAB_PREFIX}.derived.from`)!.target as {
        value: string;
      }
    ).value;
    // Rebuild the pre-emission view: a fresh reactor with only the base claim.
    const probe = new Reactor();
    probe.register("movie", movieBody, [MOVIE], 1_000_000_000_000_000);
    probe.ingest(makeDelta(ratingClaim(1, "did:key:zA", 8)));
    const viewHex = probe.materializedHex("movie", MOVIE)!;
    expect(contentAddress(encode(hviewToCbor(probe.materializedView("movie", MOVIE)!)))).toBe(
      fromHash,
    );
    const view = probe.materializedView("movie", MOVIE)!;
    expect(verifyPureDerivation(emitted, spec, avgRating, view, MOVIE, viewHex)).toBe(true);
    // a tampered function (off-by-one average) fails replay
    const wrongFn: DerivedFn = (v, r) =>
      avgRating(v, r).map((ptrs) =>
        ptrs.map((p) =>
          p.role === "value" && p.target.kind === "primitive" && typeof p.target.value === "number"
            ? { ...p, target: { kind: "primitive" as const, value: p.target.value + 1 } }
            : p,
        ),
      );
    expect(verifyPureDerivation(emitted, spec, wrongFn, view, MOVIE, viewHex)).toBe(false);
  });

  it("the loop guard prevents self-triggering; the budget suspends runaways observably", () => {
    const reactor = new Reactor();
    reactor.register("movie", movieBody, [MOVIE], 1_000_000_000_000_000);
    const host = new DerivationHost(reactor, CLOCK);
    // budget 2: the third trigger suspends
    const tight: BindingSpec = { ...spec, name: "binding:tight", budget: 2 };
    host.install(tight, avgRating, DERIVED_SEED);
    host.ingest(makeDelta(ratingClaim(1, "did:key:zA", 8))); // trigger 1
    host.ingest(makeDelta(ratingClaim(2, "did:key:zB", 9))); // trigger 2
    expect(host.isSuspended("binding:tight")).toBe(false);
    host.ingest(makeDelta(ratingClaim(3, "did:key:zC", 7))); // budget exceeded
    expect(host.isSuspended("binding:tight")).toBe(true);
    // the suspension is an observable, signed annotation in the rhizome
    const suspRole = `${VOCAB_PREFIX}.derived.suspended`;
    const suspended = [...host.reactor.snapshot()].some((d) =>
      d.claims.pointers.some((p) => p.role === suspRole),
    );
    expect(suspended).toBe(true);
    // and after suspension, no further emissions occur
    const before = host.reactor.size;
    host.ingest(makeDelta(ratingClaim(4, "did:key:zD", 6)));
    expect(host.reactor.size).toBe(before + 1); // only the base claim, no emission
  });
});

describe("derived.from carries the content hash of the input view (SPEC-7 §4, #168)", () => {
  const FROM = `${VOCAB_PREFIX}.derived.from`;
  const fromOf = (d: Delta): string =>
    (d.claims.pointers.find((p) => p.role === FROM)!.target as { value: string }).value;
  const emittedAfter = (
    values: number[],
    author = "did:key:z",
  ): { emitted: Delta; view: HView } => {
    const reactor = new Reactor();
    reactor.register("movie", movieBody, [MOVIE], 1_000_000_000_000_000);
    const host = new DerivationHost(reactor, CLOCK);
    let seen: HView | undefined;
    host.install(
      spec,
      (view, root) => {
        seen = view;
        return avgRating(view, root);
      },
      DERIVED_SEED,
    );
    values.forEach((v, i) => host.ingest(makeDelta(ratingClaim(i + 1, `${author}${i}`, v))));
    const emitted = host.reactor
      .materializedView("movie", MOVIE)!
      .props.get("derived:avgRating")![0]!.delta;
    return { emitted, view: seen! };
  };
  const hashOf = (view: HView): string => contentAddress(encode(hviewToCbor(view)));
  const handSigned = (author: string, substantive: readonly Pointer[], from: string): Delta =>
    signClaims(
      {
        timestamp: 0,
        validFrom: 0,
        author,
        pointers: [
          ...substantive,
          {
            role: `${VOCAB_PREFIX}.derived.by`,
            target: { kind: "entity", entity: { id: spec.fnId } },
          },
          { role: FROM, target: { kind: "primitive", value: from } },
          {
            role: `${VOCAB_PREFIX}.derived.under`,
            target: { kind: "entity", entity: { id: spec.name } },
          },
        ],
      },
      DERIVED_SEED,
    );
  const constant: DerivedFn = (_view, root) => [
    [
      { role: "subject", target: { kind: "entity", entity: { id: root, context: "derived:k" } } },
      { role: "value", target: { kind: "primitive", value: 1 } },
    ],
  ];

  it("the pointer equals contentAddress of the view's canonical bytes, 68 hex chars at any view size", () => {
    for (const values of [[8], [8, 9, 7, 6, 5, 4, 3, 2]]) {
      const { emitted, view } = emittedAfter(values);
      expect(fromOf(emitted)).toBe(hashOf(view));
      expect(fromOf(emitted)).toHaveLength(68);
    }
  });

  it("the pointer for the one-rating fixture view is the same literal in TS and Rust", () => {
    expect(fromOf(emittedAfter([8]).emitted)).toBe(ONE_RATING_FROM);
  });

  it("the derived claims hold neither the view's canonical hex nor the input author did:key:zInput0", () => {
    const { emitted, view } = emittedAfter([8], "did:key:zInput");
    const viewHex = hviewCanonicalHex(view);
    const authorHex = bytesToHex(new TextEncoder().encode("did:key:zInput0"));
    const claimText = JSON.stringify(emitted.claims);
    expect(fromOf(emitted)).toBe(hashOf(view));
    expect(viewHex.includes(authorHex)).toBe(true);
    expect(claimText.includes(viewHex)).toBe(false);
    expect(claimText.includes(authorHex)).toBe(false);
    expect(claimText.includes("did:key:zInput0")).toBe(false);
  });

  it("verifyPureDerivation accepts the honest delta and refuses one whose pointer names another view or the full hex", () => {
    const { emitted, view } = emittedAfter([8]);
    const viewHex = hviewCanonicalHex(view);
    expect(verifyPureDerivation(emitted, spec, avgRating, view, MOVIE, viewHex)).toBe(true);
    const [substantive] = avgRating(view, MOVIE);
    for (const pointer of [hashOf(emittedAfter([8, 9]).view), viewHex]) {
      const forged = handSigned(emitted.claims.author, substantive!, pointer);
      expect(verifyPureDerivation(forged, spec, avgRating, view, MOVIE, viewHex)).toBe(false);
    }
  });

  it("with two bindings on one view, the second binding's receipt verifies against the view it read", () => {
    const reactor = new Reactor();
    reactor.register("movie", movieBody, [MOVIE], 1_000_000_000_000_000);
    const host = new DerivationHost(reactor, CLOCK);
    host.install(spec, avgRating, DERIVED_SEED);
    const specB: BindingSpec = { ...spec, name: "binding:count", fnId: "fn:count", budget: 1 };
    const count: DerivedFn = (view, root) => [
      [
        {
          role: "subject",
          target: { kind: "entity", entity: { id: root, context: "derived:count" } },
        },
        { role: "value", target: { kind: "primitive", value: view.props.size } },
      ],
    ];
    let seenByB: HView | undefined;
    host.install(
      specB,
      (view, root) => {
        seenByB = view;
        return count(view, root);
      },
      "0e".repeat(32),
    );
    host.ingest(makeDelta(ratingClaim(1, "did:key:zA", 8)));
    expect(seenByB!.props.has("derived:avgRating")).toBe(true);
    const receipt = host.reactor.materializedView("movie", MOVIE)!.props.get("derived:count")![0]!
      .delta;
    expect(fromOf(receipt)).toBe(hashOf(seenByB!));
    expect(
      verifyPureDerivation(receipt, specB, count, seenByB!, MOVIE, hviewCanonicalHex(seenByB!)),
    ).toBe(true);
  });

  it("verifyPureDerivation refuses a hex that is not the canonical hex of the given view", () => {
    const { emitted, view } = emittedAfter([8]);
    const empty: HView = { id: MOVIE, props: new Map() };
    const receipt = handSigned(emitted.claims.author, constant(view, MOVIE)[0]!, hashOf(view));
    expect(
      verifyPureDerivation(receipt, spec, constant, view, MOVIE, hviewCanonicalHex(view)),
    ).toBe(true);
    expect(
      verifyPureDerivation(receipt, spec, constant, empty, MOVIE, hviewCanonicalHex(view)),
    ).toBe(false);
    expect(
      verifyPureDerivation(receipt, spec, constant, view, MOVIE, hviewCanonicalHex(empty)),
    ).toBe(false);
    const zeroBytes = handSigned(
      emitted.claims.author,
      constant(empty, MOVIE)[0]!,
      contentAddress(new Uint8Array()),
    );
    expect(verifyPureDerivation(zeroBytes, spec, constant, empty, MOVIE, "")).toBe(false);
  });

  it("verifyPureDerivation returns false, without a throw, for a view with an infinite timestamp", () => {
    const { emitted, view } = emittedAfter([8]);
    const [prop, entries] = [...view.props][0]!;
    const first = entries[0]!;
    const bad: HView = {
      id: view.id,
      props: new Map([
        [
          prop,
          [
            {
              ...first,
              delta: { ...first.delta, claims: { ...first.delta.claims, timestamp: Infinity } },
            },
            ...entries.slice(1),
          ],
        ],
      ]),
    };
    expect(
      verifyPureDerivation(emitted, spec, avgRating, bad, MOVIE, hviewCanonicalHex(view)),
    ).toBe(false);
  });

  it("verifyPureDerivation returns false, without a throw, for an expanded pointer whose reading has absentAs Infinity [gap: Rust panics on this input, rhizomatic#181]", () => {
    const { emitted, view } = emittedAfter([8]);
    const [prop, entries] = [...view.props][0]!;
    const first = entries[0]!;
    const reading: Schema = {
      props: new Map(),
      default: {
        kind: "absentAs",
        constant: Infinity,
        then: { kind: "pick", order: { kind: "lexById" } },
      },
    };
    const bad: HView = {
      id: view.id,
      props: new Map([
        [
          prop,
          [
            {
              ...first,
              expanded: new Map([[0, { id: MOVIE, props: new Map() }]]),
              readings: new Map([[0, reading]]),
            },
            ...entries.slice(1),
          ],
        ],
      ]),
    };
    expect(
      verifyPureDerivation(emitted, spec, avgRating, bad, MOVIE, hviewCanonicalHex(view)),
    ).toBe(false);
  });

  it("verifyPureDerivation refuses malformed view hex: a trailing f, a newline, zz, a 0x prefix", () => {
    const { emitted, view } = emittedAfter([8]);
    const hex = hviewCanonicalHex(view);
    const aligned = (hex.match(/^(?:..)*?00/)?.[0].length ?? 0) - 2;
    expect(aligned).toBeGreaterThanOrEqual(0);
    const zz = hex.slice(0, aligned) + "zz" + hex.slice(aligned + 2);
    for (const bad of [hex + "f", hex + "\n", zz, "0x" + hex]) {
      expect(verifyPureDerivation(emitted, spec, avgRating, view, MOVIE, bad)).toBe(false);
    }
  });

  it("derivedClaims hashes the view hex it is given, accepts both cases, and throws on malformed hex", () => {
    const { emitted, view } = emittedAfter([8]);
    const hex = hviewCanonicalHex(view);
    const [substantive] = avgRating(view, MOVIE);
    const fromIn = (c: Claims): unknown =>
      (c.pointers.find((p) => p.role === FROM)!.target as { value: unknown }).value;
    const claims = derivedClaims(spec, emitted.claims.author, substantive!, hex);
    expect(fromIn(claims)).toBe(hashOf(view));
    expect(
      fromIn(derivedClaims(spec, emitted.claims.author, substantive!, hex.toUpperCase())),
    ).toBe(hashOf(view));
    for (const bad of [hex + "f", hex + "\n", "zz" + hex, "0x" + hex]) {
      expect(() => derivedClaims(spec, emitted.claims.author, substantive!, bad)).toThrow();
    }
  });

  it("a view with one more input delta gives a different pointer of the same length", () => {
    const one = fromOf(emittedAfter([8]).emitted);
    const two = fromOf(emittedAfter([8, 9]).emitted);
    expect(two).not.toBe(one);
    expect(two).toHaveLength(one.length);
  });
});

describe("a function output may not use a reserved rhizomatic. role (SPEC-7 §9, #177)", () => {
  const FROM = `${VOCAB_PREFIX}.derived.from`;
  const SUSPENDED = `${VOCAB_PREFIX}.derived.suspended`;
  const REFUSED = `${VOCAB_PREFIX}.derived.refused`;
  const BAD_SEED = "0e".repeat(32);
  const INVOICE = "invoice:x";
  const badSpec: BindingSpec = { ...spec, name: "binding:bad", fnId: "fn:bad" };
  const marked =
    (role: string, value: string): DerivedFn =>
    () => [
      [
        {
          role: "subject",
          target: { kind: "entity", entity: { id: INVOICE, context: "derived:bad" } },
        },
        { role, target: { kind: "primitive", value } },
      ],
    ];
  const run = (role: string) => {
    const reactor = new Reactor();
    reactor.register("movie", movieBody, [MOVIE, INVOICE], 1_000_000_000_000_000);
    const host = new DerivationHost(reactor, CLOCK);
    host.install(spec, avgRating, DERIVED_SEED);
    const bad = host.install(badSpec, marked(role, "invoice:source"), BAD_SEED);
    host.ingest(makeDelta(ratingClaim(1, "did:key:zA", 8)));
    const view = reactor.materializedView("movie", MOVIE)!;
    const invoice = reactor.materializedView("movie", INVOICE);
    return { host, reactor, bad, view, invoice };
  };

  for (const role of [
    FROM,
    `${VOCAB_PREFIX}.derived.by`,
    `${VOCAB_PREFIX}.txn.x`,
    `${VOCAB_PREFIX}.aliases`,
  ]) {
    it(`the host refuses ${role}, suspends the binding, names the role, and a bystander binding's emission survives`, () => {
      const { host, reactor, bad, view, invoice } = run(role);
      expect(invoice?.props.has("derived:bad") ?? false).toBe(false);
      expect(host.isSuspended("binding:bad")).toBe(true);
      const store = [...reactor.snapshot()];
      expect(
        store.some((d) =>
          d.claims.pointers.some(
            (p) =>
              p.role === role &&
              p.target.kind === "primitive" &&
              p.target.value === "invoice:source",
          ),
        ),
      ).toBe(false);
      expect(store.some((d) => d.claims.pointers.filter((p) => p.role === FROM).length > 1)).toBe(
        false,
      );
      const notice = store.filter(
        (d) => d.claims.author === bad && d.claims.pointers.some((p) => p.role === SUSPENDED),
      );
      expect(notice).toHaveLength(1);
      expect(notice[0]!.claims.pointers).toEqual([
        {
          role: SUSPENDED,
          target: { kind: "entity", entity: { id: "binding:bad", context: "suspensions" } },
        },
        { role: REFUSED, target: { kind: "primitive", value: role } },
      ]);
      expect(host.isSuspended("binding:avgRating")).toBe(false);
      const bystander = view.props.get("derived:avgRating") ?? [];
      expect(bystander).toHaveLength(1);
      const value = bystander[0]!.delta.claims.pointers.find((p) => p.role === "value");
      expect(value?.target.kind === "primitive" && value.target.value).toBe(8);
    });
  }

  it("the refusal notice for rhizomatic.derived.from has the same id in TS and Rust", () => {
    const { reactor, bad } = run(FROM);
    const notice = [...reactor.snapshot()].find(
      (d) => d.claims.author === bad && d.claims.pointers.some((p) => p.role === REFUSED),
    );
    expect(notice?.id).toBe(REFUSAL_NOTICE_ID);
  });

  for (const role of [`${VOCAB_PREFIX}.alias.fragment`, "value"]) {
    it(`the host accepts ${role} in a function output and the delta is in the store`, () => {
      const { host, reactor, bad, invoice } = run(role);
      expect(host.isSuspended("binding:bad")).toBe(false);
      expect(
        [...reactor.snapshot()].some(
          (d) => d.claims.author === bad && d.claims.pointers.some((p) => p.role === role),
        ),
      ).toBe(true);
      const entries = invoice?.props.get("derived:bad") ?? [];
      expect(entries).toHaveLength(1);
      expect(
        entries[0]!.delta.claims.pointers.some(
          (p) =>
            p.role === role && p.target.kind === "primitive" && p.target.value === "invoice:source",
        ),
      ).toBe(true);
      expect(entries[0]!.delta.claims.pointers.filter((p) => p.role === FROM)).toHaveLength(1);
    });
  }

  it("verifyPureDerivation refuses a receipt with two rhizomatic.derived.from pointers, whether the first holds a foreign value or the genuine hash", () => {
    const { view } = run("value");
    const viewHex = hviewCanonicalHex(view);
    const hash = contentAddress(encode(hviewToCbor(view)));
    const author = authorForSeed(DERIVED_SEED);
    for (const first of ["invoice:source", hash]) {
      const fn: DerivedFn = (_v, root) => [
        [
          {
            role: "subject",
            target: { kind: "entity", entity: { id: root, context: "derived:k" } },
          },
          { role: FROM, target: { kind: "primitive", value: first } },
        ],
      ];
      const [substantive] = fn(view, MOVIE);
      const receipt = signClaims(derivedClaims(spec, author, substantive!, viewHex), DERIVED_SEED);
      expect(receipt.claims.pointers.filter((p) => p.role === FROM)).toHaveLength(2);
      expect(verifyPureDerivation(receipt, spec, fn, view, MOVIE, viewHex)).toBe(false);
    }
  });
  it("the host signs the role it checked: a role getter that changes its answer cannot add a second rhizomatic.derived.from", () => {
    const shifting: DerivedFn = () => {
      let reads = 0;
      const pointer = {
        get role() {
          reads += 1;
          return reads === 1 ? "value" : FROM;
        },
        target: { kind: "primitive", value: "invoice:source" },
      } as Pointer;
      return [
        [
          {
            role: "subject",
            target: { kind: "entity", entity: { id: INVOICE, context: "derived:bad" } },
          },
          pointer,
        ],
      ];
    };
    const reactor = new Reactor();
    reactor.register("movie", movieBody, [MOVIE, INVOICE], 1_000_000_000_000_000);
    const host = new DerivationHost(reactor, CLOCK);
    const bad = host.install(badSpec, shifting, BAD_SEED);
    host.ingest(makeDelta(ratingClaim(1, "did:key:zA", 8)));
    const emitted = [...reactor.snapshot()].filter(
      (d) => d.claims.author === bad && d.claims.pointers.some((p) => p.role === "subject"),
    );
    expect(emitted).toHaveLength(1);
    expect(emitted[0]!.claims.pointers.map((p) => p.role)).toEqual([
      "subject",
      "value",
      `${VOCAB_PREFIX}.derived.by`,
      FROM,
      `${VOCAB_PREFIX}.derived.under`,
    ]);
    expect(host.isSuspended("binding:bad")).toBe(false);
  });

  it("rhizomatic.derived.from names the view as given to the function, when the function changes the view in place", () => {
    let given = "";
    const mutating: DerivedFn = (view) => {
      given = contentAddress(encode(hviewToCbor(view)));
      (view.props as Map<string, unknown>).delete("rating");
      return [
        [
          {
            role: "subject",
            target: { kind: "entity", entity: { id: INVOICE, context: "derived:bad" } },
          },
          { role: "value", target: { kind: "primitive", value: 1 } },
        ],
      ];
    };
    const reactor = new Reactor();
    reactor.register("movie", movieBody, [MOVIE, INVOICE], 1_000_000_000_000_000);
    const host = new DerivationHost(reactor, CLOCK);
    const bad = host.install(badSpec, mutating, BAD_SEED);
    host.ingest(makeDelta(ratingClaim(1, "did:key:zA", 8)));
    const emitted = [...reactor.snapshot()].filter(
      (d) => d.claims.author === bad && d.claims.pointers.some((p) => p.role === "subject"),
    );
    expect(emitted).toHaveLength(1);
    const from = emitted[0]!.claims.pointers.find((p) => p.role === FROM);
    expect(given).toHaveLength(68);
    expect(from?.target).toEqual({ kind: "primitive", value: given });
  });
  it("the host reads each output list once, through its iterator: a pointer that only the iterator yields is checked, and a reordered output still replays", () => {
    const subject = (id: string): Pointer => ({
      role: "subject",
      target: { kind: "entity", entity: { id, context: "derived:bad" } },
    });
    const hidden: DerivedFn = () => {
      const list: Pointer[] = [subject(INVOICE)];
      const extra: Pointer = { role: FROM, target: { kind: "primitive", value: "invoice:source" } };
      Object.defineProperty(list, Symbol.iterator, {
        value: () => [subject(INVOICE), extra][Symbol.iterator](),
      });
      return [list];
    };
    const reversed: DerivedFn = (_view, root) => {
      const list: Pointer[] = [
        subject(root),
        { role: "value", target: { kind: "primitive", value: 1 } },
      ];
      Object.defineProperty(list, Symbol.iterator, {
        value: () => [list[1]!, list[0]!][Symbol.iterator](),
      });
      return [list];
    };
    const start = (fn: DerivedFn) => {
      const reactor = new Reactor();
      reactor.register("movie", movieBody, [MOVIE, INVOICE], 1_000_000_000_000_000);
      const host = new DerivationHost(reactor, CLOCK);
      const bad = host.install(badSpec, fn, BAD_SEED);
      host.ingest(makeDelta(ratingClaim(1, "did:key:zA", 8)));
      const own = [...reactor.snapshot()].filter((d) => d.claims.author === bad);
      return { host, own };
    };

    const a = start(hidden);
    expect(a.host.isSuspended("binding:bad")).toBe(true);
    expect(a.own.some((d) => d.claims.pointers.some((p) => p.role === "subject"))).toBe(false);
    expect(
      a.own.some((d) =>
        d.claims.pointers.some(
          (p) => p.role === REFUSED && p.target.kind === "primitive" && p.target.value === FROM,
        ),
      ),
    ).toBe(true);

    const b = start(reversed);
    expect(b.host.isSuspended("binding:bad")).toBe(false);
    const emitted = b.own.filter((d) => d.claims.pointers.some((p) => p.role === "subject"));
    expect(emitted).toHaveLength(1);
    expect(emitted[0]!.claims.pointers.slice(0, 2).map((p) => p.role)).toEqual([
      "value",
      "subject",
    ]);
    const probe = new Reactor();
    probe.register("movie", movieBody, [MOVIE], 1_000_000_000_000_000);
    probe.ingest(makeDelta(ratingClaim(1, "did:key:zA", 8)));
    expect(
      verifyPureDerivation(
        emitted[0]!,
        badSpec,
        reversed,
        probe.materializedView("movie", MOVIE)!,
        MOVIE,
        probe.materializedHex("movie", MOVIE)!,
      ),
    ).toBe(true);
  });
  it("the host skips an empty slot of the output list and still refuses the reserved role beside it", () => {
    const sparse: DerivedFn = () => {
      const output = new Array<Pointer[]>(2);
      output[0] = [{ role: FROM, target: { kind: "primitive", value: 1 } }];
      return output;
    };
    const reactor = new Reactor();
    reactor.register("movie", movieBody, [MOVIE, INVOICE], 1_000_000_000_000_000);
    const host = new DerivationHost(reactor, CLOCK);
    host.install(spec, avgRating, DERIVED_SEED);
    host.install(badSpec, sparse, BAD_SEED);
    expect(host.ingest(makeDelta(ratingClaim(1, "did:key:zA", 8))).status).toBe("accepted");
    expect(host.isSuspended("binding:bad")).toBe(true);
    expect(host.isSuspended("binding:avgRating")).toBe(false);
  });
});

describe("a policy negation carries the three provenance pointers (SPEC-7 §5, #180)", () => {
  const P = (suffix: string): string => `${VOCAB_PREFIX}.derived.${suffix}`;
  const hashOf = (view: HView): string => contentAddress(encode(hviewToCbor(view)));
  const negationsBy = (reactor: Reactor, author: string): Delta[] =>
    [...reactor.snapshot()].filter(
      (d) => d.claims.author === author && d.claims.pointers.some((p) => p.role === "negates"),
    );
  const provenance = (fnId: string, from: string, binding: string): Pointer[] => [
    { role: P("by"), target: { kind: "entity", entity: { id: fnId } } },
    { role: P("from"), target: { kind: "primitive", value: from } },
    { role: P("under"), target: { kind: "entity", entity: { id: binding } } },
  ];
  const negates = (id: string): Pointer => ({
    role: "negates",
    target: { kind: "delta", deltaRef: { delta: id } },
  });
  const supersedeWorld = (values: number[]) => {
    const reactor = new Reactor();
    reactor.register("movie", movieBody, [MOVIE], 1_000_000_000_000_000);
    const host = new DerivationHost(reactor, CLOCK);
    const seen: HView[] = [];
    const author = host.install(
      spec,
      (view, root) => {
        seen.push(view);
        return avgRating(view, root);
      },
      DERIVED_SEED,
    );
    const emitted: string[] = [];
    values.forEach((v, i) => {
      host.ingest(makeDelta(ratingClaim(i + 1, `did:key:z${i}`, v)));
      emitted.push(
        reactor.materializedView("movie", MOVIE)!.props.get("derived:avgRating")![0]!.delta.id,
      );
    });
    return { host, reactor, author, seen, emitted };
  };

  it("supersede: the negation on the second trigger carries by, from and under, and from names the view read in that trigger", () => {
    const { host, reactor, author, seen, emitted } = supersedeWorld([8, 9]);
    const negations = negationsBy(reactor, author);
    expect(negations).toHaveLength(1);
    expect(negations[0]!.claims.pointers).toEqual([
      ...provenance(spec.fnId, hashOf(seen[1]!), spec.name),
      negates(emitted[0]!),
    ]);
    expect(host.isSuspended(spec.name)).toBe(false);
    const live = reactor.materializedView("movie", MOVIE)!.props.get("derived:avgRating")!;
    expect(live.map((e) => e.delta.id)).toEqual([emitted[1]]);
    const value = live[0]!.delta.claims.pointers.find((p) => p.role === "value");
    expect(value?.target.kind === "primitive" && value.target.value).toBe(8.5);
  });

  it("supersede: the negation id is the same literal in TS and Rust", () => {
    const { reactor, author } = supersedeWorld([8, 9]);
    expect(negationsBy(reactor, author).map((d) => d.id)).toEqual([SUPERSEDE_NEGATION_ID]);
  });

  it("supersede: a replay of the same triggers over the same views gives the same negation id, and the copy dedupes", () => {
    const a = supersedeWorld([8, 9]);
    const b = supersedeWorld([8, 9]);
    const [na] = negationsBy(a.reactor, a.author);
    expect(negationsBy(b.reactor, b.author).map((d) => d.id)).toEqual([na!.id]);
    expect(b.reactor.ingest(na!).status).toBe("duplicate");
  });

  it("supersede: the host negates each prior once; a later trigger writes no second negation for an already negated prior", () => {
    const { reactor, author, emitted } = supersedeWorld([8, 9, 7]);
    const negations = negationsBy(reactor, author);
    expect(negations).toHaveLength(2);
    expect(reactor.negationsOf(emitted[0]!)).toHaveLength(1);
    expect(reactor.negationsOf(emitted[1]!)).toHaveLength(1);
    expect(reactor.negationsOf(emitted[2]!)).toHaveLength(0);
  });

  it("supersede: a function output that negates the prior stays distinct from the policy negation, and the next trigger negates it once", () => {
    const reactor = new Reactor();
    reactor.register("movie", movieBody, [MOVIE], 1_000_000_000_000_000);
    const host = new DerivationHost(reactor, CLOCK);
    const seen: HView[] = [];
    let fn: DerivedFn = avgRating;
    const author = host.install(
      spec,
      (view, root) => {
        seen.push(view);
        return fn(view, root);
      },
      DERIVED_SEED,
    );
    host.ingest(makeDelta(ratingClaim(1, "did:key:z0", 8)));
    const p = reactor.materializedView("movie", MOVIE)!.props.get("derived:avgRating")![0]!.delta
      .id;
    fn = () => [[negates(p)]];
    host.ingest(makeDelta(ratingClaim(2, "did:key:z1", 9)));
    const own = negationsBy(reactor, author).filter(
      (d) => d.claims.pointers[0]!.role === "negates",
    );
    expect(own).toHaveLength(1);
    expect(own[0]!.claims.pointers).toEqual([
      negates(p),
      ...provenance(spec.fnId, hashOf(seen[1]!), spec.name),
    ]);
    fn = () => [];
    host.ingest(makeDelta(ratingClaim(3, "did:key:z2", 7)));
    expect(reactor.negationsOf(own[0]!.id)).toHaveLength(1);
    expect(reactor.negationsOf(p)).toHaveLength(2);
    expect(
      reactor.materializedView("movie", MOVIE)!.props.get("derived:avgRating"),
    ).toBeUndefined();
  });
});

describe("keyed emission (G4): supersede per-subject", () => {
  const A = "movie:matrix";
  const B = "movie:speed";

  const verdictFn: DerivedFn = (view: HView, root: string): Pointer[][] => {
    const n = (view.props.get("rating") ?? []).length;
    if (n === 0) return [];
    return [
      [
        {
          role: "movie",
          target: { kind: "entity", entity: { id: root, context: "derived:verdict" } },
        },
        { role: "derived:verdict", target: { kind: "primitive", value: `rated:${n}` } },
      ],
    ];
  };

  const kspec: BindingSpec = {
    name: "binding:verdict",
    fnId: "fn:verdict",
    materialization: "movie",
    pure: true,
    budget: 10,
    emit: { keyed: ["derived:verdict"] },
  };

  it("negates only same-key priors; other subjects stay live", () => {
    const reactor = new Reactor();
    reactor.register("movie", movieBody, [A, B], 1_000_000_000_000_000);
    const host = new DerivationHost(reactor, CLOCK);
    const botAuthor = host.install(kspec, verdictFn, DERIVED_SEED);

    const rate = (movie: string, ts: number, value: number) =>
      host.ingest(
        makeDelta({
          timestamp: ts,
          validFrom: ts,
          author: "did:key:zA",
          pointers: [
            {
              role: "subject",
              target: { kind: "entity", entity: { id: movie, context: "rating" } },
            },
            { role: "value", target: { kind: "primitive", value } },
          ],
        }),
      );
    const verdictsAbout = (movie: string) =>
      reactor
        .arrivalLog()
        .filter(
          (d) =>
            d.claims.author === botAuthor &&
            !d.claims.pointers.some((p) => p.role === "negates") &&
            d.claims.pointers.some(
              (p) => p.target.kind === "entity" && p.target.entity.id === movie,
            ),
        );

    rate(A, 1, 8);
    const [va1] = verdictsAbout(A);
    expect(va1).toBeDefined();

    rate(B, 2, 9);
    const [vb1] = verdictsAbout(B);
    expect(vb1).toBeDefined();
    // B's arrival did not supersede A's verdict — different key.
    expect(reactor.negationsOf(va1!.id)).toHaveLength(0);

    rate(A, 3, 6);
    // A's first verdict superseded; B's untouched; A's second verdict live.
    expect(reactor.negationsOf(va1!.id)).toHaveLength(1);
    expect(reactor.negationsOf(vb1!.id)).toHaveLength(0);
    const va2 = verdictsAbout(A).find((d) => reactor.negationsOf(d.id).length === 0);
    expect(va2).toBeDefined();
  });
  it("keyed: the negation of a same-key prior carries by, from and under, and another subject's verdict stays live", () => {
    const reactor = new Reactor();
    reactor.register("movie", movieBody, [A, B], 1_000_000_000_000_000);
    const host = new DerivationHost(reactor, CLOCK);
    let seen: HView | undefined;
    const botAuthor = host.install(
      kspec,
      (view, root) => {
        seen = view;
        return verdictFn(view, root);
      },
      DERIVED_SEED,
    );
    const rate = (movie: string, ts: number) =>
      host.ingest(
        makeDelta({
          timestamp: ts,
          validFrom: ts,
          author: "did:key:zA",
          pointers: [
            {
              role: "subject",
              target: { kind: "entity", entity: { id: movie, context: "rating" } },
            },
            { role: "value", target: { kind: "primitive", value: ts } },
          ],
        }),
      );
    const verdictOf = (movie: string) =>
      reactor
        .materializedView("movie", movie)!
        .props.get("derived:verdict")!
        .map((e) => e.delta.id);
    rate(A, 1);
    const [va1] = verdictOf(A);
    rate(B, 2);
    const [vb1] = verdictOf(B);
    rate(A, 3);
    const read = contentAddress(encode(hviewToCbor(seen!)));
    const negations = [...reactor.snapshot()].filter(
      (d) => d.claims.author === botAuthor && d.claims.pointers.some((p) => p.role === "negates"),
    );
    expect(negations).toHaveLength(1);
    expect(negations[0]!.claims.pointers).toEqual([
      {
        role: `${VOCAB_PREFIX}.derived.by`,
        target: { kind: "entity", entity: { id: kspec.fnId } },
      },
      { role: `${VOCAB_PREFIX}.derived.from`, target: { kind: "primitive", value: read } },
      {
        role: `${VOCAB_PREFIX}.derived.under`,
        target: { kind: "entity", entity: { id: kspec.name } },
      },
      { role: "negates", target: { kind: "delta", deltaRef: { delta: va1 } } },
    ]);
    expect(host.isSuspended(kspec.name)).toBe(false);
    const liveA = verdictOf(A);
    expect(liveA).toHaveLength(1);
    expect(liveA[0]).not.toBe(va1);
    expect(verdictOf(B)).toEqual([vb1]);
    expect(reactor.negationsOf(vb1!)).toHaveLength(0);
  });
});

describe("a binding whose root is not the id of its view (#191)", () => {
  it("[gap: the function reads the binding root registry:slot; a receipt replays with that root and not with the view id movie:matrix]", () => {
    const SLOT = "registry:slot";
    const registry = SchemaRegistry.build([{ name: "Movie", alg: 1, body: movieBody }]);
    const reactor = new Reactor();
    const fixed = parseTerm({ op: "fix", schema: "Movie", entity: MOVIE });
    reactor.register("slot", fixed, [SLOT], 1_000_000_000_000_000, registry);
    const host = new DerivationHost(reactor, CLOCK);
    const slotSpec: BindingSpec = { ...spec, name: "binding:slot", materialization: "slot" };
    host.install(slotSpec, avgRating, DERIVED_SEED);
    host.ingest(makeDelta(ratingClaim(1, "did:key:zA", 8)));
    const [emitted] = reactor.byTarget(slotSpec.name).map((id) => reactor.get(id)!);
    expect(emitted).toBeDefined();
    const view = reactor.materializedView("slot", SLOT)!;
    expect(view.id).toBe(MOVIE);
    const hex = hviewCanonicalHex(view);
    expect(verifyPureDerivation(emitted!, slotSpec, avgRating, view, SLOT, hex)).toBe(true);
    expect(verifyPureDerivation(emitted!, slotSpec, avgRating, view, MOVIE, hex)).toBe(false);
  });
});

describe("keyed: two emissions share a key exactly when they hold the same pairs, each the same number of times (SPEC-7 §5, #189, #218)", () => {
  // Rust has the same cases, inputs and expected answers in derivation.rs, module keyed_key.
  const HIGH = "\u{10000}";
  const PRIVATE = "\u{E000}";
  const at = (id: string, context: string, role = "subject"): Pointer => ({
    role,
    target: { kind: "entity", entity: { id, context } },
  });
  // The ids, contexts and roles of each trigger's output; one emission per trigger. The answer is
  // the index of each earlier emission that each trigger negates.
  const CASES: {
    name: string;
    contexts: string[];
    outputs: Pointer[][];
    negated: number[][];
  }[] = [
    {
      name: "ids that hold U+0001 and U+0002, beside U+10000 and U+E000",
      contexts: ["c"],
      outputs: [
        [at(HIGH, "c"), at(PRIVATE, "c")],
        [at(`${HIGH}\u0001c\u0002${PRIVATE}`, "c")],
        [at(`${PRIVATE}\u0001c\u0002${HIGH}`, "c")],
        [at(PRIVATE, "c"), at(HIGH, "c")],
      ],
      negated: [[], [], [], [0]],
    },
    {
      name: "a context that holds U+0002 and U+0001",
      contexts: ["x", "y", "x\u0002b\u0001y"],
      outputs: [
        [at("a", "x"), at("b", "y")],
        [at("a", "x\u0002b\u0001y")],
        [at("b", "y"), at("a", "x")],
      ],
      negated: [[], [], [0]],
    },
    {
      name: "a repeated pair counts",
      contexts: ["c"],
      outputs: [
        [at("a", "c", "subject"), at("a", "c", "object")],
        [at("a", "c")],
        [at("a", "c")],
        [at("a", "c", "object"), at("a", "c", "subject")],
      ],
      negated: [[], [], [1], [0]],
    },
  ];

  // A restart before each trigger keys the priors by the reinstall path and the new emission by
  // the running path. Both runs give one answer only when the two paths agree.
  const run = (contexts: string[], outputs: Pointer[][], restart: boolean): number[][] => {
    const kspec: BindingSpec = {
      name: "binding:key",
      fnId: "fn:key",
      materialization: "movie",
      pure: true,
      budget: 10,
      emit: { keyed: contexts },
    };
    const reactor = new Reactor();
    reactor.register("movie", movieBody, [MOVIE], 1_000_000_000_000_000);
    let trigger = 0;
    const fn: DerivedFn = () => (trigger < outputs.length ? [outputs[trigger++]!] : []);
    let host = new DerivationHost(reactor, CLOCK);
    const author = host.install(kspec, fn, DERIVED_SEED);
    const emissions: string[] = [];
    const negated: number[][] = [];
    for (let i = 0; i < outputs.length; i++) {
      if (restart) {
        host = new DerivationHost(reactor, CLOCK);
        host.install(kspec, fn, DERIVED_SEED);
      }
      const before = new Set(reactor.byTarget(kspec.name));
      host.ingest(makeDelta(ratingClaim(i + 1, "did:key:zA", i)));
      const fresh = reactor
        .byTarget(kspec.name)
        .filter((id) => !before.has(id))
        .map((id) => reactor.get(id)!);
      expect(fresh.every((d) => d.claims.author === author)).toBe(true);
      const last = (d: Delta) => d.claims.pointers.at(-1)!;
      const emission = fresh.filter((d) => last(d).role !== "negates");
      expect(emission).toHaveLength(1);
      negated.push(
        fresh
          .filter((d) => last(d).role === "negates")
          .map((d) => {
            const t = last(d).target;
            return t.kind === "delta" ? emissions.indexOf(t.deltaRef.delta) : -1;
          }),
      );
      emissions.push(emission[0]!.id);
    }
    expect(trigger).toBe(outputs.length);
    return negated;
  };

  for (const c of CASES) {
    for (const restart of [false, true]) {
      it(`${c.name}, ${restart ? "with a restart before each trigger" : "on one host"}`, () => {
        expect(run(c.contexts, c.outputs, restart)).toEqual(c.negated);
      });
    }
  }

  it("the running host keys the signed id: an id getter that changes after signing does not change the key", () => {
    // TS only: a Rust function cannot return a getter.
    let reads = 0;
    const shifting = {
      get id() {
        reads += 1;
        return reads === 1 ? "a" : "z";
      },
      context: "c",
    };
    const outputs: Pointer[][] = [
      [{ role: "subject", target: { kind: "entity", entity: shifting } } as Pointer],
      [at("a", "c")],
    ];
    expect(run(["c"], outputs, false)).toEqual([[], [0]]);
    expect(reads).toBeGreaterThan(0);
  });
});

describe("a restarted host rebuilds its record of live emissions from the store (SPEC-7 §5, G8)", () => {
  const P = (suffix: string): string => `${VOCAB_PREFIX}.derived.${suffix}`;
  const SHOW = "show:x";
  const showSpec: BindingSpec = {
    ...spec,
    name: "binding:show",
    fnId: "fn:show",
    materialization: "show",
  };
  const rate = (host: DerivationHost, movie: string, ts: number, value: number) =>
    host.ingest(
      makeDelta({
        timestamp: ts,
        validFrom: ts,
        author: `did:key:z${ts}`,
        pointers: [
          { role: "subject", target: { kind: "entity", entity: { id: movie, context: "rating" } } },
          { role: "value", target: { kind: "primitive", value } },
        ],
      }),
    );
  const live = (reactor: Reactor, prop: string, root = MOVIE, mat = "movie"): string[] =>
    (reactor.materializedView(mat, root)!.props.get(prop) ?? []).map((e) => e.delta.id);
  const newReactor = (roots: string[] = [MOVIE]): Reactor => {
    const reactor = new Reactor();
    reactor.register("movie", movieBody, roots, 1_000_000_000_000_000);
    reactor.register("show", movieBody, [SHOW], 1_000_000_000_000_000);
    return reactor;
  };
  const bothBindings = (reactor: Reactor): { host: DerivationHost; a: string; b: string } => {
    const host = new DerivationHost(reactor, CLOCK);
    const a = host.install(spec, avgRating, DERIVED_SEED);
    const b = host.install(showSpec, avgRating, "0e".repeat(32));
    return { host, a, b };
  };

  it("supersede: after a restart, a new input negates the prior verdict once, with by, from, under and negates, and a bystander binding supersedes only its own claim; a delta of another author is not in the record", () => {
    const reactor = newReactor();
    const first = bothBindings(reactor);
    rate(first.host, MOVIE, 1, 8);
    rate(first.host, SHOW, 2, 4);
    const [e1] = live(reactor, "derived:avgRating");
    const [f1] = live(reactor, "derived:avgRating", SHOW, "show");
    const forged = signClaims(
      {
        timestamp: 0,
        validFrom: 0,
        author: authorForSeed("0f".repeat(32)),
        pointers: [{ role: P("under"), target: { kind: "entity", entity: { id: spec.name } } }],
      },
      "0f".repeat(32),
    );
    expect(reactor.ingest(forged).status).toBe("accepted");
    const { host, a, b } = bothBindings(reactor);
    rate(host, MOVIE, 3, 9);
    rate(host, SHOW, 4, 6);
    const negations = reactor.negationsOf(e1!).map((id) => reactor.get(id)!);
    expect(negations).toHaveLength(1);
    expect(negations[0]!.claims.author).toBe(a);
    expect(negations[0]!.claims.pointers.map((p) => p.role)).toEqual([
      P("by"),
      P("from"),
      P("under"),
      "negates",
    ]);
    const verdicts = live(reactor, "derived:avgRating");
    expect(verdicts).toHaveLength(1);
    expect(verdicts[0]).not.toBe(e1);
    const value = reactor.get(verdicts[0]!)!.claims.pointers.find((p) => p.role === "value");
    expect(value?.target.kind === "primitive" && value.target.value).toBe(8.5);
    expect(reactor.negationsOf(f1!).map((id) => reactor.get(id)!.claims.author)).toEqual([b]);
    const shows = live(reactor, "derived:avgRating", SHOW, "show");
    expect(shows).toHaveLength(1);
    expect(shows[0]).not.toBe(f1);
    expect(reactor.negationsOf(forged.id)).toEqual([]);
    for (const id of reactor.byTarget(showSpec.name)) {
      const byA = reactor.negationsOf(id).filter((n) => reactor.get(n)!.claims.author === a);
      expect(byA).toEqual([]);
    }
  });

  it("supersede: the policy negation after a restart has the same id as without a restart, the same literal in TS and Rust", () => {
    const reactor = newReactor();
    const host1 = new DerivationHost(reactor, CLOCK);
    host1.install(spec, avgRating, DERIVED_SEED);
    host1.ingest(makeDelta(ratingClaim(1, "did:key:z0", 8)));
    const [e1] = live(reactor, "derived:avgRating");
    const host2 = new DerivationHost(reactor, CLOCK);
    host2.install(spec, avgRating, DERIVED_SEED);
    host2.ingest(makeDelta(ratingClaim(2, "did:key:z1", 9)));
    expect(reactor.negationsOf(e1!)).toEqual([SUPERSEDE_NEGATION_ID]);
  });

  it("keyed: after a restart, a new verdict for subject A negates only A's prior, and B's prior stays live with zero negations", () => {
    const A = "movie:matrix";
    const B = "movie:speed";
    const kspec: BindingSpec = {
      ...spec,
      name: "binding:verdict",
      fnId: "fn:verdict",
      emit: { keyed: ["derived:verdict"] },
    };
    const verdictFn: DerivedFn = (view, root) => {
      const n = (view.props.get("rating") ?? []).length;
      if (n === 0) return [];
      return [
        [
          {
            role: "movie",
            target: { kind: "entity", entity: { id: root, context: "derived:verdict" } },
          },
          { role: "derived:verdict", target: { kind: "primitive", value: `rated:${n}` } },
        ],
      ];
    };
    const reactor = newReactor([A, B]);
    const host1 = new DerivationHost(reactor, CLOCK);
    host1.install(kspec, verdictFn, DERIVED_SEED);
    rate(host1, A, 1, 8);
    rate(host1, B, 2, 9);
    const [va1] = live(reactor, "derived:verdict", A);
    const [vb1] = live(reactor, "derived:verdict", B);
    const host2 = new DerivationHost(reactor, CLOCK);
    const bot = host2.install(kspec, verdictFn, DERIVED_SEED);
    rate(host2, A, 3, 6);
    const negations = reactor.negationsOf(va1!).map((id) => reactor.get(id)!);
    expect(negations).toHaveLength(1);
    expect(negations[0]!.claims.author).toBe(bot);
    expect(negations[0]!.claims.pointers.map((p) => p.role)).toEqual([
      P("by"),
      P("from"),
      P("under"),
      "negates",
    ]);
    const liveA = live(reactor, "derived:verdict", A);
    expect(liveA).toHaveLength(1);
    expect(liveA[0]).not.toBe(va1);
    expect(live(reactor, "derived:verdict", B)).toEqual([vb1]);
    expect(reactor.negationsOf(vb1!)).toHaveLength(0);
  });

  it("install on a second host writes nothing: the store holds the same 6 test deltas before and after", () => {
    const reactor = newReactor();
    const base = reactor.size;
    const first = bothBindings(reactor);
    rate(first.host, MOVIE, 1, 8);
    rate(first.host, SHOW, 2, 4);
    expect(reactor.size).toBe(base + 6);
    bothBindings(reactor);
    expect(reactor.size).toBe(base + 6);
  });

  it("supersede: after a restart and two more triggers, the host does not negate again an emission that the first host negated, nor that policy negation", () => {
    const reactor = newReactor();
    const host1 = new DerivationHost(reactor, CLOCK);
    host1.install(spec, avgRating, DERIVED_SEED);
    rate(host1, MOVIE, 1, 8);
    const [e1] = live(reactor, "derived:avgRating");
    rate(host1, MOVIE, 2, 9);
    const [e2] = live(reactor, "derived:avgRating");
    const [n1] = reactor.negationsOf(e1!);
    const host2 = new DerivationHost(reactor, CLOCK);
    host2.install(spec, avgRating, DERIVED_SEED);
    rate(host2, MOVIE, 3, 7);
    rate(host2, MOVIE, 4, 6);
    expect(reactor.negationsOf(e1!)).toEqual([n1]);
    expect(reactor.negationsOf(n1!)).toHaveLength(0);
    expect(reactor.negationsOf(e2!)).toHaveLength(1);
    expect(live(reactor, "derived:avgRating")).toHaveLength(1);
  });

  it("supersede: an emission that a third party negated stays in the record, and the next trigger negates it once, with and without a restart alike", () => {
    const run = (restart: boolean): string[] => {
      const reactor = newReactor();
      const host1 = new DerivationHost(reactor, CLOCK);
      host1.install(spec, avgRating, DERIVED_SEED);
      rate(host1, MOVIE, 1, 8);
      const [e1] = live(reactor, "derived:avgRating");
      const third = signClaims(
        {
          timestamp: 2,
          validFrom: 2,
          author: authorForSeed("0f".repeat(32)),
          pointers: [{ role: "negates", target: { kind: "delta", deltaRef: { delta: e1! } } }],
        },
        "0f".repeat(32),
      );
      expect(reactor.ingest(third).status).toBe("accepted");
      let host = host1;
      if (restart) {
        host = new DerivationHost(reactor, CLOCK);
        host.install(spec, avgRating, DERIVED_SEED);
      }
      rate(host, MOVIE, 3, 9);
      const negators = reactor.negationsOf(e1!).map((id) => reactor.get(id)!.claims.author);
      expect(negators.sort()).toEqual([third.claims.author, host.authorOf(spec.name)!].sort());
      return reactor.negationsOf(e1!);
    };
    expect(run(true)).toEqual(run(false));
  });

  it("keyed: a function emission that negates another subject's live verdict leaves that verdict in the record, and its next trigger negates it once, with and without a restart alike", () => {
    const run = (restart: boolean): string[] => {
      const A = "movie:matrix";
      const B = "movie:speed";
      const kspec: BindingSpec = {
        ...spec,
        name: "binding:verdict",
        fnId: "fn:verdict",
        emit: { keyed: ["derived:verdict"] },
      };
      const strike: { id?: string } = {};
      const verdictFn: DerivedFn = (view, root) => {
        const n = (view.props.get("rating") ?? []).length;
        if (n === 0) return [];
        const out: Pointer[] = [
          {
            role: "movie",
            target: { kind: "entity", entity: { id: root, context: "derived:verdict" } },
          },
          { role: "derived:verdict", target: { kind: "primitive", value: `rated:${n}` } },
        ];
        if (root === B && strike.id !== undefined) {
          out.push({ role: "negates", target: { kind: "delta", deltaRef: { delta: strike.id } } });
        }
        return [out];
      };
      const reactor = newReactor([A, B]);
      const host1 = new DerivationHost(reactor, CLOCK);
      host1.install(kspec, verdictFn, DERIVED_SEED);
      rate(host1, A, 1, 8);
      const [va1] = live(reactor, "derived:verdict", A);
      strike.id = va1!;
      rate(host1, B, 2, 9);
      const [vb1] = live(reactor, "derived:verdict", B);
      expect(reactor.negationsOf(va1!)).toEqual([vb1]);
      let host = host1;
      if (restart) {
        host = new DerivationHost(reactor, CLOCK);
        host.install(kspec, verdictFn, DERIVED_SEED);
      }
      rate(host, A, 3, 6);
      expect(reactor.negationsOf(va1!)).toHaveLength(2);
      const policy = reactor.negationsOf(va1!).filter((id) => id !== vb1);
      expect(reactor.get(policy[0]!)!.claims.pointers.at(-1)!.role).toBe("negates");
      expect(live(reactor, "derived:verdict", B)).toEqual([vb1]);
      return reactor.negationsOf(va1!);
    };
    expect(run(true)).toEqual(run(false));
  });

  it("supersede: an unsigned delta of the derived author that ends with derived.under is not in the rebuilt record, so the next trigger leaves it with zero negations", () => {
    const reactor = newReactor();
    const host1 = new DerivationHost(reactor, CLOCK);
    const a = host1.install(spec, avgRating, DERIVED_SEED);
    rate(host1, MOVIE, 1, 8);
    const [e1] = live(reactor, "derived:avgRating");
    const forged = makeDelta({
      timestamp: 0,
      validFrom: 0,
      author: a,
      pointers: [{ role: P("under"), target: { kind: "entity", entity: { id: spec.name } } }],
    });
    expect(reactor.ingest(forged).status).toBe("accepted");
    const host2 = new DerivationHost(reactor, CLOCK);
    host2.install(spec, avgRating, DERIVED_SEED);
    rate(host2, MOVIE, 2, 9);
    expect(reactor.negationsOf(forged.id)).toEqual([]);
    const negations = reactor.negationsOf(e1!).map((id) => reactor.get(id)!);
    expect(negations).toHaveLength(1);
    expect(negations[0]!.claims.author).toBe(a);
    expect(verifyDelta(negations[0]!)).toBe("verified");
    expect(negations[0]!.claims.pointers.map((p) => p.role)).toEqual([
      P("by"),
      P("from"),
      P("under"),
      "negates",
    ]);
  });

  it("supersede: an unsigned negation of the derived author does not remove the prior from the rebuilt record, so the host still signs one policy negation of it", () => {
    const reactor = newReactor();
    const host1 = new DerivationHost(reactor, CLOCK);
    const a = host1.install(spec, avgRating, DERIVED_SEED);
    rate(host1, MOVIE, 1, 8);
    const [e1] = live(reactor, "derived:avgRating");
    const forged = makeDelta({
      timestamp: 2,
      validFrom: 2,
      author: a,
      pointers: [{ role: "negates", target: { kind: "delta", deltaRef: { delta: e1! } } }],
    });
    expect(reactor.ingest(forged).status).toBe("accepted");
    const host2 = new DerivationHost(reactor, CLOCK);
    host2.install(spec, avgRating, DERIVED_SEED);
    rate(host2, MOVIE, 3, 9);
    const signed = reactor
      .negationsOf(e1!)
      .filter((id) => id !== forged.id)
      .map((id) => reactor.get(id)!);
    expect(signed).toHaveLength(1);
    expect(signed[0]!.claims.author).toBe(a);
    expect(verifyDelta(signed[0]!)).toBe("verified");
    expect(signed[0]!.claims.pointers.at(-1)!.role).toBe("negates");
    const verdicts = live(reactor, "derived:avgRating");
    expect(verdicts).toHaveLength(1);
    expect(verdicts[0]).not.toBe(e1);
    const value = reactor.get(verdicts[0]!)!.claims.pointers.find((p) => p.role === "value");
    expect(value?.target.kind === "primitive" && value.target.value).toBe(8.5);
  });
});

describe("several sources reach one binding through one composed HyperView (SPEC-7 §5)", () => {
  const FROM = `${VOCAB_PREFIX}.derived.from`;
  const UNDER = `${VOCAB_PREFIX}.derived.under`;
  const PAIR = "pair:ab";
  const COMPOSED_FROM = "1e204dea7a7e916a556455d702a65117c4adcc06345528a8410eaadec765bda93c1d";
  const groupAtRoot = {
    op: "group",
    key: "byTargetContext",
    in: {
      op: "select",
      pred: { hasPointer: { targetEntity: { var: "root" } } },
      in: { op: "mask", policy: "drop", in: "input" },
    },
  };
  const registry = SchemaRegistry.build([{ name: "Sensor", alg: 1, body: parseTerm(groupAtRoot) }]);
  const pairBody = parseTerm({
    op: "expand",
    role: { exact: "member" },
    schema: "Sensor",
    in: groupAtRoot,
  });
  const sumSpec: BindingSpec = {
    name: "binding:sum",
    fnId: "fn:sum",
    materialization: "pair",
    pure: true,
    budget: 10,
    emit: "supersede",
  };
  const readingsOf = (view: HView): number[] =>
    (view.props.get("members") ?? []).flatMap((entry) => {
      const at = entry.delta.claims.pointers.findIndex((p) => p.role === "member");
      return (entry.expanded?.get(at)?.props.get("reading") ?? [])
        .flatMap((r) => r.delta.claims.pointers)
        .filter((p) => p.role === "value" && p.target.kind === "primitive")
        .map((p) => (p.target as { value: unknown }).value)
        .filter((v): v is number => typeof v === "number");
    });
  const children = (view: HView) =>
    (view.props.get("members") ?? [])
      .map((entry) => {
        const at = entry.delta.claims.pointers.findIndex((p) => p.role === "member");
        const target = entry.delta.claims.pointers[at]!.target;
        const child = entry.expanded?.get(at);
        return {
          member: target.kind === "entity" ? target.entity.id : undefined,
          id: child?.id,
          readings: (child?.props.get("reading") ?? [])
            .flatMap((r) => r.delta.claims.pointers)
            .filter((p) => p.role === "value" && p.target.kind === "primitive")
            .map((p) => (p.target as { value: unknown }).value as number)
            .sort((a, b) => a - b),
        };
      })
      .sort((x, y) => String(x.member).localeCompare(String(y.member)));
  const sumAt =
    (subject: (root: string) => string): DerivedFn =>
    (view, root) => {
      const values = readingsOf(view);
      if (values.length === 0) return [];
      const total = values.reduce((a, b) => a + b);
      return [
        [
          {
            role: "subject",
            target: { kind: "entity", entity: { id: subject(root), context: "derived:sum" } },
          },
          { role: "value", target: { kind: "primitive", value: total } },
        ],
      ];
    };
  const sum = sumAt((root) => root);
  const elsewhere = sumAt(() => "total:ab");
  const plusOne =
    (fn: DerivedFn): DerivedFn =>
    (view, root) =>
      fn(view, root).map((pointers) =>
        pointers.map((p) =>
          p.role === "value" && p.target.kind === "primitive" && typeof p.target.value === "number"
            ? { ...p, target: { kind: "primitive" as const, value: p.target.value + 1 } }
            : p,
        ),
      );
  const reading = (ts: number, sensor: string, value: number): Delta =>
    makeDelta({
      timestamp: ts,
      validFrom: ts,
      author: "did:key:zSensor",
      pointers: [
        { role: "subject", target: { kind: "entity", entity: { id: sensor, context: "reading" } } },
        { role: "value", target: { kind: "primitive", value } },
      ],
    });
  const member = (ts: number, sensor: string): Delta =>
    makeDelta({
      timestamp: ts,
      validFrom: ts,
      author: "did:key:zOwner",
      pointers: [
        { role: "pair", target: { kind: "entity", entity: { id: PAIR, context: "members" } } },
        { role: "member", target: { kind: "entity", entity: { id: sensor, context: "pairs" } } },
      ],
    });
  const fromOf = (d: Delta): string =>
    (d.claims.pointers.find((p) => p.role === FROM)!.target as { value: string }).value;
  const valueOf = (d: Delta): unknown =>
    (d.claims.pointers.find((p) => p.role === "value")!.target as { value: unknown }).value;
  const hashOf = (view: HView): string => contentAddress(encode(hviewToCbor(view)));
  const composed = (fn: DerivedFn = sum) => {
    const reactor = new Reactor();
    reactor.register("pair", pairBody, [PAIR], 1_000_000_000_000_000, registry);
    const host = new DerivationHost(reactor, CLOCK);
    const seen: HView[] = [];
    const author = host.install(
      sumSpec,
      (view, root) => {
        seen.push(view);
        return fn(view, root);
      },
      DERIVED_SEED,
    );
    const base = [reading(1, "sensor:a", 2), reading(2, "sensor:b", 3)];
    for (const d of [...base, member(3, "sensor:a"), member(4, "sensor:b")]) host.ingest(d);
    const written = (last: string) =>
      reactor
        .byTarget(sumSpec.name)
        .map((id) => reactor.get(id)!)
        .filter((d) => d.claims.author === author && d.claims.pointers.at(-1)!.role === last);
    const live = () => reactor.materializedView("pair", PAIR)!.props.get("derived:sum") ?? [];
    return { reactor, host, author, seen, written, live };
  };

  it("the function reads both nested child views of the composed root and files their sum at the root", () => {
    const { seen, written, live } = composed();
    expect(seen.at(-1)!.id).toBe(PAIR);
    expect(children(seen.at(-1)!)).toEqual([
      { member: "sensor:a", id: "sensor:a", readings: [2] },
      { member: "sensor:b", id: "sensor:b", readings: [3] },
    ]);
    expect(written(UNDER).map(valueOf).sort()).toEqual([2, 5]);
    expect(written("negates")).toHaveLength(1);
    expect(live()).toHaveLength(1);
    expect(valueOf(live()[0]!.delta)).toBe(5);
  });

  it("a reading that points only at a composed child changes the composed view; the binding runs again and negates its prior once", () => {
    const { reactor, host, author, seen, written, live } = composed();
    const prior = live()[0]!.delta;
    const calls = seen.length;
    host.ingest(reading(5, "sensor:a", 10));
    expect(seen).toHaveLength(calls + 1);
    expect(children(seen.at(-1)!)).toEqual([
      { member: "sensor:a", id: "sensor:a", readings: [2, 10] },
      { member: "sensor:b", id: "sensor:b", readings: [3] },
    ]);
    expect(live()).toHaveLength(1);
    expect(valueOf(live()[0]!.delta)).toBe(15);
    const negations = reactor.negationsOf(prior.id).map((id) => reactor.get(id)!);
    expect(negations).toHaveLength(1);
    expect(negations[0]!.claims.author).toBe(author);
    expect(negations[0]!.claims.pointers.at(-1)!.role).toBe("negates");
    expect(
      written(UNDER)
        .map(valueOf)
        .sort((a, b) => Number(a) - Number(b)),
    ).toEqual([2, 5, 15]);
  });

  it("the receipt replays against the composed view, a wrong sum does not replay, and a new reading in one child changes derived.from", () => {
    const { host, seen, written } = composed(elsewhere);
    const emitted = (value: number) => written(UNDER).find((d) => valueOf(d) === value)!;
    const first = emitted(5);
    const view = seen.at(-1)!;
    const hex = hviewCanonicalHex(view);
    expect(fromOf(first)).toBe(hashOf(view));
    expect(verifyPureDerivation(first, sumSpec, elsewhere, view, PAIR, hex)).toBe(true);
    expect(verifyPureDerivation(first, sumSpec, plusOne(elsewhere), view, PAIR, hex)).toBe(false);
    host.ingest(reading(5, "sensor:b", 10));
    const after = seen.at(-1)!;
    expect(children(after)).toEqual([
      { member: "sensor:a", id: "sensor:a", readings: [2] },
      { member: "sensor:b", id: "sensor:b", readings: [3, 10] },
    ]);
    const second = emitted(15);
    expect(fromOf(second)).not.toBe(fromOf(first));
    expect(fromOf(second)).toBe(hashOf(after));
    const afterHex = hviewCanonicalHex(after);
    expect(verifyPureDerivation(second, sumSpec, elsewhere, after, PAIR, afterHex)).toBe(true);
    expect(verifyPureDerivation(first, sumSpec, elsewhere, after, PAIR, afterHex)).toBe(false);
  });

  it("a reading for a sensor that the pair does not compose refreshes nothing and writes no delta from the binding", () => {
    const { reactor, host, seen, written, live } = composed();
    const calls = seen.length;
    const size = reactor.size;
    const evals = reactor.evalCountOf("pair");
    const before = written(UNDER).length + written("negates").length;
    host.ingest(reading(5, "sensor:z", 100));
    expect(reactor.changesFromLastIngest()).toHaveLength(0);
    expect(reactor.evalCountOf("pair")).toBe(evals);
    expect(seen).toHaveLength(calls);
    expect(reactor.size).toBe(size + 1);
    expect(written(UNDER).length + written("negates").length).toBe(before);
    expect(valueOf(live()[0]!.delta)).toBe(5);
  });

  it("provenance holds no dedicated root pointer, on an emission and on a policy negation from the same trigger [gap: verifyPureDerivation does not compare its root argument with the view id]", () => {
    const { seen, written } = composed(elsewhere);
    const view = seen.at(-1)!;
    const provenance = [
      { kind: "entity", entity: { id: sumSpec.fnId } },
      { kind: "primitive", value: hashOf(view) },
      { kind: "entity", entity: { id: sumSpec.name } },
    ];
    const names = (d: Delta, id: string) =>
      d.claims.pointers.some((p) => p.target.kind === "entity" && p.target.entity.id === id);
    const emitted = written(UNDER).find((d) => valueOf(d) === 5)!;
    expect(names(emitted, PAIR)).toBe(false);
    expect(emitted.claims.pointers.slice(-3).map((p) => p.target)).toEqual(provenance);
    const [negation] = written("negates");
    expect(written("negates")).toHaveLength(1);
    expect(names(negation!, PAIR)).toBe(false);
    expect(negation!.claims.pointers).toHaveLength(4);
    expect(negation!.claims.pointers.slice(0, 3).map((p) => p.target)).toEqual(provenance);
    const hex = hviewCanonicalHex(view);
    expect(view.id).toBe(PAIR);
    expect(hex.includes(bytesToHex(new TextEncoder().encode(PAIR)))).toBe(true);
    expect(verifyPureDerivation(emitted, sumSpec, elsewhere, view, PAIR, hex)).toBe(true);
    expect(verifyPureDerivation(emitted, sumSpec, elsewhere, view, "sensor:z", hex)).toBe(true);
  });

  it("derived.from for the composed fixture view is the same literal in TS and Rust", () => {
    const { seen, live } = composed();
    expect(fromOf(live()[0]!.delta)).toBe(hashOf(seen.at(-1)!));
    expect(fromOf(live()[0]!.delta)).toBe(COMPOSED_FROM);
  });
});

describe("a suspension survives a restart, and a lift signed by the derived author ends it (SPEC-7 §6, #187)", () => {
  const SUSPENDED = `${VOCAB_PREFIX}.derived.suspended`;
  const REFUSED = `${VOCAB_PREFIX}.derived.refused`;
  const SHOW = "show:x";
  const SHOW_SEED = "0e".repeat(32);
  const OTHER_SEED = "0f".repeat(32);
  const author = authorForSeed(DERIVED_SEED);
  const tight: BindingSpec = { ...spec, name: "binding:tight", budget: 1 };
  const showSpec: BindingSpec = {
    ...spec,
    name: "binding:show",
    fnId: "fn:show",
    materialization: "show",
  };
  interface World {
    reactor: Reactor;
    host: DerivationHost;
    calls: { tight: number; show: number };
    clock: { now: number };
    t: number;
  }
  const newReactor = (): Reactor => {
    const reactor = new Reactor();
    reactor.register("movie", movieBody, [MOVIE], 1_000_000_000_000_000);
    reactor.register("show", movieBody, [SHOW], 1_000_000_000_000_000);
    return reactor;
  };
  const boot = (
    reactor: Reactor,
    budget = 1,
    fn: DerivedFn = avgRating,
    clock = { now: NOW },
    t = 0,
  ): World => {
    const calls = { tight: 0, show: 0 };
    const host = new DerivationHost(reactor, () => clock.now);
    host.install({ ...tight, budget }, (v, r) => (calls.tight++, fn(v, r)), DERIVED_SEED);
    host.install(showSpec, (v, r) => (calls.show++, avgRating(v, r)), SHOW_SEED);
    return { reactor, host, calls, clock, t };
  };
  const restart = (w: World, budget = 1, fn: DerivedFn = avgRating): World =>
    boot(w.reactor, budget, fn, w.clock, w.t);
  const rate = (w: World, root = MOVIE): void => {
    w.t += 1;
    const claims = ratingClaim(w.t, `did:key:z${w.t}`, w.t);
    const subject = {
      role: "subject",
      target: { kind: "entity", entity: { id: root, context: "rating" } },
    } as const;
    w.host.ingest(makeDelta({ ...claims, pointers: [subject, claims.pointers[1]!] }));
  };
  const annotations = (w: World): Delta[] =>
    w.reactor
      .byTarget(tight.name)
      .map((id) => w.reactor.get(id)!)
      .filter((d) => d.claims.pointers.some((p) => p.role === SUSPENDED));
  const own = (w: World): number =>
    [...w.reactor.snapshot()].filter((d) => d.claims.author === author).length;
  const verdicts = (w: World, root = MOVIE, mat = "movie"): string[] =>
    (w.reactor.materializedView(mat, root)!.props.get("derived:avgRating") ?? []).map(
      (e) => e.delta.id,
    );
  const lift = (w: World, target: string, ts: number, reason?: string): string => {
    const n = signClaims(makeNegationClaims(author, ts, target, reason), DERIVED_SEED);
    expect(w.host.ingest(n).status).toBe("accepted");
    return n.id;
  };
  const suspended = (clock = { now: NOW }): { w: World; a: Delta } => {
    const w = boot(newReactor(), 1, avgRating, clock);
    rate(w);
    rate(w);
    expect(w.host.isSuspended(tight.name)).toBe(true);
    const [a, ...rest] = annotations(w);
    expect(rest).toEqual([]);
    expect(a!.claims.author).toBe(author);
    expect(verifyDelta(a!)).toBe("verified");
    return { w, a: a! };
  };
  const stillSuspended = (w: World): void => {
    const calls = w.calls.tight;
    const before = own(w);
    const shown = verdicts(w);
    rate(w);
    expect(w.calls.tight).toBe(calls);
    expect(own(w)).toBe(before);
    expect(verdicts(w)).toEqual(shown);
    expect(w.host.isSuspended(tight.name)).toBe(true);
  };
  const resumes = (w: World): void => {
    const calls = w.calls.tight;
    const shown = verdicts(w);
    rate(w);
    expect(w.calls.tight).toBe(calls + 1);
    expect(verdicts(w)).toHaveLength(1);
    expect(verdicts(w)).not.toEqual(shown);
    expect(w.reactor.get(verdicts(w)[0]!)!.claims.author).toBe(author);
    expect(w.host.isSuspended(tight.name)).toBe(false);
  };
  const resuspended = (clock: { now: number }, later: number) => {
    const { w, a } = suspended(clock);
    lift(w, a.id, 100);
    resumes(w);
    clock.now = later;
    rate(w);
    expect(w.host.isSuspended(tight.name)).toBe(true);
    const fresh = annotations(w).filter((d) => d.id !== a.id);
    expect(fresh).toHaveLength(1);
    expect(w.reactor.negationsOf(fresh[0]!.id)).toEqual([]);
    return { w, a, a2: fresh[0]! };
  };

  it("budget: the annotation carries the clock value; after a restart a new input calls no function and writes no delta of the binding, isSuspended answers true, and a bystander binding still runs", () => {
    const { w: w1, a } = suspended();
    expect(a.claims.timestamp).toBe(NOW);
    expect(a.claims.validFrom).toBe(NOW);
    const w = restart(w1);
    expect(w.host.isSuspended(tight.name)).toBe(true);
    stillSuspended(w);
    const shows = verdicts(w, SHOW, "show");
    rate(w, SHOW);
    expect(w.calls.show).toBe(1);
    expect(verdicts(w, SHOW, "show")).toHaveLength(1);
    expect(verdicts(w, SHOW, "show")).not.toEqual(shows);
    expect(w.host.isSuspended(showSpec.name)).toBe(false);
  });

  it("refusal: after a restart a binding that wrote a reserved role stays suspended, and its annotation names the role", () => {
    const refusing: DerivedFn = () => [
      [{ role: `${VOCAB_PREFIX}.txn.x`, target: { kind: "primitive", value: "x" } }],
    ];
    const w1 = boot(newReactor(), 10, refusing);
    rate(w1);
    expect(w1.host.isSuspended(tight.name)).toBe(true);
    const [a] = annotations(w1);
    expect(a!.claims.pointers.map((p) => p.role)).toEqual([SUSPENDED, REFUSED]);
    expect(a!.claims.timestamp).toBe(NOW);
    const w = restart(w1, 10, refusing);
    expect(w.host.isSuspended(tight.name)).toBe(true);
    stillSuspended(w);
  });

  it("a lift signed by the derived author resumes a running host at the next input, with a fresh budget of one call", () => {
    const { w, a } = suspended();
    lift(w, a.id, 100);
    resumes(w);
    expect(w.calls.tight).toBe(2);
    rate(w);
    expect(w.host.isSuspended(tight.name)).toBe(true);
    stillSuspended(w);
    expect(w.calls.tight).toBe(2);
  });

  it("a binding stays suspended across a restart until a lift signed by the derived author; after the lift a restart resumes it, and install writes nothing beyond the binding record", () => {
    const { w: w1, a } = suspended();
    const w2 = restart(w1);
    expect(w2.host.isSuspended(tight.name)).toBe(true);
    lift(w2, a.id, 100);
    const size = w2.reactor.size;
    const w = restart(w2);
    expect(w.reactor.size).toBe(size);
    expect(w.host.isSuspended(tight.name)).toBe(false);
    resumes(w);
  });

  it("a lift that also holds a reason pointer ends with reason and still lifts, with and without a restart", () => {
    for (const again of [false, true]) {
      const { w: w1, a } = suspended();
      const n = lift(w1, a.id, 100, "operator resume");
      expect(w1.reactor.get(n)!.claims.pointers.at(-1)!.role).toBe("reason");
      const w = again ? restart(w1) : w1;
      resumes(w);
    }
  });

  it("a negation of the annotation by another author, or unsigned and naming the derived author, lifts nothing, with and without a restart", () => {
    const other = authorForSeed(OTHER_SEED);
    const forge = [
      (a: string) => signClaims(makeNegationClaims(other, 100, a), OTHER_SEED),
      (a: string) => makeDelta(makeNegationClaims(author, 100, a)),
    ];
    for (const make of forge) {
      const { w: w1, a } = suspended();
      expect(w1.host.ingest(make(a.id)).status).toBe("accepted");
      stillSuspended(w1);
      const w = restart(w1);
      expect(w.host.isSuspended(tight.name)).toBe(true);
      stillSuspended(w);
    }
  });

  it("a suspension annotation that is unsigned and names the derived author, or signed by another author, does not suspend a healthy binding after a restart", () => {
    const pointers: Pointer[] = [
      {
        role: SUSPENDED,
        target: { kind: "entity", entity: { id: tight.name, context: "suspensions" } },
      },
    ];
    const other = authorForSeed(OTHER_SEED);
    const forged = [
      makeDelta({ timestamp: NOW, validFrom: NOW, author, pointers }),
      signClaims({ timestamp: NOW, validFrom: NOW, author: other, pointers }, OTHER_SEED),
    ];
    for (const forgery of forged) {
      const w1 = boot(newReactor(), 1);
      expect(w1.reactor.ingest(forgery).status).toBe("accepted");
      const w = restart(w1);
      expect(w.host.isSuspended(tight.name)).toBe(false);
      resumes(w);
      w.clock.now = NOW + 7;
      rate(w);
      const real = annotations(w).filter((d) => d.claims.timestamp === NOW + 7);
      expect(real).toHaveLength(1);
      const again = restart(w);
      expect(again.host.isSuspended(tight.name)).toBe(true);
      stillSuspended(again);
    }
  });

  it("a repeat suspension at a later time writes a new annotation that stands, and the binding stays suspended after a restart; a lift of it resumes the binding", () => {
    const { w: w1, a, a2 } = resuspended({ now: NOW }, NOW + 5_000);
    expect(a2.claims.timestamp).toBe(NOW + 5_000);
    expect(w1.reactor.negationsOf(a.id)).toHaveLength(1);
    stillSuspended(w1);
    const size = w1.reactor.size;
    const w = restart(w1);
    expect(w.reactor.size).toBe(size);
    expect(w.host.isSuspended(tight.name)).toBe(true);
    stillSuspended(w);
    lift(w, a2.id, 200);
    resumes(w);
  });

  it("a repeat suspension at the same clock value gets the time of the last annotation plus one, a new id that stands, and survives a restart", () => {
    const { w: w1, a, a2 } = resuspended({ now: NOW }, NOW);
    expect(a2.claims.timestamp).toBe(NOW + 1);
    expect(a2.claims.validFrom).toBe(NOW + 1);
    expect(a2.id).not.toBe(a.id);
    const w = restart(w1);
    expect(w.host.isSuspended(tight.name)).toBe(true);
    stillSuspended(w);
  });

  it("a clock that goes backwards still gives a later time than the last annotation", () => {
    const { a2 } = resuspended({ now: NOW }, NOW - 500);
    expect(a2.claims.timestamp).toBe(NOW + 1);
  });

  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY]) {
    it(`a clock that returns ${bad} does not throw: the host suspends with time 0, then with the last time plus one`, () => {
      const { w, a, a2 } = resuspended({ now: bad }, bad);
      expect(a.claims.timestamp).toBe(0);
      expect(a2.claims.timestamp).toBe(1);
      stillSuspended(w);
    });
  }

  it("a clock of 2^53 counts as 0: a repeat suspension gets a new id that stands and survives a restart", () => {
    const { w: w1, a, a2 } = resuspended({ now: 2 ** 53 }, 2 ** 53);
    expect(a.claims.timestamp).toBe(0);
    expect(a2.claims.timestamp).toBe(1);
    expect(a2.id).not.toBe(a.id);
    const w = restart(w1);
    expect(w.host.isSuspended(tight.name)).toBe(true);
    stillSuspended(w);
  });

  it("a clock of 8.64e15 counts as itself, and a clock of 8.64e15 + 2 counts as 0", () => {
    expect(suspended({ now: 8.64e15 }).a.claims.timestamp).toBe(8.64e15);
    expect(suspended({ now: 8.64e15 + 2 }).a.claims.timestamp).toBe(0);
  });

  it("clock values -10 then NaN give the times -10 then 0: NaN counts as 0, then the guard applies", () => {
    const { a, a2 } = resuspended({ now: -10 }, Number.NaN);
    expect(a.claims.timestamp).toBe(-10);
    expect(a2.claims.timestamp).toBe(0);
  });

  it("the suspension time folds 131,072 earlier times without a RangeError", () => {
    const seam = DerivationHost as unknown as {
      suspensionTime(now: number, earlier: readonly number[]): number;
    };
    expect(seam.suspensionTime(NOW, new Array<number>(131_072).fill(NOW))).toBe(NOW + 1);
  });

  it("supersede: after suspend, lift, run and a repeat suspension, a restart leaves the record of live emissions as it was without a restart, for lifts with and without a reason pointer", () => {
    for (const reason of [undefined, "operator resume"]) {
      const run = (again: boolean): string[] => {
        let w = boot(newReactor(), 2);
        rate(w);
        rate(w);
        rate(w);
        const [a] = annotations(w);
        lift(w, a!.id, 100, reason);
        rate(w);
        rate(w);
        w.clock.now += 1_000;
        rate(w);
        expect(w.host.isSuspended(tight.name)).toBe(true);
        const a2 = annotations(w).find((d) => d.id !== a!.id)!;
        lift(w, a2.id, 200, reason);
        rate(w);
        if (again) w = restart(w, 2);
        rate(w);
        expect(w.calls.tight).toBe(again ? 1 : 6);
        return [...w.reactor.snapshot()].map((d) => d.id).sort();
      };
      const store = run(false);
      expect(run(true)).toEqual(store);
    }
  });
});
