// The tour's logic, with no DOM: the worlds, the terms and policies, and the vector suites. The
// tour page (tour.ts) writes these results into the DOM. Tests call them without a browser.

import { canonicalHex, computeId } from "../../packages/algebra/src/delta/delta.js";
import {
  DerivationHost,
  verifyPureDerivation,
  type BindingSpec,
  type DerivedFn,
} from "../../packages/command/src/derivation/derivation.js";
import { evalTerm, resultCanonicalHex } from "../../packages/algebra/src/resolve/eval.js";
import type { HView } from "../../packages/algebra/src/algebra/hview.js";
import { parseClaims } from "../../packages/algebra/src/delta/json-profile.js";
import { packId, packSet, unpackSet } from "../../packages/store/src/storage/pack.js";
import { Peer, syncBoth } from "../../packages/peer/src/federation/peer.js";
import { resolveView, type Schema } from "../../packages/algebra/src/resolve-kernel/resolution.js";
import { Reactor } from "../../packages/peer/src/reactor/reactor.js";
import { SchemaRegistry } from "../../packages/algebra/src/schema/schema.js";
import { VOCAB_PREFIX } from "../../packages/algebra/src/schema-load/schema-deltas.js";
import { DeltaSet, makeDelta, makeNegationClaims } from "../../packages/algebra/src/delta/set.js";
import {
  publicKeyFromSeed,
  signClaims,
  verifyDelta,
} from "../../packages/algebra/src/delta/sign.js";
import { parseSchema, parseTerm } from "../../packages/algebra/src/syntax/term-json.js";
import type { Claims, Delta, Pointer } from "../../packages/algebra/src/delta/types.js";

// The conformance vectors that the tour runs. tour.ts imports them as JSON, so the bundle holds
// the committed bytes; a test reads the same files from disk.
export const TOUR_VECTOR_FILES = {
  keys: "vectors/keys/keys.json",
  deltas: "vectors/l0-delta/deltas.json",
  signed: "vectors/l0-delta/deltas-signed.json",
  setDigest: "vectors/l0-delta/set-digest.json",
  evalBasic: "vectors/l1-eval/eval-basic.json",
  evalHview: "vectors/l1-eval/eval-hview.json",
  evalExpand: "vectors/l1-eval/eval-expand.json",
  evalResolve: "vectors/l1-eval/eval-resolve.json",
  evalHoles: "vectors/l1-eval/eval-holes.json",
  evalAliased: "vectors/l1-eval/eval-aliased.json",
} as const;

export type TourVectors = Readonly<Record<keyof typeof TOUR_VECTOR_FILES, unknown>>;

export function valueOf(claims: {
  pointers: ReadonlyArray<{ role: string; target: { kind: string } }>;
}): string {
  const neg = claims.pointers.find((x) => x.role === "negates");
  if (neg !== undefined) return "(retraction)";
  const p = claims.pointers.find((x) => x.target.kind === "primitive");
  if (p !== undefined) {
    return JSON.stringify((p.target as unknown as { value: unknown }).value);
  }
  return "(edge)";
}

export function parseValue(raw: string): string | number {
  const n = Number(raw);
  return Number.isFinite(n) && raw.trim() !== "" ? n : raw;
}

// --- §1 the atom ----------------------------------------------------------------------------------

export interface AtomInput {
  readonly author: string;
  readonly timestamp: number;
  readonly entity: string;
  readonly role: string;
  readonly prop: string;
  readonly value: string;
}

// The native idiom: the entity pointer's role names what the target IS; its context names
// the property this delta files under AT that target (SPEC-1 §2.3); the primitive pointer's
// role names what the value IS. No subject anywhere.
export function atomClaims(input: AtomInput): Claims {
  return {
    author: input.author,
    timestamp: input.timestamp,
    validFrom: input.timestamp,
    pointers: [
      {
        role: input.role,
        target: { kind: "entity", entity: { id: input.entity, context: input.prop } },
      },
      { role: input.prop, target: { kind: "primitive", value: parseValue(input.value) } },
    ],
  };
}

// The canonical bytes and the id of the atom. It throws when the format refuses the claims.
export function atomBytes(claims: Claims): { hex: string; id: string } {
  return { hex: canonicalHex(claims), id: computeId(claims) };
}

// --- §2 every pointer is a perspective -------------------------------------------------------------

export function perspectiveClaims(
  leftId: string,
  leftCtx: string,
  rightId: string,
  rightCtx: string,
): Claims {
  const entityRef = (id: string, ctx: string) => (ctx === "" ? { id } : { id, context: ctx });
  return {
    author: "alice",
    timestamp: 1,
    validFrom: 1,
    pointers: [
      { role: "movie", target: { kind: "entity", entity: entityRef(leftId, leftCtx) } },
      { role: "director", target: { kind: "entity", entity: entityRef(rightId, rightCtx) } },
    ],
  };
}

const VIEW_TERM = parseTerm({
  op: "group",
  key: "byTargetContext",
  in: { op: "mask", policy: "drop", in: "input" },
});
const LATEST = parseSchema({ default: { pick: { order: { byTimestamp: "desc" } } } });

export function paneFor(set: DeltaSet, root: string): string {
  const result = evalTerm(VIEW_TERM, set, Date.now(), root);
  if (result.sort !== "hview") return "(not an hview)";
  const view = resolveView(LATEST, result.hview);
  return Object.keys(view).length === 0
    ? "{}  ← no backpointer. The reference exists;\n    the property was never granted."
    : JSON.stringify(view, null, 2);
}

// --- the shared world for §2–§4 ------------------------------------------------------------------

export const ROOT = "movie:blade_runner";

export interface World {
  readonly alice: Peer;
  readonly bob: Peer;
  tick(): number;
  clock(): number;
  whoIs(author: string): string;
}

export function makeWorldA(): World {
  const alice = new Peer("a1".repeat(32));
  const bob = new Peer("b2".repeat(32));
  let clock = 0;
  const tick = (): number => ++clock;
  // Native idiom (SPEC-1 §2.3): the entity pointer's context names the property at the target;
  // the primitive pointer's role names what the value is.
  const claim = (context: string, value: string | number): Omit<Claims, "author"> => ({
    timestamp: tick(),
    validFrom: tick(),
    pointers: [
      { role: "movie", target: { kind: "entity", entity: { id: ROOT, context } } },
      { role: context, target: { kind: "primitive", value: parseValue(String(value)) } },
    ],
  });
  alice.authorClaims(claim("title", "Blade Runner"));
  alice.authorClaims(claim("director", "Ridley Scott"));
  bob.authorClaims(claim("director", "Denis Villeneuve"));
  bob.authorClaims(claim("year", 1982));
  syncBoth(alice, bob);
  return {
    alice,
    bob,
    tick,
    clock: () => clock,
    whoIs(author: string): string {
      if (author === alice.author) return "Alice";
      if (author === bob.author) return "Bob";
      return `${author.slice(8, 16)}…`;
    },
  };
}

export function bodyTerm(asOf: number | undefined, audit: boolean) {
  const base =
    asOf === undefined
      ? "input"
      : {
          op: "select",
          pred: { match: { field: "timestamp", cmp: "lte", const: asOf } },
          in: "input",
        };
  // No select stage between mask and group: group's filing rules already restrict to pointers
  // targeting the ambient root (E6), and select would drop the annotate channel (ERRATA-2 E14).
  return parseTerm({
    op: "group",
    key: "byTargetContext",
    in: { op: "mask", policy: audit ? "annotate" : "drop", in: base },
  });
}

export function hviewAt(peer: Peer, asOf: number | undefined, audit: boolean): HView {
  const result = peer.reactor.eval(bodyTerm(asOf, audit), Date.now(), ROOT);
  if (result.sort !== "hview") throw new Error("expected hview");
  return result.hview;
}

// --- §3 lenses ------------------------------------------------------------------------------------

export const SCHEMAS: ReadonlyArray<{ label: string; note: string; make: (w: World) => Schema }> = [
  {
    label: "latest wins",
    note: "pick by timestamp, newest first",
    make: () => parseSchema({ default: { pick: { order: { byTimestamp: "desc" } } } }),
  },
  {
    label: "trust Alice",
    note: "pick by author rank: Alice first",
    make: (w: World) =>
      parseSchema({ default: { pick: { order: { byAuthorRank: [w.alice.author] } } } }),
  },
  {
    label: "trust Bob",
    note: "pick by author rank: Bob first",
    make: (w: World) =>
      parseSchema({ default: { pick: { order: { byAuthorRank: [w.bob.author] } } } }),
  },
  {
    label: "surface conflicts",
    note: "directors disagree? say so, loudly",
    make: () =>
      parseSchema({
        props: { director: { conflicts: { order: { byTimestamp: "desc" } } } },
        default: { pick: { order: { byTimestamp: "desc" } } },
      }),
  },
];

// --- §4 history: retraction, audit, time ----------------------------------------------------------

// One author retracts one claim: a negation authored by the claim's author, synced to both peers.
export function retract(world: World, target: Delta): void {
  const peer = target.claims.author === world.alice.author ? world.alice : world.bob;
  const neg = makeNegationClaims(peer.author, world.tick(), target.id, "retracted in the tour");
  peer.authorClaims({
    timestamp: neg.timestamp,
    validFrom: neg.timestamp,
    pointers: [...neg.pointers],
  });
  syncBoth(world.alice, world.bob);
}

// The view under the history widget: audit lines, or the "latest wins" view.
export function historyText(world: World, asOf: number | undefined, audit: boolean): string {
  const hview = hviewAt(world.alice, asOf, audit);
  if (audit) {
    const lines: string[] = [];
    for (const [prop, entries] of [...hview.props.entries()].sort()) {
      for (const e of entries) {
        lines.push(
          `${e.negated ? "✗" : "✓"} ${prop} = ${valueOf(e.delta.claims)}  — ${world.whoIs(
            e.delta.claims.author,
          )} @ t=${e.delta.claims.timestamp}${e.negated ? "  [retracted]" : ""}`,
        );
      }
    }
    return lines.join("\n") || "(nothing here yet)";
  }
  return JSON.stringify(resolveView(SCHEMAS[0]!.make(world), hview), null, 2);
}

// --- §5 federation: two sovereign peers ----------------------------------------------------------

export interface FedWorld {
  readonly kenobi: Peer;
  readonly vader: Peer;
  tick(): number;
}

export const ANAKIN = "person:anakin_skywalker";

export function makeWorldB(): FedWorld {
  const kenobi = new Peer("d4".repeat(32));
  const vader = new Peer("e5".repeat(32));
  let clock = 100;
  const tick = (): number => ++clock;
  const claim = (peer: Peer, context: string, value: string | number): void => {
    peer.authorClaims({
      timestamp: tick(),
      validFrom: tick(),
      pointers: [
        { role: "person", target: { kind: "entity", entity: { id: ANAKIN, context } } },
        { role: context, target: { kind: "primitive", value } },
      ],
    });
  };
  claim(kenobi, "fate", "betrayed and murdered by Darth Vader");
  claim(kenobi, "lightsaber", "kept for his son");
  claim(vader, "fate", "became Darth Vader");
  claim(vader, "father_of", "Luke Skywalker");
  return { kenobi, vader, tick };
}

// --- §5b shuffle & replay -------------------------------------------------------------------------

export interface Replay {
  readonly count: number;
  readonly order: readonly number[];
  readonly original: string;
  readonly replayed: string;
}

// Replays a reactor's arrival log in a shuffled order into a fresh reactor.
export function shuffledReplay(reactor: Reactor, random: () => number): Replay {
  const log: Delta[] = [...reactor.arrivalLog()];
  const shuffled = [...log];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
  }
  const fresh = new Reactor();
  for (const d of shuffled) fresh.ingest(d);
  return {
    count: log.length,
    order: shuffled.map((d) => log.indexOf(d) + 1),
    original: reactor.digest(),
    replayed: fresh.digest(),
  };
}

// --- §6c packs: the bytes at rest -------------------------------------------------------------------

export interface PackTrip {
  readonly size: number;
  readonly bytes: number;
  readonly packId: string;
  readonly restored: number;
  readonly match: boolean;
}

export function packRoundTrip(snapshot: DeltaSet): PackTrip {
  const bytes = packSet(snapshot);
  const restored = unpackSet(bytes);
  return {
    size: snapshot.size,
    bytes: bytes.length,
    packId: packId(bytes),
    restored: restored.size,
    match: restored.digest() === snapshot.digest(),
  };
}

// --- the second witness: the Rust implementation, compiled to WASM --------------------------------

export interface RustResponse {
  readonly ok?: Record<string, unknown>;
  readonly err?: string;
}

export interface RustWitness {
  call(req: unknown): RustResponse;
}

export function okStr(r: RustResponse, key: string): string | undefined {
  const v = r.ok?.[key];
  return typeof v === "string" ? v : undefined;
}

export function okBool(r: RustResponse, key: string): boolean {
  return r.ok?.[key] === true;
}

// --- §6 run the conformance vectors in the browser ------------------------------------------------

export interface VecCase {
  readonly name: string;
  readonly pass: boolean;
}

export interface Suite {
  readonly label: string;
  readonly file: string;
  readonly cases: VecCase[];
}

interface DeltaVector {
  name: string;
  claims: unknown;
  canonicalCborHex: string;
  id: string;
}

interface SignedVector extends DeltaVector {
  keyId: string;
  sig: string;
}

interface KeyVector {
  keyId: string;
  seedHex: string;
  publicKeyHex: string;
  author: string;
}

interface EvalDoc {
  fixture: { deltas: Array<{ name: string; id: string; claims: unknown }> };
  schemas?: Array<{ name: string; alg: number; body: unknown }>;
  readings?: unknown[];
  cases: Array<{ name: string; root?: string; term: unknown; expectedCanonicalHex: string }>;
}

const tryCase = (name: string, check: () => boolean): VecCase => {
  try {
    return { name, pass: check() };
  } catch {
    return { name, pass: false };
  }
};

// A suite that cannot be set up is one failed case. It must never throw: a throw here stops the
// whole page, and every widget below stays empty.
export function evalSuite(label: string, file: string, doc: EvalDoc): Suite {
  try {
    return evalSuiteUnguarded(label, file, doc);
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    return { label, file, cases: [{ name: `the suite did not load: ${why}`, pass: false }] };
  }
}

function evalSuiteUnguarded(label: string, file: string, doc: EvalDoc): Suite {
  const set = DeltaSet.from(doc.fixture.deltas.map((d) => makeDelta(parseClaims(d.claims))));
  const registry =
    doc.schemas === undefined
      ? undefined
      : SchemaRegistry.build(
          doc.schemas.map((s) => ({ name: s.name, alg: s.alg, body: parseTerm(s.body) })),
          (doc.readings ?? []).map((r) => parseSchema(r)),
        );
  const cases: VecCase[] = [
    tryCase("fixture ids are pinned", () =>
      doc.fixture.deltas.every((d) => makeDelta(parseClaims(d.claims)).id === d.id),
    ),
    ...doc.cases.map((c) =>
      tryCase(c.name, () => {
        const result = evalTerm(parseTerm(c.term), set, Date.now(), c.root, registry);
        return resultCanonicalHex(result) === c.expectedCanonicalHex;
      }),
    ),
  ];
  return { label, file, cases };
}

export function runConformance(vectors: TourVectors): Suite[] {
  const {
    keys: keysJson,
    deltas: deltasJson,
    signed: signedJson,
    setDigest: setDigestJson,
    evalBasic: evalBasicJson,
    evalHview: evalHviewJson,
    evalExpand: evalExpandJson,
    evalResolve: evalResolveJson,
    evalHoles: evalHolesJson,
    evalAliased: evalAliasedJson,
  } = vectors;
  const keys = keysJson as unknown as KeyVector[];
  const deltas = deltasJson as unknown as DeltaVector[];
  const signed = signedJson as unknown as SignedVector[];
  const setDigest = setDigestJson as unknown as { ids: string[]; digest: string };
  return [
    {
      label: "canonical CBOR bytes + content addresses",
      file: "vectors/l0-delta/deltas.json",
      cases: deltas.map((v) =>
        tryCase(v.name, () => {
          const claims = parseClaims(v.claims);
          return canonicalHex(claims) === v.canonicalCborHex && computeId(claims) === v.id;
        }),
      ),
    },
    {
      label: "Ed25519 keys derive from pinned seeds",
      file: "vectors/keys/keys.json",
      cases: keys.map((k) =>
        tryCase(k.keyId, () => {
          return (
            publicKeyFromSeed(k.seedHex) === k.publicKeyHex &&
            k.author === `ed25519:${k.publicKeyHex}`
          );
        }),
      ),
    },
    {
      label: "deterministic signatures, verification, tamper-rejection",
      file: "vectors/l0-delta/deltas-signed.json",
      cases: signed.map((v) =>
        tryCase(v.name, () => {
          const key = keys.find((k) => k.keyId === v.keyId);
          if (key === undefined) return false;
          const claims = parseClaims(v.claims);
          const resigned = signClaims(claims, key.seedHex);
          const tampered = verifyDelta({
            id: resigned.id,
            claims: { ...claims, timestamp: claims.timestamp + 1 },
            sig: resigned.sig ?? "",
          });
          return (
            canonicalHex(claims) === v.canonicalCborHex &&
            computeId(claims) === v.id &&
            resigned.sig === v.sig &&
            verifyDelta(resigned) === "verified" &&
            tampered === "invalid"
          );
        }),
      ),
    },
    {
      label: "delta-set digest (order-independent)",
      file: "vectors/l0-delta/set-digest.json",
      cases: [
        tryCase("set of all deltas.json vectors", () => {
          const s = DeltaSet.from(deltas.map((v) => makeDelta(parseClaims(v.claims))));
          return (
            JSON.stringify(s.ids()) === JSON.stringify(setDigest.ids) &&
            s.digest() === setDigest.digest
          );
        }),
      ],
    },
    evalSuite(
      "evaluator: select / union / mask",
      "vectors/l1-eval/eval-basic.json",
      evalBasicJson as unknown as EvalDoc,
    ),
    evalSuite(
      "evaluator: group / prune (HyperViews)",
      "vectors/l1-eval/eval-hview.json",
      evalHviewJson as unknown as EvalDoc,
    ),
    evalSuite(
      "evaluator: expand / fix (schemas)",
      "vectors/l1-eval/eval-expand.json",
      evalExpandJson as unknown as EvalDoc,
    ),
    evalSuite(
      "evaluator: resolve (schemas → Views)",
      "vectors/l1-eval/eval-resolve.json",
      evalResolveJson as unknown as EvalDoc,
    ),
    evalSuite(
      "evaluator: parameterized terms (holes)",
      "vectors/l1-eval/eval-holes.json",
      evalHolesJson as unknown as EvalDoc,
    ),
    evalSuite(
      "evaluator: the aliased closure (SPEC-9)",
      "vectors/l1-eval/eval-aliased.json",
      evalAliasedJson as unknown as EvalDoc,
    ),
  ];
}

// The same suites, asked of the Rust witness over the WASM ABI. Labels match runConformance()
// so the widget can render the two witnesses side by side.
export function runRustConformance(
  rust: RustWitness,
  vectors: TourVectors,
): Map<string, VecCase[]> {
  const {
    keys: keysJson,
    deltas: deltasJson,
    signed: signedJson,
    setDigest: setDigestJson,
    evalBasic: evalBasicJson,
    evalHview: evalHviewJson,
    evalExpand: evalExpandJson,
    evalResolve: evalResolveJson,
    evalHoles: evalHolesJson,
    evalAliased: evalAliasedJson,
  } = vectors;
  const keys = keysJson as unknown as KeyVector[];
  const deltas = deltasJson as unknown as DeltaVector[];
  const signed = signedJson as unknown as SignedVector[];
  const setDigest = setDigestJson as unknown as { ids: string[]; digest: string };
  const out = new Map<string, VecCase[]>();
  out.set(
    "canonical CBOR bytes + content addresses",
    deltas.map((v) =>
      tryCase(v.name, () => {
        const r = rust.call({ op: "canonical", claims: v.claims });
        return okStr(r, "hex") === v.canonicalCborHex && okStr(r, "id") === v.id;
      }),
    ),
  );
  out.set(
    "deterministic signatures, verification, tamper-rejection",
    signed.map((v) =>
      tryCase(v.name, () => {
        const key = keys.find((k) => k.keyId === v.keyId);
        if (key === undefined) return false;
        const r = rust.call({ op: "sign", claims: v.claims, seedHex: key.seedHex });
        return okStr(r, "sig") === v.sig && okBool(r, "verified") && okBool(r, "tamperRejected");
      }),
    ),
  );
  out.set("delta-set digest (order-independent)", [
    tryCase("set of all deltas.json vectors", () => {
      const r = rust.call({ op: "setDigest", deltas: deltas.map((v) => v.claims) });
      return (
        JSON.stringify(r.ok?.["ids"]) === JSON.stringify(setDigest.ids) &&
        okStr(r, "digest") === setDigest.digest
      );
    }),
  ]);
  const rustEval = (label: string, doc: EvalDoc): void => {
    out.set(
      label,
      doc.cases.map((c) =>
        tryCase(c.name, () => {
          const req: Record<string, unknown> = {
            op: "eval",
            now: 1_000_000_000_000_000,
            fixture: doc.fixture.deltas.map((d) => d.claims),
            term: c.term,
          };
          if (c.root !== undefined) req["root"] = c.root;
          if (doc.schemas !== undefined) req["schemas"] = doc.schemas;
          if (doc.readings !== undefined) req["readings"] = doc.readings;
          return okStr(rust.call(req), "hex") === c.expectedCanonicalHex;
        }),
      ),
    );
  };
  rustEval("evaluator: select / union / mask", evalBasicJson as unknown as EvalDoc);
  rustEval("evaluator: group / prune (HyperViews)", evalHviewJson as unknown as EvalDoc);
  rustEval("evaluator: expand / fix (schemas)", evalExpandJson as unknown as EvalDoc);
  rustEval("evaluator: resolve (schemas → Views)", evalResolveJson as unknown as EvalDoc);
  rustEval("evaluator: parameterized terms (holes)", evalHolesJson as unknown as EvalDoc);
  rustEval("evaluator: the aliased closure (SPEC-9)", evalAliasedJson as unknown as EvalDoc);
  return out;
}

// --- §7 computation is an author -------------------------------------------------------------------

export interface Derivation {
  rate(n: number, author: string): void;
  ratings(): string[];
  receipt(): string[] | undefined;
  verify(): { genuine: boolean; tampered: boolean } | undefined;
}

export function makeDerivation(): Derivation {
  const root = "movie:blade_runner";
  const body = parseTerm({
    op: "group",
    key: "byTargetContext",
    in: {
      op: "select",
      pred: { hasPointer: { targetEntity: { var: "root" } } },
      in: { op: "mask", policy: "drop", in: "input" },
    },
  });
  const reactor = new Reactor();
  reactor.register("movie", body, [root], Date.now());
  const bot = new DerivationHost(reactor, Date.now);

  let clock = 1000;
  const dataClaim = (context: string, value: string | number, author: string): Delta =>
    makeDelta({
      timestamp: ++clock,
      validFrom: ++clock,
      author,
      pointers: [
        { role: "movie", target: { kind: "entity", entity: { id: root, context } } },
        { role: context, target: { kind: "primitive", value } },
      ],
    });

  const avgFn: DerivedFn = (view: HView, r: string): Pointer[][] => {
    const nums = (view.props.get("rating") ?? [])
      .flatMap((e) => e.delta.claims.pointers)
      .filter((p) => p.target.kind === "primitive")
      .map((p) => (p.target as { value: unknown }).value)
      .filter((v): v is number => typeof v === "number");
    if (nums.length === 0) return [];
    const avg = Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100;
    return [
      [
        { role: "movie", target: { kind: "entity", entity: { id: r, context: "avgRating" } } },
        { role: "avgRating", target: { kind: "primitive", value: avg } },
      ],
    ];
  };
  // The forgery probe for the replay check: same shape, quietly inflated output.
  const tamperedFn: DerivedFn = (v, r) =>
    avgFn(v, r).map((ptrs) =>
      ptrs.map((p) =>
        p.target.kind === "primitive" && typeof p.target.value === "number"
          ? { ...p, target: { kind: "primitive" as const, value: p.target.value + 1 } }
          : p,
      ),
    );
  const spec: BindingSpec = {
    name: "binding:avg",
    fnId: "fn:avgRating",
    materialization: "movie",
    pure: true,
    budget: 100,
    emit: "supersede",
  };
  const botAuthor = bot.install(spec, avgFn, "f6".repeat(32));

  // Arrival count through the latest emission's input (the rating that triggered it) —
  // replay verification reconstructs the pinned input view from exactly this prefix.
  let lastInputLen = 0;
  const rate = (n: number, author: string): void => {
    const before = reactor.arrivalLog().length;
    bot.ingest(dataClaim("rating", n, author));
    lastInputLen = before + 1;
  };

  bot.ingest(dataClaim("title", "Blade Runner", "did:key:zAlice"));
  rate(9, "did:key:zCarol");
  rate(8, "did:key:zDana");

  const latestEmission = (): Delta | undefined => {
    const log = reactor.arrivalLog();
    for (let i = log.length - 1; i >= 0; i--) {
      const d = log[i]!;
      if (d.claims.author !== botAuthor) continue;
      if (d.claims.pointers.some((p) => p.role === "negates")) continue;
      return d;
    }
    return undefined;
  };

  const ratings = (): string[] => {
    const view = reactor.materializedView("movie", root);
    return (view ? (view.props.get("rating") ?? []) : []).map((e) => valueOf(e.delta.claims));
  };

  const receipt = (): string[] | undefined => {
    const emitted = latestEmission();
    if (emitted === undefined) return undefined;
    const prov = (suffix: string): string => {
      const p = emitted.claims.pointers.find((x) => x.role === `${VOCAB_PREFIX}.derived.${suffix}`);
      if (p === undefined) return "?";
      if (p.target.kind === "primitive") return String(p.target.value);
      if (p.target.kind === "entity") return p.target.entity.id;
      return p.target.kind;
    };
    return [
      `avgRating = ${valueOf(emitted.claims)}`,
      ``,
      `author  ${emitted.claims.author.slice(0, 32)}…  (the bot's own keypair)`,
      `id      ${emitted.id.slice(0, 32)}…`,
      `${VOCAB_PREFIX}.derived.by    = ${prov("by")}`,
      `${VOCAB_PREFIX}.derived.from  = ${prov("from").slice(0, 24)}…  (the content hash of the exact input view)`,
      `${VOCAB_PREFIX}.derived.under = ${prov("under")}`,
    ];
  };

  const verify = (): { genuine: boolean; tampered: boolean } | undefined => {
    const emitted = latestEmission();
    if (emitted === undefined) return undefined;
    // Rebuild the pinned input from first principles: a fresh reactor fed the arrival
    // prefix up to and including the triggering rating, nothing else.
    const probe = new Reactor();
    probe.register("movie", body, [root], Date.now());
    for (const d of reactor.arrivalLog().slice(0, lastInputLen)) probe.ingest(d);
    const viewHex = probe.materializedHex("movie", root);
    const view = probe.materializedView("movie", root);
    if (view === undefined || viewHex === undefined) return undefined;
    return {
      genuine: verifyPureDerivation(emitted, spec, avgFn, view, root, viewHex),
      tampered: verifyPureDerivation(emitted, spec, tamperedFn, view, root, viewHex),
    };
  };

  return { rate, ratings, receipt, verify };
}
