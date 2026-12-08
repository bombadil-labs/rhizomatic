// The playground's logic, with no DOM: the three peers, the view term, the policies, and the text
// of the view panel. The page (playground.ts) writes these results into the DOM. Tests call them
// without a browser.

import {
  resolveView,
  type Schema,
  type View,
} from "../../packages/algebra/src/resolve-kernel/resolution.js";
import { type HView } from "../../packages/algebra/src/algebra/hview.js";
import { Peer } from "../../packages/peer/src/federation/peer.js";
import { makeNegationClaims } from "../../packages/algebra/src/delta/set.js";
import { parseSchema, parseTerm } from "../../packages/algebra/src/syntax/term-json.js";

// --- world state ------------------------------------------------------------------------------

export interface Playground {
  readonly peers: Record<string, Peer>;
  tick(): number;
  clock(): number;
}

export function makePlayground(): Playground {
  const peers: Record<string, Peer> = {
    Alice: new Peer("a1".repeat(32)),
    Bob: new Peer("b2".repeat(32)),
    Carol: new Peer("c3".repeat(32)),
  };
  let clock = 0;
  const world: Playground = { peers, tick: () => ++clock, clock: () => clock };
  // seed the story
  peers["Alice"]!.authorClaims(seedClaim(world, "movie:blade_runner", "title", "Blade Runner"));
  peers["Alice"]!.authorClaims(seedClaim(world, "movie:blade_runner", "director", "Ridley Scott"));
  peers["Bob"]!.authorClaims(
    seedClaim(world, "movie:blade_runner", "director", "Denis Villeneuve"),
  );
  peers["Bob"]!.authorClaims(seedClaim(world, "movie:blade_runner", "year", 1982));
  peers["Carol"]!.authorClaims(seedClaim(world, "movie:blade_runner", "rating", 9));
  return world;
}

export function seedClaim(
  world: Playground,
  entity: string,
  context: string,
  value: string | number,
) {
  return {
    timestamp: world.tick(),
    validFrom: world.tick(),
    pointers: [
      { role: "movie", target: { kind: "entity" as const, entity: { id: entity, context } } },
      { role: context, target: { kind: "primitive" as const, value } },
    ],
  };
}

// The retract button: the peer authors a negation of one claim, at the next tick.
export function retract(world: Playground, peerName: string, targetId: string): void {
  const peer = world.peers[peerName]!;
  const neg = makeNegationClaims(peer.author, world.tick(), targetId, "retracted in playground");
  peer.authorClaims({
    timestamp: neg.timestamp,
    validFrom: neg.timestamp,
    pointers: [...neg.pointers],
  });
}

// A sync button: the two peers pull from each other (anti-entropy).
export function syncPair(world: Playground, a: string, b: string): void {
  world.peers[a]!.pullFrom(world.peers[b]!);
  world.peers[b]!.pullFrom(world.peers[a]!);
}

// The time slider, as the tour's: it follows the clock until the visitor moves it (issue #226).
// `value` is the slider's present value. A value at the clock means now, so `asOf` is undefined.
export function sliderPosition(
  clock: number,
  value: number,
  touched: boolean,
): { value: number; asOf: number | undefined } {
  const at = touched ? value : clock;
  return { value: at, asOf: at >= clock ? undefined : at };
}

// --- view machinery ---------------------------------------------------------------------------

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

export function schemaFor(world: Playground, kind: string): Schema {
  switch (kind) {
    case "trust-alice":
      return parseSchema({
        default: { pick: { order: { byAuthorRank: [world.peers["Alice"]!.author] } } },
      });
    case "trust-bob":
      return parseSchema({
        default: { pick: { order: { byAuthorRank: [world.peers["Bob"]!.author] } } },
      });
    case "conflicts":
      return parseSchema({
        props: { director: { conflicts: { order: { byTimestamp: "desc" } } } },
        default: { pick: { order: { byTimestamp: "desc" } } },
      });
    case "all":
      return parseSchema({ default: { all: { order: { byTimestamp: "asc" } } } });
    default:
      return parseSchema({ default: { pick: { order: { byTimestamp: "desc" } } } });
  }
}

export function hviewAt(peer: Peer, root: string, asOf: number | undefined, audit: boolean): HView {
  const result = peer.reactor.eval(bodyTerm(asOf, audit), Date.now(), root);
  if (result.sort !== "hview") throw new Error("expected hview");
  return result.hview;
}

// --- text ---------------------------------------------------------------------------------------

export function whoIs(world: Playground, author: string): string {
  for (const [name, p] of Object.entries(world.peers)) if (p.author === author) return name;
  return `${author.slice(8, 16)}…`;
}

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

export interface ViewInput {
  readonly root: string;
  readonly viewer: string;
  readonly schemaKind: string;
  readonly audit: boolean;
  readonly asOf: number | undefined;
}

// The two text panels of the view card: the view (or the audit lines) and the provenance.
export function viewText(
  world: Playground,
  input: ViewInput,
): { output: string; provenance: string } {
  const { root, viewer, schemaKind, audit, asOf } = input;
  const peer = world.peers[viewer]!;
  const hview = hviewAt(peer, root, asOf, audit);

  let output: string;
  if (audit) {
    const lines: string[] = [];
    for (const [prop, entries] of [...hview.props.entries()].sort()) {
      for (const e of entries) {
        lines.push(
          `${e.negated ? "✗" : "✓"} ${prop} = ${valueOf(e.delta.claims)}  — ${whoIs(world, e.delta.claims.author)} @ t=${e.delta.claims.timestamp}${e.negated ? "  [retracted]" : ""}`,
        );
      }
    }
    output = lines.join("\n") || "(nothing here yet)";
  } else {
    const resolved: View = resolveView(schemaFor(world, schemaKind), hview);
    output = JSON.stringify(resolved, null, 2);
  }

  // provenance
  const plainView = hviewAt(peer, root, asOf, true);
  const prov: string[] = [];
  for (const [prop, entries] of [...plainView.props.entries()].sort()) {
    for (const e of entries) {
      prov.push(
        `${prop}: ${e.delta.id.slice(4, 14)}… by ${whoIs(world, e.delta.claims.author)} t=${e.delta.claims.timestamp}${e.negated ? " [retracted]" : ""}`,
      );
    }
  }
  return { output, provenance: prov.join("\n") || "(no contributing deltas)" };
}
